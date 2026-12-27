import { defineConfig } from 'vite';

/** Turns the history service into one plain file that any Node 22 can run. */
export default defineConfig({
  build: {
    ssr: 'services/history/src/serve.ts',
    outDir: 'services/history/dist',
    target: 'node22',
    rolldownOptions: { output: { entryFileNames: 'serve.mjs' } },
  },
});
