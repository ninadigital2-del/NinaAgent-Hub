// ============================================================
// Logs — redacted operational logs in the Ops sheet.
// Never log credentials, raw input, or confidential free text.
// If the sheet is down, entries go to a small PropertiesService queue
// that repairLogs() drains later; if that fails too, console only.
// ============================================================

var Logs = (function () {
  var QUEUE_KEY = 'LOG_QUEUE';
  var QUEUE_MAX = 200;

  function redact(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/ntn_[A-Za-z0-9]+/g, 'ntn_[redacted]')
      .replace(/secret_[A-Za-z0-9]+/g, 'secret_[redacted]')
      .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [redacted]')
      .replace(/eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+/g, '[jwt]')
      .replace(/\b[0-9a-f]{40,}\b/gi, '[token]')
      .replace(/([A-Za-z0-9._%+\-])[A-Za-z0-9._%+\-]*@([A-Za-z0-9.\-]+\.[A-Za-z]{2,})/g, '$1***@$2')
      .replace(/\d{10,}/g, '[number]')
      .slice(0, 500);
  }

  function nowIso() { return new Date().toISOString(); }

  function enqueue(tabName, obj) {
    try {
      var props = PropertiesService.getScriptProperties();
      var q = JSON.parse(props.getProperty(QUEUE_KEY) || '[]');
      if (q.length < QUEUE_MAX) q.push({ tab: tabName, obj: obj });
      props.setProperty(QUEUE_KEY, JSON.stringify(q));
    } catch (e) {
      console.error('log queue failed: ' + redact(e && e.message));
    }
  }

  // Returns true if written to the sheet, false if deferred.
  function write(tabName, obj) {
    try {
      OpsStore.append(tabName, obj);
      return true;
    } catch (e) {
      enqueue(tabName, obj);
      return false;
    }
  }

  function activity(taskId, pageId, actorId, action, changed, before, after) {
    return write('Activity', { ts: nowIso(), taskId: taskId, pageId: pageId, actorId: actorId, action: action,
      changedFields: (changed || []).join(','), before: redactValues(before), after: redactValues(after) });
  }

  function redactValues(o) {
    if (!o) return '';
    var out = {};
    Object.keys(o).forEach(function (k) { out[k] = redact(o[k]); });
    return JSON.stringify(out).slice(0, 2000);
  }

  function intake(e) {
    return write('Intake', Object.assign({ ts: nowIso() }, e));
  }

  function error(component, action, err, extra) {
    var code = (err && err.code) || 'INTERNAL';
    var msg = redact(err && (err.message || err));
    console.error('[' + component + '] ' + action + ' ' + code + ' ' + msg);
    return write('Error', Object.assign({ ts: nowIso(), component: component, action: action, code: code,
      message: msg, retryCount: 0, resolution: 'open' }, extra || {}));
  }

  // Drain the fallback queue; returns number written.
  function drainQueue() {
    var props = PropertiesService.getScriptProperties();
    var q = JSON.parse(props.getProperty(QUEUE_KEY) || '[]');
    if (!q.length) return 0;
    var rest = [];
    var n = 0;
    q.forEach(function (item) {
      try { OpsStore.append(item.tab, item.obj); n++; } catch (e) { rest.push(item); }
    });
    props.setProperty(QUEUE_KEY, JSON.stringify(rest));
    return n;
  }

  return { redact: redact, activity: activity, intake: intake, error: error, write: write, drainQueue: drainQueue };
})();
