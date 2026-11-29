/**
 * GEDCOM export (plan §13.1) for genealogy software: one INDI per person with name, sex,
 * birth, death and burial (place = the cemetery, with the stone's coordinates), families from
 * the spouse and parent links, and one source record for the survey whose citations carry
 * the stone's place and inscription.
 *
 * GEDCOM 7.0 is the current standard; 5.5.1 is what most desktop programs still read best,
 * so both come from the same writer. Pure: records in, text out.
 */
import type { Age, Contributor, FuzzyDate, ID, Person } from '../../domain';
import { APP_VERSION } from './archive';
import { flatName, flatStones, type FlatInput, type FlatStone } from './flat';

export type GedcomVersion = '7.0' | '5.5.1';

export interface GedcomInput extends FlatInput {
  contributors?: readonly Contributor[];
  now?: Date;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function dmy(y?: number, m?: number, d?: number): string | undefined {
  if (y === undefined) return undefined;
  const month = m !== undefined ? MONTHS[m - 1] : undefined;
  return [month && d !== undefined ? d : undefined, month, y]
    .filter((x) => x !== undefined)
    .join(' ');
}

const APPROX: Partial<Record<string, string>> = {
  about: 'ABT',
  calculated: 'CAL',
  estimated: 'EST',
  before: 'BEF',
  after: 'AFT',
};

/** A GEDCOM date value, or undefined when only the original text can say it. */
export function gedcomDate(date: FuzzyDate, version: GedcomVersion = '7.0'): string | undefined {
  const cal = date.calendar;
  if (cal !== undefined && cal !== 'gregorian' && cal !== 'julian') return undefined;
  const start = dmy(date.y, date.m, date.d);
  if (!start) return undefined;
  const prefix = cal !== 'julian' ? '' : version === '7.0' ? 'JULIAN ' : '@#DJULIAN@ ';
  if (date.qualifier === 'between') {
    const end = dmy(date.y2, date.m2, date.d2);
    return end ? `BET ${prefix}${start} AND ${prefix}${end}` : undefined;
  }
  const q = date.qualifier ? APPROX[date.qualifier] : undefined;
  return `${q ? `${q} ` : ''}${prefix}${start}`;
}

/** `45y 3m 2d`; undefined when the age has no numbers. */
export function gedcomAge(age: Age): string | undefined {
  const parts = [
    age.y !== undefined ? `${age.y}y` : '',
    age.m !== undefined ? `${age.m}m` : '',
    age.d !== undefined ? `${age.d}d` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : undefined;
}

class Lines {
  readonly out: string[] = [];
  constructor(private readonly version: GedcomVersion) {}

  /** A structure whose payload is a pointer (`@I1@`), written as is. */
  ptr(level: number, tag: string, xref: string | undefined) {
    if (xref) this.out.push(`${level} ${tag} ${xref}`);
  }

  /** One structure; multi-line text continues on CONT lines (and CONC past 5.5.1's limit). */
  add(level: number, tag: string, value?: string, xref?: string) {
    const head = `${level}${xref ? ` ${xref}` : ''} ${tag}`;
    if (value === undefined || value === '') {
      this.out.push(head);
      return;
    }
    const [first = '', ...rest] = value.replace(/\r\n?/g, '\n').split('\n');
    this.text(head, first, level);
    for (const line of rest) this.text(`${level + 1} CONT`, line, level);
  }

  private text(head: string, raw: string, level: number) {
    // A payload starting with "@" would read as a pointer.
    const value = raw.startsWith('@') ? `@${raw}` : raw;
    if (this.version === '7.0' || value.length <= 200) {
      this.out.push(value ? `${head} ${value}` : head);
      return;
    }
    this.out.push(`${head} ${value.slice(0, 200)}`);
    for (let i = 200; i < value.length; i += 200) {
      this.out.push(`${level + 1} CONC ${value.slice(i, i + 200)}`);
    }
  }
}

function gedcomName(p: Person): { full: string; given?: string; surname?: string } {
  const n = p.name;
  const given = [n.given, n.middle].filter(Boolean).join(' ') || undefined;
  if (!given && !n.surname) return { full: flatName(p) };
  const full = [n.prefix, given, n.surname ? `/${n.surname}/` : '', n.suffix]
    .filter(Boolean)
    .join(' ');
  return { full, given, surname: n.surname };
}

const placeOf = (input: GedcomInput) =>
  [input.cemetery.name, ...[...(input.cemetery.adminAreas ?? [])].reverse(), input.cemetery.country]
    .filter(Boolean)
    .join(', ');

const where = (f: FlatStone | undefined) =>
  f
    ? [
        f.section && `Section ${f.section}`,
        f.row && `Row ${f.row}`,
        f.position !== undefined && `stone ${f.position}`,
        f.stone.address?.plotLabel && `Plot ${f.stone.address.plotLabel}`,
      ]
        .filter(Boolean)
        .join(', ')
    : '';

const coord = (v: number, pos: string, neg: string) =>
  `${v < 0 ? neg : pos}${Math.abs(v).toFixed(6)}`;

interface Family {
  parents: ID[];
  children: ID[];
}

/** Families from the links: each spouse pair, and each child's set of parents. */
function families(people: readonly Person[]): Family[] {
  const known = new Set(people.map((p) => p.id));
  const byKey = new Map<string, Family>();
  const get = (parents: ID[]) => {
    const sorted = [...new Set(parents)].sort();
    const key = sorted.join(' ');
    let f = byKey.get(key);
    if (!f) byKey.set(key, (f = { parents: sorted, children: [] }));
    return f;
  };
  for (const p of people) {
    for (const r of p.relations ?? []) {
      if (r.type === 'spouse' && known.has(r.personId)) get([p.id, r.personId]);
    }
  }
  for (const p of people) {
    const parents = new Set<ID>();
    for (const r of p.relations ?? []) {
      if (r.type === 'parent' && known.has(r.personId)) parents.add(r.personId);
    }
    for (const q of people) {
      if (q.relations?.some((r) => r.type === 'child' && r.personId === p.id)) parents.add(q.id);
    }
    if (parents.size === 0) continue;
    const list = [...parents].sort().slice(0, 2);
    const f = get(list);
    if (!f.children.includes(p.id)) f.children.push(p.id);
  }
  return [...byKey.values()];
}

const SEX = { m: 'M', f: 'F', u: 'U' } as const;

export function toGedcom(input: GedcomInput, version: GedcomVersion = '7.0'): string {
  const now = input.now ?? new Date();
  const g = new Lines(version);
  const stoneOf = new Map(flatStones(input).map((f) => [f.stone.id, f]));
  const people = input.people.filter((p) => !p.deleted);
  const coll = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  people.sort(
    (a, b) =>
      coll.compare(a.name.surname ?? '', b.name.surname ?? '') ||
      coll.compare(flatName(a), flatName(b)) ||
      a.id.localeCompare(b.id),
  );
  const xref = new Map(people.map((p, i) => [p.id, `@I${i + 1}@`]));
  const fams = families(people).map((f, i) => ({ ...f, xref: `@F${i + 1}@` }));
  const place = placeOf(input);
  const today = `${now.getUTCDate()} ${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`;
  const writers = (input.contributors ?? []).map((c) => c.displayName).filter(Boolean);

  g.add(0, 'HEAD');
  g.add(1, 'GEDC');
  g.add(2, 'VERS', version);
  if (version === '5.5.1') g.add(2, 'FORM', 'LINEAGE-LINKED');
  if (version === '5.5.1') g.add(1, 'CHAR', 'UTF-8');
  g.add(1, 'SOUR', 'STONEBYSTONE');
  g.add(2, 'VERS', APP_VERSION);
  g.add(2, 'NAME', 'StoneByStone');
  g.add(1, 'DATE', today);
  if (version === '5.5.1') g.ptr(1, 'SUBM', '@U1@');
  if (input.cemetery.license) g.add(1, 'COPR', `License: ${input.cemetery.license}`);

  const date = (level: number, d: FuzzyDate | undefined) => {
    if (!d) return;
    const value = gedcomDate(d, version);
    if (version === '7.0') {
      g.add(level, 'DATE', value);
      if (!value || d.original.trim().toLowerCase() !== value.toLowerCase()) {
        g.add(level + 1, 'PHRASE', d.original.trim() || undefined);
      }
    } else {
      // 5.5.1 keeps the original as an interpreted date's phrase, or alone in parentheses.
      const phrase = d.original.trim().replace(/[()]/g, '');
      g.add(level, 'DATE', value ?? (phrase ? `(${phrase})` : undefined));
    }
  };

  for (const p of people) {
    const id = xref.get(p.id) as string;
    const stone = p.monumentId ? stoneOf.get(p.monumentId) : undefined;
    g.add(0, 'INDI', undefined, id);
    const name = gedcomName(p);
    if (name.full) {
      g.add(1, 'NAME', name.full);
      if (p.name.prefix) g.add(2, 'NPFX', p.name.prefix);
      if (name.given) g.add(2, 'GIVN', name.given);
      if (p.name.nickname) g.add(2, 'NICK', p.name.nickname);
      if (name.surname) g.add(2, 'SURN', name.surname);
      if (p.name.suffix) g.add(2, 'NSFX', p.name.suffix);
    }
    if (p.name.birthSurname) {
      g.add(1, 'NAME', `${name.given ?? ''} /${p.name.birthSurname}/`.trim());
      g.add(2, 'TYPE', version === '7.0' ? 'BIRTH' : 'birth');
    }
    if (p.sex) g.add(1, 'SEX', SEX[p.sex]);
    if (p.birth && p.birth.qualifier !== 'calculated') {
      g.add(1, 'BIRT');
      date(2, p.birth);
    }
    const ageValue = p.age ? gedcomAge(p.age) : undefined;
    // Everyone here is buried in the cemetery (the possibly living are filtered out before), so
    // a person with no death date still gets a death event: "Y" means it happened.
    g.add(1, 'DEAT', p.death ? undefined : 'Y');
    date(2, p.death);
    if (ageValue) g.add(2, 'AGE', ageValue);
    g.add(1, 'BURI');
    date(2, p.burial);
    if (place) {
      g.add(2, 'PLAC', place);
      const pos = stone?.stone.position ?? input.cemetery.location;
      if (pos) {
        g.add(3, 'MAP');
        g.add(4, 'LATI', coord(pos.lat, 'N', 'S'));
        g.add(4, 'LONG', coord(pos.lng, 'E', 'W'));
      }
    }
    const at = where(stone);
    if (at) g.add(2, 'NOTE', at);
    if (p.occupation) g.add(1, 'OCCU', p.occupation);
    if (p.military) {
      const m = p.military;
      const what = [m.conflict, m.rank, m.unit].filter(Boolean).join(', ');
      g.add(1, 'EVEN');
      g.add(2, 'TYPE', 'Military service');
      if (what) g.add(2, 'NOTE', what);
      if (m.marker) g.add(2, 'NOTE', `Marker: ${m.marker}`);
    }
    for (const f of fams) {
      if (f.parents.includes(p.id)) g.ptr(1, 'FAMS', f.xref);
      if (f.children.includes(p.id)) g.ptr(1, 'FAMC', f.xref);
    }
    const notes = [p.relationshipText && `On the stone: ${p.relationshipText}`, p.notes].filter(
      Boolean,
    );
    for (const n of notes) g.add(1, 'NOTE', n as string);
    g.ptr(1, 'SOUR', '@S1@');
    const page = [where(stone), stone ? undefined : 'not matched to a stone']
      .filter(Boolean)
      .join('; ');
    if (page) g.add(2, 'PAGE', page);
    const text = [stone?.stone.inscription?.text, stone?.stone.epitaph].filter(Boolean).join('\n');
    if (text) {
      g.add(2, 'DATA');
      g.add(3, 'TEXT', text);
    }
  }

  for (const f of fams) {
    g.add(0, 'FAM', undefined, f.xref);
    const parents = f.parents.map((id) => people.find((p) => p.id === id) as Person);
    // HUSB/WIFE by sex where known; otherwise in order.
    const husb = parents.find((p) => p.sex === 'm') ?? parents.find((p) => p.sex !== 'f');
    const wife = parents.find((p) => p !== husb);
    if (husb) g.ptr(1, 'HUSB', xref.get(husb.id));
    if (wife) g.ptr(1, 'WIFE', xref.get(wife.id));
    for (const c of f.children) g.ptr(1, 'CHIL', xref.get(c));
  }

  g.add(0, 'SOUR', undefined, '@S1@');
  g.add(1, 'TITL', `${input.cemetery.name}: gravestone survey`);
  if (writers.length) g.add(1, 'AUTH', writers.join(', '));
  g.add(1, 'PUBL', `StoneByStone, ${today}`);
  if (version === '5.5.1') {
    g.add(0, 'SUBM', undefined, '@U1@');
    g.add(1, 'NAME', writers[0] ?? 'StoneByStone');
  }
  g.add(0, 'TRLR');
  return `${g.out.join('\n')}\n`;
}
