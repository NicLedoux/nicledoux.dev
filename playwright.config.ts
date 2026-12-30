import { defineConfig, devices } from '@playwright/test';

// Runs against `wrangler dev`, so _redirects and _headers behave like production.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:8787' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // TURNSTILE_SECRET is Cloudflare's public test secret.
    // The seed gives the APOD page fixed entries, so the tests do not depend on NASA.
    command:
      'node scripts/seed-test-kv.mjs && npx wrangler dev --port 8787 --log-level warn --persist-to .wrangler/test --var TURNSTILE_SECRET:1x0000000000000000000000000000000AA',
    url: 'http://localhost:8787',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
