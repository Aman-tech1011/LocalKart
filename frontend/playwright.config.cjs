const path = require('node:path');
const { defineConfig } = require('@playwright/test');

const port = '16002';

module.exports = defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  timeout: 30000,
  expect: {
    timeout: 10000,
  },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
  },
  globalSetup: path.resolve(__dirname, 'e2e/global-setup.cjs'),
  globalTeardown: path.resolve(__dirname, 'e2e/global-teardown.cjs'),
  webServer: {
    command: 'node server.js',
    cwd: path.resolve(__dirname, '../backend'),
    url: `http://127.0.0.1:${port}/api/health`,
    timeout: 60000,
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'test',
      PORT: port,
      VITE_BACKEND_PORT: port,
      MONGO_URI: 'mongodb://127.0.0.1:27017/localkart_e2e',
      JWT_SECRET: 'localkart-e2e-only-secret-key-32-bytes-minimum',
      FRONTEND_URL: `http://127.0.0.1:${port}`,
    },
  },
});
