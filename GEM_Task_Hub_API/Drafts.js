// ============================================================
// Drafts — "ร่างที่ค้าง" of the "ให้ AI อ่าน" tab (D-067 / D-045).
// What the AI extracted (project cards + task rows) is saved per person so a
// closed tab, an expired login or a half-failed create loses nothing.
//  - 30 days, then deleted (retention job; expired drafts are never listed)
//  - only the owner can list / open / discard — Admin and COO included
//  - stores the extracted task names and fields only: no files, no transcript
// Lives in the private Ops sheet ("Drafts" tab). Notion stays the task store.
// ============================================================

var Drafts = (function () {
  var TTL_MS = 30 * 86400000;
  var MAX_PER_MEMBER = 20;
  var MAX_PAYLOAD_CHARS = 24000;   // request cap is 32 KB; leave room for the envelope

  function requireSession(p) {
    if (p.via !== 'session' || !p.memberId) throw apiError('FORBIDDEN', 'not allowed');
  }
  function str(v, n) { return String(v == null ? '' : v).slice(0, n); }
  function int(v) { v = Math.floor(Number(v)); return isFinite(v) && v > 0 ? Math.min(v, 9999) : 0; }
  function alive(r, now) { var t = Date.parse(r.expiresAt); return !isNaN(t) && t > now; }
  function mine(p, now) {
    return OpsStore.readAll('Drafts').filter(function (r) { return r.memberId === p.memberId && alive(r, now); });
  }
  function summaryOf(r) {
    var s = {}; try { s = JSON.parse(r.summary || '{}'); } catch (e) { s = {}; }
    return { total: int(s.total), created: int(s.created), projects: int(s.projects) };
  }
  function card(r) {
    return { draftId: r.draftId, title: String(r.title || ''), summary: summaryOf(r), updatedAt: r.updatedAt, expiresAt: r.expiresAt };
  }

  function saveDraft(p, d) {
    requireSession(p);
    var payload = d.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw apiError('VALIDATION', 'ไม่มีข้อมูลร่าง');
    var text = JSON.stringify(payload);
    if (text.length > MAX_PAYLOAD_CHARS) throw apiError('VALIDATION', 'ร่างนี้ใหญ่เกินไปที่จะบันทึกอัตโนมัติ — สร้างงานบางส่วนก่อน');
    var now = Date.now(), iso = new Date(now).toISOString();
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var id = str(d.draftId, 60);
      var existing = id ? OpsStore.findBy('Drafts', 'draftId', id) : null;
      if (existing && existing.memberId !== p.memberId) existing = null;   // never reveal other people's ids
      var obj = {
        draftId: existing ? existing.draftId : 'd_' + Utilities.getUuid().replace(/-/g, '').slice(0, 20),
        memberId: p.memberId,
        title: str(d.title, 120),
        summary: JSON.stringify({ total: int(d.total), created: int(d.created), projects: int(d.projects) }),
        payload: text,
        createdAt: existing ? existing.createdAt : iso,
        updatedAt: iso,
        expiresAt: new Date(now + TTL_MS).toISOString()
      };
      if (existing) OpsStore.update('Drafts', existing._row, obj);
      else {
        if (mine(p, now).length >= MAX_PER_MEMBER) throw apiError('VALIDATION', 'มีร่างค้างครบ ' + MAX_PER_MEMBER + ' ร่างแล้ว — ลบร่างเก่าก่อน');
        OpsStore.append('Drafts', obj);
      }
      return { draftId: obj.draftId, updatedAt: iso, expiresAt: obj.expiresAt };
    } finally { lock.releaseLock(); }
  }

  function listDrafts(p) {
    requireSession(p);
    var rows = mine(p, Date.now());
    rows.sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
    return { drafts: rows.map(card) };
  }

  function getDraft(p, d) {
    requireSession(p);
    var r = OpsStore.findBy('Drafts', 'draftId', str(d.draftId, 60));
    if (!r || r.memberId !== p.memberId || !alive(r, Date.now())) throw apiError('NOT_FOUND', 'ไม่พบร่างนี้ (อาจหมดอายุหรือถูกลบแล้ว)');
    var payload = null; try { payload = JSON.parse(r.payload); } catch (e) { payload = null; }
    if (!payload) throw apiError('NOT_FOUND', 'ร่างนี้เสียหาย — ลบแล้วเริ่มใหม่');
    var c = card(r); c.payload = payload;
    return c;
  }

  function discardDraft(p, d) {
    requireSession(p);
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var r = OpsStore.findBy('Drafts', 'draftId', str(d.draftId, 60));
      if (r && r.memberId === p.memberId) OpsStore.removeRow('Drafts', r._row);
      return { discarded: !!(r && r.memberId === p.memberId) };   // idempotent: a second discard is not an error
    } finally { lock.releaseLock(); }
  }

  // Board banner (R3 / Zero Invisible Work): drafts of the caller that expire
  // within WARN_DAYS. Counts only — never titles or contents. Safe for any
  // principal: no session / no member → no banner.
  var WARN_DAYS = 7;
  function expiringBanners(p) {
    if (!p || p.via !== 'session' || !p.memberId) return [];
    var now = Date.now(), soon = mine(p, now).filter(function (r) { return Date.parse(r.expiresAt) - now <= WARN_DAYS * 86400000; });
    if (!soon.length) return [];
    var days = Math.max(0, Math.ceil((Math.min.apply(null, soon.map(function (r) { return Date.parse(r.expiresAt); })) - now) / 86400000));
    return ['📝 ร่างที่ยังไม่ยืนยัน ' + soon.length + ' รายการ จะหมดอายุใน ' + days + ' วัน — เปิด + New Task → ให้ AI อ่าน → ดูร่างของฉัน เพื่อสร้างงานต่อหรือทิ้ง'];
  }

  // Monthly retention: drop expired rows (any owner).
  function purgeExpired() {
    var now = Date.now(), n = 0;
    var rows = OpsStore.readAll('Drafts').filter(function (r) { return !alive(r, now); });
    rows.sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { OpsStore.removeRow('Drafts', r._row); n++; });
    return n;
  }

  return { saveDraft: saveDraft, listDrafts: listDrafts, getDraft: getDraft, discardDraft: discardDraft, purgeExpired: purgeExpired, expiringBanners: expiringBanners, WARN_DAYS: WARN_DAYS,
    TTL_MS: TTL_MS };
})();
