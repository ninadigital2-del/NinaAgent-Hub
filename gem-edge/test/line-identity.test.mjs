// D-117: linking / unlinking a LINE account is mirrored to Notion "LINE Identities" through Task Hub.
// Fake people, ids and keys only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { handleFetch } from '../src/index.js';

const HUB = 'https://example.github.io', TH = 'https://taskhub.example/exec';
const SEC = { team: 'team-secret', personal: 'personal-secret' };
const SESS = 'p'.repeat(40);
const ME = { memberId: 'm-pm', nickname: 'สมหญิง', accessLevel: 'Executive', tools: ['taskhub'] };
const UID = 'U' + 'a'.repeat(32);
let seq = 0, clock;

async function sign(body, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))));
}
function world(opts = {}) {
  clock = { now: Date.parse('2026-12-25T03:00:00Z') };
  const hubCalls = [];
  const env = { DB: makeD1(), HUB_ORIGIN: HUB, TASK_HUB_URL: TH, SESSION_PEPPER: 'pepper', EDGE_LINE_KEY: 'k'.repeat(64),
    LINE_CHANNEL_SECRET: SEC.team, LINE_CHANNEL_ACCESS_TOKEN: 'tok1', LINE2_CHANNEL_SECRET: SEC.personal, LINE2_CHANNEL_ACCESS_TOKEN: 'tok2' };
  const deps = { now: () => clock.now, sleep: async () => {}, fetch: async (url, init) => {
    if (url === TH) {
      const b = JSON.parse(init.body);
      if (b.action === 'syncLineIdentity') { hubCalls.push(b); if (opts.hubFails) throw new Error('down'); return { json: async () => ({ ok: true, data: { saved: true } }) }; }
      return { json: async () => (b.session === SESS ? { ok: true, data: { me: ME } } : { ok: false, error: { code: 'UNAUTHENTICATED' } }) };
    }
    if (url === 'https://api.line.me/v2/bot/info') return { ok: true, json: async () => ({ basicId: '@fakebot' }) };
    return { status: 200 };
  } };
  const hub = async (path, body = {}) => {
    clock.now += 6000;
    const r = await handleFetch(new Request('https://edge.example' + path, { method: 'POST', headers: { Origin: HUB }, body: JSON.stringify(Object.assign({ session: SESS }, body)) }), env, deps);
    return { status: r.status, body: await r.json() };
  };
  const line = async (channel, userId, text) => {
    const raw = JSON.stringify({ events: [{ type: 'message', webhookEventId: 'ev' + (++seq), replyToken: 'rt' + seq, source: { type: 'user', userId }, message: { type: 'text', id: String(seq), text } }] });
    clock.now += 1000;
    const r = await handleFetch(new Request('https://edge.example/line/webhook', { method: 'POST', headers: { 'X-Line-Signature': await sign(raw, SEC[channel]) }, body: raw }), env, deps);
    assert.equal(r.status, 200);
  };
  return { env, hub, line, hubCalls };
}
async function link(w, channel) {
  const s = await w.hub('/line/link/start', { channel });
  await w.line(channel, UID, 'ผูก ' + s.body.data.code);
}

test('linking writes the identity: right OA name, the member, the bot id', async () => {
  const w = world();
  await link(w, 'team');
  assert.equal(w.hubCalls.length, 1);
  const c = w.hubCalls[0];
  assert.equal(c.actAs, 'm-pm');
  assert.deepEqual(c.data, { op: 'upsert', lineUserId: UID, oaChannel: 'อาร์โนลด์', botBasicId: '@fakebot' });
  await link(w, 'personal');
  assert.equal(w.hubCalls[1].data.oaChannel, 'ผู้ว่าฯ ชัดช่า');
});

test('unlinking removes the identity', async () => {
  const w = world();
  await link(w, 'team');
  await w.hub('/line/unlink', { channel: 'team' });
  const last = w.hubCalls[w.hubCalls.length - 1];
  assert.deepEqual(last.data, { op: 'remove', lineUserId: UID, oaChannel: 'อาร์โนลด์' });
});

test('Task Hub being down never breaks linking', async () => {
  const w = world({ hubFails: true });
  await link(w, 'team');
  const rows = w.env.DB.raw.prepare('SELECT * FROM line_bindings WHERE revoked_at IS NULL').all();
  assert.equal(rows.length, 1);
});

test('without the delegate key nothing is sent', async () => {
  const w = world();
  delete w.env.EDGE_LINE_KEY;
  await link(w, 'team');
  assert.equal(w.hubCalls.length, 0);
});
