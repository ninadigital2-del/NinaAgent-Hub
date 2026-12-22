// ==========================================
// Meeting → Notion Agent Pro — entry point
// ==========================================
// Files in this project:
//   Code.js              this file: doGet (the page) + doPost (JSON API for Task Hub)
//   CapacityStandards.js mirror of the Capacity Board's Notion rules (projects,
//                        brands, contacts, scope items, service types, work-type defaults)
//   MeetingInputs.js     turn Drive files (audio / image / PDF / Word / text) into text
//   MeetingAnalyze.js    prompt + analysis + creating Projects/Tasks in Notion
//   MeetingFollowUp.js   follow-up work (General / Operation / PM) -> GEM Task Hub
//   MeetingQuota.js      QT line quota read from the Scope Baseline formulas
//   Auth.js              the ONLY functions the page may call: each checks the
//                        GEM Task Hub login first (PM / COO / CEO only) and logs
//   AuthClient.html      gets the login from NinaAgent Hub (inserted into Index)
// Rule: exactly one doGet and one doPost in the whole project, both here.

function doGet(e) {
  // AuthClient (login from NinaAgent Hub) goes in at the MA_AUTH marker.
  const page = maWithAuthClient_(HtmlService.createHtmlOutputFromFile('Index').getContent(),
    HtmlService.createHtmlOutputFromFile('AuthClient').getContent());
  return HtmlService.createHtmlOutput(page)
    .setTitle('Meeting → Notion Agent Pro (GAS)')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Put the login script into the page: at the MA_AUTH marker, or right after
// <body> when the marker is gone (Apps Script may drop HTML comments).
// A function replacer, so "$" in the script is never treated as a pattern.
function maWithAuthClient_(html, client) {
  if (html.indexOf('<!--MA_AUTH-->') !== -1) return html.replace('<!--MA_AUTH-->', () => client);
  const body = html.match(/<body[^>]*>/i);
  if (!body) throw new Error('Index.html has no <body> for the login script');
  return html.replace(body[0], tag => tag + client);
}

// ---------- JSON API (Task Hub tab "ให้ AI อ่าน", D-044 / D-054) ----------
// POST text/plain body: { action, session, data }  (session = Task Hub login).
// Every action goes through the same Auth.js endpoint the page uses, so the
// login + Meeting Agent tick are checked exactly once, in one place.
// Reply: { ok: true, data } or { ok: false, error: { code, message, retryable } }.
const MA_API_ACTIONS = {
  whoami: (s, d) => maWhoami(s),
  bootstrap: (s, d) => meetingBootstrap(s),
  brandOptions: (s, d) => meetingBrandOptions(s, d.brandId),
  brandLookups: (s, d) => meetingBrandLookups(s),
  createBrand: (s, d) => meetingCreateBrand(s, d.input),
  uploadFile: (s, d) => meetingUploadFile(s, d.name, d.mime, d.base64),
  convertDriveFile: (s, d) => meetingConvertDriveFile(s, d.ref),
  analyze: (s, d) => meetingAnalyze(s, d.input),
  quota: (s, d) => meetingQuota(s, d),
  create: (s, d) => meetingCreate(s, d.payload),
  sopProbe: (s, d) => sopProbe(s),
  sopSuggest: (s, d) => sopSuggest(s, d.input),
};
const MA_API_MAX_BODY = 40 * 1024 * 1024;

function doPost(e) {
  return ContentService.createTextOutput(JSON.stringify(maApi_(e)))
    .setMimeType(ContentService.MimeType.JSON);
}

function maApiError_(code, message, retryable) {
  return { ok: false, error: { code: code, message: message, retryable: !!retryable } };
}

function maApi_(e) {
  const raw = e && e.postData && e.postData.contents;
  if (!raw) return maApiError_('BAD_REQUEST', 'คำขอว่างเปล่า');
  if (raw.length > MA_API_MAX_BODY) return maApiError_('TOO_LARGE', 'ไฟล์ใหญ่เกินไป — อัปโหลดเข้า Drive แล้ววางลิงก์แทน');
  let req;
  try { req = JSON.parse(raw); } catch (err) { return maApiError_('BAD_REQUEST', 'รูปแบบคำขอไม่ถูกต้อง'); }
  if (!req || typeof req !== 'object') return maApiError_('BAD_REQUEST', 'รูปแบบคำขอไม่ถูกต้อง');
  const action = String(req.action || '');
  if (!Object.prototype.hasOwnProperty.call(MA_API_ACTIONS, action)) return maApiError_('UNKNOWN_ACTION', 'ไม่รู้จักคำสั่งนี้');
  const data = req.data && typeof req.data === 'object' ? req.data : {};
  try {
    return { ok: true, data: MA_API_ACTIONS[action](req.session, data) };
  } catch (err) {
    const msg = String((err && err.message) || '');
    const auth = msg.match(/^(AUTH_[A-Z_]+): ?(.*)$/);
    if (auth) {
      const map = { AUTH_REQUIRED: 'UNAUTHENTICATED', AUTH_INVALID: 'UNAUTHENTICATED', AUTH_NO_ACCESS: 'FORBIDDEN' };
      const code = map[auth[1]] || 'UNAVAILABLE';
      return maApiError_(code, auth[2], code === 'UNAVAILABLE');
    }
    // Unexpected: log the detail for us, give the person a plain sentence.
    console.error('API ' + action + ' failed: ' + msg);
    return maApiError_('INTERNAL', 'ระบบขัดข้องชั่วคราว กรุณาลองใหม่', true);
  }
}
