import { expect } from '@playwright/test';
import { prepareNormalSetup, test } from './utils.js';

// eslint-disable-next-line playwright/no-skipped-test
test.skip(true, 'The fixture depends on a custom Vite asset URL transform');

const startApp = prepareNormalSetup('rsc-asset');

test.describe(`rsc-asset`, () => {
  let port: number;
  let stopApp: () => Promise<void>;

  test.beforeAll(async ({ mode }) => {
    ({ port, stopApp } = await startApp(mode));
  });

  test.afterAll(async () => {
    await stopApp();
  });

  test('basic', async ({ page }) => {
    await page.goto(`http://localhost:${port}/`);

    // server asset
    await expect(page.getByTestId('server-file')).toContainText(
      'server asset: test-server-ok',
    );

    // client asset
    await page.getByTestId('client-link').click();
    await page.getByText('test-client-ok').click();
  });
});
