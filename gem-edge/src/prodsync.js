// Production Hub PH-2 — Notion ↔ D1 (13 §15.2, §14.3 · D-087, D-095, D-104, D-107).
//
//   syncQueue    Notion → D1. Every 2 minutes asks the Capacity Board (prodQueue,
//                edge-production key) for production tasks edited since the last
//                run; once a Bangkok day it asks for all open ones (reconcile).
//                New / moved tasks go through assign(); Done or unassigned in
//                Notion closes the execution row (closeExternal).
//   drainOutbox  D1 → Notion. Sends prod_outbox rows in seq order per task
//                (CC-4) through prodLifecycle; retries with back-off; a newer
//                stage makes an older unsent one unnecessary. PROD_NOTION_WRITE
//                must be "on" — otherwise rows are closed as dry-run (staging).
//   summary      PM / traffic / reviewer view: counts per graphic + "ต้องจัดการ" (IR-4).
//   syncHealth   is the sync running, what is waiting, who is not mapped (IR-5).
//
// D-107: an idle round reads a handful of rows and writes nothing except the
// sync state every 10 minutes; every query is served by a key or an index.

import { assign, closeExternal, requeueMovedStart, rolesOf, ProdError } from './production.js';
import { b64u } from './webpush.js';
import { currentSnapshot, saveShadow } from './prodcapacity.js';

const OVERLAP_MS = 2 * 60 * 1000;       // Notion's last_edited_time is minute-precise
const STATE_EVERY_MS = 10 * 60 * 1000;  // idle: write the sync state at most this often
const CALLS_PER_RUN = 10;               // Notion writes per cron round (Apps Script quota)
const SUMMARY_STATES = ['queued', 'active', 'blocked', 'in_review', 'revision', 'approved'];

const bkkDay = t => new Date(t + 7 * 3600 * 1000).toISOString().slice(0, 10);

async function rid(prefix, text) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return prefix + b64u(h.slice(0, 18));
}

export async function capacityBoard(env, deps, body) {
  const res = await deps.fetch(env.CAPACITY_BOARD_URL, { method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ agentKey: env.EDGE_PRODUCTION_KEY }, body)) });
  try { return await res.json(); } catch (e) { return { ok: false, error: 'Capacity Board ตอบกลับไม่ถูกต้อง (HTTP ' + res.status + ')' }; }
}

