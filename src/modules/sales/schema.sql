-- Sale tickets created at the cash register
CREATE TABLE IF NOT EXISTS sls_sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cash_cut_id INTEGER,
    total REAL NOT NULL,
    amount_paid REAL NOT NULL,
    change_due REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Products of each ticket
CREATE TABLE IF NOT EXISTS sls_sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    unit_price REAL NOT NULL,
    quantity INTEGER NOT NULL,
    subtotal REAL NOT NULL,
    FOREIGN KEY (sale_id) REFERENCES sls_sales(id) ON DELETE CASCADE
);
