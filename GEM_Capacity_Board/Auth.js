// ============================================================
// Auth — who may use the Capacity Board (S-0, D-040).
// ============================================================
// The web app is deployed "Anyone" (anonymous), so EVERY function in this
// project without a trailing underscore can be called by anyone who has the
// URL, through google.script.run. Therefore:
//
//  * Every function the pages call lives in THIS file, takes the person's
//    GEM Task Hub session as its first argument and checks it first.
//  * Every other function in the project MUST end with "_" (private).
//    test/auth.test.js fails the build if one does not.
//
// The session is the GEM Task Hub login. The page gets it from NinaAgent
// Hub (postMessage, see AuthClient.html) and we ask Task Hub `whoami` who
// it belongs to. A yes is cached for 5 minutes, so switching someone off in
// Notion (Active) reaches the Capacity Board within 5 minutes.
//
// Roles (Notion GEM Team Member → Role):
//   any active Task Hub user → view, create, assign, move, return, mark done
//   PM / COO / CEO (or Task Hub system admin) → also edit, delete,
//                    change status in bulk (PM Task Status Board), add options
//
// Every change is written to the activity log (ActivityLog.js).
//
// Script Properties:
//   TASK_HUB_API_URL          the Task Hub /exec URL (required)
//   EDGE_PRODUCTION_KEY_HASH  SHA-256 (hex) of the `edge-production` key(s),
//                             comma-separated. That key may only create
//                             UNASSIGNED tasks, read the production queue
//                             (prodQueue) and set Status In progress/Done +
//                             Production Stage (prodLifecycle, Production.js).
//                             Leave empty to switch it off.
// ============================================================

const CB_AUTH_CACHE_SEC = 300;
const CB_EDIT_ROLES = ['PM', 'COO', 'CEO'];

function cbSha256Hex_(s) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}

function cbConstantTimeEquals_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Errors reach the page as err.message; the page looks for the AUTH_ prefix.
function cbAuthError_(code, text) {
  return new Error(code + ': ' + text);
}

function cbCallTaskHub_(action, cred) {
  const url = PropertiesService.getScriptProperties().getProperty('TASK_HUB_API_URL');
  if (!url) return { ok: false, error: { code: 'NOT_CONFIGURED' } };
  try {
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify(Object.assign({ action: action, data: {} }, cred)),
      muteHttpExceptions: true,
      followRedirects: true,
    });
    return JSON.parse(res.getContentText());
  } catch (e) {
    console.error('Task Hub call failed: ' + e.message);
    return { ok: false, error: { code: 'UNAVAILABLE' } };
  }
}

// Returns { memberId, nickname, canEdit } or throws an AUTH_ error.
function cbPrincipal_(session) {
  if (typeof session !== 'string' || session.length < 32 || session.length > 200) {
    throw cbAuthError_('AUTH_REQUIRED', 'กรุณาเข้าสู่ระบบ Task Hub ก่อน');
  }
  if (!PropertiesService.getScriptProperties().getProperty('TASK_HUB_API_URL')) {
    throw cbAuthError_('AUTH_NOT_CONFIGURED', 'ระบบยังตั้งค่าไม่ครบ (TASK_HUB_API_URL)');
  }
  const cache = CacheService.getScriptCache();
  const key = 'cbauth:' + cbSha256Hex_(session);
  const hit = cache.get(key);
  if (hit) return cbRequireAnyTool_(JSON.parse(hit));

  const res = cbCallTaskHub_('whoami', { session: session });
  if (res && res.ok && res.data && res.data.me) {
    const me = res.data.me;
    const roles = me.roles || [];
    const p = {
      memberId: me.memberId || '',
      nickname: me.nickname || '',
      canEdit: me.isAdmin === true || roles.some(r => CB_EDIT_ROLES.indexOf(r) !== -1),
      // Hub per-page access ticks; null = admin or an older Task Hub (no limit).
      tools: me.isAdmin === true || !Array.isArray(me.tools) ? null : me.tools,
    };
    cache.put(key, JSON.stringify(p), CB_AUTH_CACHE_SEC);
    cbRequireAnyTool_(p);
    return p;
  }
  const code = res && res.error && res.error.code;
  if (code === 'UNAUTHENTICATED' || code === 'FORBIDDEN') {
    throw cbAuthError_('AUTH_INVALID', 'การเข้าสู่ระบบหมดอายุ หรือบัญชีนี้ยังไม่มีสิทธิ์ใช้งาน กรุณาเข้าสู่ระบบ Task Hub ใหม่');
  }
  throw cbAuthError_('AUTH_UNAVAILABLE', 'ตรวจสอบการเข้าสู่ระบบไม่ได้ชั่วคราว กรุณาลองใหม่');
}

