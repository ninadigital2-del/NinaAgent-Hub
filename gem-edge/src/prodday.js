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
//
// D-107: about 3–5 queries per open, each on a key or an index (test/prodday.test.mjs
// checks the plans); history still loads per job on demand (/prod/history).

import { transition, deliverOld, setDue, rolesOf, ProdError } from './production.js';

const HOUR = 3600000;
export const bkkDay = t => new Date(t + 7 * HOUR).toISOString().slice(0, 10);
const dayStart = day => Date.parse(day + 'T00:00:00+07:00');
const GRAPHIC_STATES = ['queued', 'active', 'blocked', 'in_review', 'revision'];
const OLD_STATES = ['queued', 'active', 'blocked', 'revision'];
const DEFAULT_ROUNDS = '11:00,14:00,16:00';
const CHOICES = ['done', 'doing', 'not_mine'];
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
    (SELECT MIN(v.at) FROM prod_events v WHERE v.task_id = e.task_id) AS first_at
  FROM prod_execution e
  LEFT JOIN prod_task_cache c ON c.task_id = e.task_id
  LEFT JOIN prod_cleanup k ON k.task_id = e.task_id`;

function job(r) {
  return { taskId: r.task_id, state: r.state, version: r.version, reviewRound: r.review_round, mustReview: !!r.must_review,
    title: r.title || '', jobNumber: r.job_number || '', brand: r.brand || '', due: r.due_date ? String(r.due_date).slice(0, 10) : '',
    scheduled: r.scheduled_date ? String(r.scheduled_date).slice(0, 10) : '', briefOk: !!r.brief_ok, pm: r.pm || '',
    lastSubmittedAt: r.last_submitted_at, updatedAt: r.updated_at,
    pendingPm: r.cleanup_choice === 'done' && !r.cleanup_decided };
}

// ---------------------------------------------------------------- graphic

export async function myDay(db, memberId, now) {
  const today = bkkDay(now), yesterday = bkkDay(now - 24 * HOUR);
  const ph = GRAPHIC_STATES.map(() => '?').join(', ');
  const rows = (await db.prepare(`${JOB_SQL} WHERE e.member_id = ? AND e.state IN (${ph}) ORDER BY e.updated_at DESC LIMIT 100`)
    .bind(memberId, ...GRAPHIC_STATES).all()).results || [];
  const cfg = await config(db, ['review.rounds', 'cleanup.day']);
  const days = (await db.prepare('SELECT day, started_at, skipped_at, plan_json, closed_at, close_mode FROM prod_member_day WHERE member_id = ? AND day IN (?, ?)')
    .bind(memberId, today, yesterday).all()).results || [];
  const blocked = rows.filter(r => r.state === 'blocked').map(r => r.task_id);
  const waits = {};
  if (blocked.length) {
    const bp = blocked.map(() => '?').join(', ');
    ((await db.prepare(`SELECT task_id, reason_code, note, opened_at FROM prod_blockers WHERE task_id IN (${bp}) AND closed_at IS NULL`)
      .bind(...blocked).all()).results || []).forEach(b => { waits[b.task_id] = { reason: b.reason_code, note: b.note || '', since: b.opened_at }; });
  }
  const sent = await db.prepare("SELECT COUNT(*) AS n FROM prod_events WHERE at >= ? AND actor_id = ? AND type = 'submit'")
    .bind(dayStart(today), memberId).first();
  const d = days.find(x => x.day === today), y = days.find(x => x.day === yesterday);
  let plan = [];
  try { plan = d && d.plan_json ? JSON.parse(d.plan_json) : []; } catch (e) { plan = []; }
  const old = rows.filter(r => isOld(r, cfg['cleanup.day']));
  return {
    now, day: today, roles: await rolesOf(db, memberId),
    today: d ? { startedAt: d.started_at, skippedAt: d.skipped_at, closedAt: d.closed_at, closeMode: d.close_mode, plan } : null,
    yesterdayAutoClosed: !!(y && y.close_mode === 'auto'),
    rounds: String(cfg['review.rounds'] || DEFAULT_ROUNDS).split(',').map(s => s.trim()).filter(s => /^\d{2}:\d{2}$/.test(s)),
    sentToday: sent ? sent.n : 0,
    tasks: rows.map(r => Object.assign(job(r), r.state === 'blocked' ? { wait: waits[r.task_id] || null } : {})),
    cleanup: old.map(r => job(r))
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

async function requireTraffic(db, memberId) {
  const r = await rolesOf(db, memberId);
  if (!r.traffic) throw new ProdError(403, 'FORBIDDEN', 'เฉพาะ PM / Traffic');
}

export async function cleanupList(db, memberId) {
  await requireTraffic(db, memberId);
  const rows = (await db.prepare(`SELECT k.task_id, k.member_id, k.choice, k.proposed_due, k.note, k.submitted_at,
      c.title, c.job_number, c.brand, c.due_date, c.assignee, c.pm, e.state
    FROM prod_cleanup k LEFT JOIN prod_task_cache c ON c.task_id = k.task_id LEFT JOIN prod_execution e ON e.task_id = k.task_id
    WHERE k.decided_at IS NULL ORDER BY k.submitted_at, k.task_id LIMIT 300`).all()).results || [];
  const cfg = await config(db, ['cleanup.day']);
  let waiting = 0;
  if (cfg['cleanup.day']) {
    const ph = OLD_STATES.map(() => '?').join(', ');
    const open = (await db.prepare(`${JOB_SQL} WHERE e.state IN (${ph}) LIMIT 500`).bind(...OLD_STATES).all()).results || [];
    waiting = open.filter(r => isOld(r, cfg['cleanup.day'])).length;
  }
  return {
    items: rows.filter(r => r.state !== 'delivered' && r.state !== 'closed').map(r => ({ taskId: r.task_id, memberId: r.member_id, choice: r.choice,
      proposedDue: r.proposed_due || '', note: r.note || '', submittedAt: r.submitted_at, title: r.title || '', jobNumber: r.job_number || '',
      brand: r.brand || '', due: r.due_date ? String(r.due_date).slice(0, 10) : '', assignee: r.assignee || '', pm: r.pm || '' })),
    waiting, cleanupDay: cfg['cleanup.day'] || null
  };
}

// decision: deliver (choice done → Notion Done) · use_due (choice doing → Notion Due Date)
//           return (the PM disagrees: the job stays with the graphic as it is) · handled
//           (not mine: moved / cancelled in the Capacity Board, or due date set there).
export async function cleanupDecide(db, memberId, body, now) {
  await requireTraffic(db, memberId);
  const ids = Array.isArray(body.taskIds) ? body.taskIds.filter(idOk).slice(0, 50) : [];
  const decision = body.decision;
  if (!ids.length || ['deliver', 'use_due', 'return', 'handled'].indexOf(decision) === -1) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  const out = { ok: 0, skipped: 0 };
  for (const taskId of ids) {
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
