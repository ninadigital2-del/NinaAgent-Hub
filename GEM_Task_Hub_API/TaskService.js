// ============================================================
// TaskService — every Task Hub action. Reads filter by the caller's
// permissions AFTER loading shared raw data (ADR-012). Writes go through
// runWrite(): lock -> idempotency ledger -> authorize -> validate ->
// Notion -> ledger outcome -> redacted logs (ADR-011).
// ============================================================

var PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];
var TASK_TYPES = ['Client Commitment', 'Follow-up', 'Coordination', 'Internal Management', 'Decision Required', 'Business Opportunity', 'Other'];
var ATTENTION_FLAGS = ['overdue', 'followUpDue', 'stale', 'unassigned', 'staleInbox', 'acknowledgementPending', 'unacknowledged',
  'missingNextAction', 'missingFollowUp', 'invalidClosure', 'editedOutsideHub', 'possibleDuplicate', 'ownerInactive',
  'clientLate', 'clientEscalate', 'clientStalled'];
// Fields safe to copy into the Activity log (no free text).
var SAFE_LOG_FIELDS = ['status', 'ownerId', 'assignedById', 'dueDate', 'followUpDate', 'priority', 'taskType',
  'brandId', 'companyId', 'projectId', 'acknowledgedAt', 'clientVisible', 'waitingOnClient'];
// Same lists and filters as the Capacity Board create-task form.
var SERVICE_TYPE_BRAND_MANAGEMENT_ID = '2f09dccd-181d-8059-b2a6-cfa7b4a18b1e';
var LOOKUP_DBS = {
  brands: { prop: 'BRANDS_DB_ID', fallback: '2eb9dccd181d808fb888cdf883503df6', title: 'Name',
    filter: { property: 'Active = Yes', checkbox: { equals: true } } },
  companies: { prop: 'COMPANIES_DB_ID', fallback: '2e69dccd181d813d9513f95aefbe5e04', title: 'Name', filter: null },
  projects: { prop: 'PROJECTS_DB_ID', fallback: '2e69dccd181d81fabee1e65a00e86e72', title: 'Project Name',
    filter: { and: [
      { property: 'Status', status: { does_not_equal: 'Done' } },
      { property: 'Status', status: { does_not_equal: 'Archived' } },
      { property: 'Service Type', relation: { does_not_contain: SERVICE_TYPE_BRAND_MANAGEMENT_ID } }
    ] } }
};

var NEED_BRAND = 'ต้องเลือกแบรนด์ก่อน จึงจะให้ลูกค้าเห็นงานนี้ได้';

