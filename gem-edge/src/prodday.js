// Production Hub PH-3 — the graphic's day (D-083 · 13 §7.3, §7.4) and the one-time
// clean-up of old jobs (D-108).
//
//   myDay          "งานของฉัน": my open jobs with their Notion details (from the PH-2
//                  cache), today's start / close, review rounds, sent today, and the
//                  old jobs still waiting for my answer. One request opens the page.
//   dayAction      start (ticked jobs = today's plan) · skip · close
//   autoCloseDays  cron: a day left open is closed for the graphic after 23:59 (auto)
//   cleanupSubmit  graphic: done / doing (+ proposed date) / not mine, for each old job
//   cleanupList    PM / traffic: what graphics answered, waiting for a decision
//   cleanupDecide  PM / traffic: deliver (Notion Done) · use the proposed date · return · handled
//   captureCreate  graphic: "+ งานแทรก" (D-109) — new job in Notion (Capacity Board), in hand now
//   captureDecide  PM / traffic: confirm · not confirmed (job leaves the graphic)
//   awayAction     graphic: "แจ้งไม่อยู่" (D-110) — leave (full / am / pm) or meeting (start–end); cancel
//   cleanupList    also carries the งานแทรก waiting for the PM and who is away in the next 7 days
//
// D-107: about 3–5 queries per open, each on a key or an index (test/prodday.test.mjs
// checks the plans); history still loads per job on demand (/prod/history).

import { transition, assign, deliverOld, setDue, rejectCapture, rolesOf, pmScope, ownSql, ownIds, ProdError } from './production.js';
import { capacityBoard } from './prodsync.js';
import { toDeliver, lastEvents, parse } from './prodreview.js';

const HOUR = 3600000;
export const bkkDay = t => new Date(t + 7 * HOUR).toISOString().slice(0, 10);
const dayStart = day => Date.parse(day + 'T00:00:00+07:00');
const GRAPHIC_STATES = ['queued', 'active', 'blocked', 'in_review', 'revision'];
const OLD_STATES = ['queued', 'active', 'blocked', 'revision'];
const DEFAULT_ROUNDS = '11:00,14:00,16:00';
const CHOICES = ['done', 'doing', 'not_mine'];
const PARTS = ['full', 'am', 'pm'];
const isHm = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(s);
const clean = (s, max) => (s == null ? null : String(s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) || null);

async function config(db, keys) {
  const ph = keys.map(() => '?').join(', ');
  const rows = (await db.prepare(`SELECT key, value FROM prod_config WHERE key IN (${ph})`).bind(...keys).all()).results || [];
  const out = {};
  rows.forEach(r => { out[r.key] = r.value; });
  return out;
}

// An old job (D-108): open, not in review, and either due before the clean-up day or
// with no due date and first seen here before that day. cleanup.day is set per
// environment in prod_config (the go-live day); without it there is no clean-up.
function isOld(r, cutDay) {
  if (!cutDay || OLD_STATES.indexOf(r.state) === -1 || r.cleanup_at) return false;
  const due = r.due_date ? String(r.due_date).slice(0, 10) : '';
  if (due) return due < cutDay;
  return r.first_at != null && r.first_at < dayStart(cutDay);
}

const JOB_SQL = `SELECT e.task_id, e.member_id, e.state, e.version, e.review_round, e.must_review, e.blocked_from, e.last_submitted_at, e.updated_at,
    c.title, c.job_number, c.brand, c.due_date, c.scheduled_date, c.brief_ok, c.pm, c.assignee,
    k.choice AS cleanup_choice, k.submitted_at AS cleanup_at, k.decided_at AS cleanup_decided,
    p.created_at AS capture_at, p.decided_at AS capture_decided,
    (SELECT MIN(v.at) FROM prod_events v WHERE v.task_id = e.task_id) AS first_at
  FROM prod_execution e
  LEFT JOIN prod_task_cache c ON c.task_id = e.task_id
  LEFT JOIN prod_cleanup k ON k.task_id = e.task_id
  LEFT JOIN prod_capture p ON p.task_id = e.task_id`;

function job(r) {
  return { taskId: r.task_id, state: r.state, version: r.version, reviewRound: r.review_round, mustReview: !!r.must_review,
    title: r.title || '', jobNumber: r.job_number || '', brand: r.brand || '', due: r.due_date ? String(r.due_date).slice(0, 10) : '',
    scheduled: r.scheduled_date ? String(r.scheduled_date).slice(0, 10) : '', briefOk: !!r.brief_ok, pm: r.pm || '',
    lastSubmittedAt: r.last_submitted_at, updatedAt: r.updated_at,
    pendingPm: r.cleanup_choice === 'done' && !r.cleanup_decided,
    capture: r.capture_at ? (r.capture_decided ? 'confirmed' : 'waiting') : '' };
}

