-- LINE (L-1, D-082). Message CONTENT is never stored here: only an event id (dedupe),
-- a peppered hash of the sender (rate limit) and what the system did with it.
CREATE TABLE IF NOT EXISTS line_events (
  event_id   TEXT PRIMARY KEY,
  user_hash  TEXT,
  kind       TEXT NOT NULL,
  status     TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS line_events_user ON line_events(user_hash, created_at);
