// LINE morning reminder for CEO / PM (D-114). Fake data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { runCron } from '../src/index.js';
import { generateVapidJwk } from '../src/webpush.js';
import { lineDigestText } from '../src/messages.js';

const HUB = 'https://example.github.io', TH = 'https://taskhub.example/exec', DIGEST = '30 1 * * MON-FRI';
const URL_ = HUB + '/NinaAgent-Hub/task-hub.html';
const U_CEO = 'Uceoceoceoceoceoceoceoceoceoceo01', U_PM = 'Upmpmpmpmpmpmpmpmpmpmpmpmpmpmpm01', U_PM_P = 'Upersonalpersonalpersonalpers01';

async function world(digest) {
  const sent = [];
  const env = { DB: makeD1(), HUB_ORIGIN: HUB, TASK_HUB_URL: TH, VAPID_SUBJECT: HUB + '/', VAPID_PRIVATE_JWK: await generateVapidJwk(),
    EDGE_NOTIFY_KEY: 'k'.repeat(64), SESSION_PEPPER: 'p', LINE_CHANNEL_SECRET: 's1', LINE_CHANNEL_ACCESS_TOKEN: 'tok-team',
    LINE2_CHANNEL_SECRET: 's2', LINE2_CHANNEL_ACCESS_TOKEN: 'tok-personal' };
  const clock = { now: Date.parse('2026-12-10T01:30:00Z') };   // Thu 08:30 Bangkok
  const deps = { now: () => clock.now, sleep: async () => {}, fetch: async (url, init) => {
    const res = o => ({ status: 200, json: async () => o });
    if (url === TH) {
      const b = JSON.parse(init.body);
      if (b.action === 'dueDigest') return res({ ok: true, data: { date: '2026-12-10', members: digest } });
      return res({ ok: true, data: { events: [], now: new Date(clock.now).toISOString() } });
    }
    if (url.startsWith('https://api.line.me/v2/bot/message/push')) {
      const b = JSON.parse(init.body);
      const m = b.messages[0];
      sent.push({ to: b.to, type: m.type, text: m.type === 'flex' ? m.altText + ' ' + JSON.stringify(m.contents) : m.text, auth: init.headers.Authorization });
      return { status: sent.fail ? 429 : 200 };
    }
    return { status: 201 };
  } };
  const bind = (channel, user, member) => env.DB.raw.prepare('INSERT INTO line_bindings (channel, line_user_id, member_id, member_name, verified_at) VALUES (?, ?, ?, ?, 1)').run(channel, user, member, 'x');
  return { env, deps, clock, sent, bind };
}

test('message text: with work = counts + names + link; no work = a short nudge to My Task', () => {
  assert.equal(lineDigestText({ overdue: 1, today: 2, tomorrow: 3, items: [{ k: 'o', t: 'ตามใบเสนอราคา AIS' }, { k: 't', t: 'ส่งแบนเนอร์' }] }, URL_),
    'อรุณสวัสดิ์ครับ ☀️ เช้านี้ใน My Task\nเลยกำหนด 1 · ครบวันนี้ 2 · พรุ่งนี้ 3\n• เลยกำหนด: ตามใบเสนอราคา AIS\n• ส่งแบนเนอร์\n+ อีก 1 งาน\n\nเปิด My Task\n' + URL_);
  assert.equal(lineDigestText({ daily: true }, URL_), 'อรุณสวัสดิ์ครับ ☀️ เช้านี้ยังไม่มีงานด่วนใน My Task\n\nเปิดดูภาพรวมงาน\n' + URL_);
});

test('CEO and PM (daily) get the LINE reminder even with nothing; others are never sent one', async () => {
  const w = await world([
    { memberId: 'ceo', overdue: 0, today: 0, tomorrow: 0, inbox: 0, daily: true },
    { memberId: 'pm', overdue: 1, today: 0, tomorrow: 0, inbox: 0, daily: true, items: [{ k: 'o', t: 'งานค้าง' }] },
    { memberId: 'gfx', overdue: 2, today: 0, tomorrow: 0, inbox: 0 }]);
  w.bind('team', U_CEO, 'ceo'); w.bind('team', U_PM, 'pm'); w.bind('team', 'Ugfxgfxgfxgfxgfxgfxgfxgfxgfxgfx01', 'gfx');
  await runCron(DIGEST, w.env, w.deps);
  assert.deepEqual(w.sent.map(s => s.to).sort(), [U_CEO, U_PM].sort());
  assert.match(w.sent.find(s => s.to === U_CEO).text, /ยังไม่มีงานด่วนใน My Task/);
  assert.ok(w.sent.every(s => s.type === 'flex'), 'sent as a card');
  assert.match(w.sent.find(s => s.to === U_PM).text, /เลยกำหนด 1.*งานค้าง/s);
  assert.ok(w.sent.every(s => s.auth === 'Bearer tok-team' && s.text.includes(URL_)));
});

