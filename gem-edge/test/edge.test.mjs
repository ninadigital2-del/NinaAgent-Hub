// gem-edge tests: push crypto, browser routes, feed, quiet hours, digest, retries.
// Fake data only. Run: node --test gem-edge/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeD1 } from './d1-shim.mjs';
import { encryptPayload, generateVapidJwk, loadVapid, vapidHeader, unb64u, b64u, allowedEndpoint } from '../src/webpush.js';
import { isQuiet, thaiDay, digestMessage, assignedMessage } from '../src/messages.js';
import { handleFetch, runCron } from '../src/index.js';

const HUB = 'https://example.github.io';
const TH = 'https://taskhub.example/exec';
const SESS = { a: 's'.repeat(40), b: 't'.repeat(40), nope: 'n'.repeat(40) };
const ME = { a: { memberId: 'm-a', tools: ['taskhub'] }, b: { memberId: 'm-b', tools: ['taskhub'] }, nope: { memberId: 'm-x', tools: [] } };
const FEED = '*/2 * * * *', DIGEST = '30 1 * * MON-FRI';
// Wed 9 Dec 2026 10:00 Bangkok
const WORK = Date.parse('2026-12-09T03:00:00Z');

async function uaKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  return { kp, p256dh: b64u(pub), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
}

async function hk(salt, ikm, info, n) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, n * 8));
}

// What the browser does with an aes128gcm body (RFC 8291), written separately from the sender.
async function decrypt(ua, body) {
  body = new Uint8Array(body);
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.kp.privateKey, 256));
  const te = new TextEncoder(), uaPub = unb64u(ua.p256dh);
  const info = new Uint8Array([...te.encode('WebPush: info\0'), ...uaPub, ...asPub]);
  const ikm = await hk(unb64u(ua.auth), ecdh, info, 32);
  const cek = await hk(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  assert.equal(plain[plain.length - 1], 2, 'last-record delimiter');
  return new TextDecoder().decode(plain.slice(0, -1));
}

