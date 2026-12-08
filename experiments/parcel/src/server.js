import console from 'node:console';
import { env } from 'node:process';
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
import { Children_UNSTABLE as Children } from 'waku/minimal/client';
import { unstable_defineRouter as defineRouter } from 'waku/router/server';
import { sanitizeLog } from '../../../packages/waku/dist/lib/utils-isomorphic/log.js';
import { createRenderUtils } from '../../../packages/waku/dist/lib/utils-server/render.js';
import { getInput } from '../../../packages/waku/dist/lib/utils-server/request.js';
import Root from './pages/_root.js';
import About from './pages/about.js';
import Home from './pages/index.js';
import { createSsrEntry } from './ssr.js' with { env: 'react-client' };

const ssr = createSsrEntry(Root.bootstrapScript);
const pages = new Map([
  ['/', Home],
  ['/about', About],
]);
const { handleRequest } = defineRouter({
  async resolve(pathname) {
    const Page = pages.get(pathname);
    if (!Page) {
      return null;
    }
    return {
      elements: {
        root: {
          render: () => (
            <Root>
              <Children />
            </Root>
          ),
        },
        route: { render: () => <Page /> },
      },
    };
  },
});

const app = new Hono();
app.use(
  '/assets/client/*',
  serveStatic({
    root: './dist/client',
    rewriteRequestPath: (pathname) => pathname.slice('/assets/client'.length),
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
        temporaryReferences,
        renderToReadableStream,
        loadSsrEntryModule: async () => ssr,
        buildId: '',
        onError: (error) => console.error(sanitizeLog(error)),
      }),
      loadBuildMetadata: async () => undefined,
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
