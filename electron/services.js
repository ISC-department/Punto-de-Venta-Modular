// Business services: SQL queries and validation live here.
// The UI requests named operations instead of sending SQL.
// Error messages are shown on screen, so they are written in Spanish.
import { getDb, listActiveModules } from './db.js';

// ---------- Utilities ----------

function isValidText(value, maxLength) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

// ---------- Inventory ----------

export function listInventory() {
  return getDb().prepare('SELECT * FROM inv_products ORDER BY name ASC').all();
}

export function saveInventoryProduct(data) {
  const db = getDb();
  const code = String(data.code || '').trim();
  const name = String(data.name || '').trim();
  let stock = parseInt(data.stock, 10);
  let minStock = parseInt(data.minStock, 10);
  const price = parseFloat(data.price);

  if (!isValidText(code, 50)) throw new Error('Código inválido');
  if (!isValidText(name, 100)) throw new Error('Nombre inválido');
  if (isNaN(stock)) stock = 0;
  if (isNaN(minStock)) minStock = 5;
  if (stock < 0 || minStock < 0) throw new Error('Stock y mínimo no pueden ser negativos');
  if (isNaN(price) || price <= 0) throw new Error('El precio debe ser mayor a 0');

  if (data.id) {
    const id = Number(data.id);
    if (!isPositiveInteger(id)) throw new Error('Id inválido');
    const r = db
      .prepare('UPDATE inv_products SET barcode = ?, name = ?, stock = ?, min_stock = ?, sale_price = ? WHERE id = ?')
      .run(code, name, stock, minStock, price, id);
    return { changes: r.changes };
  }

  const r = db
    .prepare('INSERT INTO inv_products (barcode, name, stock, min_stock, sale_price) VALUES (?, ?, ?, ?, ?)')
    .run(code, name, stock, minStock, price);
  return { id: r.lastInsertRowid };
}

export function deleteInventoryProduct(id) {
  const productId = Number(id);
  if (!isPositiveInteger(productId)) throw new Error('Id inválido');
  const r = getDb().prepare('DELETE FROM inv_products WHERE id = ?').run(productId);
  return { changes: r.changes };
}

// ---------- Price checker ----------

// The price checker works on its own. Inventory prices are added only if that module is active.
export function searchPrices(text) {
  const pattern = '%' + String(text || '') + '%';
  const queries = ['SELECT code, name, price FROM pc_products WHERE name LIKE @pattern OR code LIKE @pattern'];
  if (listActiveModules().includes('inventory')) {
    queries.push('SELECT barcode AS code, name, sale_price AS price FROM inv_products WHERE name LIKE @pattern OR barcode LIKE @pattern');
  }
  return getDb().prepare(queries.join(' UNION ') + ' ORDER BY name').all({ pattern });
}

export function listPriceProducts() {
  return getDb().prepare('SELECT * FROM pc_products ORDER BY name ASC').all();
}

export function savePriceProduct(data) {
  const db = getDb();
  const name = String(data.name || '').trim();
  let code = String(data.code || '').trim();
  const price = parseFloat(data.price);

  if (!isValidText(name, 100)) throw new Error('Nombre inválido');
  if (code.length > 50) throw new Error('Código inválido');
  if (code === '') code = null;
  if (isNaN(price) || price <= 0) throw new Error('El precio debe ser mayor a 0');

  if (data.id) {
    const id = Number(data.id);
    if (!isPositiveInteger(id)) throw new Error('Id inválido');
    const r = db
      .prepare('UPDATE pc_products SET code = ?, name = ?, price = ? WHERE id = ?')
      .run(code, name, price, id);
    return { changes: r.changes };
  }

  const r = db
    .prepare('INSERT INTO pc_products (code, name, price) VALUES (?, ?, ?)')
    .run(code, name, price);
  return { id: r.lastInsertRowid };
}

export function deletePriceProduct(id) {
  const productId = Number(id);
  if (!isPositiveInteger(productId)) throw new Error('Id inválido');
  const r = getDb().prepare('DELETE FROM pc_products WHERE id = ?').run(productId);
  return { changes: r.changes };
}

// ---------- Sales ----------

export function listAvailableProducts() {
  return getDb()
    .prepare('SELECT * FROM inv_products WHERE stock > 0 ORDER BY name ASC')
    .all();
}

