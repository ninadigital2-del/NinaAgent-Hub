// gem-edge — Web Push for GEM Hub (D-060 / D-061, Master Design §3 & §6).
//
// Browser routes (POST, JSON, Task Hub session in the body, Hub origin only):
//   /push/me           my devices + switches
//   /push/subscribe    add this device
//   /push/unsubscribe  remove one of my devices
//   /push/prefs        switches: assigned / digest
//   /push/test         send a test to my own devices
// Public: GET /health, GET /push/config (VAPID public key).
// LINE: POST /line/webhook (signature-checked, see line.js).
// No route lets a browser notify anyone but themselves.
//
// Production Hub (PH-1, only where PROD_HUB = "on" — staging until pilot):
//   /prod/me           "งานของฉัน": my open jobs + Notion details, today's start/close, review rounds,
//                      sent today, old jobs to clear (PH-3, src/prodday.js)
//   /prod/day          start (plan) · skip · close the day (D-083)
//   /prod/cleanup      graphic answers the old-job clean-up (D-108)
//   /prod/cleanup-list PM / traffic: answers waiting for a decision
//   /prod/cleanup-decide PM / traffic: deliver · use the proposed date · return · handled
//   /prod/capture      graphic: "+ งานแทรก" (D-109) — new job via the Capacity Board, in hand now
//   /prod/capture-decide PM / traffic: confirm · not confirmed
//   /prod/away         graphic: "แจ้งไม่อยู่" (D-110) — add leave / meeting · cancel
//   /prod/transition   start · requeue · wait_info · info_sent · submit · approve · revise · reopen · deliver
//   /prod/history      one task's history, 20 at a time
//   /prod/summary      PM / traffic / reviewer: counts per graphic + "ต้องจัดการ" (IR-4)
//   /prod/sync-health  Notion sync alive? outbox waiting? graphics not mapped? (IR-5)
//   /prod/refresh      traffic: pull from Notion now
//   cron (PH-2): Notion → D1 sync + outbox → Notion via the Capacity Board (src/prodsync.js)
//
// D-106: every request and cron run is metered (one usage_daily upsert per run);
// at 50% / 90% of the free quota the COO gets a push, at 50,000 writes a day
// production writes stop (reads keep working) until 00:00 UTC.
//
// Cron: every 2 min — new assignments (Task Hub notifyFeed) + retries.
//       01:30 UTC Mon–Fri (08:30 Bangkok) — morning digest (dueDigest); CEO/PM also get it on LINE every working day (D-114).
//
// Secrets (Cloudflare Secrets only): VAPID_PRIVATE_JWK, EDGE_NOTIFY_KEY, SESSION_PEPPER.
// Vars: HUB_ORIGIN, VAPID_SUBJECT, TASK_HUB_URL (set by the deploy workflow).

import { loadVapid, sendPush, allowedEndpoint, b64u } from './webpush.js';
import { handleLineWebhook, pruneLine } from './line.js';
import { sendLineDigest } from './line-digest.js';
import { LINE_ROUTES } from './line-link.js';
import { isQuiet, bangkok, assignedMessage, assignedRetryMessage, assignedBulkMessage, digestMessage, usageMessage, TEST_MESSAGE } from './messages.js';
import { meter, flush, levelOf, percentOf, brakeOn } from './usage.js';
import { transition, requireOwnJob, history, ProdError } from './production.js';
import { myDay, dayAction, autoCloseDays, cleanupSubmit, cleanupList, cleanupDecide, captureCreate, captureDecide, awayAction } from './prodday.js';
import { reviewList, deliverMany } from './prodreview.js';
import { team, viewMember, overrideFor } from './prodteam.js';
import { metrics } from './prodmetrics.js';
import { syncQueue, drainOutbox, notifyNow, maybeInventory, pruneProd, summary, syncHealth, refreshNow, checkTask, syncFresh } from './prodsync.js';
import { notifyRow, morningSummary } from './prodnotify.js';

const AUTH_TTL_MS = 5 * 60000;
const LEASE_MS = 90000;
const OVERLAP_MS = 10 * 60000;
const MAX_AGE_MS = 2 * 3600000;     // an assignment older than this is not pushed "now"
const RETRY_MIN = [1, 5, 30];       // minutes after attempt 1, 2, 3
const BULK_MIN = 3; // more than this many new tasks per person per round are collapsed into one push
const SEND_BUDGET = 40;             // pushes per run (Workers subrequest limit is 50)
const MAX_DEVICES = 10;
const KEEP_MS = 30 * 86400000;
const DIGEST_CRON = '30 1 * * MON-FRI';  // must equal the string in wrangler.toml; names, not numbers (Cloudflare: 1 = Sunday)

