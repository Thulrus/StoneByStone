import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { MessageDescriptor } from '@lingui/core';
import type { CompassPoint, GraveHint } from './navigate';

export const COMPASS_WORD: Record<CompassPoint, MessageDescriptor> = {
  n: msg`north`,
  ne: msg`north-east`,
  e: msg`east`,
  se: msg`south-east`,
  s: msg`south`,
  sw: msg`south-west`,
  w: msg`west`,
  nw: msg`north-west`,
};

/** "Section B, Row 4, stone 6 of 12 from the east end" (plan §13.3). */
export function useHintText(hint: GraveHint): string {
  const { t } = useLingui();
  const parts: string[] = [];
  if (hint.section) parts.push(t`Section ${hint.section}`);
  if (hint.row) parts.push(t`Row ${hint.row}`);
  if (hint.plot) parts.push(t`Plot ${hint.plot}`);
  const p = hint.place;
  if (p) {
    const { n, of } = p;
    if (of === 1) {
      parts.push(t`the only stone in the row`);
    } else if (p.from) {
      const end = t(COMPASS_WORD[p.from]);
      parts.push(t`stone ${n} of ${of} from the ${end} end`);
    } else if (p.fromEnd) {
      parts.push(t`stone ${n} of ${of} counting from the end`);
    } else {
      parts.push(t`stone ${n} of ${of} counting from the start`);
    }
  }
  return parts.join(', ');
}