// ---------------------------------------------------------------- graphic

export async function myDay(db, memberId, now) {
  const today = bkkDay(now), yesterday = bkkDay(now - 24 * HOUR);
  const ph = GRAPHIC_STATES.map(() => '?').join(', ');
  const rows = (await db.prepare(`${JOB_SQL} WHERE e.member_id = ? AND e.state IN (${ph}) ORDER BY e.updated_at DESC LIMIT 100`)
    .bind(memberId, ...GRAPHIC_STATES).all()).results || [];
  const cfg = await config(db, ['review.rounds', 'cleanup.day', 'pm.list']);
  const days = (await db.prepare('SELECT day, started_at, skipped_at, plan_json, closed_at, close_mode FROM prod_member_day WHERE member_id = ? AND day IN (?, ?)')
    .bind(memberId, today, yesterday).all()).results || [];
  const blocked = rows.filter(r => r.state === 'blocked').map(r => r.task_id);
  const waits = {};
  if (blocked.length) {
    const bp = blocked.map(() => '?').join(', ');
    ((await db.prepare(`SELECT task_id, reason_code, note, opened_at FROM prod_blockers WHERE task_id IN (${bp}) AND closed_at IS NULL`)
      .bind(...blocked).all()).results || []).forEach(b => { waits[b.task_id] = { reason: b.reason_code, note: b.note || '', since: b.opened_at }; });
  }
  // What the CD (or PM) asked to change, shown on the graphic's own row (typed on the web or in LINE).
  const revIds = rows.filter(r => r.state === 'revision').map(r => r.task_id), notes = {};
  if (revIds.length) {
    const ev = await lastEvents(db, revIds, ['revise', 'reopen']);
    revIds.forEach(id => {
      const a = ev[id + ':revise'], b = ev[id + ':reopen'], e = a && b ? (a.at > b.at ? a : b) : (a || b);
      if (!e) return;
      const p = parse(e.payload_json);
      notes[id] = { text: String(p.note || p.reason || '').slice(0, 1000), inChat: !!p.feedbackInChat, by: e.type === 'reopen' ? 'pm' : 'cd', at: e.at };
    });
  }
  const sent = await db.prepare("SELECT COUNT(*) AS n FROM prod_events WHERE at >= ? AND actor_id = ? AND type = 'submit'")
    .bind(dayStart(today), memberId).first();
  const d = days.find(x => x.day === today), y = days.find(x => x.day === yesterday);
  let plan = [];
  try { plan = d && d.plan_json ? JSON.parse(d.plan_json) : []; } catch (e) { plan = []; }
  const old = rows.filter(r => isOld(r, cfg['cleanup.day']));
  const away = (await db.prepare(`SELECT id, day, kind, part, start_hm, end_hm, note FROM prod_away
    WHERE member_id = ? AND day >= ? AND cancelled_at IS NULL ORDER BY day, start_hm LIMIT 30`).bind(memberId, today).all()).results || [];
  const roles = await rolesOf(db, memberId);
  // PH-4: the count on the "รอตรวจ" tab (index prod_execution_state) — only for those who see the tab.
  const rw = roles.reviewer || roles.traffic ? await db.prepare("SELECT COUNT(*) AS n FROM prod_execution WHERE state = 'in_review'").first() : null;
  const reviewWaiting = rw ? rw.n : 0;
  return {
    now, day: today, roles, reviewWaiting,
    today: d ? { startedAt: d.started_at, skippedAt: d.skipped_at, closedAt: d.closed_at, closeMode: d.close_mode, plan } : null,
    yesterdayAutoClosed: !!(y && y.close_mode === 'auto'),
    rounds: String(cfg['review.rounds'] || DEFAULT_ROUNDS).split(',').map(s => s.trim()).filter(s => /^\d{2}:\d{2}$/.test(s)),
    sentToday: sent ? sent.n : 0,
    tasks: rows.map(r => Object.assign(job(r), r.state === 'blocked' ? { wait: waits[r.task_id] || null } : {}, notes[r.task_id] ? { fix: notes[r.task_id] } : {})),
    cleanup: old.map(r => job(r)),
    away: away.map(awayView),
    pms: String(cfg['pm.list'] || '').split('\n').filter(Boolean)
  };
}

