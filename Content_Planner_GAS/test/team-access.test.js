'use strict';
// Team side of the planner API needs the GEM Task Hub login; the Capacity
// Board import uses a shared service key; client links keep working and
// only ever get Task Hub tasks marked "ให้ลูกค้าเห็น".
// Run with: node Content_Planner_GAS/test/team-access.test.js
const assert = require('assert');
const { loadCodeGs } = require('./mock-gas');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}

const GOOD = 'g'.repeat(48), NO_TICK = 'n'.repeat(48), TICKED = 't'.repeat(48);
function env(opts) {
  opts = opts || {};
  const { context } = loadCodeGs([]);
  context.ContentService = { createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }), MimeType: { JSON: 'JSON' } };
  const props = context.PropertiesService.getScriptProperties();
  props.setProperty('CLIENT_LINK_SECRET', 'test-secret');
  if (!opts.noHub) props.setProperty('TASK_HUB_API_URL', 'https://hub.example/exec');
  props.setProperty('TASK_HUB_AGENT_KEY', 'agent-key');
  props.setProperty('PLANNER_SERVICE_KEY', 'svc-key');
  const calls = [];
  context.UrlFetchApp = { fetch(url, o) {
    const body = JSON.parse(o.payload); calls.push(body);
    let out;
    if (body.action === 'whoami') out = body.session === GOOD ? { ok: true, data: { me: { nickname: 'ชัย' } } }
      : body.session === NO_TICK ? { ok: true, data: { me: { nickname: 'เอ็น', tools: ['taskhub'] } } }
      : body.session === TICKED ? { ok: true, data: { me: { nickname: 'ที', tools: ['planner'] } } }
      : { ok: false, error: { code: 'UNAUTHENTICATED' } };
    else if (body.action === 'brandTasks') out = { ok: true, data: { brandFound: true, tasks: [{ taskId: 'GEM-1', subject: body.data.clientOnly ? 'client' : 'team' }] } };
    return { getContentText: () => JSON.stringify(out) };
  } };
  const post = b => context.doPost({ postData: { contents: JSON.stringify(b) } });
  const get = p => context.doGet({ parameter: p });
  return { context, calls, post, get };
}

test('the bare /exec URL no longer returns content, owners, brands or follow-ups', () => {
  const { get } = env();
  ['list', 'owners', 'brands', 'followups', 'tasks'].forEach(a => assert.strictEqual(get({ action: a }).error, 'AUTH_REQUIRED', a));
});

test('team POST without a login, or with a wrong one, is refused; nothing is written', () => {
  const { post, context } = env();
  assert.strictEqual(post({ action: 'list' }).error, 'AUTH_REQUIRED');
  assert.strictEqual(post({ action: 'list', session: 'x'.repeat(48) }).error, 'AUTH_INVALID');
  assert.strictEqual(post({ action: 'create', data: { Title: 'x' }, session: 'x'.repeat(48) }).error, 'AUTH_INVALID');
  assert.strictEqual(post({ action: 'adminClientLinkInfo', brand: 'AIS' }).error, 'AUTH_REQUIRED');
  const sheet = context.getContentSheet();
  assert.strictEqual(sheet.getLastRow(), 1, 'only the header row');
});

test('a valid Task Hub login reads and writes; Task Hub is asked once, then cached', () => {
  const { post, calls } = env();
  const r = post({ action: 'list', session: GOOD });
  assert.strictEqual(r.success, true);
  assert.strictEqual(post({ action: 'brands', session: GOOD }).success, true);
  assert.strictEqual(calls.filter(c => c.action === 'whoami').length, 1);
  const c = post({ action: 'create', session: GOOD, data: { Brand: 'AIS', Title: 'โพสต์', Platforms: ['Facebook'], ScheduledAt: '2026-12-10T03:00:00Z', Status: 'Draft' } });
  assert.strictEqual(c.success, true, JSON.stringify(c));
});

