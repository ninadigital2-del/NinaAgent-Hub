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
// edge-line (L-3, D-111): the delegate key the LINE gateway uses to create follow-up tasks as the linked member.
const lineKey = STAGING ? null : await ensure('EDGE_LINE_KEY', () => crypto.randomBytes(32).toString('hex'), rotate);

// edge-production key (PH-2): the Worker's key for the Capacity Board (prodQueue / prodLifecycle).
// Each Worker has its own key (pilot prep, COO 2026-12-25): production's is made now but used only once
// PROD_HUB = "on". The hash is shown once, when the key is new.
const prodKey = await ensure('EDGE_PRODUCTION_KEY', () => crypto.randomBytes(32).toString('hex'));
if (prodKey) {
  const hash = crypto.createHash('sha256').update(prodKey).digest('hex');
  summary.push('', '### ต้องทำใน Capacity Board (Apps Script) ครั้งเดียว — กุญแจ ' + (STAGING ? 'Staging' : 'ระบบจริง'),
    'Project Settings → Script Properties → `EDGE_PRODUCTION_KEY_HASH` = ค่านี้ (ถ้ามีค่าเดิม ให้คั่นด้วยจุลภาค):', '',
    '```', hash, '```', '', 'ค่านี้เป็น hash — ไม่ใช่กุญแจจริง เปิดเผยได้');
  console.log('::notice title=edge-production key hash (' + (STAGING ? 'staging' : 'production') + ')::' + hash);
}

// LINE (D-105): values come from GitHub Actions secrets (entered by the COO in GitHub's secret form,
// never in chat) and are copied into Cloudflare Secrets on every deploy. Missing = skipped, not an error.
// D-111: the allowlist is retired (being linked is the permission), so LINE*_ALLOWED_USER_IDS are no longer copied.
// GEMINI_API_KEY (L-3) reads dates and brands from a LINE message; it comes from a GitHub Actions secret the same way.
// LINE_RQ_* (PH-7, D-115): the Review Queue OA's card to the CD — same route as the other OAs (COO 2026-12-24).
for (const name of ['LINE_CHANNEL_SECRET', 'LINE_CHANNEL_ACCESS_TOKEN',
  'LINE2_CHANNEL_SECRET', 'LINE2_CHANNEL_ACCESS_TOKEN', 'LINE_RQ_CHANNEL_SECRET', 'LINE_RQ_CHANNEL_ACCESS_TOKEN', 'GEMINI_API_KEY']) {
  const v = (process.env[name] || '').trim();
  if (!v) { summary.push(`- ${name}: ยังไม่ได้ตั้งใน GitHub Actions secrets (ข้าม)`); continue; }
  console.log('::add-mask::' + v);
  run(['secret', 'put', name], v);
  summary.push(`- ${name}: ตั้งค่าแล้ว`);
}

if (key) {
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  summary.push('', '### ต้องทำใน Task Hub (Apps Script) ครั้งเดียว',
    'เปิด Apps Script โปรเจกต์ Task Hub API → เลือกฟังก์ชันว่าง ๆ แล้วรัน (หรือพิมพ์ใน editor):', '',
    '```', `registerEdgeNotifyKeyHash('<memberId ของ COO>', '${hash}')`, '```',
    '', 'ค่านี้เป็น hash — ไม่ใช่กุญแจจริง เปิดเผยได้');
  console.log('::notice title=edge-notify key hash::' + hash);
}
if (lineKey) {
  const hash = crypto.createHash('sha256').update(lineKey).digest('hex');
  summary.push('', '### ต้องทำใน Task Hub (Apps Script) ครั้งเดียว — กุญแจ LINE (edge-line)',
    'เปิด Apps Script โปรเจกต์ Task Hub API → รันฟังก์ชันนี้ (พิมพ์ใน editor):', '',
    '```', `registerEdgeLineKeyHash('${hash}')`, '```',
    '', 'ค่านี้เป็น hash — ไม่ใช่กุญแจจริง เปิดเผยได้');
  console.log('::notice title=edge-line key hash::' + hash);
}
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## gem-edge secrets\n' + summary.join('\n') + '\n');
console.log(summary.join('\n'));
