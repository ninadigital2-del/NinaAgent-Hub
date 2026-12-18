'use strict';
// SOP Intelligence step 1 (probe). Fake Notion data only.
// Run: node "คู่มือการใช้งาน_Meeting_to_Notion_Agent_Pro/test/sop.test.js"
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message).split('\n').slice(0, 3).join('\n    ')); }
}

function load(notion, withKey) {
  const calls = [];
  const ctx = { PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'NOTION_API_KEY' && withKey !== false ? 'test-key' : null) }) } };
  ctx.notionFetch_ = (endpoint, method, payload) => { calls.push({ endpoint, method, payload }); return notion(endpoint, method, payload); };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'SopIntelligence.js'), 'utf8'), ctx);
  return { ctx, calls };
}
const T = s => [{ plain_text: s }];
const page = (id, title, status) => ({ id, properties: { Name: { type: 'title', title: T(title) }, Status: { status: { name: status } } } });
const fake = (endpoint) => {
  if (endpoint === 'search') return { object: 'list', results: [{ id: 'db1', title: T('Company-Level SOPs') }, { id: 'db2', title: T('Service Type SOPs') }, { id: 'db3', title: T('Brands') }] };
  if (endpoint === 'databases/db1/query') return { object: 'list', results: [page('p1', 'Pitching & Proposal SOP', 'Draft'), page('p2', 'Onboarding SOP', 'Active')], has_more: false };
  if (endpoint === 'databases/db2/query') return { object: 'list', results: [page('p3', 'Video SOP', 'Draft')], has_more: true };
  if (endpoint.indexOf('blocks/p1/children') === 0) return { object: 'list', results: [{ type: 'heading_2' }, { type: 'table' }] };
  return { object: 'error', code: 'object_not_found' };
};

console.log('SOP Intelligence — probe');

test('finds the SOP databases, counts rows and statuses, reads the Pitching body; skips non-SOP databases', () => {
  const { ctx, calls } = load(fake);
  const r = JSON.parse(JSON.stringify(ctx.sopProbe_()));   // plain objects (vm realm)
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.databases.map(d => d.title), ['Company-Level SOPs', 'Service Type SOPs']);
  assert.deepStrictEqual(r.databases[0].status, { Draft: 1, Active: 1 });
  assert.strictEqual(r.databases[1].moreRows, true);
  assert.deepStrictEqual(r.pitching, { found: true, bodyReadable: true, blocks: 2, hasTable: true });
  assert.ok(!calls.some(c => /db3/.test(c.endpoint)), 'Brands is not an SOP database');
});

test('read-only: only search, query and block reads — never a write', () => {
  const { ctx, calls } = load(fake);
  ctx.sopProbe_();
  calls.forEach(c => assert.ok(c.endpoint === 'search' || /\/query$/.test(c.endpoint) || /^blocks\/.+\/children/.test(c.endpoint), c.endpoint));
  assert.ok(!calls.some(c => c.method === 'PATCH' || c.method === 'DELETE'));
});

test('the answer carries no ids and no page text', () => {
  const { ctx } = load(fake);
  const text = JSON.stringify(ctx.sopProbe_());
  ['db1', 'db2', 'p1', 'p2', 'Pitching & Proposal SOP'].forEach(s => assert.ok(text.indexOf(s) === -1, 'leaked ' + s));
});

test('not shared → a clear message, not a crash', () => {
  const { ctx } = load(() => ({ object: 'list', results: [] }));
  const r = ctx.sopProbe_();
  assert.strictEqual(r.ok, false);
  assert.ok(/Connections/.test(r.message));
});

test('a database the integration cannot read is reported, the others still count', () => {
  const { ctx } = load(e => (e === 'databases/db2/query' ? { object: 'error', code: 'restricted_resource' } : fake(e)));
  const r = ctx.sopProbe_();
  assert.strictEqual(r.databases[0].readable, true);
  assert.strictEqual(r.databases[1].readable, false);
  assert.ok(/สิทธิ์/.test(r.databases[1].message));
});

test('no key / bad key are plain sentences', () => {
  assert.strictEqual(load(fake, false).ctx.sopProbe_().reason, 'NO_KEY');
  const r = load(() => ({ object: 'error', code: 'unauthorized' })).ctx.sopProbe_();
  assert.strictEqual(r.ok, false);
  assert.ok(/NOTION_API_KEY/.test(r.message));
});

if (failures) { console.log('\n' + failures + ' failed'); process.exit(1); }
console.log('\nAll tests passed.');

