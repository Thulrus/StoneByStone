import { Trans } from '@lingui/react/macro';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { CatalogView } from '../../features/publish/CatalogView';
import {
  fetchCatalog,
  fetchPublished,
  useLoad,
  type Loaded,
} from '../../features/publish/published';
import { PublishedView } from '../../features/publish/PublishedView';
import { CATALOG_PATH } from '../paths';

function Status<T>({ loaded, children }: { loaded: Loaded<T>; children: (v: T) => ReactNode }) {
  if (loaded.state === 'ready') return children(loaded.value);
  if (loaded.state === 'loading') {
    return (
      <p className="text-fg-muted">
        <Trans>Loading…</Trans>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">
        {loaded.state === 'missing' ? (
          <Trans>This cemetery is not published</Trans>
        ) : (
          <Trans>Could not load the published data</Trans>
        )}
      </h1>
      {loaded.state === 'error' ? (
        <p className="text-fg-muted">
          <Trans>Check the connection and try again.</Trans>
        </p>
      ) : null}
      <Link to={CATALOG_PATH} className="text-primary underline">
        <Trans>Published cemeteries</Trans>
      </Link>
    </div>
  );
}

/** `#/c`: the catalog of published cemeteries. */
export function CatalogPage() {
  const loaded = useLoad(fetchCatalog, 'catalog');
  return <Status loaded={loaded}>{(c) => <CatalogView catalog={c} />}</Status>;
}

/** `#/c/<slug>` and `#/c/<slug>/<stoneId>`: one published cemetery, optionally on one grave. */
export function PublishedPage() {
  const { slug = '', stoneId } = useParams();
  const loaded = useLoad(() => fetchPublished(slug), slug);
  return (
    <Status loaded={loaded}>
      {(p) => <PublishedView key={p.entry.slug} published={p} stoneId={stoneId} />}
    </Status>
  );
}
