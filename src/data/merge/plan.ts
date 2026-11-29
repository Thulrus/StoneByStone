/**
 * The merge plan (plan §12.2, §12.3): what importing a file into a cemetery on this device
 * would do, before anything is written. It works out
 *
 * 1. which local cemetery the file is (by id or alias; otherwise suggestions by name and
 *    distance, §21.5),
 * 2. which incoming records are local ones by id or alias (§21.2),
 * 3. sections and rows that are the same by name (§12.2 item 5),
 * 4. which remaining incoming stones are local stones recorded independently (§21.3),
 * 5. the field conflicts among records known to both sides.
 *
 * `applyMerge` (apply.ts) then writes it as one undoable group.
 */
import {
  detectConflicts,
  knownCemetery,
  matchStones,
  suggestCemeteries,
  type Cemetery,
  type CemeterySuggestion,
  type EntityMatch,
  type FieldConflict,
  type ID,
  type MatchStone,
  type MergeableRecord,
  type Monument,
  type Person,
  type Photo,
  type Row,
  type Section,
} from '../../domain';
import type { Archive, Binaries } from '../format/archive';
import { stoneSection } from '../format/sections';
import type { Store } from '../store';
import { remapArchive } from './remap';

export interface RecordConflicts {
  table: 'cemeteries' | 'sections' | 'rows' | 'monuments' | 'persons' | 'features' | 'tags';
  /** The local id (the incoming record is remapped onto it). */
  id: ID;
  conflicts: FieldConflict[];
}

export interface MergeSummary {
  /** Incoming stones that match nothing here. */
  newStones: number;
  likely: number;
  possible: number;
  /** Records known to both sides that the merge will bring up to date. */
  known: number;
  conflicts: number;
}

export interface MergePlan {
  archive: Archive;
  binaries: Binaries;
  /** The local cemetery the file merges into; undefined = it becomes a new cemetery. */
  target: Cemetery | undefined;
  /** True when the file's cemetery id (or an alias) is already here. */
  knownById: boolean;
  /** Local cemeteries the file may be, when it isn't known by id. */
  suggestions: CemeterySuggestion[];
  /** Incoming id → local id, from ids, aliases, and section/row names. */
  idMap: Map<ID, ID>;
  /** Incoming stones not known by id, scored against local stones. */
  matches: EntityMatch[];
  conflicts: RecordConflicts[];
  summary: MergeSummary;
  /** Local people and photos per stone, for pairing people of accepted matches. */
  localPeople: ReadonlyMap<ID, readonly Person[]>;
  localPhotos: ReadonlyMap<ID, readonly Photo[]>;
  /** Every local record id in the target cemetery (any table). */
  localIds: ReadonlySet<ID>;
  /** Local stones by id, for alignment (§21.4). */
  localStones: ReadonlyMap<ID, Monument>;
}

