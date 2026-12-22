import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Public path of the built assets. Must match the server's STATIC_PREFIX.
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/socket.io': { target: 'http://localhost:3001', ws: true },
    },
  },
  // The Node server serves this directory.
  build: { outDir: 'build' },
  test: { environment: 'node', globals: true },
});
