import { Trans, useLingui } from '@lingui/react/macro';
import { useLiveQuery } from 'dexie-react-hooks';
import { useStore } from '../../app/store-context';
import type { EntityMatch, ID, MatchStone } from '../../domain';
import type { MergePlan } from '../../data/merge/plan';
import { Button } from '../../ui/Button';
import { BlobImage } from '../capture/PhotoStrip';
import { stonePlace, stoneText } from './describe';

/** Side-by-side review of suggested stone matches, with "Accept all likely" (plan §12.3). */
export function MatchReview({
  plan,
  accepted,
  onChange,
}: {
  plan: MergePlan;
  accepted: ReadonlySet<ID>;
  onChange: (next: Set<ID>) => void;
}) {
  const shown = plan.matches.filter((m) => m.local && m.tier !== 'new');
  const likely = shown.filter((m) => m.tier === 'likely').map((m) => m.incoming.stone.id);
  const set = (id: ID, on: boolean) => {
    const next = new Set(accepted);
    if (on) next.add(id);
    else next.delete(id);
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-fg-muted">
        <Trans>
          Each pair may be one stone recorded by both of you. Accepted pairs become one stone; the
          rest are added as new stones.
        </Trans>
      </p>
      {likely.length > 0 ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => onChange(new Set([...accepted, ...likely]))}
        >
          <Trans>Accept all likely ({likely.length})</Trans>
        </Button>
      ) : null}
      <ul className="flex flex-col gap-3">
        {shown.map((m) => (
          <MatchCard
            key={m.incoming.stone.id}
            plan={plan}
            match={m}
            accepted={accepted.has(m.incoming.stone.id)}
            onAccept={(on) => set(m.incoming.stone.id, on)}
          />
        ))}
      </ul>
    </div>
  );
}

function MatchCard({
  plan,
  match,
  accepted,
  onAccept,
}: {
  plan: MergePlan;
  match: EntityMatch;
  accepted: boolean;
  onAccept: (on: boolean) => void;
}) {
  const { t } = useLingui();
  const local = match.local as MatchStone;
  const d = match.reasons.distanceM;
  return (
    <li
      className="flex flex-col gap-2 rounded-lg border border-border p-3"
      data-testid="merge-match"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {match.tier === 'likely' ? (
            <Trans>Likely the same</Trans>
          ) : (
            <Trans>Possibly the same</Trans>
          )}
          {d !== undefined ? <> · {t`${d.toFixed(1)} m apart`}</> : null}
          {match.reasons.dateConflict ? <> · {t`dates disagree`}</> : null}
        </span>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={accepted}
            onChange={(e) => onAccept(e.currentTarget.checked)}
          />
          <Trans>Same stone</Trans>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Side title={t`In the file`} stone={match.incoming} thumb={incomingThumb(plan, match)} />
        <Side title={t`On this device`} stone={local} thumbId={localThumbId(plan, local)} />
      </div>
    </li>
  );
}

function incomingThumb(plan: MergePlan, m: EntityMatch): Blob | undefined {
  const photo = plan.archive.data.photos.find(
    (p) => p.monumentId === m.incoming.stone.id && !p.deleted,
  );
  return photo ? plan.binaries.thumbs.get(photo.id) : undefined;
}

function localThumbId(plan: MergePlan, s: MatchStone): ID | undefined {
  return (plan.localPhotos.get(s.stone.id) ?? []).find((p) => !p.deleted)?.id;
}

function Side({
  title,
  stone,
  thumb,
  thumbId,
}: {
  title: string;
  stone: MatchStone;
  thumb?: Blob | undefined;
  thumbId?: ID | undefined;
}) {
  const { t } = useLingui();
  const store = useStore();
  const stored = useLiveQuery(
    async () => (thumbId ? store.photos.thumb(thumbId) : undefined),
    [store, thumbId],
  );
  const blob = thumb ?? stored;
  const text = stoneText(stone);
  const { section, row, place } = stonePlace(stone);
  const where = [
    section ? t`Section ${section}` : '',
    row ? t`row ${row}` : '',
    place !== undefined ? t`place ${place}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-semibold text-fg-muted uppercase">{title}</span>
      {blob ? (
        <BlobImage
          blob={blob}
          alt={t`Photo`}
          className="h-24 w-fit max-w-full rounded-lg object-cover"
        />
      ) : null}
      <span className="break-words">{text || <Trans>No text</Trans>}</span>
      {where ? <span className="text-sm text-fg-muted">{where}</span> : null}
    </div>
  );
}
