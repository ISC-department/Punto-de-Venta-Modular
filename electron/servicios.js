// Business services: SQL queries and validation live here.
// The UI requests named operations instead of sending SQL.
import { obtenerDb } from './db.js';

// ---------- Utilities ----------

function textoValido(valor, maximo) {
  return typeof valor === 'string' && valor.trim().length > 0 && valor.trim().length <= maximo;
}

function enteroPositivo(valor) {
  return Number.isInteger(valor) && valor > 0;
}

function tablaExiste(nombre) {
  const fila = obtenerDb()
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(nombre);
  return fila !== undefined;
}

function columnaExiste(tabla, columna) {
  const columnas = obtenerDb().prepare('PRAGMA table_info(' + tabla + ')').all();
  for (let i = 0; i < columnas.length; i++) {
    if (columnas[i].name === columna) {
      return true;
    }
  }
  return false;
}

// Adds new columns to databases that already exist.
function asegurarEsquemaVentas() {
  const db = obtenerDb();
  if (tablaExiste('vta_ventas') && !columnaExiste('vta_ventas', 'id_corte')) {
    db.exec('ALTER TABLE vta_ventas ADD COLUMN id_corte INTEGER');
  }
  if (tablaExiste('vta_cortes') && !columnaExiste('vta_cortes', 'detalle_productos')) {
    db.exec('ALTER TABLE vta_cortes ADD COLUMN detalle_productos TEXT');
  }
}

// ---------- Inventory ----------

export function almacenListar() {
  return obtenerDb().prepare('SELECT * FROM alm_productos ORDER BY nombre ASC').all();
}

export function almacenGuardar(datos) {
  const db = obtenerDb();
  const codigo = String(datos.codigo || '').trim();
  const nombre = String(datos.nombre || '').trim();
  let stock = parseInt(datos.stock, 10);
  let minimo = parseInt(datos.minimo, 10);
  const precio = parseFloat(datos.precio);

  if (!textoValido(codigo, 50)) throw new Error('Codigo invalido');
  if (!textoValido(nombre, 100)) throw new Error('Nombre invalido');
  if (isNaN(stock)) stock = 0;
  if (isNaN(minimo)) minimo = 5;
  if (stock < 0 || minimo < 0) throw new Error('Stock y minimo no pueden ser negativos');
  if (isNaN(precio) || precio <= 0) throw new Error('El precio debe ser mayor a 0');

  if (datos.id) {
    const id = Number(datos.id);
    if (!enteroPositivo(id)) throw new Error('Id invalido');
    const r = db
      .prepare('UPDATE alm_productos SET codigo_barras = ?, nombre = ?, stock_actual = ?, stock_minimo = ?, precio_venta = ? WHERE id = ?')
      .run(codigo, nombre, stock, minimo, precio, id);
    return { changes: r.changes };
  }

  const r = db
    .prepare('INSERT INTO alm_productos (codigo_barras, nombre, stock_actual, stock_minimo, precio_venta) VALUES (?, ?, ?, ?, ?)')
    .run(codigo, nombre, stock, minimo, precio);
  return { id: r.lastInsertRowid };
}

export function almacenEliminar(id) {
  const idNumero = Number(id);
  if (!enteroPositivo(idNumero)) throw new Error('Id invalido');
  const r = obtenerDb().prepare('DELETE FROM alm_productos WHERE id = ?').run(idNumero);
  return { changes: r.changes };
}

// ---------- Price checker ----------

// Search both the price-checker table and the inventory table.
export function checadorBuscar(texto) {
  const patron = '%' + String(texto || '') + '%';
  return obtenerDb()
    .prepare('SELECT codigo, nombre, precio FROM chp_productos WHERE nombre LIKE ? OR codigo LIKE ? UNION SELECT codigo_barras AS codigo, nombre, precio_venta AS precio FROM alm_productos WHERE nombre LIKE ? OR codigo_barras LIKE ? ORDER BY nombre')
    .all(patron, patron, patron, patron);
}

export function checadorListarTodos() {
  return obtenerDb().prepare('SELECT * FROM chp_productos ORDER BY nombre ASC').all();
}

export function checadorGuardar(datos) {
  const db = obtenerDb();
  const nombre = String(datos.nombre || '').trim();
  let codigo = String(datos.codigo || '').trim();
  const precio = parseFloat(datos.precio);

  if (!textoValido(nombre, 100)) throw new Error('Nombre invalido');
  if (codigo.length > 50) throw new Error('Codigo invalido');
  if (codigo === '') codigo = null;
  if (isNaN(precio) || precio <= 0) throw new Error('El precio debe ser mayor a 0');

  if (datos.id) {
    const id = Number(datos.id);
    if (!enteroPositivo(id)) throw new Error('Id invalido');
    const r = db
      .prepare('UPDATE chp_productos SET codigo = ?, nombre = ?, precio = ? WHERE id = ?')
      .run(codigo, nombre, precio, id);
    return { changes: r.changes };
  }

  const r = db
    .prepare('INSERT INTO chp_productos (codigo, nombre, precio) VALUES (?, ?, ?)')
    .run(codigo, nombre, precio);
  return { id: r.lastInsertRowid };
}

export function checadorEliminar(id) {
  const idNumero = Number(id);
  if (!enteroPositivo(idNumero)) throw new Error('Id invalido');
  const r = obtenerDb().prepare('DELETE FROM chp_productos WHERE id = ?').run(idNumero);
  return { changes: r.changes };
}

