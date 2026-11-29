// @vitest-environment node
import { expect, test } from 'vitest';
import { makeStonesDocument } from '../../../tests/fixtures/stones';
import { freshStore } from '../test/helpers';
import { emptyBinaries } from './archive';
import { importArchive } from './import';
import { readSbsJson } from './parse';

test('the synthetic stones fixture is a valid .sbs.json that imports', async () => {
  const doc = makeStonesDocument({ rows: 4, perRow: 5 });
  const archive = readSbsJson(JSON.stringify(doc));
  const { store } = await freshStore();
  await importArchive(store, archive);
  const stones = await store.monuments.listByCemetery(doc.cemetery.id);
  expect(stones).toHaveLength(20);
  // Status is re-derived on import; "photographed" needs photo records, which this has none of.
  expect(new Set(stones.map((s) => s.status))).toEqual(
    new Set(['located', 'transcribed', 'verified']),
  );
});

test('the two-surveyor fixture is valid and merges', async () => {
  const { makeSurveyDocument } = await import('../../../tests/fixtures/surveys');
  const { planMerge } = await import('../merge/plan');
  const mine = makeSurveyDocument({
    surveyor: 1,
    cemeteryName: 'Oak Hill',
    which: [0, 1, 2, 3, 4, 5],
  });
  const theirs = makeSurveyDocument({
    surveyor: 2,
    cemeteryName: 'Oak Hill Cemetery',
    which: [4, 5, 6, 7, 8, 9],
    offset: [2, 3],
    abbreviate: [5],
  });
  const { store } = await freshStore();
  await importArchive(store, readSbsJson(JSON.stringify(mine)));
  const archive = readSbsJson(JSON.stringify(theirs));
  const plan = await planMerge(store, archive, emptyBinaries(), mine.cemetery.id);
  expect(plan.summary).toMatchObject({ newStones: 4, likely: 2 });
});
