import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { collectArchive } from '../../data/format/export';
import { writeSbsJson } from '../../data/format/sbs';
import { survey } from '../../data/test/survey';
import { renderWithStore, testStore } from '../../test/render';
import { Toaster } from '../../ui/Toaster';
import { useToasts } from '../../ui/toast-store';
import { ImportButton } from '../cemeteries/ImportButton';

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});

async function theirFile(which: number[], offset: [number, number] = [0, 0]) {
  const other = await testStore();
  const theirs = await survey(other, 'Oak Hill Cemetery', which, true, offset);
  const { archive } = await collectArchive(other, theirs.cem.id);
  return new File([writeSbsJson(archive)], 'oak-hill.sbs.json', { type: 'application/json' });
}

describe('merge wizard', () => {
  it('confirms the cemetery, accepts likely matches and merges as one undo step', async () => {
    const store = await testStore();
    const mine = await survey(store, 'Oak Hill', [0, 1, 2, 3]);
    const file = await theirFile([2, 3, 4, 5]);
    await renderWithStore(
      <>
        <ImportButton />
        <Toaster />
      </>,
      store,
    );
    await userEvent.upload(screen.getByTestId('import-input'), file);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('radio', { name: /Oak Hill/ })).toBeChecked();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Same cemetery' }));
    const summary = await within(dialog).findByTestId('merge-summary');
    expect(summary).toHaveTextContent('2 new stones');
    expect(summary).toHaveTextContent('2 stones likely recorded by both of you');
    expect(summary).toHaveTextContent('1 conflict');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Review matches' }));
    expect(within(dialog).getAllByTestId('merge-match')).toHaveLength(2);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Accept all likely (2)' }));
    for (const box of within(dialog).getAllByRole('checkbox', { name: 'Same stone' })) {
      expect(box).toBeChecked();
    }
    await userEvent.click(within(dialog).getByRole('button', { name: 'Back to summary' }));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Review conflicts' }));
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Mine: Oak Hill' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Back to summary' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));

    expect(await screen.findByText('Merged into Oak Hill')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await store.monuments.listByCemetery(mine.cem.id)).toHaveLength(6);
    expect((await store.cemeteries.get(mine.cem.id))?.name).toBe('Oak Hill');
    expect(await store.db.cemeteries.count()).toBe(1);

    await store.undo();
    expect(await store.monuments.listByCemetery(mine.cem.id)).toHaveLength(4);
  });

  it('can add the file as a separate cemetery instead', async () => {
    const store = await testStore();
    await survey(store, 'Oak Hill', [0, 1]);
    await renderWithStore(<ImportButton />, store);
    await userEvent.upload(screen.getByTestId('import-input'), await theirFile([0, 1]));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add as a new cemetery' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await store.db.cemeteries.count()).toBe(2);
  });

  it('lines up an offset survey with mine', async () => {
    const store = await testStore();
    const mine = await survey(store, 'Oak Hill', [0, 1, 2, 3]);
    await renderWithStore(
      <>
        <ImportButton />
        <Toaster />
      </>,
      store,
    );
    await userEvent.upload(
      screen.getByTestId('import-input'),
      await theirFile([2, 3, 4, 5], [1.2, 3]),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Same cemetery' }));
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Review matches' }));
    await userEvent.click(within(dialog).getByRole('button', { name: /Accept all likely/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Back to summary' }));
    expect(within(dialog).getByTestId('merge-summary')).toHaveTextContent(
      'Their positions will be lined up with yours (3.6 m off).',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Review alignment' }));
    const step = within(dialog).getByTestId('merge-align');
    expect(step).toHaveTextContent('their positions are 3.6 m from yours');
    expect(within(step).getByRole('checkbox')).toBeChecked();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Back to summary' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('Merged into Oak Hill')).toBeInTheDocument();

    const stones = await store.monuments.listByCemetery(mine.cem.id);
    expect(stones).toHaveLength(6);
    const aligned = stones.filter((m) => m.position?.source === 'aligned');
    expect(aligned).toHaveLength(2);
    for (const m of aligned) expect(m.position?.lat).toBeCloseTo(43.6, 6);
  });
});
