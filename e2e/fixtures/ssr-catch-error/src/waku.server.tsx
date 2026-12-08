import { fsRouter } from 'waku';
import adapter from 'waku/adapters/default';
import validatorMiddleware from './middleware/validator';

export default adapter(
  fsRouter({
    './pages/_layout.tsx': () => import('./pages/_layout.js'),
    './pages/cancel-static.tsx': () => import('./pages/cancel-static.js'),
    './pages/dynamic/_layout.tsx': () => import('./pages/dynamic/_layout.js'),
    './pages/dynamic/index.tsx': () => import('./pages/dynamic/index.js'),
    './pages/index.tsx': () => import('./pages/index.js'),
    './pages/invalid.tsx': () => import('./pages/invalid.js'),
    './pages/no-error.tsx': () => import('./pages/no-error.js'),
    './pages/suspense.tsx': () => import('./pages/suspense.js'),
  }),
  {
    middlewareFns: [validatorMiddleware],
  },
);
