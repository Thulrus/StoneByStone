// @vitest-environment node
import { liveQuery } from 'dexie';
import { describe, expect, test } from 'vitest';
import { defaultCemeterySettings, type ID } from '../domain';
import { backupMark, backupStatus, cemeteryBackup, markBackedUp } from './backup';
import { importArchive } from './format/import';
import { readSbs } from './format/sbs';
import type { SectionKey } from './format/sections';
import { sha256Hex } from './hash';
import { planMerge } from './merge/plan';
import { buildPacket } from './packet';
import { estimateBytes, sectionChoices } from './section-files';
import { dump, freshStore } from './test/helpers';

const jpeg = (seed: number, size: number) =>
  new Blob([Uint8Array.from({ length: size }, (_, i) => (i * seed) % 251)], {
    type: 'image/jpeg',
  });

/**
 * Two sections with two stones each, one stone with no section, a North stone whose row is in
 * South, a couple across sections, and an index record on no stone.
 */
async function surveyed() {
  const ctx = await freshStore();
  const { store } = ctx;
  const cem = await store.cemeteries.create({
    name: 'Oak Hill',
    contributors: [store.device.contributorId],
    settings: defaultCemeterySettings(),
  });
  const c = { cemeteryId: cem.id };
  const north = await store.sections.create({ ...c, name: 'North', order: 1 });
  const south = await store.sections.create({ ...c, name: 'South', order: 2 });
  const rowN = await store.rows.create({ ...c, sectionId: north.id, label: 'A' });
  const rowS = await store.rows.create({ ...c, sectionId: south.id, label: 'B' });
  const loneRow = await store.rows.create({ ...c, label: 'Z' });
  await store.features.create({ ...c, kind: 'gate', name: 'Main gate' });

  let seed = 1;
  const stone = async (sectionId: ID | undefined, rowId: ID | undefined, surname: string) => {
    const m = await store.monuments.create({
      ...c,
      kind: 'headstone',
      inscription: { text: surname.toUpperCase() },
      ...(sectionId ? { address: { sectionId, ...(rowId ? { rowId } : {}) } } : {}),
    });
    const person = await store.persons.create({
      ...c,
      monumentId: m.id,
      name: { given: 'Ann', surname },
    });
    const full = jpeg(++seed, 30_000);
    const photo = await store.photos.create({
      ...c,
      monumentId: m.id,
      role: 'front',
      width: 1600,
      height: 1200,
      bytes: full.size,
      sha256: await sha256Hex(full),
    });
    await store.photos.putBlobs(photo.id, full, jpeg(++seed, 1_000));
    return { m, person, photo };
  };
  const n1 = await stone(north.id, rowN.id, 'Abbot');
  const n2 = await stone(north.id, rowS.id, 'Baker');
  const s1 = await stone(south.id, rowS.id, 'Carter');
  const s2 = await stone(south.id, undefined, 'Dwyer');
  const lone = await stone(undefined, undefined, 'Eaton');
  await store.rows.update(loneRow.id, { notes: 'by the wall' });
  // A married couple buried in different sections.
  await store.persons.update(n1.person.id, {
    relations: [{ type: 'spouse', personId: s1.person.id }],
  });
  await store.persons.update(s1.person.id, {
    relations: [{ type: 'spouse', personId: n1.person.id }],
  });
  const index = await store.persons.create({ ...c, name: { given: 'Fay', surname: 'Ford' } });
  return { ...ctx, cem, north, south, rowN, rowS, loneRow, n1, n2, s1, s2, lone, index };
}

const ids = (list: { id: ID }[]) => list.map((r) => r.id).sort();

