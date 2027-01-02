// Production Hub PH-4 — "รอตรวจ" (13 §11 · replaces the old Review Queue web page, RQ8–RQ10, RQ14)
// and the PM hand-off "อนุมัติแล้ว รอส่งมอบ" (D-082).
//
//   reviewList   reviewer / traffic: waiting (in_review) · sent back (revision) · approved today
//   toDeliver    traffic: approved jobs waiting for the PM to confirm delivery (in /prod/cleanup-list)
//   deliverMany  traffic: confirm delivery of the ticked jobs → Notion Done (one transition each)
//
// D-107: 4 queries per open, each on an index (prod_execution_state, prod_events_task,
// prod_events_at); the list is read again only after a press.

import { transition, rolesOf, pmScope, ownSql, ownIds, ProdError } from './production.js';
import { bkkDay } from './prodday.js';

const dayStart = day => Date.parse(day + 'T00:00:00+07:00');
const idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(s);
const DEFAULT_ROUNDS = '11:00,14:00,16:00';
const DEFAULT_AGE = '120,240';  // minutes: amber from 2 h, red from 4 h (same as the old Review Queue)

export const ROW_SQL = `SELECT e.task_id, e.member_id, e.state, e.version, e.review_round, e.must_review, e.last_submitted_at, e.updated_at,
    c.title, c.job_number, c.brand, c.due_date, c.assignee, c.pm
  FROM prod_execution e LEFT JOIN prod_task_cache c ON c.task_id = e.task_id`;

export function parse(j) { try { return JSON.parse(j || '{}') || {}; } catch (e) { return {}; } }
function base(r) {
  return { taskId: r.task_id, version: r.version, title: r.title || '', jobNumber: r.job_number || '', brand: r.brand || '',
    due: r.due_date ? String(r.due_date).slice(0, 10) : '', assignee: r.assignee || '', round: r.review_round,
    mustReview: !!r.must_review, submittedAt: r.last_submitted_at };
}
// Latest submit (file link, mode) and revise / approve (time, note) for each job, newest first.
export async function lastEvents(db, ids, types) {
  const out = {};
  if (!ids.length) return out;
  const ip = ids.map(() => '?').join(', '), tp = types.map(() => '?').join(', ');
  const rows = (await db.prepare(`SELECT task_id, type, actor_id, payload_json, at FROM prod_events
    WHERE task_id IN (${ip}) AND type IN (${tp}) ORDER BY task_id, id DESC LIMIT 2000`).bind(...ids, ...types).all()).results || [];
  rows.forEach(r => { const k = r.task_id + ':' + r.type; if (!out[k]) out[k] = r; });
  return out;
}
export const fileOf = ev => { const u = ev ? parse(ev.payload_json).deliverable : ''; return /^https:\/\//.test(u || '') ? u : ''; };

export async function reviewList(db, memberId, now) {
  const roles = await rolesOf(db, memberId);
  if (!roles.reviewer && !roles.traffic) throw new ProdError(403, 'FORBIDDEN', 'เฉพาะผู้ตรวจ / PM');
  const rows = (await db.prepare(`${ROW_SQL} WHERE e.state IN ('in_review', 'revision') ORDER BY e.state, e.last_submitted_at LIMIT 400`).all()).results || [];
  const appr = (await db.prepare(`SELECT task_id FROM prod_events WHERE at >= ? AND type = 'approve' LIMIT 500`)
    .bind(dayStart(bkkDay(now))).all()).results || [];
  const apIds = [...new Set(appr.map(a => a.task_id))].slice(0, 300);
  const apRows = apIds.length ? ((await db.prepare(`${ROW_SQL} WHERE e.task_id IN (${apIds.map(() => '?').join(', ')}) AND e.state IN ('approved', 'delivered')`)
    .bind(...apIds).all()).results || []) : [];
  const ev = await lastEvents(db, rows.map(r => r.task_id).concat(apRows.map(r => r.task_id)), ['submit', 'revise', 'approve']);
  const cfg = {};
  ((await db.prepare("SELECT key, value FROM prod_config WHERE key IN ('review.rounds', 'review.age')").all()).results || []).forEach(r => { cfg[r.key] = r.value; });
  const age = String(cfg['review.age'] || DEFAULT_AGE).split(',').map(Number);
  const waiting = [], revision = [], approvedToday = [];
  rows.forEach(r => {
    const s = ev[r.task_id + ':submit'];
    if (r.state === 'in_review') return waiting.push(Object.assign(base(r), { fileUrl: fileOf(s) }));
    const v = ev[r.task_id + ':revise'], p = v ? parse(v.payload_json) : {};
    revision.push(Object.assign(base(r), { reviewedAt: v ? v.at : r.updated_at, feedback: p.note || '' }));
  });
  apRows.forEach(r => {
    const a = ev[r.task_id + ':approve'], s = ev[r.task_id + ':submit'];
    approvedToday.push(Object.assign(base(r), { reviewedAt: a ? a.at : r.updated_at, fileUrl: fileOf(s), state: r.state,
      mine: !!a && a.actor_id === memberId }));
  });
  approvedToday.sort((x, y) => y.reviewedAt - x.reviewedAt);
  return { now, roles, waiting, revision, approvedToday,
    rounds: String(cfg['review.rounds'] || DEFAULT_ROUNDS).split(',').map(s => s.trim()).filter(s => /^\d{2}:\d{2}$/.test(s)),
    ageWarnMin: age[0] > 0 ? age[0] : 120, ageBadMin: age[1] > 0 ? age[1] : 240, undoMin: 5 };
}

// Approved jobs waiting for the PM (approved by CD, or sent straight to the PM by the graphic).
// scope: whose projects (pmScope) — only those rows leave the database (D-123).
export async function toDeliver(db, scope) {
  const own = ownSql(scope, 'c.pm');
  const rows = (await db.prepare(`${ROW_SQL} WHERE e.state = 'approved'${own.sql} ORDER BY e.updated_at LIMIT 200`).bind(...own.args).all()).results || [];
  const ev = await lastEvents(db, rows.map(r => r.task_id), ['submit', 'approve']);
  return rows.map(r => {
    const a = ev[r.task_id + ':approve'], s = ev[r.task_id + ':submit'];
    const self = !a || (s && a.at < s.at);
    return Object.assign(base(r), { pm: r.pm || '', approvedAt: self ? (s ? s.at : r.updated_at) : a.at, self: !!self, fileUrl: fileOf(s) });
  });
}

export async function deliverMany(db, me, body, now) {
  const memberId = me.memberId;
  const r = await rolesOf(db, memberId);
  if (!r.traffic) throw new ProdError(403, 'FORBIDDEN', 'เฉพาะ PM / Traffic');
  const ids = Array.isArray(body.taskIds) ? body.taskIds.filter(idOk).slice(0, 50) : [];
  if (!ids.length || !idOk(body.requestId)) throw new ProdError(400, 'VALIDATION', 'ยังไม่ได้เลือกงาน');
  const out = { ok: 0, skipped: 0 };
  const mine = await ownIds(db, await pmScope(db, me), ids);
  for (let i = 0; i < ids.length; i++) {  // one request id per job, stable on a retry of the same press
    if (!mine.has(ids[i])) { out.skipped++; continue; }
    try { await transition(db, memberId, { requestId: body.requestId.slice(0, 40) + '-' + i, taskId: ids[i], action: 'deliver' }, now); out.ok++; }
    catch (e) { if (e instanceof ProdError && e.status !== 400) out.skipped++; else throw e; }
  }
  return out;
}
