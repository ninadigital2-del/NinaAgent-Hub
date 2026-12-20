'use strict';
// Lead Projects (D-076): fake Notion, no real data.  Run: node GEM_Capacity_Board/test/leadprojects.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const DIR = path.join(__dirname, '..');
let failures = 0;
function test(name, fn) { try { fn(); console.log('  ok - ' + name); } catch (e) { failures++; console.log('  FAIL - ' + name + '\n    ' + (e.stack || e.message)); } }

const LEAD = 'aaaa1111000000000000000000000001';
const page = (id, name, status, extra) => ({ id, object: 'page', last_edited_time: new Date().toISOString(), properties: Object.assign({
  'Project Name': { title: [{ plain_text: name }] },
  'Lead Status': { status: status ? { name: status } : null },
  Brand: { relation: [{ id: 'br1' }] }, Owner: { multi_select: [{ name: 'PM - ทดสอบ' }] },
  'Service Type': { relation: [{ id: 'st1' }] }, Contacts: { relation: [{ id: 'c1' }] }, 'Scope Item': { relation: [] } }, extra || {}) });

function load(pages, queryHits) {
  const calls = [];
  const ctx = { console, PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'k' }) } };
  ctx.notionFetch_ = (ep, method, payload) => {
    calls.push({ ep, method, payload: payload && JSON.parse(JSON.stringify(payload)) });
    if (ep.endsWith('/query')) {
      const f = JSON.stringify(payload.filter || {});
      if (f.indexOf('"equals":"-"') !== -1) return { results: queryHits || [] }; // normal-project lookup
      return { results: pages.filter(p => p.properties['Lead Status'].status), has_more: false };
    }
    if (method === 'GET') return pages.find(p => ep === 'pages/' + p.id) || { object: 'error', message: 'nf' };
    if (method === 'PATCH') { const p = pages.find(x => ep === 'pages/' + x.id); if (p) p.properties['Lead Status'] = { status: { name: payload.properties['Lead Status'].status.name } }; return { id: ep.slice(6) }; }
    return { object: 'error', message: 'unexpected' };
  };
  ctx.getNotionBrands_ = () => ({ ok: true, brands: [{ id: 'br1', name: 'แบรนด์ตัวอย่าง', contactIds: [] }] });
  ctx.createNotionProject_ = (...a) => { calls.push({ created: a }); return { ok: true, id: 'newproj' }; };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(DIR, 'LeadProjects.js'), 'utf8'), ctx);
  return { ctx, calls };
}

test('list: open leads + recent Won, sorted by stage, with brand name and Won flags', () => {
  const { ctx } = load([page('p1', 'Lead B', 'Lead - Planning'), page('p2', 'Lead A', 'Lead - Initial Brief'), page('p3', 'ชนะแล้ว', 'Won')],
    [page('n1', 'ชนะแล้ว', '', {})]);
  const r = ctx.getLeadProjects_();
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r.leads.map(l => l.name))), ['Lead A', 'Lead B', 'ชนะแล้ว']);
  assert.strictEqual(r.leads[0].brand, 'แบรนด์ตัวอย่าง');
  assert.strictEqual(r.leads[2].hasProject, true);
  assert.strictEqual(r.leads[2].needsQuote, true, 'normal project without Scope Item = no QT yet');
});

test('Won with no normal project yet: hasProject false', () => {
  const { ctx } = load([page('p3', 'ชนะแล้ว', 'Won')], []);
  assert.strictEqual(ctx.getLeadProjects_().leads[0].hasProject, false);
});

test('update status: only allowed values, only on a Lead', () => {
  const { ctx, calls } = load([page(LEAD, 'L', 'Lead - Planning'), page('bbbb1111000000000000000000000002', 'normal', '')]);
  assert.strictEqual(ctx.handleUpdateLeadStatus_({ pageId: LEAD, status: 'Hacked' }).ok, false);
  assert.strictEqual(ctx.handleUpdateLeadStatus_({ pageId: 'x', status: 'Won' }).ok, false);
  assert.strictEqual(ctx.handleUpdateLeadStatus_({ pageId: 'bbbb1111000000000000000000000002', status: 'Won' }).ok, false, 'normal project is not touched');
  assert.strictEqual(calls.filter(c => c.method === 'PATCH').length, 0);
  assert.strictEqual(ctx.handleUpdateLeadStatus_({ pageId: LEAD, status: 'Lead - Presented' }).ok, true);
  assert.strictEqual(calls.filter(c => c.method === 'PATCH').length, 1);
});

test('Won → create normal project (no Scope Item) once; Lead set to Won and kept', () => {
  const { ctx, calls } = load([page(LEAD, 'งานใหม่', 'Lead - Pending Decision')], []);
  const r = ctx.handleCreateProjectFromLead_({ pageId: LEAD });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.created, true);
  const made = calls.find(c => c.created).created;
  assert.deepStrictEqual(JSON.parse(JSON.stringify([made[0], made[1], made[2], made[3], made[4], made[5]])), ['งานใหม่', 'แบรนด์ตัวอย่าง', 'PM - ทดสอบ', [], 'st1', ['c1']]);
  assert.strictEqual(calls.filter(c => c.method === 'PATCH').length, 1);
  assert.strictEqual(calls.filter(c => c.ep === 'pages/' + LEAD && c.method === 'PATCH')[0].payload.properties['Lead Status'].status.name, 'Won');
});

test('already has a normal project: nothing created twice', () => {
  const { ctx, calls } = load([page(LEAD, 'งานใหม่', 'Won')], [page('n1', 'งานใหม่', '')]);
  const r = ctx.handleCreateProjectFromLead_({ pageId: LEAD });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.created, false);
  assert.strictEqual(calls.filter(c => c.created).length, 0);
});

test('Lost lead / normal project cannot be turned into a project', () => {
  const env = load([page(LEAD, 'x', 'Lost'), page('bbbb1111000000000000000000000002', 'normal', '')]);
  assert.strictEqual(env.ctx.handleCreateProjectFromLead_({ pageId: LEAD }).ok, false);
  assert.strictEqual(env.ctx.handleCreateProjectFromLead_({ pageId: 'bbbb1111000000000000000000000002' }).ok, false);
  assert.strictEqual(env.calls.filter(c => c.created).length, 0);
});

if (failures) { console.log(failures + ' failing'); process.exit(1); }
console.log('all passed');
