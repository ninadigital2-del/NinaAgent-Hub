// Production Hub PH-1 tests: state machine, idempotency, version lock, roles,
// "my work" scope, history paging, query plans (D-107), usage meter + brake (D-106).
// Fake ids and data only. Run: node --test gem-edge/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { transition, assign, myWork, history, ProdError } from '../src/production.js';
import { meter, flush, levelOf, brakeOn, BRAKE_WRITES, FREE } from '../src/usage.js';
import { generateVapidJwk } from '../src/webpush.js';
import { handleFetch, runCron } from '../src/index.js';

const T0 = Date.parse('2026-12-09T03:00:00Z');
const GA = 'member-graphic-a', GB = 'member-graphic-b', CD = 'member-reviewer', PM = 'member-traffic', COO = 'member-coo';
let n = 0;
const rid = () => 'req-' + (++n).toString().padStart(6, '0');

function setup() {
  const db = makeD1();
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('role.reviewer', ?), ('role.traffic', ?), ('alert.members', ?)")
    .run(CD, PM, COO);
  return db;
}
const outbox = (db, task) => db.raw.prepare('SELECT kind, seq, payload_json FROM prod_outbox WHERE task_id = ? ORDER BY seq').all(task)
  .map(r => Object.assign({ kind: r.kind, seq: r.seq }, JSON.parse(r.payload_json)));
const rejects = (p, code) => assert.rejects(p, e => { assert.ok(e instanceof ProdError, String(e)); assert.equal(e.code, code); return true; });

test('full path: assign → start → submit → revise → start → submit → approve → deliver', async () => {
  const db = setup();
  let t = T0;
  await assign(db, { requestId: rid(), taskId: 'task-0001', memberId: GA, actorId: PM }, t);
  let r = await transition(db, GA, { requestId: rid(), taskId: 'task-0001', action: 'start' }, t += 60000);
  assert.equal(r.state, 'active');
  r = await transition(db, GA, { requestId: rid(), taskId: 'task-0001', action: 'submit', deliverableUrl: 'https://drive.example/f1' }, t += 60000);
  assert.deepEqual([r.state, r.reviewRound], ['in_review', 1]);
  r = await transition(db, CD, { requestId: rid(), taskId: 'task-0001', action: 'revise' }, t += 60000);
  assert.deepEqual([r.state, r.reviewRound], ['revision', 1]);
  r = await transition(db, GA, { requestId: rid(), taskId: 'task-0001', action: 'start' }, t += 60000);
  r = await transition(db, GA, { requestId: rid(), taskId: 'task-0001', action: 'submit' }, t += 60000);
  assert.deepEqual([r.state, r.reviewRound], ['in_review', 2], 'one counter: round 2 after one revision');
  r = await transition(db, CD, { requestId: rid(), taskId: 'task-0001', action: 'approve' }, t += 60000);
  assert.equal(r.state, 'approved', 'Approved is not Done (D-082)');
  r = await transition(db, PM, { requestId: rid(), taskId: 'task-0001', action: 'deliver' }, t += 60000);
  assert.equal(r.state, 'delivered');

  const ob = outbox(db, 'task-0001');
  assert.deepEqual(ob.map(o => o.seq), ob.map((o, i) => i + 1), 'seq per task without gaps (CC-4)');
  const life = ob.filter(o => o.kind === 'lifecycle').map(o => o.status);
  assert.deepEqual(life, ['In progress', 'Done'], 'Notion In progress once, Done only on delivery');
  assert.equal(ob.filter(o => o.kind === 'stage').pop().stage, 'Delivered');
  const revise = db.raw.prepare("SELECT payload_json FROM prod_events WHERE type = 'revise'").get();
  assert.equal(JSON.parse(revise.payload_json).feedbackInChat, true, 'no comment typed = feedback is in the chat');
});

