import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { MatchStone } from '../../domain';
import type { RecordConflicts } from '../../data/merge/plan';
import { personName } from '../people/search';

/** Labels for the fields a conflict can be in; others show their key. */
export const FIELD_LABEL: Record<string, MessageDescriptor> = {
  name: msg`Name`,
  altNames: msg`Other names`,
  location: msg`Location`,
  boundary: msg`Boundary`,
  description: msg`Description`,
  accessNotes: msg`Access notes`,
  license: msg`License`,
  settings: msg`Settings`,
  contributors: msg`Contributors`,
  label: msg`Label`,
  line: msg`Row line`,
  kind: msg`Kind`,
  position: msg`Position`,
  address: msg`Place`,
  material: msg`Material`,
  condition: msg`Condition`,
  symbols: msg`Symbols`,
  carver: msg`Carver`,
  inscription: msg`Inscription`,
  epitaph: msg`Epitaph`,
  verified: msg`Verified`,
  flags: msg`Flags`,
  tags: msg`Tags`,
  notes: msg`Notes`,
  birth: msg`Born`,
  death: msg`Died`,
  burial: msg`Buried`,
  age: msg`Age`,
  sex: msg`Sex`,
  military: msg`Military`,
  relationshipText: msg`Relationship`,
  relations: msg`Relatives`,
  monumentId: msg`Stone`,
};

export const TABLE_LABEL: Record<RecordConflicts['table'], MessageDescriptor> = {
  cemeteries: msg`Cemetery`,
  sections: msg`Section`,
  rows: msg`Row`,
  monuments: msg`Stone`,
  persons: msg`Person`,
  features: msg`Map feature`,
  tags: msg`Tag`,
};

/** A short readable form of any field value. */
export function describeValue(v: unknown): string {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(describeValue).join(', ') || '—';
  const o = v as Record<string, unknown>;
  // Dates, ages and inscriptions carry what was written.
  if (typeof o.original === 'string') return o.original;
  if (typeof o.text === 'string') return o.text;
  if (typeof o.lng === 'number' && typeof o.lat === 'number') {
    return `${o.lat.toFixed(6)}, ${o.lng.toFixed(6)}`;
  }
  if (typeof o.hlc === 'string') return '✓';
  const parts = Object.values(o).filter((x) => typeof x === 'string' || typeof x === 'number');
  return parts.length ? parts.join(' ') : '…';
}

/** People on the stone, or the start of its inscription. */
export function stoneText(s: MatchStone): string {
  const names = s.people.map(personName).filter(Boolean);
  if (names.length) return names.join(' · ');
  return (s.stone.inscription?.text ?? '').split('\n').find(Boolean)?.trim() ?? '';
}

/** "Section A, row 3, place 4" in parts, for whichever are known. */
export function stonePlace(s: MatchStone): { section?: string; row?: string; place?: number } {
  const out: { section?: string; row?: string; place?: number } = {};
  if (s.section) out.section = s.section;
  if (s.row) out.row = s.row;
  if (s.stone.address?.rowIndex !== undefined) out.place = s.stone.address.rowIndex;
  return out;
}
