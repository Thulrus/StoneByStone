import { Trans } from '@lingui/react/macro';
import { GUIDE_URL } from '../../features/help/links';
import { PermissionText } from '../../features/help/Permission';
import { StoneCareTips } from '../../features/help/StoneCare';

/** In-app reference (plan §16): stone care, and the permission note from cemetery setup. */
export function HelpPage() {
  return (
    <div className="flex max-w-prose flex-col gap-8">
      <h1 className="text-2xl font-bold">
        <Trans>Help</Trans>
      </h1>
      <p>
        <Trans>
          New to StoneByStone? The{' '}
          <a
            href={GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline"
          >
            getting started guide
          </a>{' '}
          walks through a survey from installing the app to publishing.
        </Trans>
      </p>
      <section id="stone-care" aria-labelledby="stone-care-heading" className="flex flex-col gap-3">
        <h2 id="stone-care-heading" className="text-xl font-semibold">
          <Trans>Caring for the stones</Trans>
        </h2>
        <StoneCareTips />
      </section>
      <section aria-labelledby="permission-heading" className="flex flex-col gap-3">
        <h2 id="permission-heading" className="text-xl font-semibold">
          <Trans>Permission</Trans>
        </h2>
        <PermissionText />
      </section>
    </div>
  );
}
