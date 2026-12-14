// ==========================================
// MeetingFollowUp.js -- follow-up work goes to GEM Task Hub (CR-1 phase 1, D-051)
// ==========================================
// A meeting produces two kinds of work:
//   * production work (Content, Graphic, Video, Ads, ...) -> Production Tasks DB,
//     assigned later on the Capacity Board (unchanged, MeetingAnalyze.js)
//   * follow-up work (General / Operation / Project Management) -> GEM Task Hub,
//     created AS the person who pressed "create" (their Task Hub login), so
//     Task Hub's own rules apply: permissions, duplicate check, activity log.
//
// The page may set sub.target = 'taskhub' | 'production' to override the
// default from the work type (the review step lets the PM switch it).
//
// Task Hub tasks come back to the page with a "th:" prefix on their page id,
// so a later "update" of the same row is never PATCHed into the Production
// Tasks DB by mistake: Task Hub tasks are edited in Task Hub.

const MEETING_FOLLOWUP_WORK_TYPES = ['General', 'Operation', 'Project Management'];
const MEETING_TASKHUB_ID_PREFIX = 'th:';

/** 'taskhub' or 'production' for one sub task. */
function meetingTargetOf_(sub) {
  const t = String((sub && sub.target) || '');
  if (t === 'taskhub' || t === 'production') return t;
  return MEETING_FOLLOWUP_WORK_TYPES.indexOf(String((sub && sub.work_type) || '')) !== -1 ? 'taskhub' : 'production';
}

function meetingIsTaskHubId_(id) {
  return String(id || '').indexOf(MEETING_TASKHUB_ID_PREFIX) === 0;
}

/** Stable Task Hub requestId per row: retrying the same row never creates a second task. */
function meetingFollowUpRequestId_(createdById, syncId, name, ownerId) {
  const parts = [createdById || '', syncId || '', name || ''];
  if (ownerId) parts.push(ownerId); // someone else's task: a different id from the self-owned one
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    parts.join('|'), Utilities.Charset.UTF_8);
  return 'ma-' + bytes.map(function(b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('').slice(0, 40);
}

/** One Task Hub API call with the person's own session. Never throws. */
function meetingTaskHubCall_(action, session, requestId, data) {
  const url = PropertiesService.getScriptProperties().getProperty('TASK_HUB_API_URL');
  if (!url) return { ok: false, error: { message: 'ระบบยังตั้งค่าไม่ครบ (TASK_HUB_API_URL)' } };
  try {
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify({ action: action, session: session, requestId: requestId, data: data }),
      muteHttpExceptions: true,
      followRedirects: true,
    });
    return JSON.parse(res.getContentText());
  } catch (e) {
    return { ok: false, error: { message: 'ติดต่อ Task Hub ไม่ได้ชั่วคราว กรุณากดส่งอีกครั้ง', retryable: true } };
  }
}

/**
 * Creates one follow-up task in Task Hub.
 * ctx = { session, createdById, projectId, projectName, brandId, meetingTitle, meetingDate, sourceRef }
 * Owner = sub.owner_id picked on the review page (any team member), else the person
 * who pressed create. Task Hub checks the id is an active member.
 * @return {{ok:boolean, id?:string, taskId?:string, warning?:string, error?:string}}
 */
