import { it, expect, afterAll, vi } from 'vitest';
import { electronState } from '../helpers/fakeElectron.js';
import { startBackend, stopBackend } from '../helpers/startBackend.js';

afterAll(() => {
  stopBackend();
  vi.unstubAllEnvs();
});

// In its own file because main.js decides this only once, when it is loaded.
it('loads the built files instead of the Vite server outside development', async () => {
  vi.stubEnv('POS_E2E', '1');
  await startBackend();
  const [mainWindow] = electronState.openWindows;
  expect(mainWindow.file).toMatch(/dist[\\/]index\.html$/);
  expect(mainWindow.url).toBeUndefined();
  expect(mainWindow.devToolsOpen).toBeUndefined();
});
