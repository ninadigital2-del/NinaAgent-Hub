// Production Hub PH-3 tests: "my day" read, start / skip / close, auto close, D-108
// old-job clean-up (graphic answers, PM decides), query plans (D-107). Fake ids and data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { assign, transition, ProdError } from '../src/production.js';
import { myDay, dayAction, autoCloseDays, cleanupSubmit, cleanupList, cleanupDecide, bkkDay } from '../src/prodday.js';

const NOW = Date.parse('2026-12-28T03:00:00Z');          // Monday 10:00 Bangkok
const BEFORE = Date.parse('2026-12-20T03:00:00Z');       // assigned before go-live
const GA = 'member-graphic-a', GB = 'member-graphic-b', PM = 'member-traffic', CD = 'member-reviewer';
let n = 0;
const rid = () => 'req-' + (++n).toString().padStart(6, '0');
const rejects = (p, code) => assert.rejects(p, e => { assert.ok(e instanceof ProdError, String(e)); assert.equal(e.code, code); return true; });

function setup(cleanupDay = '2026-12-28') {
  const db = makeD1();
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('role.reviewer', ?), ('role.traffic', ?)").run(CD, PM);
  if (cleanupDay) db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('cleanup.day', ?)").run(cleanupDay);
  return db;
}
function cache(db, taskId, memberId, over = {}) {
  const r = Object.assign({ due: '', title: 'งานทดสอบ ' + taskId, job: 'JOB-' + taskId.slice(-3), brand: 'BR', brief: 1 }, over);
  db.raw.prepare(`INSERT INTO prod_task_cache (task_id, member_id, assignee, status, due_date, brief_ok, job_number, title, brand, pm, edited_at, synced_at)
    VALUES (?, ?, 'ทดสอบ', 'Not started', ?, ?, ?, ?, ?, 'PM ทดสอบ', 'e', 0)`).run(taskId, memberId, r.due, r.brief, r.job, r.title, r.brand);
}
async function job(db, taskId, memberId, at, over) {
  await assign(db, { requestId: rid(), taskId, memberId, actorId: 'notion', quiet: true }, at);
  cache(db, taskId, memberId, over);
}
const outbox = (db, task) => db.raw.prepare('SELECT kind, payload_json FROM prod_outbox WHERE task_id = ? ORDER BY seq').all(task)
  .map(r => Object.assign({ kind: r.kind }, JSON.parse(r.payload_json)));

test('my day: jobs with Notion details, waits, rounds, sent today; only my open jobs', async () => {
  const db = setup(null);
  await job(db, 'task-a01', GA, NOW - 60000, { due: '2026-12-29', title: 'โพสต์ปีใหม่' });
  await job(db, 'task-a02', GA, NOW - 60000, { due: '2026-12-30' });
  await job(db, 'task-b01', GB, NOW - 60000);
  await transition(db, GA, { requestId: rid(), taskId: 'task-a01', action: 'start' }, NOW - 50000);
  await transition(db, GA, { requestId: rid(), taskId: 'task-a01', action: 'submit', deliverableUrl: 'https://drive.example/x' }, NOW - 40000);
  await transition(db, GA, { requestId: rid(), taskId: 'task-a02', action: 'wait_info', reason: 'client_file', note: 'ขอโลโก้' }, NOW - 30000);
  const d = await myDay(db, GA, NOW);
  assert.equal(d.day, '2026-12-28');
  assert.deepEqual(d.rounds, ['11:00', '14:00', '16:00'], 'default review rounds');
  assert.equal(d.sentToday, 1);
  assert.deepEqual(d.tasks.map(t => t.taskId).sort(), ['task-a01', 'task-a02']);
  const a1 = d.tasks.find(t => t.taskId === 'task-a01');
  assert.deepEqual([a1.state, a1.title, a1.due, a1.reviewRound, a1.briefOk], ['in_review', 'โพสต์ปีใหม่', '2026-12-29', 1, true]);
  const a2 = d.tasks.find(t => t.taskId === 'task-a02');
  assert.deepEqual([a2.state, a2.wait.reason, a2.wait.note], ['blocked', 'client_file', 'ขอโลโก้']);
  assert.equal(d.today, null);
  assert.deepEqual(d.cleanup, [], 'no clean-up without cleanup.day');
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('review.rounds', '10:30, 15:00 ,bad')").run();
  assert.deepEqual((await myDay(db, GA, NOW)).rounds, ['10:30', '15:00']);
});

