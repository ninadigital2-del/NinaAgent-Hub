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

  await browser.close();
  srv.close();
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