// Per-page access (Hub → จัดการผู้ใช้ → สิทธิ์เข้าหน้า). This project serves
// two Hub pages: "capacity" (the board) and "statusboard" (PM Task Status
// Board). Shared look-ups (brands, projects...) need either tick.
function cbHasTool_(p, toolId) { return !p.tools || p.tools.indexOf(toolId) !== -1; }

function cbRequireAnyTool_(p) {
  if (cbHasTool_(p, 'capacity') || cbHasTool_(p, 'statusboard')) return p;
  throw cbAuthError_('AUTH_NO_ACCESS', 'บัญชีนี้ยังไม่มีสิทธิ์ใช้หน้านี้ — ติดต่อผู้ดูแลระบบ');
}

function cbRequireTool_(p, toolId) {
  if (cbHasTool_(p, toolId)) return p;
  throw cbAuthError_('AUTH_NO_ACCESS', toolId === 'statusboard'
    ? 'บัญชีนี้ยังไม่มีสิทธิ์ใช้ PM Task Status Board — ติดต่อผู้ดูแลระบบ'
    : 'บัญชีนี้ยังไม่มีสิทธิ์ใช้ Capacity Board — ติดต่อผู้ดูแลระบบ');
}

// A refused edit is logged too (who tried, what).
// Who created it — always from the login, never from what the page sent.
function cbStampCreator_(body, p) {
  return Object.assign({}, body || {}, { createdById: (p && p.memberId) || '' });
}

function cbRequireEdit_(p, action, body) {
  if (!p.canEdit) {
    if (action) cbLog_(p, action, body, 'denied: not PM/COO/CEO');
    throw new Error('FORBIDDEN: เฉพาะ PM / COO / CEO เท่านั้นที่แก้ไขหรือลบงานได้');
  }
  return p;
}

// ---------- endpoints called by the pages (google.script.run) ----------
// Each one: check the session first, then call the private implementation.

// Who am I — the page uses it to show the name and hide PM-only buttons.
function cbWhoami(session) { const p = cbPrincipal_(session); return { nickname: p.nickname, canEdit: p.canEdit }; }

// Reads (any active Task Hub user)
function getAllData(session) { cbRequireTool_(cbPrincipal_(session), 'capacity'); return getAllDataCached_(); }
function getNotionBrands(session) { cbPrincipal_(session); return getNotionBrands_(); }
function getNotionProjects(session) { cbPrincipal_(session); return getNotionProjects_(); }
function getProjectOwnerOptions(session) { cbPrincipal_(session); return getProjectOwnerOptions_(); }
function cbBrandLookups(session) { cbRequireTool_(cbPrincipal_(session), 'capacity'); return cbBrandLookups_(); }
// New Brand (+ Company + Contacts) — PM / COO / CEO only (D-079).
function cbCreateBrand(session, input) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); cbRequireEdit_(p, 'createBrand', input); return cbDo_(p, 'createBrand', input, () => cbCreateBrand_(input)); }
function getContactsForBrand(session, brandId) { cbPrincipal_(session); return getContactsForBrand_(brandId); }
function getScopeItemsForBrand(session, brandId) { cbPrincipal_(session); return getScopeItemsForBrand_(brandId); }
function getServiceTypeOptions(session) { cbPrincipal_(session); return getServiceTypeOptions_(); }
function getEditTaskDetails(session, body) { cbRequireTool_(cbPrincipal_(session), 'capacity'); return getEditTaskDetails_(body); }
function getTasksForStatusBoard(session) { cbRequireTool_(cbPrincipal_(session), 'statusboard'); return getTasksForStatusBoard_(); }

