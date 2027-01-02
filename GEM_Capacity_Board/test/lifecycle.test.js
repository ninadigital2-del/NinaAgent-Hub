'use strict';
// PH-10 (13 §6.2, §7.1 · IR2-C1, IR2-C3, T40, T42): every Status change from the boards goes through
// Lifecycle.js. Fake tasks only. Run with: node GEM_Capacity_Board/test/lifecycle.test.js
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

const ID = n => String(n).repeat(32).slice(0, 32);
let pages = {}, calls = [], logs = [];
const page = (status, stage) => ({ object: 'page', properties: {
  'Status': { status: { name: status } },
  'Production Stage': { type: 'select', select: stage ? { name: stage } : null },
  'Graphic Assignee': { select: { name: 'เอ' } } } });
const ctx = {
  console, Date, JSON,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'k' }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
};
vm.createContext(ctx);
fs.readdirSync(DIR).filter(f => f.endsWith('.js')).forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f }));
ctx.notionFetch_ = (ep, method, body) => {
  const id = ep.split('/')[1];
  calls.push(method + ' ' + id + (body ? ' ' + JSON.stringify(body.properties || body) : ''));
  if (!pages[id]) return { object: 'error', status: 404, message: 'not found' };
  if (method === 'PATCH' && body.properties && body.properties.Status) pages[id].properties.Status.status.name = body.properties.Status.status.name;
  return pages[id];
};
ctx.cbLog_ = (p, action, body, outcome) => logs.push({ who: p.nickname, action, source: body.source, status: body.status, outcome });
function reset(map) { pages = {}; calls = []; logs = []; Object.keys(map).forEach(k => { pages[ID(k)] = page(map[k][0], map[k][1]); }); }
const set = (k, to, extra) => ctx.lifeSetStatus_(Object.assign({ taskId: ID(k), to, source: 'pm_board' }, extra || {}));

test('a task outside Production Hub (no stage) changes as before, with no extra audit row', () => {
  reset({ 1: ['In progress', ''] });
  const r = set(1, 'Done');
  assert.strictEqual(r.ok, true); assert.strictEqual(r.status, 'set'); assert.strictEqual(r.inHub, false);
  assert.strictEqual(pages[ID(1)].properties.Status.status.name, 'Done');
  assert.strictEqual(logs.length, 0);
});

test('T40: a Production Hub task that is not approved is not closed — the reason names its stage', () => {
  ['Queued', 'In Progress', 'Waiting Info', 'In Review', 'Revision'].forEach(stage => {
    reset({ 2: ['In progress', stage] });
    const r = set(2, 'Done');
    assert.strictEqual(r.ok, false, stage); assert.strictEqual(r.code, 'NOT_READY');
    assert.match(r.error, /ยังไม่ผ่านตรวจ/);
    assert.strictEqual(pages[ID(2)].properties.Status.status.name, 'In progress');
    assert.ok(!calls.some(c => c.startsWith('PATCH')), 'no write');
    assert.strictEqual(logs[0].outcome, 'refused: NOT_READY');
  });
});

test('approved (or delivered) + a PM pressing on the board = Done, and the audit row says from where', () => {
  ['Approved', 'Delivered'].forEach(stage => {
    reset({ 3: ['In progress', stage] });
    const r = set(3, 'Done');
    assert.strictEqual(r.ok, true); assert.strictEqual(r.inHub, true);
    assert.strictEqual(pages[ID(3)].properties.Status.status.name, 'Done');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(logs)), [{ who: 'pm_board', action: 'lifecycle', source: 'pm_board', status: 'Done', outcome: 'ok' }]);
  });
});

test('Content Planner closes only with "posted" as evidence (Scheduled is not delivery)', () => {
  reset({ 4: ['In progress', 'Approved'] });
  assert.strictEqual(set(4, 'Done', { source: 'content_planner' }).code, 'NO_EVIDENCE');
  assert.strictEqual(set(4, 'Done', { source: 'content_planner', evidence: 'posted' }).ok, true);
});

