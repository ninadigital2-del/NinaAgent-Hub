// Production Hub PH-7 — notifications (D-115, 13 §11 RQ2–RQ4, §12).
//
//   notifyRow       one prod_outbox 'notify' row:
//                     submit → in_review  LINE card 1:1 to each reviewer (Review Queue OA, prefix LINE_RQ_)
//                     everything else     Web Push to the assignee / PM (traffic) — no LINE quota
//   morningSummary  09:30 Bangkok Mon–Fri: one LINE card per reviewer with the jobs waiting (as the old Review Queue)
//   reviewCard / summaryCard   LINE Flex content (also used by the webhook replies in linereview.js)
//
// LINE quota (D-115): one push per submit per reviewer + one summary per weekday. Replies to a press are free.
// Reviewer LINE user ids live in D1 only: prod_config 'line.reviewer' = "memberId=Uxxxx,memberId=Uyyyy".
// LINE is sent only where PROD_LINE = "on" and the channel token is set; dedupe on events.event_key.

import { ROW_SQL, lastEvents, fileOf } from './prodreview.js';
import { bkkDay } from './prodday.js';
import { isQuiet } from './messages.js';

const LINE_PUSH = 'https://api.line.me/v2/bot/message/push';
const URGENT = /ด่วน|เร่ง/;
const TZ = 7 * 3600000;
const hm = t => new Date(t + TZ).toISOString().slice(11, 16);
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

export function lineOn(env) { return env.PROD_LINE === 'on' && !!env.LINE_RQ_CHANNEL_ACCESS_TOKEN; }
export function pageUrl(env, view) {
  return (env.PROD_PAGE_URL || ((env.HUB_ORIGIN || '') + '/NinaAgent-Hub/production.html')) + (view ? (/\?/.test(env.PROD_PAGE_URL || '') ? '&' : '?') + 'view=' + view : '');
}

async function config(db, keys) {
  const out = {};
  ((await db.prepare(`SELECT key, value FROM prod_config WHERE key IN (${keys.map(() => '?').join(', ')})`).bind(...keys).all()).results || [])
    .forEach(r => { out[r.key] = r.value; });
  return out;
}
const list = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);

// "memberId=Uxxx,..." → [{ memberId, userId }]
export async function reviewerLines(db) {
  const c = await config(db, ['line.reviewer', 'role.reviewer']);
  const reviewers = list(c['role.reviewer']);
  return list(c['line.reviewer']).map(p => { const i = p.indexOf('='); return { memberId: p.slice(0, i), userId: p.slice(i + 1) }; })
    .filter(x => /^U[0-9a-f]{32}$/.test(x.userId) && reviewers.indexOf(x.memberId) !== -1);
}

function dueText(due, now) {
  if (!due) return 'ไม่มีกำหนดส่ง';
  const d = String(due).slice(0, 10), today = bkkDay(now), tmr = bkkDay(now + 86400000);
  if (d < today) return 'เลยกำหนด';
  if (d === today) return 'วันนี้';
  if (d === tmr) return 'พรุ่งนี้';
  const x = new Date(d + 'T00:00:00Z');
  return DAYS[x.getUTCDay()] + ' ' + x.getUTCDate() + ' ' + MONTHS[x.getUTCMonth()];
}
const chip = (text, color, bg) => ({ type: 'box', layout: 'vertical', flex: 0, backgroundColor: bg, cornerRadius: '10px', paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px',
  contents: [{ type: 'text', text, size: 'xxs', color, weight: 'bold' }] });
const row = (k, v) => ({ type: 'box', layout: 'horizontal', paddingTop: '6px', paddingBottom: '6px', borderWidth: '1px', borderColor: '#f1f5f9',
  contents: [{ type: 'text', text: k, size: 'sm', color: '#64748b', flex: 2 }, { type: 'text', text: v || '-', size: 'sm', color: '#1e293b', align: 'end', flex: 5, wrap: true }] });
const btn = (label, color, data, display) => ({ type: 'button', style: 'primary', color, height: 'md',
  action: { type: 'postback', label, data, displayText: display || label } });

// LINE refuses the whole card for a bad link ("Invalid action URI"): keep only a real https address, encoded, ≤ 1000.
export function safeUri(x) {
  try {
    const u = new URL(String(x || ''));
    if (u.protocol !== 'https:' || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) || u.username || u.password) return '';
    return u.href.length <= 1000 ? u.href : '';
  } catch (e) { return ''; }
}

