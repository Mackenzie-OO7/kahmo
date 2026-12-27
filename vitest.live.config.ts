import { defineConfig } from 'vitest/config';

/** Uses Stellar's public testnet, so it needs the internet and can be slow. */
export default defineConfig({ test: { include: ['apps/wallet/test/live/*.live.ts'] } });
