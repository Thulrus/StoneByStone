/**
 * Cross-ID entity matching (plan §12.2, §21.3): the same stone recorded by two people under
 * different ids. Pure. Incoming stones are scored against local candidates found within
 * `r = 3 m + 2 × (accA + accB)` or in the same section and row:
 *
 *   score = Σ wᵢ·sᵢ / Σ wᵢ over the signals both sides have
 *
 * - spatial: 1 at the same spot, 0 at `r`;
 * - address: same row (by section name and row label), closer place in the row scores more;
 * - name: Jaro–Winkler over folded names plus phonetic codes (or the stones' word overlap
 *   when only one side has people);
 * - date: birth/death year agreement of the paired people; a clear conflict sinks the pair;
 * - photo: perceptual-hash distance.
 *
 * A pair is *likely* only with identity evidence (name, text or photo), so two neighbouring
 * blank stones never are. Pairs are assigned one-to-one, best first. Nothing is merged here.
 */
import { jaccard, stoneWords } from './duplicates';
import { dateScore } from './index-match';
import { expandAbbreviation } from './names/abbreviations';
import { jaroWinkler } from './names/jaro-winkler';
import { daitchMokotoff, soundex } from './names/phonetic';
import { hammingDistance } from './photo/phash';
import type { ID, Monument, Person, PersonName } from './types';

export interface MatchStone {
  stone: Monument;
  /** Live people on the stone. */
  people: readonly Person[];
  /** Perceptual hashes of the stone's photos. */
  phashes: readonly string[];
  /** Section name and row label as written (ids differ between datasets). */
  section?: string | undefined;
  row?: string | undefined;
}

export type MatchTier = 'likely' | 'possible' | 'new';

export interface EntityReasons {
  distanceM?: number;
  spatial?: number;
  address?: number;
  /** Names of the paired people, or the stones' word overlap. */
  name?: number;
  date?: number;
  dateConflict?: boolean;
  photo?: number;
}

export interface PairScore {
  score: number;
  /** Best of name, text and photo: what says these are the same stone, not just near. */
  identity: number | undefined;
  reasons: EntityReasons;
}

export interface EntityMatch {
  incoming: MatchStone;
  /** The local stone it most likely is; absent for `new`. */
  local?: MatchStone;
  tier: MatchTier;
  score: number;
  reasons: EntityReasons;
}

export const LIKELY_SCORE = 0.75;
export const POSSIBLE_SCORE = 0.5;
/** Accuracy assumed for a position that doesn't say (metres). */
const DEFAULT_ACCURACY_M = 5;
const WEIGHTS = { spatial: 0.3, address: 0.15, name: 0.35, date: 0.1, photo: 0.1 } as const;

