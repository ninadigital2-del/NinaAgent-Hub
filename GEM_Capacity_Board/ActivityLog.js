// ============================================================
// ActivityLog — who did what on the Capacity Board (after S-0).
// ============================================================
// Every change (create, assign, move, return, mark done, edit, delete,
// bulk status, add option, calendar import) and every refused edit is
// written as one row in the "Activity" tab of the log spreadsheet:
//
//   time | memberId | ชื่อ | ทางเข้า | action | ผล | งาน | รายละเอียด
//
// Reads (opening the board) are not logged.
// The spreadsheet is created automatically on the first write and its id is
// kept in Script Property ACTIVITY_LOG_SHEET_ID (set it yourself to use an
// existing spreadsheet). A logging failure never blocks the user's action.
// ============================================================

const CB_LOG_TAB = 'Activity';
const CB_LOG_HEADER = ['time', 'memberId', 'ชื่อ', 'ทางเข้า', 'action', 'ผล', 'งาน', 'รายละเอียด'];

let cbLogStep_ = '';

function cbLogSheet_() {
  cbLogStep_ = 'read-property';
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('ACTIVITY_LOG_SHEET_ID');
  let ss;
  if (id) {
    cbLogStep_ = 'open-by-id';
    ss = SpreadsheetApp.openById(id);
  } else {
    cbLogStep_ = 'create';
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      id = props.getProperty('ACTIVITY_LOG_SHEET_ID');
      if (id) {
        ss = SpreadsheetApp.openById(id);
      } else {
        ss = SpreadsheetApp.create('GEM Capacity Board — Activity Log');
        props.setProperty('ACTIVITY_LOG_SHEET_ID', ss.getId());
      }
    } finally { lock.releaseLock(); }
  }
  cbLogStep_ = 'get-tab';
  let sh = ss.getSheetByName(CB_LOG_TAB);
  if (!sh) {
    sh = ss.insertSheet(CB_LOG_TAB);
    sh.appendRow(CB_LOG_HEADER);
    sh.setFrozenRows(1);
  }
  return sh;
}

// The task this action is about, in words a person can search for.
function cbLogTarget_(action, body) {
  const b = body || {};
  if (action === 'bulkStatus') return (b.pageIds || []).length + ' งาน';
  if (action === 'calendarImport') return b.projectName || b.projectId || '';
  if (action === 'addOption') return b.newValue || '';
  if (action === 'createBrand') return (b.brand && b.brand.name) || '';
  const name = b.taskName || b.name || b.oldTaskName || '';
  const job = b.jobNumber || b.oldJobNumber || '';
  const id = b.pageId || b.taskId || '';
  return [name, job ? '(' + job + ')' : '', !name && id ? id : ''].filter(Boolean).join(' ');
}

// Extra facts per action (never links or long text).
function cbLogDetail_(action, body) {
  const b = body || {};
  const d = {};
  const pick = (k, label) => { if (b[k] !== undefined && b[k] !== '' && b[k] !== null) d[label || k] = String(b[k]).slice(0, 100); };
  pick('assignee'); pick('fromAssignee', 'from'); pick('targetAssignee', 'to'); pick('dueDate'); pick('workType');
  pick('status'); pick('newStatus', 'status'); pick('projectId'); pick('newProjectName', 'newProject'); pick('pmOwner');
  pick('type'); pick('pageId'); pick('taskId'); pick('from'); pick('stage'); pick('source'); pick('reason');
  if (action === 'calendarImport' && Array.isArray(b.items)) d.items = b.items.length;
  const s = JSON.stringify(d);
  return s === '{}' ? '' : s.slice(0, 500);
}

function cbOutcome_(res, err) {
  if (err) return 'error: ' + String(err.message || err).slice(0, 200);
  if (res && res.ok === false) return 'failed: ' + String(res.error || (res.errors && res.errors.join(', ')) || '').slice(0, 200);
  return 'ok';
}

function cbLog_(p, action, body, outcome) {
  try {
    const sheet = cbLogSheet_();
    cbLogStep_ = 'append-row';
    sheet.appendRow([
      new Date(), p.memberId || '', p.nickname || '', p.via || 'session', action, outcome,
      cbLogTarget_(action, body), cbLogDetail_(action, body),
    ]);
  } catch (e) {
    // Diagnostics only (no ids, no emails): which step failed and where.
    let who = '';
    try { who = Session.getEffectiveUser().getEmail() === Session.getActiveUser().getEmail() ? 'same' : 'different'; } catch (e2) { who = 'unknown'; }
    console.error('Activity log failed at step "' + cbLogStep_ + '" (effective vs active user: ' + who + '): ' + e.message +
      ' | ' + String(e.stack || '').split('\n').slice(0, 3).join(' / '));
  }
}

// Run a change and log it, whether it worked or not.
// Every change also drops the board's cached read (CbCache.js), even a
// failed one: part of it may have been written.
function cbDo_(p, action, body, fn) {
  let res, err;
  lifeActor_ = p;   // Lifecycle.js audit rows name who pressed
  try { res = fn(); } catch (e) { err = e; }
  cbBumpDataVersion_();
  cbLog_(p, action, body, cbOutcome_(res, err));
  if (err) throw err;
  return res;
}
