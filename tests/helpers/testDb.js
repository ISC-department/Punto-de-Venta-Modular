import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase, getDb, activateModule } from '../../electron/db.js';

// Creates a brand new SQLite file in a temp folder, so every test file
// starts with a clean database (with the default Admin / 1234 user).
export function createTestDb() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-test-'));
  initDatabase(folder);
  return folder;
}

// Deletes the temp folder when the tests finish.
export function removeTestDb(folder) {
  const db = getDb();
  if (db && db.open) db.close();
  fs.rmSync(folder, { recursive: true, force: true });
}

// Turns on the modules whose tables a test needs.
export function activateModules(ids) {
  for (let i = 0; i < ids.length; i++) {
    activateModule(ids[i]);
  }
}

// A valid product that tests can copy and tweak.
export function sampleProduct(extra) {
  const base = { code: '7501', name: 'Cuaderno', stock: 10, minStock: 2, price: 25.5 };
  return Object.assign(base, extra || {});
}