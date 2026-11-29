// @vitest-environment node
import { describe, expect, test } from 'vitest';
import type { ID } from '../../domain';
import { collectArchive } from '../format/export';
import type { Store } from '../store';
import { dump, ENTITY_TABLES, freshStore } from '../test/helpers';
import { survey } from '../test/survey';
import { buildPacket } from '../packet';
import { readSbs } from '../format/sbs';
import { applyMerge, conflictKey } from './apply';
import { cemeteryFor, planMerge } from './plan';

async function exported(store: Store, cemeteryId: ID) {
  return collectArchive(store, cemeteryId);
}

describe('merge wizard plan and apply', () => {
  test('two independent surveys: suggest the cemetery, match stones, alias, undo', async () => {
    const a = await freshStore();
    const mine = await survey(a.store, 'Oak Hill', [0, 1, 2, 3]);
    const b = await freshStore(Date.UTC(2026, 1, 1));
    const theirs = await survey(b.store, 'Oak Hill Cemetery', [2, 3, 4, 5], true);
    const { archive, binaries } = await exported(b.store, theirs.cem.id);

    const found = await cemeteryFor(a.store, archive);
    expect(found.target).toBeUndefined();
    expect(found.suggestions.map((s) => s.cemetery.id)).toEqual([mine.cem.id]);

    const plan = await planMerge(a.store, archive, binaries, mine.cem.id);
    // Section "A" and row "1" are the same by name; stones 2 and 3 are likely matches.
    expect(plan.idMap.get(theirs.section.id)).toBe(mine.section.id);
    expect(plan.idMap.get(theirs.row.id)).toBe(mine.row.id);
    expect(plan.summary).toMatchObject({ likely: 2, newStones: 2 });
    const likely = plan.matches.filter((m) => m.tier === 'likely');
    expect(likely.map((m) => m.local?.stone.id).sort()).toEqual(
      [mine.stones[2], mine.stones[3]].sort(),
    );
    // The cemetery names differ: a conflict to review.
    expect(plan.conflicts[0]).toMatchObject({ table: 'cemeteries', id: mine.cem.id });

    const tables = [...ENTITY_TABLES, 'history', 'contributors'];
    const before = await dump(a.db, tables);
    const accepted = new Set(likely.map((m) => m.incoming.stone.id));
    await applyMerge(a.store, plan, {
      accepted,
      keep: new Map([[conflictKey(plan.conflicts[0]!, 'name'), 'local']]),
    });

    const cem = await a.store.cemeteries.get(mine.cem.id);
    expect(cem?.name).toBe('Oak Hill');
    expect(cem?.aliases).toEqual([theirs.cem.id]);
    expect(cem?.contributors).toHaveLength(2);
    expect(await a.store.cemeteries.get(theirs.cem.id)).toBeUndefined();
    const stones = await a.store.monuments.listByCemetery(mine.cem.id);
    expect(stones).toHaveLength(6);
    expect((await a.store.monuments.get(mine.stones[2]!))?.aliases).toEqual([theirs.stones[2]]);
    // People on matched stones were paired, not duplicated ("Wm." is William).
    expect(await a.store.persons.listByCemetery(mine.cem.id)).toHaveLength(6);
    expect(await a.store.sections.listByCemetery(mine.cem.id)).toHaveLength(1);
    expect(await a.store.rows.listByCemetery(mine.cem.id)).toHaveLength(1);
    const history = await a.db.history.where('cemeteryId').equals(mine.cem.id).toArray();
    expect(history.some((h) => h.op === 'merge' && h.group)).toBe(true);

    // One undo puts everything back as it was.
    await a.store.undo();
    expect(await dump(a.db, tables)).toEqual(before);
  });

  test('aliased cemeteries and stones merge automatically next time', async () => {
    const a = await freshStore();
    const mine = await survey(a.store, 'Oak Hill', [0, 1, 2]);
    const b = await freshStore(Date.UTC(2026, 1, 1));
    const theirs = await survey(b.store, 'Oak Hill', [1, 2, 3]);
    const first = await exported(b.store, theirs.cem.id);
    const plan = await planMerge(a.store, first.archive, first.binaries, mine.cem.id);
    await applyMerge(a.store, plan, {
      accepted: new Set(
        plan.matches.filter((m) => m.tier === 'likely').map((m) => m.incoming.stone.id),
      ),
    });

    b.advance(86_400_000);
    await b.store.monuments.update(theirs.stones[2]!, { material: 'slate' });
    const packet = await buildPacket(b.store, theirs.cem.id, {
      since: (await b.store.monuments.get(theirs.stones[2]!))!.createdAt,
    });
    const { archive, binaries } = await readSbs(packet.blob);

    const found = await cemeteryFor(a.store, archive);
    expect(found.target?.id).toBe(mine.cem.id);
    const next = await planMerge(a.store, archive, binaries, mine.cem.id);
    expect(next.knownById).toBe(true);
    expect(next.idMap.get(theirs.stones[2]!)).toBe(mine.stones[2]);
    expect(next.matches.filter((m) => m.incoming.stone.id === theirs.stones[2])).toEqual([]);
    await applyMerge(a.store, next, { accepted: new Set() });
    expect(await a.store.monuments.get(mine.stones[2]!)).toMatchObject({ material: 'slate' });
    expect(await a.store.monuments.listByCemetery(mine.cem.id)).toHaveLength(4);
  });

  test('same-id conflicts can be decided either way, in the same undo step', async () => {
    const a = await freshStore();
    const mine = await survey(a.store, 'Oak Hill', [0]);
    const b = await freshStore();
    const full = await exported(a.store, mine.cem.id);
    const { importArchive } = await import('../format/import');
    await importArchive(b.store, full.archive, full.binaries);
    a.advance(1000);
    b.advance(2000);
    await a.store.monuments.update(mine.stones[0]!, { material: 'marble' });
    await b.store.monuments.update(mine.stones[0]!, { material: 'slate' });
    const theirs = await exported(b.store, mine.cem.id);

    const plan = await planMerge(a.store, theirs.archive, theirs.binaries, mine.cem.id);
    expect(plan.summary.conflicts).toBe(1);
    const c = plan.conflicts[0]!;
    expect(c.conflicts[0]).toMatchObject({ field: 'material', kept: 'remote' });
    await applyMerge(a.store, plan, {
      accepted: new Set(),
      keep: new Map([[conflictKey(c, 'material'), 'local']]),
    });
    expect((await a.store.monuments.get(mine.stones[0]!))?.material).toBe('marble');
    await a.store.undo();
    expect((await a.store.monuments.get(mine.stones[0]!))?.material).toBe('marble');
    expect(a.store.canUndo).toBe(true); // the edit itself is still there to undo
  });
});
