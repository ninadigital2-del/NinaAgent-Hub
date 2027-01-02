// ============================================================
// Production Hub gateway (PH-2 · D-087, D-095, D-098, D-104 · 13 §15.2, §14.3)
// ============================================================
// Called only by the gem-edge Worker with the `edge-production` key (Auth.js):
//
//   prodQueue      read  — production tasks (Graphic Assignee set) changed since
//                          `since`, or all open ones when `since` is empty
//                          (daily full sync = reconcile). Small fields only.
//   prodLifecycle  write — Notion `Status` In progress / Done (only these two),
//                          `Production Stage` (D-098) and — only when a PM accepted a new
//                          date in the old-job clean-up (D-108) — `Due Date`, for ONE production task;
//                          `unassign` clears `Graphic Assignee` (PM did not confirm a "+ งานแทรก", D-109)
//   prodCapture    write — D-109 "+ งานแทรก": creates ONE production task for the graphic who
//                          pressed it — In progress, in the Bot Inbox of the PM they named
//
// Rules (13 §14.3):
//   * never overwrite a newer human decision: Done is never moved back to
//     In progress (answer conflict); same value = no write
//   * one request at a time under the script lock (CC-7)
//   * the Worker's eventId is remembered 6 h, so a retry returns the first answer
//   * `Production Stage` is written only if the property exists in Notion —
//     before the COO adds it (D-098) the answer is stage: 'no_property'
//   * prodQueue is not written to the activity log (it runs every 2 minutes);
//     prodLifecycle is logged only when it really changed Status
// ============================================================

const PROD_TASKS_DB_ID_ = '2e69dccd181d81df8919fbacf921c7d5';
const PROD_STAGES_ = ['Queued', 'In Progress', 'Waiting Info', 'In Review', 'Revision', 'Approved', 'Delivered', 'Closed'];
const PROD_STATUSES_ = ['In progress', 'Done'];
const PROD_MEMBER_CACHE_SEC_ = 600;

function prodNorm_(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
// Same name typed with different Thai tone marks (ท้อป / ท็อป) = same person, if only one person matches.
function prodLoose_(s) { return prodNorm_(s).replace(/[\u0E47-\u0E4E]/g, ''); }

// Graphic Assignee option (a nickname) → GEM Team Member page id (= Task Hub memberId).
function prodMemberMap_(key) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('prod:members');
  if (hit) return JSON.parse(hit);
  const res = notionFetch_(`databases/${GEM_TEAM_MEMBER_DB_ID}/query`, 'POST',
    { filter: { property: 'Active', checkbox: { equals: true } }, page_size: 100 }, key);
  if (!res || !res.results) return null;
  const map = {};
  res.results.forEach(function (p) {
    const nick = (p.properties['ชื่อเล่น']?.rich_text || []).map(function (t) { return t.plain_text; }).join('').trim();
    if (!nick) return;
    map[prodNorm_(nick)] = p.id;
    const loose = '~' + prodLoose_(nick);
    map[loose] = map[loose] && map[loose] !== p.id ? '' : p.id;   // '' = two people, no guess
  });
  cache.put('prod:members', JSON.stringify(map), PROD_MEMBER_CACHE_SEC_);
  return map;
}

function prodTaskView_(p, members) {
  const pp = p.properties || {};
  const assignee = pp['Graphic Assignee']?.select?.name || '';
  const brief = pp['Brief Link']?.url || '';
  return {
    taskId: p.id,
    memberId: assignee ? (members[prodNorm_(assignee)] || members['~' + prodLoose_(assignee)] || '') : '',
    assignee: assignee,
    status: pp['Status']?.status?.name || '',
    archived: !!(p.archived || p.in_trash),
    dueDate: pp['Due Date']?.date?.start || '',
    scheduledDate: pp['Scheduled Date']?.date?.start || '',
    briefOk: !!brief,
    workType: (pp['Work Type']?.multi_select || []).map(function (x) { return x.name; }).join(', ').slice(0, 80),
    jobNumber: pp['Job Number']?.formula?.string || '',
    title: (pp['Name']?.title?.[0]?.plain_text || '').slice(0, 120),
    brand: pp['Brand Code']?.rollup?.array?.[0]?.formula?.string || '',
    pm: getNotionPropertyLabels_(pp['Owner for Grouping'], {}).join(', ').slice(0, 80),
    edited: p.last_edited_time || ''
  };
}