export async function dayAction(db, memberId, body, now) {
  const today = bkkDay(now);
  if (body.action === 'start') {
    const plan = Array.isArray(body.plan) ? body.plan.filter(idOk).slice(0, 50) : [];
    await db.prepare(`INSERT INTO prod_member_day (member_id, day, started_at, plan_json) VALUES (?, ?, ?, ?)
      ON CONFLICT(member_id, day) DO UPDATE SET started_at = COALESCE(prod_member_day.started_at, excluded.started_at), plan_json = excluded.plan_json`)
      .bind(memberId, today, now, JSON.stringify(plan)).run();
  } else if (body.action === 'skip') {
    await db.prepare(`INSERT INTO prod_member_day (member_id, day, skipped_at) VALUES (?, ?, ?)
      ON CONFLICT(member_id, day) DO UPDATE SET skipped_at = COALESCE(prod_member_day.skipped_at, excluded.skipped_at)`)
      .bind(memberId, today, now).run();
  } else if (body.action === 'close') {
    // The choices per job (send / wait) were already pressed through /prod/transition;
    // "ทำต่อพรุ่งนี้" changes nothing. Closing only records that the day was closed.
    await db.prepare(`INSERT INTO prod_member_day (member_id, day, closed_at, close_mode) VALUES (?, ?, ?, 'manual')
      ON CONFLICT(member_id, day) DO UPDATE SET closed_at = excluded.closed_at, close_mode = 'manual'`)
      .bind(memberId, today, now).run();
  } else throw new ProdError(400, 'VALIDATION', 'ไม่รู้จักคำสั่งนี้');
  return myDay(db, memberId, now);
}

// Cron (every 2 min, cheap when there is nothing): a day started but not closed is closed
// as "auto" once the Bangkok day is over — jobs in hand simply carry on tomorrow (D-083).
export async function autoCloseDays(db, now) {
  const r = await db.prepare(`UPDATE prod_member_day SET closed_at = ?, close_mode = 'auto'
    WHERE closed_at IS NULL AND day < ? AND started_at IS NOT NULL`).bind(now, bkkDay(now)).run();
  return r.meta ? r.meta.changes || 0 : 0;
}

// ---------------------------------------------------------------- D-108 clean-up

export async function cleanupSubmit(db, memberId, body, now) {
  const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
  if (!items.length) throw new ProdError(400, 'VALIDATION', 'ไม่มีงานที่เลือก');
  const cfg = await config(db, ['cleanup.day']);
  const out = { done: 0, doing: 0, not_mine: 0, skipped: 0 };
  for (const it of items) {
    if (!it || !idOk(it.taskId) || CHOICES.indexOf(it.choice) === -1) throw new ProdError(400, 'VALIDATION', 'เลือกให้ครบทุกงาน');
    if (it.due != null && it.due !== '' && !isDay(it.due)) throw new ProdError(400, 'VALIDATION', 'วันที่ไม่ถูกต้อง');
    const r = await db.prepare(`${JOB_SQL} WHERE e.task_id = ?`).bind(it.taskId).first();
    if (!r || r.state == null) { out.skipped++; continue; }
    // Not mine any more, already answered, or no longer old: nothing to do.
    if (r.member_id !== memberId || !isOld(r, cfg['cleanup.day'])) { out.skipped++; continue; }
    const ins = await db.prepare(`INSERT INTO prod_cleanup (task_id, member_id, choice, proposed_due, note, submitted_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(task_id) DO NOTHING`).bind(it.taskId, memberId, it.choice, it.choice === 'doing' && it.due ? it.due : null,
      clean(it.note, 200), now).run();
    if (!(ins.meta && ins.meta.changes)) { out.skipped++; continue; }
    out[it.choice]++;
    // "ยังทำอยู่" puts the job in hand now (Notion In progress through the usual path).
    if (it.choice === 'doing' && (r.state === 'queued' || r.state === 'revision')) {
      await transition(db, memberId, { requestId: 'cu-' + it.taskId.replace(/-/g, '').slice(0, 40), taskId: it.taskId, action: 'start' }, now)
        .catch(e => { if (!(e instanceof ProdError)) throw e; });
    }
  }
  return out;
}

function awayView(a) {
  return { id: a.id, day: a.day, kind: a.kind, part: a.part || '', start: a.start_hm || '', end: a.end_hm || '', note: a.note || '',
    name: a.name || undefined, memberId: a.member_id || undefined };
}

