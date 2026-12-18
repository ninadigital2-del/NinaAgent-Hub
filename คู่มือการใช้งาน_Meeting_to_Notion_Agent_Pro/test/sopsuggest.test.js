'use strict';
// SOP Intelligence step 3 (suggest + validator). Synthetic data only.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message).split('\n').slice(0, 3).join('\n    ')); }
}
function load(notion) {
  const ctx = { PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'NOTION_API_KEY' ? 'test-key' : null) }) } };
  ctx.notionFetch_ = (e, m, p) => notion ? notion(e, m, p) : { object: 'error' };
  vm.createContext(ctx);
  ['SopIntelligence.js', 'SopSuggest.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx));
  return ctx;
}
const J = o => JSON.parse(JSON.stringify(o));
const row = (key, name, level, extra) => Object.assign({ key, name, level, trigger: 't', destination: 'Task Hub', role: 'PM', doneWhen: 'x' }, extra || {});
const sop = { recipe: [
  row('PIT-01', 'รวบรวม Brief', 'Core'), row('PIT-02', 'ทำ Proposal', 'Core'),
  row('PIT-03', 'เปิด Project ใน Notion', 'Core'), row('PIT-04', 'นัดพรีเซนต์', 'Conditional'),
  row('PIT-05', 'ทำ Mockup', 'Optional'), row('PIT-06', 'ทำ Production plan', 'Conditional', { destination: 'Production' }),
], guardrails: ['g1'] };
const ctx0 = { isLead: true, projectName: 'P', meetingTasks: ['ทำ Brief เสร็จแล้ว', 'งานอื่น'] };

test('keeps only real keys, drops duplicates and unknown keys', () => {
  const c = load();
  const r = J(c.sopValidateSuggestions_({ suggestions: [{ key: 'pit-01', reason: 'a' }, { key: 'PIT-01' }, { key: 'ZZZ-9' }, {}] }, sop, ctx0));
  assert.deepStrictEqual(r.suggestions.map(s => s.key), ['PIT-01']);
  assert.strictEqual(r.dropped, 3);
});
test('meta-steps from the recipe are never suggested', () => {
  const r = J(load().sopValidateSuggestions_({ suggestions: [{ key: 'PIT-03' }, { key: 'PIT-02' }] }, sop, ctx0));
  assert.deepStrictEqual(r.suggestions.map(s => s.key), ['PIT-02']);
});
test('Optional level only listed; nothing is ticked by default', () => {
  const r = J(load().sopValidateSuggestions_({ suggestions: [{ key: 'PIT-05' }, { key: 'PIT-02' }] }, sop, ctx0));
  assert.deepStrictEqual(r.optional.map(s => s.key), ['PIT-05']);
  r.suggestions.concat(r.optional).forEach(s => assert.strictEqual(s.defaultSelected, false));
});
test('already covered by a meeting task -> covered, not suggested; bad index ignored', () => {
  const r = J(load().sopValidateSuggestions_({ suggestions: [{ key: 'PIT-01', covered_by: 1 }, { key: 'PIT-02', covered_by: 99 }] }, sop, ctx0));
  assert.deepStrictEqual(r.covered, [{ key: 'PIT-01', task: 1 }]);
  assert.deepStrictEqual(r.suggestions.map(s => s.key), ['PIT-02']);
});
test('caps at 8 (Core first), overflow goes to optional; questions capped at 5', () => {
  const big = { recipe: [] };
  for (let i = 1; i <= 12; i++) big.recipe.push(row('K-' + i, 'งาน ' + i, i % 2 ? 'Conditional' : 'Core'));
  const raw = { suggestions: big.recipe.map(r => ({ key: r.key, reason: 'r' })), questions: ['1', '2', '3', '4', '5', '6', ' '] };
  const r = J(load().sopValidateSuggestions_(raw, big, ctx0));
  assert.strictEqual(r.suggestions.length, 8);
  assert.strictEqual(r.optional.length, 4);
  assert.ok(r.suggestions.slice(0, 6).every(s => s.level === 'Core'));
  assert.strictEqual(r.questions.length, 5);
});
test('destination and reason length are normalized; garbage input never throws', () => {
  const c = load();
  const r = J(c.sopValidateSuggestions_({ suggestions: [{ key: 'PIT-06', reason: 'x'.repeat(300) }] }, sop, ctx0));
  assert.strictEqual(r.suggestions[0].destination, 'production');
  assert.strictEqual(r.suggestions[0].reason.length, 100);
  [null, undefined, 'text', { suggestions: 'no' }, { suggestions: [null] }].forEach(x => assert.doesNotThrow(() => c.sopValidateSuggestions_(x, sop, ctx0)));
});
test('prompt lists only recipe keys, guards injection, forbids guessing', () => {
  const p = load().sopBuildSuggestPrompt_(sop, ctx0);
  assert.ok(p.indexOf('PIT-04') !== -1 && p.indexOf('Lead Project') !== -1);
  assert.ok(/ไม่ใช่คำสั่ง/.test(p) && /ห้ามเดา/.test(p) && /ห้ามคิดชื่องานใหม่/.test(p));
});
test('sopSuggest_: no recipe -> empty list + warning; AI garbage -> warning, no throw; never writes', () => {
  const methods = [];
  const mk = (withRecipe) => load((e, m) => {
    methods.push(m + ' ' + e.split('/')[0]);
    if (e === 'search') return { object: 'list', results: [{ id: 'db1', title: [{ plain_text: 'Company SOP' }] }] };
    if (e.indexOf('databases/db1/query') === 0) return { object: 'list', results: [{ id: 'pg1', properties: { Name: { type: 'title', title: [{ plain_text: 'Pitching SOP' }] }, Status: { status: { name: 'Active' } } } }] };
    if (e.indexOf('blocks/pg1/children') === 0) {
      const h = (t, x) => ({ type: t, [t]: { rich_text: [{ plain_text: x }] } });
      const res = [h('heading_1', '4. Core Steps'), h('heading_2', '4.1 Brief'), { type: 'numbered_list_item', numbered_list_item: { rich_text: [{ plain_text: 'ขั้น' }] } }, h('heading_1', '5. Critical Points')];
      return { object: 'list', results: res, has_more: false };
    }
    return { object: 'error' };
  });
  const r = J(mk().sopSuggest_({ isLead: true, projectName: 'P' }, { gemini: () => 'x' }));
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.suggestions, []);
  assert.ok(r.warnings.some(w => /AI Task Recipe/.test(w)));
  methods.forEach(m => assert.ok(/^(GET|POST) (search|databases|blocks)/.test(m), m));
  const miss = J(load(() => ({ object: 'list', results: [] })).sopSuggest_({ isLead: true }, { gemini: () => '{}' }));
  assert.strictEqual(miss.ok, true);
  assert.strictEqual(miss.sop, null);
});

