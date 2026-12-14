import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { electronState } from './fakeElectron.js';
import { removeTestDb } from './testDb.js';

// Starts the real main process and the real preload with a clean database.
// After this, window.pos works exactly like in the app.
export async function startBackend() {
  electronState.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-test-'));
  await import('../../electron/main.js');
  await import('../../electron/preload.js');
  // Let app.whenReady() create the database and the window.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return globalThis.pos;
}

export function stopBackend() {
  removeTestDb(electronState.userData);
}

// Creates a user with a new role and the given permissions, e.g. { sales: 'view' }.
// An administrator must be signed in.
export async function createUserWithAccess(name, pin, permissions = {}) {
  const pos = globalThis.pos;
  const role = await pos.createRole('Rol de ' + name);
  for (const moduleId of Object.keys(permissions)) {
    await pos.setPermission(role.id, moduleId, permissions[moduleId]);
  }
  await pos.createUser({ name, pin, roleId: role.id });
  return role.id;
}
