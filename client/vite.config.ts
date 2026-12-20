import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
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
