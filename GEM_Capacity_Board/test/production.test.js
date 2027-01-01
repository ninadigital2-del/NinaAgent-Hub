'use strict';
// PH-2: the Production Hub gateway (prodQueue / prodLifecycle) — edge key only,
// never moves Done back, writes Production Stage only when the property exists.
// Fake ids and names only. Run with: node GEM_Capacity_Board/test/production.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DIR = path.join(__dirname, '..');
let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}
const KEY_A = 'a'.repeat(64), KEY_B = 'b'.repeat(64);
const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const PAGE = '11111111-2222-3333-4444-555555555555';
const MEMBER = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function load(opts) {
  opts = opts || {};
  const props = { NOTION_API_KEY: 'test', TASK_HUB_API_URL: 'https://hub.example/exec' };
  if (opts.edge !== false) props.EDGE_PRODUCTION_KEY_HASH = sha(KEY_A) + ', ' + sha(KEY_B);
  const cache = {}, notion = [], logRows = [];
  const page = Object.assign({ object: 'page', id: PAGE, archived: false, properties: {
    'Graphic Assignee': { select: { name: 'มด' } }, Status: { status: { name: 'Not started' } },
    'Production Stage': { type: 'select', select: null } } }, opts.page || {});
  const ctx = {
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (a, s) => Array.from(crypto.createHash('sha256').update(String(s), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => ({ appendRow: r => logRows.push(r) }) }) },
    ContentService: { createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }), MimeType: { JSON: 'JSON' } },
    UrlFetchApp: { fetch(url, o) {
      const body = o.payload ? JSON.parse(o.payload) : null;
      notion.push({ url, method: o.method, body });
      let out = { object: 'error', message: 'unexpected' };
      if (/databases\/092e/.test(url)) out = { results: [{ id: MEMBER, properties: { 'ชื่อเล่น': { rich_text: [{ plain_text: 'มด ' }] } } },
        { id: 'member-top', properties: { 'ชื่อเล่น': { rich_text: [{ plain_text: 'ท็อป' }] } } }] };
      else if (/databases\/2e69.*\/query/.test(url)) out = { results: opts.tasks || [], has_more: false };
      else if (/databases\/2e69/.test(url) && o.method === 'GET') out = { properties: { 'Graphic Assignee': { select: { options: [{ name: 'มด' }, { name: 'ท้อป' }] } },
        'Production Stage': { type: 'select' } } };
      else if (/pages\/aaaaaaaa/.test(url) && o.method === 'GET') out = { object: 'page', id: MEMBER, properties: { 'ชื่อเล่น': { rich_text: [{ plain_text: opts.nick || 'มด' }] } } };
      else if (/pages$/.test(url) && o.method === 'POST') out = opts.createFails ? { object: 'error', message: 'nope' } : { object: 'page', id: 'new-page-id' };
      else if (/pages\//.test(url) && o.method === 'GET') out = opts.pageGone ? { object: 'error', status: 404, code: 'object_not_found', message: 'gone' } : page;
      else if (/pages\//.test(url) && o.method === 'PATCH') out = { object: 'page' };
      return { getContentText: () => JSON.stringify(out) };
    } },
  };
  props.ACTIVITY_LOG_SHEET_ID = 'LOG';
  vm.createContext(ctx);
  fs.readdirSync(DIR).filter(f => f.endsWith('.js')).forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f }));
  const post = b => ctx.doPost({ postData: { contents: JSON.stringify(b) } });
  return { post, notion, logRows, cache, props };
}

const notionTask = (over) => Object.assign({ id: PAGE, last_edited_time: '2026-12-23T08:00:00.000Z', properties: {
  Name: { title: [{ plain_text: 'โพสต์ทดสอบ A' }] }, Status: { status: { name: 'Not started' } },
  'Graphic Assignee': { select: { name: 'มด' } }, 'Due Date': { date: { start: '2026-12-28' } },
  'Work Type': { multi_select: [{ name: 'Artwork' }] }, 'Job Number': { formula: { string: 'JOB-1' } },
  'Brief Link': { url: 'https://drive.example/brief' } } }, over || {});

