import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useStore } from '../../app/store-context';
import { parseHlc, type Cemetery, type HLC } from '../../domain';
import type { Packet } from '../../data/packet';
import { Button } from '../../ui/Button';
import { download, fileSlug } from '../../ui/download';
import { toast } from '../../ui/toast-store';
import { formatBytes } from '../settings/storage';

/** "last" · "to:<contributor id>" · "date" · "all" */
type Since = string;
// eslint-disable-next-line lingui/no-unlocalized-strings -- an option value, not text
const TO = 'to:';
// eslint-disable-next-line lingui/no-unlocalized-strings -- the start of a local day
const MIDNIGHT = 'T00:00:00';

/**
 * A share packet (plan §12.1): only the changes since the last share (with anyone, or with one
 * person) or since a date, thumbnails only unless full-size photos are asked for.
 */
export function PacketCard({ cemetery }: { cemetery: Cemetery }) {
  const { t, i18n } = useLingui();
  const store = useStore();
  const [since, setSince] = useState<Since>('last');
  const [date, setDate] = useState('');
  const [photos, setPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [packet, setPacket] = useState<{ packet: Packet; to?: string } | undefined>();

  const data = useLiveQuery(async () => {
    const { shareLog } = await import('../../data/packet');
    const ids = cemetery.contributors.filter((id) => id !== store.device.contributorId);
    const people = (await store.db.contributors.bulkGet(ids)).filter((c) => c !== undefined);
    return { log: await shareLog(store, cemetery.id), people };
  }, [store, cemetery]);
  if (!data) return null;

  const when = (h: HLC) => i18n.date(new Date(parseHlc(h).wall), { dateStyle: 'medium' });
  const choice = since === 'last' && !data.log.any ? 'all' : since;
  const reset = () => setPacket(undefined);

  const make = async () => {
    setBusy(true);
    try {
      const { buildPacket, hlcAt } = await import('../../data/packet');
      const to = choice.startsWith(TO) ? choice.slice(TO.length) : undefined;
      const from =
        choice === 'last'
          ? data.log.any
          : to !== undefined
            ? data.log.to[to]
            : choice === 'date' && date
              ? hlcAt(new Date(date + MIDNIGHT))
              : undefined;
      const p = await buildPacket(store, cemetery.id, { since: from, photos });
      setPacket({ packet: p, ...(to === undefined ? {} : { to }) });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!packet) return;
    const { noteShared } = await import('../../data/packet');
    const stamp = new Date().toISOString().slice(0, 10);
    const name = `${fileSlug(cemetery.name)}-changes-${stamp}.sbs`;
    download(new File([packet.packet.blob], name, { type: 'application/zip' }));
    await noteShared(store, cemetery.id, packet.packet.at, packet.to);
    toast({ title: t`Packet saved`, description: t`Send ${name} to the other person.` });
  };

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex flex-col">
        <span className="font-medium">
          <Trans>Share packet (changes only)</Trans>
        </span>
        <span className="text-sm text-fg-muted">
          <Trans>
            A small StoneByStone file with just what changed, to email or message to someone who
            already has this cemetery. They open it with Import.
          </Trans>
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">
            <Trans>Changes since</Trans>
          </span>
          <select
            className="min-h-12 max-w-full rounded-lg bg-surface-2 px-3"
            value={choice}
            data-testid="packet-since"
            onChange={(e) => {
              setSince(e.currentTarget.value);
              reset();
            }}
          >
            {data.log.any ? (
              <option value="last">{t`My last share (${when(data.log.any)})`}</option>
            ) : null}
            {data.people.map((c) => {
              const name = c.displayName || t`Unnamed contributor`;
              const at = data.log.to[c.id];
              return (
                <option key={c.id} value={TO + c.id}>
                  {at
                    ? t`My last share with ${name} (${when(at)})`
                    : t`For ${name} (never shared: everything)`}
                </option>
              );
            })}
            <option value="date">{t`A date…`}</option>
            <option value="all">{t`The beginning (everything)`}</option>
          </select>
        </label>
        {choice === 'date' ? (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">
              <Trans>Date</Trans>
            </span>
            <input
              type="date"
              className="min-h-12 rounded-lg bg-surface-2 px-3"
              value={date}
              onChange={(e) => {
                setDate(e.currentTarget.value);
                reset();
              }}
            />
          </label>
        ) : null}
        <label className="flex min-h-12 items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={photos}
            onChange={(e) => {
              setPhotos(e.currentTarget.checked);
              reset();
            }}
          />
          <Trans>Full-size photos</Trans>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {packet ? (
          <>
            <span className="text-sm" data-testid="packet-size">
              <Plural value={packet.packet.records} one="# change" other="# changes" />,{' '}
              {formatBytes(packet.packet.blob.size, i18n.locale)}
            </span>
            <Button onClick={() => void save()}>
              <Trans>Download packet</Trans>
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            disabled={busy || (choice === 'date' && !date)}
            onClick={() => void make()}
          >
            {busy ? <Trans>Making…</Trans> : <Trans>Make packet</Trans>}
          </Button>
        )}
      </div>
    </li>
  );
}
