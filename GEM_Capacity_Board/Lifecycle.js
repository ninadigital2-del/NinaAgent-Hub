// PH-10 (13 §6.2, §7.1 · IR2-C1, IR2-C3): one gate for every change of a production task's
// Notion `Status` made from this project — Capacity Board (✔, edit) and PM Task Status Board (bulk).
// Content Planner (lifeContentStatus_) and the PM's LINE button (lifeLineConfirm_) come through here too.
//
// Which tasks the rules apply to: tasks that are in Production Hub — the Worker writes their
// `Production Stage` (Queued … Delivered) through the outbox, so the stage on the page read in
// this same request says it. During the pilot that is the pilot graphics' tasks only. Every other
// task keeps the old behaviour (audit only), so nothing changes outside the pilot (IR2-C3).
//
// Rules for tasks in Production Hub (§7.1):
//   → Done        only once the work is ready: stage Approved / Delivered. The press itself
//                 (a PM on these boards) is the delivery evidence. Approved alone never closes a
//                 task — nothing here moves Approved → Done by itself (IR2-C1).
//   Not started → Done (cancel), Done → In progress (reopen), In progress ↔ Pending: need a
//                 reason, which these boards do not ask for → refused with where to do it instead
//                 (Production Hub override, PH-9).
//   Not started → In progress: only the graphic's Start in Production Hub.
//   → Not started: never.
// Cost: one GET + one PATCH per task (the GET is the check — no extra store, no cache to go stale).

const LIFE_READY_ = { 'Approved': 1, 'Delivered': 1 };
const LIFE_STAGE_TH_ = {
  'Queued': 'รอเริ่ม', 'In Progress': 'กำลังทำ', 'Waiting Info': 'รอข้อมูล', 'In Review': 'รอ CD ตรวจ',
  'Revision': 'กำลังแก้', 'Approved': 'อนุมัติแล้ว', 'Delivered': 'ส่งมอบแล้ว', 'Closed': 'ปิดแล้ว',
};
const LIFE_STATUSES_ = ['Not started', 'In progress', 'Pending', 'Done'];
const LIFE_OVERRIDE_ = 'ทำได้ด้วยปุ่มแก้แทน (override) พร้อมเหตุผลใน Production Hub';
let lifeActor_ = null;   // who pressed (set by cbDo_ for the board's own requests)

function lifeStage_(page) {
  const sp = page && page.properties && page.properties['Production Stage'];
  return (sp && sp.type === 'select' && sp.select && sp.select.name) || '';
}

// Is this change allowed? → { ok, inHub, stage, from } or { ok: false, code, error }
function lifeCheck_(page, to, opt) {
  const o = opt || {};
  const from = (page.properties['Status'] && page.properties['Status'].status && page.properties['Status'].status.name) || '';
  const stage = lifeStage_(page);
  const inHub = !!stage && stage !== 'Closed';
  const base = { inHub: inHub, stage: stage, from: from };
  const no = (code, error) => Object.assign({ ok: false, code: code, error: error }, base);
  if (!inHub || from === to) return Object.assign({ ok: true }, base);
  const th = LIFE_STAGE_TH_[stage] || stage;
  if (to === 'Done') {
    if (from === 'Not started') return o.reason ? Object.assign({ ok: true }, base)
      : no('NEEDS_REASON', 'ยกเลิกงานที่ยังไม่เริ่ม ' + LIFE_OVERRIDE_);
    if (!LIFE_READY_[stage]) return no('NOT_READY', 'ยังไม่ผ่านตรวจ — ตอนนี้งานอยู่ขั้น "' + th + '" (Production Hub)');
    if (o.source === 'content_planner' && o.evidence !== 'posted') return no('NO_EVIDENCE', 'ปิดได้เมื่อโพสต์จริงแล้ว');
    return Object.assign({ ok: true }, base);
  }
  if (to === 'In progress') {
    if (from === 'Not started') return no('HUB_ONLY', 'งานนี้อยู่ใน Production Hub — สถานะ "กำลังทำ" มาจากกราฟิกกดเริ่มงานเอง');
    if (o.reason) return Object.assign({ ok: true }, base);
    return no('NEEDS_REASON', (from === 'Done' ? 'เปิดงานที่ปิดแล้วใหม่ ' : 'เปลี่ยนสถานะนี้ ') + LIFE_OVERRIDE_);
  }
  if (to === 'Pending') {
    if (from === 'In progress' && o.reason) return Object.assign({ ok: true }, base);
    return no('NEEDS_REASON', 'พักงาน (Pending) ' + LIFE_OVERRIDE_);
  }
  return no('NOT_ALLOWED', 'งานนี้อยู่ใน Production Hub — เปลี่ยนกลับเป็น "' + to + '" ไม่ได้');
}

