/**
 * The public copy of an archive for a publish bundle (plan §13.2, §16). It drops everything a
 * visitor has no use for or should not see: tombstones, history, notes, contributor contact
 * details, overlays (plats can be someone else's copyright), and the people the privacy
 * filter leaves out.
 */
import { applyPrivacy, type HiddenReason, type PrivacyOptions } from '../../domain';
import { COLLECTION_NAMES, type Archive, type ArchiveData, type Binaries } from './archive';

/** Long edge of published photos; each is also kept under `PUBLISH_PHOTO_BYTES`. */
export const PUBLISH_PHOTO_PX = 1200;
export const PUBLISH_PHOTO_BYTES = 200_000;

export interface PublishReport {
  stones: number;
  people: number;
  photos: number;
  hidden: Record<HiddenReason, number>;
  /** Stones kept on the map without text or photos because they name someone left out. */
  withheld: number;
}

const live = <T extends { deleted?: unknown }>(xs: readonly T[]) => xs.filter((x) => !x.deleted);

function noNotes<T extends { notes?: string }>(x: T): T {
  if (x.notes === undefined) return x;
  const copy = { ...x };
  delete copy.notes;
  return copy;
}

export function publicArchive(
  archive: Archive,
  binaries: Binaries,
  opts: PrivacyOptions,
): { archive: Archive; binaries: Binaries; report: PublishReport } {
  const d = archive.data;
  const filtered = applyPrivacy(
    { stones: live(d.monuments), people: live(d.persons), photos: live(d.photos) },
    opts,
  );
  const people = filtered.people.map((p) => {
    const out = noNotes(p);
    if (!out.sources?.some((s) => s.note)) return out;
    return {
      ...out,
      sources: out.sources.map((s) => {
        const copy = { ...s };
        delete copy.note;
        return copy;
      }),
    };
  });
  const cemetery = { ...archive.cemetery };
  delete cemetery.legacy;
  const data: ArchiveData = {
    sections: live(d.sections).map(noNotes),
    rows: live(d.rows).map(noNotes),
    monuments: filtered.stones.map(noNotes),
    persons: people,
    photos: filtered.photos,
    features: live(d.features).map(noNotes),
    overlays: [],
    tags: live(d.tags),
    contributors: d.contributors.map((c) => ({ id: c.id, displayName: c.displayName })),
    history: [],
  };
  const keep = new Set(data.photos.map((p) => p.id));
  const pick = (m: Map<string, Blob>) => new Map([...m].filter(([id]) => keep.has(id)));
  const out: Binaries = {
    photos: pick(binaries.photos),
    thumbs: pick(binaries.thumbs),
    overlays: new Map(),
  };
  const hidden: Record<HiddenReason, number> = { living: 0, recent: 0 };
  for (const why of filtered.hidden.values()) hidden[why]++;
  const manifest = { ...archive.manifest, kind: 'publish' as const };
  delete manifest.since;
  manifest.createdBy = { id: manifest.createdBy.id, displayName: manifest.createdBy.displayName };
  manifest.counts = Object.fromEntries(COLLECTION_NAMES.map((k) => [k, data[k].length]));
  manifest.photoQuality = out.photos.size ? PUBLISH_PHOTO_PX : 0;
  return {
    archive: { manifest, cemetery, data },
    binaries: out,
    report: {
      stones: data.monuments.length,
      people: data.persons.length,
      photos: data.photos.length,
      hidden,
      withheld: filtered.withheld.size,
    },
  };
}