test('same press twice returns the first answer and writes once (CC-2)', async () => {
  const db = setup();
  await assign(db, { requestId: rid(), taskId: 'task-0002', memberId: GA, actorId: PM }, T0);
  const req = rid();
  const a = await transition(db, GA, { requestId: req, taskId: 'task-0002', action: 'start' }, T0 + 1000);
  const b = await transition(db, GA, { requestId: req, taskId: 'task-0002', action: 'start' }, T0 + 2000);
  assert.equal(b.replay, true);
  assert.equal(a.version, b.version);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS c FROM prod_events WHERE type = 'start'").get().c, 1);
});

test('stale version is refused and nothing is written (CC-1, CC-3)', async () => {
  const db = setup();
  await assign(db, { requestId: rid(), taskId: 'task-0003', memberId: GA, actorId: PM }, T0);
  const r = await transition(db, GA, { requestId: rid(), taskId: 'task-0003', action: 'start', version: 1 }, T0 + 1000);
  const before = db.raw.prepare('SELECT COUNT(*) AS c FROM prod_events').get().c;
  await rejects(transition(db, GA, { requestId: rid(), taskId: 'task-0003', action: 'submit', version: r.version - 1 }, T0 + 2000), 'CONFLICT');
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS c FROM prod_events').get().c, before);
  assert.equal(outbox(db, 'task-0003').length, 4, 'assign notify + stage, start stage + lifecycle — nothing from the refused press');
});

test('moved to another graphic: old graphic is told, rounds stay with the task (13 §7.4b, T43)', async () => {
  const db = setup();
  await assign(db, { requestId: rid(), taskId: 'task-0004', memberId: GA, actorId: PM }, T0);
  await transition(db, GA, { requestId: rid(), taskId: 'task-0004', action: 'start' }, T0 + 1000);
  await transition(db, GA, { requestId: rid(), taskId: 'task-0004', action: 'submit' }, T0 + 2000);
  await transition(db, CD, { requestId: rid(), taskId: 'task-0004', action: 'revise' }, T0 + 3000);
  const moved = await assign(db, { requestId: rid(), taskId: 'task-0004', memberId: GB, actorId: PM, note: 'ไฟล์อยู่ในโฟลเดอร์งาน' }, T0 + 4000);
  assert.deepEqual([moved.state, moved.reviewRound], ['revision', 1]);
  await rejects(transition(db, GA, { requestId: rid(), taskId: 'task-0004', action: 'start' }, T0 + 5000), 'REASSIGNED');
  await transition(db, GB, { requestId: rid(), taskId: 'task-0004', action: 'start' }, T0 + 6000);
  const r = await transition(db, GB, { requestId: rid(), taskId: 'task-0004', action: 'submit' }, T0 + 7000);
  assert.equal(r.reviewRound, 2);
  assert.equal((await myWork(db, GA)).tasks.length, 0);
  assert.equal((await myWork(db, GB)).tasks.length, 1);
});

test('only reviewers decide; a second decision is "already decided"', async () => {
  const db = setup();
  await assign(db, { requestId: rid(), taskId: 'task-0005', memberId: GA, actorId: PM }, T0);
  await transition(db, GA, { requestId: rid(), taskId: 'task-0005', action: 'start' }, T0 + 1);
  await transition(db, GA, { requestId: rid(), taskId: 'task-0005', action: 'submit' }, T0 + 2);
  await assert.rejects(transition(db, GB, { requestId: rid(), taskId: 'task-0005', action: 'approve' }, T0 + 3),
    e => e.code === 'FORBIDDEN' && e.message === 'เฉพาะผู้ตรวจที่ได้รับสิทธิ์');
  await transition(db, CD, { requestId: rid(), taskId: 'task-0005', action: 'approve' }, T0 + 4); // e.g. LINE button
  await rejects(transition(db, CD, { requestId: rid(), taskId: 'task-0005', action: 'approve' }, T0 + 5), 'ALREADY_DECIDED'); // queue page
});