test('only the edge-production key reaches prodQueue / prodLifecycle; two callers can hold keys', () => {
  const env = load();
  assert.strictEqual(env.post({ action: 'prodQueue', session: 'p'.repeat(48) }).error, 'AUTH_INVALID');
  assert.strictEqual(env.post({ action: 'prodQueue', agentKey: 'x'.repeat(64) }).error, 'AUTH_INVALID');
  assert.strictEqual(env.post({ action: 'prodQueue', agentKey: KEY_A }).ok, true);
  assert.strictEqual(env.post({ action: 'prodQueue', agentKey: KEY_B }).ok, true);
  assert.strictEqual(load({ edge: false }).post({ action: 'prodQueue', agentKey: KEY_A }).error, 'AUTH_INVALID');
  assert.match(env.post({ action: 'assign', agentKey: KEY_A, taskId: 't' }).error, /FORBIDDEN/);
});

test('prodQueue: maps the graphic nickname to a member id; full vs changes-only query', () => {
  const env = load({ tasks: [notionTask(), notionTask({ id: 'x2', properties: { Status: { status: { name: 'Done' } }, 'Graphic Assignee': { select: null } } }),
    notionTask({ id: 'x3', properties: Object.assign({}, notionTask().properties, { 'Graphic Assignee': { select: { name: 'คนใหม่' } } }) })] });
  const full = env.post({ action: 'prodQueue', agentKey: KEY_A, since: '' });
  assert.strictEqual(full.full, true);
  const q = env.notion.find(c => /2e69.*query/.test(c.url)).body;
  assert.ok(JSON.stringify(q).includes('is_not_empty'));
  const t = full.tasks[0];
  assert.deepStrictEqual([t.memberId, t.assignee, t.dueDate, t.briefOk, t.jobNumber], [MEMBER, 'มด', '2026-12-28', true, 'JOB-1']);
  assert.deepStrictEqual(full.tasks[1], { taskId: 'x2', assignee: '', status: 'Done', archived: false, edited: '2026-12-23T08:00:00.000Z' });
  assert.deepStrictEqual(full.unmapped, ['คนใหม่']);
  const top = load({ tasks: [notionTask({ properties: Object.assign({}, notionTask().properties, { 'Graphic Assignee': { select: { name: 'ท้อป' } } }) })] })
    .post({ action: 'prodQueue', agentKey: KEY_A, since: '' });
  assert.strictEqual(top.tasks[0].memberId, 'member-top', 'ท้อป in the task = ท็อป in GEM Team Member');
  env.post({ action: 'prodQueue', agentKey: KEY_A, since: '2026-12-23T07:58:00Z' });
  const q2 = env.notion.filter(c => /2e69.*query/.test(c.url)).pop().body;
  assert.strictEqual(q2.filter.timestamp, 'last_edited_time');
  assert.strictEqual(env.logRows.length, 0, 'reading the queue is not logged');
});

test('prodTaskCheck (PH-10 CC-5): one live read of one task, edge key only, same shape as prodQueue', () => {
  const env = load();
  assert.strictEqual(env.post({ action: 'prodTaskCheck', session: 'p'.repeat(48), taskId: PAGE }).error, 'AUTH_INVALID');
  assert.match(env.post({ action: 'prodTaskCheck', agentKey: KEY_A, taskId: 'not-a-page' }).error, /VALIDATION/);
  const r = env.post({ action: 'prodTaskCheck', agentKey: KEY_A, taskId: PAGE });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual([r.task.taskId, r.task.memberId, r.task.assignee, r.task.status], [PAGE, MEMBER, 'มด', 'Not started']);
  assert.strictEqual(env.notion.filter(c => c.method === 'PATCH' || (c.method === 'POST' && !/\/query$/.test(c.url))).length, 0, 'read-only (the member list is a query)');
  assert.strictEqual(env.logRows.length, 0, 'a read is not logged');
  const none = load({ page: { properties: { 'Graphic Assignee': { select: null }, Status: { status: { name: 'In progress' } } } } })
    .post({ action: 'prodTaskCheck', agentKey: KEY_A, taskId: PAGE });
  assert.deepStrictEqual(none.task, { taskId: PAGE, assignee: '', status: 'In progress', archived: false, edited: '' });
  assert.strictEqual(load({ pageGone: true }).post({ action: 'prodTaskCheck', agentKey: KEY_A, taskId: PAGE }).ok, false);
});