const fold = (s: string | undefined) =>
  (s ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

function groupBy<T>(xs: readonly T[], key: (x: T) => ID | undefined): Map<ID, T[]> {
  const out = new Map<ID, T[]>();
  for (const x of xs) {
    const k = key(x);
    if (k === undefined) continue;
    const list = out.get(k) ?? [];
    list.push(x);
    out.set(k, list);
  }
  return out;
}

/** Local id for an incoming record: same id, a local alias of it, or one of its aliases. */
function resolver<T extends MergeableRecord>(local: readonly T[]) {
  const byId = new Map<ID, ID>();
  for (const r of local) {
    byId.set(r.id, r.id);
    for (const a of r.aliases ?? []) if (!byId.has(a)) byId.set(a, r.id);
  }
  return (r: MergeableRecord): ID | undefined => {
    const direct = byId.get(r.id);
    if (direct !== undefined) return direct;
    for (const a of r.aliases ?? []) {
      const via = byId.get(a);
      if (via !== undefined) return via;
    }
    return undefined;
  };
}

function matchStone(
  m: Monument,
  people: ReadonlyMap<ID, readonly Person[]>,
  photos: ReadonlyMap<ID, readonly Photo[]>,
  sections: ReadonlyMap<ID, Section>,
  rows: ReadonlyMap<ID, Row>,
): MatchStone {
  const row = m.address?.rowId ? rows.get(m.address.rowId) : undefined;
  const sectionId = m.address?.sectionId ?? row?.sectionId;
  return {
    stone: m,
    people: (people.get(m.id) ?? []).filter((p) => !p.deleted),
    phashes: (photos.get(m.id) ?? []).flatMap((p) => (p.phash && !p.deleted ? [p.phash] : [])),
    section: sectionId ? sections.get(sectionId)?.name : undefined,
    row: row?.label,
  };
}

/** Which cemetery a file is, and what the user could pick instead. */
export async function cemeteryFor(
  store: Store,
  archive: Archive,
): Promise<{ target: Cemetery | undefined; suggestions: CemeterySuggestion[] }> {
  const local = await store.db.cemeteries.toArray();
  const target = knownCemetery(archive.cemetery, local);
  if (target) return { target, suggestions: [] };
  return { target: undefined, suggestions: suggestCemeteries(archive.cemetery, local) };
}

/**
 * Plan merging `archive` into `targetId` (a local cemetery), or into a new cemetery when
 * `targetId` is undefined.
 */
export async function planMerge(
  store: Store,
  archive: Archive,
  binaries: Binaries,
  targetId: ID | undefined,
): Promise<MergePlan> {
  const all = await store.db.cemeteries.toArray();
  const target = targetId === undefined ? undefined : all.find((c) => c.id === targetId);
  const known = knownCemetery(archive.cemetery, all);
  const { suggestions } = known
    ? { suggestions: [] }
    : { suggestions: suggestCemeteries(archive.cemetery, all) };
  const d = archive.data;
  const empty: MergePlan = {
    archive,
    binaries,
    target,
    knownById: known !== undefined,
    suggestions,
    idMap: new Map(),
    matches: [],
    conflicts: [],
    summary: {
      newStones: d.monuments.filter((m) => !m.deleted).length,
      likely: 0,
      possible: 0,
      known: 0,
      conflicts: 0,
    },
    localPeople: new Map(),
    localPhotos: new Map(),
    localIds: new Set(),
    localStones: new Map(),
  };
  if (!target) return empty;

  const where = { includeDeleted: true };
  const [sections, rows, monuments, persons, photos, features, tags] = await Promise.all([
    store.sections.listByCemetery(target.id, where),
    store.rows.listByCemetery(target.id, where),
    store.monuments.listByCemetery(target.id, where),
    store.persons.listByCemetery(target.id, where),
    store.photos.listByCemetery(target.id, where),
    store.features.listByCemetery(target.id, where),
    store.tags.listByCemetery(target.id, where),
  ]);
  const idMap = new Map<ID, ID>();
  if (archive.cemetery.id !== target.id) idMap.set(archive.cemetery.id, target.id);
  let knownCount = 0;

  const byId = <T extends { id: ID }>(xs: readonly T[]) => new Map(xs.map((x) => [x.id, x]));
  const localById = new Map<ID, MergeableRecord>(
    [...sections, ...rows, ...monuments, ...persons, ...photos, ...features, ...tags].map((r) => [
      r.id,
      r,
    ]),
  );
  const resolveAll = (incoming: readonly MergeableRecord[], local: readonly MergeableRecord[]) => {
    const resolve = resolver(local);
    for (const r of incoming) {
      const to = resolve(r);
      if (to === undefined) continue;
      if (to !== r.id) idMap.set(r.id, to);
      knownCount++;
    }
  };
  resolveAll(d.sections, sections);
  resolveAll(d.rows, rows);
  resolveAll(d.monuments, monuments);
  resolveAll(d.persons, persons);
  resolveAll(d.features, features);
  resolveAll(d.tags, tags);
  for (const p of d.photos) {
    const to = resolver(photos)(p);
    if (to !== undefined && to !== p.id) idMap.set(p.id, to);
  }

  // Sections and rows recorded separately but named alike are the same (§12.2 item 5).
  const liveSections = sections.filter((s) => !s.deleted);
  for (const s of d.sections) {
    if (idMap.has(s.id) || localById.has(s.id) || s.deleted) continue;
    const same = liveSections.find((x) => fold(x.name) === fold(s.name));
    if (same) idMap.set(s.id, same.id);
  }
  const liveRows = rows.filter((r) => !r.deleted);
  for (const r of d.rows) {
    if (idMap.has(r.id) || localById.has(r.id) || r.deleted) continue;
    const section = r.sectionId === undefined ? undefined : (idMap.get(r.sectionId) ?? r.sectionId);
    const same = liveRows.find((x) => x.sectionId === section && fold(x.label) === fold(r.label));
    if (same) idMap.set(r.id, same.id);
  }

  // Conflicts among records both sides have, compared after the ids are rewritten.
  const mapped = remapArchive(archive, idMap, target.id);
  const lastSeen = await store.lastSeen();
  const conflicts: RecordConflicts[] = [];
  const check = (table: RecordConflicts['table'], incoming: readonly MergeableRecord[]) => {
    for (const r of incoming) {
      const mine = localById.get(r.id);
      if (!mine) continue;
      const found = detectConflicts(mine, r, lastSeen);
      if (found.length) conflicts.push({ table, id: r.id, conflicts: found });
    }
  };
  check('sections', mapped.data.sections);
  check('rows', mapped.data.rows);
  check('monuments', mapped.data.monuments);
  check('persons', mapped.data.persons);
  check('features', mapped.data.features);
  check('tags', mapped.data.tags);
  // Contributor lists are combined on apply, so they are never a conflict to review.
  const cemConflicts = detectConflicts(target, mapped.cemetery as MergeableRecord, lastSeen).filter(
    (c) => c.field !== 'contributors',
  );
  if (cemConflicts.length) {
    conflicts.unshift({ table: 'cemeteries', id: target.id, conflicts: cemConflicts });
  }

  // Stones not known by id or alias: score them against local stones nobody claimed.
  const claimed = new Set<ID>();
  const unknown: Monument[] = [];
  for (const m of d.monuments) {
    const to = idMap.get(m.id) ?? (localById.has(m.id) ? m.id : undefined);
    if (to === undefined) unknown.push(m);
    else claimed.add(to);
  }
  const localPeople = groupBy(persons, (p) => p.monumentId);
  const localPhotos = groupBy(photos, (p) => p.monumentId);
  const inPeople = groupBy(d.persons, (p) => p.monumentId);
  const inPhotos = groupBy(d.photos, (p) => p.monumentId);
  const localSections = byId(sections);
  const localRows = byId(rows);
  const inSections = byId(d.sections);
  const inRows = byId(d.rows);
  // A section file of this same cemetery (plan §14) only competes with stones in its sections,
  // so rebuilding a cemetery part by part doesn't pair stones across a section boundary.
  const parts = archive.cemetery.id === target.id ? archive.manifest.sections : undefined;
  const sectionIds = new Set(sections.map((x) => x.id));
  const inParts = (m: Monument) => !parts || parts.includes(stoneSection(m, sectionIds));
  const matches = matchStones(
    monuments
      .filter((m) => !m.deleted && !claimed.has(m.id) && inParts(m))
      .map((m) => matchStone(m, localPeople, localPhotos, localSections, localRows)),
    unknown.map((m) => matchStone(m, inPeople, inPhotos, inSections, inRows)),
  );

  return {
    ...empty,
    idMap,
    matches,
    conflicts,
    summary: {
      newStones: matches.filter((m) => m.tier === 'new').length,
      likely: matches.filter((m) => m.tier === 'likely').length,
      possible: matches.filter((m) => m.tier === 'possible').length,
      known: knownCount,
      conflicts: conflicts.reduce((n, c) => n + c.conflicts.length, 0),
    },
    localPeople,
    localPhotos,
    localIds: new Set(localById.keys()),
    localStones: byId(monuments),
  };
}
