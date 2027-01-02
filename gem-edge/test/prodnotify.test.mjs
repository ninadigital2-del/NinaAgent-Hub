// Production Hub PH-7 tests (D-115): LINE card 1:1 to the reviewer, presses from LINE, undo,
// comment after "มีปรับแก้", forward to the old Review Queue, Web Push, 09:30 summary. Fake ids and data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { assign, transition } from '../src/production.js';
import { drainOutbox, notifyNow } from '../src/prodsync.js';
import { notifyRow, morningSummary, safeUri } from '../src/prodnotify.js';
import { handleFetch } from '../src/index.js';
import { myDay } from '../src/prodday.js';

const NOW = Date.parse('2026-12-28T06:00:00Z');          // Monday 13:00 Bangkok
const GA = 'member-graphic-a', PM = 'member-traffic', CD = 'member-reviewer', OTHER = 'member-other';
const CD_LINE = 'U' + 'a'.repeat(32), STRANGER = 'U' + 'b'.repeat(32);
const SECRET = 'rq-test-secret';
let n = 0, seq = 0;
const rid = () => 'req-' + (++n).toString().padStart(6, '0');

async function sign(body) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))));
}

function world(over = {}) {
  const db = makeD1();
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('role.reviewer', ?), ('role.traffic', ?), ('line.reviewer', ?)")
    .run(CD, PM, CD + '=' + CD_LINE + ',' + OTHER + '=' + STRANGER);       // OTHER is not a reviewer: ignored
  const sent = [], pushes = [];
  let now = NOW;
  const env = Object.assign({ DB: db, HUB_ORIGIN: 'https://example.github.io', SESSION_PEPPER: 'p', PROD_LINE: 'on',
    LINE_RQ_CHANNEL_SECRET: SECRET, LINE_RQ_CHANNEL_ACCESS_TOKEN: 'rq-token', LINE_RQ_FORWARD_URL: 'https://old.example/exec' }, over);
  const deps = { now: () => now, sleep: async () => {},
    fetch: async (url, init) => { sent.push({ url, body: init.body, headers: init.headers, redirect: init.redirect }); return { status: 200 }; } };
  const push = async (m, msg, key) => { pushes.push({ m, msg, key }); return 1; };
  const hooks = { notify: (row, p, taskId) => notifyRow(env, deps, row, p, taskId, push) };
  const post = async payload => {
    const raw = JSON.stringify(payload);
    return handleFetch(new Request('https://edge.example/line/webhook', { method: 'POST', headers: { 'X-Line-Signature': await sign(raw) }, body: raw }), env, deps);
  };
  const pb = (data, userId = CD_LINE) => ({ type: 'postback', webhookEventId: 'EVT' + (++seq).toString().padStart(6, '0'), replyToken: 'rt' + seq,
    source: { type: 'user', userId }, postback: { data } });
  const text = (t, userId = CD_LINE) => ({ type: 'message', webhookEventId: 'EVT' + (++seq).toString().padStart(6, '0'), replyToken: 'rt' + seq,
    source: { type: 'user', userId }, message: { type: 'text', id: 'm' + seq, text: t } });
  return { db, env, deps, sent, pushes, hooks, post, pb, text, at: t => { now = t; } };
}
async function submitted(w, taskId, at, title = 'โพสต์ด่วน ปีใหม่') {
  await assign(w.db, { requestId: rid(), taskId, memberId: GA, actorId: 'notion', quiet: true }, at - 3000);
  w.db.raw.prepare(`INSERT INTO prod_task_cache (task_id, member_id, assignee, status, due_date, brief_ok, job_number, title, brand, pm, edited_at, synced_at)
    VALUES (?, ?, 'กราฟิก ก', 'In progress', '2026-12-28', 1, ?, ?, 'BR', 'PM', 'e', 0)`).run(taskId, GA, 'JOB-' + taskId.slice(-3), title);
  await transition(w.db, GA, { requestId: rid(), taskId, action: 'start' }, at - 2000);
  await transition(w.db, GA, { requestId: rid(), taskId, action: 'submit', deliverableUrl: 'https://drive.example/' + taskId }, at);
}
const replies = w => w.sent.filter(s => /\/reply$/.test(s.url)).map(s => JSON.parse(s.body).messages[0]);
const lastReply = w => replies(w).pop();
const state = (w, id) => w.db.raw.prepare('SELECT state, review_round FROM prod_execution WHERE task_id = ?').get(id);

