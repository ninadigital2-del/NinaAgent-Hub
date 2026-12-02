// ============================================================
// Jwt — local verification of Google ID tokens (RS256).
// GAS has no built-in RSA *verify*, so the RSASSA-PKCS1-v1_5 check is done
// with BigInt modular exponentiation against Google's published JWKS.
// tokeninfo is NOT used (debug-only endpoint). ADR-004 Rev 2.
// ============================================================

var Jwt = (function () {
  var JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
  var ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
  var SKEW_MS = 60000;
  var MAX_TOKEN_AGE_S = 3600 + 300;
  // DER DigestInfo prefix for SHA-256 (RFC 8017 §9.2)
  var SHA256_PREFIX = [0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20];

  function fail(reason) {
    var e = new Error('invalid id token: ' + reason);
    e.code = 'UNAUTHENTICATED';
    e.reason = reason;
    throw e;
  }

  function pad(s) { return s + '===='.slice((s.length % 4) || 4); }
  function u8(bytes) { return bytes.map(function (b) { return b < 0 ? b + 256 : b; }); }
  function b64uBytes(s) { return u8(Utilities.base64DecodeWebSafe(pad(s))); }
  function b64uJson(s) {
    return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad(s))).getDataAsString());
  }

  function bytesToBig(bytes) {
    var hex = bytes.map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
    return BigInt('0x' + (hex || '0'));
  }

  function bigToBytes(x, len) {
    var hex = x.toString(16);
    if (hex.length % 2) hex = '0' + hex;
    var out = [];
    for (var i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
    while (out.length < len) out.unshift(0);
    return out;
  }

  function modPow(base, exp, mod) {
    var result = BigInt(1);
    base = base % mod;
    while (exp > BigInt(0)) {
      if (exp & BigInt(1)) result = (result * base) % mod;
      exp = exp >> BigInt(1);
      base = (base * base) % mod;
    }
    return result;
  }

  function constantTimeEqual(a, b) {
    if (a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  }

  function header(headers, name) {
    var keys = Object.keys(headers || {});
    for (var i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === name) return headers[keys[i]];
    return '';
  }

  function fetchKeys() {
    var res = UrlFetchApp.fetch(JWKS_URL, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) {
      var e = new Error('JWKS fetch failed: HTTP ' + res.getResponseCode());
      e.code = 'UPSTREAM';
      throw e;
    }
    var body = res.getContentText();
    var m = /max-age=(\d+)/.exec(header(res.getHeaders(), 'cache-control'));
    var ttl = Math.max(60, Math.min(21600, m ? parseInt(m[1], 10) : 3600));
    CacheService.getScriptCache().put('jwks', body, ttl);
    return JSON.parse(body).keys || [];
  }

  function getKey(kid) {
    var cached = CacheService.getScriptCache().get('jwks');
    var keys = cached ? JSON.parse(cached).keys || [] : fetchKeys();
    var k = keys.filter(function (x) { return x.kid === kid; })[0];
    if (!k && cached) k = fetchKeys().filter(function (x) { return x.kid === kid; })[0]; // key rotation
    return k || null;
  }

  function verifySignature(signingInput, sigB64, jwk) {
    if (jwk.kty !== 'RSA' || !jwk.n || !jwk.e) fail('bad key');
    var nBytes = b64uBytes(jwk.n);
    while (nBytes.length && nBytes[0] === 0) nBytes.shift();
    var n = bytesToBig(nBytes);
    var e = bytesToBig(b64uBytes(jwk.e));
    var k = nBytes.length;
    var sig = b64uBytes(sigB64);
    if (sig.length !== k) fail('signature length');
    var s = bytesToBig(sig);
    if (s >= n) fail('signature range');
    var em = bigToBytes(modPow(s, e, n), k);
    var hash = u8(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, signingInput, Utilities.Charset.UTF_8));
    var psLen = k - 3 - SHA256_PREFIX.length - hash.length;
    if (psLen < 8) fail('key too short');
    var expected = [0x00, 0x01];
    for (var i = 0; i < psLen; i++) expected.push(0xff);
    expected.push(0x00);
    expected = expected.concat(SHA256_PREFIX, hash);
    if (!constantTimeEqual(em, expected)) fail('signature');
  }

  // Returns verified claims or throws code UNAUTHENTICATED.
  function verifyGoogleIdToken(token, clientId, nowMs) {
    if (typeof token !== 'string' || token.length > 4096) fail('format');
    var parts = token.split('.');
    if (parts.length !== 3) fail('format');
    var h, p;
    try { h = b64uJson(parts[0]); p = b64uJson(parts[1]); } catch (e) { fail('decode'); }
    if (h.alg !== 'RS256') fail('alg');
    if (!h.kid || typeof h.kid !== 'string') fail('kid');
    var jwk = getKey(h.kid);
    if (!jwk) fail('unknown kid');
    verifySignature(parts[0] + '.' + parts[1], parts[2], jwk);

    if (ISSUERS.indexOf(p.iss) === -1) fail('iss');
    if (!clientId || p.aud !== clientId) fail('aud');
    if (p.azp && p.azp !== clientId) fail('azp');
    if (typeof p.exp !== 'number' || p.exp * 1000 <= nowMs - SKEW_MS) fail('expired');
    if (typeof p.iat !== 'number' || p.iat * 1000 > nowMs + SKEW_MS) fail('iat');
    if (p.exp - p.iat > MAX_TOKEN_AGE_S) fail('lifetime');
    if (!p.sub || typeof p.sub !== 'string') fail('sub');
    if (!(p.email_verified === true || p.email_verified === 'true')) fail('email not verified');
    if (!p.email) fail('email');
    return p;
  }

  return { verifyGoogleIdToken: verifyGoogleIdToken, _modPow: modPow };
})();
