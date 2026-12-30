/**
 * Content Planner — Google Apps Script backend (Phase 2)
 *
 * Data model matches content-planner.html's mock item shape. One row per
 * content item in the "Content" sheet tab. Reminder rules are tracked per
 * row with "Sent_*" flag columns so a rule never fires twice for the same item.
 *
 * Deploy steps: see SETUP.md in this folder.
 */

const SHEET_CONTENT = 'Content';
const SHEET_OWNERS = 'Owners';
const SHEET_BRANDS = 'Brands';
const SHEET_OWNER_EMAILS = 'OwnerEmails';
const SHEET_FOLLOWUPS = 'FollowUps';
const SHEET_BRAND_COLORS = 'BrandColors';
// Column order is load-bearing (code indexes by position) -- append only, never insert.
const FOLLOWUP_COLUMNS = [
  'ID', 'Brand', 'ContentId', 'Text', 'ResponsibleSide', 'DueDate',
  'CreatedAt', 'CreatedBy', 'DoneAt', 'DoneBy',
];

const COLUMNS = [
  'ID', 'Brand', 'Campaign', 'Title', 'Note',
  'Platforms',        // comma-separated: Facebook,Instagram,TikTok,LINE,YouTube
  'Captions',         // JSON string, keyed by platform
  'MediaUrl',
  'ScheduledAt',       // ISO datetime
  'Owner', 'Reviewer',
  'Status',            // Draft|Review|Revision|Approved|Ready|Scheduled|Posted|Cancelled
  'PublishedUrls',     // JSON string, keyed by platform
  'Comments',          // JSON array
  'CreatedAt', 'UpdatedAt',
  // Sent_24h/Sent_1h are retired (dropped when the reminder ladder was
  // simplified) but kept as columns — renaming or deleting them would shift
  // every column after them out of alignment with existing sheet data — so
  // they're relabeled "(ไม่ใช้แล้ว)" instead. Sent_Prep1d was retired the same
  // way but is back in active use (see sendDailyReminders' "due tomorrow"
  // bucket) — reusing the dormant column instead of adding a new one.
  'Sent_Prep2d', 'Sent_Prep1d', 'Sent_24h (ไม่ใช้แล้ว)', 'Sent_1h (ไม่ใช้แล้ว)', 'Sent_OverdueAt',
  'CalendarEventId', // event on the shared "Content Planner" Google Calendar
  'Sent_DayOf', // dedup flag for the day-of-post morning reminder
  // Appended at the END on purpose (never insert mid-list): existing rows keep
  // lining up by index, old rows just have these blank. Stamped once, the
  // first time an item reaches the status — used as KPI evidence by client
  // dashboards (e.g. AIS Retail Connect "Posting Execution").
  'ApprovedAt',  // first time Status became Approved/Ready/Scheduled/Posted
  'PostedAt',    // first time Status became Posted
  // Notion Task page id when this item was created together with a GEM
  // Capacity Board task (calendar-image import there). Blank for items made
  // here. Lets the two systems find each other later (e.g. showing approval
  // status on the Capacity Board task card).
  'NotionTaskId',
];

// Statuses that mean "the client has approved this item".
const APPROVED_OR_LATER = ['Approved', 'Ready', 'Scheduled', 'Posted'];
// Fill ApprovedAt/PostedAt on a row array once, never overwrite an earlier stamp.
function stampStatusTimes_(row, now) {
  const status = row[COLUMNS.indexOf('Status')];
  const aIdx = COLUMNS.indexOf('ApprovedAt');
  const pIdx = COLUMNS.indexOf('PostedAt');
  if (APPROVED_OR_LATER.indexOf(status) !== -1 && !row[aIdx]) row[aIdx] = now;
  if (status === 'Posted' && !row[pIdx]) row[pIdx] = now;
}

// ---------- Sheet setup ----------
function getSpreadsheet() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SHEET_ID');
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { /* fall through and recreate */ }
  }
  const ss = SpreadsheetApp.create('NinaAgent Hub - Content Planner Data');
  props.setProperty('SHEET_ID', ss.getId());
  setupSheets(ss);
  return ss;
}

function setupSheets(ss) {
  ss = ss || getSpreadsheet();
  let content = ss.getSheetByName(SHEET_CONTENT);
  if (!content) content = ss.insertSheet(SHEET_CONTENT);
  if (content.getLastRow() === 0) {
    content.appendRow(COLUMNS);
    content.setFrozenRows(1);
    content.getRange(1, 1, 1, COLUMNS.length).setFontWeight('bold').setBackground('#f3f4f6');
  } else {
    // Migrate an already-deployed sheet: fix up renamed columns and append
    // any new ones so existing data keeps lining up with COLUMNS by index.
    const headerRange = content.getRange(1, 1, 1, COLUMNS.length);
    const header = content.getRange(1, 1, 1, Math.max(content.getLastColumn(), COLUMNS.length)).getValues()[0];
    let changed = false;
    COLUMNS.forEach((col, i) => { if (header[i] !== col) { header[i] = col; changed = true; } });
    if (changed) headerRange.setValues([header.slice(0, COLUMNS.length)]);
  }
  let owners = ss.getSheetByName(SHEET_OWNERS);
  if (!owners) owners = ss.insertSheet(SHEET_OWNERS);
  if (owners.getLastRow() === 0) {
    owners.appendRow(['Name', 'SyncedAt']);
    owners.setFrozenRows(1);
  }
  let brands = ss.getSheetByName(SHEET_BRANDS);
  if (!brands) brands = ss.insertSheet(SHEET_BRANDS);
  if (brands.getLastRow() === 0) {
    brands.appendRow(['Name', 'SyncedAt']);
    brands.setFrozenRows(1);
  }
  let ownerEmails = ss.getSheetByName(SHEET_OWNER_EMAILS);
  if (!ownerEmails) ownerEmails = ss.insertSheet(SHEET_OWNER_EMAILS);
  if (ownerEmails.getLastRow() === 0) {
    ownerEmails.appendRow(['Owner', 'Email', 'SyncedAt']);
    ownerEmails.setFrozenRows(1);
  }
  let followUps = ss.getSheetByName(SHEET_FOLLOWUPS);
  if (!followUps) followUps = ss.insertSheet(SHEET_FOLLOWUPS);
  if (followUps.getLastRow() === 0) {
    followUps.appendRow(FOLLOWUP_COLUMNS);
    followUps.setFrozenRows(1);
    followUps.getRange(1, 1, 1, FOLLOWUP_COLUMNS.length).setFontWeight('bold').setBackground('#f3f4f6');
  }
  // Deliberately its own tab, not a column on Brands -- writeSyncedNames()
  // fully clears and rewrites Brands on every Notion sync, which would
  // silently wipe any manually-set color if it lived there instead.
  let brandColors = ss.getSheetByName(SHEET_BRAND_COLORS);
  if (!brandColors) brandColors = ss.insertSheet(SHEET_BRAND_COLORS);
  if (brandColors.getLastRow() === 0) {
    brandColors.appendRow(['Brand', 'Color', 'SetAt']);
    brandColors.setFrozenRows(1);
    brandColors.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#f3f4f6');
  }
}