test('submit → one LINE card to the reviewer only, with the job and buttons; sent once; off when PROD_LINE is off', async () => {
  const w = world();
  await submitted(w, 'task-n01', NOW - 60000);
  const r = await drainOutbox(w.env, w.deps, w.hooks);
  const cards = w.sent.filter(s => /\/push$/.test(s.url));
  assert.equal(cards.length, 1, 'one reviewer with a LINE id (the non-reviewer is skipped)');
  const b = JSON.parse(cards[0].body);
  assert.equal(b.to, CD_LINE);
  assert.equal(cards[0].headers.Authorization, 'Bearer rq-token');
  const s = JSON.stringify(b.messages[0]);
  for (const x of ['งานรอตรวจ', 'JOB-n01', 'โพสต์ด่วน ปีใหม่', 'ด่วน', 'รอบที่ 1', 'กราฟิก ก', 'วันนี้', 'rq=approve&t=task-n01&r=1', 'rq=revise&t=task-n01&r=1', 'https://drive.example/task-n01'])
    assert.ok(s.includes(x), x);
  assert.ok(r.notified >= 1);
  await drainOutbox(w.env, w.deps, w.hooks);
  assert.equal(w.sent.filter(x => /\/push$/.test(x.url)).length, 1, 'no second card');

  const off = world({ PROD_LINE: 'off' });
  await submitted(off, 'task-n02', NOW - 60000);
  await drainOutbox(off.env, off.deps, off.hooks);
  assert.equal(off.sent.length, 0);
  assert.equal(off.db.raw.prepare("SELECT error FROM prod_outbox WHERE kind = 'notify'").get().error, 'line off');
});

test('LINE press: approve → reply with review time + undo; undo works; second press "already reviewed"; stranger refused', async () => {
  const w = world();
  await submitted(w, 'task-n11', NOW - 22 * 60000);
  assert.equal((await w.post({ destination: 'x', events: [w.pb('rq=approve&t=task-n11&r=1')] })).status, 200);
  assert.equal(state(w, 'task-n11').state, 'approved');
  let m = lastReply(w);
  assert.match(m.text, /อนุมัติแล้ว JOB-n11/);
  assert.match(m.text, /รีวิวใช้เวลา 22 นาที/);
  assert.equal(m.quickReply.items[0].action.data, 'rq=undo&t=task-n11');
  for (const it of m.quickReply.items) assert.ok([...it.action.label].length <= 20, 'LINE limit: quick reply label ≤ 20 characters');
  await w.post({ events: [w.pb('rq=revise&t=task-n11&r=1')] });
  assert.match(lastReply(w).text, /งานนี้ตรวจแล้ว \(อนุมัติ 13:00\) ไม่ได้บันทึกซ้ำ/);
  await w.post({ events: [w.pb('rq=undo&t=task-n11')] });
  assert.equal(state(w, 'task-n11').state, 'in_review');
  assert.match(lastReply(w).text, /ยกเลิกการอนุมัติ JOB-n11 แล้ว/);
  await w.post({ events: [w.pb('rq=approve&t=task-n11&r=1', STRANGER)] });
  assert.equal(lastReply(w).text, 'เฉพาะผู้ตรวจที่ได้รับสิทธิ์');
  assert.equal(state(w, 'task-n11').state, 'in_review', 'nothing recorded');
  const e = w.pb('rq=approve&t=task-n11&r=1');
  await w.post({ events: [e] }); await w.post({ events: [e] });                       // LINE redelivers
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) AS c FROM prod_events WHERE task_id = 'task-n11' AND type = 'approve'").get().c, 2, 'first approve + this one, not three');
});