// ---------------------------------------------------------------- helpers

async function sha256(s) {
  return b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}

function cors(env) {
  return { 'Access-Control-Allow-Origin': env.HUB_ORIGIN, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' };
}

function json(env, status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store' }, cors(env)) });
}

class HttpError extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; } }

async function taskHub(env, deps, body) {
  const res = await deps.fetch(env.TASK_HUB_URL, { method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
  let out;
  try { out = await res.json(); } catch (e) { throw new HttpError(502, 'UPSTREAM', 'Task Hub ตอบกลับไม่ถูกต้อง'); }
  return out;
}

async function prefsFor(db, memberId) {
  const r = await db.prepare('SELECT assigned, digest, last_test_at FROM prefs WHERE member_id = ?').bind(memberId).first();
  return { assigned: r ? !!r.assigned : true, digest: r ? !!r.digest : true, lastTestAt: r ? r.last_test_at : null };
}

async function logRun(db, job, now, ok, detail) {
  await db.prepare('INSERT INTO job_runs (job, started_at, ok, detail) VALUES (?, ?, ?, ?)')
    .bind(job, now, ok ? 1 : 0, String(detail || '').slice(0, 500)).run();
}

// ---------------------------------------------------------------- auth

// Who is calling: the Task Hub session, checked with whoami (cached 5 min by
// a peppered hash — the session itself is never stored).
async function authenticate(env, deps, session) {
  if (typeof session !== 'string' || session.length < 32 || session.length > 128) throw new HttpError(401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
  const now = deps.now();
  const hash = await sha256(env.SESSION_PEPPER + ':' + session);
  const hit = await env.DB.prepare('SELECT member_id, exec, name, prod FROM auth_cache WHERE hash = ? AND exp > ?').bind(hash, now).first();
  if (hit) return { memberId: hit.member_id, exec: !!hit.exec, name: hit.name || '', prod: !!hit.prod };
  const r = await taskHub(env, deps, { action: 'whoami', session });
  if (!r.ok) {
    if (r.error && r.error.code === 'UNAUTHENTICATED') throw new HttpError(401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบใหม่');
    throw new HttpError(403, 'FORBIDDEN', (r.error && r.error.message) || 'ไม่มีสิทธิ์');
  }
  const me = r.data && r.data.me;
  if (!me || !me.memberId) throw new HttpError(502, 'UPSTREAM', 'Task Hub ตอบกลับไม่ถูกต้อง');
  if (!me.isAdmin && (me.tools || []).indexOf('taskhub') === -1) throw new HttpError(403, 'FORBIDDEN', 'บัญชีนี้ไม่มีสิทธิ์ใช้ Task Hub');
  // Executive / admin may link the personal LINE (D-106). Cached with the session check (5 min).
  const exec = !!me.isAdmin || me.accessLevel === 'Executive';
  const name = String(me.nickname || '').slice(0, 40);
  const prod = !!me.isAdmin || (me.tools || []).indexOf('production') !== -1;   // PH-9: ticked on user-admin.html
  await env.DB.prepare('INSERT OR REPLACE INTO auth_cache (hash, member_id, exp, exec, name, prod) VALUES (?, ?, ?, ?, ?, ?)').bind(hash, me.memberId, now + AUTH_TTL_MS, exec ? 1 : 0, name, prod ? 1 : 0).run();
  return { memberId: me.memberId, exec, name, prod };
}

// ---------------------------------------------------------------- sending

// Sends one event to every device of a member and records each delivery.
async function deliver(env, deps, ctx, eventKey, memberId, msg, attemptsBefore) {
  const devices = (await env.DB.prepare('SELECT id, endpoint, p256dh, auth FROM devices WHERE member_id = ?').bind(memberId).all()).results || [];
  let sent = 0;
  for (const d of devices) {
    const now = deps.now();
    const attempts = (attemptsBefore && attemptsBefore[d.id]) || 0;
    if (attemptsBefore && !(d.id in attemptsBefore)) continue; // retry pass: only the devices that failed
    if (ctx.budget <= 0) {
      await env.DB.prepare(`INSERT INTO deliveries (event_key, device_id, status, attempts, next_at, updated_at) VALUES (?, ?, 'retry', ?, ?, ?)
        ON CONFLICT(event_key, device_id) DO UPDATE SET next_at = excluded.next_at, updated_at = excluded.updated_at`)
        .bind(eventKey, d.id, attempts, now, now).run();
      continue;
    }
    ctx.budget--;
    const code = await sendPush(d, msg, { vapid: ctx.vapid, subject: env.VAPID_SUBJECT, fetchFn: deps.fetch, nowSec: Math.floor(now / 1000) });
    const n = attempts + 1;
    let status = 'failed', nextAt = null;
    if (code >= 200 && code < 300) { status = 'sent'; sent++; }
    else if (code === 404 || code === 410) status = 'gone';
    else if ((code === 0 || code === 429 || code >= 500) && n <= RETRY_MIN.length) { status = 'retry'; nextAt = now + RETRY_MIN[n - 1] * 60000; }
    await env.DB.prepare(`INSERT INTO deliveries (event_key, device_id, status, attempts, next_at, last_code, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(event_key, device_id) DO UPDATE SET status = excluded.status, attempts = excluded.attempts, next_at = excluded.next_at,
      last_code = excluded.last_code, updated_at = excluded.updated_at`).bind(eventKey, d.id, status, n, nextAt, code, now).run();
    if (status === 'sent') await env.DB.prepare('UPDATE devices SET last_ok_at = ? WHERE id = ?').bind(now, d.id).run();
    if (status === 'gone') await env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(d.id).run(); // unsubscribed / expired
    if (status === 'failed') ctx.failed++;
  }
  return sent;
}

// ---------------------------------------------------------------- feed (every 2 min)

async function takeLease(env, now) {
  const r = await env.DB.prepare('UPDATE feed_state SET lease_until = ? WHERE id = 1 AND lease_until < ?').bind(now + LEASE_MS, now).run();
  return r.meta && r.meta.changes === 1;
}

// Pulls new assignments. In digest mode every unseen one is folded into the
// morning digest instead of pushed (it is from the quiet hours).
async function pullFeed(env, deps, ctx, since, digestMode) {
  const r = await taskHub(env, deps, { action: 'notifyFeed', agentKey: env.EDGE_NOTIFY_KEY, data: { since } });
  if (!r.ok) throw new Error('notifyFeed: ' + ((r.error && r.error.code) || 'failed'));
  let pushed = 0;
  const toSend = {}; // memberId -> events to push this round
  for (const ev of r.data.events || []) {
    const now = deps.now();
    const prefs = await prefsFor(env.DB, ev.memberId);
    let status;
    if (!prefs.assigned) status = 'skipped';
    else if (digestMode || isQuiet(now)) status = 'deferred';
    else if (now - Date.parse(ev.at) > MAX_AGE_MS) status = 'expired';
    else status = 'sent';
    const ins = await env.DB.prepare('INSERT OR IGNORE INTO events (event_key, member_id, kind, task_id, by_name, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(ev.key, ev.memberId, 'assigned', ev.taskId || null, String(ev.byName || '').slice(0, 40), status, now).run();
    if (!ins.meta || ins.meta.changes !== 1) continue; // already handled
    if (status === 'sent') (toSend[ev.memberId] = toSend[ev.memberId] || []).push(ev);
  }
  // D-064: more than BULK_MIN new tasks for one person in one round → a single
  // "มีงานใหม่ N งาน" push instead of N pushes (each event stays recorded).
  for (const memberId of Object.keys(toSend)) {
    const evs = toSend[memberId];
    if (evs.length > BULK_MIN) {
      const key = 'bulk:' + evs[0].key;
      await env.DB.prepare('INSERT OR IGNORE INTO events (event_key, member_id, kind, task_id, by_name, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(key, memberId, 'assigned_bulk', null, '', String(evs.length), 'sent', deps.now()).run();
      pushed += await deliver(env, deps, ctx, key, memberId, assignedBulkMessage(evs.length), null);
    } else {
      for (const ev of evs) pushed += await deliver(env, deps, ctx, ev.key, memberId, assignedMessage(ev), null);
    }
  }
  return { now: r.data.now, pushed, seen: (r.data.events || []).length };
}

function prodRetry(body) { try { return JSON.parse(body); } catch (e) { return { title: 'Production Hub', body: 'มีอัปเดตงาน', url: 'production.html', tag: 'prod' }; } }

async function retryDue(env, deps, ctx) {
  const now = deps.now();
  const rows = (await env.DB.prepare(`SELECT d.event_key, d.device_id, d.attempts, e.member_id, e.kind, e.task_id, e.by_name, e.body
    FROM deliveries d JOIN events e ON e.event_key = d.event_key WHERE d.status = 'retry' AND d.next_at <= ? ORDER BY d.next_at LIMIT 20`).bind(now).all()).results || [];
  const byEvent = {};
  rows.forEach(r => { (byEvent[r.event_key] = byEvent[r.event_key] || { r, att: {} }).att[r.device_id] = r.attempts; });
  for (const k of Object.keys(byEvent)) {
    const { r, att } = byEvent[k];
    const msg = r.kind === 'assigned_bulk' ? assignedBulkMessage(Number(r.body) || 0)
      : r.kind === 'prod' ? prodRetry(r.body)
      : r.kind === 'digest' ? { title: '☀️ งานวันนี้ของคุณ', body: r.body || '', url: 'task-hub.html', tag: 'digest' }
      : assignedRetryMessage(r.task_id, r.by_name);
    await deliver(env, deps, ctx, k, r.member_id, msg, att);
  }
  return rows.length;
}

async function prune(env, now) {
  const old = now - KEEP_MS;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_cache WHERE exp < ?').bind(now),
    env.DB.prepare('DELETE FROM job_runs WHERE started_at < ?').bind(old),
    env.DB.prepare("DELETE FROM events WHERE created_at < ? AND status != 'deferred'").bind(old),
    env.DB.prepare('DELETE FROM deliveries WHERE updated_at < ?').bind(old)
  ]);
  await pruneLine(env, now);
}

async function runFeed(env, deps) {
  const now = deps.now();
  if (!(await takeLease(env, now))) return { skipped: 'lease' };
  const ctx = { vapid: await loadVapid(env.VAPID_PRIVATE_JWK), budget: SEND_BUDGET, failed: 0 };
  try {
    const st = await env.DB.prepare('SELECT cursor FROM feed_state WHERE id = 1').first();
    const since = new Date((st && st.cursor ? Date.parse(st.cursor) : now) - OVERLAP_MS).toISOString();
    const out = await pullFeed(env, deps, ctx, since, false);
    out.retried = await retryDue(env, deps, ctx);
    await env.DB.prepare('UPDATE feed_state SET cursor = ?, last_ok_at = ? WHERE id = 1').bind(out.now, now).run();
    if (new Date(now).getUTCMinutes() < 2) await prune(env, now); // hourly
    // FE-5: a quiet round writes nothing to job_runs — feed_state.last_ok_at already says it ran.
    if (out.pushed || out.retried || out.seen) await logRun(env.DB, 'feed', now, true, JSON.stringify(out));
    return out;
  } catch (e) {
    await logRun(env.DB, 'feed', now, false, e.message);
    throw e;
  } finally {
    await env.DB.prepare('UPDATE feed_state SET lease_until = 0 WHERE id = 1').run();
  }
}

// ---------------------------------------------------------------- morning digest (08:30 Mon–Fri)

async function runDigest(env, deps) {
  let now = deps.now();
  for (let i = 0; i < 20 && !(await takeLease(env, now)); i++) { await deps.sleep(5000); now = deps.now(); }
  const ctx = { vapid: await loadVapid(env.VAPID_PRIVATE_JWK), budget: SEND_BUDGET, failed: 0 };
  try {
    // Catch anything assigned overnight/weekend (and any poll that was missed).
    await pullFeed(env, deps, ctx, new Date(now - 86400000).toISOString(), true);
    const r = await taskHub(env, deps, { action: 'dueDigest', agentKey: env.EDGE_NOTIFY_KEY, data: {} });
    if (!r.ok) throw new Error('dueDigest: ' + ((r.error && r.error.code) || 'failed'));
    const counts = {};
    (r.data.members || []).forEach(m => { counts[m.memberId] = Object.assign({}, m); });
    const deferred = (await env.DB.prepare("SELECT member_id, COUNT(*) AS n FROM events WHERE status = 'deferred' GROUP BY member_id").all()).results || [];
    deferred.forEach(d => { (counts[d.member_id] = counts[d.member_id] || { memberId: d.member_id }).newTasks = d.n; });
    const date = bangkok(now).date;
    let sent = 0, lineSent = 0;
    for (const memberId of Object.keys(counts)) {
      const prefs = await prefsFor(env.DB, memberId);
      const msg = digestMessage(counts[memberId]);
      if (!prefs.digest) continue;
      if (counts[memberId].daily) lineSent += await sendLineDigest(env, deps, memberId, counts[memberId], date);   // D-114
      if (!msg) continue;
      const key = 'digest:' + memberId + ':' + date;
      const ins = await env.DB.prepare("INSERT OR IGNORE INTO events (event_key, member_id, kind, body, status, created_at) VALUES (?, ?, 'digest', ?, 'sent', ?)")
        .bind(key, memberId, msg.body, now).run();
      if (ins.meta && ins.meta.changes === 1) sent += await deliver(env, deps, ctx, key, memberId, msg, null);
    }
    await env.DB.prepare("UPDATE events SET status = 'digested' WHERE status = 'deferred'").run();
    await logRun(env.DB, 'digest', now, true, JSON.stringify({ people: Object.keys(counts).length, sent, lineSent }));
    return { sent };
  } catch (e) {
    await logRun(env.DB, 'digest', now, false, e.message);
    throw e;
  } finally {
    await env.DB.prepare('UPDATE feed_state SET lease_until = 0 WHERE id = 1').run();
  }
}

// D-106: push the COO (prod_config 'alert.members') once per level per UTC day.
async function usageAlert(rawEnv, deps, row) {
  const level = levelOf(row);
  if (!row || level <= row.alerted) return 0;
  const cfg = await rawEnv.DB.prepare("SELECT value FROM prod_config WHERE key = 'alert.members'").first();
  const members = cfg ? cfg.value.split(',').map(x => x.trim()).filter(Boolean) : [];
  const ctx = { vapid: await loadVapid(rawEnv.VAPID_PRIVATE_JWK), budget: MAX_DEVICES, failed: 0 };
  const msg = usageMessage(level, percentOf(row));
  let sent = 0;
  for (const m of members) {
    const key = 'usage:' + row.day + ':' + level + ':' + m;
    const ins = await rawEnv.DB.prepare("INSERT OR IGNORE INTO events (event_key, member_id, kind, body, status, created_at) VALUES (?, ?, 'usage', ?, 'sent', ?)")
      .bind(key, m, msg.body, deps.now()).run();
    if (!ins.meta || ins.meta.changes !== 1) continue;
    try { sent += await deliver(rawEnv, deps, ctx, key, m, msg, null); }
    catch (e) { console.error('usage alert: ' + (e && e.message)); } // a bad device must not stop the alert to others
  }
  await rawEnv.DB.prepare('UPDATE usage_daily SET alerted = ? WHERE day = ? AND alerted < ?').bind(level, row.day, level).run();
  return sent;
}

// Production Hub sync (PH-2) runs only where PROD_HUB = "on" and the Capacity Board key is set.
const prodReady = env => env.PROD_HUB === 'on' && !!env.CAPACITY_BOARD_URL && !!env.EDGE_PRODUCTION_KEY;

async function notifyHooks(env, deps) {
  let push = null;
  if (env.VAPID_PRIVATE_JWK) {
    const ctx = { vapid: await loadVapid(env.VAPID_PRIVATE_JWK), budget: MAX_DEVICES, failed: 0 };
    push = (memberId, msg, key) => deliver(env, deps, ctx, key, memberId, msg, null);
  }
  return { notify: (row, p, taskId) => notifyRow(env, deps, row, p, taskId, push) };
}

// After the response: this job's card / push goes out now, not at the next cron (metered on its own).
async function notifyAfter(rawEnv, deps, taskId) {
  const m = meter(rawEnv.DB);
  const env = Object.assign({}, rawEnv, { DB: m.db });
  try { await notifyNow(env, deps, taskId, await notifyHooks(env, deps)); }
  catch (e) { console.error('prod notify now: ' + (e && e.message)); }
  finally { try { await flush(rawEnv.DB, m.counts, deps.now()); } catch (e) { /* ignore */ } }
}

async function runProd(env, deps) {
  const out = {};
  try { out.sync = await syncQueue(env, deps); } catch (e) { out.sync = { error: String(e && e.message) }; console.error('prod sync: ' + (e && e.message)); }
  try { const n = await autoCloseDays(env.DB, deps.now()); if (n) out.autoClosed = n; } catch (e) { console.error('prod day close: ' + (e && e.message)); }
  // PH-7: Web Push for production events (same sender and budget as Task Hub alerts) + LINE cards (prodnotify.js)
  const hooks = await notifyHooks(env, deps);
  try { out.outbox = await drainOutbox(env, deps, hooks); } catch (e) { out.outbox = { error: String(e && e.message) }; console.error('prod outbox: ' + (e && e.message)); }
  try { const m = await morningSummary(env, deps); if (m) out.summary = m; } catch (e) { console.error('prod summary: ' + (e && e.message)); }
  try { const i = await maybeInventory(env, deps); if (i) out.inventory = i; } catch (e) { console.error('prod inventory: ' + (e && e.message)); }
  const now = deps.now();
  if (new Date(now).getUTCMinutes() < 2) await pruneProd(env, now).catch(e => console.error('prod prune: ' + (e && e.message)));
  return out;
}

export async function runCron(cron, env, deps) {
  const push = !!(env.VAPID_PRIVATE_JWK && env.EDGE_NOTIFY_KEY && env.TASK_HUB_URL);
  const prod = prodReady(env) && cron !== DIGEST_CRON;
  if (!push && !prod) return { skipped: 'not configured' };
  const m = meter(env.DB);
  const menv = Object.assign({}, env, { DB: m.db });
  try {
    if (await brakeOn(menv.DB, deps.now())) return { skipped: 'write brake' };
    if (cron === DIGEST_CRON) return push ? await runDigest(menv, deps) : { skipped: 'not configured' };
    const out = push ? await runFeed(menv, deps) : {};
    if (prod) out.prod = await runProd(menv, deps);
    return out;
  } finally {
    try {
      const row = await flush(env.DB, m.counts, deps.now());
      await usageAlert(env, deps, row);
    } catch (e) { console.error('usage: ' + (e && e.message)); }
  }
}

// ---------------------------------------------------------------- browser routes

function deviceLabel(ua) {
  ua = String(ua || '');
  const os = /iPhone|iPad/.test(ua) ? (/iPad/.test(ua) ? 'iPad' : 'iPhone') : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'อุปกรณ์';
  const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return br ? os + ' · ' + br : os;
}

const ROUTES = {
  async '/push/me'(env, deps, memberId, body) {
    const rows = (await env.DB.prepare('SELECT id, endpoint, label, created_at, last_ok_at FROM devices WHERE member_id = ? ORDER BY created_at')
      .bind(memberId).all()).results || [];
    const p = await prefsFor(env.DB, memberId);
    return { devices: rows.map(r => ({ id: r.id, label: r.label, createdAt: r.created_at, lastOkAt: r.last_ok_at, current: r.endpoint === body.endpoint })),
      prefs: { assigned: p.assigned, digest: p.digest } };
  },

  async '/push/subscribe'(env, deps, memberId, body, req) {
    const s = body.subscription || {};
    const keys = s.keys || {};
    if (!allowedEndpoint(s.endpoint) || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string' ||
        keys.p256dh.length > 120 || keys.auth.length > 40) throw new HttpError(400, 'VALIDATION', 'ข้อมูลการสมัครรับแจ้งเตือนไม่ถูกต้อง');
    const now = deps.now();
    const id = b64u(crypto.getRandomValues(new Uint8Array(12)));
    await env.DB.prepare(`INSERT INTO devices (id, member_id, endpoint, p256dh, auth, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label`)
      .bind(id, memberId, s.endpoint, keys.p256dh, keys.auth, deviceLabel(req.headers.get('User-Agent')), now).run();
    const all = (await env.DB.prepare('SELECT id FROM devices WHERE member_id = ? ORDER BY created_at DESC').bind(memberId).all()).results || [];
    for (const extra of all.slice(MAX_DEVICES)) await env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(extra.id).run();
    return ROUTES['/push/me'](env, deps, memberId, { endpoint: s.endpoint });
  },

  async '/push/unsubscribe'(env, deps, memberId, body) {
    if (body.id) await env.DB.prepare('DELETE FROM devices WHERE id = ? AND member_id = ?').bind(String(body.id), memberId).run();
    else if (body.endpoint) await env.DB.prepare('DELETE FROM devices WHERE endpoint = ? AND member_id = ?').bind(String(body.endpoint), memberId).run();
    else throw new HttpError(400, 'VALIDATION', 'ไม่ระบุอุปกรณ์');
    return ROUTES['/push/me'](env, deps, memberId, body);
  },

  async '/push/prefs'(env, deps, memberId, body) {
    const p = await prefsFor(env.DB, memberId);
    const assigned = typeof body.assigned === 'boolean' ? body.assigned : p.assigned;
    const digest = typeof body.digest === 'boolean' ? body.digest : p.digest;
    await env.DB.prepare(`INSERT INTO prefs (member_id, assigned, digest, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(member_id) DO UPDATE SET assigned = excluded.assigned, digest = excluded.digest, updated_at = excluded.updated_at`)
      .bind(memberId, assigned ? 1 : 0, digest ? 1 : 0, deps.now()).run();
    return { prefs: { assigned, digest } };
  },

  async '/push/test'(env, deps, memberId) {
    const now = deps.now();
    const p = await prefsFor(env.DB, memberId);
    if (p.lastTestAt && now - p.lastTestAt < 30000) throw new HttpError(429, 'RATE_LIMITED', 'เพิ่งส่งทดสอบไป รอสักครู่แล้วลองใหม่');
    await env.DB.prepare(`INSERT INTO prefs (member_id, last_test_at) VALUES (?, ?) ON CONFLICT(member_id) DO UPDATE SET last_test_at = excluded.last_test_at`)
      .bind(memberId, now).run();
    const ctx = { vapid: await loadVapid(env.VAPID_PRIVATE_JWK), budget: MAX_DEVICES, failed: 0 };
    const sent = await deliver(env, deps, ctx, 'test:' + memberId + ':' + now, memberId, TEST_MESSAGE, null);
    return { sent, failed: ctx.failed };
  }
};

const PROD_ROUTES = {
  async '/prod/me'(env, deps, memberId, body, req, me) {
    const out = await myDay(env.DB, memberId, deps.now());
    if (me.exec || (out.roles && out.roles.traffic)) out.roles = Object.assign({}, out.roles, { viewer: true }, me.exec ? { exec: true } : {});   // D-121 tab "งานรายคน" (no extra read)
    return out;
  },
  async '/prod/metrics'(env, deps, memberId, body, req, me) { return metrics(env.DB, me, deps.now()); },
  async '/prod/team'(env, deps, memberId, body, req, me) { return team(env.DB, me, deps.now()); },
  async '/prod/view'(env, deps, memberId, body, req, me) { return viewMember(env.DB, me, body, deps.now()); },
  async '/prod/override'(env, deps, memberId, body, req, me) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    return overrideFor(env.DB, me, body, deps.now());
  },
  async '/prod/day'(env, deps, memberId, body) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    return dayAction(env.DB, memberId, body, deps.now());
  },
  async '/prod/cleanup'(env, deps, memberId, body) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    const out = await cleanupSubmit(env.DB, memberId, body, deps.now());
    return Object.assign(out, { me: await myDay(env.DB, memberId, deps.now()) });
  },
  async '/prod/cleanup-list'(env, deps, memberId, body, req, me) { return cleanupList(env.DB, me, deps.now()); },
  async '/prod/cleanup-decide'(env, deps, memberId, body, req, me) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    const out = await cleanupDecide(env.DB, me, body, deps.now());
    return Object.assign(out, { list: await cleanupList(env.DB, me, deps.now()) });
  },
  async '/prod/capture'(env, deps, memberId, body) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    if (env.PROD_NOTION_WRITE === 'on' && !prodReady(env)) throw new HttpError(503, 'NOT_READY', 'ยังไม่ได้เชื่อม Capacity Board');
    const out = await captureCreate(env, deps, memberId, body);
    return Object.assign(out, { me: await myDay(env.DB, memberId, deps.now()) });
  },
  async '/prod/capture-decide'(env, deps, memberId, body, req, me) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    const out = await captureDecide(env.DB, me, body, deps.now());
    return Object.assign(out, { list: await cleanupList(env.DB, me, deps.now()) });
  },
  async '/prod/away'(env, deps, memberId, body) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    return awayAction(env.DB, memberId, body, deps.now());
  },
  async '/prod/transition'(env, deps, memberId, body, req, me) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    await requireOwnJob(env.DB, me, body);   // D-123
    // PH-10 (CC-5 ②, T43): Start on a task moved or closed in Notion a moment ago. Last sync older than
    // ~2 minutes → read this task live first (a move/close then refuses the Start as REASSIGNED / BAD_STATE).
    // Otherwise Start at once and check right after the answer (handleFetch), so the button stays fast.
    if (body.action === 'start' && typeof body.taskId === 'string' && !(await syncFresh(env.DB, deps.now()))) {
      await checkTask(env, deps, body.taskId).catch(e => console.error('start check: ' + (e && e.message)));
      body.checked = true;
    }
    return transition(env.DB, memberId, body, deps.now());
  },
  async '/prod/review-list'(env, deps, memberId) { return reviewList(env.DB, memberId, deps.now()); },
  async '/prod/deliver'(env, deps, memberId, body, req, me) {
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    const out = await deliverMany(env.DB, me, body, deps.now());
    return Object.assign(out, { list: await cleanupList(env.DB, me, deps.now()) });
  },
  async '/prod/history'(env, deps, memberId, body) { return history(env.DB, memberId, body); },
  async '/prod/summary'(env, deps, memberId, body) { return summary(env, deps, memberId, body); },
  async '/prod/sync-health'(env, deps, memberId) { return syncHealth(env, deps, memberId); },
  async '/prod/refresh'(env, deps, memberId) {
    if (!prodReady(env)) throw new HttpError(503, 'NOT_READY', 'ยังไม่ได้เชื่อม Capacity Board');
    if (await brakeOn(env.DB, deps.now())) throw new HttpError(503, 'WRITE_BRAKE', 'ระบบหยุดบันทึกชั่วคราว ดูงานได้ตามปกติ แจ้งผู้ดูแลแล้ว');
    return refreshNow(env, deps, memberId);
  }
};

