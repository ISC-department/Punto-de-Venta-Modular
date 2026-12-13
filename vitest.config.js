import { defineConfig } from 'vitest/config';

// Vitest runs only the integration tests (the E2E tests belong to Playwright).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.js'],
    // The tests share one SQLite connection per file, so run files one by one.
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      include: ['electron/db.js', 'electron/services.js', 'electron/moduleLoader.js', 'electron/loginLimiter.js', 'electron/guards.js'],
      reporter: ['text', 'lcov', 'json-summary'],
      thresholds: { lines: 90, functions: 90, statements: 90, branches: 80 },
    },
  },
});