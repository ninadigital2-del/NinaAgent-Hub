// ============================================================
// Guard — shared error type, cheap request screening and system-wide
// throttles. GAS does not expose caller IPs, so throttling is global:
// unauthenticated traffic is rejected before any Notion/Sheet work.
// ============================================================

function apiError(code, message, retryable) {
  var e = new Error(message || code);
  e.code = code;
  e.retryable = !!retryable;
  e.isApiError = true;
  return e;
}

var RETRYABLE_CODES = ['BUSY', 'UPSTREAM', 'UPSTREAM_UNCERTAIN', 'RATE_LIMITED'];

var Guard = (function () {
  var WINDOW_S = 300;

  function parse(e, cfg) {
    var raw = e && e.postData && e.postData.contents;
    if (!raw) throw apiError('VALIDATION', 'empty request');
    if (raw.length > cfg.MAX_PAYLOAD_BYTES) throw apiError('VALIDATION', 'request too large');
    var req;
    try { req = JSON.parse(raw); } catch (x) { throw apiError('VALIDATION', 'invalid JSON'); }
    if (!req || typeof req !== 'object' || typeof req.action !== 'string') throw apiError('VALIDATION', 'missing action');
    if (req.data !== undefined && (typeof req.data !== 'object' || Array.isArray(req.data))) throw apiError('VALIDATION', 'invalid data');
    req.data = req.data || {};
    req.rawBytes = raw.length;
    return req;
  }

  function bucketKey(kind) {
    return 'fail:' + kind + ':' + Math.floor(Date.now() / (WINDOW_S * 1000));
  }

  function count(kind) {
    return parseInt(CacheService.getScriptCache().get(bucketKey(kind)) || '0', 10);
  }

  function recordFailure(kind) {
    var c = CacheService.getScriptCache();
    var k = bucketKey(kind);
    var n = parseInt(c.get(k) || '0', 10) + 1;
    c.put(k, String(n), WINDOW_S);
    return n;
  }

  function assertLoginOpen(cfg) {
    if (count('login') >= cfg.LOGIN_FAIL_LIMIT) throw apiError('RATE_LIMITED', 'ระบบปิดการเข้าสู่ระบบชั่วคราว กรุณาลองใหม่ในอีกไม่กี่นาที', true);
  }

  return { parse: parse, recordFailure: recordFailure, assertLoginOpen: assertLoginOpen, count: count };
})();
