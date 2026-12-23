// Minimal D1 API over node:sqlite, so tests run the real SQL and schema.
// meta.rows_read / rows_written are approximated (rows returned / rows changed);
// the query-plan test in production.test.mjs is what proves queries use an index.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

class Stmt {
  constructor(db, sql, args = [], log) { this.db = db; this.sql = sql; this.args = args; this.log = log; }
  bind(...args) { return new Stmt(this.db, this.sql, args.map(a => (a === undefined ? null : a)), this.log); }
  _seen() { if (this.log) this.log.add(this.sql); }
  async first() { this._seen(); return this.db.prepare(this.sql).get(...this.args) || null; }
  async all() {
    this._seen();
    const results = this.db.prepare(this.sql).all(...this.args).map(r => Object.assign({}, r));
    const writes = /^\s*(INSERT|UPDATE|DELETE)/i.test(this.sql) ? results.length : 0;
    return { results, meta: { rows_read: results.length, rows_written: writes } };
  }
  async run() {
    this._seen();
    const r = this.db.prepare(this.sql).run(...this.args);
    return { meta: { changes: Number(r.changes), rows_read: 0, rows_written: Number(r.changes) } };
  }
}

export function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(MIG).sort()) db.exec(fs.readFileSync(path.join(MIG, f), 'utf8'));
  const log = new Set();
  return {
    raw: db,
    sqlLog: log,
    prepare: sql => new Stmt(db, sql, [], log),
    // D1 runs a batch as one transaction: all statements or none.
    batch: async stmts => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
}
