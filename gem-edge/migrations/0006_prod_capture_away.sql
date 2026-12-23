-- Production Hub PH-3 part 2: "+ งานแทรก" (D-109) and "แจ้งไม่อยู่" (D-110).
-- New tables only. No customer data: a job title stays in prod_task_cache (≤ 120 chars).

-- D-109: jobs a graphic logged themselves; the PM / traffic confirms afterwards.
-- decision: ok (confirmed) | rejected (taken off the graphic: Graphic Assignee cleared in Notion)
CREATE TABLE IF NOT EXISTS prod_capture (
  task_id     TEXT PRIMARY KEY,                  -- Notion page id ('dry-…' on staging, no Notion write)
  request_id  TEXT NOT NULL UNIQUE,              -- the press; a retry returns the same job
  member_id   TEXT NOT NULL,
  pm          TEXT NOT NULL,                     -- "ใครสั่ง" = the PM whose Bot Inbox holds the job
  created_at  INTEGER NOT NULL,
  decided_by  TEXT,
  decided_at  INTEGER,
  decision    TEXT
);
-- PM list: what is still waiting for a decision, oldest first.
CREATE INDEX IF NOT EXISTS prod_capture_open ON prod_capture(decided_at, created_at);

-- D-110: "แจ้งไม่อยู่" — leave (full / am / pm) or a meeting / client visit (start–end), per day.
-- Not a leave approval: the company leave system stays the real one.
CREATE TABLE IF NOT EXISTS prod_away (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id   TEXT NOT NULL UNIQUE,             -- press + ':' + day index
  member_id    TEXT NOT NULL,
  name         TEXT,                             -- graphic's nickname, for the PM list
  day          TEXT NOT NULL,                    -- YYYY-MM-DD Bangkok
  kind         TEXT NOT NULL,                    -- leave | meeting
  part         TEXT,                             -- leave: full | am | pm
  start_hm     TEXT,                             -- meeting: HH:MM
  end_hm       TEXT,
  note         TEXT,                             -- meeting topic, short, optional
  created_at   INTEGER NOT NULL,
  cancelled_at INTEGER
);
CREATE INDEX IF NOT EXISTS prod_away_member ON prod_away(member_id, day);
CREATE INDEX IF NOT EXISTS prod_away_day ON prod_away(day, cancelled_at);

-- Nickname lookup for a member (away list) without scanning the cache.
CREATE INDEX IF NOT EXISTS prod_task_cache_member ON prod_task_cache(member_id);