test('send to PM directly unless PM ticked "must review" (D-093)', async () => {
  const db = setup();
  await assign(db, { requestId: rid(), taskId: 'task-0006', memberId: GA, actorId: PM }, T0);
  await transition(db, GA, { requestId: rid(), taskId: 'task-0006', action: 'start' }, T0 + 1);
  const r = await transition(db, GA, { requestId: rid(), taskId: 'task-0006', action: 'submit', mode: 'direct' }, T0 + 2);
  assert.deepEqual([r.state, r.reviewRound], ['approved', 0]);
  assert.equal(JSON.parse(db.raw.prepare("SELECT payload_json FROM prod_events WHERE task_id = 'task-0006' AND type = 'submit'").get().payload_json).mode, 'self_approved');

  await assign(db, { requestId: rid(), taskId: 'task-0007', memberId: GA, actorId: PM, mustReview: true }, T0);
  await transition(db, GA, { requestId: rid(), taskId: 'task-0007', action: 'start' }, T0 + 1);
  await rejects(transition(db, GA, { requestId: rid(), taskId: 'task-0007', action: 'submit', mode: 'direct' }, T0 + 2), 'MUST_REVIEW');
});

test('waiting for info: reason required, PM closes it, task returns to where it was (13 §7.4a)', async () => {
  const db = setup();
  await assign(db, { requestId: rid(), taskId: 'task-0008', memberId: GA, actorId: PM }, T0);
  await transition(db, GA, { requestId: rid(), taskId: 'task-0008', action: 'start' }, T0 + 1);
  await rejects(transition(db, GA, { requestId: rid(), taskId: 'task-0008', action: 'wait_info' }, T0 + 2), 'VALIDATION');
  let r = await transition(db, GA, { requestId: rid(), taskId: 'task-0008', action: 'wait_info', reason: 'client_file' }, T0 + 3);
  assert.equal(r.state, 'blocked');
  assert.equal(outbox(db, 'task-0008').filter(o => o.kind === 'notify').pop().to, 'pm');
  await rejects(transition(db, GB, { requestId: rid(), taskId: 'task-0008', action: 'info_sent' }, T0 + 4), 'FORBIDDEN');
  r = await transition(db, PM, { requestId: rid(), taskId: 'task-0008', action: 'info_sent', note: 'ส่งไฟล์ในแชทแล้ว' }, T0 + 5);
  assert.equal(r.state, 'active');
  assert.ok(db.raw.prepare("SELECT closed_at FROM prod_blockers WHERE task_id = 'task-0008'").get().closed_at);
});

test('history: own task or reviewer/traffic only, 20 per page', async () => {
  const db = setup();
  await assign(db, { requestId: rid(), taskId: 'task-0009', memberId: GA, actorId: PM }, T0);
  for (let i = 0; i < 12; i++) {
    await transition(db, GA, { requestId: rid(), taskId: 'task-0009', action: 'start' }, T0 + i * 10 + 1);
    await transition(db, GA, { requestId: rid(), taskId: 'task-0009', action: 'requeue' }, T0 + i * 10 + 2);
  }
  const p1 = await history(db, GA, { taskId: 'task-0009' });
  assert.equal(p1.events.length, 20);
  const p2 = await history(db, CD, { taskId: 'task-0009', before: p1.more });
  assert.equal(p2.events.length, 5);
  assert.equal(p2.more, null);
  await rejects(history(db, GB, { taskId: 'task-0009' }), 'FORBIDDEN');
});

