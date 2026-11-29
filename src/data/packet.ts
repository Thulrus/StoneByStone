/**
 * Share packets (plan §12.1): only what changed since a point, so the file is small enough to
 * email or message. The point is the last time this device shared the cemetery (with anyone,
 * or with one person), or a date the user picks. The share log is a device setting, like the
 * duplicate dismissals: it is not survey data.
 */
import { formatHlc, type HLC, type ID } from '../domain';
import type { Archive } from './format/archive';
import { collectArchive } from './format/export';
import { writeSbs } from './format/sbs';
import type { SectionKey } from './format/sections';
import { getSetting, setSetting } from './settings';
import type { Store } from './store';

export const shareLogKey = (cemeteryId: ID) => `shared:${cemeteryId}`;

export interface ShareLog {
  /** The last share with anyone. */
  any?: HLC;
  /** The last share with each recipient (a contributor id). */
  to: Record<ID, HLC>;
}

export async function shareLog(store: Store, cemeteryId: ID): Promise<ShareLog> {
  return getSetting<ShareLog>(store, shareLogKey(cemeteryId), { to: {} });
}

/** When this cemetery was last shared (with `to`, or with anyone). */
export async function lastShared(store: Store, cemeteryId: ID, to?: ID): Promise<HLC | undefined> {
  const log = await shareLog(store, cemeteryId);
  return to === undefined ? log.any : log.to[to];
}

export async function noteShared(store: Store, cemeteryId: ID, at: HLC, to?: ID): Promise<void> {
  const log = await shareLog(store, cemeteryId);
  const next: ShareLog = { any: log.any && log.any > at ? log.any : at, to: { ...log.to } };
  if (to !== undefined) next.to[to] = at;
  await setSetting(store, shareLogKey(cemeteryId), next);
}

/** The earliest HLC at a wall time, for "changes since <date>". */
export function hlcAt(date: Date): HLC {
  return formatHlc({ wall: Math.max(0, date.getTime()), counter: 0, node: '0'.repeat(16) });
}

export interface Packet {
  archive: Archive;
  blob: Blob;
  /** Record this with `noteShared` once the packet has been sent. */
  at: HLC;
  /** Stamped records in the packet (the cemetery record not counted). */
  records: number;
}

/**
 * A `.sbs` packet of the changes after `since` (everything when `since` is undefined, which
 * is then a full export), optionally of some sections only. Thumbnails always travel; full-size photos only with `photos`.
 */
export async function buildPacket(
  store: Store,
  cemeteryId: ID,
  {
    since,
    photos = false,
    sections,
  }: {
    since?: HLC | undefined;
    photos?: boolean;
    sections?: readonly SectionKey[] | undefined;
  } = {},
): Promise<Packet> {
  // Taken first, so anything written while the packet is built goes in the next one.
  const at = store.device.clock.now();
  const { archive, binaries } = await collectArchive(store, cemeteryId, {
    photos,
    ...(since === undefined ? {} : { since }),
    ...(sections === undefined ? {} : { sections }),
  });
  const { data } = archive;
  const records =
    data.sections.length +
    data.rows.length +
    data.monuments.length +
    data.persons.length +
    data.photos.length +
    data.features.length +
    data.overlays.length +
    data.tags.length;
  return { archive, blob: await writeSbs(archive, binaries), at, records };
}
