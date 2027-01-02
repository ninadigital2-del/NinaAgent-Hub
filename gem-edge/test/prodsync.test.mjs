// PH-2 tests: Notion → D1 sync, outbox → Notion, summary, sync-health, query plans.
// The Capacity Board is faked. Fake ids and data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { transition, rejectCapture } from '../src/production.js';
import { syncQueue, drainOutbox, summary, syncHealth, maybeInventory, checkTask } from '../src/prodsync.js';
import { runCron, handleFetch } from '../src/index.js';
import { team, viewMember, overrideFor } from '../src/prodteam.js';
import { metrics } from '../src/prodmetrics.js';

const T0 = Date.parse('2026-12-23T03:00:00Z'); // 10:00 Bangkok
const GA = 'member-graphic-a', GB = 'member-graphic-b', PM = 'member-traffic', CD = 'member-reviewer';
const P1 = 'page-0001-aaaa', P2 = 'page-0002-bbbb';
let n = 0;
const rid = () => 'req-' + (++n).toString().padStart(6, '0');

function world(opts = {}) {
  const db = makeD1();
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('role.reviewer', ?), ('role.traffic', ?)").run(CD, PM);
  const cb = { tasks: [], calls: [], lifecycle: [], down: false, answer: null };
  const clock = { now: T0 };
  const env = { DB: db, PROD_HUB: 'on', CAPACITY_BOARD_URL: 'https://cb.example/exec', EDGE_PRODUCTION_KEY: 'e'.repeat(64),
    PROD_NOTION_WRITE: opts.write ? 'on' : 'off', HUB_ORIGIN: 'https://hub.example', TASK_HUB_URL: 'https://th.example/exec', SESSION_PEPPER: 'p' };
  const deps = { now: () => clock.now, sleep: async () => {}, fetch: async (url, init) => {
    const b = JSON.parse(init.body);
    const res = o => ({ status: 200, json: async () => o });
    if (url === env.TASK_HUB_URL) {
      const who = { ['s'.repeat(40)]: PM, ['g'.repeat(40)]: GA }[b.session];
      return res(who ? { ok: true, data: { me: { memberId: who, tools: ['taskhub'] } } } : { ok: false, error: { code: 'UNAUTHENTICATED' } });
    }
    assert.equal(url, env.CAPACITY_BOARD_URL);
    assert.equal(b.agentKey, env.EDGE_PRODUCTION_KEY);
    cb.calls.push(b);
    if (cb.down) return res({ ok: false, error: 'Notion timeout' });
    if (b.action === 'prodQueue') return res(Object.assign({ ok: true, full: !b.since, now: new Date(clock.now).toISOString(), tasks: cb.tasks, unmapped: cb.unmapped || [] }, !b.since && cb.pms ? { pms: cb.pms } : {}));
    if (b.action === 'prodTaskCheck') { cb.checks = (cb.checks || 0) + 1; return res(cb.live ? { ok: true, task: cb.live } : { ok: false, error: 'Notion timeout' }); }
    if (b.action === 'prodInventory') return res(cb.inventory || { ok: true, url: 'https://sheets.example/inv', summary: { jobs: 3, openRows: 5, missedRows: 0 }, jobs: [{ p: 'มด', d: 'create', n: 'งาน A' }] });
    if (b.action === 'prodLifecycle') { cb.lifecycle.push(b); return res(cb.answer ? cb.answer(b) : { ok: true, status: b.status ? 'set' : null, stage: b.stage ? 'set' : null }); }
    return res({ ok: false, error: 'Unknown action' });
  } };
  const task = (over = {}) => Object.assign({ taskId: P1, memberId: GA, assignee: 'มด', status: 'Not started', dueDate: '2026-12-24',
    briefOk: true, title: 'โพสต์ทดสอบ', jobNumber: 'JOB-1', brand: 'BR1', pm: 'PM - เอ', edited: '2026-12-23T02:00:00.000Z' }, over);
  return { db, env, deps, cb, clock, task };
}
const count = (db, sql, ...a) => db.raw.prepare(sql).get(...a).c;

