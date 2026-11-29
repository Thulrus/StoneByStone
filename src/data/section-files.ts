/**
 * What a per-section file would hold (plan §14): the choices for the Share dialog and the
 * Export page, with a quick size estimate so the user sees it before the file is built.
 */
import type { ID } from '../domain';
import { stoneSection, type SectionKey } from './format/sections';
import type { Store } from './store';

export interface SectionChoice {
  /** `null` = stones with no section. */
  key: SectionKey;
  /** The section's name; empty for "No section". */
  name: string;
  stones: number;
  /** Full-size photo bytes on its stones. */
  photoBytes: number;
  /** Thumbnails and records, roughly. */
  otherBytes: number;
}

/** A stored thumbnail is about this size (plan §14). */
export const THUMB_BYTES = 20_000;
const encoder = new TextEncoder();
const jsonBytes = (v: unknown) => encoder.encode(JSON.stringify(v)).length;

/** Live sections in order, then "No section" when anything has none. */
export async function sectionChoices(store: Store, cemeteryId: ID): Promise<SectionChoice[]> {
  const all = await store.sections.listByCemetery(cemeteryId, { includeDeleted: true });
  const known = new Set(all.map((s) => s.id));
  const live = all
    .filter((s) => !s.deleted)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
  const out = new Map<SectionKey, SectionChoice>(
    live.map((s) => [s.id, { key: s.id, name: s.name, stones: 0, photoBytes: 0, otherBytes: 0 }]),
  );
  const none = (): SectionChoice => {
    let c = out.get(null);
    if (!c) out.set(null, (c = { key: null, name: '', stones: 0, photoBytes: 0, otherBytes: 0 }));
    return c;
  };
  const at = (k: SectionKey) => out.get(k) ?? none();

  const stoneKey = new Map<ID, SectionKey>();
  for (const m of await store.monuments.listByCemetery(cemeteryId)) {
    const k = stoneSection(m, known);
    stoneKey.set(m.id, k);
    const c = at(k);
    c.stones++;
    c.otherBytes += jsonBytes(m);
  }
  for (const p of await store.persons.listByCemetery(cemeteryId)) {
    const k = p.monumentId !== undefined ? stoneKey.get(p.monumentId) : undefined;
    at(k ?? null).otherBytes += jsonBytes(p);
  }
  for (const p of await store.photos.listByCemetery(cemeteryId)) {
    const k = stoneKey.get(p.monumentId);
    if (k === undefined) continue;
    const c = at(k);
    c.photoBytes += p.bytes;
    c.otherBytes += THUMB_BYTES + jsonBytes(p);
  }
  for (const r of await store.rows.listByCemetery(cemeteryId)) {
    if (r.sectionId === undefined || !known.has(r.sectionId)) none();
  }
  return [...out.values()];
}

/** Estimated size of a file of these choices. */
export function estimateBytes(choices: readonly SectionChoice[], photos: boolean): number {
  return choices.reduce((n, c) => n + c.otherBytes + (photos ? c.photoBytes : 0), 0);
}
