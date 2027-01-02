// Production Hub PH-4 tests: "รอตรวจ" list (13 §11), undo approve within 5 min, "already
// reviewed" answer, PM hand-off (approved → delivered), query plans (D-107). Fake ids and data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { assign, transition, requireOwnJob, ProdError } from '../src/production.js';
import { myDay, cleanupList } from '../src/prodday.js';
import { reviewList, deliverMany } from '../src/prodreview.js';

const NOW = Date.parse('2026-12-28T06:00:00Z');          // Monday 13:00 Bangkok
const GA = 'member-graphic-a', GB = 'member-graphic-b', PM = 'member-traffic', CD = 'member-reviewer', CD2 = 'member-reviewer-2';
const BOSS = { memberId: PM, exec: true };            // sees every project (D-123)
let n = 0;
const rid = () => 'req-' + (++n).toString().padStart(6, '0');
const rejects = (p, code) => assert.rejects(p, e => { assert.ok(e instanceof ProdError, String(e)); assert.equal(e.code, code); return true; });

function setup() {
  const db = makeD1();
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('role.reviewer', ?), ('role.traffic', ?)").run(CD + ',' + CD2, PM);
  return db;
}
async function sent(db, taskId, memberId, at, over = {}) {
  await assign(db, { requestId: rid(), taskId, memberId, actorId: 'notion', quiet: true }, at - 3000);
  db.raw.prepare(`INSERT INTO prod_task_cache (task_id, member_id, assignee, status, due_date, brief_ok, job_number, title, brand, pm, edited_at, synced_at)
    VALUES (?, ?, ?, 'In progress', ?, 1, ?, ?, 'BR', 'PM ทดสอบ', 'e', 0)`).run(taskId, memberId, over.who || 'กราฟิก ก', over.due || '', 'JOB-' + taskId.slice(-3), over.title || 'งาน ' + taskId);
  await transition(db, memberId, { requestId: rid(), taskId, action: 'start' }, at - 2000);
  await transition(db, memberId, { requestId: rid(), taskId, action: 'submit', deliverableUrl: over.url === undefined ? 'https://drive.example/' + taskId : over.url, mode: over.mode }, at);
}

test('review list: waiting with file link and round, sent back with feedback, approved today; roles only', async () => {
  const db = setup();
  await sent(db, 'task-r01', GA, NOW - 5 * 3600000, { due: '2026-12-29', title: 'โพสต์ด่วน' });
  await sent(db, 'task-r02', GB, NOW - 30 * 60000, { url: 'javascript:alert(1)' });
  await sent(db, 'task-r03', GA, NOW - 2 * 3600000);
  await sent(db, 'task-r04', GB, NOW - 3 * 3600000);
  await sent(db, 'task-r05', GA, NOW - 3600000, { mode: 'direct' });       // self-approved: not in the CD list
  await transition(db, CD, { requestId: rid(), taskId: 'task-r03', action: 'revise', feedback: 'โลโก้เล็กไป' }, NOW - 60 * 60000);
  await transition(db, CD, { requestId: rid(), taskId: 'task-r04', action: 'approve' }, NOW - 20 * 60000);
  const l = await reviewList(db, CD, NOW);
  assert.deepEqual(l.waiting.map(t => t.taskId), ['task-r01', 'task-r02'], 'oldest first');
  const w1 = l.waiting[0];
  assert.deepEqual([w1.title, w1.due, w1.round, w1.fileUrl, w1.submittedAt, w1.assignee], ['โพสต์ด่วน', '2026-12-29', 1, 'https://drive.example/task-r01', NOW - 5 * 3600000, 'กราฟิก ก']);
  assert.equal(l.waiting[1].fileUrl, '', 'only https links are given to the page');
  assert.deepEqual(l.revision.map(t => [t.taskId, t.feedback, t.reviewedAt]), [['task-r03', 'โลโก้เล็กไป', NOW - 60 * 60000]]);
  assert.deepEqual(l.approvedToday.map(t => [t.taskId, t.reviewedAt, t.mine]), [['task-r04', NOW - 20 * 60000, true]]);
  assert.deepEqual([l.ageWarnMin, l.ageBadMin, l.undoMin], [120, 240, 5]);
  assert.equal((await reviewList(db, PM, NOW)).waiting.length, 2, 'traffic may look');
  await rejects(reviewList(db, GA, NOW), 'FORBIDDEN');
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('review.age', '60,180')").run();
  assert.deepEqual([(await reviewList(db, CD, NOW)).ageWarnMin, (await reviewList(db, CD, NOW)).ageBadMin], [60, 180]);
  assert.equal((await myDay(db, CD, NOW)).reviewWaiting, 2, 'count on the tab');
  assert.equal((await myDay(db, GA, NOW)).reviewWaiting, 0, 'graphics do not see the tab');
});

