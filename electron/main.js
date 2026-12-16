import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  initDatabase,
  listActiveModules,
  activateModule,
  deactivateModule,
  loginWithPin,
  listUsers,
  createUser,
  setUserActive,
  listRoles,
  createRole,
  listRolePermissions,
  setPermission,
  getAccessMap,
  getAccessLevel,
  changePin,
} from './db.js';
import {
  listInventory, saveInventoryProduct, deleteInventoryProduct,
  searchPrices, listPriceProducts, savePriceProduct, deletePriceProduct,
  listAvailableProducts, registerSale,
  getShiftData, listCashCuts, getTicketItems, closeShift,
} from './services.js';
import { listAvailableModules } from './moduleLoader.js';
import { createLimiter } from './loginLimiter.js';
import { createGuards } from './guards.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// POS_E2E=1 makes the E2E tests load the built files (dist/) instead of the Vite dev server.
const isDev = !app.isPackaged && process.env.POS_E2E !== '1';

let mainWindow;

// Logged-in user. It lives in the main process so that
// the interface cannot falsely claim that the user is an administrator.
let currentUser = null;

const attemptLogin = createLimiter();
// Failed PIN changes are never forgiven by a success, so PINs in use cannot be guessed.
const tryPinChange = createLimiter(Date.now, { resetOnSuccess: false });

const { requireSession, requireAdmin, requireAccess, requirePriceChecker } =
  createGuards(() => currentUser, getAccessLevel);

