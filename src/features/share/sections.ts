/** Helpers for per-section files (plan §14) shared by the Share dialog and the Export page. */
import type { Archive } from '../../data/format/archive';
import type { SectionKey } from '../../data/format/sections';
import { fileSlug } from '../../ui/download';

/** `undefined` = the whole cemetery. */
export type SectionSelection = readonly SectionKey[] | undefined;

/** Stable text for a selection, for keys and effect dependencies. */
export const selectionKey = (s: SectionSelection) =>
  s === undefined ? '*' : s.map((k) => k ?? '-').join(',');

/** Part of a file name for an archive: `-north`, `-sections`, `-no-section`, or nothing. */
export function sectionsSlug(archive: Archive): string {
  const keys = archive.manifest.sections;
  if (!keys?.length) return '';
  if (keys.length > 1) return '-sections';
  const [k] = keys;
  const name = archive.data.sections.find((s) => s.id === k)?.name;
  return k === null || k === undefined ? '-no-section' : `-${fileSlug(name ?? 'section')}`;
}