// Day-to-day work (any active Task Hub user). Changes are logged (ActivityLog.js).
function handleCreateTask(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); const b = cbStampCreator_(body, p); return cbDo_(p, 'create', b, () => handleCreateTask_(b)); }
function handleAssign(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); return cbDo_(p, 'assign', body, () => handleAssign_(body)); }
function handleRelocate(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); return cbDo_(p, 'move', body, () => handleRelocate_(body)); }
function handleUnassignTask(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); return cbDo_(p, 'returnToPool', body, () => handleUnassignTask_(body)); }
function handleMarkDone(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); return cbDo_(p, 'markDone', body, () => handleMarkDone_(body)); }
function analyzeCalendarImage(session, input) { cbRequireTool_(cbPrincipal_(session), 'capacity'); return analyzeCalendarImage_(input); }
function handleBulkCreateCalendarPlan(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); const b = cbStampCreator_(body, p); return cbDo_(p, 'calendarImport', b, () => handleBulkCreateCalendarPlan_(b)); }
// Edit modal: ลง Content Planner ให้งานที่สร้างไว้แล้ว (เหมือนการแก้ไขงาน → PM / COO / CEO)
function pushTaskToPlanner(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); cbRequireEdit_(p, 'pushToPlanner', body); return cbDo_(p, 'pushToPlanner', body, () => pushTaskToPlanner_(body)); }
function pushPostsToContentPlanner(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); return cbDo_(p, 'pushToPlanner', body, () => pushPostsToContentPlanner_(body)); }

// Edit / delete / settings (PM, COO, CEO)
function handleEditTask(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); cbRequireEdit_(p, 'edit', body); return cbDo_(p, 'edit', body, () => handleEditTask_(body)); }
function handleEditNotionTask(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); cbRequireEdit_(p, 'edit', body); return cbDo_(p, 'edit', body, () => handleEditNotionTask_(body)); }
function handleDeleteTaskPermanently(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); cbRequireEdit_(p, 'delete', body); return cbDo_(p, 'delete', body, () => handleDeleteTaskPermanently_(body)); }
function handleDeleteNotionTask(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); cbRequireEdit_(p, 'delete', body); return cbDo_(p, 'delete', body, () => handleDeleteNotionTask_(body)); }
function bulkUpdateStatus(session, pageIds, newStatus) {
  const p = cbRequireTool_(cbPrincipal_(session), 'statusboard');
  const body = { pageIds: pageIds, newStatus: newStatus };
  cbRequireEdit_(p, 'bulkStatus', body);
  return cbDo_(p, 'bulkStatus', body, () => bulkUpdateStatus_(pageIds, newStatus));
}
// Lead Projects (D-076): หน้า PM Task Status Board — อ่านต้องมีสิทธิ์ statusboard, แก้ต้อง PM/COO/CEO
function getLeadProjects(session) { cbRequireTool_(cbPrincipal_(session), 'statusboard'); return getLeadProjects_(); }
function handleUpdateLeadStatus(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'statusboard'); cbRequireEdit_(p, 'leadStatus', body); return cbDo_(p, 'leadStatus', body, () => handleUpdateLeadStatus_(body)); }
function handleCreateProjectFromLead(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'statusboard'); cbRequireEdit_(p, 'leadWon', body); return cbDo_(p, 'leadWon', body, () => handleCreateProjectFromLead_(body)); }
function addSetting(session, body) { const p = cbRequireTool_(cbPrincipal_(session), 'capacity'); cbRequireEdit_(p, 'addOption', body); return cbDo_(p, 'addOption', body, () => addDropdownSetting_(body && body.type, body && body.newValue)); }