test('once per person per day; team OA preferred over personal; personal used when it is the only link', async () => {
  const w = await world([{ memberId: 'ceo', daily: true }, { memberId: 'pm', daily: true }]);
  w.bind('team', U_CEO, 'ceo'); w.bind('personal', U_PM_P, 'ceo');   // both linked: only the team one
  w.bind('personal', U_PM, 'pm');                                     // only personal
  await runCron(DIGEST, w.env, w.deps);
  await runCron(DIGEST, w.env, w.deps);
  assert.equal(w.sent.length, 2, 'not repeated on a second run');
  assert.equal(w.sent.find(s => s.to === U_CEO).auth, 'Bearer tok-team');
  assert.equal(w.sent.find(s => s.to === U_PM).auth, 'Bearer tok-personal');
  assert.ok(!w.sent.some(s => s.to === U_PM_P));
});

test('the "สรุปเช้า" switch off, a revoked link, or no link = nothing sent; a LINE error never breaks the digest', async () => {
  const w = await world([{ memberId: 'ceo', daily: true }, { memberId: 'pm', daily: true }, { memberId: 'nolink', daily: true }]);
  w.bind('team', U_CEO, 'ceo'); w.bind('team', U_PM, 'pm');
  w.env.DB.raw.prepare("INSERT INTO prefs (member_id, digest) VALUES ('ceo', 0) ON CONFLICT(member_id) DO UPDATE SET digest = 0").run();
  w.env.DB.raw.prepare("UPDATE line_bindings SET revoked_at = 5 WHERE member_id = 'pm'").run();
  await runCron(DIGEST, w.env, w.deps);
  assert.equal(w.sent.length, 0);
  const w2 = await world([{ memberId: 'ceo', daily: true }]);
  w2.bind('team', U_CEO, 'ceo'); w2.sent.fail = true;   // LINE answers 429 (quota)
  await assert.doesNotReject(runCron(DIGEST, w2.env, w2.deps));
  const row = w2.env.DB.raw.prepare("SELECT status FROM events WHERE kind = 'linedigest'").get();
  assert.equal(row.status, 'failed');
});

test('weekends are not scheduled: the digest cron only fires Mon–Fri (config)', async () => {
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8'), /30 1 \* \* MON-FRI/);
});

test('D-118 the card: header, urgency tiles, a button to My Task; empty day still gets a card', async () => {
  const { lineDigestFlex, thaiDateLabel } = await import('../src/messages.js');
  assert.equal(thaiDateLabel('2026-12-28'), 'จันทร์ 28 ธ.ค.');
  const full = JSON.stringify(lineDigestFlex({ overdue: 1, today: 2, tomorrow: 3, items: [{ k: 'o', t: 'งานตัวอย่าง' }] }, URL_, '2026-12-28'));
  assert.match(full, /เช้านี้มี 3 งานที่ต้องเคลียร์/);
  assert.match(full, /"text":"เลยกำหนด"/); assert.match(full, /"text":"ครบวันนี้"/); assert.match(full, /"text":"พรุ่งนี้"/);
  assert.ok(full.includes('"uri":"' + URL_ + '"'));
  const empty = JSON.stringify(lineDigestFlex({}, URL_, '2026-12-28'));
  assert.match(empty, /เช้านี้ยังไม่มีงานด่วน/);
  assert.ok(!empty.includes('"text":"ครบวันนี้"'), 'no tiles when nothing is due');
  assert.ok(empty.includes(URL_));
});

test('D-118 if LINE refuses the card (400) the plain text is sent instead', async () => {
  const w = await world([{ memberId: 'ceo', daily: true }]);
  w.bind('team', U_CEO, 'ceo');
  const realFetch = w.deps.fetch; let n = 0;
  w.deps.fetch = async (url, init) => { if (url.includes('/message/push') && ++n === 1) return { status: 400 }; return realFetch(url, init); };
  await runCron(DIGEST, w.env, w.deps);
  assert.equal(w.sent.length, 1);
  assert.equal(w.sent[0].type, 'text');
});
