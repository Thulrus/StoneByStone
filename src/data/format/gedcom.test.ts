import { expect, test } from 'vitest';
import type { Cemetery, Monument, Person, Row, Section } from '../../domain';
import { gedcomAge, gedcomDate, toGedcom, type GedcomInput, type GedcomVersion } from './gedcom';

const cemetery = {
  id: 'c',
  name: 'Oak Hill',
  country: 'US',
  adminAreas: ['Vermont', 'Windsor County', 'Reading'],
  location: { lng: -72.5, lat: 43.6 },
  license: 'CC-BY-4.0',
} as Cemetery;
const section = { id: 's', name: 'A', order: 0 } as Section;
const row = { id: 'r', label: '2', sectionId: 's', order: 0 } as Row;
const person = (id: string, over: Partial<Person>) => ({ id, name: {}, ...over }) as Person;

function input(): GedcomInput {
  const stone = {
    id: 'm1',
    kind: 'headstone',
    status: 'transcribed',
    address: { rowId: 'r', rowIndex: 2 },
    position: { lng: -72.123456, lat: 43.654321, source: 'gps' },
    inscription: { text: 'JOHN PECK\n@ rest' },
  } as Monument;
  return {
    cemetery,
    sections: [section],
    rows: [row],
    stones: [stone],
    contributors: [{ id: 'u', displayName: 'Ada' }],
    now: new Date(Date.UTC(2026, 10, 28)),
    people: [
      person('p1', {
        monumentId: 'm1',
        sex: 'm',
        name: { given: 'John', middle: 'Q', surname: 'Peck', suffix: 'Jr.' },
        birth: { original: '10 March 1820', y: 1820, m: 3, d: 10 },
        death: { original: 'abt 1890', y: 1890, qualifier: 'about' },
        age: { y: 69, m: 11, original: '69y 11m' },
        military: { conflict: 'Civil War', unit: '4th Vt.' },
        relations: [{ type: 'spouse', personId: 'p2' }],
      }),
      person('p2', {
        monumentId: 'm1',
        sex: 'f',
        name: { given: 'Mary', surname: 'Peck', birthSurname: 'Root' },
        relationshipText: 'his wife',
        relations: [
          { type: 'spouse', personId: 'p1' },
          { type: 'child', personId: 'p3' },
        ],
      }),
      person('p3', {
        name: { given: 'Eli', surname: 'Peck' },
        death: { original: '1850/52', y: 1850, y2: 1852, qualifier: 'between' },
        relations: [{ type: 'parent', personId: 'p1' }],
      }),
    ],
  };
}

/** Structure checks a GEDCOM reader relies on: line grammar, level steps, pointers. */
function check(text: string, version: GedcomVersion) {
  const lines = text.trimEnd().split('\n');
  const defined = new Set<string>();
  const used = new Set<string>();
  let prev = -1;
  for (const line of lines) {
    const m = /^(0|[1-9]\d*) (?:(@[A-Z0-9_]+@) )?([A-Z_][A-Z0-9_]*)(?: (.*))?$/.exec(line);
    expect(m, line).not.toBeNull();
    const level = Number(m?.[1]);
    expect(level, line).toBeLessThanOrEqual(prev + 1);
    prev = level;
    if (m?.[2]) defined.add(m[2]);
    const value = m?.[4] ?? '';
    if (/^@[A-Z0-9_]+@$/.test(value) && !line.endsWith(' TEXT ' + value)) used.add(value);
    else
      expect(
        value.startsWith('@') && !value.startsWith('@@') && !value.startsWith('@#'),
        line,
      ).toBe(false);
    if (version === '5.5.1') expect(line.length, line).toBeLessThanOrEqual(255);
  }
  for (const x of used) expect(defined, x).toContain(x);
  expect(lines[0]).toBe('0 HEAD');
  expect(lines.at(-1)).toBe('0 TRLR');
}

