// Shared types of the data that travels between the screens and the main process.

export type AccessLevel = 'none' | 'view' | 'edit';
export type AccessMap = Record<string, AccessLevel>;

export interface Module {
  id: string;
  name: string;
  description: string;
  icon?: string;
  version: string;
  requires: string[];
}

export type ModuleResult = { ok: true } | { ok: false; error: string };

export interface User {
  id: number;
  name: string;
  role_id: number;
  role: string;
  is_admin: number;
}

export type LoginResult =
  | { ok: true; user: User }
  | { ok: false; locked: true; seconds: number }
  | { ok: false; locked?: false; attemptsLeft: number };

export type ChangePinResult =
  | { ok: true }
  | { ok: false; locked: true; seconds: number }
  | { ok: false; locked?: false; error: string };

export interface RegisteredUser {
  id: number;
  name: string;
  active: number;
  role_id: number;
  role: string;
}

export interface Role {
  id: number;
  name: string;
  is_admin: number;
}

export interface Permission {
  module_id: string;
  level: AccessLevel;
}

export interface InventoryProduct {
  id: number;
  barcode: string;
  name: string;
  stock: number;
  min_stock: number;
  sale_price: number;
}

export interface PriceProduct {
  id: number;
  code: string | null;
  name: string;
  price: number;
}

export type SearchResult = Omit<PriceProduct, 'id'>;

// Values of the product form. The main process converts and validates them.
export interface ProductFormData {
  code: string;
  name: string;
  stock: string | number;
  minStock: string | number;
  price: string | number;
}

export interface Ticket {
  id: number;
  total: number;
  amount_paid: number;
  change_due: number;
  created_at: string;
}

export interface TicketItem {
  id: number;
  product_name: string;
  quantity: number;
  subtotal: number;
}

export interface ProductTotal {
  product_name: string;
  total_quantity: number;
  total_amount: number;
}

export interface CashCut {
  id: number;
  cut_date: string;
  total_tickets: number;
  total_income: number;
  product_summary: string | null;
}

export type ReportData = Partial<Pick<CashCut, 'cut_date' | 'total_tickets' | 'total_income'>>;

// The functions that electron/preload.js exposes as window.pos.
export interface PosApi {
  getModuleCatalog(): Promise<Module[]>;
  getActiveModules(): Promise<string[]>;
  activateModule(moduleId: string): Promise<ModuleResult>;
  deactivateModule(moduleId: string): Promise<ModuleResult>;

  login(pin: string): Promise<LoginResult>;
  logout(): Promise<boolean>;
  changePin(currentPin: string, newPin: string): Promise<ChangePinResult>;

  listUsers(): Promise<RegisteredUser[]>;
  createUser(data: { name: string; pin: string; roleId: number }): Promise<unknown>;
  setUserActive(userId: number, active: number): Promise<unknown>;
  listRoles(): Promise<Role[]>;
  createRole(name: string): Promise<unknown>;
  listRolePermissions(roleId: number): Promise<Permission[]>;
  setPermission(roleId: number, moduleId: string, level: AccessLevel): Promise<unknown>;
  getAccessMap(roleId: number, moduleIds: string[]): Promise<AccessMap>;

  listInventory(): Promise<InventoryProduct[]>;
  saveInventoryProduct(data: ProductFormData & { id?: number }): Promise<unknown>;
  deleteInventoryProduct(id: number): Promise<unknown>;

  searchPrices(text: string): Promise<SearchResult[]>;
  listPriceProducts(): Promise<PriceProduct[]>;
  savePriceProduct(data: { id?: number; code?: string; name: string; price: string | number }): Promise<unknown>;
  deletePriceProduct(id: number): Promise<unknown>;

  listAvailableProducts(): Promise<InventoryProduct[]>;
  registerSale(data: { items: { id: number; quantity: number }[]; amountPaid: number }): Promise<{ saleId: number; total: number; change: number }>;

  getShiftData(): Promise<{ tickets: Ticket[]; totals: ProductTotal[] }>;
  listCashCuts(): Promise<CashCut[]>;
  getTicketItems(saleId: number): Promise<TicketItem[]>;
  closeShift(): Promise<unknown>;
  savePdf(data: ReportData, products: ProductTotal[]): Promise<{ success: boolean; path?: string; error?: string }>;
}
