import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a production web build made for the tests, on
 * its own port. It is built with a stand-in VEX Events proxy address; the tests
 * answer API requests themselves, so no real key or proxy is ever used.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4180', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command:
      'pnpm --filter @viq/web exec vite build --outDir dist-e2e --emptyOutDir && pnpm --filter @viq/web exec vite preview --outDir dist-e2e --port 4180 --strictPort',
    url: 'http://localhost:4180',
    env: { VITE_VEX_EVENTS_PROXY_URL: 'https://proxy.e2e.test' },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
