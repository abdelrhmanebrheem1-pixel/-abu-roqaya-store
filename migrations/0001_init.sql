-- طيور ودواجن حمدي بسيوني — المخطط الأساسي لقاعدة D1
-- ملاحظة: D1 يفعّل المفاتيح الأجنبية تلقائيًا.

CREATE TABLE media (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  kind        TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('product','category','hero','logo','other')),
  mime        TEXT NOT NULL CHECK (mime IN ('image/webp','image/jpeg')),
  size_bytes  INTEGER NOT NULL CHECK (size_bytes > 0),
  width       INTEGER,
  height      INTEGER,
  chunks      INTEGER NOT NULL DEFAULT 1 CHECK (chunks >= 1),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE categories (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  search_key      TEXT NOT NULL DEFAULT '',
  image_media_id  INTEGER REFERENCES media(id) ON DELETE SET NULL,
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_categories_sort ON categories(sort_order, id);

CREATE TABLE products (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id     INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  description     TEXT NOT NULL DEFAULT '',
  search_key      TEXT NOT NULL DEFAULT '',
  price_cents     INTEGER NOT NULL CHECK (price_cents >= 0),
  unit            TEXT NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg','half_kg','quarter_kg','piece','pack','carton')),
  qty_step        REAL NOT NULL DEFAULT 1 CHECK (qty_step > 0),
  image_media_id  INTEGER REFERENCES media(id) ON DELETE SET NULL,
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),      -- إظهار/إخفاء
  available       INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0,1)),   -- حالة التوفر اليدوية
  is_special      INTEGER NOT NULL DEFAULT 0 CHECK (is_special IN (0,1)),  -- عرض خاص
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_visible ON products(active, is_special);

-- المخزون: track=1 يعني أن المتجر يتتبع الكمية ولا يسمح بالسالب أبدًا (CHECK يلغي العملية كاملة)
CREATE TABLE inventory (
  product_id  INTEGER PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  track       INTEGER NOT NULL DEFAULT 0 CHECK (track IN (0,1)),
  quantity    REAL NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (track = 0 OR quantity >= 0)
);

CREATE TABLE offers (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id       INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  old_price_cents  INTEGER NOT NULL CHECK (old_price_cents > 0),
  new_price_cents  INTEGER NOT NULL CHECK (new_price_cents >= 0),
  starts_at        TEXT,   -- ISO UTC أو NULL (يبدأ فورًا)
  ends_at          TEXT,   -- ISO UTC أو NULL (بلا نهاية)
  active           INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (new_price_cents < old_price_cents)
);
CREATE INDEX idx_offers_product ON offers(product_id, active);

CREATE TABLE customers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL UNIQUE,
  alt_phone   TEXT NOT NULL DEFAULT '',
  address     TEXT NOT NULL DEFAULT '',
  area        TEXT NOT NULL DEFAULT '',
  village     TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE orders (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no            TEXT NOT NULL UNIQUE,
  idempotency_key     TEXT NOT NULL UNIQUE,   -- يمنع تكرار الطلب عند إعادة الإرسال
  customer_id         INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  customer_name       TEXT NOT NULL,
  phone               TEXT NOT NULL,
  alt_phone           TEXT NOT NULL DEFAULT '',
  address             TEXT NOT NULL,
  area                TEXT NOT NULL,
  village             TEXT NOT NULL DEFAULT '',
  notes               TEXT NOT NULL DEFAULT '',
  payment_method      TEXT NOT NULL CHECK (payment_method IN ('cod','cash_transfer','instapay')),
  status              TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','preparing','out_for_delivery','delivered','cancelled')),
  subtotal_cents      INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents      INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  delivery_fee_cents  INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_cents >= 0),
  total_cents         INTEGER NOT NULL CHECK (total_cents >= 0),
  stock_deducted      INTEGER NOT NULL DEFAULT 1 CHECK (stock_deducted IN (0,1)),
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_orders_status ON orders(status, created_at);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_phone ON orders(phone);

CREATE TABLE order_items (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id              INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id            INTEGER REFERENCES products(id) ON DELETE SET NULL,
  name                  TEXT NOT NULL,       -- نسخة وقت الطلب
  category_name         TEXT NOT NULL DEFAULT '',
  unit                  TEXT NOT NULL,
  qty                   REAL NOT NULL CHECK (qty > 0),
  unit_price_cents      INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  original_price_cents  INTEGER NOT NULL CHECK (original_price_cents >= 0),
  line_total_cents      INTEGER NOT NULL CHECK (line_total_cents >= 0),
  UNIQUE (order_id, product_id)
);
CREATE INDEX idx_order_items_order ON order_items(order_id);

CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE admin_sessions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash  TEXT NOT NULL UNIQUE,   -- SHA-256 للرمز، لا نخزن الرمز نفسه
  csrf_token  TEXT NOT NULL,
  ip          TEXT NOT NULL DEFAULT '',
  user_agent  TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL
);
CREATE INDEX idx_sessions_exp ON admin_sessions(expires_at);

-- تحديد المعدل (محاولات الدخول والطلبات المتكررة)
CREATE TABLE rate_limits (
  key           TEXT PRIMARY KEY,
  count         INTEGER NOT NULL,
  window_start  INTEGER NOT NULL
);
