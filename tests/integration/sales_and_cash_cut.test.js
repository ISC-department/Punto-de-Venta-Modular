import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { obtenerDb } from '../../electron/db.js';
import {
  almacenGuardar,
  ventasProductosDisponibles,
  ventasRegistrar,
  corteDatosDelTurno,
  corteHistorial,
  corteDetalleTicket,
  corteRealizar,
} from '../../electron/servicios.js';
import { createTestDb, removeTestDb, activateModules } from '../helpers/testDb.js';

let folder;
let pen;
let notebook;

beforeAll(() => {
  folder = createTestDb();
  activateModules(['Almacen', 'Ventas', 'CorteCaja']);
});

afterAll(() => {
  removeTestDb(folder);
});

// Every test starts with two products and no sales.
beforeEach(() => {
  const db = obtenerDb();
  db.prepare('DELETE FROM vta_detalle_ventas').run();
  db.prepare('DELETE FROM vta_ventas').run();
  db.prepare('DELETE FROM vta_cortes').run();
  db.prepare('DELETE FROM alm_productos').run();

  pen = almacenGuardar({ codigo: 'P1', nombre: 'Pluma', stock: 10, minimo: 2, precio: 10 }).id;
  notebook = almacenGuardar({ codigo: 'N1', nombre: 'Cuaderno', stock: 5, minimo: 2, precio: 25.5 }).id;
});

function stockOf(id) {
  return obtenerDb().prepare('SELECT stock_actual FROM alm_productos WHERE id = ?').get(id).stock_actual;
}

function countRows(table) {
  return obtenerDb().prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
}

describe('sales: happy path', () => {
  it('registers a sale, computes the change and lowers the stock', () => {
    const result = ventasRegistrar({
      items: [
        { id: pen, cantidad: 2 },
        { id: notebook, cantidad: 1 },
      ],
      pagoCon: 100,
    });

    expect(result.total).toBe(45.5);
    expect(result.cambio).toBe(54.5);
    expect(stockOf(pen)).toBe(8);
    expect(stockOf(notebook)).toBe(4);
    expect(countRows('vta_ventas')).toBe(1);
    expect(countRows('vta_detalle_ventas')).toBe(2);
  });

  it('takes the price from the database and ignores the price sent by the client', () => {
    const result = ventasRegistrar({
      items: [{ id: pen, cantidad: 1, precio_venta: 0.01, precio: 0.01 }],
      pagoCon: 10,
    });
    expect(result.total).toBe(10);
  });

  it('rounds money to cents (0.1 x 3 is 0.3, not 0.30000000000000004)', () => {
    const cheap = almacenGuardar({ codigo: 'C1', nombre: 'Dulce', stock: 9, precio: 0.1 }).id;
    const result = ventasRegistrar({ items: [{ id: cheap, cantidad: 3 }], pagoCon: 1 });
    expect(result.total).toBe(0.3);
    expect(result.cambio).toBe(0.7);
  });

  it('accepts the exact payment and leaves zero change', () => {
    const result = ventasRegistrar({ items: [{ id: pen, cantidad: 1 }], pagoCon: 10 });
    expect(result.cambio).toBe(0);
  });

  it('only lists products that still have stock', () => {
    ventasRegistrar({ items: [{ id: notebook, cantidad: 5 }], pagoCon: 200 });
    const names = ventasProductosDisponibles().map((p) => p.nombre);
    expect(names).toContain('Pluma');
    expect(names).not.toContain('Cuaderno');
  });
});

