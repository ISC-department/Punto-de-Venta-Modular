import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Vitest runs only the integration tests (the E2E tests belong to Playwright).
export default defineConfig({
  resolve: {
    // Only Electron is replaced. The main process, SQLite and the screens are real.
    alias: [
      { find: /^electron$/, replacement: fileURLToPath(new URL('./tests/helpers/fakeElectron.js', import.meta.url)) },
    ],
  },
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.js'],
    // The tests share one SQLite connection per file, so run files one by one.
    fileParallelism: false,
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      // All the code is measured, even files that no test imports.
      all: true,
      include: ['electron/**/*.js', 'src/**/*.{ts,tsx}'],
      // These two files only declare types: they have no code to run.
      exclude: ['src/types.ts', 'src/vite-env.d.ts'],
      reporter: ['text', 'lcov', 'json-summary'],
      thresholds: { lines: 90, functions: 90, statements: 90, branches: 90 },
    },
  },
});
