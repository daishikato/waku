import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('serves static fsRouter output and restores the immutable cache', async ({
  request,
}, testInfo) => {
  const prerendered = join(testInfo.config.rootDir, 'dist/prerender/public');
  const html = await readFile(join(prerendered, 'index.html'), 'utf8');
  const home = await request.get('/');
  expect(home.ok()).toBe(true);
  expect(await home.text()).toBe(html);

  const renderId = html.match(/data-render-id="([^"]+)"/)?.[1];
  expect(renderId).toBeTruthy();
  // POST bypasses the static file server, so the router must restore the
  // exact same page from the build metadata in this new process.
  const restored = await request.post('/');
  expect(restored.ok()).toBe(true);
  expect(await restored.text()).toContain(`data-render-id="${renderId}"`);

  const aboutPath = 'RSC/R/about.txt';
  const payload = await request.get(`/${aboutPath}`);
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
    await serverOnly.goto('/');
    await expect(
      serverOnly.getByRole('heading', { name: 'Waku on Parcel' }),
    ).toBeVisible();
    await expect(
      serverOnly.getByRole('button', { name: 'Count: 0' }),
    ).toBeVisible();
  } finally {
    await serverOnly.close();
  }

  await page.goto('/');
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
  await expect(page).toHaveURL('/about');
  await expect(
    page.getByRole('heading', { name: 'About Waku on Parcel' }),
  ).toBeVisible();
});
