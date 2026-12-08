import { fsRouter } from 'waku';
import adapter from 'waku/adapters/default';

const router = fsRouter({
  './pages/_root.tsx': () => import('./pages/_root.js'),
  './pages/index.tsx': () => import('./pages/index.js'),
});

export default adapter({
  handleRequest: async (input, utils) => {
    const result = await router.handleRequest(input, utils);
    if (result) {
      return result;
    }
    if (input.type === 'http') {
      return router.handleRequest({ ...input, pathname: '/' }, utils);
    }
  },
  handleBuild: (utils) => router.handleBuild(utils),
});
