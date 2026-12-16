import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  loginWithPin,
  createUser,
  setUserActive,
  listUsers,
  listRoles,
  createRole,
  setPermission,
  listRolePermissions,
  getAccessLevel,
  getAccessMap,
} from '../../electron/db.js';
import { createTestDb, removeTestDb } from '../helpers/testDb.js';

let folder;

beforeAll(() => {
  folder = createTestDb();
});

afterAll(() => {
  removeTestDb(folder);
});

describe('login with PIN', () => {
  it('lets the default admin in with 1234', () => {
    const result = loginWithPin('1234');
    expect(result.ok).toBe(true);
    expect(result.user.name).toBe('Admin');
    expect(result.user.is_admin).toBe(1);
  });

  it('never returns the PIN hash or salt', () => {
    const result = loginWithPin('1234');
    expect(result.user.pin_hash).toBeUndefined();
    expect(result.user.pin_salt).toBeUndefined();
  });

  it('rejects a wrong PIN', () => {
    expect(loginWithPin('0000').ok).toBe(false);
  });

  it('rejects an empty PIN', () => {
    expect(loginWithPin('').ok).toBe(false);
  });
});

describe('users and roles', () => {
  it('creates a cashier that can log in with its own PIN', () => {
    const roles = listRoles();
    let cashierRole = null;
    for (let i = 0; i < roles.length; i++) {
      if (roles[i].name === 'Cajero') cashierRole = roles[i];
    }
    expect(cashierRole).not.toBeNull();

    createUser({ name: 'Ana', pin: '4321', roleId: cashierRole.id });
    const result = loginWithPin('4321');
    expect(result.ok).toBe(true);
    expect(result.user.role).toBe('Cajero');
    expect(result.user.is_admin).toBe(0);
  });

  it('does not let a disabled user in, and lets them back when re-enabled', () => {
    const users = listUsers();
    let ana = null;
    for (let i = 0; i < users.length; i++) {
      if (users[i].name === 'Ana') ana = users[i];
    }

    setUserActive(ana.id, false);
    expect(loginWithPin('4321').ok).toBe(false);

    setUserActive(ana.id, true);
    expect(loginWithPin('4321').ok).toBe(true);
  });

  it('creates a new role', () => {
    const result = createRole('Supervisor');
    expect(result).toBeTruthy();
    const names = listRoles().map((r) => r.name);
    expect(names).toContain('Supervisor');
  });
});

describe('permissions per module', () => {
  it('gives the admin "edit" on every module without a permission row', () => {
    const admin = loginWithPin('1234').user;
    expect(getAccessLevel(admin.role_id, 'inventory')).toBe('edit');
    expect(getAccessLevel(admin.role_id, 'sales')).toBe('edit');
  });

  it('gives a new cashier "none" until someone grants access', () => {
    const cashier = loginWithPin('4321').user;
    expect(getAccessLevel(cashier.role_id, 'sales')).toBe('none');
  });

  it('applies the level that the admin grants', () => {
    const cashier = loginWithPin('4321').user;
    setPermission(cashier.role_id, 'sales', 'edit');
    setPermission(cashier.role_id, 'inventory', 'view');

    expect(getAccessLevel(cashier.role_id, 'sales')).toBe('edit');
    expect(getAccessLevel(cashier.role_id, 'inventory')).toBe('view');
    expect(getAccessLevel(cashier.role_id, 'cash-cut')).toBe('none');
  });

  it('can lower a level that was granted before', () => {
    const cashier = loginWithPin('4321').user;
    setPermission(cashier.role_id, 'sales', 'view');
    expect(getAccessLevel(cashier.role_id, 'sales')).toBe('view');
  });

  it('builds the access map for the sidebar in one call', () => {
    const cashier = loginWithPin('4321').user;
    const map = getAccessMap(cashier.role_id, ['sales', 'inventory', 'cash-cut']);
    expect(map).toEqual({ sales: 'view', inventory: 'view', 'cash-cut': 'none' });
  });

  it('lists the permissions of a role', () => {
    const cashier = loginWithPin('4321').user;
    const rows = listRolePermissions(cashier.role_id);
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });
});