-- LINE account linking (L-2, D-106).
-- auth_cache keeps who is an Executive/admin (decides who may link the personal LINE) and the display name.
ALTER TABLE auth_cache ADD COLUMN exec INTEGER NOT NULL DEFAULT 0;
ALTER TABLE auth_cache ADD COLUMN name TEXT;

-- One-time link codes. Only a peppered hash of the code is stored; valid 10 minutes, once.
CREATE TABLE IF NOT EXISTS line_link_codes (
  code_hash   TEXT PRIMARY KEY,
  channel     TEXT NOT NULL,
  member_id   TEXT NOT NULL,
  member_name TEXT,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER
);
CREATE INDEX IF NOT EXISTS line_link_codes_member ON line_link_codes(member_id, channel);

-- LINE user <-> Hub member, per official account (channel). Revoked rows are kept as history.
CREATE TABLE IF NOT EXISTS line_bindings (
  channel      TEXT NOT NULL,
  line_user_id TEXT NOT NULL,
  member_id    TEXT NOT NULL,
  member_name  TEXT,
  verified_at  INTEGER NOT NULL,
  revoked_at   INTEGER,
  revoked_by   TEXT,
  PRIMARY KEY (channel, line_user_id)
);
CREATE INDEX IF NOT EXISTS line_bindings_member ON line_bindings(member_id, channel);
