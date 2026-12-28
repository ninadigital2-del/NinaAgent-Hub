// PH-5 (13 §8.2, T28): the Capacity Board snapshot built from D1. Fake ids and data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { capacitySnapshot, currentSnapshot, saveShadow, flagOf } from '../src/prodcapacity.js';

const T0 = Date.parse('2026-12-28T03:00:00Z');        // 10:00 Bangkok, 2026-12-28
const day = n => new Date(T0 + 7 * 3600000 + n * 86400000).toISOString().slice(0, 10);
const GA = 'member-graphic-a', GB = 'member-graphic-b';

function world() {
  const db = makeD1();
  db.raw.prepare("INSERT INTO prod_config (key, value) VALUES ('capacity.pilot', ?)").run(GA);
  let n = 0;
  const task = (o) => {
    const id = 'page-' + (++n);
    db.raw.prepare(`INSERT INTO prod_task_cache (task_id, member_id, assignee, status, due_date, scheduled_date, title, brand, job_number, synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, o.member ?? GA, o.who || 'มด', o.status || 'Not started', o.due ?? null, o.sched ?? null,
      o.title || 'งาน ' + n, 'BR', 'JOB-' + n, T0);
    if (o.state) db.raw.prepare(`INSERT INTO prod_execution (task_id, member_id, state, review_round, last_submitted_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(id, o.member ?? GA, o.state, o.round || 0, o.sent || null, o.at || T0);
    return id;
  };
  return { db, task };
}

test('T28: the new count follows C1–C8 (dates, states, no date, approved, other people)', async () => {
  const w = world();
  w.task({ due: day(0), state: 'active' });                 // counted, listed "today"
  w.task({ due: day(-14), state: 'queued' });               // counted (edge of the window)
  w.task({ due: day(-15), state: 'queued' });               // too old: not counted
  w.task({ due: day(30) });                                 // no execution yet: counted, not listed (> +7)
  w.task({ due: day(5), sched: day(1), state: 'in_review', round: 1, sent: T0 - 7200000 }); // Scheduled Date wins
  w.task({ due: day(2), state: 'revision', round: 2 });
  const blocked = w.task({ due: day(3), state: 'blocked' });
  w.task({ due: day(4), state: 'approved' });               // → รอ PM ส่งมอบ, not counted
  w.task({ due: day(4), state: 'delivered' });              // gone
  w.task({ due: day(1), status: 'Done', state: 'active' }); // Notion Done: gone
  w.task({ state: 'queued' });                              // no date → badge only
  w.task({ who: 'บี', member: GB, due: day(0) });          // not in the pilot: count only
  w.task({ who: 'ใหม่', member: '', due: day(1) });         // not in the team list: still counted (E9)
  w.db.raw.prepare("INSERT INTO prod_blockers (task_id, reason_code, note, opened_by, opened_at) VALUES (?, 'client_file', 'ไฟล์โลโก้', ?, ?)").run(blocked, GA, T0);
  w.db.raw.prepare("INSERT INTO prod_away (request_id, member_id, day, kind, part, created_at) VALUES ('r1', ?, ?, 'leave', 'pm', ?)").run(GA, day(0), T0);

  const s = await capacitySnapshot(w.db, T0);
  const a = s.people['มด'];
  assert.deepEqual(s.pilot, ['มด']);
  assert.equal(a.n, 6);
  assert.equal(a.noDate, 1);
  assert.equal(a.toDeliver, 1);
  assert.equal(a.flag, 'amber');
  assert.deepEqual(a.away, ['ลาบ่าย']);
  assert.deepEqual(a.tasks.map(t => [t.d, t.s]), [[day(-14), 'queued'], [day(0), 'active'], [day(1), 'in_review'], [day(2), 'revision'], [day(3), 'blocked']]);
  assert.equal(a.tasks[2].at, T0 - 7200000, 'in review: time since it was sent');
  assert.equal(a.tasks[3].r, 2);
  assert.equal(a.tasks[4].why, 'รอไฟล์ลูกค้า · ไฟล์โลโก้');
  assert.deepEqual(s.people['บี'], { memberId: GB, n: 1, noDate: 0, toDeliver: 0, flag: 'green' });
  assert.equal(s.people['ใหม่'].n, 1);
  assert.deepEqual([flagOf(3), flagOf(4), flagOf(8), flagOf(9)], ['green', 'amber', 'amber', 'red']);
});

test('the stored snapshot is reused until something changes (D-107 FE-3)', async () => {
  const w = world();
  w.task({ due: day(0), state: 'queued' });
  const s1 = await currentSnapshot(w.db, T0, false);
  w.task({ due: day(1), state: 'queued' });                  // a sync change without an event…
  const s2 = await currentSnapshot(w.db, T0 + 120000, false);
  assert.equal(s2.at, s1.at, '…is not picked up without the dirty flag');
  const s3 = await currentSnapshot(w.db, T0 + 240000, true);
  assert.equal(s3.people['มด'].n, 2);
  w.db.raw.prepare("INSERT INTO prod_events (request_id, task_id, actor_id, type, version, at) VALUES ('e1', 'page-1', ?, 'start', 2, ?)").run(GA, T0);
  const s4 = await currentSnapshot(w.db, T0 + 360000, false);
  assert.notEqual(s4.at, s3.at, 'a press rebuilds it');
  const s5 = await currentSnapshot(w.db, T0 + 360000 + 31 * 60000, false);
  assert.notEqual(s5.at, s4.at, 'and so does age');
});

test('§8.4 shadow: old and new counts are kept per person per day; bad input is ignored', async () => {
  const w = world();
  w.task({ due: day(0), state: 'queued' });
  const s = await capacitySnapshot(w.db, T0);
  assert.equal(await saveShadow(w.db, s, { day: day(-1), old: { มด: 5 } }), false);
  assert.equal(await saveShadow(w.db, s, { day: s.day, old: 'x' }), false);
  assert.equal(await saveShadow(w.db, s, { day: s.day, old: { มด: 5, เป้: 9, x: 'nan' } }), true);
  const row = w.db.raw.prepare('SELECT value FROM prod_config WHERE key = ?').get('capacity.shadow.' + s.day);
  assert.deepEqual(JSON.parse(row.value), { มด: { old: 5, new: 1, oldFlag: 'amber', newFlag: 'green' }, เป้: { old: 9, new: 0, oldFlag: 'red', newFlag: 'green' } });
});
