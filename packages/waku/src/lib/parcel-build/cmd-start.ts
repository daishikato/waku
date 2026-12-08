import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono/tiny';
import type { Config } from '../../config.js';
import { DIST_PUBLIC, DIST_SERVER } from '../constants.js';
import type { ServerEntry } from '../types.js';
import { loadConfig, loadDotEnv } from './loader.js';

export type ServeFlags = { host?: string; port?: string };

export async function startParcelServer(
  config: Required<Config>,
  { host, port }: ServeFlags,
  development = false,
) {
  const { INTERNAL_runFetch: fetch } = (
    await import(
      pathToFileURL(resolve(config.distDir, DIST_SERVER, 'index.js')).href
    )
  ).default as {
    INTERNAL_runFetch: (
      env: NodeJS.ProcessEnv,
      ...args: Parameters<ServerEntry['fetch']>
    ) => ReturnType<ServerEntry['fetch']>;
  };
  const hostname = host || process.env.HOST || '0.0.0.0';
  const listenPort = Number(port ?? process.env.PORT ?? 8080);
  const app = new Hono();
  if (development) {
    app.use(
      `${config.basePath}*`,
      serveStatic({
        root: isAbsolute(config.distDir)
          ? join(config.distDir, DIST_PUBLIC)
          : `./${join(config.distDir, DIST_PUBLIC)}`,
        rewriteRequestPath: (pathname) =>
          pathname.slice(config.basePath.length - 1),
      }),
    );
  }
  app.use(async (c) => fetch(process.env, c.req.raw));
  return serve({ fetch: app.fetch, hostname, port: listenPort }, (info) => {
    console.log(
      `ready: Listening on http://${hostname}:${info.port}${config.basePath}`,
    );
  });
}

export async function runStart(flags: ServeFlags) {
  process.env.NODE_ENV ??= 'production';
  loadDotEnv();
  await startParcelServer(await loadConfig(), flags);
}
