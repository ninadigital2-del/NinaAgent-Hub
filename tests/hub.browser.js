'use strict';
// NinaAgent Hub shell: a browser refresh must come back to the open tool, and
// the tool bar's refresh reloads only the tool (the menu page never navigates).
// Run: node tests/hub.browser.js   (SHOTS_DIR=... to save screenshots)
const path = require('path');
const http = require('http');
const fs = require('fs');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.SHOTS_DIR || '';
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
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      res.end(fs.readFileSync(f));
    });
    srv.listen(0, () => resolve(srv));
  });
}

(async () => {
  const srv = await serve();
  const base = 'http://localhost:' + srv.address().port;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // Outside world (Apps Script tools, fonts, CDNs, logging): answer with an empty page.
  await ctx.route(/^https?:\/\/(?!localhost)/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>tool</title><p>tool</p>' }));
  await ctx.addInitScript(() => {
    localStorage.setItem('th_session', JSON.stringify('test-session'));
    localStorage.setItem('th_me', JSON.stringify({ nickname: 'ทีมทดสอบ', isAdmin: true }));
  });
  const page = await ctx.newPage();
  await page.goto(base + '/index.html');
  const tools = await page.$$eval('.sidebar-tool-link', els => els.map(e => (e.getAttribute('onclick').match(/\(this,\s*'([^']+)'/) || [])[1]).filter(Boolean));
  assert.ok(tools.length >= 8, 'menu tools found: ' + tools.length);

  console.log('Hub — browser refresh stays on the open tool');
  for (const name of tools) {
    await test(name, async () => {
      await page.goto(base + '/index.html#dashboard');
      await page.evaluate(n => {
        const link = Array.prototype.find.call(document.querySelectorAll('.sidebar-tool-link'), e => e.getAttribute('onclick').indexOf("'" + n + "'") !== -1);
        loadToolInFrame(link, n, (link.getAttribute('onclick').match(/'([^']+)'\)\s*$/) || [])[1]);
      }, name);
      const hash = await page.evaluate(() => location.hash);
      await page.reload();
      await page.waitForFunction(() => document.getElementById('iframe-view').style.display === 'block', null, { timeout: 5000 });
      assert.strictEqual(await page.evaluate(() => location.hash), hash);
      assert.strictEqual(await page.locator('#tool-bar-name').textContent(), name);
    });
  }

  console.log('Hub — tool bar refresh');
  await test('refresh reloads only the tool; spinner while loading; menu page does not navigate', async () => {
    await page.goto(base + '/index.html#content-performance');
    await page.waitForFunction(() => document.getElementById('iframe-view').style.display === 'block');
    await page.waitForTimeout(500);
    let mainNavs = 0;
    const onNav = f => { if (f === page.mainFrame()) mainNavs++; };
    page.on('framenavigated', onNav);
    await page.evaluate(() => { window.__marker = 1; });
    // Hold the tool's reload so the busy state can be seen.
    await ctx.route('**/content-performance.html', async r => { await new Promise(x => setTimeout(x, 1500)); r.fallback(); });
    await page.click('#toolRefreshBtn');
    await page.waitForSelector('#toolRefreshBtn:disabled');
    assert.match(await page.locator('#toolRefreshBtn').textContent(), /กำลังโหลด/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hub-tool-refresh-busy.png') });
    await page.waitForSelector('#toolRefreshBtn:not(:disabled)', { timeout: 10000 });
    assert.strictEqual(await page.evaluate(() => window.__marker), 1, 'the Hub page itself was not reloaded');
    assert.strictEqual(mainNavs, 0);
    page.off('framenavigated', onNav);
    await ctx.unroute('**/content-performance.html');
  });

  await test('Task Hub has its own refresh, so the tool bar shows none', async () => {
    await page.goto(base + '/index.html#gem-task-hub');
    await page.waitForFunction(() => document.getElementById('iframe-view').style.display === 'block');
    assert.ok(await page.locator('#toolRefreshBtn').isHidden());
    await page.goto(base + '/index.html#content-planner');
    await page.waitForFunction(() => document.getElementById('iframe-view').style.display === 'block');
    assert.ok(await page.locator('#toolRefreshBtn').isVisible());
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hub-tool-bar.png') });
  });

  await test('Dashboard hides the tool bar', async () => {
    await page.goto(base + '/index.html#dashboard');
    await page.waitForTimeout(300);
    assert.ok(await page.locator('#tool-bar').isHidden());
  });

  await test('iPhone Home Screen remembers the selected tool through Hub sign-in', async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await phone.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { value: true });
        let credential;
        window.google = { accounts: { id: {
          initialize(options) { credential = options.callback; },
          renderButton(target) {
            const button = document.createElement('button');
            button.textContent = 'เข้าสู่ระบบด้วย Google (ทดสอบ)';
            button.onclick = () => credential({ credential: 'test-credential' });
            target.appendChild(button);
          }
        } } };
      });
      await phone.route(/^https?:\/\/(?!localhost)/, async route => {
        const req = route.request();
        const data = req.method() === 'POST' && req.postData();
        const action = data && JSON.parse(data).action;
        if (action === 'loginStart' || action === 'login' || action === 'whoami') {
          const me = { nickname: 'ทีมทดสอบ', roles: ['PM'] };
          return route.fulfill({ json: { ok: true, data: { clientId: 'test', nonce: 'test', session: 'test-session', me } } });
        }
        return route.fulfill({ body: '' });
      });
      const mobile = await phone.newPage();
      await mobile.goto(base + '/task-hub.html');
      await mobile.click('#backToHub');
      await mobile.click('#menuToggle');
      await mobile.click('[data-tool="planner"]');
      await mobile.waitForFunction(() => document.querySelector('.hub-account-msg').textContent.includes('Content Planner'));
      if (SHOTS) await mobile.screenshot({ path: path.join(SHOTS, 'hub-iphone-login.png') });
      await mobile.click('#hub-gsi button');
      await mobile.waitForFunction(() => location.hash === '#content-planner' && /\/content-planner\.html(\?|$)/.test(document.querySelector('#tool-frame').src));
      assert.strictEqual(phone.pages().length, 1);
      assert.ok(await mobile.locator('#sidebar').evaluate(el => !el.classList.contains('open')));
    } finally {
      await phone.close();
    }
  });

  await test('login screen left open (Mac asleep) asks for a fresh nonce when it comes back; a nonce error says what to do', async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    let starts = 0, failNonce = false;
    await c.addInitScript(() => {
      let cb;
      window.google = { accounts: { id: {
        initialize(o) { cb = o.callback; },
        renderButton(t) { const b = document.createElement('button'); b.id = 'fake-gsi'; b.textContent = 'G'; b.onclick = () => cb({ credential: 'x' }); t.appendChild(b); },
        disableAutoSelect() {}
      } } };
    });
    await c.route(/^https?:\/\/(?!localhost)/, async route => {
      const req = route.request();
      const data = req.method() === 'POST' && req.postData();
      const action = data && JSON.parse(data).action;
      if (action === 'loginStart') { starts++; return route.fulfill({ json: { ok: true, data: { clientId: 'test', nonce: 'n' + starts } } }); }
      if (action === 'login' && failNonce) { failNonce = false; return route.fulfill({ json: { ok: false, error: { code: 'UNAUTHENTICATED', message: 'invalid id token: nonce' } } }); }
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>tool</p>' });
    });
    const pg = await c.newPage();
    await pg.clock.install();
    try {
      await pg.goto(base + '/index.html');
      await pg.waitForSelector('#hub-gsi #fake-gsi');
      const first = starts;
      await pg.clock.fastForward(5 * 60 * 1000); await pg.evaluate(() => window.dispatchEvent(new Event('focus')));
      assert.strictEqual(starts, first, 'a 5 min old login screen keeps its nonce');
      await pg.clock.fastForward(5 * 60 * 1000); await pg.evaluate(() => window.dispatchEvent(new Event('focus')));
      await pg.waitForFunction(n => window.__s !== n, 0).catch(() => {});
      await pg.waitForTimeout(300);
      assert.strictEqual(starts, first + 1, 'a 10 min old login screen gets a fresh nonce');
      await pg.evaluate(() => window.dispatchEvent(new Event('focus')));
      await pg.waitForTimeout(200);
      assert.strictEqual(starts, first + 1, 'no repeated refresh right after');
      failNonce = true;
      await pg.click('#fake-gsi');
      await pg.waitForFunction(() => document.querySelector('.hub-account-msg').textContent.includes('กดปุ่ม Google อีกครั้ง'));
      assert.strictEqual(starts, first + 2, 'after a nonce error the next nonce is already fetched');
    } finally { await c.close(); }
  });

  await browser.close();
  srv.close();
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
