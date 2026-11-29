import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { makeSurveyDocument, slotAt } from '../fixtures/surveys';
import { importFile, skipWelcome, stubTiles } from './helpers';

/**
 * Accessibility scan of the main screens (plan §17, WCAG 2.2 AA): no serious or critical axe
 * violations.
 *
 * Accepted exceptions:
 * - The map canvas (`.maplibregl-canvas`) is excluded: it is a picture of the map. Everything
 *   on it can also be reached as text (the diagram, the stone list, the stone sheet).
 * - `target-size` on a control that axe finds "partially obscured" by the phone's sticky bottom
 *   bar at the current scroll position: the control is full size and scrolls clear of the bar.
 *   (Axe then also measures the spacing from the sliver left visible, so it names the
 *   control's ordinary neighbours as well; only the bar actually covers it.)
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scan(page: Page, screen: string) {
  // Let entry animations finish so colors are measured at rest.
  await page.waitForTimeout(400);
  const { violations } = await new AxeBuilder({ page })
    .withTags(TAGS)
    .exclude('.maplibregl-canvas')
    .analyze();
  const bad = [];
  for (const v of violations) {
    if (v.impact !== 'serious' && v.impact !== 'critical') continue;
    const nodes = [];
    for (const n of v.nodes) {
      const covers = n.any.flatMap((c) => c.relatedNodes ?? []).map((r) => String(r.target[0]));
      const obscured = n.failureSummary?.includes('partially obscured') ?? false;
      if (v.id === 'target-size' && obscured && (await underBottomBar(page, covers))) continue;
      nodes.push(n.target.join(' '));
    }
    if (nodes.length) bad.push({ screen, rule: v.id, help: v.help, nodes: nodes.slice(0, 3) });
  }
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

/** Whether one of the related elements is the phone's sticky bottom bar (or inside it). */
function underBottomBar(page: Page, selectors: string[]): Promise<boolean> {
  return page.evaluate(
    (sels) => sels.some((s) => document.querySelector(s)?.closest('[data-bottom-bar]')),
    selectors,
  );
}

const [lng, lat] = slotAt(0);
test.use({
  geolocation: { longitude: lng, latitude: lat, accuracy: 3 },
  permissions: ['geolocation'],
});

const THEMES = ['light', 'dark', 'sunlight'] as const;

for (const theme of THEMES) {
  test(`main screens have no serious accessibility problems (${theme} theme)`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.addInitScript((t) => {
      localStorage.setItem(
        'stonebystone:prefs',
        JSON.stringify({ state: { theme: t }, version: 1 }),
      );
    }, theme);
    const doc = makeSurveyDocument({ surveyor: 1, cemeteryName: 'Oak Hill', which: [0, 1, 2, 3] });
    const file = testInfo.outputPath('oak-hill.sbs.json');
    await writeFile(file, JSON.stringify(doc));
    await stubTiles(page);
    await page.goto('./');
    await skipWelcome(page);
    await importFile(page, file);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await scan(page, 'home');

    await page.getByRole('list', { name: 'Cemeteries on this device' }).getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Oak Hill');
    await page.getByRole('tab', { name: 'Map' }).click();
    await expect(page.locator('.maplibregl-canvas')).toBeVisible();
    await scan(page, 'cemetery map');
    await page.getByRole('tab', { name: 'Diagram' }).click();
    await scan(page, 'diagram');
    await page.getByRole('tab', { name: 'Setup' }).click();
    await scan(page, 'setup');

    await page.getByRole('tab', { name: 'Diagram' }).click();
    await page.getByRole('button', { name: 'Walk a row' }).click();
    const start = page.getByRole('dialog', { name: 'Walk a row' });
    await scan(page, 'walk start');
    await start.getByRole('radio', { name: 'New row' }).check();
    await start.getByLabel('Row name').fill('W');
    await start.getByRole('button', { name: 'Row start here' }).click();
    await expect(page.getByRole('region', { name: 'Walk a row' })).toBeVisible();
    await scan(page, 'walk a row');
    await page
      .getByRole('region', { name: 'Walk a row' })
      .getByRole('button', { name: 'End walk' })
      .click();

    const id = doc.cemetery.id;
    for (const [path, screen] of [
      ['transcribe', 'transcribe'],
      ['people', 'people'],
      ['progress', 'progress'],
      ['export', 'export'],
    ] as const) {
      await page.goto(`./#/cemetery/${id}/${path}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await scan(page, screen);
    }
    await page.goto('./#/settings');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
    await scan(page, 'settings');
    await page.goto('./#/help');
    await scan(page, 'help');
  });
}

test('the published viewer has no serious accessibility problems', async ({ page }) => {
  const doc = makeSurveyDocument({ surveyor: 1, cemeteryName: 'Oak Hill', which: [0, 1, 2, 3] });
  const catalog = {
    cemeteries: [
      {
        slug: 'oak-hill',
        path: 'us/unknown/oak-hill',
        name: 'Oak Hill',
        stones: 4,
        people: 4,
        photos: 0,
        publishedAt: '2026-01-01T00:00:00Z',
      },
    ],
  };
  await stubTiles(page);
  await page.route('**/data/catalog.json', (r) => r.fulfill({ json: catalog }));
  await page.route('**/data/us/unknown/oak-hill/cemetery.sbs.json', (r) =>
    r.fulfill({
      body: JSON.stringify({ ...doc, manifest: { ...doc.manifest, kind: 'publish' } }),
      contentType: 'application/json',
    }),
  );
  await page.goto('./#/c');
  await expect(page.getByRole('link', { name: /Oak Hill/ })).toBeVisible();
  await scan(page, 'catalog');
  await page.getByRole('link', { name: /Oak Hill/ }).click();
  await expect(page.getByRole('heading', { name: 'Oak Hill' })).toBeVisible();
  await scan(page, 'published cemetery');
  await page.getByRole('searchbox', { name: 'Find a name' }).fill('pettigrew');
  await page.getByRole('list', { name: 'Names found' }).getByRole('button').first().click();
  await expect(page.getByTestId('published-stone')).toBeVisible();
  await scan(page, 'published stone');
});
