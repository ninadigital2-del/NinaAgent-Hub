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

// ============================================================
// Step 2: read one SOP page body and turn it into a structure (read-only)
// ============================================================
// Reads the page's blocks (and the rows of its tables) and returns:
//   coreSteps      [{ title, steps[] }]   from "Core Steps" (one group per sub-heading)
//   criticalPoints [text]                 from "Critical Points" (check-list)
//   recipe         [{ key, name, level, trigger, destination, role, doneWhen }]
//                  from the "AI Task Recommendation" table; level = Core | Conditional | Optional
//   guardrails     [text]                 from the "AI guardrails" list under that section
//   warnings       [text]                 what is missing (e.g. a Draft SOP with no recipe yet)
// Nothing here writes to Notion. The page text is returned to the caller only;
// it is never logged. Step 3 (prompt + validator) consumes this structure.

const SOP_MAX_PAGES = 5;          // 5 x 100 blocks
const SOP_MAX_TABLE_FETCHES = 6;

function sopLoadBlocks_(pageId, key) {
  const out = [];
  let cursor = null, pages = 0, tableFetches = 0, truncated = false;
  do {
    const q = 'blocks/' + pageId + '/children?page_size=100' + (cursor ? '&start_cursor=' + cursor : '');
    const res = notionFetch_(q, 'GET', null, key);
    if (!res || res.object === 'error' || !Array.isArray(res.results)) {
      return { ok: false, message: sopNotionMessage_(res), blocks: out, truncated: truncated };
    }
    res.results.forEach(function (b) {
      if (b.type === 'table' && tableFetches < SOP_MAX_TABLE_FETCHES) {
        tableFetches++;
        const rows = notionFetch_('blocks/' + b.id + '/children?page_size=100', 'GET', null, key);
        b.rows = (rows && Array.isArray(rows.results)) ? rows.results : [];
      }
      out.push(b);
    });
    cursor = res.has_more ? res.next_cursor : null;
    pages++;
    if (cursor && pages >= SOP_MAX_PAGES) { truncated = true; cursor = null; }
  } while (cursor);
  return { ok: true, blocks: out, truncated: truncated };
}

function sopText_(block) {
  const body = block && block[block.type];
  return sopPlainTitle_(body && body.rich_text).replace(/\s+/g, ' ').trim();
}

function sopSection_(text) {
  const t = String(text || '').toLowerCase();
  if (/core steps|ขั้นตอนหลัก/.test(t)) return 'core';
  if (/critical points|จุดสำคัญ|จุดควบคุม/.test(t)) return 'critical';
  if (/ai task recommendation|task recipe/.test(t)) return 'recipe';
  return 'other';
}

function sopLevel_(text) {
  const m = /^\s*(core|conditional|optional)\b/i.exec(String(text || ''));
  return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : '';
}

function sopColumnMap_(headerCells) {
  const map = {};
  headerCells.forEach(function (h, i) {
    const t = String(h || '').toLowerCase();
    if (/^key$|task key/.test(t)) map.key = i;
    else if (/suggested work|task name|งานที่แนะนำ/.test(t)) map.name = i;
    else if (/trigger|level/.test(t)) map.trigger = i;
    else if (/destination|ปลายทาง/.test(t)) map.destination = i;
    else if (/role|owner/.test(t)) map.role = i;
    else if (/definition of done|\bdod\b/.test(t)) map.doneWhen = i;
  });
  return map;
}

function sopRowCells_(row) {
  const cells = (row && row.table_row && row.table_row.cells) || [];
  return cells.map(function (c) { return sopPlainTitle_(c).replace(/\s+/g, ' ').trim(); });
}

function sopParseBlocks_(blocks) {
  const r = { coreSteps: [], criticalPoints: [], recipe: [], guardrails: [], warnings: [] };
  let section = 'other', group = null, inGuardrails = false;

  (blocks || []).forEach(function (b) {
    const text = sopText_(b);
    if (b.type === 'heading_1') {
      section = sopSection_(text); group = null; inGuardrails = false;
      return;
    }
    if (b.type === 'heading_2' || b.type === 'heading_3') {
      if (section === 'core') { group = { title: text, steps: [] }; r.coreSteps.push(group); }
      else if (section === 'recipe') { inGuardrails = /guardrail/i.test(text); }
      return;
    }
    const isItem = b.type === 'numbered_list_item' || b.type === 'bulleted_list_item' || b.type === 'to_do';
    if (section === 'core' && isItem && text) {
      if (!group) { group = { title: 'ทั่วไป', steps: [] }; r.coreSteps.push(group); }
      group.steps.push(text);
    } else if (section === 'critical' && isItem && text) {
      r.criticalPoints.push(text);
    } else if (section === 'recipe' && inGuardrails && isItem && text) {
      r.guardrails.push(text);
    } else if (section === 'recipe' && b.type === 'table' && Array.isArray(b.rows) && b.rows.length > 1) {
      const rows = b.rows.map(sopRowCells_);
      const map = sopColumnMap_(rows[0]);
      if (map.key === undefined || map.name === undefined) return;
      rows.slice(1).forEach(function (cells) {
        const key = cells[map.key] || '';
        if (!key) return;
        const trig = map.trigger !== undefined ? cells[map.trigger] : '';
        r.recipe.push({
          key: key,
          name: cells[map.name] || '',
          level: sopLevel_(trig),
          trigger: trig || '',
          destination: map.destination !== undefined ? cells[map.destination] || '' : '',
          role: map.role !== undefined ? cells[map.role] || '' : '',
          doneWhen: map.doneWhen !== undefined ? cells[map.doneWhen] || '' : '',
        });
      });
    }
  });

  if (!r.coreSteps.length) r.warnings.push('ไม่พบหัวข้อ Core Steps');
  if (!r.criticalPoints.length) r.warnings.push('ไม่พบ Critical Points');
  if (!r.recipe.length) r.warnings.push('ยังไม่มี AI Task Recipe — ใช้ Core Steps เป็นแนวทางเท่านั้น');
  return r;
}

// One call for the caller: load a page and parse it.
function sopReadStructure_(pageId, key) {
  const loaded = sopLoadBlocks_(pageId, key);
  if (!loaded.ok) return { ok: false, message: loaded.message };
  const parsed = sopParseBlocks_(loaded.blocks);
  if (loaded.truncated) parsed.warnings.push('SOP ยาวเกิน 500 บล็อก — อ่านเฉพาะส่วนแรก');
  parsed.ok = true;
  return parsed;
}
