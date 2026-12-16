// ============================================================
// SOP Intelligence — step 1: read-only probe (D-068 / D-075)
// ============================================================
// Answers ONE question before any feature is built: can this project's Notion
// integration see the SOP databases and read a SOP page body?
// Read-only. Uses Notion search, so no database id is stored in the repo.
// The answer carries titles and counts only — no ids, no page text, no keys.
// Called from Auth.js (sopProbe), which checks the Task Hub login first.

const SOP_PROBE_MAX_DBS = 10;

function sopProbe_() {
  const key = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
  if (!key) return { ok: false, reason: 'NO_KEY', message: 'ยังไม่ได้ตั้ง NOTION_API_KEY ใน Script Properties' };

  const found = notionFetch_('search', 'POST', { query: 'SOP', filter: { property: 'object', value: 'database' }, page_size: 50 }, key);
  if (!found || found.object === 'error' || !Array.isArray(found.results)) {
    return { ok: false, reason: 'SEARCH_FAILED', message: sopNotionMessage_(found) };
  }

  const dbs = [];
  let pitching = { found: false, bodyReadable: false, blocks: 0, hasTable: false };
  found.results.filter(function (d) { return /sop/i.test(sopPlainTitle_(d.title)); }).slice(0, SOP_PROBE_MAX_DBS).forEach(function (d) {
    const q = notionFetch_('databases/' + d.id + '/query', 'POST', { page_size: 100 }, key);
    if (!q || q.object === 'error' || !Array.isArray(q.results)) {
      dbs.push({ title: sopPlainTitle_(d.title), readable: false, message: sopNotionMessage_(q) });
      return;
    }
    const status = {};
    q.results.forEach(function (p) {
      const s = sopPropName_(p.properties && p.properties.Status);
      status[s] = (status[s] || 0) + 1;
      if (!pitching.found && /pitch/i.test(sopPageTitle_(p))) {
        pitching = sopReadBody_(p.id, key);
      }
    });
    dbs.push({ title: sopPlainTitle_(d.title), readable: true, rows: q.results.length, moreRows: !!q.has_more, status: status });
  });

  return { ok: dbs.length > 0, databases: dbs, pitching: pitching,
    message: dbs.length ? '' : 'ไม่พบฐานข้อมูล SOP ที่แชร์ให้ integration — เช็ก Connections ของหน้า SOP Library' };
}

// First page of blocks only: enough to prove the body is readable.
function sopReadBody_(pageId, key) {
  const b = notionFetch_('blocks/' + pageId + '/children?page_size=100', 'GET', null, key);
  if (!b || b.object === 'error' || !Array.isArray(b.results)) return { found: true, bodyReadable: false, blocks: 0, hasTable: false };
  return { found: true, bodyReadable: true, blocks: b.results.length, hasTable: b.results.some(function (x) { return x.type === 'table'; }) };
}

function sopPlainTitle_(arr) { return (arr || []).map(function (t) { return t && t.plain_text || ''; }).join(''); }
function sopPageTitle_(page) {
  const props = (page && page.properties) || {};
  for (const k in props) if (props[k] && props[k].type === 'title') return sopPlainTitle_(props[k].title);
  return '';
}
function sopPropName_(p) {
  const v = p && (p.status || p.select);
  return (v && v.name) || '(ว่าง)';
}
function sopNotionMessage_(res) {
  const code = res && res.code;
  if (code === 'unauthorized') return 'NOTION_API_KEY ไม่ถูกต้องหรือหมดอายุ';
  if (code === 'object_not_found' || code === 'restricted_resource') return 'integration ยังไม่ได้รับสิทธิ์เข้าฐานนี้';
  return 'อ่านจาก Notion ไม่สำเร็จ' + (code ? ' (' + code + ')' : '');
}