// PH-8 step 1 (13 §18.2): a one-off, read-only inventory of the open rows in the 7 graphic sheets.
// Asked for by setting prod_config `inventory.request` (any value); the next cron run removes the
// request first (a slow or failed run is not repeated every 2 minutes), asks the Capacity Board,
// and keeps the answer in `inventory.last` (counts + the link to a new spreadsheet in the owner's Drive)
// and `inventory.jobs` (a compact copy of the list, for the review).
export async function maybeInventory(env, deps) {
  const db = env.DB;
  const req = await db.prepare("SELECT value FROM prod_config WHERE key = 'inventory.request'").first();
  if (!req) return null;
  await db.prepare("DELETE FROM prod_config WHERE key = 'inventory.request'").run();
  const res = await capacityBoard(env, deps, { action: 'prodInventory' }).catch(e => ({ ok: false, error: String(e && e.message || e) }));
  const ok = !!(res && res.ok);
  const last = { at: deps.now(), ok, url: ok ? String(res.url || '') : '', summary: ok ? res.summary || null : null,
    error: ok ? '' : String((res && res.error) || 'no answer').slice(0, 200) };
  await db.prepare("INSERT INTO prod_config (key, value) VALUES ('inventory.last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(last)).run();
  if (ok && Array.isArray(res.jobs)) await db.prepare("INSERT INTO prod_config (key, value) VALUES ('inventory.jobs', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(res.jobs.slice(0, 2000))).run();
  return { ok, jobs: ok && res.summary ? res.summary.jobs : 0 };
}

const FRESH_MS = 150000;   // 2-minute cron + a little slack
async function readState(db) {
  const r = await db.prepare("SELECT value FROM prod_config WHERE key = 'sync.state'").first();
  try { return r ? JSON.parse(r.value) : {}; } catch (e) { return {}; }
}
function writeState(db, st) {
  return db.prepare("INSERT INTO prod_config (key, value) VALUES ('sync.state', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(st)).run();
}

// ---------------------------------------------------------------- Notion → D1

export async function syncQueue(env, deps) {
  const db = env.DB, now = deps.now(), today = bkkDay(now);
  const st = await readState(db);
  const first = !st.since;
  const full = first || st.fullDay !== today;
  // PH-5: the board's pilot cards ride along with this call (no extra request); a failure here never stops the sync.
  const snap = await currentSnapshot(db, now, !!st.capDirty).catch(e => { console.error('capacity snapshot: ' + (e && e.message)); return null; });
  const res = await capacityBoard(env, deps, Object.assign({ action: 'prodQueue', since: full ? '' : new Date(Date.parse(st.since) - OVERLAP_MS).toISOString() },
    snap ? { capacity: Object.assign({}, snap, { src: env.PROD_NOTION_WRITE === 'on' ? 'production' : 'staging' }) } : {}))
    .catch(e => ({ ok: false, error: String(e && e.message || e) }));
  if (snap && res && res.ok && res.shadow) await saveShadow(db, snap, res.shadow).catch(e => console.error('capacity shadow: ' + (e && e.message)));
  if (!res || !res.ok || !Array.isArray(res.tasks)) {
    st.error = String((res && res.error) || 'no answer').slice(0, 200);
    st.fails = (st.fails || 0) + 1;
    st.errorAt = now;
    await writeState(db, st);
    return { error: st.error };
  }
  const out = { full, seen: res.tasks.length, added: 0, moved: 0, closed: 0, failed: 0 };
  for (const t of res.tasks) {
    try { await syncOne(db, t, { full, first, today, now, out }); }
    catch (e) { out.failed++; console.error('sync ' + t.taskId + ': ' + (e && e.message)); }
  }
  if (full) {
    // Reconcile: anything the full list no longer has (deleted, Done or unassigned without an edit we saw).
    const gone = (await db.prepare('SELECT task_id FROM prod_task_cache WHERE full_day < ? LIMIT 200').bind(today).all()).results || [];
    for (const g of gone) {
      await db.prepare('DELETE FROM prod_task_cache WHERE task_id = ?').bind(g.task_id).run();
      await closeExternal(db, { requestId: await rid('x-', g.task_id + ':missing:' + today), taskId: g.task_id, to: 'closed', reason: 'missing' }, now)
        .catch(e => { out.failed++; console.error('reconcile ' + g.task_id + ': ' + (e && e.message)); });
      out.closed++;
    }
  }
  // D-109: PM names for "ใครสั่ง" ("+ งานแทรก"), sent with the daily full list; written only when changed.
  if (full && Array.isArray(res.pms)) {
    const pms = res.pms.map(x => String(x).slice(0, 70)).filter(x => /^PM - /.test(x)).slice(0, 40).join('\n');
    const cur = await db.prepare("SELECT value FROM prod_config WHERE key = 'pm.list'").first();
    if (pms && (!cur || cur.value !== pms)) {
      await db.prepare("INSERT INTO prod_config (key, value) VALUES ('pm.list', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(pms).run();
    }
  }
  // A change-only round sees just the tasks it got back: keep earlier names until the next full sync.
  const names = new Set(full ? [] : String(st.unmapped || '').split(',').filter(Boolean));
  (res.unmapped || []).forEach(x => names.add(String(x).slice(0, 40)));
  const unmapped = [...names].slice(0, 20).join(',');
  const busy = out.added || out.moved || out.closed || out.failed;
  // capDirty: the task list changed, so the next round rebuilds the board snapshot (PH-5).
  if (full || busy || st.error || st.capDirty || unmapped !== (st.unmapped || '') || !st.okAt || now - st.okAt >= STATE_EVERY_MS) {
    await writeState(db, Object.assign({ since: res.now, okAt: now, fullDay: full ? today : st.fullDay, unmapped, fails: 0 }, busy ? { capDirty: 1 } : {}));
  }
  return out;
}

async function syncOne(db, t, { full, first, today, now, out }) {
  if (typeof t.taskId !== 'string' || !/^[A-Za-z0-9-]{6,64}$/.test(t.taskId)) return;
  const removed = !t.assignee || t.status === 'Done' || t.archived;
  if (removed) {
    await db.prepare('DELETE FROM prod_task_cache WHERE task_id = ?').bind(t.taskId).run();
    const to = t.status === 'Done' ? 'delivered' : 'closed';
    const r = await closeExternal(db, { requestId: await rid('x-', t.taskId + ':' + to + ':' + (t.edited || '')), taskId: t.taskId, to,
      reason: t.status === 'Done' ? 'notion_done' : t.archived ? 'deleted' : 'unassigned' }, now);
    if (r && (r.state === to)) out.closed++;
    return;
  }
  const s = (v, n) => (v == null ? null : String(v).slice(0, n));
  // Unchanged page (same last_edited_time) = no write, except the daily full sync marks it as seen
  // and a graphic who could not be matched before and can be now.
  await db.prepare(`INSERT INTO prod_task_cache (task_id, member_id, assignee, status, due_date, scheduled_date, brief_ok, work_type,
      job_number, title, brand, pm, edited_at, full_day, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(task_id) DO UPDATE SET member_id = excluded.member_id, assignee = excluded.assignee, status = excluded.status,
      due_date = excluded.due_date, scheduled_date = excluded.scheduled_date, brief_ok = excluded.brief_ok, work_type = excluded.work_type,
      job_number = excluded.job_number, title = excluded.title, brand = excluded.brand, pm = excluded.pm, edited_at = excluded.edited_at,
      full_day = CASE WHEN ? THEN excluded.full_day ELSE prod_task_cache.full_day END, synced_at = excluded.synced_at
    WHERE prod_task_cache.edited_at IS NOT excluded.edited_at OR prod_task_cache.member_id IS NOT excluded.member_id
      OR (? AND prod_task_cache.full_day IS NOT excluded.full_day)`)
    .bind(t.taskId, s(t.memberId, 64) || '', s(t.assignee, 60), s(t.status, 40), s(t.dueDate, 30), s(t.scheduledDate, 30), t.briefOk ? 1 : 0,
      s(t.workType, 80), s(t.jobNumber, 40), s(t.title, 120), s(t.brand, 40), s(t.pm, 80), s(t.edited, 40), today, now, full ? 1 : 0, full ? 1 : 0).run();
  if (!t.memberId) return; // graphic not in GEM Team Member: shown in sync-health, no execution row
  const ex = await db.prepare('SELECT member_id, state FROM prod_execution WHERE task_id = ?').bind(t.taskId).first();
  if (ex && ex.member_id === t.memberId && ex.state !== 'closed') return;
  await assign(db, { requestId: await rid('a-', t.taskId + ':' + t.memberId + ':' + (t.edited || '')), taskId: t.taskId, memberId: t.memberId,
    actorId: 'notion', quiet: first }, now);
  if (ex) out.moved++; else out.added++;
}

// PH-10 (13 §CC-5, T43): one task, read live from Notion through the Capacity Board, applied like a sync row
// (moved → moved here, Done / unassigned / deleted → closed). Used when a graphic presses Start.
// Returns { checked, moved, closed } or { error } — a failure never blocks the graphic's work.
export async function checkTask(env, deps, taskId, opt) {
  const res = await capacityBoard(env, deps, { action: 'prodTaskCheck', taskId }).catch(e => ({ ok: false, error: String(e && e.message || e) }));
  if (!res || !res.ok || !res.task || res.task.taskId.replace(/-/g, '') !== String(taskId).replace(/-/g, '')) {
    return { error: String((res && res.error) || 'no answer').slice(0, 200) };
  }
  const now = deps.now();
  const out = { checked: 1, added: 0, moved: 0, closed: 0, failed: 0 };
  const before = await env.DB.prepare('SELECT member_id, state FROM prod_execution WHERE task_id = ?').bind(taskId).first();
  // The Worker's task ids are Notion's (with dashes): keep its own spelling so the row is the same one.
  await syncOne(env.DB, Object.assign({}, res.task, { taskId }), { full: false, first: false, today: bkkDay(now), now, out });
  if (opt && opt.afterStart && out.moved && before && before.state === 'active') {
    await requeueMovedStart(env.DB, { requestId: await rid('m-', taskId + ':' + now), taskId }, now);
  }
  return out;
}

// Is the last Notion sync recent enough to press Start without asking first? (cron runs every 2 minutes)
export async function syncFresh(db, now) {
  const st = await readState(db);
  return !!st.okAt && now - st.okAt <= FRESH_MS && !st.error;
}

// ---------------------------------------------------------------- D1 → Notion

export async function drainOutbox(env, deps, hooks) {
  const db = env.DB, now = deps.now();
  const due = (await db.prepare('SELECT task_id FROM prod_outbox WHERE done_at IS NULL AND next_at <= ? ORDER BY next_at LIMIT 50').bind(now).all()).results || [];
  const out = { sent: 0, skipped: 0, retry: 0, failed: 0 };
  if (!due.length) return out;
  const write = env.PROD_NOTION_WRITE === 'on';
  let calls = 0;
  const done = (id, error, conflict) => db.prepare('UPDATE prod_outbox SET done_at = ?, error = ?, conflict = ? WHERE id = ?')
    .bind(now, error || null, conflict ? 1 : 0, id).run();
  for (const taskId of [...new Set(due.map(r => r.task_id))]) {
    const rows = (await db.prepare(`SELECT id, kind, seq, payload_json, attempts, event_id, next_at FROM prod_outbox
      WHERE task_id = ? AND done_at IS NULL ORDER BY seq LIMIT 20`).bind(taskId).all()).results || [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.next_at > now) break;                         // an earlier row is waiting to retry: keep the order
      const p = JSON.parse(r.payload_json);
      if (r.kind === 'notify') {                          // PH-7: LINE card to the reviewer / Web Push (prodnotify.js)
        if (!hooks || !hooks.notify) { await done(r.id, 'skipped: notify off'); out.skipped++; continue; }
        let st;
        try { st = await hooks.notify(r, p, taskId); } catch (e) { st = 'error: ' + String(e && e.message).slice(0, 80); }
        await done(r.id, st); out.notified = (out.notified || 0) + 1; continue;
      }
      if (r.kind === 'stage' && rows.slice(i + 1).some(x => x.kind === 'stage')) { await done(r.id, 'superseded'); out.skipped++; continue; }
      if (!write) { await done(r.id, 'dry-run'); out.skipped++; continue; }
      if (calls >= CALLS_PER_RUN) return out;
      calls++;
      const res = await capacityBoard(env, deps, { action: 'prodLifecycle', taskId, eventId: r.event_id,
        status: r.kind === 'lifecycle' ? p.status : undefined, stage: r.kind === 'stage' ? p.stage : undefined,
        due: r.kind === 'due' ? p.due : undefined, unassign: r.kind === 'unassign' ? true : undefined })
        .catch(e => ({ ok: false, error: String(e && e.message || e) }));
      if (res && res.ok) { await done(r.id, res.conflict || null, res.status === 'conflict'); out.sent++; continue; }
      if (res && res.permanent) { await done(r.id, String(res.error).slice(0, 200)); out.failed++; continue; }
      const mins = Math.min(60, 2 ** r.attempts);
      await db.prepare('UPDATE prod_outbox SET attempts = attempts + 1, next_at = ?, error = ? WHERE id = ?')
        .bind(now + mins * 60000, String((res && res.error) || 'no answer').slice(0, 200), r.id).run();
      out.retry++;
      break;
    }
  }
  return out;
}

// Right after a press on the web (submit → card to the CD, approve → Web Push to the team): send this
// job's notify rows now instead of waiting for the 2-minute cron. Same rows, same keys: if the cron
// gets there too, the per-person claim in prodnotify.js (events.event_key) stops a second card.
export async function notifyNow(env, deps, taskId, hooks) {
  const db = env.DB, now = deps.now();
  const rows = (await db.prepare(`SELECT id, kind, seq, payload_json, attempts, event_id, next_at FROM prod_outbox
    WHERE task_id = ? AND done_at IS NULL ORDER BY seq LIMIT 20`).bind(taskId).all()).results || [];
  let n = 0;
  for (const r of rows) {
    if (r.kind !== 'notify') continue;
    let st;
    try { st = await hooks.notify(r, JSON.parse(r.payload_json), taskId); } catch (e) { st = 'error: ' + String(e && e.message).slice(0, 80); }
    await db.prepare('UPDATE prod_outbox SET done_at = ?, error = ? WHERE id = ? AND done_at IS NULL').bind(now, st, r.id).run();
    n++;
  }
  return n;
}

export async function pruneProd(env, now) {
  const old = now - 30 * 86400000;
  await env.DB.prepare('DELETE FROM prod_outbox WHERE done_at < ?').bind(old).run();
}

// ---------------------------------------------------------------- reads for PM / traffic / reviewer / COO

async function requireOverview(db, memberId) {
  const r = await rolesOf(db, memberId);
  if (r.reviewer || r.traffic) return;
  const a = await db.prepare("SELECT value FROM prod_config WHERE key = 'alert.members'").first();
  if (a && a.value.split(',').map(s => s.trim()).indexOf(memberId) !== -1) return;
  throw new ProdError(403, 'FORBIDDEN', 'หน้านี้สำหรับ PM / Traffic / ผู้ตรวจ');
}

// IR-4: counts per graphic + the list that needs someone, with the shared filters (IR-9).
export async function summary(env, deps, memberId, body) {
  const db = env.DB;
  await requireOverview(db, memberId);
  const ph = SUMMARY_STATES.map(() => '?').join(', ');
  const rows = (await db.prepare(`SELECT e.task_id, e.member_id, e.state, e.review_round, e.updated_at, e.last_submitted_at,
      c.assignee, c.title, c.job_number, c.due_date, c.brief_ok, c.brand, c.pm
    FROM prod_execution e LEFT JOIN prod_task_cache c ON c.task_id = e.task_id
    WHERE e.state IN (${ph}) LIMIT 500`).bind(...SUMMARY_STATES).all()).results || [];
  const f = k => (typeof body[k] === 'string' ? body[k].trim().toLowerCase() : '');
  const brand = f('brand'), pm = f('pm'), who = f('assignee'), from = f('from'), to = f('to');
  const keep = rows.filter(r => (!brand || String(r.brand || '').toLowerCase() === brand)
    && (!pm || String(r.pm || '').toLowerCase().indexOf(pm) !== -1)
    && (!who || r.member_id.toLowerCase() === who || String(r.assignee || '').toLowerCase() === who)
    && (!from || (r.due_date && r.due_date.slice(0, 10) >= from)) && (!to || (r.due_date && r.due_date.slice(0, 10) <= to)));
  const tomorrow = bkkDay(deps.now() + 86400000);
  const people = {};
  const attention = [];
  for (const r of keep) {
    const p = people[r.member_id] || (people[r.member_id] = { memberId: r.member_id, assignee: r.assignee || '', counts: {} });
    p.counts[r.state] = (p.counts[r.state] || 0) + 1;
    const item = kind => attention.push({ kind, taskId: r.task_id, title: r.title || '', jobNumber: r.job_number || '', assignee: r.assignee || '',
      state: r.state, due: r.due_date || '', brand: r.brand || '', pm: r.pm || '', round: r.review_round, since: r.updated_at });
    if (r.state === 'blocked' || r.state === 'revision' || r.state === 'in_review') item(r.state);
    if (r.state === 'approved') item('to_deliver');
    if (r.state !== 'approved' && r.state !== 'in_review' && r.due_date && r.due_date.slice(0, 10) <= tomorrow) item('at_risk');
    if (r.state === 'queued' && !r.brief_ok) item('no_brief');
  }
  attention.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  return { people: Object.values(people), attention: attention.slice(0, 200), total: keep.length, generatedAt: deps.now() };
}

// IR-5: is Notion sync alive, what is waiting to be written, which graphics are not mapped.
export async function syncHealth(env, deps, memberId) {
  const db = env.DB;
  await requireOverview(db, memberId);
  const st = await readState(db);
  const ob = await db.prepare(`SELECT COUNT(*) AS n, SUM(CASE WHEN attempts > 0 THEN 1 ELSE 0 END) AS retrying, MIN(next_at) AS oldest
    FROM prod_outbox WHERE done_at IS NULL`).first();
  const now = deps.now();
  return { lastOkAt: st.okAt || null, lagMin: st.okAt ? Math.round((now - st.okAt) / 60000) : null, lastFullDay: st.fullDay || null,
    lastError: st.error || null, failCount: st.fails || 0, unmapped: st.unmapped ? st.unmapped.split(',') : [],
    outbox: { pending: ob ? ob.n : 0, retrying: ob ? ob.retrying || 0 : 0, oldestDueAt: ob ? ob.oldest : null },
    notionWrite: env.PROD_NOTION_WRITE === 'on' };
}

// The traffic "รีเฟรช" button: pull from Notion now instead of waiting for the next 2-minute round.
export async function refreshNow(env, deps, memberId) {
  const r = await rolesOf(env.DB, memberId);
  if (!r.traffic) throw new ProdError(403, 'FORBIDDEN', 'เฉพาะ PM / Traffic');
  return syncQueue(env, deps);
}
