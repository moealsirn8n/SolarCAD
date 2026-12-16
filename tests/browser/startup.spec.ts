import { test, expect } from '@playwright/test';

test('startup opens both reference sheets and reports the real API state', async ({ page }) => {
  await page.goto('/overview');
  await expect(page.getByRole('heading', { name: 'Workspace overview' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Connected');
  await expect(page.getByRole('link', { name: 'Open sheet' })).toHaveAttribute('href', '/reference/roof-layout.svg');
  await page.getByRole('button', { name: 'Single-line', exact: true }).click();
  const link = page.getByRole('link', { name: 'Open sheet' });
  await expect(link).toHaveAttribute('href', '/reference/single-line.svg');
  const [sheet] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  await expect(sheet.locator('svg')).toBeVisible();
  await expect(sheet.locator('svg')).toContainText('MPPT 2');
  await sheet.close();
  await page.route('**/api/v1/health/live', route => route.fulfill({ status: 502, body: 'Service unavailable' }));
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByRole('status')).toHaveText('Unavailable');
  await page.unroute('**/api/v1/health/live');
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByRole('status')).toHaveText('Connected');
});

test('reference sheets and connection controls fit a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/overview');
  await expect(page.getByRole('button', { name: 'Roof layout' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Connected');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const plan = page.getByRole('img', { name: /Dimensioned roof plan/ });
  await expect(plan).toBeVisible();
  expect(await plan.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});
