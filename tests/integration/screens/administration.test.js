// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { startBackend, stopBackend } from '../../helpers/startBackend.js';
import { user, openAppAs, goTo, findRow, fillField, lastAlert } from '../../helpers/screens.js';

beforeAll(startBackend);
afterAll(() => {
  stopBackend();
});

beforeEach(async () => {
  await openAppAs('1234');
  await goTo('Administración');
  await findRow('Admin');
});

async function addUser(name, pin, role) {
  await fillField('Nombre', name);
  await fillField('PIN (4-6 dígitos)', pin);
  if (role) await user.selectOptions(screen.getByDisplayValue('Rol...'), role);
  await user.click(screen.getByRole('button', { name: 'Agregar usuario' }));
}

describe('users', () => {
  it('adds a user that can sign in', async () => {
    await addUser('Ana', '4321', 'Cajero');
    expect((await findRow('Ana')).textContent).toContain('CajeroActivo');
    expect((await window.pos.login('4321')).user.role).toBe('Cajero');
  });

  it('does nothing while a field is missing', async () => {
    await addUser('Sin rol', '7777');
    expect((await window.pos.listUsers()).map((u) => u.name)).not.toContain('Sin rol');
  });

  it('explains why a PIN is rejected', async () => {
    await addUser('Luis', '4321', 'Cajero');
    await waitFor(() =>
      expect(lastAlert()).toBe('No se pudo crear el usuario: Ese PIN no está disponible, elige otro'));
    expect(screen.queryByText('Luis')).toBeNull();
  });

  it('disables a user and enables it again', async () => {
    await user.click(within(await findRow('Ana')).getByRole('button', { name: 'Deshabilitar' }));
    const enable = await screen.findByRole('button', { name: 'Habilitar' });
    expect((await window.pos.login('4321')).ok).toBe(false);

    await window.pos.login('1234');
    await user.click(enable);
    await waitFor(() => expect(screen.queryByText('Deshabilitado')).toBeNull());
    expect((await window.pos.login('4321')).ok).toBe(true);
  });
});

describe('roles and permissions', () => {
  it('does not offer permissions for the administrator role', () => {
    expect(screen.getByText(/Este rol es administrador/)).toBeTruthy();
  });

  it('creates a role only if it has a name', async () => {
    const before = (await window.pos.listRoles()).length;
    await user.click(screen.getByRole('button', { name: 'Crear rol' }));
    expect(await window.pos.listRoles()).toHaveLength(before);

    await fillField('Nombre del rol nuevo (ej. Repartidor)', 'Repartidor');
    await user.click(screen.getByRole('button', { name: 'Crear rol' }));
    expect(await screen.findByRole('button', { name: 'Repartidor' })).toBeTruthy();
  });

  it('saves the access level of a role on a module', async () => {
    await user.click(screen.getByRole('button', { name: 'Cajero' }));
    const level = async () => within(await findRow('Caja y Ventas')).getByRole('combobox');
    await user.selectOptions(await level(), 'editar');

    const cashier = (await window.pos.listRoles()).find((role) => role.name === 'Cajero');
    await waitFor(async () => {
      expect(await window.pos.listRolePermissions(cashier.id)).toEqual([{ module_id: 'sales', level: 'edit' }]);
    });

    // Opening the role again reads the level from the database.
    await user.click(screen.getByRole('button', { name: 'Administrador' }));
    await user.click(screen.getByRole('button', { name: 'Cajero' }));
    await waitFor(async () => expect((await level()).value).toBe('edit'));
  });
});