test('prodLifecycle: In progress + stage in one write, logged once; retry returns the first answer', () => {
  const env = load();
  const r = env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, status: 'In progress', stage: 'In Progress', eventId: 'req-1:lifecycle' });
  assert.deepStrictEqual([r.ok, r.status, r.stage], [true, 'set', 'set']);
  const patch = env.notion.filter(c => c.method === 'PATCH');
  assert.strictEqual(patch.length, 1);
  assert.deepStrictEqual(Object.keys(patch[0].body.properties).sort(), ['Production Stage', 'Status']);
  assert.strictEqual(env.logRows.length, 1);
  const again = env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, status: 'In progress', eventId: 'req-1:lifecycle' });
  assert.strictEqual(again.replay, true);
  assert.strictEqual(env.notion.filter(c => c.method === 'PATCH').length, 1);
});

test('prodLifecycle never moves Done back; stage skipped until the Notion field exists', () => {
  const done = load({ page: { properties: { 'Graphic Assignee': { select: { name: 'มด' } }, Status: { status: { name: 'Done' } } } } });
  const r = done.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, status: 'In progress', stage: 'Revision' });
  assert.deepStrictEqual([r.ok, r.status, r.stage], [true, 'conflict', 'no_property']);
  assert.strictEqual(done.notion.filter(c => c.method === 'PATCH').length, 0);
  assert.strictEqual(done.logRows.length, 0);
});

test('prodLifecycle refuses non-production tasks, bad values; deleted page is a permanent error', () => {
  const env = load({ page: { properties: { 'Graphic Assignee': { select: null }, Status: { status: { name: 'Not started' } } } } });
  assert.strictEqual(env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, status: 'Done' }).permanent, true);
  assert.match(env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, status: 'Cancelled' }).error, /VALIDATION/);
  assert.match(env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, stage: 'Whatever' }).error, /VALIDATION/);
  const gone = load({ pageGone: true }).post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, status: 'Done' });
  assert.deepStrictEqual([gone.ok, gone.permanent], [false, true]);
});

test('prodLifecycle writes Due Date only when a PM accepted a new date (D-108); bad date refused', () => {
  const env = load();
  const r = env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, due: '2026-12-29', eventId: 'req-9:due' });
  assert.deepStrictEqual([r.ok, r.due], [true, 'set']);
  const patch = env.notion.filter(c => c.method === 'PATCH');
  assert.deepStrictEqual(patch[0].body.properties, { 'Due Date': { date: { start: '2026-12-29' } } });
  assert.match(env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, due: '29/12/2026' }).error, /VALIDATION/);
  const same = load({ page: { properties: { 'Graphic Assignee': { select: { name: 'มด' } }, Status: { status: { name: 'In progress' } },
    'Due Date': { date: { start: '2026-12-29' } } } } });
  assert.strictEqual(same.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, due: '2026-12-29' }).due, 'same');
  assert.strictEqual(same.notion.filter(c => c.method === 'PATCH').length, 0);
});

