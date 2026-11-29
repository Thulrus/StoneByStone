import { Trans } from '@lingui/react/macro';

/** The permission note (plan §16), shown once after creating a cemetery and on Help. */
export function PermissionText() {
  return (
    <p>
      <Trans>
        Public and abandoned cemeteries can usually be surveyed freely. For a cemetery that is still
        in use, or on private, church or family land, ask the owner, the sexton or the caretaker
        first, and follow their rules about when to visit and what to photograph.
      </Trans>
    </p>
  );
}