function meetingCreateFollowUp_(sub, ctx) {
  if (!ctx.session) return { ok: false, error: 'ไม่พบการเข้าสู่ระบบ Task Hub — กรุณาเข้าสู่ระบบใหม่' };
  const context = ['จากประชุม' + (ctx.meetingTitle ? ': ' + ctx.meetingTitle : '') + (ctx.meetingDate ? ' (' + ctx.meetingDate + ')' : ''),
    sub.owner_hint ? 'ผู้รับผิดชอบที่พูดถึงในประชุม: ' + sub.owner_hint : '',
    sub.work_type ? 'ประเภทงาน: ' + sub.work_type : ''].filter(Boolean).join('\n');
  const data = { subject: String(sub.name || '').slice(0, 500), taskType: 'Follow-up', context: context };
  const picked = /^[0-9a-f-]{32,36}$/i.test(String(sub.owner_id || '')) ? String(sub.owner_id) : '';
  const ownerId = picked || ctx.createdById || '';
  if (ownerId) data.ownerId = ownerId;
  if (sub.due_date) data.dueDate = sub.due_date;
  if (ctx.projectId) data.projectId = ctx.projectId;
  if (ctx.brandId) data.brandId = ctx.brandId;
  // "ให้ลูกค้าเห็น" is ticked by a person on the review page, never by the AI; Task Hub needs a brand for it.
  if (sub.client_visible === true && ctx.brandId) data.clientVisible = true;
  // "ลูกค้าเป็นผู้ทำ" (D-070): only when a person ticked it on the review page (the AI just suggests client_ask/client_by).
  if (sub.waiting_on_client === true) {
    const ask = String(sub.client_ask || '').trim().slice(0, 300), by = String(sub.client_by || '').trim();
    if (!ctx.brandId) return { ok: false, error: 'ลูกค้าเป็นผู้ทำ: ต้องเลือกแบรนด์ของการ์ดก่อน' };
    if (!ask || !/^\d{4}-\d{2}-\d{2}$/.test(by)) return { ok: false, error: 'ลูกค้าเป็นผู้ทำ: ต้องระบุสิ่งที่ต้องการจากลูกค้าและวันที่ต้องการ' };
    data.waitingOnClient = true; data.waitingFor = ask; data.followUpDate = by; data.clientVisible = true;
  }
  if (ctx.sourceRef) data.sourceRef = ctx.sourceRef;

  const requestId = meetingFollowUpRequestId_(ctx.createdById, sub._syncId, sub.name, ownerId !== ctx.createdById ? ownerId : '');
  let res = meetingTaskHubCall_('createTask', ctx.session, requestId, data);
  let linkWarning = '';
  // Task Hub's own page never links projects, so the Project/Brand relation is
  // the newest part: if Notion refuses the task, create it without the links
  // (project name kept in Context) rather than losing it. Own requestId, so a
  // retry of the same row replays this task instead of making another one.
  const code = res && res.error && res.error.code;
  if ((!res || !res.ok) && (code === 'UPSTREAM' || code === 'VALIDATION') && (data.projectId || data.brandId)) {
    console.log(JSON.stringify({ tool: 'meeting', action: 'followUpRetryWithoutLinks', code: code }));
    const plain = Object.assign({}, data);
    delete plain.projectId; delete plain.brandId; delete plain.clientVisible;
    if (plain.waitingOnClient) { plain.context += '\nรอลูกค้า: ' + plain.waitingFor + ' (ภายใน ' + plain.followUpDate + ')'; delete plain.waitingOnClient; delete plain.waitingFor; delete plain.followUpDate; }
    if (ctx.projectName) plain.context = data.context + '\nProject: ' + ctx.projectName;
    res = meetingTaskHubCall_('createTask', ctx.session, requestId.slice(0, 40) + '-nolink', plain);
    if (res && res.ok) linkWarning = 'งาน "' + sub.name + '" เข้า Task Hub แล้ว แต่ผูก Project/Brand ไม่ได้ — ใส่ชื่อ Project ไว้ในรายละเอียดงานแทน' + (data.clientVisible ? ' (ลูกค้ายังไม่เห็นงานนี้)' : '');
  }
  if (!res || !res.ok) {
    const msg = (res && res.error && res.error.message) || 'Task Hub ไม่ตอบกลับ';
    // Visible in Apps Script -> Executions (code + message only, never the meeting text).
    console.log(JSON.stringify({ tool: 'meeting', action: 'followUpFailed', code: (res && res.error && res.error.code) || '', message: msg }));
    return { ok: false, error: msg + ((res && res.error && res.error.code) ? ' [' + res.error.code + ']' : '') };
  }
  const task = (res.data && res.data.task) || {};
  const dup = (res.warnings || []).filter(function(w) { return String(w).indexOf('POSSIBLE_DUPLICATE:') === 0; });
  const dupWarning = dup.length ? 'งาน "' + sub.name + '" อาจซ้ำกับงานที่มีอยู่ใน Task Hub (' + dup.map(function(w) { return w.split(':')[1]; }).join(', ') + ')' : '';
  return {
    ok: true,
    id: MEETING_TASKHUB_ID_PREFIX + (task.pageId || ''),
    taskId: task.taskId || '',
    warning: [linkWarning, dupWarning].filter(Boolean).join(' · '),
  };
}

/** Brand name -> Notion page id (Task Hub stores the relation). '' when unknown. */
function meetingBrandIdByName_(name) {
  if (!name) return '';
  const res = getNotionBrands_();
  const hit = ((res && res.brands) || []).filter(function(b) { return b.name === name; })[0];
  return hit ? hit.id : '';
}