// ---------- Web API ----------
// `brand`+`t` on a request identifies it as a signed client link (see the
// "Client link security" section below) -- when both are present the
// request is verified and treated as read-only/brand-scoped regardless of
// which `action` it asks for, never as a shortcut to the full admin API.
function doGet(e) {
  const action = (e.parameter.action || 'list');
  const clientBrand = e.parameter.brand;
  const clientSig = e.parameter.t;
  try {
    if (clientBrand && clientSig) {
      const check = verifyClientLink_(clientBrand, clientSig);
      if (!check.valid) return jsonResponse({ success: false, error: 'LINK_INVALID', reason: check.reason });
      if (action === 'list') {
        const items = listContent().filter(it => it.Brand === clientBrand);
        const linkRequired = getLinkRequiredBrands().indexOf(clientBrand) !== -1;
        return jsonResponse({ success: true, items: items, linkRequired: linkRequired });
      }
      if (action === 'theme') {
        // Only ever reachable after verifyClientLink_ above has already
        // confirmed this request is signed for clientBrand specifically --
        // getClientTheme_ is keyed by that same verified brand, so there is
        // no path from one brand's link to another brand's theme.
        return jsonResponse({ success: true, theme: getClientTheme_(clientBrand) });
      }
      if (action === 'followups') return jsonResponse({ success: true, followUps: listFollowUps(clientBrand) });
      // Task Hub tasks marked "ให้ลูกค้าเห็น" for this brand only -- Task Hub
      // itself strips every internal field for a clientOnly request.
      if (action === 'tasks') return jsonResponse(Object.assign({ success: true }, plannerTasks_(clientBrand, true)));
      // Deliberately no 'owners'/'brands' for client links -- those would
      // hand back every other brand's name, which is exactly what a
      // brand-scoped link must not leak.
      return jsonResponse({ success: false, error: 'Action not allowed for client link: ' + action });
    }
    // Team reads are POST-only and need the Task Hub login (see "Team access"):
    // the bare /exec URL alone no longer returns anything.
    return jsonResponse({ success: false, error: 'AUTH_REQUIRED' });
  } catch (err) {
    return jsonResponse({ success: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const action = body.action;
    const clientBrand = body.brand;
    const clientSig = body.t;

    if (clientBrand && clientSig) {
      const check = verifyClientLink_(clientBrand, clientSig);
      if (!check.valid) return jsonResponse({ success: false, error: 'LINK_INVALID', reason: check.reason });
      // Only these actions exist for a client link -- everything else
      // (create/update/bulkCreate/delete/extractImage, and any admin-only
      // action below) is refused outright, not just hidden in the UI.
      if (action === 'updateStatus') return jsonResponse({ success: true, item: clientUpdateStatus_(clientBrand, body.id, body.status) });
      if (action === 'addComment') return jsonResponse({ success: true, item: clientAddComment_(clientBrand, body.id, body.author, body.text) });
      if (action === 'toggleFollowUp') return jsonResponse({ success: true, followUp: clientToggleFollowUp_(clientBrand, body.id, !!body.done) });
      return jsonResponse({ success: false, error: 'Action not allowed for client link: ' + action });
    }

    // ---- Team (not a client link): needs the Task Hub login, or for the
    // Capacity Board's bulkCreate only, the shared service key.
    const auth = teamAuth_(body.session, body.serviceKey, action);
    if (!auth.ok) return jsonResponse({ success: false, error: auth.error });
    const read = teamRead_(action, body);
    if (read) return jsonResponse(read);

    if (action === 'create') return jsonResponse({ success: true, item: createContent(body.data) });
    if (action === 'update') return jsonResponse({ success: true, item: updateContent(body.id, body.data) });
    if (action === 'updateStatus') return jsonResponse({ success: true, item: updateContent(body.id, { Status: body.status }) });
    if (action === 'addComment') return jsonResponse({ success: true, item: addComment(body.id, body.author, body.text) });
    if (action === 'extractImage') return jsonResponse({ success: true, items: extractCalendarImage(body.imageBase64, body.mimeType) });
    if (action === 'bulkCreate') return jsonResponse({ success: true, items: bulkCreateContent(body.items || []) });
    // A new Brand was just added in Notion (Task Hub / Capacity Board): pull the list now instead of at 07:00.
    if (action === 'syncBrands') { syncBrandsFromNotion(); return jsonResponse({ success: true }); }
    // Capacity Board asks "is this Notion task already on the calendar?" (read-only, service key allowed).
    if (action === 'postsByTask') return jsonResponse({ success: true, items: postsByNotionTask_(body.taskId) });
    if (action === 'delete') { deleteContent(body.id); return jsonResponse({ success: true }); }
    if (action === 'createFollowUp') return jsonResponse({ success: true, followUp: createFollowUp(body.data || {}) });
    if (action === 'updateFollowUp') return jsonResponse({ success: true, followUp: updateFollowUp(body.id, body.data || {}) });
    if (action === 'toggleFollowUp') return jsonResponse({ success: true, followUp: toggleFollowUp(body.id, !!body.done, false) });
    if (action === 'deleteFollowUp') { deleteFollowUp(body.id); return jsonResponse({ success: true }); }
    // Admin-only client-link management (see "Client link security" below).
    // Reachable the same way every other admin action is -- by knowing the
    // private base /exec URL, the same trust boundary this whole backend
    // already relies on -- never via a brand+t client link.
    if (action === 'adminClientLinkInfo') return jsonResponse({ success: true, t: signClientLink_(body.brand), disabled: getClientLinkDisabledBrands_().indexOf(body.brand) !== -1 });
    if (action === 'adminClientLinkToggle') return jsonResponse({ success: true, disabled: adminToggleClientLink_(body.brand, !!body.disabled) });
    if (action === 'adminClientLinkRevoke') return jsonResponse({ success: true, t: adminRevokeClientLink_(body.brand) });
    if (action === 'setBrandColor') {
      const hex = String(body.color || '');
      if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return jsonResponse({ success: false, error: 'INVALID_COLOR' });
      return jsonResponse({ success: true, color: setBrandColor_(String(body.brand || ''), hex) });
    }
    return jsonResponse({ success: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, error: String(err) });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- CRUD ----------
function getContentSheet() {
  setupSheets();
  return getSpreadsheet().getSheetByName(SHEET_CONTENT);
}

function rowToItem(row) {
  const item = {};
  COLUMNS.forEach((col, i) => { item[col] = row[i]; });
  item.Platforms = item.Platforms ? String(item.Platforms).split(',').filter(Boolean) : [];
  item.Captions = safeJsonParse(item.Captions, {});
  item.PublishedUrls = safeJsonParse(item.PublishedUrls, {});
  item.Comments = safeJsonParse(item.Comments, []);
  return item;
}
function safeJsonParse(str, fallback) {
  try { return str ? JSON.parse(str) : fallback; } catch (e) { return fallback; }
}

function listContent() {
  const sheet = getContentSheet();
  const values = sheet.getDataRange().getValues();
  values.shift(); // header
  return values.filter(r => r[0]).map(rowToItem);
}

// Minimal public view of the posts linked to one Notion task (no captions/comments).
function postsByNotionTask_(taskId) {
  const want = String(taskId || '').replace(/-/g, '').toLowerCase();
  if (!want) return [];
  return listContent()
    .filter(i => String(i.NotionTaskId || '').replace(/-/g, '').toLowerCase() === want)
    .map(i => ({ id: i.ID, status: i.Status, scheduledAt: i.ScheduledAt, platforms: i.Platforms }));
}

function findRowIndexById(sheet, id) {
  const ids = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 0), 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2; // 1-indexed, +1 for header
  }
  return -1;
}

function createContent(data) {
  const sheet = getContentSheet();
  const id = Utilities.getUuid();
  const now = new Date().toISOString();
  const row = COLUMNS.map(col => {
    if (col === 'ID') return id;
    if (col === 'CreatedAt' || col === 'UpdatedAt') return now;
    if (col === 'Platforms') return (data.Platforms || []).join(',');
    if (col === 'Captions') return JSON.stringify(data.Captions || {});
    // Was hardcoded to {} -- the "สร้างคอนเทนต์ใหม่" form uses the same
    // per-platform link fields as edit, so a link typed in at creation time
    // (e.g. importing an already-published post) was silently dropped.
    if (col === 'PublishedUrls') return JSON.stringify(data.PublishedUrls || {});
    if (col === 'Comments') return JSON.stringify([]);
    if (col === 'CalendarEventId') return '';
    if (col.indexOf('Sent_') === 0) return '';
    if (col === 'ApprovedAt' || col === 'PostedAt') return '';
    return data[col] || '';
  });
  stampStatusTimes_(row, now);
  sheet.appendRow(row);
  const item = rowToItem(row);
  syncCalendarEventSafely(sheet, findRowIndexById(sheet, id), item);
  return item;
}

// One appendRow() + one findRowIndexById() full-column rescan per item made
// a batch import of N items do N slow round-trips to the Sheets service on
// top of the N Calendar syncs -- for a calendar-image import of a dozen
// posts, that's what made it "hang" for a long time. Build every row in
// memory and write them in a single setValues() call instead; only the
// (unavoidable) per-item Calendar sync still runs in a loop.
function bulkCreateContent(itemsData) {
  if (!itemsData.length) return [];
  const sheet = getContentSheet();
  const now = new Date().toISOString();
  const startRow = sheet.getLastRow() + 1;
  const rows = itemsData.map(data => COLUMNS.map(col => {
    if (col === 'ID') return Utilities.getUuid();
    if (col === 'CreatedAt' || col === 'UpdatedAt') return now;
    if (col === 'Platforms') return (data.Platforms || []).join(',');
    if (col === 'Captions') return JSON.stringify(data.Captions || {});
    if (col === 'PublishedUrls') return JSON.stringify(data.PublishedUrls || {});
    if (col === 'Comments') return JSON.stringify([]);
    if (col === 'CalendarEventId') return '';
    if (col.indexOf('Sent_') === 0) return '';
    if (col === 'ApprovedAt' || col === 'PostedAt') return '';
    return data[col] || '';
  }));
  rows.forEach(row => stampStatusTimes_(row, now));
  sheet.getRange(startRow, 1, rows.length, COLUMNS.length).setValues(rows);
  return rows.map((row, i) => {
    const item = rowToItem(row);
    syncCalendarEventSafely(sheet, startRow + i, item);
    return item;
  });
}

function updateContent(id, data) {
  const sheet = getContentSheet();
  const rowIdx = findRowIndexById(sheet, id);
  if (rowIdx === -1) throw new Error('Content not found: ' + id);
  const range = sheet.getRange(rowIdx, 1, 1, COLUMNS.length);
  const current = range.getValues()[0];
  const oldTitle = current[COLUMNS.indexOf('Title')];

  // Reschedule -> the reminder ladder must restart for the new date, otherwise
  // an item already reminded under its old date silently never gets reminded
  // again (Sent_Prep2d/Sent_DayOf are "sent once ever" flags, not per-date).
  if (data.ScheduledAt !== undefined) {
    const oldTime = new Date(current[COLUMNS.indexOf('ScheduledAt')]).getTime();
    const newTime = new Date(data.ScheduledAt).getTime();
    if (oldTime !== newTime) {
      ['Sent_Prep2d', 'Sent_Prep1d', 'Sent_OverdueAt', 'Sent_DayOf'].forEach(col => {
        current[COLUMNS.indexOf(col)] = '';
      });
    }
  }

  const oldStatus = current[COLUMNS.indexOf('Status')];
  COLUMNS.forEach((col, i) => {
    if (col === 'ID' || col === 'CreatedAt' || col === 'CalendarEventId') return;
    if (col === 'ApprovedAt' || col === 'PostedAt') return; // set only by stampStatusTimes_
    if (col === 'UpdatedAt') { current[i] = new Date().toISOString(); return; }
    if (data[col] === undefined) return;
    if (col === 'Platforms') { current[i] = (data.Platforms || []).join(','); return; }
    if (col === 'Captions' || col === 'PublishedUrls' || col === 'Comments') {
      current[i] = JSON.stringify(data[col]); return;
    }
    current[i] = data[col];
  });
  // Stamp only on a real status change, so editing an old item (posted before
  // this column existed) never gets a fake "posted just now" time.
  if (current[COLUMNS.indexOf('Status')] !== oldStatus) stampStatusTimes_(current, new Date().toISOString());
  range.setValues([current]);
  const item = rowToItem(current);
  syncCalendarEventSafely(sheet, rowIdx, item);
  if (data.Title !== undefined && data.Title !== oldTitle && item.NotionTaskId) {
    syncNotionTaskTitleSafely_(item.NotionTaskId, item.Title);
  }
  if (data.Status !== undefined && data.Status !== oldStatus && item.NotionTaskId) {
    syncNotionTaskStatusSafely_(item.NotionTaskId, item.Status);
  }
  return item;
}

/**
 * Pushes a renamed content item's title to its linked Notion Task's "Name"
 * property, for items created together with a GEM Capacity Board task (see
 * NotionTaskId in COLUMNS). Best-effort: a failure here (task deleted,
 * Notion down, token missing) is logged, never thrown -- renaming inside
 * Content Planner must never fail just because the Notion side can't be
 * reached, and it must never roll back the save that already happened.
 */
function syncNotionTaskTitleSafely_(pageId, title) {
  try {
    const token = PropertiesService.getScriptProperties().getProperty('NOTION_TOKEN');
    if (!token) return;
    const resp = UrlFetchApp.fetch('https://api.notion.com/v1/pages/' + pageId, {
      method: 'patch',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token, 'Notion-Version': '2022-06-28' },
      payload: JSON.stringify({ properties: { Name: { title: [{ text: { content: title } }] } } }),
      muteHttpExceptions: true,
    });
    const json = JSON.parse(resp.getContentText());
    if (json.error) Logger.log('Notion task title sync failed for ' + pageId + ': ' + json.error.message);
  } catch (e) {
    Logger.log('Notion task title sync failed for ' + pageId + ': ' + e);
  }
}

/**
 * Pushes a content item's status change to its linked Notion Task, for items
 * created together with a GEM Capacity Board task (see NotionTaskId in COLUMNS).
 *
 * PH-10 (Production Hub 13 §7.7): once Script Property CAPACITY_BOARD_URL is set,
 * the change goes to the Capacity Board's Lifecycle gate ("contentStatus", with
 * PLANNER_SERVICE_KEY — the key pair the two projects already share), which decides:
 *   - a task in Production Hub closes only when the post is Posted AND the work
 *     passed review; Draft/Review/Approved/Ready/Scheduled change nothing there
 *   - any other task keeps the old mapping (below)
 * A failed call (network, board down) is queued and retried on the next change and
 * at the 07:00 sync — it never blocks saving the post.
 * Not set yet → the old direct write:
 *   - Draft -> Not started · Posted or Scheduled -> Done · else -> In progress
 * Cancelled: Notion's Status is left alone and a comment is posted on the Task.
 * Best-effort: failures are only logged, never thrown.
 */
const CONTENT_STATUS_TO_NOTION_STATUS = { Draft: 'Not started', Posted: 'Done', Scheduled: 'Done' };
const CB_STATUS_QUEUE_PROP = 'CB_STATUS_QUEUE';
const CB_STATUS_QUEUE_MAX = 50;
function syncNotionTaskStatusSafely_(pageId, status) {
  if (status === 'Cancelled') {
    postNotionCommentSafely_(pageId, 'ยกเลิกแล้วในระบบ Content Planner');
    return;
  }
  if (PropertiesService.getScriptProperties().getProperty('CAPACITY_BOARD_URL')) {
    retryLifecycleQueue_(pageId);   // an older queued status of this task is replaced by this one
    if (!sendToLifecycle_(pageId, status)) queueLifecycle_(pageId, status);
    return;
  }
  try {
    const token = PropertiesService.getScriptProperties().getProperty('NOTION_TOKEN');
    if (!token) return;
    const notionStatus = CONTENT_STATUS_TO_NOTION_STATUS[status] || 'In progress';
    const resp = UrlFetchApp.fetch('https://api.notion.com/v1/pages/' + pageId, {
      method: 'patch',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token, 'Notion-Version': '2022-06-28' },
      payload: JSON.stringify({ properties: { Status: { status: { name: notionStatus } } } }),
      muteHttpExceptions: true,
    });
    const json = JSON.parse(resp.getContentText());
    if (json.error) Logger.log('Notion task status sync failed for ' + pageId + ': ' + json.error.message);
  } catch (e) {
    Logger.log('Notion task status sync failed for ' + pageId + ': ' + e);
  }
}

