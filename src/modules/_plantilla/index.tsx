import React, { useEffect, useState } from 'react';
import { useNivelAcceso } from '../../core/ContextoAcceso';

// Este es el componente que se muestra cuando el usuario abre tu modulo
// desde la barra lateral. Recibe la app en modo React "normal": puedes
// usar useState, useEffect, etc. sin restricciones.
//
// Las pantallas NO mandan SQL. Para leer/escribir en TUS tablas:
//   1. Escribe la funcion (SQL con parametros y validacion) en electron/servicios.js
//   2. Registra su canal en electron/main.js y valida el permiso con exigirNivel()
//   3. Exponla en electron/preload.js
//   4. Llamala desde aqui: await window.pos.miFuncion()
//
// useNivelAcceso() devuelve 'ver' o 'editar' segun el rol del usuario que abrio
// el modulo (el nucleo ya filtro que el usuario tenga AL MENOS 'ver'; si no,
// nunca llega a renderizar este componente). Usalo para ocultar botones de
// escritura cuando el nivel sea 'ver'.

export default function ModuloPlantilla() {
  const nivel = useNivelAcceso();
  const puedeEditar = nivel === 'editar';

  const [ejemplo, setEjemplo] = useState<unknown>(null);

  useEffect(() => {
    // ejemplo: window.pos.plantillaListar().then(setEjemplo);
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
