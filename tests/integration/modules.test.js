import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  activarModulo,
  desactivarModulo,
  listarModulosActivos,
  obtenerDb,
} from '../../electron/db.js';
import { listarModulosDisponibles, obtenerManifiesto } from '../../electron/moduleLoader.js';
import { createTestDb, removeTestDb } from '../helpers/testDb.js';

let folder;

beforeAll(() => {
  folder = createTestDb();
});

afterAll(() => {
  removeTestDb(folder);
});

function tableExists(name) {
  const row = obtenerDb()
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name);
  return row !== undefined;
}

describe('module catalog', () => {
  it('lists the real modules and hides the template folder', () => {
    const ids = listarModulosDisponibles().map((m) => m.id);
    expect(ids).toContain('Almacen');
    expect(ids).toContain('Ventas');
    expect(ids).toContain('CorteCaja');
    expect(ids).toContain('checador-precios');
    expect(ids).not.toContain('_plantilla');
  });

  it('reads the manifest and the schema of a module', () => {
    const manifest = obtenerManifiesto('Almacen');
    expect(manifest.nombre).toBeTruthy();
    expect(manifest.schemaSql).toContain('alm_productos');
  });

  it('returns null for a module that does not exist', () => {
    expect(obtenerManifiesto('no-existe')).toBeNull();
  });
});

describe('activate and deactivate', () => {
  it('creates the module tables the first time it is activated', () => {
    expect(tableExists('alm_productos')).toBe(false);
    const result = activarModulo('Almacen');
    expect(result.ok).toBe(true);
    expect(tableExists('alm_productos')).toBe(true);
    expect(listarModulosActivos()).toContain('Almacen');
  });

  it('is idempotent: activating twice does nothing the second time', () => {
    const result = activarModulo('Almacen');
    expect(result.ok).toBe(true);
    expect(result.yaEstaba).toBe(true);
  });

  it('refuses a module that does not exist', () => {
    const result = activarModulo('no-existe');
    expect(result.ok).toBe(false);
  });

  it('deactivating hides the module but keeps its data', () => {
    obtenerDb()
      .prepare("INSERT INTO alm_productos (codigo_barras, nombre) VALUES ('X', 'Dato')")
      .run();
    desactivarModulo('Almacen');
    expect(listarModulosActivos()).not.toContain('Almacen');

    activarModulo('Almacen');
    const rows = obtenerDb().prepare('SELECT * FROM alm_productos').all();
    expect(rows.length).toBe(1);
  });
});