import { Trans, useLingui } from '@lingui/react/macro';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CATALOG_PATH, publishedPath } from '../../app/paths';
import type { ID, Monument } from '../../domain';
import { useFillViewport } from '../cemeteries/useFillViewport';
import { cameraFor } from '../map/camera';
import { resolveProvider } from '../map/imagery';
import { useImagerySettings } from '../map/imagery-settings';
import { Pin } from '../map/layers';
import { LazyMap } from '../map/LazyMap';
import { useMap } from '../map/map-context';
import { BoundaryLayer, RowsLayer } from '../map/RowsLayer';
import { StonesLayer } from '../map/StonesLayer';
import { buildPeopleIndex, personName } from '../people/search';
import { useHintText } from './hint-text';
import { findStone, graveHint } from './navigate';
import type { Published } from './published';
import { PublishedStone } from './PublishedStone';
import { useWatchPosition } from './sensors';
import { TakeMeThere } from './TakeMeThere';

/** Moves the map to the selected stone. */
function FlyTo({ to }: { to: [number, number] | undefined }) {
  const { map } = useMap();
  const [lng, lat] = to ?? [];
  useEffect(() => {
    if (lng === undefined || lat === undefined) return;
    map.easeTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 19) });
  }, [map, lng, lat]);
  return null;
}

const at = (m: Monument | undefined): [number, number] | undefined =>
  m?.position ? [m.position.lng, m.position.lat] : undefined;

/**
 * A published cemetery, read-only, from static files (plan §13.2–13.3): search a name, see
 * the stone on the map, share its link, walk to it. `stoneId` comes from the URL.
 */
export function PublishedView({ published, stoneId }: { published: Published; stoneId?: ID }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { entry, archive, photoUrl } = published;
  const { cemetery, data } = archive;
  const settings = useImagerySettings();
  const stone = findStone(data.monuments, stoneId);
  const [sheet, setSheet] = useState(Boolean(stone));
  const [navigating, setNavigating] = useState(false);
  const [query, setQuery] = useState('');
  const gps = useWatchPosition(navigating);
  const mapBox = useRef<HTMLDivElement>(null);
  useFillViewport(mapBox);

  const index = useMemo(
    () => buildPeopleIndex(data.persons, data.monuments, data.rows),
    [data.persons, data.monuments, data.rows],
  );
  // The first view: the linked stone close up, else the whole cemetery.
  const [camera] = useState(() => {
    const p = at(stone);
    return p ? { center: p, zoom: 20 } : cameraFor(cemetery, data.rows, data.monuments);
  });
  const people = stone ? data.persons.filter((p) => p.monumentId === stone.id) : [];
  const hint = useHintText(stone ? graveHint(stone, data.sections, data.rows, data.monuments) : {});
  const hits = query.trim() ? index.search(query).slice(0, 20) : [];
  const link = stone
    ? `${location.origin}${location.pathname}#${publishedPath(entry.slug, stone.id)}`
    : '';

  const select = (id: ID | undefined) => {
    navigate(publishedPath(entry.slug, id), { replace: true });
    setSheet(id !== undefined);
    setNavigating(false);
  };

  if (!settings) return null;
  const provider = resolveProvider(
    cemetery.settings.imagery,
    cemetery.location,
    settings.custom,
    settings.keys,
  );
  const names = data.contributors
    .map((c) => c.displayName)
    .filter(Boolean)
    .join(', ');
  const name = people[0] ? personName(people[0]) : t`Stone`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Link to={CATALOG_PATH} className="text-primary underline">
          <Trans>Published cemeteries</Trans>
        </Link>
        <h1 className="text-2xl font-bold">{cemetery.name}</h1>
        {entry.place ? <p>{entry.place}</p> : null}
      </div>
      <div className="relative">
        <input
          type="search"
          className="min-h-12 w-full rounded-lg bg-surface-2 px-3 text-lg"
          placeholder={t`Find a name`}
          aria-label={t`Find a name`}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
        {hits.length ? (
          <ul
            aria-label={t`Names found`}
            className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-lg bg-surface shadow-lg"
          >
            {hits.map((h) => (
              <li key={h.person.id}>
                <button
                  type="button"
                  disabled={!h.stone}
                  className="flex min-h-12 w-full flex-col items-start px-3 py-2 text-start hover:bg-surface-2 disabled:opacity-60"
                  onClick={() => {
                    setQuery('');
                    select(h.stone?.id);
                  }}
                >
                  <span className="font-semibold">{personName(h.person) || t`Unnamed person`}</span>
                  <span className="text-sm text-fg-muted">
                    {[h.person.birth?.y, h.person.death?.y].filter(Boolean).join('–')}
                    {h.stone ? '' : ` ${t`(no stone found)`}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : query.trim() ? (
          <p className="mt-1 text-fg-muted">
            <Trans>No one by that name.</Trans>
          </p>
        ) : null}
      </div>
      <div ref={mapBox} className="relative min-h-80 overflow-hidden rounded-xl">
        <LazyMap
          provider={provider}
          keys={settings.keys}
          camera={camera}
          units={cemetery.settings.units}
          label={t`Map of ${cemetery.name}`}
        >
          {cemetery.boundary ? <BoundaryLayer boundary={cemetery.boundary} /> : null}
          <RowsLayer rows={data.rows} labelOf={(r) => r.label} />
          <StonesLayer stones={data.monuments} selectedId={stone?.id} onSelect={select} />
          <FlyTo to={at(stone)} />
          {navigating && gps.fix ? (
            <Pin lngLat={[gps.fix.lng, gps.fix.lat]} className="sbs-you" />
          ) : null}
        </LazyMap>
        {navigating && stone?.position ? (
          <div className="absolute inset-x-0 bottom-0 z-10">
            <TakeMeThere
              target={stone.position}
              name={name}
              hint={hint}
              fix={gps.fix}
              gpsError={gps.error}
              units={cemetery.settings.units}
              onClose={() => setNavigating(false)}
            />
          </div>
        ) : null}
      </div>
      <p className="text-sm text-fg-muted">
        {cemetery.license ? <Trans>License: {cemetery.license}.</Trans> : null}{' '}
        {names ? <Trans>Surveyed by {names}.</Trans> : null}
      </p>
      <PublishedStone
        stone={sheet ? stone : undefined}
        people={people}
        photos={stone ? data.photos.filter((p) => p.monumentId === stone.id) : []}
        photoUrl={photoUrl}
        where={hint}
        link={link}
        onNavigate={() => {
          setSheet(false);
          setNavigating(true);
        }}
        onClose={() => setSheet(false)}
      />
    </div>
  );
}