test('first sync seeds existing work quietly; later assignments notify; Done in Notion = delivered', async () => {
  const w = world();
  w.cb.tasks = [w.task(), w.task({ taskId: P2, memberId: GB, assignee: 'บี' })];
  let r = await syncQueue(w.env, w.deps);
  assert.deepEqual([r.full, r.added], [true, 2]);
  assert.equal(w.cb.calls[0].since, '', 'first run asks for everything');
  assert.equal(count(w.db, "SELECT COUNT(*) AS c FROM prod_outbox WHERE kind = 'notify'"), 0, 'no notification storm on the first sync');
  assert.equal(count(w.db, 'SELECT COUNT(*) AS c FROM prod_task_cache'), 2);

  w.clock.now += 120000;
  w.cb.tasks = [w.task({ taskId: 'page-0003-cccc', edited: '2026-12-23T03:01:00.000Z' })];
  r = await syncQueue(w.env, w.deps);
  assert.equal(r.full, false);
  assert.ok(w.cb.calls[1].since, 'second run asks only for changes');
  assert.equal(count(w.db, "SELECT COUNT(*) AS c FROM prod_outbox WHERE kind = 'notify' AND task_id = 'page-0003-cccc'"), 1);

  w.clock.now += 120000;
  w.cb.tasks = [w.task({ status: 'Done', edited: '2026-12-23T03:03:00.000Z' }), w.task({ taskId: P2, memberId: GA, assignee: 'มด', edited: '2026-12-23T03:03:00.000Z' })];
  r = await syncQueue(w.env, w.deps);
  assert.deepEqual([r.closed, r.moved], [1, 1]);
  assert.equal(w.db.raw.prepare('SELECT state FROM prod_execution WHERE task_id = ?').get(P1).state, 'delivered');
  assert.equal(w.db.raw.prepare('SELECT member_id FROM prod_execution WHERE task_id = ?').get(P2).member_id, GA, 'moved in Notion = moved here');
  assert.equal(count(w.db, 'SELECT COUNT(*) AS c FROM prod_task_cache WHERE task_id = ?', P1), 0, 'Done leaves the cache');
});

test('unassigned in Notion closes the task; assigned again it starts over in the queue', async () => {
  const w = world();
  w.cb.tasks = [w.task()];
  await syncQueue(w.env, w.deps);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'start' }, w.clock.now);
  w.clock.now += 120000;
  w.cb.tasks = [{ taskId: P1, assignee: '', status: 'Not started', edited: '2026-12-23T03:01:00.000Z' }];
  await syncQueue(w.env, w.deps);
  assert.equal(w.db.raw.prepare('SELECT state FROM prod_execution WHERE task_id = ?').get(P1).state, 'closed');
  w.clock.now += 120000;
  w.cb.tasks = [w.task({ memberId: GB, assignee: 'บี', edited: '2026-12-23T03:03:00.000Z' })];
  await syncQueue(w.env, w.deps);
  const ex = w.db.raw.prepare('SELECT state, member_id FROM prod_execution WHERE task_id = ?').get(P1);
  assert.deepEqual([ex.state, ex.member_id], ['queued', GB]);
});

test('daily full sync closes what disappeared; unchanged tasks cost no writes', async () => {
  const w = world();
  w.cb.tasks = [w.task(), w.task({ taskId: P2 })];
  await syncQueue(w.env, w.deps);
  w.clock.now += 120000;
  w.cb.tasks = [w.task()]; // nothing changed since
  const before = w.db.raw.prepare('SELECT synced_at FROM prod_task_cache WHERE task_id = ?').get(P1).synced_at;
  await syncQueue(w.env, w.deps);
  assert.equal(w.db.raw.prepare('SELECT synced_at FROM prod_task_cache WHERE task_id = ?').get(P1).synced_at, before, 'same edited time = no write');
  w.clock.now += 86400000; // next Bangkok day → full again, P2 is gone (deleted in Notion)
  const r = await syncQueue(w.env, w.deps);
  assert.equal(r.full, true);
  assert.equal(w.db.raw.prepare('SELECT state FROM prod_execution WHERE task_id = ?').get(P2).state, 'closed');
  assert.equal(count(w.db, 'SELECT COUNT(*) AS c FROM prod_task_cache'), 1);
});

