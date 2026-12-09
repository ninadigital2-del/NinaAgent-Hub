// Hub notifications panel (hub-push.js) end to end: the real Hub page in
// Chromium, every gem-edge call answered by the real Worker code (D1 on
// SQLite), Task Hub whoami/logout faked. The browser's push subscription is
// faked (no push service here). Fake data only.
// Run: node tests/hub-push.browser.mjs   (SHOTS_DIR=... saves screenshots)
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { makeD1 } from '../gem-edge/test/d1-shim.mjs';
import { generateVapidJwk, b64u } from '../gem-edge/src/webpush.js';
import { handleFetch } from '../gem-edge/src/index.js';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.SHOTS_DIR || '';
const EDGE = 'https://edge.test';
const TASK_HUB = fs.readFileSync(path.join(ROOT, 'hub-auth.js'), 'utf8').match(/production:\s*'([^']+)'/)[1];
const SESSION = 'e2e-session-'.padEnd(40, 'x');
const ME = { memberId: 'm-coo', nickname: 'ชัย', roles: ['COO'], permissions: [], isAdmin: true, tools: ['taskhub'] };

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok - ' + name); }
  catch (e) { failed++; console.log('  FAIL - ' + name + '\n    ' + (e && e.stack || e)); }
}

function serve() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://localhost');
      const p = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname);
      const f = path.join(ROOT, path.normalize(p));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      let body = fs.readFileSync(f);
      if (p === '/hub-push.js') body = String(body).replace(/var EDGE_URL = '[^']*';/, "var EDGE_URL = '" + EDGE + "';");
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }[path.extname(f)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type + (type.startsWith('text') ? '; charset=utf-8' : '') });
      res.end(body);
    });
    srv.listen(0, () => resolve(srv));
  });
}

async function uaKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { p256dh: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) };
}

async function world() {
  const push = [], calls = [];
  const env = { DB: makeD1(), HUB_ORIGIN: '', TASK_HUB_URL: TASK_HUB, VAPID_SUBJECT: 'https://example.test/', VAPID_PRIVATE_JWK: await generateVapidJwk(),
    EDGE_NOTIFY_KEY: 'k'.repeat(64), SESSION_PEPPER: 'p' };
  const deps = {
    now: () => Date.now(), sleep: async () => {},
    fetch: async (url, init) => {
      if (url === TASK_HUB) {
        const b = JSON.parse(init.body);
        return { json: async () => (b.session === SESSION ? { ok: true, data: { me: ME } } : { ok: false, error: { code: 'UNAUTHENTICATED' } }) };
      }
      push.push(url);
      return { status: 201 };
    }
  };
  return { env, deps, push, calls, state: { delayMs: 0 } };
}

async function openHub(browser, w, opts = {}) {
  const ctx = await browser.newContext(opts.device ? devices[opts.device] : { viewport: { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const keys = await uaKeys();
  w.env.HUB_ORIGIN = opts.origin;
  await ctx.route(/^https?:\/\/(?!localhost|edge\.test)/, async r => {
    if (r.request().url() === TASK_HUB) {
      const b = JSON.parse(r.request().postData() || '{}');
      w.calls.push(b.action);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b.action === 'whoami' ? { ok: true, data: { me: ME } } : { ok: true, data: {} }) });
    }
    if (r.request().url().startsWith('https://cdnjs.cloudflare.com/')) return r.continue().catch(() => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    return r.fulfill({ status: 200, contentType: 'text/plain', body: '' });
  });
  await ctx.route(EDGE + '/**', async r => {
    const req = r.request();
    w.calls.push('edge' + new URL(req.url()).pathname);
    if (w.state.delayMs) await new Promise(res => setTimeout(res, w.state.delayMs));
    const res = await handleFetch(new Request(req.url(), { method: req.method(), headers: await req.allHeaders(), body: req.method() === 'POST' ? req.postData() : undefined }), w.env, w.deps);
    await r.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
  });
  await ctx.addInitScript(([s, me, keys, noPush]) => {
    localStorage.setItem('th_session', JSON.stringify(s));
    localStorage.setItem('th_me', JSON.stringify(me));
    if (noPush) { delete window.PushManager; return; }
    let sub = null, perm = 'default';
    const make = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/e2e-' + Math.random().toString(36).slice(2),
      toJSON() { return { endpoint: this.endpoint, keys }; }, unsubscribe: async () => { sub = null; return true; } });
    PushManager.prototype.getSubscription = async function () { return sub; };
    PushManager.prototype.subscribe = async function () { sub = sub || make(); return sub; };
    Object.defineProperty(Notification, 'permission', { get: () => perm, configurable: true });
    Notification.requestPermission = async () => (perm = 'granted');
  }, [SESSION, ME, keys, !!opts.noPush]);
  const page = await ctx.newPage();
  await page.goto(opts.base + '/index.html');
  return { ctx, page };
}

