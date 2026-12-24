// ============================================================
// Router — the ONLY doGet/doPost in this project (same rule as the
// Capacity Board Router.js: never add another one anywhere).
// Every response is JSON {ok, data, warnings} | {ok:false, error}.
// Credentials travel in the POST body only.
// ============================================================

var PUBLIC_ACTIONS = ['loginStart', 'login', 'logout'];

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: 'GEM Task Hub API' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  return json(handleRequest_(e));
}

function handleRequest_(e) {
  var req = null;
  try {
    // One request = one Apps Script execution; start without a per-request copy.
    TaskService.resetMemo();
    var cfg = Config.load();
    req = Guard.parse(e, cfg);
    if (req.action === 'loginStart') return ok(Auth.loginStart());
    if (req.action === 'login') return ok(Auth.login(req.data));
    if (req.action === 'logout') return ok(Auth.logout(req.session));
    if (req.action === 'health') {
      var pa = Auth.authenticate(req);
      if (!pa.isAdmin) throw apiError('FORBIDDEN', 'admin only');
      return ok(Jobs.health());
    }
    if (Admin.isKnown(req.action)) return ok(Admin.handle(Auth.authenticate(req), req));
    if (!TaskService.isKnown(req.action)) throw apiError('VALIDATION', 'unknown action');
    var p = Auth.authenticate(req);
    // People need the Task Hub tick (Access.js); whoami stays open because
    // the other tools use it to read a person's ticks.
    if (p.via === 'session' && req.action !== 'whoami' && !Access.can(p, 'taskhub')) throw apiError('FORBIDDEN', 'บัญชีนี้ไม่มีสิทธิ์ใช้ Task Hub — ติดต่อผู้ดูแลระบบ');
    var out = TaskService.handle(p, req);
    var warnings = (out && out.warnings) || [];
    if (out && out.warnings) delete out.warnings;
    return ok(out, warnings);
  } catch (err) {
    return fail(err, req);
  }
}

function ok(data, warnings) { return { ok: true, data: data || {}, warnings: warnings || [] }; }

