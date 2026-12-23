// LINE account linking tests (L-2, D-106). Fake people, ids and secrets only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { handleFetch } from '../src/index.js';

const HUB = 'https://example.github.io', TH = 'https://taskhub.example/exec';
const SEC = { team: 'team-secret', personal: 'personal-secret' };
const SESS = { exec: 'e'.repeat(40), pm: 'p'.repeat(40) };
const ME = { exec: { memberId: 'm-exec', nickname: 'สมชาย', accessLevel: 'Executive', tools: ['taskhub'] },
             pm: { memberId: 'm-pm', nickname: 'สมหญิง', accessLevel: 'Manager', tools: ['taskhub'] } };
const U = { a: 'U' + 'a'.repeat(32), b: 'U' + 'b'.repeat(32), c: 'U' + 'c'.repeat(32) };
let seq = 0, clock;

async function sign(body, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))));
}
function world() {
  clock = { now: Date.parse('2026-12-23T03:00:00Z') };
  const sent = [];
  const env = { DB: makeD1(), HUB_ORIGIN: HUB, TASK_HUB_URL: TH, SESSION_PEPPER: 'pepper',
    LINE_CHANNEL_SECRET: SEC.team, LINE_CHANNEL_ACCESS_TOKEN: 'tok1', LINE_ALLOWED_USER_IDS: '',
    LINE2_CHANNEL_SECRET: SEC.personal, LINE2_CHANNEL_ACCESS_TOKEN: 'tok2', LINE2_ALLOWED_USER_IDS: '' };
  const deps = { now: () => clock.now, sleep: async () => {}, fetch: async (url, init) => {
    if (url === TH) {
      const b = JSON.parse(init.body);
      const who = Object.keys(SESS).find(k => SESS[k] === b.session);
      return { json: async () => (who ? { ok: true, data: { me: ME[who] } } : { ok: false, error: { code: 'UNAUTHENTICATED' } }) };
    }
    sent.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
    return { status: 200 };
  } };
  const hub = async (who, path, body = {}, origin = HUB) => {
    clock.now += 6000;   // clears the "just asked" cooldown between calls
    const r = await handleFetch(new Request('https://edge.example' + path, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(Object.assign({ session: SESS[who] || 'x'.repeat(40) }, body)) }), env, deps);
    return { status: r.status, body: await r.json() };
  };
  const line = async (channel, userId, text) => {
    const raw = JSON.stringify({ events: [{ type: 'message', webhookEventId: 'ev' + (++seq), replyToken: 'rt' + seq, source: { type: 'user', userId }, message: { type: 'text', id: String(seq), text } }] });
    const before = sent.length;
    clock.now += 1000;
    const r = await handleFetch(new Request('https://edge.example/line/webhook', { method: 'POST', headers: { 'X-Line-Signature': await sign(raw, SEC[channel]) }, body: raw }), env, deps);
    assert.equal(r.status, 200);
    return sent.length > before ? sent[sent.length - 1] : null;
  };
  return { env, hub, line, sent };
}
const bindings = env => env.DB.raw.prepare('SELECT * FROM line_bindings').all();

test('a person gets a 6-digit code; only its hash is stored; typing it in LINE links them (no allowlist needed)', async () => {
  const w = world();
  const s = await w.hub('pm', '/line/link/start', { channel: 'team' });
  assert.equal(s.status, 200);
  assert.match(s.body.data.code, /^\d{6}$/);
  assert.equal(s.body.data.expiresAt - clock.now < 600000 + 6000, true);
  assert.ok(!JSON.stringify(w.env.DB.raw.prepare('SELECT * FROM line_link_codes').all()).includes(s.body.data.code));
  const rep = await w.line('team', U.a, 'ผูก ' + s.body.data.code);
  assert.equal(rep.auth, 'Bearer tok1');
  assert.match(rep.body.messages[0].text, /ผูกกับบัญชี GEM Hub/);
  assert.match(rep.body.messages[0].text, /สมหญิง/);
  const me = await w.hub('pm', '/line/me');
  assert.equal(me.body.data.channels.length, 1);
  assert.equal(me.body.data.channels[0].linked, true);
  assert.equal(bindings(w.env)[0].member_id, 'm-pm');
});

