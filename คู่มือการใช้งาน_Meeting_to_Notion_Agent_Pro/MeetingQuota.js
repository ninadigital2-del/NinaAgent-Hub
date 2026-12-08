// ==========================================
// MeetingQuota.js -- QT line quota for the Task Hub tab (D-050 / D-056 / D-057)
// ==========================================
// Numbers are READ from the Scope Baseline formulas, never computed here:
//   Retainer    (Target / เดือน): เป้าเดือนนี้, แผนเดือนนี้  (current month only)
//   Deliverable (Target รวม)    : Target รวม, MEETING_QUOTA_DELIVERABLE_USED
// The formulas count every task of every Project linked to the line (not
// Project Management / Operation; sub-items instead of their parent), so the
// page adds the rows it is about to create on top of these numbers.
//
// Formula values come from the page-property endpoint: a page object's
// formula over relations with more than 25 pages can be wrong.

// D-057: Task Count counts tasks not Done yet too (COO checked in Notion 2026-12-08),
// so "left" = Target รวม − Task Count; ส่งแล้วสะสม would ignore work already planned.
const MEETING_QUOTA_DELIVERABLE_USED = 'Task Count';
const MEETING_QUOTA_FORMULAS = ['เป้าเดือนนี้', 'แผนเดือนนี้', 'Task Count', 'ส่งแล้วสะสม'];
const MEETING_QUOTA_MAX_LINES = 12;

function meetingIsNotionId_(id) { return /^[0-9a-f-]{32,36}$/i.test(String(id || '')); }

/**
 * data = { projectId } -> the lines linked to that Project now, or
 *        { scopeItemIds:[...] } -> those lines (new project / lines changed on the page).
 * @return {{ok:boolean, scopeItemIds?:string[], lines?:Object[], error?:string}}
 */
function meetingQuota_(data) {
  data = data || {};
  const key = meetingNotionKey_();
  let ids;
  if (Array.isArray(data.scopeItemIds)) {
    ids = data.scopeItemIds.filter(meetingIsNotionId_);
  } else {
    if (!meetingIsNotionId_(data.projectId)) return { ok: false, error: 'ไม่พบ Project' };
    const proj = notionFetch_('pages/' + data.projectId, 'GET', null, key);
    if (!proj || proj.object === 'error') return { ok: false, error: 'อ่าน Project ไม่ได้' };
    const rel = (proj.properties && proj.properties['Scope Item'] && proj.properties['Scope Item'].relation) || [];
    ids = rel.map(function(r) { return r.id; });
  }
  ids = ids.filter(function(id, i) { return ids.indexOf(id) === i; }).slice(0, MEETING_QUOTA_MAX_LINES);
  if (!ids.length) return { ok: true, scopeItemIds: [], lines: [] };

  const pages = meetingNotionGetAll_(ids.map(function(id) { return 'pages/' + id; }), key);
  const lines = [];
  const formulaCalls = [];
  pages.forEach(function(pg, i) {
    if (!pg || pg.object === 'error' || !pg.properties) return;
    const props = pg.properties;
    const line = {
      id: ids[i],
      item: meetingPlain_(props['Item'] && props['Item'].title),
      itemType: (props['Item Type'] && props['Item Type'].select && props['Item Type'].select.name) || '',
      qtNo: meetingPlain_(props['QT No.'] && props['QT No.'].rich_text),
      lineNo: meetingPlain_(props['Line No.'] && props['Line No.'].rich_text),
      monthTarget: null, monthPlanned: null, totalTarget: meetingNum_(props['Target รวม']), totalUsed: null,
      projectCount: ((props['Projects'] && props['Projects'].relation) || []).length,
      closed: !!(props['Closed (Override)'] && props['Closed (Override)'].checkbox),
    };
    line._f = {};
    MEETING_QUOTA_FORMULAS.forEach(function(name) {
      if (props[name] && props[name].id) {
        line._f[name] = formulaCalls.length;
        formulaCalls.push('pages/' + ids[i] + '/properties/' + encodeURIComponent(props[name].id));
      }
    });
    lines.push(line);
  });
  const values = meetingNotionGetAll_(formulaCalls, key).map(meetingFormulaNumber_);
  lines.forEach(function(line) {
    const v = function(name) { return name in line._f ? values[line._f[name]] : null; };
    if (line.itemType === 'Retainer') {
      line.monthTarget = v('เป้าเดือนนี้');
      line.monthPlanned = v('แผนเดือนนี้');
    } else if (line.itemType === 'Deliverable') {
      line.totalUsed = v(MEETING_QUOTA_DELIVERABLE_USED);
    }
    delete line._f;
  });
  return { ok: true, scopeItemIds: ids, lines: lines };
}

/** GET several Notion endpoints at once. Each result is the parsed body or null. */
function meetingNotionGetAll_(endpoints, key) {
  if (!endpoints.length) return [];
  const reqs = endpoints.map(function(ep) {
    return { url: 'https://api.notion.com/v1/' + ep, method: 'get', muteHttpExceptions: true,
      headers: { 'Authorization': 'Bearer ' + key, 'Notion-Version': '2022-06-28' } };
  });
  return UrlFetchApp.fetchAll(reqs).map(function(res) {
    try { return JSON.parse(res.getContentText()); } catch (e) { return null; }
  });
}

function meetingPlain_(rich) {
  return (rich || []).map(function(t) { return t.plain_text || ''; }).join('').trim();
}

function meetingNum_(prop) {
  return prop && typeof prop.number === 'number' ? prop.number : null;
}

/** A page-property reply for a formula -> number, or null when it is not a number. */
function meetingFormulaNumber_(res) {
  const f = res && res.object === 'property_item' && res.formula;
  if (!f) return null;
  if (f.type === 'number' && typeof f.number === 'number') return f.number;
  if (f.type === 'string' && f.string !== null && f.string !== '' && !isNaN(Number(f.string))) return Number(f.string);
  return null;
}

/** Existing Project, lines changed on the review page: set its Scope Item relation. */
function meetingSetProjectScope_(projectId, scopeItemIds, key) {
  const ids = (scopeItemIds || []).filter(meetingIsNotionId_);
  const r = notionFetch_('pages/' + projectId, 'PATCH',
    { properties: { 'Scope Item': { relation: ids.map(function(id) { return { id: id }; }) } } }, key);
  return !!r && r.object !== 'error';
}
