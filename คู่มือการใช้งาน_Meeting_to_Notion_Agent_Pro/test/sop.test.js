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
