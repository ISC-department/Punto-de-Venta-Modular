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
} from './db.js';
import {
  almacenListar, almacenGuardar, almacenEliminar,
  checadorBuscar, checadorListarTodos, checadorGuardar, checadorEliminar,
  ventasProductosDisponibles, ventasRegistrar,
  corteDatosDelTurno, corteHistorial, corteDetalleTicket, corteRealizar,
} from './servicios.js';
import { listarModulosDisponibles } from './moduleLoader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// POS_E2E=1 makes the E2E tests load the built files (dist/) instead of the Vite dev server.
const esDev = !app.isPackaged && process.env.POS_E2E !== '1';

let ventanaPrincipal;

// Logged-in user. It lives in the main process so that
// the interface cannot falsely claim that the user is an administrator.
let usuarioActual = null;

function exigirAdmin() {
  if (usuarioActual === null || usuarioActual.es_admin !== 1) {
    throw new Error('No autorizado: se requiere rol de administrador');
  }
}

// Returns true if there is a session and the role has the required module access level.
function tieneNivel(idModulo, nivelNecesario) {
  if (usuarioActual === null) return false;
  const nivel = nivelDeAcceso(usuarioActual.id_rol, idModulo);
  if (nivelNecesario === 'ver') return nivel === 'ver' || nivel === 'editar';
  return nivel === 'editar';
}

function exigirNivel(idModulo, nivelNecesario) {
  if (usuarioActual === null) throw new Error('Debes iniciar sesion');
  if (!tieneNivel(idModulo, nivelNecesario)) {
    throw new Error('No tienes permiso para esta operacion');
  }
}

// The price checker is available from its own module and from Inventory's checker mode.
function exigirChecador(nivelNecesario) {
  if (usuarioActual === null) throw new Error('Debes iniciar sesion');
  if (!tieneNivel('checador-precios', nivelNecesario) && !tieneNivel('Almacen', nivelNecesario)) {
    throw new Error('No tienes permiso para esta operacion');
  }
}

