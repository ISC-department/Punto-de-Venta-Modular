import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { obtenerDb } from '../../electron/db.js';
import {
  almacenListar,
  almacenGuardar,
  almacenEliminar,
  checadorBuscar,
  checadorListarTodos,
  checadorGuardar,
  checadorEliminar,
} from '../../electron/servicios.js';
import { createTestDb, removeTestDb, activateModules, sampleProduct } from '../helpers/testDb.js';

let folder;

beforeAll(() => {
  folder = createTestDb();
  activateModules(['Almacen', 'checador-precios']);
});

afterAll(() => {
  removeTestDb(folder);
});

beforeEach(() => {
  obtenerDb().prepare('DELETE FROM alm_productos').run();
  obtenerDb().prepare('DELETE FROM chp_productos').run();
});

describe('almacen: create, list, update, delete', () => {
  it('saves a valid product and lists it', () => {
    const result = almacenGuardar(sampleProduct());
    expect(result.id).toBeGreaterThan(0);

    const rows = almacenListar();
    expect(rows.length).toBe(1);
    expect(rows[0].nombre).toBe('Cuaderno');
    expect(rows[0].precio_venta).toBe(25.5);
    expect(rows[0].stock_actual).toBe(10);
  });

  it('trims spaces and uses defaults for stock and minimum', () => {
    almacenGuardar({ codigo: '  A1  ', nombre: '  Lapiz  ', precio: '3.5' });
    const row = almacenListar()[0];
    expect(row.codigo_barras).toBe('A1');
    expect(row.nombre).toBe('Lapiz');
    expect(row.stock_actual).toBe(0);
    expect(row.stock_minimo).toBe(5);
  });

  it('updates an existing product', () => {
    const created = almacenGuardar(sampleProduct());
    const result = almacenGuardar(sampleProduct({ id: created.id, precio: 30, stock: 4 }));
    expect(result.changes).toBe(1);

    const row = almacenListar()[0];
    expect(row.precio_venta).toBe(30);
    expect(row.stock_actual).toBe(4);
  });

  it('deletes a product', () => {
    const created = almacenGuardar(sampleProduct());
    const result = almacenEliminar(created.id);
    expect(result.changes).toBe(1);
    expect(almacenListar().length).toBe(0);
  });
});

describe('almacen: invalid input is rejected', () => {
  const badPrices = [0, -5, '', 'abc', undefined];
  for (let i = 0; i < badPrices.length; i++) {
    const price = badPrices[i];
    it('rejects the price ' + String(price), () => {
      expect(() => almacenGuardar(sampleProduct({ precio: price }))).toThrow(/precio/i);
      expect(almacenListar().length).toBe(0);
    });
  }

  it('rejects an empty code', () => {
    expect(() => almacenGuardar(sampleProduct({ codigo: '   ' }))).toThrow(/codigo/i);
  });

  it('rejects an empty name', () => {
    expect(() => almacenGuardar(sampleProduct({ nombre: '' }))).toThrow(/nombre/i);
  });

  it('rejects a name that is too long', () => {
    expect(() => almacenGuardar(sampleProduct({ nombre: 'x'.repeat(101) }))).toThrow(/nombre/i);
  });

  it('rejects negative stock', () => {
    expect(() => almacenGuardar(sampleProduct({ stock: -1 }))).toThrow(/negativos/i);
  });

  it('rejects a duplicated barcode', () => {
    almacenGuardar(sampleProduct());
    expect(() => almacenGuardar(sampleProduct({ nombre: 'Otro' }))).toThrow();
    expect(almacenListar().length).toBe(1);
  });

  it('rejects an invalid id when deleting or updating', () => {
    expect(() => almacenEliminar('abc')).toThrow(/id/i);
    expect(() => almacenEliminar(-1)).toThrow(/id/i);
    expect(() => almacenGuardar(sampleProduct({ id: -4 }))).toThrow(/id/i);
  });
});

describe('almacen: SQL injection', () => {
  it('stores a malicious name as plain text and keeps the table', () => {
    const evil = "x'); DROP TABLE alm_productos; --";
    almacenGuardar(sampleProduct({ nombre: evil }));

    const rows = almacenListar();
    expect(rows.length).toBe(1);
    expect(rows[0].nombre).toBe(evil);
  });

  it('does not treat a LIKE search text as SQL', () => {
    almacenGuardar(sampleProduct());
    const rows = checadorBuscar("' OR 1=1 --");
    expect(rows.length).toBe(0);
  });
});

describe('checador de precios', () => {
  it('saves, lists, updates and deletes a checker product', () => {
    const created = checadorGuardar({ codigo: 'C1', nombre: 'Refresco', precio: 18.5 });
    expect(created.id).toBeGreaterThan(0);
    expect(checadorListarTodos().length).toBe(1);

    const updated = checadorGuardar({ id: created.id, codigo: 'C1', nombre: 'Refresco', precio: 20 });
    expect(updated.changes).toBe(1);
    expect(checadorListarTodos()[0].precio).toBe(20);

    const removed = checadorEliminar(created.id);
    expect(removed.changes).toBe(1);
    expect(checadorListarTodos().length).toBe(0);
  });

  it('accepts a product without a code', () => {
    checadorGuardar({ nombre: 'Sin codigo', precio: 5 });
    expect(checadorListarTodos()[0].codigo).toBeNull();
  });

  it('rejects bad prices and names', () => {
    expect(() => checadorGuardar({ nombre: 'A', precio: 0 })).toThrow(/precio/i);
    expect(() => checadorGuardar({ nombre: 'A', precio: -1 })).toThrow(/precio/i);
    expect(() => checadorGuardar({ nombre: '', precio: 3 })).toThrow(/nombre/i);
    expect(() => checadorGuardar({ nombre: 'A', codigo: 'x'.repeat(51), precio: 3 })).toThrow(/codigo/i);
    expect(() => checadorGuardar({ id: -1, nombre: 'A', precio: 3 })).toThrow(/id/i);
    expect(() => checadorEliminar('x')).toThrow(/id/i);
  });

  it('searches in the checker table and in the warehouse table', () => {
    checadorGuardar({ codigo: 'C1', nombre: 'Agua natural', precio: 15 });
    almacenGuardar(sampleProduct({ nombre: 'Agua mineral', codigo: 'W1' }));
    almacenGuardar(sampleProduct({ nombre: 'Cuaderno', codigo: 'W2' }));

    const rows = checadorBuscar('agua');
    const names = rows.map((r) => r.nombre);
    expect(names).toContain('Agua natural');
    expect(names).toContain('Agua mineral');
    expect(names).not.toContain('Cuaderno');
  });

  it('returns everything when the search text is empty', () => {
    checadorGuardar({ codigo: 'C1', nombre: 'Uno', precio: 1 });
    almacenGuardar(sampleProduct());
    expect(checadorBuscar('').length).toBe(2);
    expect(checadorBuscar().length).toBe(2);
  });
});