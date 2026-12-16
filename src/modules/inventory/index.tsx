import React, { useEffect, useState, useRef } from 'react';
import FormularioProducto from './FormularioProducto';
import { useNivelAcceso } from '../../core/ContextoAcceso';
import { mensajeDeError } from '../../core/errores';
import type { ProductFormData, InventoryProduct, PriceProduct } from '../../types';

type FilaProducto = { id: number; name: string } & Partial<InventoryProduct> & Partial<PriceProduct>;

export default function ModuloAlmacen() {
  const nivel = useNivelAcceso();
  const puedeEditar = nivel === 'edit';

  // The price checker catalog belongs to another module: it is offered only if that module is active.
  const [checadorActivo, setChecadorActivo] = useState(false);
  const [modo, setModo] = useState<'almacen' | 'checador'>('almacen'); // 'almacen' o 'checador'
  // The table shows one catalog or the other, so the fields of both are optional.
  const [productos, setProductos] = useState<FilaProducto[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [productoEditar, setProductoEditar] = useState<FilaProducto | null>(null);
  
  // Referencia al contenedor principal del módulo (vital para el foco en Electron)
  const contenedorRef = useRef<HTMLDivElement>(null);

  const cargarDatos = async () => {
    try {
      const resultado = modo === 'almacen'
        ? await window.pos.listInventory()
        : await window.pos.listPriceProducts();
      setProductos(resultado || []);
    } catch (error) {
      console.error('Error al cargar datos:', error);
    }
  };

  useEffect(() => {
    cargarDatos();
  }, [modo]);

  useEffect(() => {
    window.pos.getActiveModules().then((activos) => setChecadorActivo(activos.includes('price-checker')));
  }, []);

  const handleGuardar = async (form: ProductFormData) => {
    try {
      // La validacion de los datos se hace en el proceso principal.
      const datos = { ...form, id: productoEditar?.id };
      if (modo === 'almacen') {
        await window.pos.saveInventoryProduct(datos);
      } else {
        await window.pos.savePriceProduct(datos);
      }

      setProductoEditar(null);
      await cargarDatos();

      // Forzar la recuperación del foco en el contenedor de la app por código
      if (contenedorRef.current) {
        const primerInput = contenedorRef.current.querySelector('input');
        if (primerInput) primerInput.focus();
      }

    } catch (error) {
      console.error('Error al guardar:', error);
      const mensaje = mensajeDeError(error);
      alert(mensaje.includes('UNIQUE') ? 'Ese código ya existe.' : `No se pudo guardar: ${mensaje}`);
    }
  };

  const eliminarProducto = async (id: number, nombre: string) => {
    if (!window.confirm(`¿Estás seguro de eliminar el producto "${nombre}"?`)) return;

    try {
      if (modo === 'almacen') {
        await window.pos.deleteInventoryProduct(id);
      } else {
        await window.pos.deletePriceProduct(id);
      }
      await cargarDatos();
    } catch (error) {
      console.error('Error al eliminar:', error);
      alert(`No se pudo eliminar: ${mensajeDeError(error)}`);
    }
  };

  const productosFiltrados = productos.filter(p => {
    const nombre = p.name || '';
    const codigo = p.barcode || p.code || '';
    return nombre.toLowerCase().includes(busqueda.toLowerCase()) || codigo.includes(busqueda);
  });

  return (
    <div 
      ref={contenedorRef} 
      className="panel-modulo" 
      style={{ padding: '20px' }}
    >
      <h1>📦 Gestión de Catálogos</h1>
      <p className="texto-tenue">Administra tu inventario de almacén o los productos exclusivos del checador de precios.</p>

      {/* Pestañas para alternar entre Almacén y Checador */}
      {checadorActivo && <div style={{ margin: '15px 0', display: 'flex', gap: '10px' }}>
        <button 
          onClick={() => { setModo('almacen'); setProductoEditar(null); setBusqueda(''); }}
          style={{ padding: '10px 20px', background: modo === 'almacen' ? '#007bff' : '#e0e0e0', color: modo === 'almacen' ? '#fff' : '#000', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}
        >
          🏪 Productos de Almacén
        </button>
        <button 
          onClick={() => { setModo('checador'); setProductoEditar(null); setBusqueda(''); }}
          style={{ padding: '10px 20px', background: modo === 'checador' ? '#17a2b8' : '#e0e0e0', color: modo === 'checador' ? '#fff' : '#000', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}
        >
          🔍 Productos de Checador (pc_products)
        </button>
      </div>}

      {/* Buscador */}
      <div style={{ margin: '20px 0' }}>
        <input 
          type="text" 
          placeholder={`Buscar en ${modo === 'almacen' ? 'Almacén' : 'Checador'} por nombre o código...`} 
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          style={{ padding: '8px', width: '350px' }}
        />
      </div>

      {/* Formulario aislado (compatible con ambos modos) */}
      {puedeEditar && (
        <FormularioProducto 
          modo={modo}
          productoEditar={productoEditar}
          onGuardar={handleGuardar}
          onCancelar={() => setProductoEditar(null)}
        />
      )}

      {/* Tabla dinámica según el modo */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '10px' }}>
        <thead>
          <tr style={{ background: '#e0e0e0', textAlign: 'left' }}>
            <th style={{ padding: '10px' }}>ID</th>
            <th style={{ padding: '10px' }}>Código</th>
            <th style={{ padding: '10px' }}>Producto</th>
            <th style={{ padding: '10px' }}>Precio</th>
            {modo === 'almacen' && (
              <>
                <th style={{ padding: '10px' }}>Stock Actual</th>
                <th style={{ padding: '10px', textAlign: 'center' }}>Estado</th>
              </>
            )}
            {puedeEditar && <th style={{ padding: '10px', textAlign: 'center' }}>Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {productosFiltrados.length === 0 ? (
            <tr>
              <td colSpan={modo === 'almacen' ? 7 : 5} style={{ padding: '15px', textAlign: 'center' }}>No hay registros en esta sección.</td>
            </tr>
          ) : (
            productosFiltrados.map((prod) => {
              const codigoVal = modo === 'almacen' ? prod.barcode : prod.code;
              const precioVal = modo === 'almacen' ? prod.sale_price : prod.price;
              const estaFaltante = modo === 'almacen' ? (prod.stock! <= prod.min_stock!) : false;
              const sinStock = modo === 'almacen' ? (prod.stock === 0) : false;

              return (
                <tr key={prod.id} style={{ borderBottom: '1px solid #ddd' }}>
                  <td style={{ padding: '10px' }}>{prod.id}</td>
                  <td style={{ padding: '10px' }}>{codigoVal}</td>
                  <td style={{ padding: '10px' }}>{prod.name}</td>
                  <td style={{ padding: '10px' }}>${precioVal ? precioVal.toFixed(2) : '0.00'}</td>
                  {modo === 'almacen' && (
                    <>
                      <td style={{ padding: '10px', fontWeight: 'bold', color: estaFaltante ? 'red' : 'green' }}>
                        {prod.stock} unidades
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center' }}>
                        {sinStock ? '❌' : estaFaltante ? '⚠️' : '✅'}
                      </td>
                    </>
                  )}
                  {puedeEditar && (
                    <td style={{ padding: '10px', textAlign: 'center' }}>
                      <button 
                        onClick={() => setProductoEditar(prod)} 
                        style={{ marginRight: '5px', padding: '5px 10px', cursor: 'pointer', background: '#ffc107', border: 'none', borderRadius: '3px' }}
                      >
                        ✏️
                      </button>
                      <button 
                        onClick={() => eliminarProducto(prod.id, prod.name)} 
                        style={{ padding: '5px 10px', cursor: 'pointer', background: '#dc3545', color: '#fff', border: 'none', borderRadius: '3px' }}
                      >
                        🗑️
                      </button>
                    </td>
                  )}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}