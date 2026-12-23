'use strict';
// QW-8: bulk status runs in batches of 3 at once, ≤ 1 batch per second,
// retries a 429 / 5xx once, and answers in the same shape as before.
// Run with: node GEM_Capacity_Board/test/bulkstatus.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}

function load(plan) {
  // plan(pageId, attempt) -> { code, body, headers }
  const clock = { now: 0 };
  const log = { batches: [], sleeps: [], calls: {} };
  const resp = r => ({ getResponseCode: () => r.code, getContentText: () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)), getHeaders: () => r.headers || {} });
  const ctx = {
    console: { log() {}, error() {}, warn() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'k' }) },
    Utilities: { sleep: ms => { log.sleeps.push(ms); clock.now += ms; } },
    UrlFetchApp: {
      fetchAll: reqs => {
        log.batches.push({ at: clock.now, ids: reqs.map(r => r.url.split('/').pop()) });
        clock.now += 300; // one round trip, all three at once
        return reqs.map(r => {
          assert.strictEqual(r.method, 'patch'); assert.strictEqual(r.muteHttpExceptions, true);
          assert.strictEqual(r.headers.Authorization, 'Bearer k');
          const id = r.url.split('/').pop();
          log.calls[id] = (log.calls[id] || 0) + 1;
          assert.deepStrictEqual(JSON.parse(r.payload), { properties: { Status: { status: { name: 'Done' } } } });
          return resp(plan(id, log.calls[id]));
        });
      },
      fetch: () => { throw new Error('bulk must not fetch one by one'); },
    },
    Date: class extends Date { static now() { return clock.now; } },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Router.js'), 'utf8'), ctx, { filename: 'Router.js' });
  return { ctx, log };
}
const OK = { code: 200, body: { object: 'page' } };
const ids = n => Array.from({ length: n }, (_, i) => 'page' + (i + 1));

console.log('QW-8 bulk status');
test('20 tasks: 7 batches of ≤ 3, never more than one batch a second, all updated', () => {
  const { ctx, log } = load(() => OK);
  const r = ctx.bulkUpdateStatus_(ids(20), 'Done');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r)), { ok: true, updated: 20, failed: [] });
  assert.strictEqual(log.batches.length, 7);
  assert.ok(log.batches.every(b => b.ids.length <= 3));
  for (let i = 1; i < log.batches.length; i++) assert.ok(log.batches[i].at - log.batches[i - 1].at >= 1000, 'batch ' + i + ' too soon');
  assert.deepStrictEqual(log.batches.flatMap(b => b.ids), ids(20), 'every task once, in order');
  assert.ok(log.batches[6].at + 300 < 10000, 'finishes well under the old 10-20 s');
});
test('dashes are removed from page ids, as before', () => {
  const { ctx, log } = load(() => OK);
  ctx.bulkUpdateStatus_(['aaaa-bbbb-cccc'], 'Done');
  assert.deepStrictEqual(log.batches[0].ids, ['aaaabbbbcccc']);
});
test('a 429 is tried again once after the pause Notion asks for; then counts as updated', () => {
  const { ctx, log } = load((id, n) => (id === 'page2' && n === 1 ? { code: 429, body: { object: 'error', message: 'rate limited' }, headers: { 'Retry-After': '2' } } : OK));
  const r = ctx.bulkUpdateStatus_(ids(3), 'Done');
  assert.strictEqual(r.ok, true); assert.strictEqual(r.updated, 3);
  assert.strictEqual(log.calls.page2, 2); assert.strictEqual(log.calls.page1, 1);
  assert.ok(log.sleeps.indexOf(2000) !== -1, 'waited Retry-After');
});
test('a 502 twice → that task is reported failed, the rest still update (partial success as before)', () => {
  const { ctx, log } = load(id => (id === 'page5' ? { code: 502, body: '<html>bad gateway</html>' } : OK));
  const r = JSON.parse(JSON.stringify(ctx.bulkUpdateStatus_(ids(6), 'Done')));
  assert.strictEqual(r.ok, false); assert.strictEqual(r.updated, 5);
  assert.deepStrictEqual(r.failed, [{ pageId: 'page5', error: 'HTTP 502' }]);
  assert.strictEqual(log.calls.page5, 2, 'one retry only');
});
test('a 400 from Notion (bad status name) is not retried and keeps Notion’s message', () => {
  const { ctx, log } = load(id => (id === 'page1' ? { code: 400, body: { object: 'error', message: 'Invalid status option' } } : OK));
  const r = JSON.parse(JSON.stringify(ctx.bulkUpdateStatus_(ids(2), 'Done')));
  assert.deepStrictEqual(r.failed, [{ pageId: 'page1', error: 'Invalid status option' }]);
  assert.strictEqual(log.calls.page1, 1);
  assert.strictEqual(r.updated, 1);
});
test('Retry-After is capped at 10 s; no ids → nothing sent', () => {
  const { ctx, log } = load((id, n) => (n === 1 ? { code: 429, body: {}, headers: { 'retry-after': '120' } } : OK));
  ctx.bulkUpdateStatus_(ids(1), 'Done');
  assert.ok(Math.max(...log.sleeps) <= 10000);
  const e = load(() => OK);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(e.ctx.bulkUpdateStatus_([], 'Done'))), { ok: true, updated: 0, failed: [] });
  assert.strictEqual(e.log.batches.length, 0);
});

console.log(failures ? failures + ' failed' : 'all passed');
process.exitCode = failures ? 1 : 0;