test('start / skip / close the day; an unclosed day is closed automatically after midnight', async () => {
  const db = setup(null);
  await job(db, 'task-a03', GA, NOW);
  let d = await dayAction(db, GA, { action: 'skip' }, NOW);
  assert.ok(d.today.skippedAt && !d.today.startedAt);
  d = await dayAction(db, GA, { action: 'start', plan: ['task-a03', 'bad id!'] }, NOW + 1000);
  assert.deepEqual([d.today.startedAt, d.today.plan], [NOW + 1000, ['task-a03']]);
  d = await dayAction(db, GA, { action: 'start', plan: [] }, NOW + 2000);
  assert.equal(d.today.startedAt, NOW + 1000, 'first start time is kept');
  await dayAction(db, GB, { action: 'start', plan: [] }, NOW);
  d = await dayAction(db, GA, { action: 'close' }, NOW + 3000);
  assert.deepEqual([d.today.closedAt, d.today.closeMode], [NOW + 3000, 'manual']);
  await rejects(dayAction(db, GA, { action: 'nap' }, NOW), 'VALIDATION');

  assert.equal(await autoCloseDays(db, NOW + 3600000), 0, 'same day: nothing to close');
  const tomorrow = NOW + 24 * 3600000;
  assert.equal(await autoCloseDays(db, tomorrow), 1, 'only GB left the day open');
  const b = await myDay(db, GB, tomorrow);
  assert.equal(b.yesterdayAutoClosed, true);
  assert.equal((await myDay(db, GA, tomorrow)).yesterdayAutoClosed, false);
  assert.equal(await autoCloseDays(db, tomorrow + 120000), 0, 'second sweep writes nothing');
});

test('D-108 old jobs: overdue or no date before go-live; in review and new jobs are not old', async () => {
  const db = setup();
  await job(db, 'task-o01', GA, BEFORE, { due: '2026-12-20' });          // overdue
  await job(db, 'task-o02', GA, BEFORE, { due: '' });                    // no date, old
  await job(db, 'task-o03', GA, NOW, { due: '' });                       // no date, new
  await job(db, 'task-o04', GA, BEFORE, { due: '2027-01-05' });          // not due yet
  await job(db, 'task-o05', GA, BEFORE, { due: '2026-12-01' });          // overdue but in review
  await transition(db, GA, { requestId: rid(), taskId: 'task-o05', action: 'start' }, BEFORE);
  await transition(db, GA, { requestId: rid(), taskId: 'task-o05', action: 'submit' }, BEFORE);
  await job(db, 'task-o06', GB, BEFORE, { due: '2026-12-10' });          // someone else's
  const d = await myDay(db, GA, NOW);
  assert.deepEqual(d.cleanup.map(t => t.taskId).sort(), ['task-o01', 'task-o02']);
});

test('D-108 graphic answers: done waits for PM, doing starts the job, not mine waits; others skipped', async () => {
  const db = setup();
  for (const id of ['task-c01', 'task-c02', 'task-c03']) await job(db, id, GA, BEFORE, { due: '2026-12-15' });
  await job(db, 'task-c04', GB, BEFORE, { due: '2026-12-15' });
  await rejects(cleanupSubmit(db, GA, { items: [{ taskId: 'task-c01', choice: 'maybe' }] }, NOW), 'VALIDATION');
  await rejects(cleanupSubmit(db, GA, { items: [{ taskId: 'task-c02', choice: 'doing', due: '29/12' }] }, NOW), 'VALIDATION');
  const r = await cleanupSubmit(db, GA, { items: [
    { taskId: 'task-c01', choice: 'done' },
    { taskId: 'task-c02', choice: 'doing', due: '2026-12-31' },
    { taskId: 'task-c03', choice: 'not_mine', note: 'งานนี้ยกเลิกไปแล้ว' },
    { taskId: 'task-c04', choice: 'done' }] }, NOW);
  assert.deepEqual(r, { done: 1, doing: 1, not_mine: 1, skipped: 1 });
  const d = await myDay(db, GA, NOW);
  assert.deepEqual(d.cleanup, [], 'answered jobs do not come back');
  assert.equal(d.tasks.find(t => t.taskId === 'task-c02').state, 'active', '"ยังทำอยู่" = in hand now');
  assert.equal(d.tasks.find(t => t.taskId === 'task-c01').pendingPm, true);
  assert.deepEqual(outbox(db, 'task-c02').filter(o => o.kind === 'lifecycle').map(o => o.status), ['In progress']);
  const again = await cleanupSubmit(db, GA, { items: [{ taskId: 'task-c01', choice: 'doing' }] }, NOW + 1000);
  assert.equal(again.skipped, 1, 'an answer is given once');
});

