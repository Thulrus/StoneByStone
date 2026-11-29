import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { survey } from '../../data/test/survey';
import { renderWithStore, testStore } from '../../test/render';
import { PublishCard } from './PublishCard';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});

test('the bundle needs the rights confirmation, then downloads and reports what it holds', async () => {
  const store = await testStore();
  const { cem } = await survey(store, 'Oak Hill', [0, 1]);
  const stone = (await store.monuments.listByCemetery(cem.id))[0];
  await store.persons.create({
    cemeteryId: cem.id,
    monumentId: stone?.id,
    name: { given: 'Mary' },
    birth: { original: '1980', y: 1980 },
  });
  await renderWithStore(
    <ul>
      <PublishCard cemetery={cem} />
    </ul>,
    store,
  );
  const user = userEvent.setup();
  const make = screen.getByRole('button', { name: 'Download publish bundle' });
  expect(make).toBeDisabled();
  expect(screen.getByText('Folder: public/data/unknown/unknown/oak-hill/')).toBeInTheDocument();
  await user.click(screen.getByRole('checkbox', { name: /I have the right/ }));
  await user.click(make);
  const status = await screen.findByRole('status');
  expect(status).toHaveTextContent('2 stones, 2 people, 0 photos');
  expect(status).toHaveTextContent('1 possibly living');
  expect(status).toHaveTextContent('1 stone shown without its text');
  expect(URL.createObjectURL).toHaveBeenCalled();
});
