import { defineConfig } from 'vitest/config';

// Playwright specs live in e2e/ and run with `npm run e2e`, never Vitest.
export default defineConfig({
  test: {
    environment: 'jsdom',
    exclude: ['**/node_modules/**', 'e2e/**'],
  },
});