// Escape special characters so text is not interpreted as HTML.
function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function crearVentana() {
  ventanaPrincipal = new BrowserWindow({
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

// --- Bridge between the React core and the file system/database ---

// Returns the module catalog from /src/modules (whether active or inactive)
ipcMain.handle('modulos:catalogo', () => listarModulosDisponibles());

// Returns only the IDs of modules that are active in this business
ipcMain.handle('modulos:activos', () => listarModulosActivos());

// Activates a module: runs its schema.sql (if present) and marks it as active
ipcMain.handle('modulos:activar', (_evento, idModulo) => {
  exigirAdmin();
  return activarModulo(idModulo);
});

// Deactivates a module (it keeps the data and only hides it from the dashboard)
ipcMain.handle('modulos:desactivar', (_evento, idModulo) => {
  exigirAdmin();
  return desactivarModulo(idModulo);
});

// Generic query so each module can use its own table.
// Blocks system tables and dangerous commands.
ipcMain.handle('db:consulta', (_evento, { sql, params }) => {
  if (usuarioActual === null) {
    throw new Error('Debes iniciar sesion');
  }

  const texto = sql.toLowerCase();
  const prohibidas = ['usuarios', 'roles', 'permisos', 'drop ', 'alter ', 'pragma', 'attach', 'sqlite_master'];
  for (let i = 0; i < prohibidas.length; i++) {
    if (texto.includes(prohibidas[i])) {
      throw new Error('Consulta no permitida');
    }
  }
  return ejecutarConsulta(sql, params);
});

// --- Authentication ---
// Store the signed-in user in the main process
ipcMain.handle('auth:iniciarSesion', (_evento, pin) => {
  const resultado = iniciarSesionPorPin(pin);
  if (resultado.ok) {
    usuarioActual = resultado.usuario;
  } else {
    usuarioActual = null;
  }
  return resultado;
});

ipcMain.handle('auth:cerrarSesion', () => {
  usuarioActual = null;
  return true;
});

// --- Administration: users, roles, and permissions ---
ipcMain.handle('admin:listarUsuarios', () => listarUsuarios());
ipcMain.handle('admin:crearUsuario', (_evento, datos) => {
  exigirAdmin();
  return crearUsuario(datos);
});
ipcMain.handle('admin:cambiarActivoUsuario', (_evento, { idUsuario, activo }) => {
  exigirAdmin();
  return cambiarActivoUsuario(idUsuario, activo);
});
ipcMain.handle('admin:listarRoles', () => listarRoles());
ipcMain.handle('admin:crearRol', (_evento, nombre) => {
  exigirAdmin();
  return crearRol(nombre);
});
ipcMain.handle('admin:listarPermisosDeRol', (_evento, idRol) => listarPermisosDeRol(idRol));
ipcMain.handle('admin:asignarPermiso', (_evento, { idRol, idModulo, nivel }) => {
  exigirAdmin();
  return asignarPermiso(idRol, idModulo, nivel);
});
ipcMain.handle('admin:mapaDeAccesos', (_evento, { idRol, idsModulos }) =>
  mapaDeAccesos(idRol, idsModulos)
);

// --- Module services (replacing free-form SQL) ---
ipcMain.handle('almacen:listar', () => {
  exigirNivel('Almacen', 'ver');
  return almacenListar();
});
ipcMain.handle('almacen:guardar', (_evento, datos) => {
  exigirNivel('Almacen', 'editar');
  return almacenGuardar(datos);
});
ipcMain.handle('almacen:eliminar', (_evento, id) => {
  exigirNivel('Almacen', 'editar');
  return almacenEliminar(id);
});

ipcMain.handle('checador:buscar', (_evento, texto) => {
  exigirNivel('checador-precios', 'ver');
  return checadorBuscar(texto);
});
ipcMain.handle('checador:listarTodos', () => {
  exigirChecador('ver');
  return checadorListarTodos();
});
ipcMain.handle('checador:guardar', (_evento, datos) => {
  exigirChecador('editar');
  return checadorGuardar(datos);
});
ipcMain.handle('checador:eliminar', (_evento, id) => {
  exigirChecador('editar');
  return checadorEliminar(id);
});

ipcMain.handle('ventas:productosDisponibles', () => {
  exigirNivel('Ventas', 'ver');
  return ventasProductosDisponibles();
});
ipcMain.handle('ventas:registrar', (_evento, datos) => {
  exigirNivel('Ventas', 'editar');
  return ventasRegistrar(datos);
});

ipcMain.handle('corte:datosDelTurno', () => {
  exigirNivel('CorteCaja', 'ver');
  return corteDatosDelTurno();
});
ipcMain.handle('corte:historial', () => {
  exigirNivel('CorteCaja', 'ver');
  return corteHistorial();
});
ipcMain.handle('corte:detalleTicket', (_evento, idVenta) => {
  exigirNivel('CorteCaja', 'ver');
  return corteDetalleTicket(idVenta);
});
ipcMain.handle('corte:realizar', () => {
  exigirNivel('CorteCaja', 'editar');
  return corteRealizar();
});

// --- PDF export for vendor USB drives ---
ipcMain.handle('solicitar-guardar-pdf', async (event, datosCorte = {}, listaProductos = []) => {
  exigirNivel('CorteCaja', 'ver');
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    
    // Ensure default values if a property is empty or undefined
    const fechaCorteStr = datosCorte.fecha_corte || 'Turno Actual en Proceso';
    const totalTicketsVal = datosCorte.total_tickets !== undefined ? datosCorte.total_tickets : 0;
    const ingresoTotalVal = datosCorte.ingreso_total !== undefined ? datosCorte.ingreso_total : 0;
    
    // 1. Create a hidden background window to render the report
    const ventanaOculta = new BrowserWindow({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true }
    });

    // 2. Build the report HTML cleanly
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

    // 3. Generate the PDF from the hidden window
    const pdfData = await ventanaOculta.webContents.printToPDF({ 
      printBackground: true,
      pageSize: 'A4'
    });

    ventanaOculta.close();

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