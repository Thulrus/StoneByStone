import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFile, writeFile } from 'node:fs/promises';
import { makeSurveyDocument, slotAt } from '../fixtures/surveys';
import { importFile, skipWelcome, stubTiles } from './helpers';

test('publish a survey, then browse it and walk to a grave in a fresh browser', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  // The surveyor's device: import a survey and make the publish bundle.
  const doc = makeSurveyDocument({ surveyor: 1, cemeteryName: 'Oak Hill', which: [0, 1, 2, 3] });
  // A surviving spouse carved ahead of time on the second stone.
  doc.data.persons.push({
    ...(doc.data.persons[1] as object),
    id: '0193f1c2-a005-7000-8000-0000000000ff',
    name: { given: 'Martha', surname: 'Whitcomb' },
    death: undefined,
    birth: { original: '1961', y: 1961 },
  } as never);
  const source = testInfo.outputPath('oak-hill.sbs.json');
  await writeFile(source, JSON.stringify(doc));
  await stubTiles(page);
  await page.goto('./');
  await skipWelcome(page);
  await importFile(page, source);
  await page.getByRole('list', { name: 'Cemeteries on this device' }).getByRole('link').click();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('link', { name: /^Export and print/ }).click();
  const make = page.getByRole('button', { name: 'Download publish bundle' });
  await expect(make).toBeDisabled();
  await page.getByRole('checkbox', { name: /I have the right/ }).check();
  const [download] = await Promise.all([page.waitForEvent('download'), make.click()]);
  expect(download.suggestedFilename()).toBe('oak-hill-publish.zip');
  await expect(page.getByRole('status')).toContainText('1 possibly living');
  const zip = testInfo.outputPath('bundle.zip');
  await download.saveAs(zip);
  const files = unzipSync(new Uint8Array(await readFile(zip)));
  const base = 'data/us/unknown/oak-hill/';
  const published = new TextDecoder().decode(files[`${base}cemetery.sbs.json`]);
  expect(published).not.toContain('Martha');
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

  // A visitor: a new browser profile with no app data, standing 30 m south of stone 3.
  const [lng, lat] = slotAt(2);
  const visitor = await browser.newContext({
    ...(testInfo.project.use as object),
    serviceWorkers: 'block',
    permissions: ['geolocation'],
    geolocation: { longitude: lng, latitude: lat - 30 / 111_000, accuracy: 3 },
  });
  const v = await visitor.newPage();
  await stubTiles(v);
  await v.route('**/data/catalog.json', (r) => r.fulfill({ json: catalog }));
  await v.route(`**/${base}cemetery.sbs.json`, (r) =>
    r.fulfill({ body: published, contentType: 'application/json' }),
  );
  await v.goto('./#/c');
  await v.getByRole('link', { name: /Oak Hill/ }).click();
  await expect(v.getByRole('heading', { name: 'Oak Hill' })).toBeVisible();
  await v.getByRole('searchbox', { name: 'Find a name' }).fill('pettigrew');
  await v.getByRole('list', { name: 'Names found' }).getByRole('button').first().click();
  const sheet = v.getByTestId('published-stone');
  await expect(sheet).toContainText('William Pettigrew');
  await expect(v.getByText('Row 1, stone 2 of 4 from the east end')).toBeVisible();
  const link = v.url();
  expect(link).toMatch(/#\/c\/oak-hill\/0193f1c2-a004-/);

  // The grave link opens straight on the stone, and "Take me there" walks to it.
  const again = await visitor.newPage();
  await stubTiles(again);
  await again.route('**/data/catalog.json', (r) => r.fulfill({ json: catalog }));
  await again.route(`**/${base}cemetery.sbs.json`, (r) =>
    r.fulfill({ body: published, contentType: 'application/json' }),
  );
  await again.goto(link);
  await expect(again.getByTestId('published-stone')).toContainText('William Pettigrew');
  await again.getByRole('button', { name: 'Take me there' }).click();
  const nav = again.getByTestId('take-me-there');
  await expect(nav).toContainText('30 m');
  await expect(nav).toContainText('Head north');
  await visitor.setGeolocation({ longitude: lng, latitude: lat - 1 / 111_000, accuracy: 3 });
  await expect(nav).toContainText("You're there");
  await visitor.close();
});
