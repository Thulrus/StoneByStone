/**
 * Loading published cemeteries (plan §13.2): static files under `data/` on the site, found
 * through `data/catalog.json`. Nothing is read from or written to the local database.
 */
import { useEffect, useState } from 'react';
import {
  CATALOG_FILE,
  PUBLISHED_FILE,
  type Catalog,
  type CatalogEntry,
} from '../../data/format/catalog';
import type { Archive } from '../../data/format/archive';
import { readSbsJson } from '../../data/format/parse';
import type { ID } from '../../domain';

export const DATA_BASE = `${import.meta.env.BASE_URL}data/`;

export interface Published {
  entry: CatalogEntry;
  archive: Archive;
  photoUrl: (id: ID, thumb?: boolean) => string;
}

export class NotPublished extends Error {}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (res.status === 404) throw new NotPublished(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

export async function fetchCatalog(): Promise<Catalog> {
  const c = (await getJson(`${DATA_BASE}${CATALOG_FILE}`)) as Partial<Catalog>;
  return { cemeteries: Array.isArray(c.cemeteries) ? c.cemeteries : [] };
}

export async function fetchPublished(slug: string): Promise<Published> {
  const entry = (await fetchCatalog()).cemeteries.find((c) => c.slug === slug);
  if (!entry) throw new NotPublished(slug);
  const dir = `${DATA_BASE}${entry.path}/`;
  const res = await fetch(`${dir}${PUBLISHED_FILE}`);
  if (!res.ok) throw new Error(`${entry.path}: ${res.status}`);
  const archive = readSbsJson(await res.text());
  return {
    entry,
    archive,
    photoUrl: (id, thumb) => `${dir}${thumb ? 'thumbs' : 'photos'}/${encodeURIComponent(id)}.jpg`,
  };
}

export type Loaded<T> =
  | { state: 'loading' }
  | { state: 'ready'; value: T }
  | { state: 'missing' }
  | { state: 'error'; error: string };

export function useLoad<T>(load: () => Promise<T>, key: string): Loaded<T> {
  const [result, setResult] = useState<{ key: string; loaded: Loaded<T> }>();
  useEffect(() => {
    let live = true;
    load().then(
      (value) => live && setResult({ key, loaded: { state: 'ready', value } }),
      (e: unknown) =>
        live &&
        setResult({
          key,
          loaded:
            e instanceof NotPublished ? { state: 'missing' } : { state: 'error', error: String(e) },
        }),
    );
    return () => {
      live = false;
    };
    // `load` is keyed by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return result?.key === key ? result.loaded : { state: 'loading' };
}
