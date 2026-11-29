import { describe, expect, test } from 'vitest';
import { defaultCemeterySettings } from './defaults';
import {
  cemeteryCentroid,
  cemeteryNameKey,
  knownCemetery,
  suggestCemeteries,
} from './cemetery-match';
import type { Cemetery } from './types';

const cem = (id: string, name: string, extra: Partial<Cemetery> = {}): Cemetery => ({
  id,
  name,
  contributors: [],
  settings: defaultCemeterySettings(),
  stamps: {},
  ...extra,
});
const at = (lng: number, lat: number) => ({ location: { lng, lat } });

describe('cemetery matching', () => {
  test('name keys drop the generic words', () => {
    expect(cemeteryNameKey('The Old Oak Hill Burying Ground')).toBe('oak hill');
    expect(cemeteryNameKey('St. Mary’s Churchyard')).toBe('saint mary s');
    expect(cemeteryNameKey('Cemetery')).toBe('cemetery');
  });

  test('suggests a nearby cemetery with a similar name, best first', () => {
    const local = [
      cem('a', 'Oak Hill Cemetery', at(-72.5, 43.6)),
      cem('b', 'Oak Hill Burying Ground', at(-72.5, 43.603)), // ~330 m
      cem('c', 'Riverside Cemetery', at(-72.5, 43.6)),
      cem('d', 'Oak Hill Cemetery', at(-72.6, 43.6)), // 8 km away
    ];
    const found = suggestCemeteries(cem('x', 'Oak Hill', at(-72.5001, 43.6)), local);
    expect(found.map((s) => s.cemetery.id)).toEqual(['a', 'b']);
    expect(found[0]?.distanceKm).toBeLessThan(0.05);
  });

  test('word order does not matter; without locations only near-identical names count', () => {
    const local = [cem('a', 'Center Cemetery, Reading'), cem('b', 'Reading Hill')];
    expect(
      suggestCemeteries(cem('x', 'Reading Center Cemetery'), local).map((s) => s.cemetery.id),
    ).toEqual(['a']);
  });

  test('uses the boundary centre when there is no location', () => {
    const boundary = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [0, 0],
          [2, 0],
          [2, 2],
          [0, 2],
          [0, 0],
        ],
      ],
    };
    expect(cemeteryCentroid({ boundary })).toEqual({ lng: 1, lat: 1 });
  });

  test('a cemetery is known by its id or an alias in either direction', () => {
    const local = [cem('a', 'Oak Hill', { aliases: ['x'] }), cem('b', 'Elm')];
    expect(knownCemetery({ id: 'x' }, local)?.id).toBe('a');
    expect(knownCemetery({ id: 'y', aliases: ['b'] }, local)?.id).toBe('b');
    expect(knownCemetery({ id: 'z' }, local)).toBeUndefined();
  });
});