// Change one task's Status through the rules. req = { taskId, to, source, reason?, evidence?, page?, key? }
// → { ok, status: 'set'|'same'|'skipped', from, inHub } or { ok: false, code, error }
function lifeSetStatus_(req) {
  const taskId = String(req.taskId || '').replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(taskId)) return { ok: false, code: 'VALIDATION', error: 'รหัสงานไม่ถูกต้อง' };
  if (LIFE_STATUSES_.indexOf(req.to) === -1) return { ok: false, code: 'VALIDATION', error: 'สถานะไม่ถูกต้อง: ' + req.to };
  const key = req.key || PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
  // CC-7: read → check → write of one task is not interleaved with another request for it.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, code: 'BUSY', error: 'ระบบกำลังบันทึกงานอื่น ลองใหม่อีกครั้ง' };
  try { return lifeSetLocked_(req, taskId, key); } finally { lock.releaseLock(); }
}
function lifeSetLocked_(req, taskId, key) {
  const page = req.page || notionFetch_('pages/' + taskId, 'GET', null, key);
  if (!page || page.object === 'error') return { ok: false, code: 'NOTION', error: (page && page.message) || 'Notion ไม่ตอบ' };
  if (page.archived || page.in_trash) return { ok: true, status: 'skipped', reason: 'archived' };
  const chk = lifeCheck_(page, req.to, req);
  if (!chk.ok) { lifeAudit_(req, taskId, chk, 'refused: ' + chk.code); return chk; }
  if (chk.from === req.to) return { ok: true, status: 'same', from: chk.from, inHub: chk.inHub };
  const res = notionFetch_('pages/' + taskId, 'PATCH', { properties: { 'Status': { status: { name: req.to } } } }, key);
  if (!res || res.object === 'error') return { ok: false, code: 'NOTION', error: (res && res.message) || 'Notion ไม่รับการแก้ไข' };
  // Tasks outside Production Hub: the caller's own activity row is the audit (old behaviour, no extra writes).
  if (chk.inHub) lifeAudit_(req, taskId, chk, 'ok');
  return { ok: true, status: 'set', from: chk.from, inHub: chk.inHub };
}

function lifeAudit_(req, taskId, chk, outcome) {
  const p = req.actor || lifeActor_ || { memberId: '', nickname: req.source || '', via: req.source || '' };
  cbLog_(p, 'lifecycle', { taskId: taskId, status: req.to, from: chk.from, stage: chk.stage, source: req.source, reason: req.reason || '' }, outcome);
}