test('dates and ages in GEDCOM form', () => {
  expect(gedcomDate({ original: '', y: 1887, m: 3, d: 10 })).toBe('10 MAR 1887');
  expect(gedcomDate({ original: '', y: 1887, m: 3 })).toBe('MAR 1887');
  expect(gedcomDate({ original: '', y: 1887, qualifier: 'before' })).toBe('BEF 1887');
  expect(gedcomDate({ original: '', y: 1880, y2: 1885, qualifier: 'between' })).toBe(
    'BET 1880 AND 1885',
  );
  expect(gedcomDate({ original: '', y: 1709, m: 2, calendar: 'julian' })).toBe('JULIAN FEB 1709');
  expect(gedcomDate({ original: '', y: 1709, calendar: 'julian' }, '5.5.1')).toBe(
    '@#DJULIAN@ 1709',
  );
  expect(gedcomDate({ original: 'ה׳ תמוז', y: 5650, calendar: 'hebrew' })).toBeUndefined();
  expect(gedcomDate({ original: 'worn' })).toBeUndefined();
  expect(gedcomAge({ y: 45, m: 3, original: '' })).toBe('45y 3m');
  expect(gedcomAge({ original: 'infant' })).toBeUndefined();
});

test('GEDCOM 7: people, burial place with the stone, family, source citation', () => {
  const text = toGedcom(input());
  check(text, '7.0');
  expect(text).toContain('1 GEDC\n2 VERS 7.0\n');
  expect(text).toContain('1 COPR License: CC-BY-4.0');
  // Sorted by surname then name: Eli, John, Mary.
  expect(text).toContain(
    '0 @I2@ INDI\n1 NAME John Q /Peck/ Jr.\n2 GIVN John Q\n2 SURN Peck\n2 NSFX Jr.\n1 SEX M',
  );
  expect(text).toContain('1 BIRT\n2 DATE 10 MAR 1820\n3 PHRASE 10 March 1820\n');
  expect(text).toContain('1 DEAT\n2 DATE ABT 1890\n2 AGE 69y 11m\n1 BURI\n');
  expect(text).toContain(
    '2 PLAC Oak Hill, Reading, Windsor County, Vermont, US\n3 MAP\n4 LATI N43.654321\n4 LONG W72.123456\n2 NOTE Section A, Row 2, stone 3',
  );
  expect(text).toContain('1 EVEN\n2 TYPE Military service\n2 NOTE Civil War, 4th Vt.');
  expect(text).toContain('1 NAME Mary /Root/\n2 TYPE BIRTH');
  expect(text).toContain('1 NOTE On the stone: his wife');
  // Inscription in the citation; a leading "@" is doubled.
  expect(text).toContain('2 DATA\n3 TEXT JOHN PECK\n4 CONT @@ rest');
  // Eli: no stone, a range date, parents John and Mary in one family with the couple.
  expect(text).toContain('0 @I1@ INDI\n1 NAME Eli /Peck/');
  expect(text).toContain('2 DATE BET 1850 AND 1852\n3 PHRASE 1850/52');
  expect(text).toContain('2 PAGE not matched to a stone');
  expect(text).toContain('0 @F1@ FAM\n1 HUSB @I2@\n1 WIFE @I3@\n1 CHIL @I1@');
  expect(text.match(/ FAM$/gm)).toHaveLength(1);
  expect(text).toContain('0 @S1@ SOUR\n1 TITL Oak Hill: gravestone survey\n1 AUTH Ada');
  // Mary has no death date but is buried here.
  expect(text).toMatch(/1 NAME Mary \/Peck\/[\s\S]*?1 DEAT Y\n1 BURI/);
});

test('GEDCOM 5.5.1: header, submitter, date phrases, long text continued', () => {
  const data = input();
  const [john, mary, eli] = data.people as Person[];
  const people = [
    { ...(john as Person), notes: 'X'.repeat(450) },
    mary as Person,
    { ...(eli as Person), death: { original: 'worn (illegible)' } },
  ];
  const text = toGedcom({ ...data, people }, '5.5.1');
  check(text, '5.5.1');
  expect(text).toContain('1 GEDC\n2 VERS 5.5.1\n2 FORM LINEAGE-LINKED\n1 CHAR UTF-8\n');
  expect(text).toContain('1 SUBM @U1@');
  expect(text).toContain('0 @U1@ SUBM\n1 NAME Ada');
  expect(text).toContain('2 DATE (worn illegible)');
  expect(text).not.toContain('PHRASE');
  expect(text).toContain('1 NAME Mary /Root/\n2 TYPE birth');
  expect(text).toContain(
    `1 NOTE ${'X'.repeat(200)}\n2 CONC ${'X'.repeat(200)}\n2 CONC ${'X'.repeat(50)}\n`,
  );
});