var TaskService = (function () {
  var W = NotionRepo.W;

  // The brand's company when it belongs to exactly one, else null.
  function companyOfBrand(brandId) {
    var b = NotionRepo.getPageRaw(brandId);
    var cos = b.ok ? ((b.json.properties && b.json.properties['Companies'] && b.json.properties['Companies'].relation) || []) : [];
    return cos.length === 1 ? cos[0].id : null;
  }

  function cfg() { return Config.load(); }
  function nowIso() { return new Date().toISOString(); }
  function blank(s) { return !s || !String(s).trim(); }
  function isId(s) { return typeof s === 'string' && /^[0-9a-f-]{32,36}$/i.test(s); }

  // ---------- shared raw working set (never a per-user response) ----------

  function rowsVersion() { return CacheService.getScriptCache().get('rows:ver') || '0'; }
  function bumpVersion() { CacheService.getScriptCache().put('rows:ver', String(Date.now()) + Math.random().toString(36).slice(2, 6), 21600); }

  // ---------- large cache values (QW-1) ----------
  // CacheService rejects a value over 100 KB, and a working set of ~80 tasks
  // is already bigger than that. Big JSON is stored as pieces under one put id:
  //   <key>          = '<pieceCount>:<putId>'   (written last)
  //   <key>#<putId>:<i> = piece i
  // A piece holds at most PIECE_CHARS chars = < 100 KB even when every char is
  // 3-byte Thai, and never ends inside a surrogate pair. Readers take only the
  // pieces of the put the head names; anything missing or unreadable is a miss
  // (re-read from Notion). Cache errors never fail a request.
  var PIECE_CHARS = 30000, MAX_PIECES = 40;

  function bigGet(key) {
    try {
      var c = CacheService.getScriptCache();
      var head = c.get(key);
      var m = head && /^(\d+):([A-Za-z0-9]+)$/.exec(head);
      if (!m) return null;
      var n = parseInt(m[1], 10);
      if (!(n > 0 && n <= MAX_PIECES)) return null;
      var keys = [];
      for (var i = 0; i < n; i++) keys.push(key + '#' + m[2] + ':' + i);
      var got = c.getAll(keys), parts = [];
      for (var j = 0; j < n; j++) {
        if (typeof got[keys[j]] !== 'string') return null;
        parts.push(got[keys[j]]);
      }
      return JSON.parse(parts.join(''));
    } catch (e) {
      return null;
    }
  }

  function splitPieces(s) {
    var out = [], at = 0;
    while (at < s.length) {
      var end = Math.min(s.length, at + PIECE_CHARS);
      var code = s.charCodeAt(end - 1);
      if (end < s.length && code >= 0xD800 && code <= 0xDBFF) end--; // keep surrogate pairs whole
      out.push(s.slice(at, end));
      at = end;
    }
    return out.length ? out : [''];
  }

  function bigPut(key, value, ttl) {
    try {
      var pieces = splitPieces(JSON.stringify(value));
      if (pieces.length > MAX_PIECES) return false;
      var id = Math.random().toString(36).slice(2, 8) || 'p';
      var obj = {};
      pieces.forEach(function (piece, i) { obj[key + '#' + id + ':' + i] = piece; });
      var c = CacheService.getScriptCache();
      c.putAll(obj, ttl);
      c.put(key, pieces.length + ':' + id, ttl); // head last: a reader sees a whole set or nothing
      return true;
    } catch (e) {
      return false;
    }
  }

  // Per-execution copy, so several reads in one request parse the set once.
  // Same version + same 60 s window as the shared cache.
  var memoRows = null;

  function workingSet() {
    var ver = rowsVersion(), now = Date.now(), ttl = cfg().ROWS_CACHE_SEC;
    if (memoRows && memoRows.ver === ver && now - memoRows.at < ttl * 1000) return memoRows.rows;
    var key = 'rows:' + ver;
    var rows = bigGet(key);
    if (!rows) {
      rows = NotionRepo.queryWorkingSet();
      bigPut(key, rows, ttl);
    }
    memoRows = { ver: ver, at: now, rows: rows };
    return rows;
  }

  function memberNames() {
    var map = {};
    try { Principal.listActiveMembers().forEach(function (m) { map[m.id] = m.nickname; }); map._ok = true; } catch (e) { /* names optional */ }
    return map;
  }

  // U-5: a task whose owner left (Active off) must not sit silently — flag it
  // for whoever triages. Only when the member list was read successfully.
  function withOwnerFlag(t, flags, names) {
    if (names._ok && t.ownerId && !names[t.ownerId] && !Rules.isClosed(t) && flags.indexOf('ownerInactive') === -1) return flags.concat(['ownerInactive']);
    return flags;
  }

  function view(t, p, now, names) {
    var flags = withOwnerFlag(t, Rules.computeFlags(t, now, cfg()), names);
    return {
      taskId: t.taskId, pageId: t.pageId, url: t.url, subject: t.subject, status: t.status,
      ownerId: t.ownerId, ownerName: names[t.ownerId] || '', createdById: t.createdById, createdByName: names[t.createdById] || '',
      assignedById: t.assignedById, assignedByName: names[t.assignedById] || '',
      createdAt: t.createdAt, assignedAt: t.assignedAt, acknowledgedAt: t.acknowledgedAt, lastProgressAt: t.lastProgressAt,
      taskType: t.taskType, priority: t.priority, companyId: t.companyId, brandId: t.brandId, projectId: t.projectId,
      relatedTaskIds: t.relatedTaskIds, context: t.context, nextAction: t.nextAction, dueDate: t.dueDate,
      followUpDate: t.followUpDate, waitingFor: t.waitingFor, completionNote: t.completionNote,
      source: t.source, sourceRef: t.sourceRef, clientVisible: !!t.clientVisible, waitingOnClient: !!t.waitingOnClient, version: t.version, flags: flags,
      editedBy: flags.indexOf('editedOutsideHub') !== -1 ? (names[t.lastEditedById] || 'Notion') : '',
      can: { write: Permissions.canWrite(p, t), acknowledge: Permissions.canAcknowledge(p, t) && Rules.acknowledgementPending(t) }
    };
  }

  function markDuplicates(tasks) {
    var seen = {};
    tasks.forEach(function (t) {
      if (t.requestId) { if (seen[t.requestId]) { t.possibleDuplicate = true; seen[t.requestId].possibleDuplicate = true; } else seen[t.requestId] = t; }
    });
    return tasks;
  }

  // ---------- reads ----------

  function getBoard(p) {
    var now = Date.now();
    var tasks = markDuplicates(workingSet()).filter(function (t) { return Permissions.canSeeTask(p, t); });
    var sum = Rules.summarize(tasks, now, cfg());
    var names = memberNames();
    var team = [];
    Object.keys(sum.byOwner).forEach(function (ownerId) {
      if (Permissions.has(p, 'summary.team') || ownerId === p.memberId) team.push({ ownerId: ownerId, ownerName: names[ownerId] || '', counts: sum.byOwner[ownerId] });
    });
    team.sort(function (a, b) { return (b.counts.overdue - a.counts.overdue) || (b.counts.open - a.counts.open); });
    var canTeam = Permissions.has(p, 'task.read.all');
    return { cards: sum.cards, team: team, generatedAt: new Date(now).toISOString(),
      canTriage: Permissions.has(p, 'inbox.triage'), canInsights: Permissions.has(p, 'summary.team'),
      inboxNew: Permissions.has(p, 'inbox.triage') ? inboxNew(tasks, p) : 0, version: rowsVersion(),
      upcoming: Insights.upcoming(tasks, now, cfg(), p.memberId, canTeam, names),
      // QW-3: the two tab badges, so the page needs no extra listTasks calls.
      tabCounts: { myNew: tabCount(p, { view: 'my', card: 'acknowledgementPending' }), attention: tabCount(p, { view: 'attention' }) },
      banners: (p.isAdmin ? Jobs.healthBanners() : []).concat(Drafts.expiringBanners(p)) };
  }

  // ---------- Inbox "unread" badge + change check ----------
  // The badge counts Inbox tasks this person has not seen yet: opening the
  // Inbox tab stores the Inbox task ids it showed (per person, on the server,
  // so phone and computer agree). Never set = every Inbox task is new.
  function seenKey(p) { return 'INBOX_SEEN:' + p.memberId; }
  function seenIds(p) {
    try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(seenKey(p)) || 'null'); } catch (e) { return null; }
  }
  function inboxTasks(p) {
    return workingSet().filter(function (t) { return t.status === STATUS.INBOX && Permissions.canSeeTask(p, t); });
  }
  function inboxNew(tasks, p) {
    var seen = seenIds(p) || [];
    return tasks.filter(function (t) { return t.status === STATUS.INBOX && seen.indexOf(t.pageId) === -1; }).length;
  }
  function markInboxSeen(p) {
    if (!Permissions.has(p, 'inbox.triage')) throw apiError('FORBIDDEN', 'not allowed');
    var ids = inboxTasks(p).map(function (t) { return t.pageId; }).slice(0, 200); // property value limit
    PropertiesService.getScriptProperties().setProperty(seenKey(p), JSON.stringify(ids));
    return { seen: ids.length };
  }
  // Cheap poll for the page: one cache read, no Notion call. Changes whenever
  // the Hub (web, Hermes, Shortcuts) writes a task.
  function getVersion() { return { version: rowsVersion() }; }

  // CEO/COO "ภาพรวมทีม": working set + tasks closed in the last 4 weeks.
  function getInsights(p, d) {
    if (!Permissions.has(p, 'summary.team')) throw apiError('FORBIDDEN', 'ไม่มีสิทธิ์ดูภาพรวมทีม');
    var c = CacheService.getScriptCache();
    var key = 'insights:' + rowsVersion() + ':' + p.memberId;
    if (d.fresh) {
      var throttle = 'insights:fresh:' + p.memberId;
      if (!c.get(throttle)) { c.remove(key); c.put(throttle, '1', 30); }
    }
    var hit = bigGet(key);
    if (hit) return hit;
    var now = Date.now();
    var since = Rules.addDays(Insights.weekStart(Rules.localDate(now, cfg())), -21);
    var byId = {};
    markDuplicates(workingSet()).forEach(function (t) { byId[t.pageId] = t; });
    NotionRepo.queryClosedSince(since, new Date(now - 35 * 86400000).toISOString()).forEach(function (t) { byId[t.pageId] = t; });
    var tasks = Object.keys(byId).map(function (k) { return byId[k]; }).filter(function (t) { return Permissions.canSeeTask(p, t); });
    var pilotOpen = !Config.list('PILOT_MEMBER_IDS').length;
    var members = Principal.listActiveMembers().filter(function (m) { return pilotOpen || Principal.inPilot(m.id); })
      .map(function (m) { return { id: m.id, name: m.nickname }; });
    var brandNames = {};
    try { lookup(p, { type: 'brands' }).items.forEach(function (b) { brandNames[b.id] = b.name; }); } catch (e) { /* names optional */ }
    var out = Insights.overview(tasks, now, cfg(), members, brandNames);
    out.generatedAt = new Date(now).toISOString();
    bigPut(key, out, cfg().INSIGHTS_CACHE_SEC);
    return out;
  }

  function inView(t, v, p, flags) {
    var closed = Rules.isClosed(t);
    switch (v) {
      case 'all': return true;
      case 'my': return !closed && t.ownerId === p.memberId;
      case 'delegated': return !closed && t.assignedById === p.memberId && !!t.ownerId && t.ownerId !== p.memberId;
      case 'attention': return flags.some(function (f) { return ATTENTION_FLAGS.indexOf(f) !== -1; });
      case 'inbox': return t.status === STATUS.INBOX;
      case 'waiting': return !closed && (t.status === STATUS.WAITING || flags.indexOf('followUpDue') !== -1);
      case 'completed': return closed;
      default: throw apiError('VALIDATION', 'unknown view');
    }
  }

  function inCard(t, card, flags) {
    if (!card) return true;
    if (card === 'open') return Rules.isActive(t);
    if (card === 'inbox') return t.status === STATUS.INBOX;
    if (card === 'waiting') return t.status === STATUS.WAITING;
    return flags.indexOf(card) !== -1;
  }

  function passFilters(t, f) {
    if (!f) return true;
    if (f.ownerId && t.ownerId !== f.ownerId) return false;
    if (f.createdById && t.createdById !== f.createdById) return false;
    if (f.status && t.status !== f.status) return false;
    if (f.brandId === 'none') { if (t.brandId) return false; }      // ภายใน = no brand
    else if (f.brandId && t.brandId !== f.brandId) return false;
    if (f.companyId && t.companyId !== f.companyId) return false;
    if (f.priority && t.priority !== f.priority) return false;
    if (f.taskType && t.taskType !== f.taskType) return false;
    if (f.dueBefore && (!t.dueDate || t.dueDate.slice(0, 10) > f.dueBefore)) return false;
    if (f.dueFrom && (!t.dueDate || t.dueDate.slice(0, 10) < f.dueFrom)) return false;
    if (f.onDate) {
      if (Rules.isClosed(t)) return false;
      var c = cfg();
      if (Insights.dayOf(t.dueDate, c) !== f.onDate && Insights.dayOf(t.followUpDate, c) !== f.onDate) return false;
    }
    return true;
  }

  function sortTasks(a, b) {
    var ao = a.flags.indexOf('overdue') !== -1 ? 0 : 1, bo = b.flags.indexOf('overdue') !== -1 ? 0 : 1;
    if (ao !== bo) return ao - bo;
    var ad = a.dueDate || '9999', bd = b.dueDate || '9999';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return (a.createdAt || '') < (b.createdAt || '') ? -1 : 1;
  }

  function listTasks(p, d) {
    var now = Date.now();
    var names = memberNames();
    var v = d.view || 'my';
    var out = markDuplicates(workingSet())
      .filter(function (t) { return Permissions.canSeeTask(p, t); })
      .map(function (t) { return { t: t, flags: withOwnerFlag(t, Rules.computeFlags(t, now, cfg()), names) }; })
      .filter(function (x) { return inView(x.t, v, p, x.flags) && inCard(x.t, d.card, x.flags) && passFilters(x.t, d.filters); })
      .map(function (x) { return view(x.t, p, now, names); })
      .sort(sortTasks);
    var offset = Math.max(0, parseInt(d.cursor || '0', 10) || 0);
    var size = Math.min(100, Math.max(1, parseInt(d.pageSize || '50', 10) || 50));
    return { tasks: out.slice(offset, offset + size), total: out.length, nextCursor: offset + size < out.length ? String(offset + size) : null };
  }

  // Same numbers listTasks(...).total gives the page; null if this person
  // cannot open that view (the page then simply shows no badge).
  function tabCount(p, d) {
    try { return listTasks(p, Object.assign({ pageSize: 1 }, d)).total; } catch (e) { return null; }
  }

  function searchTasks(p, d) {
    var q = String(d.q || '').trim();
    if (q.length < 2) throw apiError('VALIDATION', 'พิมพ์คำค้นอย่างน้อย 2 ตัวอักษร');
    var now = Date.now();
    var names = memberNames();
    var found = {};
    if (/^(?:[A-Za-z][A-Za-z0-9]*-)?\d+$/.test(q)) {
      var t = NotionRepo.getTask(q);
      if (t) found[t.pageId] = t;
    }
    NotionRepo.searchBySubject(q).forEach(function (t) { found[t.pageId] = t; });
    var nq = Rules.normalizeText(q);
    workingSet().forEach(function (t) {
      if (Rules.normalizeText(t.context + ' ' + t.nextAction + ' ' + t.waitingFor).indexOf(nq) !== -1) found[t.pageId] = t;
    });
    var out = Object.keys(found).map(function (k) { return found[k]; })
      .filter(function (t) { return Permissions.canSeeTask(p, t); })
      .map(function (t) { return view(t, p, now, names); }).sort(sortTasks).slice(0, 30);
    return { tasks: out };
  }

  // QW-4: the page sends the task's pageId with its Task ID. Reading the page
  // directly is one GET instead of a database query; it is used only if that
  // page really is this Task ID in the Task Hub database, else the query runs.
  function loadVisible(p, ref, pageId) {
    if (!ref) throw apiError('VALIDATION', 'ต้องระบุ taskId');
    var t = null;
    if (pageId && /^[0-9A-Za-z-]{6,64}$/.test(String(pageId))) {   // safe in a URL path; db + Task ID checked below
      t = NotionRepo.getTaskByPageId(String(pageId));
      if (t && !sameTaskId(t.taskId, ref)) t = null;
    }
    if (!t) t = NotionRepo.getTask(ref);
    if (!t) throw apiError('NOT_FOUND', 'ไม่พบงานนี้');
    Permissions.assertSee(p, t);
    return t;
  }

  // 'HUB-12' must match exactly; a bare '12' matches by number.
  function sameTaskId(taskId, ref) {
    var r = String(ref || '').trim(), t = String(taskId || '');
    if (/^\d+$/.test(r)) { var n = /-(\d+)$/.exec(t); return !!n && n[1] === String(parseInt(r, 10)); }
    return t === r;
  }

  function progressNotes(pageId, limit) {
    var notes = [];
    var cursor = null;
    for (var guard = 0; guard < 10; guard++) {
      var res = NotionRepo.read('blocks/' + pageId + '/children?page_size=100' + (cursor ? '&start_cursor=' + cursor : ''), 'get');
      if (!res.ok) break;
      (res.json.results || []).forEach(function (b) {
        if (b.type === 'paragraph') notes.push((b.paragraph.rich_text || []).map(function (x) { return x.plain_text || (x.text && x.text.content) || ''; }).join(''));
      });
      if (!res.json.has_more) break;
      cursor = res.json.next_cursor;
    }
    return limit ? notes.slice(-limit) : notes;
  }

  function noteBody(line) {
    var parts = String(line || '').split(' · ');
    return parts.length >= 3 ? parts.slice(2).join(' · ') : line;
  }

  function getTask(p, d) {
    var t = loadVisible(p, d.taskId, d.pageId);
    var v = view(t, p, Date.now(), memberNames());
    v.progressNotes = progressNotes(t.pageId, 20);
    return { task: v };
  }

  // Full lists (cached 10 min) so the UI can show ready-to-pick dropdowns
  // like the Capacity Board; optional q narrows by title.
  function lookup(p, d) {
    var type = d.type;
    var q = String(d.q || '').trim().slice(0, 50);
    if (type === 'members') return { items: Principal.listActiveMembers().map(function (m) { return { id: m.id, name: m.nickname, roles: m.roles }; }) };
    var spec = LOOKUP_DBS[type];
    if (!spec) throw apiError('VALIDATION', 'unknown lookup type');
    var key = 'lookup:' + type;
    if (!q) { var hit = bigGet(key); if (hit) return { items: hit }; }
    var filters = [];
    if (spec.filter) filters.push(spec.filter);
    if (q) filters.push({ property: spec.title, title: { contains: q } });
    var query = filters.length ? { filter: filters.length === 1 ? filters[0] : { and: filters } } : {};
    var items = NotionRepo.queryAll(Config.prop(spec.prop) || spec.fallback, query).map(function (pg) {
      var pr = pg.properties || {};
      var item = { id: pg.id, name: ((pr[spec.title] && pr[spec.title].title) || []).map(function (x) { return x.plain_text; }).join('').trim() };
      if (type === 'brands') item.companyIds = ((pr['Companies'] && pr['Companies'].relation) || []).map(function (r) { return r.id; });
      if (type === 'projects') item.brandIds = ((pr['Brand'] && pr['Brand'].relation) || []).map(function (r) { return r.id; });
      return item;
    }).filter(function (i) { return i.name; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'th'); });
    if (!q) bigPut(key, items, 600);
    return { items: items };
  }

  // ---------- Content Planner feed ----------
  // Tasks of one brand for the Content Planner (agent key only). The planner
  // passes clientOnly for a client share link: then only tasks marked
  // Client Visible come back, with no internal fields at all.
  var CLIENT_DONE_DAYS = 14;
  function brandTasks(p, d) {
    if (p.via !== 'agent') throw apiError('FORBIDDEN', 'not allowed');
    var name = String(d.brand || '').trim().toLowerCase(), clientOnly = !!d.clientOnly;
    var all = !name && d.allBrands === true && !clientOnly; // team view with no brand filter
    if (!name && !all) throw apiError('VALIDATION', 'brand required');
    var brands = lookup(p, { type: 'brands' }).items, brandNames = {};
    brands.forEach(function (b) { brandNames[b.id] = b.name; });
    var ids = all ? Object.keys(brandNames) : brands.filter(function (b) { return b.name.trim().toLowerCase() === name; })
      .map(function (b) { return b.id; });
    if (!ids.length) return { brandFound: false, tasks: [] };
    var now = Date.now(), names = memberNames();
    var since = new Date(now - CLIENT_DONE_DAYS * 86400000).toISOString();
    var tasks = workingSet().filter(function (t) {
      if (ids.indexOf(t.brandId) === -1) return false;
      if (Rules.isClosed(t) && String(t.closedAt || t.lastEditedTime || '') < since) return false;
      if (clientOnly) return t.clientVisible && t.status !== STATUS.CANCELLED;
      return true;
    }).map(function (t) {
      if (clientOnly) {
        // Ball in the client's court: show what we need and by when. Any other
        // Waiting task reads as "In Progress" to the client (internal reason stays internal).
        if (Rules.isClientWait(t)) return { taskId: t.taskId, subject: t.subject, status: STATUS.WAITING, waitingOnClient: true, ask: t.waitingFor, needBy: t.followUpDate, closedAt: t.closedAt };
        return { taskId: t.taskId, subject: t.subject, status: t.status === STATUS.WAITING ? STATUS.IN_PROGRESS : t.status, dueDate: t.dueDate, closedAt: t.closedAt };
      }
      return { taskId: t.taskId, subject: t.subject, status: t.status, brand: brandNames[t.brandId] || '', dueDate: t.dueDate, followUpDate: t.followUpDate,
        waitingFor: t.waitingFor, ownerName: names[t.ownerId] || '', clientVisible: !!t.clientVisible, waitingOnClient: !!t.waitingOnClient,
        createdAt: t.createdAt, closedAt: t.closedAt, flags: Rules.computeFlags(t, now, cfg()) };
    });
    return { brandFound: true, tasks: tasks };
  }

  // ---------- Web Push feed for gem-edge (D-060 / D-061) ----------
  // Read-only, for the `edge-notify` agent key only. The Worker keeps no task
  // text: it asks here at send time and puts the subject only in the
  // encrypted push payload.
  var FEED_MAX = 100;
  function edgeOnly(p) {
    if (p.via !== 'agent' || p.agentId !== 'edge-notify') throw apiError('FORBIDDEN', 'not allowed');
  }
  // Who may get a notification: Active, in the pilot, has the Task Hub tick.
  function eligibleFn() {
    var memo = {};
    return function (memberId) {
      if (!memberId) return null;
      if (!(memberId in memo)) {
        try { var r = Principal.resolve(memberId); memo[memberId] = Access.can(r, 'taskhub') ? r : null; } catch (e) { memo[memberId] = null; }
      }
      return memo[memberId];
    };
  }
  function markEdgePoll(now) {
    var props = PropertiesService.getScriptProperties();
    var last = Number(props.getProperty('EDGE_LAST_POLL') || 0);
    if (now - last > 300000) props.setProperty('EDGE_LAST_POLL', String(now)); // throttle writes
  }

  // Tasks someone ELSE assigned to a person since `since` (max 24h back).
  function notifyFeed(p, d) {
    edgeOnly(p);
    var now = Date.now();
    var since = Date.parse(d && d.since);
    if (isNaN(since)) throw apiError('VALIDATION', 'since required');
    since = Math.max(since, now - 86400000);
    markEdgePoll(now);
    var names = memberNames(), eligible = eligibleFn();
    var events = workingSet().filter(function (t) {
      var at = Date.parse(t.assignedAt || '');
      return !Rules.isClosed(t) && t.ownerId && t.assignedById && t.ownerId !== t.assignedById &&
        !isNaN(at) && at > since && at <= now && eligible(t.ownerId);
    }).sort(function (a, b) { return Date.parse(a.assignedAt) - Date.parse(b.assignedAt); }).slice(0, FEED_MAX)
      .map(function (t) {
        return { key: 'assigned:' + t.pageId + ':' + t.ownerId + ':' + t.assignedAt, type: 'task.assigned',
          memberId: t.ownerId, taskId: t.taskId, subject: String(t.subject || '').slice(0, 120),
          byName: names[t.assignedById] || '', dueDate: t.dueDate || null, at: t.assignedAt };
      });
    return { events: events, now: new Date(now).toISOString() };
  }

  // Morning digest counts per person (own open tasks). People with nothing
  // are left out, so the Worker sends nothing to them.
  function dueDigest(p) {
    edgeOnly(p);
    var now = Date.now(), c = cfg();
    markEdgePoll(now);
    var today = Rules.localDate(now, c), tomorrow = Rules.addDays(today, 1);
    var open = workingSet().filter(function (t) { return !Rules.isClosed(t); });
    var eligible = eligibleFn(), out = [];
    Principal.listActiveMembers().forEach(function (m) {
      var r = eligible(m.id);
      if (!r) return;
      var n = { memberId: m.id, overdue: 0, today: 0, tomorrow: 0, inbox: 0 };
      // D-114: CEO and PM get the LINE morning reminder every working day, even with nothing urgent.
      var daily = (m.roles || []).some(function (x) { return x === 'CEO' || x === 'PM'; });
      var urgent = [];   // D-112: names for the push body — overdue first, then due today (oldest due date first)
      open.forEach(function (t) {
        if (t.ownerId === m.id && t.status !== STATUS.INBOX && t.dueDate) {
          if (Rules.isOverdue(t.dueDate, now, c)) { n.overdue++; urgent.push({ k: 'o', d: String(t.dueDate), t: t.subject }); }
          else if (Rules.isDueToday(t.dueDate, now, c)) { n.today++; urgent.push({ k: 't', d: String(t.dueDate), t: t.subject }); }
          else if ((/^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) ? t.dueDate : Rules.localDate(t.dueDate, c)) === tomorrow) n.tomorrow++;
        }
        if (t.status === STATUS.INBOX && Permissions.has(r, 'inbox.triage') && Permissions.canSeeTask(r, t)) n.inbox++;
      });
      urgent.sort(function (a, b) { return (a.k === b.k ? 0 : a.k === 'o' ? -1 : 1) || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0); });
      if (urgent.length) n.items = urgent.slice(0, 2).map(function (x) { return { k: x.k, t: String(x.t || '').slice(0, 60) }; });
      if (daily) n.daily = true;
      if (daily || n.overdue || n.today || n.tomorrow || n.inbox) out.push(n);
    });
    return { date: today, members: out };
  }

  // "ให้ AI อ่าน" tab (D-056): for each follow-up the AI found, the most similar
  // OPEN task this person can see — so they can add a note to it instead of
  // making a second task. Same brand, or either side without a brand.
  var SIMILAR_MIN = 0.6;
  function bigrams(s) {
    var x = Rules.normalizeText(s).replace(/[\s\-_.,:;()"'“”]+/g, ''), out = {};
    for (var i = 0; i < x.length - 1; i++) out[x.substr(i, 2)] = (out[x.substr(i, 2)] || 0) + 1;
    if (x.length === 1) out[x] = 1;
    return out;
  }
  function similarity(a, b) {
    var n = 0, total = 0, k;
    for (k in a) { total += a[k]; if (b[k]) n += Math.min(a[k], b[k]); }
    for (k in b) total += b[k];
    return total ? (2 * n) / total : 0;
  }
  function similarTasks(p, d) {
    if (p.via !== 'session') throw apiError('FORBIDDEN', 'not allowed');
    var items = Array.isArray(d.items) ? d.items.slice(0, 30) : [];
    var now = Date.now(), names = memberNames();
    var open = workingSet().filter(function (t) { return !Rules.isClosed(t) && Permissions.canSeeTask(p, t); })
      .map(function (t) { return { t: t, g: bigrams(t.subject) }; });
    var matches = {};
    items.forEach(function (it) {
      var key = String((it && it.key) || ''), subject = String((it && it.subject) || '');
      if (!key || subject.trim().length < 3) return;
      var g = bigrams(subject), brandId = it.brandId || null, best = null, bestScore = SIMILAR_MIN;
      open.forEach(function (x) {
        if (brandId && x.t.brandId && x.t.brandId !== brandId) return;
        var sc = similarity(g, x.g);
        if (sc >= bestScore) { best = x.t; bestScore = sc; }
      });
      if (best) matches[key] = { taskId: best.taskId, subject: best.subject, ownerName: names[best.ownerId] || '', dueDate: best.dueDate,
        status: best.status, canWrite: Permissions.canWrite(p, best), score: Math.round(bestScore * 100) / 100 };
    });
    return { matches: matches };
  }

  function getRequestStatus(p, d) {
    if (!Idempotency.validRequestId(d.requestId) || !d.action) throw apiError('VALIDATION', 'requestId/action required');
    var rec = Idempotency.lookup(Idempotency.keyFor(p.memberId, d.action, d.requestId));
    if (!rec) return { state: 'UNKNOWN' };
    return { state: rec.state, taskId: rec.taskId || '' };
  }

  // ---------- write pipeline ----------

  function lineFor(p, text) {
    var local = new Date(Date.now() + cfg().TZ_OFFSET_MINUTES * 60000).toISOString().replace('T', ' ').slice(0, 16);
    return local + ' · ' + p.nickname + ' · ' + String(text).replace(/\s+/g, ' ').trim();
  }

  function safe(t) {
    var o = {};
    SAFE_LOG_FIELDS.forEach(function (k) { o[k] = t ? t[k] : ''; });
    return o;
  }

  function diffFields(before, after) {
    var keys = ['subject', 'status', 'ownerId', 'assignedById', 'dueDate', 'followUpDate', 'priority', 'taskType', 'brandId',
      'companyId', 'projectId', 'context', 'nextAction', 'waitingFor', 'completionNote', 'acknowledgedAt', 'lastProgressAt', 'sourceRef', 'clientVisible', 'waitingOnClient'];
    return keys.filter(function (k) { return JSON.stringify((before || {})[k]) !== JSON.stringify((after || {})[k]); });
  }

  // On a retry of a request whose earlier attempt may have written (ledger
  // PENDING/UNCERTAIN) a version change made by the Hub after the request
  // began is most likely our own write, so the check is skipped.
  function checkVersion(t, d, required, rec) {
    if (!required) return;
    if (rec && rec._retry && Rules.ms(t.lastHubWrite) !== null && Rules.ms(t.lastHubWrite) >= Rules.ms(rec.createdAt)) return;
    if (!d.expectedVersion) throw apiError('VALIDATION', 'ต้องส่ง expectedVersion');
    if (Rules.ms(d.expectedVersion) !== Rules.ms(t.version)) throw apiError('CONFLICT', 'งานนี้ถูกแก้ไขไปแล้ว กรุณาโหลดใหม่');
  }

  function assertMember(id) {
    if (!isId(id)) throw apiError('VALIDATION', 'ผู้รับผิดชอบไม่ถูกต้อง');
    var m = Principal.getMember(id);
    if (!m || !m.active) throw apiError('VALIDATION', 'ผู้รับผิดชอบต้องเป็นสมาชิก GEM ที่ใช้งานอยู่');
    return m;
  }

  function assertDate(v, label) {
    if (v !== undefined && !Rules.validDate(v)) throw apiError('VALIDATION', label + ' ไม่ถูกต้อง');
  }

  function maybePromote(status, ownerId, dueDate, nextAction) {
    if (status !== STATUS.INBOX) return status;
    return Rules.initialStatus({ ownerId: ownerId, dueDate: dueDate, nextAction: nextAction });
  }

  // Apply a property patch; handles ambiguity by reading back and
  // comparing the intended values (PATCH is idempotent for properties).
  function applyPatch(t, props, intended) {
    props[P.LAST_HUB_WRITE] = W.date(nowIso());
    var res = NotionRepo.updateTask(t.pageId, props);
    if (res.ok) return res.task;
    if (res.ambiguous) {
      var after = NotionRepo.getTaskByPageId(t.pageId);
      if (after && matchesIntended(after, intended)) return after;
      throw apiError('UPSTREAM_UNCERTAIN', 'ไม่แน่ใจว่าบันทึกสำเร็จหรือไม่ กรุณากดลองใหม่', true);
    }
    if (res.status === 400) throw apiError('VALIDATION', 'Notion ปฏิเสธข้อมูล');
    throw apiError('UPSTREAM', 'บันทึกลง Notion ไม่สำเร็จ', true);
  }

  function matchesIntended(t, intended) {
    return Object.keys(intended || {}).every(function (k) {
      var a = t[k], b = intended[k];
      if (k.match(/At$|Date$/) && a && b) return String(a).slice(0, 16) === String(b).slice(0, 16);
      return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    });
  }

  function appendNote(t, p, text) {
    var res = NotionRepo.request('blocks/' + t.pageId + '/children', 'patch', { children: [{ object: 'block', type: 'paragraph',
      paragraph: { rich_text: [{ type: 'text', text: { content: lineFor(p, text).slice(0, 2000) } }] } }] });
    if (res.ok) return;
    if (res.ambiguous) throw apiError('UPSTREAM_UNCERTAIN', 'ไม่แน่ใจว่าบันทึกสำเร็จหรือไม่ กรุณากดลองใหม่', true);
    throw apiError('UPSTREAM', 'บันทึกความคืบหน้าไม่สำเร็จ', true);
  }

  function runWrite(p, req, handler) {
    var d = req.data;
    if (!Idempotency.validRequestId(req.requestId)) throw apiError('VALIDATION', 'requestId ไม่ถูกต้อง');
    var lock = LockService.getScriptLock();
    try { lock.waitLock(cfg().LOCK_WAIT_MS); } catch (e) { throw apiError('BUSY', 'ระบบกำลังทำงานอื่นอยู่ กรุณาลองใหม่', true); }
    try {
      var key = Idempotency.keyFor(p.memberId, req.action, req.requestId);
      var ph = Idempotency.payloadHash(d);
      var rec = Idempotency.lookup(key);
      if (rec) {
        if (rec.payloadHash !== ph) throw apiError('IDEMPOTENCY_MISMATCH', 'requestId นี้ถูกใช้กับข้อมูลอื่นแล้ว');
        if (rec.state === LEDGER.SUCCEEDED) return replay(p, rec);
        if (rec.state === LEDGER.FAILED_FINAL) {
          var r = rec.response || {};
          throw apiError(r.code || 'VALIDATION', r.message || 'คำขอนี้ไม่สำเร็จ');
        }
        rec._retry = true;
        if (handler.recover) {
          var recovered = handler.recover(p, d, rec);
          if (recovered) return finish(p, req, rec, recovered, null, []);
        }
      } else {
        rec = Idempotency.begin(p.memberId, req.action, req.requestId, d);
      }
      var result;
      try {
        result = handler.execute(p, d, rec);
      } catch (e) {
        if (e.code === 'UPSTREAM_UNCERTAIN') Idempotency.save(rec, { state: LEDGER.UNCERTAIN });
        else if (e.isApiError && !e.retryable) Idempotency.save(rec, { state: LEDGER.FAILED_FINAL, response: { code: e.code, message: e.message } });
        throw e;
      }
      return finish(p, req, rec, result.task, result.before, result.warnings || []);
    } finally {
      try { lock.releaseLock(); } catch (e) { /* ignore */ }
    }
  }

  function finish(p, req, rec, task, before, warnings) {
    Idempotency.save(rec, { state: LEDGER.SUCCEEDED, pageId: task.pageId, taskId: task.taskId,
      response: { taskId: task.taskId, pageId: task.pageId, version: task.version, status: task.status } });
    bumpVersion();
    var logged = Logs.activity(task.taskId, task.pageId, p.memberId + (p.via === 'agent' ? ' (agent ' + p.agentId + ')' : ''), req.action,
      diffFields(before, task), safe(before), safe(task));
    if (req.action === 'createTask') {
      logged = Logs.intake({ source: p.via === 'agent' ? (p.source || 'Hermes') : 'Hub', requestKey: rec.key.slice(0, 12), actorId: p.memberId,
        payloadHash: rec.payloadHash.slice(0, 12), payloadBytes: req.rawBytes || 0, fieldCount: Object.keys(req.data).length,
        status: 'created', taskId: task.taskId, errorCode: '' }) && logged;
    }
    if (!logged) {
      warnings = warnings.concat(['LOG_DEFERRED']);
      Idempotency.save(rec, { logState: 'MISSING' });
    } else {
      Idempotency.save(rec, { logState: 'OK' });
    }
    return { task: view(task, p, Date.now(), memberNames()), warnings: warnings };
  }

  function replay(p, rec) {
    var t = rec.pageId ? NotionRepo.getTaskByPageId(rec.pageId) : null;
    if (!t) return { task: rec.response, warnings: ['REPLAYED'] };
    return { task: view(t, p, Date.now(), memberNames()), warnings: ['REPLAYED'] };
  }

  // ---------- write handlers ----------

  function buildCreate(p, d, rec) {
    var subject = String(d.subject || '').trim();
    if (!subject) throw apiError('VALIDATION', 'ต้องระบุหัวข้องาน (Subject)');
    if (subject.length > 500) throw apiError('VALIDATION', 'หัวข้องานยาวเกิน 500 ตัวอักษร');
    if (d.ownerId) assertMember(d.ownerId);
    assertDate(d.dueDate, 'Due Date');
    assertDate(d.followUpDate, 'Follow-up Date');
    if (d.priority && PRIORITIES.indexOf(d.priority) === -1) throw apiError('VALIDATION', 'Priority ไม่ถูกต้อง');
    if (d.taskType && TASK_TYPES.indexOf(d.taskType) === -1) throw apiError('VALIDATION', 'Task Type ไม่ถูกต้อง');
    ['brandId', 'companyId', 'projectId'].forEach(function (k) { if (d[k] && !isId(d[k])) throw apiError('VALIDATION', k + ' ไม่ถูกต้อง'); });
    var companyId = d.companyId || (d.brandId ? companyOfBrand(d.brandId) : null);
    var now = nowIso();
    var status = Rules.initialStatus(d);
    if (d.waitingOnClient) {
      if (!d.brandId) throw apiError('VALIDATION', 'ต้องเลือกแบรนด์ก่อน จึงจะระบุว่าลูกค้าเป็นผู้ทำได้');
      if (!d.ownerId) throw apiError('VALIDATION', 'ต้องมีผู้ติดตามฝั่งเรา (ผู้รับผิดชอบ)');
      var cwErrs = Rules.validateWaiting(d.waitingFor, d.followUpDate);
      if (cwErrs.length) throw apiError('VALIDATION', cwErrs.join(' · '));
      status = STATUS.WAITING;
    }
    var props = {};
    props[P.SUBJECT] = W.title(subject);
    props[P.STATUS] = W.status(status);
    props[P.CREATED_BY] = W.rel(p.memberId);
    props[P.PRIORITY] = W.select(d.priority || 'Normal');
    props[P.SOURCE] = W.select(p.via === 'agent' ? (p.source || 'Hermes') : 'Hub');
    props[P.REQUEST_ID] = W.text(rec.key);
    props[P.LAST_HUB_WRITE] = W.date(now);
    if (d.ownerId) {
      props[P.OWNER] = W.rel(d.ownerId);
      props[P.ASSIGNED_BY] = W.rel(p.memberId);
      props[P.ASSIGNED_AT] = W.date(now);
      if (d.ownerId === p.memberId) props[P.ACK_AT] = W.date(now);
    }
    if (d.taskType) props[P.TASK_TYPE] = W.select(d.taskType);
    if (companyId) props[P.COMPANY] = W.rel(companyId);
    if (d.brandId) props[P.BRAND] = W.rel(d.brandId);
    if (d.projectId) props[P.PROJECT] = W.rel(d.projectId);
    if (!blank(d.context)) props[P.CONTEXT] = W.text(d.context);
    if (!blank(d.nextAction)) props[P.NEXT_ACTION] = W.text(d.nextAction);
    if (d.dueDate) props[P.DUE] = W.date(d.dueDate);
    if (d.followUpDate) props[P.FOLLOW_UP] = W.date(d.followUpDate);
    if (d.sourceRef) props[P.SOURCE_REF] = W.url(String(d.sourceRef).slice(0, 2000));
    if (d.clientVisible || d.waitingOnClient) {
      if (!d.brandId) throw apiError('VALIDATION', NEED_BRAND);
      props[P.CLIENT_VISIBLE] = W.check(true);
    }
    if (d.waitingOnClient) {
      props[P.WAITING_FOR] = W.text(String(d.waitingFor).trim());
      props[P.WAITING_ON_CLIENT] = W.check(true);
    }
    return props;
  }

  function duplicateWarnings(d) {
    var n = Rules.normalizeText(d.subject);
    return workingSet().filter(function (t) {
      return !Rules.isClosed(t) && Rules.normalizeText(t.subject) === n && (t.brandId || null) === (d.brandId || null);
    }).map(function (t) { return 'POSSIBLE_DUPLICATE:' + t.taskId; });
  }

  // Ambiguous create: look the page up by Request ID before any retry.
  function findCreated(rec) {
    var waits = [0, 2000, 4000];
    for (var i = 0; i < waits.length; i++) {
      if (waits[i]) Utilities.sleep(waits[i]);
      var found = NotionRepo.findByRequestId(rec.key);
      if (found.length) return found[0];
    }
    return null;
  }

  var createTask = {
    recover: function (p, d, rec) { return findCreated(rec); },
    execute: function (p, d, rec) {
      var props = buildCreate(p, d, rec);
      var warnings = duplicateWarnings(d);
      var res = NotionRepo.createTask(props);
      if (res.ok) return { task: res.task, before: null, warnings: warnings };
      if (res.ambiguous) {
        var found = findCreated(rec);
        if (found) return { task: found, before: null, warnings: warnings };
        throw apiError('UPSTREAM_UNCERTAIN', 'ไม่แน่ใจว่าสร้างงานสำเร็จหรือไม่ กรุณากดลองใหม่ (ระบบจะไม่สร้างซ้ำ)', true);
      }
      if (res.status === 400) throw apiError('VALIDATION', 'Notion ปฏิเสธข้อมูล');
      throw apiError('UPSTREAM', 'สร้างงานใน Notion ไม่สำเร็จ', true);
    }
  };

  // Generic recover for updates: the ledger says PENDING/UNCERTAIN, so the
  // handler simply runs again; applyPatch/version logic keeps it safe.
  function updateHandler(fn) {
    return { execute: function (p, d, rec) { var t = loadVisible(p, d.taskId, d.pageId); return fn(p, d, t, rec); } };
  }

  var updateTask = updateHandler(function (p, d, t, rec) {
    Permissions.assertWrite(p, t);
    checkVersion(t, d, true, rec);
    var props = {}, intended = {};
    if (d.subject !== undefined) {
      if (blank(d.subject)) throw apiError('VALIDATION', 'ต้องระบุหัวข้องาน');
      props[P.SUBJECT] = W.title(String(d.subject).trim()); intended.subject = String(d.subject).trim();
    }
    if (d.context !== undefined) { props[P.CONTEXT] = W.text(d.context); intended.context = d.context || ''; }
    if (d.nextAction !== undefined) { props[P.NEXT_ACTION] = W.text(d.nextAction); intended.nextAction = d.nextAction || ''; }
    if (d.priority !== undefined) {
      if (PRIORITIES.indexOf(d.priority) === -1) throw apiError('VALIDATION', 'Priority ไม่ถูกต้อง');
      props[P.PRIORITY] = W.select(d.priority); intended.priority = d.priority;
    }
    if (d.taskType !== undefined) {
      if (d.taskType && TASK_TYPES.indexOf(d.taskType) === -1) throw apiError('VALIDATION', 'Task Type ไม่ถูกต้อง');
      props[P.TASK_TYPE] = W.select(d.taskType || null); intended.taskType = d.taskType || null;
    }
    // Changing the brand without naming a company re-derives Company from the
    // new brand, so the two never disagree (cleared when it has 0 or 2+ companies).
    if (d.brandId !== undefined && d.companyId === undefined) {
      if (d.brandId && !isId(d.brandId)) throw apiError('VALIDATION', 'brandId ไม่ถูกต้อง');
      d = Object.assign({}, d, { companyId: d.brandId ? companyOfBrand(d.brandId) : null });
    }
    [['brandId', P.BRAND], ['companyId', P.COMPANY], ['projectId', P.PROJECT]].forEach(function (x) {
      if (d[x[0]] !== undefined) {
        if (d[x[0]] && !isId(d[x[0]])) throw apiError('VALIDATION', x[0] + ' ไม่ถูกต้อง');
        props[x[1]] = W.rel(d[x[0]] || null); intended[x[0]] = d[x[0]] || null;
      }
    });
    if (d.relatedTaskIds !== undefined) {
      if (!Array.isArray(d.relatedTaskIds) || !d.relatedTaskIds.every(isId)) throw apiError('VALIDATION', 'relatedTaskIds ไม่ถูกต้อง');
      props[P.TASKS] = W.rels(d.relatedTaskIds);
    }
    if (d.sourceRef !== undefined) props[P.SOURCE_REF] = W.url(d.sourceRef);
    // Client Visible needs a brand: the Content Planner shows tasks per brand.
    // Clearing the brand also hides the task from the client.
    var brandAfter = d.brandId !== undefined ? (d.brandId || null) : t.brandId;
    if (d.clientVisible !== undefined || (!brandAfter && t.clientVisible)) {
      var visible = d.clientVisible !== undefined ? !!d.clientVisible : false;
      if (visible && !brandAfter) throw apiError('VALIDATION', NEED_BRAND);
      props[P.CLIENT_VISIBLE] = W.check(visible); intended.clientVisible = visible;
    }
    if (d.waitingOnClient === false && t.waitingOnClient) { props[P.WAITING_ON_CLIENT] = W.check(false); intended.waitingOnClient = false; }
    // "Reviewed" clears editedOutsideHub (new Last Hub Write) — needs a note.
    if (d.markReviewed) {
      if (blank(d.note)) throw apiError('VALIDATION', 'ต้องระบุบันทึกการตรวจ');
      appendNote(t, p, 'ตรวจการแก้ใน Notion แล้ว: ' + d.note);
    }
    var nextAction = d.nextAction !== undefined ? d.nextAction : t.nextAction;
    var promoted = maybePromote(t.status, t.ownerId, t.dueDate, nextAction);
    if (promoted !== t.status) { props[P.STATUS] = W.status(promoted); intended.status = promoted; }
    if (!Object.keys(props).length && !d.markReviewed) throw apiError('VALIDATION', 'ไม่มีข้อมูลที่ต้องแก้');
    // Editing Next Action alone is NOT progress (ADR-009 Rev 2).
    return { task: applyPatch(t, props, intended), before: t };
  });

  var assignTask = updateHandler(function (p, d, t, rec) {
    if (Rules.isClosed(t)) throw apiError('VALIDATION', 'งานปิดแล้ว ต้องเปิดใหม่ก่อน');
    if (!Permissions.canAssign(p, t, d.ownerId)) throw apiError('FORBIDDEN', 'ไม่มีสิทธิ์มอบหมายงานนี้');
    checkVersion(t, d, true, rec);
    assertMember(d.ownerId);
    var now = nowIso();
    var props = {}, intended = { ownerId: d.ownerId, assignedById: p.memberId };
    props[P.OWNER] = W.rel(d.ownerId);
    props[P.ASSIGNED_BY] = W.rel(p.memberId);
    props[P.ASSIGNED_AT] = W.date(now);
    props[P.ACK_AT] = W.date(d.ownerId === p.memberId ? now : null); // reassign restarts acknowledgement
    var promoted = maybePromote(t.status, d.ownerId, t.dueDate, t.nextAction);
    if (promoted !== t.status) { props[P.STATUS] = W.status(promoted); intended.status = promoted; }
    return { task: applyPatch(t, props, intended), before: t };
  });

  var acknowledgeTask = updateHandler(function (p, d, t, rec) {
    if (!Permissions.canAcknowledge(p, t)) throw apiError('FORBIDDEN', 'เฉพาะผู้รับผิดชอบงานเท่านั้นที่กดรับทราบได้');
    if (Rules.isClosed(t)) throw apiError('VALIDATION', 'งานปิดแล้ว');
    if (t.acknowledgedAt) return { task: t, before: t, warnings: ['ALREADY_ACKNOWLEDGED'] };
    var now = nowIso();
    var props = {};
    props[P.ACK_AT] = W.date(now);
    props[P.LAST_PROGRESS] = W.date(now); // first ack after assignment counts as progress
    return { task: applyPatch(t, props, { ownerId: t.ownerId }), before: t };
  });

  function previousNote(t) {
    var notes = progressNotes(t.pageId);
    return notes.length ? noteBody(notes[notes.length - 1]) : '';
  }

  var updateProgress = updateHandler(function (p, d, t, rec) {
    Permissions.assertWrite(p, t);
    if (Rules.isClosed(t)) throw apiError('VALIDATION', 'งานปิดแล้ว');
    var note = String(d.note || '').trim();
    if (note.replace(/\s/g, '').length < cfg().PROGRESS_NOTE_MIN_CHARS) throw apiError('VALIDATION', 'บันทึกความคืบหน้าสั้นเกินไป (อย่างน้อย ' + cfg().PROGRESS_NOTE_MIN_CHARS + ' ตัวอักษร)');
    if (d.status && [STATUS.OPEN, STATUS.IN_PROGRESS].indexOf(d.status) === -1) throw apiError('VALIDATION', 'สถานะที่เลือกได้คือ Open หรือ In Progress');
    var counts = Rules.isMeaningfulNote(note, previousNote(t), cfg());
    appendNote(t, p, note);
    var props = {}, intended = {};
    if (counts) { props[P.LAST_PROGRESS] = W.date(nowIso()); }
    if (d.nextAction !== undefined) { props[P.NEXT_ACTION] = W.text(d.nextAction); intended.nextAction = d.nextAction || ''; }
    var status = d.status || (t.status === STATUS.WAITING ? STATUS.WAITING : t.status);
    status = maybePromote(status, t.ownerId, t.dueDate, d.nextAction !== undefined ? d.nextAction : t.nextAction);
    if (status !== t.status) { props[P.STATUS] = W.status(status); intended.status = status; }
    if (status !== STATUS.WAITING && t.waitingOnClient) { props[P.WAITING_ON_CLIENT] = W.check(false); intended.waitingOnClient = false; }
    return { task: applyPatch(t, props, intended), before: t, warnings: counts ? [] : ['NOTE_NOT_COUNTED_AS_PROGRESS'] };
  });

  var setWaiting = updateHandler(function (p, d, t, rec) {
    Permissions.assertWrite(p, t);
    if (Rules.isClosed(t)) throw apiError('VALIDATION', 'งานปิดแล้ว');
    checkVersion(t, d, true, rec);
    var errs = Rules.validateWaiting(d.waitingFor, d.followUpDate);
    if (errs.length) throw apiError('VALIDATION', errs.join(' · '));
    assertDate(d.followUpDate, 'Follow-up Date');
    var props = {}, intended = { status: STATUS.WAITING, waitingFor: String(d.waitingFor).trim() };
    props[P.STATUS] = W.status(STATUS.WAITING);
    props[P.WAITING_FOR] = W.text(String(d.waitingFor).trim());
    props[P.FOLLOW_UP] = W.date(d.followUpDate);
    var onClient = !!d.waitingOnClient;
    if (onClient) {
      if (!t.brandId) throw apiError('VALIDATION', 'ต้องเลือกแบรนด์ก่อน จึงจะระบุว่าลูกค้าเป็นผู้ทำได้');
      if (!t.ownerId) throw apiError('VALIDATION', 'ต้องมีผู้ติดตามฝั่งเรา (ผู้รับผิดชอบ)');
      props[P.CLIENT_VISIBLE] = W.check(true); intended.clientVisible = true;
    }
    props[P.WAITING_ON_CLIENT] = W.check(onClient); intended.waitingOnClient = onClient;
    var warnings = [];
    if (!blank(d.note)) {
      var counts = Rules.isMeaningfulNote(d.note, previousNote(t), cfg());
      appendNote(t, p, d.note);
      if (counts) props[P.LAST_PROGRESS] = W.date(nowIso()); else warnings.push('NOTE_NOT_COUNTED_AS_PROGRESS');
    }
    return { task: applyPatch(t, props, intended), before: t, warnings: warnings };
  });

  function dateChange(prop, field, label) {
    return updateHandler(function (p, d, t, rec) {
      Permissions.assertWrite(p, t);
      if (Rules.isClosed(t)) throw apiError('VALIDATION', 'งานปิดแล้ว');
      checkVersion(t, d, true, rec);
      var v = d.date || null;
      assertDate(v, label);
      if (field === 'followUpDate' && !v && t.status === STATUS.WAITING) throw apiError('VALIDATION', 'งานที่รออยู่ต้องมีวันติดตาม');
      var props = {}, intended = {};
      props[prop] = W.date(v); intended[field] = v;
      if (!blank(d.reason)) appendNote(t, p, label + ' → ' + (v || 'ไม่กำหนด') + ': ' + d.reason); // not progress
      var promoted = field === 'dueDate' ? maybePromote(t.status, t.ownerId, v, t.nextAction) : t.status;
      if (promoted !== t.status) { props[P.STATUS] = W.status(promoted); intended.status = promoted; }
      return { task: applyPatch(t, props, intended), before: t };
    });
  }

  function closeHandler(target, field) {
    return updateHandler(function (p, d, t, rec) {
      Permissions.assertWrite(p, t);
      if (Rules.isClosed(t)) throw apiError('VALIDATION', 'งานปิดแล้ว');
      checkVersion(t, d, !!d.expectedVersion, rec);
      var note = d[field];
      var errs = Rules.validateClosure(note);
      if (errs.length) throw apiError('VALIDATION', errs[0]);
      var props = {}, intended = { status: target, completionNote: String(note).trim() };
      props[P.STATUS] = W.status(target);
      props[P.COMPLETION] = W.text(String(note).trim());
      props[P.CLOSED_AT] = W.date(nowIso());
      return { task: applyPatch(t, props, intended), before: t };
    });
  }

  var reopenTask = updateHandler(function (p, d, t, rec) {
    Permissions.assertWrite(p, t);
    if (!Rules.isClosed(t)) throw apiError('VALIDATION', 'งานยังไม่ได้ปิด');
    checkVersion(t, d, true, rec);
    if (String(d.reason || '').replace(/\s/g, '').length < cfg().PROGRESS_NOTE_MIN_CHARS) throw apiError('VALIDATION', 'ต้องระบุเหตุผลที่เปิดงานใหม่');
    appendNote(t, p, 'เปิดงานใหม่: ' + d.reason);
    var status = t.ownerId ? STATUS.OPEN : STATUS.INBOX;
    var props = {}, intended = { status: status };
    props[P.STATUS] = W.status(status);
    props[P.LAST_PROGRESS] = W.date(nowIso());
    props[P.CLOSED_AT] = W.date(null);
    return { task: applyPatch(t, props, intended), before: t };
  });

  var WRITES = {
    createTask: createTask,
    updateTask: updateTask,
    assignTask: assignTask,
    acknowledgeTask: acknowledgeTask,
    updateProgress: updateProgress,
    setWaiting: setWaiting,
    changeDueDate: dateChange(P.DUE, 'dueDate', 'Due Date'),
    changeFollowUpDate: dateChange(P.FOLLOW_UP, 'followUpDate', 'Follow-up Date'),
    completeTask: closeHandler(STATUS.DONE, 'completionNote'),
    cancelTask: closeHandler(STATUS.CANCELLED, 'reason'),
    reopenTask: reopenTask
  };

  var READS = {
    getBoard: function (p) { return getBoard(p); },
    getInsights: getInsights,
    getVersion: function () { return getVersion(); },
    markInboxSeen: function (p) { return markInboxSeen(p); },
    listTasks: listTasks,
    searchTasks: searchTasks,
    getTask: getTask,
    lookup: lookup,
    getRequestStatus: getRequestStatus,
    brandTasks: brandTasks,
    notifyFeed: notifyFeed,
    dueDigest: function (p) { return dueDigest(p); },
    similarTasks: similarTasks,
    saveDraft: Drafts.saveDraft,
    listDrafts: Drafts.listDrafts,
    getDraft: Drafts.getDraft,
    discardDraft: Drafts.discardDraft,
    syncLineIdentity: syncLineIdentity,
    whoami: function (p) { if (p.via !== 'session') throw apiError('FORBIDDEN', 'not allowed'); return { me: Auth.publicMe(p) }; }
  };

  // ---------- LINE Identities (D-117) ----------
  // gem-edge tells us when a LINE account is linked / unlinked; we mirror it into
  // the shared Notion "LINE Identities" DB (its id lives in Script Properties).
  // Delegate agent edge-line only; the member is the linked person (actAs).
  var LINE_OA_NAMES = ['ผู้ว่าฯ ชัดช่า', 'อาร์โนลด์'];
  function syncLineIdentity(p, d) {
    if (p.via !== 'agent' || p.agentId !== 'edge-line') throw apiError('FORBIDDEN', 'not allowed');
    var dbId = Config.prop('LINE_IDENTITIES_DB_ID');
    if (!dbId) return { skipped: 'not_configured' };
    var uid = String(d.lineUserId || '').trim();
    var oa = String(d.oaChannel || '');
    if (!/^U[0-9a-f]{32}$/i.test(uid) || LINE_OA_NAMES.indexOf(oa) === -1) throw apiError('VALIDATION', 'invalid line identity');
    // Filter by title / relation only and match the OA in code: a select filter on an
    // option that does not exist yet (first row of a new OA) can be rejected by Notion.
    function oaOf(pg) { var o = pg.properties && pg.properties['OA_Channel']; return (o && o.select && o.select.name) || ''; }
    function inOa(pages) { return pages.filter(function (pg) { return oaOf(pg) === oa; }); }
    function findByUser() { return inOa(NotionRepo.queryAll(dbId, { filter: { property: 'LINE_UserId', title: { equals: uid } } })); }
    // The directory is shared with other GEM bots and rows may already exist (e.g. the old
    // bot's row for the same person): never archive or overwrite anything, only fill blanks.
    if (d.op === 'remove') return { kept: true };
    var found = findByUser();
    var botId = String(d.botBasicId || '').trim().slice(0, 40);
    function txt(pg, k) { var v = pg.properties && pg.properties[k]; return ((v && v.rich_text) || []).map(function (x) { return x.plain_text || ''; }).join(''); }
    if (found.length) {
      var pg = found[0], upd = {};
      if (!(pg.properties['Member'] && (pg.properties['Member'].relation || []).length)) upd['Member'] = NotionRepo.W.rel(p.memberId);
      if (!txt(pg, 'Display_Name') && p.nickname) upd['Display_Name'] = NotionRepo.W.text(p.nickname);
      if (!txt(pg, 'Bot_Basic_ID') && botId) upd['Bot_Basic_ID'] = NotionRepo.W.text(botId);
      if (!Object.keys(upd).length) return { saved: true, unchanged: true };
      var r1 = NotionRepo.request('pages/' + pg.id, 'patch', { properties: upd });
      if (!r1.ok) throw apiError('UPSTREAM', 'บันทึก LINE Identities ไม่สำเร็จ', true);
      return { saved: true };
    }
    var props = {
      'LINE_UserId': NotionRepo.W.title(uid),
      'OA_Channel': NotionRepo.W.select(oa),
      'Member': NotionRepo.W.rel(p.memberId),
      'Display_Name': NotionRepo.W.text(p.nickname || ''),
      'Group?': NotionRepo.W.check(false)
    };
    if (botId) props['Bot_Basic_ID'] = NotionRepo.W.text(botId);
    var res = NotionRepo.request('pages', 'post', { parent: { database_id: dbId }, properties: props });
    if (!res.ok) throw apiError('UPSTREAM', 'บันทึก LINE Identities ไม่สำเร็จ', true);
    return { saved: true };
  }

  function handle(p, req) {
    if (READS[req.action]) return READS[req.action](p, req.data);
    if (WRITES[req.action]) return runWrite(p, req, WRITES[req.action]);
    throw apiError('VALIDATION', 'unknown action');
  }

  return { handle: handle, isKnown: function (a) { return !!(READS[a] || WRITES[a]); },
    workingSet: workingSet, bumpVersion: bumpVersion, _splitPieces: splitPieces,
    resetMemo: function () { memoRows = null; }, markDuplicates: markDuplicates, progressNotes: progressNotes };
})();
