/**
 * Per-section files (plan §14): a cemetery's records cut down to some of its sections, so a
 * big survey can be exported, backed up and shared one part at a time.
 */
import type { ID, Monument, Row } from '../../domain';
import type { ArchiveData } from './archive';

/** A section id, or `null` for stones (and rows) that have no section. */
export type SectionKey = ID | null;

/** The section a stone counts under: its address's section if that section exists. */
export function stoneSection(m: Monument, known: ReadonlySet<ID>): SectionKey {
  const id = m.address?.sectionId;
  return id !== undefined && known.has(id) ? id : null;
}

function rowSection(r: Row, known: ReadonlySet<ID>): SectionKey {
  return r.sectionId !== undefined && known.has(r.sectionId) ? r.sectionId : null;
}

/**
 * Keep the chosen sections' records: their sections, rows and stones, the people and photos
 * on those stones, and the history of all of them. Choosing `null` adds the stones and rows
 * with no section, and the people on no stone (index records, or a stone not in this cemetery). Map features, overlays and
 * tags belong to the whole cemetery and are always kept. References that leave the file (a
 * relation to someone in another section) are left as they are, like a packet's: they join up
 * when that section is imported too.
 */
export function filterSections(data: ArchiveData, keys: readonly SectionKey[]): ArchiveData {
  const known = new Set(data.sections.map((s) => s.id));
  const chosen = new Set(keys);
  const monuments = data.monuments.filter((m) => chosen.has(stoneSection(m, known)));
  const stoneIds = new Set(monuments.map((m) => m.id));
  // A stone whose row sits in another section keeps its row (and that row's section).
  const rowIds = new Set(monuments.flatMap((m) => (m.address?.rowId ? [m.address.rowId] : [])));
  const rows = data.rows.filter((r) => chosen.has(rowSection(r, known)) || rowIds.has(r.id));
  const sectionIds = new Set<ID>(keys.filter((k): k is ID => k !== null));
  for (const r of rows) if (r.sectionId) sectionIds.add(r.sectionId);
  const sections = data.sections.filter((s) => sectionIds.has(s.id));
  const loose = chosen.has(null);
  const anyStone = new Set(data.monuments.map((m) => m.id));
  const persons = data.persons.filter((p) =>
    p.monumentId !== undefined && anyStone.has(p.monumentId) ? stoneIds.has(p.monumentId) : loose,
  );
  const photos = data.photos.filter((p) => stoneIds.has(p.monumentId));

  const kept = new Set<ID>([
    ...[sections, rows, monuments, persons, photos].flat().map((r) => r.id),
    ...[data.features, data.overlays, data.tags].flat().map((r) => r.id),
  ]);
  const history = data.history.filter((h) => kept.has(h.entityId) || h.entityId === h.cemeteryId);
  return { ...data, sections, rows, monuments, persons, photos, history };
}
