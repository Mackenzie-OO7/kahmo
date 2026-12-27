import { defineConfig, devices } from '@playwright/test';

const PORT = 4174;
/** Set URL to test a site that is already running somewhere. */
const URL = process.env['URL'] ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'e2e',
  testIgnore: process.env['LIVE'] ? [] : ['**/live/**'],
  timeout: 45_000,
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: { baseURL: URL, trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'node services/history/dist/serve.mjs',
    env: { PORT: String(PORT), DATA: 'data/e2e' },
    url: URL,
    reuseExistingServer: true,
  },
});
