import { describe, it, expect } from 'vitest';
import { createGuards } from '../../electron/guards.js';

const admin = { role_id: 1, is_admin: 1 };
const cashier = { role_id: 2, is_admin: 0 };

// Builds the guards for one signed-in user with a fixed permission table.
function guardsFor(user, levels = {}) {
  return createGuards(() => user, (_role, moduleId) => levels[moduleId] || 'none');
}

describe('session and permission guards', () => {
  it('rejects everything without a session', () => {
    const guards = guardsFor(null);
    expect(() => guards.requireSession()).toThrow(/iniciar sesión/);
    expect(() => guards.requireAdmin()).toThrow(/No autorizado/);
    expect(() => guards.requireAccess('inventory', 'view')).toThrow(/iniciar sesión/);
    expect(() => guards.requirePriceChecker('view')).toThrow(/iniciar sesión/);
  });

  it('only lets the admin do admin operations', () => {
    expect(() => guardsFor(admin).requireAdmin()).not.toThrow();
    expect(() => guardsFor(cashier).requireAdmin()).toThrow(/No autorizado/);
    expect(guardsFor(cashier).requireSession()).toBe(cashier);
  });

  it('allows reading but not editing with the "view" level', () => {
    const guards = guardsFor(cashier, { inventory: 'view' });
    expect(() => guards.requireAccess('inventory', 'view')).not.toThrow();
    expect(() => guards.requireAccess('inventory', 'edit')).toThrow(/permiso/);
    expect(() => guards.requireAccess('sales', 'view')).toThrow(/permiso/);
  });

  it('accepts the price checker from its own module or from Inventory', () => {
    expect(() => guardsFor(cashier, { inventory: 'edit' }).requirePriceChecker('edit')).not.toThrow();
    expect(() => guardsFor(cashier, { 'price-checker': 'view' }).requirePriceChecker('view')).not.toThrow();
    expect(() => guardsFor(cashier).requirePriceChecker('view')).toThrow(/permiso/);
  });
});