// ---------- doPost (JSON API) ----------
// Same rules as the page. body.session = Task Hub session, or
// body.agentKey = the edge-production key (createTask without assignee only).

const CB_POST_ACTIONS = {
  assign: { edit: false, log: 'assign', run: b => handleAssign_(b) },
  markDone: { edit: false, log: 'markDone', run: b => handleMarkDone_(b) },
  relocate: { edit: false, log: 'move', run: b => handleRelocate_(b) },
  unassign: { edit: false, log: 'returnToPool', run: b => handleUnassignTask_(b) },
  createTask: { edit: false, log: 'create', run: b => handleCreateTask_(b) },
  edit: { edit: true, log: 'edit', run: b => handleEditTask_(b) },
  editNotion: { edit: true, log: 'edit', run: b => handleEditNotionTask_(b) },
  deletePermanent: { edit: true, log: 'delete', run: b => handleDeleteTaskPermanently_(b) },
  deleteNotion: { edit: true, log: 'delete', run: b => handleDeleteNotionTask_(b) },
  addSetting: { edit: true, log: 'addOption', run: b => addDropdownSetting_(b.type, b.newValue) },
};

// EDGE_PRODUCTION_KEY_HASH may hold several hashes separated by commas
// (one per caller: staging Worker, production Worker — D-087 "key แยกต่อผู้เรียก").
function cbEdgeKeyOk_(agentKey) {
  const want = String(PropertiesService.getScriptProperties().getProperty('EDGE_PRODUCTION_KEY_HASH') || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(s => /^[0-9a-f]{64}$/.test(s));
  if (!want.length) return false;
  if (typeof agentKey !== 'string' || agentKey.length < 32 || agentKey.length > 200) return false;
  const got = cbSha256Hex_(agentKey);
  let ok = false;
  want.forEach(w => { if (cbConstantTimeEquals_(got, w)) ok = true; });
  return ok;
}

// What the edge-production key may do (13 §15.2, D-087). Nothing else.
const CB_EDGE_ACTIONS = {
  prodQueue: b => prodQueue_(b),
  prodLifecycle: b => prodLifecycle_(b),
  prodCapture: b => prodCapture_(b),
  prodInventory: () => prodInventory_(),   // PH-8 step 1: read-only list of open sheet rows (Inventory.js)
  prodTaskCheck: b => prodTaskCheck_(b),  // PH-10 (CC-5): one task, read live when a graphic presses Start
};

// PH-10 (13 §7.7): Content Planner reports a post's status change with the key pair these two
// projects already share (Capacity Board CONTENT_PLANNER_SERVICE_KEY = planner PLANNER_SERVICE_KEY).
// It may do this one thing; Lifecycle.js decides what the task's Status becomes.
const CB_PLANNER_ACTIONS = {
  contentStatus: b => lifeContentStatus_(b),
};
// PM's LINE button via Make (M1, T41): its own key, Script Property LINE_CONFIRM_KEY. It is made
// there the first time the board page opens (or a call arrives) while empty — nobody sees it; the
// COO copies it from Script Properties into the Make module. To rotate: delete it, open the board.
function cbEnsureLineKey_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('LINE_CONFIRM_KEY')) return false;
  props.setProperty('LINE_CONFIRM_KEY', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  return true;
}
function cbLineKeyOk_(key) {
  if (cbEnsureLineKey_()) return false;
  const want = String(PropertiesService.getScriptProperties().getProperty('LINE_CONFIRM_KEY') || '');
  if (typeof key !== 'string' || key.length !== want.length) return false;
  return cbConstantTimeEquals_(key, want);
}
function cbPlannerKeyOk_(key) {
  const want = String(PropertiesService.getScriptProperties().getProperty('CONTENT_PLANNER_SERVICE_KEY') || '');
  if (want.length < 32 || typeof key !== 'string' || key.length !== want.length) return false;
  return cbConstantTimeEquals_(key, want);
}

