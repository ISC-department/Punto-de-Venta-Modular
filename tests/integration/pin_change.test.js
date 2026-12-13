import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { changePin, createUser, loginWithPin, listRoles } from '../../electron/db.js';
import { createLimiter, MAX_ATTEMPTS } from '../../electron/loginLimiter.js';
import { createTestDb, removeTestDb } from '../helpers/testDb.js';

let folder;
let adminId;
let cashierRoleId;

beforeAll(() => {
  folder = createTestDb();
  adminId = loginWithPin('1234').user.id;
  cashierRoleId = listRoles().find((role) => role.is_admin === 0).id;
  createUser({ name: 'Ana', pin: '4321', roleId: cashierRoleId });
});

afterAll(() => {
  removeTestDb(folder);
});

describe('changing the PIN', () => {
  it('requires the current PIN', () => {
    expect(changePin(adminId, '0000', '2468').error).toMatch(/actual/);
    expect(changePin(9999, '1234', '2468').ok).toBe(false);
  });

  it('rejects PINs that are not 4 to 6 digits', () => {
    for (const pin of ['123', '1234567', '12a4', '']) {
      expect(changePin(adminId, '1234', pin).error).toMatch(/4 a 6/);
    }
  });

  it('rejects a PIN that is already in use', () => {
    expect(changePin(adminId, '1234', '4321').error).toMatch(/no está disponible/);
    expect(changePin(adminId, '1234', '1234').ok).toBe(false);
    expect(() => createUser({ name: 'Luis', pin: '4321', roleId: cashierRoleId })).toThrow(/disponible/);
    expect(() => createUser({ name: 'Luis', pin: '12', roleId: cashierRoleId })).toThrow(/4 a 6/);
  });

  it('replaces the factory PIN', () => {
    expect(changePin(adminId, '1234', '2468')).toEqual({ ok: true });
    expect(loginWithPin('1234').ok).toBe(false);
    expect(loginWithPin('2468').user.name).toBe('Admin');
  });

  it('locks after repeated failures even if some changes succeed', () => {
    const attempt = createLimiter(() => 0, { resetOnSuccess: false });
    const fail = () => ({ ok: false, error: 'x' });

    expect(attempt(fail).error).toBe('x');
    for (let i = 2; i < MAX_ATTEMPTS; i++) attempt(fail);
    attempt(() => ({ ok: true }));
    expect(attempt(fail).locked).toBe(true);
  });
});
