import console from 'node:console';
import { readFile } from 'node:fs/promises';
import process, { argv, env } from 'node:process';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import {
  createTemporaryReferenceSet,
  decodeAction,
  decodeFormState,
  decodeReply,
  loadServerAction,
  renderToReadableStream,
} from 'react-server-dom-parcel/server.edge';
import { fsRouter } from 'waku/router/server';
import { sanitizeLog } from '../../../packages/waku/dist/lib/utils-isomorphic/log.js';
import { createRenderUtils } from '../../../packages/waku/dist/lib/utils-server/render.js';
import { getInput } from '../../../packages/waku/dist/lib/utils-server/request.js';
import { elementCacheCodec } from './element-cache-codec.js';
import Root from './pages/_root.js';
import { metadataFile, prerender, publicDirectory } from './prerender.js';
import { createSsrEntry } from './ssr.js' with { env: 'react-client' };

const ssr = createSsrEntry(Root.bootstrapScript);
const { handleBuild, handleRequest } = fsRouter({
  'pages/_root.js': async () => ({ default: Root }),
  'pages/index.js': () => import('./pages/index.js'),
  'pages/about.js': () => import('./pages/about.js'),
});

const renderOptions = {
  renderToReadableStream,
  loadSsrEntryModule: async () => ssr,
  buildId: '',
};

async function main() {
  if (argv.includes('--prerender')) {
    await prerender(handleBuild, renderOptions);
    return;
  }

  const metadata = JSON.parse(await readFile(metadataFile, 'utf8'));
  const app = new Hono();
  app.use(
    '/assets/client/*',
    serveStatic({
      root: './dist/client',
      rewriteRequestPath: (pathname) => pathname.slice('/assets/client'.length),
    }),
  );
  app.get(
    '/RSC/*',
    serveStatic({
      root: publicDirectory,
      onFound: (_, c) => c.header('Content-Type', 'text/x-component'),
    }),
  );
  app.get(
    '*',
    serveStatic({
      root: publicDirectory,
      rewriteRequestPath: (pathname) =>
        `${pathname.replace(/\/$/, '')}/index.html`,
    }),
  );
  app.all('*', async (c) => {
    const temporaryReferences = createTemporaryReferenceSet();
    const request = c.req.raw;
    try {
      const input = await getInput(
        request,
        { basePath: '/', rscBase: 'RSC' },
        temporaryReferences,
        decodeReply,
        decodeAction,
        decodeFormState,
        loadServerAction,
      );
      const result = await handleRequest(input, {
        ...createRenderUtils({
          ...renderOptions,
          temporaryReferences,
          onError: (error) => console.error(sanitizeLog(error)),
        }),
        loadBuildMetadata: async (key) => metadata[key],
        unstable_elementCacheCodec: elementCacheCodec,
      });
      if (result instanceof ReadableStream) {
        return new Response(result, {
          headers: { 'cache-control': 'private, no-store' },
        });
      }
      return result ?? c.notFound();
    } catch (error) {
      if (error instanceof Response) {
        return error;
      }
      throw error;
    }
  });

  serve({ fetch: app.fetch, port: Number(env.PORT ?? 3000) }, ({ port }) => {
    console.log(`Waku on Parcel listening on port ${port}`);
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
