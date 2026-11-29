import { createHashRouter, type RouteObject } from 'react-router';
import { Layout } from './Layout';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';

// Hash routing (plan §23.1): GitHub Pages never sees the route, so refreshes never 404.
// Home ships in the main chunk; everything else is code-split.
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      {
        path: 'cemetery/:cemeteryId',
        lazy: async () => ({ Component: (await import('./pages/CemeteryPage')).CemeteryPage }),
      },
      {
        path: 'cemetery/:cemeteryId/stone/:stoneId',
        lazy: async () => ({ Component: (await import('./pages/StonePage')).StonePage }),
      },
      {
        path: 'cemetery/:cemeteryId/transcribe',
        lazy: async () => ({
          Component: (await import('./pages/TranscribePage')).TranscribePage,
        }),
      },
      {
        path: 'cemetery/:cemeteryId/progress',
        lazy: async () => ({ Component: (await import('./pages/ProgressPage')).ProgressPage }),
      },
      {
        path: 'cemetery/:cemeteryId/people',
        lazy: async () => ({ Component: (await import('./pages/PeoplePage')).PeoplePage }),
      },
      {
        path: 'cemetery/:cemeteryId/match',
        lazy: async () => ({ Component: (await import('./pages/MatchPage')).MatchPage }),
      },
      {
        path: 'cemetery/:cemeteryId/duplicates',
        lazy: async () => ({
          Component: (await import('./pages/DuplicatesPage')).DuplicatesPage,
        }),
      },
      {
        path: 'cemetery/:cemeteryId/export',
        lazy: async () => ({ Component: (await import('./pages/ExportPage')).ExportPage }),
      },
      {
        path: 'cemetery/:cemeteryId/booklet',
        lazy: async () => ({ Component: (await import('./pages/BookletPage')).BookletPage }),
      },
      {
        path: 'cemetery/:cemeteryId/import-photos',
        lazy: async () => ({
          Component: (await import('./pages/PhotoImportPage')).PhotoImportPage,
        }),
      },
      {
        path: 'c',
        lazy: async () => ({ Component: (await import('./pages/PublishedPages')).CatalogPage }),
      },
      {
        path: 'c/:slug/:stoneId?',
        lazy: async () => ({
          Component: (await import('./pages/PublishedPages')).PublishedPage,
        }),
      },
      {
        path: 'new',
        lazy: async () => ({
          Component: (await import('../features/cemeteries/create/NewCemeteryPage'))
            .NewCemeteryPage,
        }),
      },
      {
        path: 'settings',
        lazy: async () => ({ Component: (await import('./pages/SettingsPage')).SettingsPage }),
      },
      {
        path: 'help',
        lazy: async () => ({ Component: (await import('./pages/HelpPage')).HelpPage }),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export function createAppRouter() {
  return createHashRouter(routes);
}
