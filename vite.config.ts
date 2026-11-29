import { lingui } from '@lingui/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

const base = '/StoneByStone/';

/** The commit this build came from, shown in Settings so a device's version can be checked. */
function buildSha(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'unknown';
  }
}

export default defineConfig({
  base,
  define: {
    __BUILD_SHA__: JSON.stringify(buildSha()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    lingui({ macroTransform: true }),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.ico', 'icon.svg', 'apple-touch-icon.png', 'robots.txt'],
      manifest: {
        id: base,
        name: 'StoneByStone',
        short_name: 'StoneByStone',
        description: 'Survey, photograph, and transcribe cemeteries, offline.',
        start_url: base,
        scope: base,
        display: 'standalone',
        // "Open with StoneByStone" for received files (plan §12.1); read via launchQueue.
        file_handlers: [
          {
            action: base,
            accept: { 'application/vnd.stonebystone+zip': ['.sbs'] },
          },
        ],
        orientation: 'any',
        background_color: '#f7f5f0',
        theme_color: '#3d4a3a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,woff2,webmanifest}'],
        // The map chunk (~1.1 MB) and its worker must be precached so the map works offline.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        globIgnores: ['icon.png'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        // Published cemeteries (plan §13.2) work offline once opened: the catalog and data are
        // refreshed in the background, photos are kept.
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith(`${base}data/`) && url.pathname.endsWith('.json'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'published-data' },
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith(`${base}data/`) && url.pathname.endsWith('.jpg'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'published-photos',
              expiration: { maxEntries: 2000, purgeOnQuotaError: true },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