test('D-107 FE-3: every production / usage query uses a key or index (no table scan)', async () => {
  const db = setup();
  // Run every path once so the shim records each SQL text.
  await assign(db, { requestId: rid(), taskId: 'task-0010', memberId: GA, actorId: PM }, T0);
  await assign(db, { requestId: rid(), taskId: 'task-0010', memberId: GB, actorId: PM }, T0 + 1);
  for (const [who, action, extra] of [[GB, 'start'], [GB, 'wait_info', { reason: 'brief' }], [PM, 'info_sent'], [GB, 'submit'], [CD, 'revise'],
    [GB, 'start'], [GB, 'submit'], [CD, 'approve'], [PM, 'reopen'], [GB, 'start'], [GB, 'submit', { mode: 'direct' }], [PM, 'deliver']]) {
    await transition(db, who, Object.assign({ requestId: rid(), taskId: 'task-0010', action }, extra), T0 + 2);
  }
  await myWork(db, GB);
  await history(db, GB, { taskId: 'task-0010' });
  const m = meter(db);
  await brakeOn(m.db, T0);
  await flush(db, m.counts, T0);
  const bad = [];
  for (const sql of db.sqlLog) {
    if (!/prod_|usage_daily/.test(sql)) continue;
    const args = (sql.match(/\?/g) || []).map(() => null);
    const plan = db.raw.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(r => r.detail);
    plan.filter(d => /^SCAN (prod_|usage_daily)/.test(d)).forEach(d => bad.push(d + '  ←  ' + sql.replace(/\s+/g, ' ').slice(0, 120)));
  }
  assert.deepEqual(bad, [], 'full table scans found');
});

// ---------------------------------------------------------------- HTTP + usage (D-106)

async function world(prodHub) {
  const env = { DB: setup(), HUB_ORIGIN: 'https://hub.example', TASK_HUB_URL: 'https://taskhub.example/exec', VAPID_SUBJECT: 'https://hub.example/',
    VAPID_PRIVATE_JWK: await generateVapidJwk(), EDGE_NOTIFY_KEY: 'k'.repeat(64), SESSION_PEPPER: 'pepper', PROD_HUB: prodHub };
  const sessions = { ['a'.repeat(40)]: GA, ['c'.repeat(40)]: CD };
  const pushes = [];
  const clock = { now: T0 };
  const deps = { now: () => clock.now, sleep: async () => {}, fetch: async (url, init) => {
    if (url === env.TASK_HUB_URL) {
      const b = JSON.parse(init.body);
      const res = o => ({ json: async () => o });
      if (b.action === 'whoami') return res(sessions[b.session] ? { ok: true, data: { me: { memberId: sessions[b.session], tools: ['taskhub'] } } } : { ok: false, error: { code: 'UNAUTHENTICATED' } });
      if (b.action === 'notifyFeed') return res({ ok: true, data: { events: [], now: new Date(clock.now).toISOString() } });
    }
    pushes.push(url);
    return { status: 201 };
  } };
  const call = (path, body) => handleFetch(new Request('https://edge.example' + path, { method: 'POST', headers: { Origin: env.HUB_ORIGIN },
    body: JSON.stringify(body) }), env, deps).then(async r => ({ status: r.status, body: await r.json() }));
  return { env, deps, clock, pushes, call };
}

test('/prod routes exist only where PROD_HUB = "on" (production stays off until pilot)', async () => {
  const off = await world('off');
  assert.equal((await off.call('/prod/me', { session: 'a'.repeat(40) })).status, 404);
  const on = await world('on');
  await assign(on.env.DB, { requestId: rid(), taskId: 'task-0011', memberId: GA, actorId: PM }, T0);
  const me = await on.call('/prod/me', { session: 'a'.repeat(40) });
  assert.equal(me.status, 200);
  assert.deepEqual(me.body.data.tasks.map(x => x.taskId), ['task-0011']);
  const st = await on.call('/prod/transition', { session: 'a'.repeat(40), requestId: rid(), taskId: 'task-0011', action: 'start' });
  assert.equal(st.body.data.state, 'active');
  const dup = await on.call('/prod/transition', { session: 'c'.repeat(40), requestId: rid(), taskId: 'task-0011', action: 'approve' });
  assert.deepEqual([dup.status, dup.body.error.code], [409, 'BAD_STATE']);
});