// true = done with this change (applied, or refused for good); false = try again later.
function sendToLifecycle_(pageId, status) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('CAPACITY_BOARD_URL'), key = props.getProperty('PLANNER_SERVICE_KEY');
  if (!url || !key) return false;
  try {
    const resp = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify({ action: 'contentStatus', serviceKey: key, taskId: pageId, status: status }),
      muteHttpExceptions: true,
      followRedirects: true,
    });
    const json = JSON.parse(resp.getContentText());
    if (json.ok) return true;
    Logger.log('Lifecycle refused ' + pageId + ' (' + status + '): ' + (json.error || ''));
    return json.permanent === true || json.code === 'VALIDATION' || json.error === 'AUTH_INVALID';
  } catch (e) {
    Logger.log('Lifecycle call failed for ' + pageId + ': ' + e);
    return false;
  }
}

// The latest status per task wins (an older queued one is replaced).
function queueLifecycle_(pageId, status) {
  const props = PropertiesService.getScriptProperties();
  const q = safeJsonParse(props.getProperty(CB_STATUS_QUEUE_PROP), []).filter(x => x && x.taskId !== pageId);
  q.push({ taskId: pageId, status: status, at: new Date().toISOString() });
  props.setProperty(CB_STATUS_QUEUE_PROP, JSON.stringify(q.slice(-CB_STATUS_QUEUE_MAX)));
}

function retryLifecycleQueue_(skipTaskId) {
  const props = PropertiesService.getScriptProperties();
  const q = safeJsonParse(props.getProperty(CB_STATUS_QUEUE_PROP), []).filter(x => x && x.taskId !== skipTaskId);
  if (!q.length) { props.deleteProperty(CB_STATUS_QUEUE_PROP); return; }
  const left = q.filter(x => !sendToLifecycle_(x.taskId, x.status));
  if (left.length) props.setProperty(CB_STATUS_QUEUE_PROP, JSON.stringify(left));
  else props.deleteProperty(CB_STATUS_QUEUE_PROP);
}

function postNotionCommentSafely_(pageId, text) {
  try {
    const token = PropertiesService.getScriptProperties().getProperty('NOTION_TOKEN');
    if (!token) return;
    const resp = UrlFetchApp.fetch('https://api.notion.com/v1/comments', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token, 'Notion-Version': '2022-06-28' },
      payload: JSON.stringify({ parent: { page_id: pageId }, rich_text: [{ text: { content: text } }] }),
      muteHttpExceptions: true,
    });
    const json = JSON.parse(resp.getContentText());
    if (json.error) Logger.log('Notion comment failed for ' + pageId + ': ' + json.error.message);
  } catch (e) {
    Logger.log('Notion comment failed for ' + pageId + ': ' + e);
  }
}

function addComment(id, author, text) {
  const sheet = getContentSheet();
  const rowIdx = findRowIndexById(sheet, id);
  if (rowIdx === -1) throw new Error('Content not found: ' + id);
  const commentsColIdx = COLUMNS.indexOf('Comments') + 1;
  const cell = sheet.getRange(rowIdx, commentsColIdx);
  const comments = safeJsonParse(cell.getValue(), []);
  comments.push({ author, text, time: new Date().toISOString() });
  cell.setValue(JSON.stringify(comments));
  return rowToItem(sheet.getRange(rowIdx, 1, 1, COLUMNS.length).getValues()[0]);
}

function deleteContent(id) {
  const sheet = getContentSheet();
  const rowIdx = findRowIndexById(sheet, id);
  if (rowIdx === -1) throw new Error('Content not found: ' + id);
  const row = sheet.getRange(rowIdx, 1, 1, COLUMNS.length).getValues()[0];
  const item = rowToItem(row);
  deleteCalendarEvent(item.CalendarEventId);
  sheet.deleteRow(rowIdx);
}

// ---------- Follow-ups (งานค้าง) ----------
// DoneAt empty = open, set = done (same convention as ApprovedAt/PostedAt).
// `Done` on the returned object is derived, never stored.
function getFollowUpsSheet_() {
  setupSheets();
  return getSpreadsheet().getSheetByName(SHEET_FOLLOWUPS);
}
function rowToFollowUp(row) {
  const f = {};
  FOLLOWUP_COLUMNS.forEach((col, i) => { f[col] = row[i] !== undefined ? row[i] : ''; });
  // Sheets auto-converts a 'yyyy-MM-dd' string into a real Date cell on
  // write, so a round-tripped DueDate comes back as a Date object -- strip
  // it back to the plain date the <input type="date"> field expects.
  if (f.DueDate instanceof Date) f.DueDate = Utilities.formatDate(f.DueDate, 'Asia/Bangkok', 'yyyy-MM-dd');
  f.Done = !!f.DoneAt;
  return f;
}
function listFollowUps(filterBrand) {
  const values = getFollowUpsSheet_().getDataRange().getValues();
  values.shift(); // header
  return values.filter(r => r[0]).map(rowToFollowUp).filter(f => !filterBrand || f.Brand === filterBrand);
}
function findFollowUpRow_(sheet, id) {
  const ids = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 0), 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}
function normalizeSide_(v) { return v === 'Client' ? 'Client' : 'Us'; }
function createFollowUp(data) {
  const sheet = getFollowUpsSheet_();
  let brand = data.Brand;
  if (data.ContentId) {
    // Linked content always wins -- never trust a Brand sent alongside it.
    const cs = getContentSheet();
    const idx = findRowIndexById(cs, data.ContentId);
    if (idx === -1) throw new Error('Linked content not found: ' + data.ContentId);
    brand = rowToItem(cs.getRange(idx, 1, 1, COLUMNS.length).getValues()[0]).Brand;
  }
  if (!brand) throw new Error('Brand is required');
  const row = [
    Utilities.getUuid(), brand, data.ContentId || '', data.Text || '', normalizeSide_(data.ResponsibleSide),
    data.DueDate || '', new Date().toISOString(), 'Team', '', '',
  ];
  sheet.appendRow(row);
  return rowToFollowUp(row);
}
function updateFollowUp(id, data) {
  const sheet = getFollowUpsSheet_();
  const rowIdx = findFollowUpRow_(sheet, id);
  if (rowIdx === -1) throw new Error('FollowUp not found: ' + id);
  const range = sheet.getRange(rowIdx, 1, 1, FOLLOWUP_COLUMNS.length);
  const row = range.getValues()[0];
  if (data.Text !== undefined) row[FOLLOWUP_COLUMNS.indexOf('Text')] = data.Text;
  if (data.ResponsibleSide !== undefined) row[FOLLOWUP_COLUMNS.indexOf('ResponsibleSide')] = normalizeSide_(data.ResponsibleSide);
  if (data.DueDate !== undefined) row[FOLLOWUP_COLUMNS.indexOf('DueDate')] = data.DueDate;
  range.setValues([row]);
  return rowToFollowUp(row);
}
function toggleFollowUp(id, done, isClient) {
  const sheet = getFollowUpsSheet_();
  const rowIdx = findFollowUpRow_(sheet, id);
  if (rowIdx === -1) throw new Error('FollowUp not found: ' + id);
  const range = sheet.getRange(rowIdx, 1, 1, FOLLOWUP_COLUMNS.length);
  const row = range.getValues()[0];
  row[FOLLOWUP_COLUMNS.indexOf('DoneAt')] = done ? new Date().toISOString() : '';
  row[FOLLOWUP_COLUMNS.indexOf('DoneBy')] = done ? (isClient ? 'Client' : 'Team') : '';
  range.setValues([row]);
  return rowToFollowUp(row);
}
function deleteFollowUp(id) {
  const sheet = getFollowUpsSheet_();
  const rowIdx = findFollowUpRow_(sheet, id);
  if (rowIdx === -1) throw new Error('FollowUp not found: ' + id);
  sheet.deleteRow(rowIdx);
}
// Brand is read from the real row, never from the client's claim.
function clientToggleFollowUp_(brand, id, done) {
  const f = listFollowUps(null).find(x => x.ID === id);
  if (!f) throw new Error('FollowUp not found: ' + id);
  if (f.Brand !== brand) throw new Error('BRAND_MISMATCH');
  return toggleFollowUp(id, done, true);
}

