-- PH-9: may this login open Production Hub? (admin, or "Production Hub" ticked on user-admin.html)
-- Cached with the session check (5 min). Enforced only while prod_config 'access.production' = 'on'.
ALTER TABLE auth_cache ADD COLUMN prod INTEGER NOT NULL DEFAULT 0;