function prodQueue_(body) {
  const key = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
  const startedAt = new Date().toISOString();
  const members = prodMemberMap_(key);
  if (!members) return { ok: false, error: 'อ่านรายชื่อทีมจาก Notion ไม่สำเร็จ' };
  const since = typeof body.since === 'string' && !isNaN(Date.parse(body.since)) ? new Date(Date.parse(body.since)).toISOString() : '';
  const full = !since;
  // Full: every open task with a graphic. Changes: every task edited since then —
  // including ones that became Done or lost their graphic, so the Worker can close them.
  const payload = full
    ? { filter: { and: [{ property: 'Graphic Assignee', select: { is_not_empty: true } }, { property: 'Status', status: { does_not_equal: 'Done' } }] } }
    : { filter: { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } }, sorts: [{ timestamp: 'last_edited_time', direction: 'ascending' }] };
  const r = queryAllNotionDatabasePages_(PROD_TASKS_DB_ID_, payload, key);
  if (!r.ok) return { ok: false, error: r.error };
  // A task without a graphic only needs its id (the Worker closes it if it knew it).
  const tasks = r.results.map(function (p) {
    const t = prodTaskView_(p, members);
    return t.assignee ? t : { taskId: t.taskId, assignee: '', status: t.status, archived: t.archived, edited: t.edited };
  });
  const unmapped = {};
  tasks.forEach(function (t) { if (t.assignee && !t.memberId) unmapped[t.assignee] = 1; });
  const out = { ok: true, full: full, now: startedAt, tasks: tasks, unmapped: Object.keys(unmapped) };
  // PH-5: keep the board snapshot the Worker sent; answer with today's sheet counts (shadow run).
  if (body.capacity) ph5Store_(body.capacity);
  const shadow = ph5Shadow_();
  if (shadow) out.shadow = shadow;
  // Once a day: PM names for "ใครสั่ง" in the "+ งานแทรก" form (D-109).
  if (full) out.pms = getActivePmTeamMembers_(key).map(function (m) { return m.ownerName; }).sort(function (a, b) { return a.localeCompare(b, 'th'); });
  return out;
}

// PH-10 (13 §CC-5, T43): the Worker asks for one task as it is in Notion right now, when a graphic
// presses Start — so a job moved or closed in the last couple of minutes is not started by the old graphic.
// Read-only: one GET (+ the cached member map). Same shape as one row of prodQueue.
function prodTaskCheck_(body) {
  const taskId = String(body.taskId || '').replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(taskId)) return { ok: false, error: 'VALIDATION: taskId', permanent: true };
  const key = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
  const page = notionFetch_('pages/' + taskId, 'GET', null, key);
  if (!page || page.object === 'error') return { ok: false, error: (page && page.message) || 'Notion ไม่ตอบ' };
  const members = prodMemberMap_(key);
  if (!members) return { ok: false, error: 'อ่านรายชื่อทีมจาก Notion ไม่สำเร็จ' };
  const t = prodTaskView_(page, members);
  return { ok: true, task: t.assignee ? t : { taskId: t.taskId, assignee: '', status: t.status, archived: t.archived, edited: t.edited } };
}

function prodLifecycle_(body) {
  const taskId = String(body.taskId || '');
  if (!/^[0-9a-f-]{32,36}$/i.test(taskId)) return { ok: false, error: 'VALIDATION: taskId', permanent: true };
  const status = body.status ? String(body.status) : '';
  const stage = body.stage ? String(body.stage) : '';
  if (status && PROD_STATUSES_.indexOf(status) === -1) return { ok: false, error: 'VALIDATION: status', permanent: true };
  if (stage && PROD_STAGES_.indexOf(stage) === -1) return { ok: false, error: 'VALIDATION: stage', permanent: true };
  const due = body.due ? String(body.due) : '';
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return { ok: false, error: 'VALIDATION: due', permanent: true };
  const unassign = body.unassign === true;
  if (!status && !stage && !due && !unassign) return { ok: false, error: 'VALIDATION: nothing to write', permanent: true };
  const eventId = /^[A-Za-z0-9_:-]{6,120}$/.test(String(body.eventId || '')) ? String(body.eventId) : '';

  const cache = CacheService.getScriptCache();
  if (eventId) { const seen = cache.get('prod:ev:' + eventId); if (seen) return Object.assign(JSON.parse(seen), { replay: true }); }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let out;
  try {
    const key = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
    const page = notionFetch_(`pages/${taskId.replace(/-/g, '')}`, 'GET', null, key);
    if (!page || page.object === 'error') {
      const gone = page && (page.status === 404 || page.code === 'object_not_found');
      return { ok: false, error: (page && page.message) || 'Notion ไม่ตอบ', permanent: !!gone };
    }
    if (page.archived || page.in_trash) { out = { ok: true, skipped: 'archived' }; }
    else if (!page.properties['Graphic Assignee']?.select?.name) { out = { ok: false, error: 'FORBIDDEN: not a production task', permanent: true }; }
    else {
      const props = {};
      const cur = page.properties['Status']?.status?.name || '';
      out = { ok: true, status: null, stage: null };
      if (status) {
        if (cur === status) out.status = 'same';
        else if (cur === 'Done' && status === 'In progress') { out.status = 'conflict'; out.conflict = 'Notion เป็น Done แล้ว — ไม่ย้อนกลับ'; }
        else { props['Status'] = { status: { name: status } }; out.status = 'set'; out.from = cur; }
      }
      if (stage) {
        const sp = page.properties['Production Stage'];
        if (!sp || sp.type !== 'select') out.stage = 'no_property';
        else if (sp.select && sp.select.name === stage) out.stage = 'same';
        else { props['Production Stage'] = { select: { name: stage } }; out.stage = 'set'; }
      }
      if (due) {
        const dp = page.properties['Due Date'];
        if (dp && dp.date && dp.date.start && dp.date.start.slice(0, 10) === due) out.due = 'same';
        else { props['Due Date'] = { date: { start: due } }; out.due = 'set'; }
      }
      if (unassign) { props['Graphic Assignee'] = { select: null }; out.unassign = 'set'; }
      if (Object.keys(props).length) {
        const res = notionFetch_(`pages/${taskId.replace(/-/g, '')}`, 'PATCH', { properties: props }, key);
        if (!res || res.object === 'error') return { ok: false, error: (res && res.message) || 'Notion ไม่รับการแก้ไข' };
      }
    }
  } finally { lock.releaseLock(); }
  if (eventId && out.ok) cache.put('prod:ev:' + eventId, JSON.stringify(out), 21600);
  return out;
}

