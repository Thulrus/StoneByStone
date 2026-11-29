import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { makeStonesDocument } from '../fixtures/stones';
import { dismissToasts, importFile, skipWelcome, stubTiles } from './helpers';

/** Six stones in three rows: row 1 in North, row 2 in South, row 3 in no section. */
function sectionedDocument() {
  const doc = makeStonesDocument({ rows: 3, perRow: 2 });
  const stamp = Object.values(doc.data.rows[0]?.stamps ?? {})[0];
  if (!stamp) throw new Error('fixture has no stamps');
  const { cemeteryId } = doc.manifest;
  const section = (n: number, name: string) => ({
    id: `0193f1c2-0000-7000-8000-00000000050${n}`,
    cemeteryId,
    createdAt: stamp.hlc,
    name,
    order: n,
    stamps: { name: stamp, order: stamp },
  });
  const sections = [section(1, 'North'), section(2, 'South')];
  doc.data.sections = sections as never[];
  doc.data.rows.forEach((r, i) => {
    const s = sections[i];
    if (!s) return;
    Object.assign(r, { sectionId: s.id, stamps: { ...r.stamps, sectionId: stamp } });
    for (const m of doc.data.monuments) {
      if (m.address.rowId === r.id) Object.assign(m.address, { sectionId: s.id });
    }
  });
  return doc;
}

/** Live stones straight from IndexedDB. */
async function stoneCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('stonebystone');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('monuments').objectStore('monuments').getAll();
          req.onsuccess = () => {
            resolve((req.result as { deleted?: unknown }[]).filter((s) => !s.deleted).length);
            open.result.close();
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

// Plain downloads: no folder picker, no share sheet.
const plainDownloads = () => {
  Reflect.deleteProperty(window, 'showDirectoryPicker');
  Reflect.deleteProperty(Navigator.prototype, 'canShare');
};

test('per-section files: back up part by part, then rebuild on a new device', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(60_000);
  const source = testInfo.outputPath('sectioned.sbs.json');
  await writeFile(source, JSON.stringify(sectionedDocument()));
  await page.addInitScript(plainDownloads);
  await stubTiles(page);
  await page.goto('./');
  await skipWelcome(page);
  await importFile(page, source);
  const indicator = page.getByRole('button', { name: /not backed up/ });
  await expect(indicator).toHaveText(/6 not backed up/);

  await page.getByRole('list', { name: 'Cemeteries on this device' }).getByRole('link').click();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('link', { name: /^Export and print/ }).click();
  const card = page.getByRole('listitem').filter({ hasText: 'StoneByStone file, whole or by' });
  const picker = card.getByTestId('section-picker');
  await expect(picker.getByRole('radio', { name: 'Whole cemetery' })).toBeChecked();
  const whole = await picker.getByTestId('section-estimate').textContent();

  const files: string[] = [];
  const save = async (name: RegExp) => {
    await card.getByRole('button', { name: 'Make file' }).click();
    await expect(card.getByTestId('section-file-size')).toBeVisible();
    const [d] = await Promise.all([
      page.waitForEvent('download'),
      card.getByRole('button', { name: 'Save file' }).click(),
    ]);
    expect(d.suggestedFilename()).toMatch(name);
    const path = testInfo.outputPath(d.suggestedFilename());
    await d.saveAs(path);
    files.push(path);
    await dismissToasts(page);
  };

  await picker.getByRole('radio', { name: 'Some sections' }).click();
  await expect(card.getByRole('button', { name: 'Make file' })).toBeDisabled();
  await picker.getByRole('checkbox', { name: /North/ }).check();
  await expect(picker.getByRole('checkbox', { name: 'North (2 stones)' })).toBeChecked();
  await expect(picker.getByTestId('section-estimate')).not.toHaveText(whole ?? '');
  await save(/^performance-test-6-stones-north-\d{4}-\d\d-\d\d\.sbs$/);
  await expect(indicator).toHaveText(/4 not backed up/);

  await picker.getByRole('checkbox', { name: /North/ }).uncheck();
  await picker.getByRole('checkbox', { name: /South/ }).check();
  await picker.getByRole('checkbox', { name: /No section/ }).check();
  await save(/^performance-test-6-stones-sections-.*\.sbs$/);
  await expect(indicator).toHaveCount(0);

  // A fresh device: the first file imports, the second merges in, and both again change nothing.
  const fresh = await browser.newContext({
    ...(testInfo.project.use as object),
    serviceWorkers: 'block',
  });
  const other = await fresh.newPage();
  await stubTiles(other);
  await other.goto('./');
  await skipWelcome(other);
  const [first, second] = files;
  if (!first || !second) throw new Error('expected two files');
  await importFile(other, first);
  expect(await stoneCount(other)).toBe(2);

  const dialog = other.getByRole('dialog');
  const summary = dialog.getByTestId('merge-summary');
  const merged = other
    .getByRole('region', { name: /Notifications/ })
    .getByRole('listitem')
    .filter({ hasText: 'Merged into' });
  const merge = async (file: string, newStones: number) => {
    await other.getByTestId('import-input').setInputFiles(file);
    await expect(summary).toContainText(`${newStones} new stone`);
    await expect(summary).not.toContainText('likely');
    await dialog.getByRole('button', { name: 'Merge' }).click();
    await expect(merged).toBeVisible();
    await expect(dialog).toHaveCount(0);
    const text = await merged.textContent();
    await dismissToasts(other);
    return text;
  };
  await merge(second, 4);
  expect(await stoneCount(other)).toBe(6);
  await expect(other.getByRole('list', { name: 'Cemeteries on this device' })).toContainText(
    '6 stones',
  );
  for (const f of files) expect(await merge(f, 0)).toContain('0 new, 0 updated');
  expect(await stoneCount(other)).toBe(6);
  await fresh.close();
});
