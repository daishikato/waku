import { defineConfig } from '@playwright/test';

const port = 3100;

export default defineConfig({
  testMatch: 'parcel.spec.ts',
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    },
  },
  webServer: {
    command: 'pnpm start',
    env: { PORT: String(port) },
    port,
  },
});
