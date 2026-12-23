'use strict';
// The LINE reminder cards' "✅ โพสแล้ว"/"✅ พร้อมแล้ว" buttons call this
// backend directly from a Make.com scenario (no Task Hub login available
// there) — LINE_STATUS_KEY lets that one flow authenticate for
// action=updateStatus only, without granting any of PLANNER_SERVICE_KEY's
// other capabilities (bulkCreate/syncBrands/postsByTask) or vice versa.
// Run with: node Content_Planner_GAS/test/line-status-key.test.js
const assert = require('assert');
const { loadCodeGs } = require('./mock-gas');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}

function env() {
  const { context } = loadCodeGs([]);
  context.ContentService = { createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }), MimeType: { JSON: 'JSON' } };
  const post = b => context.doPost({ postData: { contents: JSON.stringify(b) } });
  return { context, post };
}

function seedItem(context, overrides) {
  const sheet = context.getContentSheet();
  const row = context.COLUMNS.map(col => {
    if (col === 'ID') return 'item-1';
    if (col === 'Brand') return 'AIS';
    if (col === 'Status') return 'Ready';
    if (col === 'Platforms') return 'Facebook';
    return '';
  });
  if (overrides) context.COLUMNS.forEach((col, i) => { if (overrides[col] !== undefined) row[i] = overrides[col]; });
  sheet.appendRow(row);
}

// ---------------------------------------------------------------------
test('setupLineStatusKey keeps the key in Script Properties and returns a human confirmation, not the key itself', () => {
  const { context } = env();
  const msg = context.setupLineStatusKey();
  const key = context.PropertiesService.getScriptProperties().getProperty('LINE_STATUS_KEY');
  assert.ok(typeof key === 'string' && key.length > 5, 'a random key must be stored');
  assert.ok(!msg.includes(key), 'the returned message must never leak the key value itself');
});

// ---------------------------------------------------------------------
test('updateStatus succeeds with a valid LINE_STATUS_KEY and actually changes the sheet', () => {
  const { context, post } = env();
  seedItem(context);
  context.PropertiesService.getScriptProperties().setProperty('LINE_STATUS_KEY', 'line-key-123');
  const r = post({ action: 'updateStatus', id: 'item-1', status: 'Posted', serviceKey: 'line-key-123' });
  assert.strictEqual(r.success, true, JSON.stringify(r));
  assert.strictEqual(r.item.Status, 'Posted');
});

// ---------------------------------------------------------------------
test('updateStatus is refused with no key and no session (today\'s actual bug, now closed)', () => {
  const { context, post } = env();
  seedItem(context);
  context.PropertiesService.getScriptProperties().setProperty('LINE_STATUS_KEY', 'line-key-123');
  const before = context.getContentSheet()._rows[1].slice();
  const r = post({ action: 'updateStatus', id: 'item-1', status: 'Posted' });
  assert.strictEqual(r.error, 'AUTH_REQUIRED');
  assert.deepStrictEqual(context.getContentSheet()._rows[1], before, 'nothing written on a rejected call');
});

// ---------------------------------------------------------------------
test('updateStatus is refused with the wrong key', () => {
  const { context, post } = env();
  seedItem(context);
  context.PropertiesService.getScriptProperties().setProperty('LINE_STATUS_KEY', 'line-key-123');
  const r = post({ action: 'updateStatus', id: 'item-1', status: 'Posted', serviceKey: 'wrong-key' });
  assert.strictEqual(r.error, 'AUTH_INVALID');
});

// ---------------------------------------------------------------------
test('LINE_STATUS_KEY grants updateStatus only — never bulkCreate, syncBrands, postsByTask, or any other action', () => {
  const { context, post } = env();
  context.PropertiesService.getScriptProperties().setProperty('LINE_STATUS_KEY', 'line-key-123');
  ['bulkCreate', 'syncBrands', 'postsByTask', 'list', 'delete', 'adminClientLinkRevoke'].forEach(action => {
    const r = post({ action, serviceKey: 'line-key-123', items: [], id: 'x' });
    assert.strictEqual(r.error, 'AUTH_INVALID', action + ' must not be reachable with the LINE key');
  });
});

// ---------------------------------------------------------------------
test('PLANNER_SERVICE_KEY (Capacity Board\'s key) never grants updateStatus — the two keys stay isolated', () => {
  const { context, post } = env();
  seedItem(context);
  context.PropertiesService.getScriptProperties().setProperty('PLANNER_SERVICE_KEY', 'cap-board-key');
  const r = post({ action: 'updateStatus', id: 'item-1', status: 'Posted', serviceKey: 'cap-board-key' });
  assert.strictEqual(r.error, 'AUTH_INVALID');
});

// ---------------------------------------------------------------------
test('a Task Hub session still works for updateStatus exactly as before (unaffected by the new key)', () => {
  const { context, post } = env();
  seedItem(context);
  context.PropertiesService.getScriptProperties().setProperty('TASK_HUB_API_URL', 'https://hub.example/exec');
  const GOOD = 'g'.repeat(48);
  context.UrlFetchApp = { fetch(url, o) {
    const body = JSON.parse(o.payload);
    const out = body.action === 'whoami' && body.session === GOOD ? { ok: true, data: { me: { nickname: 'ชัย' } } } : { ok: false };
    return { getContentText: () => JSON.stringify(out) };
  } };
  const r = post({ action: 'updateStatus', id: 'item-1', status: 'Posted', session: GOOD });
  assert.strictEqual(r.success, true);
});

console.log('');
if (failures) {
  console.log(failures + ' test(s) failed.');
  process.exit(1);
} else {
  console.log('All tests passed.');
}
