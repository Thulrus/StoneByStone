/**
 * Rewrite an incoming archive's ids onto the local ones it matched (plan §21.3, §21.5). Pure.
 * A record whose id changes keeps its old id in `aliases`, so the next file from the same
 * person resolves to the local record without matching again. Every reference to a remapped
 * id (cemetery, section, row, stone, person, photo) follows.
 */
import type {
  HistoryEntry,
  ID,
  MapFeature,
  Monument,
  Overlay,
  Person,
  Photo,
  Row,
  Section,
  Stamped,
  TagDef,
} from '../../domain';
import type { Archive, Binaries } from '../format/archive';
import { emptyBinaries } from '../format/archive';

export type IdMap = ReadonlyMap<ID, ID>;

const sortedUnique = (ids: readonly ID[]) => [...new Set(ids)].sort();

function renamed<T extends { id: ID; aliases?: ID[] }>(r: T, map: IdMap): T {
  const to = map.get(r.id);
  if (to === undefined || to === r.id) return r;
  return { ...r, id: to, aliases: sortedUnique([...(r.aliases ?? []), r.id]) };
}

export function remapArchive(archive: Archive, map: IdMap, cemeteryId: ID): Archive {
  const id = (x: ID) => map.get(x) ?? x;
  const opt = (x: ID | undefined) => (x === undefined ? undefined : id(x));
  const base = <T extends Stamped>(r: T): T => ({ ...renamed(r, map), cemeteryId });
  const cemMap = new Map(map);
  if (archive.cemetery.id !== cemeteryId) cemMap.set(archive.cemetery.id, cemeteryId);
  const d = archive.data;

  const sections = d.sections.map((s): Section => base(s));
  const rows = d.rows.map((r): Row => {
    const out = base(r);
    if (r.sectionId !== undefined) out.sectionId = id(r.sectionId);
    return out;
  });
  const monuments = d.monuments.map((m): Monument => {
    const out = base(m);
    if (m.address) {
      const a = { ...m.address };
      if (a.sectionId !== undefined) a.sectionId = id(a.sectionId);
      if (a.rowId !== undefined) a.rowId = id(a.rowId);
      out.address = a;
    }
    if (m.relatedMonuments) {
      out.relatedMonuments = m.relatedMonuments.map((x) => ({ ...x, id: id(x.id) }));
    }
    if (m.featureIds) out.featureIds = m.featureIds.map(id);
    return out;
  });
  const persons = d.persons.map((p): Person => {
    const out = base(p);
    const mid = opt(p.monumentId);
    if (mid !== undefined) out.monumentId = mid;
    if (p.relations) out.relations = p.relations.map((x) => ({ ...x, personId: id(x.personId) }));
    return out;
  });
  const photos = d.photos.map((p): Photo => ({ ...base(p), monumentId: id(p.monumentId) }));
  const features = d.features.map((f): MapFeature => base(f));
  const overlays = d.overlays.map((o): Overlay => base(o));
  const tags = d.tags.map((t): TagDef => base(t));
  const history = d.history.map((h): HistoryEntry => ({
    ...h,
    cemeteryId,
    entityId: cemMap.get(h.entityId) ?? h.entityId,
  }));
  const cemetery = renamed({ ...archive.cemetery }, cemMap);

  return {
    manifest: { ...archive.manifest, cemeteryId },
    cemetery,
    data: {
      sections,
      rows,
      monuments,
      persons,
      photos,
      features,
      overlays,
      tags,
      contributors: d.contributors,
      history,
    },
  };
}

/** Photo and thumbnail bytes follow their photo's new id. Overlay images keep theirs. */
export function remapBinaries(binaries: Binaries, map: IdMap): Binaries {
  const out = emptyBinaries();
  for (const [k, v] of binaries.photos) out.photos.set(map.get(k) ?? k, v);
  for (const [k, v] of binaries.thumbs) out.thumbs.set(map.get(k) ?? k, v);
  for (const [k, v] of binaries.overlays) out.overlays.set(k, v);
  return out;
}
