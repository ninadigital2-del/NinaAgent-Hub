// ============================================================
// NotionRepo — the ONLY code that talks to Notion.
// Reads retry on 429/5xx. Writes never blind-retry: an ambiguous result
// (timeout / 5xx after send) is returned as {ambiguous:true} so the
// caller can look the write up before trying again (ADR-011).
// ============================================================

var P = {
  SUBJECT: 'Subject', TASK_ID: 'Task ID', STATUS: 'Status', OWNER: 'Owner', CREATED_BY: 'Created By',
  ASSIGNED_BY: 'Assigned By', CREATED_AT: 'Created At', TASK_TYPE: 'Task Type', COMPANY: 'Company',
  BRAND: 'Brand', CONTEXT: 'Context', NEXT_ACTION: 'Next Action', PRIORITY: 'Priority', DUE: 'Due Date',
  FOLLOW_UP: 'Follow-up Date', WAITING_FOR: 'Waiting For', SOURCE: 'Source', SOURCE_REF: 'Source Ref',
  ASSIGNED_AT: 'Assigned At', ACK_AT: 'Acknowledged At', LAST_PROGRESS: 'Last Progress Update',
  PROJECT: 'Related Project', TASKS: 'Related Tasks', COMPLETION: 'Completion Note',
  REQUEST_ID: 'Request ID', LAST_HUB_WRITE: 'Last Hub Write', CLOSED_AT: 'Closed At',
  CLIENT_VISIBLE: 'Client Visible', WAITING_ON_CLIENT: 'Waiting On Client'
};

