import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['{packages,apps,services}/*/test/**/*.test.ts'], testTimeout: 30_000 },
});
