import { Trans, useLingui } from '@lingui/react/macro';
import type { Position } from '../../domain';
import { bearingDeg, distanceM } from '../../geo';
import { Button } from '../../ui/Button';
import { useWakeLock } from '../capture/useWakeLock';
import { COMPASS_WORD } from './hint-text';
import { compassPoint, distanceParts, turnDeg } from './navigate';
import { useHeading, type LiveFix } from './sensors';

export interface TakeMeThereProps {
  target: Position;
  name: string;
  hint: string;
  fix: LiveFix | undefined;
  gpsError: 'denied' | 'unavailable' | undefined;
  units: 'metric' | 'imperial';
  onClose: () => void;
}

/** Close enough to start reading stones, metres (plus the fix's own uncertainty). */
const ARRIVED_M = 5;

/**
 * Walking directions to a stone (plan §13.3): live GPS distance, an arrow that follows the
 * compass when the phone has one (iOS asks first), and the row hint. Not a modal: the map
 * stays usable above it.
 */
export function TakeMeThere({
  target,
  name,
  hint,
  fix,
  gpsError,
  units,
  onClose,
}: TakeMeThereProps) {
  const { t } = useLingui();
  const compass = useHeading(true);
  useWakeLock(true);

  const here: [number, number] | undefined = fix ? [fix.lng, fix.lat] : undefined;
  const there: [number, number] = [target.lng, target.lat];
  const metres = here ? distanceM(here, there) : undefined;
  const bearing = here ? bearingDeg(here, there) : undefined;
  const arrived =
    metres !== undefined && metres <= ARRIVED_M + (fix?.accuracyM ?? 0) + (target.accuracyM ?? 0);
  const arrow =
    bearing === undefined
      ? undefined
      : compass.heading === undefined
        ? bearing
        : turnDeg(bearing, compass.heading);
  const d = metres === undefined ? undefined : distanceParts(metres, units);
  const way = bearing === undefined ? '' : t(COMPASS_WORD[compassPoint(bearing)]);

  return (
    <section
      aria-label={t`Directions to ${name}`}
      className="flex flex-col gap-2 rounded-t-xl bg-surface p-3 shadow-lg"
      data-testid="take-me-there"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{name}</h2>
          {hint ? <p>{hint}</p> : null}
        </div>
        <Button variant="ghost" onClick={onClose}>
          <Trans>Stop</Trans>
        </Button>
      </div>
      <div className="flex items-center gap-4" aria-live="polite">
        {arrow !== undefined && !arrived ? (
          <svg
            viewBox="-50 -50 100 100"
            className="size-20 shrink-0 text-primary"
            role="img"
            aria-label={t`Arrow towards the stone`}
            style={{ transform: `rotate(${arrow}deg)` }}
          >
            <path d="M0 -44 L28 30 L0 16 L-28 30 Z" fill="currentColor" />
          </svg>
        ) : null}
        <div className="flex flex-col">
          {gpsError === 'denied' ? (
            <p>
              <Trans>Location is turned off for this site. Allow it to get directions.</Trans>
            </p>
          ) : gpsError && !fix ? (
            <p>
              <Trans>Can't get your position here.</Trans>
            </p>
          ) : !d ? (
            <p>
              <Trans>Finding your position…</Trans>
            </p>
          ) : arrived ? (
            <p className="text-xl font-semibold">
              <Trans>You're there. Look around for the stone.</Trans>
            </p>
          ) : (
            <>
              <p className="text-3xl font-bold">
                {d.value} {d.unit}
              </p>
              <p>
                {compass.heading === undefined ? (
                  <Trans>Head {way} (the arrow points north-up, like the map)</Trans>
                ) : (
                  <Trans>Head {way}</Trans>
                )}
              </p>
            </>
          )}
          {fix ? (
            <p className="text-sm text-fg-muted">
              <Trans>Your position is within about {Math.round(fix.accuracyM)} m</Trans>
            </p>
          ) : null}
        </div>
      </div>
      {compass.needsPermission ? (
        <Button variant="secondary" onClick={() => void compass.request()}>
          <Trans>Use the compass</Trans>
        </Button>
      ) : null}
    </section>
  );
}
