/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In development, forward /api calls to the Express server so the browser
    // sees one origin (no CORS issues, and the refresh cookie just works).
    proxy: { '/api': 'http://localhost:5000' },
  },
  // React + router + query + zod make a ~165 kB (gzip) core bundle; pages are lazy-loaded.
  build: { chunkSizeWarningLimit: 600 },
  test: { environment: 'node' },
});