test('Notion down: error kept for sync-health, nothing else changes; unmapped graphics are listed', async () => {
  const w = world();
  w.cb.tasks = [w.task(), w.task({ taskId: P2, memberId: '', assignee: 'คนใหม่' })];
  w.cb.unmapped = ['คนใหม่'];
  await syncQueue(w.env, w.deps);
  assert.equal(count(w.db, 'SELECT COUNT(*) AS c FROM prod_execution WHERE task_id = ?', P2), 0, 'no member id = no execution row');
  w.clock.now += 120000;
  w.cb.unmapped = [];
  w.cb.tasks = [];
  await syncQueue(w.env, w.deps); // a change-only round that does not include that task
  w.cb.tasks = [w.task({ taskId: P2, memberId: GB, assignee: 'คนใหม่' })]; // same page, same edit time, now matched
  await syncQueue(w.env, w.deps);
  assert.equal(w.db.raw.prepare('SELECT member_id FROM prod_task_cache WHERE task_id = ?').get(P2).member_id, GB, 'cache follows the new match');
  w.cb.tasks = [];
  assert.deepEqual((await syncHealth(w.env, w.deps, PM)).unmapped, ['คนใหม่'], 'still listed until the next full sync');
  w.cb.down = true;
  w.clock.now += 6 * 60000;
  await syncQueue(w.env, w.deps);
  const h = await syncHealth(w.env, w.deps, PM);
  assert.equal(h.lastError, 'Notion timeout');
  assert.equal(h.failCount, 1);
  assert.equal(h.lagMin, 6);
  assert.deepEqual(h.unmapped, ['คนใหม่']);
  assert.equal(h.notionWrite, false);
  await assert.rejects(syncHealth(w.env, w.deps, GA), e => e.code === 'FORBIDDEN');
});

test('outbox: staging closes rows as dry-run and never calls Notion', async () => {
  const w = world();
  w.cb.tasks = [w.task()];
  await syncQueue(w.env, w.deps);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'start' }, w.clock.now);
  const r = await drainOutbox(w.env, w.deps);
  assert.equal(r.sent, 0);
  assert.equal(w.cb.lifecycle.length, 0);
  assert.equal(count(w.db, 'SELECT COUNT(*) AS c FROM prod_outbox WHERE done_at IS NULL'), 0);
});

test('outbox: per-task order, newest stage only, retry with back-off, Done-conflict recorded', async () => {
  const w = world({ write: true });
  w.cb.tasks = [w.task()];
  await syncQueue(w.env, w.deps);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'start' }, w.clock.now);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'submit' }, w.clock.now);
  let r = await drainOutbox(w.env, w.deps);
  assert.deepEqual(w.cb.lifecycle.map(c => c.status || c.stage), ['In progress', 'In Review'], 'stage Queued / In Progress skipped — only the latest stage is written');
  assert.ok(w.cb.lifecycle.every(c => c.eventId && c.taskId === P1));
  assert.equal(r.skipped, 3, 'two older stages + one notify (PH-7)');

  // Notion fails: the row waits 1 minute, and rows after it on the same task wait too.
  await transition(w.db, CD, { requestId: rid(), taskId: P1, action: 'approve' }, w.clock.now);
  await transition(w.db, PM, { requestId: rid(), taskId: P1, action: 'deliver' }, w.clock.now);
  w.cb.answer = () => ({ ok: false, error: 'Notion 502' });
  const calls = w.cb.lifecycle.length;
  r = await drainOutbox(w.env, w.deps);
  assert.equal(r.retry, 1);
  assert.equal(w.cb.lifecycle.length, calls + 1, 'stopped after the first failure on this task');
  r = await drainOutbox(w.env, w.deps);
  assert.equal(w.cb.lifecycle.length, calls + 1, 'not retried before its time');
  w.clock.now += 61000;
  w.cb.answer = b => (b.status ? { ok: true, status: 'conflict', conflict: 'Notion เป็น Done แล้ว — ไม่ย้อนกลับ' } : { ok: true, stage: 'set' });
  r = await drainOutbox(w.env, w.deps);
  assert.equal(count(w.db, 'SELECT COUNT(*) AS c FROM prod_outbox WHERE done_at IS NULL'), 0);
  assert.equal(count(w.db, 'SELECT COUNT(*) AS c FROM prod_outbox WHERE conflict = 1'), 1);
});

