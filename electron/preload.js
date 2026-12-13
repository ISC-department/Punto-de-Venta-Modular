const { contextBridge, ipcRenderer } = require('electron');

// Everything the interface can ask the main process to do.
contextBridge.exposeInMainWorld('pos', {
  // Modules
  getModuleCatalog: () => ipcRenderer.invoke('modules:catalog'),
  getActiveModules: () => ipcRenderer.invoke('modules:active'),
  activateModule: (moduleId) => ipcRenderer.invoke('modules:activate', moduleId),
  deactivateModule: (moduleId) => ipcRenderer.invoke('modules:deactivate', moduleId),

  // Authentication
  login: (pin) => ipcRenderer.invoke('auth:login', pin),
  logout: () => ipcRenderer.invoke('auth:logout'),
  changePin: (currentPin, newPin) => ipcRenderer.invoke('auth:changePin', { currentPin, newPin }),

  // Administration (users, roles and permissions)
  listUsers: () => ipcRenderer.invoke('admin:listUsers'),
  createUser: (data) => ipcRenderer.invoke('admin:createUser', data),
  setUserActive: (userId, active) => ipcRenderer.invoke('admin:setUserActive', { userId, active }),
  listRoles: () => ipcRenderer.invoke('admin:listRoles'),
  createRole: (name) => ipcRenderer.invoke('admin:createRole', name),
  listRolePermissions: (roleId) => ipcRenderer.invoke('admin:listRolePermissions', roleId),
  setPermission: (roleId, moduleId, level) =>
    ipcRenderer.invoke('admin:setPermission', { roleId, moduleId, level }),
  getAccessMap: (roleId, moduleIds) => ipcRenderer.invoke('admin:getAccessMap', { roleId, moduleIds }),

  // Inventory
  listInventory: () => ipcRenderer.invoke('inventory:list'),
  saveInventoryProduct: (data) => ipcRenderer.invoke('inventory:save', data),
  deleteInventoryProduct: (id) => ipcRenderer.invoke('inventory:delete', id),

  // Price checker
  searchPrices: (text) => ipcRenderer.invoke('prices:search', text),
  listPriceProducts: () => ipcRenderer.invoke('prices:list'),
  savePriceProduct: (data) => ipcRenderer.invoke('prices:save', data),
  deletePriceProduct: (id) => ipcRenderer.invoke('prices:delete', id),

  // Sales
  listAvailableProducts: () => ipcRenderer.invoke('sales:availableProducts'),
  registerSale: (data) => ipcRenderer.invoke('sales:register', data),

  // Cash register closing
  getShiftData: () => ipcRenderer.invoke('cashCut:shiftData'),
  listCashCuts: () => ipcRenderer.invoke('cashCut:history'),
  getTicketItems: (saleId) => ipcRenderer.invoke('cashCut:ticketItems', saleId),
  closeShift: () => ipcRenderer.invoke('cashCut:close'),
  savePdf: (cutData, products) => ipcRenderer.invoke('cashCut:savePdf', cutData, products),
});
