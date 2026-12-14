import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { electronState, emitAppEvent, registeredChannels } from '../helpers/fakeElectron.js';
import { startBackend, stopBackend, createUserWithAccess } from '../helpers/startBackend.js';

// Every IPC channel and the access it must require:
// 'session' = any signed-in user, 'admin' = administrator, 'module:level' = permission.
const CHANNELS = {
  'modules:catalog': { access: 'session', call: () => pos.getModuleCatalog() },
  'modules:active': { access: 'session', call: () => pos.getActiveModules() },
  'modules:activate': { access: 'admin', call: () => pos.activateModule('sales') },
  'modules:deactivate': { access: 'admin', call: () => pos.deactivateModule('missing') },
  'auth:changePin': { access: 'session', call: () => pos.changePin('000000', '999999') },
  'admin:listUsers': { access: 'admin', call: () => pos.listUsers() },
  'admin:createUser': { access: 'admin', call: () => pos.createUser({ name: 'Eva', pin: '8001', roleId: 2 }) },
  'admin:setUserActive': { access: 'admin', call: () => pos.setUserActive(9999, 0) },
  'admin:listRoles': { access: 'admin', call: () => pos.listRoles() },
  'admin:createRole': { access: 'admin', call: () => pos.createRole('Repartidor') },
  'admin:listRolePermissions': { access: 'admin', call: () => pos.listRolePermissions(2) },
  'admin:setPermission': { access: 'admin', call: () => pos.setPermission(2, 'sales', 'none') },
  'admin:getAccessMap': { access: 'session', call: () => pos.getAccessMap(1, ['sales']) },
  'inventory:list': { access: 'inventory:view', call: () => pos.listInventory() },
  'inventory:save': { access: 'inventory:edit', call: () => pos.saveInventoryProduct({ code: 'A1', name: 'Lápiz', stock: 5, price: 10 }) },
  'inventory:delete': { access: 'inventory:edit', call: () => pos.deleteInventoryProduct(9999) },
  'prices:search': { access: 'price-checker:view', call: () => pos.searchPrices('') },
  'prices:list': { access: 'price-checker:view', call: () => pos.listPriceProducts() },
  'prices:save': { access: 'price-checker:edit', call: () => pos.savePriceProduct({ name: 'Goma', price: 5 }) },
  'prices:delete': { access: 'price-checker:edit', call: () => pos.deletePriceProduct(9999) },
  'sales:availableProducts': { access: 'sales:view', call: () => pos.listAvailableProducts() },
  'sales:register': { access: 'sales:edit', call: () => pos.registerSale({ items: [{ id: 1, quantity: 1 }], amountPaid: 100 }) },
  'cashCut:shiftData': { access: 'cash-cut:view', call: () => pos.getShiftData() },
  'cashCut:history': { access: 'cash-cut:view', call: () => pos.listCashCuts() },
  'cashCut:ticketItems': { access: 'cash-cut:view', call: () => pos.getTicketItems(1) },
  'cashCut:close': { access: 'cash-cut:edit', call: () => pos.closeShift() },
  'cashCut:savePdf': { access: 'cash-cut:view', call: () => pos.savePdf() },
};
const PUBLIC_CHANNELS = ['auth:login', 'auth:logout'];
const DENIED = /Debes iniciar sesión|No autorizado|No tienes permiso/;
const MODULES = ['inventory', 'sales', 'cash-cut', 'price-checker'];

const channels = Object.entries(CHANNELS).map(([name, info]) => ({ name, ...info }));
const moduleChannels = channels.filter((channel) => channel.access.includes(':'));
const editChannels = moduleChannels.filter((channel) => channel.access.endsWith(':edit'));
const viewChannels = moduleChannels.filter((channel) => channel.access.endsWith(':view'));
const adminChannels = channels.filter((channel) => channel.access === 'admin');

let pos;

function levelForAll(level) {
  return Object.fromEntries(MODULES.map((id) => [id, level]));
}

beforeAll(async () => {
  pos = await startBackend();
  await pos.login('1234');
  for (const id of MODULES) await pos.activateModule(id);
  await createUserWithAccess('Nadie', '1000');
  await createUserWithAccess('Lector', '2000', levelForAll('view'));
  await createUserWithAccess('Editor', '3000', levelForAll('edit'));
});

afterAll(() => {
  stopBackend();
});