test('changes that need a reason are refused from the boards, and point to the override', () => {
  const cases = [['Not started', 'Done'], ['Done', 'In progress'], ['In progress', 'Pending'], ['Pending', 'In progress']];
  cases.forEach(([from, to]) => {
    reset({ 5: [from, 'Queued'] });
    const r = set(5, to);
    assert.strictEqual(r.code, 'NEEDS_REASON', from + '→' + to); assert.match(r.error, /override/);
    assert.strictEqual(pages[ID(5)].properties.Status.status.name, from);
  });
  reset({ 5: ['Done', 'Delivered'] });
  assert.strictEqual(set(5, 'In progress', { reason: 'ลูกค้าขอแก้หลังส่ง' }).ok, true);
});

test('Start belongs to the graphic, and nothing goes back to Not started', () => {
  reset({ 6: ['Not started', 'Queued'] });
  assert.strictEqual(set(6, 'In progress').code, 'HUB_ONLY');
  reset({ 6: ['In progress', 'In Progress'] });
  assert.strictEqual(set(6, 'Not started').code, 'NOT_ALLOWED');
});

test('same status = no write; a closed execution counts as outside the hub; bad input is refused', () => {
  reset({ 7: ['In progress', 'In Review'], 8: ['In progress', 'Closed'] });
  assert.strictEqual(set(7, 'In progress').status, 'same');
  assert.ok(!calls.some(c => c.startsWith('PATCH')));
  assert.strictEqual(set(8, 'Done').ok, true);
  assert.strictEqual(ctx.lifeSetStatus_({ taskId: 'x', to: 'Done' }).code, 'VALIDATION');
  assert.strictEqual(set(7, 'Cancelled').code, 'VALIDATION');
  assert.strictEqual(set(99, 'Done').code, 'NOTION');
});

test('T42: PM Task Status Board bulk goes through the gate — refused tasks come back with code + reason', () => {
  reset({ 1: ['In progress', ''], 2: ['In progress', 'In Review'], 3: ['In progress', 'Approved'] });
  const r = ctx.bulkUpdateStatus_([ID(1), ID(2), ID(3)], 'Done');
  assert.strictEqual(r.updated, 2); assert.strictEqual(r.ok, false);
  assert.strictEqual(r.failed.length, 1);
  assert.strictEqual(r.failed[0].pageId, ID(2)); assert.strictEqual(r.failed[0].code, 'NOT_READY');
});

test('T42: Capacity Board edits send Status through the gate and report a refusal', () => {
  reset({ 4: ['In progress', 'Revision'] });
  const r = ctx.handleEditNotionTask_({ pageId: ID(4), taskName: 'งาน', status: 'Done' });
  assert.strictEqual(r.ok, false); assert.match(r.error, /สถานะไม่เปลี่ยน.*ยังไม่ผ่านตรวจ/);
  assert.ok(calls.some(c => c.startsWith('PATCH') && c.includes('"Name"')), 'the name is still saved');
  assert.ok(!calls.some(c => c.includes('"Status"')), 'Status not written');
  reset({ 4: ['In progress', ''] });
  assert.strictEqual(ctx.handleEditNotionTask_({ pageId: ID(4), taskName: 'งาน', status: 'Done' }).ok, true);
  assert.strictEqual(pages[ID(4)].properties.Status.status.name, 'Done');
});

test('the audit row names the person who pressed (set by cbDo_)', () => {
  reset({ 3: ['In progress', 'Approved'] });
  ctx.cbBumpDataVersion_ = () => {};
  ctx.cbDo_({ memberId: 'm-9', nickname: 'พีเอ็ม', via: 'session' }, 'bulkStatus', {}, () => ctx.bulkUpdateStatus_([ID(3)], 'Done'));
  assert.strictEqual(logs[0].who, 'พีเอ็ม');
});

