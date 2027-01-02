'use strict';
// PH-8 step 1: the read-only inventory (13 §18.2a, T35). Fake names and rows only.
// Run with: node GEM_Capacity_Board/test/inventory.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..');
let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}
const pad = n => String(n).padStart(2, '0');
const ctx = {
  console,
  Utilities: { formatDate: d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
};
vm.createContext(ctx);
fs.readdirSync(DIR).filter(f => f.endsWith('.js')).forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f }));

const HEADER = ['Check', '', 'Hr', 'Day', 'วันที่ส่งงาน', 'No', 'ช่วงเวลา', ' ประเภทงาน', 'จำนวน', 'Job No.', 'แบรนด์', 'ชื่อชิ้นงาน', 'เจ้าของงาน', 'ลิงก์บรีฟ'];
const row = (check, day, job, name, extra) => Object.assign(['', '', 1, '', day, '', '', 'Artwork', 1, job, 'BR', name, 'PM-A', ''], extra || {}).map((v, i) => i === 0 ? check : v);
const TODAY = new Date(2026, 11, 25);
const MEMBERS = { 'มด': 'm-1', '~มด': 'm-1', 'ก้อง': 'm-2', '~ก้อง': 'm-2' };

function build(sheets, notion) {
  return ctx.ph8Build_(Object.keys(sheets), p => ({ header: HEADER, rows: sheets[p] }), (jobs, names) => {
    const out = {}; jobs.forEach(j => { if (notion[j]) out[j] = notion[j]; });
    names.forEach(n => { const k = 'n:' + ctx.ph8Key_(n); if (notion[k]) out[k] = notion[k]; }); return out;
  }, MEMBERS, TODAY);
}

test('only open rows with a name count; Done, Cancelled and blank template rows are left out', () => {
  const r = build({ 'มด': [row('Done', '2026-12-20', 'J1', 'งาน A'), row('Cancelled', '2026-12-20', 'J2', 'งาน B'),
    row('Not Start', '', '', ''), row('Not Start', '2026-12-26', 'J3', 'งาน C')] }, {});
  assert.strictEqual(r.summary.openRows, 1);
  assert.strictEqual(r.jobs.length, 1);
  assert.strictEqual(r.jobs[0].dest, 'create');
});

test('rows of one job become one job; state = latest row; Scheduled Date = first upcoming day; Hr summed', () => {
  const r = build({ 'มด': [row('In Progress', '2026-12-22', 'J9', 'โพสต์ X'), row('Not Start', '2026-12-29', 'J9', 'โพสต์ X (ทำต่อ)'),
    row('Not Start', '2026-12-26', 'J9', 'โพสต์ X')] }, { J9: [{ url: 'https://notion.example/p1', status: 'In progress', graphic: 'มด' }] });
  assert.strictEqual(r.jobs.length, 1);
  const j = r.jobs[0];
  assert.deepStrictEqual([j.dest, j.count, j.state, j.scheduled, j.hr, j.first, j.last], ['merge', 3, 'Not Start', '2026-12-26', 3, '2026-12-22', '2026-12-29']);
  assert.strictEqual(j.notionUrl, 'https://notion.example/p1');
});

test('no Job No.: rows group by name (ทำต่อ / แก้ suffix ignored); no Notion match = create', () => {
  const r = build({ 'ก้อง': [row('Not Start', '2026-12-24', '', 'Content Snack'), row('Not Start', '2026-12-26', '', 'Content Snack (ทำต่อ)')] }, {});
  assert.strictEqual(r.jobs.length, 1);
  assert.strictEqual(r.jobs[0].dest, 'create');
});

test('sheet AUTO- codes never match Notion: the exact task name does (spaces ignored)', () => {
  const r = build({ 'มด': [row('Not Start', '2026-12-26', 'AUTO-BR-1A2B', 'KV  Design'), row('Not Start', '2026-12-27', 'AUTO-BR-1A2B', 'KV Design (ทำต่อ)')] },
    { 'n:kvdesign': [{ url: 'https://notion.example/kv', status: 'Not started', graphic: 'มด' }] });
  assert.deepStrictEqual([r.jobs[0].dest, r.jobs[0].matchedBy, r.jobs[0].notionUrl], ['merge', 'ชื่องาน', 'https://notion.example/kv']);
});

