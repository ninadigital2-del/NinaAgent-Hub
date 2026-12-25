// ============================================================
// Auth — Google Sign-In login, server-side sessions, agent keys.
// Sessions: random token returned once; only SHA-256(token) is stored
// (PropertiesService, revocable). Transport in POST body only.
// Identity is bound by Google `sub` in the Ops "Identity" tab. ADR-004/005.
// ============================================================

var Auth = (function () {
  var SESS_PREFIX = 'sess_';
  var NONCE_TTL_S = 600;

  function sha256Hex(s) {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
      .map(function (b) { var v = b < 0 ? b + 256 : b; return (v < 16 ? '0' : '') + v.toString(16); }).join('');
  }

  function randomToken() {
    return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  }

  // ---------- login ----------

  function loginStart() {
    var nonce = randomToken();
    CacheService.getScriptCache().put('nonce:' + sha256Hex(nonce), '1', NONCE_TTL_S);
    return { nonce: nonce, clientId: Config.prop('GOOGLE_CLIENT_ID') };
  }

  function consumeNonce(nonce) {
    if (!nonce) return false;
    var lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      var c = CacheService.getScriptCache();
      var k = 'nonce:' + sha256Hex(nonce);
      if (!c.get(k)) return false;
      c.remove(k);
      return true;
    } finally { lock.releaseLock(); }
  }

  // Login emails come from the admin-only Ops "Logins" tab (email ->
  // memberId), NOT from GEM Team Member.Email. First login binds the stable
  // Google `sub`; later logins must still match an existing Logins row, so
  // deleting the row blocks login.
  function loginRowFor(email) {
    var rows = OpsStore.readAll('Logins').filter(function (r) {
      return String(r.email).trim().toLowerCase() === email && String(r.memberId).trim();
    });
    if (rows.length !== 1) return null;
    return String(rows[0].memberId).trim();
  }

  function bindIdentity(claims) {
    var email = String(claims.email).toLowerCase();
    var memberId = loginRowFor(email);
    if (!memberId) throw apiError('UNAUTHENTICATED', 'อีเมลนี้ยังไม่ได้ลงทะเบียนใช้ Task Hub กรุณาติดต่อผู้ดูแลระบบ');
    var bound = OpsStore.findBy('Identity', 'sub', claims.sub);
    if (bound) {
      if (bound.memberId !== memberId) {
        Logs.error('Auth', 'login', { code: 'IDENTITY_MISMATCH', message: 'Google account bound to a different member' });
        throw apiError('UNAUTHENTICATED', 'ข้อมูลบัญชีไม่ตรงกับที่ลงทะเบียนไว้ กรุณาติดต่อผู้ดูแลระบบ');
      }
      return memberId;
    }
    var m = Principal.getMember(memberId);
    if (!m || !m.active) throw apiError('UNAUTHENTICATED', 'บัญชีนี้ถูกปิดการใช้งานแล้ว');
    OpsStore.append('Identity', { sub: claims.sub, memberId: memberId, email: email, boundAt: new Date().toISOString(), boundBy: 'Logins' });
    return memberId;
  }

  function login(data) {
    var cfg = Config.load();
    Guard.assertLoginOpen(cfg);
    try {
      var claims = Jwt.verifyGoogleIdToken(data.idToken, Config.prop('GOOGLE_CLIENT_ID'), Date.now());
      if (!consumeNonce(claims.nonce)) throw apiError('UNAUTHENTICATED', 'invalid id token: nonce');
      var memberId = bindIdentity(claims);
      var principal = Principal.resolve(memberId);
      var token = createSession(memberId);
      return { session: token, me: publicMe(principal) };
    } catch (e) {
      if (e.code === 'UNAUTHENTICATED') {
        Guard.recordFailure('login');
        Logs.error('Auth', 'login', { code: 'UNAUTHENTICATED', message: e.reason || e.message });
        throw apiError('UNAUTHENTICATED', e.reason ? 'เข้าสู่ระบบไม่สำเร็จ' : e.message);
      }
      throw e;
    }
  }

  function publicMe(p) {
    return { memberId: p.memberId, nickname: p.nickname, roles: p.roles, accessLevel: p.accessLevel || '', permissions: Object.keys(p.permissions), isAdmin: p.isAdmin, tools: p.tools || [] };
  }

  // ---------- sessions ----------

  function createSession(memberId) {
    var cfg = Config.load();
    var token = randomToken();
    var now = Date.now();
    var rec = { memberId: memberId, createdAt: now, lastSeenAt: now,
      absExp: now + cfg.SESSION_ABS_HOURS * 3600000, idleExp: now + cfg.SESSION_IDLE_HOURS * 3600000 };
    PropertiesService.getScriptProperties().setProperty(SESS_PREFIX + sha256Hex(token), JSON.stringify(rec));
    return token;
  }

  function readSession(hash) {
    var c = CacheService.getScriptCache();
    var hit = c.get('sess:' + hash);
    if (hit) return JSON.parse(hit);
    var raw = PropertiesService.getScriptProperties().getProperty(SESS_PREFIX + hash);
    if (!raw) return null;
    c.put('sess:' + hash, raw, 60);
    return JSON.parse(raw);
  }

  function deleteSession(hash) {
    PropertiesService.getScriptProperties().deleteProperty(SESS_PREFIX + hash);
    CacheService.getScriptCache().remove('sess:' + hash);
  }

  function validateSession(token) {
    if (typeof token !== 'string' || token.length < 32 || token.length > 128) throw apiError('UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
    var cfg = Config.load();
    var hash = sha256Hex(token);
    var rec = readSession(hash);
    var now = Date.now();
    if (!rec) throw apiError('UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
    if (now > rec.absExp || now > rec.idleExp) { deleteSession(hash); throw apiError('UNAUTHENTICATED', 'หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่'); }
    if (now - rec.lastSeenAt > 300000) { // write-throttle idle refresh to once per 5 min
      rec.lastSeenAt = now;
      rec.idleExp = Math.min(rec.absExp, now + cfg.SESSION_IDLE_HOURS * 3600000);
      PropertiesService.getScriptProperties().setProperty(SESS_PREFIX + hash, JSON.stringify(rec));
      CacheService.getScriptCache().put('sess:' + hash, JSON.stringify(rec), 60);
    }
    return { memberId: rec.memberId, hash: hash };
  }

  function logout(token) {
    if (typeof token === 'string' && token) deleteSession(sha256Hex(token));
    return { loggedOut: true };
  }

  function allSessionKeys() {
    return Object.keys(PropertiesService.getScriptProperties().getProperties()).filter(function (k) { return k.indexOf(SESS_PREFIX) === 0; });
  }

  function revokeSessions(memberId) {
    var props = PropertiesService.getScriptProperties();
    var n = 0;
    allSessionKeys().forEach(function (k) {
      try {
        var rec = JSON.parse(props.getProperty(k));
        if (!memberId || rec.memberId === memberId) { deleteSession(k.slice(SESS_PREFIX.length)); n++; }
      } catch (e) { props.deleteProperty(k); }
    });
    return n;
  }

  function purgeExpiredSessions() {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var n = 0;
    allSessionKeys().forEach(function (k) {
      try {
        var rec = JSON.parse(props.getProperty(k));
        if (now > rec.absExp || now > rec.idleExp) { props.deleteProperty(k); n++; }
      } catch (e) { props.deleteProperty(k); n++; }
    });
    return n;
  }

  // ---------- agents (Hermes) ----------

  function agentFor(key) {
    if (typeof key !== 'string' || key.length < 32) return null;
    var map;
    try { map = JSON.parse(Config.prop('AGENT_KEYS') || '{}'); } catch (e) { map = {}; }
    var rec = map[sha256Hex(key)];
    return rec && rec.enabled !== false ? rec : null;
  }

  // ---------- entry point ----------

  // Returns a principal for a request, or throws. Re-checks member status
  // on every call (session or agent).
  function authenticate(req) {
    if (req.agentKey !== undefined) {
      var agent = agentFor(req.agentKey);
      if (!agent) {
        var n = Guard.recordFailure('agent');
        if (n === Config.load().AGENT_FAIL_LIMIT) Jobs.alert('Task Hub: agent key failures', 'Repeated invalid agent keys in the last 5 minutes.');
        throw apiError('UNAUTHENTICATED', 'agent credential invalid');
      }
      var allowedNow = (agent.allowedActions || []).concat(agent.agentId === 'edge-line' ? ['syncLineIdentity'] : []);
      if (allowedNow.indexOf(req.action) === -1) throw apiError('FORBIDDEN', 'action not allowed for this agent');
      // Delegate agents (the gem-edge LINE gateway) act for the member named in
      // `actAs`; that member is re-checked here exactly like a session user
      // (Active, pilot, role). Ordinary agents are bound to one member and may
      // not use actAs.
      var actAs = req.actAs;
      if (agent.delegate === true) {
        if (typeof actAs !== 'string' || !/^[0-9a-f-]{32,36}$/i.test(actAs)) throw apiError('VALIDATION', 'actAs required for this agent');
      } else if (actAs !== undefined) {
        throw apiError('FORBIDDEN', 'this agent may not act for others');
      }
      var memberId = agent.delegate === true ? actAs : agent.memberId;
      var pa;
      try { pa = Principal.resolve(memberId); } catch (e) { if (e.code === 'UNAUTHENTICATED') throw apiError('UNAUTHENTICATED', 'agent member not eligible'); throw e; }
      pa.via = 'agent';
      pa.agentId = agent.agentId;
      pa.delegate = agent.delegate === true;
      pa.source = typeof agent.source === 'string' && agent.source ? agent.source : 'Hermes';
      return pa;
    }
    var s = validateSession(req.session);
    var p;
    try {
      p = Principal.resolve(s.memberId);
    } catch (e) {
      if (e.code === 'UNAUTHENTICATED') revokeSessions(s.memberId);
      throw e;
    }
    p.via = 'session';
    return p;
  }

  return { loginStart: loginStart, login: login, logout: logout, authenticate: authenticate, publicMe: publicMe,
    revokeSessions: revokeSessions, purgeExpiredSessions: purgeExpiredSessions, sha256Hex: sha256Hex,
    createSession: createSession };
})();
