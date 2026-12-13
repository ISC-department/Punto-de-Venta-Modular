// Shared types of the data that travels between the screens and the main process.

export type Nivel = 'ninguno' | 'ver' | 'editar';
export type Accesos = Record<string, Nivel>;

export interface Modulo {
  id: string;
  nombre: string;
  descripcion: string;
  icono?: string;
  version: string;
}

export interface Usuario {
  id: number;
  nombre: string;
  id_rol: number;
  rol: string;
  es_admin: number;
}

export type ResultadoLogin =
  | { ok: true; usuario: Usuario }
  | { ok: false; bloqueado: true; segundos: number }
  | { ok: false; bloqueado?: false; intentosRestantes: number };

export interface UsuarioRegistrado {
  id: number;
  nombre: string;
  activo: number;
  id_rol: number;
  rol: string;
}

export interface Rol {
  id: number;
  nombre: string;
  es_admin: number;
}

export interface Permiso {
  id_modulo: string;
  nivel: Nivel;
}

export interface ProductoAlmacen {
  id: number;
  codigo_barras: string;
  nombre: string;
  stock_actual: number;
  stock_minimo: number;
  precio_venta: number;
}

export interface ProductoChecador {
  id: number;
  codigo: string | null;
  nombre: string;
  precio: number;
}

export type ResultadoBusqueda = Omit<ProductoChecador, 'id'>;

// Values of the product form. The main process converts and validates them.
export interface FormularioDatos {
  codigo: string;
  nombre: string;
  stock: string | number;
  minimo: string | number;
  precio: string | number;
}

export interface Ticket {
  id: number;
  total: number;
  pago_con: number;
  cambio: number;
  creado_en: string;
}

export interface DetalleTicket {
  id: number;
  nombre_producto: string;
  cantidad: number;
  subtotal: number;
}

export interface Acumulado {
  nombre_producto: string;
  total_vendidos: number;
  total_generado: number;
}

export interface Corte {
  id: number;
  fecha_corte: string;
  total_tickets: number;
  ingreso_total: number;
  detalle_productos: string | null;
}

export type DatosReporte = Partial<Pick<Corte, 'fecha_corte' | 'total_tickets' | 'ingreso_total'>>;

// The functions that electron/preload.js exposes as window.pos.
export interface ApiPos {
  obtenerCatalogoModulos(): Promise<Modulo[]>;
  obtenerModulosActivos(): Promise<string[]>;
  activarModulo(idModulo: string): Promise<unknown>;
  desactivarModulo(idModulo: string): Promise<unknown>;

  iniciarSesion(pin: string): Promise<ResultadoLogin>;
  cerrarSesion(): Promise<boolean>;

  almacenListar(): Promise<ProductoAlmacen[]>;
  almacenGuardar(datos: FormularioDatos & { id?: number }): Promise<unknown>;
  almacenEliminar(id: number): Promise<unknown>;

  checadorBuscar(texto: string): Promise<ResultadoBusqueda[]>;
  checadorListarTodos(): Promise<ProductoChecador[]>;
  checadorGuardar(datos: { id?: number; codigo?: string; nombre: string; precio: string | number }): Promise<unknown>;
  checadorEliminar(id: number): Promise<unknown>;

  ventasProductosDisponibles(): Promise<ProductoAlmacen[]>;
  ventasRegistrar(datos: { items: { id: number; cantidad: number }[]; pagoCon: number }): Promise<{ ventaId: number; total: number; cambio: number }>;

  corteDatosDelTurno(): Promise<{ tickets: Ticket[]; acumulados: Acumulado[] }>;
  corteHistorial(): Promise<Corte[]>;
  corteDetalleTicket(idVenta: number): Promise<DetalleTicket[]>;
  corteRealizar(): Promise<unknown>;
  guardarPDF(datos: DatosReporte, productos: Acumulado[]): Promise<{ success: boolean; path?: string; error?: string }>;

  admin: {
    listarUsuarios(): Promise<UsuarioRegistrado[]>;
    crearUsuario(datos: { nombre: string; pin: string; idRol: number }): Promise<unknown>;
    cambiarActivoUsuario(idUsuario: number, activo: number): Promise<unknown>;
    listarRoles(): Promise<Rol[]>;
    crearRol(nombre: string): Promise<unknown>;
    listarPermisosDeRol(idRol: number): Promise<Permiso[]>;
    asignarPermiso(idRol: number, idModulo: string, nivel: Nivel): Promise<unknown>;
    mapaDeAccesos(idRol: number, idsModulos: string[]): Promise<Accesos>;
  };
}
