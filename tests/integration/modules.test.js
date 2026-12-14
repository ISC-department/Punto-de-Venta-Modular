import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  activateModule,
  deactivateModule,
  listActiveModules,
  getDb,
} from '../../electron/db.js';
import { listAvailableModules, getManifest } from '../../electron/moduleLoader.js';
import { searchPrices } from '../../electron/services.js';
import { createTestDb, removeTestDb } from '../helpers/testDb.js';

let folder;

beforeAll(() => {
  folder = createTestDb();
});

afterAll(() => {
  removeTestDb(folder);
});

function tableExists(name) {
  const row = getDb()
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name);
  return row !== undefined;
}

describe('module catalog', () => {
  it('lists the real modules and hides the template folder', () => {
    const ids = listAvailableModules().map((m) => m.id);
    expect(ids).toContain('inventory');
    expect(ids).toContain('sales');
    expect(ids).toContain('cash-cut');
    expect(ids).toContain('price-checker');
    expect(ids).not.toContain('_template');
  });

  it('reads the manifest and the schema of a module', () => {
    const manifest = getManifest('inventory');
    expect(manifest.name).toBeTruthy();
    expect(manifest.schemaSql).toContain('inv_products');
  });

  it('returns null for a module that does not exist', () => {
    expect(getManifest('missing-module')).toBeNull();
  });
});

describe('activate and deactivate', () => {
  it('creates the module tables the first time it is activated', () => {
    expect(tableExists('inv_products')).toBe(false);
    const result = activateModule('inventory');
    expect(result.ok).toBe(true);
    expect(tableExists('inv_products')).toBe(true);
    expect(listActiveModules()).toContain('inventory');
  });

  it('is idempotent: activating twice does nothing the second time', () => {
    const result = activateModule('inventory');
    expect(result.ok).toBe(true);
    expect(result.alreadyActive).toBe(true);
  });

  it('refuses a module that does not exist', () => {
    const result = activateModule('missing-module');
    expect(result.ok).toBe(false);
  });

  it('deactivating hides the module but keeps its data', () => {
    getDb()
      .prepare("INSERT INTO inv_products (barcode, name) VALUES ('X', 'Dato')")
      .run();
    deactivateModule('inventory');
    expect(listActiveModules()).not.toContain('inventory');

    activateModule('inventory');
    const rows = getDb().prepare('SELECT * FROM inv_products').all();
    expect(rows.length).toBe(1);
  });
});

describe('dependencies between modules', () => {
  it('every required module exists in the catalog', () => {
    const catalog = listAvailableModules();
    const ids = catalog.map((m) => m.id);
    for (const manifest of catalog) expect(ids).toEqual(expect.arrayContaining(manifest.requires));
  });

  it('refuses to activate a module if the one it requires is not active', () => {
    const result = activateModule('cash-cut');
    expect(result).toEqual({ ok: false, error: 'Corte de Caja necesita: Caja y Ventas. Actívalo primero.' });
    expect(listActiveModules()).not.toContain('cash-cut');
    expect(tableExists('sls_cash_cuts')).toBe(false);
  });

  it('refuses to deactivate a module while another active one requires it', () => {
    expect(activateModule('sales').ok).toBe(true);
    const result = deactivateModule('inventory');
    expect(result).toEqual({ ok: false, error: 'Lo necesita: Caja y Ventas. Desactívalo primero.' });
    expect(listActiveModules()).toContain('inventory');

    expect(deactivateModule('sales').ok).toBe(true);
    expect(deactivateModule('inventory').ok).toBe(true);
  });

  it('ignores active modules whose folder was deleted', () => {
    getDb().prepare("INSERT INTO active_modules (module_id) VALUES ('deleted-module')").run();
    expect(activateModule('inventory').ok).toBe(true);
    expect(deactivateModule('inventory').ok).toBe(true);
  });

  it('the price checker adds the inventory prices only while that module is active', () => {
    activateModule('price-checker');
    const names = () => searchPrices('').map((product) => product.name);
    expect(names()).toContain('Refresco 600ml');
    expect(names()).not.toContain('Dato');

    activateModule('inventory');
    expect(names()).toContain('Dato');
  });
});
