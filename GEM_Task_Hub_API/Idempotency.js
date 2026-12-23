// ============================================================
// Idempotency — durable request ledger (Ops "Requests" tab) + cache.
// key = SHA-256(actorId|action|requestId); payloadHash detects reuse of a
// requestId with a different payload. A PENDING row is written BEFORE
// Notion is called; if it cannot be written the write is refused, so no
// write ever happens without a record. ADR-011.
// ============================================================

var LEDGER = { PENDING: 'PENDING', SUCCEEDED: 'SUCCEEDED', FAILED_FINAL: 'FAILED_FINAL', UNCERTAIN: 'UNCERTAIN' };

var Idempotency = (function () {
  var CACHE_TTL = 21600;

  // Canonical JSON: sorted keys, so semantically equal payloads hash equal.
  function canonical(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; })
      .map(function (k) { return JSON.stringify(k) + ':' + canonical(v[k]); }).join(',') + '}';
  }

  function keyFor(actorId, action, requestId) { return Auth.sha256Hex(actorId + '|' + action + '|' + requestId); }
  function payloadHash(data) { return Auth.sha256Hex(canonical(data || {})); }

  function validRequestId(id) { return typeof id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(id); }

  function cachePut(rec) {
    CacheService.getScriptCache().put('req:' + rec.key, JSON.stringify(rec), CACHE_TTL);
  }

  function lookup(key) {
    var hit = CacheService.getScriptCache().get('req:' + key);
    if (hit) return JSON.parse(hit);
    var row = OpsStore.findBy('Requests', 'key', key);
    if (row && row.response) { try { row.response = JSON.parse(row.response); } catch (e) { /* keep string */ } }
    return row;
  }

  // Throws UPSTREAM if the ledger cannot be written (write refused).
  function begin(actorId, action, requestId, data) {
    var rec = { key: keyFor(actorId, action, requestId), actorId: actorId, action: action,
      payloadHash: payloadHash(data), state: LEDGER.PENDING, pageId: '', taskId: '', response: '',
      logState: 'PENDING', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    try {
      rec._row = OpsStore.append('Requests', rec) || 0;   // QW-4: no column scan at save
    } catch (e) {
      throw apiError('UPSTREAM', 'ระบบบันทึกคำขอไม่พร้อม ยังไม่ได้บันทึกงาน กรุณาลองใหม่', true);
    }
    cachePut(rec);
    return rec;
  }

  function save(rec, fields) {
    Object.assign(rec, fields, { updatedAt: new Date().toISOString() });
    cachePut(rec);
    try {
      // The remembered row is used only if it still holds this request
      // (old rows can be removed meanwhile); otherwise look it up.
      if (rec._row && OpsStore.updateIfMatch('Requests', rec._row, 'key', rec.key, rec)) return true;
      var row = OpsStore.findBy('Requests', 'key', rec.key);
      if (row) { rec._row = row._row; OpsStore.update('Requests', row._row, rec); return true; }
    } catch (e) { /* cache holds the outcome; reconcile repairs the row */ }
    return false;
  }

  return { keyFor: keyFor, payloadHash: payloadHash, validRequestId: validRequestId, lookup: lookup,
    begin: begin, save: save, canonical: canonical };
})();
