import { test, expect } from '@playwright/test';
import { launchApp, loginWithPin, callPos } from './helpers/launch.js';

// One app instance for the whole file: each test continues where the previous one stopped.
test.describe.configure({ mode: 'serial' });

let ctx;

test.beforeAll(async () => {
  ctx = await launchApp();
});

test.afterAll(async () => {
  await ctx.close();
});

test('login: a wrong PIN is rejected and the right PIN opens the app', async () => {
  const page = ctx.page;
  await expect(page.getByText('Ingresa tu PIN para continuar')).toBeVisible();

  await loginWithPin(page, '0000');
  await expect(page.getByText('PIN incorrecto')).toBeVisible();

  await loginWithPin(page, '1234');
  await expect(page.locator('.pie-barra-lateral')).toContainText('Admin');
  await expect(page.getByRole('heading', { name: 'Módulos disponibles' })).toBeVisible();
});

test('a module cannot be activated without the one it requires', async () => {
  const page = ctx.page;
  const card = page.locator('.tarjeta-modulo', { hasText: 'Caja y Ventas' });
  await card.getByRole('button', { name: 'Activar' }).click();
  await expect.poll(() => ctx.dialogs.join(' | ')).toContain('Caja y Ventas necesita: Almacen e Inventario');
  await expect(card.getByRole('button', { name: 'Activar' })).toBeVisible();
});

test('admin activates the modules from the gallery', async () => {
  const page = ctx.page;
  const names = ['Almacen e Inventario', 'Caja y Ventas', 'Corte de Caja'];

  for (let i = 0; i < names.length; i++) {
    // Activating a module sends the user straight to that module,
    // so go back to the gallery before activating the next one.
    await page.getByRole('button', { name: 'Módulos', exact: true }).click();
    const card = page.locator('.tarjeta-modulo', { hasText: names[i] });
    await card.getByRole('button', { name: 'Activar' }).click();
    await expect(page.locator('.barra-lateral').getByText(names[i])).toBeVisible();
  }

  // Back in the gallery the three cards now offer "Desactivar".
  await page.getByRole('button', { name: 'Módulos', exact: true }).click();
  for (let i = 0; i < names.length; i++) {
    const card = page.locator('.tarjeta-modulo', { hasText: names[i] });
    await expect(card.getByRole('button', { name: 'Desactivar' })).toBeVisible();
  }
});

test('admin creates a product and it shows up in the table', async () => {
  const page = ctx.page;
  await page.locator('.item-nav', { hasText: 'Almacen e Inventario' }).click();

  await page.getByPlaceholder('Código', { exact: true }).fill('E2E-001');
  await page.getByPlaceholder('Nombre del producto').fill('Cuaderno E2E');
  await page.getByPlaceholder('Stock actual').fill('10');
  await page.getByPlaceholder('Precio').fill('25.5');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();

  const row = page.locator('tr', { hasText: 'Cuaderno E2E' });
  await expect(row).toBeVisible();
  await expect(row).toContainText('$25.50');
  await expect(row).toContainText('10 unidades');
});

test('cashier flow: sell the product and the stock goes down', async () => {
  const page = ctx.page;
  await page.locator('.item-nav', { hasText: 'Caja y Ventas' }).click();

  await page.getByText('Cuaderno E2E').first().click();
  await expect(page.getByText('$25.50 x 1')).toBeVisible();

  await page.getByPlaceholder('0.00').fill('50');
  await page.getByRole('button', { name: 'Cobrar e Imprimir Ticket' }).click();

  await expect.poll(() => ctx.dialogs.join(' | ')).toContain('Venta cobrada con éxito');
  expect(ctx.dialogs.join(' | ')).toContain('$24.50');

  await page.locator('.item-nav', { hasText: 'Almacen e Inventario' }).click();
  await expect(page.locator('tr', { hasText: 'Cuaderno E2E' })).toContainText('9 unidades');
});

test('cash cut shows the ticket of the shift', async () => {
  const page = ctx.page;
  await page.locator('.item-nav', { hasText: 'Corte de Caja' }).click();
  await expect(page.getByRole('heading', { name: /Corte de Caja y Turnos/ })).toBeVisible();
  await expect(page.getByText('$25.50').first()).toBeVisible();
});

test('cash cut closes the shift and keeps it in the history', async () => {
  const page = ctx.page;
  await page.getByRole('button', { name: /Cerrar Turno/ }).click();
  await expect(page.getByText('No hay ventas en este turno.')).toBeVisible();

  await page.getByRole('button', { name: 'Historial de Cortes' }).click();
  await expect(page.locator('tr', { hasText: '1 tickets' })).toContainText('$25.50');
});

test('price checker: add a product from its screen', async () => {
  const page = ctx.page;
  await page.getByRole('button', { name: 'Módulos', exact: true }).click();
  await page.locator('.tarjeta-modulo', { hasText: 'Checador de precios' }).getByRole('button', { name: 'Activar' }).click();

  await page.getByPlaceholder('Nombre del producto nuevo').fill('Goma E2E');
  await page.getByPlaceholder('Precio').fill('4.5');
  await page.getByRole('button', { name: 'Agregar' }).click();
  await expect(page.locator('tr', { hasText: 'Goma E2E' })).toContainText('$4.50');
});