test('summary: counts per graphic, "ต้องจัดการ", filters; PM / traffic / reviewer only', async () => {
  const w = world();
  w.cb.tasks = [w.task({ dueDate: '2026-12-23' }), w.task({ taskId: P2, memberId: GB, assignee: 'บี', briefOk: false, brand: 'BR2', dueDate: '2027-01-10' })];
  await syncQueue(w.env, w.deps);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'start' }, w.clock.now);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'wait_info', reason: 'client_file' }, w.clock.now);
  const s = await summary(w.env, w.deps, PM, {});
  assert.equal(s.total, 2);
  assert.deepEqual(s.people.find(p => p.memberId === GA).counts, { blocked: 1 });
  assert.deepEqual(s.attention.map(a => a.kind + ':' + a.taskId).sort(), ['at_risk:' + P1, 'blocked:' + P1, 'no_brief:' + P2].sort());
  assert.equal((await summary(w.env, w.deps, PM, { brand: 'br2' })).total, 1);
  assert.equal((await summary(w.env, w.deps, PM, { assignee: 'มด' })).total, 1);
  assert.equal((await summary(w.env, w.deps, CD, { to: '2026-12-31' })).total, 1);
  await assert.rejects(summary(w.env, w.deps, GA, {}), e => e.code === 'FORBIDDEN');
});

test('cron: staging (no edge-notify key) still runs the production sync; production with PROD_HUB off does nothing', async () => {
  const w = world();
  w.cb.tasks = [w.task()];
  const r = await runCron('*/2 * * * *', w.env, w.deps);
  assert.equal(r.prod.sync.added, 1);
  const off = world();
  off.env.PROD_HUB = 'off';
  assert.deepEqual(await runCron('*/2 * * * *', off.env, off.deps), { skipped: 'not configured' });
  assert.equal(off.cb.calls.length, 0);
  // /prod/summary over HTTP
  const res = await handleFetch(new Request('https://edge.example/prod/summary', { method: 'POST', headers: { Origin: w.env.HUB_ORIGIN },
    body: JSON.stringify({ session: 's'.repeat(40) }) }), w.env, w.deps);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.total, 1);
});

test('D-107 FE-3: sync / outbox / summary / health queries use a key or index', async () => {
  const w = world({ write: true });
  w.cb.tasks = [w.task(), w.task({ taskId: P2, memberId: GB })];
  await syncQueue(w.env, w.deps);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'start' }, w.clock.now);
  await drainOutbox(w.env, w.deps);
  w.clock.now += 86400000;
  w.cb.tasks = [{ taskId: P1, assignee: '', status: 'Done', edited: 'x' }];
  await syncQueue(w.env, w.deps);
  await summary(w.env, w.deps, PM, {});
  await syncHealth(w.env, w.deps, PM);
  const bad = [];
  for (const sql of w.db.sqlLog) {
    if (!/prod_/.test(sql) || /scan-ok:/.test(sql)) continue;   // marked, rebuilt-on-change reads (PH-5 snapshot)
    const args = (sql.match(/\?/g) || []).map(() => null);
    w.db.raw.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(r => r.detail)
      .filter(d => /^SCAN (prod_|e\b|c\b)/.test(d)).forEach(d => bad.push(d + '  ←  ' + sql.replace(/\s+/g, ' ').slice(0, 120)));
  }
  assert.deepEqual(bad, [], 'full table scans found');
});