test('no bulk, no approve of a job sent back; second reviewer gets "already reviewed" with the time', async () => {
  const db = setup();
  await sent(db, 'task-r11', GA, NOW - 3600000);
  await transition(db, CD, { requestId: rid(), taskId: 'task-r11', action: 'approve' }, NOW - 60000);
  await assert.rejects(transition(db, CD2, { requestId: rid(), taskId: 'task-r11', action: 'revise', feedback: 'x' }, NOW),
    e => e.code === 'ALREADY_DECIDED' && /อนุมัติ 12:59/.test(e.message));
  await sent(db, 'task-r12', GA, NOW - 3600000);
  await transition(db, CD, { requestId: rid(), taskId: 'task-r12', action: 'revise' }, NOW - 30000);
  await rejects(transition(db, CD, { requestId: rid(), taskId: 'task-r12', action: 'approve' }, NOW), 'ALREADY_DECIDED');
  const l = await reviewList(db, CD, NOW);
  assert.equal(l.revision[0].feedback, '', 'feedback given in the chat');
});

test('undo approve: only mine, only the last event, within 5 minutes; back to waiting with the same round', async () => {
  const db = setup();
  await sent(db, 'task-r21', GA, NOW - 3600000);
  await transition(db, CD, { requestId: rid(), taskId: 'task-r21', action: 'approve' }, NOW - 2 * 60000);
  await rejects(transition(db, CD2, { requestId: rid(), taskId: 'task-r21', action: 'unapprove' }, NOW), 'UNDO_EXPIRED');
  await rejects(transition(db, GA, { requestId: rid(), taskId: 'task-r21', action: 'unapprove' }, NOW), 'FORBIDDEN');
  const u = await transition(db, CD, { requestId: rid(), taskId: 'task-r21', action: 'unapprove' }, NOW);
  assert.deepEqual([u.state, u.reviewRound], ['in_review', 1]);
  assert.deepEqual((await reviewList(db, CD, NOW)).waiting.map(t => t.taskId), ['task-r21']);
  assert.deepEqual((await reviewList(db, CD, NOW)).approvedToday, [], 'undone approve is not counted');
  await transition(db, CD, { requestId: rid(), taskId: 'task-r21', action: 'approve' }, NOW);
  await rejects(transition(db, CD, { requestId: rid(), taskId: 'task-r21', action: 'unapprove' }, NOW + 6 * 60000), 'UNDO_EXPIRED');
});

test('PM hand-off: approved and self-approved wait; deliver = Notion Done; client changes go back; graphic cannot', async () => {
  const db = setup();
  await sent(db, 'task-r31', GA, NOW - 3600000);
  await transition(db, CD, { requestId: rid(), taskId: 'task-r31', action: 'approve' }, NOW - 60000);
  await sent(db, 'task-r32', GB, NOW - 30000, { mode: 'direct' });
  await sent(db, 'task-r33', GB, NOW - 3600000);
  await transition(db, CD, { requestId: rid(), taskId: 'task-r33', action: 'approve' }, NOW - 50000);
  let l = await cleanupList(db, BOSS, NOW);
  assert.deepEqual(l.toDeliver.map(t => [t.taskId, t.self]).sort(), [['task-r31', false], ['task-r32', true], ['task-r33', false]]);
  assert.equal(l.toDeliver.find(t => t.taskId === 'task-r31').approvedAt, NOW - 60000);
  await assert.rejects(deliverMany(db, { memberId: GA }, { requestId: rid(), taskIds: ['task-r31'] }, NOW), e => e.code === 'FORBIDDEN');
  const press = { requestId: rid(), taskIds: ['task-r31', 'task-r32', 'task-zzz'] };
  assert.deepEqual(await deliverMany(db, BOSS, press, NOW), { ok: 2, skipped: 1 });
  assert.deepEqual(await deliverMany(db, BOSS, press, NOW), { ok: 2, skipped: 1 }, 'retry of the same press = same result, no new writes');
  const done = db.raw.prepare("SELECT COUNT(*) AS n FROM prod_outbox WHERE kind = 'lifecycle' AND payload_json LIKE '%Done%'").get().n;
  assert.equal(done, 2, 'one Notion Done per job');
  await transition(db, PM, { requestId: rid(), taskId: 'task-r33', action: 'reopen' }, NOW);
  l = await cleanupList(db, BOSS, NOW);
  assert.deepEqual(l.toDeliver, []);
  assert.equal(db.raw.prepare("SELECT state, client_round FROM prod_execution WHERE task_id = 'task-r33'").get().client_round, 1);
});

