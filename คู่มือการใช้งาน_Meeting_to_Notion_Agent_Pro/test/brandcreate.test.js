'use strict';
// D-079: add Brand + Company + Contacts. Fake data only; Notion is simulated.
// Run: node "คู่มือการใช้งาน_Meeting_to_Notion_Agent_Pro/test/brandcreate.test.js"
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name + '\n    ' + (err.stack || err.message).split('\n').slice(0, 3).join('\n    ')); }
}

function load(existing, opts) {
  opts = opts || {};
  const calls = [];
  const ctx = {
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'NOTION_API_KEY' ? 'k' : null) }) },
  };
  vm.createContext(ctx);
  ['MeetingAnalyze.js', 'BrandCreate.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f }));
  let n = 0;
  ctx.maLog_ = () => {};
  ctx.notionFetch_ = (endpoint, method, payload) => {
    calls.push({ endpoint, method, payload });
    if (endpoint.endsWith('/query')) {
      return { results: existing.map((b, i) => ({ id: 'b' + i, properties: { Name: { title: [{ plain_text: b[0] }] }, 'Client Code': { rich_text: [{ plain_text: b[1] }] } } })), has_more: false };
    }
    if (method === 'PATCH') return opts.patchFail ? { object: 'error', message: 'x' } : { object: 'page', id: 'x' };
    const parent = payload.parent.database_id;
    if (opts.failContact && parent.startsWith('2e69dccd181d810b')) return { object: 'error', message: 'contact fail' };
    return { object: 'page', id: 'new' + (++n) };
  };
  return { ctx, calls };
}
const who = { memberId: 'm1', nickname: 'พีเอ็ม' };
const full = { brand: { name: 'แบรนด์ ตัวอย่าง', code: 'SMP' }, company: { name: 'บริษัท ตัวอย่าง จำกัด', taxId: '' }, contacts: [{ name: 'คุณสมมติ', method: 'Email', value: 'a@example.test' }, { name: 'คุณสมมติ สอง', method: 'Line', value: '0800000000' }] };

console.log('Meeting Agent — create brand (D-079)');

test('validates name, client code, company name, contact names before touching Notion', () => {
  const { ctx, calls } = load([]);
  assert.ok(ctx.meetingCreateBrand_({ brand: { name: '', code: 'AB' } }, who).error);
  assert.ok(ctx.meetingCreateBrand_({ brand: { name: 'x', code: 'a' } }, who).error);
  assert.ok(ctx.meetingCreateBrand_({ brand: { name: 'x', code: 'abc' } }, who).error, 'lowercase refused');
  assert.ok(ctx.meetingCreateBrand_({ brand: { name: 'x', code: 'ABCDEF' } }, who).error);
  assert.ok(ctx.meetingCreateBrand_({ brand: { name: 'x', code: 'AB' }, company: { name: ' ' } }, who).error);
  assert.ok(ctx.meetingCreateBrand_({ brand: { name: 'x', code: 'AB' }, contacts: [{ name: '' }] }, who).error);
  assert.strictEqual(calls.length, 0);
});

test('rejects duplicate name (ignoring spaces/case) and duplicate code', () => {
  const { ctx, calls } = load([['Brand  One', 'BO']]);
  const a = ctx.meetingCreateBrand_({ brand: { name: 'brandone', code: 'ZZ' } }, who);
  assert.strictEqual(a.ok, false); assert.strictEqual(a.duplicate, 'name');
  const b = ctx.meetingCreateBrand_({ brand: { name: 'Other', code: 'bo' } }, who);
  assert.ok(b.error);
  const c = ctx.meetingCreateBrand_({ brand: { name: 'Other', code: 'BO' } }, who);
  assert.strictEqual(c.duplicate, 'code');
  assert.ok(!calls.some(x => x.endpoint === 'pages'), 'nothing created');
});

