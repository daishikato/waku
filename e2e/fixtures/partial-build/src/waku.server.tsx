import { fsRouter } from 'waku';
import adapter from 'waku/adapters/default';

const router = fsRouter(
  {
    './pages/_root.tsx': () => import('./pages/_root.js'),
    './pages/index.tsx': () => import('./pages/index.js'),
    './pages/page/[title].tsx': () => import('./pages/page/[title].js'),
  },
  {
    unstable_skipBuild: (routePath) => {
      const onlyBuild = process.env.ONLY_BUILD;
      if (!onlyBuild) {
        return false;
      }
      return !new RegExp(onlyBuild).test(routePath);
    },
  },
);

export default adapter(router);
