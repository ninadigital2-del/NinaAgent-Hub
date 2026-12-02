#!/usr/bin/env node
// GEM Task Hub client for Hermes (or any agent/shell). No dependencies.
// Usage:  taskhub <action> '<json data>'
//   taskhub createTask '{"subject":"ตาม feedback AIS","ownerId":"<memberId>","dueDate":"2026-12-04"}'
//   taskhub listTasks '{"view":"attention"}'
// Config: TASK_HUB_API_URL (env). Agent key: TASK_HUB_AGENT_KEY (env) or, on
// macOS, the Keychain item "gem-task-hub" (security add-generic-password
// -s gem-task-hub -a hermes -w '<key>'). The key is never printed.
// One requestId per invocation; retryable failures are retried with the SAME
// requestId, so a write can never be duplicated. Success is printed only
// when the API answers ok:true.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const ALLOWED = ['createTask', 'searchTasks', 'listTasks', 'updateProgress', 'completeTask', 'getRequestStatus'];
const WRITES = ['createTask', 'updateProgress', 'completeTask'];

function agentKey() {
  if (process.env.TASK_HUB_AGENT_KEY) return process.env.TASK_HUB_AGENT_KEY;
  if (process.platform === 'darwin') {
    try { return execFileSync('security', ['find-generic-password', '-s', 'gem-task-hub', '-w'], { encoding: 'utf8' }).trim(); } catch { /* fall through */ }
  }
  throw new Error('agent key not found (set TASK_HUB_AGENT_KEY or Keychain item "gem-task-hub")');
}

async function post(url, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 45000);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', signal: ctrl.signal });
    return await r.json();
  } catch (e) {
    return { ok: false, error: { code: 'NETWORK', message: 'network error: ' + e.message, retryable: true } };
  } finally { clearTimeout(t); }
}

async function main() {
  const [action, json] = process.argv.slice(2);
  if (!ALLOWED.includes(action)) { console.error('actions: ' + ALLOWED.join(', ')); process.exit(2); }
  const url = process.env.TASK_HUB_API_URL;
  if (!url) { console.error('TASK_HUB_API_URL not set'); process.exit(2); }
  const data = json ? JSON.parse(json) : {};
  const body = { action, data, agentKey: agentKey() };
  if (WRITES.includes(action)) body.requestId = process.env.TASK_HUB_REQUEST_ID || randomUUID();
  let res;
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await post(url, body);
    if (res.ok || !(res.error && res.error.retryable)) break;
    await new Promise(r => setTimeout(r, 1500 * 2 ** attempt));
  }
  if (!res.ok && body.requestId) res.requestId = body.requestId; // lets the agent re-check later
  process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  process.exit(res.ok ? 0 : 1);
}
main().catch(e => { console.error(e.message); process.exit(1); });