test('LINE press: revise → comment typed within 30 min goes to the graphic (several messages, one job); old card of an earlier round is refused', async () => {
  const w = world();
  await submitted(w, 'task-n21', NOW - 60 * 60000);
  await w.post({ events: [w.pb('rq=revise&t=task-n21&r=1')] });
  assert.equal(state(w, 'task-n21').state, 'revision');
  assert.match(lastReply(w).text, /บันทึกปรับแก้แล้ว\nJOB-n21 · โพสต์ด่วน ปีใหม่ \(กราฟิก ก\) · รอบที่ 1/);
  assert.match(lastReply(w).text, /กดแล้วพิมพ์ทีละงาน/);
  assert.equal(lastReply(w).quickReply, undefined, 'no "in chat" shortcut: the graphic sees comments only in the system');
  assert.match(lastReply(w).text, /พิมพ์สิ่งที่ต้องแก้/);
  w.at(NOW + 3 * 60000);
  await w.post({ events: [w.text('โลโก้ใหญ่ไป ขยับลงอีกนิด')] });
  assert.match(lastReply(w).text, /แนบความเห็นแล้ว\nJOB-n21 · โพสต์ด่วน ปีใหม่ \(กราฟิก ก\)/, 'the reply names the job');
  const p = JSON.parse(w.db.raw.prepare("SELECT payload_json FROM prod_events WHERE task_id = 'task-n21' AND type = 'revise'").get().payload_json);
  assert.equal(p.note, 'โลโก้ใหญ่ไป ขยับลงอีกนิด');
  assert.equal(p.feedbackInChat, undefined);
  assert.ok(w.db.raw.prepare("SELECT 1 FROM prod_outbox WHERE task_id = 'task-n21' AND payload_json LIKE '%feedback%'").get(), 'push to the graphic queued');
  const mine = (await myDay(w.db, GA, NOW + 4 * 60000)).tasks.find(t => t.taskId === 'task-n21');
  assert.deepEqual([mine.fix.text, mine.fix.by, mine.fix.inChat], ['โลโก้ใหญ่ไป ขยับลงอีกนิด', 'cd', false], 'the graphic sees the comment on their own row');
  await w.post({ events: [w.text('สีพื้นหลังเข้มขึ้น')] });
  assert.equal(JSON.parse(w.db.raw.prepare("SELECT payload_json FROM prod_events WHERE task_id = 'task-n21' AND type = 'revise'").get().payload_json).note,
    'โลโก้ใหญ่ไป ขยับลงอีกนิด\nสีพื้นหลังเข้มขึ้น', 'a second message is added to the same job');
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) n FROM prod_outbox WHERE task_id = 'task-n21' AND payload_json LIKE '%feedback%'").get().n, 1, 'one push to the graphic, not one per message');

  // two cards: "มีปรับแก้" on another job moves the comment there
  await submitted(w, 'task-n22', NOW - 30 * 60000, 'แบนเนอร์');
  await w.post({ events: [w.pb('rq=revise&t=task-n22&r=1')] });
  await w.post({ events: [w.text('ตัวอักษรเล็กไป')] });
  assert.match(lastReply(w).text, /JOB-n22/);
  assert.equal(JSON.parse(w.db.raw.prepare("SELECT payload_json FROM prod_events WHERE task_id = 'task-n22' AND type = 'revise'").get().payload_json).note, 'ตัวอักษรเล็กไป');
  assert.equal(JSON.parse(w.db.raw.prepare("SELECT payload_json FROM prod_events WHERE task_id = 'task-n21' AND type = 'revise'").get().payload_json).note.includes('ตัวอักษร'), false);

  const fwdBefore = w.sent.filter(s => s.url === 'https://old.example/exec').length;
  w.at(NOW + 40 * 60000);
  await w.post({ events: [w.text('ข้อความทั่วไปหลังจากนั้น')] });
  assert.equal(w.sent.filter(s => s.url === 'https://old.example/exec').length, fwdBefore + 1, 'after 30 min: not a comment (forwarded)');

  await transition(w.db, GA, { requestId: rid(), taskId: 'task-n21', action: 'start' }, NOW + 41 * 60000).catch(() => {});
  await transition(w.db, GA, { requestId: rid(), taskId: 'task-n21', action: 'submit', deliverableUrl: 'https://drive.example/v2' }, NOW + 42 * 60000);
  await w.post({ events: [w.pb('rq=approve&t=task-n21&r=1')] });
  assert.match(lastReply(w).text, /มีรอบใหม่แล้ว \(รอบที่ 2\)/);
  assert.equal(state(w, 'task-n21').state, 'in_review');
});

