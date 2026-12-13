import Database from 'better-sqlite3';
import path from 'node:path';
import crypto from 'node:crypto';
import { getManifest } from './moduleLoader.js';

let db;

export function initDatabase(dataFolder) {
  const filePath = path.join(dataFolder, 'pos.db');
  db = new Database(filePath);
  db.pragma('journal_mode = WAL');

  // CORE tables. They always exist, no matter which modules the business uses.
  // Names and roles stored here are shown on screen, so those values are in Spanish.
  db.exec(`
    CREATE TABLE IF NOT EXISTS business (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL DEFAULT 'Mi negocio',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT OR IGNORE INTO business (id, name) VALUES (1, 'Mi negocio');

    CREATE TABLE IF NOT EXISTS active_modules (
      module_id TEXT PRIMARY KEY,
      activated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      is_admin INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      pin_salt TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      role_id INTEGER NOT NULL REFERENCES roles(id),
      active INTEGER NOT NULL DEFAULT 1
    );

    -- level: 'none' | 'view' | 'edit'
    CREATE TABLE IF NOT EXISTS permissions (
      role_id INTEGER NOT NULL REFERENCES roles(id),
      module_id TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'none',
      PRIMARY KEY (role_id, module_id)
    );
  `);

  seedInitialAdmin();

  return db;
}

export function getDb() {
  return db;
}

// The first time the app starts, it creates the admin role (full access, without
// using the permissions table) and a user with PIN 1234 so someone can get in.
// The PIN should be changed from the administration screen after the first login.
function seedInitialAdmin() {
  const hasRoles = db.prepare('SELECT COUNT(*) AS n FROM roles').get().n > 0;
  if (hasRoles) return;

  const adminRoleId = db
    .prepare('INSERT INTO roles (name, is_admin) VALUES (?, 1)')
    .run('Administrador').lastInsertRowid;
  db.prepare('INSERT INTO roles (name, is_admin) VALUES (?, 0)').run('Cajero');

  const { salt, hash } = hashPin('1234');
  db.prepare(
    'INSERT INTO users (name, pin_salt, pin_hash, role_id) VALUES (?, ?, ?, ?)'
  ).run('Admin', salt, hash, adminRoleId);
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 64).toString('hex');
  return { salt, hash };
}

function pinMatches(pin, salt, storedHash) {
  const attemptHash = crypto.scryptSync(pin, salt, 64);
  const storedHashBuffer = Buffer.from(storedHash, 'hex');
  if (attemptHash.length !== storedHashBuffer.length) return false;
  return crypto.timingSafeEqual(attemptHash, storedHashBuffer);
}

// --- Authentication ---

// There is no username, only the PIN: we look for the matching one among the
// active users. A physical cash register is expected to have few users.
export function loginWithPin(pin) {
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.pin_salt, u.pin_hash, r.id AS role_id, r.name AS role, r.is_admin
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.active = 1`
    )
    .all();

  const found = users.find((u) => pinMatches(pin, u.pin_salt, u.pin_hash));
  if (!found) return { ok: false };

  const { pin_salt, pin_hash, ...safeUser } = found;
  return { ok: true, user: safeUser };
}

// --- Users and roles (for the administration screen) ---

export function listUsers() {
  return db
    .prepare(
      `SELECT u.id, u.name, u.active, r.id AS role_id, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.name`
    )
    .all();
}

export function createUser({ name, pin, roleId }) {
  const { salt, hash } = hashPin(pin);
  const result = db
    .prepare('INSERT INTO users (name, pin_salt, pin_hash, role_id) VALUES (?, ?, ?, ?)')
    .run(name, salt, hash, roleId);
  return { ok: true, id: result.lastInsertRowid };
}

export function setUserActive(userId, active) {
  db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, userId);
  return { ok: true };
}

export function listRoles() {
  return db.prepare('SELECT id, name, is_admin FROM roles ORDER BY id').all();
}

export function createRole(name) {
  const result = db.prepare('INSERT INTO roles (name, is_admin) VALUES (?, 0)').run(name);
  return { ok: true, id: result.lastInsertRowid };
}

// --- Permissions per role and module ---

export function listRolePermissions(roleId) {
  return db.prepare('SELECT module_id, level FROM permissions WHERE role_id = ?').all(roleId);
}

export function setPermission(roleId, moduleId, level) {
  db.prepare(
    `INSERT INTO permissions (role_id, module_id, level) VALUES (?, ?, ?)
     ON CONFLICT (role_id, module_id) DO UPDATE SET level = excluded.level`
  ).run(roleId, moduleId, level);
  return { ok: true };
}

// Effective level a role has on a module: 'none' | 'view' | 'edit'.
// Administrators always have 'edit' everywhere, without using the table.
export function getAccessLevel(roleId, moduleId) {
  const role = db.prepare('SELECT is_admin FROM roles WHERE id = ?').get(roleId);
  if (role?.is_admin) return 'edit';

  const row = db
    .prepare('SELECT level FROM permissions WHERE role_id = ? AND module_id = ?')
    .get(roleId, moduleId);
  return row?.level ?? 'none';
}

// Access levels of a role on ALL the catalog modules,
// so the core can filter the sidebar in one call.
export function getAccessMap(roleId, moduleIds) {
  const map = {};
  for (const moduleId of moduleIds) {
    map[moduleId] = getAccessLevel(roleId, moduleId);
  }
  return map;
}

export function listActiveModules() {
  return db.prepare('SELECT module_id FROM active_modules').all().map((row) => row.module_id);
}

// Activating a module = run its schema.sql (creates ITS tables) + mark it as active.
// It is idempotent: if it is already active, nothing happens.
export function activateModule(moduleId) {
  const isActive = db.prepare('SELECT 1 FROM active_modules WHERE module_id = ?').get(moduleId);
  if (isActive) return { ok: true, alreadyActive: true };

  const manifest = getManifest(moduleId);
  if (!manifest) return { ok: false, error: 'Módulo no encontrado' };

  const runAll = db.transaction(() => {
    if (manifest.schemaSql && manifest.schemaSql.trim().length > 0) {
      db.exec(manifest.schemaSql);
    }
    db.prepare('INSERT INTO active_modules (module_id) VALUES (?)').run(moduleId);
  });
  runAll();

  return { ok: true, alreadyActive: false };
}

// Deactivating ONLY hides the module from the dashboard. Its tables and data are
// kept, so everything is still there if the module is activated again.
export function deactivateModule(moduleId) {
  db.prepare('DELETE FROM active_modules WHERE module_id = ?').run(moduleId);
  return { ok: true };
}