describe('access to every channel', () => {
  it('has a declared access level for each registered channel', () => {
    const declared = [...Object.keys(CHANNELS), ...PUBLIC_CHANNELS];
    expect(registeredChannels().sort()).toEqual(declared.sort());
  });

  describe('without a session', () => {
    beforeAll(() => pos.logout());
    it.each(channels)('$name is rejected', async ({ call }) => {
      await expect(call()).rejects.toThrow(DENIED);
    });
  });

  it('a failed login closes the previous session', async () => {
    await pos.login('1234');
    expect((await pos.login('0000')).ok).toBe(false);
    for (const { call } of channels) await expect(call()).rejects.toThrow(DENIED);
  });

  describe('with a user without permissions', () => {
    beforeAll(() => pos.login('1000'));
    it.each(moduleChannels)('$name is rejected', async ({ call }) => {
      await expect(call()).rejects.toThrow(/No tienes permiso/);
    });
  });

  describe('with a read-only user', () => {
    beforeAll(() => pos.login('2000'));
    it.each(editChannels)('$name is rejected', async ({ call }) => {
      await expect(call()).rejects.toThrow(/No tienes permiso/);
    });
    it.each(viewChannels)('$name is allowed', async ({ call }) => {
      await expect(call()).resolves.toBeDefined();
    });
  });

  describe('with a user that can edit every module', () => {
    beforeAll(() => pos.login('3000'));
    it.each(adminChannels)('$name is still only for the administrator', async ({ call }) => {
      await expect(call()).rejects.toThrow(/No autorizado/);
    });
  });

  it('a user with edit permission can add products, sell and close the shift', async () => {
    await pos.login('3000');
    for (const { call } of editChannels) await expect(call()).resolves.toBeDefined();

    expect((await pos.listInventory())[0].stock).toBe(4);
    expect(await pos.listCashCuts()).toMatchObject([{ total_tickets: 1, total_income: 10 }]);
  });

  it('the administrator can use every administration channel', async () => {
    await pos.login('1234');
    for (const { call } of adminChannels) await expect(call()).resolves.toBeDefined();
    expect((await pos.listUsers()).map((u) => u.name)).toContain('Eva');
  });
});

describe('session', () => {
  it('the access map uses the role of the session, not the one the screen sends', async () => {
    const adminRoleId = 1;
    await pos.login('1000');
    expect(await pos.getAccessMap(adminRoleId, ['sales'])).toEqual({ sales: 'none' });
  });

  it('never sends the PIN hash to the screens', async () => {
    const login = await pos.login('1234');
    const users = await pos.listUsers();
    expect(JSON.stringify([login, users])).not.toMatch(/pin_/);
  });

  it('each user changes only their own PIN', async () => {
    await pos.login('1000');
    expect(await pos.changePin('1000', '1001')).toEqual({ ok: true });
    expect((await pos.login('1001')).user.name).toBe('Nadie');
    expect((await pos.login('2000')).user.name).toBe('Lector');
  });
});

describe('cash cut PDF', () => {
  const cut = { cut_date: '2026-12-13 10:00', total_tickets: 2, total_income: 51 };
  const products = [{ product_name: 'Cuaderno', total_quantity: 2, total_amount: 51 }];

  beforeEach(async () => {
    electronState.saveDialogAnswer = {};
    electronState.printError = null;
    await pos.login('1234');
  });

  it('writes the file where the user chose', async () => {
    const filePath = path.join(electronState.userData, 'corte.pdf');
    electronState.saveDialogAnswer = { filePath };

    expect(await pos.savePdf(cut, products)).toEqual({ success: true, path: filePath });
    expect(fs.readFileSync(filePath, 'utf-8')).toBe('%PDF-test');
    expect(electronState.lastReportHtml).toContain('2026-12-13 10:00');
    expect(electronState.lastReportHtml).toContain('<td>Cuaderno</td>');
    expect(electronState.lastReportHtml).toContain('$51.00');
  });

  it('saves nothing if the user cancels, and uses default values without data', async () => {
    expect(await pos.savePdf()).toEqual({ success: false });
    expect(electronState.lastReportHtml).toContain('Turno Actual en Proceso');
    expect(electronState.lastReportHtml).toContain('Sin productos registrados');
  });

  it('reports the error if the PDF cannot be generated', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    electronState.printError = new Error('sin memoria');
    expect(await pos.savePdf(cut, products)).toEqual({ success: false, error: 'sin memoria' });
    log.mockRestore();
  });
});

describe('application window', () => {
  it('isolates the screens from Node and loads the preload', () => {
    const { webPreferences } = electronState.openWindows[0].options;
    expect(webPreferences).toMatchObject({ contextIsolation: true, nodeIntegration: false });
    expect(fs.existsSync(webPreferences.preload)).toBe(true);
  });

  it('opens the window again only if none is open', () => {
    electronState.openWindows = [];
    emitAppEvent('activate');
    emitAppEvent('activate');
    expect(electronState.openWindows).toHaveLength(1);
    expect(electronState.openWindows[0].url).toBe('http://localhost:5173');
  });

  it('quits when every window is closed, except on macOS', () => {
    const platform = vi.spyOn(process, 'platform', 'get');
    platform.mockReturnValue('win32');
    emitAppEvent('window-all-closed');
    expect(electronState.quitCalls).toBe(1);

    platform.mockReturnValue('darwin');
    emitAppEvent('window-all-closed');
    expect(electronState.quitCalls).toBe(1);
    platform.mockRestore();
  });
});
