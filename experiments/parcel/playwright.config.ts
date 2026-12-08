import { defineConfig } from '@playwright/test';

const port = 3100;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testMatch: 'parcel.spec.ts',
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        ...(executablePath && { launchOptions: { executablePath } }),
      },
    },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: 'node node_modules/waku/cli.js start',
    env: { NODE_ENV: 'production', PORT: String(port) },
    port,
  },
});
