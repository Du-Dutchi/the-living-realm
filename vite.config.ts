import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    // Phaser alone is ~1.2 MB minified; split it so app code caches separately.
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      // The game, and the art and sound gallery (gallery.html).
      input: { main: 'index.html', gallery: 'gallery.html' },
      output: {
        manualChunks: (id) => (id.includes('node_modules/phaser') ? 'phaser' : undefined),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