test('D-109: the full sync keeps the PM list (written only when it changes); a rejected งานแทรก clears the graphic in Notion', async () => {
  const w = world({ write: true });
  w.cb.tasks = [w.task()];
  w.cb.pms = ['PM - เอ', 'PM - บี', 'ไม่ใช่ PM'];
  await syncQueue(w.env, w.deps);
  assert.equal(w.db.raw.prepare("SELECT value FROM prod_config WHERE key = 'pm.list'").get().value, 'PM - เอ\nPM - บี');
  await rejectCapture(w.db, { requestId: rid(), taskId: P1, actorId: PM }, w.clock.now);
  await drainOutbox(w.env, w.deps);
  assert.deepEqual(w.cb.lifecycle.filter(c => c.unassign).map(c => [c.taskId, c.unassign]), [[P1, true]]);
  assert.equal(w.db.raw.prepare('SELECT state FROM prod_execution WHERE task_id = ?').get(P1).state, 'closed');
});

test('PH-8 inventory: runs once per request, keeps counts + link, a failure is recorded and not retried', async () => {
  const w = world();
  assert.equal(await maybeInventory(w.env, w.deps), null, 'no request = no call');
  assert.equal(w.cb.calls.length, 0);
  w.db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('inventory.request', '1')").run();
  assert.deepEqual(await maybeInventory(w.env, w.deps), { ok: true, jobs: 3 });
  const last = JSON.parse(w.db.raw.prepare("SELECT value FROM prod_config WHERE key = 'inventory.last'").get().value);
  assert.deepEqual([last.ok, last.url, last.summary.missedRows], [true, 'https://sheets.example/inv', 0]);
  assert.equal(JSON.parse(w.db.raw.prepare("SELECT value FROM prod_config WHERE key = 'inventory.jobs'").get().value)[0].d, 'create');
  assert.equal(await maybeInventory(w.env, w.deps), null, 'the request is used up');
  assert.equal(w.cb.calls.filter(c => c.action === 'prodInventory').length, 1);
  w.cb.down = true;
  w.db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('inventory.request', '1')").run();
  assert.deepEqual(await maybeInventory(w.env, w.deps), { ok: false, jobs: 0 });
  const bad = JSON.parse(w.db.raw.prepare("SELECT value FROM prod_config WHERE key = 'inventory.last'").get().value);
  assert.deepEqual([bad.ok, bad.error, bad.url], [false, 'Notion timeout', '']);
  assert.equal(await maybeInventory(w.env, w.deps), null, 'a failed run is not repeated');
});

// PH-10 (13 §CC-5 ②, T43): a job moved or closed in Notion between two sync rounds.
const start = (w, taskId) => handleFetch(new Request('https://edge.example/prod/transition', { method: 'POST', headers: { Origin: w.env.HUB_ORIGIN },
  body: JSON.stringify({ session: 'g'.repeat(40), requestId: rid(), taskId, action: 'start' }) }), w.env, w.deps);
const execOf = (w, id) => Object.assign({}, w.db.raw.prepare('SELECT state, member_id FROM prod_execution WHERE task_id = ?').get(id));

test('CC-5: sync older than ~2 min → Start reads the task live first; moved → refused, closed → refused, same → started', async () => {
  const w = world();
  w.cb.tasks = [w.task(), w.task({ taskId: P2 }), w.task({ taskId: 'page-0003-cccc' })];
  await syncQueue(w.env, w.deps);
  w.clock.now += 10 * 60000;   // no sync for 10 minutes (cron late / failing)
  // moved to another graphic a moment ago
  w.cb.live = w.task({ memberId: GB, assignee: 'บี', edited: '2026-12-23T03:09:00.000Z' });
  let r = await start(w, P1);
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error.code, 'REASSIGNED');
  assert.deepEqual(execOf(w, P1), { state: 'queued', member_id: GB }, 'now in the new graphic\'s queue');
  // closed in Notion (Done)
  w.cb.live = w.task({ taskId: P2, status: 'Done', edited: '2026-12-23T03:09:00.000Z' });
  r = await start(w, P2);
  assert.equal(r.status, 409);
  assert.equal(execOf(w, P2).state, 'delivered');
  // unchanged → started, one live read only
  w.cb.live = w.task({ taskId: 'page-0003-cccc' });
  const before = w.cb.checks;
  r = await start(w, 'page-0003-cccc');
  assert.equal(r.status, 200);
  assert.equal(execOf(w, 'page-0003-cccc').state, 'active');
  assert.equal(w.cb.checks - before, 1, 'no second read after the answer');
});