// t: { taskId, round, title, jobNumber, brand, assignee, due, submittedAt, fileUrl }
export function reviewCard(t, env, now) {
  const chips = [];
  if (URGENT.test(t.title)) chips.push(chip('ด่วน', '#b91c1c', '#fef2f2'));
  chips.push(chip('รอบที่ ' + t.round, '#b45309', '#fffbeb'));
  const footer = [];
  const file = safeUri(t.fileUrl);
  if (file) footer.push({ type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: 'เปิดไฟล์งาน', uri: file } });
  footer.push({ type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
    btn('มีปรับแก้', '#ef4444', 'rq=revise&t=' + t.taskId + '&r=' + t.round),
    btn('อนุมัติ', '#16a34a', 'rq=approve&t=' + t.taskId + '&r=' + t.round)] });
  return { type: 'flex', altText: 'งานรอตรวจ ' + (t.jobNumber || '') + ' ' + clip(t.title, 40), contents: { type: 'bubble',
    header: { type: 'box', layout: 'horizontal', backgroundColor: '#1e293b', paddingAll: '14px', contents: [
      { type: 'text', text: 'งานรอตรวจ', color: '#ffffff', weight: 'bold', size: 'lg', flex: 1 },
      { type: 'text', text: t.jobNumber || 'ไม่มีเลขงาน', color: '#ffffff', size: 'xs', align: 'end', gravity: 'center', flex: 1 }] },
    body: { type: 'box', layout: 'vertical', spacing: 'sm', contents: [
      { type: 'text', text: clip(t.title, 120) || 'ไม่มีชื่องาน', weight: 'bold', size: 'md', wrap: true },
      { type: 'box', layout: 'horizontal', spacing: 'sm', contents: chips },
      { type: 'box', layout: 'vertical', margin: 'md', contents: [row('คนทำงาน', t.assignee), row('แบรนด์', t.brand), row('กำหนดส่ง', dueText(t.due, now)),
        row('ส่งเมื่อ', t.submittedAt ? hm(t.submittedAt) : '-')] }] },
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', contents: footer } } };
}

export function summaryCard(items, env, now) {
  const d = new Date(now + TZ);
  const lines = items.slice(0, 8).map(t => {
    const mins = Math.max(0, Math.round((now - (t.submittedAt || now)) / 60000));
    const age = mins >= 60 ? 'รอ ' + Math.floor(mins / 60) + ' ชม.' : 'รอ ' + mins + ' นาที';
    return { type: 'box', layout: 'vertical', paddingTop: '7px', paddingBottom: '7px', borderWidth: '1px', borderColor: '#f1f5f9', contents: [
      { type: 'text', text: (t.jobNumber ? t.jobNumber + ' · ' : '') + clip(t.title, 60), size: 'sm', weight: 'bold', wrap: true, color: '#1e293b' },
      { type: 'text', size: 'xs', color: '#64748b', contents: [{ type: 'span', text: (t.assignee || '') + ' · รอบ ' + t.round + ' · ' },
        { type: 'span', text: age, color: mins >= 240 ? '#b91c1c' : '#64748b', weight: mins >= 240 ? 'bold' : 'regular' }] }] };
  });
  if (items.length > 8) lines.push({ type: 'text', text: '+ อีก ' + (items.length - 8) + ' งาน', size: 'xs', color: '#64748b', margin: 'sm' });
  return { type: 'flex', altText: 'งานรอรีวิวเช้านี้ ' + items.length + ' งาน', contents: { type: 'bubble',
    header: { type: 'box', layout: 'horizontal', backgroundColor: '#2563eb', paddingAll: '14px', contents: [
      { type: 'text', text: 'งานรอรีวิวเช้านี้', color: '#ffffff', weight: 'bold', size: 'lg', flex: 3 },
      { type: 'text', text: DAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()], color: '#ffffff', size: 'xs', align: 'end', gravity: 'center', flex: 2 }] },
    body: { type: 'box', layout: 'vertical', contents: [
      { type: 'box', layout: 'horizontal', paddingBottom: '8px', contents: [{ type: 'text', text: 'งานที่ต้องตรวจ', size: 'sm', color: '#64748b', gravity: 'bottom' },
        { type: 'text', text: items.length + ' งาน', size: 'xl', weight: 'bold', align: 'end' }] }].concat(lines) },
    footer: { type: 'box', layout: 'vertical', contents: [{ type: 'button', style: 'primary', color: '#2563eb',
      action: { type: 'uri', label: 'เปิดหน้ารอตรวจ', uri: pageUrl(env, 'review') } }] } } };
}