// The UI sends only IDs and quantities. Prices are read from the database here.
// Everything runs in a transaction, so nothing is saved if an operation fails.
export function registerSale(data) {
  const db = getDb();
  const items = data.items;
  const amountPaid = parseFloat(data.amountPaid);

  if (!Array.isArray(items) || items.length === 0) throw new Error('El carrito está vacío');
  if (items.length > 200) throw new Error('Demasiados productos en el carrito');
  if (isNaN(amountPaid)) throw new Error('Monto recibido inválido');

  const register = db.transaction(function () {
    let total = 0;
    const lines = [];

    for (let i = 0; i < items.length; i++) {
      const id = Number(items[i].id);
      const quantity = Number(items[i].quantity);
      if (!isPositiveInteger(id) || !isPositiveInteger(quantity)) {
        throw new Error('Producto o cantidad inválida');
      }
      const product = db
        .prepare('SELECT id, name, sale_price FROM inv_products WHERE id = ?')
        .get(id);
      if (!product) throw new Error('Producto no encontrado');

      const subtotal = product.sale_price * quantity;
      total = total + subtotal;
      lines.push({ product: product, quantity: quantity, subtotal: subtotal });
    }

    total = Math.round(total * 100) / 100;
    if (amountPaid < total) throw new Error('El monto recibido es menor al total');
    const change = Math.round((amountPaid - total) * 100) / 100;

    const sale = db
      .prepare('INSERT INTO sls_sales (total, amount_paid, change_due) VALUES (?, ?, ?)')
      .run(total, amountPaid, change);
    const saleId = sale.lastInsertRowid;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      db.prepare('INSERT INTO sls_sale_items (sale_id, product_id, product_name, unit_price, quantity, subtotal) VALUES (?, ?, ?, ?, ?, ?)')
        .run(saleId, line.product.id, line.product.name, line.product.sale_price, line.quantity, line.subtotal);

      // Deduct stock only if enough is available, preventing negative stock.
      const r = db
        .prepare('UPDATE inv_products SET stock = stock - ? WHERE id = ? AND stock >= ?')
        .run(line.quantity, line.product.id, line.quantity);
      if (r.changes !== 1) {
        throw new Error('Stock insuficiente de ' + line.product.name);
      }
    }

    return { saleId: saleId, total: total, change: change };
  });

  return register();
}

// ---------- Cash register closing ----------
// The open shift consists of sales without a cash_cut_id. Closing a shift does
// not delete sales; it associates them with the closing record.

function readShift() {
  const db = getDb();
  const tickets = db
    .prepare('SELECT * FROM sls_sales WHERE cash_cut_id IS NULL ORDER BY id DESC')
    .all();
  const totals = db
    .prepare("SELECT COALESCE(i.product_name, 'Producto General') AS product_name, SUM(i.quantity) AS total_quantity, SUM(i.subtotal) AS total_amount FROM sls_sale_items i JOIN sls_sales s ON i.sale_id = s.id WHERE s.cash_cut_id IS NULL GROUP BY i.product_id, i.product_name ORDER BY total_quantity DESC")
    .all();
  return { tickets: tickets, totals: totals };
}

export function getShiftData() {
  return readShift();
}

export function listCashCuts() {
  return getDb().prepare('SELECT * FROM sls_cash_cuts ORDER BY id DESC').all();
}

export function getTicketItems(saleId) {
  const id = Number(saleId);
  if (!isPositiveInteger(id)) throw new Error('Id inválido');
  return getDb().prepare('SELECT * FROM sls_sale_items WHERE sale_id = ?').all(id);
}

export function closeShift() {
  const db = getDb();

  const runClosing = db.transaction(function () {
    const shift = readShift();
    if (shift.tickets.length === 0) throw new Error('No hay ventas para realizar el corte');

    let totalIncome = 0;
    for (let i = 0; i < shift.tickets.length; i++) {
      totalIncome = totalIncome + shift.tickets[i].total;
    }
    totalIncome = Math.round(totalIncome * 100) / 100;

    const cashCut = db
      .prepare('INSERT INTO sls_cash_cuts (total_tickets, total_income, product_summary) VALUES (?, ?, ?)')
      .run(shift.tickets.length, totalIncome, JSON.stringify(shift.totals));
    db.prepare('UPDATE sls_sales SET cash_cut_id = ? WHERE cash_cut_id IS NULL').run(cashCut.lastInsertRowid);

    return { cashCutId: cashCut.lastInsertRowid, totalTickets: shift.tickets.length, totalIncome: totalIncome };
  });

  return runClosing();
}