// ---------------------------------------------------------------- D-109 "+ งานแทรก"

// The job is created in Notion first (Capacity Board, D-080), then put in the graphic's hands.
// Where Notion writes are off (staging) it lives in D1 only, as 'dry-…', until the next day's sync.
export async function captureCreate(env, deps, memberId, body) {
  const db = env.DB, now = deps.now();
  if (!idOk(body.requestId)) throw new ProdError(400, 'VALIDATION', 'requestId ไม่ถูกต้อง');
  const title = clean(body.title, 120);
  if (!title || title.length < 2) throw new ProdError(400, 'VALIDATION', 'ใส่ชื่องาน');
  const cfg = await config(db, ['pm.list']);
  const pms = String(cfg['pm.list'] || '').split('\n').filter(Boolean);
  const pm = String(body.pm || '');
  if (pms.indexOf(pm) === -1) throw new ProdError(400, 'VALIDATION', 'เลือกว่าใครสั่งงานนี้');
  const due = body.due ? String(body.due) : '';
  if (due && !isDay(due)) throw new ProdError(400, 'VALIDATION', 'วันที่ไม่ถูกต้อง');
  const seen = await db.prepare('SELECT task_id FROM prod_capture WHERE request_id = ?').bind(body.requestId).first();
  if (seen) return { taskId: seen.task_id, replay: true };

  let taskId, assignee;
  if (env.PROD_NOTION_WRITE === 'on') {
    const res = await capacityBoard(env, deps, { action: 'prodCapture', eventId: 'cap-' + body.requestId, memberId, title, pm, due })
      .catch(e => ({ ok: false, error: String(e && e.message || e) }));
    if (!res || !res.ok || !idOk(String(res.taskId || ''))) throw new ProdError(502, 'UPSTREAM', 'สร้างงานใน Notion ไม่สำเร็จ ลองอีกครั้ง' + (res && res.error ? ' (' + String(res.error).slice(0, 80) + ')' : ''));
    taskId = res.taskId; assignee = String(res.assignee || '').slice(0, 60);
  } else {
    taskId = 'dry-' + body.requestId.slice(-40);
    const me = await db.prepare('SELECT assignee FROM prod_task_cache WHERE member_id = ? LIMIT 1').bind(memberId).first();
    assignee = (me && me.assignee) || clean(body.name, 40) || 'ฉัน';
  }
  const key = body.requestId.slice(-40);
  await db.prepare(`INSERT INTO prod_task_cache (task_id, member_id, assignee, status, due_date, brief_ok, title, pm, full_day, synced_at)
    VALUES (?, ?, ?, 'In progress', ?, 0, ?, ?, ?, ?) ON CONFLICT(task_id) DO NOTHING`)
    .bind(taskId, memberId, assignee, due || null, title, pm, bkkDay(now), now).run();
  await assign(db, { requestId: 'cpa-' + key, taskId, memberId, actorId: memberId, quiet: true }, now);
  await transition(db, memberId, { requestId: 'cps-' + key, taskId, action: 'start' }, now)
    .catch(e => { if (!(e instanceof ProdError)) throw e; });     // the sync may have put it in hand already
  await db.prepare('INSERT INTO prod_capture (task_id, request_id, member_id, pm, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(task_id) DO NOTHING')
    .bind(taskId, body.requestId, memberId, pm, now).run();
  return { taskId };
}

// decision: ok (confirmed: right job, Project sorted) · reject (not a job for this graphic / duplicate)
export async function captureDecide(db, me, body, now) {
  const memberId = me.memberId;
  await requireTraffic(db, memberId);
  const ids = Array.isArray(body.taskIds) ? body.taskIds.filter(idOk).slice(0, 50) : [];
  if (!ids.length || ['ok', 'reject'].indexOf(body.decision) === -1) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  const out = { ok: 0, skipped: 0 };
  const mine = await ownIds(db, await pmScope(db, me), ids);
  for (const taskId of ids) {
    if (!mine.has(taskId)) { out.skipped++; continue; }
    const c = await db.prepare('SELECT decided_at FROM prod_capture WHERE task_id = ?').bind(taskId).first();
    if (!c || c.decided_at) { out.skipped++; continue; }
    if (body.decision === 'reject') {
      await rejectCapture(db, { requestId: 'cpr-' + taskId.replace(/-/g, '').slice(0, 40), taskId, actorId: memberId }, now);
      await db.prepare('DELETE FROM prod_task_cache WHERE task_id = ?').bind(taskId).run();
    }
    await db.prepare('UPDATE prod_capture SET decided_by = ?, decided_at = ?, decision = ? WHERE task_id = ? AND decided_at IS NULL')
      .bind(memberId, now, body.decision === 'ok' ? 'ok' : 'rejected', taskId).run();
    out.ok++;
  }
  return out;
}