// ---------- Client link security ----------
// A client link (?client=1&brand=<Brand>&t=<signature>) must prove it was
// actually issued for that brand, not just claim to be -- otherwise
// "brand-scoped" is only a UI filter anyone can defeat by editing the URL,
// which is exactly the gap this closes. `t` is an HMAC-SHA256 of the brand
// name + a per-brand version number, keyed by a secret that never leaves
// the server, so it can't be forged or guessed, only verified or reissued.
//
// Two ways to revoke a previously-issued link, matching two real needs:
//   - Temporary: CLIENT_LINK_DISABLED (JSON array of brand names) blocks a
//     brand's links without touching its signature -- re-enabling makes
//     the exact same old link work again.
//   - Permanent: CLIENT_LINK_VERSIONS (JSON {brand: version}, missing/unset
//     = version 1) bumps just that brand's version, so every link issued
//     under the old version stops verifying -- a fresh link must be
//     generated and re-sent. Other brands' versions, and therefore their
//     links, are completely unaffected.
//
// Requires Script Property CLIENT_LINK_SECRET (a long random string, set
// once -- never needs to change when onboarding a new brand/client).
function getClientLinkSecret_() {
  const secret = PropertiesService.getScriptProperties().getProperty('CLIENT_LINK_SECRET');
  if (!secret) throw new Error('CLIENT_LINK_SECRET not set in Script Properties.');
  return secret;
}
function getClientLinkDisabledBrands_() {
  const raw = PropertiesService.getScriptProperties().getProperty('CLIENT_LINK_DISABLED');
  try { return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
}
function setClientLinkDisabledBrands_(list) {
  PropertiesService.getScriptProperties().setProperty('CLIENT_LINK_DISABLED', JSON.stringify(list));
}
function getClientLinkVersions_() {
  const raw = PropertiesService.getScriptProperties().getProperty('CLIENT_LINK_VERSIONS');
  try { return raw ? JSON.parse(raw) : {}; } catch (e) { return {}; }
}
function setClientLinkVersions_(versions) {
  PropertiesService.getScriptProperties().setProperty('CLIENT_LINK_VERSIONS', JSON.stringify(versions));
}
function getClientLinkVersion_(brand) {
  const versions = getClientLinkVersions_();
  return versions[brand] || 1;
}
function signClientLink_(brand) {
  const payload = brand + ':' + getClientLinkVersion_(brand);
  const bytes = Utilities.computeHmacSha256Signature(payload, getClientLinkSecret_());
  return bytes.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}
// Plain `===` on a secret-derived string leaks timing information (it
// returns as soon as the first differing character is found, so an
// attacker can learn the correct signature one byte at a time by timing
// many guesses). Always walk the full length of both strings instead.
function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
/** Verifies a client link's (brand, t). `reason` lets the frontend show a specific message. */
function verifyClientLink_(brand, t) {
  if (!brand || !t) return { valid: false, reason: 'invalid' };
  if (getClientLinkDisabledBrands_().indexOf(brand) !== -1) return { valid: false, reason: 'disabled' };
  if (!constantTimeEquals_(signClientLink_(brand), String(t))) return { valid: false, reason: 'invalid' };
  return { valid: true };
}
function adminToggleClientLink_(brand, disabled) {
  const list = getClientLinkDisabledBrands_();
  const idx = list.indexOf(brand);
  if (disabled && idx === -1) list.push(brand);
  if (!disabled && idx !== -1) list.splice(idx, 1);
  setClientLinkDisabledBrands_(list);
  return disabled;
}
function adminRevokeClientLink_(brand) {
  const versions = getClientLinkVersions_();
  versions[brand] = (versions[brand] || 1) + 1;
  setClientLinkVersions_(versions);
  return signClientLink_(brand);
}

// ---------- Team access (Task Hub login) ----------
// Every team request carries the person's GEM Task Hub session (the planner
// page reads it from the same site's login). We ask Task Hub who it belongs
// to and cache a yes for 5 minutes. Only people Task Hub lets in (Active +
// pilot list) can use the team side. Client share links are unaffected.
//
// Script Properties:
//   TASK_HUB_API_URL     -- the Task Hub /exec URL
//   TASK_HUB_AGENT_KEY   -- written by setupTaskHubLink(); never shown
//   PLANNER_SERVICE_KEY  -- written by setupCapacityBoardKey(); the Capacity
//                           Board sends it for bulkCreate (its import)
const TEAM_AUTH_CACHE_SEC = 300;
const TEAM_READS = ['list', 'owners', 'brands', 'followups', 'tasks', 'getBrandColor'];

function sha256Hex_(s) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}

function callTaskHub_(action, data, cred) {
  const url = PropertiesService.getScriptProperties().getProperty('TASK_HUB_API_URL');
  if (!url) return { ok: false, error: { code: 'NOT_CONFIGURED' } };
  try {
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify(Object.assign({ action: action, data: data || {} }, cred)),
      muteHttpExceptions: true,
      followRedirects: true,
    });
    return JSON.parse(res.getContentText());
  } catch (e) {
    Logger.log('Task Hub call failed: ' + e);
    return { ok: false, error: { code: 'UNAVAILABLE' } };
  }
}

function teamAuth_(session, serviceKey, action) {
  const props = PropertiesService.getScriptProperties();
  if (serviceKey) {
    const want = props.getProperty('PLANNER_SERVICE_KEY');
    if (want && (action === 'bulkCreate' || action === 'syncBrands' || action === 'postsByTask') && constantTimeEquals_(String(serviceKey), want)) return { ok: true, via: 'service' };
    // A separate key from PLANNER_SERVICE_KEY (not shared with the Capacity
    // Board) so a leak of one key never grants the other's capability --
    // this one can only ever flip a content item's own Status, nothing else.
    // Used by the Make.com scenario behind the LINE reminder cards' "✅
    // โพสแล้ว"/"✅ พร้อมแล้ว" buttons (see "Client brand theming"'s sibling
    // section in SETUP.md, "LINE postback buttons").
    const lineKey = props.getProperty('LINE_STATUS_KEY');
    if (lineKey && action === 'updateStatus' && constantTimeEquals_(String(serviceKey), lineKey)) return { ok: true, via: 'line' };
    return { ok: false, error: 'AUTH_INVALID' };
  }
  if (!session || typeof session !== 'string' || session.length > 200) return { ok: false, error: 'AUTH_REQUIRED' };
  if (!props.getProperty('TASK_HUB_API_URL')) return { ok: false, error: 'AUTH_NOT_CONFIGURED' };
  const cache = CacheService.getScriptCache();
  const key = 'team:' + sha256Hex_(session);
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const res = callTaskHub_('whoami', {}, { session: session });
  if (res && res.ok && res.data && res.data.me) {
    const me = res.data.me;
    // Hub per-page access: needs the "planner" tick (admins always; an older
    // Task Hub without a tools list = no limit).
    const allowed = me.isAdmin === true || !Array.isArray(me.tools) || me.tools.indexOf('planner') !== -1;
    const out = allowed ? { ok: true, via: 'session', nickname: me.nickname || '' } : { ok: false, error: 'AUTH_NO_ACCESS' };
    cache.put(key, JSON.stringify(out), TEAM_AUTH_CACHE_SEC);
    return out;
  }
  const code = res && res.error && res.error.code;
  return { ok: false, error: code === 'UNAUTHENTICATED' || code === 'FORBIDDEN' ? 'AUTH_INVALID' : 'AUTH_UNAVAILABLE' };
}

function teamRead_(action, body) {
  if (TEAM_READS.indexOf(action) === -1) return null;
  if (action === 'list') return { success: true, items: listContent() };
  if (action === 'owners') return { success: true, owners: listOwners() };
  if (action === 'brands') return { success: true, brands: listBrands(), linkRequiredBrands: getLinkRequiredBrands() };
  if (action === 'followups') return { success: true, followUps: listFollowUps(null) };
  if (action === 'getBrandColor') return { success: true, color: getBrandColor_(String(body.brand || '')) };
  return Object.assign({ success: true }, plannerTasks_(String(body.brand || ''), false));
}

// Tasks of a brand (or of every brand when brand is '') from GEM Task Hub.
function plannerTasks_(brand, clientOnly) {
  const key = PropertiesService.getScriptProperties().getProperty('TASK_HUB_AGENT_KEY');
  if (!key) throw new Error('TASKS_NOT_CONFIGURED');
  const data = brand ? { brand: brand, clientOnly: !!clientOnly } : { allBrands: true };
  const res = callTaskHub_('brandTasks', data, { agentKey: key });
  if (!res || !res.ok) throw new Error('TASKS_UNAVAILABLE');
  return { tasks: res.data.tasks || [], brandFound: res.data.brandFound !== false };
}

/**
 * Run once from the Apps Script editor. Makes this project's own Task Hub
 * key, keeps it in Script Properties (TASK_HUB_AGENT_KEY) and logs only its
 * SHA-256 hash. Give that hash to Task Hub's registerContentPlannerKeyHash.
 */
function setupTaskHubLink() {
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('TASK_HUB_AGENT_KEY', key);
  const hash = sha256Hex_(key);
  Logger.log('ใช้ค่านี้ใน Task Hub → registerContentPlannerKeyHash: ' + hash);
  return hash;
}

/**
 * Run once from the Apps Script editor. Makes PLANNER_SERVICE_KEY; copy its
 * value from Project Settings → Script Properties into the Capacity Board's
 * Script Property CONTENT_PLANNER_SERVICE_KEY (never into chat or a file).
 */
function setupCapacityBoardKey() {
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('PLANNER_SERVICE_KEY', key);
  return 'สร้าง PLANNER_SERVICE_KEY แล้ว — คัดลอกค่าจาก Script Properties ไปวางใน Capacity Board';
}