// ---------------- step 2: parse a SOP body (fake text only) ----------------
const blk = (type, text, extra) => Object.assign({ type, id: 'b' + Math.random(), [type]: { rich_text: [{ plain_text: text }] } }, extra || {});
const rowOf = cells => ({ type: 'table_row', table_row: { cells: cells.map(c => [{ plain_text: c }]) } });
const sopBlocks = () => [
  blk('paragraph', 'ข้อความนำ ไม่ใช้'),
  blk('heading_1', '3. Owner'), blk('paragraph', 'ไม่ใช้'),
  blk('heading_1', '4. Core Steps'),
  blk('heading_2', '4.1 Brief'), blk('numbered_list_item', 'ยืนยันโจทย์'), blk('numbered_list_item', 'ตกลงผู้รับผิดชอบ'),
  blk('heading_2', '4.2 Proposal'), blk('numbered_list_item', 'ทำ Deck'),
  blk('heading_1', '5. Critical Points'),
  blk('to_do', 'ตรวจ Scope'), blk('to_do', 'ตรวจตัวเลข'),
  blk('heading_1', '7. AI Task Recommendation — MVP'),
  blk('paragraph', 'อธิบายตาราง'),
  { type: 'table', id: 't1', table: { has_column_header: true }, rows: [
    rowOf(['Key', 'Suggested work', 'Trigger / Level', 'Destination', 'Role ที่เสนอ', 'Definition of Done']),
    rowOf(['X-01', 'ยืนยัน Brief', 'Core: new pitch', 'Task Hub', 'PM', 'ยืนยันแล้ว']),
    rowOf(['X-02', 'ประเมิน Go/No-go', 'Conditional: ต้องตัดสินใจ', 'Task Hub', 'PM', 'มีผลตัดสินใจ']),
    rowOf(['X-03', 'ผลิต Deck', 'optional: ถ้ามี', 'Production', 'Creative', 'Deck พร้อม']),
    rowOf(['', 'แถวไม่มี Key', 'Core', '', '', '']),
  ] },
  blk('heading_2', 'AI guardrails'),
  blk('bulleted_list_item', 'เสนอ 5–8 งาน'), blk('bulleted_list_item', 'ไม่สร้างงานเองโดยไม่ยืนยัน'),
  blk('heading_1', '8. Review'), blk('bulleted_list_item', 'ไม่ใช้ส่วนนี้'),
];

console.log('SOP Intelligence — parse body');

test('Core Steps are grouped by sub-heading; Critical Points and guardrails are lists', () => {
  const { ctx } = load(fake);
  const r = JSON.parse(JSON.stringify(ctx.sopParseBlocks_(sopBlocks())));
  assert.deepStrictEqual(r.coreSteps, [
    { title: '4.1 Brief', steps: ['ยืนยันโจทย์', 'ตกลงผู้รับผิดชอบ'] },
    { title: '4.2 Proposal', steps: ['ทำ Deck'] },
  ]);
  assert.deepStrictEqual(r.criticalPoints, ['ตรวจ Scope', 'ตรวจตัวเลข']);
  assert.deepStrictEqual(r.guardrails, ['เสนอ 5–8 งาน', 'ไม่สร้างงานเองโดยไม่ยืนยัน']);
});

test('the recipe table becomes rows with Core / Conditional / Optional levels; rows without a Key are dropped', () => {
  const { ctx } = load(fake);
  const r = JSON.parse(JSON.stringify(ctx.sopParseBlocks_(sopBlocks())));
  assert.deepStrictEqual(r.recipe.map(x => [x.key, x.level]), [['X-01', 'Core'], ['X-02', 'Conditional'], ['X-03', 'Optional']]);
  assert.deepStrictEqual(r.recipe[0], { key: 'X-01', name: 'ยืนยัน Brief', level: 'Core', trigger: 'Core: new pitch', destination: 'Task Hub', role: 'PM', doneWhen: 'ยืนยันแล้ว' });
  assert.deepStrictEqual(r.warnings, []);
});

test('a SOP without a recipe still parses and says so (Draft Service Type SOPs)', () => {
  const { ctx } = load(fake);
  const noRecipe = sopBlocks().filter(b => !(b.type === 'table'));
  const r = JSON.parse(JSON.stringify(ctx.sopParseBlocks_(noRecipe)));
  assert.strictEqual(r.recipe.length, 0);
  assert.ok(r.warnings.some(w => /Recipe/.test(w)));
  assert.strictEqual(r.coreSteps.length, 2);
});

test('an empty or odd page never throws', () => {
  const { ctx } = load(fake);
  const r = JSON.parse(JSON.stringify(ctx.sopParseBlocks_([])));
  assert.strictEqual(r.coreSteps.length, 0);
  assert.ok(r.warnings.length >= 2);
  assert.doesNotThrow(() => ctx.sopParseBlocks_([{ type: 'unsupported' }, null, {}].filter(Boolean)));
});

test('loader: pages through blocks, fetches table rows, stays read-only, reports Notion errors', () => {
  const calls = [];
  const { ctx } = load((endpoint) => {
    calls.push(endpoint);
    if (endpoint.indexOf('blocks/pg/children') === 0 && endpoint.indexOf('start_cursor') === -1)
      return { object: 'list', results: [blk('heading_1', '4. Core Steps'), { type: 'table', id: 'tb' }], has_more: true, next_cursor: 'c2' };
    if (endpoint.indexOf('start_cursor=c2') !== -1) return { object: 'list', results: [blk('heading_1', '5. Critical Points')], has_more: false };
    if (endpoint.indexOf('blocks/tb/children') === 0) return { object: 'list', results: [rowOf(['Key', 'Suggested work'])] };
    return { object: 'error', code: 'object_not_found' };
  });
  const ok = JSON.parse(JSON.stringify(ctx.sopLoadBlocks_('pg', 'k')));
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.blocks.length, 3);
  assert.strictEqual(ok.blocks[1].rows.length, 1);
  calls.forEach(c => assert.ok(/^blocks\/.+\/children/.test(c), c));
  const bad = JSON.parse(JSON.stringify(ctx.sopLoadBlocks_('missing', 'k')));
  assert.strictEqual(bad.ok, false);
  assert.ok(bad.message);
});
