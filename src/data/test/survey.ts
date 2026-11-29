import { defaultCemeterySettings, type ID } from '../../domain';
import type { Store } from '../store';

const NAMES = ['Root', 'Whitcomb', 'Pettigrew', 'Lovejoy', 'Hapgood', 'Spaulding'];

/**
 * A cemetery with one row; stone i is 2.5 m east of stone i−1. `typo` misspells one name and
 * moves every stone 0.8 m east; `offset` (east, north metres) moves them further, like a
 * second phone whose GPS is off.
 */
export async function survey(
  store: Store,
  name: string,
  which: number[],
  typo = false,
  offset: [number, number] = [0, 0],
) {
  const cem = await store.cemeteries.create({
    name,
    location: { lng: -72.5, lat: 43.6 },
    contributors: [store.device.contributorId],
    settings: defaultCemeterySettings(),
  });
  const section = await store.sections.create({ cemeteryId: cem.id, name: 'A' });
  const row = await store.rows.create({ cemeteryId: cem.id, sectionId: section.id, label: '1' });
  const stones: Record<number, ID> = {};
  for (const i of which) {
    const m = await store.monuments.create({
      cemeteryId: cem.id,
      kind: 'headstone',
      position: {
        lng: -72.5 + (i * 2.5 + (typo ? 0.8 : 0) + offset[0]) / 80_000,
        lat: 43.6 + offset[1] / 111_000,
        accuracyM: 3,
        source: 'gps',
      },
      address: { sectionId: section.id, rowId: row.id, rowIndex: i + 1 },
    });
    const surname = NAMES[i] ?? 'Root';
    await store.persons.create({
      cemeteryId: cem.id,
      monumentId: m.id,
      name: { given: typo && i === 1 ? 'Wm.' : 'William', surname },
      death: { original: String(1800 + i * 7), y: 1800 + i * 7 },
    });
    stones[i] = m.id;
  }
  return { cem, section, row, stones };
}
