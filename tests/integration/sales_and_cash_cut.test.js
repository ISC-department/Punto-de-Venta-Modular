import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getDb } from '../../electron/db.js';
import {
  saveInventoryProduct,
  listAvailableProducts,
  registerSale,
  getShiftData,
  listCashCuts,
  getTicketItems,
  closeShift,
} from '../../electron/services.js';
import { createTestDb, removeTestDb, activateModules } from '../helpers/testDb.js';

let folder;
let pen;
let notebook;

beforeAll(() => {
  folder = createTestDb();
  activateModules(['inventory', 'sales', 'cash-cut']);
});

afterAll(() => {
  removeTestDb(folder);
});

// Every test starts with two products and no sales.
beforeEach(() => {
  const db = getDb();
  db.prepare('DELETE FROM sls_sale_items').run();
  db.prepare('DELETE FROM sls_sales').run();
  db.prepare('DELETE FROM sls_cash_cuts').run();
  db.prepare('DELETE FROM inv_products').run();

  pen = saveInventoryProduct({ code: 'P1', name: 'Pluma', stock: 10, minStock: 2, price: 10 }).id;
  notebook = saveInventoryProduct({ code: 'N1', name: 'Cuaderno', stock: 5, minStock: 2, price: 25.5 }).id;
});

function stockOf(id) {
  return getDb().prepare('SELECT stock FROM inv_products WHERE id = ?').get(id).stock;
}

function countRows(table) {
  return getDb().prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
}

describe('sales: happy path', () => {
  it('registers a sale, computes the change and lowers the stock', () => {
    const result = registerSale({
      items: [
        { id: pen, quantity: 2 },
        { id: notebook, quantity: 1 },
      ],
      amountPaid: 100,
    });

    expect(result.total).toBe(45.5);
    expect(result.change).toBe(54.5);
    expect(stockOf(pen)).toBe(8);
    expect(stockOf(notebook)).toBe(4);
    expect(countRows('sls_sales')).toBe(1);
    expect(countRows('sls_sale_items')).toBe(2);
  });

  it('takes the price from the database and ignores the price sent by the client', () => {
    const result = registerSale({
      items: [{ id: pen, quantity: 1, sale_price: 0.01, price: 0.01 }],
      amountPaid: 10,
    });
    expect(result.total).toBe(10);
  });

  it('rounds money to cents (0.1 x 3 is 0.3, not 0.30000000000000004)', () => {
    const cheap = saveInventoryProduct({ code: 'C1', name: 'Dulce', stock: 9, price: 0.1 }).id;
    const result = registerSale({ items: [{ id: cheap, quantity: 3 }], amountPaid: 1 });
    expect(result.total).toBe(0.3);
    expect(result.change).toBe(0.7);
  });

  it('accepts the exact payment and leaves zero change', () => {
    const result = registerSale({ items: [{ id: pen, quantity: 1 }], amountPaid: 10 });
    expect(result.change).toBe(0);
  });

  it('only lists products that still have stock', () => {
    registerSale({ items: [{ id: notebook, quantity: 5 }], amountPaid: 200 });
    const names = listAvailableProducts().map((p) => p.name);
    expect(names).toContain('Pluma');
    expect(names).not.toContain('Cuaderno');
  });
});

