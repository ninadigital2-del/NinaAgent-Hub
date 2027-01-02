// PH-9 (13 §18.5): the pilot Go / No-go numbers for COO / CEO. Built from D1 only, once when the tab
// opens (no auto refresh), this week and last week in one answer so switching costs nothing (D-107).
// Weeks are Monday–Sunday, Bangkok time.

import { ProdError } from './production.js';
import { pilotIds } from './prodcapacity.js';

const H = 3600000, DAY = 24 * H, BKK = 7 * H;
const TH_DAY = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const STATE_TH = { queued: 'ในคิว', active: 'กำลังทำ', blocked: 'รอข้อมูล', in_review: 'ส่งตรวจแล้ว', revision: 'แก้ตาม CD', approved: 'อนุมัติแล้ว' };
const TO_TH = { queued: 'คืนเข้าคิว', blocked: 'รอข้อมูล', in_review: 'ส่งตรวจแล้ว', active: 'ได้ข้อมูลแล้ว', revision: 'ได้ข้อมูลแล้ว' };
const bd = t => new Date(t + BKK);
const dayKey = t => bd(t).toISOString().slice(0, 10);
const thDate = t => { const d = bd(t); return TH_DAY[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + TH_MON[d.getUTCMonth()]; };
const thWhen = t => thDate(t) + ' ' + bd(t).toISOString().slice(11, 16);
const dur = m => (m < 60 ? Math.round(m) + ' นาที' : Math.floor(m / 60) + ' ชม.' + (Math.round(m % 60) ? ' ' + Math.round(m % 60) + ' นาที' : ''));
const pct = (a, b) => Math.round((a / b) * 100);

function weekStart(now) {   // Monday 00:00 Bangkok, as a UTC ms value
  const d = bd(now), wd = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - wd * DAY - BKK;
}

export async function metrics(db, me, now) {
  if (!me || !me.exec) throw new ProdError(403, 'FORBIDDEN', 'หน้านี้สำหรับ COO / CEO');
  const w0 = weekStart(now), w1 = w0 - 7 * DAY;
  const pilot = await pilotIds(db);
  // One indexed read (prod_events_at) covers both weeks + 7 days before for the submit → decision wait.
  const ev = (await db.prepare(`SELECT e.task_id, e.actor_id, e.type, e.reason, e.from_state, e.to_state, e.payload_json, e.at, x.member_id
      FROM prod_events e LEFT JOIN prod_execution x ON x.task_id = e.task_id
      WHERE e.at >= ? AND e.at < ? ORDER BY e.at LIMIT 8000`).bind(w1 - 7 * DAY, now + 1).all()).results || [];
  const ids = [...new Set(ev.map(e => e.member_id).filter(Boolean).concat(pilot))].slice(0, 80);
  const names = {};
  if (ids.length) {
    const rows = (await db.prepare(`SELECT member_id, MAX(assignee) AS name FROM prod_task_cache WHERE member_id IN (${ids.map(() => '?').join(', ')}) GROUP BY member_id`).bind(...ids).all()).results || [];
    rows.forEach(r => { names[r.member_id] = String(r.name || '').slice(0, 40); });
  }
  const cfg = {};
  const days = [];
  for (let t = w1; t < w0 + 7 * DAY; t += DAY) days.push('capacity.shadow.' + dayKey(t));
  const keys = days.concat(['metrics.review_baseline_min', 'sync.state']);
  ((await db.prepare(`SELECT key, value FROM prod_config WHERE key IN (${keys.map(() => '?').join(', ')})`).bind(...keys).all()).results || [])
    .forEach(r => { cfg[r.key] = r.value; });
  const stuck = await db.prepare('SELECT COUNT(*) AS n FROM prod_outbox WHERE done_at IS NULL AND next_at < ?').bind(now - DAY).first();
  let sync = {};
  try { sync = JSON.parse(cfg['sync.state'] || '{}'); } catch (e) { sync = {}; }
  const baseline = Number(cfg['metrics.review_baseline_min']) || 0;
  const isPilot = m => pilot.indexOf(m) !== -1;
  const who = m => names[m] || 'ไม่ทราบชื่อ';

  const week = (from, to, prev) => {
    const inW = ev.filter(e => e.at >= from && e.at < to);
    // ① presses by the graphic themselves vs someone else's override (start / submit of pilot jobs)
    const press = inW.filter(e => isPilot(e.member_id) && (e.type === 'start' || e.type === 'submit'));
    const self = press.filter(e => e.reason !== 'override').length;
    // ② overrides per graphic they were made for
    const ovr = inW.filter(e => e.reason === 'override');
    const per = {};
    ovr.forEach(e => { per[e.member_id] = (per[e.member_id] || 0) + 1; });
    const prevPer = prev ? prev.per : null;
    const prevTotal = prev ? prev.total : null;
    // ③ median wait from submit to the CD's decision
    const lastSubmit = {}, waits = [];
    ev.filter(e => e.at < to).forEach(e => {
      if (e.type === 'submit' && e.to_state === 'in_review') lastSubmit[e.task_id] = e.at;
      else if ((e.type === 'approve' || e.type === 'revise') && e.at >= from && lastSubmit[e.task_id]) { waits.push((e.at - lastSubmit[e.task_id]) / 60000); delete lastSubmit[e.task_id]; }
    });
    waits.sort((a, b) => a - b);
    const med = waits.length ? (waits.length % 2 ? waits[(waits.length - 1) / 2] : (waits[waits.length / 2 - 1] + waits[waits.length / 2]) / 2) : null;
    // ④ shadow run: same colour, person × day
    let same = 0, all = 0;
    for (let t = from; t < to; t += DAY) {
      let d = {};
      try { d = JSON.parse(cfg['capacity.shadow.' + dayKey(t)] || '{}'); } catch (e) { d = {}; }
      Object.values(d).forEach(x => { all++; if (x.oldFlag === x.newFlag) same++; });
    }
    const perText = o => Object.keys(o).sort((a, b) => o[b] - o[a]).map(m => who(m) + ' ' + o[m]).join(' · ');
    const total = ovr.length;
    const overOk = Object.values(per).every(n => n <= 2) && (prevTotal == null || prevTotal === 0 || total <= prevTotal);
    const rows = [
      { name: 'งานของคน pilot ที่เริ่ม/ส่งตรวจผ่าน Production Hub', goal: '≥ 90%', value: press.length ? pct(self, press.length) + '%' : '—',
        ok: press.length ? pct(self, press.length) >= 90 : null, note: press.length ? self + ' จาก ' + press.length + ' ครั้ง (ที่เหลือคือแก้แทน)' : (pilot.length ? 'ยังไม่มีการกด' : 'ยังไม่ได้ตั้งคน pilot') },
      { name: 'แก้แทน (override)', goal: '≤ 2 ครั้ง/คน/สัปดาห์' + (prev ? ' และลดลง' : ''), value: total ? perText(per) : '0', ok: overOk,
        note: prevPer ? 'สัปดาห์ก่อน ' + (prevTotal ? perText(prevPer) : '0') : '' },
      { name: 'เวลารอตรวจ (มัธยฐาน)', goal: baseline ? 'ไม่แย่กว่าระบบเดิม (' + dur(baseline) + ')' : 'ไม่แย่กว่าระบบเดิม', value: med == null ? '—' : dur(med),
        ok: med == null || !baseline ? null : med <= baseline, note: med == null ? 'ยังไม่มีงานที่ตรวจ' : !baseline ? 'ยังไม่ได้ตั้งค่าของระบบเดิม' : waits.length + ' งาน' },
      { name: 'สี Capacity ตรงกัน (shadow run)', goal: '≥ 90% ของ คน×วัน', value: all ? pct(same, all) + '%' : '—', ok: all ? pct(same, all) >= 90 : null,
        note: all ? same + ' จาก ' + all : 'ยังไม่มีข้อมูล shadow run' },
      { name: 'Sync ค้างเกิน 1 วันทำการ', goal: '0', value: String((stuck ? stuck.n : 0) + (sync.error && sync.errorAt && now - sync.errorAt > DAY ? 1 : 0)),
        ok: null, note: '' },
      { name: 'ความเร็วการเชื่อมสถานะ', goal: 'ปุ่ม p90 ≤ 1 วิ · Notion ≤ 3 นาที', value: '—', ok: null, note: 'วัดจาก log ของ Cloudflare (ยังไม่ต่อ)' }
    ];
    rows[4].ok = rows[4].value === '0';
    const overrides = ovr.slice().reverse().slice(0, 50).map(e => {
      let p = {};
      try { p = JSON.parse(e.payload_json || '{}').override || {}; } catch (x) { p = {}; }
      return { by: p.by || 'ไม่ทราบชื่อ', for: who(e.member_id), what: (STATE_TH[e.from_state] || e.from_state) + ' → ' + (TO_TH[e.to_state] || e.to_state), when: thWhen(e.at), reason: p.reason || '' };
    });
    return { range: thDate(from) + ' – ' + thDate(Math.min(to, now + DAY) - DAY), rows, overrides, per, total };
  };
  const last = week(w1, w0, null);
  const cur = week(w0, w0 + 7 * DAY, last);
  const strip = w => ({ range: w.range, rows: w.rows, overrides: w.overrides });
  return { pilot: pilot.map(who), this: strip(cur), last: strip(last) };
}
