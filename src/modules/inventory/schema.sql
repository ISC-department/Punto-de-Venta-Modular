CREATE TABLE IF NOT EXISTS inv_products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    barcode TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    min_stock INTEGER NOT NULL DEFAULT 5,
    purchase_price REAL DEFAULT 0.0,
    sale_price REAL DEFAULT 0.0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
