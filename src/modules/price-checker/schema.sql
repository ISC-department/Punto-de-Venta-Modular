CREATE TABLE IF NOT EXISTS pc_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0
);

-- A few sample products so the screen is not empty
-- the first time the module is activated.
INSERT OR IGNORE INTO pc_products (code, name, price) VALUES
  ('001', 'Refresco 600ml', 18.50),
  ('002', 'Bolsa de papas', 22.00),
  ('003', 'Agua natural 1L', 15.00);
