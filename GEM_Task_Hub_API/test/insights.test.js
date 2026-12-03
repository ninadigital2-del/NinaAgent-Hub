'use strict';
// Run: node GEM_Task_Hub_API/test/insights.test.js
const assert = require('assert');
const { test, done, makeEnv } = require('./harness');

const env = makeEnv();
const I = env.g('Insights');
const cfg = JSON.parse(JSON.stringify(env.g('CONFIG_DEFAULTS')));
const BKK = s => Date.parse(s + '+07:00');
// Objects come from the vm sandbox: compare their JSON.
const eq = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m);
const NOW = BKK('2026-12-03T10:00:00'); // Thursday; week starts Mon 2026-11-30

function task(o) {
  return Object.assign({ pageId: 'p' + Math.random().toString(36).slice(2), status: 'Open', ownerId: 'a', assignedById: 'a',
    createdById: 'a', createdAt: '2026-12-01T03:00:00.000Z', assignedAt: null, acknowledgedAt: null, lastProgressAt: '2026-12-03T02:00:00.000Z',
    nextAction: 'call', waitingFor: '', followUpDate: null, dueDate: null, completionNote: '', brandId: null,
    closedAt: null, lastHubWrite: null, lastEditedTime: null, lastEditedByBot: true }, o);
}