test('full run: brand Active, company, contacts linked, profile Complete', () => {
  const { ctx, calls } = load([]);
  const r = ctx.meetingCreateBrand_(full, who);
  assert.strictEqual(r.ok, true); assert.strictEqual(r.profileStatus, 'Complete');
  assert.strictEqual(r.contacts.length, 2);
  const creates = calls.filter(c => c.endpoint === 'pages' && c.method === 'POST');
  const brand = creates[0].payload.properties;
  assert.strictEqual(brand['Active = Yes'].checkbox, true);
  assert.strictEqual(brand['Client Code'].rich_text[0].text.content, 'SMP');
  const email = creates[2].payload.properties, line = creates[3].payload.properties;
  assert.strictEqual(email['Email'].email, 'a@example.test'); assert.ok(!email['Phone']);
  assert.strictEqual(line['Phone'].phone_number, '0800000000'); assert.strictEqual(line['Preferred Contact Method'].select.name, 'Line');
  assert.strictEqual(email['Is Active'].checkbox, true);
  const patch = calls.filter(c => c.method === 'PATCH')[0];
  assert.strictEqual(patch.payload.properties['Profile Status'].select.name, 'Complete');
  assert.strictEqual(patch.payload.properties['Contacts'].relation.length, 2);
});

test('brand only (all later steps skipped) → Draft', () => {
  const { ctx } = load([]);
  const r = ctx.meetingCreateBrand_({ brand: full.brand }, who);
  assert.strictEqual(r.ok, true); assert.strictEqual(r.profileStatus, 'Draft');
});

test('existing company and contacts are linked, not recreated', () => {
  const { ctx, calls } = load([]);
  const r = ctx.meetingCreateBrand_({ brand: full.brand, company: { id: 'co1', name: 'c' }, contacts: [{ id: 'ct1', name: 'k' }] }, who);
  assert.strictEqual(r.profileStatus, 'Complete');
  assert.strictEqual(calls.filter(c => c.endpoint === 'pages' && c.method === 'POST').length, 1, 'only the brand');
  const p = calls.filter(c => c.method === 'PATCH')[0].payload.properties;
  assert.strictEqual(p['Companies'].relation[0].id, 'co1'); assert.strictEqual(p['Contacts'].relation[0].id, 'ct1');
});

test('partial failure is reported and stays Draft; retry with brandId creates only what failed', () => {
  const first = load([], { failContact: true });
  const r = first.ctx.meetingCreateBrand_(full, who);
  assert.strictEqual(r.ok, false); assert.strictEqual(r.profileStatus, 'Draft');
  assert.strictEqual(r.brand.id, 'new1'); assert.ok(r.company.ok);
  assert.strictEqual(JSON.stringify(r.contacts.map(c => c.ok)), '[false,false]');
  const retry = load([['Brand', 'XX']]);
  const r2 = retry.ctx.meetingCreateBrand_({ brandId: r.brand.id, company: { id: r.company.id, name: 'c' }, contacts: full.contacts }, who);
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(retry.calls.filter(c => c.endpoint === 'pages' && c.method === 'POST').length, 2, 'two contacts only');
});

test('Content Planner is asked to sync brands right away; missing setup or an error never fails the brand', () => {
  const a = load([]);
  assert.strictEqual(a.ctx.meetingCreateBrand_({ brand: full.brand }, who).plannerSync, 'not_configured');
  const b = load([]); const sent = [];
  const props = { CONTENT_PLANNER_API_URL: 'https://planner.example/exec', CONTENT_PLANNER_SERVICE_KEY: 'svc', NOTION_API_KEY: 'k' };
  b.ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || null }) };
  b.ctx.UrlFetchApp = { fetch: (u, o) => { sent.push(JSON.parse(o.payload)); return { getContentText: () => '{"success":true}' }; } };
  const r = b.ctx.meetingCreateBrand_({ brand: full.brand }, who);
  assert.strictEqual(r.plannerSync, 'ok'); assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sent)), [{ action: 'syncBrands', serviceKey: 'svc' }]);
  b.ctx.UrlFetchApp = { fetch: () => { throw new Error('down'); } };
  const r2 = b.ctx.meetingCreateBrand_({ brand: { name: 'อีกแบรนด์', code: 'ZZ' } }, who);
  assert.strictEqual(r2.plannerSync, 'failed'); assert.strictEqual(r2.ok, true);
});

console.log(failures ? failures + ' failed' : 'all passed');
process.exit(failures ? 1 : 0);
