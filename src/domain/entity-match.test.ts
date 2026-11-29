import { describe, expect, test } from 'vitest';
import {
  matchRadius,
  matchStones,
  pairPeople,
  personNameSim,
  scorePair,
  tierOf,
  type MatchStone,
} from './entity-match';
import type { Monument, Person, PersonName } from './types';

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GIVEN = ['John', 'Mary', 'William', 'Sarah', 'Thomas', 'Abigail', 'Samuel', 'Hannah'];
const SURNAMES = [
  'Root',
  'Smith',
  'Whitcomb',
  'Pettigrew',
  'Lovejoy',
  'Hapgood',
  'Spaulding',
  'Thayer',
  'Kimball',
  'Fairbanks',
  'Goddard',
  'Hubbard',
  'Larrabee',
  'Merriam',
  'Nichols',
  'Osgood',
  'Prescott',
  'Quimby',
  'Sawyer',
  'Tenney',
  'Underwood',
  'Varney',
  'Wheelock',
  'Young',
];
const ABBREV: Record<string, string> = { William: 'Wm.', Thomas: 'Thos.', Samuel: 'Saml.' };

const stamped = { cemeteryId: 'c', createdAt: '', stamps: {} };

interface TrueStone {
  key: string;
  row: number;
  index: number;
  lng: number;
  lat: number;
  people: { given: string; surname: string; death: number; birth: number }[];
  phash: string;
}

/** Rows 4 m apart, stones 2.5 m apart along each row. */
function cemetery(rows: number, perRow: number, rand: () => number): TrueStone[] {
  const out: TrueStone[] = [];
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)] as T;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < perRow; i++) {
      const n = rand() < 0.25 ? 2 : 1;
      const surname = pick(SURNAMES);
      const people = Array.from({ length: n }, () => {
        const death = 1790 + Math.floor(rand() * 110);
        return { given: pick(GIVEN), surname, death, birth: death - 20 - Math.floor(rand() * 60) };
      });
      const phash = Array.from({ length: 16 }, () => Math.floor(rand() * 16).toString(16)).join('');
      out.push({
        key: `${r}-${i}`,
        row: r,
        index: i + 1,
        lng: -72.5 + (i * 2.5) / 80_000,
        lat: 43.6 + (r * 4) / 110_574,
        people,
        phash,
      });
    }
  }
  return out;
}

function typo(s: string, rand: () => number): string {
  if (s.length < 4) return s;
  const i = 1 + Math.floor(rand() * (s.length - 2));
  return rand() < 0.5
    ? s.slice(0, i) + (s[i + 1] ?? '') + (s[i] ?? '') + s.slice(i + 2) // swap
    : s.slice(0, i) + 'y' + s.slice(i + 1); // misread a letter
}

function flipBits(hex: string, n: number, rand: () => number): string {
  const chars = hex.split('');
  for (let k = 0; k < n; k++) {
    const i = Math.floor(rand() * chars.length);
    chars[i] = (parseInt(chars[i] ?? '0', 16) ^ (1 << Math.floor(rand() * 4))).toString(16);
  }
  return chars.join('');
}

/** One surveyor's record of some true stones: GPS noise, misreadings, gaps. */
function survey(
  truth: readonly TrueStone[],
  who: string,
  rand: () => number,
  { noiseM, sloppy }: { noiseM: number; sloppy: boolean },
): (MatchStone & { key: string })[] {
  const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
  return truth.map((t, n) => {
    const id = `${who}-${n.toString().padStart(4, '0')}`;
    const stone: Monument = {
      ...stamped,
      id,
      kind: 'headstone',
      status: 'transcribed',
      position: {
        lng: t.lng + (gauss() * noiseM) / 80_000,
        lat: t.lat + (gauss() * noiseM) / 110_574,
        accuracyM: noiseM + 1,
        source: 'gps',
      },
      ...(sloppy && rand() < 0.2 ? {} : { address: { rowIndex: t.index } }),
    };
    const illegible = sloppy && rand() < 0.1;
    const people: Person[] = illegible
      ? []
      : t.people.map((p, k) => {
          let given = p.given;
          let surname = p.surname;
          if (sloppy && rand() < 0.2) surname = typo(surname, rand);
          const short = ABBREV[given];
          if (sloppy && short && rand() < 0.5) given = short;
          const death = sloppy && rand() < 0.1 ? p.death + 1 : p.death;
          const name: PersonName = { given, surname };
          return {
            ...stamped,
            id: `${id}-p${k}`,
            monumentId: id,
            name,
            death: { original: String(death), y: death },
            birth: { original: String(p.birth), y: p.birth },
          };
        });
    const photo = !sloppy || rand() < 0.7;
    return {
      key: t.key,
      stone,
      people,
      phashes: photo ? [sloppy ? flipBits(t.phash, 3, rand) : t.phash] : [],
      section: 'A',
      ...(stone.address ? { row: String(t.row + 1) } : {}),
    };
  });
}

