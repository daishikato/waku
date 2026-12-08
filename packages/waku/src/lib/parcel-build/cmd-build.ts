import { randomUUID } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { Parcel } from '@parcel/core';
import type { Config } from '../../config.js';
import {
  BUILD_STYLESHEETS_FILE,
  DEV_BUILD_ID,
  DIST_PUBLIC,
  DIST_SERVER,
} from '../constants.js';
import type { ServerEntry } from '../types.js';
import { writeAppEntries } from './app-entries.js';
import { loadConfig, loadDotEnv } from './loader.js';
import { runPreviewServer } from './preview.js';
import { pruneStaticPages } from './prune.js';

const require = createRequire(import.meta.url);

export async function buildParcelApp(
  config: Required<Config>,
  isBuild: boolean,
  eagerRoutes = false,
): Promise<void> {
  const dist = resolve(config.distDir);
  const relativeDist = relative(process.cwd(), dist);
  if (
    !relativeDist ||
    relativeDist === '..' ||
    relativeDist.startsWith(`..${sep}`) ||
    isAbsolute(relativeDist)
  ) {
    throw new Error('distDir must be a directory inside the Waku project');
  }
  const serverDir = join(dist, DIST_SERVER);
  const publicDir = join(dist, DIST_PUBLIC);
  const buildIdFile = join(serverDir, 'build-id');
  const preserveOutput = isBuild && config.unstable_preserveBuildOutput;
  const previousBuildId =
    preserveOutput && existsSync(buildIdFile)
      ? await readFile(buildIdFile, 'utf8')
      : undefined;
  const buildId = isBuild ? (previousBuildId ?? randomUUID()) : DEV_BUILD_ID;
  const { entry, managed } = await writeAppEntries(
    config,
    buildId,
    isBuild,
    eagerRoutes,
  );
  const entryDir = dirname(entry);
  const configFile = join(entryDir, '.parcelrc');
  const defaultConfig = relative(
    entryDir,
    require.resolve('@parcel/config-default'),
  )
    .split(sep)
    .join('/');
  const parcelConfigRequire = createRequire(
    require.resolve('@parcel/config-default'),
  );

  // Keep Parcel's injected imports on the app's React Flight peer, including
  // when a workspace links Waku from a package with its own dev dependencies.
  const resolveFromApp = createRequire(pathToFileURL(resolve('package.json')));
  const runtimeImports = Object.fromEntries(
    [
      'react-server-dom-parcel/client',
      'react-server-dom-parcel/client.browser',
      'react-server-dom-parcel/client.edge',
      'react-server-dom-parcel/server.edge',
    ].map((id) => [
      id,
      resolveFromApp.resolve(
        id === 'react-server-dom-parcel/client' ? id + '.browser' : id,
      ),
    ]),
  );
  runtimeImports['@parcel/runtime-rsc/rsc-helpers'] =
    require.resolve('@parcel/runtime-rsc/rsc-helpers');
  const aliasEntries = Object.entries(config.unstable_parcelPackageAliases).map(
    ([specifier, target]) => [specifier, resolveFromApp.resolve(target)],
  );
  await writeFile(
    join(entryDir, 'resolver.cjs'),
    `const { Resolver } = require(${JSON.stringify(require.resolve('@parcel/plugin'))});
const files = ${JSON.stringify({ ...runtimeImports, ...Object.fromEntries(aliasEntries) })};
const externals = ${JSON.stringify(config.unstable_serverExternals)};
module.exports = new Resolver({
  resolve({ specifier, dependency }) {
    if (Object.hasOwn(files, specifier)) {
      return { filePath: files[specifier] };
    }
    if (dependency.env.isServer() &&
      externals.some(name => specifier === name || specifier.startsWith(name + '/'))) {
      return { isExcluded: true };
    }
  }
});`,
  );
  await writeFile(
    configFile,
    JSON.stringify({
      extends: defaultConfig.startsWith('.')
        ? defaultConfig
        : './' + defaultConfig,
      resolvers: ['./resolver.cjs', '...'],
      transformers: {
        '*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}': ['./transformer.cjs', '...'],
        'url:*.{css,json}': ['./raw-url.cjs'],
      },
    }),
  );
  await writeFile(
    join(entryDir, 'transformer.cjs'),
    `module.exports = require(${JSON.stringify(require.resolve('./transformer.js'))}).createTransformer(${JSON.stringify(resolve(config.srcDir) + sep)});`,
  );
  await writeFile(
    join(entryDir, 'raw-url.cjs'),
    `module.exports = require(${JSON.stringify(parcelConfigRequire.resolve('@parcel/transformer-raw'))}).default;`,
  );
  if (!preserveOutput) {
    await Promise.all([
      rm(serverDir, { force: true, recursive: true }),
      rm(publicDir, { force: true, recursive: true }),
    ]);
  }
  await mkdir(serverDir, { recursive: true });
  await writeFile(join(serverDir, 'package.json'), '{"type":"commonjs"}\n');
  const parcel = new Parcel({
    entries: entry,
    defaultConfig: configFile,
    mode: 'production',
    shouldAutoInstall: false,
    defaultTargetOptions: {
      shouldScopeHoist: config.unstable_parcelScopeHoist && !eagerRoutes,
    },
    cacheDir: resolve(
      isBuild ? '.cache/waku-parcel-cache' : '.cache/waku-parcel-dev-cache',
    ),
    targets: {
      waku: {
        context: 'react-server',
        outputFormat: 'commonjs',
        distDir: serverDir,
        distEntry: 'index.js',
        publicUrl: `${config.basePath}assets/`,
        includeNodeModules: true,
        engines: { node: '>=22.15.0' },
      },
    },
  });
  const { bundleGraph } = await parcel.run().catch((error: unknown) => {
    if (
      !eagerRoutes &&
      error instanceof Error &&
      /Edge from \d+ to \d+ not found!|Asset was skipped or not found/.test(
        error.message,
      )
    ) {
      return { bundleGraph: undefined };
    }
    throw error;
  });
  if (!bundleGraph) {
    // Large RSC graphs can hit a Parcel packaging assertion when a route and
    // a shared runtime resolve the same async dependency.
    await buildParcelApp(config, isBuild, true);
    return;
  }
  const privateDir = resolve(config.privateDir) + sep;
  for (const bundle of bundleGraph.getBundles()) {
    if (bundle.env.isBrowser() || bundle.env.context === 'react-client') {
      bundle.traverseAssets((asset) => {
        if (asset.filePath.startsWith(privateDir)) {
          throw new Error(
            'Load private directory in client side is not allowed',
          );
        }
      });
    }
  }
  const mainBundle = bundleGraph
    .getBundles()
    .find((bundle) => bundle.filePath === join(serverDir, 'index.js'));
  const stylesheets = mainBundle
    ? bundleGraph
        .getReferencedBundles(mainBundle, { recursive: false })
        .filter(
          (bundle) =>
            bundle.type === 'css' && bundle.bundleBehavior !== 'isolated',
        )
        .map(
          (bundle) =>
            `${config.basePath}assets/${relative(serverDir, bundle.filePath).split(sep).join('/')}`,
        )
    : [];
  await writeFile(
    join(serverDir, BUILD_STYLESHEETS_FILE),
    JSON.stringify(stylesheets),
  );
  await mkdir(publicDir, { recursive: true });
  if (existsSync('public')) {
    await cp('public', publicDir, { recursive: true });
  }
  if (existsSync(join(serverDir, 'client'))) {
    await cp(join(serverDir, 'client'), join(publicDir, 'assets', 'client'), {
      recursive: true,
    });
  }
  for (const bundle of bundleGraph.getBundles()) {
    if (
      bundle.type === 'js' ||
      bundle.getMainEntry()?.filePath.startsWith(privateDir)
    ) {
      continue;
    }
    const asset = relative(serverDir, bundle.filePath);
    const destination = join(publicDir, 'assets', asset);
    await mkdir(dirname(destination), { recursive: true });
    await cp(bundle.filePath, destination);
  }
  const { unstable_serverEntry: serverEntry } = (
    await import(pathToFileURL(join(serverDir, 'index.js')).href)
  ).default as { unstable_serverEntry: ServerEntry };
  if (!isBuild) {
    return;
  }
  const emitFile = async (file: string, body: ReadableStream) => {
    const destination = resolve(dist, file);
    if (!destination.startsWith(dist + sep)) {
      throw new Error('Build output is outside distDir: ' + file);
    }
    await mkdir(dirname(destination), { recursive: true });
    await pipeline(
      Readable.fromWeb(body as never),
      createWriteStream(destination),
    );
  };
  let build = serverEntry.build;
  for (const moduleId of serverEntry.buildEnhancers ?? []) {
    const file = moduleId.startsWith('waku/')
      ? require.resolve(moduleId)
      : moduleId.startsWith('/') && !existsSync(moduleId)
        ? resolve('.' + moduleId)
        : resolveFromApp.resolve(moduleId);
    const enhancer = (await import(pathToFileURL(file).href)).default;
    build = await enhancer(build);
  }
  const startPreviewServer = () => runPreviewServer(publicDir);
  const prunable = new Set<string>();
  globalThis.__WAKU_IS_BUILD__ = true;
  try {
    await build(
      {
        emitFile,
        unstable_registerPrunableFile: (path) => {
          if (managed && !preserveOutput && !eagerRoutes) {
            prunable.add(path);
          }
        },
        unstable_startPreviewServer: startPreviewServer,
      },
      serverEntry.buildOptions ?? {},
    );
    if (managed && !eagerRoutes) {
      await pruneStaticPages(
        bundleGraph,
        config.srcDir,
        serverDir,
        join(entryDir, 'app.js'),
        prunable,
      );
    }
    await writeFile(buildIdFile, buildId);
  } finally {
    globalThis.__WAKU_IS_BUILD__ = undefined;
  }
}

export async function runBuild() {
  process.env.NODE_ENV ??= 'production';
  loadDotEnv();
  await buildParcelApp(await loadConfig(), true);
}
