'use strict';
// QW-7: the board's main read is cached for 60 s and dropped on every change.
// Run with: node GEM_Capacity_Board/test/cache.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DIR = path.join(__dirname, '..');
const SERVER_FILES = fs.readdirSync(DIR).filter(f => f.endsWith('.js'));
let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}

const PM = 'p'.repeat(48), STATUS_ONLY = 's'.repeat(48);

function load(opts) {
  opts = opts || {};
  const clock = { now: 1767000000000 };
  const store = new Map();
  const cache = {
    get: k => { const e = store.get(k); if (!e) return null; if (e.exp < clock.now) { store.delete(k); return null; } return e.v; },
    put: (k, v, ttl) => {
      if (opts.cacheDown && /^cb:/.test(k)) throw new Error('cache unavailable'); // only this feature's keys
      if (Buffer.byteLength(String(v), 'utf8') > 100 * 1024) throw new Error('Argument too large: value');
      store.set(k, { v: String(v), exp: clock.now + (ttl || 600) * 1000 });
    },
    remove: k => { store.delete(k); },
    getAll: ks => { const o = {}; ks.forEach(k => { const v = cache.get(k); if (v !== null) o[k] = v; }); return o; },
    putAll: (o, ttl) => { Object.keys(o).forEach(k => cache.put(k, o[k], ttl)); },
  };
  const props = { TASK_HUB_API_URL: 'https://hub.example/exec' };
  const ctx = {
    console: { log() {}, error() {}, warn() {} },
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, getProperties: () => props }) },
    CacheService: { getScriptCache: () => cache },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (a, s) => Array.from(crypto.createHash('sha256').update(String(s), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
    },
    UrlFetchApp: { fetch(url, o) {
      const body = JSON.parse(o.payload);
      let out = { ok: false, error: { code: 'UNAUTHENTICATED' } };
      if (body.action === 'whoami' && body.session === PM) out = { ok: true, data: { me: { memberId: 'm1', nickname: 'ชัย', roles: ['PM'] } } };
      if (body.action === 'whoami' && body.session === STATUS_ONLY) out = { ok: true, data: { me: { memberId: 'm4', nickname: 'เอส', roles: ['PM'], tools: ['statusboard'] } } };
      return { getContentText: () => JSON.stringify(out) };
    } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => ({ appendRow() {} }) }) },
    ContentService: { createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }), MimeType: { JSON: 'JSON' } },
    Session: { getEffectiveUser: () => ({ getEmail: () => '' }), getActiveUser: () => ({ getEmail: () => '' }) },
  };
  vm.createContext(ctx);
  SERVER_FILES.forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f }));
  // The real read opens 7 Sheets + Notion; here it is a counted stand-in.
  const reads = { n: 0 };
  let next = () => bigResult(opts.tasks || 10);
  ctx.getAllData_ = () => { reads.n++; return next(); };
  ctx.handleAssign_ = () => ({ ok: true });
  ctx.handleMarkDone_ = () => { throw new Error('Notion down'); };
  return { ctx, reads, store, clock, setNext: f => { next = f; } };
}

function bigResult(n) {
  const th = k => 'ก'.repeat(k);
  const tasks = [];
  for (let i = 0; i < n; i++) tasks.push({ id: 'page-' + i, name: 'งาน ' + i + ' ' + th(120), brandCode: 'B' + (i % 7) });
  return { ok: true, capacity: { ok: true, people: [{ name: 'อุ้ม', periodTasks: [] }], updatedAt: new Date().toISOString() }, tasks: { ok: true, tasks }, settings: {}, timings: { total: 1234 } };
}

console.log('QW-7 Capacity Board read cache');

test('a second open within 60 s reads no Sheet/Notion and returns the same data', () => {
  const { ctx, reads } = load();
  const a = ctx.getAllData(PM);
  const b = ctx.getAllData(PM);
  assert.strictEqual(reads.n, 1);
  assert.strictEqual(b.cached, true);
  assert.strictEqual(JSON.stringify(b.tasks.tasks.map(t => t.id)), JSON.stringify(a.tasks.tasks.map(t => t.id)));
});