describe('cross-ID entity matching on synthetic overlapping surveys', () => {
  const rand = rng(1234);
  const truth = cemetery(8, 14, rand);
  // Local covers rows 1–5; incoming covers rows 3–8. Rows 3–5 (42 stones) overlap.
  const local = survey(
    truth.filter((t) => t.row < 5),
    'L',
    rand,
    { noiseM: 2, sloppy: false },
  );
  const incoming = survey(
    truth.filter((t) => t.row >= 2),
    'I',
    rand,
    { noiseM: 3, sloppy: true },
  );
  const keyOf = new Map([...local, ...incoming].map((s) => [s.stone.id, s.key]));
  const results = matchStones(local, incoming);
  const overlap = results.filter((r) => Number(keyOf.get(r.incoming.stone.id)?.split('-')[0]) < 5);
  const fresh = results.filter((r) => Number(keyOf.get(r.incoming.stone.id)?.split('-')[0]) >= 5);

  test('finds the same stone for nearly every overlapping record', () => {
    expect(overlap).toHaveLength(42);
    const right = (r: (typeof results)[number]) =>
      r.local !== undefined && keyOf.get(r.local.stone.id) === keyOf.get(r.incoming.stone.id);
    const likelyRight = overlap.filter((r) => r.tier === 'likely' && right(r)).length;
    const foundRight = overlap.filter((r) => r.tier !== 'new' && right(r)).length;
    expect(likelyRight / overlap.length).toBeGreaterThanOrEqual(0.85);
    expect(foundRight / overlap.length).toBeGreaterThanOrEqual(0.95);
    // "Accept all likely" must be safe: no likely pair is wrong.
    expect(results.filter((r) => r.tier === 'likely' && !right(r))).toEqual([]);
  });

  test('stones only the incoming survey has are new, never likely', () => {
    expect(fresh).toHaveLength(42);
    expect(fresh.filter((r) => r.tier === 'likely')).toEqual([]);
    expect(fresh.filter((r) => r.tier === 'new').length / fresh.length).toBeGreaterThanOrEqual(0.9);
  });

  test('matching is one-to-one', () => {
    const locals = results.flatMap((r) => (r.local ? [r.local.stone.id] : []));
    expect(new Set(locals).size).toBe(locals.length);
  });
});

describe('scoring pieces', () => {
  const stone = (id: string, lng: number, extra: Partial<Monument> = {}): Monument => ({
    ...stamped,
    id,
    kind: 'headstone',
    status: 'located',
    position: { lng, lat: 43.6, accuracyM: 3, source: 'gps' },
    ...extra,
  });
  const person = (id: string, given: string, surname: string, death?: number): Person => ({
    ...stamped,
    id,
    name: { given, surname },
    ...(death ? { death: { original: String(death), y: death } } : {}),
  });
  const ms = (m: Monument, people: Person[] = [], phashes: string[] = []): MatchStone => ({
    stone: m,
    people,
    phashes,
  });

  test('the candidate radius grows with both accuracies', () => {
    expect(matchRadius(stone('a', 0), stone('b', 0))).toBe(3 + 2 * 6);
    const rough = stone('c', 0, { position: { lng: 0, lat: 0, accuracyM: 20, source: 'map' } });
    expect(matchRadius(rough, stone('d', 0))).toBe(3 + 2 * 23);
  });

  test('names: typos, phonetics and initials still score high; strangers low', () => {
    const n = (given: string, surname: string) => ({ given, surname });
    expect(personNameSim(n('John', 'Smith'), n('Jon', 'Smyth'))).toBeGreaterThan(0.85);
    expect(personNameSim(n('Wm.', 'Root'), n('William', 'Root'))).toBe(1);
    expect(personNameSim(n('J.', 'Root'), n('John', 'Root'))).toBeGreaterThan(0.85);
    expect(personNameSim(n('Mary', 'Lovejoy'), n('Thomas', 'Kimball'))).toBeLessThan(0.5);
  });

  test('two blank stones side by side are at most possible', () => {
    const s = scorePair(ms(stone('a', 0)), ms(stone('b', 0.00001)));
    expect(s.identity).toBeUndefined();
    expect(tierOf(s)).not.toBe('likely');
  });

  test('a clear date conflict sinks a pair with the same name', () => {
    const a = ms(stone('a', 0), [person('p', 'John', 'Root', 1801)]);
    const b = ms(stone('b', 0), [person('q', 'John', 'Root', 1850)]);
    const s = scorePair(a, b);
    expect(s.reasons.dateConflict).toBe(true);
    expect(tierOf(s)).toBe('new');
  });

  test('a matching photo counts as identity evidence', () => {
    const s = scorePair(
      ms(stone('a', 0), [], ['0f0f0f0f0f0f0f0f']),
      ms(stone('b', 0), [], ['0f0f0f0f0f0f0f0e']),
    );
    expect(s.reasons.photo).toBeGreaterThan(0.9);
    expect(tierOf(s)).toBe('likely');
  });

  test('people on matched stones pair one-to-one, skipping clashing dates', () => {
    const pairs = pairPeople(
      [person('l1', 'John', 'Root', 1801), person('l2', 'Mary', 'Root', 1820)],
      [person('i1', 'Mary', 'Root', 1820), person('i2', 'John', 'Root', 1870)],
    );
    expect(pairs.map((p) => [p.local.id, p.incoming.id])).toEqual([['l2', 'i1']]);
  });
});
