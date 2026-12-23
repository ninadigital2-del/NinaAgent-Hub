// CI only: creates the Worker's secrets the first time (or rotates the
// edge-notify key on request) straight into Cloudflare Secrets. Values are
// generated here, piped to `wrangler secret put` and never printed. The only
// thing shown is the SHA-256 of a NEW edge-notify key, which the COO adds to
// Task Hub with registerEdgeNotifyKeyHash() — a hash cannot be turned back
// into the key. Run from gem-edge/.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { generateVapidJwk } from '../src/webpush.js';

// TARGET=staging: the staging Worker gets its own secrets and no edge-notify key
// (staging has no cron and never calls the Task Hub feed).
const STAGING = process.env.TARGET === 'staging';
const ENV_ARGS = STAGING ? ['--env', 'staging'] : [];
const run = (args, input) => execFileSync('npx', ['wrangler', ...args, ...ENV_ARGS], { encoding: 'utf8', input,
  stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'inherit'] });

const existing = new Set(JSON.parse(run(['secret', 'list', '--format', 'json'])).map(s => s.name));
const rotate = process.env.ROTATE_EDGE_KEY === 'true';
const summary = [];

async function ensure(name, make, force) {
  if (existing.has(name) && !force) { summary.push(`- ${name}: มีอยู่แล้ว (ไม่เปลี่ยน)`); return null; }
  const value = await make();
  console.log('::add-mask::' + value.replace(/\n/g, ''));
  run(['secret', 'put', name], value);
  summary.push(`- ${name}: ${existing.has(name) ? 'เปลี่ยนใหม่' : 'สร้างใหม่'}`);
  return value;
}

await ensure('VAPID_PRIVATE_JWK', generateVapidJwk);
await ensure('SESSION_PEPPER', () => crypto.randomBytes(32).toString('hex'));
const key = STAGING ? null : await ensure('EDGE_NOTIFY_KEY', () => crypto.randomBytes(32).toString('hex'), rotate);

if (key) {
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  summary.push('', '### ต้องทำใน Task Hub (Apps Script) ครั้งเดียว',
    'เปิด Apps Script โปรเจกต์ Task Hub API → เลือกฟังก์ชันว่าง ๆ แล้วรัน (หรือพิมพ์ใน editor):', '',
    '```', `registerEdgeNotifyKeyHash('<memberId ของ COO>', '${hash}')`, '```',
    '', 'ค่านี้เป็น hash — ไม่ใช่กุญแจจริง เปิดเผยได้');
  console.log('::notice title=edge-notify key hash::' + hash);
}
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## gem-edge secrets\n' + summary.join('\n') + '\n');
console.log(summary.join('\n'));
