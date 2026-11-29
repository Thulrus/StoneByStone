import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cemetery } from '../../domain';
import { lastShared } from '../../data/packet';
import { readSbs } from '../../data/format/sbs';
import { survey } from '../../data/test/survey';
import { renderWithStore, testStore } from '../../test/render';
import { Toaster } from '../../ui/Toaster';
import { useToasts } from '../../ui/toast-store';
import { ImportButton } from '../cemeteries/ImportButton';
import { listenForLaunchFiles, useLaunchFiles } from './launch-files';
import { ShareDialog } from './ShareDialog';

const nav = navigator as unknown as { canShare?: unknown; share?: unknown };

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  delete nav.canShare;
  delete nav.share;
});

/** The dialog closes for real, as it does in the app (a modal hides the toasts). */
function Harness({ cemetery, onClose }: { cemetery: Cemetery; onClose: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      {open ? (
        <ShareDialog
          cemetery={cemetery}
          onClose={() => {
            setOpen(false);
            onClose();
          }}
        />
      ) : null}
      <Toaster />
    </>
  );
}

async function open(onClose = vi.fn()) {
  const store = await testStore();
  const { cem } = await survey(store, 'Oak Hill', [0, 1, 2]);
  await renderWithStore(<Harness cemetery={cem} onClose={onClose} />, store);
  const dialog = await screen.findByRole('dialog');
  await waitFor(() =>
    expect(within(dialog).getByTestId('share-size')).toHaveTextContent(/File size: \d/),
  );
  return { store, cem, dialog, onClose };
}

describe('share dialog', () => {
  it('sends everything through the share sheet and remembers the share', async () => {
    const share = vi.fn(() => Promise.resolve());
    nav.canShare = () => true;
    nav.share = share;
    const { store, cem, dialog, onClose } = await open();
    expect(within(dialog).getByRole('radio', { name: 'Everything' })).toBeChecked();
    expect(
      within(dialog).getByRole('radio', { name: /Changes since I last shared/ }),
    ).toBeDisabled();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const sent = (share.mock.calls[0] as unknown as [{ files: File[] }])[0].files[0]!;
    expect(sent.name).toMatch(/^oak-hill-\d{4}-\d{2}-\d{2}\.sbs$/);
    const { archive } = await readSbs(sent);
    expect(archive.data.monuments).toHaveLength(3);
    expect(await lastShared(store, cem.id)).toBeDefined();
    expect(await screen.findByText('Shared Oak Hill')).toBeInTheDocument();
  });

  it('downloads with a hint where files cannot be shared', async () => {
    const { dialog } = await open();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText('Send this file to the other device and open it in StoneByStone.'),
    ).toBeInTheDocument();
  });

  it('offers a fresh tap when the browser refuses the share', async () => {
    nav.canShare = () => true;
    nav.share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('no gesture', 'NotAllowedError'))
      .mockResolvedValueOnce(undefined);
    const { dialog } = await open();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Share it' }));
    expect(await screen.findByText('Shared Oak Hill')).toBeInTheDocument();
  });
});

describe('open with StoneByStone', () => {
  it('imports a file the OS launched the app with', async () => {
    let consumer: ((p: unknown) => void) | undefined;
    const w = { launchQueue: { setConsumer: (c: (p: unknown) => void) => (consumer = c) } };
    listenForLaunchFiles(w as unknown as Window);

    const other = await testStore();
    const { cem } = await survey(other, 'Elm Street', [0, 1]);
    const { buildPacket } = await import('../../data/packet');
    const { blob } = await buildPacket(other, cem.id);
    const file = new File([blob], 'elm-street.sbs', { type: 'application/zip' });

    const store = await testStore();
    await renderWithStore(
      <>
        <ImportButton />
        <Toaster />
      </>,
      store,
    );
    consumer?.({ files: [{ kind: 'file', getFile: () => Promise.resolve(file) }] });
    expect(await screen.findByText('Imported elm-street.sbs')).toBeInTheDocument();
    expect(await store.db.cemeteries.count()).toBe(1);
    expect(useLaunchFiles.getState().files).toHaveLength(0);
  });
});
