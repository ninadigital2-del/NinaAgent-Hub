// D-106: count this Worker's own D1 use, keep one row per UTC day, warn the COO
// and pull the write brake before Cloudflare's daily quota stops everything.
//
// meter(db) wraps env.DB: every statement adds its meta.rows_read / rows_written.
// flush() writes the run's totals as ONE upsert (FE-5: one write per run, not per query).

export const FREE = { reads: 5000000, writes: 100000 };   // Workers Free plan, per UTC day
export const BRAKE_WRITES = 50000;                          // ~20x normal use (13 §6.4)

export function utcDay(now) { return new Date(now).toISOString().slice(0, 10); }

export function meter(db) {
  const counts = { reads: 0, writes: 0 };
  const add = m => { if (m) { counts.reads += Number(m.rows_read) || 0; counts.writes += Number(m.rows_written) || 0; } };
  const wrap = stmt => ({
    bind: (...a) => wrap(stmt.bind(...a)),
    // .first() has no meta in D1, so read through .all() and take the first row.
    first: async () => { const r = await stmt.all(); add(r.meta); return (r.results || [])[0] || null; },
    all: async () => { const r = await stmt.all(); add(r.meta); return r; },
    run: async () => { const r = await stmt.run(); add(r.meta); return r; },
    inner: stmt
  });
  const wrapped = {
    prepare: sql => wrap(db.prepare(sql)),
    batch: async stmts => { const out = await db.batch(stmts.map(s => s.inner || s)); out.forEach(r => add(r && r.meta)); return out; },
    raw: db.raw
  };
  return { db: wrapped, counts };
}

// The level reached today: 0 · 50 · 90 · 100 (= write brake on).
export function levelOf(row) {
  if (!row) return 0;
  if (row.rows_written >= BRAKE_WRITES) return 100;
  const pct = Math.max(row.rows_read / FREE.reads, row.rows_written / FREE.writes);
  return pct >= 0.9 ? 90 : pct >= 0.5 ? 50 : 0;
}

export function percentOf(row) {
  if (!row) return 0;
  return Math.round(100 * Math.max(row.rows_read / FREE.reads, row.rows_written / FREE.writes));
}

// Adds this run's totals to today's row (+1 for the upsert itself) and returns the row.
export async function flush(rawDb, counts, now) {
  return rawDb.prepare(`INSERT INTO usage_daily (day, rows_read, rows_written, alerted, updated_at) VALUES (?, ?, ?, 0, ?)
    ON CONFLICT(day) DO UPDATE SET rows_read = rows_read + excluded.rows_read, rows_written = rows_written + excluded.rows_written,
    updated_at = excluded.updated_at RETURNING day, rows_read, rows_written, alerted`)
    .bind(utcDay(now), counts.reads, counts.writes + 1, now).first();
}

// True when today's writes reached the brake: production writes are refused until 00:00 UTC (07:00 Bangkok).
export async function brakeOn(db, now) {
  const row = await db.prepare('SELECT rows_written FROM usage_daily WHERE day = ?').bind(utcDay(now)).first();
  return !!row && row.rows_written >= BRAKE_WRITES;
}
