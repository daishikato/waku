import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { prepareNormalSetup, test, waitForHydration } from './utils.js';

const startApp = prepareNormalSetup('parcel', {
  fixtureDir: fileURLToPath(new URL('../experiments/parcel', import.meta.url)),
});
const bootstrapAsset = /\/assets\/client\/bootstrap\.[\w-]+\.js/g;
const staleEntry = '/assets/client/bootstrap.stale-build.js';
const lazyAsset = /\/assets\/client\/about\.[\w-]+\.js$/;

async function breakBootstrap(page: Page, origin: string, once: boolean) {
  let documents = 0;
  await page.route(origin + '/', async (route) => {
    if (once && documents++ > 0) {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'cache-control': 'no-store' },
      body: html.replaceAll(bootstrapAsset, staleEntry),
    });
  });
  await page.route(origin + staleEntry, (route) =>
    route.fulfill({
      status: 404,
      contentType: 'text/javascript',
      headers: { 'cache-control': 'no-store' },
      body: '',
    }),
  );
}

function countNavigations(page: Page) {
  const navigations: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      navigations.push(frame.url());
    }
  });
  return navigations;
}

test.describe('Parcel chunk recovery', { tag: '@prd' }, () => {
  let origin: string;
  let stopApp: (() => Promise<void>) | undefined;

  test.beforeAll(async () => {
    const app = await startApp('PRD');
    origin = `http://localhost:${app.port}`;
    stopApp = app.stopApp;
  });

  test.afterAll(async () => {
    await stopApp?.();
  });

  test('recovers when the entry chunk itself fails to load', async ({
    page,
  }) => {
    const navigations = countNavigations(page);
    await breakBootstrap(page, origin, true);
    const staleRequest = page.waitForRequest(origin + staleEntry);
    const reloaded = page.waitForEvent('framenavigated', {
      predicate: (frame) =>
        navigations.length === 2 && frame === page.mainFrame(),
    });
    await page.goto(origin, { waitUntil: 'commit' });
    await staleRequest;
    await reloaded;
    await waitForHydration(page);
    await expect(
      page.getByRole('heading', { name: 'Waku on Parcel', exact: true }),
    ).toBeVisible();
    expect(navigations).toHaveLength(2);
  });

  test('stops reloading when the entry chunk stays broken', async ({
    page,
  }) => {
    const navigations = countNavigations(page);
    await page.addInitScript(() => {
      window.addEventListener('waku:chunk-load-error', (event) => {
        queueMicrotask(() => {
          if (!event.defaultPrevented) {
            const failure = document.createElement('meta');
            failure.name = 'unhandled-chunk-failure';
            document.head.append(failure);
          }
        });
      });
    });
    await breakBootstrap(page, origin, false);
    await page.goto(origin, { waitUntil: 'commit' });
    await expect.poll(() => navigations.length).toBe(2);
    await expect(
      page.locator('meta[name="unhandled-chunk-failure"]'),
    ).toBeAttached();
    expect(navigations).toHaveLength(2);
  });

  test('leaving while a chunk loads does not reload the page', async ({
    page,
  }) => {
    await page.goto(origin);
    await waitForHydration(page);
    await page.evaluate(() => {
      window.addEventListener('waku:chunk-load-error', (event) => {
        document.body.dataset.chunkRecovery = String(event.defaultPrevented);
      });
    });
    const navigations = countNavigations(page);
    const held = Promise.withResolvers<void>();
    await page.route(lazyAsset, async (route) => {
      await held.promise;
      await route.fulfill({ status: 404, body: '' });
    });
    const requested = page.waitForRequest(lazyAsset);
    try {
      await page.getByRole('link', { name: 'About' }).click();
      await requested;
      // Enter the beforeunload window while the document can still observe the
      // failed import. A real navigation can discard the old document first.
      await page.evaluate(() =>
        window.dispatchEvent(new Event('beforeunload')),
      );
    } finally {
      held.resolve();
    }
    await expect(page.locator('body')).toHaveAttribute(
      'data-chunk-recovery',
      'false',
    );
    expect(navigations).toHaveLength(0);
    await page.goto(origin + '/');
    await waitForHydration(page);
    expect(navigations).toHaveLength(1);
  });
});
