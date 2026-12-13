import React, { createContext, useContext } from 'react';

// Cada modulo puede llamar useNivelAcceso() para saber si el usuario actual
// solo puede 'view' o si puede 'edit'. El modulo decide que hacer con eso
// (ej. ocultar el boton "Guardar" si es 'view'). El nucleo nunca impone la UI,
// solo informa el nivel.
const ContextoAcceso = createContext('view');

export function ProveedorAcceso({ nivel, children }) {
  return <ContextoAcceso.Provider value={nivel}>{children}</ContextoAcceso.Provider>;
}

export function useNivelAcceso() {
  return useContext(ContextoAcceso); // 'view' | 'edit'
}