/**
 * Run once from the Apps Script editor. Makes LINE_STATUS_KEY, the key the
 * Make.com "GEM-PM B" scenario sends (as serviceKey) so the LINE reminder
 * cards' status buttons can call action=updateStatus without a real Task
 * Hub login. Copy the value straight from Script Properties into that
 * scenario's "Make a request" module (the one calling this project's
 * /exec with action=updateStatus) — never through chat or email. See
 * SETUP.md, "LINE postback buttons".
 */
function setupLineStatusKey() {
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('LINE_STATUS_KEY', key);
  return 'สร้าง LINE_STATUS_KEY แล้ว — คัดลอกค่าจาก Script Properties ไปวางใน Make.com scenario (GEM-PM B)';
}

// ---------- Client brand theming ----------
// Script Property CLIENT_THEMES: JSON {brand: {title, subtitle,
// dashboardUrl, fonts, light, dark, status}}. Optional -- a brand with no
// entry here (or no CLIENT_THEMES set at all) gets null, and the frontend
// falls back to the page's default, unthemed look. Only ever read through
// doGet's client-link branch, after verifyClientLink_ has confirmed the
// request's signature for that exact brand -- see the `action === 'theme'`
// handler above, which is the only caller. Never exposed to the admin
// (non-client-link) side of the API; there is no legitimate reason for the
// bare /exec URL to list every brand's theme at once.
function getClientThemes_() {
  const raw = PropertiesService.getScriptProperties().getProperty('CLIENT_THEMES');
  try { return raw ? JSON.parse(raw) : {}; } catch (e) { return {}; }
}
// Lookup order: a brand's hand-written CLIENT_THEMES entry always wins (full
// control over every color/font); otherwise a saved BrandColors seed color is
// derived into a full theme; otherwise null (today's unthemed default look).
function getClientTheme_(brand) {
  const manual = getClientThemes_()[brand];
  if (manual) return manual;
  const hex = getBrandColor_(brand);
  return hex ? deriveThemeFromColor_(brand, hex) : null;
}

// ---------- Brand color (lower tier: one seed color, auto-derived theme) ----------
// Its own BrandColors tab (Brand, Color, SetAt) rather than a column on
// Brands -- writeSyncedNames() fully clears and rewrites Brands on every
// Notion sync, which would silently wipe a manually-set color if it lived
// there instead. Admin-only (same trust boundary as every other team
// action, via teamAuth_) -- never reachable through a client link.
function findBrandColorRow_(sheet, brand) {
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (values[i][0] === brand) return i + 1; // 1-indexed, +1 for header
  }
  return -1;
}
function getBrandColor_(brand) {
  if (!brand) return '';
  setupSheets();
  const sheet = getSpreadsheet().getSheetByName(SHEET_BRAND_COLORS);
  const rowIdx = findBrandColorRow_(sheet, brand);
  return rowIdx === -1 ? '' : String(sheet.getRange(rowIdx, 2).getValue() || '');
}
function setBrandColor_(brand, hex) {
  if (!brand) throw new Error('Brand is required');
  setupSheets();
  const sheet = getSpreadsheet().getSheetByName(SHEET_BRAND_COLORS);
  const rowIdx = findBrandColorRow_(sheet, brand);
  const now = new Date().toISOString();
  if (rowIdx === -1) sheet.appendRow([brand, hex, now]);
  else sheet.getRange(rowIdx, 2, 1, 2).setValues([[hex, now]]);
  return hex;
}

/**
 * Derives a full client-theme payload (same shape as a hand-written
 * CLIENT_THEMES entry) from one seed hex color, via HSL. Deliberately
 * conservative: only the brand/accent/surface colors actually vary by
 * brand -- status semantic colors (info/warn/crit) and neutral ink/muted
 * tones are fixed, identical for every derived theme (legibility over
 * brand-matching; the existing hand-written AIS example already does the
 * same -- its info/warn/crit colors are plain blue/orange/red, unrelated
 * to AIS's green brand color).
 */
function hexToRgb_(hex) {
  return { r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) };
}
function rgbToHsl_(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h: h, s: s, l: l };
}
function hsl_(h, s, l) {
  return 'hsl(' + h.toFixed(0) + ',' + (s * 100).toFixed(0) + '%,' + (l * 100).toFixed(0) + '%)';
}
function deriveThemeFromColor_(brand, hex) {
  const rgb = hexToRgb_(hex);
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  const brandInk = lum > 0.6 ? '#1e293b' : '#ffffff';
  const hsl = rgbToHsl_(rgb.r, rgb.g, rgb.b);
  const h = hsl.h, s = hsl.s, l = hsl.l;
  return {
    title: brand, subtitle: 'ปฏิทินคอนเทนต์', dashboardUrl: '',
    fonts: { display: 'Prompt', body: 'Prompt', num: 'Prompt' },
    status: { Posted: 'brand', Review: 'info', Revision: 'warn', Cancelled: 'surface2' },
    light: {
      bg: hsl_(h, Math.min(s, 0.25), 0.97), surface: '#ffffff', surface2: hsl_(h, Math.min(s, 0.25), 0.94),
      line: hsl_(h, Math.min(s, 0.2), 0.88),
      ink: '#1e293b', ink2: '#475569', muted: '#94a3b8',
      brand: hex, brandInk: brandInk, accent: hsl_(h, s, Math.max(0.3, l - 0.08)),
      infoBg: '#eef2ff', infoFg: '#4338ca', warnBg: '#fff7ed', warnFg: '#c2410c',
      critBg: '#fef2f2', critFg: '#b91c1c',
    },
    dark: {
      bg: hsl_(h, Math.min(s, 0.3), 0.08), surface: '#111827', surface2: hsl_(h, Math.min(s, 0.3), 0.12),
      line: hsl_(h, Math.min(s, 0.25), 0.2),
      ink: '#f1f5f9', ink2: '#cbd5e1', muted: '#64748b',
      brand: hex, brandInk: brandInk, accent: hsl_(h, s, Math.min(0.7, l + 0.1)),
      infoBg: '#312e81', infoFg: '#c7d2fe', warnBg: '#7c2d12', warnFg: '#fed7aa',
      critBg: '#7f1d1d', critFg: '#fecaca',
    },
  };
}

// Statuses a client link is allowed to set an item to, and the statuses an
// item must currently be in for a client to be allowed to touch it at all
// -- once something is Scheduled/Posted/Cancelled it's done, and further
// changes go through comments instead, not a status edit from the client.
const CLIENT_ALLOWED_STATUSES = ['Review', 'Revision', 'Approved'];
const CLIENT_EDITABLE_FROM_STATUSES = ['Review', 'Revision', 'Approved', 'Ready'];

/**
 * Status changes from a client link never trust the client's own claim of
 * which brand an item belongs to -- the item's real Brand is read fresh
 * from the sheet and compared against the brand the link's signature was
 * actually issued for, so a client link for one brand can't touch another
 * brand's item by sending its ID directly.
 */
function clientUpdateStatus_(brand, id, status) {
  if (CLIENT_ALLOWED_STATUSES.indexOf(status) === -1) throw new Error('STATUS_NOT_ALLOWED');
  const sheet = getContentSheet();
  const rowIdx = findRowIndexById(sheet, id);
  if (rowIdx === -1) throw new Error('Content not found: ' + id);
  const item = rowToItem(sheet.getRange(rowIdx, 1, 1, COLUMNS.length).getValues()[0]);
  if (item.Brand !== brand) throw new Error('BRAND_MISMATCH');
  if (CLIENT_EDITABLE_FROM_STATUSES.indexOf(item.Status) === -1) throw new Error('STATUS_LOCKED');
  return updateContent(id, { Status: status });
}
function clientAddComment_(brand, id, author, text) {
  const sheet = getContentSheet();
  const rowIdx = findRowIndexById(sheet, id);
  if (rowIdx === -1) throw new Error('Content not found: ' + id);
  const item = rowToItem(sheet.getRange(rowIdx, 1, 1, COLUMNS.length).getValues()[0]);
  if (item.Brand !== brand) throw new Error('BRAND_MISMATCH');
  return addComment(id, author, text);
}

// ---------- Owners / Brands (synced from Notion) ----------
function listOwners() {
  return listSyncedNames(SHEET_OWNERS);
}
function listBrands() {
  return listSyncedNames(SHEET_BRANDS);
}

/**
 * Brands whose posts must have a real published link once Posted (or
 * Scheduled and overdue) to satisfy a client-facing KPI dashboard (e.g.
 * AIS Retail Connect's "Posting Execution"). Configurable per Script
 * Property instead of hardcoded, so onboarding another client with the
 * same requirement is a Script Properties edit, not a code change -- and
 * brands not listed here are completely unaffected (no badge, no filter).
 * Comma-separated, matched against Brand exactly as it appears from Notion.
 */
function getLinkRequiredBrands() {
  const raw = PropertiesService.getScriptProperties().getProperty('LINK_REQUIRED_BRANDS');
  return (raw || '').split(',').map(s => s.trim()).filter(Boolean);
}
function listSyncedNames(sheetName) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  const values = sheet.getDataRange().getValues();
  values.shift();
  return values.filter(r => r[0]).map(r => r[0]);
}

/**
 * Queries a Notion database (following pagination) and returns every
 * result page. `filter`, if given, is passed straight through as the
 * Notion API's query filter object.
 */
function queryNotionDatabase(dbId, token, filter) {
  const pages = [];
  let cursor = undefined;
  do {
    const payload = {};
    if (cursor) payload.start_cursor = cursor;
    if (filter) payload.filter = filter;
    const resp = UrlFetchApp.fetch('https://api.notion.com/v1/databases/' + dbId + '/query', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token, 'Notion-Version': '2022-06-28' },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
    const json = JSON.parse(resp.getContentText());
    if (json.error) throw new Error('Notion API Error: ' + json.error.message);
    if (json.results) pages.push(...json.results);
    cursor = json.has_more ? json.next_cursor : undefined;
  } while (cursor);
  return pages;
}

function writeSyncedNames(sheetName, names) {
  setupSheets();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  sheet.clearContents();
  sheet.appendRow(['Name', 'SyncedAt']);
  const now = new Date().toISOString();
  [...names].sort().forEach(name => sheet.appendRow([name, now]));
}

