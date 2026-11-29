/**
 * Apply a merge plan (plan §12.3): the accepted stone matches (and the people and photos on
 * them) join the id map, the archive is rewritten onto local ids, and everything is merged
 * as one history group and one undo step. Field conflicts the user decided the other way
 * are written in the same step.
 */
import { pairPeople, type ID, type MergeableRecord } from '../../domain';
import type { ImportSummary } from '../format/import';
import { importArchive } from '../format/import';
import type { Repo } from '../repository';
import type { Store } from '../store';
import type { MergePlan, RecordConflicts } from './plan';
import { conflictKey, type Side } from './keys';
import { remapArchive, remapBinaries } from './remap';
import { alignArchive, newestStamp, type Alignment } from './align';

export { conflictKey, type Side } from './keys';

export interface MergeDecisions {
  /** Incoming stone ids whose suggested match the user accepted. */
  accepted: ReadonlySet<ID>;
  /** `conflictKey(...)` → the side to keep, where the user chose. */
  keep?: ReadonlyMap<string, Side>;
  /** Move their positions onto ours (§21.4), from `fitAlignment`. */
  alignment?: Alignment | undefined;
}

/** The plan's id map plus the accepted matches and the people and photos on them. */
export function finalIdMap(plan: MergePlan, accepted: ReadonlySet<ID>): Map<ID, ID> {
  const map = new Map(plan.idMap);
  const inPhotos = plan.archive.data.photos;
  for (const m of plan.matches) {
    if (!m.local || !accepted.has(m.incoming.stone.id)) continue;
    const localId = m.local.stone.id;
    map.set(m.incoming.stone.id, localId);
    const mine = (plan.localPeople.get(localId) ?? []).filter((p) => !p.deleted);
    for (const pair of pairPeople(mine, m.incoming.people)) {
      map.set(pair.incoming.id, pair.local.id);
    }
    const bySha = new Map((plan.localPhotos.get(localId) ?? []).map((p) => [p.sha256, p.id]));
    for (const p of inPhotos) {
      if (p.monumentId !== m.incoming.stone.id) continue;
      const same = bySha.get(p.sha256);
      if (same !== undefined) map.set(p.id, same);
    }
  }
  return map;
}

export async function applyMerge(
  store: Store,
  plan: MergePlan,
  decisions: MergeDecisions,
): Promise<ImportSummary> {
  const { archive, target } = plan;
  const targetId = target?.id ?? archive.cemetery.id;
  const map = finalIdMap(plan, decisions.accepted);
  let incoming = archive;
  if (decisions.alignment && target) {
    const clock = store.device.clock;
    const newest = newestStamp(archive);
    if (newest !== undefined) clock.receive(newest);
    const stamp = { hlc: clock.now(), by: store.device.contributorId };
    incoming = alignArchive(archive, decisions.alignment, plan, map, stamp);
  }
  const remapped = remapArchive(incoming, map, targetId);
  const binaries = remapBinaries(plan.binaries, map);
  const name = target?.name ?? archive.cemetery.name;

  const overrides: { table: RecordConflicts['table']; id: ID; field: string; value: unknown }[] =
    [];
  for (const rc of plan.conflicts) {
    for (const c of rc.conflicts) {
      const want = decisions.keep?.get(conflictKey(rc, c.field));
      if (want === undefined || want === c.kept) continue;
      overrides.push({
        table: rc.table,
        id: rc.id,
        field: c.field,
        value: want === 'local' ? c.local : c.remote,
      });
    }
  }

  return importArchive(store, remapped, binaries, {
    label: target ? `Merge into ${name}` : `Import ${name}`,
    op: target ? 'merge' : 'import',
    after: async () => {
      for (const o of overrides) {
        const repo = store[o.table] as unknown as Repo<MergeableRecord>;
        await repo.update(o.id, { [o.field]: o.value } as never);
      }
      // Both sides' contributors keep their credit, whichever list won the merge.
      if (target) {
        const now = await store.cemeteries.get(targetId);
        const all = [...new Set([...target.contributors, ...archive.cemetery.contributors])];
        if (now && all.some((c) => !now.contributors.includes(c))) {
          await store.cemeteries.update(targetId, { contributors: all });
        }
      }
    },
  });
}
