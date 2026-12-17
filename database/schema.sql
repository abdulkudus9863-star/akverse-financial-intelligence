-- AKVERSE FINANCIAL INTELLIGENCE — IPO Intelligence D1 schema.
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

-- ------------------------------------------------------------------
-- TARIFF INTELLIGENCE — designed reference tables.
-- These mirror the data model for Section 7, but the Worker does NOT
-- create or populate them automatically. The live Tariff Intelligence
-- module uses read-only provider APIs and caches. Apply these only if
-- you later choose to persist snapshots; existing tables are untouched.
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS tariff_countries (
  iso3 TEXT PRIMARY KEY, iso2 TEXT, name TEXT NOT NULL, region TEXT,
  income TEXT, lat REAL, lon REAL, comtrade_reporter_code INTEGER,
  source TEXT, updated_at TEXT
);

CREATE TABLE IF NOT EXISTS tariff_trade_observations (
  id TEXT PRIMARY KEY, reporting_country TEXT NOT NULL, partner_country TEXT NOT NULL,
  direction TEXT NOT NULL, hs_code TEXT NOT NULL, reporting_year INTEGER NOT NULL,
  trade_value REAL, currency TEXT DEFAULT 'USD', unit TEXT, trade_regime TEXT,
  source TEXT, source_url TEXT, fetched_at TEXT,
  UNIQUE(reporting_country, partner_country, direction, hs_code, reporting_year, source)
);
CREATE INDEX IF NOT EXISTS idx_tariff_trade_lookup
  ON tariff_trade_observations(reporting_country, partner_country, reporting_year);

CREATE TABLE IF NOT EXISTS tariff_observations (
  id TEXT PRIMARY KEY, importing_country TEXT NOT NULL, origin_country TEXT,
  hs_code TEXT, measure_type TEXT NOT NULL, rate_text TEXT, unit TEXT,
  effective_date TEXT, expiry_date TEXT, trade_regime TEXT, reporting_year INTEGER,
  source TEXT, source_url TEXT, verification_status TEXT, fetched_at TEXT,
  UNIQUE(importing_country, origin_country, hs_code, measure_type, trade_regime, effective_date, source)
);
CREATE INDEX IF NOT EXISTS idx_tariff_obs_lookup
  ON tariff_observations(importing_country, hs_code, reporting_year);

CREATE TABLE IF NOT EXISTS tariff_agreements (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, participants TEXT NOT NULL,
  effective_date TEXT, coverage TEXT, note TEXT, source_url TEXT,
  verification_status TEXT, updated_at TEXT
);

CREATE TABLE IF NOT EXISTS tariff_policy_measures (
  id TEXT PRIMARY KEY, country TEXT, trading_partner TEXT, hs_code TEXT,
  measure_type TEXT, previous_measure TEXT, new_measure TEXT,
  announcement_date TEXT, effective_date TEXT, status TEXT,
  source TEXT, source_url TEXT, last_verified TEXT, fetched_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tariff_policy_date ON tariff_policy_measures(announcement_date);

-- ------------------------------------------------------------------
-- TARIFF INTELLIGENCE — designed reference tables.
-- These mirror the data model for Section 7, but the Worker does NOT
-- create or populate them automatically. The live Tariff Intelligence
-- module uses read-only provider APIs and caches. Apply these only if
-- you later choose to persist snapshots; existing tables are untouched.
-- ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS tariff_countries (
  iso3 TEXT PRIMARY KEY, iso2 TEXT, name TEXT NOT NULL, region TEXT,
  income TEXT, lat REAL, lon REAL, comtrade_reporter_code INTEGER,
  source TEXT, updated_at TEXT
);

CREATE TABLE IF NOT EXISTS tariff_trade_observations (
  id TEXT PRIMARY KEY, reporting_country TEXT NOT NULL, partner_country TEXT NOT NULL,
  direction TEXT NOT NULL, hs_code TEXT NOT NULL, reporting_year INTEGER NOT NULL,
  trade_value REAL, currency TEXT DEFAULT 'USD', unit TEXT, trade_regime TEXT,
  source TEXT, source_url TEXT, fetched_at TEXT,
  UNIQUE(reporting_country, partner_country, direction, hs_code, reporting_year, source)
);
CREATE INDEX IF NOT EXISTS idx_tariff_trade_lookup
  ON tariff_trade_observations(reporting_country, partner_country, reporting_year);

CREATE TABLE IF NOT EXISTS tariff_observations (
  id TEXT PRIMARY KEY, importing_country TEXT NOT NULL, origin_country TEXT,
  hs_code TEXT, measure_type TEXT NOT NULL, rate_text TEXT, unit TEXT,
  effective_date TEXT, expiry_date TEXT, trade_regime TEXT, reporting_year INTEGER,
  source TEXT, source_url TEXT, verification_status TEXT, fetched_at TEXT,
  UNIQUE(importing_country, origin_country, hs_code, measure_type, trade_regime, effective_date, source)
);
CREATE INDEX IF NOT EXISTS idx_tariff_obs_lookup
  ON tariff_observations(importing_country, hs_code, reporting_year);

CREATE TABLE IF NOT EXISTS tariff_agreements (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, participants TEXT NOT NULL,
  effective_date TEXT, coverage TEXT, note TEXT, source_url TEXT,
  verification_status TEXT, updated_at TEXT
);

CREATE TABLE IF NOT EXISTS tariff_policy_measures (
  id TEXT PRIMARY KEY, country TEXT, trading_partner TEXT, hs_code TEXT,
  measure_type TEXT, previous_measure TEXT, new_measure TEXT,
  announcement_date TEXT, effective_date TEXT, status TEXT,
  source TEXT, source_url TEXT, last_verified TEXT, fetched_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tariff_policy_date ON tariff_policy_measures(announcement_date);