describe('sales: invalid input and rollback', () => {
  it('rejects an empty cart', () => {
    expect(() => ventasRegistrar({ items: [], pagoCon: 10 })).toThrow(/vacio/i);
    expect(() => ventasRegistrar({ pagoCon: 10 })).toThrow(/vacio/i);
  });

  it('rejects a cart with too many lines', () => {
    const items = [];
    for (let i = 0; i < 201; i++) {
      items.push({ id: pen, cantidad: 1 });
    }
    expect(() => ventasRegistrar({ items: items, pagoCon: 1000 })).toThrow(/demasiados/i);
  });

  it('rejects a payment that is not a number', () => {
    expect(() => ventasRegistrar({ items: [{ id: pen, cantidad: 1 }], pagoCon: 'abc' })).toThrow(/monto/i);
  });

  it('rejects a payment smaller than the total and saves nothing', () => {
    expect(() => ventasRegistrar({ items: [{ id: pen, cantidad: 2 }], pagoCon: 5 })).toThrow(/menor/i);
    expect(countRows('vta_ventas')).toBe(0);
    expect(stockOf(pen)).toBe(10);
  });

  const badQuantities = [0, -1, 1.5, 'x'];
  for (let i = 0; i < badQuantities.length; i++) {
    const quantity = badQuantities[i];
    it('rejects the quantity ' + String(quantity), () => {
      expect(() => ventasRegistrar({ items: [{ id: pen, cantidad: quantity }], pagoCon: 100 })).toThrow(/invalida/i);
    });
  }

  it('rejects a product that does not exist', () => {
    expect(() => ventasRegistrar({ items: [{ id: 99999, cantidad: 1 }], pagoCon: 100 })).toThrow(/no encontrado/i);
  });

  it('rolls everything back when the stock is not enough', () => {
    // The pen is fine, but there are only 5 notebooks, so the whole sale must fail.
    expect(() =>
      ventasRegistrar({
        items: [
          { id: pen, cantidad: 3 },
          { id: notebook, cantidad: 6 },
        ],
        pagoCon: 1000,
      })
    ).toThrow(/stock insuficiente/i);

    expect(stockOf(pen)).toBe(10);
    expect(stockOf(notebook)).toBe(5);
    expect(countRows('vta_ventas')).toBe(0);
    expect(countRows('vta_detalle_ventas')).toBe(0);
  });

  it('never leaves the stock negative when the same product appears twice', () => {
    expect(() =>
      ventasRegistrar({
        items: [
          { id: notebook, cantidad: 3 },
          { id: notebook, cantidad: 3 },
        ],
        pagoCon: 1000,
      })
    ).toThrow(/stock insuficiente/i);
    expect(stockOf(notebook)).toBe(5);
  });
});

describe('cash cut', () => {
  it('shows the open shift: tickets and the product totals', () => {
    ventasRegistrar({ items: [{ id: pen, cantidad: 2 }], pagoCon: 20 });
    ventasRegistrar({ items: [{ id: pen, cantidad: 1 }, { id: notebook, cantidad: 1 }], pagoCon: 50 });

    const shift = corteDatosDelTurno();
    expect(shift.tickets.length).toBe(2);

    const pens = shift.acumulados.find((a) => a.nombre_producto === 'Pluma');
    expect(pens.total_vendidos).toBe(3);
    expect(pens.total_generado).toBe(30);
  });

  it('closes the shift: saves the cut, marks the sales and keeps them in the database', () => {
    ventasRegistrar({ items: [{ id: pen, cantidad: 2 }], pagoCon: 20 });
    ventasRegistrar({ items: [{ id: notebook, cantidad: 2 }], pagoCon: 100 });

    const cut = corteRealizar();
    expect(cut.totalTickets).toBe(2);
    expect(cut.ingresoTotal).toBe(71);

    // The sales are NOT deleted: they stay as financial records.
    expect(countRows('vta_ventas')).toBe(2);
    expect(corteDatosDelTurno().tickets.length).toBe(0);

    const history = corteHistorial();
    expect(history.length).toBe(1);
    expect(history[0].total_tickets).toBe(2);
    expect(history[0].ingreso_total).toBe(71);
    expect(JSON.parse(history[0].detalle_productos).length).toBe(2);
  });

  it('starts a new shift after the cut', () => {
    ventasRegistrar({ items: [{ id: pen, cantidad: 1 }], pagoCon: 10 });
    corteRealizar();
    ventasRegistrar({ items: [{ id: pen, cantidad: 1 }], pagoCon: 10 });

    expect(corteDatosDelTurno().tickets.length).toBe(1);
    const second = corteRealizar();
    expect(second.totalTickets).toBe(1);
    expect(corteHistorial().length).toBe(2);
  });

  it('refuses to cut when there are no sales', () => {
    expect(() => corteRealizar()).toThrow(/no hay ventas/i);
    expect(corteHistorial().length).toBe(0);
  });

  it('returns the detail lines of one ticket', () => {
    const sale = ventasRegistrar({ items: [{ id: pen, cantidad: 2 }, { id: notebook, cantidad: 1 }], pagoCon: 100 });
    const lines = corteDetalleTicket(sale.ventaId);
    expect(lines.length).toBe(2);
    expect(lines[0].venta_id).toBe(sale.ventaId);
  });

  it('rejects an invalid ticket id', () => {
    expect(() => corteDetalleTicket('abc')).toThrow(/id/i);
    expect(() => corteDetalleTicket(0)).toThrow(/id/i);
  });
});