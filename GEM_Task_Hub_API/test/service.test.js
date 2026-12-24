'use strict';
// Run: node GEM_Task_Hub_API/test/service.test.js
const assert = require('assert');
const { test, done } = require('./harness');
const { IDS, setup } = require('./fixtures');

function hubPages(env) { return Object.values(env.notion.pages).filter(p => p.parent.database_id === 'db-hub'); }

(async () => {
  console.log('Capture & lifecycle');
  await test('#1 subject only -> Inbox, Task ID from backend', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const r = coo('createTask', { subject: 'ส่งราคาโฆษณา Q1' });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.data.task.status, 'Inbox');
    assert.ok(/^HUBSTG-\d+$/.test(r.data.task.taskId));
  });
  await test('owner + next action -> Open; self-assign is auto-acknowledged', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.coo, nextAction: 'โทร' }).data.task;
    assert.strictEqual(t.status, 'Open');
    assert.ok(t.acknowledgedAt);
    assert.ok(!t.flags.includes('acknowledgementPending'));
  });
  await test('empty subject rejected; nothing written', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    assert.strictEqual(coo('createTask', { subject: '  ' }).error.code, 'VALIDATION');
    assert.strictEqual(hubPages(env).length, 0);
  });
  await test('brand with exactly one company auto-fills Company', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const brand = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', company = 'cccccccc-bbbb-cccc-dddd-eeeeeeeeeeee';
    env.notion.pages[brand] = { id: brand, parent: { database_id: 'db-brand' }, properties: { Companies: { relation: [{ id: company }] } }, children: [] };
    const t = coo('createTask', { subject: 'x', brandId: brand }).data.task;
    assert.strictEqual(t.companyId, company);
  });
  await test('changing the brand later moves Company to the new brand\'s company', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const b1 = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1', c1 = 'cccccccc-bbbb-cccc-dddd-eeeeeeeeeee1';
    const b2 = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee2', c2 = 'cccccccc-bbbb-cccc-dddd-eeeeeeeeeee2';
    const b3 = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee3';
    env.notion.pages[b1] = { id: b1, parent: { database_id: 'db-brand' }, properties: { Companies: { relation: [{ id: c1 }] } }, children: [] };
    env.notion.pages[b2] = { id: b2, parent: { database_id: 'db-brand' }, properties: { Companies: { relation: [{ id: c2 }] } }, children: [] };
    env.notion.pages[b3] = { id: b3, parent: { database_id: 'db-brand' }, properties: { Companies: { relation: [] } }, children: [] };
    let t = coo('createTask', { subject: 'x', brandId: b1 }).data.task;
    assert.strictEqual(t.companyId, c1);
    t = coo('updateTask', { taskId: t.taskId, brandId: b2, expectedVersion: t.version }).data.task;
    assert.strictEqual(t.brandId, b2); assert.strictEqual(t.companyId, c2);
    t = coo('updateTask', { taskId: t.taskId, brandId: b3, expectedVersion: t.version }).data.task;
    assert.strictEqual(t.companyId, null, 'brand with no company clears the old one');
    t = coo('updateTask', { taskId: t.taskId, brandId: '', expectedVersion: t.version }).data.task;
    assert.strictEqual(t.brandId, null); assert.strictEqual(t.companyId, null);
  });

  console.log('Assignment & acknowledgement');
  await test('#18 pending acknowledgement visible immediately to assigner and owner', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    coo('createTask', { subject: 'ตาม feedback AIS', ownerId: IDS.pm, dueDate: '2026-12-04' });
    assert.strictEqual(coo('getBoard').data.cards.acknowledgementPending, 1);
    const mine = pm('listTasks', { view: 'my' }).data.tasks;
    assert.strictEqual(mine.length, 1);
    assert.ok(mine[0].flags.includes('acknowledgementPending'));
    assert.strictEqual(mine[0].can.acknowledge, true);
  });
  await test('#20 manager cannot acknowledge on behalf of the owner', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.pm }).data.task;
    assert.strictEqual(coo('acknowledgeTask', { taskId: t.taskId }).error.code, 'FORBIDDEN');
  });
  await test('owner acknowledges; counts as first progress', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.pm }).data.task;
    const r = pm('acknowledgeTask', { taskId: t.taskId });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.ok(r.data.task.acknowledgedAt && r.data.task.lastProgressAt);
  });
  await test('#5 reassign restarts acknowledgement and sets Assigned By', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    let t = coo('createTask', { subject: 'x', ownerId: IDS.pm }).data.task;
    t = pm('acknowledgeTask', { taskId: t.taskId }).data.task;
    const r = coo('assignTask', { taskId: t.taskId, ownerId: IDS.pm2, expectedVersion: t.version });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.data.task.ownerId, IDS.pm2);
    assert.strictEqual(r.data.task.assignedById, IDS.coo);
    assert.strictEqual(r.data.task.acknowledgedAt, null);
    assert.ok(r.data.task.flags.includes('acknowledgementPending'));
  });
  await test('#19 assignment by someone other than the creator shows in THEIR Delegated view', () => {
    const env = setup(); const pm = env.as(IDS.pm); const coo = env.as(IDS.coo);
    const t = pm('createTask', { subject: 'ของ ยู้', ownerId: IDS.pm }).data.task;   // created by PM
    coo('assignTask', { taskId: t.taskId, ownerId: IDS.pm2, expectedVersion: t.version }); // assigned by COO
    assert.strictEqual(coo('listTasks', { view: 'delegated' }).data.tasks.length, 1);
    assert.strictEqual(pm('listTasks', { view: 'delegated' }).data.tasks.length, 0);
  });

  console.log('Permissions & cache isolation');
  await test('#14 non-manager cannot see or edit unrelated tasks; Inbox of others hidden', () => {
    const env = setup(); const coo = env.as(IDS.coo); const gfx = env.as(IDS.gfx);
    const t = coo('createTask', { subject: 'ลับ: งานของ CEO', ownerId: IDS.ceo }).data.task;
    coo('createTask', { subject: 'inbox ของ COO' });
    assert.strictEqual(gfx('getTask', { taskId: t.taskId }).error.code, 'NOT_FOUND');
    assert.strictEqual(gfx('updateProgress', { taskId: t.taskId, note: 'แอบแก้งาน' }).error.code, 'NOT_FOUND');
    assert.strictEqual(gfx('listTasks', { view: 'all' }).data.tasks.length, 0);
    assert.strictEqual(gfx('searchTasks', { q: 'ลับ' }).data.tasks.length, 0);
    assert.strictEqual(gfx('getBoard').data.cards.inbox, 0);
  });
  await test('Manager (PM) sees the whole team\'s tasks read-only, but may triage the Inbox (D-032)', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    const t = coo('createTask', { subject: 'งานของ CEO', ownerId: IDS.ceo }).data.task;
    coo('createTask', { subject: 'inbox ของ COO' });
    assert.strictEqual(pm('getTask', { taskId: t.taskId }).ok, true);
    assert.strictEqual(pm('searchTasks', { q: 'งานของ CEO' }).data.tasks.length, 1);
    assert.strictEqual(pm('updateProgress', { taskId: t.taskId, note: 'แอบแก้งาน' }).error.code, 'FORBIDDEN');
    assert.strictEqual(pm('assignTask', { taskId: t.taskId, ownerId: IDS.pm, expectedVersion: t.version }).ok, false);
    assert.strictEqual(pm('getBoard').data.canTriage, true);
    const inb = pm('createTask', { subject: 'ใน Inbox ไม่มีเจ้าของ' }).data.task;
    assert.strictEqual(pm('assignTask', { taskId: inb.taskId, ownerId: IDS.gfx, expectedVersion: inb.version }).ok, true, 'Manager triages an ownerless Inbox task');
  });
  await test('#23 cross-user cache isolation: COO loads board, Graphic right after sees only own', () => {
    const env = setup(); const coo = env.as(IDS.coo); const gfx = env.as(IDS.gfx);
    coo('createTask', { subject: 'a', ownerId: IDS.coo, nextAction: 'x' });
    coo('createTask', { subject: 'b', ownerId: IDS.gfx, nextAction: 'x' });
    assert.strictEqual(coo('getBoard').data.cards.open, 2);
    const gb = gfx('getBoard').data;
    assert.strictEqual(gb.cards.open, 1);
    assert.ok(gb.team.every(r => r.ownerId === IDS.gfx), 'Graphic must not see other owners in team summary');
    assert.strictEqual(coo('getBoard').data.team.length, 2);
  });
  await test('getRequestStatus is scoped to the caller', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    coo('createTask', { subject: 'x' }, 'shared-request-1');
    assert.strictEqual(coo('getRequestStatus', { requestId: 'shared-request-1', action: 'createTask' }).data.state, 'SUCCEEDED');
    assert.strictEqual(pm('getRequestStatus', { requestId: 'shared-request-1', action: 'createTask' }).data.state, 'UNKNOWN');
  });
  await test('lookups return full filtered lists like Capacity Board (brands Active, projects open, no Brand Management)', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const add = (db, id, title, props) => { env.notion.pages[id] = { id, parent: { database_id: db }, properties: Object.assign({ [title]: { type: 'title', title: [{ plain_text: id }] } }, props || {}), children: [] }; };
    const B = '2eb9dccd181d808fb888cdf883503df6', P = '2e69dccd181d81fabee1e65a00e86e72';
    add(B, 'Zeta', 'Name', { 'Active = Yes': { checkbox: true }, Companies: { relation: [{ id: 'c1' }] } });
    add(B, 'Alpha', 'Name', { 'Active = Yes': { checkbox: true } });
    add(B, 'Old', 'Name', { 'Active = Yes': { checkbox: false } });
    add(P, 'Proj-open', 'Project Name', { Status: { status: { name: 'In Progress' } }, 'Service Type': { relation: [] }, Brand: { relation: [{ id: 'Zeta' }] } });
    add(P, 'Proj-done', 'Project Name', { Status: { status: { name: 'Done' } }, 'Service Type': { relation: [] } });
    add(P, 'Proj-bm', 'Project Name', { Status: { status: { name: 'In Progress' } }, 'Service Type': { relation: [{ id: '2f09dccd-181d-8059-b2a6-cfa7b4a18b1e' }] } });
    const b = coo('lookup', { type: 'brands' }).data.items;
    assert.deepStrictEqual(b.map(x => x.name), ['Alpha', 'Zeta']);
    assert.deepStrictEqual(b[1].companyIds, ['c1']);
    const pr = coo('lookup', { type: 'projects' }).data.items;
    assert.deepStrictEqual(pr.map(x => x.name), ['Proj-open']);
    assert.deepStrictEqual(pr[0].brandIds, ['Zeta']);
  });
  await test('member lookup never returns emails', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const r = coo('lookup', { type: 'members' });
    assert.ok(r.data.items.length >= 4);
    assert.ok(!JSON.stringify(r).includes('@gmail.com'));
  });

  console.log('Progress & closure rules');
  await test('#9 metadata / next-action / deadline edits do not reset stale timer', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    let t = coo('createTask', { subject: 'x', ownerId: IDS.coo, nextAction: 'a' }).data.task;
    env.clock.now += 6 * 86400000;
    t = coo('updateTask', { taskId: t.taskId, nextAction: 'b', priority: 'High', expectedVersion: t.version }).data.task;
    t = coo('changeDueDate', { taskId: t.taskId, date: '2026-12-20', expectedVersion: t.version }).data.task;
    assert.ok(t.flags.includes('stale'), JSON.stringify(t.flags));
    assert.strictEqual(t.lastProgressAt, null);
  });
  await test('progress note resets stale; repeated identical note does not', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    let t = coo('createTask', { subject: 'x', ownerId: IDS.coo, nextAction: 'a' }).data.task;
    env.clock.now += 6 * 86400000;
    let r = coo('updateProgress', { taskId: t.taskId, note: 'โทรตามลูกค้าแล้ว' });
    assert.ok(!r.data.task.flags.includes('stale'));
    env.clock.now += 6 * 86400000;
    r = coo('updateProgress', { taskId: t.taskId, note: 'โทรตามลูกค้าแล้ว' });
    assert.ok(r.warnings.includes('NOTE_NOT_COUNTED_AS_PROGRESS'));
    assert.ok(r.data.task.flags.includes('stale'));
    assert.strictEqual(coo('updateProgress', { taskId: t.taskId, note: 'ok' }).error.code, 'VALIDATION');
  });
  await test('status toggling without a note never resets stale', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    let t = coo('createTask', { subject: 'x', ownerId: IDS.coo, nextAction: 'a' }).data.task;
    env.clock.now += 6 * 86400000;
    t = coo('setWaiting', { taskId: t.taskId, waitingFor: 'ลูกค้า', followUpDate: '2026-12-20', expectedVersion: t.version }).data.task;
    assert.ok(t.flags.includes('stale'));
  });
  await test('#6 waiting requires waiting-for and follow-up', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.coo }).data.task;
    assert.strictEqual(coo('setWaiting', { taskId: t.taskId, waitingFor: 'ลูกค้า', expectedVersion: t.version }).error.code, 'VALIDATION');
  });
  await test('#10 cannot close without outcome / cancel without reason', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.coo }).data.task;
    assert.strictEqual(coo('completeTask', { taskId: t.taskId, completionNote: ' ' }).error.code, 'VALIDATION');
    assert.strictEqual(coo('cancelTask', { taskId: t.taskId, reason: '' }).error.code, 'VALIDATION');
    assert.strictEqual(coo('completeTask', { taskId: t.taskId, completionNote: 'ส่งราคาแล้ว' }).data.task.status, 'Done');
  });
  await test('#11 related production task does not close the commitment', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const prod = 'dddddddd-1111-2222-3333-444444444444';
    let t = coo('createTask', { subject: 'x', ownerId: IDS.coo }).data.task;
    t = coo('updateTask', { taskId: t.taskId, relatedTaskIds: [prod], expectedVersion: t.version }).data.task;
    assert.notStrictEqual(t.status, 'Done');
  });
  await test('#17 inbox aging: staleInbox after 1 business day + daily email lists IDs only', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'ลับมาก ห้ามอยู่ในอีเมล' });
    env.clock.now += 3 * 86400000;
    assert.strictEqual(coo('getBoard').data.cards.staleInbox, 1);
    env.g('Jobs').dailyCheck();
    assert.strictEqual(env.mails.length, 1);
    assert.ok(env.mails[0].body.includes('HUBSTG-1'));
    assert.ok(!env.mails[0].body.includes('ลับมาก'));
  });

  console.log('Idempotency & reliability');
  await test('#4 retry with same requestId returns the same task (no duplicate)', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const a = coo('createTask', { subject: 'x' }, 'same-request-01');
    const b = coo('createTask', { subject: 'x' }, 'same-request-01');
    assert.strictEqual(a.data.task.taskId, b.data.task.taskId);
    assert.ok(b.warnings.includes('REPLAYED'));
    assert.strictEqual(hubPages(env).length, 1);
  });
  await test('#24 retry after cache expiry still deduplicated (durable ledger)', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'x' }, 'same-request-02');
    env.cacheStore.clear();
    const s2 = env.session(IDS.coo);
    const r = env.call('createTask', { subject: 'x' }, { session: s2, requestId: 'same-request-02' });
    assert.strictEqual(r.ok, true);
    assert.strictEqual(hubPages(env).length, 1);
  });
  await test('#25 same requestId with different payload -> IDEMPOTENCY_MISMATCH', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'x' }, 'same-request-03');
    assert.strictEqual(coo('createTask', { subject: 'y' }, 'same-request-03').error.code, 'IDEMPOTENCY_MISMATCH');
  });
  await test('requestId is scoped per actor (no cross-user collision)', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    coo('createTask', { subject: 'x' }, 'same-request-04');
    assert.strictEqual(pm('createTask', { subject: 'y' }, 'same-request-04').ok, true);
    assert.strictEqual(hubPages(env).length, 2);
  });
  await test('#26 Notion created the page but the response was lost -> found by Request ID, not duplicated', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    env.notion.failNext.push({ match: (p, m) => p === 'pages' && m === 'post', mode: 'timeout-after-write' });
    const r = coo('createTask', { subject: 'x' }, 'lost-response-1');
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(hubPages(env).length, 1);
  });
  await test('#12 ambiguous failure never reports success; retry recovers without duplicate', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    env.notion.failNext.push({ match: (p, m) => p === 'pages' && m === 'post', mode: 'timeout' });
    const r1 = coo('createTask', { subject: 'x' }, 'uncertain-01');
    assert.strictEqual(r1.ok, false);
    assert.strictEqual(r1.error.code, 'UPSTREAM_UNCERTAIN');
    assert.strictEqual(r1.error.retryable, true);
    const r2 = coo('createTask', { subject: 'x' }, 'uncertain-01');
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(hubPages(env).length, 1);
  });
  await test('#27 created but log write failed -> success + LOG_DEFERRED, repaired later', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const g = env.g;
    const realActivity = g('Logs').activity;
    env.ctx.Logs.activity = function () { return false; };
    const r = coo('createTask', { subject: 'x' });
    env.ctx.Logs.activity = realActivity;
    assert.strictEqual(r.ok, true);
    assert.ok(r.warnings.includes('LOG_DEFERRED'));
    const before = env.tabs.Activity.length;
    const out = g('Jobs').repairLogs();
    assert.strictEqual(out.repaired, 1);
    assert.strictEqual(env.tabs.Activity.length, before + 1);
  });
  await test('ledger unavailable -> write refused before Notion is called', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    env.setSheetFail(true);
    const r = coo('createTask', { subject: 'x' });
    env.setSheetFail(false);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(hubPages(env).length, 0);
  });
  await test('#28 concurrent updates: second writer with stale version gets CONFLICT', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.coo }).data.task;
    env.clock.now += 120000;
    assert.strictEqual(coo('updateTask', { taskId: t.taskId, priority: 'High', expectedVersion: t.version }).ok, true);
    assert.strictEqual(coo('updateTask', { taskId: t.taskId, priority: 'Low', expectedVersion: t.version }).error.code, 'CONFLICT');
  });
  await test('lock busy -> BUSY (retryable), nothing written', () => {
    const env = setup({ lockBusy: true }); const coo = env.as(IDS.coo);
    const r = coo('createTask', { subject: 'x' });
    assert.strictEqual(r.error.code, 'BUSY');
    assert.strictEqual(r.error.retryable, true);
    assert.strictEqual(hubPages(env).length, 0);
  });
  await test('#13 Notion down on read -> explicit error, not stale numbers', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    for (let i = 0; i < 4; i++) env.notion.failNext.push({ match: p => p.indexOf('databases/db-hub') === 0, mode: '500' });
    const r = coo('getBoard');
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.error.code, 'UPSTREAM');
  });

  console.log('Reconciliation & monitoring');
  await test('#29 direct Notion edit -> editedOutsideHub + invalidClosure, logged once', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.coo }).data.task;
    env.clock.now += 120000;
    env.notion.humanEdit(t.pageId, { Status: { status: { name: 'Done' } } }, IDS.pm);
    const got = coo('getTask', { taskId: t.taskId }).data.task;
    assert.ok(got.flags.includes('editedOutsideHub') && got.flags.includes('invalidClosure'), JSON.stringify(got.flags));
    const n0 = env.tabs.Activity.length;
    env.g('Jobs').reconcile(); env.g('Jobs').reconcile();
    assert.strictEqual(env.tabs.Activity.length, n0 + 1, 'incident must be logged once');
  });
  await test('"reviewed" clears editedOutsideHub', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.coo }).data.task;
    env.clock.now += 120000;
    env.notion.humanEdit(t.pageId, { Priority: { select: { name: 'High' } } }, IDS.pm);
    env.clock.now += 120000;
    const cur = coo('getTask', { taskId: t.taskId }).data.task;
    const r = coo('updateTask', { taskId: t.taskId, markReviewed: true, note: 'ยืนยันการแก้', expectedVersion: cur.version });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.ok(!r.data.task.flags.includes('editedOutsideHub'));
  });
  await test('#30 missing scheduled job and missing trigger are detected', () => {
    const env = setup({ triggers: ['job_dailyCheck'] });
    // Triggers installed 3h ago: hourly jobs that never ran are late, monthly retention is not.
    env.props.TRIGGERS_INSTALLED_AT = new Date(env.clock.now - 3 * 3600000).toISOString();
    const h = env.g('Jobs').health();
    assert.ok(h.staleJobs.some(s => s.job === 'reconcile'));
    assert.ok(!h.staleJobs.some(s => s.job === 'retention'), 'monthly job not late before its first run');
    assert.ok(h.missingTriggers.includes('job_watchdog'));
    const coo = env.as(IDS.coo);
    assert.ok(coo('getBoard').data.banners.length > 0, 'admin sees a health banner');
  });
  await test('watchdog alerts once per day, not every hour', () => {
    const env = setup({ triggers: [] });
    env.g('Jobs').watchdog();
    const first = env.mails.filter(m => /^Task Hub health: /.test(m.subject)).length;
    assert.ok(first >= 1);
    env.g('Jobs').watchdog();
    assert.strictEqual(env.mails.filter(m => /^Task Hub health: /.test(m.subject)).length, first, 'same problems → no new mail within 24h');
  });
  await test('watchdog: a second, different problem the same day is still alerted (own subject)', () => {
    const { env, edge } = edgeEnv({ triggers: ['job_dailyCheck', 'job_reconcile', 'job_repairLogs', 'job_watchdog'] });
    edge('dueDigest');
    env.g('Jobs').watchdog();
    assert.ok(env.mails.some(m => m.subject === 'Task Hub health: trigger job_retention'), 'morning: missing trigger alerted');
    env.clock.now += 20 * 60000;
    env.g('Jobs').watchdog();
    assert.ok(env.mails.some(m => m.subject === 'Task Hub health: gem-edge'), 'later same day: gem-edge alerted, not swallowed');
    const n = env.mails.length;
    env.g('Jobs').watchdog();
    assert.strictEqual(env.mails.length, n, 'no repeat within 24h');
  });
  await test('#35 logs never contain secrets or session tokens', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const s = env.session(IDS.coo);
    coo('createTask', { subject: 'x' });
    env.g('Logs').error('Test', 'x', new Error('failed with ntn_ABC123 Bearer xyz.abc token ' + s + ' for coo@gmail.com'));
    const all = JSON.stringify(env.tabs);
    assert.ok(!all.includes('ntn_ABC123') && !all.includes(s) && !all.includes('coo@gmail.com'));
  });
  await test('Activity log keeps no free text (subject / notes)', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'ข้อมูลลับลูกค้า', ownerId: IDS.coo, context: 'ราคาพิเศษ 1.2 ล้าน' }).data.task;
    coo('updateProgress', { taskId: t.taskId, note: 'โทรคุยเรื่องราคาลับ' });
    const logs = JSON.stringify([env.tabs.Activity, env.tabs.Intake]);
    assert.ok(!logs.includes('ข้อมูลลับ') && !logs.includes('ราคาพิเศษ') && !logs.includes('ราคาลับ'));
  });
  console.log('Morning Board v2 & ภาพรวมทีม');
  await test('board carries 7-day strip: own view for Graphic, team view with busiest person for COO/PM', () => {
    const env = setup(); const coo = env.as(IDS.coo); const gfx = env.as(IDS.gfx); const pm = env.as(IDS.pm);
    coo('createTask', { subject: 'ส่งราคา', ownerId: IDS.gfx, dueDate: '2026-12-04' });
    const gb = gfx('getBoard').data;
    assert.strictEqual(gb.upcoming.days[0].date, '2026-12-02');
    assert.strictEqual(gb.upcoming.days[2].mine.due, 1);
    assert.strictEqual(gb.upcoming.days[2].team, null, 'Graphic gets no team view');
    assert.strictEqual(gb.canInsights, false);
    assert.strictEqual(pm('getBoard').data.canInsights, true, 'PM gets the team view');
    const cb = coo('getBoard').data;
    assert.strictEqual(cb.upcoming.days[2].mine.total, 0);
    assert.strictEqual(cb.upcoming.days[2].team.due, 1);
    assert.strictEqual(cb.upcoming.days[2].team.busiest.name, 'อุ้ม');
    assert.strictEqual(cb.canInsights, true);
  });
  await test('onDate filter lists open tasks due or following up that day', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'a', ownerId: IDS.coo, dueDate: '2026-12-04' });
    coo('createTask', { subject: 'b', ownerId: IDS.coo, dueDate: '2026-12-05' });
    const r = coo('listTasks', { view: 'all', filters: { onDate: '2026-12-04' } }).data;
    assert.deepStrictEqual(r.tasks.map(t => t.subject), ['a']);
  });
  await test('closing writes Closed At; reopening clears it', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    let t = coo('createTask', { subject: 'x', ownerId: IDS.coo }).data.task;
    t = coo('completeTask', { taskId: t.taskId, completionNote: 'ส่งแล้ว' }).data.task;
    assert.ok(env.notion.pages[t.pageId].properties['Closed At'].date.start);
    t = coo('reopenTask', { taskId: t.taskId, reason: 'ลูกค้าขอแก้', expectedVersion: t.version }).data.task;
    assert.strictEqual(env.notion.pages[t.pageId].properties['Closed At'].date, null);
  });
  await test('ภาพรวมทีม: CEO/COO/PM only; Graphic gets FORBIDDEN', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm); const ceo = env.as(IDS.ceo);
    assert.strictEqual(env.as(IDS.gfx)('getInsights', {}).error.code, 'FORBIDDEN');
    assert.strictEqual(pm('getInsights', {}).ok, true);
    assert.strictEqual(ceo('getInsights', {}).ok, true);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.pm, dueDate: '2026-12-04' }).data.task;
    coo('completeTask', { taskId: t.taskId, completionNote: 'ส่งแล้ว' });
    const o = coo('getInsights', { fresh: true }).data;
    assert.strictEqual(o.weeks[3], '2026-11-30');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(o.scorecard.onTime[3])), { pct: 100, onTime: 1, total: 1 });
    assert.deepStrictEqual(o.people.map(r => r.name).sort(), ['CEO', 'COO', 'ยู้', 'อ้อ', 'อุ้ม'].sort());
  });
  await test('agent keys cannot read ภาพรวมทีม', () => {
    const env = setup();
    const KEY = 'c'.repeat(64);
    env.props.AGENT_KEYS = JSON.stringify({ [env.g('Auth').sha256Hex(KEY)]: { agentId: 'hermes', memberId: IDS.coo,
      allowedActions: ['createTask', 'searchTasks', 'listTasks', 'updateProgress', 'completeTask', 'getRequestStatus'], enabled: true } });
    assert.strictEqual(env.call('getInsights', {}, { agentKey: KEY }).error.code, 'FORBIDDEN');
  });

  console.log('Client Visible & Content Planner feed');
  function brandEnv() {
    const env = setup();
    const B = '2eb9dccd181d808fb888cdf883503df6';
    const AIS = 'aaaaaaaa-0000-0000-0000-000000000001', BK = 'aaaaaaaa-0000-0000-0000-000000000002';
    [[AIS, 'AIS'], [BK, 'BURGER KING']].forEach(([id, name]) => { env.notion.pages[id] = { id, parent: { database_id: B },
      properties: { Name: { type: 'title', title: [{ plain_text: name }] }, 'Active = Yes': { checkbox: true }, Companies: { relation: [] } }, children: [] }; });
    const KEY = 'd'.repeat(64);
    env.props.AGENT_KEYS = JSON.stringify({ [env.g('Auth').sha256Hex(KEY)]: { agentId: 'content-planner', memberId: IDS.coo,
      allowedActions: ['brandTasks'], enabled: true } });
    const planner = (data) => env.call('brandTasks', data, { agentKey: KEY });
    return { env, AIS, BK, planner };
  }
  await test('Client Visible needs a brand, on create and on edit', () => {
    const { env, AIS } = brandEnv(); const coo = env.as(IDS.coo);
    assert.strictEqual(coo('createTask', { subject: 'x', clientVisible: true }).error.code, 'VALIDATION');
    let t = coo('createTask', { subject: 'x', brandId: AIS, clientVisible: true }).data.task;
    assert.strictEqual(t.clientVisible, true);
    let u = coo('createTask', { subject: 'y' }).data.task;
    assert.strictEqual(u.clientVisible, false);
    assert.strictEqual(coo('updateTask', { taskId: u.taskId, clientVisible: true, expectedVersion: u.version }).error.code, 'VALIDATION');
    t = coo('updateTask', { taskId: t.taskId, brandId: '', expectedVersion: t.version }).data.task;
    assert.strictEqual(t.clientVisible, false, 'clearing the brand hides the task from the client');
  });
  await test('Waiting on client: needs brand, our owner, what + needed-by; client sees the ask, not internal fields', () => {
    const { env, AIS, planner } = brandEnv(); const coo = env.as(IDS.coo);
    const base = { subject: 'ขอไฟล์โลโก้', waitingOnClient: true, waitingFor: 'ไฟล์โลโก้ .ai', followUpDate: '2026-12-20', ownerId: IDS.pm };
    assert.strictEqual(coo('createTask', base).error.code, 'VALIDATION', 'no brand');
    assert.strictEqual(coo('createTask', Object.assign({}, base, { brandId: AIS, ownerId: '' })).error.code, 'VALIDATION', 'no owner');
    assert.strictEqual(coo('createTask', Object.assign({}, base, { brandId: AIS, waitingFor: '' })).error.code, 'VALIDATION', 'no ask');
    assert.strictEqual(coo('createTask', Object.assign({}, base, { brandId: AIS, followUpDate: '' })).error.code, 'VALIDATION', 'no date');
    const t = coo('createTask', Object.assign({}, base, { brandId: AIS, context: 'ภายใน: ลูกค้าตอบช้า' })).data.task;
    assert.strictEqual(t.status, 'Waiting');
    assert.strictEqual(t.waitingOnClient, true);
    assert.strictEqual(t.clientVisible, true);
    assert.ok(t.flags.includes('waitingClient') && !t.flags.includes('missingNextAction'));
    coo('createTask', { subject: 'งานปกติ', brandId: AIS, clientVisible: true, ownerId: IDS.pm, nextAction: 'x' });
    const w = coo('createTask', { subject: 'รอภายใน', brandId: AIS, clientVisible: true, ownerId: IDS.pm, nextAction: 'x' }).data.task;
    coo('setWaiting', { taskId: w.taskId, waitingFor: 'ซัพพลายเออร์ภายใน', followUpDate: '2026-12-22', expectedVersion: w.version });
    const client = planner({ brand: 'AIS', clientOnly: true }).data.tasks;
    const ask = client.find(x => x.subject === 'ขอไฟล์โลโก้');
    assert.deepStrictEqual(Object.keys(ask).sort(), ['ask', 'closedAt', 'needBy', 'status', 'subject', 'taskId', 'waitingOnClient']);
    assert.strictEqual(ask.ask, 'ไฟล์โลโก้ .ai');
    assert.strictEqual(client.find(x => x.subject === 'รอภายใน').status, 'In Progress', 'internal waits read as in progress');
    assert.ok(!JSON.stringify(client).includes('ซัพพลายเออร์') && !JSON.stringify(client).includes('ภายใน:'));
  });
  await test('Waiting on client: setWaiting sets/resets the flag; leaving Waiting clears it', () => {
    const { env, AIS } = brandEnv(); const coo = env.as(IDS.coo);
    let t = coo('createTask', { subject: 'z', brandId: AIS, ownerId: IDS.pm, nextAction: 'x' }).data.task;
    assert.strictEqual(coo('setWaiting', { taskId: t.taskId, waitingFor: 'a', followUpDate: '2026-12-20', waitingOnClient: true, expectedVersion: t.version }).ok, true);
    t = coo('getTask', { taskId: t.taskId }).data.task;
    assert.strictEqual(t.waitingOnClient, true); assert.strictEqual(t.clientVisible, true);
    t = coo('setWaiting', { taskId: t.taskId, waitingFor: 'b', followUpDate: '2026-12-21', expectedVersion: t.version }).data.task;
    assert.strictEqual(t.waitingOnClient, false, 'a plain wait resets the flag');
    t = coo('setWaiting', { taskId: t.taskId, waitingFor: 'a', followUpDate: '2026-12-20', waitingOnClient: true, expectedVersion: t.version }).data.task;
    t = coo('updateProgress', { taskId: t.taskId, note: 'ลูกค้าส่งไฟล์มาแล้ว เริ่มทำต่อ', status: 'In Progress', expectedVersion: t.version }).data.task;
    assert.strictEqual(t.waitingOnClient, false);
    const noBrand = coo('createTask', { subject: 'nb', ownerId: IDS.pm, nextAction: 'x' }).data.task;
    assert.strictEqual(coo('setWaiting', { taskId: noBrand.taskId, waitingFor: 'a', followUpDate: '2026-12-20', waitingOnClient: true, expectedVersion: noBrand.version }).error.code, 'VALIDATION');
  });
  await test('Content Planner feed: team sees every brand task, a client link only Client Visible ones, without internal fields', () => {
    const { env, AIS, BK, planner } = brandEnv(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'ส่งแบนเนอร์', brandId: AIS, clientVisible: true, dueDate: '2026-12-05', context: 'ภายใน: ลูกค้าจ่ายช้า', ownerId: IDS.pm });
    coo('createTask', { subject: 'ตามเงินลูกค้า', brandId: AIS, context: 'ภายใน' });
    coo('createTask', { subject: 'งาน BK', brandId: BK, clientVisible: true });
    const team = planner({ brand: 'ais' }).data;
    assert.strictEqual(team.brandFound, true);
    assert.deepStrictEqual(team.tasks.map(t => t.subject).sort(), ['ตามเงินลูกค้า', 'ส่งแบนเนอร์']);
    assert.strictEqual(team.tasks.find(t => t.subject === 'ส่งแบนเนอร์').ownerName, 'ยู้');
    const client = planner({ brand: 'AIS', clientOnly: true }).data.tasks;
    assert.deepStrictEqual(client.map(t => t.subject), ['ส่งแบนเนอร์']);
    assert.deepStrictEqual(Object.keys(client[0]).sort(), ['closedAt', 'dueDate', 'status', 'subject', 'taskId']);
    assert.ok(!JSON.stringify(client).includes('ภายใน'));
    assert.strictEqual(planner({ brand: 'Nope' }).data.brandFound, false);
    const every = planner({ allBrands: true }).data.tasks;
    assert.deepStrictEqual(every.map(t => t.brand).sort(), ['AIS', 'AIS', 'BURGER KING']);
    assert.strictEqual(planner({ allBrands: true, clientOnly: true }).error.code, 'VALIDATION', 'a client link always names its brand');
  });
  await test('Content Planner feed is agent-only; whoami is session-only', () => {
    const { env, planner } = brandEnv(); const coo = env.as(IDS.coo);
    assert.strictEqual(coo('brandTasks', { brand: 'AIS' }).error.code, 'FORBIDDEN');
    assert.strictEqual(coo('whoami', {}).data.me.nickname, 'COO');
    assert.strictEqual(planner({ brand: '' }).error.code, 'VALIDATION');
  });

  console.log('Similar tasks (AI tab duplicate check, D-056)');
  await test('similarTasks: best open match the person can see, same brand only, closed tasks ignored', () => {
    const { env, AIS, BK } = brandEnv(); const coo = env.as(IDS.coo);
    const a = coo('createTask', { subject: 'ขอรูปสินค้าใหม่ Lumi', brandId: AIS, ownerId: IDS.pm }).data.task;
    coo('createTask', { subject: 'ขอรูปสินค้าใหม่ Lumi', brandId: BK });
    const c = coo('createTask', { subject: 'ส่งใบเสนอราคา Q1' }).data.task;
    coo('completeTask', { taskId: c.taskId, completionNote: 'ส่งแล้วเรียบร้อยครับ', expectedVersion: c.version });
    const r = coo('similarTasks', { items: [
      { key: 'r1', subject: 'ตามรูปสินค้าใหม่ Lumi', brandId: AIS },
      { key: 'r2', subject: 'ส่งใบเสนอราคา Q1' },
      { key: 'r3', subject: 'นัดประชุมสรุปแคมเปญ' }] });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.data.matches.r1.taskId, a.taskId);
    assert.strictEqual(r.data.matches.r1.ownerName, 'ยู้');
    assert.strictEqual(r.data.matches.r1.canWrite, true);
    assert.ok(!r.data.matches.r2, 'closed task is not a duplicate');
    assert.ok(!r.data.matches.r3);
  });
  await test('similarTasks is session-only and never shows tasks the person cannot see', () => {
    const { env, AIS } = brandEnv(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'ขอรูปสินค้าใหม่ Lumi', brandId: AIS, ownerId: IDS.coo });
    assert.strictEqual(env.call('similarTasks', { items: [] }, { agentKey: 'd'.repeat(64) }).error.code, 'FORBIDDEN');
    const gfx = env.as(IDS.gfx);
    const seen = gfx('similarTasks', { items: [{ key: 'k', subject: 'ขอรูปสินค้าใหม่ Lumi' }] });
    assert.strictEqual(seen.ok, true, JSON.stringify(seen));
    assert.ok(!seen.data.matches.k, 'designer cannot see the COO\'s task');
    assert.ok(coo('similarTasks', { items: [{ key: 'k', subject: 'ขอรูปสินค้าใหม่ Lumi' }] }).data.matches.k);
  });

  console.log('Web Push feed for gem-edge (D-060 / D-061)');
  function edgeEnv(opts) {
    const env = setup(opts);
    const KEY = 'e'.repeat(64);
    env.props.AGENT_KEYS = JSON.stringify({ [env.g('Auth').sha256Hex(KEY)]: { agentId: 'edge-notify', memberId: IDS.coo,
      allowedActions: ['notifyFeed', 'dueDigest'], enabled: true, source: 'gem-edge' } });
    const edge = (action, data) => env.call(action, data || {}, { agentKey: KEY });
    return { env, edge };
  }
  await test('notifyFeed: tasks someone else assigned, with subject and assigner, nothing self-assigned', () => {
    const { env, edge } = edgeEnv(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    const since = new Date(env.clock.now - 1000).toISOString();
    env.clock.now += 5000;
    coo('createTask', { subject: 'ส่งใบเสนอราคา Q1 ให้ Lumi', ownerId: IDS.pm, dueDate: '2026-12-11' });
    coo('createTask', { subject: 'งานตัวเอง', ownerId: IDS.coo });
    pm('createTask', { subject: 'PM ทำเอง', ownerId: IDS.pm });
    const t = coo('createTask', { subject: 'ยังไม่มอบ' }).data.task;
    env.clock.now += 5000;
    coo('assignTask', { taskId: t.taskId, ownerId: IDS.gfx, expectedVersion: t.version });
    const r = edge('notifyFeed', { since });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.deepStrictEqual(r.data.events.map(e => [e.memberId, e.subject, e.byName]),
      [[IDS.pm, 'ส่งใบเสนอราคา Q1 ให้ Lumi', 'COO'], [IDS.gfx, 'ยังไม่มอบ', 'COO']]);
    const e = r.data.events[0];
    assert.strictEqual(e.type, 'task.assigned');
    assert.strictEqual(e.dueDate, '2026-12-11');
    assert.ok(e.key.startsWith('assigned:') && e.key.includes(IDS.pm));
    assert.deepStrictEqual(Object.keys(e).sort(), ['at', 'byName', 'dueDate', 'key', 'memberId', 'subject', 'taskId', 'type']);
    assert.strictEqual(edge('notifyFeed', { since: r.data.now }).data.events.length, 0, 'nothing new after the last poll');
    assert.ok(Number(env.props.EDGE_LAST_POLL) > 0, 'poll time recorded for the watchdog');
  });
  await test('notifyFeed: closed tasks skipped; window capped at 24h', () => {
    const { env, edge } = edgeEnv(); const coo = env.as(IDS.coo);
    const since = new Date(env.clock.now - 1000).toISOString();
    const t = coo('createTask', { subject: 'ปิดแล้ว', ownerId: IDS.pm }).data.task;
    coo('cancelTask', { taskId: t.taskId, reason: 'ไม่ต้องทำแล้วครับ', expectedVersion: coo('getTask', { taskId: t.taskId }).data.task.version });
    assert.strictEqual(edge('notifyFeed', { since }).data.events.length, 0);
    coo('createTask', { subject: 'ใหม่', ownerId: IDS.pm });
    env.clock.now += 2 * 86400000;
    assert.strictEqual(edge('notifyFeed', { since: '2000-01-01T00:00:00Z' }).data.events.length, 0, 'older than 24h is not sent');
    assert.strictEqual(edge('notifyFeed', {}).error.code, 'VALIDATION');
  });
  await test('notifyFeed / dueDigest: edge-notify key only — not a session, not another agent', () => {
    const { env, edge } = edgeEnv(); const coo = env.as(IDS.coo);
    assert.strictEqual(coo('notifyFeed', { since: '2026-12-01T00:00:00Z' }).error.code, 'FORBIDDEN');
    assert.strictEqual(coo('dueDigest', {}).error.code, 'FORBIDDEN');
    const KEY = 'f'.repeat(64);
    env.props.AGENT_KEYS = JSON.stringify(Object.assign(JSON.parse(env.props.AGENT_KEYS), { [env.g('Auth').sha256Hex(KEY)]:
      { agentId: 'other', memberId: IDS.coo, allowedActions: ['notifyFeed'], enabled: true } }));
    assert.strictEqual(env.call('notifyFeed', { since: '2026-12-01T00:00:00Z' }, { agentKey: KEY }).error.code, 'FORBIDDEN');
    assert.strictEqual(edge('createTask', { subject: 'x' }).error.code, 'FORBIDDEN', 'read-only key');
  });
  await test('dueDigest: own overdue / today / tomorrow; Inbox count only for triage; nobody with nothing', () => {
    const { env, edge } = edgeEnv(); const coo = env.as(IDS.coo);
    // now = Wed 2 Dec 10:00 Bangkok
    coo('createTask', { subject: 'เลย', ownerId: IDS.pm, dueDate: '2026-12-01' });
    coo('createTask', { subject: 'วันนี้', ownerId: IDS.pm, dueDate: '2026-12-02' });
    coo('createTask', { subject: 'พรุ่งนี้', ownerId: IDS.pm, dueDate: '2026-12-03' });
    coo('createTask', { subject: 'อาทิตย์หน้า', ownerId: IDS.pm, dueDate: '2026-12-09' });
    coo('createTask', { subject: 'ใน Inbox' });
    const r = edge('dueDigest');
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.data.date, '2026-12-02');
    const by = Object.fromEntries(r.data.members.map(m => [m.memberId, m]));
    assert.deepStrictEqual(by[IDS.pm], { memberId: IDS.pm, overdue: 1, today: 1, tomorrow: 1, inbox: 1, items: [{ k: 'o', t: 'เลย' }, { k: 't', t: 'วันนี้' }], daily: true });
    assert.strictEqual(by[IDS.coo].items, undefined, 'nothing urgent = no names');
    assert.strictEqual(by[IDS.coo].inbox, 1);
    assert.ok(!by[IDS.gfx], 'no tasks = no digest');
    assert.deepStrictEqual(by[IDS.pm2] && [by[IDS.pm2].overdue, by[IDS.pm2].today, by[IDS.pm2].tomorrow, by[IDS.pm2].inbox], [0, 0, 0, 1], 'a Manager with nothing due still hears about the Inbox');
  });
  await test('dueDigest D-114: CEO and PM are listed every day (daily) even with nothing; COO, Graphic and Inactive are not', () => {
    const { edge } = edgeEnv();
    const d = edge('dueDigest');
    const by = Object.fromEntries(d.data.members.map(m => [m.memberId, m]));
    assert.deepStrictEqual(by[IDS.ceo], { memberId: IDS.ceo, overdue: 0, today: 0, tomorrow: 0, inbox: by[IDS.ceo].inbox, daily: true });
    assert.strictEqual(by[IDS.pm].daily, true);
    assert.strictEqual(by[IDS.pm2].daily, true);
    assert.ok(!by[IDS.coo] || !by[IDS.coo].daily, 'COO is not in the daily LINE reminder');
    assert.ok(!by[IDS.gfx], 'Graphic with nothing is not listed');
    assert.ok(!by[IDS.gone], 'Inactive is never listed');
  });
  await test('notifyFeed / dueDigest: an Inactive member gets nothing (assignment or digest), others still do', () => {
    const { env, edge } = edgeEnv(); const coo = env.as(IDS.coo);
    const since = new Date(env.clock.now - 1000).toISOString();
    env.clock.now += 5000;
    coo('createTask', { subject: 'ถึงคนที่ออกแล้ว', ownerId: IDS.gone, dueDate: '2026-12-09' });
    coo('createTask', { subject: 'ถึงคนปัจจุบัน', ownerId: IDS.pm, dueDate: '2026-12-09' });
    const r = edge('notifyFeed', { since });
    assert.deepStrictEqual(r.data.events.map(e => e.memberId), [IDS.pm], 'only the Active member is notified');
    const d = edge('dueDigest');
    assert.ok(!d.data.members.some(m => m.memberId === IDS.gone), 'no digest for an Inactive member');
  });
  await test('watchdog: gem-edge silent > 15 min → one alert email naming it; a fresh poll clears it', () => {
    const { env, edge } = edgeEnv({ triggers: ['job_dailyCheck', 'job_reconcile', 'job_repairLogs', 'job_watchdog', 'job_retention'] });
    edge('dueDigest');
    env.g('Jobs').watchdog();
    assert.ok(!env.mails.some(m => /gem-edge/.test(m.body || '')), 'polling normally → no gem-edge alert');
    env.clock.now += 20 * 60000;
    env.g('Jobs').watchdog();
    const alerts = env.mails.filter(m => m.subject === 'Task Hub health: gem-edge');
    assert.strictEqual(alerts.length, 1, JSON.stringify(env.mails));
    edge('dueDigest');
    assert.strictEqual(env.g('Jobs').health().edgeStale, false, 'polling again clears the flag');
  });
  await test('watchdog and admin banner flag gem-edge only after it has polled once and then stopped', () => {
    const { env, edge } = edgeEnv(); const coo = env.as(IDS.coo);
    assert.ok(!coo('getBoard').data.banners.some(b => b.includes('gem-edge')), 'silent before the first poll');
    edge('dueDigest');
    env.clock.now += 20 * 60000;
    env.g('TaskService').bumpVersion();
    assert.ok(coo('getBoard').data.banners.some(b => b.includes('gem-edge')));
  });

  console.log('Inbox badge & change check');
  await test('Inbox badge counts unseen Inbox tasks; opening Inbox clears it; a new task brings it back', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'a' }); coo('createTask', { subject: 'b' });
    assert.strictEqual(coo('getBoard').data.inboxNew, 2);
    assert.strictEqual(coo('markInboxSeen', {}).data.seen, 2);
    assert.strictEqual(coo('getBoard').data.inboxNew, 0);
    assert.strictEqual(coo('getBoard').data.cards.inbox, 2, 'total Inbox count unchanged');
    coo('createTask', { subject: 'c' });
    assert.strictEqual(coo('getBoard').data.inboxNew, 1);
  });
  await test('Manager can mark the Inbox seen and gets the Inbox badge; Member cannot (D-032)', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    coo('createTask', { subject: 'a' });
    const gfx = env.as(IDS.gfx);
    assert.strictEqual(pm('getBoard').data.inboxNew, 1);
    assert.strictEqual(pm('markInboxSeen', {}).ok, true);
    assert.strictEqual(gfx('markInboxSeen', {}).error.code, 'FORBIDDEN');
    assert.strictEqual(gfx('getBoard').data.inboxNew, 0);
  });
  await test('getVersion changes after any write and stays put otherwise', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const v1 = coo('getVersion', {}).data.version;
    assert.strictEqual(coo('getVersion', {}).data.version, v1);
    coo('createTask', { subject: 'a' });
    assert.notStrictEqual(coo('getVersion', {}).data.version, v1);
  });

  console.log('Persistent drafts (D-067)');
  const draftBody = (n) => ({ view: 'review', tasks: [{ project_name: 'โปรเจกต์สมมติ', sub_tasks: Array.from({ length: n }, (_, i) => ({ name: 'งานสมมติ ' + i, work_type: 'General' })) }] });
  await test('draft: save → list → open round-trips the extracted fields, and an update keeps one row', () => {
    const env = setup(); const pm = env.as(IDS.pm);
    const a = pm('saveDraft', { title: 'ประชุมสมมติ', payload: draftBody(3), total: 3, created: 0, projects: 1 });
    assert.strictEqual(a.ok, true, JSON.stringify(a));
    const id = a.data.draftId;
    const b = pm('saveDraft', { draftId: id, title: 'ประชุมสมมติ', payload: draftBody(4), total: 4, created: 1, projects: 1 });
    assert.strictEqual(b.data.draftId, id, 'same draft updated, not duplicated');
    const l = pm('listDrafts', {}).data.drafts;
    assert.strictEqual(l.length, 1); assert.deepStrictEqual(l[0].summary, { total: 4, created: 1, projects: 1 });
    const g = pm('getDraft', { draftId: id }).data;
    assert.strictEqual(g.payload.tasks[0].sub_tasks.length, 4);
  });
  await test('draft: only the owner sees it — not another member, not Admin/COO', () => {
    const env = setup(); const pm = env.as(IDS.pm), coo = env.as(IDS.coo);
    const id = pm('saveDraft', { title: 'ของยู้', payload: draftBody(1) }).data.draftId;
    assert.strictEqual(coo('listDrafts', {}).data.drafts.length, 0, 'COO list is empty');
    const g = coo('getDraft', { draftId: id });
    assert.strictEqual(g.ok, false); assert.strictEqual(g.error.code, 'NOT_FOUND');
    assert.strictEqual(coo('discardDraft', { draftId: id }).data.discarded, false, 'cannot discard another person\'s draft');
    assert.strictEqual(pm('listDrafts', {}).data.drafts.length, 1, 'still there');
    // saving with someone else's id creates a new draft instead of overwriting theirs
    const x = coo('saveDraft', { draftId: id, title: 'ของ COO', payload: draftBody(2) });
    assert.notStrictEqual(x.data.draftId, id);
    assert.strictEqual(pm('getDraft', { draftId: id }).data.title, 'ของยู้');
  });
  await test('draft: expires after 30 days (hidden at once, deleted by retention)', () => {
    const env = setup(); const pm = env.as(IDS.pm);
    const id = pm('saveDraft', { title: 'เก่า', payload: draftBody(1) }).data.draftId;
    env.clock.now += 29 * 86400000;
    assert.strictEqual(pm('listDrafts', {}).data.drafts.length, 1, 'day 29 still there');
    env.clock.now += 2 * 86400000;
    assert.strictEqual(pm('listDrafts', {}).data.drafts.length, 0, 'day 31 hidden');
    assert.strictEqual(pm('getDraft', { draftId: id }).ok, false);
    assert.strictEqual(env.g('Drafts').purgeExpired(), 1);
    assert.strictEqual(env.g('Drafts').purgeExpired(), 0);
  });
  await test('draft: warns on the board 7 days before deletion (counts only), only the owner, never after discard', () => {
    const env = setup(); const pm = env.as(IDS.pm), coo = env.as(IDS.coo);
    const id = pm('saveDraft', { title: 'ชื่อลับที่ไม่ควรขึ้นบอร์ด', payload: draftBody(2), total: 2 }).data.draftId;
    assert.deepStrictEqual(pm('getBoard', {}).data.banners, [], 'day 0: no warning');
    env.clock.now += 22 * 86400000;
    assert.deepStrictEqual(pm('getBoard', {}).data.banners, [], 'day 22 (8 days left): still quiet');
    env.clock.now += 1 * 86400000;
    const b = pm('getBoard', {}).data.banners;
    assert.strictEqual(b.length, 1, 'day 23 (7 days left): warning');
    assert.match(b[0], /ร่างที่ยังไม่ยืนยัน 1 รายการ จะหมดอายุใน 7 วัน/);
    assert.ok(!b[0].includes('ชื่อลับ'), 'no draft title on the board');
    assert.ok(!coo('getBoard', {}).data.banners.some(x => /ร่างที่ยังไม่ยืนยัน/.test(x)), 'COO does not get the owner\'s warning');
    env.clock.now += 5 * 86400000;
    assert.match(pm('getBoard', {}).data.banners[0], /หมดอายุใน 2 วัน/, 'countdown follows');
    pm('saveDraft', { draftId: id, title: 'x', payload: draftBody(2) });
    assert.deepStrictEqual(pm('getBoard', {}).data.banners, [], 'touching the draft restarts the 30 days');
    pm('discardDraft', { draftId: id });
    env.clock.now += 40 * 86400000;
    assert.deepStrictEqual(pm('getBoard', {}).data.banners, [], 'discarded / expired → nothing');
  });
  await test('draft: discard is idempotent; oversize and non-object payloads are refused; limit per person', () => {
    const env = setup(); const pm = env.as(IDS.pm);
    const id = pm('saveDraft', { title: 'x', payload: draftBody(1) }).data.draftId;
    assert.strictEqual(pm('discardDraft', { draftId: id }).data.discarded, true);
    assert.strictEqual(pm('discardDraft', { draftId: id }).ok, true, 'second discard is not an error');
    assert.strictEqual(pm('saveDraft', { title: 'x', payload: 'text' }).error.code, 'VALIDATION');
    assert.strictEqual(pm('saveDraft', { title: 'x' }).error.code, 'VALIDATION');
    assert.strictEqual(pm('saveDraft', { title: 'x', payload: draftBody(2000) }).error.code, 'VALIDATION', 'too large');
    for (let i = 0; i < 20; i++) assert.strictEqual(pm('saveDraft', { title: 'd' + i, payload: draftBody(1) }).ok, true);
    assert.strictEqual(pm('saveDraft', { title: 'เกิน', payload: draftBody(1) }).error.code, 'VALIDATION', '21st refused');
  });

  console.log('Access Management (D-032 / D-069)');
  const lvl = (env, id) => env.as(id)('whoami', {}).data.me.accessLevel;
  await test('Access Level: derived from Role (CEO/COO Executive, PM/Art Director Manager, others Member)', () => {
    const env = setup();
    env.notion.addMember({ id: '77777777-7777-7777-7777-777777777777', nickname: 'AD', email: 'ad@gmail.com', roles: ['Art Director'] });
    env.props.PILOT_MEMBER_IDS = 'ALL';
    assert.strictEqual(lvl(env, IDS.coo), 'Executive');
    assert.strictEqual(lvl(env, IDS.ceo), 'Executive');
    assert.strictEqual(lvl(env, IDS.pm), 'Manager');
    assert.strictEqual(lvl(env, '77777777-7777-7777-7777-777777777777'), 'Manager');
    assert.strictEqual(lvl(env, IDS.gfx), 'Member');
  });
  await test('Access Level: an explicit Notion "Access Level" select wins over the role (up or down)', () => {
    const env = setup();
    env.notion.pages[IDS.gfx].properties['Access Level'] = { type: 'select', select: { name: 'Manager' } };
    env.notion.pages[IDS.pm].properties['Access Level'] = { type: 'select', select: { name: 'Member' } };
    env.notion.pages[IDS.pm2].properties['Access Level'] = { type: 'select', select: { name: 'ผิดค่า' } };
    assert.strictEqual(lvl(env, IDS.gfx), 'Manager');
    assert.strictEqual(env.as(IDS.gfx)('getBoard').data.canTriage, true);
    assert.strictEqual(lvl(env, IDS.pm), 'Member');
    assert.strictEqual(env.as(IDS.pm)('getBoard').data.canTriage, false);
    assert.strictEqual(lvl(env, IDS.pm2), 'Manager', 'invalid value ignored → derived from role');
  });
  await test('Manager cannot write or reassign other people\'s tasks; Executive can', () => {
    const env = setup(); const coo = env.as(IDS.coo); const pm = env.as(IDS.pm);
    const t = coo('createTask', { subject: 'ของ CEO', ownerId: IDS.ceo }).data.task;
    assert.strictEqual(pm('updateProgress', { taskId: t.taskId, note: 'x' }).error.code, 'FORBIDDEN');
    assert.strictEqual(pm('assignTask', { taskId: t.taskId, ownerId: IDS.pm, expectedVersion: t.version }).ok, false);
    assert.strictEqual(coo('assignTask', { taskId: t.taskId, ownerId: IDS.pm, expectedVersion: t.version }).ok, true);
  });
  await test('Member can create a task for another person; the owner sees it, the creator keeps their own task', () => {
    const env = setup(); const gfx = env.as(IDS.gfx); const pm = env.as(IDS.pm);
    const r = gfx('createTask', { subject: 'ฝากยู้', ownerId: IDS.pm });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(pm('getTask', { taskId: r.data.task.taskId }).ok, true, 'the new owner sees it');
    env.notion.addMember({ id: '88888888-8888-8888-8888-888888888888', nickname: 'อื่น', email: 'x@gmail.com', roles: ['Graphic'] });
    env.props.PILOT_MEMBER_IDS = 'ALL';
    assert.strictEqual(env.as('88888888-8888-8888-8888-888888888888')('getTask', { taskId: r.data.task.taskId }).ok, false, 'an unrelated Member still sees nothing');
  });
  await test('deny by default: a member without the taskhub tick gets FORBIDDEN on everything but whoami', () => {
    const env = setup();
    env.as(IDS.coo)('adminSetMemberAccess', { memberId: IDS.gfx, toolId: 'taskhub', allowed: false });
    const gfx = env.as(IDS.gfx);
    for (const a of ['getBoard', 'listTasks', 'createTask', 'searchTasks']) {
      const e = gfx(a, { subject: 'x', view: 'all', q: 'x' }).error;
      assert.ok(e && e.code === 'FORBIDDEN', a + ' → ' + JSON.stringify(e));
    }
    assert.strictEqual(gfx('whoami', {}).ok, true);
  });
  await test('ownerInactive: a task whose owner left is flagged for reassignment; closed ones are not', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'เจ้าของลาออก', ownerId: IDS.pm, nextAction: 'x' }).data.task;
    assert.ok(!(coo('getTask', { taskId: t.taskId }).data.task.flags || []).includes('ownerInactive'));
    env.notion.pages[IDS.pm].properties['Active'].checkbox = false;
    env.g('revokeSessionsFor')(IDS.pm);
    env.clock.now += 301000;
    assert.ok(coo('getTask', { taskId: t.taskId }).data.task.flags.includes('ownerInactive'));
  });
  await test('adminSuspendMember: cuts every session at once; not self, not a system admin, admin-only', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const s = env.session(IDS.gfx);
    assert.strictEqual(env.call('getBoard', {}, { session: s }).ok, true);
    assert.strictEqual(env.as(IDS.pm)('adminSuspendMember', { memberId: IDS.gfx }).error.code, 'FORBIDDEN');
    assert.strictEqual(coo('adminSuspendMember', { memberId: IDS.coo }).error.code, 'VALIDATION');
    const r = coo('adminSuspendMember', { memberId: IDS.gfx });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.ok(r.data.revokedSessions >= 1 && r.data.stillActiveInNotion === true && /Active/.test(r.data.note));
    assert.strictEqual(env.call('getBoard', {}, { session: s }).error.code, 'UNAUTHENTICATED');
  });

  console.log('QW-1 working-set cache (large sets)');
  // ~1,230 chars per task (all-Thai text) -> 100 tasks ≈ 123k chars / 140 KB:
  // over the old 95,000-char cut-off and over one 100 KB cache value.
  function seedLarge(env, n) {
    const th = k => 'ก'.repeat(k);
    for (let i = 0; i < n; i++) env.call('createTask', { subject: 'งาน ' + i + ' ' + th(36), ownerId: IDS.coo, context: th(30), nextAction: 'NA ' + th(10) },
      { session: env.session(IDS.coo), requestId: 'seed-large-' + String(i).padStart(4, '0') });
    env.clock.now += 61000; // the 60 s cache window from seeding has passed
  }
  function hubQueries(env) { return env.fetchLog.filter(f => /databases\/db-hub\/query$/.test(f.url)).length; }
  function rowKeys(env) { return [...env.cacheStore.keys()].filter(k => /^rows:/.test(k) && k !== 'rows:ver'); }

  await test('QW-1 a working set over 95k chars is cached: repeat reads make no Notion query', () => {
    const env = setup(); seedLarge(env, 100); const coo = env.as(IDS.coo);
    const q0 = hubQueries(env);
    const a = coo('listTasks', { view: 'all', pageSize: 100 });
    assert.strictEqual(a.ok, true, JSON.stringify(a.error));
    assert.strictEqual(a.data.total, 100);
    assert.strictEqual(hubQueries(env) - q0, 1);
    const b = coo('listTasks', { view: 'all', pageSize: 100 });
    assert.ok(coo('getBoard').ok);
    assert.ok(coo('listTasks', { view: 'attention', pageSize: 1 }).ok);
    assert.strictEqual(hubQueries(env) - q0, 1, 'cached reads must not query Notion');
    assert.deepStrictEqual(b.data.tasks.map(t => t.taskId), a.data.tasks.map(t => t.taskId));
  });
  await test('QW-1 every cached piece fits Apps Script\'s 100 KB value limit', () => {
    const env = setup(); seedLarge(env, 100);
    env.as(IDS.coo)('getBoard');
    const keys = rowKeys(env);
    assert.ok(keys.length > 1, 'expected the set to be split into pieces');
    keys.forEach(k => assert.ok(Buffer.byteLength(env.cacheStore.get(k).v, 'utf8') <= 100 * 1024, k));
  });
  await test('QW-1 pieces never split an emoji (surrogate pair) and join back exactly', () => {
    const env = setup();
    const split = env.g('TaskService')._splitPieces;
    const s = 'a' + '\uD83D\uDE00'.repeat(20000); // char 29,999 is the first half of an emoji
    const parts = split(s);
    assert.strictEqual(parts.join(''), s);
    parts.forEach(p => { assert.ok(!/[\uD800-\uDBFF]$/.test(p)); assert.ok(!/^[\uDC00-\uDFFF]/.test(p)); assert.ok(p.length <= 30000); });
  });
  await test('QW-1 a write still invalidates the cache for everyone', () => {
    const env = setup(); seedLarge(env, 100); const coo = env.as(IDS.coo);
    coo('listTasks', { view: 'all', pageSize: 100 });
    env.as(IDS.pm)('createTask', { subject: 'งานใหม่หลังแคช', ownerId: IDS.coo });
    const q0 = hubQueries(env);
    const r = coo('listTasks', { view: 'all', pageSize: 100 });
    assert.strictEqual(r.data.total, 101);
    assert.strictEqual(hubQueries(env) - q0, 1);
  });
  await test('QW-1 a missing piece falls back to Notion, never to partial data', () => {
    const env = setup(); seedLarge(env, 100); const coo = env.as(IDS.coo);
    coo('getBoard');
    const head = 'rows:' + env.cacheStore.get('rows:ver').v;
    const [n, id] = env.cacheStore.get(head).v.split(':');
    assert.ok(+n > 1);
    env.cacheStore.delete(head + '#' + id + ':1');
    const q0 = hubQueries(env);
    const r = coo('listTasks', { view: 'all', pageSize: 100 });
    assert.strictEqual(r.data.total, 100);
    assert.strictEqual(hubQueries(env) - q0, 1);
  });
  await test('QW-1 cache refusing a write never fails the request', () => {
    const env = setup(); seedLarge(env, 100); const coo = env.as(IDS.coo);
    const put = env.cache.put;
    env.cache.put = (k, v, t) => { if (/^rows:/.test(k) && k !== 'rows:ver') throw new Error('cache unavailable'); return put(k, v, t); };
    const r = coo('listTasks', { view: 'all', pageSize: 100 });
    assert.strictEqual(r.ok, true, JSON.stringify(r.error));
    assert.strictEqual(r.data.total, 100);
  });
  await test('QW-1 edits made in Notion directly still show once the 60 s window passes', () => {
    const env = setup(); seedLarge(env, 100); const coo = env.as(IDS.coo);
    const first = coo('listTasks', { view: 'all', pageSize: 100 }).data.tasks[0];
    env.notion.humanEdit(first.pageId, { 'Next Action': { rich_text: [{ text: { content: 'แก้ใน Notion' } }] } }, 'user-x');
    env.clock.now += 61000;
    const again = coo('listTasks', { view: 'all', pageSize: 100 }).data.tasks.filter(t => t.pageId === first.pageId)[0];
    assert.strictEqual(again.nextAction, 'แก้ใน Notion');
  });

  console.log('QW-2 Config tab cached between executions');
  // Config._reset() = a new Apps Script execution (the per-execution copy is gone).
  function freshLoad(env) { env.g('Config')._reset(); return env.g('Config').load(); }
  await test('QW-2 overrides apply, and a warm cache needs no sheet read', () => {
    const env = setup();
    env.tabs.Config.push(['STALE_THRESHOLD_BD', 5, '']);
    assert.strictEqual(freshLoad(env).STALE_THRESHOLD_BD, 5);
    env.setSheetFail(true); // any sheet read would now fail
    const c = freshLoad(env);
    env.setSheetFail(false);
    assert.strictEqual(c.STALE_THRESHOLD_BD, 5);
    assert.strictEqual(env.as(IDS.coo)('getBoard').ok, true);
  });
  await test('QW-2 an edit to the Config tab shows within 5 minutes', () => {
    const env = setup();
    env.tabs.Config.push(['STALE_THRESHOLD_BD', 5, '']);
    freshLoad(env);
    env.tabs.Config[env.tabs.Config.length - 1][1] = 7;
    assert.strictEqual(freshLoad(env).STALE_THRESHOLD_BD, 5, 'cached value inside the window');
    env.clock.now += 301000;
    assert.strictEqual(freshLoad(env).STALE_THRESHOLD_BD, 7);
  });
  await test('QW-2 a failed sheet read is not cached (defaults only for that request)', () => {
    const env = setup();
    env.tabs.Config.push(['STALE_THRESHOLD_BD', 5, '']);
    env.cacheStore.clear();
    env.setSheetFail(true);
    assert.strictEqual(freshLoad(env).STALE_THRESHOLD_BD, 3);
    env.setSheetFail(false);
    assert.strictEqual(freshLoad(env).STALE_THRESHOLD_BD, 5);
  });
  await test('QW-2 unknown keys in the tab are ignored; JSON values keep their type', () => {
    const env = setup();
    env.tabs.Config.push(['NOT_A_SETTING', 'x', ''], ['HOLIDAYS', '["2026-12-31"]', '']);
    freshLoad(env);
    const c = freshLoad(env); // from cache
    assert.strictEqual(c.NOT_A_SETTING, undefined);
    assert.deepStrictEqual(Array.from(c.HOLIDAYS), ['2026-12-31']);
  });

  console.log('QW-3 / QW-4 fewer requests around a save');
  const hubQ = env => env.fetchLog.filter(f => /databases\/db-hub\/query$/.test(f.url)).length;
  const pageGets = (env, id) => env.fetchLog.filter(f => f.url.indexOf('pages/' + id) !== -1 && f.method === 'get').length;
  await test('QW-3 getBoard carries the two tab badges, equal to listTasks totals', () => {
    const env = setup(); const coo = env.as(IDS.coo), pm = env.as(IDS.pm);
    coo('createTask', { subject: 'ให้ยู้', ownerId: IDS.pm, nextAction: 'x' });
    coo('createTask', { subject: 'ไม่มีคนรับ' });
    [coo, pm].forEach(who => {
      const b = who('getBoard').data;
      const my = who('listTasks', { view: 'my', card: 'acknowledgementPending', pageSize: 1 });
      const att = who('listTasks', { view: 'attention', pageSize: 1 });
      assert.strictEqual(b.tabCounts.myNew, my.ok ? my.data.total : null);
      assert.strictEqual(b.tabCounts.attention, att.ok ? att.data.total : null);
    });
    assert.strictEqual(pm('getBoard').data.tabCounts.myNew, 1);
  });
  await test('QW-4 a save with the right pageId reads that page, no database query', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.coo, nextAction: 'a' }).data.task;
    const q0 = hubQ(env), g0 = pageGets(env, t.pageId);
    const r = coo('updateTask', { taskId: t.taskId, pageId: t.pageId, nextAction: 'b', expectedVersion: t.version });
    assert.strictEqual(r.ok, true, JSON.stringify(r.error));
    assert.strictEqual(r.data.task.nextAction, 'b');
    assert.strictEqual(hubQ(env) - q0, 0, 'no Task ID query');
    assert.ok(pageGets(env, t.pageId) - g0 >= 1);
    const g = coo('getTask', { taskId: t.taskId, pageId: t.pageId });
    assert.strictEqual(g.data.task.nextAction, 'b');
    assert.strictEqual(hubQ(env) - q0, 0);
  });
  await test('QW-4 a pageId of ANOTHER task is ignored: the Task ID decides what is changed', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const a = coo('createTask', { subject: 'A', ownerId: IDS.coo, nextAction: 'a' }).data.task;
    const b = coo('createTask', { subject: 'B', ownerId: IDS.coo, nextAction: 'b' }).data.task;
    const r = coo('updateTask', { taskId: a.taskId, pageId: b.pageId, nextAction: 'ใหม่', expectedVersion: a.version });
    assert.strictEqual(r.ok, true, JSON.stringify(r.error));
    assert.strictEqual(r.data.task.taskId, a.taskId);
    assert.strictEqual(coo('getTask', { taskId: b.taskId }).data.task.nextAction, 'b', 'B untouched');
    assert.strictEqual(coo('getTask', { taskId: a.taskId }).data.task.nextAction, 'ใหม่');
  });
  await test('QW-4 pageId does not open a task the person may not see', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'ลับ', ownerId: IDS.coo, nextAction: 'a' }).data.task;
    const r = env.as(IDS.gfx)('getTask', { taskId: t.taskId, pageId: t.pageId });
    assert.strictEqual(r.ok, false);
    // same answer as without pageId (does not reveal that the task exists)
    assert.strictEqual(r.error.code, env.as(IDS.gfx)('getTask', { taskId: t.taskId }).error.code);
    assert.strictEqual(env.as(IDS.gfx)('updateTask', { taskId: t.taskId, pageId: t.pageId, nextAction: 'แก้', expectedVersion: t.version }).ok, false);
  });
  await test('QW-4 junk / wrong-database pageId falls back to the Task ID', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'x', ownerId: IDS.coo, nextAction: 'a' }).data.task;
    assert.strictEqual(coo('getTask', { taskId: t.taskId, pageId: 'not-a-page' }).data.task.taskId, t.taskId);
    assert.strictEqual(coo('getTask', { taskId: t.taskId, pageId: IDS.pm }).data.task.taskId, t.taskId); // a Team Member page
  });
  await test('QW-4 ledger row is remembered at begin, and still found if rows moved', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const I = env.g('Idempotency');
    const rec = I.begin(IDS.coo, 'createTask', 'qw4-row-test-01', { subject: 'x' });
    assert.ok(rec._row >= 2);
    const keyCol = env.tabs.Requests[0].indexOf('key');
    assert.strictEqual(env.tabs.Requests[rec._row - 1][keyCol], rec.key);
    I.save(rec, { state: 'SUCCEEDED' });
    assert.strictEqual(env.tabs.Requests[rec._row - 1][env.tabs.Requests[0].indexOf('state')], 'SUCCEEDED');
    // an older row is removed (retention) -> rows shift up by one
    const rec2 = I.begin(IDS.coo, 'createTask', 'qw4-row-test-02', { subject: 'y' });
    env.tabs.Requests.splice(1, 1);
    I.save(rec2, { state: 'SUCCEEDED' });
    const row = env.tabs.Requests.filter(r => r[keyCol] === rec2.key)[0];
    assert.strictEqual(row[env.tabs.Requests[0].indexOf('state')], 'SUCCEEDED');
    assert.strictEqual(env.tabs.Requests.filter(r => r[env.tabs.Requests[0].indexOf('state')] === 'SUCCEEDED' && r[keyCol] !== rec2.key).length, 0, 'no other row overwritten');
    assert.ok(coo('createTask', { subject: 'z' }).ok);
  });

  done();
})();
