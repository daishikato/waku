import { defineConfig } from 'waku/config';

export default defineConfig({
  unstable_serverExternals: ['shiki', '@vercel/og'],
});