/**
 * Pulls active PM names from the Notion "GEM Team Member" database (Role
 * contains "PM" and Active = true) and writes them into the Owners tab, as
 * "PM - " + nickname -- same source and format GEM Capacity Board uses for
 * its PM dropdown. Run manually or on a daily time-driven trigger — this is
 * a cache, not a live call, so the Content Planner form stays fast and
 * works even if Notion is down.
 *
 * This used to read the "Owner for Grouping" formula off the Tasks
 * database instead. That was wrong on two counts: (1) a PM only ever
 * showed up once they had a task/project, so a brand-new PM with no work
 * assigned yet was invisible; (2) "Owner for Grouping" is format(Owner),
 * and Owner is a rollup that can hold more than one person per project —
 * format() joins them with a comma, so a project with two PM co-owners
 * produced one garbled combined name instead of two clean ones (and a PM
 * who never had a solo project could never get a standalone entry at all).
 * Reading GEM Team Member directly sidesteps both: every active PM shows
 * up regardless of whether they have any task/project yet.
 *
 * Requires Script Properties: NOTION_TOKEN, NOTION_TEAM_DATABASE_ID
 */
function syncOwnersFromNotion() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('NOTION_TOKEN');
  const dbId = props.getProperty('NOTION_TEAM_DATABASE_ID');
  if (!token || !dbId) throw new Error('Set NOTION_TOKEN and NOTION_TEAM_DATABASE_ID in Script Properties first.');

  const filter = {
    and: [
      { property: 'Role', multi_select: { contains: 'PM' } },
      { property: 'Active', checkbox: { equals: true } },
    ],
  };
  const names = new Set();
  queryNotionDatabase(dbId, token, filter).forEach(page => {
    const nickname = extractNotionText(page.properties['ชื่อเล่น']);
    if (nickname) names.add('PM - ' + nickname);
  });
  writeSyncedNames(SHEET_OWNERS, names);
}

/**
 * Pulls brand names from the Notion "Brand" database (Name property,
 * filtered to Active = Yes) into the Brands tab, same caching pattern as
 * syncOwnersFromNotion.
 *
 * Requires Script Property: NOTION_BRAND_DATABASE_ID (separate from
 * NOTION_DATABASE_ID since Brand lives in its own database). Reuses
 * NOTION_TOKEN — the same integration must be connected to this database
 * too (Brand database → ••• → Connections).
 */
function syncBrandsFromNotion() {
  try { retryLifecycleQueue_(); } catch (e) { Logger.log('Lifecycle queue retry failed: ' + e); }   // PH-10: daily 07:00 retry
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('NOTION_TOKEN');
  const dbId = props.getProperty('NOTION_BRAND_DATABASE_ID');
  if (!token || !dbId) throw new Error('Set NOTION_TOKEN and NOTION_BRAND_DATABASE_ID in Script Properties first.');

  const filter = { property: 'Active = Yes', checkbox: { equals: true } };
  const names = new Set();
  queryNotionDatabase(dbId, token, filter).forEach(page => {
    const prop = page.properties['Name'];
    if (!prop) return;
    const value = extractNotionText(prop);
    if (value) names.add(value);
  });
  writeSyncedNames(SHEET_BRANDS, names);
}

/**
 * Writes every active PM's email from the Notion "GEM Team Member" database
 * (Role contains "PM", Active = true) into the OwnerEmails tab, keyed by
 * "PM - " + nickname -- the same Owner format syncOwnersFromNotion writes
 * and GEM Capacity Board uses. syncCalendarEvent reads this to decide who to
 * add as a guest on a content item's calendar event.
 *
 * This used to go through a hand-written OWNER_TAG_TO_NICKNAME table
 * ('PM - ยู้' -> 'You'). That table drifted from the real nickname ('ยู้'),
 * so the lookup silently found nobody, the tab was wiped to just its
 * header on every run, and no PM got invited. Deriving the key from the
 * nickname itself means a new PM works as soon as they're marked PM +
 * Active, and deactivating someone stops their invites on the next sync.
 *
 * A PM can opt out of being a guest on their own events (e.g. because they
 * already subscribe to the shared calendar directly, and being both a
 * subscriber and a guest shows the same event twice) via the optional
 * Script Property GUEST_INVITE_EXCLUDE_OWNERS -- a comma-separated list of
 * Owner tags exactly as stored on content items, e.g. "PM - Dummy,PM - ยู้".
 * They still appear normally in the Owner/Reviewer dropdowns either way --
 * this only skips adding them as a calendar guest.
 *
 * Requires Script Property: NOTION_TEAM_DATABASE_ID. Reuses NOTION_TOKEN —
 * same integration must be connected to this database too.
 */
function syncOwnerEmailsFromNotion() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('NOTION_TOKEN');
  const dbId = props.getProperty('NOTION_TEAM_DATABASE_ID');
  if (!token || !dbId) throw new Error('Set NOTION_TOKEN and NOTION_TEAM_DATABASE_ID in Script Properties first.');
  const excludedOwners = (props.getProperty('GUEST_INVITE_EXCLUDE_OWNERS') || '')
    .split(',').map(s => s.trim()).filter(Boolean);

  const filter = {
    and: [
      { property: 'Role', multi_select: { contains: 'PM' } },
      { property: 'Active', checkbox: { equals: true } },
    ],
  };
  const rows = [];
  queryNotionDatabase(dbId, token, filter).forEach(page => {
    const nickname = extractNotionText(page.properties['ชื่อเล่น']);
    const email = extractNotionText(page.properties['Email']);
    const ownerTag = 'PM - ' + nickname;
    if (nickname && email && excludedOwners.indexOf(ownerTag) === -1) rows.push([ownerTag, email]);
  });
  writeOwnerEmails(rows);
}

function writeOwnerEmails(rows) {
  setupSheets();
  const sheet = getSpreadsheet().getSheetByName(SHEET_OWNER_EMAILS);
  sheet.clearContents();
  sheet.appendRow(['Owner', 'Email', 'SyncedAt']);
  const now = new Date().toISOString();
  rows.sort((a, b) => a[0].localeCompare(b[0])).forEach(([owner, email]) => sheet.appendRow([owner, email, now]));
}

/**
 * Older items may carry an Owner typed by hand (e.g. "PM-ยู้" with no
 * spaces, from the Tasks database's "Work By" tag) while OwnerEmails keys
 * are "PM - ยู้" — collapsing whitespace around the dash and trimming makes
 * the match survive that instead of silently failing.
 */
function normalizeOwnerTag(s) {
  return (s || '').trim().replace(/\s*-\s*/g, ' - ').replace(/\s+/g, ' ');
}

/** Reads the OwnerEmails tab into a plain {Owner: Email} object for syncCalendarEvent, keyed by normalized tag. */
function getOwnerEmailMap() {
  const sheet = getSpreadsheet().getSheetByName(SHEET_OWNER_EMAILS);
  if (!sheet) return {};
  const values = sheet.getDataRange().getValues();
  values.shift();
  const map = {};
  values.forEach(row => { if (row[0] && row[1]) map[normalizeOwnerTag(row[0])] = row[1]; });
  return map;
}

function extractNotionText(prop) {
  if (prop.type === 'email') return prop.email || '';
  if (prop.type === 'select') return prop.select && prop.select.name;
  if (prop.type === 'title') return (prop.title || []).map(t => t.plain_text).join('');
  if (prop.type === 'rich_text') return (prop.rich_text || []).map(t => t.plain_text).join('');
  if (prop.type === 'multi_select') return (prop.multi_select || []).map(s => s.name).join(', ');
  if (prop.type === 'formula') {
    // "Owner for Grouping" in the Tasks database is a formula field.
    // Its result can be string, number, boolean, or date depending on the formula.
    const f = prop.formula;
    if (!f) return '';
    if (f.type === 'string') return f.string || '';
    if (f.type === 'number') return f.number != null ? String(f.number) : '';
    if (f.type === 'boolean') return f.boolean ? 'true' : 'false';
    if (f.type === 'date') return (f.date && f.date.start) || '';
    return '';
  }
  return '';
}

// ---------- Shared Google Calendar sync ----------
/**
 * One shared calendar ("NinaAgent Hub - Content Planner") holding an event
 * per content item. PMs subscribe to this calendar once (Google Calendar →
 * Other calendars → Subscribe) rather than each item being pushed into
 * individual personal calendars — avoids needing everyone's email mapped
 * to a name, and one setup step covers the whole team.
 */
function getContentCalendar() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CALENDAR_ID');
  if (id) {
    try {
      const cal = CalendarApp.getCalendarById(id);
      if (cal) return cal;
    } catch (e) { /* fall through and recreate */ }
  }
  const cal = CalendarApp.createCalendar('NinaAgent Hub - Content Planner');
  cal.setDescription(
    'ปฏิทินรวมกำหนดการโพสต์คอนเทนต์ทุกแบรนด์ จากระบบ Content Planner (NinaAgent Hub)\n\n' +
    'แต่ละ event = คอนเทนต์ 1 ชิ้นที่ถูกกำหนดวันโพสต์ไว้ ระบบอัปเดตให้อัตโนมัติทุกครั้งที่มีการสร้าง/แก้ไข/ยกเลิกคอนเทนต์ในระบบ ไม่ต้องแก้ไข event ในปฏิทินนี้เอง\n\n' +
    'รายละเอียดแต่ละ event: สถานะ, ผู้รับผิดชอบ, ผู้ตรวจ, หมายเหตุ\n\n' +
    'หากต้องการแก้ไขข้อมูล หรือดูรายละเอียด Caption/สื่อ ให้เข้าที่ระบบ Content Planner โดยตรง'
  );
  props.setProperty('CALENDAR_ID', cal.getId());
  return cal;
}

/**
 * Run manually once if the calendar was already created before this
 * description text existed (setDescription only runs automatically on
 * first creation, not retroactively).
 */
function setCalendarDescription() {
  getContentCalendar().setDescription(
    'ปฏิทินรวมกำหนดการโพสต์คอนเทนต์ทุกแบรนด์ จากระบบ Content Planner (NinaAgent Hub)\n\n' +
    'แต่ละ event = คอนเทนต์ 1 ชิ้นที่ถูกกำหนดวันโพสต์ไว้ ระบบอัปเดตให้อัตโนมัติทุกครั้งที่มีการสร้าง/แก้ไข/ยกเลิกคอนเทนต์ในระบบ ไม่ต้องแก้ไข event ในปฏิทินนี้เอง\n\n' +
    'รายละเอียดแต่ละ event: สถานะ, ผู้รับผิดชอบ, ผู้ตรวจ, หมายเหตุ\n\n' +
    'หากต้องการแก้ไขข้อมูล หรือดูรายละเอียด Caption/สื่อ ให้เข้าที่ระบบ Content Planner โดยตรง'
  );
}

