import React, { createContext, useContext } from 'react';
import type { AccessLevel } from '../types';

// Cada modulo puede llamar useNivelAcceso() para saber si el usuario actual
// solo puede 'view' o si puede 'edit'. El modulo decide que hacer con eso
// (ej. ocultar el boton "Guardar" si es 'view'). El nucleo nunca impone la UI,
// solo informa el nivel.
const ContextoAcceso = createContext<AccessLevel>('view');

export function ProveedorAcceso({ nivel, children }: { nivel: AccessLevel; children: React.ReactNode }) {
  return <ContextoAcceso.Provider value={nivel}>{children}</ContextoAcceso.Provider>;
}

export function useNivelAcceso() {
  return useContext(ContextoAcceso); // 'view' | 'edit'
}
