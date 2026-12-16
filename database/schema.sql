-- AKVERSE GLOBAL — IPO Intelligence D1 schema.
-- This mirrors the CREATE statements in worker.js (IPO_SCHEMA).
-- It is safe to run again: every statement uses IF NOT EXISTS and nothing is deleted.
-- Existing production data is never touched. New tables for planned modules
-- (markets snapshots, company intelligence, sessions) are NOT created here because
-- they do not exist in the working application yet.

CREATE TABLE IF NOT EXISTS ipo_deals (
  uid TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL, ticker TEXT, exchange TEXT, country TEXT,
  country_iso TEXT, country_iso2 TEXT, market TEXT, currency TEXT, status TEXT, phase TEXT,
  price_low REAL, price_high REAL, price_text TEXT, shares REAL, offer_value REAL, offer_value_estimated INTEGER DEFAULT 0,
  issue_type TEXT, subscription REAL, open_date TEXT, close_date TEXT, filed_date TEXT, priced_date TEXT,
  withdraw_date TEXT, expected_date TEXT, confirmed INTEGER DEFAULT 0, source TEXT, source_url TEXT,
  month TEXT NOT NULL, fetched_at TEXT, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ipo_deals_month ON ipo_deals(month);

CREATE TABLE IF NOT EXISTS ipo_calendar_events (
  id TEXT PRIMARY KEY, deal_id TEXT NOT NULL, event_date TEXT NOT NULL, label TEXT, status TEXT, kind TEXT,
  month TEXT NOT NULL, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ipo_events_month ON ipo_calendar_events(month);

CREATE TABLE IF NOT EXISTS ipo_news (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, link TEXT, publisher TEXT, publisher_url TEXT, published_at TEXT,
  summary TEXT, category TEXT, official INTEGER DEFAULT 0, source_type TEXT, country TEXT, country_iso TEXT,
  country_iso2 TEXT, first_seen TEXT, updated_at TEXT
);

CREATE TABLE IF NOT EXISTS ipo_sync_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, job TEXT NOT NULL, target TEXT, status TEXT, message TEXT,
  items INTEGER DEFAULT 0, duration_ms INTEGER, started_at TEXT, finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ipo_logs_started ON ipo_sync_logs(started_at);

CREATE TABLE IF NOT EXISTS ipo_sync_state (
  key TEXT PRIMARY KEY, value TEXT, updated_at TEXT
);