// ---------------------------------------------------------------- D-110 "แจ้งไม่อยู่"

export async function awayAction(db, memberId, body, now) {
  const today = bkkDay(now);
  if (body.action === 'cancel') {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
    await db.prepare('UPDATE prod_away SET cancelled_at = ? WHERE id = ? AND member_id = ? AND cancelled_at IS NULL').bind(now, id, memberId).run();
    return myDay(db, memberId, now);
  }
  if (body.action !== 'add') throw new ProdError(400, 'VALIDATION', 'ไม่รู้จักคำสั่งนี้');
  if (!idOk(body.requestId)) throw new ProdError(400, 'VALIDATION', 'requestId ไม่ถูกต้อง');
  const kind = body.kind, from = body.from, to = body.to || body.from;
  if (kind !== 'leave' && kind !== 'meeting') throw new ProdError(400, 'VALIDATION', 'เลือก ลา หรือ ประชุม / พบลูกค้า');
  if (!isDay(from) || !isDay(to) || to < from) throw new ProdError(400, 'VALIDATION', 'เลือกวันให้ถูกต้อง');
  if (from < today || to > addDays(today, 90)) throw new ProdError(400, 'VALIDATION', 'แจ้งได้ตั้งแต่วันนี้ถึง 90 วันข้างหน้า');
  let part = null, start = null, end = null, note = null;
  const days = [];
  if (kind === 'leave') {
    part = PARTS.indexOf(body.part) === -1 ? 'full' : body.part;
    for (let d = from; d <= to && days.length < 15; d = addDays(d, 1)) days.push(d);
    if (days.length > 14) throw new ProdError(400, 'VALIDATION', 'แจ้งลาได้ครั้งละไม่เกิน 14 วัน');
  } else {
    if (to !== from) throw new ProdError(400, 'VALIDATION', 'ประชุม / พบลูกค้า แจ้งทีละวัน');
    start = body.start; end = body.end;
    if (!isHm(start) || !isHm(end) || end <= start) throw new ProdError(400, 'VALIDATION', 'ใส่เวลาเริ่ม–จบให้ถูกต้อง');
    note = clean(body.note, 80);
    days.push(from);
  }
  const me = await db.prepare('SELECT assignee FROM prod_task_cache WHERE member_id = ? LIMIT 1').bind(memberId).first();
  const name = (me && me.assignee) || clean(body.name, 40);
  await db.batch(days.map((d, i) => db.prepare(`INSERT INTO prod_away (request_id, member_id, name, day, kind, part, start_hm, end_hm, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(request_id) DO NOTHING`)
    .bind(body.requestId + ':' + i, memberId, name, d, kind, part, start, end, note, now)));
  return myDay(db, memberId, now);
}

async function requireTraffic(db, memberId) {
  const r = await rolesOf(db, memberId);
  if (!r.traffic) throw new ProdError(403, 'FORBIDDEN', 'เฉพาะ PM / Traffic');
}

