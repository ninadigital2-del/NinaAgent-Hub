// ============================================================
// Principal — who the caller is *right now*. Re-checked on every request
// (Active, role, pilot allowlist) from GEM Team Member with a short cache,
// so deactivation / role changes reach existing sessions within
// PRINCIPAL_CACHE_SEC, or immediately via invalidate().
// ============================================================

var Principal = (function () {
  function text(prop) {
    if (!prop) return '';
    var arr = prop.title || prop.rich_text || [];
    return arr.map(function (x) { return x.plain_text || (x.text && x.text.content) || ''; }).join('').trim();
  }

  function memberFromPage(p) {
    var pr = p.properties || {};
    return {
      id: p.id,
      name: text(pr['Name']),
      nickname: text(pr['ชื่อเล่น']) || text(pr['Name']),
      email: String((pr['Email'] && pr['Email'].email) || '').toLowerCase(),
      roles: ((pr['Role'] && pr['Role'].multi_select) || []).map(function (r) { return r.name; }),
      // Optional Notion select (D-032). Absent / empty → derived from Role.
      accessLevel: String((pr['Access Level'] && pr['Access Level'].select && pr['Access Level'].select.name) || '').trim(),
      active: !!(pr['Active'] && pr['Active'].checkbox)
    };
  }

  function cacheKey(id) { return 'member:' + id; }

  function getMember(memberId) {
    var cfg = Config.load();
    var cache = CacheService.getScriptCache();
    var hit = cache.get(cacheKey(memberId));
    if (hit) return JSON.parse(hit);
    var res = NotionRepo.request('pages/' + memberId, 'get');
    if (res.status === 404) return null;
    if (!res.ok) throw apiError('UPSTREAM', 'โหลดข้อมูลสมาชิกไม่สำเร็จ', true);
    if (!res.json.parent || String(res.json.parent.database_id || '').replace(/-/g, '') !== Config.prop('TEAM_MEMBER_DB_ID').replace(/-/g, '')) return null;
    var m = memberFromPage(res.json);
    cache.put(cacheKey(memberId), JSON.stringify(m), cfg.PRINCIPAL_CACHE_SEC);
    return m;
  }

  function invalidate(memberId) {
    CacheService.getScriptCache().remove(cacheKey(memberId));
  }

  function findActiveByEmail(email) {
    var res = NotionRepo.request('databases/' + Config.prop('TEAM_MEMBER_DB_ID') + '/query', 'post', {
      filter: { and: [{ property: 'Email', email: { equals: String(email).toLowerCase() } }, { property: 'Active', checkbox: { equals: true } }] },
      page_size: 10
    });
    if (!res.ok) throw apiError('UPSTREAM', 'โหลดข้อมูลสมาชิกไม่สำเร็จ', true);
    return (res.json.results || []).map(memberFromPage).filter(function (m) { return m.email === String(email).toLowerCase(); });
  }

  function listActiveMembers() {
    var cache = CacheService.getScriptCache();
    var hit = cache.get('members:active');
    if (hit) return JSON.parse(hit);
    var out = NotionRepo.queryAll(Config.prop('TEAM_MEMBER_DB_ID'), { filter: { property: 'Active', checkbox: { equals: true } } })
      .map(memberFromPage)
      .map(function (m) { return { id: m.id, nickname: m.nickname, roles: m.roles }; });
    cache.put('members:active', JSON.stringify(out), 300);
    return out;
  }

  // PILOT_MEMBER_IDS = ["ALL"] opens Task Hub to every Active member;
  // otherwise only the listed member ids (empty = nobody).
  function pilotAll() {
    return Config.list('PILOT_MEMBER_IDS').some(function (v) { return String(v).trim().toUpperCase() === 'ALL'; });
  }

  function inPilot(memberId) {
    return pilotAll() || Config.list('PILOT_MEMBER_IDS').indexOf(memberId) !== -1;
  }

  function isAdmin(memberId) {
    return Config.list('SYSTEM_ADMIN_MEMBER_IDS').indexOf(memberId) !== -1;
  }

  var LEVELS = ['Executive', 'Manager', 'Member'];

  // Highest level any Job Role maps to; Member when none. An explicit Notion
  // `Access Level` always wins (so a person can be set lower or higher than
  // their title suggests).
  function levelOf(m) {
    if (LEVELS.indexOf(m.accessLevel) !== -1) return m.accessLevel;
    var map = Config.load().ACCESS_LEVEL_FROM_ROLE || {};
    var best = 'Member';
    (m.roles || []).forEach(function (r) {
      var l = map[r];
      if (LEVELS.indexOf(l) !== -1 && LEVELS.indexOf(l) < LEVELS.indexOf(best)) best = l;
    });
    return best;
  }

  // Throws UNAUTHENTICATED if the member may not use Task Hub now.
  function resolve(memberId) {
    var m = getMember(memberId);
    if (!m) throw apiError('UNAUTHENTICATED', 'ไม่พบสมาชิกในระบบ');
    if (!m.active) throw apiError('UNAUTHENTICATED', 'บัญชีนี้ถูกปิดการใช้งานแล้ว');
    if (!inPilot(memberId)) throw apiError('UNAUTHENTICATED', 'บัญชีนี้ยังไม่อยู่ในรายชื่อผู้ทดลองใช้ Task Hub');
    var cfg = Config.load();
    var perms = {}, level = levelOf(m);
    Object.keys(cfg.PERMISSIONS).forEach(function (p) {
      var allow = cfg.PERMISSIONS[p];
      if (allow.indexOf(level) !== -1 || allow.some(function (r) { return m.roles.indexOf(r) !== -1; })) perms[p] = true;
    });
    var admin = isAdmin(memberId);
    if (admin) Object.keys(cfg.PERMISSIONS).forEach(function (p) { perms[p] = true; });
    return { memberId: m.id, nickname: m.nickname, email: m.email, roles: m.roles, accessLevel: level, permissions: perms, isAdmin: admin,
      tools: Access.toolsFor(m, admin) };
  }

  return { resolve: resolve, getMember: getMember, invalidate: invalidate, findActiveByEmail: findActiveByEmail,
    listActiveMembers: listActiveMembers, memberFromPage: memberFromPage, isAdmin: isAdmin,
    pilotAll: pilotAll, inPilot: inPilot, levelOf: levelOf };
})();