describe('sales: invalid input and rollback', () => {
  it('rejects an empty cart', () => {
    expect(() => registerSale({ items: [], amountPaid: 10 })).toThrow(/vacío/i);
    expect(() => registerSale({ amountPaid: 10 })).toThrow(/vacío/i);
  });

  it('rejects a cart with too many lines', () => {
    const items = [];
    for (let i = 0; i < 201; i++) {
      items.push({ id: pen, quantity: 1 });
    }
    expect(() => registerSale({ items: items, amountPaid: 1000 })).toThrow(/demasiados/i);
  });

  it('rejects a payment that is not a number', () => {
    expect(() => registerSale({ items: [{ id: pen, quantity: 1 }], amountPaid: 'abc' })).toThrow(/monto/i);
  });

  it('rejects a payment smaller than the total and saves nothing', () => {
    expect(() => registerSale({ items: [{ id: pen, quantity: 2 }], amountPaid: 5 })).toThrow(/menor/i);
    expect(countRows('sls_sales')).toBe(0);
    expect(stockOf(pen)).toBe(10);
  });

  const badQuantities = [0, -1, 1.5, 'x'];
  for (let i = 0; i < badQuantities.length; i++) {
    const quantity = badQuantities[i];
    it('rejects the quantity ' + String(quantity), () => {
      expect(() => registerSale({ items: [{ id: pen, quantity: quantity }], amountPaid: 100 })).toThrow(/inválida/i);
    });
  }

  it('rejects a product that does not exist', () => {
    expect(() => registerSale({ items: [{ id: 99999, quantity: 1 }], amountPaid: 100 })).toThrow(/no encontrado/i);
  });

  it('rolls everything back when the stock is not enough', () => {
    // The pen is fine, but there are only 5 notebooks, so the whole sale must fail.
    expect(() =>
      registerSale({
        items: [
          { id: pen, quantity: 3 },
          { id: notebook, quantity: 6 },
        ],
        amountPaid: 1000,
      })
    ).toThrow(/stock insuficiente/i);

    expect(stockOf(pen)).toBe(10);
    expect(stockOf(notebook)).toBe(5);
    expect(countRows('sls_sales')).toBe(0);
    expect(countRows('sls_sale_items')).toBe(0);
  });

  it('never leaves the stock negative when the same product appears twice', () => {
    expect(() =>
      registerSale({
        items: [
          { id: notebook, quantity: 3 },
          { id: notebook, quantity: 3 },
        ],
        amountPaid: 1000,
      })
    ).toThrow(/stock insuficiente/i);
    expect(stockOf(notebook)).toBe(5);
  });
});

describe('cash cut', () => {
  it('shows the open shift: tickets and the product totals', () => {
    registerSale({ items: [{ id: pen, quantity: 2 }], amountPaid: 20 });
    registerSale({ items: [{ id: pen, quantity: 1 }, { id: notebook, quantity: 1 }], amountPaid: 50 });

    const shift = getShiftData();
    expect(shift.tickets.length).toBe(2);

    const pens = shift.totals.find((a) => a.product_name === 'Pluma');
    expect(pens.total_quantity).toBe(3);
    expect(pens.total_amount).toBe(30);
  });

  it('closes the shift: saves the cut, marks the sales and keeps them in the database', () => {
    registerSale({ items: [{ id: pen, quantity: 2 }], amountPaid: 20 });
    registerSale({ items: [{ id: notebook, quantity: 2 }], amountPaid: 100 });

    const cut = closeShift();
    expect(cut.totalTickets).toBe(2);
    expect(cut.totalIncome).toBe(71);

    // The sales are NOT deleted: they stay as financial records.
    expect(countRows('sls_sales')).toBe(2);
    expect(getShiftData().tickets.length).toBe(0);

    const history = listCashCuts();
    expect(history.length).toBe(1);
    expect(history[0].total_tickets).toBe(2);
    expect(history[0].total_income).toBe(71);
    expect(JSON.parse(history[0].product_summary).length).toBe(2);
  });

  it('starts a new shift after the cut', () => {
    registerSale({ items: [{ id: pen, quantity: 1 }], amountPaid: 10 });
    closeShift();
    registerSale({ items: [{ id: pen, quantity: 1 }], amountPaid: 10 });

    expect(getShiftData().tickets.length).toBe(1);
    const second = closeShift();
    expect(second.totalTickets).toBe(1);
    expect(listCashCuts().length).toBe(2);
  });

  it('refuses to cut when there are no sales', () => {
    expect(() => closeShift()).toThrow(/no hay ventas/i);
    expect(listCashCuts().length).toBe(0);
  });

  it('returns the detail lines of one ticket', () => {
    const sale = registerSale({ items: [{ id: pen, quantity: 2 }, { id: notebook, quantity: 1 }], amountPaid: 100 });
    const lines = getTicketItems(sale.saleId);
    expect(lines.length).toBe(2);
    expect(lines[0].sale_id).toBe(sale.saleId);
  });

  it('rejects an invalid ticket id', () => {
    expect(() => getTicketItems('abc')).toThrow(/id/i);
    expect(() => getTicketItems(0)).toThrow(/id/i);
  });
});