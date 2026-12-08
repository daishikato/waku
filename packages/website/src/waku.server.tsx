import { fsRouter } from 'waku';
import nodeAdapter from 'waku/adapters/node';
import vercelAdapter from 'waku/adapters/vercel';

const adapter: typeof vercelAdapter = process.env.VERCEL
  ? vercelAdapter
  : nodeAdapter;

const handler: ReturnType<typeof adapter> = adapter(
  fsRouter({
    './pages/_api/llms-full.txt.ts': () =>
      import('./pages/_api/llms-full.txt.js'),
    './pages/_api/llms.txt.ts': () => import('./pages/_api/llms.txt.js'),
    './pages/_api/og-image/blog/[slug].tsx': () =>
      import('./pages/_api/og-image/blog/[slug].js'),
    './pages/_api/rss.xml.ts': () => import('./pages/_api/rss.xml.js'),
    './pages/_layout.tsx': () => import('./pages/_layout.js'),
    './pages/blog/[slug].tsx': () => import('./pages/blog/[slug].js'),
    './pages/blog/index.tsx': () => import('./pages/blog/index.js'),
    './pages/guides/[slug].tsx': () => import('./pages/guides/[slug].js'),
    './pages/guides/index.tsx': () => import('./pages/guides/index.js'),
    './pages/index.tsx': () => import('./pages/index.js'),
  }),
  { static: true },
);

export default handler;
