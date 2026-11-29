import { describe, expect, test } from 'vitest';
import { jaroWinkler } from './jaro-winkler';

describe('jaroWinkler', () => {
  test('matches the textbook values', () => {
    expect(jaroWinkler('martha', 'marhta')).toBeCloseTo(0.961, 3);
    expect(jaroWinkler('dwayne', 'duane')).toBeCloseTo(0.84, 2);
    expect(jaroWinkler('dixon', 'dicksonx')).toBeCloseTo(0.813, 3);
  });

  test('is 1 for equal, 0 for empty or unrelated', () => {
    expect(jaroWinkler('root', 'root')).toBe(1);
    expect(jaroWinkler('', 'root')).toBe(0);
    expect(jaroWinkler('', '')).toBe(0);
    expect(jaroWinkler('abc', 'xyz')).toBe(0);
  });

  test('is symmetric', () => {
    expect(jaroWinkler('smith', 'smyth')).toBe(jaroWinkler('smyth', 'smith'));
  });
});