// Content Planner → Lifecycle (13 §7.7). body = { taskId, status } — the post's new status.
//   Task in Production Hub: only Posted asks to close it (the post is the delivery evidence), and
//   it closes only once the work is approved; Draft / Review / Approved / Ready / Scheduled change
//   nothing (Scheduled is not delivery — IR2-C1). Status comes from the graphic's own presses.
//   Any other task: the old mapping (Draft → Not started · Posted/Scheduled → Done · else In progress).
// Cancelled never reaches here (the planner comments on the task instead).
const LIFE_CP_STATUSES_ = ['Draft', 'Review', 'Revision', 'Approved', 'Ready', 'Scheduled', 'Posted'];
const LIFE_CP_OLD_ = { Draft: 'Not started', Posted: 'Done', Scheduled: 'Done' };
function lifeContentStatus_(body) {
  const status = String(body.status || '');
  if (LIFE_CP_STATUSES_.indexOf(status) === -1) return { ok: false, code: 'VALIDATION', error: 'สถานะโพสต์ไม่ถูกต้อง', permanent: true };
  const taskId = String(body.taskId || '').replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(taskId)) return { ok: false, code: 'VALIDATION', error: 'รหัสงานไม่ถูกต้อง', permanent: true };
  const key = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
  const page = notionFetch_('pages/' + taskId, 'GET', null, key);
  if (!page || page.object === 'error') {
    const gone = page && (page.status === 404 || page.code === 'object_not_found');
    return { ok: false, code: 'NOTION', error: (page && page.message) || 'Notion ไม่ตอบ', permanent: !!gone };
  }
  const stage = lifeStage_(page);
  const actor = { memberId: '', nickname: 'content-planner', via: 'content-planner' };
  if (stage && stage !== 'Closed') {
    if (status !== 'Posted') return { ok: true, status: 'ignored', inHub: true };
    const r = lifeSetStatus_({ taskId: taskId, to: 'Done', source: 'content_planner', evidence: 'posted', page: page, key: key, actor: actor });
    // Posted before the work passed review: nothing changes, the refusal is in the audit log;
    // the PM closes it from Production Hub once it is approved. Not an error for the planner.
    if (!r.ok && r.code === 'NOT_READY') return { ok: true, status: 'not_ready', inHub: true, note: r.error };
    if (r.ok && r.status === 'set') cbBumpDataVersion_();
    return r;
  }
  const r = lifeSetStatus_({ taskId: taskId, to: LIFE_CP_OLD_[status] || 'In progress', source: 'content_planner', evidence: status === 'Posted' ? 'posted' : '', page: page, key: key, actor: actor });
  if (r.ok && r.status === 'set') cbBumpDataVersion_();
  return r;
}