test('usage: one upsert per request; 50% pushes the COO once; the brake stops writes but not reads', async () => {
  const w = await world('on');
  await assign(w.env.DB, { requestId: rid(), taskId: 'task-0012', memberId: GA, actorId: PM }, T0);
  await w.call('/prod/me', { session: 'a'.repeat(40) });
  await w.call('/prod/me', { session: 'a'.repeat(40) });
  const day = w.env.DB.raw.prepare('SELECT * FROM usage_daily').all();
  assert.equal(day.length, 1, 'one row per UTC day');
  assert.ok(day[0].rows_read > 0 && day[0].rows_written >= 2);

  // A device for the COO, then a day at 52% of the read quota.
  w.env.DB.raw.prepare("INSERT INTO devices (id, member_id, endpoint, p256dh, auth, created_at) VALUES ('d1', ?, 'https://web.push.apple.com/x', 'BAAA', 'AAAA', 0)").run(COO);
  w.env.DB.raw.prepare('UPDATE usage_daily SET rows_read = ?').run(Math.round(FREE.reads * 0.52));
  assert.equal(levelOf(w.env.DB.raw.prepare('SELECT * FROM usage_daily').get()), 50);
  // The fake push key is not a real P-256 point, so the send fails — what matters is one event, once.
  await runCron('*/2 * * * *', w.env, w.deps);
  await runCron('*/2 * * * *', w.env, w.deps);
  assert.equal(w.env.DB.raw.prepare("SELECT COUNT(*) AS c FROM events WHERE kind = 'usage'").get().c, 1, 'COO warned once per level per day');
  assert.equal(w.env.DB.raw.prepare('SELECT alerted FROM usage_daily').get().alerted, 50);

  w.env.DB.raw.prepare('UPDATE usage_daily SET rows_written = ?').run(BRAKE_WRITES);
  const st = await w.call('/prod/transition', { session: 'a'.repeat(40), requestId: rid(), taskId: 'task-0012', action: 'start' });
  assert.deepEqual([st.status, st.body.error.code], [503, 'WRITE_BRAKE']);
  assert.equal((await w.call('/prod/me', { session: 'a'.repeat(40) })).status, 200, 'reads still work');
  assert.deepEqual(await runCron('*/2 * * * *', w.env, w.deps), { skipped: 'write brake' });
  assert.equal(w.env.DB.raw.prepare("SELECT COUNT(*) AS c FROM events WHERE kind = 'usage'").get().c, 2, 'brake push sent');

  w.clock.now += 86400000; // next UTC day: brake off again
  assert.equal(await brakeOn(w.env.DB, w.clock.now), false);
});

test('FE-5: a quiet feed round writes nothing to job_runs', async () => {
  const w = await world('off');
  await runCron('*/2 * * * *', w.env, w.deps);
  assert.equal(w.env.DB.raw.prepare('SELECT COUNT(*) AS c FROM job_runs').get().c, 0);
  assert.ok(w.env.DB.raw.prepare('SELECT last_ok_at FROM feed_state').get().last_ok_at, 'still records that it ran');
});

test('PH-9: Production Hub only for people ticked on user-admin — enforced once access.production = on', async () => {
  const w = await world('on');
  const GA_S = 'a'.repeat(40);
  assert.equal((await w.call('/prod/me', { session: GA_S })).status, 200, 'switch off: works as before (Task Hub not re-pasted yet)');
  w.env.DB.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('access.production', 'on')").run();
  const no = await w.call('/prod/me', { session: GA_S });
  assert.deepEqual([no.status, no.body.error.code], [403, 'FORBIDDEN'], 'not ticked → refused');
  assert.equal((await w.call('/push/me', { session: GA_S })).status, 200, 'other routes unaffected');
  // ticked (Task Hub lists the tool) after the 5-minute session cache expires
  w.env.DB.raw.prepare('DELETE FROM auth_cache').run();
  const orig = w.deps.fetch;
  w.deps.fetch = async (url, init) => {
    if (url === w.env.TASK_HUB_URL && JSON.parse(init.body).action === 'whoami') return { json: async () => ({ ok: true, data: { me: { memberId: GA, tools: ['taskhub', 'production'] } } }) };
    return orig(url, init);
  };
  assert.equal((await w.call('/prod/me', { session: GA_S })).status, 200, 'ticked → allowed');
  assert.equal(w.env.DB.raw.prepare('SELECT prod FROM auth_cache').get().prod, 1, 'cached with the session');
});
