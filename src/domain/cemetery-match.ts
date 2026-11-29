/**
 * Cemetery matching (plan §12.2 item 3, §21.5): an incoming cemetery whose id this device
 * doesn't know may still be one it has, created independently by someone else. Suggest local
 * cemeteries by name similarity and centroid distance (< 1 km). Pure; the user confirms, and
 * the ids are then aliased so later files merge without asking.
 */
import type { MultiPolygon, Polygon } from 'geojson';
import { jaroWinkler } from './names/jaro-winkler';
import type { Cemetery, ID, LngLat } from './types';

export const CEMETERY_MATCH_KM = 1;

/** Words that say "cemetery" and not which one. */
const GENERIC = new Set([
  'cemetery',
  'cemeteries',
  'cem',
  'burying',
  'burial',
  'ground',
  'grounds',
  'graveyard',
  'churchyard',
  'yard',
  'memorial',
  'park',
  'gardens',
  'the',
  'of',
  'old',
]);

/** "The Old Oak Hill Burying Ground" → "oak hill". */
export function cemeteryNameKey(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\bst\.?\s/gu, 'saint ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const kept = words.filter((w) => !GENERIC.has(w));
  return (kept.length ? kept : words).join(' ');
}

export function cemeteryNameSim(a: Cemetery, b: Cemetery): number {
  const as = [a.name, ...(a.altNames ?? [])].map(cemeteryNameKey);
  const bs = [b.name, ...(b.altNames ?? [])].map(cemeteryNameKey);
  let best = 0;
  const sorted = (k: string) => k.split(' ').sort().join(' ');
  for (const x of as) {
    for (const y of bs) {
      if (!x || !y) continue;
      // Word order varies: "Center Cemetery, Reading" / "Reading Center Cemetery".
      best = Math.max(best, jaroWinkler(x, y), jaroWinkler(sorted(x), sorted(y)));
    }
  }
  return best;
}

function ringCentroid(ring: readonly (readonly number[])[]): LngLat | undefined {
  if (ring.length === 0) return undefined;
  let lng = 0;
  let lat = 0;
  // The closing vertex repeats the first; leave it out.
  const n = ring.length > 1 ? ring.length - 1 : 1;
  for (let i = 0; i < n; i++) {
    lng += ring[i]?.[0] ?? 0;
    lat += ring[i]?.[1] ?? 0;
  }
  return { lng: lng / n, lat: lat / n };
}

/** The cemetery's location, or the centre of its boundary. */
export function cemeteryCentroid(c: Pick<Cemetery, 'location' | 'boundary'>): LngLat | undefined {
  if (c.location) return c.location;
  const b: Polygon | MultiPolygon | undefined = c.boundary;
  if (!b) return undefined;
  const ring = b.type === 'Polygon' ? b.coordinates[0] : b.coordinates[0]?.[0];
  return ring ? ringCentroid(ring) : undefined;
}

function km(a: LngLat, b: LngLat): number {
  const kx = 111.32 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((a.lng - b.lng) * kx, (a.lat - b.lat) * 110.574);
}

export interface CemeterySuggestion {
  cemetery: Cemetery;
  nameSim: number;
  /** Undefined when either side has no location or boundary. */
  distanceKm: number | undefined;
  score: number;
}

/** Is `incoming` already known here, by id or alias in either direction? */
export function knownCemetery(
  incoming: Pick<Cemetery, 'id' | 'aliases'>,
  local: readonly Cemetery[],
): Cemetery | undefined {
  const ids = new Set<ID>([incoming.id, ...(incoming.aliases ?? [])]);
  return local.find(
    (c) => !c.deleted && (ids.has(c.id) || (c.aliases ?? []).some((a) => ids.has(a))),
  );
}

/**
 * Local cemeteries that may be `incoming`, best first. Nearby (< 1 km) with a fairly alike
 * name, or an almost identical name where a side has no location.
 */
export function suggestCemeteries(
  incoming: Cemetery,
  local: readonly Cemetery[],
): CemeterySuggestion[] {
  const here = cemeteryCentroid(incoming);
  const out: CemeterySuggestion[] = [];
  for (const c of local) {
    if (c.deleted || c.id === incoming.id) continue;
    const nameSim = cemeteryNameSim(incoming, c);
    const there = cemeteryCentroid(c);
    const distanceKm = here && there ? km(here, there) : undefined;
    if (distanceKm !== undefined) {
      if (distanceKm >= CEMETERY_MATCH_KM || nameSim < 0.7) continue;
    } else if (nameSim < 0.92) continue;
    const near = distanceKm === undefined ? 0.5 : 1 - distanceKm / CEMETERY_MATCH_KM;
    out.push({ cemetery: c, nameSim, distanceKm, score: 0.6 * nameSim + 0.4 * near });
  }
  return out.sort((a, b) => b.score - a.score || (a.cemetery.id < b.cemetery.id ? -1 : 1));
}
