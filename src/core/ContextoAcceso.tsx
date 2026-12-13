import React, { createContext, useContext } from 'react';
import type { Nivel } from '../tipos';

// Cada modulo puede llamar useNivelAcceso() para saber si el usuario actual
// solo puede 'ver' o si puede 'editar'. El modulo decide que hacer con eso
// (ej. ocultar el boton "Guardar" si es 'ver'). El nucleo nunca impone la UI,
// solo informa el nivel.
const ContextoAcceso = createContext<Nivel>('ver');

export function ProveedorAcceso({ nivel, children }: { nivel: Nivel; children: React.ReactNode }) {
  return <ContextoAcceso.Provider value={nivel}>{children}</ContextoAcceso.Provider>;
}

export function useNivelAcceso() {
  return useContext(ContextoAcceso); // 'ver' | 'editar'
}