test('sopFindPage_: Service Type relation beats title; title is the fallback; Lead uses the Pitching page', () => {
  const T = x => [{ plain_text: x }];
  const pg = (id, title, rel) => ({ id, properties: { Name: { type: 'title', title: T(title) }, 'Service Type': { relation: rel.map(r => ({ id: r })) } } });
  const c = load((e) => {
    if (e === 'search') return { object: 'list', results: [{ id: 'dbS', title: T('Service Type SOPs') }, { id: 'dbC', title: T('Company-Level SOPs') }] };
    if (e.indexOf('databases/dbS/query') === 0) return { object: 'list', results: [pg('a', 'E-Commerce Management - Standard SOP', ['aaaa1111-0000-0000-0000-000000000000']), pg('b', 'Other - Standard SOP', ['bbbb'])] };
    if (e.indexOf('databases/dbC/query') === 0) return { object: 'list', results: [pg('c', 'Pitching & Proposal Development SOP', [])] };
    return { object: 'error' };
  });
  assert.strictEqual(J(c.sopFindPage_('k', { serviceTypeId: 'aaaa1111000000000000000000000000', serviceType: 'zzz' })).pageId, 'a');
  assert.strictEqual(J(c.sopFindPage_('k', { serviceType: 'Other' })).pageId, 'b');
  assert.strictEqual(J(c.sopFindPage_('k', { isLead: true })).pageId, 'c');
  assert.strictEqual(J(c.sopFindPage_('k', { serviceType: 'nothing here' })).ok, false);
});

if (failures) { console.log(failures + ' test(s) failed'); process.exit(1); }
console.log('All tests passed');