/**
 * Creates or updates the calendar event for a content item, and removes it
 * if the item is Cancelled. Never throws — a calendar hiccup shouldn't
 * block saving the content item itself, so failures are just logged.
 */
function syncCalendarEventSafely(sheet, rowIdx, item) {
  try {
    const colIdx = COLUMNS.indexOf('CalendarEventId') + 1;
    if (item.Status === 'Cancelled') {
      deleteCalendarEvent(item.CalendarEventId);
      sheet.getRange(rowIdx, colIdx).setValue('');
      return;
    }
    const eventId = syncCalendarEvent(item);
    if (eventId !== item.CalendarEventId) {
      sheet.getRange(rowIdx, colIdx).setValue(eventId);
    }
  } catch (e) {
    Logger.log('Calendar sync failed for ' + item.ID + ': ' + e);
  }
}

function syncCalendarEvent(item) {
  const cal = getContentCalendar();
  const start = new Date(item.ScheduledAt);
  if (isNaN(start)) return item.CalendarEventId || '';
  const end = new Date(start.getTime() + 30 * 60000);
  const title = `[${(item.Platforms || []).join(', ')}] ${item.Brand} - ${item.Title}`;
  const description = [
    'สถานะ: ' + item.Status,
    'ผู้รับผิดชอบ: ' + item.Owner,
    'ผู้ตรวจ: ' + item.Reviewer,
    item.Note ? 'หมายเหตุ: ' + item.Note : '',
  ].filter(Boolean).join('\n');
  const ownerEmailMap = getOwnerEmailMap();
  const targetGuestEmail = ownerEmailMap[normalizeOwnerTag(item.Owner)] || null;

  const color = brandEventColor(item.Brand);

  let event = null;
  if (item.CalendarEventId) {
    try { event = cal.getEventById(item.CalendarEventId); } catch (e) { event = null; }
  }
  if (event) {
    event.setTitle(title);
    event.setTime(start, end);
    event.setDescription(description);
    event.setColor(color);
    syncEventGuest(event, targetGuestEmail, ownerEmailMap);
    return event.getId();
  }
  const created = cal.createEvent(title, start, end, { description });
  created.setColor(color);
  syncEventGuest(created, targetGuestEmail, ownerEmailMap);
  return created.getId();
}

// Google Calendar only offers 11 fixed colors per event — hash the brand
// name to one of them so the same brand always lands on the same color and
// different brands (scheduled the same day) are visually distinct at a
// glance, without needing to maintain a manual brand->color mapping.
const BRAND_EVENT_COLORS = [
  CalendarApp.EventColor.PALE_BLUE, CalendarApp.EventColor.PALE_GREEN,
  CalendarApp.EventColor.MAUVE, CalendarApp.EventColor.PALE_RED,
  CalendarApp.EventColor.YELLOW, CalendarApp.EventColor.ORANGE,
  CalendarApp.EventColor.CYAN, CalendarApp.EventColor.GRAY,
  CalendarApp.EventColor.BLUE, CalendarApp.EventColor.GREEN,
  CalendarApp.EventColor.RED,
];
function brandEventColor(brand) {
  const str = brand || '';
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  return BRAND_EVENT_COLORS[hash % BRAND_EVENT_COLORS.length];
}

/**
 * Adds targetEmail as a guest if it isn't one already, and removes any
 * previously-added guest from ownerEmailMap that's no longer the current
 * Owner (e.g. the item got reassigned) — but never touches a guest that
 * isn't one of ours (someone could have manually added themselves).
 */
function syncEventGuest(event, targetEmail, ownerEmailMap) {
  const managedEmails = Object.keys(ownerEmailMap).map(k => ownerEmailMap[k]);
  let current;
  try { current = event.getGuestList().map(g => g.getEmail()); } catch (e) { current = []; }
  current.forEach(email => {
    if (managedEmails.indexOf(email) !== -1 && email !== targetEmail) {
      try { event.removeGuest(email); } catch (e) { /* ignore */ }
    }
  });
  if (targetEmail && current.indexOf(targetEmail) === -1) {
    try { event.addGuest(targetEmail); } catch (e) { Logger.log('addGuest failed: ' + e); }
  }
}

function deleteCalendarEvent(eventId) {
  if (!eventId) return;
  try {
    const cal = getContentCalendar();
    const event = cal.getEventById(eventId);
    if (event) event.deleteEvent();
  } catch (e) { /* already gone, ignore */ }
}

/**
 * One-time backfill: run manually after adding calendar sync to pick up
 * content items that were created/edited before this feature existed
 * (calendar sync only fires inside createContent/updateContent, so older
 * rows were never touched). Safe to re-run — skips rows that already have
 * a CalendarEventId and a working event.
 */
function backfillCalendarEvents() {
  const sheet = getContentSheet();
  const values = sheet.getDataRange().getValues();
  const header = values.shift();
  const idColIdx = header.indexOf('CalendarEventId');
  let created = 0, skipped = 0, failed = 0;

  values.forEach((row, i) => {
    if (!row[0]) return; // blank row
    const item = rowToItem(row);
    if (item.Status === 'Cancelled') { skipped++; return; }
    if (item.CalendarEventId) {
      try {
        const cal = getContentCalendar();
        if (cal.getEventById(item.CalendarEventId)) { skipped++; return; }
      } catch (e) { /* event missing, fall through and recreate */ }
    }
    try {
      const eventId = syncCalendarEvent(item);
      sheet.getRange(i + 2, idColIdx + 1).setValue(eventId);
      created++;
    } catch (e) {
      Logger.log('Backfill failed for ' + item.ID + ': ' + e);
      failed++;
    }
  });

  Logger.log(`Backfill done: ${created} created, ${skipped} already had events, ${failed} failed.`);
}

// ---------- Import content plan from a calendar image (Gemini Vision) ----------
/**
 * Reads a Canva-style content calendar image and returns a draft list of
 * content items extracted from it. Nothing is written to the Sheet here —
 * the frontend shows these as an editable review list first, and only
 * calls 'bulkCreate' once the user confirms.
 *
 * Requires Script Property: GEMINI_API_KEY (same key used by
 * Social_Media_Assistant_GAS's callGeminiUniversal, can be shared/reused).
 */
function extractCalendarImage(base64, mimeType) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) throw new Error('Set GEMINI_API_KEY in Script Properties first.');

  const currentYear = new Date().getFullYear();
  const prompt = 'อ่านรูปปฏิทินคอนเทนต์นี้อย่างละเอียด แล้วแยกรายการคอนเทนต์แต่ละอันออกมา ' +
    'ตอบกลับเป็น JSON array เท่านั้น ห้ามมีข้อความอื่นหรือ markdown ล้อมกรอบ ' +
    'รูปแบบแต่ละรายการ: {"title": "หัวข้อ/คำอธิบายสั้นๆ ของคอนเทนต์", ' +
    '"date": "YYYY-MM-DD", "platform": "Facebook|Instagram|TikTok|LINE|YouTube", ' +
    '"note": "รายละเอียดเพิ่มเติมถ้ามีในรูป เช่น แคมเปญหรือแบรนด์"}. ' +
    'ถ้าวันที่ในรูปไม่ระบุปี ให้ใช้ปี ' + currentYear + '. ' +
    'ถ้าไม่ระบุแพลตฟอร์มชัดเจน ให้เดาจากไอคอน/สีที่ใกล้เคียงที่สุด หรือใส่ "Facebook" เป็นค่าเริ่มต้น.';

  const payload = {
    contents: [{
      role: 'user',
      parts: [
        { text: prompt },
        { inline_data: { mime_type: mimeType, data: base64 } },
      ],
    }],
  };

  const resp = UrlFetchApp.fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + apiKey,
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    }
  );
  const json = JSON.parse(resp.getContentText());
  if (json.error) throw new Error('Gemini API Error: ' + json.error.message);

  let text = json.candidates[0].content.parts[0].text;
  text = text.replace(/```json/g, '').replace(/```/g, '').trim();
  const items = JSON.parse(text);
  if (!Array.isArray(items)) throw new Error('Gemini did not return a JSON array');
  return items;
}

// ---------- Reminders (LINE push via time-driven triggers) ----------
// Statuses that never get reminded about at all — Posted/Cancelled are done,
// Scheduled means it's already queued elsewhere (e.g. Meta Business Suite),
// so no nag is needed for it.
const REMINDER_SKIP_STATUSES = ['Posted', 'Cancelled', 'Scheduled'];

/**
 * Run once a day at 8:15 (Asia/Bangkok) by a time-driven trigger (see
 * setupReminderTrigger()). Every morning re-scans three date buckets fresh —
 * due in 2 days, due tomorrow, due today — so nothing depends on when an
 * item was created or last edited; a reschedule just lands it in whichever
 * bucket matches on the next run. Each bucket becomes one LINE Flex
 * "carousel" message bundling every item in it, instead of one push per
 * item. Sent_Prep2d / Sent_Prep1d / Sent_DayOf mark a row as done per
 * bucket so it's never included twice.
 */
function sendDailyReminders() {
  const sheet = getContentSheet();
  const values = sheet.getDataRange().getValues();
  const header = values.shift();
  const col = name => header.indexOf(name);
  const tz = 'Asia/Bangkok';
  const todayStr = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const tomorrowStr = Utilities.formatDate(new Date(Date.now() + 1 * 86400000), tz, 'yyyy-MM-dd');
  const in2DaysStr = Utilities.formatDate(new Date(Date.now() + 2 * 86400000), tz, 'yyyy-MM-dd');

  const prep2dItems = [];
  const prep1dItems = [];
  const dayOfItems = [];

  values.forEach((row, i) => {
    const rowIdx = i + 2;
    const status = row[col('Status')];
    if (REMINDER_SKIP_STATUSES.indexOf(status) !== -1) return;
    const scheduledAt = new Date(row[col('ScheduledAt')]);
    if (isNaN(scheduledAt)) return;
    const dateStr = Utilities.formatDate(scheduledAt, tz, 'yyyy-MM-dd');
    const info = {
      id: row[col('ID')],
      title: row[col('Title')],
      brand: row[col('Brand')],
      platforms: row[col('Platforms')],
      owner: row[col('Owner')],
      scheduledAtText: formatTH(scheduledAt),
      media: row[col('MediaUrl')],
    };

    const notReady = status !== 'Ready' && status !== 'Approved';
    if (dateStr === in2DaysStr && notReady && !row[col('Sent_Prep2d')]) {
      prep2dItems.push(info);
      sheet.getRange(rowIdx, col('Sent_Prep2d') + 1).setValue(new Date().toISOString());
    }
    if (dateStr === tomorrowStr && notReady && !row[col('Sent_Prep1d')]) {
      prep1dItems.push(info);
      sheet.getRange(rowIdx, col('Sent_Prep1d') + 1).setValue(new Date().toISOString());
    }
    if (dateStr === todayStr && !row[col('Sent_DayOf')]) {
      dayOfItems.push(info);
      sheet.getRange(rowIdx, col('Sent_DayOf') + 1).setValue(new Date().toISOString());
    }
  });

  if (prep2dItems.length) sendFlexReminder(prep2dItems, 'prep2d');
  if (prep1dItems.length) sendFlexReminder(prep1dItems, 'prep1d');
  if (dayOfItems.length) sendFlexReminder(dayOfItems, 'dayOf');
}