const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name) }); };

(async () => {
  const srv = await serve();
  const base = 'http://localhost:' + srv.address().port;
  const browser = await chromium.launch();

  await test('service worker has no fetch handler or cache (D-025)', async () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.ok(!/addEventListener\(\s*['"]fetch/.test(sw));
    assert.ok(!/caches\./.test(sw));
  });

  await test('🔔 → turn on: busy button, device listed as this one, test push reaches it, switch saves', async () => {
    const w = await world();
    const { ctx, page } = await openHub(browser, w, { base, origin: base });
    await page.getByRole('button', { name: 'การแจ้งเตือน' }).click();
    await page.getByText('🔕 เครื่องนี้ยังไม่ได้รับการแจ้งเตือน').waitFor();
    await shot(page, 'push-1-off.png');
    w.state.delayMs = 1500;
    await page.getByRole('button', { name: 'เปิดการแจ้งเตือน' }).click();
    const busyBtn = page.getByRole('button', { name: /กำลังเปิด/ });
    await busyBtn.waitFor();
    assert.ok(await busyBtn.isDisabled());
    await shot(page, 'push-2-busy.png');
    await page.getByText('🔔 เครื่องนี้รับการแจ้งเตือนอยู่').waitFor();
    w.state.delayMs = 0;
    await page.getByText('(เครื่องนี้)').waitFor();
    assert.equal(w.env.DB.raw.prepare('SELECT member_id FROM devices').get().member_id, 'm-coo');
    await page.getByRole('button', { name: 'ส่งทดสอบ' }).click();
    await page.getByText(/ส่งแล้ว 1 เครื่อง/).waitFor();
    assert.equal(w.push.length, 1);
    assert.ok(w.push[0].startsWith('https://fcm.googleapis.com/fcm/send/e2e-'));
    await shot(page, 'push-3-on.png');
    await page.getByLabel('สรุปเช้า').uncheck({ force: true });
    await page.getByText('ปิดสรุปเช้าแล้ว').waitFor();
    assert.equal(w.env.DB.raw.prepare('SELECT digest FROM prefs').get().digest, 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.hp-overlay').count(), 0);
    await ctx.close();
  });

  await test('sign-out removes this device before the session is cleared', async () => {
    const w = await world();
    const { ctx, page } = await openHub(browser, w, { base, origin: base });
    await page.getByRole('button', { name: 'การแจ้งเตือน' }).click();
    await page.getByRole('button', { name: 'เปิดการแจ้งเตือน' }).click();
    await page.getByText('🔔 เครื่องนี้รับการแจ้งเตือนอยู่').waitFor();
    await page.keyboard.press('Escape');
    w.calls.length = 0;
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await page.getByText('ออกจากระบบแล้ว').waitFor();
    assert.equal(w.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM devices').get().n, 0);
    assert.ok(w.calls.indexOf('edge/push/unsubscribe') !== -1 && w.calls.indexOf('edge/push/unsubscribe') < w.calls.indexOf('logout'), w.calls.join(','));
    await ctx.close();
  });

  await test('another site cannot use the Worker (origin check + CORS)', async () => {
    const w = await world();
    const { ctx, page } = await openHub(browser, w, { base, origin: 'https://ninadigital2-del.github.io' });
    await page.getByRole('button', { name: 'การแจ้งเตือน' }).click();
    await page.getByText('เชื่อมต่อไม่ได้ กรุณาลองใหม่').waitFor(); // the browser may not even read the refusal
    assert.ok(w.calls.includes('edge/push/me'), 'the request did reach the Worker');
    assert.equal(w.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM auth_cache').get().n, 0, 'session never checked');
    await ctx.close();
  });

  await test('iPhone in Safari (not installed): shows the Add to Home Screen steps', async () => {
    const w = await world();
    const { ctx, page } = await openHub(browser, w, { base, origin: base, device: 'iPhone 13', noPush: true });
    await page.evaluate(() => document.getElementById('menuToggle').click());
    await page.getByRole('button', { name: 'การแจ้งเตือน' }).click();
    await page.getByText('เพิ่มไปยังหน้าจอโฮม').waitFor();
    await shot(page, 'push-4-iphone-guide.png');
    await ctx.close();
  });

  await browser.close();
  srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
})();
