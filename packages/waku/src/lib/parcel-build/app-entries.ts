import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Config } from '../../config.js';
import {
  EXTENSIONS,
  SRC_CLIENT_ENTRY,
  SRC_MIDDLEWARE,
  SRC_PAGES,
  SRC_SERVER_ENTRY,
} from '../constants.js';
import { getManagedClientEntry } from '../utils-build/managed.js';

const DEFAULT_HTML =
  '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';

const createImportSpecifier = (entryDir: string) => (file: string) => {
  const path = relative(entryDir, file).split(sep).join('/');
  return JSON.stringify(
    path.startsWith('.') || isAbsolute(path) ? path : `./${path}`,
  );
};

export async function getManagedServerEntry(
  src: string,
  entryDir: string,
  adapter: string,
) {
  const importSpecifier = createImportSpecifier(entryDir);
  const asMap = async (dir: string, recursive: boolean) => {
    const path = join(src, dir);
    if (!existsSync(path)) {
      return '{}';
    }
    const entries = await readdir(path, { recursive, withFileTypes: true });
    const files = entries
      .filter(
        (entry) =>
          entry.isFile() && EXTENSIONS.some((ext) => entry.name.endsWith(ext)),
      )
      .filter((entry) => !/\.(?:d|test|spec)\.[^.]+$/.test(entry.name))
      .map((entry) => join(entry.parentPath, entry.name))
      .sort();
    return `{${files.map((file) => `${JSON.stringify(relative(src, file).split(sep).join('/'))}: () => import(${importSpecifier(file)})`).join(',\n')}}`;
  };
  return `
import { fsRouter } from 'waku/router/server';
import adapter from ${JSON.stringify(adapter)};
export default adapter(fsRouter(${await asMap(SRC_PAGES, true)}), { middlewareModules: ${await asMap(SRC_MIDDLEWARE, false)} });`;
}

export async function writeAppEntries(
  config: Required<Config>,
  buildId: string,
  isBuild: boolean,
) {
  const src = resolve(config.srcDir);
  const entryDir = resolve('.cache/waku-parcel');
  const importSpecifier = createImportSpecifier(entryDir);
  const findEntry = (name: string) =>
    EXTENSIONS.map((ext) => join(src, name + ext)).find((path) =>
      existsSync(path),
    );
  const serverPath = findEntry(SRC_SERVER_ENTRY);
  const clientPath = findEntry(SRC_CLIENT_ENTRY);
  const htmlShell = existsSync('index.html')
    ? await readFile('index.html', 'utf8')
    : DEFAULT_HTML;
  const serverEntry = serverPath
    ? `export { default } from ${importSpecifier(serverPath)};`
    : await getManagedServerEntry(src, entryDir, config.unstable_adapter);
  const files: Record<string, string> = {
    'index.js': `
import './runtime.js';
import serverEntry from './app.js';
import { runFetch } from 'waku/parcel-runtime';
export { serverEntry as unstable_serverEntry };
export default serverEntry.defaultExport;
export function INTERNAL_runFetch(env, req, ...args) {
  return runFetch(serverEntry, env, req, ...args);
}
`,
    'runtime.js': `
import Bootstrap from './bootstrap.js';
import { configureParcelRuntime } from 'waku/parcel-runtime';
import { createSsrEntry } from 'waku/parcel-ssr' with { env: 'react-client' };
const config = ${JSON.stringify(config)};
const buildId = ${JSON.stringify(buildId)};
configureParcelRuntime({ config, buildId, isBuild: ${isBuild}, ssr: createSsrEntry(Bootstrap.bootstrapScript, buildId, ${JSON.stringify(htmlShell)}, config) });
`,
    'app.js': `import './runtime.js';\n${serverEntry}\n`,
    'bootstrap.js': `'use server-entry';\nimport './browser.js';\nexport default function Bootstrap() {}\n`,
    'browser.js': `'use client-entry';\nimport 'waku/parcel-browser';\n${clientPath ? `import ${importSpecifier(clientPath)};` : getManagedClientEntry()}`,
  };
  await mkdir(entryDir, { recursive: true });
  await Promise.all(
    Object.entries(files).map(([name, content]) =>
      writeFile(join(entryDir, name), content),
    ),
  );
  return join(entryDir, 'index.js');
}