test('old Review Queue events are forwarded untouched (same body and signature); ours are not', async () => {
  const w = world();
  const old = { type: 'postback', webhookEventId: 'OLD000001', replyToken: 'r', source: { type: 'user', userId: CD_LINE }, postback: { data: 'action=updateStatus&row=5&status=Done' } };
  const raw = JSON.stringify({ destination: 'x', events: [old] });
  await w.post({ destination: 'x', events: [old] });
  const f = w.sent.find(s => s.url === 'https://old.example/exec');
  assert.equal(f.body, raw);
  assert.equal(f.headers['X-Line-Signature'], await sign(raw));
  assert.equal(f.redirect, 'manual');
  await submitted(w, 'task-n31', NOW - 60000);
  const before = w.sent.filter(s => s.url === 'https://old.example/exec').length;
  await w.post({ events: [w.pb('rq=approve&t=task-n31&r=1'), w.text('!status 12', STRANGER)] });
  const fs = w.sent.filter(s => s.url === 'https://old.example/exec');
  assert.equal(fs.length, before + 1);
  assert.deepEqual(JSON.parse(fs.pop().body).events.map(e => e.message && e.message.text), ['!status 12'], 'only the event that is not ours');
});

test('Web Push: approve → graphic + PM; revise → graphic; quiet hours skip; 09:30 summary once a weekday', async () => {
  const w = world();
  await submitted(w, 'task-n41', NOW - 60000);
  await submitted(w, 'task-n42', NOW - 60000, 'แบนเนอร์');
  await transition(w.db, CD, { requestId: rid(), taskId: 'task-n41', action: 'approve' }, NOW);
  await transition(w.db, CD, { requestId: rid(), taskId: 'task-n42', action: 'revise', feedback: 'สีอ่อนลง' }, NOW);
  await drainOutbox(w.env, w.deps, w.hooks);
  const to = w.pushes.map(p => [p.m, p.msg.title]);
  assert.deepEqual(to.filter(x => /อนุมัติแล้ว/.test(x[1])).map(x => x[0]), [GA]);
  assert.deepEqual(to.filter(x => /พร้อมส่งลูกค้า/.test(x[1])).map(x => x[0]), [PM]);
  const rv = w.pushes.find(p => /CD ขอแก้/.test(p.msg.title));
  assert.equal(rv.m, GA); assert.equal(rv.msg.body, '"สีอ่อนลง"');
  assert.match(rv.msg.url, /production\.html$/);

  const q = world(); q.at(Date.parse('2026-12-28T14:00:00Z'));                     // 21:00 Bangkok
  await submitted(q, 'task-n43', Date.parse('2026-12-28T13:59:00Z'));
  await transition(q.db, CD, { requestId: rid(), taskId: 'task-n43', action: 'approve' }, Date.parse('2026-12-28T14:00:00Z'));
  await drainOutbox(q.env, q.deps, q.hooks);
  assert.equal(q.pushes.length, 0, 'no Web Push after 20:00 (LINE card to the CD still goes)');

  const s = world();
  await submitted(s, 'task-n51', NOW - 5 * 3600000);
  s.at(Date.parse('2026-12-28T02:20:00Z'));                                        // 09:20: too early
  assert.equal(await morningSummary(s.env, s.deps), null);
  s.at(Date.parse('2026-12-28T02:31:00Z'));
  assert.deepEqual(await morningSummary(s.env, s.deps), { sent: 1 });
  const card = JSON.stringify(JSON.parse(s.sent.filter(x => /\/push$/.test(x.url)).pop().body));
  assert.ok(card.includes('งานรอรีวิวเช้านี้') && card.includes('JOB-n51') && card.includes('view=review'));
  assert.equal(await morningSummary(s.env, s.deps), null, 'once a day');
  s.at(Date.parse('2027-01-02T02:31:00Z'));                                        // Saturday
  assert.equal(await morningSummary(s.env, s.deps), null);
});

