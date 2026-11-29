import { Trans } from '@lingui/react/macro';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import { HELP_PATH } from '../../app/paths';
import { useStore } from '../../app/store-context';
import { permissionNoteDue, setPermissionNote } from '../../data/settings';
import type { ID } from '../../domain';
import { Button } from '../../ui/Button';
import { PermissionText } from '../help/Permission';

/** Shown once after creating a cemetery (plan §16), until dismissed. */
export function PermissionNote({ cemeteryId }: { cemeteryId: ID }) {
  const store = useStore();
  const due = useLiveQuery(() => permissionNoteDue(store, cemeteryId), [store, cemeteryId]);
  if (!due) return null;
  return (
    <section
      aria-labelledby="permission-note"
      className="flex flex-col gap-2 rounded-xl bg-surface-2 p-4 sbs-border"
      data-testid="permission-note"
    >
      <h2 id="permission-note" className="font-semibold">
        <Trans>Before you survey: permission</Trans>
      </h2>
      <PermissionText />
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void setPermissionNote(store, cemeteryId, 'dismissed')}>
          <Trans>Got it</Trans>
        </Button>
        <Link to={HELP_PATH} className="text-primary underline">
          <Trans>How to care for the stones</Trans>
        </Link>
      </div>
    </section>
  );
}
