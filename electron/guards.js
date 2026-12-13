// Session and permission checks used by the IPC handlers.
// They live outside main.js so they can be tested without opening a window.
// The error messages are in Spanish because the screens show them.

export function createGuards(getUser, getAccessLevel) {
  function requireSession() {
    const user = getUser();
    if (user === null) throw new Error('Debes iniciar sesión');
    return user;
  }

  function requireAdmin() {
    const user = getUser();
    if (user === null || user.is_admin !== 1) {
      throw new Error('No autorizado: se requiere rol de administrador');
    }
  }

  // True if the user's role has the required access level on the module.
  function hasLevel(user, moduleId, requiredLevel) {
    const level = getAccessLevel(user.role_id, moduleId);
    if (requiredLevel === 'view') return level === 'view' || level === 'edit';
    return level === 'edit';
  }

  function requireAccess(moduleId, requiredLevel) {
    const user = requireSession();
    if (!hasLevel(user, moduleId, requiredLevel)) {
      throw new Error('No tienes permiso para esta operación');
    }
  }

  // The price checker is available from its own module and from Inventory's checker mode.
  function requirePriceChecker(requiredLevel) {
    const user = requireSession();
    if (!hasLevel(user, 'price-checker', requiredLevel) && !hasLevel(user, 'inventory', requiredLevel)) {
      throw new Error('No tienes permiso para esta operación');
    }
  }

  return { requireSession, requireAdmin, requireAccess, requirePriceChecker };
}
