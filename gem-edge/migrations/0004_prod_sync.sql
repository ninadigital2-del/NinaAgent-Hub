-- Production Hub PH-2: Notion → D1 task cache (13 §15.1 prod_task_cache, IR-9).
-- A cache, not the source of truth: rebuilt by the daily full sync. Short display
-- fields only (title ≤ 120 chars, no brief text, no files, no customer contacts).
-- Rows leave when the task is Done / loses its graphic / is deleted in Notion.
CREATE TABLE IF NOT EXISTS prod_task_cache (
  task_id        TEXT PRIMARY KEY,                -- Notion page id
  member_id      TEXT,                            -- '' when the graphic is not in GEM Team Member
  assignee       TEXT NOT NULL,                   -- Graphic Assignee option as shown in Notion
  status         TEXT,
  due_date       TEXT,
  scheduled_date TEXT,
  brief_ok       INTEGER NOT NULL DEFAULT 0,
  work_type      TEXT,
  job_number     TEXT,
  title          TEXT,
  brand          TEXT,
  pm             TEXT,
  edited_at      TEXT,                            -- Notion last_edited_time: unchanged = no write (FE-5)
  full_day       TEXT,                            -- day of the last full sync that saw it (reconcile)
  synced_at      INTEGER NOT NULL
);
-- Daily reconcile: what the full sync did not see any more.
CREATE INDEX IF NOT EXISTS prod_task_cache_full ON prod_task_cache(full_day);
