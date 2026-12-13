import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getDb } from '../../electron/db.js';
import {
  listInventory,
  saveInventoryProduct,
  deleteInventoryProduct,
  searchPrices,
  listPriceProducts,
  savePriceProduct,
  deletePriceProduct,
} from '../../electron/services.js';
import { createTestDb, removeTestDb, activateModules, sampleProduct } from '../helpers/testDb.js';

let folder;

beforeAll(() => {
  folder = createTestDb();
  activateModules(['inventory', 'price-checker']);
});

afterAll(() => {
  removeTestDb(folder);
});

beforeEach(() => {
  getDb().prepare('DELETE FROM inv_products').run();
  getDb().prepare('DELETE FROM pc_products').run();
});

describe('inventory: create, list, update, delete', () => {
  it('saves a valid product and lists it', () => {
    const result = saveInventoryProduct(sampleProduct());
    expect(result.id).toBeGreaterThan(0);

    const rows = listInventory();
    expect(rows.length).toBe(1);
    expect(rows[0].name).toBe('Cuaderno');
    expect(rows[0].sale_price).toBe(25.5);
    expect(rows[0].stock).toBe(10);
  });

  it('trims spaces and uses defaults for stock and minimum', () => {
    saveInventoryProduct({ code: '  A1  ', name: '  Lapiz  ', price: '3.5' });
    const row = listInventory()[0];
    expect(row.barcode).toBe('A1');
    expect(row.name).toBe('Lapiz');
    expect(row.stock).toBe(0);
    expect(row.min_stock).toBe(5);
  });

  it('updates an existing product', () => {
    const created = saveInventoryProduct(sampleProduct());
    const result = saveInventoryProduct(sampleProduct({ id: created.id, price: 30, stock: 4 }));
    expect(result.changes).toBe(1);

    const row = listInventory()[0];
    expect(row.sale_price).toBe(30);
    expect(row.stock).toBe(4);
  });

  it('deletes a product', () => {
    const created = saveInventoryProduct(sampleProduct());
    const result = deleteInventoryProduct(created.id);
    expect(result.changes).toBe(1);
    expect(listInventory().length).toBe(0);
  });
});

describe('inventory: invalid input is rejected', () => {
  const badPrices = [0, -5, '', 'abc', undefined];
  for (let i = 0; i < badPrices.length; i++) {
    const price = badPrices[i];
    it('rejects the price ' + String(price), () => {
      expect(() => saveInventoryProduct(sampleProduct({ price: price }))).toThrow(/precio/i);
      expect(listInventory().length).toBe(0);
    });
  }

  it('rejects an empty code', () => {
    expect(() => saveInventoryProduct(sampleProduct({ code: '   ' }))).toThrow(/código/i);
  });

  it('rejects an empty name', () => {
    expect(() => saveInventoryProduct(sampleProduct({ name: '' }))).toThrow(/nombre/i);
  });

  it('rejects a name that is too long', () => {
    expect(() => saveInventoryProduct(sampleProduct({ name: 'x'.repeat(101) }))).toThrow(/nombre/i);
  });

  it('rejects negative stock', () => {
    expect(() => saveInventoryProduct(sampleProduct({ stock: -1 }))).toThrow(/negativos/i);
  });

  it('rejects a duplicated barcode', () => {
    saveInventoryProduct(sampleProduct());
    expect(() => saveInventoryProduct(sampleProduct({ name: 'Otro' }))).toThrow();
    expect(listInventory().length).toBe(1);
  });

  it('rejects an invalid id when deleting or updating', () => {
    expect(() => deleteInventoryProduct('abc')).toThrow(/id/i);
    expect(() => deleteInventoryProduct(-1)).toThrow(/id/i);
    expect(() => saveInventoryProduct(sampleProduct({ id: -4 }))).toThrow(/id/i);
  });
});

describe('inventory: SQL injection', () => {
  it('stores a malicious name as plain text and keeps the table', () => {
    const evil = "x'); DROP TABLE inv_products; --";
    saveInventoryProduct(sampleProduct({ name: evil }));

    const rows = listInventory();
    expect(rows.length).toBe(1);
    expect(rows[0].name).toBe(evil);
  });

  it('does not treat a LIKE search text as SQL', () => {
    saveInventoryProduct(sampleProduct());
    const rows = searchPrices("' OR 1=1 --");
    expect(rows.length).toBe(0);
  });
});

describe('price checker', () => {
  it('saves, lists, updates and deletes a checker product', () => {
    const created = savePriceProduct({ code: 'C1', name: 'Refresco', price: 18.5 });
    expect(created.id).toBeGreaterThan(0);
    expect(listPriceProducts().length).toBe(1);

    const updated = savePriceProduct({ id: created.id, code: 'C1', name: 'Refresco', price: 20 });
    expect(updated.changes).toBe(1);
    expect(listPriceProducts()[0].price).toBe(20);

    const removed = deletePriceProduct(created.id);
    expect(removed.changes).toBe(1);
    expect(listPriceProducts().length).toBe(0);
  });

  it('accepts a product without a code', () => {
    savePriceProduct({ name: 'Sin codigo', price: 5 });
    expect(listPriceProducts()[0].code).toBeNull();
  });

  it('rejects bad prices and names', () => {
    expect(() => savePriceProduct({ name: 'A', price: 0 })).toThrow(/precio/i);
    expect(() => savePriceProduct({ name: 'A', price: -1 })).toThrow(/precio/i);
    expect(() => savePriceProduct({ name: '', price: 3 })).toThrow(/nombre/i);
    expect(() => savePriceProduct({ name: 'A', code: 'x'.repeat(51), price: 3 })).toThrow(/código/i);
    expect(() => savePriceProduct({ id: -1, name: 'A', price: 3 })).toThrow(/id/i);
    expect(() => deletePriceProduct('x')).toThrow(/id/i);
  });

  it('searches in the checker table and in the warehouse table', () => {
    savePriceProduct({ code: 'C1', name: 'Agua natural', price: 15 });
    saveInventoryProduct(sampleProduct({ name: 'Agua mineral', code: 'W1' }));
    saveInventoryProduct(sampleProduct({ name: 'Cuaderno', code: 'W2' }));

    const rows = searchPrices('agua');
    const names = rows.map((r) => r.name);
    expect(names).toContain('Agua natural');
    expect(names).toContain('Agua mineral');
    expect(names).not.toContain('Cuaderno');
  });

  it('returns everything when the search text is empty', () => {
    savePriceProduct({ code: 'C1', name: 'Uno', price: 1 });
    saveInventoryProduct(sampleProduct());
    expect(searchPrices('').length).toBe(2);
    expect(searchPrices().length).toBe(2);
  });
});