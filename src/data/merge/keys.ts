/** Small shared bits of the merge flow, kept apart so the UI can use them without loading it. */
import type { RecordConflicts } from './plan';

export type Side = 'local' | 'remote';

export const conflictKey = (c: Pick<RecordConflicts, 'table' | 'id'>, field: string) =>
  `${c.table}:${c.id}:${field}`;
