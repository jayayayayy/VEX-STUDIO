import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['packages/*/src/**/*.test.{ts,tsx}', 'workers/*/src/**/*.test.ts'],
    restoreMocks: true,
    // Unit tests never reach a real VEX Events proxy, even if .env.local names one.
    env: { VITE_VEX_EVENTS_PROXY_URL: '' },
  },
});
