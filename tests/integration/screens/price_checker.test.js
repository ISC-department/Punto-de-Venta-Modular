// @vitest-environment jsdom
import { it, expect, beforeAll, afterAll } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { startBackend, stopBackend, createUserWithAccess } from '../../helpers/startBackend.js';
import { user, openAppAs, goTo, findRow, fillField, lastAlert } from '../../helpers/screens.js';

beforeAll(async () => {
  await startBackend();
  await window.pos.login('1234');
  await window.pos.activateModule('price-checker');
  await createUserWithAccess('Ana', '4321', { 'price-checker': 'view' });
});

afterAll(() => {
  stopBackend();
});

async function openChecker(pin) {
  await openAppAs(pin);
  await goTo('Checador de precios');
  await findRow('Refresco 600ml');
}

it('works on its own, without the inventory module', async () => {
  await openChecker('4321');
  expect(await window.pos.getActiveModules()).toEqual(['price-checker']);
  expect(screen.getByText('Bolsa de papas')).toBeTruthy();
});

it('searches by name or code in both catalogs', async () => {
  await window.pos.login('1234');
  await window.pos.activateModule('inventory');
  await window.pos.saveInventoryProduct({ code: 'A1', name: 'Cuaderno', stock: 10, price: 25.5 });

  await openChecker('4321');
  expect((await findRow('Cuaderno')).textContent).toContain('$25.50');

  await fillField(/Buscar por nombre/, '002');
  await waitFor(() => expect(screen.queryByText('Cuaderno')).toBeNull());
  expect(screen.getByText('Bolsa de papas')).toBeTruthy();

  await fillField(/Buscar por nombre/, 'no existe');
  expect(await screen.findByText('No se encontraron productos.')).toBeTruthy();
});

it('a read-only user cannot add products', async () => {
  await openChecker('4321');
  expect(screen.getByText(/Tu rol solo puede consultar precios/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Agregar' })).toBeNull();
});

it('adds a product and rejects missing or invalid data', async () => {
  await openChecker('1234');
  const add = () => user.click(screen.getByRole('button', { name: 'Agregar' }));
  const before = (await window.pos.listPriceProducts()).length;

  await fillField('Nombre del producto nuevo', 'Chicle');
  await add();
  expect(await window.pos.listPriceProducts()).toHaveLength(before);

  await fillField('Precio', '0');
  await add();
  await waitFor(() => expect(lastAlert()).toBe('No se pudo guardar: El precio debe ser mayor a 0'));

  // Letters are ignored in the price.
  await fillField('Precio', '2a.5');
  await add();
  expect((await findRow('Chicle')).textContent).toContain('$2.50');
});
