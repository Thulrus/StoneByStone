/**
 * Backup tracking (plan §14): which stones changed since this device last exported their
 * cemetery, and when to remind the user.
 *
 * A backup records the clock's HLC at export time. A stone is "not backed up" when it, or a
 * person or photo on it, carries a stamp newer than that. Records brought in from a file keep
 * their original stamps, so they don't count unless they are newer than the last backup.
 * A file of some sections (plan §14) marks only those sections; a stone counts as backed up
 * from the newer of its cemetery's mark and its section's.
 */
import { compareHlc, type HLC, type ID, type MergeableRecord } from '../domain';
import { saveClock } from './device';
import { stoneSection, type SectionKey } from './format/sections';
import { getSetting, setSetting } from './settings';
import type { Store } from './store';

const backupKey = (cemeteryId: ID) => `backup:${cemeteryId}`;
const sectionsKey = (cemeteryId: ID) => `backup:${cemeteryId}:sections`;
const NO_SECTION = 'none';
const markKey = (k: SectionKey) => k ?? NO_SECTION;
const REMINDED_KEY = 'backupRemindedAt';

export interface BackupMark {
  /** HLC taken right after the export was written. */
  hlc: HLC;
  /** Wall-clock milliseconds, for "last backed up 3 days ago". */
  at: number;
}

export async function lastBackup(store: Store, cemeteryId: ID): Promise<BackupMark | undefined> {
  return getSetting<BackupMark | undefined>(store, backupKey(cemeteryId), undefined);
}

/** The mark for a backup whose data was collected after `hlc`. */
export function markAt(hlc: HLC, at = Date.now()): BackupMark {
  return { hlc, at };
}

/** The mark for a backup that starts now. Take it before collecting the data. */
export function backupMark(store: Store, at = Date.now()): BackupMark {
  return { hlc: store.device.clock.now(), at };
}

/** Section backups of a cemetery, keyed by section id (`none` = no section). */
export async function sectionBackups(
  store: Store,
  cemeteryId: ID,
): Promise<Record<string, BackupMark>> {
  return getSetting<Record<string, BackupMark>>(store, sectionsKey(cemeteryId), {});
}

/** Record a backup of the whole cemetery, or of only `sections` when given. */
export async function markBackedUp(
  store: Store,
  cemeteryId: ID,
  mark: BackupMark = backupMark(store),
  sections?: readonly SectionKey[],
): Promise<void> {
  if (sections === undefined) await setSetting(store, backupKey(cemeteryId), mark);
  else {
    const marks = { ...(await sectionBackups(store, cemeteryId)) };
    for (const k of sections) marks[markKey(k)] = mark;
    await setSetting(store, sectionsKey(cemeteryId), marks);
  }
  await saveClock(store.db, store.device.clock);
}

const later = (a: BackupMark | undefined, b: BackupMark | undefined) =>
  !a ? b : !b ? a : compareHlc(a.hlc, b.hlc) >= 0 ? a : b;

function latestStamp(r: MergeableRecord): HLC | undefined {
  let latest: HLC | undefined = r.createdAt;
  const all = Object.values(r.stamps).map((s) => s.hlc);
  if (r.deleted) all.push(r.deleted.hlc);
  for (const h of all) if (latest === undefined || compareHlc(h, latest) > 0) latest = h;
  return latest;
}

const newerThan = (r: MergeableRecord, since: HLC | undefined) => {
  if (since === undefined) return true;
  const l = latestStamp(r);
  return l !== undefined && compareHlc(l, since) > 0;
};

export interface BackupStatus {
  cemeteryId: ID;
  unbacked: number;
  /**
   * The backup that matters for the reminder: with unsaved stones, the oldest mark covering
   * them (absent if one has none); otherwise the newest mark of any kind.
   */
  last?: BackupMark;
}

/** Live stones in the cemetery with changes not yet in a backup, and the marks they go by. */
export async function cemeteryBackup(store: Store, cemeteryId: ID): Promise<BackupStatus> {
  const [whole, bySection] = await Promise.all([
    lastBackup(store, cemeteryId),
    sectionBackups(store, cemeteryId),
  ]);
  const sections = await store.sections.listByCemetery(cemeteryId, { includeDeleted: true });
  const known = new Set(sections.map((s) => s.id));
  const monuments = await store.monuments.listByCemetery(cemeteryId);
  const markOf = new Map(
    monuments.map((m) => [m.id, later(whole, bySection[markKey(stoneSection(m, known))])]),
  );
  const changed = new Set(
    monuments.filter((m) => newerThan(m, markOf.get(m.id)?.hlc)).map((m) => m.id),
  );
  const linked = [
    ...(await store.persons.listByCemetery(cemeteryId, { includeDeleted: true })),
    ...(await store.photos.listByCemetery(cemeteryId, { includeDeleted: true })),
  ];
  for (const r of linked) {
    const id = r.monumentId;
    if (id && markOf.has(id) && newerThan(r, markOf.get(id)?.hlc)) changed.add(id);
  }

  let last: BackupMark | undefined;
  if (changed.size > 0) {
    const marks = [...changed].map((id) => markOf.get(id));
    if (marks.every((m) => m !== undefined)) {
      last = marks.reduce((a, b) => (a.at <= b.at ? a : b));
    }
  } else {
    last = [whole, ...Object.values(bySection)].reduce(
      (a, b) => (!b ? a : !a || b.at > a.at ? b : a),
      undefined as BackupMark | undefined,
    );
  }
  return { cemeteryId, unbacked: changed.size, ...(last ? { last } : {}) };
}

export async function unbackedStones(store: Store, cemeteryId: ID): Promise<number> {
  return (await cemeteryBackup(store, cemeteryId)).unbacked;
}

/** Backup state of every live cemetery. */
export async function backupStatus(store: Store): Promise<BackupStatus[]> {
  const cemeteries = (await store.db.cemeteries.toArray()).filter((c) => !c.deleted);
  const out: BackupStatus[] = [];
  for (const c of cemeteries) out.push(await cemeteryBackup(store, c.id));
  return out;
}

/** How long unsaved work may sit before the user is reminded again. */
export const REMIND_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
/** At most one reminder per day. */
export const REMIND_EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether to remind now: there is unsaved work, the oldest backup among the affected
 * cemeteries is more than a few days old (or missing), and no reminder was shown today.
 */
export function reminderDue(
  statuses: readonly BackupStatus[],
  remindedAt: number | undefined,
  now: number,
): boolean {
  const pending = statuses.filter((s) => s.unbacked > 0);
  if (pending.length === 0) return false;
  if (remindedAt !== undefined && now - remindedAt < REMIND_EVERY_MS) return false;
  return pending.some((s) => s.last === undefined || now - s.last.at >= REMIND_AFTER_MS);
}

export async function lastReminded(store: Store): Promise<number | undefined> {
  return getSetting<number | undefined>(store, REMINDED_KEY, undefined);
}

export async function noteReminded(store: Store, at = Date.now()): Promise<void> {
  await setSetting(store, REMINDED_KEY, at);
}
