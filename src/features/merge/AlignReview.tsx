import { Trans, useLingui } from '@lingui/react/macro';
import type { Position } from '../../domain';
import { alignPoint, type Alignment } from '../../data/merge/align';
import type { MergePlan } from '../../data/merge/plan';
import { localProjection } from '../../geo';

const W = 320;
const H = 200;
const PAD = 12;

/**
 * The alignment step (plan §21.4): how far their positions are from ours on the stones you
 * both recorded, what is left after the fit, and a before/after sketch. Optional.
 */
export function AlignReview({
  plan,
  alignment,
  on,
  onChange,
}: {
  plan: MergePlan;
  alignment: Alignment | undefined;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const { t, i18n } = useLingui();
  if (!alignment) {
    return (
      <p className="text-fg-muted">
        <Trans>
          Accept at least two matched stones with positions to line their map up with yours.
        </Trans>
      </p>
    );
  }
  const m = (v: number) => i18n.number(v, { maximumFractionDigits: 1 });
  const before = m(alignment.beforeM);
  const after = m(alignment.afterM);
  const n = alignment.pairs.length;
  return (
    <div className="flex flex-col gap-3" data-testid="merge-align">
      <p>
        <Trans>
          On the {n} stones you both recorded, their positions are {before} m from yours. Lined up,
          they are {after} m apart.
        </Trans>
      </p>
      {alignment.suggested ? null : (
        <p className="text-sm text-fg-muted">
          <Trans>Your maps already agree, so lining them up isn’t needed.</Trans>
        </p>
      )}
      <Preview plan={plan} alignment={alignment} on={on} />
      <p className="text-sm text-fg-muted">
        {t`Turned ${m(alignment.rotationDeg)}°, scaled ×${i18n.number(alignment.scale, { maximumFractionDigits: 3 })}.`}{' '}
        <Trans>Stones you both have keep your position.</Trans>
      </p>
      <label className="flex min-h-12 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={on}
          onChange={(e) => onChange(e.target.checked)}
        />
        <Trans>Line their positions up with mine</Trans>
      </label>
    </div>
  );
}

function Preview({ plan, alignment, on }: { plan: MergePlan; alignment: Alignment; on: boolean }) {
  const { t } = useLingui();
  const proj = localProjection(alignment.origin);
  const ours = alignment.pairs.map((p) => p.to);
  const theirs = plan.archive.data.monuments.flatMap((s) =>
    s.position && !s.deleted ? [s.position] : [],
  );
  const moved = theirs.map((p) => {
    const [lng, lat] = alignPoint(alignment, [p.lng, p.lat]);
    return { ...p, lng, lat };
  });
  const xy = (p: Position) => proj.toLocal([p.lng, p.lat]);
  const all = [...ours, ...theirs, ...moved].map(xy);
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((W - 2 * PAD) / (x1 - x0 || 1), (H - 2 * PAD) / (y1 - y0 || 1));
  const sx = (p: Position) => PAD + (xy(p)[0] - x0) * k;
  const sy = (p: Position) => H - PAD - (xy(p)[1] - y0) * k;
  const shown = on ? moved : theirs;
  return (
    <figure className="flex flex-col gap-1">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full max-w-sm rounded-md border border-border bg-surface"
        role="img"
        aria-label={on ? t`Their stones after lining up` : t`Their stones as recorded`}
      >
        {ours.map((p, i) => (
          <circle key={`o${i}`} cx={sx(p)} cy={sy(p)} r={5} className="fill-primary" />
        ))}
        {shown.map((p, i) => (
          <circle
            key={`t${i}`}
            cx={sx(p)}
            cy={sy(p)}
            r={4}
            className="fill-none stroke-fg"
            strokeWidth={1.5}
          />
        ))}
      </svg>
      <figcaption className="text-sm text-fg-muted">
        {on ? (
          <Trans>Filled: your stones. Rings: theirs, lined up.</Trans>
        ) : (
          <Trans>Filled: your stones. Rings: theirs, as recorded.</Trans>
        )}
      </figcaption>
    </figure>
  );
}
