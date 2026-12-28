'use strict';
// PH-5 (D-120): pilot cards from the Production Hub snapshot; everyone else keeps the sheet + "(ใหม่: n)".
// Fake names and tasks only. Run with: node GEM_Capacity_Board/test/ph5.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}
const store = {};
const ctx = {
  console, Date, JSON,
  Utilities: { formatDate: (d, tz, f) => (f === 'd MMM' ? d.getUTCDate() + ' M' : d.toISOString().slice(0, 10)) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
  CacheService: { getScriptCache: () => ({ get: k => (k in store ? store[k] : null), put: (k, v) => { store[k] = v; } }) },
};
vm.createContext(ctx);
fs.readdirSync(DIR).filter(f => f.endsWith('.js')).forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f }));
const J = x => JSON.parse(JSON.stringify(x));

const TODAY = '2026-12-28';
const sheet = () => [
  { name: 'มด', open: 9, flag: 'red', todayTasks: [{ rowIndex: 7, name: 'แถวในชีท' }], periodTasks: [] },
  { name: 'บี', open: 4, flag: 'amber', todayTasks: [], periodTasks: [] },
  { name: 'ฝน', open: 0, flag: 'green', todayTasks: [], periodTasks: [] }];
const snap = () => ({ at: 1, day: TODAY, pilot: ['มด'], people: {
  'มด': { memberId: 'm-1', n: 5, noDate: 1, toDeliver: 2, flag: 'amber', away: ['ลาบ่าย'], tasks: [
    { id: 'p-1', t: 'KV', b: 'BR', j: 'J1', d: TODAY, s: 'active', r: 0, at: 5, why: '' },
    { id: 'p-2', t: 'Banner', b: 'BR', j: 'J2', d: '2026-12-27', s: 'in_review', r: 1, at: 6, why: '' }] },
  'บี': { memberId: 'm-2', n: 3, noDate: 0, toDeliver: 0, flag: 'green' } } });

test('no snapshot yet: the board is exactly as before', () => {
  assert.deepStrictEqual(J(ctx.ph5Merge_(sheet(), TODAY)), sheet());
});

test('a pilot card reads Production Hub; others keep the sheet and get "(ใหม่: n)"; the sheet counts go back as shadow', () => {
  assert.strictEqual(ctx.ph5Store_(snap()), true);
  const [mod, bee, fon] = J(ctx.ph5Merge_(sheet(), TODAY));
  assert.strictEqual(mod.pilot, true);
  assert.strictEqual(mod.open, 5);
  assert.strictEqual(mod.flag, 'amber');
  assert.strictEqual(mod.sheetOpen, 9);
  assert.deepStrictEqual(mod.todayTasks.map(t => [t.taskId, t.exec]), [['p-1', 'active']]);
  assert.deepStrictEqual(mod.periodTasks.map(t => [t.taskId, t.exec, t.round]), [['p-2', 'in_review', 1]]);
  assert.deepStrictEqual([mod.noDate, mod.toDeliver, mod.away, mod.phStale], [1, 2, ['ลาบ่าย'], false]);
  assert.strictEqual(bee.pilot, undefined);
  assert.strictEqual(bee.open, 4, 'sheet count unchanged');
  assert.strictEqual(bee.shadow, 3);
  assert.strictEqual(fon.shadow, 0, 'nobody in Notion → new count 0');
  assert.deepStrictEqual(J(ctx.ph5Shadow_()), { day: TODAY, old: { 'มด': 9, 'บี': 4, 'ฝน': 0 } });
});

test('an old snapshot still shows, marked with its time; a bad one is refused', () => {
  store['ph5:snap'] = JSON.stringify({ got: Date.now() - 11 * 60000, snap: snap() });
  const [mod] = J(ctx.ph5Merge_(sheet(), TODAY));
  assert.strictEqual(mod.phStale, true);
  assert.strictEqual(ctx.ph5Store_({ people: {} }), false);
  assert.strictEqual(ctx.ph5Store_(null), false);
});

test('production wins over staging; staging fills in when production is quiet', () => {
  delete store['ph5:snap'];
  assert.strictEqual(ctx.ph5Store_(Object.assign(snap(), { src: 'production', at: 1 })), true);
  assert.strictEqual(ctx.ph5Store_(Object.assign(snap(), { src: 'staging', at: 2 })), false);
  assert.strictEqual(JSON.parse(store['ph5:snap']).snap.src, 'production');
  store['ph5:snap'] = JSON.stringify({ got: Date.now() - 11 * 60000, snap: Object.assign(snap(), { src: 'production' }) });
  assert.strictEqual(ctx.ph5Store_(Object.assign(snap(), { src: 'staging' })), true);
});

test('a pilot task goes back to the pool by its Notion id, with no sheet involved', () => {
  const calls = [];
  ctx.notionFetch_ = (url, method, body) => { calls.push([url, method, body]); return { object: 'page' }; };
  ctx.SpreadsheetApp = { openById: () => { throw new Error('sheet must not be opened'); } };
  assert.deepStrictEqual(J(ctx.handleUnassignTask_({ taskId: '0123456789abcdef0123456789abcdef' })), { ok: true });
  assert.deepStrictEqual(J(calls), [['pages/0123456789abcdef0123456789abcdef', 'PATCH', { properties: { 'Graphic Assignee': { select: null } } }]]);
  assert.strictEqual(ctx.handleUnassignTask_({ taskId: 'nope' }).ok, false);
});

console.log(failures ? failures + ' failing' : 'all passed');
process.exitCode = failures ? 1 : 0;
