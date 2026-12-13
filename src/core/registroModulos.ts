import type { ComponentType } from 'react';

// Vite escanea en tiempo de compilacion todas las carpetas dentro de src/modules
// y carga el componente principal (index.tsx) de cada una.
// Asi, agregar un modulo nuevo es solo: crear la carpeta -> aparece aqui automaticamente.
const componentes = import.meta.glob<{ default: ComponentType }>('../modules/*/index.tsx', { eager: true });

// Convierte la ruta "../modules/checador-precios/index.tsx" en el id "checador-precios"
// y guarda su componente exportado por default.
export const componentesPorModulo: Record<string, ComponentType> = Object.fromEntries(
  Object.entries(componentes).map(([ruta, mod]) => {
    const id = ruta.split('/').slice(-2)[0];
    return [id, mod.default];
  })
);