function fail(err, req) {
  if (err && err.isApiError) {
    return { ok: false, error: { code: err.code, message: err.message, retryable: RETRYABLE_CODES.indexOf(err.code) !== -1 } };
  }
  Logs.error('Router', (req && req.action) || 'unknown', err);
  return { ok: false, error: { code: 'INTERNAL', message: 'เกิดข้อผิดพลาดภายในระบบ', retryable: false } };
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- admin helpers (run from the Apps Script editor) ----------

function setupOpsSheet() {
  var id = Config.prop('OPS_SHEET_ID');
  if (!id) {
    var ss = SpreadsheetApp.create('GEM Task Hub — Ops');
    PropertiesService.getScriptProperties().setProperty('OPS_SHEET_ID', ss.getId());
  }
  OpsStore._reset();
  return OpsStore.setup();
}

function installTriggers() { return Jobs.installTriggers(); }
function healthCheck() { return JSON.stringify(Jobs.health(), null, 2); }
function revokeAllSessions() { return Auth.revokeSessions(null); }
function revokeSessionsFor(memberId) { Principal.invalidate(memberId); return Auth.revokeSessions(memberId); }

// Registers an agent key by its SHA-256 hash. The key itself is generated
// on the agent's host (e.g. `openssl rand -hex 32`) and never reaches this
// server, the editor or any log. Hash it there with:
//   printf %s "$KEY" | shasum -a 256
function registerAgentKeyHash(agentId, memberId, sha256Hex) {
  if (!/^[0-9a-f]{64}$/.test(String(sha256Hex))) throw new Error('expected a 64-char lowercase hex SHA-256');
  var allowed = ['createTask', 'searchTasks', 'listTasks', 'updateProgress', 'completeTask', 'getRequestStatus'];
  var map = JSON.parse(Config.prop('AGENT_KEYS') || '{}');
  map[sha256Hex] = { agentId: agentId, memberId: memberId, allowedActions: allowed, enabled: true, createdAt: new Date().toISOString() };
  PropertiesService.getScriptProperties().setProperty('AGENT_KEYS', JSON.stringify(map));
  return 'registered ' + agentId;
}

// The Content Planner's key: it may only read tasks per brand (brandTasks).
// memberId = the Notion page id of an Active pilot member (e.g. the COO).
// The hash comes from the planner's setupTaskHubLink().
function registerContentPlannerKeyHash(memberId, sha256Hex) {
  if (!/^[0-9a-f]{64}$/.test(String(sha256Hex))) throw new Error('expected a 64-char lowercase hex SHA-256');
  var map = JSON.parse(Config.prop('AGENT_KEYS') || '{}');
  Object.keys(map).forEach(function (h) { if (map[h].agentId === 'content-planner') delete map[h]; });
  map[sha256Hex] = { agentId: 'content-planner', memberId: memberId, allowedActions: ['brandTasks'], enabled: true, createdAt: new Date().toISOString() };
  PropertiesService.getScriptProperties().setProperty('AGENT_KEYS', JSON.stringify(map));
  return 'registered content-planner';
}

// The LINE gateway's key (gem-edge, D-111): a DELEGATE — every call names the member
// it acts for (`actAs`, taken from the LINE binding) and that member is re-checked like a
// session user (Active, pilot, role). It may only create follow-up tasks, read the
// brand/member lists, and cancel what it just created. Source = LINE.
// Run once after the first gem-edge deploy with LINE tasks on; the hash is printed by the
// deploy workflow (a hash is not the key; safe in the repo). Re-run with a new hash after a rotation.
var EDGE_LINE_KEY_HASH = '';
function setupEdgeLine() {
  return registerEdgeLineKeyHash(EDGE_LINE_KEY_HASH);
}

function registerEdgeLineKeyHash(sha256Hex) {
  if (!/^[0-9a-f]{64}$/.test(String(sha256Hex))) throw new Error('expected a 64-char lowercase hex SHA-256');
  var map = JSON.parse(Config.prop('AGENT_KEYS') || '{}');
  Object.keys(map).forEach(function (h) { if (map[h].agentId === 'edge-line') delete map[h]; });
  map[sha256Hex] = { agentId: 'edge-line', delegate: true, source: 'LINE', allowedActions: ['createTask', 'lookup', 'cancelTask', 'getRequestStatus'], enabled: true, createdAt: new Date().toISOString() };
  PropertiesService.getScriptProperties().setProperty('AGENT_KEYS', JSON.stringify(map));
  return 'registered edge-line';
}

// The Web Push sender's key (gem-edge, D-060): read-only — the feed of new
// assignments and the morning digest counts. memberId = an Active admin
// (e.g. the COO). The hash is printed by the deploy workflow's first run.
// One click after the first gem-edge deploy: registers the key whose hash
// that deploy printed, bound to the first system admin. (A hash is not the
// key; it is safe in the repo.) After a key rotation use
// registerEdgeNotifyKeyHash() with the new hash instead.
var EDGE_NOTIFY_KEY_HASH = '886cff34cf912c11a8b30407a72a2d95f5970bfdaa67710b76fce5cee0db27da';
function setupEdgeNotify() {
  var admin = Config.list('SYSTEM_ADMIN_MEMBER_IDS')[0];
  if (!admin) throw new Error('SYSTEM_ADMIN_MEMBER_IDS is empty');
  return registerEdgeNotifyKeyHash(String(admin).trim(), EDGE_NOTIFY_KEY_HASH);
}

function registerEdgeNotifyKeyHash(memberId, sha256Hex) {
  if (!/^[0-9a-f]{64}$/.test(String(sha256Hex))) throw new Error('expected a 64-char lowercase hex SHA-256');
  var map = JSON.parse(Config.prop('AGENT_KEYS') || '{}');
  Object.keys(map).forEach(function (h) { if (map[h].agentId === 'edge-notify') delete map[h]; });
  map[sha256Hex] = { agentId: 'edge-notify', memberId: memberId, allowedActions: ['notifyFeed', 'dueDigest'], enabled: true, source: 'gem-edge', createdAt: new Date().toISOString() };
  PropertiesService.getScriptProperties().setProperty('AGENT_KEYS', JSON.stringify(map));
  return 'registered edge-notify';
}

function disableAgent(agentId) {
  var map = JSON.parse(Config.prop('AGENT_KEYS') || '{}');
  Object.keys(map).forEach(function (h) { if (map[h].agentId === agentId) map[h].enabled = false; });
  PropertiesService.getScriptProperties().setProperty('AGENT_KEYS', JSON.stringify(map));
  return 'disabled';
}

// Reads the integration's own bot user id from Notion and stores it as
// NOTION_BOT_ID (used to tell our writes apart from people's edits).
function detectNotionBotId() {
  var res = NotionRepo.request('users/me', 'get');
  if (!res.ok || !res.json || res.json.type !== 'bot') throw new Error('Notion users/me failed — check NOTION_API_KEY');
  PropertiesService.getScriptProperties().setProperty('NOTION_BOT_ID', res.json.id);
  return 'NOTION_BOT_ID set';
}
