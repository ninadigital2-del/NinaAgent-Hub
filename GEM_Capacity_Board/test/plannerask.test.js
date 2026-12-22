'use strict';
// "ลง Content Planner ด้วย" on create / edit task — fake Notion + fake Content Planner, no real data.
// Run: node GEM_Capacity_Board/test/plannerask.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
let failures = 0;
function test(name, fn) { try { fn(); console.log('  ok - ' + name); } catch (e) { failures++; console.log('  FAIL - ' + name + '\n    ' + (e.stack || e.message)); } }

function load(opts) {
  opts = opts || {};
  const sent = [], notion = [];
  const props = { NOTION_API_KEY: 'k', CONTENT_PLANNER_API_URL: 'https://planner.test/exec', CONTENT_PLANNER_SERVICE_KEY: 'svc' };
  if (opts.noPlannerUrl) delete props.CONTENT_PLANNER_API_URL;
  const ctx = {
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null }) },
    Utilities: { sleep() {} },
    UrlFetchApp: { fetch(url, o) {
      const reply = x => ({ getContentText: () => JSON.stringify(x), getResponseCode: () => 200 });
      if (url.indexOf('api.notion.com') !== -1) return reply(notionApi(url.split('/v1/')[1], o.method));
      const body = JSON.parse(o.payload); sent.push(body);
      if (body.action === 'postsByTask') return reply({ success: true, items: opts.existing ? [{ id: 'p1', status: 'Draft', scheduledAt: '2026-12-28T03:00:00.000Z', platforms: ['Facebook'] }] : [] });
      if (opts.plannerDown) return reply({ success: false, error: 'boom' });
      return reply({ success: true, items: body.items.map((_, i) => ({ ID: 'new' + i })) });
    } }
  };
  const notionApi = (ep, method) => {
    notion.push({ ep, method });
    if (ep === 'pages' && method === 'POST') return { id: 'aaaaaaaa-0000-0000-0000-000000000001', object: 'page' };
    if (ep.startsWith('pages/proj')) return { properties: { Owner: { multi_select: [{ name: 'PM - ทดสอบ' }] }, Brand: { relation: [{ id: 'brand1' }] } } };
    if (ep.startsWith('pages/brand1')) return { properties: { Name: { type: 'title', title: [{ plain_text: 'แบรนด์ ตัวอย่าง A' }] } } };
    if (ep.startsWith('pages/aaaaaaaa')) return { properties: { Project: { relation: [{ id: 'proj1' }] }, 'Due Date': { date: { start: '2026-12-28' } } } };
    return { object: 'error', message: 'unexpected ' + ep };
  };
  ctx.applyWorkTypeDefaults_ = () => {};
  vm.createContext(ctx);
  const src = fs.readFileSync(path.join(__dirname, '..', 'Code.js'), 'utf8');
  vm.runInContext(src + '\nthis.__x = { handleCreateTask_, pushTaskToPlanner_, plannerAskFrom_, getPlannerStateForTask_ };', ctx);
  return { x: ctx.__x, sent, notion };
}
const J = o => JSON.parse(JSON.stringify(o));
const cp = Object.assign({ enabled: true, date: '2026-12-28', platforms: ['Facebook', 'Instagram'], time: '10:00' });

