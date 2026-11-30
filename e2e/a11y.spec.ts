import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** Run axe against WCAG 2.1 A/AA and fail on serious or critical issues (all issues are logged). */
async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  for (const v of results.violations) {
    console.log(`[${label}] ${v.impact} ${v.id}: ${v.help}`);
    for (const n of v.nodes.slice(0, 3)) console.log(`    ${n.target.join(' ')}  ${n.failureSummary?.split('\n')[1] ?? ''}`);
  }
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(blocking.map((v) => `${v.id} (${v.nodes.length})`), `${label}: serious/critical axe violations`).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`accessibility (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      // Final, settled states only: entrance animations start at opacity 0 and would skew contrast checks.
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    });

    test('home page', async ({ page }) => {
      await page.goto('./');
      await expect(page.getByRole('button', { name: 'Start planning' })).toBeVisible();
      await audit(page, `home/${scheme}`);
    });

    test('trip page and edit form', async ({ page }) => {
      await page.goto('./');
      await page.getByRole('button', { name: /sample trip/i }).click();
      await expect(page.locator('.forecast li').first()).toBeVisible();
      await expect(page.locator('.suggestions').getByText('Asheville Art Museum')).toBeVisible();
      // The map is lazy-loaded; scan once it's in so results don't depend on timing.
      await expect(page.locator('.leaflet-control-attribution')).toBeVisible();
      await audit(page, `trip/${scheme}`);

      await page.locator('.day').first().getByRole('button', { name: '+ Add activity' }).click();
      await audit(page, `activity-form/${scheme}`);
    });

    test('compare page with results', async ({ page }) => {
      await page.goto('./#/compare');
      await page.getByRole('button', { name: /Try an example/ }).click();
      await expect(page.locator('.ranked-card')).toHaveCount(4);
      await audit(page, `compare/${scheme}`);
    });

    test('shared trip view', async ({ page }) => {
      await page.goto('./');
      await page.getByRole('button', { name: /sample trip/i }).click();
      const url = page.url().replace(/#\/trip\/.*/, '');
      // Build the link the same way the Share button does, via the clipboard.
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      test.skip(test.info().project.name !== 'desktop', 'clipboard is desktop-only');
      await page.getByRole('button', { name: 'Share' }).click();
      const link = await page.evaluate(() => navigator.clipboard.readText());
      expect(link.startsWith(url)).toBe(true);
      await page.goto(link);
      await expect(page.getByText('Someone shared this trip with you.')).toBeVisible();
      await audit(page, `shared/${scheme}`);
    });
  });
}
