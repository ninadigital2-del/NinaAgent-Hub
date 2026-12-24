// LINE webhook tests (L-1, D-105). Fake ids and secrets only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { handleFetch } from '../src/index.js';

const SECRET = 'test-channel-secret';
const ME = 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1', STRANGER = 'Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2';
let seq = 0;

async function sign(body, secret = SECRET) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))));
}
function world(over = {}) {
  const sent = [];
  const env = Object.assign({ DB: makeD1(), HUB_ORIGIN: 'https://example.github.io', SESSION_PEPPER: 'pepper', LINE_CHANNEL_SECRET: SECRET,
    LINE_CHANNEL_ACCESS_TOKEN: 'tok' }, over);
  const deps = { now: () => Date.parse('2026-12-23T03:00:00Z'), sleep: async () => {},
    fetch: async (url, init) => { sent.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization }); return { status: 200 }; } };
  const post = async (payload, opts = {}) => {
    const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const sig = opts.sig === undefined ? await sign(raw) : opts.sig;
    const headers = sig ? { 'X-Line-Signature': sig } : {};
    return handleFetch(new Request('https://edge.example/line/webhook', { method: opts.method || 'POST', headers, body: opts.method === 'GET' ? undefined : raw }), env, deps);
  };
  const ev = (message, source = { type: 'user', userId: ME }, extra = {}) =>
    Object.assign({ type: 'message', webhookEventId: 'evt' + (++seq), replyToken: 'rt' + seq, source, message }, extra);
  const bind = (userId = ME, channel = 'team', memberId = 'm-1') => env.DB.raw.prepare(
    'INSERT OR REPLACE INTO line_bindings (channel, line_user_id, member_id, member_name, verified_at) VALUES (?, ?, ?, ?, ?)').run(channel, userId, memberId, 'ทดสอบ', 1);
  return { env, sent, post, ev, bind };
}
const rows = env => env.DB.raw.prepare('SELECT * FROM line_events').all();

test('bad or missing signature is rejected and nothing is recorded', async () => {
  const w = world();
  const body = { events: [w.ev({ type: 'text', id: '1', text: 'hi' })] };
  assert.equal((await w.post(body, { sig: await sign('x', 'wrong') })).status, 401);
  assert.equal((await w.post(body, { sig: '' })).status, 401);
  assert.equal(w.sent.length, 0);
  assert.equal(rows(w.env).length, 0);
});

test('LINE "Verify" (empty events) answers 200; not configured answers 503; GET is refused', async () => {
  const w = world();
  assert.equal((await w.post({ events: [] })).status, 200);
  assert.equal((await w.post({ events: [] }, { method: 'GET' })).status, 405);
  assert.equal((await world({ LINE_CHANNEL_SECRET: '' }).post({ events: [] })).status, 503);
});

test('a person who is not linked gets how to link; content and the raw user id are never stored', async () => {
  const w = world();
  assert.equal((await w.post({ events: [w.ev({ type: 'text', id: '1', text: 'ความลับของลูกค้า' }), w.ev({ type: 'image', id: '2' })] })).status, 200);
  assert.equal(w.sent.length, 2);
  assert.equal(w.sent[0].url, 'https://api.line.me/v2/bot/message/reply');
  assert.equal(w.sent[0].auth, 'Bearer tok');
  w.sent.forEach(s => assert.match(s.body.messages[0].text, /ยังไม่ได้เชื่อมบัญชี/));
  const all = JSON.stringify(rows(w.env));
  assert.ok(!all.includes('ความลับ') && !all.includes(ME), 'no content, no raw user id in D1');
  assert.deepEqual(rows(w.env).map(r => r.status), ['unlinked', 'unlinked']);
});

test('linked person: images / audio / files are not read — told to type text', async () => {
  const w = world(); w.bind();
  await w.post({ events: [w.ev({ type: 'image', id: '1' }), w.ev({ type: 'audio', id: '2' }), w.ev({ type: 'file', id: '3' })] });
  assert.equal(w.sent.length, 3);
  w.sent.forEach(s => assert.match(s.body.messages[0].text, /รับเฉพาะข้อความตัวอักษร/));
  assert.deepEqual(rows(w.env).map(r => r.status), ['not_text', 'not_text', 'not_text']);
});

