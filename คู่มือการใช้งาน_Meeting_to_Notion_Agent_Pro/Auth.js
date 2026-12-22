// ============================================================
// Auth — who may use the Meeting Agent (SEC-4).
// ============================================================
// The web app is deployed "Anyone" (anonymous), so EVERY function in this
// project without a trailing underscore can be called by anyone who has the
// URL, through google.script.run. Therefore:
//
//  * Every function the page calls lives in THIS file, takes the person's
//    GEM Task Hub session as its first argument and checks it first.
//  * Every other function in the project MUST end with "_" (private).
//    test/meeting.test.js fails the build if one does not.
//
// The session is the GEM Task Hub login. The page gets it from NinaAgent
// Hub (postMessage, see AuthClient.html) and we ask Task Hub `whoami` who
// it belongs to. A yes is cached for 5 minutes.
//
// Who may use it: whoever has the "Meeting Agent" tick in the Hub's
// "จัดการผู้ใช้ → สิทธิ์เข้าหน้า" (me.tools contains "meeting"). The default
// for that tick is PM / COO / CEO; system admins always may. If Task Hub is
// older and sends no tools list, the same default (PM/COO/CEO/admin) applies.
//
// Script Properties:
//   TASK_HUB_API_URL   the Task Hub /exec URL (required)
// ============================================================

const MA_AUTH_CACHE_SEC = 300;
const MA_TOOL_ID = 'meeting';
const MA_DEFAULT_ROLES = ['PM', 'COO', 'CEO'];

function maSha256Hex_(s) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}

// Errors reach the page as err.message; the page looks for the AUTH_ prefix.
function maAuthError_(code, text) {
  return new Error(code + ': ' + text);
}

function maCallTaskHub_(action, cred) {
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

function maAllowed_(me) {
  if (me.isAdmin === true) return true;
  if (Array.isArray(me.tools)) return me.tools.indexOf(MA_TOOL_ID) !== -1;
  return (me.roles || []).some(r => MA_DEFAULT_ROLES.indexOf(r) !== -1);
}

// Adding a Brand (+ Company + Contacts) is for PM / COO / CEO and admins only,
// even if someone else was given the Meeting Agent tick (D-079).
function maCanCreateBrand_(me) {
  return me.isAdmin === true || (me.roles || []).some(r => MA_DEFAULT_ROLES.indexOf(r) !== -1);
}

// Returns { memberId, nickname, canBrand } or throws an AUTH_ error.
function maPrincipal_(session) {
  if (typeof session !== 'string' || session.length < 32 || session.length > 200) {
    throw maAuthError_('AUTH_REQUIRED', 'กรุณาเข้าสู่ระบบ Task Hub ก่อน');
  }
  if (!PropertiesService.getScriptProperties().getProperty('TASK_HUB_API_URL')) {
    throw maAuthError_('AUTH_NOT_CONFIGURED', 'ระบบยังตั้งค่าไม่ครบ (TASK_HUB_API_URL)');
  }
  const cache = CacheService.getScriptCache();
  const key = 'maauth:' + maSha256Hex_(session);
  const hit = cache.get(key);
  if (hit) {
    const p = JSON.parse(hit);
    if (!p.allowed) throw maAuthError_('AUTH_NO_ACCESS', 'บัญชีนี้ยังไม่มีสิทธิ์ใช้ Meeting Agent');
    return p;
  }

  const res = maCallTaskHub_('whoami', { session: session });
  if (res && res.ok && res.data && res.data.me) {
    const me = res.data.me;
    const p = { memberId: me.memberId || '', nickname: me.nickname || '', allowed: maAllowed_(me), canBrand: maCanCreateBrand_(me) };
    cache.put(key, JSON.stringify(p), MA_AUTH_CACHE_SEC);
    if (!p.allowed) {
      maLog_(p, 'denied', 'no Meeting Agent access');
      throw maAuthError_('AUTH_NO_ACCESS', 'บัญชีนี้ยังไม่มีสิทธิ์ใช้ Meeting Agent');
    }
    return p;
  }
  const code = res && res.error && res.error.code;
  if (code === 'UNAUTHENTICATED' || code === 'FORBIDDEN') {
    throw maAuthError_('AUTH_INVALID', 'การเข้าสู่ระบบหมดอายุ หรือบัญชีนี้ยังไม่มีสิทธิ์ใช้งาน กรุณาเข้าสู่ระบบ Task Hub ใหม่');
  }
  throw maAuthError_('AUTH_UNAVAILABLE', 'ตรวจสอบการเข้าสู่ระบบไม่ได้ชั่วคราว กรุณาลองใหม่');
}

// One line per action in the Apps Script log (Executions): who, what.
// Never the meeting text, files or keys.
function maLog_(p, action, detail) {
  console.log(JSON.stringify({ tool: 'meeting', who: (p && p.memberId) || '', name: (p && p.nickname) || '', action: action, detail: detail || '' }));
}

// ---------- endpoints called by the page (google.script.run) ----------

function maWhoami(session) { const p = maPrincipal_(session); return { nickname: p.nickname }; }

function meetingBootstrap(session) { maPrincipal_(session); return meetingBootstrap_(); }
function meetingBrandOptions(session, brandId) { maPrincipal_(session); return meetingBrandOptions_(brandId); }
function meetingBrandLookups(session) { maPrincipal_(session); return meetingBrandLookups_(); }
function meetingCreateBrand(session, input) {
  const p = maPrincipal_(session);
  if (!p.canBrand) throw maAuthError_('AUTH_NO_ACCESS', 'เพิ่มแบรนด์ใหม่ได้เฉพาะ PM / COO / CEO');
  return meetingCreateBrand_(input, p);
}
function meetingQuota(session, data) { maPrincipal_(session); return meetingQuota_(data); }

function meetingUploadFile(session, name, mime, base64) {
  const p = maPrincipal_(session);
  maLog_(p, 'upload', String(mime || ''));
  return meetingUploadFile_(name, mime, base64);
}

function meetingConvertDriveFile(session, ref) {
  const p = maPrincipal_(session);
  maLog_(p, 'driveFile', '');
  return meetingConvertDriveFile_(ref);
}

function meetingAnalyze(session, input) {
  const p = maPrincipal_(session);
  maLog_(p, 'analyze', '');
  return meetingAnalyze_(input);
}

// SOP Intelligence step 1: can this project read the SOP databases? (read-only, counts only)
function sopProbe(session) {
  const p = maPrincipal_(session);
  maLog_(p, 'sopProbe', '');
  return sopProbe_();
}

// SOP Intelligence step 4: tasks suggested from the project's SOP recipe. Read-only; the person confirms.
function sopSuggest(session, input) {
  const p = maPrincipal_(session);
  maLog_(p, 'sopSuggest', '');
  return sopSuggest_(input);
}

// Who created the tasks — always from the login, never from what the page sent.
function meetingCreate(session, payload) {
  const p = maPrincipal_(session);
  const res = meetingCreate_(payload, p.memberId, session);
  maLog_(p, 'create', 'production: ' + ((res && res.productionCount) || 0) + ', follow-up: ' + ((res && res.followUpCount) || 0));
  return res;
}