// ---------- Sales ----------

export function ventasProductosDisponibles() {
  return obtenerDb()
    .prepare('SELECT * FROM alm_productos WHERE stock_actual > 0 ORDER BY nombre ASC')
    .all();
}

// The UI sends only IDs and quantities. Prices are read from the database here.
// Everything runs in a transaction, so nothing is saved if an operation fails.
export function ventasRegistrar(datos) {
  asegurarEsquemaVentas();
  const db = obtenerDb();
  const items = datos.items;
  const pagoCon = parseFloat(datos.pagoCon);

  if (!Array.isArray(items) || items.length === 0) throw new Error('El carrito esta vacio');
  if (items.length > 200) throw new Error('Demasiados productos en el carrito');
  if (isNaN(pagoCon)) throw new Error('Monto recibido invalido');

  const registrar = db.transaction(function () {
    let total = 0;
    const lineas = [];

    for (let i = 0; i < items.length; i++) {
      const id = Number(items[i].id);
      const cantidad = Number(items[i].cantidad);
      if (!enteroPositivo(id) || !enteroPositivo(cantidad)) {
        throw new Error('Producto o cantidad invalida');
      }
      const producto = db
        .prepare('SELECT id, nombre, precio_venta FROM alm_productos WHERE id = ?')
        .get(id);
      if (!producto) throw new Error('Producto no encontrado');

      const subtotal = producto.precio_venta * cantidad;
      total = total + subtotal;
      lineas.push({ producto: producto, cantidad: cantidad, subtotal: subtotal });
    }

    total = Math.round(total * 100) / 100;
    if (pagoCon < total) throw new Error('El monto recibido es menor al total');
    const cambio = Math.round((pagoCon - total) * 100) / 100;

    const venta = db
      .prepare('INSERT INTO vta_ventas (total, pago_con, cambio) VALUES (?, ?, ?)')
      .run(total, pagoCon, cambio);
    const ventaId = venta.lastInsertRowid;

    for (let i = 0; i < lineas.length; i++) {
      const linea = lineas[i];
      db.prepare('INSERT INTO vta_detalle_ventas (venta_id, producto_id, nombre_producto, precio_unitario, cantidad, subtotal) VALUES (?, ?, ?, ?, ?, ?)')
        .run(ventaId, linea.producto.id, linea.producto.nombre, linea.producto.precio_venta, linea.cantidad, linea.subtotal);

      // Deduct stock only if enough is available, preventing negative stock.
      const r = db
        .prepare('UPDATE alm_productos SET stock_actual = stock_actual - ? WHERE id = ? AND stock_actual >= ?')
        .run(linea.cantidad, linea.producto.id, linea.cantidad);
      if (r.changes !== 1) {
        throw new Error('Stock insuficiente de ' + linea.producto.nombre);
      }
    }

    return { ventaId: ventaId, total: total, cambio: cambio };
  });

  return registrar();
}

// ---------- Cash register closing ----------
// The open shift consists of sales without an id_corte. Closing a shift does
// not delete sales; it associates them with the closing record.

function leerTurno() {
  const db = obtenerDb();
  const tickets = db
    .prepare('SELECT * FROM vta_ventas WHERE id_corte IS NULL ORDER BY id DESC')
    .all();
  const acumulados = db
    .prepare("SELECT COALESCE(dv.nombre_producto, 'Producto General') AS nombre_producto, SUM(dv.cantidad) AS total_vendidos, SUM(dv.subtotal) AS total_generado FROM vta_detalle_ventas dv JOIN vta_ventas v ON dv.venta_id = v.id WHERE v.id_corte IS NULL GROUP BY dv.producto_id, dv.nombre_producto ORDER BY total_vendidos DESC")
    .all();
  return { tickets: tickets, acumulados: acumulados };
}

export function corteDatosDelTurno() {
  asegurarEsquemaVentas();
  return leerTurno();
}

export function corteHistorial() {
  asegurarEsquemaVentas();
  return obtenerDb().prepare('SELECT * FROM vta_cortes ORDER BY id DESC').all();
}

export function corteDetalleTicket(idVenta) {
  const id = Number(idVenta);
  if (!enteroPositivo(id)) throw new Error('Id invalido');
  return obtenerDb().prepare('SELECT * FROM vta_detalle_ventas WHERE venta_id = ?').all(id);
}

export function corteRealizar() {
  asegurarEsquemaVentas();
  const db = obtenerDb();

  const hacerCorte = db.transaction(function () {
    const turno = leerTurno();
    if (turno.tickets.length === 0) throw new Error('No hay ventas para realizar el corte');

    let ingresoTotal = 0;
    for (let i = 0; i < turno.tickets.length; i++) {
      ingresoTotal = ingresoTotal + turno.tickets[i].total;
    }
    ingresoTotal = Math.round(ingresoTotal * 100) / 100;

    const corte = db
      .prepare('INSERT INTO vta_cortes (total_tickets, ingreso_total, detalle_productos) VALUES (?, ?, ?)')
      .run(turno.tickets.length, ingresoTotal, JSON.stringify(turno.acumulados));
    db.prepare('UPDATE vta_ventas SET id_corte = ? WHERE id_corte IS NULL').run(corte.lastInsertRowid);

    return { idCorte: corte.lastInsertRowid, totalTickets: turno.tickets.length, ingresoTotal: ingresoTotal };
  });

  return hacerCorte();
}