import { unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { defaultCemeterySettings } from '../domain';
import { readSbsJson } from './format/parse';
import { addPhoto } from './photos';
import { buildPublishBundle, type Shrink } from './publish-bundle';
import { freshStore } from './test/helpers';

const jpeg = (n: number) => new Blob([new Uint8Array(n).fill(7)], { type: 'image/jpeg' });

test('the bundle unpacks into data/<country>/<region>/<slug>/ with shrunk photos', async () => {
  const { store } = await freshStore();
  const cem = await store.cemeteries.create({
    name: 'Oak Hill',
    country: 'US',
    adminAreas: ['Vermont', 'Windsor County'],
    contributors: [store.device.contributorId],
    settings: defaultCemeterySettings(),
  });
  const kept = await store.monuments.create({ cemeteryId: cem.id, kind: 'headstone' });
  const held = await store.monuments.create({ cemeteryId: cem.id, kind: 'headstone' });
  await store.persons.create({
    cemeteryId: cem.id,
    monumentId: held.id,
    name: { given: 'Mary' },
    birth: { original: '1970', y: 1970 },
  });
  const photo = { role: 'front' as const, width: 4000, height: 3000, sha256: 'x' };
  const a = await addPhoto(store, {
    ...photo,
    monumentId: kept.id,
    full: jpeg(900),
    thumb: jpeg(9),
  });
  await addPhoto(store, { ...photo, monumentId: held.id, full: jpeg(800), thumb: jpeg(8) });
  const seen: number[] = [];
  const shrink: Shrink = async (blob, maxPx, maxBytes) => {
    seen.push(maxPx, maxBytes);
    return { blob: new Blob([new Uint8Array(blob.size / 3)]), width: 1200, height: 900 };
  };

  const bundle = await buildPublishBundle(store, cem.id, { slug: 'Oak Hill!', shrink });
  expect(bundle.dir).toBe('us/vermont/oak-hill');
  expect(bundle.file.name).toBe('oak-hill-publish.zip');
  expect(seen).toEqual([1200, 200_000]);
  const files = unzipSync(new Uint8Array(await bundle.file.arrayBuffer()));
  const base = 'data/us/vermont/oak-hill/';
  expect(Object.keys(files).sort()).toEqual(
    [
      `${base}README.txt`,
      `${base}cemetery.sbs.json`,
      `${base}photos/${a.id}.jpg`,
      `${base}thumbs/${a.id}.jpg`,
    ].sort(),
  );
  expect(files[`${base}photos/${a.id}.jpg`]?.length).toBe(300);
  const doc = readSbsJson(new TextDecoder().decode(files[`${base}cemetery.sbs.json`]));
  expect(doc.manifest.kind).toBe('publish');
  expect(doc.data.photos).toMatchObject([{ id: a.id, width: 1200, height: 900, bytes: 300 }]);
  expect(doc.data.persons).toEqual([]);
  expect(bundle.report.hidden.living).toBe(1);
});
