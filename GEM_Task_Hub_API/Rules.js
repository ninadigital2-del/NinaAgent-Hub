// ============================================================
// Rules — PURE functions only (no GAS services, no I/O, no AI).
// Every accountability decision lives here so it can be unit-tested in
// Node. See docs/gem-task-hub/GEM_TASK_HUB_ARCHITECTURE.md §6.
//
// Normalized task shape used everywhere:
// { pageId, taskId, subject, status, ownerId, createdById, assignedById,
//   createdAt, assignedAt, acknowledgedAt, lastProgressAt, lastHubWrite,
//   lastEditedTime, lastEditedByBot, nextAction, waitingFor, completionNote,
//   dueDate, followUpDate, ... }
// Times are ISO strings from Notion; dueDate/followUpDate are Notion date
// starts ('YYYY-MM-DD' date-only, or ISO datetime).
// ============================================================

var STATUS = {
  INBOX: 'Inbox', OPEN: 'Open', IN_PROGRESS: 'In Progress',
  WAITING: 'Waiting', DONE: 'Done', CANCELLED: 'Cancelled'
};
var ACTIVE_STATUSES = [STATUS.OPEN, STATUS.IN_PROGRESS, STATUS.WAITING];
var CLOSED_STATUSES = [STATUS.DONE, STATUS.CANCELLED];
var ALL_STATUSES = [STATUS.INBOX, STATUS.OPEN, STATUS.IN_PROGRESS, STATUS.WAITING, STATUS.DONE, STATUS.CANCELLED];

