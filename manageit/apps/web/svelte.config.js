import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
export default {
  preprocess: vitePreprocess(),
  kit: {
    // Single-Page-App: alles läuft im Browser, das Backend liefert nur index.html + Dateien aus.
    // Unbekannte Pfade (z. B. /termine) bekommen index.html, der Router übernimmt dann.
    adapter: adapter({ fallback: 'index.html' }),
  },
};
