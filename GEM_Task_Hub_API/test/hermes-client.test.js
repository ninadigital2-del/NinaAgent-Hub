'use strict';
// Runs tools/hermes-taskhub/taskhub.mjs against the real backend (Node) over HTTP.
// Run: node GEM_Task_Hub_API/test/hermes-client.test.js
const http = require('http');
const path = require('path');
const assert = require('assert');
const { execFile } = require('child_process');
const { test, done } = require('./harness');
const { IDS, setup } = require('./fixtures');

const CLI = path.join(__dirname, '..', '..', 'tools', 'hermes-taskhub', 'taskhub.mjs');
const KEY = 'c'.repeat(64);

function run(url, args, extraEnv) {
  return new Promise(resolve => {
    execFile('node', [CLI].concat(args), { env: Object.assign({}, process.env, { TASK_HUB_API_URL: url, TASK_HUB_AGENT_KEY: KEY }, extraEnv || {}) },
      (err, stdout) => resolve({ code: err ? err.code : 0, out: stdout ? JSON.parse(stdout) : null }));
  });
}

(async () => {
  const env = setup();
  env.props.AGENT_KEYS = JSON.stringify({ [env.g('Auth').sha256Hex(KEY)]: { agentId: 'hermes', memberId: IDS.coo,
    allowedActions: ['createTask', 'searchTasks', 'listTasks', 'updateProgress', 'completeTask', 'getRequestStatus'], enabled: true } });
  let dropFirst = false;
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => { b += c; });
    req.on('end', () => {
      const body = JSON.parse(b);
      const out = env.call(body.action, body.data, { agentKey: body.agentKey, requestId: body.requestId });
      if (dropFirst) { dropFirst = false; req.socket.destroy(); return; } // response lost after the write happened
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
    });
  });
  await new Promise(r => srv.listen(0, r));
  const url = 'http://127.0.0.1:' + srv.address().port;

  console.log('Hermes client');
  await test('create, list attention, update progress, complete', async () => {
    const c = await run(url, ['createTask', JSON.stringify({ subject: 'ตาม Feedback Artwork AIS', ownerId: IDS.pm, dueDate: '2026-12-04' })]);
    assert.strictEqual(c.code, 0, JSON.stringify(c.out));
    const id = c.out.data.task.taskId;
    const l = await run(url, ['listTasks', JSON.stringify({ view: 'delegated' })]);
    assert.strictEqual(l.out.data.tasks.length, 1);
    const u = await run(url, ['updateProgress', JSON.stringify({ taskId: id, note: 'ส่งไลน์ถามลูกค้าแล้ว' })]);
    assert.strictEqual(u.code, 0, JSON.stringify(u.out));
    const d = await run(url, ['completeTask', JSON.stringify({ taskId: id, completionNote: 'ลูกค้าอนุมัติ artwork' })]);
    assert.strictEqual(d.out.data.task.status, 'Done');
  });
  await test('lost response is retried with the same requestId: one task, success reported', async () => {
    const before = Object.values(env.notion.pages).filter(p => p.parent.database_id === 'db-hub').length;
    dropFirst = true;
    const c = await run(url, ['createTask', JSON.stringify({ subject: 'งานที่ response หาย' })]);
    assert.strictEqual(c.code, 0);
    const after = Object.values(env.notion.pages).filter(p => p.parent.database_id === 'db-hub').length;
    assert.strictEqual(after, before + 1);
  });
  await test('disallowed action refused by the client and the server', async () => {
    const r = await run(url, ['cancelTask', '{}']);
    assert.strictEqual(r.code, 2);
  });
  srv.close();
  done();
})();
