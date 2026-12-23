-- Production Hub execution data (D-081, D-083, D-104 · 13 §15.1) + D1 usage meter (D-106).
-- New tables only: the Web Push tables of 0001 are not touched.
-- No task titles, briefs, files, customer data, e-mails or session tokens are stored here.
-- Every query in src/production.js and src/usage.js is served by a primary key or an
-- index below (D-105 FE-3, checked by test/production.test.mjs).

-- One row per production task (key = Notion page id, DI-1). Graphic owns `state` (D-104).
-- state: queued | active | blocked | in_review | revision | approved | delivered | closed
CREATE TABLE IF NOT EXISTS prod_execution (
  task_id           TEXT PRIMARY KEY,
  member_id         TEXT NOT NULL,
  state             TEXT NOT NULL,
  blocked_from      TEXT,
  must_review       INTEGER NOT NULL DEFAULT 0,   -- PM/Traffic ticked "ต้องตรวจ" (D-093)
  review_round      INTEGER NOT NULL DEFAULT 0,   -- one counter, only here (13 §11 RQ5)
  client_round      INTEGER NOT NULL DEFAULT 0,   -- reopened after internal approval (CPI-2)
  version           INTEGER NOT NULL DEFAULT 1,   -- optimistic lock (CC-3)
  first_started_at  INTEGER,
  last_submitted_at INTEGER,
  updated_at        INTEGER NOT NULL
);
-- "My work": open tasks of one person, newest change first.
CREATE INDEX IF NOT EXISTS prod_execution_member ON prod_execution(member_id, state, updated_at);
-- Review queue: tasks waiting for a reviewer.
CREATE INDEX IF NOT EXISTS prod_execution_state ON prod_execution(state, last_submitted_at);

-- Append-only audit (24 months, 13 §16.1). request_id makes every press idempotent (CC-2).
CREATE TABLE IF NOT EXISTS prod_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id   TEXT NOT NULL UNIQUE,
  task_id      TEXT NOT NULL,
  actor_id     TEXT NOT NULL,
  type         TEXT NOT NULL,
  from_state   TEXT,
  to_state     TEXT,
  reason       TEXT,
  payload_json TEXT,
  version      INTEGER NOT NULL,                 -- version of prod_execution after this event
  at           INTEGER NOT NULL
);
-- History of one task, loaded only when its detail is opened (FE-6).
CREATE INDEX IF NOT EXISTS prod_events_task ON prod_events(task_id, id);
CREATE INDEX IF NOT EXISTS prod_events_at ON prod_events(at);

-- Changes still to be written to Notion / sent (processed in PH-2). seq orders them per task (CC-4).
-- kind: lifecycle | stage | notify
CREATE TABLE IF NOT EXISTS prod_outbox (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id     TEXT NOT NULL UNIQUE,             -- = request_id + ':' + kind, dedupe key for the receiver
  kind         TEXT NOT NULL,
  task_id      TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  attempts     INTEGER NOT NULL DEFAULT 0,
  next_at      INTEGER NOT NULL,
  done_at      INTEGER,
  error        TEXT,
  conflict     INTEGER NOT NULL DEFAULT 0,
  UNIQUE (task_id, seq)
);
CREATE INDEX IF NOT EXISTS prod_outbox_due ON prod_outbox(done_at, next_at);

-- "รอข้อมูล" (13 §7.4a). Internal name stays blocker.
CREATE TABLE IF NOT EXISTS prod_blockers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id     TEXT NOT NULL,
  reason_code TEXT NOT NULL,                     -- brief | client_file | pm_answer | other
  note        TEXT,
  opened_by   TEXT NOT NULL,
  opened_at   INTEGER NOT NULL,
  closed_by   TEXT,
  closed_at   INTEGER
);
CREATE INDEX IF NOT EXISTS prod_blockers_task ON prod_blockers(task_id, closed_at);

-- Settings and role lists (reviewers, traffic, alert recipients) — member ids only.
CREATE TABLE IF NOT EXISTS prod_config (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- D-106: this Worker's own D1 use per UTC day (one row per day, one write per run).
CREATE TABLE IF NOT EXISTS usage_daily (
  day        TEXT PRIMARY KEY,                   -- YYYY-MM-DD in UTC, the day Cloudflare's free quota uses
  rows_read  INTEGER NOT NULL DEFAULT 0,
  rows_written INTEGER NOT NULL DEFAULT 0,
  alerted    INTEGER NOT NULL DEFAULT 0,         -- highest level already pushed: 0, 50, 90, 100 (= brake)
  updated_at INTEGER NOT NULL
);
