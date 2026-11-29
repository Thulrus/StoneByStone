import { expect, test } from 'vitest';
import type { Cemetery } from '../../domain';
import type { Manifest } from './archive';
import { buildCatalog, catalogEntry, pathSlug, publishDir } from './catalog';

test('slugs and folders are plain ASCII words', () => {
  expect(pathSlug("St. Mary's Église")).toBe('st-mary-s-eglise');
  expect(pathSlug('')).toBe('unknown');
  expect(publishDir({ country: 'US', adminAreas: ['New York', 'Kings'] }, 'Green-Wood')).toBe(
    'us/new-york/green-wood',
  );
  expect(publishDir({}, 'x')).toBe('unknown/unknown/x');
});

test('entries come from the manifest and cemetery; slugs must be unique', () => {
  const manifest = {
    createdAt: '2026-11-01T00:00:00.000Z',
    counts: { monuments: 3, persons: 4 },
  } as unknown as Manifest;
  const cemetery = {
    name: 'Oak Hill',
    country: 'US',
    adminAreas: ['Vermont', 'Reading'],
    location: { lng: -72, lat: 43, extra: 1 },
    license: 'CC-BY-4.0',
  } as unknown as Cemetery;
  const e = catalogEntry({ manifest, cemetery }, 'us/vermont/oak-hill');
  expect(e).toEqual({
    slug: 'oak-hill',
    path: 'us/vermont/oak-hill',
    name: 'Oak Hill',
    place: 'Reading, Vermont',
    country: 'US',
    location: { lng: -72, lat: 43 },
    stones: 3,
    people: 4,
    photos: 0,
    license: 'CC-BY-4.0',
    publishedAt: manifest.createdAt,
  });
  const b = { ...e, name: 'Elm', slug: 'elm', path: 'us/vermont/elm' };
  expect(buildCatalog([e, b]).cemeteries.map((c) => c.slug)).toEqual(['elm', 'oak-hill']);
  expect(() => buildCatalog([e, { ...e, path: 'us/maine/oak-hill' }])).toThrow(/oak-hill/);
});
