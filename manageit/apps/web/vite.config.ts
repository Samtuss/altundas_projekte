import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [sveltekit()],
  server: {
    port: 5173,
    // Im Entwicklungsmodus leitet Vite /api an das Backend weiter → gleiche Adresse, kein CORS nötig
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
});