(async () => {
  console.log('Insights — 7 days ahead');
  await test('days start today (Bangkok) and run 7 calendar days', () => {
    const u = I.upcoming([], NOW, cfg, 'a', false, {});
    eq(u.days.map(d => d.date), ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
    assert.strictEqual(u.threshold, 3);
    assert.strictEqual(u.days[0].team, null, 'no team view without permission');
  });
  await test('due and follow-up counted; same task on both counted once in total; overdue and closed left out', () => {
    const tasks = [
      task({ dueDate: '2026-12-07', followUpDate: '2026-12-07' }),
      task({ dueDate: '2026-12-07' }),
      task({ followUpDate: '2026-12-04' }),
      task({ dueDate: '2026-12-01' }),                       // overdue -> card, not strip
      task({ dueDate: '2026-12-07', status: 'Done' }),       // closed
      task({ dueDate: '2026-12-07', ownerId: 'b' }),         // not mine
    ];
    const u = I.upcoming(tasks, NOW, cfg, 'a', true, { a: 'ยู้', b: 'ชัย' });
    const mon = u.days[4];
    eq(mon.mine, { due: 2, followUp: 1, total: 2 });
    eq([mon.team.due, mon.team.total], [3, 3]);
    eq(mon.team.busiest, { memberId: 'a', name: 'ยู้', total: 2 });
    assert.strictEqual(u.days[1].mine.followUp, 1);
    assert.strictEqual(u.days[0].mine.total, 0);
  });
  await test('datetime due dates land on their Bangkok day', () => {
    const u = I.upcoming([task({ dueDate: '2026-12-04T18:00:00.000Z' })], NOW, cfg, 'a', false, {}); // 01:00 Sat BKK
    assert.strictEqual(u.days[2].mine.due, 1);
  });

  console.log('Insights — scorecard');
  await test('on time: Done with due date, closed on/before due; Cancelled and no-due ignored; week edges are Monday 00:00 Bangkok', () => {
    const tasks = [
      task({ status: 'Done', dueDate: '2026-12-02', closedAt: '2026-12-02T16:59:00.000Z' }), // 23:59 Wed BKK -> on time
      task({ status: 'Done', dueDate: '2026-12-01', closedAt: '2026-12-02T03:00:00.000Z' }), // late
      task({ status: 'Done', dueDate: null, closedAt: '2026-12-02T03:00:00.000Z' }),         // no due
      task({ status: 'Cancelled', dueDate: '2026-12-05', closedAt: '2026-12-02T03:00:00.000Z' }),
      task({ status: 'Done', dueDate: '2026-11-30', closedAt: '2026-11-29T17:30:00.000Z' }), // 00:30 Mon BKK -> this week, on time
      task({ status: 'Done', dueDate: '2026-11-29', closedAt: '2026-11-29T16:30:00.000Z' }), // 23:30 Sun BKK -> last week
    ];
    const o = I.overview(tasks, NOW, cfg, [], {});
    eq(o.weeks, ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
    eq(o.scorecard.onTime[3], { pct: 67, onTime: 2, total: 3 });
    eq(o.scorecard.onTime[2], { pct: 100, onTime: 1, total: 1 });
    assert.strictEqual(o.scorecard.onTime[0].pct, null, 'no data shows as null, not 0%');
  });
  await test('closed date falls back to Last Hub Write when Closed At is empty', () => {
    const r = I.onTime([task({ status: 'Done', dueDate: '2026-12-02', lastHubWrite: '2026-12-03T03:00:00.000Z' })], '2026-11-30', '2026-12-07', cfg);
    eq(r, { pct: 0, onTime: 0, total: 1 });
  });
  await test('ack hours average only tasks handed to someone else, by week acknowledged', () => {
    const tasks = [
      task({ ownerId: 'b', assignedById: 'a', assignedAt: '2026-12-01T02:00:00.000Z', acknowledgedAt: '2026-12-01T04:00:00.000Z' }),
      task({ ownerId: 'b', assignedById: 'a', assignedAt: '2026-12-01T02:00:00.000Z', acknowledgedAt: '2026-12-01T06:00:00.000Z' }),
      task({ ownerId: 'a', assignedById: 'a', assignedAt: '2026-12-01T02:00:00.000Z', acknowledgedAt: '2026-12-02T02:00:00.000Z' }),
    ];
    eq(I.overview(tasks, NOW, cfg, [], {}).scorecard.ackHours[3], { hours: 3, n: 2 });
  });
  await test('hygiene: four rates and their average; Inbox excluded from active', () => {
    const tasks = [
      task({ status: 'Open', nextAction: '' }),
      task({ status: 'In Progress' }),
      task({ status: 'Waiting', followUpDate: '2026-12-05', waitingFor: 'x' }),
      task({ status: 'Waiting', followUpDate: null }),
      task({ status: 'Inbox', ownerId: null, nextAction: '' }),
      task({ status: 'Done', completionNote: 'ok', closedAt: '2026-12-01T03:00:00.000Z' }),
    ];
    const h = I.hygiene(tasks, NOW, cfg);
    eq(h, { owner: 100, nextAction: 75, followUp: 50, outcome: 100, overall: 81 });
  });
  await test('overdue without attention: overdue and no progress for 2 business days', () => {
    const tasks = [
      task({ dueDate: '2026-12-01', lastProgressAt: '2026-11-27T03:00:00.000Z' }), // Fri -> expired by Thu
      task({ dueDate: '2026-12-01', lastProgressAt: '2026-12-02T03:00:00.000Z' }), // progressed yesterday
      task({ dueDate: '2026-12-10', lastProgressAt: '2026-11-20T03:00:00.000Z' }), // not overdue
    ];
    assert.strictEqual(I.overdueNoAttention(tasks, NOW, cfg), 1);
  });

  console.log('Insights — people & brands');
  await test('people rows count open work and flag a busy day', () => {
    const tasks = [
      task({ ownerId: 'a', dueDate: '2026-12-07' }), task({ ownerId: 'a', dueDate: '2026-12-07' }), task({ ownerId: 'a', followUpDate: '2026-12-07' }),
      task({ ownerId: 'a', dueDate: '2026-12-01' }),
      task({ ownerId: 'b', assignedById: 'a', assignedAt: '2026-12-03T02:00:00.000Z', dueDate: '2026-12-04' }),
    ];
    const rows = I.people(tasks, NOW, cfg, [{ id: 'a', name: 'ยู้' }, { id: 'b', name: 'ชัย' }]);
    eq([rows[0].open, rows[0].dueIn7, rows[0].overdue, rows[0].busiestDay, rows[0].busy], [4, 2, 1, 3, true]);
    eq([rows[1].open, rows[1].ackPending, rows[1].busy], [1, 1, false]);
  });
  await test('brand risk: high on overdue or past follow-up, medium on old task or crowded week, quiet brands hidden', () => {
    const tasks = [
      task({ brandId: 'ais', dueDate: '2026-12-01' }),
      task({ brandId: 'true', dueDate: '2026-12-04' }), task({ brandId: 'true', dueDate: '2026-12-05' }), task({ brandId: 'true', dueDate: '2026-12-08' }),
      task({ brandId: 'nex', createdAt: '2026-11-10T03:00:00.000Z' }),
      task({ brandId: 'fu', followUpDate: '2026-12-02' }),
      task({ brandId: 'quiet', dueDate: '2026-12-20' }),
      task({ brandId: 'ais', status: 'Done', dueDate: '2026-11-01' }),
    ];
    const b = I.brands(tasks, NOW, cfg, { ais: 'AIS', true: 'True Coffee', nex: 'Nexgard' });
    eq(b.map(x => [x.brandId, x.risk]), [['ais', 'high'], ['fu', 'high'], ['nex', 'medium'], ['true', 'medium']]);
    assert.strictEqual(b[0].name, 'AIS');
    assert.strictEqual(b[0].open, 1, 'closed tasks not counted');
    assert.strictEqual(b[2].oldestDays, 23);
  });

  done();
})();