test('Content Planner (§7.7): a Production Hub task closes only on Posted + approved; other statuses change nothing', () => {
  ctx.cbBumpDataVersion_ = () => {};
  reset({ 1: ['In progress', 'In Review'], 2: ['In progress', 'Approved'] });
  ['Draft', 'Review', 'Approved', 'Ready', 'Scheduled'].forEach(st => {
    assert.strictEqual(ctx.lifeContentStatus_({ taskId: ID(2), status: st }).status, 'ignored', st);
  });
  assert.strictEqual(pages[ID(2)].properties.Status.status.name, 'In progress');
  const early = ctx.lifeContentStatus_({ taskId: ID(1), status: 'Posted' });
  assert.strictEqual(early.ok, true); assert.strictEqual(early.status, 'not_ready');
  assert.strictEqual(pages[ID(1)].properties.Status.status.name, 'In progress');
  assert.strictEqual(logs[logs.length - 1].outcome, 'refused: NOT_READY');
  assert.strictEqual(ctx.lifeContentStatus_({ taskId: ID(2), status: 'Posted' }).status, 'set');
  assert.strictEqual(pages[ID(2)].properties.Status.status.name, 'Done');
  assert.strictEqual(logs[logs.length - 1].who, 'content-planner');
});

test('Content Planner: a task outside Production Hub keeps the old mapping', () => {
  [['Draft', 'Not started'], ['Review', 'In progress'], ['Scheduled', 'Done'], ['Posted', 'Done']].forEach(([cp, want]) => {
    reset({ 3: [want === 'Not started' ? 'In progress' : 'Not started', ''] });
    assert.strictEqual(ctx.lifeContentStatus_({ taskId: ID(3), status: cp }).ok, true);
    assert.strictEqual(pages[ID(3)].properties.Status.status.name, want, cp);
  });
  assert.strictEqual(ctx.lifeContentStatus_({ taskId: ID(3), status: 'Cancelled' }).code, 'VALIDATION');
});

test('Content Planner reaches the gate only with the shared service key', () => {
  reset({ 2: ['In progress', 'Approved'] });
  const props = { CONTENT_PLANNER_SERVICE_KEY: 'p'.repeat(40) };
  const keep = ctx.PropertiesService;
  ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || 'k' }) };
  try {
    assert.strictEqual(ctx.cbHandlePost_({ action: 'contentStatus', serviceKey: 'x'.repeat(40), taskId: ID(2), status: 'Posted' }).error, 'AUTH_INVALID');
    assert.strictEqual(ctx.cbHandlePost_({ action: 'contentStatus', taskId: ID(2), status: 'Posted' }).error, 'AUTH_INVALID');
    assert.strictEqual(pages[ID(2)].properties.Status.status.name, 'In progress');
    assert.strictEqual(ctx.cbHandlePost_({ action: 'contentStatus', serviceKey: 'p'.repeat(40), taskId: ID(2), status: 'Posted' }).status, 'set');
  } finally { ctx.PropertiesService = keep; }
});

