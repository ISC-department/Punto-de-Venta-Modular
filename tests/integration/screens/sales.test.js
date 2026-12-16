// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { startBackend, stopBackend, createUserWithAccess } from '../../helpers/startBackend.js';
import { user, openAppAs, goTo, fillField, lastAlert } from '../../helpers/screens.js';

let log;

beforeAll(async () => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await startBackend();
  await window.pos.login('1234');
  await window.pos.activateModule('inventory');
  await window.pos.activateModule('sales');
  await createUserWithAccess('Ana', '4321', { sales: 'view' });
});

afterAll(() => {
  stopBackend();
  log.mockRestore();
});

async function openSales(pin = '1234') {
  await openAppAs(pin);
  await goTo('Caja y Ventas');
  await screen.findByText('Ticket de Venta');
}

// The screen has two halves with the same product names: the catalog and the ticket.
const catalog = () => within(screen.getByText('Productos Disponibles').parentElement);
const ticket = () => within(screen.getByText('Ticket de Venta').parentElement);
const payButton = () => screen.getByRole('button', { name: 'Cobrar e Imprimir Ticket' });
const scan = (code) => user.type(screen.getByPlaceholderText(/Escanea el código de barras o escribe/), code + '{Enter}');

async function stockOf(code) {
  return (await window.pos.listInventory()).find((product) => product.barcode === code).stock;
}

it('opens with an empty catalog if the session ended', async () => {
  await openAppAs('1234');
  await window.pos.logout();
  await goTo('Caja y Ventas');
  expect(screen.getByText('El ticket está vacío.')).toBeTruthy();
  await waitFor(() =>
    expect(log).toHaveBeenCalledWith('Error al cargar inventario para ventas:', expect.any(Error)));
});

describe('selling', () => {
  let notebook;
  let pen;

  beforeAll(async () => {
    await window.pos.login('1234');
    notebook = { code: 'A1', name: 'Cuaderno', price: 25.5 };
    pen = { code: 'A2', name: 'Pluma', price: 8 };
    notebook.id = (await window.pos.saveInventoryProduct({ ...notebook, stock: 3 })).id;
    pen.id = (await window.pos.saveInventoryProduct({ ...pen, stock: 1 })).id;
  });

  beforeEach(async () => {
    await window.pos.login('1234');
    await window.pos.saveInventoryProduct({ ...notebook, stock: 3 });
    await window.pos.saveInventoryProduct({ ...pen, stock: 1 });
    await openSales();
    await catalog().findByText('Cuaderno');
  });

  it('charges the sale, shows the change and deducts the stock', async () => {
    await user.click(catalog().getByText('Cuaderno'));
    await user.click(catalog().getByText('Cuaderno'));
    expect(ticket().getByText('$25.50 x 2')).toBeTruthy();
    expect(ticket().getByText('$51.00')).toBeTruthy();

    await fillField('0.00', '20');
    expect(payButton().disabled).toBe(true);

    await fillField('0.00', '100');
    expect(ticket().getByText('$49.00')).toBeTruthy();
    await user.click(payButton());

    await waitFor(() => expect(lastAlert()).toContain('Cambio a entregar: $49.00'));
    expect(await screen.findByText('El ticket está vacío.')).toBeTruthy();
    expect(await stockOf('A1')).toBe(1);
  });

  it('does not charge without an amount', async () => {
    await user.click(catalog().getByText('Pluma'));
    await user.click(payButton());
    expect(lastAlert()).toBe('El monto recibido es menor al total de la venta.');
    expect(await stockOf('A2')).toBe(1);
  });

  it('adds products with the barcode scanner', async () => {
    await scan('A2');
    expect(ticket().getByText('Pluma')).toBeTruthy();

    await scan('ZZZ');
    expect(lastAlert()).toBe('Producto no encontrado o sin stock disponible.');
  });

  it('never lets the ticket exceed the stock', async () => {
    await scan('A2');
    await scan('A2');
    expect(lastAlert()).toBe('No hay más stock disponible para este producto.');

    await user.click(ticket().getByRole('button', { name: '+' }));
    expect(lastAlert()).toBe('Supera el stock actual en almacén.');
    expect(ticket().getByText('$8.00 x 1')).toBeTruthy();
  });

  it('changes quantities and removes products from the ticket', async () => {
    await scan('A1');
    await scan('A2');
    const line = within(ticket().getByText('Cuaderno').parentElement.parentElement);

    await user.click(line.getByRole('button', { name: '+' }));
    expect(ticket().getByText('$25.50 x 2')).toBeTruthy();
    await user.click(line.getByRole('button', { name: '-' }));
    await user.click(line.getByRole('button', { name: '-' }));
    expect(ticket().queryByText('Cuaderno')).toBeNull();

    await user.click(ticket().getByRole('button', { name: '×' }));
    expect(screen.getByText('El ticket está vacío.')).toBeTruthy();
  });

  it('saves nothing if the stock ran out while charging', async () => {
    await user.click(catalog().getByText('Pluma'));
    await window.pos.saveInventoryProduct({ ...pen, stock: 0 });
    await fillField('0.00', '10');
    await user.click(payButton());
    await waitFor(() =>
      expect(lastAlert()).toBe('No se pudo registrar la venta: Stock insuficiente de Pluma'));
    expect(ticket().getByText('Pluma')).toBeTruthy();
  });

  it('a read-only user cannot charge', async () => {
    await openSales('4321');
    await user.click(await catalog().findByText('Cuaderno'));
    await fillField('0.00', '100');
    expect(payButton().disabled).toBe(true);
  });
});
