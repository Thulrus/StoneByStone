import { expect, test } from 'vitest';
import type { Monument, Row, Section } from '../../domain';
import { compassPoint, distanceParts, findStone, graveHint, headingOf, turnDeg } from './navigate';

test('compass points and turns', () => {
  expect(compassPoint(0)).toBe('n');
  expect(compassPoint(44)).toBe('ne');
  expect(compassPoint(-90)).toBe('w');
  expect(compassPoint(359)).toBe('n');
  expect(turnDeg(10, 350)).toBe(20);
  expect(turnDeg(350, 10)).toBe(-20);
});

const sections = [
  { id: 's1', name: 'A' },
  { id: 's2', name: 'B' },
] as Section[];
const row = {
  id: 'r',
  sectionId: 's2',
  label: '4',
  // West to east.
  line: {
    type: 'LineString',
    coordinates: [
      [-72.001, 43],
      [-72, 43],
    ],
  },
} as Row;
const stones = Array.from({ length: 12 }, (_, i) => ({
  id: `m${i}`,
  address: { rowId: 'r', rowIndex: i },
})) as Monument[];

test('the hint counts from the nearer end of the row and names it', () => {
  expect(graveHint(stones[1] as Monument, sections, [row], stones)).toEqual({
    section: 'B',
    row: '4',
    place: { n: 2, of: 12, fromEnd: false, from: 'w' },
  });
  expect(graveHint(stones[9] as Monument, sections, [row], stones).place).toEqual({
    n: 3,
    of: 12,
    fromEnd: true,
    from: 'e',
  });
  // One section: no section name. No line and no positions: no direction.
  const plain = { ...row, line: undefined };
  expect(graveHint(stones[0] as Monument, [sections[0] as Section], [plain], stones)).toEqual({
    row: '4',
    place: { n: 1, of: 12, fromEnd: false },
  });
  expect(graveHint({ id: 'x', address: { plotLabel: '17' } } as Monument, [], [], [])).toEqual({
    plot: '17',
  });
});

test('old ids find the stone they were merged into', () => {
  const m = { id: 'new', aliases: ['old'] } as Monument;
  expect(findStone([m], 'old')).toBe(m);
  expect(findStone([m], 'gone')).toBeUndefined();
});

test('heading from iOS and from absolute alpha, with screen rotation', () => {
  expect(headingOf({ alpha: 10, webkitCompassHeading: 90 })).toBe(90);
  expect(headingOf({ alpha: 90, absolute: true })).toBe(270);
  expect(headingOf({ alpha: 90, absolute: true }, 90)).toBe(0);
  expect(headingOf({ alpha: 90, absolute: false })).toBeUndefined();
  expect(headingOf({ alpha: null, absolute: true })).toBeUndefined();
});

test('distances round to a useful step', () => {
  expect(distanceParts(7.4, 'metric')).toEqual({ value: 7, unit: 'm' });
  expect(distanceParts(234, 'metric')).toEqual({ value: 230, unit: 'm' });
  expect(distanceParts(2345, 'metric')).toEqual({ value: 2.3, unit: 'km' });
  expect(distanceParts(10, 'imperial')).toEqual({ value: 33, unit: 'ft' });
  expect(distanceParts(1609.344, 'imperial')).toEqual({ value: 1, unit: 'mi' });
});
