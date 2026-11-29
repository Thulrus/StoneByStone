import { expect, test } from 'vitest';
import { defaultCemeterySettings } from '../../domain';
import { freshStore } from '../test/helpers';
import { collectArchive } from './export';
import { readSbsJson } from './parse';
import { publicArchive } from './publish';
import { writeSbsJson } from './sbs';

test('the public archive drops hidden people, notes, history and tombstones, and validates', async () => {
  const { store } = await freshStore();
  const cem = await store.cemeteries.create({
    name: 'Oak Hill',
    contributors: [store.device.contributorId],
    settings: defaultCemeterySettings(),
    legacy: { v1Id: 'old' },
  });
  const cemeteryId = cem.id;
  const a = await store.monuments.create({
    cemeteryId,
    kind: 'headstone',
    inscription: { text: 'JOHN PECK 1890 / MARY 1960' },
    notes: 'ask the sexton',
  });
  const b = await store.monuments.create({ cemeteryId, kind: 'headstone', notes: 'tilted' });
  const gone = await store.monuments.create({ cemeteryId, kind: 'headstone' });
  await store.monuments.delete(gone.id);
  await store.persons.create({
    cemeteryId,
    monumentId: a.id,
    name: { given: 'John', surname: 'Peck' },
    death: { original: '1890', y: 1890 },
    sources: [{ kind: 'stone', note: 'private' }],
  });
  await store.persons.create({
    cemeteryId,
    monumentId: a.id,
    name: { given: 'Mary', surname: 'Peck' },
    birth: { original: '1960', y: 1960 },
  });
  await store.persons.create({
    cemeteryId,
    monumentId: b.id,
    name: { given: 'Eli', surname: 'Root' },
    death: { original: '2015', y: 2015 },
  });
  const { archive, binaries } = await collectArchive(store, cemeteryId);
  const now = new Date(Date.UTC(2026, 0, 1));
  const out = publicArchive(archive, binaries, { now, recentYears: 25 });

  expect(out.report).toEqual({
    stones: 2,
    people: 1,
    photos: 0,
    hidden: { living: 1, recent: 1 },
    withheld: 2,
  });
  const text = writeSbsJson(out.archive);
  expect(text).not.toMatch(/Mary|MARY|Eli|sexton|tilted|private|old/);
  expect(out.archive.manifest.kind).toBe('publish');
  expect(out.archive.data.history).toEqual([]);
  const back = readSbsJson(text);
  expect(back.data.persons.map((p) => p.name.given)).toEqual(['John']);
  // Without the recent-burial filter, Eli and his stone's text stay.
  expect(publicArchive(archive, binaries, { now }).report.people).toBe(2);
});
