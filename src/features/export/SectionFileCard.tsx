import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { useStore } from '../../app/store-context';
import type { Cemetery } from '../../domain';
import { Button } from '../../ui/Button';
import { fileSlug } from '../../ui/download';
import { toast } from '../../ui/toast-store';
import { formatBytes } from '../settings/storage';
import { SectionPicker } from '../share/SectionPicker';
import { sectionsSlug, selectionKey, type SectionSelection } from '../share/sections';

/**
 * A full StoneByStone file of the whole cemetery or some sections (plan §14), so a big survey
 * can be backed up and moved one part at a time. With full-size photos it counts as a backup
 * of what it holds.
 */
export function SectionFileCard({ cemetery }: { cemetery: Cemetery }) {
  const { t, i18n } = useLingui();
  const store = useStore();
  const [sections, setSections] = useState<SectionSelection>();
  const [photos, setPhotos] = useState(true);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<{ key: string; file: File; at: string }>();
  const key = `${selectionKey(sections)}|${String(photos)}`;
  const file = ready?.key === key ? ready : undefined;
  const empty = sections?.length === 0;

  const make = async () => {
    setBusy(true);
    try {
      const { buildPacket } = await import('../../data/packet');
      const p = await buildPacket(store, cemetery.id, { photos, sections });
      const day = new Date().toISOString().slice(0, 10);
      const name = `${fileSlug(cemetery.name)}${sectionsSlug(p.archive)}-${day}.sbs`;
      setReady({ key, file: new File([p.blob], name, { type: 'application/zip' }), at: p.at });
    } catch (e) {
      toast({ tone: 'error', title: t`Could not make the file`, description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const save = async (f: { file: File; at: string }) => {
    const [{ deliverFiles }, { markAt, markBackedUp }] = await Promise.all([
      import('../share/backup'),
      import('../../data/backup'),
    ]);
    try {
      const r = await deliverFiles(store, [f.file]);
      if (r.method === 'cancelled') return;
      if (photos) {
        await markBackedUp(store, cemetery.id, markAt(f.at), sections);
      }
      toast({ title: t`Saved ${f.file.name}` });
    } catch (e) {
      const { needsFreshTap } = await import('../share/send');
      if (needsFreshTap(e)) {
        toast({
          title: t`Your file is ready`,
          action: { label: t`Save it`, onAction: () => void save(f) },
          duration: 60_000,
        });
      } else {
        toast({ tone: 'error', title: t`Could not save the file`, description: String(e) });
      }
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex flex-col">
        <span className="font-medium">
          <Trans>StoneByStone file, whole or by section</Trans>
        </span>
        <span className="text-sm text-fg-muted">
          <Trans>
            Everything, photos included, for a backup or another device. A big cemetery can go one
            section at a time; open the files one after another to put it back together.
          </Trans>
        </span>
      </div>
      <SectionPicker
        cemeteryId={cemetery.id}
        value={sections}
        onChange={setSections}
        photos={photos}
        name="file-sections"
      />
      <label className="flex min-h-12 items-center gap-2">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={photos}
          onChange={(e) => setPhotos(e.currentTarget.checked)}
        />
        <Trans>Full-size photos (needed for a backup)</Trans>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {file ? (
          <>
            <span className="text-sm" data-testid="section-file-size">
              {formatBytes(file.file.size, i18n.locale)}
            </span>
            <Button onClick={() => void save(file)}>
              <Trans>Save file</Trans>
            </Button>
          </>
        ) : (
          <Button variant="secondary" disabled={busy || empty} onClick={() => void make()}>
            {busy ? <Trans>Making…</Trans> : <Trans>Make file</Trans>}
          </Button>
        )}
      </div>
    </li>
  );
}
