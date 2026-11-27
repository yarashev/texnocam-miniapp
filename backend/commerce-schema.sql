CREATE TABLE IF NOT EXISTS product_inventory (
 product_id INTEGER PRIMARY KEY REFERENCES products(id), quantity INTEGER CHECK(quantity IS NULL OR quantity>=0),
 reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved>=0), version INTEGER NOT NULL DEFAULT 1,
 technical_json TEXT NOT NULL DEFAULT '{}', warranty_months INTEGER CHECK(warranty_months IS NULL OR warranty_months BETWEEN 0 AND 120),
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(quantity IS NULL OR reserved<=quantity)
);
CREATE TABLE IF NOT EXISTS stock_reservations (
 order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER NOT NULL REFERENCES products(id),
 quantity INTEGER NOT NULL CHECK(quantity>0), tracked INTEGER NOT NULL CHECK(tracked IN (0,1)),
 status TEXT NOT NULL CHECK(status IN ('held','committed','released')), expires_at TEXT NOT NULL,
 warranty_months INTEGER, PRIMARY KEY(order_id,product_id)
);
CREATE INDEX IF NOT EXISTS stock_reservations_expiry_idx ON stock_reservations(status,expires_at);
CREATE TABLE IF NOT EXISTS order_fulfillment (
 order_id INTEGER PRIMARY KEY REFERENCES orders(id), status TEXT NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','shipped','delivered')),
 carrier TEXT NOT NULL DEFAULT '', tracking_number TEXT NOT NULL DEFAULT '', estimated_date TEXT NOT NULL DEFAULT '',
 shipped_at TIMESTAMP,delivered_at TIMESTAMP, version INTEGER NOT NULL DEFAULT 1, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS warranty_requests (
 id TEXT PRIMARY KEY,order_id INTEGER NOT NULL REFERENCES orders(id),product_id INTEGER NOT NULL REFERENCES products(id),customer_id INTEGER NOT NULL REFERENCES users(id),
 issue_type TEXT NOT NULL CHECK(issue_type IN ('defect','wrong_item','missing_item','other')),description TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewing','resolved','rejected')),
 resolution TEXT NOT NULL DEFAULT '',photo_base64 TEXT,photo_type TEXT,version INTEGER NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS warranty_open_product_idx ON warranty_requests(order_id,product_id) WHERE status IN ('open','reviewing');
CREATE INDEX IF NOT EXISTS warranty_customer_idx ON warranty_requests(customer_id,created_at);