function cbHandlePost_(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'invalid request' };
  if (Object.prototype.hasOwnProperty.call(CB_PLANNER_ACTIONS, body.action)) {
    if (!cbPlannerKeyOk_(body.serviceKey)) return { ok: false, error: 'AUTH_INVALID' };
    try { return CB_PLANNER_ACTIONS[body.action](body); } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 200) }; }
  }
  if (body.action === 'lineConfirm') {
    if (!cbLineKeyOk_(body.lineKey)) return { ok: false, error: 'AUTH_INVALID', message: 'ระบบยังไม่ได้ตั้งค่า — แจ้งแอดมิน' };
    try { return lifeLineConfirm_(body); } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 200), message: 'บันทึกไม่สำเร็จ ลองกดใหม่อีกครั้ง' }; }
  }
  const edgeOnly = Object.prototype.hasOwnProperty.call(CB_EDGE_ACTIONS, body.action);
  const route = Object.prototype.hasOwnProperty.call(CB_POST_ACTIONS, body.action) ? CB_POST_ACTIONS[body.action] : null;
  if (!route && !edgeOnly) return { ok: false, error: 'Unknown action' };

  if (edgeOnly) {
    if (body.agentKey === undefined || !cbEdgeKeyOk_(body.agentKey)) return { ok: false, error: 'AUTH_INVALID' };
    const clean = Object.assign({}, body);
    delete clean.agentKey;
    let res;
    try { res = CB_EDGE_ACTIONS[body.action](clean); } catch (e) { res = { ok: false, error: String(e && e.message || e).slice(0, 200) }; }
    // Only a real Status change is logged (prodQueue runs every 2 minutes; stage writes follow every press).
    if (body.action === 'prodLifecycle' && res && res.status === 'set') {
      cbBumpDataVersion_();
      cbLog_({ memberId: '', nickname: 'edge-production', via: 'edge-production' }, 'prodLifecycle', { taskId: clean.taskId, status: clean.status }, 'ok');
    }
    if (body.action === 'prodCapture' && res && res.ok && !res.replay) {
      cbBumpDataVersion_();
      cbLog_({ memberId: clean.memberId, nickname: res.assignee, via: 'edge-production' }, 'prodCapture', { taskId: res.taskId, pm: clean.pm }, 'ok');
    }
    if (body.action === 'prodLifecycle' && res && res.unassign === 'set') {
      cbBumpDataVersion_();
      cbLog_({ memberId: '', nickname: 'edge-production', via: 'edge-production' }, 'prodLifecycle', { taskId: clean.taskId, unassign: true }, 'ok');
    }
    if (body.action === 'prodInventory' && res && res.ok) {
      cbLog_({ memberId: '', nickname: 'edge-production', via: 'edge-production' }, 'prodInventory', { jobs: res.summary && res.summary.jobs }, 'ok');
    }
    return res;
  }

  if (body.agentKey !== undefined) {
    if (!cbEdgeKeyOk_(body.agentKey)) return { ok: false, error: 'AUTH_INVALID' };
    if (body.action !== 'createTask') return { ok: false, error: 'FORBIDDEN: edge-production may only create tasks' };
    if (body.assignee) return { ok: false, error: 'FORBIDDEN: edge-production may only create unassigned tasks' };
    const clean = cbStampCreator_(body, null);
    delete clean.agentKey;
    const edge = { memberId: '', nickname: 'edge-production', via: 'edge-production' };
    return cbDo_(edge, route.log, clean, () => route.run(clean));
  }

  const clean = Object.assign({}, body);
  delete clean.session;
  delete clean.createdById;
  let p;
  try {
    p = cbRequireTool_(cbPrincipal_(body.session), 'capacity');
    p = Object.assign({}, p, { via: 'api' });
    if (route.edit) cbRequireEdit_(p, route.log, clean);
  } catch (e) {
    return { ok: false, error: e.message };
  }
  const stamped = cbStampCreator_(clean, p);
  return cbDo_(p, route.log, stamped, () => route.run(stamped));
}
