import { Trans, useLingui } from '@lingui/react/macro';
import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useStore } from '../../app/store-context';
import { Button } from '../../ui/Button';
import { toast } from '../../ui/toast-store';
import type { PendingMerge } from '../merge/MergeWizard';
import { useLaunchFiles } from '../share/launch-files';
import { ensurePersisted } from '../settings/storage';

const MergeWizard = lazy(() =>
  import('../merge/MergeWizard').then((m) => ({ default: m.MergeWizard })),
);

/** Import a `.sbs`, `.sbs.json`, or v1 `.cem.json` file (plan §20.3). */
export function ImportButton() {
  const { t } = useLingui();
  const store = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ merge: PendingMerge; done: () => void } | undefined>();

  /** Open the merge wizard and wait until it closes. */
  const wizard = (merge: PendingMerge) =>
    new Promise<void>((resolve) => setPending({ merge, done: resolve }));

  const onFiles = async (files: FileList | readonly File[] | null) => {
    if (!files?.length) return;
    setBusy(true);
    // Parsers, schemas, and the v1 converter load on first use, not with the app shell.
    const [{ importFile, readArchiveFile }, { FormatError }, { cemeteryFor, planMerge }] =
      await Promise.all([
        import('../../data/import'),
        import('../../data/format/validate'),
        import('../../data/merge/plan'),
      ]);
    for (const file of Array.from(files)) {
      try {
        // A file for a cemetery already here (or one that looks like it) goes to the wizard.
        const read = await readArchiveFile(file);
        if (read.kind !== 'v1') {
          const { target, suggestions } = await cemeteryFor(store, read.archive);
          if (target || suggestions.length > 0) {
            const plan = target
              ? await planMerge(store, read.archive, read.binaries, target.id)
              : undefined;
            await wizard({ fileName: file.name, ...read, target, suggestions, plan });
            continue;
          }
        }
        const r = await importFile(store, file);
        void ensurePersisted();
        toast({
          title: t`Imported ${file.name}`,
          description: t`${r.created} new, ${r.updated} updated, ${r.unchanged} unchanged.`,
          action: { label: t`Undo`, onAction: () => void store.undo() },
        });
        for (const w of r.warnings) toast({ tone: 'error', title: t`Warning`, description: w });
      } catch (e) {
        toast({
          tone: 'error',
          title: t`Could not import ${file.name}`,
          description: e instanceof FormatError ? e.problems.slice(0, 3).join('; ') : String(e),
        });
      }
    }
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  // Files opened with the installed app ("Open with StoneByStone") import as if picked here.
  const onLaunch = useEffectEvent(() => {
    const files = useLaunchFiles.getState().take();
    if (files.length) void onFiles(files);
  });
  useEffect(() => {
    const timer = setTimeout(onLaunch);
    const stop = useLaunchFiles.subscribe(onLaunch);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, []);

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept=".sbs,.json,application/zip,application/json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="import-input"
        onChange={(e) => void onFiles(e.target.files)}
      />
      <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Trans>Importing…</Trans> : <Trans>Import</Trans>}
      </Button>
      {pending ? (
        <Suspense>
          <MergeWizard
            pending={pending.merge}
            onDone={() => {
              setPending(undefined);
              pending.done();
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
