import React, { useState, useEffect } from 'react';
import type { ProductFormData, InventoryProduct, PriceProduct } from '../../types';

interface Props {
  modo: 'almacen' | 'checador';
  productoEditar: (Partial<InventoryProduct> & Partial<PriceProduct>) | null;
  onGuardar: (datos: ProductFormData) => void;
  onCancelar: () => void;
}

export default function FormularioProducto({ modo, productoEditar, onGuardar, onCancelar }: Props) {
  const [form, setForm] = useState<ProductFormData>({ code: '', name: '', stock: '', minStock: '', price: '' });

  useEffect(() => {
    if (productoEditar) {
      if (modo === 'almacen') {
        setForm({
          code: productoEditar.barcode || '',
          name: productoEditar.name || '',
          stock: productoEditar.stock ?? '',
          minStock: productoEditar.min_stock ?? '',
          price: productoEditar.sale_price ?? ''
        });
      } else {
        setForm({
          code: productoEditar.code || '',
          name: productoEditar.name || '',
          stock: '',
          minStock: '',
          price: productoEditar.price ?? ''
        });
      }
    } else {
      setForm({ code: '', name: '', stock: '', minStock: '', price: '' });
    }
  }, [productoEditar, modo]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code || !form.name || (modo === 'almacen' && form.stock === '')) {
      alert('Por favor completa los campos obligatorios.');
      return;
    }
    onGuardar(form);
  };

  return (
    <form onSubmit={handleSubmit} style={{ background: modo === 'almacen' ? '#f4f4f4' : '#e2f0d9', padding: '15px', borderRadius: '8px', marginBottom: '20px' }}>
      <h3>
        {productoEditar 
          ? (modo === 'almacen' ? '✏️ Modificar Producto de Almacén' : '✏️ Modificar Producto de Checador') 
          : (modo === 'almacen' ? 'Registrar Nuevo Producto en Almacén' : 'Registrar en Checador (pc_products)')}
      </h3>
      
      <div style={{ display: 'grid', gridTemplateColumns: modo === 'almacen' ? 'repeat(5, 1fr)' : 'repeat(3, 1fr)', gap: '10px', marginTop: '10px' }}>
        <input 
          type="text" 
          placeholder="Código" 
          value={form.code} 
          onChange={e => setForm({...form, code: e.target.value})} 
          required 
        />
        <input 
          type="text" 
          placeholder="Nombre del producto" 
          value={form.name} 
          onChange={e => setForm({...form, name: e.target.value})} 
          required 
        />
        
        {modo === 'almacen' && (
          <>
            <input 
              type="number" 
              placeholder="Stock actual" 
              value={form.stock} 
              onChange={e => setForm({...form, stock: e.target.value})} 
              required 
            />
            <input 
              type="number" 
              placeholder="Stock mínimo" 
              value={form.minStock} 
              onChange={e => setForm({...form, minStock: e.target.value})} 
            />
          </>
        )}

        <input 
          type="number" 
          step="0.01" 
          placeholder="Precio" 
          value={form.price} 
          onChange={e => setForm({...form, price: e.target.value})} 
          required={modo === 'checador'} 
        />
      </div>

      <div style={{ marginTop: '12px', display: 'flex', gap: '10px' }}>
        <button 
          type="submit" 
          style={{ padding: '8px 15px', cursor: 'pointer', background: productoEditar ? '#28a745' : '#007bff', color: '#fff', border: 'none', borderRadius: '4px' }}
        >
          {productoEditar ? 'Actualizar' : 'Guardar'}
        </button>
        {productoEditar && (
          <button 
            type="button" 
            onClick={onCancelar} 
            style={{ padding: '8px 15px', cursor: 'pointer', background: '#6c757d', color: '#fff', border: 'none', borderRadius: '4px' }}
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}