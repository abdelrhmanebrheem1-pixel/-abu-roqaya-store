-- أدوات إدارة محتوى البورصة والدورات والمتابعة اليومية
CREATE TABLE IF NOT EXISTS borsa_managed_cycles (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 cycle_no TEXT NOT NULL DEFAULT '',
 cycle_name TEXT NOT NULL,
 start_date TEXT NOT NULL,
 end_date TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('planned','active','completed','archived')),
 bird_count INTEGER NOT NULL DEFAULT 0,
 breed TEXT NOT NULL DEFAULT '',
 housing_type TEXT NOT NULL DEFAULT '',
 farm_name TEXT NOT NULL DEFAULT '',
 initial_weight REAL NOT NULL DEFAULT 0,
 notes TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_borsa_managed_cycles_status_date ON borsa_managed_cycles(status,start_date);
CREATE TABLE IF NOT EXISTS borsa_cycle_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 cycle_id INTEGER NOT NULL REFERENCES borsa_managed_cycles(id) ON DELETE CASCADE,
 log_date TEXT NOT NULL,
 age_days INTEGER NOT NULL DEFAULT 0,
 average_weight REAL NOT NULL DEFAULT 0,
 feed_kg REAL NOT NULL DEFAULT 0,
 water_liters REAL NOT NULL DEFAULT 0,
 mortality INTEGER NOT NULL DEFAULT 0,
 notes TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(cycle_id,log_date)
);
CREATE INDEX IF NOT EXISTS idx_borsa_cycle_logs_cycle_date ON borsa_cycle_logs(cycle_id,log_date);
CREATE TABLE IF NOT EXISTS borsa_content (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 section TEXT NOT NULL CHECK(section IN ('guide','video','reference','announcement')),
 title TEXT NOT NULL,
 summary TEXT NOT NULL DEFAULT '',
 body TEXT NOT NULL DEFAULT '',
 url TEXT NOT NULL DEFAULT '',
 data_json TEXT NOT NULL DEFAULT '{}',
 status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','archived')),
 sort_order INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_borsa_content_section_status ON borsa_content(section,status,sort_order,id);