/**
 * Run every 15 minutes by a time-driven trigger (see setupReminderTrigger()).
 * Only handles the overdue safety-net message now — the 2-day-before and
 * day-of reminders are handled by the once-a-day sendDailyReminders() above.
 */
function checkReminders() {
  const sheet = getContentSheet();
  const values = sheet.getDataRange().getValues();
  const header = values.shift();
  const col = name => header.indexOf(name);
  const now = new Date();

  values.forEach((row, i) => {
    const rowIdx = i + 2;
    const status = row[col('Status')];
    if (REMINDER_SKIP_STATUSES.indexOf(status) !== -1) return;
    const scheduledAt = new Date(row[col('ScheduledAt')]);
    if (isNaN(scheduledAt)) return;
    const hoursUntil = (scheduledAt - now) / 3600000;
    if (hoursUntil >= 0) return;

    const lastSentStr = row[col('Sent_OverdueAt')];
    const lastSent = lastSentStr ? new Date(lastSentStr) : null;
    const dueForResend = !lastSent || (now - lastSent) / 3600000 >= 2;
    if (!dueForResend) return;

    const title = row[col('Title')];
    const brand = row[col('Brand')];
    const owner = row[col('Owner')];
    sendLineMessage(`🚨 เลยกำหนดโพสแล้วนะคะ: "${title}" (${brand}) กำหนดเดิม ${formatTH(scheduledAt)} — รับผิดชอบ: ${owner}`);
    sheet.getRange(rowIdx, col('Sent_OverdueAt') + 1).setValue(now.toISOString());
  });
}

function formatTH(date) {
  return Utilities.formatDate(date, 'Asia/Bangkok', 'dd MMM HH:mm');
}

const PLATFORM_SHORT_LABEL = { Facebook: 'Fb', Instagram: 'Ig', TikTok: 'TikTok', LINE: 'LINE', YouTube: 'YouTube' };
function shortPlatforms(platformsCsv) {
  return (platformsCsv || '').split(',').filter(Boolean)
    .map(p => PLATFORM_SHORT_LABEL[p.trim()] || p.trim()).join(', ');
}

const REMINDER_KIND = {
  prep2d: { headerColor: '#f59e0b', headerText: '📋 อีก 2 วันจะถึงกำหนดโพส', closingText: 'รีบเตรียมให้ทันด้วยนะคะ 🙏', altText: n => `อีก 2 วัน มีกำหนดโพส ${n} งานที่ยังไม่พร้อมนะคะ` },
  prep1d: { headerColor: '#ea580c', headerText: '⚠️ พรุ่งนี้ถึงกำหนดโพสแล้ว', closingText: 'เหลือเวลาไม่มากแล้ว รีบเช็คให้พร้อมด้วยนะคะ', altText: n => `พรุ่งนี้มีกำหนดโพส ${n} งานที่ยังไม่พร้อมนะคะ` },
  dayOf: { headerColor: '#4f46e5', headerText: '📅 วันนี้มีกำหนดโพส', closingText: 'ถึงกำหนดโพสวันนี้แล้วค่ะ', altText: n => `วันนี้มีกำหนดโพส ${n} งานนะคะ` },
};

// Buttons rendered in each card's footer — tapping one fires a LINE postback
// event (handled by the "GEM Content Planner - LINE Status Buttons" Make.com
// scenario), which calls this backend's doPost({action:'updateStatus'}).
// prep2d/prep1d only chase readiness; dayOf chases the actual posting action,
// with "ตั้งเวลาไว้แล้ว" covering items already queued in another tool (its
// Scheduled status is in REMINDER_SKIP_STATUSES, so it silences all further
// reminders for that item on its own — no extra code needed here).
const REMINDER_KIND_ACTIONS = {
  prep2d: [{ label: '✅ พร้อมแล้ว', status: 'Ready', color: '#f59e0b' }],
  prep1d: [{ label: '✅ พร้อมแล้ว', status: 'Ready', color: '#ea580c' }],
  dayOf: [
    { label: '✅ โพสแล้ว', status: 'Posted', color: '#4f46e5' },
    { label: '📅 ตั้งเวลาโพสไว้แล้ว', status: 'Scheduled', style: 'secondary' },
  ],
};

/** Sends one LINE Flex "carousel" message — one bubble card per item — for a batch of items due the same day. */
function sendFlexReminder(items, kind) {
  const meta = REMINDER_KIND[kind];
  const bubbles = items.map(info => {
    const bubble = {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: meta.headerColor, paddingAll: '12px',
        contents: [{ type: 'text', text: meta.headerText, color: '#ffffff', weight: 'bold', size: 'sm', wrap: true }],
      },
      body: {
        type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px',
        contents: [
          { type: 'text', text: '📅 กำหนดโพส: ' + info.scheduledAtText, size: 'sm', weight: 'bold', color: '#1f2937', wrap: true },
          { type: 'text', text: info.title, weight: 'bold', size: 'md', wrap: true },
          { type: 'text', text: info.brand, size: 'sm', color: '#888888' },
          { type: 'box', layout: 'baseline', spacing: 'sm', contents: [
            { type: 'text', text: 'Channel:', size: 'xs', color: '#aaaaaa', flex: 2 },
            { type: 'text', text: shortPlatforms(info.platforms), size: 'xs', color: '#333333', flex: 5, wrap: true },
          ]},
          { type: 'box', layout: 'baseline', spacing: 'sm', contents: [
            { type: 'text', text: 'รับผิดชอบ:', size: 'xs', color: '#aaaaaa', flex: 2 },
            { type: 'text', text: info.owner || '-', size: 'xs', color: '#333333', flex: 5, wrap: true },
          ]},
          { type: 'text', text: meta.closingText, size: 'xs', color: meta.headerColor, wrap: true, margin: 'md' },
        ],
      },
    };
    const footerButtons = REMINDER_KIND_ACTIONS[kind].map(a => ({
      type: 'button', style: a.style || 'primary', height: 'sm', color: a.color,
      action: {
        type: 'postback', label: a.label, displayText: `${a.label}: ${info.title}`,
        data: JSON.stringify({ action: 'updateStatus', id: info.id, status: a.status }),
      },
    }));
    // Only add the "open link" button if there's an actual http(s) link —
    // LINE rejects uri actions with other schemes, and a button that opens
    // nothing is worse than no button.
    if (info.media && /^https?:\/\//i.test(info.media)) {
      footerButtons.push({
        type: 'button', style: 'link', height: 'sm',
        action: { type: 'uri', label: '🔗 เปิดดูงานนี้', uri: info.media },
      });
    }
    if (footerButtons.length) {
      bubble.footer = { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '12px', contents: footerButtons };
    }
    return bubble;
  });

  sendLineFlexMessage(meta.altText(items.length), { type: 'carousel', contents: bubbles });
}

// LINE_TARGET_ID can hold one ID (a group/room/user) or several separated
// by commas — each gets its own push. Useful before a shared group chat
// exists: e.g. "userIdA,userIdB" pushes individually to two people.
function getLineTargetIds() {
  const raw = PropertiesService.getScriptProperties().getProperty('LINE_TARGET_ID');
  return (raw || '').split(',').map(s => s.trim()).filter(Boolean);
}

function pushLineMessage(token, targetId, message) {
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: targetId, messages: [message] }),
    muteHttpExceptions: true,
  });
}

function sendLineMessage(text) {
  const token = PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_TOKEN');
  const targets = getLineTargetIds();
  if (!token || !targets.length) {
    Logger.log('LINE not configured, would have sent: ' + text);
    return;
  }
  targets.forEach(targetId => pushLineMessage(token, targetId, { type: 'text', text }));
}

function sendLineFlexMessage(altText, contents) {
  const token = PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_TOKEN');
  const targets = getLineTargetIds();
  if (!token || !targets.length) {
    Logger.log('LINE not configured, would have sent flex: ' + altText);
    return;
  }
  targets.forEach(targetId => pushLineMessage(token, targetId, { type: 'flex', altText, contents }));
}

// ---------- One-time setup helpers ----------
function setupReminderTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'checkReminders' || t.getHandlerFunction() === 'sendDailyReminders') {
      ScriptApp.deleteTrigger(t);
    }
  });
  // checkReminders (the 🚨 overdue-every-2h nag) is intentionally NOT installed —
  // there's no LINE button for a PM to mark something posted, so a repeating
  // "overdue" ping nobody can dismiss just becomes noise. Re-add it with:
  //   ScriptApp.newTrigger('checkReminders').timeBased().everyMinutes(15).create();
  // if that changes later.
  ScriptApp.newTrigger('sendDailyReminders').timeBased().atHour(8).nearMinute(15).everyDays(1).inTimezone('Asia/Bangkok').create();
}

/**
 * Installs a once-daily trigger for each Notion sync (Owners, Brands,
 * OwnerEmails) so the cached names/emails stay current automatically —
 * run this once instead of adding the three triggers by hand through the
 * Triggers UI. Safe to re-run any time (removes and reinstalls its own
 * triggers first, same pattern as setupReminderTrigger).
 */
function setupNotionSyncTriggers() {
  const handlers = ['syncOwnersFromNotion', 'syncBrandsFromNotion', 'syncOwnerEmailsFromNotion'];
  ScriptApp.getProjectTriggers().forEach(t => {
    if (handlers.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  handlers.forEach(fn => {
    ScriptApp.newTrigger(fn).timeBased().atHour(7).nearMinute(0).everyDays(1).inTimezone('Asia/Bangkok').create();
  });
}
