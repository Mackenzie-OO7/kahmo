import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { HEADERS } from '../../services/history/src/headers.ts';

const library = JSON.parse(
  readFileSync(
    new URL('../../node_modules/stellar-private-payments/package.json', import.meta.url),
    'utf8',
  ),
) as { version: string };

const { 'content-security-policy': _policy, ...open } = HEADERS;

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  define: { __SPP__: JSON.stringify(`/spp/${library.version}/`) },
  build: { target: 'es2023', sourcemap: false, assetsInlineLimit: 0 },
  // The page rules stay on in development, except the one that blocks Vite's own live reload.
  server: { headers: open, proxy: { '/history': 'http://127.0.0.1:4173' } },
});
