// ============================================================
// OpsStore — the private "GEM Task Hub — Ops" spreadsheet.
// Holds the idempotency ledger, identity bindings, reconciliation marks,
// logs and tunable config. Never the master store for tasks (Notion is).
// ============================================================

var OPS_TABS = {
  Requests:  ['key', 'actorId', 'action', 'payloadHash', 'state', 'pageId', 'taskId', 'response', 'logState', 'createdAt', 'updatedAt'],
  // Admin-maintained allowlist: which Google login email belongs to which
  // GEM Team Member. Kept here (private sheet) so Team Member.Email, which
  // other workflows use, is never touched and members cannot edit it.
  Logins:    ['email', 'memberId', 'note'],
  Identity:  ['sub', 'memberId', 'email', 'boundAt', 'boundBy'],
  Reconcile: ['pageId', 'lastSeenEditTime', 'loggedAt'],
  Intake:    ['ts', 'source', 'requestKey', 'actorId', 'payloadHash', 'payloadBytes', 'fieldCount', 'status', 'taskId', 'errorCode'],
  Activity:  ['ts', 'taskId', 'pageId', 'actorId', 'action', 'changedFields', 'before', 'after'],
  Reminder:  ['ts', 'taskId', 'type', 'recipientId', 'channel', 'deliveryStatus'],
  Error:     ['ts', 'component', 'action', 'code', 'message', 'retryCount', 'resolution'],
  // Per-person saved "ให้ AI อ่าน" drafts (D-067): extracted task fields only, 30 days.
  Drafts:    ['draftId', 'memberId', 'title', 'summary', 'payload', 'createdAt', 'updatedAt', 'expiresAt'],
  Config:    ['key', 'value', 'note'],
  // Who may open which Hub tool (Access.js): per role, then per member.
  AccessRoles:   ['role', 'toolId', 'allowed', 'updatedBy', 'updatedAt'],
  AccessMembers: ['memberId', 'toolId', 'allowed', 'updatedBy', 'updatedAt']
};

var OpsStore = (function () {
  var ss = null;

  function book() {
    if (ss) return ss;
    var id = PropertiesService.getScriptProperties().getProperty('OPS_SHEET_ID');
    if (!id) throw new Error('OPS_SHEET_ID not set');
    ss = SpreadsheetApp.openById(id);
    return ss;
  }

  function tab(name) {
    var sh = book().getSheetByName(name);
    if (!sh) {
      sh = book().insertSheet(name);
      sh.appendRow(OPS_TABS[name]);
      sh.setFrozenRows(1);
    }
    return sh;
  }

  function headers(name) { return OPS_TABS[name]; }

  function toRow(name, obj) {
    return headers(name).map(function (h) {
      var v = obj[h];
      if (v === undefined || v === null) return '';
      return typeof v === 'object' ? JSON.stringify(v) : v;
    });
  }

  function toObj(name, row, rowIndex) {
    var o = { _row: rowIndex };
    headers(name).forEach(function (h, i) { o[h] = row[i] === undefined ? '' : row[i]; });
    return o;
  }

  function append(name, obj) {
    tab(name).appendRow(toRow(name, obj));
  }

  function readAll(name) {
    var sh = tab(name);
    var last = sh.getLastRow();
    if (last < 2) return [];
    var vals = sh.getRange(2, 1, last - 1, headers(name).length).getValues();
    return vals.map(function (r, i) { return toObj(name, r, i + 2); });
  }

  // Linear scan of one column; fine for the sizes this system keeps
  // (requests 30 days, identity = team size).
  function findBy(name, field, value) {
    var sh = tab(name);
    var last = sh.getLastRow();
    if (last < 2) return null;
    var col = headers(name).indexOf(field) + 1;
    var vals = sh.getRange(2, col, last - 1, 1).getValues();
    for (var i = vals.length - 1; i >= 0; i--) {
      if (String(vals[i][0]) === String(value)) {
        var row = sh.getRange(i + 2, 1, 1, headers(name).length).getValues()[0];
        return toObj(name, row, i + 2);
      }
    }
    return null;
  }

  function removeRow(name, rowIndex) {
    tab(name).deleteRows(rowIndex, 1);
  }

  function update(name, rowIndex, obj) {
    tab(name).getRange(rowIndex, 1, 1, headers(name).length).setValues([toRow(name, obj)]);
  }

  // Delete rows whose `field` (ISO time) is older than cutoff; returns the
  // removed rows (for archiving). Rows are appended in time order.
  function removeOlderThan(name, field, cutoffMs) {
    var rows = readAll(name);
    var old = rows.filter(function (r) { var t = Date.parse(r[field]); return !isNaN(t) && t < cutoffMs; });
    if (!old.length) return [];
    // contiguous from the top because rows are appended chronologically
    var lastOld = old[old.length - 1]._row;
    tab(name).deleteRows(2, lastOld - 1);
    return rows.filter(function (r) { return r._row <= lastOld; });
  }

  function setup() {
    Object.keys(OPS_TABS).forEach(tab);
    return book().getId();
  }

  return { tab: tab, append: append, readAll: readAll, findBy: findBy, update: update, removeRow: removeRow,
    removeOlderThan: removeOlderThan, setup: setup, _reset: function () { ss = null; } };
})();
