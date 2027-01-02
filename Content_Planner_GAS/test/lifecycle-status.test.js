'use strict';
// PH-10 (Production Hub 13 §7.7): with CAPACITY_BOARD_URL set, a post's status change goes to the
// Capacity Board Lifecycle gate instead of straight to Notion; failures queue and retry.
// Run with: node Content_Planner_GAS/test/lifecycle-status.test.js
const assert = require('assert');
const { loadCodeGs } = require('./mock-gas');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + err.message); }
}
const rowFrom = (COLUMNS, p) => COLUMNS.map(c => (p[c] !== undefined ? p[c] : ''));
function setup(answer) {
  const { context, sheet } = loadCodeGs([]);
  const props = context.PropertiesService.getScriptProperties();
  props.setProperty('NOTION_TOKEN', 'tok'); props.setProperty('CAPACITY_BOARD_URL', 'https://board.example/exec');
  props.setProperty('PLANNER_SERVICE_KEY', 'k'.repeat(40));
  sheet.appendRow(rowFrom(context.COLUMNS, { ID: 'c1', Brand: 'B', Title: 'A', Status: 'Approved', NotionTaskId: 'task-1' }));
  const calls = [];
  context.UrlFetchApp.fetch = (url, o) => {
    calls.push({ url, body: o.payload ? JSON.parse(o.payload) : null });
    const a = typeof answer === 'function' ? answer(calls.length) : answer;
    if (a instanceof Error) throw a;
    return { getContentText: () => JSON.stringify(a) };
  };
  return { context, props, calls };
}

test('Posted goes to the board gate with the shared key — never straight to Notion', () => {
  const { context, calls } = setup({ ok: true, status: 'set' });
  context.updateContent('c1', { Status: 'Posted' });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, 'https://board.example/exec');
  assert.deepStrictEqual(calls[0].body, { action: 'contentStatus', serviceKey: 'k'.repeat(40), taskId: 'task-1', status: 'Posted' });
  assert.ok(!calls.some(c => c.url.includes('api.notion.com')));
});

test('a failed call is queued (latest per task) and retried on the next change', () => {
  const { context, props, calls } = setup(n => (n <= 2 ? new Error('timeout') : { ok: true }));
  context.updateContent('c1', { Status: 'Ready' });
  context.updateContent('c1', { Status: 'Posted' });   // replaces the queued Ready, fails too
  const q = JSON.parse(props.getProperty('CB_STATUS_QUEUE'));
  assert.deepStrictEqual(q.map(x => x.status), ['Posted']);
  context.syncNotionTaskStatusSafely_('task-2', 'Scheduled');
  assert.strictEqual(props.getProperty('CB_STATUS_QUEUE'), null);
  assert.deepStrictEqual(calls.map(c => c.body.taskId + ':' + c.body.status), ['task-1:Ready', 'task-1:Posted', 'task-1:Posted', 'task-2:Scheduled']);
});

test('a permanent refusal is not retried; Cancelled still only comments', () => {
  const { context, props, calls } = setup({ ok: false, code: 'VALIDATION', error: 'bad', permanent: true });
  context.updateContent('c1', { Status: 'Posted' });
  assert.strictEqual(props.getProperty('CB_STATUS_QUEUE'), null);
  context.updateContent('c1', { Status: 'Cancelled' });
  assert.ok(calls[calls.length - 1].url.includes('/v1/comments'));
});
console.log(failures ? failures + ' failed' : 'all passed');
process.exitCode = failures ? 1 : 0;
