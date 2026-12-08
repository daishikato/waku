import { fsRouter } from 'waku';
import adapter from 'waku/adapters/default';

const router = fsRouter({
  './pages/index.tsx': () => import('./pages/index.js'),
});

export default adapter({
  handleRequest: async (input, utils) => {
    if (input.type === 'http') {
      return utils.renderHtmlFallback();
    }
    return router.handleRequest(input, utils);
  },
  handleBuild: (utils) => router.handleBuild(utils),
});
