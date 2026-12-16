import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from '@playwright/test';

const projectRoot = path.resolve(import.meta.dirname, '..', '..', '..');

// Starts the real app with an empty database.
//  - POS_E2E=1       -> main.js loads dist/index.html (run "npm run build" first)
//  - --user-data-dir -> the SQLite file goes to a temp folder
//  - --no-sandbox    -> needed to run Electron inside containers / CI runners
export async function launchApp() {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-e2e-'));
  const app = await electron.launch({
    args: ['.', '--no-sandbox', '--user-data-dir=' + userData],
    cwd: projectRoot,
    env: Object.assign({}, process.env, { POS_E2E: '1' }),
  });
  const page = await app.firstWindow();

  // The app uses alert(). Save every message and accept it so the UI does not freeze.
  const dialogs = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.accept();
  });

  async function close() {
    await app.close();
    fs.rmSync(userData, { recursive: true, force: true });
  }

  return { app, page, dialogs, close };
}

// Types a PIN on the on-screen keypad and presses the check button.
export async function loginWithPin(page, pin) {
  for (let i = 0; i < pin.length; i++) {
    await page.locator('.tecla', { hasText: pin[i] }).first().click();
  }
  await page.locator('.tecla-primaria').click();
}

// Calls a function of window.pos from the page and returns { ok, value } or { ok:false, error }.
// It is how an attacker would use the DevTools console.
export async function callPos(page, method, args) {
  return page.evaluate(
    async ({ method, args }) => {
      try {
        const value = await window.pos[method](...args);
        return { ok: true, value: value };
      } catch (error) {
        return { ok: false, error: String(error.message) };
      }
    },
    { method: method, args: args || [] }
  );
}