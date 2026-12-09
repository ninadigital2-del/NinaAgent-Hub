-- gem-edge D1 schema (Web Push, D-060 / D-061).
-- No task subjects or customer names are stored here (D-061).

CREATE TABLE IF NOT EXISTS devices (
  id          TEXT PRIMARY KEY,
  member_id   TEXT NOT NULL,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  label       TEXT,
  created_at  INTEGER NOT NULL,
  last_ok_at  INTEGER
);
CREATE INDEX IF NOT EXISTS devices_member ON devices(member_id);

-- Per-person switches; no row = both on.
CREATE TABLE IF NOT EXISTS prefs (
  member_id    TEXT PRIMARY KEY,
  assigned     INTEGER NOT NULL DEFAULT 1,
  digest       INTEGER NOT NULL DEFAULT 1,
  last_test_at INTEGER,
  updated_at   INTEGER
);

-- One row: feed cursor + the lease that stops two cron runs overlapping.
CREATE TABLE IF NOT EXISTS feed_state (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  cursor      TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  last_ok_at  INTEGER
);
INSERT OR IGNORE INTO feed_state (id, lease_until) VALUES (1, 0);

-- One row per notification event (dedupe). status: sent | deferred | digested | skipped | expired
CREATE TABLE IF NOT EXISTS events (
  event_key  TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL,
  kind       TEXT NOT NULL,
  task_id    TEXT,
  by_name    TEXT,
  body       TEXT,
  status     TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_status ON events(status, member_id);

-- status: sent | retry | failed | gone
CREATE TABLE IF NOT EXISTS deliveries (
  event_key  TEXT NOT NULL,
  device_id  TEXT NOT NULL,
  status     TEXT NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  next_at    INTEGER,
  last_code  INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (event_key, device_id)
);
CREATE INDEX IF NOT EXISTS deliveries_retry ON deliveries(status, next_at);

-- Session check cache: SHA-256(pepper:session) -> member, 5 minutes.
CREATE TABLE IF NOT EXISTS auth_cache (
  hash      TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  exp       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS job_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  job        TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ok         INTEGER NOT NULL,
  detail     TEXT
);