test('D-107 FE-3: review queries use a key or index (no table scan)', async () => {
  const db = setup();
  await sent(db, 'task-q01', GA, NOW - 3600000);
  await sent(db, 'task-q02', GA, NOW - 3600000);
  await transition(db, CD, { requestId: rid(), taskId: 'task-q02', action: 'approve' }, NOW - 60000);
  db.sqlLog.length = 0;
  await reviewList(db, CD, NOW);
  await myDay(db, CD, NOW);
  await cleanupList(db, BOSS, NOW);
  await transition(db, CD, { requestId: rid(), taskId: 'task-q02', action: 'unapprove' }, NOW);
  await deliverMany(db, BOSS, { requestId: rid(), taskIds: ['task-q01'] }, NOW);
  const bad = [];
  for (const sql of db.sqlLog) {
    if (!/prod_/.test(sql)) continue;
    const args = (sql.match(/\?/g) || []).map(() => null);
    db.raw.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(r => r.detail)
      .filter(d => /^SCAN (prod_|e\b|c\b|k\b|v\b|p\b)/.test(d)).forEach(d => bad.push(d + '  ←  ' + sql.replace(/\s+/g, ' ').slice(0, 140)));
  }
  assert.deepEqual(bad, [], 'full table scans found');
});

test('D-123: a PM sees and decides only jobs of their own projects; Traffic / COO all of them', async () => {
  const db = setup();
  const A = { memberId: 'member-pm-a', name: 'เอ' }, B = { memberId: 'member-pm-b', name: 'บี' }, NONAME = { memberId: 'member-pm-c', name: '' };
  const T = { memberId: 'member-backup', name: 'สำรอง' };
  db.raw.prepare("UPDATE prod_config SET value = ? WHERE key = 'role.traffic'").run([PM, A.memberId, B.memberId, NONAME.memberId, T.memberId].join(','));
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('role.traffic_all', ?)").run(T.memberId);
  const own = { 'task-o01': 'PM - เอ', 'task-o02': 'PM - บี', 'task-o03': 'PM - บี, PM - เอ', 'task-o04': 'PM - เอก', 'task-o05': '' };
  for (const id of Object.keys(own)) {
    await sent(db, id, GA, NOW - 3600000, { mode: 'direct' });
    db.raw.prepare('UPDATE prod_task_cache SET pm = ? WHERE task_id = ?').run(own[id], id);
  }
  const seen = async who => (await cleanupList(db, who, NOW)).toDeliver.map(t => t.taskId).sort();
  assert.deepEqual(await seen(A), ['task-o01', 'task-o03'], 'own + shared; not the PM whose name only starts the same');
  assert.deepEqual(await seen(B), ['task-o02', 'task-o03']);
  assert.deepEqual(await seen(NONAME), [], 'no nickname: nothing, not even the job without a PM');
  assert.equal((await seen(T)).length, 5);
  assert.equal((await seen(BOSS)).length, 5);
  assert.deepEqual((await cleanupList(db, A, NOW)).scope, { all: false, pm: 'PM - เอ' });
  // The press is checked too, not only the list.
  assert.deepEqual(await deliverMany(db, A, { requestId: rid(), taskIds: ['task-o01', 'task-o02'] }, NOW), { ok: 1, skipped: 1 });
  assert.equal(db.raw.prepare("SELECT state FROM prod_execution WHERE task_id = 'task-o02'").get().state, 'approved');
  await rejects(requireOwnJob(db, A, { taskId: 'task-o02', action: 'reopen' }), 'NOT_OWNER');
  await requireOwnJob(db, B, { taskId: 'task-o02', action: 'reopen' });
  await requireOwnJob(db, { memberId: GA, name: 'กราฟิก' }, { taskId: 'task-o02', action: 'info_sent' });   // the graphic's own job
  assert.deepEqual(await deliverMany(db, T, { requestId: rid(), taskIds: ['task-o02', 'task-o05'] }, NOW), { ok: 2, skipped: 0 }, 'stand-in while the PM is away');
  // Scope kept for push messages, written once.
  db.sqlLog.clear(); await cleanupList(db, A, NOW);
  assert.equal([...db.sqlLog].filter(s => /INSERT INTO prod_config/.test(s)).length, 0);
  assert.equal(db.raw.prepare("SELECT value FROM prod_config WHERE key = 'pm.scope.member-pm-a'").get().value, 'PM - เอ');
});