test('security: a cashier cannot do what only the admin can do', async () => {
  const page = ctx.page;

  // The admin creates a cashier with read-only access to the warehouse.
  const roles = await callPos(page, 'listRoles');
  const cashierRole = roles.value.find((r) => r.name === 'Cajero');
  expect((await callPos(page, 'createUser', [{ name: 'Ana', pin: '4321', roleId: cashierRole.id }])).ok).toBe(true);
  expect((await callPos(page, 'setPermission', [cashierRole.id, 'inventory', 'view'])).ok).toBe(true);

  // Log out and log in as the cashier.
  await page.getByRole('button', { name: /Cerrar sesión/ }).click();
  await expect(page.getByText('Ingresa tu PIN para continuar')).toBeVisible();
  await loginWithPin(page, '4321');
  await expect(page.locator('.pie-barra-lateral')).toContainText('Ana');

  // The admin panel is not even shown.
  await expect(page.locator('.item-nav', { hasText: 'Administración' })).toHaveCount(0);

  // Same checks an attacker would try from the DevTools console:
  const readOk = await callPos(page, 'listInventory');
  expect(readOk.ok).toBe(true);

  const write = await callPos(page, 'saveInventoryProduct', [{ code: 'HACK', name: 'Hack', stock: 1, price: 1 }]);
  expect(write.ok).toBe(false);
  expect(write.error).toContain('No tienes permiso');

  const remove = await callPos(page, 'deleteInventoryProduct', [1]);
  expect(remove.ok).toBe(false);

  const sale = await callPos(page, 'registerSale', [{ items: [{ id: 1, quantity: 1 }], amountPaid: 100 }]);
  expect(sale.ok).toBe(false);
  expect(sale.error).toContain('No tienes permiso');

  const cut = await callPos(page, 'closeShift');
  expect(cut.ok).toBe(false);

  const newUser = await callPos(page, 'createUser', [{ name: 'Mala', pin: '9999', roleId: cashierRole.id }]);
  expect(newUser.ok).toBe(false);
  expect(newUser.error).toContain('No autorizado');

  const grant = await callPos(page, 'setPermission', [cashierRole.id, 'inventory', 'edit']);
  expect(grant.ok).toBe(false);

  const activate = await callPos(page, 'deactivateModule', ['price-checker']);
  expect(activate.ok).toBe(false);

  // There is no way to send SQL from the interface.
  expect(await page.evaluate(() => typeof window.pos.consultaDB)).toBe('undefined');
});

test('security: after logout the main process rejects every call', async () => {
  const page = ctx.page;
  await page.getByRole('button', { name: /Cerrar sesión/ }).click();
  await expect(page.getByText('Ingresa tu PIN para continuar')).toBeVisible();

  const list = await callPos(page, 'listInventory');
  expect(list.ok).toBe(false);
  expect(list.error).toContain('Debes iniciar sesión');
});

test('input validation: the main process rejects bad prices even if the UI is skipped', async () => {
  const page = ctx.page;
  await loginWithPin(page, '1234');
  await expect(page.locator('.pie-barra-lateral')).toContainText('Admin');

  const zero = await callPos(page, 'saveInventoryProduct', [{ code: 'Z1', name: 'Cero', stock: 1, price: 0 }]);
  expect(zero.ok).toBe(false);
  expect(zero.error).toContain('mayor a 0');

  const negative = await callPos(page, 'saveInventoryProduct', [{ code: 'Z2', name: 'Negativo', stock: 1, price: -3 }]);
  expect(negative.ok).toBe(false);

  const list = await callPos(page, 'listInventory');
  expect(list.value.length).toBe(1);
});

test('security: without a session nothing about users or modules can be read', async () => {
  const page = ctx.page;
  await page.getByRole('button', { name: /Cerrar sesión/ }).click();
  await expect(page.getByText('Ingresa tu PIN para continuar')).toBeVisible();

  const calls = [
    ['listUsers'],
    ['listRoles'],
    ['listRolePermissions', 1],
    ['getAccessMap', 1, ['inventory']],
    ['getModuleCatalog'],
    ['getActiveModules'],
    ['changePin', '1234', '5555'],
  ];
  for (const [method, ...args] of calls) {
    const result = await callPos(page, method, args);
    expect(result.ok, method).toBe(false);
    expect(result.error, method).toContain('Error invoking remote method');
  }
});

test('the user changes the factory PIN and signs in with the new one', async () => {
  const page = ctx.page;
  await loginWithPin(page, '1234');
  await page.getByRole('button', { name: 'Cambiar PIN' }).click();

  await page.getByPlaceholder('PIN actual').fill('1234');
  await page.getByPlaceholder('PIN nuevo', { exact: true }).fill('2468');
  await page.getByPlaceholder('Repite el PIN nuevo').fill('2468');
  await page.getByRole('button', { name: 'Guardar PIN' }).click();
  await expect(page.getByText('PIN actualizado')).toBeVisible();

  await page.getByRole('button', { name: /Cerrar sesión/ }).click();
  await loginWithPin(page, '2468');
  await expect(page.locator('.pie-barra-lateral')).toContainText('Admin');
});

test('security: too many wrong PINs lock the login', async () => {
  const page = ctx.page;
  await page.getByRole('button', { name: /Cerrar sesión/ }).click();
  await expect(page.getByText('PIN de fábrica')).toHaveCount(0);

  for (let i = 0; i < 5; i++) {
    await loginWithPin(page, '0000');
  }
  await expect(page.getByText('Demasiados intentos')).toBeVisible();
  await expect(page.locator('.tecla-primaria')).toBeDisabled();

  // The main process also refuses the right PIN while locked.
  const result = await callPos(page, 'login', ['1234']);
  expect(result.value.ok).toBe(false);
  expect(result.value.locked).toBe(true);
});
