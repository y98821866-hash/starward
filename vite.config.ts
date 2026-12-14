import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            return 'vendor';
          }
          if (id.includes('/src/data/parts/')) {
            return 'parts-data';
          }
          if (id.includes('/src/data/celestials/')) {
            return 'celestials-data';
          }
          if (id.includes('/src/data/career/')) {
            return 'career-data';
          }
          if (id.includes('/src/renderer/') || id.includes('/src/engine/')) {
            return 'sim-engine';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 60000,
  },
});
