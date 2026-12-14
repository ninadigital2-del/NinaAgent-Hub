'use strict';
// Run: node GEM_Task_Hub_API/test/rules.test.js
const assert = require('assert');
const { test, done, makeEnv } = require('./harness');

const env = makeEnv();
const Rules = env.g('Rules');
const cfg = JSON.parse(JSON.stringify(env.g('CONFIG_DEFAULTS')));
const T = s => Date.parse(s); // helper: ISO -> ms
// Bangkok wall-clock -> UTC instant
const BKK = s => Date.parse(s + '+07:00');

function task(o) {
  return Object.assign({ status: 'Open', ownerId: 'm1', assignedById: 'm1', createdById: 'm1',
    createdAt: '2026-11-30T03:00:00.000Z', assignedAt: '2026-11-30T03:00:00.000Z', acknowledgedAt: '2026-11-30T03:00:00.000Z',
    lastProgressAt: null, nextAction: 'call client', waitingFor: '', followUpDate: null, dueDate: null,
    completionNote: '', lastEditedByBot: true, lastEditedTime: '2026-11-30T03:00:00.000Z', lastHubWrite: '2026-11-30T03:00:00.000Z' }, o);
}

(async () => {
  console.log('Rules — business days');
  await test('localDate uses Bangkok (UTC+7)', () => {
    assert.strictEqual(Rules.localDate(T('2026-12-01T17:30:00Z'), cfg), '2026-12-02');
    assert.strictEqual(Rules.localDate(T('2026-12-01T16:59:59Z'), cfg), '2026-12-01');
  });
  await test('Mon 10:00 + 1 business day expires Wed 00:00 (Bangkok)', () => {
    const t0 = BKK('2026-11-30T10:00:00'); // Monday
    assert.strictEqual(Rules.windowExpired(t0, 1, BKK('2026-12-01T23:59:59'), cfg), false);
    assert.strictEqual(Rules.windowExpired(t0, 1, BKK('2026-12-02T00:00:00'), cfg), true);
  });
  await test('Fri 16:00 + 1 business day expires Tue 00:00', () => {
    const t0 = BKK('2026-12-04T16:00:00'); // Friday
    assert.strictEqual(Rules.windowExpired(t0, 1, BKK('2026-12-07T23:00:00'), cfg), false); // Mon
    assert.strictEqual(Rules.windowExpired(t0, 1, BKK('2026-12-08T00:00:01'), cfg), true);  // Tue
  });
  await test('Saturday capture counts Monday as day 1', () => {
    const t0 = BKK('2026-12-05T11:00:00'); // Sat
    assert.strictEqual(Rules.nthBusinessDayAfter(t0, 1, cfg), '2026-12-07');
  });
  await test('holidays are skipped', () => {
    const c = Object.assign({}, cfg, { HOLIDAYS: ['2026-12-01'] });
    assert.strictEqual(Rules.nthBusinessDayAfter(BKK('2026-11-30T10:00:00'), 1, c), '2026-12-02');
  });
  await test('stale threshold 3 business days', () => {
    const t0 = BKK('2026-11-30T09:00:00'); // Mon -> Tue,Wed,Thu -> flag Fri 00:00
    assert.strictEqual(Rules.windowExpired(t0, 3, BKK('2026-12-03T23:59:00'), cfg), false);
    assert.strictEqual(Rules.windowExpired(t0, 3, BKK('2026-12-04T00:00:00'), cfg), true);
  });

  console.log('Rules — deadlines');
  await test('date-only due: due today on the day, overdue from next 00:00 Bangkok', () => {
    assert.strictEqual(Rules.isDueToday('2026-12-02', BKK('2026-12-02T23:59:00'), cfg), true);
    assert.strictEqual(Rules.isOverdue('2026-12-02', BKK('2026-12-02T23:59:00'), cfg), false);
    assert.strictEqual(Rules.isOverdue('2026-12-02', BKK('2026-12-03T00:00:00'), cfg), true);
  });
  await test('datetime due: overdue right after the time', () => {
    const due = '2026-12-02T15:00:00.000+07:00';
    assert.strictEqual(Rules.isOverdue(due, BKK('2026-12-02T15:00:00'), cfg), false);
    assert.strictEqual(Rules.isOverdue(due, BKK('2026-12-02T15:00:01'), cfg), true);
    assert.strictEqual(Rules.isDueToday(due, BKK('2026-12-02T14:00:00'), cfg), true);
  });
  await test('follow-up due from 00:00 of the follow-up date', () => {
    assert.strictEqual(Rules.isFollowUpDue('2026-12-03', BKK('2026-12-02T23:59:00'), cfg), false);
    assert.strictEqual(Rules.isFollowUpDue('2026-12-03', BKK('2026-12-03T00:00:00'), cfg), true);
  });

  console.log('Rules — flags');
  const now = BKK('2026-12-02T09:00:00'); // Wednesday
  await test('R01 unassigned', () => {
    assert.ok(Rules.computeFlags(task({ status: 'Inbox', ownerId: null }), now, cfg).includes('unassigned'));
    assert.ok(!Rules.computeFlags(task({ status: 'Done', ownerId: null, completionNote: 'x' }), now, cfg).includes('unassigned'));
  });
  await test('staleInbox after one business day', () => {
    const fresh = task({ status: 'Inbox', createdAt: new Date(BKK('2026-12-01T10:00:00')).toISOString() });
    const old = task({ status: 'Inbox', createdAt: new Date(BKK('2026-11-30T10:00:00')).toISOString() });
    assert.ok(!Rules.computeFlags(fresh, now, cfg).includes('staleInbox'));
    assert.ok(Rules.computeFlags(old, now, cfg).includes('staleInbox'));
  });
  await test('acknowledgementPending is immediate; unacknowledged escalates after threshold', () => {
    const justAssigned = task({ ownerId: 'm2', assignedById: 'm1', acknowledgedAt: null, assignedAt: new Date(now - 60000).toISOString() });
    let f = Rules.computeFlags(justAssigned, now, cfg);
    assert.ok(f.includes('acknowledgementPending'));
    assert.ok(!f.includes('unacknowledged'));
    const oldAssigned = task({ ownerId: 'm2', assignedById: 'm1', acknowledgedAt: null, assignedAt: new Date(BKK('2026-11-30T10:00:00')).toISOString() });
    f = Rules.computeFlags(oldAssigned, now, cfg);
    assert.ok(f.includes('unacknowledged'));
  });
  await test('self-assignment never needs acknowledgement', () => {
    const t = task({ ownerId: 'm1', assignedById: 'm1', acknowledgedAt: null });
    assert.ok(!Rules.computeFlags(t, now, cfg).includes('acknowledgementPending'));
  });
  await test('R04 missing next action on active only', () => {
    assert.ok(Rules.computeFlags(task({ nextAction: '  ' }), now, cfg).includes('missingNextAction'));
    assert.ok(!Rules.computeFlags(task({ status: 'Inbox', nextAction: '' }), now, cfg).includes('missingNextAction'));
  });
  await test('R05 waiting without follow-up or waiting-for', () => {
    assert.ok(Rules.computeFlags(task({ status: 'Waiting', waitingFor: 'client', followUpDate: null }), now, cfg).includes('missingFollowUp'));
    assert.ok(Rules.computeFlags(task({ status: 'Waiting', waitingFor: '', followUpDate: '2026-12-05' }), now, cfg).includes('missingFollowUp'));
    assert.ok(!Rules.computeFlags(task({ status: 'Waiting', waitingFor: 'client', followUpDate: '2026-12-05' }), now, cfg).includes('missingFollowUp'));
  });
  await test('R06/R07 overdue and follow-up due; closed tasks never overdue', () => {
    const f = Rules.computeFlags(task({ dueDate: '2026-12-01', followUpDate: '2026-12-02' }), now, cfg);
    assert.ok(f.includes('overdue') && f.includes('followUpDue'));
    assert.ok(!Rules.computeFlags(task({ status: 'Done', completionNote: 'ok', dueDate: '2026-12-01' }), now, cfg).includes('overdue'));
  });
  await test('R08 stale applies to Waiting too, measured from last progress', () => {
    const t = task({ status: 'Waiting', waitingFor: 'x', followUpDate: '2026-12-20', lastProgressAt: new Date(BKK('2026-11-25T10:00:00')).toISOString() });
    assert.ok(Rules.computeFlags(t, now, cfg).includes('stale'));
    t.lastProgressAt = new Date(BKK('2026-12-01T10:00:00')).toISOString();
    assert.ok(!Rules.computeFlags(t, now, cfg).includes('stale'));
  });
  await test('invalidClosure when closed without note', () => {
    assert.ok(Rules.computeFlags(task({ status: 'Done', completionNote: '' }), now, cfg).includes('invalidClosure'));
  });
  await test('editedOutsideHub: person edit after our last write (minute precision)', () => {
    assert.ok(Rules.computeFlags(task({ lastEditedByBot: false, lastEditedTime: '2026-11-30T03:05:00.000Z', lastHubWrite: '2026-11-30T03:00:30.000Z' }), now, cfg).includes('editedOutsideHub'));
    assert.ok(!Rules.computeFlags(task({ lastEditedByBot: false, lastEditedTime: '2026-11-30T03:00:00.000Z', lastHubWrite: '2026-11-30T03:00:30.000Z' }), now, cfg).includes('editedOutsideHub'));
    assert.ok(!Rules.computeFlags(task({ lastEditedByBot: true, lastEditedTime: '2026-11-30T09:00:00.000Z' }), now, cfg).includes('editedOutsideHub'));
  });

  console.log('Rules — write-side');
  await test('initial status: Inbox unless owner + (due or next action)', () => {
    assert.strictEqual(Rules.initialStatus({ subject: 'x' }), 'Inbox');
    assert.strictEqual(Rules.initialStatus({ ownerId: 'm1' }), 'Inbox');
    assert.strictEqual(Rules.initialStatus({ ownerId: 'm1', dueDate: '2026-12-05' }), 'Open');
    assert.strictEqual(Rules.initialStatus({ ownerId: 'm1', nextAction: 'call' }), 'Open');
  });
  await test('meaningful note: min chars and not a repeat', () => {
    assert.strictEqual(Rules.isMeaningfulNote('ok', '', cfg), false);
    assert.strictEqual(Rules.isMeaningfulNote('โทรตามแล้ว', '', cfg), true);
    assert.strictEqual(Rules.isMeaningfulNote('โทรตามแล้ว ', 'โทรตามแล้ว', cfg), false);
  });
  await test('closure and waiting validation', () => {
    assert.strictEqual(Rules.validateClosure(' ').length, 1);
    assert.strictEqual(Rules.validateClosure('ส่งแล้ว').length, 0);
    assert.strictEqual(Rules.validateWaiting('', '').length, 2);
  });
  await test('summarize counts cards and per-owner rows', () => {
    const s = Rules.summarize([
      task({ status: 'Inbox', ownerId: null }),
      task({ dueDate: '2026-12-01' }),
      task({ status: 'Waiting', waitingFor: 'x', followUpDate: '2026-12-01', ownerId: 'm2' }),
    ], now, cfg);
    assert.strictEqual(s.cards.inbox, 1);
    assert.strictEqual(s.cards.open, 2);
    assert.strictEqual(s.cards.overdue, 1);
    assert.strictEqual(s.cards.waiting, 1);
    assert.strictEqual(s.byOwner.m2.followUpDue, 1);
  });
  console.log('Rules — waiting on client (D-070)');
  await test('client wait pauses the team clocks and ladders chase flags from the needed-by date', () => {
    const cw = o => task(Object.assign({ status: 'Waiting', waitingOnClient: true, waitingFor: 'ไฟล์', followUpDate: '2026-12-01', nextAction: '', dueDate: '2026-11-20' }, o));
    const at = s => Rules.computeFlags(cw({}), BKK(s), cfg);
    const f = at('2026-12-01T10:00:00'); // Tue, date reached
    assert.ok(f.includes('waitingClient') && f.includes('clientChase'));
    ['overdue', 'dueToday', 'followUpDue', 'stale', 'missingNextAction'].forEach(k => assert.ok(!f.includes(k), k));
    const one = x => ['clientChase', 'clientLate', 'clientEscalate', 'clientStalled'].filter(k => x.includes(k));
    assert.deepStrictEqual(one(at('2026-11-30T10:00:00')), [], 'before the date: no chase');
    assert.deepStrictEqual(one(at('2026-12-04T10:00:00')), ['clientLate'], '>2 business days');
    assert.deepStrictEqual(one(at('2026-12-09T10:00:00')), ['clientEscalate'], '>5 business days');
    assert.deepStrictEqual(one(at('2026-12-16T10:00:00')), ['clientStalled'], '>=14 days');
    const plain = Rules.computeFlags(task({ status: 'Waiting', waitingFor: 'x', followUpDate: '2026-12-01', dueDate: '2026-11-20' }), BKK('2026-12-02T10:00:00'), cfg);
    assert.ok(plain.includes('overdue') && plain.includes('followUpDue') && !plain.includes('waitingClient'));
  });

  done();
})();