test('CC-5: fresh sync → Start answers at once, then checks; a move found after Start puts it in the new queue (not working time)', async () => {
  const w = world();
  w.cb.tasks = [w.task()];
  await syncQueue(w.env, w.deps);
  w.clock.now += 30000;
  w.cb.live = w.task({ memberId: GB, assignee: 'บี', edited: '2026-12-23T03:00:20.000Z' });
  const r = await start(w, P1);
  assert.equal(r.status, 200, 'the button stays fast');
  assert.equal((await r.json()).data.state, 'active');
  assert.deepEqual(execOf(w, P1), { state: 'queued', member_id: GB }, 'the check after the answer moved it');
  const ev = Object.assign({}, w.db.raw.prepare("SELECT type, reason FROM prod_events WHERE task_id = ? ORDER BY id DESC LIMIT 1").get(P1));
  assert.deepEqual(ev, { type: 'reassigned_before_start', reason: 'moved_in_notion' });
  assert.equal(count(w.db, "SELECT COUNT(*) AS c FROM prod_outbox WHERE kind = 'notify' AND task_id = ?", P1), 1, 'the new graphic is told');
});

test('CC-5: the live read failing never blocks Start', async () => {
  const w = world();
  w.cb.tasks = [w.task()];
  await syncQueue(w.env, w.deps);
  w.clock.now += 10 * 60000;
  w.cb.live = null;   // Capacity Board / Notion down
  const r = await start(w, P1);
  assert.equal(r.status, 200);
  assert.equal(execOf(w, P1).state, 'active');
  assert.ok((await checkTask(w.env, w.deps, P1)).error);
});

// PH-9 / D-121: "งานรายคน" — read-only view of one graphic's page for COO / CEO / PM / Traffic.
test('D-121: team list + one person\'s page, viewers only, read-only, indexed', async () => {
  const w = world();
  w.cb.tasks = [w.task(), w.task({ taskId: P2 }), w.task({ taskId: 'page-0003-cccc', memberId: GB, assignee: 'บี' })];
  await syncQueue(w.env, w.deps);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'start' }, w.clock.now);
  w.db.raw.prepare("INSERT INTO prod_away (request_id, member_id, name, day, kind, part, created_at) VALUES ('aw-1', ?, 'บี', '2026-12-23', 'leave', 'pm', 1)").run(GB);
  w.db.sqlLog.clear();
  await assert.rejects(team(w.db, { memberId: GA }, w.clock.now), e => e.code === 'FORBIDDEN', 'a graphic cannot list the team');
  const t = await team(w.db, { memberId: PM }, w.clock.now);
  assert.deepEqual(t.people.map(p => [p.name, p.active, p.queued, p.away || '']), [['บี', 0, 1, 'ลาบ่าย'], ['มด', 1, 1, '']]);
  const ex = await team(w.db, { memberId: 'member-coo', exec: true }, w.clock.now);
  assert.equal(ex.people.length, 2, 'COO / CEO (Executive) may look too');
  const v = await viewMember(w.db, { memberId: PM }, { memberId: GA }, w.clock.now);
  assert.equal(v.viewOnly, true);
  assert.deepEqual(v.roles, {}, 'drawn as the graphic sees it');
  assert.equal(v.tasks.length, 2);
  await assert.rejects(viewMember(w.db, { memberId: GB }, { memberId: GA }, w.clock.now), e => e.code === 'FORBIDDEN');
  await assert.rejects(viewMember(w.db, { memberId: PM }, { memberId: 'nobody-here' }, w.clock.now), e => e.code === 'NOT_FOUND');
  assert.ok(![...w.db.sqlLog].some(q => /^\s*(INSERT|UPDATE|DELETE)/i.test(q)), 'looking writes nothing');
  const bad = [];
  for (const sql of w.db.sqlLog) {
    if (!/prod_/.test(sql)) continue;
    const args = (sql.match(/\?/g) || []).map(() => null);
    w.db.raw.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(r => r.detail).filter(d => /^SCAN (prod_|e\b|c\b)/.test(d)).forEach(d => bad.push(d + ' ← ' + sql.slice(0, 100)));
  }
  assert.deepEqual(bad, [], 'full table scans found');
  // /prod/me tells the page to show the tab (PM = traffic)
  const res = await handleFetch(new Request('https://edge.example/prod/me', { method: 'POST', headers: { Origin: w.env.HUB_ORIGIN },
    body: JSON.stringify({ session: 's'.repeat(40) }) }), w.env, w.deps);
  assert.equal((await res.json()).data.roles.viewer, true);
});

