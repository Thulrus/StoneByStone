import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { makeSurveyDocument, slotAt } from '../fixtures/surveys';
import { dismissToasts, importFile, skipWelcome, stubTiles } from './helpers';

interface Stone {
  id: string;
  cemeteryId: string;
  deleted?: unknown;
  position?: { lng: number; lat: number; source: string };
  address?: { rowIndex?: number };
}

/** Live stones straight from IndexedDB. */
async function stones(page: Page): Promise<Stone[]> {
  return page.evaluate(
    () =>
      new Promise<Stone[]>((resolve, reject) => {
        const open = indexedDB.open('stonebystone');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('monuments').objectStore('monuments').getAll();
          req.onsuccess = () => {
            resolve((req.result as Stone[]).filter((s) => !s.deleted));
            open.result.close();
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

/** Metres between two lng/lat points (flat-earth; fine at this scale). */
const metres = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111_000);

const mergeToast = (page: Page) =>
  page
    .getByRole('region', { name: /Notifications/ })
    .getByRole('listitem')
    .filter({ hasText: 'Merged into Oak Hill' });

test('combine two partial surveys: duplicates resolved, positions aligned, re-import a no-op', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  // Ada surveyed stones 1–6, Bea stones 5–10 with her phone 2 m east and 3 m north.
  const mine = testInfo.outputPath('ada.sbs.json');
  const theirs = testInfo.outputPath('bea.sbs.json');
  await writeFile(
    mine,
    JSON.stringify(
      makeSurveyDocument({ surveyor: 1, cemeteryName: 'Oak Hill', which: [0, 1, 2, 3, 4, 5] }),
    ),
  );
  await writeFile(
    theirs,
    JSON.stringify(
      makeSurveyDocument({
        surveyor: 2,
        cemeteryName: 'Oak Hill Cemetery',
        which: [4, 5, 6, 7, 8, 9],
        offset: [2, 3],
        abbreviate: [5],
      }),
    ),
  );
  // No share sheet here, so Share downloads the file.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  await stubTiles(page);
  await page.goto('./');
  await skipWelcome(page);
  await importFile(page, mine);

  // Bea's file: a different cemetery id, so the app asks whether it is the same one.
  await page.getByTestId('import-input').setInputFiles(theirs);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: /Oak Hill/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Same cemetery' }).click();
  const summary = dialog.getByTestId('merge-summary');
  await expect(summary).toContainText('4 new stones');
  await expect(summary).toContainText('2 stones likely recorded by both of you');

  await dialog.getByRole('button', { name: 'Review matches' }).click();
  await expect(dialog.getByTestId('merge-match')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Accept all likely (2)' }).click();
  await dialog.getByRole('button', { name: 'Back to summary' }).click();
  await expect(summary).toContainText('Their positions will be lined up with yours (3.6 m off)');

  await dialog.getByRole('button', { name: 'Review alignment' }).click();
  await expect(dialog.getByTestId('merge-align')).toContainText('Lined up, they are 0 m apart');
  await expect(dialog.getByRole('checkbox', { name: /Line their positions up/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Back to summary' }).click();
  await dialog.getByRole('button', { name: 'Merge' }).click();
  await expect(mergeToast(page)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await dismissToasts(page);

  const list = page.getByRole('list', { name: 'Cemeteries on this device' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('10 stones');
  const after = await stones(page);
  expect(after).toHaveLength(10);
  for (const s of after) {
    const slot = (s.address?.rowIndex ?? 0) - 1;
    const p = s.position ?? { lng: 0, lat: 0 };
    expect(metres([p.lng, p.lat], slotAt(slot))).toBeLessThan(0.5);
  }
  expect(after.filter((s) => s.position?.source === 'aligned')).toHaveLength(4);

  // The same file again: known by alias now, so straight to the summary, and nothing changes.
  await page.getByTestId('import-input').setInputFiles(theirs);
  await expect(summary).toContainText('0 new stones');
  await expect(summary).not.toContainText('likely');
  await dialog.getByRole('button', { name: 'Merge' }).click();
  await expect(mergeToast(page)).toContainText('0 new, 0 updated');
  await dismissToasts(page);
  expect(await stones(page)).toEqual(after);

  // Share the combined survey back: here it downloads as one .sbs.
  await list.getByRole('button', { name: 'Share Oak Hill' }).click();
  const share = page.getByRole('dialog');
  await expect(share.getByTestId('share-size')).toContainText('File size:');
  const download = page.waitForEvent('download');
  await share.getByRole('button', { name: 'Send' }).click();
  expect((await download).suggestedFilename()).toMatch(/^oak-hill-.*\.sbs$/);
  await expect(
    page
      .getByRole('region', { name: /Notifications/ })
      .getByRole('listitem')
      .filter({ hasText: 'Send this file to the other device' }),
  ).toBeVisible();
});
