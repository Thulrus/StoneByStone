import { Trans, useLingui } from '@lingui/react/macro';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  duplicatesPath,
  exportPath,
  matchPath,
  photoImportPath,
  peoplePath,
  progressPath,
} from '../../app/paths';
import type { Cemetery } from '../../domain';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { ShareDialog } from '../share/ShareDialog';

/**
 * The cemetery's other pages (plan §6: People, Progress, ...) behind one "More" button, so the
 * header stays short on a phone and the map keeps its height.
 */
export function CemeteryMore({ cemetery }: { cemetery: Cemetery }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  return (
    <>
      {/* "⋯" on phones, so the header keeps to two lines and the map keeps its height. */}
      <Button variant="secondary" className="max-md:px-0" onClick={() => setOpen(true)}>
        <span aria-hidden className="text-xl leading-none md:hidden">
          ⋯
        </span>
        <span className="max-md:sr-only">
          <Trans>More</Trans>
        </span>
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title={cemetery.name}>
        <nav aria-label={t`Cemetery pages`} className="flex flex-col gap-2">
          <PageLink to={peoplePath(cemetery.id)} hint={t`Search names, dates and inscriptions`}>
            <Trans>People</Trans>
          </PageLink>
          <PageLink to={matchPath(cemetery.id)} hint={t`Link an imported burial index to stones`}>
            <Trans>Match index to stones</Trans>
          </PageLink>
          <PageLink to={duplicatesPath(cemetery.id)} hint={t`People or stones recorded twice`}>
            <Trans>Possible duplicates</Trans>
          </PageLink>
          <PageLink to={progressPath(cemetery.id)} hint={t`Status by row, and what to revisit`}>
            <Trans>Progress</Trans>
          </PageLink>
          <PageLink
            to={photoImportPath(cemetery.id)}
            hint={t`Photos from another camera app, placed by time and location`}
          >
            <Trans>Import photos</Trans>
          </PageLink>
          <PageLink
            to={exportPath(cemetery.id)}
            hint={t`Spreadsheet, GIS, Google Earth, printable booklet`}
          >
            <Trans>Export and print</Trans>
          </PageLink>
          <button
            type="button"
            className="flex min-h-12 flex-col justify-center rounded-lg bg-surface-2 px-4 py-2 text-left"
            onClick={() => {
              setOpen(false);
              setSharing(true);
            }}
          >
            <span className="font-medium">
              <Trans>Share</Trans>
            </span>
            <span className="text-sm text-fg-muted">
              <Trans>Send to another device or person</Trans>
            </span>
          </button>
        </nav>
      </Sheet>
      {sharing ? <ShareDialog cemetery={cemetery} onClose={() => setSharing(false)} /> : null}
    </>
  );
}

function PageLink({ to, hint, children }: { to: string; hint: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="flex min-h-12 flex-col justify-center rounded-lg bg-surface-2 px-4 py-2"
    >
      <span className="font-medium">{children}</span>
      <span className="text-sm text-fg-muted">{hint}</span>
    </Link>
  );
}