// Escape special characters so text is not interpreted as HTML.
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      // Use app.getAppPath() to find the root file regardless of the environment
      preload: path.join(app.getAppPath(), 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  initDatabase(app.getPath('userData'));
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// --- Bridge between the React core and the file system/database ---

// Returns the module catalog from /src/modules (whether active or inactive)
ipcMain.handle('modules:catalog', () => {
  requireSession();
  return listAvailableModules();
});

// Returns only the IDs of modules that are active in this business
ipcMain.handle('modules:active', () => {
  requireSession();
  return listActiveModules();
});

// Activates a module: runs its schema.sql (if present) and marks it as active
ipcMain.handle('modules:activate', (_event, moduleId) => {
  requireAdmin();
  return activateModule(moduleId);
});

// Deactivates a module (it keeps the data and only hides it from the dashboard)
ipcMain.handle('modules:deactivate', (_event, moduleId) => {
  requireAdmin();
  return deactivateModule(moduleId);
});

// --- Authentication ---
// Store the signed-in user in the main process
ipcMain.handle('auth:login', (_event, pin) => {
  const result = attemptLogin(() => loginWithPin(String(pin)));
  if (result.ok) {
    currentUser = result.user;
  } else {
    currentUser = null;
  }
  return result;
});

ipcMain.handle('auth:logout', () => {
  currentUser = null;
  return true;
});

// Users can only change their own PIN: the user id comes from the session.
ipcMain.handle('auth:changePin', (_event, { currentPin, newPin }) => {
  const user = requireSession();
  return tryPinChange(() => changePin(user.id, String(currentPin), String(newPin)));
});

// --- Administration: users, roles, and permissions ---
ipcMain.handle('admin:listUsers', () => {
  requireAdmin();
  return listUsers();
});
ipcMain.handle('admin:createUser', (_event, data) => {
  requireAdmin();
  return createUser(data);
});
ipcMain.handle('admin:setUserActive', (_event, { userId, active }) => {
  requireAdmin();
  return setUserActive(userId, active);
});
ipcMain.handle('admin:listRoles', () => {
  requireAdmin();
  return listRoles();
});
ipcMain.handle('admin:createRole', (_event, name) => {
  requireAdmin();
  return createRole(name);
});
ipcMain.handle('admin:listRolePermissions', (_event, roleId) => {
  requireAdmin();
  return listRolePermissions(roleId);
});
ipcMain.handle('admin:setPermission', (_event, { roleId, moduleId, level }) => {
  requireAdmin();
  return setPermission(roleId, moduleId, level);
});
// The role comes from the session, so nobody can ask for another role's access map.
ipcMain.handle('admin:getAccessMap', (_event, { moduleIds }) => {
  const user = requireSession();
  return getAccessMap(user.role_id, moduleIds);
});

// --- Module services (replacing free-form SQL) ---
ipcMain.handle('inventory:list', () => {
  requireAccess('inventory', 'view');
  return listInventory();
});
ipcMain.handle('inventory:save', (_event, data) => {
  requireAccess('inventory', 'edit');
  return saveInventoryProduct(data);
});
ipcMain.handle('inventory:delete', (_event, id) => {
  requireAccess('inventory', 'edit');
  return deleteInventoryProduct(id);
});

ipcMain.handle('prices:search', (_event, text) => {
  requireAccess('price-checker', 'view');
  return searchPrices(text);
});
ipcMain.handle('prices:list', () => {
  requirePriceChecker('view');
  return listPriceProducts();
});
ipcMain.handle('prices:save', (_event, data) => {
  requirePriceChecker('edit');
  return savePriceProduct(data);
});
ipcMain.handle('prices:delete', (_event, id) => {
  requirePriceChecker('edit');
  return deletePriceProduct(id);
});

ipcMain.handle('sales:availableProducts', () => {
  requireAccess('sales', 'view');
  return listAvailableProducts();
});
ipcMain.handle('sales:register', (_event, data) => {
  requireAccess('sales', 'edit');
  return registerSale(data);
});

ipcMain.handle('cashCut:shiftData', () => {
  requireAccess('cash-cut', 'view');
  return getShiftData();
});
ipcMain.handle('cashCut:history', () => {
  requireAccess('cash-cut', 'view');
  return listCashCuts();
});
ipcMain.handle('cashCut:ticketItems', (_event, saleId) => {
  requireAccess('cash-cut', 'view');
  return getTicketItems(saleId);
});
ipcMain.handle('cashCut:close', () => {
  requireAccess('cash-cut', 'edit');
  return closeShift();
});

// --- PDF export for vendor USB drives ---
ipcMain.handle('cashCut:savePdf', async (event, cutData = {}, products = []) => {
  requireAccess('cash-cut', 'view');
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    
    // Ensure default values if a property is empty or undefined
    const cutDateText = cutData.cut_date || 'Turno Actual en Proceso';
    const totalTickets = cutData.total_tickets !== undefined ? cutData.total_tickets : 0;
    const totalIncome = cutData.total_income !== undefined ? cutData.total_income : 0;
    
    // 1. Create a hidden background window to render the report
    const hiddenWindow = new BrowserWindow({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true }
    });

    // 2. Build the report HTML cleanly
    const reportHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <title>Reporte de Corte de Caja</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 30px; color: #333; }
            h2, h3 { text-align: center; margin: 0 0 10px 0; color: #111; }
            .info { margin-bottom: 25px; font-size: 14px; border-bottom: 2px solid #eee; padding-bottom: 12px; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th, td { border: 1px solid #ccc; padding: 10px; text-align: left; font-size: 13px; }
            th { background-color: #f4f4f4; }
            .text-right { text-align: right; }
            .text-center { text-align: center; }
            .total-box { margin-top: 25px; text-align: right; font-size: 18px; font-weight: bold; color: #28a745; }
          </style>
        </head>
        <body>
          <h2>POS Modular - Reporte Oficial de Corte de Caja</h2>
          <div class="info">
            <p><strong>Identificador / Fecha del Corte:</strong> ${cutDateText}</p>
            <p><strong>Total de Tickets Emitidos:</strong> ${totalTickets}</p>
          </div>
          <h3>Desglose de Productos Desplazados (Almacén)</h3>
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th class="text-center">Cant. Vendida</th>
                <th class="text-right">Total Generado</th>
              </tr>
            </thead>
            <tbody>
              ${
                products.length === 0 
                  ? '<tr><td colspan="3" class="text-center">Sin productos registrados en este turno.</td></tr>' 
                  : products.map(p => `
                    <tr>
                      <td>${p.product_name}</td>
                      <td class="text-center">${p.total_quantity} un.</td>
                      <td class="text-right">$${Number(p.total_amount).toFixed(2)}</td>
                    </tr>
                  `).join('')
              }
            </tbody>
          </table>
          <div class="total-box">
            Ingreso Total Acumulado: $${Number(totalIncome).toFixed(2)}
          </div>
        </body>
      </html>
    `;

    await hiddenWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(reportHtml)}`);

    // 3. Generate the PDF from the hidden window
    const pdfData = await hiddenWindow.webContents.printToPDF({ 
      printBackground: true,
      pageSize: 'A4'
    });

    hiddenWindow.close();

    // 4. Open the native save dialog to choose the destination
    const { filePath } = await dialog.showSaveDialog(win, {
      title: 'Guardar Corte de Caja en PDF',
      defaultPath: `CorteDeCaja_${new Date().toISOString().slice(0, 10)}.pdf`,
      filters: [{ name: 'Archivos PDF', extensions: ['pdf'] }]
    });

    if (filePath) {
      fs.writeFileSync(filePath, pdfData);
      return { success: true, path: filePath };
    }
    return { success: false };
  } catch (error) {
    console.error('Error generating PDF:', error);
    return { success: false, error: error.message };
  }
});