// ============================================================
// Router — shared entry points for every page served by this project
// ============================================================
// This file exists ONLY so that doGet/doPost and the PM Task Status
// Board backend can never be silently lost again. They used to live in
// Code.js, and more than once a full-file paste of Code.js (e.g. from an
// older local backup, made while only meaning to change Capacity Board
// logic) quietly wiped out the 'status-board' route along with
// getTasksForStatusBoard_()/bulkUpdateStatus_() -- with no error, just a
// page that silently fell back to showing GEM Capacity Board instead.
//
// RULES for whoever edits this project next:
//  1. Never paste a full replacement of Code.js from an old copy/backup.
//     Only edit the specific function(s) that actually changed.
//  2. Never add a doGet or doPost to Code.js (or any other file). There
//     must be exactly one of each in the whole project, and they live
//     here. Apps Script does not error on a duplicate -- it just makes
//     whichever one wins silently, which is exactly this bug again.
//  3. Adding a new page/route? Add it here in doGet(), not in Code.js.
//  4. Every function without a trailing "_" can be called by anyone with
//     the URL. Page-callable functions live in Auth.js and check the
//     login first; everything else must end with "_" (S-0).
// ============================================================

function doGet(e) {
  const action = e && e.parameter && e.parameter.action;

  // The old JSON reads (getAll, getTasks, getCapacity, getBrands) were open
  // to anyone with the URL. They are closed (S-0): a GET cannot carry the
  // login safely. Use the page, or doPost with a Task Hub session.
  if (['getAll', 'getTasks', 'getCapacity', 'getBrands'].indexOf(action) !== -1) {
    return jsonResponse_({ ok: false, error: 'AUTH_REQUIRED' });
  }
  if (action === 'manual')      return HtmlService.createHtmlOutputFromFile('manual').setTitle('คู่มือการใช้งาน GEM Graphic Capacity Board').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  if (action === 'status-board') return HtmlService.createHtmlOutput(withAuthClient_(HtmlService.createHtmlOutputFromFile('PMTaskStatusBoard').getContent())).setTitle('PM Task Status Board').addMetaTag('viewport', 'width=device-width, initial-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

  return HtmlService.createHtmlOutput(withAuthClient_(getHtml_()))
    .setTitle('GEM Graphic Capacity Board')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Both pages carry <!--CB_AUTH--> where the shared login script goes
// (AuthClient.html: gets the Task Hub session from NinaAgent Hub).
function withAuthClient_(html) {
  const client = HtmlService.createHtmlOutputFromFile('AuthClient').getContent();
  if (html.indexOf('<!--CB_AUTH-->') !== -1) return html.replace('<!--CB_AUTH-->', () => client);
  // Pages read through HtmlService can come back without their HTML comments
  // (the marker is a comment). The login script belongs right after <body>,
  // which is exactly where the marker sits in both pages.
  const body = /<body[^>]*>/i.exec(html);
  if (!body) throw new Error('page has no <!--CB_AUTH--> marker and no <body>');
  const at = body.index + body[0].length;
  return html.slice(0, at) + '\n' + client + '\n' + html.slice(at);
}

// Every action needs a Task Hub session (or the edge-production key for
// createTask) — see Auth.js.
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (x) { return jsonResponse_({ ok: false, error: 'invalid JSON' }); }
  return jsonResponse_(cbHandlePost_(body));
}

function jsonResponse_(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- PM TASK STATUS BOARD ----------

function getTasksForStatusBoard_() {
  const props = PropertiesService.getScriptProperties();
  const key   = props.getProperty('NOTION_API_KEY');
  const dbId  = '2e69dccd181d81df8919fbacf921c7d5';

  const filter = {
    property: 'Status',
    status: { does_not_equal: 'Done' }
  };

  let allResults = [];
  let cursor = null;
  let failed = false;
  do {
    const payload = {
      filter: filter,
      sorts: [{ property: 'Due Date', direction: 'ascending' }],
      page_size: 100
    };
    if (cursor) payload.start_cursor = cursor;
    const res = notionFetch_(`databases/${dbId}/query`, 'POST', payload, key);
    if (!res || !res.results) { failed = true; break; }
    allResults = allResults.concat(res.results);
    cursor = res.has_more ? res.next_cursor : null;
  } while (cursor);

  if (failed) return { ok: false, tasks: [] };

  const tasks = allResults.map(p => {
    const props = p.properties;
    const ownerRollup = props['Owner']?.rollup?.array?.[0]?.multi_select || [];
    const brandRollup = props['Brand Name']?.rollup?.array?.[0];
    return {
      id:        p.id,
      url:       p.url,
      name:      props['Name']?.title?.[0]?.plain_text || '(ไม่มีชื่อ)',
      status:    props['Status']?.status?.name || '',
      dueDate:   props['Due Date']?.date?.start || '',
      priority:  props['Priority']?.select?.name || '',
      workBy:    (props['Work By']?.multi_select || []).map(x => x.name).join(', '),
      owner:     ownerRollup.map(x => x.name).join(', '),
      brand:     brandRollup?.formula?.string || brandRollup?.rich_text?.[0]?.plain_text || '',
      jobNumber: props['Job Number']?.formula?.string || '',
    };
  });

  return { ok: true, tasks };
}

// QW-8: PATCH in batches of 3 at once (UrlFetchApp.fetchAll), at most one
// batch per second (Notion allows ~3 requests/second). A 429 or 5xx is
// tried again once after a pause (Retry-After if Notion sends it): setting a
// Status twice is harmless. The answer is the same shape as before.
var CB_BULK_BATCH = 3;
var CB_BULK_MIN_BATCH_MS = 1000;

function bulkUpdateStatus_(pageIds, newStatus) {
  const key = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
  const result = { ok: true, updated: 0, failed: [] };
  const ids = pageIds || [];
  const payload = JSON.stringify({ properties: { 'Status': { status: { name: newStatus } } } });
  const req = function (pageId) {
    return { url: 'https://api.notion.com/v1/pages/' + String(pageId).replace(/-/g, ''), method: 'patch',
      headers: { 'Authorization': 'Bearer ' + key, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
      payload: payload, muteHttpExceptions: true };
  };
  const parse = function (res) { try { return JSON.parse(res.getContentText()); } catch (e) { return null; } };
  const retryable = function (res) { const c = res.getResponseCode(); return c === 429 || c >= 500; };

  for (let i = 0; i < ids.length; i += CB_BULK_BATCH) {
    const started = Date.now();
    const batch = ids.slice(i, i + CB_BULK_BATCH);
    let responses = UrlFetchApp.fetchAll(batch.map(req));
    const again = [];
    responses.forEach(function (res, j) { if (retryable(res)) again.push(j); });
    if (again.length) {
      let wait = 1000;
      again.forEach(function (j) {
        const h = responses[j].getHeaders() || {};
        const ra = parseFloat(h['Retry-After'] || h['retry-after']);
        if (ra > 0) wait = Math.max(wait, Math.min(ra * 1000, 10000));
      });
      Utilities.sleep(wait);
      const second = UrlFetchApp.fetchAll(again.map(function (j) { return req(batch[j]); }));
      again.forEach(function (j, k) { responses[j] = second[k]; });
    }
    responses.forEach(function (res, j) {
      const body = parse(res);
      if (res.getResponseCode() >= 400 || !body || body.object === 'error') {
        result.failed.push({ pageId: batch[j], error: (body && body.message) || ('HTTP ' + res.getResponseCode()) });
      } else {
        result.updated++;
      }
    });
    const left = CB_BULK_MIN_BATCH_MS - (Date.now() - started);
    if (i + CB_BULK_BATCH < ids.length && left > 0) Utilities.sleep(left);
  }

  if (result.failed.length) result.ok = false;
  return result;
}
