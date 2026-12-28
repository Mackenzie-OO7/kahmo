import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { HEADERS } from '../../services/history/src/headers.ts';
import { libraryFiles } from './library.ts';

const library = JSON.parse(
  readFileSync(
    new URL('../../node_modules/stellar-private-payments/package.json', import.meta.url),
    'utf8',
  ),
) as { version: string };

const { 'content-security-policy': _policy, ...open } = HEADERS;

/** Puts the themes from the repo's themes folder where the marketplace looks for them. */
function marketplace(): Plugin {
  const folder = fileURLToPath(new URL('../../themes', import.meta.url));
  return {
    name: 'marketplace',
    generateBundle() {
      for (const [name, source] of libraryFiles(folder))
        this.emitFile({ type: 'asset', fileName: `themes/${name}`, source });
    },
    configureServer(server) {
      server.middlewares.use('/themes', (request, response, next) => {
        const text = libraryFiles(folder).get((request.url ?? '').slice(1));
        if (text === undefined) return next();
        response.setHeader('content-type', 'application/json');
        response.end(text);
      });
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), marketplace()],
  define: { __SPP__: JSON.stringify(`/spp/${library.version}/`) },
  build: { target: 'es2023', sourcemap: false, assetsInlineLimit: 0 },
  // The page rules stay on in development, except the one that blocks Vite's own live reload.
  server: { headers: open, proxy: { '/history': 'http://127.0.0.1:4173' } },
});