// PM's LINE button "✅ ยืนยันงาน" (Make "LINE Update Notion Run", §4.1 M1 · IR2-C2 · T41).
// The Morning Brief goes to one LINE group, so anyone in it can press: who pressed comes from
// the LINE user id → Notion "LINE Identities" (Script Property LINE_IDENTITIES_DB_ID, the same
// value as in Task Hub) → GEM Team Member. Allowed: an active COO / CEO, or an active PM who owns
// the task's Project ("PM - <ชื่อเล่น>" in Project → Owner). Then the same gate as every board.
// body = { taskId, lineUserId } → { ok, status, message } — message is the reply Make sends back.
function lifeLineConfirm_(body) {
  const uid = String(body.lineUserId || '').trim();
  const taskId = String(body.taskId || '').replace(/-/g, '');
  if (!/^U[0-9a-f]{32}$/i.test(uid) || !/^[0-9a-f]{32}$/i.test(taskId)) {
    return { ok: false, code: 'VALIDATION', message: 'ปุ่มนี้ใช้ไม่ได้ — ลองกดจากสรุปงานรอบล่าสุด' };
  }
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('NOTION_API_KEY');
  const dbId = props.getProperty('LINE_IDENTITIES_DB_ID');
  const req = { taskId: taskId, to: 'Done', source: 'line_brief', key: key, actor: { memberId: '', nickname: 'LINE ' + uid.slice(-6), via: 'line' } };
  const refuse = (code, message) => {
    lifeAudit_(req, taskId, { from: '', stage: '' }, 'refused: ' + code);
    return { ok: false, code: code, message: message };
  };
  if (!dbId) return { ok: false, code: 'NOT_CONFIGURED', message: 'ระบบยังไม่ได้ตั้งค่า — แจ้งแอดมิน' };

  const q = notionFetch_('databases/' + dbId + '/query', 'POST', { filter: { property: 'LINE_UserId', title: { equals: uid } }, page_size: 10 }, key);
  if (!q || q.object === 'error') return { ok: false, code: 'NOTION', message: 'ตรวจสิทธิ์ไม่สำเร็จ ลองใหม่อีกครั้ง' };
  let memberId = '';
  (q.results || []).forEach(r => {
    const rel = r.properties && r.properties['Member'] && r.properties['Member'].relation;
    if (!memberId && rel && rel.length) memberId = rel[0].id;
  });
  if (!memberId) return refuse('NOT_LINKED', 'บัญชี LINE นี้ยังไม่ได้ลงทะเบียน — พิมพ์ "ลงทะเบียน" แล้วส่ง UID ให้แอดมิน · ระหว่างนี้ปิดงานใน PM Task Status Board ได้');

  const m = notionFetch_('pages/' + memberId, 'GET', null, key);
  if (!m || m.object === 'error') return { ok: false, code: 'NOTION', message: 'ตรวจสิทธิ์ไม่สำเร็จ ลองใหม่อีกครั้ง' };
  const mp = m.properties || {};
  const roles = ((mp['Role'] && mp['Role'].multi_select) || []).map(o => o.name);
  const nick = ((mp['ชื่อเล่น'] && mp['ชื่อเล่น'].rich_text) || []).map(t => t.plain_text).join('').trim();
  const active = !(mp['Active'] && mp['Active'].checkbox === false);
  req.actor = { memberId: memberId, nickname: nick || req.actor.nickname, via: 'line' };
  if (!active) return refuse('INACTIVE', 'บัญชีนี้ปิดใช้งานแล้ว');

  const boss = roles.indexOf('COO') !== -1 || roles.indexOf('CEO') !== -1;
  if (!boss && roles.indexOf('PM') === -1) return refuse('NOT_PM', 'ปุ่มนี้สำหรับ PM เจ้าของ Project — ' + (nick || 'คุณ') + ' ยืนยันงานนี้ไม่ได้');
  const t = notionFetch_('pages/' + taskId, 'GET', null, key);
  if (!t || t.object === 'error') return { ok: false, code: 'NOTION', message: 'ไม่พบงานนี้ใน Notion' };
  const nameProp = t.properties && t.properties['Name'];
  const taskName = ((nameProp && nameProp.title) || []).map(x => x.plain_text).join('').trim().slice(0, 80) || 'งานที่เลือก';
  if (!boss) {
    const pr = t.properties && t.properties['Project'] && t.properties['Project'].relation;
    const p = pr && pr.length ? notionFetch_('pages/' + pr[0].id, 'GET', null, key) : null;
    const owners = ((p && p.properties && p.properties['Owner'] && p.properties['Owner'].multi_select) || []).map(o => o.name);
    if (!nick || owners.indexOf('PM - ' + nick) === -1) {
      return refuse('NOT_OWNER', 'งานนี้ไม่ได้อยู่ใน Project ของ ' + (nick || 'คุณ') + ' — ให้ PM เจ้าของ Project เป็นคนยืนยัน');
    }
  }

  const r = lifeSetStatus_(req);
  if (r.ok && r.status === 'set') {
    cbBumpDataVersion_();
    if (!r.inHub) cbLog_(req.actor, 'lifecycle', { taskId: taskId, status: 'Done', from: r.from, source: 'line_brief' }, 'ok');
    return { ok: true, status: 'set', message: '✅ ยืนยันงาน: ' + taskName + ' เรียบร้อยแล้วค่ะ 🎉 (โดย ' + (nick || 'ไม่ทราบชื่อ') + ')' };
  }
  if (r.ok && r.status === 'same') return { ok: true, status: 'same', message: 'งาน ' + taskName + ' ปิดไปแล้วค่ะ' };
  if (r.ok) return { ok: true, status: r.status, message: 'งานนี้ถูกลบหรือย้ายไปแล้วค่ะ' };
  if (r.code === 'NOTION' || r.code === 'BUSY') return { ok: false, code: r.code, message: 'บันทึกไม่สำเร็จ ลองกดใหม่อีกครั้ง' };
  return { ok: false, code: r.code, message: '⛔ ยังปิดงานไม่ได้: ' + r.error };
}
