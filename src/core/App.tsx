import React, { useEffect, useState } from 'react';
import Galeria from './Galeria';
import Administracion from './Administracion';
import PantallaLogin from './PantallaLogin';
import ChangePin from './ChangePin';
import { ProveedorAcceso } from './ContextoAcceso';
import { componentesPorModulo } from './registroModulos';
import type { AccessMap, Module, User } from '../types';

export default function App() {
  const [usuario, setUsuario] = useState<User | null>(null); // sesion actual, null = no ha iniciado sesion

  const [catalogo, setCatalogo] = useState<Module[]>([]); // todos los modulos que existen en el proyecto
  const [activos, setActivos] = useState<string[]>([]); // ids de los modulos que este negocio activo
  const [accesos, setAccesos] = useState<AccessMap>({}); // { idModulo: 'none' | 'view' | 'edit' } para el usuario actual
  const [vista, setVista] = useState('galeria'); // 'galeria' | 'administracion' | id de un modulo
  const [cargando, setCargando] = useState(true);

  // Estado para la personalización de la marca (colores y logo de la tienda)
  const [config, setConfig] = useState({
    colorPrimario: '#007bff', // Azul por defecto
    logoUrl: '' // Imagen de fondo transparente opcional
  });

  async function recargar(usuarioActual: User) {
    const [catalogoNuevo, activosNuevo] = await Promise.all([
      window.pos.getModuleCatalog(),
      window.pos.getActiveModules(),
    ]);
    setCatalogo(catalogoNuevo);
    setActivos(activosNuevo);

    // Si en el futuro tienes una función para obtener config de la BD, la puedes llamar aquí:
    // try {
    //   const configBD = await window.pos.obtenerConfiguracion();
    //   if (configBD) setConfig(configBD);
    // } catch (e) { /* usar valores por defecto */ }

    if (usuarioActual) {
      const mapa = await window.pos.getAccessMap(
        usuarioActual.role_id,
        catalogoNuevo.map((m) => m.id)
      );
      setAccesos(mapa);
    }
    setCargando(false);
  }

  useEffect(() => {
    if (usuario) recargar(usuario);
  }, [usuario]);

  function manejarInicioSesion(usuarioNuevo: User) {
    setUsuario(usuarioNuevo);
  }

  async function cerrarSesion() {
    await window.pos.logout();
    setUsuario(null);
    setVista('galeria');
  }

  async function manejarActivar(idModulo: string) {
    const resultado = await window.pos.activateModule(idModulo);
    if (!resultado.ok) {
      alert(`No se pudo activar. ${resultado.error}`);
      return;
    }
    await recargar(usuario!);
    setVista(idModulo);
  }

  async function manejarDesactivar(idModulo: string) {
    const resultado = await window.pos.deactivateModule(idModulo);
    if (!resultado.ok) {
      alert(`No se pudo desactivar. ${resultado.error}`);
      return;
    }
    if (vista === idModulo) setVista('galeria');
    await recargar(usuario!);
  }

  if (!usuario) return <PantallaLogin onIniciarSesion={manejarInicioSesion} />;
  if (cargando) return <div className="cargando">Cargando...</div>;

  const modulosVisibles = catalogo.filter(
    (m) => activos.includes(m.id) && accesos[m.id] && accesos[m.id] !== 'none'
  );

  const ComponenteActivo = componentesPorModulo[vista];
  const nivelVistaActual = accesos[vista] || 'none';

  return (
    <div 
      className="app-shell"
      style={{
        // Inyectamos la variable CSS dinámica para que toda la app use el color del cliente
        '--color-primario': config.colorPrimario,
        backgroundImage: config.logoUrl ? `url(${config.logoUrl})` : 'none',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'bottom 20px right 20px',
        backgroundSize: '150px',
        backgroundAttachment: 'fixed'
      } as React.CSSProperties}
    >
      <aside className="barra-lateral">
        <div className="marca" style={{ color: config.colorPrimario }}>POS Modular</div>

        <button
          className={`item-nav ${vista === 'galeria' ? 'activo' : ''}`}
          onClick={() => setVista('galeria')}
        >
          <i className="ti ti-apps" /> Módulos
        </button>

        <div className="separador">Activos</div>
        {modulosVisibles.map((modulo) => (
          <button
            key={modulo.id}
            className={`item-nav ${vista === modulo.id ? 'activo' : ''}`}
            onClick={() => setVista(modulo.id)}
          >
            <i className={`ti ${modulo.icon || 'ti-puzzle'}`} /> {modulo.name}
          </button>
        ))}
        {modulosVisibles.length === 0 && (
          <p className="texto-tenue">No tienes módulos disponibles todavía.</p>
        )}

        {usuario.is_admin ? (
          <>
            <div className="separador">Sistema</div>
            <button
              className={`item-nav ${vista === 'administracion' ? 'activo' : ''}`}
              onClick={() => setVista('administracion')}
            >
              <i className="ti ti-settings" /> Administración
            </button>
            {/* Espacio reservado para cuando crees el módulo de Personalización */}
          </>
        ) : null}

        <div className="pie-barra-lateral">
          <p className="texto-tenue">
            {usuario.name} · {usuario.role}
          </p>
          <button
            className={`item-nav ${vista === 'changePin' ? 'activo' : ''}`}
            onClick={() => setVista('changePin')}
          >
            <i className="ti ti-key" /> Cambiar PIN
          </button>
          <button className="item-nav" onClick={cerrarSesion}>
            <i className="ti ti-logout" /> Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="contenido">
        {vista === 'galeria' && (
          <Galeria
            catalogo={catalogo}
            activos={activos}
            onActivar={manejarActivar}
            onDesactivar={manejarDesactivar}
            esAdmin={usuario.is_admin}
          />
        )}
        {vista === 'changePin' && <ChangePin />}
        {vista === 'administracion' && usuario.is_admin && <Administracion catalogo={catalogo} />}
        {ComponenteActivo && nivelVistaActual !== 'none' && (
          <ProveedorAcceso nivel={nivelVistaActual}>
            <ComponenteActivo />
          </ProveedorAcceso>
        )}
      </main>
    </div>
  );
}