test('leave / meeting rows are not moved and say why', () => {
  const r = build({ 'มด': [row('Not Start', '2026-12-24', '', 'ลาป่วยค่ะ'), row('Not Start', '2026-12-24', '', 'ประชุมทีม'),
    row('Not Start', '2026-12-24', '', 'Meeting Team'), row('Not Start', '2026-12-24', '', 'หยุด'), row('Not Start', '2026-12-24', '', 'ไปโรงงาน X')] }, {});
  assert.strictEqual(r.jobs.length, 0);
  assert.strictEqual(r.skipped.length, 5);
  assert.strictEqual(r.summary.perPerson['มด'].skip, 5);
});

test('PM decides: stale, Done in Notion, other graphic in Notion, two Notion tasks, unknown person', () => {
  const r = build({
    'มด': [row('Not Start', '2026-10-01', 'J1', 'เก่า'), row('Not Start', '2026-12-26', 'J2', 'ปิดแล้ว'),
      row('Not Start', '2026-12-26', 'J3', 'คนอื่น'), row('Not Start', '2026-12-26', 'J4', 'ซ้ำ')],
    'โอ๊ต': [row('Not Start', '2026-12-26', 'J5', 'ไม่รู้จัก')] },
  { J1: [{ url: 'u1', status: 'Not started', graphic: 'มด' }], J2: [{ url: 'u2', status: 'Done', graphic: 'มด' }],
    J3: [{ url: 'u3', status: 'Not started', graphic: 'ก้อง' }], J4: [{ url: 'a', status: 'Not started', graphic: '' }, { url: 'b', status: 'Not started', graphic: '' }],
    J5: [{ url: 'u5', status: 'Not started', graphic: '' }] });
  const by = Object.fromEntries(r.jobs.map(j => [j.job, j]));
  assert.ok(r.jobs.filter(j => j.job !== 'J1').every(j => j.dest === 'review'));
  assert.deepStrictEqual([by.J1.dest, by.J1.proposed], ['stale', 'skip'], 'over 30 days: proposed not moved, as one group');
  assert.match(by.J1.reason, /ค้างเกิน 30 วัน น่าจะลืมปิด · ถ้ายังทำอยู่ให้ย้าย \(รวมเข้างานใน Notion\)/);
  assert.strictEqual(r.summary.stale, 1);
  assert.strictEqual(r.summary.perPerson['มด'].stale, 1);
  assert.match(by.J2.reason, /Notion ปิดแล้ว/);
  assert.match(by.J3.reason, /กราฟิกคนอื่น/);
  assert.match(by.J4.reason, /2 งานใน Notion/);
  assert.match(by.J5.reason, /หาชื่อ "โอ๊ต"/);
});

test('T35: every open row has exactly one destination (missed = 0); a sheet that cannot be read is reported', () => {
  const r = ctx.ph8Build_(['มด', 'ก้อง'], p => { if (p === 'ก้อง') throw new Error('no access'); return { header: HEADER,
    rows: [row('Not Start', '2026-12-26', 'J1', 'A'), row('Not Start', '2026-12-27', 'J1', 'A'), row('Not Start', '2026-12-26', '', 'ลาค่ะ'), row('Revise', '2026-12-26', '', 'B')] }; },
  () => ({}), MEMBERS, TODAY);
  assert.strictEqual(r.summary.openRows, 4);
  assert.strictEqual(r.summary.missedRows, 0);
  assert.strictEqual(JSON.stringify(r.summary.errors), JSON.stringify(['ก้อง: no access']));
});

