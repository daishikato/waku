import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { getRequestListener } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono/tiny';
import type { PreviewServer } from '../utils-build/preview.js';

export async function runPreviewServer(
  publicDir: string,
): Promise<PreviewServer> {
  const routes = new Hono();
  routes.use(serveStatic({ root: publicDir }));
  const servePublic = getRequestListener(routes.fetch);
  const middleware: Parameters<PreviewServer['middlewares']['use']>[0][] = [];
  const server = createServer((req, res) => {
    let index = 0;
    const next = (error?: unknown) => {
      if (error) {
        res.statusCode = 500;
        res.end('Internal Server Error');
        return;
      }
      const fn = middleware[index++];
      if (fn) {
        fn(req, res, next);
      } else {
        void servePublic(req, res);
      }
    };
    next();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}/`,
    middlewares: { use: (fn) => void middleware.push(fn) },
    close: () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}
