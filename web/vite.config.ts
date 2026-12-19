import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';

// Each build gets an id. The server reports the id it serves, so a tab left open on an older build can reload itself.
const BUILD_ID = process.env.BUILD_ID || Date.now().toString(36);
const buildId = (): Plugin => ({
  name: 'build-id',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) }); },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), buildId()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: false } },
  },
});