test('column positions come from the header row when a sheet has extra columns', () => {
  const header = ['Check', '', 'Hr', 'Day', 'วันที่ส่งงาน', 'No', 'ช่วงเวลา', 'ประเภทงาน', 'จำนวน', 'X', 'Job No.', 'แบรนด์', 'ชื่อชิ้นงาน', 'เจ้าของงาน'];
  const r = ctx.ph8Build_(['มด'], () => ({ header, rows: [['Not Start', '', 2, '', '2026-12-26', '', '', 'Artwork', 1, 'junk', 'J7', 'BR', 'งาน Y', 'PM']] }),
    () => ({}), MEMBERS, TODAY);
  assert.deepStrictEqual([r.jobs[0].job, r.jobs[0].name, r.jobs[0].hr], ['J7', 'งาน Y', 2]);
});

test('review state from AD_REVIEW_QUEUE: Job No. + graphic (+ name); an old job in revision is not stale', () => {
  const review = ctx.ph8ReviewMap_([['TaskKey', 'TaskKey ID', 'Job No', 'Task Name', 'Worker', 'PM', 'Brand', 'Task Date', 'Graphic Status', 'Review Status', 'Sent At', 'Reviewed At', 'Round'],
    ['AUTO-A', 'AUTO-A', 'AUTO-A', 'KV One', 'มด', 'PM', 'BR', '12/20/2026', 'Done', 'รอรีวิว', '', '', '1'],
    ['AUTO-B', 'AUTO-B', 'AUTO-B', 'Poster', 'มด', 'PM', 'BR', '10/01/2026', 'Done', 'มีปรับแก้', '', '', '3']]);
  const r = ctx.ph8Build_(['มด'], () => ({ header: HEADER, rows: [row('Not Start', '20Dec26', 'AUTO-A', 'KV One'), row('Not Start', '05Oct26', 'AUTO-B', 'Poster (แก้ 2)')] }),
    () => ({}), MEMBERS, TODAY, review);
  const by = Object.fromEntries(r.jobs.map(j => [j.job, j]));
  assert.deepStrictEqual([by['AUTO-A'].review, by['AUTO-A'].dest], ['รอรีวิว', 'create']);
  assert.deepStrictEqual([by['AUTO-B'].review, by['AUTO-B'].round, by['AUTO-B'].dest], ['มีปรับแก้', 3, 'create'], 'code + graphic match; not stale while in revision');
  assert.deepStrictEqual([r.summary.inReview, r.summary.inRevision], [1, 1]);
  assert.match(JSON.stringify(ctx.ph8ReviewMap_([['x', 'y']]).error), /ไม่ตรง/);
});

test('a new AUTO- code each day for the same job (same person + brand + name) is still one job', () => {
  const r = build({ 'มด': [row('Not Start', '2026-12-22', 'AUTO-N-1', 'ระบบ ตรวจงาน'), row('Not Start', '2026-12-23', 'AUTO-N-2', 'ระบบ  ตรวจงาน'),
    row('Not Start', '2026-12-24', 'AUTO-N-2', 'ระบบ ตรวจงาน (ทำต่อ)'), row('Not Start', '2026-12-24', 'AUTO-X-9', 'ระบบ ตรวจงาน', { 10: 'OTHER' })] }, {});
  assert.strictEqual(r.jobs.length, 2, 'other brand stays apart');
  assert.strictEqual(r.jobs.find(j => j.brand === 'BR').count, 3);
});

test('a row ticked Done but still waiting for review in AD_REVIEW_QUEUE counts as open', () => {
  const review = ctx.ph8ReviewMap_([['Job No', 'Task Name', 'Worker', 'Review Status', 'Round'], ['AUTO-W', 'เว็บ', 'มด', 'รอรีวิว', '2'], ['AUTO-D', 'จบแล้ว', 'มด', 'อนุมัติแล้ว', '1']]);
  const r = ctx.ph8Build_(['มด'], () => ({ header: HEADER, rows: [row('Done', '2026-12-20', 'AUTO-W', 'เว็บ'), row('Done', '2026-12-20', 'AUTO-D', 'จบแล้ว')] }),
    () => ({}), MEMBERS, TODAY, review);
  assert.strictEqual(r.jobs.length, 1);
  assert.deepStrictEqual([r.jobs[0].job, r.jobs[0].review, r.jobs[0].round], ['AUTO-W', 'รอรีวิว', 2]);
});

if (failures) { console.log(failures + ' failed'); process.exit(1); }
console.log('all passed');
