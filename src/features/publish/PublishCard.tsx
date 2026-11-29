import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { useStore } from '../../app/store-context';
import { DEFAULT_RECENT_YEARS, type Cemetery } from '../../domain';
import { pathSlug, publishDir } from '../../data/format/catalog';
import type { PublishBundle } from '../../data/publish-bundle';
import { Button } from '../../ui/Button';
import { download } from '../../ui/download';
import { toast } from '../../ui/toast-store';
import { formatBytes } from '../settings/storage';

/**
 * Publish bundle (plan §13.2, §16): a privacy-filtered copy with small photos, to add to the
 * public site by pull request (docs/PUBLISHING.md). Needs the rights confirmation.
 */
export function PublishCard({ cemetery }: { cemetery: Cemetery }) {
  const { t } = useLingui();
  const store = useStore();
  const [slug, setSlug] = useState(() => pathSlug(cemetery.name));
  const [recent, setRecent] = useState(false);
  const [years, setYears] = useState(DEFAULT_RECENT_YEARS);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<PublishBundle>();
  const dir = publishDir(cemetery, slug);

  const make = async () => {
    setBusy(true);
    setDone(undefined);
    try {
      const [{ buildPublishBundle }, { shrinkJpeg }] = await Promise.all([
        import('../../data/publish-bundle'),
        import('../capture/pipeline'),
      ]);
      const bundle = await buildPublishBundle(store, cemetery.id, {
        slug,
        recentYears: recent ? years : undefined,
        shrink: shrinkJpeg,
      });
      download(bundle.file);
      setDone(bundle);
    } catch (e) {
      toast({ title: t`Could not make the bundle`, description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const hiddenLiving = done?.report.hidden.living ?? 0;
  const hiddenRecent = done?.report.hidden.recent ?? 0;
  const withheld = done?.report.withheld ?? 0;

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex flex-col">
        <span className="font-medium">
          <Trans>Publish on the StoneByStone site</Trans>
        </span>
        <span className="text-sm text-fg-muted">
          <Trans>
            A read-only copy for visitors, with small photos. People who may be living are always
            left out, and so are the text and photos of their stones. Add the bundle to the site
            with a pull request (see docs/PUBLISHING.md).
          </Trans>
        </span>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">
          <Trans>Web address name</Trans>
        </span>
        <input
          className="min-h-11 rounded-lg bg-surface-2 px-3"
          value={slug}
          onChange={(e) => {
            setSlug(e.currentTarget.value);
            setDone(undefined);
          }}
          onBlur={() => setSlug(pathSlug(slug))}
        />
        <span className="text-sm text-fg-muted">
          <Trans>Folder: public/data/{dir}/</Trans>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={recent}
            onChange={(e) => setRecent(e.currentTarget.checked)}
          />
          <Trans>Also leave out burials from the last</Trans>
        </label>
        <input
          type="number"
          min={1}
          max={150}
          aria-label={t`Years`}
          disabled={!recent}
          className="min-h-11 w-20 rounded-lg bg-surface-2 px-3"
          value={years}
          onChange={(e) => setYears(Math.max(1, Number(e.currentTarget.value) || 1))}
        />
        <Trans>years</Trans>
      </div>
      <label className="flex min-h-11 items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 size-5 accent-primary"
          checked={rights}
          onChange={(e) => setRights(e.currentTarget.checked)}
        />
        <span>
          <Trans>
            I have the right to share this data and these photos publicly, and the cemetery's owner
            or sexton has no objection.
          </Trans>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={!rights || busy} onClick={() => void make()}>
          {busy ? <Trans>Making bundle…</Trans> : <Trans>Download publish bundle</Trans>}
        </Button>
        {done ? (
          <p role="status" className="text-sm text-fg-muted">
            <Trans>
              {formatBytes(done.file.size)}:{' '}
              <Plural value={done.report.stones} one="# stone" other="# stones" />,{' '}
              <Plural value={done.report.people} one="# person" other="# people" />,{' '}
              <Plural value={done.report.photos} one="# photo" other="# photos" />.
            </Trans>{' '}
            {hiddenLiving + hiddenRecent > 0 ? (
              <Trans>
                Left out:{' '}
                <Plural value={hiddenLiving} one="# possibly living" other="# possibly living" />,{' '}
                <Plural value={hiddenRecent} one="# recent burial" other="# recent burials" />;{' '}
                <Plural
                  value={withheld}
                  one="# stone shown without its text"
                  other="# stones shown without their text"
                />
                .
              </Trans>
            ) : null}
          </p>
        ) : null}
      </div>
    </li>
  );
}
