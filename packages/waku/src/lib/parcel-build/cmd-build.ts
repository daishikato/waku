import { randomUUID } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { Parcel } from '@parcel/core';
import type { Config } from '../../config.js';
import { DEV_BUILD_ID, DIST_PUBLIC, DIST_SERVER } from '../constants.js';
import type { ServerEntry } from '../types.js';
import { writeAppEntries } from './app-entries.js';
import { loadConfig, loadDotEnv } from './loader.js';
import { runPreviewServer } from './preview.js';

const require = createRequire(import.meta.url);

export async function buildParcelApp(
  config: Required<Config>,
  isBuild: boolean,
) {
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
  const buildId = isBuild ? randomUUID() : DEV_BUILD_ID;
  const entry = await writeAppEntries(config, buildId, isBuild);
  const entryDir = dirname(entry);
  const configFile = join(entryDir, '.parcelrc');
  const defaultConfig = relative(
    entryDir,
    require.resolve('@parcel/config-default'),
  )
    .split(sep)
    .join('/');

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
  await writeFile(
    join(entryDir, 'resolver.cjs'),
    `const { Resolver } = require(${JSON.stringify(require.resolve('@parcel/plugin'))});
const files = ${JSON.stringify(runtimeImports)};
module.exports = new Resolver({
  resolve({ specifier }) {
    if (Object.hasOwn(files, specifier)) {
      return { filePath: files[specifier] };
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
    }),
  );
  await Promise.all([
    rm(serverDir, { force: true, recursive: true }),
    rm(publicDir, { force: true, recursive: true }),
  ]);
  await mkdir(serverDir, { recursive: true });
  await writeFile(join(serverDir, 'package.json'), '{"type":"commonjs"}\n');
  const parcel = new Parcel({
    entries: entry,
    defaultConfig: configFile,
    mode: 'production',
    shouldAutoInstall: false,
    defaultTargetOptions: { shouldScopeHoist: true },
    cacheDir: resolve('.cache/waku-parcel-cache'),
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
  const { bundleGraph } = await parcel.run();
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
  await mkdir(publicDir, { recursive: true });
  if (existsSync('public')) {
    await cp('public', publicDir, { recursive: true });
  }
  if (existsSync(join(serverDir, 'client'))) {
    await cp(join(serverDir, 'client'), join(publicDir, 'assets', 'client'), {
      recursive: true,
    });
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
      : resolveFromApp.resolve(moduleId);
    const enhancer = (await import(pathToFileURL(file).href)).default;
    build = await enhancer(build);
  }
  const startPreviewServer = () => runPreviewServer(publicDir);
  await build(
    {
      emitFile,
      unstable_registerPrunableFile() {},
      unstable_startPreviewServer: startPreviewServer,
    },
    serverEntry.buildOptions ?? {},
  );
}

export async function runBuild() {
  process.env.NODE_ENV ??= 'production';
  loadDotEnv();
  await buildParcelApp(await loadConfig(), true);
}