var NotionRepo = (function () {
  var BASE = 'https://api.notion.com/v1/';
  var VERSION = '2022-06-28';

  function request(path, method, body) {
    var params = {
      method: method || 'get',
      headers: { Authorization: 'Bearer ' + Config.prop('NOTION_API_KEY'), 'Notion-Version': VERSION },
      contentType: 'application/json',
      muteHttpExceptions: true
    };
    if (body) params.payload = JSON.stringify(body);
    var res;
    try {
      res = UrlFetchApp.fetch(BASE + path, params);
    } catch (e) {
      return { ok: false, status: 0, ambiguous: true, error: String(e && e.message) };
    }
    var status = res.getResponseCode();
    var json = null;
    try { json = JSON.parse(res.getContentText()); } catch (e) { json = null; }
    return { ok: status >= 200 && status < 300, status: status, json: json,
      ambiguous: status >= 500, retryable: status === 429 || status >= 500 };
  }

  // Reads: retry 429/5xx/network up to 3 times (1s, 2s, 4s).
  function read(path, method, body) {
    var res;
    for (var i = 0; i < 4; i++) {
      res = request(path, method, body);
      if (res.ok || !(res.retryable || res.status === 0)) return res;
      if (i < 3) Utilities.sleep(1000 * Math.pow(2, i));
    }
    return res;
  }

  function queryAll(dbId, query) {
    var out = [];
    var cursor = null;
    for (var guard = 0; guard < 50; guard++) {
      var body = Object.assign({ page_size: 100 }, query || {});
      if (cursor) body.start_cursor = cursor;
      var res = read('databases/' + dbId + '/query', 'post', body);
      if (!res.ok) throw apiError('UPSTREAM', 'โหลดข้อมูลจาก Notion ไม่สำเร็จ', true);
      out = out.concat(res.json.results || []);
      if (!res.json.has_more) break;
      cursor = res.json.next_cursor;
    }
    return out;
  }

  // ---------- mapping ----------

  function plain(arr) { return (arr || []).map(function (x) { return x.plain_text || (x.text && x.text.content) || ''; }).join(''); }
  function rel1(p) { var r = p && p.relation; return r && r.length ? r[0].id : null; }
  function relAll(p) { return ((p && p.relation) || []).map(function (r) { return r.id; }); }
  function dateStart(p) { return (p && p.date && p.date.start) || null; }
  function sel(p) { return (p && p.select && p.select.name) || null; }

  function toTask(page) {
    var pr = page.properties || {};
    var uid = pr[P.TASK_ID] && pr[P.TASK_ID].unique_id;
    var botId = Config.prop('NOTION_BOT_ID');
    return {
      pageId: page.id,
      url: page.url || '',
      taskId: uid ? (uid.prefix ? uid.prefix + '-' : '') + uid.number : '',
      taskNumber: uid ? uid.number : null,
      subject: plain(pr[P.SUBJECT] && pr[P.SUBJECT].title),
      status: (pr[P.STATUS] && pr[P.STATUS].status && pr[P.STATUS].status.name) || STATUS.INBOX,
      ownerId: rel1(pr[P.OWNER]),
      ownerCount: relAll(pr[P.OWNER]).length,
      createdById: rel1(pr[P.CREATED_BY]),
      assignedById: rel1(pr[P.ASSIGNED_BY]),
      createdAt: (pr[P.CREATED_AT] && pr[P.CREATED_AT].created_time) || page.created_time || null,
      taskType: sel(pr[P.TASK_TYPE]),
      companyId: rel1(pr[P.COMPANY]),
      brandId: rel1(pr[P.BRAND]),
      context: plain(pr[P.CONTEXT] && pr[P.CONTEXT].rich_text),
      nextAction: plain(pr[P.NEXT_ACTION] && pr[P.NEXT_ACTION].rich_text),
      priority: sel(pr[P.PRIORITY]) || 'Normal',
      dueDate: dateStart(pr[P.DUE]),
      followUpDate: dateStart(pr[P.FOLLOW_UP]),
      waitingFor: plain(pr[P.WAITING_FOR] && pr[P.WAITING_FOR].rich_text),
      source: sel(pr[P.SOURCE]),
      sourceRef: (pr[P.SOURCE_REF] && pr[P.SOURCE_REF].url) || '',
      assignedAt: dateStart(pr[P.ASSIGNED_AT]),
      acknowledgedAt: dateStart(pr[P.ACK_AT]),
      lastProgressAt: dateStart(pr[P.LAST_PROGRESS]),
      projectId: rel1(pr[P.PROJECT]),
      relatedTaskIds: relAll(pr[P.TASKS]),
      completionNote: plain(pr[P.COMPLETION] && pr[P.COMPLETION].rich_text),
      requestId: plain(pr[P.REQUEST_ID] && pr[P.REQUEST_ID].rich_text),
      lastHubWrite: dateStart(pr[P.LAST_HUB_WRITE]),
      closedAt: dateStart(pr[P.CLOSED_AT]),
      clientVisible: !!(pr[P.CLIENT_VISIBLE] && pr[P.CLIENT_VISIBLE].checkbox),
      waitingOnClient: !!(pr[P.WAITING_ON_CLIENT] && pr[P.WAITING_ON_CLIENT].checkbox),
      lastEditedTime: page.last_edited_time || null,
      lastEditedByBot: !!(page.last_edited_by && (page.last_edited_by.id === botId)),
      lastEditedById: (page.last_edited_by && page.last_edited_by.id) || '',
      version: page.last_edited_time || ''
    };
  }

  // ---------- write-format builders ----------

  function rt(s) { return { rich_text: s ? [{ type: 'text', text: { content: String(s).slice(0, 2000) } }] : [] }; }
  var W = {
    title: function (s) { return { title: [{ type: 'text', text: { content: String(s).slice(0, 2000) } }] }; },
    text: rt,
    status: function (s) { return { status: { name: s } }; },
    select: function (s) { return { select: s ? { name: s } : null }; },
    rel: function (id) { return { relation: id ? [{ id: id }] : [] }; },
    rels: function (ids) { return { relation: (ids || []).map(function (id) { return { id: id }; }) }; },
    date: function (s) { return { date: s ? { start: s } : null }; },
    url: function (s) { return { url: s || null }; },
    check: function (b) { return { checkbox: !!b }; }
  };

  // ---------- task operations ----------

  function dbId() { return Config.prop('TASK_HUB_DB_ID'); }

  function getTaskByPageId(pageId) {
    var res = read('pages/' + pageId, 'get');
    if (res.status === 404) return null;
    if (!res.ok) throw apiError('UPSTREAM', 'โหลดงานจาก Notion ไม่สำเร็จ', true);
    if (String(res.json.parent && res.json.parent.database_id || '').replace(/-/g, '') !== dbId().replace(/-/g, '')) return null;
    if (res.json.archived || res.json.in_trash) return null;
    return toTask(res.json);
  }

  // Accepts 'HUB-12', 'HUBSTG-12', '12' or a Notion page id.
  function getTask(ref) {
    var s = String(ref || '').trim();
    var m = /^(?:[A-Za-z][A-Za-z0-9]*-)?(\d+)$/.exec(s);
    if (m) {
      var pages = queryAll(dbId(), { filter: { property: P.TASK_ID, unique_id: { equals: parseInt(m[1], 10) } } });
      return pages.length ? toTask(pages[0]) : null;
    }
    if (/^[0-9a-f-]{32,36}$/i.test(s)) return getTaskByPageId(s);
    return null;
  }

  function findByRequestId(requestId) {
    return queryAll(dbId(), { filter: { property: P.REQUEST_ID, rich_text: { equals: requestId } } }).map(toTask);
  }

  // Open tasks + anything edited in the last 7 days (recently closed).
  function queryWorkingSet() {
    return queryAll(dbId(), { filter: { or: [
      { and: [{ property: P.STATUS, status: { does_not_equal: STATUS.DONE } }, { property: P.STATUS, status: { does_not_equal: STATUS.CANCELLED } }] },
      { timestamp: 'last_edited_time', last_edited_time: { past_week: {} } }
    ] } }).map(toTask);
  }

  // Done/Cancelled tasks closed on/after sinceDate ('YYYY-MM-DD'); tasks
  // closed before Closed At existed are caught by last_edited_time.
  function queryClosedSince(sinceDate, editedSinceIso) {
    return queryAll(dbId(), { filter: { and: [
      { or: [{ property: P.STATUS, status: { equals: STATUS.DONE } }, { property: P.STATUS, status: { equals: STATUS.CANCELLED } }] },
      { or: [{ property: P.CLOSED_AT, date: { on_or_after: sinceDate } },
        { timestamp: 'last_edited_time', last_edited_time: { on_or_after: editedSinceIso } }] }
    ] } }).map(toTask);
  }

  function searchBySubject(q) {
    return queryAll(dbId(), { filter: { property: P.SUBJECT, title: { contains: String(q).slice(0, 100) } } }).map(toTask);
  }

  function progressBlock(line) {
    return { object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: String(line).slice(0, 2000) } }] } };
  }

  // Returns {ok, task?, ambiguous?, status?}
  function createTask(props, firstLine) {
    var res = request('pages', 'post', { parent: { database_id: dbId() }, properties: props,
      children: firstLine ? [progressBlock(firstLine)] : [] });
    return res.ok ? { ok: true, task: toTask(res.json) } : { ok: false, ambiguous: !!res.ambiguous || res.status === 0, status: res.status, retryable: res.retryable };
  }

  function updateTask(pageId, props) {
    var res = request('pages/' + pageId, 'patch', { properties: props });
    return res.ok ? { ok: true, task: toTask(res.json) } : { ok: false, ambiguous: !!res.ambiguous || res.status === 0, status: res.status, retryable: res.retryable };
  }

  function appendProgress(pageId, line) {
    return request('blocks/' + pageId + '/children', 'patch', { children: [progressBlock(line)] }).ok;
  }

  function getPageRaw(pageId) { return read('pages/' + pageId, 'get'); }

  return { request: request, read: read, queryAll: queryAll, toTask: toTask, W: W,
    getTask: getTask, getTaskByPageId: getTaskByPageId, findByRequestId: findByRequestId,
    queryWorkingSet: queryWorkingSet, queryClosedSince: queryClosedSince, searchBySubject: searchBySubject,
    createTask: createTask, updateTask: updateTask, appendProgress: appendProgress, getPageRaw: getPageRaw };
})();
