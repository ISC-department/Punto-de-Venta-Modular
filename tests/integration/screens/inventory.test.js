// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { startBackend, stopBackend, createUserWithAccess } from '../../helpers/startBackend.js';
import { user, openAppAs, goTo, findRow, fillField, lastAlert } from '../../helpers/screens.js';

const CHECKER_TAB = /Productos de Checador/;
let log;

beforeAll(async () => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await startBackend();
  await window.pos.login('1234');
  await window.pos.activateModule('inventory');
  await createUserWithAccess('Ana', '4321', { inventory: 'view' });
});

afterAll(() => {
  stopBackend();
  log.mockRestore();
});

beforeEach(async () => {
  await openAppAs('1234');
  await goTo('Almacen e Inventario');
  await screen.findByText('Registrar Nuevo Producto en Almacén');
});

async function fillProduct({ code, name, stock, minStock, price }) {
  await fillField('Código', code);
  await fillField('Nombre del producto', name);
  if (stock !== undefined) await fillField('Stock actual', stock);
  if (minStock !== undefined) await fillField('Stock mínimo', minStock);
  await fillField('Precio', price);
}

const save = () => user.click(screen.getByRole('button', { name: 'Guardar' }));
const rowButton = async (product, name) => within(await findRow(product)).getByRole('button', { name });

describe('warehouse products', () => {
  it('adds products and marks the ones with low or no stock', async () => {
    expect(await screen.findByText('No hay registros en esta sección.')).toBeTruthy();

    await fillProduct({ code: 'A1', name: 'Cuaderno', stock: '10', minStock: '2', price: '25.5' });
    await save();
    expect((await findRow('Cuaderno')).textContent).toMatch(/\$25\.50.*10 unidades.*✅/);

    await fillProduct({ code: 'A2', name: 'Pluma', stock: '1', minStock: '2', price: '8' });
    await save();
    expect((await findRow('Pluma')).textContent).toContain('⚠️');

    await fillProduct({ code: 'A3', name: 'Regla', stock: '0', minStock: '2', price: '12' });
    await save();
    expect((await findRow('Regla')).textContent).toContain('❌');
  });

  it('rejects incomplete data, repeated codes and invalid prices', async () => {
    fireEvent.submit(document.querySelector('form'));
    expect(lastAlert()).toBe('Por favor completa los campos obligatorios.');

    await fillProduct({ code: 'A1', name: 'Copia', stock: '1', price: '5' });
    await save();
    await waitFor(() => expect(lastAlert()).toBe('Ese código ya existe.'));

    await fillProduct({ code: 'A9', name: 'Gratis', stock: '1', price: '0' });
    await save();
    await waitFor(() => expect(lastAlert()).toBe('No se pudo guardar: El precio debe ser mayor a 0'));
    expect(await window.pos.listInventory()).toHaveLength(3);
  });

  it('filters by name or code', async () => {
    await findRow('Cuaderno');
    await fillField(/Buscar en Almacén/, 'plu');
    expect(screen.queryByText('Cuaderno')).toBeNull();
    expect(screen.getByText('Pluma')).toBeTruthy();

    await fillField(/Buscar en Almacén/, 'A3');
    expect(screen.getByText('Regla')).toBeTruthy();
    expect(screen.queryByText('Pluma')).toBeNull();
  });

  it('edits a product, or leaves it alone if the user cancels', async () => {
    await user.click(await rowButton('Cuaderno', '✏️'));
    expect(screen.getByPlaceholderText('Código').value).toBe('A1');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByPlaceholderText('Código').value).toBe('');

    await user.click(await rowButton('Cuaderno', '✏️'));
    await fillField('Precio', '30');
    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    await waitFor(async () => expect((await findRow('Cuaderno')).textContent).toContain('$30.00'));
  });

  it('deletes a product only if the user confirms', async () => {
    window.confirm.mockReturnValueOnce(false);
    await user.click(await rowButton('Regla', '🗑️'));
    expect(await window.pos.listInventory()).toHaveLength(3);

    await user.click(await rowButton('Regla', '🗑️'));
    await waitFor(() => expect(screen.queryByText('Regla')).toBeNull());
    expect(await window.pos.listInventory()).toHaveLength(2);
  });

  it('shows the error if the session ended before deleting', async () => {
    const deleteButton = await rowButton('Pluma', '🗑️');
    await window.pos.logout();
    await user.click(deleteButton);
    await waitFor(() => expect(lastAlert()).toBe('No se pudo eliminar: Debes iniciar sesión'));
  });
});

describe('price checker products', () => {
  const openCheckerTab = async () => user.click(await screen.findByRole('button', { name: CHECKER_TAB }));

  it('are not offered while the price checker is not active', async () => {
    await findRow('Cuaderno');
    expect(screen.queryByRole('button', { name: CHECKER_TAB })).toBeNull();
  });

  it('can be added, edited and deleted', async () => {
    await window.pos.activateModule('price-checker');
    await goTo('Módulos');
    await goTo('Almacen e Inventario');
    await openCheckerTab();
    await findRow('Refresco 600ml');

    await fillProduct({ code: 'P1', name: 'Chicle', price: '2' });
    await save();
    expect((await findRow('Chicle')).textContent).toContain('$2.00');

    await user.click(await rowButton('Chicle', '✏️'));
    await fillField('Precio', '3');
    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    await waitFor(async () => expect((await findRow('Chicle')).textContent).toContain('$3.00'));

    await user.click(await rowButton('Chicle', '🗑️'));
    await waitFor(() => expect(screen.queryByText('Chicle')).toBeNull());

    await user.click(screen.getByRole('button', { name: /Productos de Almacén/ }));
    expect(await findRow('Cuaderno')).toBeTruthy();
  });

  it('stays open if the session ended before loading them', async () => {
    const tab = await screen.findByRole('button', { name: CHECKER_TAB });
    await window.pos.logout();
    await user.click(tab);
    await waitFor(() => expect(log).toHaveBeenCalledWith('Error al cargar datos:', expect.any(Error)));
    expect(screen.getByText('Registrar en Checador (pc_products)')).toBeTruthy();
  });
});

it('a read-only user sees the products but cannot change them', async () => {
  await openAppAs('4321');
  await goTo('Almacen e Inventario');
  const row = await findRow('Cuaderno');
  expect(within(row).queryAllByRole('button')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
});