test('D-107 FE-3: notify / LINE queries use a key or index (no table scan)', async () => {
  const w = world();
  await submitted(w, 'task-q01', NOW - 3600000);
  await submitted(w, 'task-q02', NOW - 3600000);
  w.db.sqlLog.length = 0;
  await drainOutbox(w.env, w.deps, w.hooks);
  await w.post({ events: [w.pb('rq=approve&t=task-q01&r=1')] });
  await w.post({ events: [w.pb('rq=revise&t=task-q02&r=1')] });
  await w.post({ events: [w.text('แก้สี')] });
  await drainOutbox(w.env, w.deps, w.hooks);
  w.at(Date.parse('2026-12-29T02:31:00Z'));
  await morningSummary(w.env, w.deps);
  const bad = [];
  for (const sql of w.db.sqlLog) {
    if (!/prod_|events/.test(sql)) continue;
    const args = (sql.match(/\?/g) || []).map(() => null);
    w.db.raw.prepare('EXPLAIN QUERY PLAN ' + sql).all(...args).map(r => r.detail)
      .filter(d => /^SCAN (prod_|events|line_events|e\b|c\b)/.test(d)).forEach(d => bad.push(d + '  ←  ' + sql.replace(/\s+/g, ' ').slice(0, 140)));
  }
  assert.deepEqual(bad, [], 'full table scans found');
});

test('file link on the card: only a real https address (a bad one would make LINE refuse the whole card)', () => {
  assert.equal(safeUri('https://ยย'), '');
  assert.equal(safeUri('https://drive'), '');
  assert.equal(safeUri('http://drive.example/x'), '');
  assert.equal(safeUri('javascript:alert(1)'), '');
  assert.equal(safeUri('https://drive.example/a b?x=ไทย'), 'https://drive.example/a%20b?x=%E0%B9%84%E0%B8%97%E0%B8%A2');
  assert.equal(safeUri('https://drive.example/' + 'a'.repeat(1000)), '');
});

test('card goes out right after submit (no 2-minute wait); the cron then sends nothing more', async () => {
  const w = world();
  await submitted(w, 'task-n31', NOW);
  assert.equal(await notifyNow(w.env, w.deps, 'task-n31', w.hooks), 1);
  assert.equal(w.sent.filter(s => /\/push$/.test(s.url)).length, 1, 'card sent at once');
  assert.equal(w.db.raw.prepare("SELECT COUNT(*) n FROM prod_outbox WHERE kind <> 'notify' AND done_at IS NULL").get().n > 0, true, 'Notion rows stay for the cron, in order');
  await drainOutbox(w.env, w.deps, w.hooks);
  assert.equal(w.sent.filter(s => /\/push$/.test(s.url)).length, 1, 'cron: no second card');
  assert.equal(w.db.raw.prepare("SELECT error FROM prod_outbox WHERE kind = 'notify'").get().error, 'line 1');
});

test('D-123: "พร้อมส่งลูกค้า" goes to the PM who owns the job and to those who see every project', async () => {
  const w = world();
  const A = 'member-pm-a', B = 'member-pm-b', NEW = 'member-pm-new';
  w.db.raw.prepare("UPDATE prod_config SET value = ? WHERE key = 'role.traffic'").run([PM, A, B].join(','));
  w.db.raw.prepare("INSERT INTO prod_config (key, value) VALUES (?, 'all'), (?, 'PM - เอ'), (?, 'PM - บี')").run('pm.scope.' + PM, 'pm.scope.' + A, 'pm.scope.' + B);
  const ready = async (taskId, pm) => {
    await submitted(w, taskId, NOW - 60000);
    w.db.raw.prepare('UPDATE prod_task_cache SET pm = ? WHERE task_id = ?').run(pm, taskId);
    await transition(w.db, CD, { requestId: rid(), taskId, action: 'approve' }, NOW - 1000);
    w.pushes.length = 0;
    await drainOutbox(w.env, w.deps, w.hooks);
    return w.pushes.filter(p => /พร้อมส่งลูกค้า/.test(p.msg.title)).map(p => p.m).sort();
  };
  assert.deepEqual(await ready('task-p01', 'PM - เอ'), [A, PM].sort());
  w.db.raw.prepare("UPDATE prod_config SET value = ? WHERE key = 'role.traffic'").run([A, B].join(','));
  assert.deepEqual(await ready('task-p02', ''), [A, B].sort(), 'nobody would hear about it → everyone');
  w.db.raw.prepare("UPDATE prod_config SET value = ? WHERE key = 'role.traffic'").run([A, B, NEW].join(','));
  assert.deepEqual(await ready('task-p03', 'PM - บี'), [B, NEW].sort(), 'scope not known yet: told too');
});
