/**
 * "Take me there" (plan §13.3): pure helpers for the bearing arrow, distances and the
 * plain-language hint ("Section B, Row 4, stone 6 of 12 from the east end").
 */
import type { ID, Monument, Row, Section } from '../../domain';
import { bearingDeg, normalizeDeg } from '../../geo';

export const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type CompassPoint = (typeof COMPASS)[number];

/** The nearest of 8 compass points to a bearing in degrees. */
export function compassPoint(deg: number): CompassPoint {
  const i = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return COMPASS[i] as CompassPoint;
}

/** How far to turn from the way the phone points to the target, degrees in (-180, 180]. */
export function turnDeg(bearing: number, heading: number): number {
  return normalizeDeg(bearing - heading);
}

export interface GraveHint {
  section?: string;
  row?: string;
  plot?: string;
  /** Place in the row counted from the nearer end; `from` names that end when known. */
  place?: { n: number; of: number; from?: CompassPoint; fromEnd: boolean };
}

type LngLat = [number, number];
const at = (m: Monument): LngLat | undefined =>
  m.position ? [m.position.lng, m.position.lat] : undefined;

/** Where a stone is, in the words a visitor can follow on the ground. */
export function graveHint(
  stone: Monument,
  sections: readonly Section[],
  rows: readonly Row[],
  stones: readonly Monument[],
): GraveHint {
  const hint: GraveHint = {};
  const a = stone.address;
  const row = a?.rowId ? rows.find((r) => r.id === a.rowId) : undefined;
  const sectionId = a?.sectionId ?? row?.sectionId;
  const section = sectionId ? sections.find((s) => s.id === sectionId) : undefined;
  if (section && sections.length > 1) hint.section = section.name;
  if (row) hint.row = row.label;
  if (a?.plotLabel) hint.plot = a.plotLabel;
  if (!row || a?.rowIndex === undefined) return hint;

  const inRow = stones
    .filter((m) => !m.deleted && m.address?.rowId === row.id && m.address.rowIndex !== undefined)
    .sort((x, y) => (x.address?.rowIndex ?? 0) - (y.address?.rowIndex ?? 0));
  const i = inRow.findIndex((m) => m.id === stone.id);
  if (i < 0) return hint;
  const of = inRow.length;
  const fromEnd = i + 1 > of - i;
  const n = fromEnd ? of - i : i + 1;

  // The ends of the row: its drawn line, else its first and last placed stones.
  const line = row.line?.coordinates as LngLat[] | undefined;
  let start: LngLat | undefined = line?.[0];
  let end: LngLat | undefined = line?.[line.length - 1];
  if (!start || !end || line?.length === 1) {
    const placed = inRow.flatMap((m) => {
      const p = at(m);
      return p ? [p] : [];
    });
    start = placed[0];
    end = placed[placed.length - 1];
  }
  let from: CompassPoint | undefined;
  if (start && end && (start[0] !== end[0] || start[1] !== end[1])) {
    const b = bearingDeg(start, end);
    from = compassPoint(fromEnd ? b : b + 180);
  }
  hint.place = { n, of, fromEnd, ...(from ? { from } : {}) };
  return hint;
}

/** A stone by id, or by an id merged into it, so old links keep working (plan §13.3). */
export function findStone(stones: readonly Monument[], id: ID | undefined): Monument | undefined {
  if (!id) return undefined;
  return stones.find((m) => m.id === id) ?? stones.find((m) => m.aliases?.includes(id));
}

export interface OrientationLike {
  alpha: number | null;
  absolute?: boolean;
  webkitCompassHeading?: number;
}

/**
 * Compass heading (degrees clockwise from north) from a device orientation event. iOS gives
 * `webkitCompassHeading`; elsewhere an absolute `alpha` counts counter-clockwise. The screen's
 * own rotation is added so the arrow is right in landscape too.
 */
export function headingOf(e: OrientationLike, screenAngle = 0): number | undefined {
  let h: number | undefined;
  if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) {
    h = e.webkitCompassHeading;
  } else if (e.absolute && e.alpha !== null) {
    h = 360 - e.alpha;
  }
  if (h === undefined) return undefined;
  return (((h + screenAngle) % 360) + 360) % 360;
}

/** Metres in the visitor's units, rounded to a sensible step. */
export function distanceParts(m: number, units: 'metric' | 'imperial') {
  if (units === 'imperial') {
    const ft = m / 0.3048;
    if (ft >= 1000) return { value: Math.round((ft / 5280) * 10) / 10, unit: 'mi' as const };
    return { value: ft >= 100 ? Math.round(ft / 10) * 10 : Math.round(ft), unit: 'ft' as const };
  }
  if (m >= 1000) return { value: Math.round(m / 100) / 10, unit: 'km' as const };
  return { value: m >= 100 ? Math.round(m / 10) * 10 : Math.round(m), unit: 'm' as const };
}
