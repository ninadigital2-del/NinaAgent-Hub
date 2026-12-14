// ============================================================
// Admin — the "จัดการผู้ใช้" page (user-admin.html). System admins
// (SYSTEM_ADMIN_MEMBER_IDS) manage which Google email may log in as which
// GEM Team Member, i.e. the Ops "Logins" tab, without opening the sheet.
// Active / Role stay in Notion (the source of truth); this page only links
// there. Session users only — agent keys can never call these actions.
// ============================================================

var ADMIN_ACTIONS = ['adminListUsers', 'adminAddLogin', 'adminRemoveLogin', 'adminGetAccess', 'adminSetRoleAccess', 'adminSetMemberAccess', 'adminSuspendMember'];

var Admin = (function () {
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function norm(email) { return String(email || '').trim().toLowerCase(); }

  function assertAdmin(p) {
    if (p.via !== 'session' || !p.isAdmin) throw apiError('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
  }

  function loginRows() {
    return OpsStore.readAll('Logins').filter(function (r) { return norm(r.email); });
  }

  function allMembers() {
    return NotionRepo.queryAll(Config.prop('TEAM_MEMBER_DB_ID'), {}).map(Principal.memberFromPage);
  }

  function notionUrl(id) { return 'https://www.notion.so/' + String(id).replace(/-/g, ''); }

  // Pilot: ["ALL"] lets every Active member in; otherwise only listed ids.
  function status(m, emails) {
    if (!m.active) return 'inactive';
    if (!Principal.inPilot(m.id)) return 'notPilot';
    if (!emails.length) return 'noEmail';
    return 'ok';
  }

  function listUsers() {
    var rows = loginRows();
    var bound = {};
    OpsStore.readAll('Identity').forEach(function (r) {
      var id = String(r.memberId);
      if (!bound[id] || String(r.boundAt) > bound[id]) bound[id] = String(r.boundAt);
    });
    var members = allMembers();
    var known = {};
    var users = members.map(function (m) {
      known[m.id] = true;
      var emails = rows.filter(function (r) { return String(r.memberId).trim() === m.id; }).map(function (r) { return norm(r.email); });
      return { id: m.id, nickname: m.nickname, name: m.name, roles: m.roles, active: m.active,
        isAdmin: Principal.isAdmin(m.id), emails: emails, firstLoginAt: bound[m.id] || '',
        status: status(m, emails), notionUrl: notionUrl(m.id) };
    });
    var order = { ok: 0, noEmail: 1, notPilot: 2, inactive: 3 };
    users.sort(function (a, b) { return (order[a.status] - order[b.status]) || a.nickname.localeCompare(b.nickname, 'th'); });
    // Rows pointing at nobody (typo or deleted member): shown so they can be cleaned up.
    var orphans = rows.filter(function (r) { return !known[String(r.memberId).trim()]; })
      .map(function (r) { return { email: norm(r.email), memberId: String(r.memberId).trim() }; });
    var pilot = Config.list('PILOT_MEMBER_IDS');
    return { users: users, orphans: orphans, pilotAll: Principal.pilotAll(), pilotCount: pilot.length };
  }

  function withLock(fn) {
    var lock = LockService.getScriptLock();
    try { lock.waitLock(Config.load().LOCK_WAIT_MS); } catch (e) { throw apiError('BUSY', 'ระบบกำลังทำงานอื่นอยู่ กรุณาลองใหม่', true); }
    try { return fn(); } finally { lock.releaseLock(); }
  }

  function audit(p, action, memberId, email) {
    Logs.activity('', memberId, p.memberId, action, ['email'], null, { email: email });
  }

  function addLogin(p, data) {
    var email = norm(data.email);
    var memberId = String(data.memberId || '').trim();
    if (!EMAIL_RE.test(email) || email.length > 200) throw apiError('VALIDATION', 'รูปแบบอีเมลไม่ถูกต้อง');
    if (!/^[0-9a-f-]{32,36}$/i.test(memberId)) throw apiError('VALIDATION', 'กรุณาเลือกสมาชิก');
    var m = Principal.getMember(memberId);
    if (!m) throw apiError('VALIDATION', 'ไม่พบสมาชิกนี้ใน GEM Team Member');
    return withLock(function () {
      var same = loginRows().filter(function (r) { return norm(r.email) === email; });
      var other = same.filter(function (r) { return String(r.memberId).trim() !== memberId; });
      if (other.length) throw apiError('CONFLICT', 'อีเมลนี้ผูกกับสมาชิกคนอื่นอยู่แล้ว ลบออกจากคนนั้นก่อน');
      if (same.length) return { added: false, email: email, memberId: memberId };
      OpsStore.append('Logins', { email: email, memberId: memberId, note: m.nickname + ' · by admin ' + new Date().toISOString().slice(0, 10) });
      audit(p, 'admin.loginAdd', memberId, email);
      return { added: true, email: email, memberId: memberId };
    });
  }

  function removeLogin(p, data) {
    var email = norm(data.email);
    if (!email) throw apiError('VALIDATION', 'ไม่ระบุอีเมล');
    return withLock(function () {
      var rows = loginRows();
      var hit = rows.filter(function (r) { return norm(r.email) === email; });
      if (!hit.length) throw apiError('NOT_FOUND', 'ไม่พบอีเมลนี้ในรายชื่อ');
      var ids = {};
      hit.forEach(function (r) { ids[String(r.memberId).trim()] = true; });
      if (ids[p.memberId]) {
        var mine = rows.filter(function (r) { return String(r.memberId).trim() === p.memberId && norm(r.email) !== email; });
        if (!mine.length) throw apiError('VALIDATION', 'ลบอีเมลสุดท้ายของตัวเองไม่ได้ (จะเข้าระบบไม่ได้อีก)');
      }
      // Bottom-up so row numbers stay valid while deleting.
      hit.sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { OpsStore.removeRow('Logins', r._row); });
      // Free the Google account so the email can later go to someone else.
      OpsStore.readAll('Identity').filter(function (r) { return norm(r.email) === email; })
        .sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { OpsStore.removeRow('Identity', r._row); });
      var revoked = 0;
      Object.keys(ids).forEach(function (id) {
        var left = loginRows().some(function (r) { return String(r.memberId).trim() === id; });
        if (!left) { Principal.invalidate(id); revoked += Auth.revokeSessions(id); }
        audit(p, 'admin.loginRemove', id, email);
      });
      return { removed: true, email: email, sessionsRevoked: revoked };
    });
  }

  // "ระงับทันที": cut every session of one person now (offboarding step 2,
  // doc 08 §5). Makes it permanent only together with Active = off in Notion
  // (the person could otherwise sign in again), so the answer says so.
  function suspendMember(p, data) {
    var id = String((data && data.memberId) || '');
    if (!/^[0-9a-f-]{32,36}$/i.test(id)) throw apiError('VALIDATION', 'กรุณาเลือกสมาชิก');
    if (id === p.memberId) throw apiError('VALIDATION', 'ระงับบัญชีตัวเองไม่ได้');
    if (Principal.isAdmin(id)) throw apiError('VALIDATION', 'ระงับผู้ดูแลระบบไม่ได้ — ถอนสิทธิ์ผู้ดูแลที่ Script Properties ก่อน');
    var m = Principal.getMember(id);
    if (!m) throw apiError('NOT_FOUND', 'ไม่พบสมาชิกนี้ใน GEM Team Member');
    Principal.invalidate(id);
    var revoked = Auth.revokeSessions(id);
    Logs.activity('', id, p.memberId, 'admin.suspendMember', ['sessions'], null, { revoked: revoked });
    return { memberId: id, nickname: m.nickname, revokedSessions: revoked, stillActiveInNotion: !!m.active,
      note: m.active ? 'ปิด Active ใน GEM Team Member (Notion) เพื่อให้ถาวร — ไม่งั้นเข้าสู่ระบบใหม่ได้' : 'Active ปิดอยู่แล้ว — เข้าสู่ระบบใหม่ไม่ได้' };
  }

  function handle(p, req) {
    assertAdmin(p);
    if (req.action === 'adminListUsers') return listUsers();
    if (req.action === 'adminAddLogin') return addLogin(p, req.data);
    if (req.action === 'adminRemoveLogin') return removeLogin(p, req.data);
    if (req.action === 'adminSuspendMember') return suspendMember(p, req.data);
    if (req.action === 'adminGetAccess') return Access.matrix(allMembers());
    if (req.action === 'adminSetRoleAccess') return withLock(function () { return Access.setRole(p.memberId, req.data.role, req.data.toolId, req.data.allowed); });
    if (req.action === 'adminSetMemberAccess') return withLock(function () { return Access.setMember(p.memberId, req.data.memberId, req.data.toolId, req.data.allowed === undefined ? null : req.data.allowed); });
    throw apiError('VALIDATION', 'unknown action');
  }

  return { handle: handle, isKnown: function (a) { return ADMIN_ACTIONS.indexOf(a) !== -1; } };
})();