test('a code works once, and only in the channel it was issued for', async () => {
  const w = world();
  const { body } = await w.hub('exec', '/line/link/start', { channel: 'team' });
  const code = body.data.code;
  const wrong = await w.line('personal', U.a, 'ผูก ' + code);
  assert.match(wrong.body.messages[0].text, /ไม่ถูกต้องหรือหมดอายุ/);
  assert.equal(bindings(w.env).length, 0);
  assert.match((await w.line('team', U.a, 'ผูก ' + code)).body.messages[0].text, /ผูกกับบัญชี/);
  assert.match((await w.line('team', U.b, 'ผูก ' + code)).body.messages[0].text, /ไม่ถูกต้องหรือหมดอายุ/);
  assert.equal(bindings(w.env).length, 1);
});

test('an expired code is refused; asking again replaces the waiting code', async () => {
  const w = world();
  const first = (await w.hub('pm', '/line/link/start', { channel: 'team' })).body.data.code;
  const second = (await w.hub('pm', '/line/link/start', { channel: 'team' })).body.data.code;
  assert.match((await w.line('team', U.a, 'ผูก ' + first)).body.messages[0].text, /ไม่ถูกต้องหรือหมดอายุ/);
  clock.now += 11 * 60000;
  assert.match((await w.line('team', U.a, 'ผูก ' + second)).body.messages[0].text, /ไม่ถูกต้องหรือหมดอายุ/);
  assert.equal(bindings(w.env).length, 0);
});

test('the personal LINE is hidden from, and refused for, anyone who is not Executive/admin', async () => {
  const w = world();
  const pmMe = await w.hub('pm', '/line/me');
  assert.deepEqual(pmMe.body.data.channels.map(c => c.id), ['team']);
  const denied = await w.hub('pm', '/line/link/start', { channel: 'personal' });
  assert.equal(denied.status, 403);
  const execMe = await w.hub('exec', '/line/me');
  assert.deepEqual(execMe.body.data.channels.map(c => c.id), ['team', 'personal']);
  assert.equal((await w.hub('exec', '/line/link/start', { channel: 'personal' })).status, 200);
});

test('bad session, bad channel and a foreign website are all refused', async () => {
  const w = world();
  assert.equal((await w.hub('nobody', '/line/me')).status, 401);
  assert.equal((await w.hub('pm', '/line/link/start', { channel: 'nope' })).status, 400);
  assert.equal((await w.hub('pm', '/line/me', {}, 'https://evil.example')).status, 403);
});

test('unlink removes only my own link; linking again moves it to the new LINE account', async () => {
  const w = world();
  let code = (await w.hub('pm', '/line/link/start', { channel: 'team' })).body.data.code;
  await w.line('team', U.a, 'ผูก ' + code);
  code = (await w.hub('exec', '/line/link/start', { channel: 'team' })).body.data.code;
  await w.line('team', U.b, 'ผูก ' + code);
  const un = await w.hub('pm', '/line/unlink', { channel: 'team' });
  assert.equal(un.body.data.channels[0].linked, false);
  const rows = bindings(w.env);
  assert.equal(rows.find(r => r.member_id === 'm-pm').revoked_at !== null, true);
  assert.equal(rows.find(r => r.member_id === 'm-exec').revoked_at, null);
  code = (await w.hub('exec', '/line/link/start', { channel: 'team' })).body.data.code;
  await w.line('team', U.c, 'ผูก ' + code);
  const active = bindings(w.env).filter(r => r.member_id === 'm-exec' && !r.revoked_at);
  assert.equal(active.length, 1);
  assert.equal(active[0].line_user_id, U.c);
});

test('guessing is throttled: after 5 wrong codes even the right code is refused for 10 minutes', async () => {
  const w = world();
  const code = (await w.hub('pm', '/line/link/start', { channel: 'team' })).body.data.code;
  const bad = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await w.line('team', U.a, 'ผูก ' + bad);
  const blocked = await w.line('team', U.a, 'ผูก ' + code);
  assert.match(blocked.body.messages[0].text, /พักการผูกชั่วคราว/);
  assert.equal(bindings(w.env).length, 0);
  clock.now += 11 * 60000;
  assert.match((await w.line('team', U.a, 'ผูก ' + code)).body.messages[0].text, /ไม่ถูกต้องหรือหมดอายุ/); // code itself has expired by now
});

test('cancel drops the waiting code', async () => {
  const w = world();
  const code = (await w.hub('pm', '/line/link/start', { channel: 'team' })).body.data.code;
  const c = await w.hub('pm', '/line/link/cancel', { channel: 'team' });
  assert.equal(c.body.data.channels[0].pendingUntil, null);
  assert.match((await w.line('team', U.a, 'ผูก ' + code)).body.messages[0].text, /ไม่ถูกต้องหรือหมดอายุ/);
});
