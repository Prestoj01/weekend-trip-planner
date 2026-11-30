// Smoke test against the deployed site and the real public APIs (no mocks).
// Run with: LIVE=1 npx playwright test e2e/live.spec.ts --project=desktop
import { expect, test } from '@playwright/test';

test.skip(!process.env.LIVE, 'set LIVE=1 to hit the deployed site and real APIs');
test.use({ baseURL: process.env.LIVE_URL ?? 'https://prestoj01.github.io/weekend-trip-planner/', serviceWorkers: 'block' });

test('real APIs: search, forecast and nearby places', async ({ page }) => {
  test.setTimeout(120_000);
  const overpass: string[] = [];
  page.on('response', (r) => {
    if (/overpass/.test(r.url())) overpass.push(`${r.status()} ${new URL(r.url()).host}`);
  });
  page.on('requestfailed', (r) => {
    if (/overpass/.test(r.url())) overpass.push(`FAILED ${new URL(r.url()).host} ${r.failure()?.errorText}`);
  });

  await page.goto('./');
  await page.getByRole('combobox').fill('Portland');
  await page.getByRole('option').first().click();
  await page.getByRole('button', { name: 'Start planning' }).click();
  await expect(page.locator('.forecast li').first()).toBeVisible({ timeout: 20_000 });

  for (const tab of ['Sights', 'Outdoors', 'Food & drink']) {
    await page.getByRole('tab', { name: tab }).click();
    const list = page.locator('.suggestions .suggestion-list li:not(.skeleton)');
    const error = page.locator('.suggestions').getByText('OpenStreetMap is busy');
    await expect(list.first().or(error)).toBeVisible({ timeout: 45_000 });
    console.log(`${tab}: ${await list.count()} results, error shown: ${await error.isVisible()}`);
  }
  console.log('overpass responses:', overpass.join(' | '));
  await expect(page.locator('.suggestions').getByText('OpenStreetMap is busy')).toHaveCount(0);
});
