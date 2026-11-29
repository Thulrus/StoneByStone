import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { CatalogPage, PublishedPage } from '../../app/pages/PublishedPages';
import { publishedPath } from '../../app/paths';
import { buildCatalog, catalogEntry } from '../../data/format/catalog';
import { collectArchive } from '../../data/format/export';
import { publicArchive } from '../../data/format/publish';
import { writeSbsJson } from '../../data/format/sbs';
import { survey } from '../../data/test/survey';
import { renderWithStore, testStore } from '../../test/render';

vi.mock('../map/LazyMap', () => ({
  LazyMap: ({ label }: { label: string }) => <div role="region" aria-label={label} />,
}));

afterEach(() => vi.unstubAllGlobals());

/** A published "Oak Hill" served by a stubbed fetch, viewed from a different, empty store. */
async function published() {
  const author = await testStore();
  const { cem, stones } = await survey(author, 'Oak Hill', [0, 1, 2]);
  await author.monuments.update(stones[1] as string, { inscription: { text: 'IN MEMORY OF' } });
  const full = await collectArchive(author, cem.id);
  const { archive } = publicArchive(full.archive, full.binaries, { now: new Date() });
  const catalog = buildCatalog([catalogEntry(archive, 'us/vermont/oak-hill')]);
  const doc = writeSbsJson(archive);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('data/catalog.json')) return new Response(JSON.stringify(catalog));
      if (url.endsWith('data/us/vermont/oak-hill/cemetery.sbs.json')) return new Response(doc);
      return new Response('', { status: 404 });
    }),
  );
  return { stones };
}

async function open(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/c', element: <CatalogPage /> },
      { path: '/c/:slug/:stoneId?', element: <PublishedPage /> },
    ],
    { initialEntries: [path] },
  );
  await renderWithStore(<RouterProvider router={router} />);
  return router;
}

test('the catalog lists published cemeteries and opens one with no local data', async () => {
  await published();
  await open('/c');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('link', { name: /Oak Hill/ }));
  expect(await screen.findByRole('heading', { name: 'Oak Hill' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Map of Oak Hill' })).toBeInTheDocument();
});

test('searching a name opens its stone, and the URL becomes the grave link', async () => {
  const { stones } = await published();
  const router = await open(publishedPath('oak-hill'));
  const user = userEvent.setup();
  await user.type(await screen.findByRole('searchbox', { name: 'Find a name' }), 'whitcomb');
  const list = await screen.findByRole('list', { name: 'Names found' });
  await user.click(within(list).getByRole('button', { name: /William Whitcomb/ }));
  const sheet = await screen.findByTestId('published-stone');
  expect(sheet).toHaveTextContent('IN MEMORY OF');
  expect(screen.getByText('Row 1, stone 2 of 3 from the west end')).toBeInTheDocument();
  expect(router.state.location.pathname).toBe(publishedPath('oak-hill', stones[1]));
});

test('a grave link opens straight on the stone; an unknown slug says so', async () => {
  const { stones } = await published();
  await open(publishedPath('oak-hill', stones[2]));
  expect(await screen.findByTestId('published-stone')).toHaveTextContent('William Pettigrew');
  expect(screen.getByRole('button', { name: 'Take me there' })).toBeInTheDocument();
});

test('an unknown cemetery is reported as not published', async () => {
  await published();
  await open(publishedPath('elm'));
  expect(
    await screen.findByRole('heading', { name: 'This cemetery is not published' }),
  ).toBeVisible();
});
