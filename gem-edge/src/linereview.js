// gem-edge — webhook for the Review Queue LINE OA (PH-7, D-114). Prefix LINE_RQ_.
//
//   postback rq=approve|revise&t=<taskId>&r=<round>   a reviewer presses the card (prodnotify.reviewCard)
//   postback rq=undo&t=<taskId>                       quick reply: undo my approve (5 min, server-checked)
//   postback rq=inchat&t=<taskId>                     (retired: graphic sees comments only in the system) → asks to type it
//   text within 10 min of "มีปรับแก้"                  attached to that revise as the comment for the graphic
//   anything else                                     forwarded as is to the old Review Queue Apps Script
//                                                     (LINE_RQ_FORWARD_URL, a secret) while both run side by side
//
// Who may press: only the userIds in prod_config 'line.reviewer' whose member is in 'role.reviewer'; the
// transition engine checks the role again. Replies use the reply token (free, no quota).

import { transition, outboxStmt, ProdError } from './production.js';
import { reviewerLines, jobInfo } from './prodnotify.js';

const FB_MS = 30 * 60000;   // COO: graphic sees the comment only in the system, so the CD types it here
const REPLY = 'https://api.line.me/v2/bot/message/reply';

function took(from, to) {
  const m = Math.max(1, Math.round((to - from) / 60000));
  return m >= 60 ? Math.floor(m / 60) + ' ชม. ' + (m % 60) + ' นาที' : m + ' นาที';
}
const qr = items => ({ items: items.map(([label, data]) => ({ type: 'action', action: { type: 'postback', label, data, displayText: label } })) });

async function reply(env, deps, token, text, quick) {
  if (!token) return false;
  const msg = { type: 'text', text };
  if (quick) msg.quickReply = quick;
  try {
    const r = await deps.fetch(REPLY, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.LINE_RQ_CHANNEL_ACCESS_TOKEN },
      body: JSON.stringify({ replyToken: token, messages: [msg] }) });
    if (r.status >= 200 && r.status < 300) return true;
    let why = '';
    try { why = typeof r.text === 'function' ? (await r.text()).slice(0, 160) : ''; } catch (e) { /* ignore */ }
    console.error('rq reply ' + r.status + ' ' + why);
    lastFail = r.status + ' ' + why;
    return false;
  } catch (e) { lastFail = 'fetch ' + String(e && e.message).slice(0, 80); return false; }
}
let lastFail = '';

function parseData(s) {
  const o = {};
  String(s || '').split('&').forEach(kv => {
    const i = kv.indexOf('=');
    if (i > 0) { try { o[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); } catch (e) { /* ignore */ } }
  });
  return o;
}
const name = t => t.jobNumber || t.title.slice(0, 30) || 'งานนี้';
// Job code + name + who: the code is exact, the name is what the CD recognises.
const label = t => [t.jobNumber, (t.title || '').slice(0, 40)].filter(Boolean).join(' · ') + (t.assignee ? ' (' + t.assignee + ')' : '') || 'งานนี้';

async function press(env, deps, ev, who, d) {
  const db = env.DB, now = deps.now(), id = String(ev.webhookEventId);
  const t = await jobInfo(db, d.t);
  if (!t) return reply(env, deps, ev.replyToken, 'ไม่พบงานนี้ในระบบ');
  const run = (action, version) => transition(db, who.memberId, { requestId: 'line-' + action.slice(0, 3) + '-' + id, taskId: t.taskId, action, version }, now);
  try {
    if (d.rq === 'approve' || d.rq === 'revise') {
      if (t.state === 'in_review' && String(t.round) !== String(d.r)) return reply(env, deps, ev.replyToken, 'มีรอบใหม่แล้ว (รอบที่ ' + t.round + ') ดูการ์ดล่าสุด');
      await run(d.rq, t.version);
      if (d.rq === 'approve') {
        return reply(env, deps, ev.replyToken, '✓ อนุมัติแล้ว ' + name(t) + '\n' + (t.submittedAt ? 'รีวิวใช้เวลา ' + took(t.submittedAt, now) + ' · ' : '') + 'แจ้งกราฟิกและ PM แล้ว\n(กด "ยกเลิกอนุมัติ" ได้ภายใน 5 นาที)',
          qr([['ยกเลิกอนุมัติ', 'rq=undo&t=' + t.taskId]]));
      }
      await db.prepare("INSERT OR REPLACE INTO events (event_key, member_id, kind, task_id, body, status, created_at) VALUES (?, ?, 'rq_fb', ?, ?, 'open', ?)")
        .bind('rqfb:' + who.memberId, who.memberId, t.taskId, 'line-rev-' + id, now).run();
      return reply(env, deps, ev.replyToken, 'บันทึกปรับแก้แล้ว\n' + label(t) + ' · รอบที่ ' + t.round +
        '\n\n✏️ พิมพ์สิ่งที่ต้องแก้ส่งมาได้เลย\n• ข้อความถัดไปจะแนบเข้างานนี้ (พิมพ์หลายข้อความได้ ภายใน 30 นาที)' +
        '\n• ขอแก้หลายงาน: กดแล้วพิมพ์ทีละงาน ถ้ากดงานอื่นก่อนพิมพ์ ความเห็นจะไปที่งานที่กดล่าสุด' +
        '\n• กราฟิกเห็นความเห็นในระบบเท่านั้น');
    }
    if (d.rq === 'undo') {
      await run('unapprove');
      return reply(env, deps, ev.replyToken, 'ยกเลิกการอนุมัติ ' + name(t) + ' แล้ว · งานกลับไปรอตรวจ');
    }
    if (d.rq === 'inchat') {
      return reply(env, deps, ev.replyToken, 'กราฟิกเห็นความเห็นในระบบเท่านั้น · พิมพ์สิ่งที่ต้องแก้ส่งมาในแชทนี้ได้เลย');   // button on replies sent before 2026-12-24
    }
    return reply(env, deps, ev.replyToken, 'ไม่รู้จักคำสั่งนี้');
  } catch (e) {
    if (e instanceof ProdError) {
      return reply(env, deps, ev.replyToken, e.code === 'CONFLICT' ? 'งานนี้มีการเปลี่ยนแปลง ลองเปิดในหน้ารอตรวจ'
        : e.message + (e.code === 'ALREADY_DECIDED' ? ' ไม่ได้บันทึกซ้ำ' : ''));
    }
    throw e;
  }
}