const fold = (s: string | undefined) =>
  (s ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Candidate radius in metres for two stones (§21.3). */
export function matchRadius(a: Monument, b: Monument): number {
  const acc = (m: Monument) => m.position?.accuracyM ?? DEFAULT_ACCURACY_M;
  return 3 + 2 * (acc(a) + acc(b));
}

/** Ground distance in metres (equirectangular; fine over a cemetery). */
export function distanceM(a: Monument, b: Monument): number | undefined {
  const p = a.position;
  const q = b.position;
  if (!p || !q) return undefined;
  const kx = 111_320 * Math.cos((((p.lat + q.lat) / 2) * Math.PI) / 180);
  return Math.hypot((p.lng - q.lng) * kx, (p.lat - q.lat) * 110_574);
}

function soundsAlike(a: string, b: string): boolean {
  if (soundex(a) === soundex(b)) return true;
  const db = new Set(daitchMokotoff(b));
  return daitchMokotoff(a).some((c) => db.has(c));
}

function wordSim(a: string, b: string): number {
  if (!a || !b) return 0;
  const jw = jaroWinkler(a, b);
  return soundsAlike(a, b) ? Math.max(jw, 0.9) : jw;
}

function firstGiven(n: PersonName): string {
  const f = fold((n.given ?? '').trim().split(/\s+/u)[0]);
  const full = expandAbbreviation(f);
  return full ? fold(full) : f;
}

/** How alike two people's names are, 0–1. */
export function personNameSim(a: PersonName, b: PersonName): number {
  const as = [a.surname, a.birthSurname].map(fold).filter(Boolean);
  const bs = [b.surname, b.birthSurname].map(fold).filter(Boolean);
  if (as.length === 0 || bs.length === 0) {
    const x = fold(a.asCarved ?? `${a.given ?? ''}${a.surname ?? ''}`);
    const y = fold(b.asCarved ?? `${b.given ?? ''}${b.surname ?? ''}`);
    return x && y ? jaroWinkler(x, y) : 0;
  }
  let surname = 0;
  for (const x of as) for (const y of bs) surname = Math.max(surname, wordSim(x, y));
  const x = firstGiven(a);
  const y = firstGiven(b);
  let given: number;
  if (!x || !y) given = 0.6;
  else if (x.length === 1 || y.length === 1) given = x[0] === y[0] ? 0.75 : 0;
  else given = wordSim(x, y);
  return 0.6 * surname + 0.4 * given;
}

export interface PersonPair {
  local: Person;
  incoming: Person;
  score: number;
  date: number | undefined;
}

function pairByName(
  local: readonly Person[],
  incoming: readonly Person[],
  minName: number,
  skipClashes: boolean,
): PersonPair[] {
  const all: PersonPair[] = [];
  for (const l of local) {
    for (const i of incoming) {
      const score = personNameSim(l.name, i.name);
      if (score < minName) continue;
      const date = dateScore(l, i);
      if (skipClashes && date !== undefined && date < 0) continue;
      all.push({ local: l, incoming: i, score, date });
    }
  }
  all.sort(
    (p, q) =>
      q.score - p.score ||
      (q.date ?? 0) - (p.date ?? 0) ||
      (p.local.id + p.incoming.id < q.local.id + q.incoming.id ? -1 : 1),
  );
  const usedL = new Set<ID>();
  const usedI = new Set<ID>();
  const out: PersonPair[] = [];
  for (const p of all) {
    if (usedL.has(p.local.id) || usedI.has(p.incoming.id)) continue;
    usedL.add(p.local.id);
    usedI.add(p.incoming.id);
    out.push(p);
  }
  return out;
}

/** Pairs of people, one-to-one and best first, whose names are alike and dates don't clash. */
export function pairPeople(
  local: readonly Person[],
  incoming: readonly Person[],
  minName = 0.75,
): PersonPair[] {
  return pairByName(local, incoming, minName, true);
}

/**
 * Same people on two stones: the mean name score of the best one-to-one pairing, their date
 * agreement, and whether a pair with the same name has clashing dates.
 */
function peopleSignals(a: readonly Person[], b: readonly Person[]) {
  if (a.length === 0 || b.length === 0) return undefined;
  const pairs = pairByName(a, b, 0, false);
  if (pairs.length === 0) return { name: 0, date: undefined, conflict: false };
  const conflict = pairs.some((p) => p.score >= 0.85 && p.date !== undefined && p.date < 0);
  const name = pairs.reduce((s, p) => s + p.score, 0) / pairs.length;
  const dates = pairs.map((p) => p.date).filter((d): d is number => d !== undefined);
  // Clashing pairs (when not a conflict: different names) count as no agreement, not less.
  const date = dates.length
    ? dates.reduce((s, d) => s + Math.max(0, d), 0) / dates.length
    : undefined;
  return { name, date, conflict };
}

const wordsCache = new WeakMap<MatchStone, Set<string>>();
function wordsOf(s: MatchStone): Set<string> {
  let w = wordsCache.get(s);
  if (!w) wordsCache.set(s, (w = stoneWords(s.stone, s.people)));
  return w;
}

function addressScore(a: MatchStone, b: MatchStone): number | undefined {
  const ra = fold(a.row);
  const rb = fold(b.row);
  if (!ra || !rb) return undefined;
  if (fold(a.section) !== fold(b.section) || ra !== rb) return 0;
  const ia = a.stone.address?.rowIndex;
  const ib = b.stone.address?.rowIndex;
  if (ia === undefined || ib === undefined) return 0.5;
  const d = Math.abs(ia - ib);
  return d === 0 ? 1 : d === 1 ? 0.6 : d <= 2 ? 0.3 : 0.1;
}

function photoScore(a: readonly string[], b: readonly string[]): number | undefined {
  let best: number | undefined;
  for (const x of a) {
    for (const y of b) {
      if (x.length !== y.length) continue;
      const d = hammingDistance(x, y);
      best = best === undefined ? d : Math.min(best, d);
    }
  }
  return best === undefined ? undefined : Math.max(0, 1 - best / 20);
}

/** Score one incoming stone against one local stone. */
export function scorePair(local: MatchStone, incoming: MatchStone): PairScore {
  const reasons: EntityReasons = {};
  const d = distanceM(local.stone, incoming.stone);
  if (d !== undefined) {
    reasons.distanceM = d;
    reasons.spatial = Math.max(0, 1 - d / matchRadius(local.stone, incoming.stone));
  }
  const address = addressScore(local, incoming);
  if (address !== undefined) reasons.address = address;
  const people = peopleSignals(local.people, incoming.people);
  if (people) {
    reasons.name = people.name;
    if (people.date !== undefined) reasons.date = people.date;
    if (people.conflict) reasons.dateConflict = true;
  } else {
    const wa = wordsOf(local);
    const wb = wordsOf(incoming);
    if (wa.size > 0 && wb.size > 0) reasons.name = jaccard(wa, wb);
  }
  const photo = photoScore(local.phashes, incoming.phashes);
  if (photo !== undefined) reasons.photo = photo;

  let sum = 0;
  let weight = 0;
  for (const k of Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]) {
    const v = reasons[k];
    if (v === undefined) continue;
    sum += WEIGHTS[k] * v;
    weight += WEIGHTS[k];
  }
  let score = weight > 0 ? sum / weight : 0;
  if (reasons.dateConflict) score *= 0.4;
  const ids = [reasons.name, reasons.photo].filter((v): v is number => v !== undefined);
  return { score, identity: ids.length ? Math.max(...ids) : undefined, reasons };
}

