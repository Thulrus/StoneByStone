/**
 * Dataset alignment (plan §21.4). Two people's GPS often disagree by a few metres in one
 * direction. Stones both of them recorded (accepted matches, and stones known by alias from an
 * earlier merge) are control pairs: a least-squares similarity (Umeyama) maps their positions
 * onto ours, and the same transform moves the rest of their positions. Matched stones keep
 * our position; every moved or kept position gets a fresh stamp (moved ones `source:
 * 'aligned'`), so it is our edit and a later re-import of the same file can't move it back.
 */
import type { Geometry, Position as GeoPosition } from 'geojson';
import type { HLC, ID, Monument, Position, Stamp } from '../../domain';
import {
  applyAffine,
  distanceM,
  fitSimilarity,
  localProjection,
  type Affine,
  type ControlPair,
  type XY,
} from '../../geo';
import type { Archive } from '../format/archive';
import type { MergePlan } from './plan';

export interface AlignPair {
  /** The incoming stone. */
  id: ID;
  from: Position;
  to: Position;
}

export interface Alignment {
  pairs: AlignPair[];
  /** Local metric frame the transform works in. */
  origin: [number, number];
  transform: Affine;
  scale: number;
  rotationDeg: number;
  /** RMS distance between the pairs before and after the transform, metres. */
  beforeM: number;
  afterM: number;
  /** Per-pair residual after the transform, metres (same order as `pairs`). */
  residuals: number[];
  /** True when the pairs show a systematic offset that the transform removes. */
  suggested: boolean;
}

/** Below this the two surveys already agree; GPS noise alone is about this size. */
const MIN_OFFSET_M = 1;
/** Scale further from 1 than this is noise (two phones' GPS don't disagree on size). */
const MAX_SCALE_DEV = 0.05;

const ll = (p: Position): [number, number] => [p.lng, p.lat];

/** Control pairs: stones both sides have, with a position on both. */
export function alignmentPairs(plan: MergePlan, accepted: ReadonlySet<ID>): AlignPair[] {
  const out: AlignPair[] = [];
  for (const m of plan.matches) {
    const from = m.incoming.stone.position;
    const to = m.local?.stone.position;
    if (from && to && accepted.has(m.incoming.stone.id))
      out.push({ id: m.incoming.stone.id, from, to });
  }
  for (const m of plan.archive.data.monuments) {
    const localId = plan.idMap.get(m.id);
    const to = localId === undefined ? undefined : plan.localStones.get(localId)?.position;
    if (m.position && to && !m.deleted) out.push({ id: m.id, from: m.position, to });
  }
  return out;
}

export function fitAlignment(pairs: readonly AlignPair[]): Alignment | undefined {
  if (pairs.length < 2) return undefined;
  const n = pairs.length;
  const origin: [number, number] = [
    pairs.reduce((s, p) => s + p.to.lng, 0) / n,
    pairs.reduce((s, p) => s + p.to.lat, 0) / n,
  ];
  const proj = localProjection(origin);
  const cps: ControlPair[] = pairs.map((p) => ({
    from: proj.toLocal(ll(p.from)),
    to: proj.toLocal(ll(p.to)),
  }));
  let fit = fitSimilarity(cps);
  if (fit && Math.abs(fit.scale - 1) > MAX_SCALE_DEV) fit = fitSimilarity(cps, { scale: false });
  if (!fit) return undefined;
  const before = pairs.map((p) => distanceM(ll(p.from), ll(p.to)));
  const beforeM = Math.sqrt(before.reduce((s, d) => s + d * d, 0) / n);
  return {
    pairs: [...pairs],
    origin,
    transform: fit.transform,
    scale: fit.scale,
    rotationDeg: (fit.rotation * 180) / Math.PI,
    beforeM,
    afterM: fit.rms,
    residuals: fit.residuals,
    suggested: beforeM >= MIN_OFFSET_M && fit.rms < beforeM / 2,
  };
}

/** A point moved by the alignment. */
export function alignPoint(a: Alignment, p: [number, number]): [number, number] {
  const proj = localProjection(a.origin);
  return proj.toLngLat(applyAffine(a.transform, proj.toLocal(p) as XY));
}

function alignGeometry(a: Alignment, g: Geometry): Geometry {
  const pt = (c: GeoPosition): GeoPosition => alignPoint(a, [c[0] ?? 0, c[1] ?? 0]);
  switch (g.type) {
    case 'Point':
      return { ...g, coordinates: pt(g.coordinates) };
    case 'MultiPoint':
    case 'LineString':
      return { ...g, coordinates: g.coordinates.map(pt) };
    case 'MultiLineString':
    case 'Polygon':
      return { ...g, coordinates: g.coordinates.map((r) => r.map(pt)) };
    case 'MultiPolygon':
      return { ...g, coordinates: g.coordinates.map((p) => p.map((r) => r.map(pt))) };
    case 'GeometryCollection':
      return { ...g, geometries: g.geometries.map((x) => alignGeometry(a, x)) };
  }
}

/**
 * The archive with its positions moved onto ours. `matched` are incoming stone ids that are
 * local stones (accepted matches and alias-known stones): they keep our position when we
 * have one. Records known here by the same id are left alone (they are already one dataset).
 * `stamp` must be newer than every stamp in the archive.
 */
export function alignArchive(
  archive: Archive,
  a: Alignment,
  plan: Pick<MergePlan, 'localIds' | 'localStones'>,
  matched: ReadonlyMap<ID, ID>,
  stamp: Stamp,
): Archive {
  const same = (id: ID) => plan.localIds.has(id);
  const restamp = <T extends { stamps: Record<string, Stamp> }>(r: T, k: string): T => ({
    ...r,
    stamps: { ...r.stamps, [k]: stamp },
  });
  const d = archive.data;
  const monuments = d.monuments.map((m): Monument => {
    if (!m.position || same(m.id)) return m;
    const localId = matched.get(m.id);
    const local = localId === undefined ? undefined : plan.localStones.get(localId);
    if (local?.position) {
      // Ours stands. If their reading is newer, ours is re-stamped so it wins now and later.
      const mine = local.stamps.position?.hlc ?? '';
      const theirs = m.stamps.position?.hlc ?? '';
      return theirs > mine ? restamp({ ...m, position: local.position }, 'position') : m;
    }
    const [lng, lat] = alignPoint(a, ll(m.position));
    return restamp({ ...m, position: { ...m.position, lng, lat, source: 'aligned' } }, 'position');
  });
  const geo = <T extends { id: ID; stamps: Record<string, Stamp> }, K extends keyof T & string>(
    r: T,
    k: K,
  ): T => {
    const g = r[k] as Geometry | undefined;
    if (!g || same(r.id)) return r;
    return restamp({ ...r, [k]: alignGeometry(a, g) }, k);
  };
  return {
    ...archive,
    data: {
      ...d,
      monuments,
      sections: d.sections.map((s) => geo(s, 'boundary')),
      rows: d.rows.map((r) => geo(r, 'line')),
      features: d.features.map((f) => geo(f, 'geometry')),
    },
  };
}

/** Newest HLC in an archive's records, so an alignment stamp can be later than all of them. */
export function newestStamp(archive: Archive): HLC | undefined {
  let max: HLC | undefined;
  const d = archive.data;
  for (const r of [...d.monuments, ...d.sections, ...d.rows, ...d.features]) {
    for (const s of Object.values(r.stamps)) if (max === undefined || s.hlc > max) max = s.hlc;
  }
  return max;
}
