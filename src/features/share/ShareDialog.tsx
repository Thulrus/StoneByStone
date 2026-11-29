import { Trans, useLingui } from '@lingui/react/macro';
import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../../app/store-context';
import { parseHlc, type Cemetery, type HLC } from '../../domain';
import type { Packet } from '../../data/packet';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { fileSlug } from '../../ui/download';
import { toast } from '../../ui/toast-store';
import { formatBytes } from '../settings/storage';
import { needsFreshTap, sendFile } from './send';

type What = 'all' | 'changes';

/**
 * Share a cemetery through the OS share sheet (plan §12.1): everything, or the changes since
 * this device last shared it, with or without full-size photos. The file is built as soon as
 * the choice changes, so its size shows before sending and the Send tap still counts as the
 * user's gesture.
 */
export function ShareDialog({ cemetery, onClose }: { cemetery: Cemetery; onClose: () => void }) {
  const { t, i18n } = useLingui();
  const store = useStore();
  const [last, setLast] = useState<HLC | null>();
  const [what, setWhat] = useState<What>('all');
  const [photos, setPhotos] = useState(true);
  const [built, setBuilt] = useState<{ key: string; packet: Packet }>();
  const key = `${what}|${String(photos)}|${last ?? ''}`;
  const packet = built?.key === key ? built.packet : undefined;

  useEffect(() => {
    void import('../../data/packet').then(async ({ lastShared }) => {
      const at = await lastShared(store, cemetery.id);
      setLast(at ?? null);
      if (at) {
        setWhat('changes');
        setPhotos(false);
      }
    });
  }, [store, cemetery.id]);

  useEffect(() => {
    if (last === undefined) return;
    let live = true;
    void import('../../data/packet').then(async ({ buildPacket }) => {
      const since = what === 'changes' && last ? last : undefined;
      const p = await buildPacket(store, cemetery.id, { since, photos });
      if (live) setBuilt({ key, packet: p });
    });
    return () => {
      live = false;
    };
  }, [store, cemetery.id, last, what, photos, key]);

  const send = async (p: Packet) => {
    const day = new Date().toISOString().slice(0, 10);
    // eslint-disable-next-line lingui/no-unlocalized-strings -- part of a file name
    const kind = what === 'changes' ? '-changes' : '';
    const name = `${fileSlug(cemetery.name)}${kind}-${day}.sbs`;
    const file = new File([p.blob], name, { type: 'application/zip' });
    try {
      const r = await sendFile(file, cemetery.name);
      if (r === 'cancelled') return;
      const { noteShared } = await import('../../data/packet');
      await noteShared(store, cemetery.id, p.at);
      toast(
        r === 'shared'
          ? { title: t`Shared ${cemetery.name}` }
          : {
              title: t`Saved ${name}`,
              description: t`Send this file to the other device and open it in StoneByStone.`,
            },
      );
      onClose();
    } catch (e) {
      if (needsFreshTap(e)) {
        toast({
          title: t`Your file is ready`,
          action: { label: t`Share it`, onAction: () => void send(p) },
          duration: 60_000,
        });
        onClose();
      } else {
        toast({
          tone: 'error',
          title: t`Could not share ${cemetery.name}`,
          description: String(e),
        });
      }
    }
  };

  const when = last ? i18n.date(new Date(parseHlc(last).wall), { dateStyle: 'medium' }) : '';
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={<Trans>Share {cemetery.name}</Trans>}
      description={
        <Trans>
          Send it to another device or person. They open it in StoneByStone, and it combines with
          what they have.
        </Trans>
      }
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button disabled={!packet} onClick={() => packet && void send(packet)}>
            <Trans>Send</Trans>
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-1">
          <legend className="sr-only">
            <Trans>What to send</Trans>
          </legend>
          <Choice checked={what === 'all'} onChange={() => setWhat('all')}>
            <Trans>Everything</Trans>
          </Choice>
          <Choice checked={what === 'changes'} disabled={!last} onChange={() => setWhat('changes')}>
            {last ? (
              <Trans>Changes since I last shared ({when})</Trans>
            ) : (
              <Trans>Changes since I last shared (not shared yet)</Trans>
            )}
          </Choice>
        </fieldset>
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={photos}
            onChange={(e) => setPhotos(e.target.checked)}
          />
          <Trans>Full-size photos (thumbnails always go)</Trans>
        </label>
        <p className="text-sm text-fg-muted" data-testid="share-size" aria-live="polite">
          {packet ? (
            <Trans>File size: {formatBytes(packet.blob.size, i18n.locale)}</Trans>
          ) : (
            <Trans>Preparing…</Trans>
          )}
        </p>
      </div>
    </Dialog>
  );
}

function Choice({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-12 items-center gap-3 has-disabled:text-fg-muted">
      <input
        type="radio"
        name="share-what"
        className="size-5 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      {children}
    </label>
  );
}
