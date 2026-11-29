import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { Link } from 'react-router';
import { publishedPath } from '../../app/paths';
import type { Catalog } from '../../data/format/catalog';
import { foldWord } from '../people/search';

/** Published cemeteries anyone can browse, no data of their own needed (plan §13.2). */
export function CatalogView({ catalog }: { catalog: Catalog }) {
  const { t } = useLingui();
  const [query, setQuery] = useState('');
  const q = foldWord(query.trim());
  const shown = catalog.cemeteries.filter(
    (c) => !q || foldWord(`${c.name} ${c.place ?? ''}`).includes(q),
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">
          <Trans>Published cemeteries</Trans>
        </h1>
        <p className="text-fg-muted">
          <Trans>
            Surveys people have shared with everyone. Find a name, see the stone on the map, and get
            walking directions to it.
          </Trans>
        </p>
      </div>
      {catalog.cemeteries.length > 5 ? (
        <input
          type="search"
          className="min-h-12 rounded-lg bg-surface-2 px-3 text-lg"
          placeholder={t`Cemetery or place`}
          aria-label={t`Find a cemetery`}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
      ) : null}
      {catalog.cemeteries.length === 0 ? (
        <p className="rounded-lg bg-surface p-4">
          <Trans>No cemeteries have been published yet.</Trans>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((c) => (
            <li key={c.slug}>
              <Link
                to={publishedPath(c.slug)}
                className="flex flex-col rounded-lg bg-surface p-3 hover:bg-surface-2"
              >
                <span className="text-lg font-semibold text-primary">{c.name}</span>
                {c.place ? <span>{c.place}</span> : null}
                <span className="text-sm text-fg-muted">
                  <Plural value={c.stones} one="# stone" other="# stones" />,{' '}
                  <Plural value={c.people} one="# person" other="# people" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
