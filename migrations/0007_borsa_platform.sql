-- جداول منصة بورصة الدواجن وليد عبد الحليم
CREATE TABLE IF NOT EXISTS borsa_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL CHECK(role IN ('farm','trader')),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  whatsapp TEXT NOT NULL DEFAULT '',
  farm_name TEXT NOT NULL DEFAULT '',
  farm_address TEXT NOT NULL DEFAULT '',
  bird_count INTEGER NOT NULL DEFAULT 0,
  breed TEXT NOT NULL DEFAULT '',
  housing_type TEXT NOT NULL DEFAULT '',
  cycles_count INTEGER NOT NULL DEFAULT 0,
  average_weight REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_borsa_reg_role_status ON borsa_registrations(role,status,created_at);
CREATE INDEX IF NOT EXISTS idx_borsa_reg_phone ON borsa_registrations(phone);
CREATE TABLE IF NOT EXISTS borsa_cycles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_id INTEGER NOT NULL REFERENCES borsa_registrations(id) ON DELETE CASCADE,
  cycle_name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  bird_count INTEGER NOT NULL,
  breed TEXT NOT NULL DEFAULT '',
  housing_type TEXT NOT NULL DEFAULT '',
  initial_weight REAL NOT NULL DEFAULT 0,
  current_weight REAL NOT NULL DEFAULT 0,
  feed_total_kg REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_borsa_cycles_registration ON borsa_cycles(registration_id,start_date);
