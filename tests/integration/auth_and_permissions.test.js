import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  iniciarSesionPorPin,
  crearUsuario,
  cambiarActivoUsuario,
  listarUsuarios,
  listarRoles,
  crearRol,
  asignarPermiso,
  listarPermisosDeRol,
  nivelDeAcceso,
  mapaDeAccesos,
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
    const result = iniciarSesionPorPin('1234');
    expect(result.ok).toBe(true);
    expect(result.usuario.nombre).toBe('Admin');
    expect(result.usuario.es_admin).toBe(1);
  });

  it('never returns the PIN hash or salt', () => {
    const result = iniciarSesionPorPin('1234');
    expect(result.usuario.pin_hash).toBeUndefined();
    expect(result.usuario.pin_sal).toBeUndefined();
  });

  it('rejects a wrong PIN', () => {
    expect(iniciarSesionPorPin('0000').ok).toBe(false);
  });

  it('rejects an empty PIN', () => {
    expect(iniciarSesionPorPin('').ok).toBe(false);
  });
});

describe('users and roles', () => {
  it('creates a cashier that can log in with its own PIN', () => {
    const roles = listarRoles();
    let cashierRole = null;
    for (let i = 0; i < roles.length; i++) {
      if (roles[i].nombre === 'Cajero') cashierRole = roles[i];
    }
    expect(cashierRole).not.toBeNull();

    crearUsuario({ nombre: 'Ana', pin: '4321', idRol: cashierRole.id });
    const result = iniciarSesionPorPin('4321');
    expect(result.ok).toBe(true);
    expect(result.usuario.rol).toBe('Cajero');
    expect(result.usuario.es_admin).toBe(0);
  });

  it('does not let a disabled user in, and lets them back when re-enabled', () => {
    const users = listarUsuarios();
    let ana = null;
    for (let i = 0; i < users.length; i++) {
      if (users[i].nombre === 'Ana') ana = users[i];
    }

    cambiarActivoUsuario(ana.id, false);
    expect(iniciarSesionPorPin('4321').ok).toBe(false);

    cambiarActivoUsuario(ana.id, true);
    expect(iniciarSesionPorPin('4321').ok).toBe(true);
  });

  it('creates a new role', () => {
    const result = crearRol('Supervisor');
    expect(result).toBeTruthy();
    const names = listarRoles().map((r) => r.nombre);
    expect(names).toContain('Supervisor');
  });
});

describe('permissions per module', () => {
  it('gives the admin "editar" on every module without a permission row', () => {
    const admin = iniciarSesionPorPin('1234').usuario;
    expect(nivelDeAcceso(admin.id_rol, 'Almacen')).toBe('editar');
    expect(nivelDeAcceso(admin.id_rol, 'Ventas')).toBe('editar');
  });

  it('gives a new cashier "ninguno" until someone grants access', () => {
    const cashier = iniciarSesionPorPin('4321').usuario;
    expect(nivelDeAcceso(cashier.id_rol, 'Ventas')).toBe('ninguno');
  });

  it('applies the level that the admin grants', () => {
    const cashier = iniciarSesionPorPin('4321').usuario;
    asignarPermiso(cashier.id_rol, 'Ventas', 'editar');
    asignarPermiso(cashier.id_rol, 'Almacen', 'ver');

    expect(nivelDeAcceso(cashier.id_rol, 'Ventas')).toBe('editar');
    expect(nivelDeAcceso(cashier.id_rol, 'Almacen')).toBe('ver');
    expect(nivelDeAcceso(cashier.id_rol, 'CorteCaja')).toBe('ninguno');
  });

  it('can lower a level that was granted before', () => {
    const cashier = iniciarSesionPorPin('4321').usuario;
    asignarPermiso(cashier.id_rol, 'Ventas', 'ver');
    expect(nivelDeAcceso(cashier.id_rol, 'Ventas')).toBe('ver');
  });

  it('builds the access map for the sidebar in one call', () => {
    const cashier = iniciarSesionPorPin('4321').usuario;
    const map = mapaDeAccesos(cashier.id_rol, ['Ventas', 'Almacen', 'CorteCaja']);
    expect(map).toEqual({ Ventas: 'ver', Almacen: 'ver', CorteCaja: 'ninguno' });
  });

  it('lists the permissions of a role', () => {
    const cashier = iniciarSesionPorPin('4321').usuario;
    const rows = listarPermisosDeRol(cashier.id_rol);
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });
});