console.log('Capacity Board — ลง Content Planner ด้วย');
test('create task + planner: one Draft post is sent with the project brand/owner and the new Notion task id', () => {
  const { x, sent } = load();
  const r = J(x.handleCreateTask_({ taskName: 'โพสต์ปีใหม่', projectId: 'proj1', contentPlanner: cp }));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.contentPlanner.ok, true);
  const bulk = sent.find(b => b.action === 'bulkCreate');
  assert.strictEqual(bulk.items.length, 1);
  const it = bulk.items[0];
  assert.strictEqual(it.Brand, 'แบรนด์ ตัวอย่าง A'); assert.strictEqual(it.Owner, 'PM - ทดสอบ');
  assert.strictEqual(it.Title, 'โพสต์ปีใหม่'); assert.strictEqual(it.Status, 'Draft');
  assert.strictEqual(it.NotionTaskId, 'aaaaaaaa-0000-0000-0000-000000000001');
  assert.deepStrictEqual(J(it.Platforms), ['Facebook', 'Instagram']);
  assert.ok(it.ScheduledAt.startsWith('2026-12-28T03:00'));
});
test('create task without the tick never calls the planner', () => {
  const { x, sent } = load();
  const r = J(x.handleCreateTask_({ taskName: 'ธรรมดา', projectId: 'proj1' }));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.contentPlanner, null); assert.strictEqual(sent.length, 0);
});
test('missing date or platform is refused BEFORE any task is created', () => {
  for (const bad of [{ enabled: true, platforms: ['Facebook'] }, { enabled: true, date: '2026-12-28', platforms: [] }, { enabled: true, date: '2026-12-28', platforms: ['Facebook'], mediaUrl: 'javascript:x' }]) {
    const { x, notion } = load();
    const r = J(x.handleCreateTask_({ taskName: 'x', projectId: 'proj1', contentPlanner: bad }));
    assert.strictEqual(r.ok, false); assert.match(r.error, /Content Planner/);
    assert.strictEqual(notion.filter(n => n.ep === 'pages' && n.method === 'POST').length, 0);
  }
});
test('planner down: the task still exists, the result carries a retry request (no duplicate task on retry)', () => {
  const { x } = load({ plannerDown: true });
  const r = J(x.handleCreateTask_({ taskName: 'x', projectId: 'proj1', contentPlanner: cp }));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.taskId, 'aaaaaaaa-0000-0000-0000-000000000001');
  assert.strictEqual(r.contentPlanner.ok, false);
  assert.strictEqual(r.contentPlanner.retry.posts[0].notionTaskId, r.taskId);
});
test('edit modal: a task already on the calendar is refused (no duplicate)', () => {
  const { x, sent } = load({ existing: true });
  const r = J(x.pushTaskToPlanner_({ taskId: 'aaaaaaaa-0000-0000-0000-000000000001', taskName: 'x', date: '2026-12-28', platforms: ['TikTok'] }));
  assert.strictEqual(r.ok, false); assert.strictEqual(r.exists, true);
  assert.strictEqual(sent.filter(b => b.action === 'bulkCreate').length, 0);
});
test('edit modal: a task not yet on the calendar gets one Draft post from its own project', () => {
  const { x, sent } = load();
  const r = J(x.pushTaskToPlanner_({ taskId: 'aaaaaaaa-0000-0000-0000-000000000001', taskName: 'ชื่องาน', date: '2026-12-28', platforms: ['TikTok'], title: 'หัวข้อใหม่' }));
  assert.strictEqual(r.ok, true);
  const it = sent.find(b => b.action === 'bulkCreate').items[0];
  assert.strictEqual(it.Title, 'หัวข้อใหม่'); assert.strictEqual(it.Brand, 'แบรนด์ ตัวอย่าง A');
});
test('edit modal: cannot check the planner (not configured) → refuses instead of risking a duplicate', () => {
  const { x } = load({ noPlannerUrl: true });
  const r = J(x.pushTaskToPlanner_({ taskId: 'aaaaaaaa-0000-0000-0000-000000000001', taskName: 'x', date: '2026-12-28', platforms: ['TikTok'] }));
  assert.strictEqual(r.ok, false);
});
test('edit modal: a made-up task id is refused', () => {
  const { x } = load();
  assert.strictEqual(J(x.pushTaskToPlanner_({ taskId: '../x', date: '2026-12-28', platforms: ['TikTok'] })).ok, false);
});
if (failures) { console.log(failures + ' failed'); process.exit(1); }
console.log('all passed');
