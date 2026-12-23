-- Production Hub PH-3: the graphic's working day (D-083, 13 §7.3 / §7.4) and the
-- one-time clean-up of old jobs (D-108). Member ids and Notion page ids only — no
-- names, titles, e-mails or customer data. Every query in src/prodday.js is served
-- by a primary key or an index below (D-107 FE-3, checked by test/prodday.test.mjs).

-- One row per graphic per Bangkok day: "เริ่มวัน" / "ข้ามไปก่อน" / "ปิดวัน".
-- close_mode: manual | auto (closed by the 23:59 sweep, D-083).
CREATE TABLE IF NOT EXISTS prod_member_day (
  member_id  TEXT NOT NULL,
  day        TEXT NOT NULL,                       -- YYYY-MM-DD, Asia/Bangkok
  started_at INTEGER,
  skipped_at INTEGER,
  plan_json  TEXT,                                -- task ids ticked at the start of the day (a plan, not a promise)
  closed_at  INTEGER,
  close_mode TEXT,
  PRIMARY KEY (member_id, day)
);
-- Auto close: days not closed yet, oldest first.
CREATE INDEX IF NOT EXISTS prod_member_day_open ON prod_member_day(closed_at, day);

-- D-108: what the graphic said about each old job, and what the PM / traffic decided.
-- choice: done | doing | not_mine · decision: delivered | due_set | returned | handled
CREATE TABLE IF NOT EXISTS prod_cleanup (
  task_id      TEXT PRIMARY KEY,
  member_id    TEXT NOT NULL,
  choice       TEXT NOT NULL,
  proposed_due TEXT,
  note         TEXT,
  submitted_at INTEGER NOT NULL,
  decided_by   TEXT,
  decided_at   INTEGER,
  decision     TEXT
);
-- PM / traffic list: what is still waiting for a decision.
CREATE INDEX IF NOT EXISTS prod_cleanup_open ON prod_cleanup(decided_at, choice);
