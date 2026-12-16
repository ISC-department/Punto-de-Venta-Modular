import React, { useEffect, useState } from 'react';
import { useNivelAcceso } from '../../core/ContextoAcceso';

// This is the screen shown when the user opens your module from the sidebar.
// It is a regular React component: you can use useState, useEffect, etc.
//
// Screens do NOT send SQL. To read or write YOUR tables:
//   1. Write the function (parameterized SQL and validation) in electron/services.js
//   2. Register its channel in electron/main.js and check the permission with requireAccess()
//   3. Expose it in electron/preload.js
//   4. Declare it in src/types.ts and call it: await window.pos.myFunction()
//
// useNivelAcceso() returns 'view' or 'edit' depending on the role of the user who
// opened the module (the core already checked that they have AT LEAST 'view';
// otherwise this component is never rendered). Use it to hide write buttons
// when the level is 'view'.

export default function ModuloPlantilla() {
  const nivel = useNivelAcceso();
  const puedeEditar = nivel === 'edit';

  const [ejemplo, setEjemplo] = useState<unknown>(null);

  useEffect(() => {
    // example: window.pos.listTemplateItems().then(setEjemplo);
  }, []);

  return (
    <div className="panel-modulo">
      <h1>Nombre del módulo</h1>
      <p>Reemplaza este archivo por la pantalla real de tu módulo.</p>
      {puedeEditar ? (
        <p className="texto-tenue">El usuario actual puede editar.</p>
      ) : (
        <p className="texto-tenue">El usuario actual solo puede ver (modo lectura).</p>
      )}
    </div>
  );
}
