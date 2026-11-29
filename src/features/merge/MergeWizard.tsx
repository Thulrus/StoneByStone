import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { useStore } from '../../app/store-context';
import type { Cemetery, CemeterySuggestion, ID } from '../../domain';
import type { Archive, Binaries } from '../../data/format/archive';
import type { Side } from '../../data/merge/keys';
import type { MergePlan } from '../../data/merge/plan';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { toast } from '../../ui/toast-store';
import { ConflictReview } from './ConflictReview';
import { MatchReview } from './MatchReview';

export interface PendingMerge {
  fileName: string;
  archive: Archive;
  binaries: Binaries;
  /** The local cemetery the file is, by id or alias. */
  target: Cemetery | undefined;
  suggestions: CemeterySuggestion[];
  /** Made up front when the cemetery is known. */
  plan?: MergePlan | undefined;
}

type Step = 'cemetery' | 'summary' | 'matches' | 'conflicts';

/**
 * The merge wizard (plan §12.3): which cemetery → summary → matches → conflicts → apply.
 * The merge is one undoable step and is logged in history.
 */
export function MergeWizard({ pending, onDone }: { pending: PendingMerge; onDone: () => void }) {
  const { t, i18n } = useLingui();
  const store = useStore();
  const [step, setStep] = useState<Step>(pending.target ? 'summary' : 'cemetery');
  const [targetId, setTargetId] = useState<ID | undefined>(
    pending.target?.id ?? pending.suggestions[0]?.cemetery.id,
  );
  const [plan, setPlan] = useState<MergePlan | undefined>(pending.plan);
  const [accepted, setAccepted] = useState<Set<ID>>(new Set());
  const [keep, setKeep] = useState<Map<string, Side>>(new Map());
  const [busy, setBusy] = useState(false);

  const load = async (id: ID | undefined) => {
    const { planMerge } = await import('../../data/merge/plan');
    const p = await planMerge(store, pending.archive, pending.binaries, id);
    setPlan(p);
    return p;
  };

  const apply = async (p: MergePlan | undefined) => {
    if (!p) return;
    setBusy(true);
    try {
      const { applyMerge } = await import('../../data/merge/apply');
      const r = await applyMerge(store, p, { accepted, keep });
      const name = p.target?.name ?? pending.archive.cemetery.name;
      toast({
        title: p.target ? t`Merged into ${name}` : t`Imported ${pending.fileName}`,
        description: t`${r.created} new, ${r.updated} updated, ${r.unchanged} unchanged.`,
        action: { label: t`Undo`, onAction: () => void store.undo() },
      });
      for (const w of r.warnings) toast({ tone: 'error', title: t`Warning`, description: w });
      onDone();
    } catch (e) {
      toast({
        tone: 'error',
        title: t`Could not merge ${pending.fileName}`,
        description: String(e),
      });
      setBusy(false);
    }
  };

  const s = plan?.summary;
  const matchCount = s ? s.likely + s.possible : 0;
  const back = (
    <Button variant="secondary" onClick={() => setStep('summary')}>
      <Trans>Back to summary</Trans>
    </Button>
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onDone();
      }}
      title={<Trans>Combine {pending.fileName}</Trans>}
      actions={
        step === 'cemetery' ? (
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void load(undefined).then(apply)}
            >
              <Trans>Add as a new cemetery</Trans>
            </Button>
            <Button
              disabled={busy || !targetId}
              onClick={() => void load(targetId).then(() => setStep('summary'))}
            >
              <Trans>Same cemetery</Trans>
            </Button>
          </>
        ) : step === 'summary' ? (
          <>
            {matchCount > 0 ? (
              <Button variant="secondary" onClick={() => setStep('matches')}>
                <Trans>Review matches</Trans>
              </Button>
            ) : null}
            {s && s.conflicts > 0 ? (
              <Button variant="secondary" onClick={() => setStep('conflicts')}>
                <Trans>Review conflicts</Trans>
              </Button>
            ) : null}
            <Button disabled={busy || !plan} onClick={() => void apply(plan)}>
              {busy ? <Trans>Merging…</Trans> : <Trans>Merge</Trans>}
            </Button>
          </>
        ) : (
          back
        )
      }
    >
      {step === 'cemetery' ? (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-2">
            <Trans>
              “{pending.archive.cemetery.name}” looks like a cemetery you already have. Is it the
              same one?
            </Trans>
          </legend>
          {pending.suggestions.map((sg) => (
            <label key={sg.cemetery.id} className="flex min-h-12 items-center gap-3">
              <input
                type="radio"
                name="merge-target"
                className="size-5 accent-primary"
                checked={targetId === sg.cemetery.id}
                onChange={() => setTargetId(sg.cemetery.id)}
              />
              <span>
                {sg.cemetery.name}
                {sg.distanceKm !== undefined ? (
                  <span className="text-sm text-fg-muted">
                    {' '}
                    · {t`${i18n.number(Math.round(sg.distanceKm * 1000))} m away`}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </fieldset>
      ) : !plan || !s ? (
        <p>
          <Trans>Comparing…</Trans>
        </p>
      ) : step === 'summary' ? (
        <ul className="flex flex-col gap-2" data-testid="merge-summary">
          <li>
            <Plural value={s.newStones} one="# new stone" other="# new stones" />
          </li>
          {s.likely > 0 ? (
            <li>
              <Plural
                value={s.likely}
                one="# stone likely recorded by both of you"
                other="# stones likely recorded by both of you"
              />
              {accepted.size > 0 ? <> · {t`${accepted.size} accepted`}</> : null}
            </li>
          ) : null}
          {s.possible > 0 ? (
            <li>
              <Plural value={s.possible} one="# possible match" other="# possible matches" />
            </li>
          ) : null}
          {s.known > 0 ? (
            <li>
              <Plural
                value={s.known}
                one="# record you both have, brought up to date"
                other="# records you both have, brought up to date"
              />
            </li>
          ) : null}
          {s.conflicts > 0 ? (
            <li>
              <Plural value={s.conflicts} one="# conflict" other="# conflicts" />
            </li>
          ) : null}
          {matchCount > accepted.size ? (
            <li className="text-sm text-fg-muted">
              <Trans>Matches you don’t accept are added as new stones.</Trans>
            </li>
          ) : null}
        </ul>
      ) : step === 'matches' ? (
        <MatchReview plan={plan} accepted={accepted} onChange={setAccepted} />
      ) : (
        <ConflictReview plan={plan} keep={keep} onChange={setKeep} />
      )}
    </Dialog>
  );
}
