// @vitest-environment node
import { describe, expect, test } from 'vitest';
import type { Position } from '../../domain';
import { distanceM, localProjection } from '../../geo';
import { collectArchive } from '../format/export';
import { freshStore } from '../test/helpers';
import { survey } from '../test/survey';
import { alignmentPairs, alignPoint, fitAlignment } from './align';
import { applyMerge, finalIdMap } from './apply';
import { planMerge } from './plan';

const ORIGIN: [number, number] = [-72.5, 43.6];
const proj = localProjection(ORIGIN);
const at = (x: number, y: number): Position => {
  const [lng, lat] = proj.toLngLat([x, y]);
  return { lng, lat, source: 'gps' };
};

describe('fitAlignment', () => {
  test('recovers a rotated, shifted survey within GPS noise', () => {
    const local: [number, number][] = [
      [0, 0],
      [10, 0],
      [0, 15],
      [12, 14],
      [5, 7],
    ];
    const rot = (8 * Math.PI) / 180;
    const noise = [0.2, -0.15, 0.1, -0.2, 0.05];
    const pairs = local.map(([x, y], i) => {
      // Theirs = ours rotated by −8° and shifted 4 m east, 3 m south.
      const tx = Math.cos(-rot) * x - Math.sin(-rot) * y + 4 + noise[i]!;
      const ty = Math.sin(-rot) * x + Math.cos(-rot) * y - 3 - noise[i]!;
      return { id: String(i), from: at(tx, ty), to: at(x, y) };
    });
    const a = fitAlignment(pairs)!;
    expect(a.suggested).toBe(true);
    expect(a.beforeM).toBeGreaterThan(4);
    expect(a.afterM).toBeLessThan(0.3);
    expect(Math.abs(a.rotationDeg - 8)).toBeLessThan(1.5);
    expect(a.scale).toBeCloseTo(1, 1);
  });

  test('is not suggested when the surveys already agree', () => {
    const pairs = [
      { id: 'a', from: at(0.3, 0.1), to: at(0, 0) },
      { id: 'b', from: at(9.8, -0.2), to: at(10, 0) },
      { id: 'c', from: at(0.1, 5.3), to: at(0, 5) },
    ];
    expect(fitAlignment(pairs)?.suggested).toBe(false);
    expect(fitAlignment(pairs.slice(0, 1))).toBeUndefined();
  });
});

describe('aligned merge', () => {
  test('the offset survey lands on ours, matched stones keep our positions, re-import is a no-op', async () => {
    const a = await freshStore();
    const mine = await survey(a.store, 'Oak Hill', [0, 1, 2, 3]);
    const b = await freshStore(Date.UTC(2026, 1, 1));
    // Their phone reads 2.2 m east (0.8 + 1.4) and 3 m north of ours.
    const theirs = await survey(b.store, 'Oak Hill', [2, 3, 4, 5], true, [1.4, 3]);
    const { archive, binaries } = await collectArchive(b.store, theirs.cem.id);

    const plan = await planMerge(a.store, archive, binaries, mine.cem.id);
    const accepted = new Set(
      plan.matches.filter((m) => m.tier === 'likely').map((m) => m.incoming.stone.id),
    );
    expect(accepted.size).toBe(2);
    const alignment = fitAlignment(alignmentPairs(plan, accepted))!;
    expect(alignment.suggested).toBe(true);
    expect(alignment.beforeM).toBeCloseTo(Math.hypot(2.2, 3), 0);
    expect(alignment.afterM).toBeLessThan(0.1);

    const ours2 = (await a.store.monuments.get(mine.stones[2]!))!.position!;
    await applyMerge(a.store, plan, { accepted, alignment });

    expect((await a.store.monuments.get(mine.stones[2]!))?.position).toEqual(ours2);
    const map = finalIdMap(plan, accepted);
    for (const i of [4, 5]) {
      const id = map.get(theirs.stones[i]!) ?? theirs.stones[i]!;
      const p = (await a.store.monuments.get(id))!.position!;
      expect(p.source).toBe('aligned');
      // Where stone i would be in our survey: 2.5 m per stone east of stone 0.
      const want: [number, number] = [-72.5 + (i * 2.5) / 80_000, 43.6];
      expect(distanceM([p.lng, p.lat], want)).toBeLessThan(0.1);
    }

    // The same file again: nothing changes, aligned or not.
    const stones = JSON.stringify(await a.store.monuments.listByCemetery(mine.cem.id));
    for (const align of [true, false]) {
      const again = await planMerge(a.store, archive, binaries, mine.cem.id);
      expect(again.summary).toMatchObject({ newStones: 0, likely: 0, possible: 0 });
      const fit = fitAlignment(alignmentPairs(again, new Set()));
      const r = await applyMerge(a.store, again, {
        accepted: new Set(),
        alignment: align ? fit : undefined,
      });
      expect(r.created).toBe(0);
      expect(JSON.stringify(await a.store.monuments.listByCemetery(mine.cem.id))).toBe(stones);
    }
  });

  test('alignPoint moves a point by the fitted shift', () => {
    const a = fitAlignment([
      { id: 'a', from: at(3, 0), to: at(0, 0) },
      { id: 'b', from: at(13, 0), to: at(10, 0) },
    ])!;
    const p = alignPoint(a, [at(23, 0).lng, at(23, 0).lat]);
    expect(distanceM(p, [at(20, 0).lng, at(20, 0).lat])).toBeLessThan(0.01);
  });
});
