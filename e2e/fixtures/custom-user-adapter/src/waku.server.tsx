import { fsRouter } from 'waku';
import adapter from './custom-adapter.js';

const router = fsRouter({
  './pages/index.tsx': () => import('./pages/index.js'),
});

export default adapter(router);
