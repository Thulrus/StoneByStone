import { expect, test } from 'vitest';
import { applyPrivacy, guessLiving, hiddenReason, isPossiblyLiving } from './privacy';
import type { FuzzyDate, Monument, Person, Photo } from './types';

const now = new Date(Date.UTC(2026, 5, 1));
const y = (year: number, y2?: number): FuzzyDate => ({ original: String(year), y: year, y2 });
const person = (id: string, over: Partial<Person> = {}) => ({ id, name: {}, ...over }) as Person;

test('a birth within 100 years and no death is possibly living', () => {
  expect(guessLiving(person('a', { birth: y(1950) }), now)).toBe(true);
  expect(guessLiving(person('a', { birth: y(1920) }), now)).toBe(false);
  expect(guessLiving(person('a', { birth: y(1950), death: y(2001) }), now)).toBe(false);
  expect(guessLiving(person('a', { birth: y(1950), burial: y(2001) }), now)).toBe(false);
  expect(guessLiving(person('a'), now)).toBe(false);
  // A range counts by its later end.
  expect(guessLiving(person('a', { birth: y(1920, 1930) }), now)).toBe(true);
});

test('the explicit flag overrides the guess both ways', () => {
  expect(isPossiblyLiving(person('a', { birth: y(1950), possiblyLiving: false }), now)).toBe(false);
  expect(isPossiblyLiving(person('a', { possiblyLiving: true }), now)).toBe(true);
});

test('recent burials are left out only when asked', () => {
  const p = person('a', { birth: y(1930), death: y(2010) });
  expect(hiddenReason(p, { now })).toBeUndefined();
  expect(hiddenReason(p, { now, recentYears: 25 })).toBe('recent');
  expect(hiddenReason(p, { now, recentYears: 10 })).toBeUndefined();
  expect(hiddenReason(person('b', { birth: y(1960) }), { now, recentYears: 25 })).toBe('living');
});

test('a stone naming a hidden person keeps its place but loses text and photos', () => {
  const stone = {
    id: 'm1',
    inscription: { text: 'JOHN 1901–1980 / MARY 1955–' },
    epitaph: 'Together',
    position: { lng: 1, lat: 2, source: 'gps' },
  } as Monument;
  const other = { id: 'm2', inscription: { text: 'ELI' } } as Monument;
  const john = person('p1', {
    monumentId: 'm1',
    death: y(1980),
    relations: [{ type: 'spouse', personId: 'p2' }],
  });
  const mary = person('p2', { monumentId: 'm1', birth: y(1955) });
  const photos = [
    { id: 'f1', monumentId: 'm1' },
    { id: 'f2', monumentId: 'm2' },
  ] as Photo[];
  const out = applyPrivacy({ stones: [stone, other], people: [john, mary], photos }, { now });
  expect(out.people.map((p) => p.id)).toEqual(['p1']);
  expect(out.people[0]?.relations).toEqual([]);
  expect(out.stones[0]).toEqual({ id: 'm1', position: stone.position });
  expect(out.stones[1]).toBe(other);
  expect(out.photos.map((p) => p.id)).toEqual(['f2']);
  expect([...out.hidden]).toEqual([['p2', 'living']]);
  expect([...out.withheld]).toEqual(['m1']);
  // Inputs are not changed.
  expect(stone.inscription?.text).toContain('MARY');
});
