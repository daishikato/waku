import { expect } from '@playwright/test';
import { prepareNormalSetup, test } from './utils.js';

// eslint-disable-next-line playwright/no-skipped-test
test.skip(
  true,
  'The worker fixture uses the Cloudflare Vite plugin and Vite route discovery',
);

const startApp = prepareNormalSetup('cloudflare-adapter');

test.describe('cloudflare adapter', () => {
  let port: number;
  let stopApp: () => Promise<void>;

  test.beforeAll(async () => {
    ({ port, stopApp } = await startApp('DEV'));
  });

  test.afterAll(async () => {
    await stopApp();
  });

  test('getEnv reads the worker env', async ({ page }) => {
    await page.goto(`http://localhost:${port}/`);
    await expect(page.getByTestId('waku-env')).toHaveText('GREETING=hello');
  });

  test('runs queue handlers', async ({ request }) => {
    const url = `http://localhost:${port}/queue`;
    const response = await request.post(url, { data: 'hello' });
    expect(response.ok()).toBe(true);

    await expect
      .poll(async () => (await request.get(url)).text())
      .toBe('hello');
  });
});
