// PH-9 / D-121: "งานรายคน" — COO / CEO / PM / Traffic pick a graphic and see that person's
// "งานของฉัน" exactly as they see it, read-only. No acting on someone's behalf here (history must
// carry the real presser's name): changing a job for someone goes through override, with a reason.
// Frugal (D-107): the list is one grouped count + the day rows of today; a person's page is read
// only when picked.

import { rolesOf, override, ProdError } from './production.js';
import { myDay, bkkDay } from './prodday.js';

const OPEN = ['queued', 'active', 'blocked', 'in_review', 'revision'];
const idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(s);

// COO / CEO (Executive in Task Hub) or PM / Traffic (prod_config role.traffic).
export async function isViewer(db, me) {
  if (me && me.exec) return true;
  return (await rolesOf(db, me.memberId)).traffic;
}
async function requireViewer(db, me) {
  if (!(await isViewer(db, me))) throw new ProdError(403, 'FORBIDDEN', 'หน้านี้สำหรับ COO / CEO / PM / Traffic');
}

export async function team(db, me, now) {
  await requireViewer(db, me);
  const day = bkkDay(now);
  const ph = OPEN.map(() => '?').join(', ');
  const counts = (await db.prepare(`SELECT member_id, state, COUNT(*) AS n FROM prod_execution WHERE state IN (${ph}) GROUP BY member_id, state LIMIT 500`)
    .bind(...OPEN).all()).results || [];
  const people = {};
  for (const c of counts) {
    const p = people[c.member_id] || (people[c.member_id] = { memberId: c.member_id, name: '', queued: 0, active: 0, blocked: 0, review: 0, started: false });
    if (c.state === 'in_review') p.review += c.n; else if (c.state === 'revision') p.active += c.n; else p[c.state] += c.n;
  }
  const ids = Object.keys(people).slice(0, 60);
  if (!ids.length) return { people: [] };
  const ip = ids.map(() => '?').join(', ');
  const names = (await db.prepare(`SELECT member_id, MAX(assignee) AS name FROM prod_task_cache WHERE member_id IN (${ip}) GROUP BY member_id`).bind(...ids).all()).results || [];
  names.forEach(r => { if (people[r.member_id]) people[r.member_id].name = String(r.name || '').slice(0, 40); });
  const days = (await db.prepare(`SELECT member_id, started_at, skipped_at FROM prod_member_day WHERE member_id IN (${ip}) AND day = ?`).bind(...ids, day).all()).results || [];
  days.forEach(r => { if (people[r.member_id]) people[r.member_id].started = !!(r.started_at || r.skipped_at); });
  const away = (await db.prepare('SELECT member_id, kind, part, start_hm, end_hm FROM prod_away WHERE day = ? AND cancelled_at IS NULL LIMIT 200').bind(day).all()).results || [];
  away.forEach(a => {
    const p = people[a.member_id];
    if (!p) return;
    const t = a.kind === 'meeting' ? 'ประชุม ' + (a.start_hm || '') + (a.end_hm ? '–' + a.end_hm : '') : a.part === 'am' ? 'ลาเช้า' : a.part === 'pm' ? 'ลาบ่าย' : 'ลาทั้งวัน';
    p.away = p.away ? p.away + ' · ' + t.trim() : t.trim();
  });
  // Left-edge colour = the Capacity Board colour (stored PH-5 snapshot, one read; no colour if none yet).
  const snap = await db.prepare("SELECT value FROM prod_config WHERE key = 'capacity.snap'").first();
  try {
    const s = snap ? JSON.parse(snap.value).snap : null;
    if (s && s.people) Object.values(s.people).forEach(x => { if (x.memberId && people[x.memberId]) people[x.memberId].flag = x.flag; });
  } catch (e) { /* no colour */ }
  return { people: Object.values(people).filter(p => p.name).sort((a, b) => a.name.localeCompare(b.name, 'th')) };
}

export async function viewMember(db, me, body, now) {
  await requireViewer(db, me);
  const id = body && body.memberId;
  if (!idOk(id)) throw new ProdError(400, 'VALIDATION', 'เลือกคนที่จะดู');
  const has = await db.prepare('SELECT 1 FROM prod_execution WHERE member_id = ? LIMIT 1').bind(id).first();
  if (!has) throw new ProdError(404, 'NOT_FOUND', 'ไม่พบงานของคนนี้ในระบบผลิต');
  const out = await myDay(db, id, now);
  out.roles = {};          // the page is drawn as the graphic sees it, never with the viewer's tabs
  out.viewOnly = true;
  return out;
}

// PH-9 (D-122): change one job for its graphic, with a reason. Answers with that person's page as it
// is now, so the screen updates from this one call (no second load).
export async function overrideFor(db, me, body, now) {
  await requireViewer(db, me);
  const done = await override(db, me, body, now);
  const page = await viewMember(db, me, { memberId: body.memberId }, now);
  return { done, page };
}
