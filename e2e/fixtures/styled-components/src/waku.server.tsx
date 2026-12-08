import { fsRouter } from 'waku';
import adapter from 'waku/adapters/default';
import { injectRenderHtml } from './server-html/ssr';

const router = fsRouter({
  './pages/_layout.tsx': () => import('./pages/_layout.js'),
  './pages/index.tsx': () => import('./pages/index.js'),
});

export default adapter({
  handleRequest(input, utils) {
    return router.handleRequest(input, {
      ...utils,
      renderHtml: injectRenderHtml(utils.renderHtml),
    });
  },
  handleBuild(utils) {
    return router.handleBuild({
      ...utils,
      renderHtml: injectRenderHtml(utils.renderHtml),
    });
  },
});