// A reviewer's text right after "มีปรับแก้": the comment for the graphic. Returns false when it is not one.
async function feedback(env, deps, ev, who) {
  const db = env.DB, now = deps.now();
  const w = await db.prepare("SELECT task_id, body, created_at FROM events WHERE event_key = ? AND status = 'open'").bind('rqfb:' + who.memberId).first();
  if (!w || now - w.created_at > FB_MS) return false;
  const note = String(ev.message.text || '').trim().slice(0, 1000);
  if (!note) return false;
  // The window stays open (30 min) so a comment sent as several messages all lands on the same job; it
  // moves only when the CD presses "มีปรับแก้" on another card. The reply names the job every time.
  const rv = await db.prepare('SELECT id, payload_json FROM prod_events WHERE request_id = ?').bind(w.body).first();
  const t = await jobInfo(db, w.task_id);
  if (!rv || !t || t.state !== 'revision') {
    await db.prepare("UPDATE events SET status = 'closed' WHERE event_key = ?").bind('rqfb:' + who.memberId).run();
    await reply(env, deps, ev.replyToken, 'งานนี้เปลี่ยนสถานะแล้ว ไม่ได้แนบความเห็น'); return true;
  }
  let had = '';
  try { had = String(JSON.parse(rv.payload_json || '{}').note || ''); } catch (e) { /* ignore */ }
  const all = (had ? had + '\n' + note : note).slice(0, 1000);
  const stmts = [db.prepare("UPDATE prod_events SET payload_json = json_set(json_remove(COALESCE(payload_json, '{}'), '$.feedbackInChat'), '$.note', ?) WHERE id = ?").bind(all, rv.id)];
  if (!had) stmts.push(outboxStmt(db, 'fb-' + ev.webhookEventId, 'notify', t.taskId, t.version, { event: 'feedback', to: 'assignee' }, now));   // one push, not one per message
  await db.batch(stmts);
  await reply(env, deps, ev.replyToken, '✓ แนบความเห็นแล้ว\n' + label(t) +
    (had ? '' : '\nพิมพ์เพิ่มได้อีก จะต่อท้ายงานเดียวกัน'));
  return true;
}

async function forward(env, deps, body, raw, sig, evs, all) {
  if (!env.LINE_RQ_FORWARD_URL || !evs.length) return 0;
  const payload = all ? raw : JSON.stringify({ destination: body.destination, events: evs });
  try {
    const r = await deps.fetch(env.LINE_RQ_FORWARD_URL, { method: 'POST', redirect: 'manual',
      headers: Object.assign({ 'Content-Type': 'application/json' }, all ? { 'X-Line-Signature': sig } : {}), body: payload });
    return r.status;
  } catch (e) { console.error('rq forward: ' + (e && e.message)); return 0; }
}

// events: already signature-checked by line.js. Returns the forward status (0 = nothing forwarded).
export async function handleReviewEvents(env, deps, body, raw, sig, events) {
  const lines = await reviewerLines(env.DB);
  const pass = [];
  for (const ev of events) {
    const src = ev && ev.source, uid = src && src.userId;
    const who = uid ? lines.find(l => l.userId === uid) : null;
    const d = ev && ev.type === 'postback' ? parseData(ev.postback && ev.postback.data) : {};
    const mine = !!d.rq || !!(who && ev.type === 'message' && ev.message && ev.message.type === 'text');
    if (!mine || !ev.webhookEventId) { pass.push(ev); continue; }
    const ins = await env.DB.prepare("INSERT OR IGNORE INTO line_events (event_id, user_hash, kind, status, created_at) VALUES (?, 'rq', ?, 'received', ?)")
      .bind(String(ev.webhookEventId), d.rq ? 'rq_' + String(d.rq).slice(0, 10) : 'rq_text', deps.now()).run();
    if (!ins.meta || ins.meta.changes !== 1) continue;                // LINE redelivered
    if (d.rq) {
      lastFail = '';
      if (!who) await reply(env, deps, ev.replyToken, 'เฉพาะผู้ตรวจที่ได้รับสิทธิ์');
      else await press(env, deps, ev, who, d);
      await env.DB.prepare('UPDATE line_events SET status = ? WHERE event_id = ?')      // why a reply did not arrive, if it did not
        .bind(lastFail ? ('reply_failed ' + lastFail).slice(0, 200) : 'done', String(ev.webhookEventId)).run();
      continue;
    }
    if (!(await feedback(env, deps, ev, who))) pass.push(ev);         // ordinary chat / !status → old system
  }
  return forward(env, deps, body, raw, sig, pass, pass.length === events.length);
}
