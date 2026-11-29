/**
 * Two people's overlapping partial surveys of one row, for the M6 merge check (plan §25,
 * #67): each has its own ids, its own cemetery record, and its own GPS offset, and one
 * spells a name differently. Plain JSON, no app imports, so Playwright can use it;
 * `src/data/format/stones-fixture.test.ts` validates the output against the v2 schemas.
 */
const NAMES = [
  'Root',
  'Whitcomb',
  'Pettigrew',
  'Lovejoy',
  'Hapgood',
  'Spaulding',
  'Bixby',
  'Fairbanks',
  'Goodale',
  'Hutchins',
];

export interface SurveyFixtureOptions {
  /** 1 or 2: picks the id namespace, the contributor, and the stamp time. */
  surveyor: 1 | 2;
  cemeteryName: string;
  /** Stone slots surveyed (0-based, 2.5 m apart going east). */
  which: number[];
  /** GPS error of this surveyor's phone, metres [east, north]. */
  offset?: [number, number];
  /** Abbreviate the given name of these slots ("Wm." for "William"). */
  abbreviate?: number[];
}

export const SURVEY_ORIGIN: [number, number] = [-72.5, 43.6];
export const SLOT_M = 2.5;
const M_LNG = 1 / (111320 * Math.cos((SURVEY_ORIGIN[1] * Math.PI) / 180));
const M_LAT = 1 / 111_000;

/** Where slot `i` truly is. */
export const slotAt = (i: number): [number, number] => [
  SURVEY_ORIGIN[0] + i * SLOT_M * M_LNG,
  SURVEY_ORIGIN[1],
];

export function makeSurveyDocument({
  surveyor,
  cemeteryName,
  which,
  offset = [0, 0],
  abbreviate = [],
}: SurveyFixtureOptions) {
  const ns = surveyor === 1 ? 'a' : 'b';
  const uuid = (kind: number, i: number) =>
    `0193f1c2-${ns}${kind.toString(16).padStart(3, '0')}-7000-8000-${i.toString(16).padStart(12, '0')}`;
  const who = uuid(0, 1);
  const cemeteryId = uuid(1, 1);
  const wall = surveyor === 1 ? 1764000000000 : 1764100000000;
  const hlc = `${String(wall).padStart(15, '0')}-00000-00000000000000${ns}${ns}`;
  const stamp = { hlc, by: who };
  const stampAll = (r: Record<string, unknown>) =>
    Object.fromEntries(Object.keys(r).map((k) => [k, stamp]));
  const rec = (id: string, f: Record<string, unknown>) => ({
    id,
    cemeteryId,
    createdAt: hlc,
    ...f,
    stamps: stampAll(f),
  });

  const section = rec(uuid(2, 1), { name: 'A' });
  const row = rec(uuid(3, 1), { sectionId: section.id, label: '1' });
  const monuments = [];
  const persons = [];
  for (const i of which) {
    const [lng, lat] = slotAt(i);
    const m = rec(uuid(4, i), {
      kind: 'headstone',
      position: {
        lng: lng + offset[0] * M_LNG,
        lat: lat + offset[1] * M_LAT,
        accuracyM: 3,
        source: 'gps',
      },
      address: { sectionId: section.id, rowId: row.id, rowIndex: i + 1 },
    });
    // Status is derived (not stamped); import re-derives it.
    monuments.push({ ...m, status: 'transcribed' });
    persons.push(
      rec(uuid(5, i), {
        monumentId: m.id,
        name: { given: abbreviate.includes(i) ? 'Wm.' : 'William', surname: NAMES[i] ?? 'Root' },
        death: { original: String(1800 + i * 7), y: 1800 + i * 7 },
      }),
    );
  }
  const cemetery = {
    id: cemeteryId,
    name: cemeteryName,
    location: { lng: SURVEY_ORIGIN[0], lat: SURVEY_ORIGIN[1] },
    country: 'US',
    contributors: [who],
    settings: {
      units: 'metric',
      dateLocale: 'en-US',
      transcriptionConvention: 'diplomatic',
      photoMaxPx: 1600,
    },
  };
  const displayName = surveyor === 1 ? 'Ada' : 'Bea';
  return {
    manifest: {
      format: 'stonebystone',
      formatVersion: 2,
      appVersion: '2.0.0',
      kind: 'full',
      cemeteryId,
      createdAt: new Date(wall).toISOString(),
      createdBy: { id: who, displayName },
      counts: { sections: 1, rows: 1, monuments: monuments.length, persons: persons.length },
      photoQuality: 0,
    },
    cemetery: { ...cemetery, stamps: stampAll(cemetery) },
    data: {
      sections: [section],
      rows: [row],
      monuments,
      persons,
      photos: [],
      features: [],
      overlays: [],
      tags: [],
      contributors: [{ id: who, displayName }],
      history: [],
    },
  };
}
