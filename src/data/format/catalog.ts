/**
 * The published-cemetery catalog (plan §13.2): `public/data/catalog.json` lists every
 * cemetery under `public/data/<country>/<region>/<slug>/`, and the viewer at `#/c/<slug>`
 * finds a cemetery's folder through it.
 *
 * Only type imports here: `scripts/catalog.ts` runs this file directly with Node.
 */
import type { Cemetery, LngLat } from '../../domain';
import type { Manifest } from './archive';

/** File name of a published cemetery's data inside its folder. */
export const PUBLISHED_FILE = 'cemetery.sbs.json';
export const CATALOG_FILE = 'catalog.json';

export interface CatalogEntry {
  slug: string;
  /** Folder under `data/`, e.g. `us/vermont/oak-hill`. */
  path: string;
  name: string;
  /** "Reading, Windsor County, Vermont": admin areas, smallest first. */
  place?: string;
  country?: string;
  location?: LngLat;
  stones: number;
  people: number;
  photos: number;
  license?: string;
  /** ISO 8601, from the bundle's manifest. */
  publishedAt: string;
}

export interface Catalog {
  cemeteries: CatalogEntry[];
}

/** A URL- and path-safe word: "St. Mary's" → "st-mary-s". */
export function pathSlug(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'unknown'
  );
}

/** `<country>/<region>/<slug>`: region is the first admin area (a US state, say). */
export function publishDir(cemetery: Pick<Cemetery, 'country' | 'adminAreas'>, slug: string) {
  const country = cemetery.country ? pathSlug(cemetery.country) : 'unknown';
  const region = pathSlug(cemetery.adminAreas?.[0] ?? '');
  return `${country}/${region}/${pathSlug(slug)}`;
}

export function catalogEntry(
  doc: { manifest: Manifest; cemetery: Cemetery },
  path: string,
): CatalogEntry {
  const c = doc.cemetery;
  const n = doc.manifest.counts;
  const entry: CatalogEntry = {
    slug: path.split('/').pop() ?? path,
    path,
    name: c.name,
    stones: n.monuments ?? 0,
    people: n.persons ?? 0,
    photos: n.photos ?? 0,
    publishedAt: doc.manifest.createdAt,
  };
  const place = [...(c.adminAreas ?? [])].reverse().join(', ');
  if (place) entry.place = place;
  if (c.country) entry.country = c.country;
  if (c.location) entry.location = { lng: c.location.lng, lat: c.location.lat };
  if (c.license) entry.license = c.license;
  return entry;
}

/** Entries sorted by name; two cemeteries may not share a slug, since it is the URL. */
export function buildCatalog(entries: readonly CatalogEntry[]): Catalog {
  const seen = new Map<string, string>();
  for (const e of entries) {
    const other = seen.get(e.slug);
    if (other) throw new Error(`Slug "${e.slug}" is used by both ${other} and ${e.path}`);
    seen.set(e.slug, e.path);
  }
  const cemeteries = [...entries].sort(
    (a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path),
  );
  return { cemeteries };
}