export async function linePush(env, deps, to, messages) {
  try {
    const r = await deps.fetch(LINE_PUSH, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.LINE_RQ_CHANNEL_ACCESS_TOKEN },
      body: JSON.stringify({ to, messages }) });
    let detail = '';
    if (r.status >= 300 && typeof r.text === 'function') {          // LINE says why (bad token, not a friend, bad Flex): keep it for the outbox row
      try { const j = JSON.parse(await r.text()); detail = String(j.message || '') + (j.details && j.details[0] ? ': ' + (j.details[0].property || '') + ' ' + (j.details[0].message || '') : ''); } catch (e) { /* ignore */ }
    }
    return { status: r.status, detail: detail.slice(0, 140) };
  } catch (e) { return { status: 0, detail: String(e && e.message || '').slice(0, 80) }; }
}

// Claims a send once (events table, same dedupe as Web Push); false = already sent.
async function claim(db, key, memberId, kind, taskId, now, body) {
  const r = await db.prepare("INSERT OR IGNORE INTO events (event_key, member_id, kind, task_id, body, status, created_at) VALUES (?, ?, ?, ?, ?, 'sent', ?)")
    .bind(key, memberId, kind, taskId || null, body || null, now).run();
  return !!(r.meta && r.meta.changes === 1);
}

export async function jobInfo(db, taskId) {
  const r = await db.prepare(`${ROW_SQL} WHERE e.task_id = ?`).bind(taskId).first();
  if (!r) return null;
  const ev = await lastEvents(db, [taskId], ['submit', 'revise']);
  const rv = ev[taskId + ':revise'];
  let note = '';
  try { note = rv ? (JSON.parse(rv.payload_json || '{}').note || '') : ''; } catch (e) { /* ignore */ }
  return { taskId, memberId: r.member_id, state: r.state, version: r.version, round: r.review_round, title: r.title || '', jobNumber: r.job_number || '',
    brand: r.brand || '', pm: r.pm || '', assignee: r.assignee || '', due: r.due_date || '', submittedAt: r.last_submitted_at, fileUrl: fileOf(ev[taskId + ':submit']), note };
}

function pushMessage(p, t, env) {
  const url = pageUrl(env);
  const m = {
    approve: { title: 'อนุมัติแล้ว · ' + (t.jobNumber || 'งานของคุณ'), body: clip(t.title, 80) + ' · ผ่านการตรวจแล้ว' },
    revise: { title: 'CD ขอแก้ · ' + (t.jobNumber || '') + ' รอบ ' + p.round, body: t.note ? '"' + clip(t.note, 100) + '"' : clip(t.title, 80) + ' · ดูความเห็นใน My Task' },
    info_sent: { title: 'ได้ข้อมูลแล้ว · ' + (t.jobNumber || ''), body: clip(t.title, 80) + ' · ทำต่อได้' },
    feedback: { title: 'CD เพิ่มความเห็น · ' + (t.jobNumber || ''), body: t.note ? '"' + clip(t.note, 100) + '"' : clip(t.title, 80) },
    reopen: { title: 'ลูกค้าขอแก้ · ' + (t.jobNumber || ''), body: clip(t.title, 80) },
    assign: { title: 'งานใหม่ · ' + (t.jobNumber || ''), body: clip(t.title, 80) + (t.due ? ' · ส่ง ' + String(t.due).slice(0, 10) : '') },
    reassign: { title: 'งานใหม่ · ' + (t.jobNumber || ''), body: clip(t.title, 80) },
    wait_info: { title: 'กราฟิกรอข้อมูล · ' + (t.jobNumber || ''), body: clip(t.title, 80) },
    submit: { title: 'พร้อมส่งลูกค้า · ' + (t.jobNumber || ''), body: clip(t.title, 80) + ' · กราฟิกส่งเอง ไม่ผ่าน CD' },
    override: { title: (p.by || 'PM') + ' แก้สถานะแทนคุณ · ' + (t.jobNumber || ''), body: ({ requeue: 'คืนเข้าคิว', wait_info: 'รอข้อมูล', submit: 'ส่งตรวจแล้ว', info_sent: 'ได้ข้อมูลแล้ว ทำต่อ' }[p.action] || 'เปลี่ยนสถานะ') + ' · "' + clip(p.reason || '', 90) + '"' }
  }[p.event];
  return m ? Object.assign(m, { url, tag: 'prod-' + t.taskId }) : null;
}
const pmReady = t => ({ title: 'พร้อมส่งลูกค้า · ' + (t.jobNumber || ''), body: clip(t.title, 80) + ' · ยืนยันส่งมอบในแท็บ "รอ PM ยืนยัน"' });