test('D-108 PM decides: deliver = Notion Done, proposed date = Due Date, others recorded once', async () => {
  const db = setup();
  for (const id of ['task-d01', 'task-d02', 'task-d03', 'task-d04']) await job(db, id, GA, BEFORE, { due: '2026-12-15' });
  await cleanupSubmit(db, GA, { items: [
    { taskId: 'task-d01', choice: 'done' }, { taskId: 'task-d02', choice: 'doing', due: '2027-01-04' },
    { taskId: 'task-d03', choice: 'not_mine' }] }, NOW);
  await rejects(cleanupList(db, GA), 'FORBIDDEN');
  await rejects(cleanupDecide(db, GA, { taskIds: ['task-d01'], decision: 'deliver' }, NOW), 'FORBIDDEN');
  let list = await cleanupList(db, PM);
  assert.deepEqual(list.items.map(i => [i.taskId, i.choice]), [['task-d01', 'done'], ['task-d02', 'doing'], ['task-d03', 'not_mine']]);
  assert.equal(list.items[1].proposedDue, '2027-01-04');
  assert.equal(list.waiting, 1, 'task-d04 still waits for the graphic');

  assert.deepEqual(await cleanupDecide(db, PM, { taskIds: ['task-d01'], decision: 'deliver' }, NOW + 1000), { ok: 1, skipped: 0 });
  const ob1 = outbox(db, 'task-d01');
  assert.deepEqual(ob1.filter(o => o.kind === 'lifecycle').map(o => o.status), ['Done'], 'D-082: Done only after the PM confirms');
  assert.equal(ob1.filter(o => o.kind === 'stage').pop().stage, 'Delivered');
  assert.equal(db.raw.prepare('SELECT state FROM prod_execution WHERE task_id = ?').get('task-d01').state, 'delivered');

  await cleanupDecide(db, PM, { taskIds: ['task-d02'], decision: 'use_due' }, NOW + 2000);
  assert.deepEqual(outbox(db, 'task-d02').filter(o => o.kind === 'due').map(o => o.due), ['2027-01-04']);
  assert.equal(db.raw.prepare('SELECT due_date FROM prod_task_cache WHERE task_id = ?').get('task-d02').due_date, '2027-01-04');

  await cleanupDecide(db, PM, { taskIds: ['task-d03'], decision: 'handled' }, NOW + 3000);
  const twice = await cleanupDecide(db, PM, { taskIds: ['task-d01', 'task-d02', 'task-d03'], decision: 'deliver' }, NOW + 4000);
  assert.deepEqual(twice, { ok: 0, skipped: 3 }, 'a decision is made once');
  list = await cleanupList(db, PM);
  assert.deepEqual(list.items, []);
  assert.equal(outbox(db, 'task-d03').filter(o => o.kind === 'lifecycle').length, 0, 'not mine: nothing written to Notion');
});

test('D-107 FE-3: day and clean-up queries use a key or index (no table scan)', async () => {
  const db = setup();
  await job(db, 'task-q01', GA, BEFORE, { due: '2026-12-15' });
  await job(db, 'task-q02', GA, BEFORE, { due: '2026-12-15' });
  await transition(db, GA, { requestId: rid(), taskId: 'task-q02', action: 'wait_info', reason: 'brief' }, NOW);
  await myDay(db, GA, NOW);
  await dayAction(db, GA, { action: 'start', plan: ['task-q01'] }, NOW);
  await dayAction(db, GA, { action: 'skip' }, NOW);
  await dayAction(db, GA, { action: 'close' }, NOW);
  await autoCloseDays(db, NOW + 86400000);
  await cleanupSubmit(db, GA, { items: [{ taskId: 'task-q01', choice: 'doing', due: '2027-01-04' }] }, NOW);
  await cleanupList(db, PM);
  await cleanupDecide(db, PM, { taskIds: ['task-q01'], decision: 'use_due' }, NOW);
  const bad = [];
  for (const sql of db.sqlLog) {
    if (!/prod_/.test(sql)) continue;
    const args = (sql.match(/\?/g) || []).map(() => null);
    db.raw.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(r => r.detail)
      .filter(d => /^SCAN (prod_|e\b|c\b|k\b|v\b)/.test(d)).forEach(d => bad.push(d + '  ←  ' + sql.replace(/\s+/g, ' ').slice(0, 140)));
  }
  assert.deepEqual(bad, [], 'full table scans found');
  assert.equal(bkkDay(Date.parse('2026-12-28T17:30:00Z')), '2026-12-29', 'Bangkok day turns at 17:00 UTC');
});
