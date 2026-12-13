import React, { useEffect, useState } from 'react';
import { mensajeDeError } from './errores';
import type { AccessMap, Module, AccessLevel, Role, RegisteredUser } from '../types';

// Level stored by the backend -> label shown on screen.
const NIVELES: Record<AccessLevel, string> = { none: 'ninguno', view: 'ver', edit: 'editar' };

export default function Administracion({ catalogo }: { catalogo: Module[] }) {
  const [usuarios, setUsuarios] = useState<RegisteredUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [rolSeleccionado, setRolSeleccionado] = useState<number | null>(null);
  const [permisos, setPermisos] = useState<AccessMap>({});

  const [nombreNuevo, setNombreNuevo] = useState('');
  const [pinNuevo, setPinNuevo] = useState('');
  const [rolNuevoId, setRolNuevoId] = useState('');
  const [nombreRolNuevo, setNombreRolNuevo] = useState('');

  async function cargarTodo() {
    const [listaUsuarios, listaRoles] = await Promise.all([
      window.pos.listUsers(),
      window.pos.listRoles(),
    ]);
    setUsuarios(listaUsuarios);
    setRoles(listaRoles);
    if (!rolSeleccionado && listaRoles.length > 0) {
      setRolSeleccionado(listaRoles[0].id);
    }
  }

  useEffect(() => {
    cargarTodo();
  }, []);

  useEffect(() => {
    if (rolSeleccionado == null) return;
    window.pos.listRolePermissions(rolSeleccionado).then((filas) => {
      const mapa: AccessMap = {};
      filas.forEach((f) => (mapa[f.module_id] = f.level));
      setPermisos(mapa);
    });
  }, [rolSeleccionado]);

  async function crearUsuario(e: React.FormEvent) {
    e.preventDefault();
    if (!nombreNuevo || !pinNuevo || !rolNuevoId) return;
    try {
      await window.pos.createUser({
        name: nombreNuevo,
        pin: pinNuevo,
        roleId: Number(rolNuevoId),
      });
    } catch (error) {
      alert(`No se pudo crear el usuario: ${mensajeDeError(error)}`);
      return;
    }
    setNombreNuevo('');
    setPinNuevo('');
    setRolNuevoId('');
    cargarTodo();
  }

  async function alternarActivo(usuario: RegisteredUser) {
    await window.pos.setUserActive(usuario.id, usuario.active ? 0 : 1);
    cargarTodo();
  }

  async function crearRol(e: React.FormEvent) {
    e.preventDefault();
    if (!nombreRolNuevo) return;
    await window.pos.createRole(nombreRolNuevo);
    setNombreRolNuevo('');
    cargarTodo();
  }

  async function cambiarNivel(idModulo: string, nivel: AccessLevel) {
    setPermisos((prev) => ({ ...prev, [idModulo]: nivel }));
    await window.pos.setPermission(rolSeleccionado!, idModulo, nivel);
  }

  const rolActual = roles.find((r) => r.id === rolSeleccionado);

  return (
    <div className="panel-modulo">
      <h1>Administración</h1>

      <section className="seccion-admin">
        <h2>Usuarios</h2>
        <table className="tabla-datos">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Rol</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.role}</td>
                <td>{u.active ? 'Activo' : 'Deshabilitado'}</td>
                <td>
                  <button className="boton boton-secundario boton-chico" onClick={() => alternarActivo(u)}>
                    {u.active ? 'Deshabilitar' : 'Habilitar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <form className="formulario-linea" onSubmit={crearUsuario}>
          <input
            className="campo-busqueda"
            placeholder="Nombre"
            value={nombreNuevo}
            onChange={(e) => setNombreNuevo(e.target.value)}
          />
          <input
            className="campo-busqueda"
            placeholder="PIN (4-6 dígitos)"
            value={pinNuevo}
            onChange={(e) => setPinNuevo(e.target.value.replace(/\D/g, ''))}
            maxLength={6}
          />
          <select value={rolNuevoId} onChange={(e) => setRolNuevoId(e.target.value)}>
            <option value="">Rol...</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button className="boton boton-primario" type="submit">
            Agregar usuario
          </button>
        </form>
      </section>

      <section className="seccion-admin">
        <h2>Roles y permisos por módulo</h2>

        <form className="formulario-linea" onSubmit={crearRol}>
          <input
            className="campo-busqueda"
            placeholder="Nombre del rol nuevo (ej. Repartidor)"
            value={nombreRolNuevo}
            onChange={(e) => setNombreRolNuevo(e.target.value)}
          />
          <button className="boton boton-secundario" type="submit">
            Crear rol
          </button>
        </form>

        <div className="pestanas-roles">
          {roles.map((r) => (
            <button
              key={r.id}
              className={`pestana-rol ${rolSeleccionado === r.id ? 'activa' : ''}`}
              onClick={() => setRolSeleccionado(r.id)}
            >
              {r.name}
            </button>
          ))}
        </div>

        {rolActual?.is_admin ? (
          <p className="texto-tenue">
            Este rol es administrador: siempre tiene acceso de edición completo a todos los
            módulos, sin importar esta tabla.
          </p>
        ) : (
          <table className="tabla-datos">
            <thead>
              <tr>
                <th>Módulo</th>
                <th>Nivel de acceso</th>
              </tr>
            </thead>
            <tbody>
              {catalogo.map((modulo) => (
                <tr key={modulo.id}>
                  <td>{modulo.name}</td>
                  <td>
                    <select
                      value={permisos[modulo.id] || 'none'}
                      onChange={(e) => cambiarNivel(modulo.id, e.target.value as AccessLevel)}
                    >
                      {Object.entries(NIVELES).map(([valor, etiqueta]) => (
                        <option key={valor} value={valor}>
                          {etiqueta}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
