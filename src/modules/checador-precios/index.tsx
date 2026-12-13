import React, { useEffect, useState } from 'react';
import { useNivelAcceso } from '../../core/ContextoAcceso';
import { mensajeDeError } from '../../core/errores';
import type { ResultadoBusqueda } from '../../tipos';

export default function ChecadorPrecios() {
  // 'ver' o 'editar', segun el rol del usuario que inicio sesion.
  // Este es el patron que cualquier modulo nuevo puede copiar.
  const nivel = useNivelAcceso();
  const puedeEditar = nivel === 'editar';

  const [busqueda, setBusqueda] = useState('');
  const [productos, setProductos] = useState<ResultadoBusqueda[]>([]);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoPrecio, setNuevoPrecio] = useState('');

  async function cargarProductos(texto: string) {
    // El servicio busca en la tabla del checador y en la del almacen
    const filas = await window.pos.checadorBuscar(texto);
    setProductos(filas || []);
  }

  useEffect(() => {
    cargarProductos('');
  }, []);

  function manejarBusqueda(e: React.ChangeEvent<HTMLInputElement>) {
    const texto = e.target.value;
    setBusqueda(texto);
    cargarProductos(texto);
  }

  async function agregarProducto(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoNombre || !nuevoPrecio) return;
    try {
      await window.pos.checadorGuardar({ nombre: nuevoNombre, precio: nuevoPrecio });
      setNuevoNombre('');
      setNuevoPrecio('');
      cargarProductos(busqueda);
    } catch (error) {
      alert(`No se pudo guardar: ${mensajeDeError(error)}`);
    }
  }

  return (
    <div className="panel-modulo">
      <h1>Checador de precios</h1>
      {!puedeEditar && (
        <p className="texto-tenue">Tu rol solo puede consultar precios, no agregar productos.</p>
      )}
      <input
        className="campo-busqueda"
        placeholder="Buscar por nombre o código..."
        value={busqueda}
        onChange={manejarBusqueda}
      />

      {puedeEditar && (
        <form className="formulario-linea" onSubmit={agregarProducto}>
          <input
            className="campo-busqueda"
            placeholder="Nombre del producto nuevo"
            value={nuevoNombre}
            onChange={(e) => setNuevoNombre(e.target.value)}
          />
          <input
            className="campo-busqueda"
            placeholder="Precio"
            value={nuevoPrecio}
            onChange={(e) => setNuevoPrecio(e.target.value.replace(/[^0-9.]/g, ''))}
          />
          <button className="boton boton-primario" type="submit">
            Agregar
          </button>
        </form>
      )}

      <table className="tabla-datos">
        <thead>
          <tr>
            <th>Código</th>
            <th>Producto</th>
            <th>Precio</th>
          </tr>
        </thead>
        <tbody>
          {productos.map((p, index) => (
            <tr key={p.codigo + '-' + index}>
              <td>{p.codigo}</td>
              <td>{p.nombre}</td>
              <td>${p.precio ? p.precio.toFixed(2) : '0.00'}</td>
            </tr>
          ))}
          {productos.length === 0 && (
            <tr>
              <td colSpan={3}>No se encontraron productos.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