export function tierOf({ score, identity }: PairScore): MatchTier {
  if (score >= LIKELY_SCORE && identity !== undefined && identity >= LIKELY_SCORE) return 'likely';
  return score >= POSSIBLE_SCORE ? 'possible' : 'new';
}

function sameRow(a: MatchStone, b: MatchStone): boolean {
  const ra = fold(a.row);
  return !!ra && ra === fold(b.row) && fold(a.section) === fold(b.section);
}

/**
 * Match every incoming stone to at most one local stone (and vice versa). Returns one entry
 * per live incoming stone, sorted by incoming id.
 */
export function matchStones(
  local: readonly MatchStone[],
  incoming: readonly MatchStone[],
): EntityMatch[] {
  const live = (xs: readonly MatchStone[]) => xs.filter((x) => !x.stone.deleted);
  const ls = live(local);
  const is = live(incoming);
  const pairs: { l: MatchStone; i: MatchStone; s: PairScore }[] = [];
  for (const i of is) {
    for (const l of ls) {
      const d = distanceM(l.stone, i.stone);
      const near = d !== undefined && d <= matchRadius(l.stone, i.stone);
      // A stone without a position can still be found by its row or its names.
      const unplaced = d === undefined;
      if (!near && !sameRow(l, i) && !unplaced) continue;
      const s = scorePair(l, i);
      if (unplaced && !sameRow(l, i) && (s.identity ?? 0) < 0.85) continue;
      if (s.score >= POSSIBLE_SCORE) pairs.push({ l, i, s });
    }
  }
  pairs.sort(
    (p, q) =>
      q.s.score - p.s.score ||
      (p.i.stone.id < q.i.stone.id ? -1 : p.i.stone.id > q.i.stone.id ? 1 : 0) ||
      (p.l.stone.id < q.l.stone.id ? -1 : 1),
  );
  const taken = new Set<ID>();
  const byIncoming = new Map<ID, EntityMatch>();
  for (const { l, i, s } of pairs) {
    if (taken.has(l.stone.id) || byIncoming.has(i.stone.id)) continue;
    taken.add(l.stone.id);
    byIncoming.set(i.stone.id, {
      incoming: i,
      local: l,
      tier: tierOf(s),
      score: s.score,
      reasons: s.reasons,
    });
  }
  return [...is]
    .sort((a, b) => (a.stone.id < b.stone.id ? -1 : 1))
    .map((i) => byIncoming.get(i.stone.id) ?? { incoming: i, tier: 'new', score: 0, reasons: {} });
}
