'use strict';
// Run: node GEM_Task_Hub_API/test/oneoff.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { test, done } = require('./harness');
const { IDS, setup } = require('./fixtures');

function load(env, nameFrom, nameTo) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'oneoff', 'MoveMeetingTasks.js'), 'utf8');
  vm.runInContext(src, env.ctx, { filename: 'MoveMeetingTasks.js' });
  vm.runInContext('MOVE_FROM = ' + JSON.stringify(nameFrom) + '; MOVE_TO = ' + JSON.stringify(nameTo) + ';', env.ctx);
}

(async () => {
  console.log('One-off: move meeting follow-ups');
  await test('moves only open meeting follow-ups the presser created for themself; rerun is a no-op', () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const mk = (subject, extra) => coo('createTask', Object.assign({ subject, ownerId: IDS.coo, nextAction: 'ทำ', context: 'จากประชุม: Kickoff' }, extra)).data.task;
    const a = mk('Design AW ดินสอ'), b = mk('Pack shot 3d');
    const own = mk('งานของ COO เอง', { context: 'โทรหาลูกค้า' });          // not from a meeting
    const other = mk('ของอ้อ', { ownerId: IDS.pm2 });                     // not the presser's
    const closed = mk('ปิดแล้ว');
    coo('completeTask', { taskId: closed.taskId, completionNote: 'ok', expectedVersion: closed.version });
    load(env, 'COO', 'ยู้');

    assert.match(env.g('previewMoveMeetingTasks')(), /จะย้าย 2 งาน จาก COO ไป ยู้/);
    assert.match(env.g('moveMeetingTasks')(), /ย้ายแล้ว 2 งาน ไป ยู้ · เหลือ 0/);

    const get = id => coo('getTask', { taskId: id }).data.task;
    [a, b].forEach(t => { const x = get(t.taskId); assert.strictEqual(x.ownerId, IDS.pm); assert.strictEqual(x.assignedById, IDS.coo); });
    assert.strictEqual(get(own.taskId).ownerId, IDS.coo);
    assert.strictEqual(get(other.taskId).ownerId, IDS.pm2);
    assert.match(env.g('moveMeetingTasks')(), /ย้ายแล้ว 0 งาน/);
  });

  await test('unknown or ambiguous nickname stops before touching anything', () => {
    const env = setup();
    load(env, 'COO', 'ไม่มีคนนี้');
    assert.throws(() => env.g('moveMeetingTasks')(), /ได้ 0 คน/);
  });
  done();
})();