test('T41: the LINE button closes only for the project PM or COO/CEO; others are refused + audited', () => {
  ctx.cbBumpDataVersion_ = () => {};
  const U = c => 'U' + c.repeat(32);
  const MEM = { a: 'a'.repeat(32), b: 'b'.repeat(32), g: 'c'.repeat(32), boss: 'd'.repeat(32) };
  const member = (nick, roles, active) => ({ object: 'page', properties: { 'ชื่อเล่น': { rich_text: [{ plain_text: nick }] }, 'Role': { multi_select: roles.map(name => ({ name })) }, 'Active': { checkbox: active !== false } } });
  const links = { [U('1')]: MEM.a, [U('2')]: MEM.b, [U('3')]: MEM.g, [U('4')]: MEM.boss, [U('5')]: MEM.a };
  const keep = ctx.notionFetch_;
  ctx.notionFetch_ = (ep, method, body) => {
    if (ep.indexOf('databases/') === 0) {
      const uid = body.filter.title.equals;
      return { results: links[uid] ? [{ properties: { Member: { relation: [{ id: links[uid] }] } } }] : [] };
    }
    return keep(ep, method, body);
  };
  const go = (k, u) => ctx.lifeLineConfirm_({ taskId: ID(k), lineUserId: u });
  try {
    reset({ 6: ['In progress', ''], 7: ['In progress', 'In Review'], 9: ['In progress', ''] });
    pages[ID(6)].properties.Project = { relation: [{ id: 'e'.repeat(32) }] };
    pages[ID(7)].properties.Project = { relation: [{ id: 'e'.repeat(32) }] };
    pages['e'.repeat(32)] = { object: 'page', properties: { Owner: { multi_select: [{ name: 'PM - ยู' }] } } };
    pages[MEM.a] = member('ยู', ['PM']); pages[MEM.b] = member('เอ็ม', ['PM']);
    pages[MEM.g] = member('ท้อป', ['Graphic']); pages[MEM.boss] = member('ชัย', ['COO']);

    assert.strictEqual(go(6, U('2')).code, 'NOT_OWNER');                      // another PM
    assert.strictEqual(go(6, U('3')).code, 'NOT_PM');                         // a graphic
    assert.strictEqual(go(6, U('9')).code, 'NOT_LINKED');                     // LINE id not in the registry
    assert.strictEqual(go(6, 'not-a-line-id').code, 'VALIDATION');
    assert.strictEqual(pages[ID(6)].properties.Status.status.name, 'In progress');
    assert.deepStrictEqual(logs.map(l => l.outcome), ['refused: NOT_OWNER', 'refused: NOT_PM', 'refused: NOT_LINKED']);

    const ok = go(6, U('1'));
    assert.strictEqual(ok.status, 'set'); assert.strictEqual(ok.message, '✅ ยืนยันงาน: งานที่เลือก เรียบร้อยแล้วค่ะ 🎉 (โดย ยู)');
    assert.strictEqual(pages[ID(6)].properties.Status.status.name, 'Done');
    assert.strictEqual(logs[logs.length - 1].who, 'ยู');
    assert.strictEqual(go(6, U('5')).status, 'same');                          // pressed again → nothing twice

    const early = go(7, U('1'));                                                // in Production Hub, not reviewed yet
    assert.strictEqual(early.code, 'NOT_READY'); assert.ok(early.message.includes('รอ CD ตรวจ'));
    assert.strictEqual(go(9, U('4')).status, 'set');                           // COO, task with no project
    pages[MEM.a] = member('ยู', ['PM'], false);
    reset({ 8: ['In progress', ''] }); pages[MEM.a] = member('ยู', ['PM'], false);
    assert.strictEqual(go(8, U('1')).code, 'INACTIVE');
  } finally { ctx.notionFetch_ = keep; }
});

test('the LINE button needs the Make key; an empty key property is created, never accepted', () => {
  const props = {};
  const keep = ctx.PropertiesService;
  ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) };
  ctx.Utilities = { getUuid: () => '12345678-1234-1234-1234-123456789abc' };
  try {
    assert.strictEqual(ctx.cbHandlePost_({ action: 'lineConfirm', lineKey: '', taskId: ID(1), lineUserId: 'U' + '1'.repeat(32) }).error, 'AUTH_INVALID');
    assert.strictEqual(props.LINE_CONFIRM_KEY.length, 64);
    assert.strictEqual(ctx.cbHandlePost_({ action: 'lineConfirm', lineKey: 'x'.repeat(64) }).error, 'AUTH_INVALID');
    const r = ctx.cbHandlePost_({ action: 'lineConfirm', lineKey: props.LINE_CONFIRM_KEY, taskId: 'bad', lineUserId: 'bad' });
    assert.strictEqual(r.code, 'VALIDATION');
  } finally { ctx.PropertiesService = keep; }
});

console.log(failures ? failures + ' failed' : 'all passed');
process.exitCode = failures ? 1 : 0;
