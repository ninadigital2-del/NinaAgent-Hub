// PH-5 (13 §8, D-120): what the Capacity Board needs to show the pilot graphics from Production Hub,
// plus the new count for everyone (shadow run §8.4). Built from D1 only, sent with the prodQueue call
// that already runs every 2 minutes, so the board page itself makes no extra call (FE: fast + frugal).
//
// Count (C1–C8): open Notion tasks with a graphic · date = Scheduled Date, else Due Date · no date →
// not counted, shown as "ไม่มีวันที่ n" · counted when date ≥ today − 14 (no future cap) · states
// queued / active / blocked / in_review / revision or no execution yet · approved → "รอ PM ส่งมอบ".
// Pilot graphics = member ids in prod_config `capacity.pilot` (comma or newline separated).

const DAY = 86400000;
const COUNTED = { queued: 1, active: 1, blocked: 1, in_review: 1, revision: 1 };
const REASON = { brief: 'รอบรีฟ', client_file: 'รอไฟล์ลูกค้า', pm_answer: 'รอคำตอบ PM', other: 'รอข้อมูล' };
const bkkDay = t => new Date(t + 7 * 3600 * 1000).toISOString().slice(0, 10);
export const flagOf = n => (n > 8 ? 'red' : n > 3 ? 'amber' : 'green');

export async function pilotIds(db) {
  const r = await db.prepare("SELECT value FROM prod_config WHERE key = 'capacity.pilot'").first();
  return r ? String(r.value).split(/[\s,]+/).filter(Boolean) : [];
}

export async function capacitySnapshot(db, now) {
  const today = bkkDay(now), from = bkkDay(now - 14 * DAY), to = bkkDay(now + 7 * DAY);
  const pilot = new Set(await pilotIds(db));
  const rows = (await db.prepare(`/* scan-ok: PH-5 snapshot, rebuilt only when something changed */ SELECT c.task_id, c.member_id, c.assignee, c.due_date, c.scheduled_date, c.title, c.brand, c.job_number,
      e.state, e.review_round, e.updated_at, e.last_submitted_at
    FROM prod_task_cache c LEFT JOIN prod_execution e ON e.task_id = c.task_id
    WHERE c.status IS NULL OR c.status <> 'Done' LIMIT 3000`).all()).results || [];
  const blocks = {};
  if (pilot.size) {
    const b = (await db.prepare('SELECT task_id, reason_code, note FROM prod_blockers WHERE closed_at IS NULL LIMIT 500').all()).results || [];
    b.forEach(x => { blocks[x.task_id] = (REASON[x.reason_code] || 'รอข้อมูล') + (x.note ? ' · ' + String(x.note).slice(0, 60) : ''); });
  }
  const away = {};
  if (pilot.size) {
    const a = (await db.prepare('SELECT member_id, kind, part, start_hm, end_hm FROM prod_away WHERE day = ? AND cancelled_at IS NULL LIMIT 200').bind(today).all()).results || [];
    a.forEach(x => {
      const t = x.kind === 'meeting' ? 'ประชุม ' + (x.start_hm || '') + (x.end_hm ? '–' + x.end_hm : '')
        : x.part === 'am' ? 'ลาเช้า' : x.part === 'pm' ? 'ลาบ่าย' : 'ลาทั้งวัน';
      (away[x.member_id] = away[x.member_id] || []).push(t.trim());
    });
  }
  const people = {};
  for (const r of rows) {
    const name = String(r.assignee || '').trim();
    if (!name) continue;
    const p = people[name] || (people[name] = { memberId: r.member_id || '', n: 0, noDate: 0, toDeliver: 0 });
    const st = r.state || '';
    if (st === 'delivered' || st === 'closed') continue;
    if (st === 'approved') { p.toDeliver++; continue; }
    if (st && !COUNTED[st]) continue;
    const d = String(r.scheduled_date || r.due_date || '').slice(0, 10);
    if (!d) { p.noDate++; continue; }
    if (d >= from) p.n++;
    if (pilot.has(r.member_id) && d >= from && d <= to) {
      const s = st || 'queued';
      (p.tasks = p.tasks || []).push({ id: r.task_id, t: r.title || '', b: r.brand || '', j: r.job_number || '', d, s,
        r: r.review_round || 0, at: s === 'in_review' ? r.last_submitted_at || r.updated_at : r.updated_at || null,
        why: s === 'blocked' ? blocks[r.task_id] || 'รอข้อมูล' : '' });
    }
  }
  const out = { at: now, day: today, pilot: [], people };
  for (const [name, p] of Object.entries(people)) {
    p.flag = flagOf(p.n);
    if (pilot.has(p.memberId)) {
      out.pilot.push(name);
      p.tasks = (p.tasks || []).sort((a, b) => a.d.localeCompare(b.d));
      if (away[p.memberId]) p.away = away[p.memberId];
    } else delete p.tasks;
  }
  return out;
}

// Rebuilt only when a press happened (prod_events), someone marked leave (prod_away), the last sync
// changed the task list (`dirty`), the day turned, or 30 minutes passed; otherwise the stored copy
// is sent again (two cheap reads per round instead of reading every task — D-107 FE-3).
const REBUILD_MS = 30 * 60000;
export async function currentSnapshot(db, now, dirty) {
  const f = await db.prepare('SELECT (SELECT MAX(id) FROM prod_events) AS ev, (SELECT MAX(id) FROM prod_away) AS aw').first();
  const key = (f ? (f.ev || 0) + ':' + (f.aw || 0) : '') + ':' + bkkDay(now);
  const cur = await db.prepare("SELECT value FROM prod_config WHERE key = 'capacity.snap'").first();
  let old = null;
  try { old = cur ? JSON.parse(cur.value) : null; } catch (e) { old = null; }
  if (!dirty && old && old.key === key && now - old.snap.at < REBUILD_MS) return old.snap;
  const snap = await capacitySnapshot(db, now);
  await db.prepare("INSERT INTO prod_config (key, value) VALUES ('capacity.snap', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify({ key, snap })).run();
  return snap;
}

// §8.4: the board sends back the sheet count it showed (last value of the day per person);
// keep old + new side by side per day in `capacity.shadow.<day>` for the 10-working-day check.
export async function saveShadow(db, snap, shadow) {
  if (!shadow || typeof shadow !== 'object' || shadow.day !== snap.day || !shadow.old || typeof shadow.old !== 'object') return false;
  const day = {};
  for (const [name, old] of Object.entries(shadow.old).slice(0, 40)) {
    const o = Number(old);
    if (!Number.isFinite(o)) continue;
    const p = snap.people[name];
    const n = p ? p.n : 0;
    day[String(name).slice(0, 40)] = { old: o, new: n, oldFlag: flagOf(o), newFlag: flagOf(n) };
  }
  if (!Object.keys(day).length) return false;
  await db.prepare('INSERT INTO prod_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind('capacity.shadow.' + snap.day, JSON.stringify(day)).run();
  return true;
}
