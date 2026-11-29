import { Trans, useLingui } from '@lingui/react/macro';
import { conflictKey, type Side } from '../../data/merge/keys';
import type { MergePlan } from '../../data/merge/plan';
import { describeValue, FIELD_LABEL, TABLE_LABEL } from './describe';

/**
 * Fields both of you changed since you last synced (plan §21.2). The merge already picks the
 * later write; this lets the user keep the other one instead.
 */
export function ConflictReview({
  plan,
  keep,
  onChange,
}: {
  plan: MergePlan;
  keep: ReadonlyMap<string, Side>;
  onChange: (next: Map<string, Side>) => void;
}) {
  const { t } = useLingui();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-fg-muted">
        <Trans>
          You both changed these since you last shared. The later change is chosen; pick the other
          one where it is right.
        </Trans>
      </p>
      <ul className="flex flex-col gap-3">
        {plan.conflicts.flatMap((rc) =>
          rc.conflicts.map((c) => {
            const key = conflictKey(rc, c.field);
            const chosen = keep.get(key) ?? c.kept;
            const label = FIELD_LABEL[c.field];
            const set = (side: Side) => onChange(new Map(keep).set(key, side));
            return (
              <li
                key={key}
                className="flex flex-col gap-1 rounded-lg border border-border p-3"
                data-testid="merge-conflict"
              >
                <fieldset className="flex flex-col gap-1">
                  <legend className="font-medium">
                    {t(TABLE_LABEL[rc.table])} · {label ? t(label) : c.field}
                  </legend>
                  {(['local', 'remote'] as const).map((side) => (
                    <label key={side} className="flex min-h-11 items-center gap-3">
                      <input
                        type="radio"
                        name={key}
                        className="size-5 shrink-0 accent-primary"
                        checked={chosen === side}
                        onChange={() => set(side)}
                      />
                      <span className="min-w-0 break-words">
                        <span className="text-sm text-fg-muted">
                          {side === 'local' ? t`Mine:` : t`Theirs:`}
                        </span>{' '}
                        {describeValue(side === 'local' ? c.local : c.remote)}
                      </span>
                    </label>
                  ))}
                </fieldset>
              </li>
            );
          }),
        )}
      </ul>
    </div>
  );
}
