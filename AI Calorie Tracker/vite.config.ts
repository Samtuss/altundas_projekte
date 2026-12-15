import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Two build flavours:
//   --mode single  -> dist/index.html, one self-contained file you can double-click (no PWA)
//   --mode pwa     -> dist-pwa/, multi-file build with manifest + service worker (GitHub Pages)
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  // Relative base works for file://, any GitHub Pages sub-path and local preview.
  const base = process.env.VITE_BASE || './';

  return {
    base,
    define: { __SINGLE_FILE__: JSON.stringify(single) },
    plugins: [
      react(),
      single
        ? viteSingleFile()
        : VitePWA({
            registerType: 'autoUpdate',
            injectRegister: false,
            includeAssets: ['icon.svg', 'apple-touch-icon.png'],
            manifest: {
              name: 'AI Calorie Tracker',
              short_name: 'Calories',
              description: 'Describe what you ate, Claude estimates the macros.',
              start_url: '.',
              scope: '.',
              display: 'standalone',
              orientation: 'portrait',
              background_color: '#000000',
              theme_color: '#000000',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
              navigateFallback: 'index.html',
              // Never cache API calls.
              runtimeCaching: [],
            },
          }),
    ],
    build: {
      outDir: single ? 'dist' : 'dist-pwa',
      emptyOutDir: true,
      chunkSizeWarningLimit: 1500,
    },
  };
});