test('every change through the board drops the cache, even a failed one', () => {
  const { ctx, reads } = load();
  ctx.getAllData(PM);
  ctx.handleAssign(PM, { taskId: 'page-1', assignee: 'อุ้ม' });
  ctx.getAllData(PM);
  assert.strictEqual(reads.n, 2, 'read after a change is fresh');
  assert.throws(() => ctx.handleMarkDone(PM, { assignee: 'อุ้ม', rowIndex: 5 }));
  ctx.getAllData(PM);
  assert.strictEqual(reads.n, 3, 'a failed change may have written part of it');
});

test('changes from the edge/doPost path drop the cache too', () => {
  const { ctx, reads } = load();
  ctx.getAllData(PM);
  ctx.doPost({ postData: { contents: JSON.stringify({ action: 'assign', session: PM, taskId: 'page-1', assignee: 'อุ้ม' }) } });
  ctx.getAllData(PM);
  assert.strictEqual(reads.n, 2);
});

test('edits made outside the board show once 60 s pass', () => {
  const { ctx, reads, clock } = load();
  ctx.getAllData(PM);
  clock.now += 59000; ctx.getAllData(PM);
  assert.strictEqual(reads.n, 1);
  clock.now += 2000; ctx.getAllData(PM);
  assert.strictEqual(reads.n, 2);
});

test('a failed or partial read is never cached', () => {
  const { ctx, reads, setNext } = load();
  setNext(() => { const r = bigResult(3); r.ok = false; r.tasks.ok = false; return r; });
  ctx.getAllData(PM); ctx.getAllData(PM);
  assert.strictEqual(reads.n, 2);
});

test('a large board (Thai text, > 100 KB) is cached in pieces that each fit', () => {
  const { ctx, reads, store } = load({ tasks: 400 });
  ctx.getAllData(PM);
  const pieces = [...store.keys()].filter(k => /^cb:all:.*#/.test(k));
  assert.ok(pieces.length > 1, 'split into pieces');
  pieces.forEach(k => assert.ok(Buffer.byteLength(store.get(k).v, 'utf8') <= 100 * 1024, k));
  assert.strictEqual(ctx.getAllData(PM).tasks.tasks.length, 400);
  assert.strictEqual(reads.n, 1);
});

test('a missing piece means a normal read, never partial data', () => {
  const { ctx, reads, store } = load({ tasks: 400 });
  ctx.getAllData(PM);
  const one = [...store.keys()].filter(k => /^cb:all:.*#.*:1$/.test(k))[0];
  store.delete(one);
  assert.strictEqual(ctx.getAllData(PM).tasks.tasks.length, 400);
  assert.strictEqual(reads.n, 2);
});

test('cache down: the board still opens and changes still work', () => {
  const { ctx, reads } = load({ cacheDown: true });
  assert.strictEqual(ctx.getAllData(PM).ok, true);
  assert.strictEqual(ctx.handleAssign(PM, { taskId: 'page-1' }).ok, true);
  assert.strictEqual(reads.n, 1);
});

test('permission is still checked on every call when the data is cached', () => {
  const { ctx } = load();
  ctx.getAllData(PM);
  assert.throws(() => ctx.getAllData(STATUS_ONLY), /AUTH_NO_ACCESS|สิทธิ์/);
  assert.throws(() => ctx.getAllData(''), /AUTH_REQUIRED|เข้าสู่ระบบ/);
});

test('page: a hidden tab skips auto-refresh and catches up when shown', () => {
  const code = fs.readFileSync(path.join(DIR, 'Code.js'), 'utf8');
  const page = code.slice(code.indexOf('function getHtml_()'));
  const fn = page.slice(page.indexOf('var lastLoadAt'), page.indexOf('function renderPeople()'));
  assert.ok(/if \(document\.hidden \|\| !shownOnScreen\) return;/.test(fn), 'hidden tab or hidden in the Hub: no refresh');
  assert.ok(/addEventListener\('visibilitychange'/.test(fn));
});

console.log(failures ? failures + ' failed' : 'all passed');
process.exit(failures ? 1 : 0);
