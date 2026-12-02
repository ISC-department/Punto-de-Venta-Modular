import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { obtenerDb } from '../../electron/db.js';
import {
  almacenGuardar,
  ventasRegistrar,
  corteDatosDelTurno,
  corteRealizar,
  corteHistorial,
} from '../../electron/servicios.js';
import { createTestDb, removeTestDb, activateModules } from '../helpers/testDb.js';

let folder;

// Simulates a database created by an old version of the app:
// the sales table has no "id_corte" and the cuts table has no "detalle_productos".
beforeAll(() => {
  folder = createTestDb();
  activateModules(['Almacen', 'Ventas', 'CorteCaja']);
  obtenerDb().exec('ALTER TABLE vta_ventas DROP COLUMN id_corte');
  obtenerDb().exec('ALTER TABLE vta_cortes DROP COLUMN detalle_productos');
});

afterAll(() => {
  removeTestDb(folder);
});

describe('upgrade of an old database', () => {
  it('adds the missing columns by itself and keeps working', () => {
    const id = almacenGuardar({ codigo: 'L1', nombre: 'Viejo', stock: 5, precio: 10 }).id;

    // The first call that touches the sales tables upgrades the schema.
    ventasRegistrar({ items: [{ id: id, cantidad: 2 }], pagoCon: 20 });
    expect(corteDatosDelTurno().tickets.length).toBe(1);

    const cut = corteRealizar();
    expect(cut.ingresoTotal).toBe(20);
    expect(corteHistorial()[0].detalle_productos).toContain('Viejo');
  });

  it('does nothing when the sales modules were never activated', () => {
    // A fresh database with no module tables: the history query must fail with a clear SQLite error
    // instead of corrupting anything.
    const db = obtenerDb();
    db.exec('DROP TABLE vta_detalle_ventas');
    db.exec('DROP TABLE vta_ventas');
    expect(() => corteDatosDelTurno()).toThrow(/vta_ventas/);
  });
});