var Rules = (function () {
  var DAY_MS = 86400000;

  function ms(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return v;
    var t = Date.parse(v);
    return isNaN(t) ? null : t;
  }

  // Local (Bangkok) calendar date 'YYYY-MM-DD' of an instant.
  function localDate(instant, cfg) {
    var t = ms(instant);
    if (t === null) return null;
    return new Date(t + cfg.TZ_OFFSET_MINUTES * 60000).toISOString().slice(0, 10);
  }

  function addDays(dateStr, n) {
    var t = Date.parse(dateStr + 'T00:00:00Z') + n * DAY_MS;
    return new Date(t).toISOString().slice(0, 10);
  }

  function isBusinessDay(dateStr, cfg) {
    var dow = new Date(dateStr + 'T00:00:00Z').getUTCDay(); // 0 Sun .. 6 Sat
    if (dow === 0 || dow === 6) return false;
    return (cfg.HOLIDAYS || []).indexOf(dateStr) === -1;
  }

  // The n-th business day strictly AFTER the local date of t0.
  function nthBusinessDayAfter(t0, n, cfg) {
    var d = localDate(t0, cfg);
    var count = 0;
    for (var guard = 0; guard < 400; guard++) {
      d = addDays(d, 1);
      if (isBusinessDay(d, cfg)) {
        count++;
        if (count >= n) return d;
      }
    }
    throw new Error('nthBusinessDayAfter: no business day found');
  }

  // True once `now` is past the end (23:59:59 local) of the n-th business
  // day after t0. Example n=1: created Mon 10:00 -> expires Wed 00:00.
  function windowExpired(t0, n, now, cfg) {
    if (ms(t0) === null) return false;
    return localDate(now, cfg) > nthBusinessDayAfter(t0, n, cfg);
  }

  function isDateOnly(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  // Calendar semantics for Due Date (business days do NOT apply).
  function isOverdue(due, now, cfg) {
    if (!due) return false;
    if (isDateOnly(due)) return localDate(now, cfg) > due;
    return ms(now) > ms(due);
  }

  function isDueToday(due, now, cfg) {
    if (!due) return false;
    if (isDateOnly(due)) return localDate(now, cfg) === due;
    return localDate(due, cfg) === localDate(now, cfg) && ms(now) <= ms(due);
  }

  function isFollowUpDue(followUp, now, cfg) {
    if (!followUp) return false;
    var day = isDateOnly(followUp) ? followUp : localDate(followUp, cfg);
    return localDate(now, cfg) >= day;
  }

  function isClosed(t) { return CLOSED_STATUSES.indexOf(t.status) !== -1; }
  function isActive(t) { return ACTIVE_STATUSES.indexOf(t.status) !== -1; }
  function blank(s) { return !s || !String(s).trim(); }

  function floorMinute(v) {
    var t = ms(v);
    return t === null ? null : Math.floor(t / 60000) * 60000;
  }

  // Edited in Notion by someone other than our integration after our last
  // write. Notion last_edited_time is minute-precision, so compare minutes.
  function editedOutsideHub(t) {
    if (t.lastEditedByBot) return false;
    var edited = floorMinute(t.lastEditedTime);
    if (edited === null) return false;
    var hub = floorMinute(t.lastHubWrite);
    if (hub === null) return true;
    return edited > hub;
  }

  function acknowledgementPending(t) {
    return !isClosed(t) && !!t.ownerId && t.ownerId !== t.assignedById && !t.acknowledgedAt;
  }

  // Ball is in the client's court: Waiting + "Waiting On Client". The team's own
  // clocks (overdue / stale / follow-up) pause; chase steps count from the
  // follow-up ("needed by") date. Due dates are never shifted automatically (D-070).
  function isClientWait(t) {
    return !!t.waitingOnClient && t.status === STATUS.WAITING && !isClosed(t);
  }

  function clientChaseFlag(t, now, cfg) {
    if (blank(t.followUpDate)) return null;
    if (!isFollowUpDue(t.followUpDate, now, cfg)) return null;
    var d0 = ms(t.followUpDate);
    if (d0 !== null && ms(now) - d0 >= 14 * 86400000) return 'clientStalled';
    if (windowExpired(t.followUpDate, 5, now, cfg)) return 'clientEscalate';
    if (windowExpired(t.followUpDate, 2, now, cfg)) return 'clientLate';
    return 'clientChase';
  }

  function computeFlags(t, now, cfg) {
    var f = [];
    var closed = isClosed(t);
    var cw = isClientWait(t);
    if (!closed && !t.ownerId) f.push('unassigned');
    if (t.status === STATUS.INBOX && windowExpired(t.createdAt, cfg.INBOX_THRESHOLD_BD, now, cfg)) f.push('staleInbox');
    if (acknowledgementPending(t)) {
      f.push('acknowledgementPending');
      if (windowExpired(t.assignedAt || t.createdAt, cfg.ACK_THRESHOLD_BD, now, cfg)) f.push('unacknowledged');
    }
    if (!cw && isActive(t) && blank(t.nextAction)) f.push('missingNextAction');
    if (t.status === STATUS.WAITING && (blank(t.followUpDate) || blank(t.waitingFor))) f.push('missingFollowUp');
    if (!closed && !cw && isOverdue(t.dueDate, now, cfg)) f.push('overdue');
    if (!closed && !cw && isDueToday(t.dueDate, now, cfg)) f.push('dueToday');
    if (!closed && !cw && isFollowUpDue(t.followUpDate, now, cfg)) f.push('followUpDue');
    if (!cw && isActive(t) && windowExpired(t.lastProgressAt || t.assignedAt || t.createdAt, cfg.STALE_THRESHOLD_BD, now, cfg)) f.push('stale');
    if (cw) {
      f.push('waitingClient');
      var ch = clientChaseFlag(t, now, cfg);
      if (ch) f.push(ch);
    }
    if (closed && blank(t.completionNote)) f.push('invalidClosure');
    if (editedOutsideHub(t)) f.push('editedOutsideHub');
    if (t.possibleDuplicate) f.push('possibleDuplicate');
    return f;
  }

  // Cards on the Morning Board. Inbox items are counted apart from
  // active-task compliance (SPEC §17).
  var CARD_KEYS = ['open', 'inbox', 'overdue', 'dueToday', 'waiting', 'followUpDue', 'stale',
    'unassigned', 'acknowledgementPending', 'unacknowledged', 'missingNextAction',
    'missingFollowUp', 'staleInbox', 'invalidClosure', 'editedOutsideHub',
    'waitingClient', 'clientChase', 'clientLate', 'clientEscalate', 'clientStalled'];

  function emptyCounts() {
    var c = {};
    CARD_KEYS.forEach(function (k) { c[k] = 0; });
    return c;
  }

  function addToCounts(c, t, flags) {
    if (isActive(t)) c.open++;
    if (t.status === STATUS.INBOX) c.inbox++;
    if (t.status === STATUS.WAITING) c.waiting++;
    flags.forEach(function (fl) { if (c.hasOwnProperty(fl)) c[fl]++; });
  }

  // tasks must already be filtered to what the principal may see.
  function summarize(tasks, now, cfg) {
    var cards = emptyCounts();
    var byOwner = {};
    tasks.forEach(function (t) {
      var flags = computeFlags(t, now, cfg);
      addToCounts(cards, t, flags);
      if (!isClosed(t) && t.ownerId) {
        if (!byOwner[t.ownerId]) byOwner[t.ownerId] = emptyCounts();
        addToCounts(byOwner[t.ownerId], t, flags);
      }
    });
    return { cards: cards, byOwner: byOwner };
  }

  // ---------- write-side validation ----------

  function initialStatus(d) {
    return d.ownerId && (d.dueDate || !blank(d.nextAction)) ? STATUS.OPEN : STATUS.INBOX;
  }

  function normalizeText(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  // Meaningful progress note: long enough and not a repeat of the last one.
  function isMeaningfulNote(note, previousNote, cfg) {
    var n = normalizeText(note);
    if (n.replace(/\s/g, '').length < cfg.PROGRESS_NOTE_MIN_CHARS) return false;
    return n !== normalizeText(previousNote);
  }

  function validateWaiting(waitingFor, followUpDate) {
    var errs = [];
    if (blank(waitingFor)) errs.push('ต้องระบุว่ากำลังรออะไร (Waiting For)');
    if (blank(followUpDate)) errs.push('ต้องระบุวันติดตาม (Follow-up Date)');
    return errs;
  }

  function validateClosure(note) {
    return blank(note) ? ['ต้องระบุผลลัพธ์หรือเหตุผลก่อนปิดงาน'] : [];
  }

  function validDate(v) {
    return v === null || v === '' || isDateOnly(v) || ms(v) !== null;
  }

  return {
    ms: ms,
    localDate: localDate,
    addDays: addDays,
    isBusinessDay: isBusinessDay,
    nthBusinessDayAfter: nthBusinessDayAfter,
    windowExpired: windowExpired,
    isOverdue: isOverdue,
    isDueToday: isDueToday,
    isFollowUpDue: isFollowUpDue,
    isClosed: isClosed,
    isActive: isActive,
    editedOutsideHub: editedOutsideHub,
    acknowledgementPending: acknowledgementPending,
    computeFlags: computeFlags,
    summarize: summarize,
    CARD_KEYS: CARD_KEYS,
    isClientWait: isClientWait,
    initialStatus: initialStatus,
    normalizeText: normalizeText,
    isMeaningfulNote: isMeaningfulNote,
    validateWaiting: validateWaiting,
    validateClosure: validateClosure,
    validDate: validDate
  };
})();
