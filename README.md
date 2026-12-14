# POS Modular

Cascarón de un punto de venta genérico para escritorio. La idea: un núcleo mínimo
(login del negocio, base de datos local, galería) y módulos independientes que se
activan o desactivan sin tocar el resto del sistema — Inventario, Ventas, Corte de caja,
Checador de precios, etc.

No usa servidores ni bases de datos remotas: todo vive en un archivo SQLite local,
junto a la app, en la carpeta de datos del usuario.

## Cómo correrlo

Necesitas [Node.js](https://nodejs.org) instalado (v18 o más nuevo).

```bash
npm install
npm run dev
```

Esto abre Vite (la interfaz) y Electron (la ventana de escritorio) al mismo tiempo.

Para generar el instalable de escritorio:

```bash
npm run dist
```

El instalable queda en la carpeta `release/`.

### Pruebas

```bash
npm test               # Integración (Vitest) sobre SQLite real
npm run test:coverage  # Integración con cobertura mínima de 90 %
npm run test:e2e       # Build + pruebas E2E (Playwright) sobre la app real
npm run typecheck      # Verificación de tipos
```

## Cómo está organizado

```
electron/          # El "backend" de escritorio: ventana, base de datos, IPC
  main.js           # Ventana, canales IPC y exportación de PDF
  preload.js        # Expone window.pos a la interfaz
  db.js             # Núcleo: negocio, usuarios, roles, permisos, módulos activos
  services.js       # Lógica y SQL de los módulos, con validaciones
  guards.js         # Verificación de sesión y permisos
  loginLimiter.js   # Bloqueo por intentos fallidos
  moduleLoader.js   # Lee module.json de cada carpeta en src/modules

src/
  types.ts           # Tipos compartidos (incluye la interfaz PosApi)
  core/              # El shell de la app: barra lateral, galería, registro de módulos
  modules/           # Un módulo = una carpeta aquí
    inventory/          # Almacén e Inventario
    sales/              # Caja y Ventas
    cash-cut/           # Corte de Caja
    price-checker/      # Checador de precios
    _template/          # Cópiala para crear un módulo nuevo

tests/
  integration/       # Pruebas con Vitest
  e2e/               # Pruebas con Playwright
```

### Módulos incluidos

| Módulo | Carpeta | Qué hace |
|---|---|---|
| Almacén e Inventario | `inventory` | Alta, edición y baja de productos, stock, mínimo y alertas de faltantes. Incluye un modo para el catálogo del checador. |
| Caja y Ventas | `sales` | Cobro con lector de código de barras, carrito, cambio y descuento automático de stock. |
| Corte de Caja | `cash-cut` | Tickets del turno, acumulado por producto, cierre de turno, historial y exportación a PDF. |
| Checador de precios | `price-checker` | Consulta de precios en su catálogo y en el del almacén. |

Algunos módulos necesitan a otro, y lo declaran en `requires` dentro de su `module.json`:
Ventas necesita Almacén, y Corte de Caja necesita Ventas. La app no deja activar un módulo
si falta el que necesita, ni desactivar uno que otro módulo activo está usando. Almacén y
Checador funcionan solos, y comparten sus catálogos si los dos están activos.

## Multiusuario y permisos por rol

El núcleo ahora pide iniciar sesión con un PIN numérico antes de mostrar nada.

- **Usuario de fábrica**: `Admin`, PIN `1234`. Cámbialo desde "Cambiar PIN" en la
  barra lateral en cuanto entren por primera vez (o crea un usuario nuevo y deshabilita este).
- **PIN**: de 4 a 6 dígitos, guardado con `scrypt` y salt. Dos usuarios no pueden compartir PIN.
- **Bloqueo por intentos**: 5 intentos fallidos bloquean el inicio de sesión 60 segundos.
  Aplica también al cambio de PIN.
- **Roles**: `Administrador` (acceso total automático a todo, no se configura) y
  `Cajero` (arranca sin permisos — hay que dárselos módulo por módulo).
- **Niveles por módulo**: `none`, `view`, `edit` (en pantalla: ninguno, ver, editar). Un módulo activo solo
  aparece en la barra lateral del usuario si su rol tiene al menos `view`.
- **Panel de Administración** (solo visible para el rol Administrador): crear
  usuarios, deshabilitarlos, crear roles nuevos, y asignar el nivel de cada rol
  sobre cada módulo.
- **Sesión y permisos en el proceso principal**: cada operación valida sesión y nivel
  de acceso antes de ejecutarse, así que la interfaz no puede saltárselo.

### Cómo un módulo usa el nivel de acceso

Dentro de cualquier `index.tsx` de un módulo:

```tsx
import { useNivelAcceso } from '../../core/ContextoAcceso';

export default function MiModulo() {
  const nivel = useNivelAcceso(); // 'view' o 'edit'
  const puedeEditar = nivel === 'edit';

  return (
    <div className="panel-modulo">
      {puedeEditar && <button>Guardar cambios</button>}
    </div>
  );
}
```

El núcleo ya garantiza que el componente del módulo solo se monta si el usuario
tiene al menos `view` — dentro del módulo solo hace falta decidir qué ocultar
cuando el nivel no llega a `edit`. Mira `src/modules/price-checker/index.tsx`
para un ejemplo real (oculta el formulario de agregar producto si es `view`).

## Cómo agregar un módulo nuevo

1. Copia la carpeta `src/modules/_template` y renómbrala (ej. `src/modules/delivery`).
2. Edita `module.json`: nombre, descripción, ícono (usa nombres de
   [Tabler Icons](https://tabler.io/icons), ej. `"ti-package"`). Si no puede funcionar sin
   otro módulo, pon su id en `requires` (ej. `["inventory"]`); si no, déjalo vacío.
3. Si tu módulo necesita guardar datos, define sus tablas en `schema.sql`.
   Usa un prefijo único para tus tablas (ej. `inv_productos`, `inv_movimientos`)
   para que nunca choquen con las de otro módulo.
4. Construye tu pantalla en `index.tsx`. Las pantallas no mandan SQL: para leer o escribir
   en tus tablas agrega una función en `electron/services.js`, regístrala en
   `electron/main.js` (con `requireAccess('tu-modulo', 'view' | 'edit')`), expónla en
   `electron/preload.js` y declara su tipo en `src/types.ts`.
5. Corre `npm run dev`. Tu módulo aparece automáticamente en la galería, listo para
   activarse. No hay que registrar nada a mano en el núcleo.

## Exportar el corte de caja a PDF

Desde el módulo Corte de Caja se puede guardar el turno actual o un corte del historial
como PDF, eligiendo la carpeta o la USB desde el diálogo nativo.

## Por qué esta arquitectura

- **El núcleo nunca conoce el contenido de un módulo.** Solo sabe su id, nombre e
  ícono (desde `module.json`) y si está activo o no (tabla `active_modules`).
  Las dependencias entre módulos también se declaran ahí (`requires`), no en el núcleo.
- **Activar un módulo corre su `schema.sql` una sola vez**, de forma automática.
  Desactivarlo solo lo oculta — tus datos siguen ahí si lo vuelves a activar.
- **Cada módulo es dueño de sus propias tablas.** No hay una tabla `productos`
  genérica compartida por todos; cada módulo prefija las suyas, evitando conflictos
  cuando dos negocios distintos activan combinaciones distintas de módulos.
- **La interfaz no manda SQL.** Llama funciones con nombre y el SQL parametrizado
  vive en `electron/services.js`. El precio de una venta se lee de la base de datos,
  nunca de la interfaz.
- **Ventas y cortes son transacciones.** Se guardan completos o no se guardan, y el
  stock nunca queda negativo.

## CI/CD

- `ci.yml`: en cada push o PR a `development` y `main` corre typecheck, pruebas con
  cobertura, build y E2E.
- `release.yml`: al subir un tag `v*` genera los instaladores para Windows y Linux y
  los publica en el GitHub Release.

## Siguientes pasos sugeridos

- Agregar una pantalla de "ajustes del negocio" en el núcleo (editar nombre, logo).
- Si más adelante quieren sincronización entre dispositivos, el único lugar que
  cambia es `electron/db.js` — el resto de la app no necesita saber si los datos
  vienen de SQLite local o de un servidor.