test('no TASK_HUB_API_URL yet: a clear "not configured" error, not a crash', () => {
  const { post } = env({ noHub: true });
  assert.strictEqual(post({ action: 'list', session: GOOD }).error, 'AUTH_NOT_CONFIGURED');
});

test('Capacity Board service key: only bulkCreate, only the right key', () => {
  const { post } = env();
  const items = [{ Brand: 'AIS', Title: 'นำเข้า', Platforms: ['Facebook'], ScheduledAt: '2026-12-10T03:00:00Z', Status: 'Draft' }];
  assert.strictEqual(post({ action: 'bulkCreate', items, serviceKey: 'svc-key' }).success, true);
  assert.strictEqual(post({ action: 'bulkCreate', items, serviceKey: 'nope' }).error, 'AUTH_INVALID');
  assert.strictEqual(post({ action: 'list', serviceKey: 'svc-key' }).error, 'AUTH_INVALID', 'service key cannot read');
  assert.notStrictEqual(post({ action: 'syncBrands', serviceKey: 'svc-key' }).error, 'AUTH_INVALID', 'service key may ask for a brand sync');
  assert.strictEqual(post({ action: 'syncBrands', serviceKey: 'nope' }).error, 'AUTH_INVALID');
  assert.notStrictEqual(post({ action: 'postsByTask', serviceKey: 'svc-key', taskId: 'x' }).error, 'AUTH_INVALID', 'service key may look up posts by task');
  assert.strictEqual(post({ action: 'postsByTask', serviceKey: 'nope', taskId: 'x' }).error, 'AUTH_INVALID');
  assert.strictEqual(post({ action: 'delete', id: 'x', serviceKey: 'svc-key' }).error, 'AUTH_INVALID');
});

test('team gets every brand task from Task Hub; a client link asks Task Hub for client-visible ones only', () => {
  const { post, get, calls, context } = env();
  const team = post({ action: 'tasks', session: GOOD, brand: 'AIS' });
  assert.strictEqual(team.tasks[0].subject, 'team');
  const tb = calls.find(c => c.action === 'brandTasks');
  assert.strictEqual(tb.agentKey, 'agent-key');
  assert.deepStrictEqual(tb.data, { brand: 'AIS', clientOnly: false });
  assert.deepStrictEqual(post({ action: 'tasks', session: GOOD }).tasks.length, 1);
  assert.deepStrictEqual(calls.filter(c => c.action === 'brandTasks')[1].data, { allBrands: true });
  const t = context.signClientLink_('AIS');
  const client = get({ action: 'tasks', brand: 'AIS', t });
  assert.strictEqual(client.tasks[0].subject, 'client');
  assert.deepStrictEqual(calls.filter(c => c.action === 'brandTasks')[2].data, { brand: 'AIS', clientOnly: true });
  assert.strictEqual(get({ action: 'tasks', brand: 'AIS', t: 'forged' }).error, 'LINK_INVALID');
});

test('setupTaskHubLink keeps the key in Script Properties and returns only its hash', () => {
  const { context } = env();
  const hash = context.setupTaskHubLink();
  const key = context.PropertiesService.getScriptProperties().getProperty('TASK_HUB_AGENT_KEY');
  assert.ok(/^[0-9a-f]{64}$/.test(hash));
  assert.ok(key && hash !== key);
  assert.strictEqual(hash, require('crypto').createHash('sha256').update(key).digest('hex'));
});

console.log('');
test('per-page tick: without "planner" the team side is refused; with it, it works', () => {
  const { post, context } = env();
  assert.strictEqual(post({ action: 'list', session: NO_TICK }).error, 'AUTH_NO_ACCESS');
  assert.strictEqual(post({ action: 'create', session: NO_TICK, data: { Title: 'x' } }).error, 'AUTH_NO_ACCESS');
  assert.strictEqual(context.getContentSheet().getLastRow(), 1);
  assert.strictEqual(post({ action: 'list', session: TICKED }).success, true);
});

if (failures) { console.log(failures + ' test(s) failed.'); process.exit(1); } else console.log('All tests passed.');
