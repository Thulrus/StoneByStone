// Rebuilds public/data/catalog.json from every published cemetery under public/data
// (docs/PUBLISHING.md). Usage: node scripts/catalog.ts [--check]
// --check exits with an error when catalog.json is out of date (CI runs it).
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import {
  buildCatalog,
  catalogEntry,
  CATALOG_FILE,
  PUBLISHED_FILE,
  type CatalogEntry,
} from '../src/data/format/catalog.ts';

const root = join(import.meta.dirname, '..', 'public', 'data');
const check = process.argv.includes('--check');

function walk(dir: string, out: CatalogEntry[]) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name === PUBLISHED_FILE) {
      const doc = JSON.parse(readFileSync(full, 'utf8'));
      out.push(catalogEntry(doc, relative(root, dir).split(sep).join('/')));
    }
  }
}

const entries: CatalogEntry[] = [];
if (existsSync(root)) walk(root, entries);
const catalog = buildCatalog(entries);
const file = join(root, CATALOG_FILE);
const text = `${JSON.stringify(catalog, null, 2)}\n`;

if (check) {
  const current = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
  if (JSON.stringify(current) !== JSON.stringify(catalog)) {
    console.error(`${CATALOG_FILE} is out of date: run "npm run catalog" and commit it.`);
    process.exit(1);
  }
  console.log(`${CATALOG_FILE} is up to date (${entries.length} cemeteries).`);
} else {
  writeFileSync(file, text);
  console.log(`Wrote ${CATALOG_FILE} (${entries.length} cemeteries).`);
}