test('prodCapture (D-109): In progress task for the graphic, in the PM Bot Inbox; retry returns the same page', () => {
  const env = load({ nick: 'ท็อป' });
  const r0 = env.post({ action: 'prodCapture', agentKey: KEY_A, memberId: MEMBER, title: 'ป้ายด่วน', pm: 'PM - ไม่มีจริง', eventId: 'cap-1' });
  assert.strictEqual(r0.ok, false); assert.strictEqual(r0.permanent, true);
  assert.match(env.post({ action: 'prodCapture', agentKey: KEY_A, memberId: MEMBER, title: 'x', pm: 'PM - A' }).error, /VALIDATION: title/);
  assert.match(env.post({ action: 'prodCapture', agentKey: KEY_A, memberId: MEMBER, title: 'ป้ายด่วน', pm: 'นาย A' }).error, /VALIDATION: pm/);
  assert.match(env.post({ action: 'prodCapture', session: 's'.repeat(48), memberId: MEMBER, title: 'ป้ายด่วน', pm: 'PM - A' }).error || '', /AUTH_INVALID|Unknown/);
});

test('prodCapture writes the task with the Notion spelling of the graphic; logged once', () => {
  const env = load({ nick: 'ท็อป' });
  // The fake team list answers every GEM Team Member query: 'มด' doubles as a PM ("PM - มด").
  const ok = env.post({ action: 'prodCapture', agentKey: KEY_A, memberId: MEMBER, title: 'ป้ายด่วน', pm: 'PM - มด', due: '2026-12-30', eventId: 'cap-0003' });
  assert.strictEqual(ok.ok, true, JSON.stringify(ok));
  assert.strictEqual(ok.taskId, 'new-page-id');
  assert.strictEqual(ok.assignee, 'ท้อป');                         // Notion option, not the typed nickname
  const post = env.notion.filter(c => c.method === 'POST' && /pages$/.test(c.url)).pop().body;
  assert.strictEqual(post.properties.Status.status.name, 'In progress');
  assert.strictEqual(post.properties['Graphic Assignee'].select.name, 'ท้อป');
  assert.deepStrictEqual(post.properties['Due Date'], { date: { start: '2026-12-30' } });
  assert.strictEqual(post.properties['Production Stage'].select.name, 'In Progress');
  assert.deepStrictEqual(post.properties['Created By (Hub)'], { relation: [{ id: MEMBER }] });
  const again = env.post({ action: 'prodCapture', agentKey: KEY_A, memberId: MEMBER, title: 'ป้ายด่วน', pm: 'PM - มด', eventId: 'cap-0003' });
  assert.strictEqual(again.replay, true);
  assert.strictEqual(env.logRows.filter(x => x[4] === 'prodCapture').length, 1);
  const fails = load({ createFails: true }).post({ action: 'prodCapture', agentKey: KEY_A, memberId: MEMBER, title: 'ป้ายด่วน', pm: 'PM - มด' });
  assert.strictEqual(fails.ok, false);
});

test('prodLifecycle unassign clears Graphic Assignee (PM did not confirm a งานแทรก)', () => {
  const env = load();
  const r = env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, unassign: true, eventId: 'cpr-1:unassign' });
  assert.deepStrictEqual([r.ok, r.unassign], [true, 'set']);
  assert.deepStrictEqual(env.notion.filter(c => c.method === 'PATCH')[0].body.properties, { 'Graphic Assignee': { select: null } });
  assert.match(env.post({ action: 'prodLifecycle', agentKey: KEY_A, taskId: PAGE, unassign: 'yes' }).error, /VALIDATION/);
});

test('prodQueue full sync also returns the PM names (D-109); a change-only round does not', () => {
  const env = load({ tasks: [] });
  const full = env.post({ action: 'prodQueue', agentKey: KEY_A, since: '' });
  assert.ok(Array.isArray(full.pms));
  assert.strictEqual(env.post({ action: 'prodQueue', agentKey: KEY_A, since: '2026-12-23T07:58:00Z' }).pms, undefined);
});

if (failures) { console.log(failures + ' failed'); process.exit(1); }
console.log('all passed');