// D-123: who is told about a job waiting for its PM — the PM who owns it, and those who see every
// project. Someone whose scope is not known yet (never opened the tab) is told too, and a job nobody
// would hear about goes to everyone: better one message too many than a job left waiting.
async function pmsOf(db, owner) {
  const pms = list((await config(db, ['role.traffic']))['role.traffic']);
  if (!pms.length) return pms;
  const known = await config(db, pms.map(m => 'pm.scope.' + m));
  const owners = String(owner || '').split(',').map(s => s.trim()).filter(Boolean);
  const to = pms.filter(m => { const s = known['pm.scope.' + m]; return !s || s === 'all' || owners.indexOf(s) !== -1; });
  return to.length ? to : pms;
}

// push(memberId, msg, eventKey) → number of devices reached (index.js owns the Web Push sender).
export async function notifyRow(env, deps, row, p, taskId, push) {
  const db = env.DB, now = deps.now();
  const t = await jobInfo(db, taskId);
  if (!t) return 'no job';
  if (p.event === 'submit' && p.to === 'reviewers') {
    if (!lineOn(env)) return 'line off';
    if (t.state !== 'in_review' || t.round !== p.round) return 'stale';
    let n = 0;
    const bad = [];
    for (const r of await reviewerLines(db)) {
      if (!(await claim(db, 'rqline:' + row.id + ':' + r.memberId, r.memberId, 'rq_card', taskId, now))) continue;
      const res = await linePush(env, deps, r.userId, [reviewCard(t, env, now)]);
      if (res.status >= 200 && res.status < 300) n++; else { bad.push(res.status + (res.detail ? ' ' + res.detail : '')); console.error('line card ' + res.status + ' ' + res.detail); }
    }
    return 'line ' + n + (bad.length ? ' · failed ' + bad.join(' | ').slice(0, 160) : '');
  }
  if (!push) return 'push off';
  if (isQuiet(now)) return 'quiet';
  const pms = p.to === 'pm' || p.event === 'approve' ? await pmsOf(db, t.pm) : [];
  const sends = [];
  const msg = pushMessage(p, t, env);
  if (msg && p.to === 'assignee' && t.memberId) sends.push([t.memberId, msg]);
  if (msg && p.to === 'pm') pms.forEach(m => sends.push([m, msg]));
  if (p.event === 'approve') pms.forEach(m => sends.push([m, Object.assign(pmReady(t), { url: pageUrl(env, 'pm'), tag: 'prod-' + taskId })]));
  let n = 0;
  for (const [m, x] of sends) {
    const key = 'prod:' + row.id + ':' + m;
    if (!(await claim(db, key, m, 'prod', taskId, now, JSON.stringify(x)))) continue;  // body = the message, for a retry
    try { n += await push(m, x, key); } catch (e) { console.error('prod push: ' + (e && e.message)); }
  }
  return 'push ' + n;
}

// 09:30 Bangkok on weekdays: the jobs waiting, once a day to each reviewer with a LINE id. Nothing waiting = nothing sent.
export async function morningSummary(env, deps) {
  if (!lineOn(env)) return null;
  const now = deps.now(), b = new Date(now + TZ);
  if (b.getUTCDay() === 0 || b.getUTCDay() === 6 || b.getUTCHours() * 60 + b.getUTCMinutes() < 570 || b.getUTCHours() >= 12) return null;
  const day = bkkDay(now);
  const db = env.DB;
  const lines = await reviewerLines(db);
  if (!lines.length) return null;
  if (!(await claim(db, 'rqsum:' + day, 'system', 'rq_summary', null, now))) return null;
  const rows = (await db.prepare(`${ROW_SQL} WHERE e.state = 'in_review' ORDER BY e.last_submitted_at LIMIT 50`).all()).results || [];
  if (!rows.length) return { sent: 0 };
  const items = rows.map(r => ({ taskId: r.task_id, round: r.review_round, title: r.title || '', jobNumber: r.job_number || '', assignee: r.assignee || '', submittedAt: r.last_submitted_at }));
  let sent = 0;
  for (const r of lines) { const res = await linePush(env, deps, r.userId, [summaryCard(items, env, now)]); if (res.status >= 200 && res.status < 300) sent++; else console.error('line summary ' + res.status + ' ' + res.detail); }
  return { sent };
}
