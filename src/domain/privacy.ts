/**
 * Privacy filters for public output (plan §16). Stones often carry a surviving spouse's name
 * and birth year, carved ahead of time; those people must not appear in a published dataset.
 *
 * - A person is _possibly living_ when they have a birth year within the last `livingYears`
 *   (default 100) and no death or burial date. `Person.possiblyLiving` overrides the guess
 *   either way.
 * - A _recent burial_ (death or burial within `recentYears`) can also be left out.
 * - A stone that names someone left out is _withheld_: it keeps its place on the map but loses
 *   its inscription, epitaph and photos, which would show the name anyway.
 */
import type { FuzzyDate, ID, Monument, Person, Photo } from './types';

export const LIVING_YEARS = 100;
export const DEFAULT_RECENT_YEARS = 25;

export type HiddenReason = 'living' | 'recent';

export interface PrivacyOptions {
  now: Date;
  /** Birth within this many years and no death date = possibly living. */
  livingYears?: number;
  /** Leave out deaths and burials within this many years; omit to keep them. */
  recentYears?: number;
}

const lastYear = (d: FuzzyDate | undefined) =>
  d?.y === undefined ? undefined : Math.max(d.y, d.y2 ?? d.y);

/** The automatic guess, ignoring `possiblyLiving`. */
export function guessLiving(p: Person, now: Date, livingYears = LIVING_YEARS): boolean {
  if (p.death || p.burial) return false;
  const born = lastYear(p.birth);
  return born !== undefined && born > now.getUTCFullYear() - livingYears;
}

export function isPossiblyLiving(p: Person, now: Date, livingYears = LIVING_YEARS): boolean {
  return p.possiblyLiving ?? guessLiving(p, now, livingYears);
}

export function isRecentBurial(p: Person, now: Date, recentYears: number): boolean {
  const y = lastYear(p.death) ?? lastYear(p.burial);
  return y !== undefined && y > now.getUTCFullYear() - recentYears;
}

export function hiddenReason(p: Person, opts: PrivacyOptions): HiddenReason | undefined {
  if (isPossiblyLiving(p, opts.now, opts.livingYears)) return 'living';
  if (opts.recentYears !== undefined && isRecentBurial(p, opts.now, opts.recentYears)) {
    return 'recent';
  }
  return undefined;
}

export interface PrivacyInput {
  stones: readonly Monument[];
  people: readonly Person[];
  photos?: readonly Photo[];
}

export interface PrivacyResult {
  stones: Monument[];
  people: Person[];
  photos: Photo[];
  /** People left out, with why. */
  hidden: Map<ID, HiddenReason>;
  /** Stones kept on the map without their text and photos. */
  withheld: Set<ID>;
}

/** Public copies of the records: hidden people dropped, their stones withheld. */
export function applyPrivacy(input: PrivacyInput, opts: PrivacyOptions): PrivacyResult {
  const hidden = new Map<ID, HiddenReason>();
  const withheld = new Set<ID>();
  for (const p of input.people) {
    if (p.deleted) continue;
    const why = hiddenReason(p, opts);
    if (!why) continue;
    hidden.set(p.id, why);
    if (p.monumentId) withheld.add(p.monumentId);
  }
  const people = input.people
    .filter((p) => !hidden.has(p.id))
    .map((p) =>
      p.relations?.some((r) => hidden.has(r.personId))
        ? { ...p, relations: p.relations.filter((r) => !hidden.has(r.personId)) }
        : p,
    );
  const stones = input.stones.map((m) => {
    if (!withheld.has(m.id)) return m;
    const rest = { ...m };
    delete rest.inscription;
    delete rest.epitaph;
    return rest;
  });
  const photos = (input.photos ?? []).filter((p) => !withheld.has(p.monumentId));
  return { stones, people, photos, hidden, withheld };
}
