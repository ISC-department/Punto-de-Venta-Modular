import { defineConfig } from '@playwright/test';

// E2E tests for the Electron app. They launch the real app (electron .) with a
// brand new database in a temp folder, so they never touch real user data.
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.js',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
});