export async function handleFetch(req, env, deps, ctx) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
  const m = meter(env.DB), after = [], checks = [];
  try {
    return await handleMetered(req, Object.assign({}, env, { DB: m.db }), deps, ctx, after, checks);
  } finally {
    try { await flush(env.DB, m.counts, deps.now()); } catch (e) { console.error('usage flush: ' + (e && e.message)); }
    for (const taskId of checks) {   // CC-5 ②: the live check after a fast Start (the answer has already gone)
      const job = checkTask(env, deps, taskId, { afterStart: true }).catch(e => console.error('start check: ' + (e && e.message)));
      if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
    }
    for (const taskId of after) {
      const job = notifyAfter(env, deps, taskId);
      if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
    }
  }
}

async function handleMetered(req, env, deps, ctx, after, checks) {
  const url = new URL(req.url);
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      const st = await env.DB.prepare('SELECT last_ok_at FROM feed_state WHERE id = 1').first();
      const out = { ok: true, feedLastOkAt: st ? st.last_ok_at : null };
      if (env.PROD_HUB === 'on') {   // staging / pilot: is the Notion sync configured and alive? (no details)
        const ps = await env.DB.prepare("SELECT value FROM prod_config WHERE key = 'sync.state'").first();
        let sync = {};
        try { sync = ps ? JSON.parse(ps.value) : {}; } catch (e) { /* ignore */ }
        out.prod = { ready: prodReady(env), syncOkAt: sync.okAt || null, syncFailing: !!sync.error };
      }
      return json(env, 200, out);
    }
    if (req.method === 'GET' && url.pathname === '/push/config') {
      if (!env.VAPID_PRIVATE_JWK) throw new HttpError(503, 'NOT_READY', 'ระบบแจ้งเตือนยังไม่พร้อม');
      return json(env, 200, { ok: true, data: { publicKey: (await loadVapid(env.VAPID_PRIVATE_JWK)).publicKey } });
    }
    if (url.pathname === '/line/webhook') return handleLineWebhook(req, env, deps, ctx);   // LINE servers, signature-checked, no browser CORS
    const route = ROUTES[url.pathname] || LINE_ROUTES[url.pathname] || (env.PROD_HUB === 'on' ? PROD_ROUTES[url.pathname] : null);
    if (!route || req.method !== 'POST') throw new HttpError(404, 'NOT_FOUND', 'not found');
    const origin = req.headers.get('Origin');
    if (origin && origin !== env.HUB_ORIGIN) throw new HttpError(403, 'FORBIDDEN', 'เว็บนี้เรียกระบบแจ้งเตือนไม่ได้');
    const raw = await req.text();
    if (raw.length > 8192) throw new HttpError(413, 'VALIDATION', 'request too large');
    let body;
    try { body = JSON.parse(raw); } catch (e) { throw new HttpError(400, 'VALIDATION', 'invalid JSON'); }
    if (!body || typeof body !== 'object') throw new HttpError(400, 'VALIDATION', 'invalid JSON');
    const me = await authenticate(env, deps, body.session);
    // PH-9: Production Hub only for people ticked on user-admin.html — switched on at pilot
    // (prod_config 'access.production' = 'on') once Task Hub knows the tool; one keyed read, only when not ticked.
    if (!me.prod && PROD_ROUTES[url.pathname] === route) {
      const g = await env.DB.prepare("SELECT value FROM prod_config WHERE key = 'access.production'").first();
      if (g && g.value === 'on') throw new HttpError(403, 'FORBIDDEN', 'ยังไม่ได้รับสิทธิ์ใช้ Production Hub · ขอให้ผู้ดูแลเปิดสิทธิ์ในหน้า จัดการผู้ใช้');
    }
    const data = await route(env, deps, me.memberId, body, req, me);
    if ((url.pathname === '/prod/transition' || url.pathname === '/prod/override') && after && body.taskId && (env.PROD_LINE === 'on' || env.VAPID_PRIVATE_JWK)) after.push(String(body.taskId));   // D-116: tell people now
    if (url.pathname === '/prod/transition' && checks && body.action === 'start' && !body.checked && typeof body.taskId === 'string') checks.push(body.taskId);
    return json(env, 200, { ok: true, data });
  } catch (e) {
    if (e instanceof HttpError || (e && e.isRouteError)) return json(env, e.status, { ok: false, error: { code: e.code, message: e.message } });
    if (e instanceof ProdError) return json(env, e.status, { ok: false, error: Object.assign({ code: e.code, message: e.message }, e.extra || {}) });
    console.error('gem-edge error: ' + (e && e.message));
    return json(env, 500, { ok: false, error: { code: 'INTERNAL', message: 'เกิดข้อผิดพลาดภายในระบบ' } });
  }
}

const liveDeps = { fetch: (u, i) => fetch(u, i), now: () => Date.now(), sleep: ms => new Promise(r => setTimeout(r, ms)) };

export default {
  fetch: (req, env, ctx) => handleFetch(req, env, liveDeps, ctx),
  scheduled: (event, env, ctx) => { ctx.waitUntil(runCron(event.cron, env, liveDeps)); }
};