// D-123: a PM gets only the jobs of their own projects; COO / CEO / Traffic get all of them.
export async function cleanupList(db, me, now) {
  const today = bkkDay(now == null ? Date.now() : now);
  await requireTraffic(db, me.memberId);
  const scope = await pmScope(db, me);
  const own = ownSql(scope, 'c.pm'), ownCap = ownSql(scope, "COALESCE(NULLIF(c.pm, ''), p.pm)");
  const rows = (await db.prepare(`SELECT k.task_id, k.member_id, k.choice, k.proposed_due, k.note, k.submitted_at,
      c.title, c.job_number, c.brand, c.due_date, c.assignee, c.pm, e.state
    FROM prod_cleanup k LEFT JOIN prod_task_cache c ON c.task_id = k.task_id LEFT JOIN prod_execution e ON e.task_id = k.task_id
    WHERE k.decided_at IS NULL${own.sql} ORDER BY k.submitted_at, k.task_id LIMIT 300`).bind(...own.args).all()).results || [];
  const cfg = await config(db, ['cleanup.day']);
  let waiting = 0;
  if (cfg['cleanup.day']) {
    const ph = OLD_STATES.map(() => '?').join(', ');
    const open = (await db.prepare(`${JOB_SQL} WHERE e.state IN (${ph})${own.sql} LIMIT 500`).bind(...OLD_STATES, ...own.args).all()).results || [];
    waiting = open.filter(r => isOld(r, cfg['cleanup.day'])).length;
  }
  return {
    scope: { all: scope === null, pm: scope || '' },
    items: rows.filter(r => r.state !== 'delivered' && r.state !== 'closed').map(r => ({ taskId: r.task_id, memberId: r.member_id, choice: r.choice,
      proposedDue: r.proposed_due || '', note: r.note || '', submittedAt: r.submitted_at, title: r.title || '', jobNumber: r.job_number || '',
      brand: r.brand || '', due: r.due_date ? String(r.due_date).slice(0, 10) : '', assignee: r.assignee || '', pm: r.pm || '' })),
    waiting, cleanupDay: cfg['cleanup.day'] || null,
    captures: ((await db.prepare(`SELECT p.task_id, p.member_id, p.pm, p.created_at, c.title, c.due_date, c.assignee, e.state
      FROM prod_capture p LEFT JOIN prod_task_cache c ON c.task_id = p.task_id LEFT JOIN prod_execution e ON e.task_id = p.task_id
      WHERE p.decided_at IS NULL${ownCap.sql} ORDER BY p.created_at LIMIT 100`).bind(...ownCap.args).all()).results || [])
      .filter(r => r.state !== 'closed')
      .map(r => ({ taskId: r.task_id, memberId: r.member_id, pm: r.pm, createdAt: r.created_at, title: r.title || '',
        due: r.due_date ? String(r.due_date).slice(0, 10) : '', assignee: r.assignee || '', state: r.state || '' })),
    away: ((await db.prepare(`SELECT id, member_id, name, day, kind, part, start_hm, end_hm, note FROM prod_away
      WHERE day >= ? AND day <= ? AND cancelled_at IS NULL ORDER BY day, start_hm LIMIT 200`).bind(today, addDays(today, 7)).all()).results || []).map(awayView),
    toDeliver: await toDeliver(db, scope)
  };
}

// decision: deliver (choice done → Notion Done) · use_due (choice doing → Notion Due Date)
//           return (the PM disagrees: the job stays with the graphic as it is) · handled
//           (not mine: moved / cancelled in the Capacity Board, or due date set there).
export async function cleanupDecide(db, me, body, now) {
  const memberId = me.memberId;
  await requireTraffic(db, memberId);
  const ids = Array.isArray(body.taskIds) ? body.taskIds.filter(idOk).slice(0, 50) : [];
  const decision = body.decision;
  if (!ids.length || ['deliver', 'use_due', 'return', 'handled'].indexOf(decision) === -1) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  const out = { ok: 0, skipped: 0 };
  const mine = await ownIds(db, await pmScope(db, me), ids);
  for (const taskId of ids) {
    if (!mine.has(taskId)) { out.skipped++; continue; }
    const k = await db.prepare('SELECT choice, proposed_due, decided_at FROM prod_cleanup WHERE task_id = ?').bind(taskId).first();
    if (!k || k.decided_at) { out.skipped++; continue; }
    const key = taskId.replace(/-/g, '').slice(0, 40);
    if (decision === 'deliver') {
      await deliverOld(db, { requestId: 'cd-' + key, taskId, actorId: memberId }, now);
    } else if (decision === 'use_due') {
      if (!k.proposed_due) { out.skipped++; continue; }
      try { await setDue(db, { requestId: 'cdue-' + key, taskId, due: k.proposed_due }, now); }
      catch (e) { if (!/UNIQUE/i.test(String(e && e.message))) throw e; }   // pressed twice: already queued
      // The cache shows the new date now; Notion confirms it on the next sync.
      await db.prepare('UPDATE prod_task_cache SET due_date = ? WHERE task_id = ?').bind(k.proposed_due, taskId).run();
    }
    const label = { deliver: 'delivered', use_due: 'due_set', return: 'returned', handled: 'handled' }[decision];
    await db.prepare('UPDATE prod_cleanup SET decided_by = ?, decided_at = ?, decision = ? WHERE task_id = ? AND decided_at IS NULL')
      .bind(memberId, now, label, taskId).run();
    out.ok++;
  }
  return out;
}
