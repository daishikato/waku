import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
} from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { prepareNormalSetup, test, waitForHydration } from './utils.js';

const fixtureDir = fileURLToPath(
  new URL('../experiments/parcel', import.meta.url),
);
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

test.describe('Parcel production', () => {
  let origin: string;
  let projectDir: string;
  let stopApp: (() => Promise<void>) | undefined;

  test.beforeAll(async () => {
    // Each browser project builds independently, with its own Parcel cache
    // and output, even if Playwright starts the projects in parallel.
    const cacheDir = join(fixtureDir, '.cache');
    await mkdir(cacheDir, { recursive: true });
    projectDir = await mkdtemp(join(cacheDir, 'e2e-'));
    await Promise.all([
      cp(join(fixtureDir, 'src'), join(projectDir, 'src'), { recursive: true }),
      copyFile(
        join(fixtureDir, 'package.json'),
        join(projectDir, 'package.json'),
      ),
      copyFile(
        join(fixtureDir, 'waku.config.js'),
        join(projectDir, 'waku.config.js'),
      ),
      symlink(
        join(fixtureDir, 'node_modules'),
        join(projectDir, 'node_modules'),
        'junction',
      ),
    ]);
    const startApp = prepareNormalSetup('parcel', { fixtureDir: projectDir });
    const app = await startApp('PRD');
    origin = `http://localhost:${app.port}`;
    stopApp = app.stopApp;
  });

  test.afterAll(async () => {
    try {
      await stopApp?.();
    } finally {
      if (projectDir) {
        await rm(projectDir, { force: true, recursive: true });
      }
    }
  });

  test('serves static fsRouter output and restores the immutable cache', async ({
    request,
  }) => {
    const prerendered = join(projectDir, 'dist/public');
    const html = await readFile(join(prerendered, 'index.html'), 'utf8');
    const home = await request.get(origin + '/');
    expect(home.ok()).toBe(true);
    expect(await home.text()).toBe(html);

    const renderId = html.match(/data-render-id="([^"]+)"/)?.[1];
    expect(renderId).toBeTruthy();
    // POST bypasses the static file server, so the router must restore the
    // exact same page from the build metadata in this new process.
    const restored = await request.post(origin + '/');
    expect(restored.ok()).toBe(true);
    expect(await restored.text()).toContain(`data-render-id="${renderId}"`);

    const aboutPath = 'RSC/R/about.txt';
    const payload = await request.get(`${origin}/${aboutPath}`);
    expect(payload.ok()).toBe(true);
    expect(payload.headers()['content-type']).toContain('text/x-component');
    expect(await payload.body()).toEqual(
      await readFile(join(prerendered, aboutPath)),
    );
  });

  test('hydrates static routes and calls a cached bound server function', async ({
    browser,
    page,
  }) => {
    const serverOnly = await browser.newPage({ javaScriptEnabled: false });
    try {
      await serverOnly.goto(origin);
      await expect(
        serverOnly.getByRole('heading', { name: 'Waku on Parcel' }),
      ).toBeVisible();
      await expect(
        serverOnly.getByRole('button', { name: 'Count: 0' }),
      ).toBeVisible();
    } finally {
      await serverOnly.close();
    }

    await page.goto(origin);
    const counter = page.getByRole('button', { name: 'Count: 0' });
    const serverFunction = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.startsWith('/RSC/') &&
        response.request().method() === 'POST',
    );
    await counter.click();
    expect((await serverFunction).ok()).toBe(true);
    await expect(page.getByRole('button', { name: 'Count: 1' })).toBeVisible();

    const navigation = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.startsWith('/RSC/') &&
        response.request().method() === 'GET',
    );
    await page.getByRole('link', { name: 'About' }).click();
    expect((await navigation).ok()).toBe(true);
    await expect(page).toHaveURL(origin + '/about');
    await expect(
      page.getByRole('heading', { name: 'About Waku on Parcel' }),
    ).toBeVisible();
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
