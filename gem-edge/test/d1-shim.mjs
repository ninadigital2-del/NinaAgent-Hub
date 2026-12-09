// Minimal D1 API over node:sqlite, so tests run the real SQL and schema.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, args.map(a => (a === undefined ? null : a))); }
  async first() { return this.db.prepare(this.sql).get(...this.args) || null; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.args).map(r => Object.assign({}, r)) }; }
  async run() { const r = this.db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; }
}

export function makeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(MIG).sort()) db.exec(fs.readFileSync(path.join(MIG, f), 'utf8'));
  return {
    raw: db,
    prepare: sql => new Stmt(db, sql),
    batch: async stmts => { const out = []; for (const s of stmts) out.push(await s.run()); return out; }
  };
}
