import { expect, test } from '@playwright/test';

test('renders and hydrates Waku routes with Parcel', async ({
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