describe('per-section files', () => {
  test('a section file holds that section, its stones, people and photos', async () => {
    const a = await surveyed();
    const p = await buildPacket(a.store, a.cem.id, { photos: true, sections: [a.north.id] });
    const { archive, binaries } = await readSbs(p.blob);
    expect(archive.manifest).toMatchObject({ kind: 'full', sections: [a.north.id] });
    const d = archive.data;
    expect(ids(d.sections)).toEqual(ids([a.north, a.south])); // South: Baker's row is there
    expect(ids(d.rows)).toEqual(ids([a.rowN, a.rowS]));
    expect(ids(d.monuments)).toEqual(ids([a.n1.m, a.n2.m]));
    expect(ids(d.persons)).toEqual(ids([a.n1.person, a.n2.person]));
    expect(ids(d.photos)).toEqual(ids([a.n1.photo, a.n2.photo]));
    expect([...binaries.photos.keys()].sort()).toEqual(ids([a.n1.photo, a.n2.photo]));
    expect(d.features).toHaveLength(1);
    // The spouse in South stays a reference; nothing outside is copied in.
    const abbot = d.persons.find((x) => x.id === a.n1.person.id);
    expect(abbot?.relations).toEqual([{ type: 'spouse', personId: a.s1.person.id }]);
    const inFile = new Set([...d.monuments, ...d.persons, ...d.photos, ...d.rows].map((r) => r.id));
    for (const h of d.history) {
      if (h.entityId !== a.cem.id && h.entityType !== 'feature' && h.entityType !== 'section') {
        expect(inFile.has(h.entityId)).toBe(true);
      }
    }
  });

  test('"No section" holds unsectioned stones and rows and people on no stone', async () => {
    const a = await surveyed();
    const p = await buildPacket(a.store, a.cem.id, { sections: [null] });
    const d = p.archive.data;
    expect(ids(d.monuments)).toEqual([a.lone.m.id]);
    expect(ids(d.rows)).toEqual([a.loneRow.id]);
    expect(ids(d.persons)).toEqual(ids([a.lone.person, a.index]));
    expect(d.sections).toEqual([]);
  });

  test('section files imported one after another rebuild the cemetery; again is a no-op', async () => {
    const a = await surveyed();
    const parts: SectionKey[][] = [[a.south.id], [null], [a.north.id]];
    const files = [];
    for (const sections of parts) {
      files.push(
        await readSbs((await buildPacket(a.store, a.cem.id, { photos: true, sections })).blob),
      );
    }
    const b = await freshStore();
    for (const f of files) await importArchive(b.store, f.archive, f.binaries);
    expect(await dump(b.db)).toEqual(await dump(a.db));
    expect(await b.db.photoBlobs.count()).toBe(5);
    expect(await b.db.photoThumbs.count()).toBe(5);

    for (const f of files) {
      const again = await importArchive(b.store, f.archive, f.binaries);
      expect(again).toMatchObject({ created: 0, updated: 0, photos: 0 });
    }
    expect(await dump(b.db)).toEqual(await dump(a.db));
  });

  test('a section is backed up only when that section was exported', async () => {
    const a = await surveyed();
    expect((await cemeteryBackup(a.store, a.cem.id)).unbacked).toBe(5);
    await markBackedUp(a.store, a.cem.id, backupMark(a.store, a.time.now), [a.north.id]);
    expect((await cemeteryBackup(a.store, a.cem.id)).unbacked).toBe(3);
    a.advance(1000);
    await markBackedUp(a.store, a.cem.id, backupMark(a.store, a.time.now), [a.south.id, null]);
    const all = await cemeteryBackup(a.store, a.cem.id);
    expect(all.unbacked).toBe(0);
    expect(all.last?.at).toBe(a.time.now);

    a.advance(1000);
    await a.store.persons.update(a.s2.person.id, { occupation: 'miller' });
    const one = await cemeteryBackup(a.store, a.cem.id);
    expect(one.unbacked).toBe(1);
    expect(one.last?.at).toBe(a.time.now - 1000); // South's mark

    // A whole-cemetery backup covers every section.
    await markBackedUp(a.store, a.cem.id);
    expect((await cemeteryBackup(a.store, a.cem.id)).unbacked).toBe(0);
  });

  test('choices list sections in order with their stones and a size estimate', async () => {
    const a = await surveyed();
    const choices = await sectionChoices(a.store, a.cem.id);
    expect(choices.map((c) => [c.key, c.name, c.stones])).toEqual([
      [a.north.id, 'North', 2],
      [a.south.id, 'South', 2],
      [null, '', 1],
    ]);
    const north = choices.slice(0, 1);
    expect(north[0]?.photoBytes).toBe(60_000);
    const real = await buildPacket(a.store, a.cem.id, { photos: true, sections: [a.north.id] });
    const guess = estimateBytes(north, true);
    expect(guess).toBeGreaterThan(real.blob.size / 3);
    expect(guess).toBeLessThan(real.blob.size * 3);
    expect(estimateBytes(choices, false)).toBeLessThan(estimateBytes(choices, true));
  });

  test('rebuilding part by part never pairs stones across a section boundary', async () => {
    const a = await surveyed();
    // Abbot (North) and Carter (South) stand side by side on the boundary, both "Ann".
    const at = { lng: -72.5, lat: 43.6, accuracyM: 2, source: 'gps' as const };
    await a.store.monuments.update(a.n1.m.id, { position: at, inscription: { text: 'ANN' } });
    await a.store.monuments.update(a.s1.m.id, {
      position: { ...at, lng: at.lng + 1e-5 },
      inscription: { text: 'ANN' },
    });
    await a.store.persons.update(a.s1.person.id, { name: { given: 'Ann', surname: 'Abbot' } });
    const file = async (sections: SectionKey[]) =>
      readSbs((await buildPacket(a.store, a.cem.id, { photos: true, sections })).blob);
    const b = await freshStore();
    const north = await file([a.north.id]);
    await importArchive(b.store, north.archive, north.binaries);

    const south = await file([a.south.id]);
    const plan = await planMerge(b.store, south.archive, south.binaries, a.cem.id);
    expect(plan.summary).toMatchObject({ newStones: 2, likely: 0, possible: 0, conflicts: 0 });

    // Without the section list, the same file would offer Abbot as a match for Carter.
    const { sections: _parts, ...manifest } = south.archive.manifest;
    const plain = { ...south.archive, manifest };
    const loose = await planMerge(b.store, plain, south.binaries, a.cem.id);
    expect(loose.summary.likely + loose.summary.possible).toBeGreaterThan(0);
  });

  test('the live backup count follows section marks and later edits', async () => {
    const a = await surveyed();
    const seen: number[] = [];
    const sub = liveQuery(() => backupStatus(a.store)).subscribe((s) =>
      seen.push(s[0]?.unbacked ?? -1),
    );
    const settle = () => new Promise((r) => setTimeout(r, 100));
    await settle();
    await markBackedUp(a.store, a.cem.id, backupMark(a.store, a.time.now), [a.north.id]);
    await settle();
    await markBackedUp(a.store, a.cem.id, backupMark(a.store, a.time.now), [a.south.id, null]);
    await settle();
    a.advance(1000);
    await a.store.monuments.update(a.s2.m.id, { material: 'slate' });
    await settle();
    sub.unsubscribe();
    expect(seen).toEqual([5, 3, 0, 1]);
  });
});