async function world() {
  const clock = { now: WORK };
  const th = { events: [], digest: [], calls: [] };
  const push = { status: 201, sent: [] };
  const env = { DB: makeD1(), HUB_ORIGIN: HUB, TASK_HUB_URL: TH, VAPID_SUBJECT: HUB + '/', VAPID_PRIVATE_JWK: await generateVapidJwk(),
    EDGE_NOTIFY_KEY: 'k'.repeat(64), SESSION_PEPPER: 'pepper' };
  const fetchFn = async (url, init) => {
    if (url === TH) {
      const b = JSON.parse(init.body);
      th.calls.push(b.action);
      const res = o => ({ json: async () => o });
      if (b.action === 'whoami') {
        const who = Object.keys(SESS).find(k => SESS[k] === b.session);
        return res(who ? { ok: true, data: { me: ME[who] } } : { ok: false, error: { code: 'UNAUTHENTICATED' } });
      }
      if (b.agentKey !== env.EDGE_NOTIFY_KEY) return res({ ok: false, error: { code: 'UNAUTHENTICATED' } });
      if (b.action === 'notifyFeed') return res({ ok: true, data: { events: th.events.filter(e => Date.parse(e.at) > Date.parse(b.data.since)), now: new Date(clock.now).toISOString() } });
      if (b.action === 'dueDigest') return res({ ok: true, data: { date: '', members: th.digest } });
    }
    push.sent.push({ url, init });
    return { status: typeof push.status === 'function' ? push.status(url) : push.status };
  };
  const deps = { fetch: fetchFn, now: () => clock.now, sleep: async ms => { clock.now += ms; } };
  const call = (path, body, origin = HUB) => handleFetch(new Request('https://edge.example' + path, { method: 'POST',
    headers: { Origin: origin, 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1' },
    body: JSON.stringify(body) }), env, deps).then(async r => ({ status: r.status, body: await r.json() }));
  async function subscribe(who, host = 'https://web.push.apple.com') {
    const ua = await uaKeys();
    const endpoint = host + '/' + Math.random().toString(36).slice(2);
    const r = await call('/push/subscribe', { session: SESS[who], subscription: { endpoint, keys: { p256dh: ua.p256dh, auth: ua.auth } } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return { ua, endpoint };
  }
  const assigned = (over = {}) => Object.assign({ key: 'assigned:p1:m-a:' + new Date(clock.now - 60000).toISOString(), type: 'task.assigned', memberId: 'm-a',
    taskId: 'HUB-12', subject: 'ส่งใบเสนอราคา Q1 ให้ Lumi', byName: 'ชัย', dueDate: '2026-12-11', at: new Date(clock.now - 60000).toISOString() }, over);
  return { env, deps, clock, th, push, call, subscribe, assigned };
}

test('payload encryption round-trips the RFC 8291 way; VAPID JWT verifies', async () => {
  const ua = await uaKeys();
  const body = await encryptPayload(ua, '{"title":"สวัสดี"}');
  assert.equal(await decrypt(ua, body), '{"title":"สวัสดี"}');
  const vapid = await loadVapid(await generateVapidJwk());
  assert.equal(unb64u(vapid.publicKey).length, 65);
  const h = await vapidHeader(vapid, 'https://fcm.googleapis.com/fcm/send/abc', HUB + '/', 1_800_000_000);
  const [, jwt, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  const [hd, cl, sig] = jwt.split('.');
  const claims = JSON.parse(new TextDecoder().decode(unb64u(cl)));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.exp, 1_800_000_000 + 12 * 3600);
  const pub = await crypto.subtle.importKey('raw', unb64u(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64u(sig), new TextEncoder().encode(hd + '.' + cl)));
});

test('only real push services are accepted as endpoints', () => {
  assert.ok(allowedEndpoint('https://fcm.googleapis.com/fcm/send/x'));
  assert.ok(allowedEndpoint('https://web.push.apple.com/abc'));
  assert.ok(allowedEndpoint('https://wns2-sg2p.notify.windows.com/w/?token=x'));
  assert.ok(!allowedEndpoint('https://evil.example/x'));
  assert.ok(!allowedEndpoint('http://fcm.googleapis.com/x'));
  assert.ok(!allowedEndpoint('https://fcm.googleapis.com:8443/x'));
  assert.ok(!allowedEndpoint('https://fcm.googleapis.com.evil.example/x'));
});

test('messages: Thai dates, quiet hours, digest lines', () => {
  assert.equal(thaiDay('2026-12-11'), 'ศุกร์ 11 ธ.ค.');
  assert.equal(thaiDay('2026-12-13T18:00:00Z'), 'จันทร์ 14 ธ.ค.');
  assert.equal(isQuiet(WORK), false);
  assert.equal(isQuiet(Date.parse('2026-12-09T13:00:00Z')), true, '20:00 Bangkok');
  assert.equal(isQuiet(Date.parse('2026-12-09T00:59:00Z')), true, '07:59 Bangkok');
  assert.equal(isQuiet(Date.parse('2026-12-12T03:00:00Z')), true, 'Saturday');
  assert.equal(digestMessage({ overdue: 2, today: 3, tomorrow: 1 }).body, 'เลยกำหนด 2 · ครบวันนี้ 3 · พรุ่งนี้ 1');
  assert.equal(digestMessage({ overdue: 1, today: 2, inbox: 4 }).body, 'เลยกำหนด 1 · ครบวันนี้ 2 · Inbox รอคัด 4');
  assert.equal(digestMessage({}), null, 'nothing = no digest');
  // D-112: names under the counts
  assert.equal(digestMessage({ today: 1, tomorrow: 3, items: [{ k: 't', t: 'ตามใบเสนอราคาลูกค้าเอ' }] }).body, 'ครบวันนี้ 1 · พรุ่งนี้ 3\n• ตามใบเสนอราคาลูกค้าเอ');
  assert.equal(digestMessage({ overdue: 1, today: 2, tomorrow: 1, items: [{ k: 'o', t: 'ส่งสัญญาลูกค้าบี' }, { k: 't', t: 'นัดประชุมแบรนด์ซี' }] }).body,
    'เลยกำหนด 1 · ครบวันนี้ 2 · พรุ่งนี้ 1\n• เลยกำหนด: ส่งสัญญาลูกค้าบี\n• นัดประชุมแบรนด์ซี\n+ อีก 1 งาน');
  assert.equal(digestMessage({ today: 1, items: [{ k: 't', t: 'ก'.repeat(60) }] }).body.split('\n')[1], '• ' + 'ก'.repeat(39) + '…', 'long names are clipped');
  assert.equal(digestMessage({ tomorrow: 3 }).body, 'พรุ่งนี้ 3', 'nothing urgent = counts only');
  assert.equal(digestMessage({ today: 2 }).body, 'ครบวันนี้ 2', 'an old Task Hub API without names keeps the old text');
  assert.deepEqual(assignedMessage({ byName: 'ชัย', subject: 'ส่งใบเสนอราคา Q1 ให้ Lumi', dueDate: '2026-12-11', taskId: 'HUB-12' }),
    { title: '🆕 งานใหม่จากชัย', body: 'ส่งใบเสนอราคา Q1 ให้ Lumi · ส่งศุกร์ 11 ธ.ค.', url: 'task-hub.html?task=HUB-12', tag: 'task-HUB-12' });
});

test('routes: subscribe / list / prefs / unsubscribe are per person; session checked and cached', async () => {
  const w = await world();
  const { endpoint } = await w.subscribe('a');
  let me = await w.call('/push/me', { session: SESS.a, endpoint });
  assert.equal(me.body.data.devices.length, 1);
  assert.equal(me.body.data.devices[0].label, 'iPhone · Safari');
  assert.equal(me.body.data.devices[0].current, true);
  assert.deepEqual(me.body.data.prefs, { assigned: true, digest: true });
  assert.equal(w.th.calls.filter(a => a === 'whoami').length, 1, 'whoami cached for 5 minutes');
  const other = await w.call('/push/me', { session: SESS.b });
  assert.equal(other.body.data.devices.length, 0, 'B cannot see A\'s devices');
  await w.call('/push/unsubscribe', { session: SESS.b, id: me.body.data.devices[0].id });
  me = await w.call('/push/me', { session: SESS.a });
  assert.equal(me.body.data.devices.length, 1, 'B cannot remove A\'s device');
  assert.deepEqual((await w.call('/push/prefs', { session: SESS.a, digest: false })).body.data.prefs, { assigned: true, digest: false });
  me = await w.call('/push/unsubscribe', { session: SESS.a, endpoint });
  assert.equal(me.body.data.devices.length, 0);
});

test('routes: refuse bad session, no Task Hub tick, other origins, non-push endpoints', async () => {
  const w = await world();
  assert.equal((await w.call('/push/me', { session: 'x'.repeat(40) })).status, 401);
  assert.equal((await w.call('/push/me', {})).status, 401);
  assert.equal((await w.call('/push/me', { session: SESS.nope })).status, 403);
  assert.equal((await w.call('/push/me', { session: SESS.a }, 'https://evil.example')).status, 403);
  const ua = await uaKeys();
  const r = await w.call('/push/subscribe', { session: SESS.a, subscription: { endpoint: 'https://evil.example/x', keys: { p256dh: ua.p256dh, auth: ua.auth } } });
  assert.equal(r.status, 400);
  const cfg = await handleFetch(new Request('https://edge.example/push/config'), w.env, w.deps);
  assert.equal(unb64u((await cfg.json()).data.publicKey).length, 65);
  assert.equal((await handleFetch(new Request('https://edge.example/nope'), w.env, w.deps)).status, 404);
});

test('test button sends only to my devices, rate limited', async () => {
  const w = await world();
  const { ua, endpoint } = await w.subscribe('a');
  await w.subscribe('b');
  const r = await w.call('/push/test', { session: SESS.a });
  assert.deepEqual(r.body.data, { sent: 1, failed: 0 });
  assert.equal(w.push.sent.length, 1);
  assert.equal(w.push.sent[0].url, endpoint);
  assert.equal(JSON.parse(await decrypt(ua, w.push.sent[0].init.body)).tag, 'test');
  assert.match(w.push.sent[0].init.headers.Authorization, /^vapid t=/);
  assert.equal((await w.call('/push/test', { session: SESS.a })).status, 429);
});

test('feed (D-064): up to 3 new tasks → individual pushes; more than 3 → one "มีงานใหม่ N งาน" push', async () => {
  const mk = (w, n) => { for (let i = 1; i <= n; i++) w.th.events.push(w.assigned({ key: 'assigned:t' + i, taskId: 'HUB-' + (100 + i), subject: 'งานลับ ' + i })); };
  const w3 = await world();
  await w3.subscribe('a'); mk(w3, 3);
  assert.equal((await runCron(FEED, w3.env, w3.deps)).pushed, 3, '3 tasks stay individual');

  const w = await world();
  const { ua } = await w.subscribe('a'); mk(w, 5);
  const out = await runCron(FEED, w.env, w.deps);
  assert.equal(out.pushed, 1, 'one push for 5 tasks');
  assert.equal(w.push.sent.length, 1);
  const msg = JSON.parse(await decrypt(ua, w.push.sent[0].init.body));
  assert.equal(msg.title, '🆕 มีงานใหม่ 5 งาน');
  assert.equal(msg.url, 'task-hub.html');
  assert.ok(!msg.body.includes('งานลับ'), 'no subjects in a bulk push');
  const dump = JSON.stringify(w.env.DB.raw.prepare('SELECT * FROM events').all());
  assert.ok(!dump.includes('งานลับ'), 'subjects never stored in D1');
  w.clock.now += 120000;
  await runCron(FEED, w.env, w.deps);
  assert.equal(w.push.sent.length, 1, 'deduped on the next poll');
});

test('feed: new assignment pushed once with the subject inside the encrypted payload only', async () => {
  const w = await world();
  const { ua } = await w.subscribe('a');
  w.th.events.push(w.assigned());
  const out = await runCron(FEED, w.env, w.deps);
  assert.equal(out.pushed, 1);
  const msg = JSON.parse(await decrypt(ua, w.push.sent[0].init.body));
  assert.equal(msg.title, '🆕 งานใหม่จากชัย');
  assert.equal(msg.body, 'ส่งใบเสนอราคา Q1 ให้ Lumi · ส่งศุกร์ 11 ธ.ค.');
  assert.equal(msg.url, 'task-hub.html?task=HUB-12');
  w.clock.now += 120000;
  await runCron(FEED, w.env, w.deps);
  assert.equal(w.push.sent.length, 1, 'deduped on the next poll');
  const dump = JSON.stringify(w.env.DB.raw.prepare('SELECT * FROM events').all());
  assert.ok(!dump.includes('Lumi'), 'subject never stored in D1');
});

test('feed: switch off = nothing; lease stops overlapping runs; old assignments not pushed', async () => {
  const w = await world();
  await w.subscribe('a');
  await w.call('/push/prefs', { session: SESS.a, assigned: false });
  w.th.events.push(w.assigned());
  await runCron(FEED, w.env, w.deps);
  assert.equal(w.push.sent.length, 0);
  await w.call('/push/prefs', { session: SESS.a, assigned: true });
  w.env.DB.raw.prepare('UPDATE feed_state SET lease_until = ?').run(w.clock.now + 60000);
  assert.deepEqual(await runCron(FEED, w.env, w.deps), { skipped: 'lease' });
  w.env.DB.raw.prepare('UPDATE feed_state SET lease_until = 0, cursor = NULL').run();
  w.th.events.push(w.assigned({ key: 'assigned:old', at: new Date(w.clock.now - 3 * 3600000).toISOString() }));
  await runCron(FEED, w.env, w.deps);
  assert.equal(w.push.sent.length, 0);
});

test('quiet hours: assignment at 21:00 waits, then the 08:30 digest counts it with the due-date lines', async () => {
  const w = await world();
  const { ua } = await w.subscribe('a');
  w.clock.now = Date.parse('2026-12-09T14:00:00Z'); // 21:00 Bangkok
  w.th.events.push(w.assigned());
  await runCron(FEED, w.env, w.deps);
  assert.equal(w.push.sent.length, 0, 'quiet');
  w.clock.now = Date.parse('2026-12-10T01:30:00Z'); // Thu 08:30 Bangkok
  w.th.digest = [{ memberId: 'm-a', overdue: 1, today: 2, tomorrow: 0, inbox: 0 }, { memberId: 'm-b', overdue: 1, today: 0, tomorrow: 0, inbox: 0 }];
  await runCron(DIGEST, w.env, w.deps);
  assert.equal(w.push.sent.length, 1, 'm-b has no device');
  const msg = JSON.parse(await decrypt(ua, w.push.sent[0].init.body));
  assert.equal(msg.title, '☀️ งานวันนี้ของคุณ');
  assert.equal(msg.body, 'เลยกำหนด 1 · ครบวันนี้ 2 · งานใหม่ 1');
  await runCron(DIGEST, w.env, w.deps);
  assert.equal(w.push.sent.length, 1, 'one digest per person per day');
});

test('digest switch off and "nothing to report" send nothing', async () => {
  const w = await world();
  await w.subscribe('a');
  await w.subscribe('b');
  await w.call('/push/prefs', { session: SESS.a, digest: false });
  w.clock.now = Date.parse('2026-12-10T01:30:00Z');
  w.th.digest = [{ memberId: 'm-a', overdue: 3, today: 0, tomorrow: 0, inbox: 0 }];
  await runCron(DIGEST, w.env, w.deps);
  assert.equal(w.push.sent.length, 0);
});

test('delivery: 410 removes the device; 500 retries after 1 min with a subject-free message', async () => {
  const w = await world();
  const a = await w.subscribe('a', 'https://fcm.googleapis.com/fcm/send');
  const b = await w.subscribe('a', 'https://updates.push.services.mozilla.com/wpush/v2');
  w.push.status = url => (url === a.endpoint ? 410 : 500);
  w.th.events.push(w.assigned());
  await runCron(FEED, w.env, w.deps);
  const devs = w.env.DB.raw.prepare('SELECT endpoint FROM devices').all();
  assert.deepEqual(devs.map(d => d.endpoint), [b.endpoint], 'gone device removed');
  w.push.status = 201;
  w.clock.now += 30000;
  await runCron(FEED, w.env, w.deps);
  assert.equal(w.push.sent.length, 2, 'not yet');
  w.clock.now += 60000;
  await runCron(FEED, w.env, w.deps);
  assert.equal(w.push.sent.length, 3);
  const msg = JSON.parse(await decrypt(b.ua, w.push.sent[2].init.body));
  assert.equal(msg.body, 'HUB-12 · แตะเพื่อดูงาน');
  assert.equal(w.env.DB.raw.prepare("SELECT status FROM deliveries WHERE device_id IN (SELECT id FROM devices)").get().status, 'sent');
});

test('recovery: Task Hub down for a few rounds → nothing lost, nothing doubled once it is back', async () => {
  const w = await world();
  await w.subscribe('a');
  w.th.events.push(w.assigned());
  const real = w.deps.fetch;
  let down = true;
  w.deps.fetch = async (url, init) => { if (down && url === TH) throw new Error('network'); return real(url, init); };
  for (let i = 0; i < 3; i++) { await assert.rejects(runCron(FEED, w.env, w.deps)); w.clock.now += 120000; }
  assert.equal(w.push.sent.length, 0, 'nothing sent while Task Hub is unreachable');
  const failed = w.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM job_runs WHERE job = 'feed' AND ok = 0").get();
  assert.equal(failed.n, 3, 'every failed round is recorded');
  down = false;
  const out = await runCron(FEED, w.env, w.deps);
  assert.equal(out.pushed, 1, 'the assignment made during the outage is delivered after recovery');
  w.clock.now += 120000;
  await runCron(FEED, w.env, w.deps);
  assert.equal(w.push.sent.length, 1, 'and not again on the next round');
});

test('a person who loses access (Inactive / signed out) is refused as soon as the 5-minute check cache runs out', async () => {
  const w = await world();
  assert.equal((await w.call('/push/me', { session: SESS.a })).status, 200);
  const keep = SESS.a;
  try {
    SESS.a = 'revoked-' + 'z'.repeat(40); // Task Hub no longer recognises this session
    assert.equal((await w.call('/push/me', { session: keep })).status, 200, 'within the cache window the old answer is reused (bounded to 5 min)');
    w.clock.now += 6 * 60000;
    assert.equal((await w.call('/push/me', { session: keep })).status, 401, 'after the window Task Hub is asked again and refuses');
    const ua = await uaKeys();
    const r = await w.call('/push/subscribe', { session: keep, subscription: { endpoint: 'https://web.push.apple.com/x', keys: { p256dh: ua.p256dh, auth: ua.auth } } });
    assert.equal(r.status, 401, 'cannot register a device either');
  } finally { SESS.a = keep; }
});

test('cron does nothing until the secrets are set', async () => {
  const w = await world();
  delete w.env.VAPID_PRIVATE_JWK;
  assert.deepEqual(await runCron(FEED, w.env, w.deps), { skipped: 'not configured' });
});

test('wrangler.toml cron triggers match the code and name their weekdays (Cloudflare: 1 = Sunday, so "1-5" skipped Friday)', async () => {
  const { readFileSync } = await import('node:fs');
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const line = toml.split('\n').find(l => /^crons\s*=/.test(l));
  const crons = [...line.matchAll(/"([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(crons.sort(), [DIGEST, FEED].sort(), 'both triggers registered, spelled exactly as the code compares them');
  const dow = DIGEST.split(' ')[4];
  assert.match(dow, /^[A-Za-z]/, 'weekday field uses names');
});
