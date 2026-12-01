import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  initDatabase,
  listarModulosActivos,
  activarModulo,
  desactivarModulo,
  ejecutarConsulta,
  iniciarSesionPorPin,
  listarUsuarios,
  crearUsuario,
  cambiarActivoUsuario,
  listarRoles,
  crearRol,
  listarPermisosDeRol,
  asignarPermiso,
  mapaDeAccesos,
  nivelDeAcceso,
  listTableNames,
  createSale,
} from './db.js';
import { listarModulosDisponibles, obtenerManifiesto } from './moduleLoader.js';
import { validateQuery } from './queryGuard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const esDev = !app.isPackaged;

let ventanaPrincipal;

let currentUser = null;
let currentModuleId = null;

function requireSession() {
  if (currentUser === null) {
    throw new Error('You must log in first');
  }
}

function requireAdmin() {
  requireSession();
  if (currentUser.es_admin !== 1) {
    throw new Error('Not authorized: administrator role required');
  }
}

function getModuleLevel(moduleId) {
  if (!listarModulosActivos().includes(moduleId)) {
    return 'ninguno';
  }
  return nivelDeAcceso(currentUser.id_rol, moduleId);
}

function crearVentana() {
  ventanaPrincipal = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      // Usamos app.getAppPath() para asegurar que encuentre el archivo raíz sin importar el entorno
      preload: path.join(app.getAppPath(), 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (esDev) {
    ventanaPrincipal.loadURL('http://localhost:5173');
    ventanaPrincipal.webContents.openDevTools();
  } else {
    ventanaPrincipal.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  initDatabase(app.getPath('userData'));
  crearVentana();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) crearVentana();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('modulos:catalogo', () => {
  requireSession();
  return listarModulosDisponibles();
});

ipcMain.handle('modulos:activos', () => {
  requireSession();
  return listarModulosActivos();
});

ipcMain.handle('modulos:activar', (_event, moduleId) => {
  requireAdmin();
  return activarModulo(moduleId);
});

ipcMain.handle('modulos:desactivar', (_event, moduleId) => {
  requireAdmin();
  if (currentModuleId === moduleId) {
    currentModuleId = null;
  }
  return desactivarModulo(moduleId);
});

ipcMain.handle('modules:open', (_event, moduleId) => {
  requireSession();
  if (moduleId === null) {
    currentModuleId = null;
    return { ok: true };
  }
  if (getModuleLevel(moduleId) === 'ninguno') {
    throw new Error('Not authorized to open this module');
  }
  currentModuleId = moduleId;
  return { ok: true };
});

ipcMain.handle('db:consulta', (_event, { sql, params }) => {
  requireSession();
  if (currentModuleId === null) {
    throw new Error('No module is open');
  }

  const level = getModuleLevel(currentModuleId);
  if (level === 'ninguno') {
    throw new Error('Not authorized to use this module');
  }

  const manifest = obtenerManifiesto(currentModuleId);
  validateQuery(sql, level, manifest?.tables, listTableNames());
  return ejecutarConsulta(sql, Array.isArray(params) ? params : []);
});

ipcMain.handle('sales:create', (_event, { items, paidWith }) => {
  requireSession();
  if (getModuleLevel('Ventas') !== 'editar') {
    throw new Error('Not authorized to register sales');
  }
  return createSale(items, paidWith);
});

ipcMain.handle('auth:iniciarSesion', (_event, pin) => {
  currentModuleId = null;
  if (typeof pin !== 'string' || !/^\d{1,6}$/.test(pin)) {
    currentUser = null;
    return { ok: false };
  }

  const result = iniciarSesionPorPin(pin);
  currentUser = result.ok ? result.usuario : null;
  return result;
});

ipcMain.handle('auth:logout', () => {
  currentUser = null;
  currentModuleId = null;
  return { ok: true };
});

ipcMain.handle('admin:listarUsuarios', () => {
  requireAdmin();
  return listarUsuarios();
});
ipcMain.handle('admin:crearUsuario', (_event, data) => {
  requireAdmin();
  const name = typeof data?.nombre === 'string' ? data.nombre.trim() : '';
  if (name === '' || name.length > 50) {
    throw new Error('Invalid user name');
  }
  if (typeof data.pin !== 'string' || !/^\d{4,6}$/.test(data.pin)) {
    throw new Error('The PIN must have 4 to 6 digits');
  }
  return crearUsuario({ nombre: name, pin: data.pin, idRol: data.idRol });
});
ipcMain.handle('admin:cambiarActivoUsuario', (_event, { idUsuario, activo }) => {
  requireAdmin();
  return cambiarActivoUsuario(idUsuario, activo);
});
ipcMain.handle('admin:listarRoles', () => {
  requireAdmin();
  return listarRoles();
});
ipcMain.handle('admin:crearRol', (_event, name) => {
  requireAdmin();
  return crearRol(name);
});
ipcMain.handle('admin:listarPermisosDeRol', (_event, roleId) => {
  requireAdmin();
  return listarPermisosDeRol(roleId);
});
ipcMain.handle('admin:asignarPermiso', (_event, { idRol, idModulo, nivel }) => {
  requireAdmin();
  if (!['ninguno', 'ver', 'editar'].includes(nivel)) {
    throw new Error('Invalid access level');
  }
  return asignarPermiso(idRol, idModulo, nivel);
});
ipcMain.handle('admin:mapaDeAccesos', (_event, { idsModulos }) => {
  requireSession();
  return mapaDeAccesos(currentUser.id_rol, idsModulos);
});

// --- Exportación a PDF para la USB de los vendedores ---
ipcMain.handle('solicitar-guardar-pdf', async (event, datosCorte = {}, listaProductos = []) => {
  requireSession();
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    
    // Aseguramos valores por defecto si alguna propiedad viene vacía/indefinida
    const fechaCorteStr = datosCorte.fecha_corte || 'Turno Actual en Proceso';
    const totalTicketsVal = datosCorte.total_tickets !== undefined ? datosCorte.total_tickets : 0;
    const ingresoTotalVal = datosCorte.ingreso_total !== undefined ? datosCorte.ingreso_total : 0;
    
    // 1. Crear una ventana de fondo oculta para renderizar el reporte
    const ventanaOculta = new BrowserWindow({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true }
    });

    // 2. Construir el HTML del reporte de manera limpia
    const htmlContenido = `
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
            <p><strong>Identificador / Fecha del Corte:</strong> ${fechaCorteStr}</p>
            <p><strong>Total de Tickets Emitidos:</strong> ${totalTicketsVal}</p>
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
                listaProductos.length === 0 
                  ? '<tr><td colspan="3" class="text-center">Sin productos registrados en este turno.</td></tr>' 
                  : listaProductos.map(p => `
                    <tr>
                      <td>${p.nombre_producto}</td>
                      <td class="text-center">${p.total_vendidos} un.</td>
                      <td class="text-right">$${Number(p.total_generado).toFixed(2)}</td>
                    </tr>
                  `).join('')
              }
            </tbody>
          </table>
          <div class="total-box">
            Ingreso Total Acumulado: $${Number(ingresoTotalVal).toFixed(2)}
          </div>
        </body>
      </html>
    `;

    await ventanaOculta.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContenido)}`);

    // 3. Generar el PDF desde la ventana oculta
    const pdfData = await ventanaOculta.webContents.printToPDF({ 
      printBackground: true,
      pageSize: 'A4'
    });

    ventanaOculta.close();

    // 4. Abrir el diálogo nativo de Linux para elegir la USB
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
    console.error('Error al generar PDF:', error);
    return { success: false, error: error.message };
  }
});