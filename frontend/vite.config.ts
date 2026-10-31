import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// esbuild writes scratch files into the OS temp directory and then deletes them;
// on Windows setups with antivirus or a redirected profile that delete is denied
// and the build dies with "remove …: Access is denied". A workspace-local
// scratch directory removes the dependency on that behaviour entirely.
const scratchDir = join(fileURLToPath(new URL('.', import.meta.url)), '.tmp');
mkdirSync(scratchDir, { recursive: true });
process.env.TEMP = scratchDir;
process.env.TMP = scratchDir;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // Same-origin API calls in development: no CORS preflight, cookies work.
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: false,
      },
    },
  },
  build: {
    sourcemap: true,
  },
});