// PH-9 / D-122: override with a reason — real presser in history, graphic told at once, one call.
test('D-122: override needs a viewer + a reason, records the real presser, tells the graphic, answers with the page', async () => {
  const w = world();
  w.cb.tasks = [w.task(), w.task({ taskId: P2 })];
  await syncQueue(w.env, w.deps);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'start' }, w.clock.now);
  const PMme = { memberId: PM, name: 'ยู้' };
  const go = (me, o) => overrideFor(w.db, me, Object.assign({ requestId: rid(), taskId: P1, memberId: GA, action: 'submit', reason: 'ส่งไฟล์ทางแชทแล้ว ลาบ่าย' }, o), w.clock.now);
  await assert.rejects(go({ memberId: GB, name: 'บี' }), e => e.code === 'FORBIDDEN', 'a graphic cannot override');
  await assert.rejects(go(PMme, { reason: '  ' }), e => e.code === 'VALIDATION', 'no reason, no override');
  await assert.rejects(go(PMme, { action: 'approve' }), e => e.code === 'BAD_STATE', 'only the moves listed for the state');
  await assert.rejects(go(PMme, { memberId: GB }), e => e.code === 'REASSIGNED');
  const r = await go(PMme);
  assert.equal(r.done.state, 'in_review', 'override submit always goes to the CD');
  assert.equal(r.page.viewOnly, true);
  assert.equal(r.page.tasks.find(t => t.taskId === P1).state, 'in_review', 'the page comes back updated (no second load)');
  const ev = Object.assign({}, w.db.raw.prepare("SELECT actor_id, type, reason, payload_json FROM prod_events WHERE task_id = ? ORDER BY id DESC LIMIT 1").get(P1));
  assert.deepEqual([ev.actor_id, ev.type, ev.reason], [PM, 'submit', 'override']);
  assert.equal(JSON.parse(ev.payload_json).override.reason, 'ส่งไฟล์ทางแชทแล้ว ลาบ่าย');
  const n = w.db.raw.prepare("SELECT payload_json FROM prod_outbox WHERE kind = 'notify' AND task_id = ? ORDER BY id").all(P1).map(x => JSON.parse(x.payload_json));
  assert.deepEqual(n.map(x => [x.event, x.to]), [['override', 'assignee'], ['submit', 'reviewers']], 'graphic told who + why; CD gets the card');
  // wait_info by override opens a blocker with the reason as the note; an exec may override too
  const r2 = await overrideFor(w.db, { memberId: 'member-coo', exec: true, name: 'ชัย' }, { requestId: rid(), taskId: P2, memberId: GA, action: 'wait_info', reason: 'รอไฟล์ลูกค้า' }, w.clock.now);
  assert.equal(r2.done.state, 'blocked');
  assert.equal(w.db.raw.prepare('SELECT note FROM prod_blockers WHERE task_id = ? AND closed_at IS NULL').get(P2).note, 'รอไฟล์ลูกค้า');
  // the same press twice = one change
  const same = { requestId: rid(), taskId: P2, memberId: GA, action: 'info_sent', reason: 'ได้ไฟล์แล้ว' };
  await overrideFor(w.db, PMme, same, w.clock.now);
  const again = await overrideFor(w.db, PMme, same, w.clock.now);
  assert.equal(again.done.state, 'queued');
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) AS c FROM prod_events WHERE task_id = ? AND type = 'info_sent'").get(P2).c, 1);
});