// D-109 "+ งานแทรก": the graphic was given a new job directly (LINE, in person, in a meeting).
// The job starts now — In progress, assigned to them — in the Bot Inbox of the PM they named;
// the PM confirms it later in Production Hub and moves it to the right Project if needed.
function prodCapture_(body) {
  const memberId = String(body.memberId || '');
  if (!/^[0-9a-f-]{32,36}$/i.test(memberId)) return { ok: false, error: 'VALIDATION: memberId', permanent: true };
  const title = String(body.title || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  if (title.length < 2) return { ok: false, error: 'VALIDATION: title', permanent: true };
  const pm = String(body.pm || '').trim();
  if (!/^PM - .{1,60}$/.test(pm)) return { ok: false, error: 'VALIDATION: pm', permanent: true };
  const due = body.due ? String(body.due) : '';
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return { ok: false, error: 'VALIDATION: due', permanent: true };
  const eventId = /^[A-Za-z0-9_:-]{6,120}$/.test(String(body.eventId || '')) ? String(body.eventId) : '';

  const cache = CacheService.getScriptCache();
  if (eventId) { const seen = cache.get('prod:ev:' + eventId); if (seen) return Object.assign(JSON.parse(seen), { replay: true }); }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let out;
  try {
    const key = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
    const member = notionFetch_('pages/' + memberId.replace(/-/g, ''), 'GET', null, key);
    const nick = member && member.properties ? (member.properties['ชื่อเล่น']?.rich_text || []).map(function (t) { return t.plain_text; }).join('').trim() : '';
    if (!nick) return { ok: false, error: 'ไม่พบชื่อเล่นของกราฟิกใน GEM Team Member', permanent: true };
    // Graphic Assignee spelled as in Notion (ท้อป / ท็อป = same person if only one option matches).
    const schema = notionFetch_('databases/' + PROD_TASKS_DB_ID_, 'GET', null, key);
    const sp = (schema && schema.properties) || {};
    const opts = sp['Graphic Assignee']?.select?.options || [];
    const exact = opts.filter(function (o) { return prodNorm_(o.name) === prodNorm_(nick); });
    const loose = opts.filter(function (o) { return prodLoose_(o.name) === prodLoose_(nick); });
    const assignee = exact.length ? exact[0].name : loose.length === 1 ? loose[0].name : nick;
    const inbox = getOrCreateBotInboxProjectId_(pm, key);
    if (!inbox.ok) return { ok: false, error: inbox.error, permanent: true };
    const properties = {
      'Name': { title: [{ text: { content: title } }] },
      'Status': { status: { name: 'In progress' } },
      'Graphic Assignee': { select: { name: assignee } },
      'Project': { relation: [{ id: inbox.id }] }
    };
    if (due) properties['Due Date'] = { date: { start: due } };
    if (sp['Production Stage'] && sp['Production Stage'].type === 'select') properties['Production Stage'] = { select: { name: 'In Progress' } };
    properties[CREATED_BY_HUB_PROP] = { relation: [{ id: memberId }] };
    let res = notionFetch_('pages', 'POST', { parent: { database_id: PROD_TASKS_DB_ID_ }, properties: properties }, key);
    if (!res || res.object === 'error') {   // "Created By (Hub)" missing or renamed: create without it
      delete properties[CREATED_BY_HUB_PROP];
      res = notionFetch_('pages', 'POST', { parent: { database_id: PROD_TASKS_DB_ID_ }, properties: properties }, key);
    }
    if (!res || res.object === 'error') return { ok: false, error: (res && res.message) || 'สร้างงานใน Notion ไม่สำเร็จ' };
    out = { ok: true, taskId: res.id, assignee: assignee };
  } finally { lock.releaseLock(); }
  if (eventId) cache.put('prod:ev:' + eventId, JSON.stringify(out), 21600);
  return out;
}
