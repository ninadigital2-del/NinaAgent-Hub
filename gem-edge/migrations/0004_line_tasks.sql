-- LINE L-3 (D-111): the last batch of tasks a LINE message created, so the word "ยกเลิก" can undo it
-- (valid 10 minutes, one batch per member). Only Task Hub task ids — never message text.
CREATE TABLE IF NOT EXISTS line_batches (
  member_id TEXT PRIMARY KEY,
  task_ids TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
