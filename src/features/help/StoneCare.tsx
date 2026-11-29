import { Trans } from '@lingui/react/macro';

/**
 * Stone care guidance (plan §16): how to read and photograph old stones without harming them.
 * Shown in the field checklist and on the Help page.
 */
export function StoneCareTips() {
  return (
    <div className="flex flex-col gap-3">
      <p>
        <Trans>
          Old stones are fragile and belong to families and communities. Leave each one as you found
          it.
        </Trans>
      </p>
      <h3 className="font-semibold">
        <Trans>Never</Trans>
      </h3>
      <ul className="flex list-disc flex-col gap-1 ps-6">
        <li>
          <Trans>
            Chalk, shaving cream, flour or paint to bring out the letters. They stay in the stone
            and wear it away.
          </Trans>
        </li>
        <li>
          <Trans>Wire brushes, scrapers, or household cleaners.</Trans>
        </li>
        <li>
          <Trans>Rubbings on soft, cracked or flaking stones.</Trans>
        </li>
        <li>
          <Trans>Leaning on, lifting or resetting a stone, even a fallen one.</Trans>
        </li>
      </ul>
      <h3 className="font-semibold">
        <Trans>Instead</Trans>
      </h3>
      <ul className="flex list-disc flex-col gap-1 ps-6">
        <li>
          <Trans>
            Light from the side. Use a mirror or a reflector to throw sunlight across the face, so
            the carving casts shadows.
          </Trans>
        </li>
        <li>
          <Trans>
            Clear grass clippings or leaves with your hand or a soft brush. Plain water at most.
          </Trans>
        </li>
        <li>
          <Trans>
            Photograph straight on, the whole face in the frame. Flat midday light hides shallow
            letters: early morning or late afternoon is better.
          </Trans>
        </li>
        <li>
          <Trans>If you can't read it, mark it illegible and come back in other light.</Trans>
        </li>
      </ul>
    </div>
  );
}
