// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { defaultCemeterySettings } from '../domain';
import { sha256Hex } from './hash';
import { importArchive } from './format/import';
import { readSbs } from './format/sbs';
import { buildPacket, hlcAt, lastShared, noteShared } from './packet';
import { freshStore } from './test/helpers';

const jpeg = (seed: number, size: number) =>
  new Blob([Uint8Array.from({ length: size }, (_, i) => (i * seed + (i >> 7)) % 251)], {
    type: 'image/jpeg',
  });

/** 200 stones, each with a person and a 40 kB photo. */
async function surveyed() {
  const ctx = await freshStore();
  const { store } = ctx;
  const cem = await store.cemeteries.create({
    name: 'Oak Hill',
    contributors: [store.device.contributorId],
    settings: defaultCemeterySettings(),
  });
  const stones = [];
  for (let i = 0; i < 200; i++) {
    const m = await store.monuments.create({
      cemeteryId: cem.id,
      kind: 'headstone',
      position: { lng: -72.5 + i * 1e-5, lat: 43.6, accuracyM: 3, source: 'gps' },
      inscription: { text: `IN MEMORY OF STONE ${i}` },
    });
    await store.persons.create({
      cemeteryId: cem.id,
      monumentId: m.id,
      name: { given: 'John', surname: `Root${i}` },
    });
    const full = jpeg(i + 3, 40_000);
    const p = await store.photos.create({
      cemeteryId: cem.id,
      monumentId: m.id,
      role: 'front',
      width: 1600,
      height: 1200,
      bytes: full.size,
      sha256: await sha256Hex(full),
    });
    await store.photos.putBlobs(p.id, full, jpeg(i + 5, 2_000));
    stones.push(m);
  }
  return { ...ctx, cem, stones };
}

describe('share packets', () => {
  test('a packet holds only the changes since the last share and is much smaller', async () => {
    const a = await surveyed();
    const full = await buildPacket(a.store, a.cem.id, { photos: true });
    await noteShared(a.store, a.cem.id, full.at);
    a.advance(60_000);
    await a.store.monuments.update(a.stones[3]!.id, { material: 'slate' });
    await a.store.monuments.delete(a.stones[4]!.id);
    await a.store.persons.create({
      cemeteryId: a.cem.id,
      monumentId: a.stones[5]!.id,
      name: { given: 'Mary', surname: 'Root' },
    });

    const since = await lastShared(a.store, a.cem.id);
    const packet = await buildPacket(a.store, a.cem.id, { since, photos: true });
    expect(packet.archive.manifest.kind).toBe('packet');
    expect(packet.archive.manifest.since).toBe(since);
    expect(packet.archive.data.monuments.map((m) => m.id).sort()).toEqual(
      [a.stones[3]!.id, a.stones[4]!.id].sort(),
    );
    expect(packet.archive.data.persons).toHaveLength(1);
    expect(packet.archive.data.photos).toHaveLength(0);
    expect(packet.records).toBe(3);
    expect(packet.blob.size * 50).toBeLessThan(full.blob.size);

    // A device that has the full export ends up with the same records.
    const b = await freshStore();
    const first = await readSbs(full.blob);
    await importArchive(b.store, first.archive, first.binaries);
    const next = await readSbs(packet.blob);
    await importArchive(b.store, next.archive, next.binaries);
    expect(await b.db.monuments.get(a.stones[3]!.id)).toMatchObject({ material: 'slate' });
    expect((await b.db.monuments.get(a.stones[4]!.id))?.deleted).toBeDefined();
    expect(await b.db.persons.count()).toBe(201);
  });

  test('records merged in from someone else after the last share travel too', async () => {
    const a = await surveyed();
    const shared = await buildPacket(a.store, a.cem.id);
    await noteShared(a.store, a.cem.id, shared.at, 'friend');
    // Someone else's edit from last year, merged in after the share: its stamp is older.
    const { archive } = await readSbs(shared.blob);
    const stone = archive.data.monuments.find((m) => m.id === a.stones[9]!.id)!;
    const old = { hlc: hlcAt(new Date(Date.UTC(2025, 0, 1))), by: 'friend' };
    archive.data.monuments = [
      { ...stone, carver: 'J. Stevens', stamps: { ...stone.stamps, carver: old } },
    ];
    a.advance(60_000);
    await importArchive(a.store, archive);

    const since = await lastShared(a.store, a.cem.id, 'friend');
    expect(since).toBe(shared.at);
    const packet = await buildPacket(a.store, a.cem.id, { since });
    expect(packet.archive.data.monuments.map((m) => m.id)).toContain(a.stones[9]!.id);
  });

  test('without full-size photos only thumbnails travel', async () => {
    const a = await surveyed();
    a.advance(1000);
    const since = a.store.device.clock.now();
    a.advance(1000);
    const full = jpeg(99, 40_000);
    const p = await a.store.photos.create({
      cemeteryId: a.cem.id,
      monumentId: a.stones[0]!.id,
      role: 'back',
      width: 10,
      height: 10,
      bytes: full.size,
      sha256: await sha256Hex(full),
    });
    await a.store.photos.putBlobs(p.id, full, jpeg(98, 2_000));
    const light = await readSbs((await buildPacket(a.store, a.cem.id, { since })).blob);
    expect([...light.binaries.photos.keys()]).toEqual([]);
    expect([...light.binaries.thumbs.keys()]).toEqual([p.id]);
    expect(light.archive.manifest.photoQuality).toBe(0);
  });
});