// PH-9 §18.5: pilot Go / No-go numbers, COO / CEO only, both weeks in one read-only answer.
test('§18.5 metrics: self vs override presses, overrides per graphic, review wait, shadow colours; exec only; indexed', async () => {
  const w = world();
  w.db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('capacity.pilot', ?), ('metrics.review_baseline_min', '120')").run(GA);
  w.cb.tasks = [w.task(), w.task({ taskId: P2 }), w.task({ taskId: 'page-0003-cccc' })];
  await syncQueue(w.env, w.deps);                                  // Wed 23 Dec 10:00
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'start' }, w.clock.now);
  await transition(w.db, GA, { requestId: rid(), taskId: P1, action: 'submit' }, w.clock.now);
  w.clock.now += 90 * 60000;
  await transition(w.db, CD, { requestId: rid(), taskId: P1, action: 'approve' }, w.clock.now);
  await transition(w.db, GA, { requestId: rid(), taskId: P2, action: 'start' }, w.clock.now);
  await overrideFor(w.db, { memberId: PM, name: 'ยู้' }, { requestId: rid(), taskId: P2, memberId: GA, action: 'submit', reason: 'ส่งทางแชท' }, w.clock.now);
  w.db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('capacity.shadow.2026-12-22', ?)").run(JSON.stringify({ 'มด': { oldFlag: 'green', newFlag: 'green' }, 'บี': { oldFlag: 'amber', newFlag: 'red' } }));
  w.db.sqlLog.clear();
  await assert.rejects(metrics(w.db, { memberId: PM }, w.clock.now), e => e.code === 'FORBIDDEN', 'PM / traffic do not see Go / No-go');
  const m = await metrics(w.db, { memberId: 'member-coo', exec: true }, w.clock.now);
  assert.deepEqual(m.pilot, ['มด']);
  const r = m.this.rows;
  assert.deepEqual([r[0].value, r[0].ok], ['75%', false], '3 own presses of 4');
  assert.deepEqual([r[1].value, r[1].ok], ['มด 1', true]);
  assert.deepEqual([r[2].value, r[2].ok], ['1 ชม. 30 นาที', true], 'submit → approve, under the old 2 h');
  assert.deepEqual([r[3].value, r[3].ok], ['50%', false]);
  assert.equal(r[5].ok, null, 'not measured = not passed');
  assert.deepEqual(m.this.overrides.map(o => [o.by, o.for, o.what, o.reason]), [['ยู้', 'มด', 'กำลังทำ → ส่งตรวจแล้ว', 'ส่งทางแชท']]);
  assert.match(m.this.range, /^จ\. 21 ธ\.ค\./, 'week starts Monday');
  assert.equal(m.last.rows[0].value, '—');
  assert.ok(![...w.db.sqlLog].some(q => /^\s*(INSERT|UPDATE|DELETE)/i.test(q)), 'reading writes nothing');
  const bad = [];
  for (const sql of w.db.sqlLog) {
    if (!/prod_/.test(sql)) continue;
    const args = (sql.match(/\?/g) || []).map(() => null);
    w.db.raw.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(x => x.detail).filter(d => /^SCAN (prod_|e\b|c\b|x\b)/.test(d)).forEach(d => bad.push(d + ' ← ' + sql.slice(0, 100)));
  }
  assert.deepEqual(bad, [], 'full table scans found');
});