test('"myid" is retired: it no longer returns anyone\'s LINE user id', async () => {
  const w = world();
  await w.post({ events: [w.ev({ type: 'text', id: '1', text: ' MyId ' }, { type: 'user', userId: STRANGER })] });
  assert.equal(w.sent.length, 1);
  assert.ok(!w.sent[0].body.messages[0].text.includes(STRANGER));
  assert.match(w.sent[0].body.messages[0].text, /ยังไม่ได้เชื่อมบัญชี/);
});

test('groups, rooms, follow events and unknown shapes are ignored without a trace', async () => {
  const w = world();
  await w.post({ events: [
    w.ev({ type: 'text', id: '1', text: 'hi' }, { type: 'group', groupId: 'G1', userId: ME }),
    w.ev({ type: 'text', id: '2', text: 'hi' }, { type: 'room', roomId: 'R1', userId: ME }),
    { type: 'follow', source: { type: 'user', userId: ME }, replyToken: 'x' },
    { type: 'message' }, null, 'junk'
  ] });
  assert.equal(w.sent.length, 0);
  assert.equal(rows(w.env).length, 0);
});

test('LINE redelivery of the same event is answered once', async () => {
  const w = world();
  const e = w.ev({ type: 'text', id: '1', text: 'hi' });
  await w.post({ events: [e] });
  await w.post({ events: [e] });
  assert.equal(w.sent.length, 1);
  assert.equal(rows(w.env).length, 1);
});

test('rate limit: over 20 a minute is dropped, one warning only', async () => {
  const w = world();
  const events = [];
  for (let i = 0; i < 25; i++) events.push(w.ev({ type: 'text', id: 'm' + i, text: 'hi' }));
  await w.post({ events: events.slice(0, 20) });
  await w.post({ events: events.slice(20) });
  const texts = w.sent.map(s => s.body.messages[0].text);
  assert.equal(texts.filter(t => /ถี่เกินไป/.test(t)).length, 1);
  assert.equal(w.sent.length, 21);   // 20 replies + 1 warning
  assert.ok(rows(w.env).some(r => r.status === 'rate_limited'));
});

test('a failing LINE reply API is recorded, webhook still answers 200', async () => {
  const w = world();
  const bad = { DB: w.env.DB };
  const env = Object.assign({}, w.env);
  const raw = JSON.stringify({ events: [w.ev({ type: 'text', id: '1', text: 'hi' })] });
  const res = await handleFetch(new Request('https://edge.example/line/webhook', { method: 'POST', headers: { 'X-Line-Signature': await sign(raw) }, body: raw }),
    env, { now: () => 1, sleep: async () => {}, fetch: async () => { throw new Error('down'); } });
  assert.equal(res.status, 200);
  assert.equal(rows(env)[0].status, 'reply_failed');
});

test('two OAs: each is matched by its own secret and answered with its own token; a link belongs to one OA only', async () => {
  const w = world({ LINE2_CHANNEL_SECRET: 'second-secret', LINE2_CHANNEL_ACCESS_TOKEN: 'tok2' });
  w.bind(ME, 'team');                                                                    // linked on OA 1 only
  const e1 = w.ev({ type: 'image', id: '1' });                                            // ME on OA 1 -> linked
  const e2 = w.ev({ type: 'image', id: '2' });                                            // ME on OA 2 -> not linked there
  const raw2 = JSON.stringify({ events: [e2] });
  assert.equal((await w.post({ events: [e1] })).status, 200);
  assert.equal((await w.post(raw2, { sig: await sign(raw2, 'second-secret') })).status, 200);
  assert.deepEqual(w.sent.map(s => s.auth), ['Bearer tok', 'Bearer tok2']);
  assert.match(w.sent[0].body.messages[0].text, /รับเฉพาะข้อความตัวอักษร/);
  assert.match(w.sent[1].body.messages[0].text, /ยังไม่ได้เชื่อมบัญชี/);
  assert.equal((await w.post(raw2, { sig: await sign(raw2, 'other') })).status, 401);   // a signature from neither secret
});
