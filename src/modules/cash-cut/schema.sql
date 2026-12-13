-- History of the cash register closings
CREATE TABLE IF NOT EXISTS sls_cash_cuts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cut_date TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    total_tickets INTEGER NOT NULL,
    total_income REAL NOT NULL,
    product_summary TEXT
);
