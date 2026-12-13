// ============================================================
// Jobs — scheduled checks, repair and the watchdog. Flags are computed
// live on read, so no rule depends on when a trigger actually fires
// (GAS may run a time trigger anywhere inside its hour). Jobs only alert
// and repair. Each job writes a heartbeat; the watchdog (and every admin
// board load) detects jobs that stopped running or triggers that vanished.
// ============================================================

var JOB_SPECS = {
  dailyCheck:  { maxGapHours: 26 },
  reconcile:   { maxGapHours: 2 },
  repairLogs:  { maxGapHours: 2 },
  watchdog:    { maxGapHours: 2 },
  retention:   { maxGapHours: 24 * 32 }
};

var Jobs = (function () {
  function props() { return PropertiesService.getScriptProperties(); }

  function beat(name, field) {
    props().setProperty('HB_' + name + '_' + field, new Date().toISOString());
  }

  function run(name, fn) {
    beat(name, 'start');
    try {
      var out = fn();
      beat(name, 'success');
      return out;
    } catch (e) {
      Logs.error('Jobs', name, e);
      alert('Task Hub job failed: ' + name, Logs.redact(e && e.message));
      throw e;
    }
  }

  // De-duplicated email alert (one per subject per 24h).
  function alert(subject, body) {
    var key = 'ALERT_' + Auth.sha256Hex(subject).slice(0, 16);
    var last = props().getProperty(key);
    if (last && Date.now() - Date.parse(last) < 86400000) return false;
    var to = Config.prop('ADMIN_ALERT_EMAIL');
    if (!to) return false;
    try {
      MailApp.sendEmail({ to: to, subject: subject, body: Logs.redact(body) });
      props().setProperty(key, new Date().toISOString());
      return true;
    } catch (e) {
      console.error('alert failed');
      return false;
    }
  }

  // ---------- health ----------

  function staleJobs() {
    var out = [];
    Object.keys(JOB_SPECS).forEach(function (name) {
      var last = props().getProperty('HB_' + name + '_success');
      // A job that never ran is only late once its first window has passed
      // since the triggers were installed (retention runs monthly).
      var since = last || installedAt();
      var gapH = (Date.now() - Date.parse(since)) / 3600000;
      if (gapH > JOB_SPECS[name].maxGapHours) out.push({ job: name, lastSuccess: last || null });
    });
    return out;
  }

  function installedAt() {
    var v = props().getProperty('TRIGGERS_INSTALLED_AT');
    if (!v) { v = new Date().toISOString(); props().setProperty('TRIGGERS_INSTALLED_AT', v); }
    return v;
  }

  function missingTriggers() {
    var have = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
    return Object.keys(JOB_SPECS).map(function (n) { return 'job_' + n; }).filter(function (h) { return have.indexOf(h) === -1; });
  }

  function opsSheetPrivate() {
    try {
      var f = DriveApp.getFileById(Config.prop('OPS_SHEET_ID'));
      return f.getSharingAccess() === DriveApp.Access.PRIVATE && f.getEditors().length === 0;
    } catch (e) { return null; }
  }

  // Shown on the Morning Board for admins. Cheap: properties only.
  function healthBanners() {
    var b = [];
    staleJobs().forEach(function (s) {
      b.push('ระบบตรวจอัตโนมัติ "' + s.job + '" ไม่ได้ทำงานตั้งแต่ ' + (s.lastSuccess || 'ยังไม่เคยทำงาน'));
    });
    var q = JSON.parse(props().getProperty('LOG_QUEUE') || '[]');
    if (q.length) b.push('มี log รอเขียน ' + q.length + ' รายการ (Ops sheet อาจมีปัญหา)');
    if (edgeStale()) b.push('ระบบแจ้งเตือนมือถือ (gem-edge) ไม่ได้ดึงข้อมูลเกิน 15 นาที');
    return b;
  }

  // gem-edge polls notifyFeed every 2 min (D-060). Silent until the first
  // poll ever, so nothing alerts before the Worker is deployed.
  function edgeStale() {
    var last = Number(props().getProperty('EDGE_LAST_POLL') || 0);
    return last > 0 && Date.now() - last > 15 * 60000;
  }

  function health() {
    return { missingProps: Config.missingProps(), staleJobs: staleJobs(), missingTriggers: missingTriggers(),
      opsSheetPrivate: opsSheetPrivate(), edgeStale: edgeStale(), logQueue: JSON.parse(props().getProperty('LOG_QUEUE') || '[]').length };
  }

  // ---------- jobs ----------

  function watchdog() {
    return run('watchdog', function () {
      // One alert per problem (own subject → own 24h de-dup), so a second,
      // different problem on the same day is never swallowed by the first.
      var problems = [], found = [];
      function add(key, text) { problems.push(text); found.push({ key: key, text: text }); }
      staleJobs().filter(function (s) { return s.job !== 'watchdog'; }).forEach(function (s) { add('job ' + s.job, 'job not running: ' + s.job + ' (last ' + s.lastSuccess + ')'); });
      missingTriggers().forEach(function (h) { add('trigger ' + h, 'trigger missing: ' + h); });
      if (opsSheetPrivate() === false) add('ops sheet', 'Ops sheet is shared — must be private');
      if (edgeStale()) add('gem-edge', 'gem-edge (Web Push) has not polled for over 15 minutes');
      found.forEach(function (f) { alert('Task Hub health: ' + f.key, f.text); });
      return problems;
    });
  }

  function dailyCheck() {
    return run('dailyCheck', function () {
      var cfg = Config.load();
      var now = Date.now();
      var tasks = NotionRepo.queryWorkingSet();
      var staleInbox = [], unack = [];
      tasks.forEach(function (t) {
        var f = Rules.computeFlags(t, now, cfg);
        if (f.indexOf('staleInbox') !== -1) staleInbox.push(t.taskId);
        if (f.indexOf('unacknowledged') !== -1) unack.push(t.taskId);
      });
      if (staleInbox.length || unack.length) {
        // IDs only — subjects may be confidential.
        alertDaily('Task Hub: งานที่ต้องจัดการวันนี้',
          'Inbox ค้างเกิน 1 วันทำการ: ' + (staleInbox.join(', ') || '-') + '\nยังไม่รับทราบเกินกำหนด: ' + (unack.join(', ') || '-') +
          '\n\nเปิด Task Hub เพื่อดูรายละเอียด');
      }
      return { staleInbox: staleInbox.length, unacknowledged: unack.length };
    });
  }

  function alertDaily(subject, body) {
    var to = Config.list('TRIAGE_ALERT_EMAILS');
    if (!to.length) to = [Config.prop('ADMIN_ALERT_EMAIL')];
    to.filter(String).forEach(function (addr) {
      try { MailApp.sendEmail({ to: addr, subject: subject, body: body }); } catch (e) { Logs.error('Jobs', 'dailyCheck.mail', e); }
    });
  }

  // Edits outside the Hub, ledger rows stuck in PENDING, duplicate Request IDs.
  function reconcile() {
    return run('reconcile', function () {
      var tasks = TaskService.markDuplicates(NotionRepo.queryWorkingSet());
      var marks = {};
      OpsStore.readAll('Reconcile').forEach(function (r) { marks[r.pageId] = r; });
      var logged = 0;
      tasks.forEach(function (t) {
        if (Rules.editedOutsideHub(t)) {
          var m = marks[t.pageId];
          if (!m || m.lastSeenEditTime !== t.lastEditedTime) {
            Logs.activity(t.taskId, t.pageId, 'Notion:' + (t.lastEditedById || 'unknown'), 'externalEdit', [], null, null);
            if (m) OpsStore.update('Reconcile', m._row, { pageId: t.pageId, lastSeenEditTime: t.lastEditedTime, loggedAt: new Date().toISOString() });
            else OpsStore.append('Reconcile', { pageId: t.pageId, lastSeenEditTime: t.lastEditedTime, loggedAt: new Date().toISOString() });
            logged++;
          }
        }
      });
      var dups = tasks.filter(function (t) { return t.possibleDuplicate; }).map(function (t) { return t.taskId; });
      if (dups.length) alert('Task Hub: possible duplicate tasks', 'Same Request ID on: ' + dups.join(', '));
      // Ledger rows PENDING for > 10 min: resolve against Notion.
      var stuck = 0;
      OpsStore.readAll('Requests').forEach(function (r) {
        if ((r.state === LEDGER.PENDING || r.state === LEDGER.UNCERTAIN) && Date.now() - Date.parse(r.createdAt) > 600000) {
          if (r.action === 'createTask') {
            var found = NotionRepo.findByRequestId(r.key);
            if (found.length) { r.state = LEDGER.SUCCEEDED; r.pageId = found[0].pageId; r.taskId = found[0].taskId; r.logState = r.logState === 'OK' ? 'OK' : 'MISSING'; OpsStore.update('Requests', r._row, r); }
          }
          stuck++;
        }
      });
      if (stuck) Logs.error('Jobs', 'reconcile', { code: 'LEDGER_STUCK', message: stuck + ' requests pending > 10 min' });
      return { externalEdits: logged, duplicates: dups.length, stuck: stuck };
    });
  }

  // Rebuild Activity/Intake rows for writes whose logs failed.
  function repairLogs() {
    return run('repairLogs', function () {
      var drained = Logs.drainQueue();
      var repaired = 0;
      OpsStore.readAll('Requests').forEach(function (r) {
        if (r.state === LEDGER.SUCCEEDED && r.logState === 'MISSING') {
          if (Logs.activity(r.taskId, r.pageId, r.actorId, r.action + ' (repaired)', [], null, null)) {
            r.logState = 'OK';
            OpsStore.update('Requests', r._row, r);
            repaired++;
          }
        }
      });
      return { drained: drained, repaired: repaired };
    });
  }

  function retention() {
    return run('retention', function () {
      var cfg = Config.load();
      var now = Date.now();
      var out = { sessions: Auth.purgeExpiredSessions(), drafts: Drafts.purgeExpired(), requests: 0, archived: 0, deletedArchives: 0 };
      out.requests = OpsStore.removeOlderThan('Requests', 'createdAt', now - cfg.REQUEST_RETENTION_DAYS * 86400000).length;
      ['Intake', 'Activity', 'Reminder', 'Error'].forEach(function (tab) {
        var removed = OpsStore.removeOlderThan(tab, 'ts', now - cfg.LOG_RETENTION_DAYS * 86400000);
        if (removed.length) { archive(tab, removed); out.archived += removed.length; }
      });
      out.deletedArchives = purgeArchives(now - cfg.ARCHIVE_DELETE_MONTHS * 30 * 86400000);
      return out;
    });
  }

  // Archive files: one private spreadsheet per half-year, ids kept in props.
  function archive(tab, rows) {
    var half = new Date().toISOString().slice(0, 4) + (new Date().getUTCMonth() < 6 ? 'H1' : 'H2');
    var map = JSON.parse(props().getProperty('ARCHIVE_FILES') || '{}');
    var ss;
    if (map[half]) ss = SpreadsheetApp.openById(map[half].id);
    else { ss = SpreadsheetApp.create('GEM Task Hub — Log Archive ' + half); map[half] = { id: ss.getId(), createdAt: new Date().toISOString() }; props().setProperty('ARCHIVE_FILES', JSON.stringify(map)); }
    var sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
    if (sh.getLastRow() === 0) sh.appendRow(OPS_TABS[tab]);
    rows.forEach(function (r) { sh.appendRow(OPS_TABS[tab].map(function (h) { return r[h]; })); });
  }

  function purgeArchives(cutoffMs) {
    var map = JSON.parse(props().getProperty('ARCHIVE_FILES') || '{}');
    var n = 0;
    Object.keys(map).forEach(function (k) {
      if (Date.parse(map[k].createdAt) < cutoffMs) {
        try { DriveApp.getFileById(map[k].id).setTrashed(true); delete map[k]; n++; } catch (e) { Logs.error('Jobs', 'purgeArchives', e); }
      }
    });
    props().setProperty('ARCHIVE_FILES', JSON.stringify(map));
    return n;
  }

  // Idempotent: removes our triggers then recreates them.
  function installTriggers() {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction().indexOf('job_') === 0) ScriptApp.deleteTrigger(t);
    });
    ScriptApp.newTrigger('job_dailyCheck').timeBased().atHour(7).everyDays(1).inTimezone('Asia/Bangkok').create();
    ScriptApp.newTrigger('job_reconcile').timeBased().everyHours(1).create();
    ScriptApp.newTrigger('job_repairLogs').timeBased().everyHours(1).create();
    ScriptApp.newTrigger('job_watchdog').timeBased().everyHours(1).create();
    ScriptApp.newTrigger('job_retention').timeBased().onMonthDay(1).atHour(2).inTimezone('Asia/Bangkok').create();
    props().setProperty('TRIGGERS_INSTALLED_AT', new Date().toISOString());
    return missingTriggers();
  }

  return { watchdog: watchdog, dailyCheck: dailyCheck, reconcile: reconcile, repairLogs: repairLogs, retention: retention,
    installTriggers: installTriggers, health: health, healthBanners: healthBanners, staleJobs: staleJobs,
    missingTriggers: missingTriggers, alert: alert };
})();

// Trigger entry points (top-level functions are required by GAS triggers).
function job_dailyCheck() { return Jobs.dailyCheck(); }
function job_reconcile() { return Jobs.reconcile(); }
function job_repairLogs() { return Jobs.repairLogs(); }
function job_watchdog() { return Jobs.watchdog(); }
function job_retention() { return Jobs.retention(); }
