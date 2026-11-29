/** Live GPS and compass for "Take me there" (plan §13.3). Both run only while navigating. */
import { useCallback, useEffect, useState } from 'react';
import { headingOf, type OrientationLike } from './navigate';

export interface LiveFix {
  lng: number;
  lat: number;
  accuracyM: number;
}

export function useWatchPosition(active: boolean) {
  const [fix, setFix] = useState<LiveFix>();
  const [error, setError] = useState<'denied' | 'unavailable'>();
  const geo = typeof navigator === 'undefined' ? undefined : navigator.geolocation;
  useEffect(() => {
    if (!active || !geo) return;
    const id = geo.watchPosition(
      (p) => {
        setError(undefined);
        setFix({ lng: p.coords.longitude, lat: p.coords.latitude, accuracyM: p.coords.accuracy });
      },
      (e) => setError(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 30_000 },
    );
    return () => geo.clearWatch(id);
  }, [active, geo]);
  return { fix, error: geo ? error : ('unavailable' as const) };
}

type PermissionFn = () => Promise<'granted' | 'denied' | 'default'>;

function permissionFn(): PermissionFn | undefined {
  if (typeof DeviceOrientationEvent === 'undefined') return undefined;
  const fn = (DeviceOrientationEvent as unknown as { requestPermission?: PermissionFn })
    .requestPermission;
  return typeof fn === 'function' ? fn.bind(DeviceOrientationEvent) : undefined;
}

/**
 * Compass heading. iOS needs `DeviceOrientationEvent.requestPermission()` from a tap, so
 * `needsPermission` stays true until `request` succeeds; other browsers just start.
 */
export function useHeading(active: boolean) {
  const [heading, setHeading] = useState<number>();
  const [allowed, setAllowed] = useState(() => permissionFn() === undefined);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (!active || !allowed || typeof window === 'undefined') return;
    const on = (e: Event) => {
      const h = headingOf(e as unknown as OrientationLike, screen.orientation?.angle ?? 0);
      if (h !== undefined) setHeading(h);
    };
    // Chrome on Android sends compass (absolute) readings only on this event.
    const name =
      'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(name, on);
    return () => window.removeEventListener(name, on);
  }, [active, allowed]);

  const request = useCallback(async () => {
    const fn = permissionFn();
    if (!fn) return;
    try {
      const r = await fn();
      setAllowed(r === 'granted');
      setDenied(r !== 'granted');
    } catch {
      setDenied(true);
    }
  }, []);

  return { heading, needsPermission: !allowed && !denied, denied, request };
}
