import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { makeStonesDocument } from '../fixtures/stones';
import { importFile, skipWelcome, stubTiles } from './helpers';

// Desk mode is the desktop workflow (plan §9, §17); phones have no keyboard to test.
test.skip(({ isMobile }) => isMobile, 'keyboard-only checks run on desktop');

/** Press Tab until `done` holds, up to `max` times; returns how many presses it took. */
async function tabUntil(page: Page, done: () => Promise<boolean>, max = 60, back = false) {
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    if (await done()) return i;
  }
  throw new Error(`focus never got there in ${max} presses`);
}

const focusedIs = (page: Page, test: (el: Element) => boolean) =>
  page.evaluate(`(${test.toString()})(document.activeElement)`) as Promise<boolean>;

test('desk mode by keyboard only: queue, form, save & next, verify, no traps', async ({
  page,
}, testInfo) => {
  // One row of 4: stones 3 and 4 are transcribed (4 also verified); none has a photo.
  const file = testInfo.outputPath('desk.sbs.json');
  await writeFile(file, JSON.stringify(makeStonesDocument({ rows: 1, perRow: 4 })));
  await stubTiles(page);
  await page.goto('./');
  await skipWelcome(page);
  await importFile(page, file);
  const id = makeStonesDocument({ rows: 1, perRow: 1 }).cemetery.id;
  await page.goto(`./#/cemetery/${id}/transcribe`);

  const form = page.getByRole('form', { name: 'Transcription' });
  const heading = form.getByRole('heading', { level: 2 });
  const box = form.getByLabel('Inscription, as carved');
  const show = page.getByLabel('Show');
  await expect(page.getByText('No stones in this list.')).toBeVisible();

  // The queue filter by arrow keys: "No photo yet" is the next choice.
  await show.focus();
  await page.keyboard.press('ArrowDown');
  await expect(show).toHaveValue('located');
  await expect(heading).toHaveText('Row 1, stone 1');
  await box.focus();
  await page.keyboard.type('JOHN SMITH');

  // Tab through the form to Save & next and press it.
  await tabUntil(page, () =>
    focusedIs(page, (el) => el.tagName === 'BUTTON' && el.textContent === 'Save & next'),
  );
  await page.keyboard.press('Enter');
  await expect(heading).toHaveText('Row 1, stone 2');
  await expect(box).toBeFocused();

  // Now the transcribed stones: stone 1 (just saved) and stone 3.
  await show.focus();
  await page.keyboard.press('ArrowDown');
  await expect(show).toHaveValue('transcribed');
  await expect(heading).toHaveText('Row 1, stone 1');
  await expect(box).toHaveValue('JOHN SMITH');

  // Verify with the shortcut from inside the form, twice, to the end of the list.
  await box.focus();
  await page.keyboard.press('Control+Shift+Enter');
  await expect(heading).toHaveText('Row 1, stone 3');
  await box.focus();
  await page.keyboard.press('Control+Shift+Enter');
  await expect(page.getByText("That's the end of the list.")).toBeVisible();

  // No trap: Tab from the filter leaves the page content and comes round again.
  await show.focus();
  const presses = await tabUntil(page, () =>
    focusedIs(page, (el) => el === document.body || !!el.closest('nav, header')),
  );
  expect(presses).toBeGreaterThan(0);
});

test('dialogs keep focus inside and give it back on close', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('one.sbs.json');
  await writeFile(file, JSON.stringify(makeStonesDocument({ rows: 1, perRow: 2 })));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  await stubTiles(page);
  await page.goto('./');
  await skipWelcome(page);
  await importFile(page, file);

  const trigger = page.getByRole('button', { name: /^Share / });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await focusedIs(page, (el) => !!el.closest('[role="dialog"]'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
