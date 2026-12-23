'use strict';
// QW-6: the Hub keeps pages it can keep (Task Hub, Content Planner) when you
// switch menus, instead of reloading them. Apps Script tools still reload.
// Run: node test/hub-keepalive.browser.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const hits = {};
const srv = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://localhost').pathname.replace(/^\//, '') || 'index.html';
  hits[p] = (hits[p] || 0) + 1;
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(p)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

let failures = 0;
async function step(name, fn) {
  try { await fn(); console.log('  ok - ' + name); }
  catch (e) { failures++; console.log('  FAIL - ' + name + '\n    ' + (e.stack || e.message)); }
}

(async () => {
  await new Promise(r => srv.listen(0, r));
  const base = 'http://localhost:' + srv.address().port + '/';
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // No network beyond this test server: every outside request answers empty.
  await page.route(u => !String(u).startsWith(base), r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>tool</body></html>' }));
  await page.addInitScript(() => {
    if (!localStorage.getItem('th_session')) {
      localStorage.setItem('th_session', JSON.stringify('s'.repeat(48)));
      localStorage.setItem('th_me', JSON.stringify({ memberId: 'm-test', nickname: 'ทดสอบ', isAdmin: true }));
    }
  });
  await page.goto(base + 'index.html');
  const open = (name, url) => page.evaluate(([n, u]) => openToolAdaptive(document.querySelector('.sidebar-tool-link'), n, u), [name, url]);
  const home = () => page.evaluate(() => showDashboard(null));
  const frames = () => page.evaluate(() => Array.from(document.querySelectorAll('#iframe-view iframe')).map(f => ({ id: f.id, url: f.dataset.url || '', shown: f.style.display !== 'none' })));
  const waitLoaded = () => page.waitForFunction(() => { const f = document.getElementById('tool-frame'); try { return f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentWindow.location.href !== 'about:blank'; } catch (e) { return true; } });
  const CAP = 'https://script.google.com/macros/s/test-capacity/exec';

  console.log('QW-6 Hub keeps opened pages');

  await step('back to Task Hub = the same page, no reload, no loader', async () => {
    await open('GEM Task Hub', 'task-hub.html'); await waitLoaded();
    await page.evaluate(() => { document.getElementById('tool-frame').contentWindow.__mark = 'kept'; });
    const loads = hits['task-hub.html'];
    await home();
    let f = await frames();
    assert.strictEqual(f.filter(x => x.url === 'task-hub.html' && !x.shown).length, 1, JSON.stringify(f));
    await open('GEM Task Hub', 'task-hub.html');
    assert.strictEqual(hits['task-hub.html'], loads, 'page was fetched again');
    assert.strictEqual(await page.evaluate(() => document.getElementById('tool-frame').contentWindow.__mark), 'kept');
    assert.strictEqual(await page.evaluate(() => document.getElementById('iframe-loader').style.display), 'none');
    f = await frames();
    assert.strictEqual(f.filter(x => x.shown).length, 1, 'exactly one page on screen');
  });

  await step('a page set aside knows it is hidden (so it does not poll)', async () => {
    const hidden = await page.evaluate(() => {
      showDashboard(null);
      const kept = Array.from(document.querySelectorAll('#iframe-view iframe')).filter(f => f.dataset.url === 'task-hub.html')[0];
      return kept.contentWindow.frameElement.getClientRects().length === 0;
    });
    assert.strictEqual(hidden, true);
  });

  await step('the page hears ninaHubShown when it comes back', async () => {
    await page.evaluate(() => {
      const kept = Array.from(document.querySelectorAll('#iframe-view iframe')).filter(f => f.dataset.url === 'task-hub.html')[0];
      kept.contentWindow.addEventListener('ninaHubShown', () => { kept.contentWindow.__shown = (kept.contentWindow.__shown || 0) + 1; });
    });
    await open('GEM Task Hub', 'task-hub.html');
    assert.strictEqual(await page.evaluate(() => document.getElementById('tool-frame').contentWindow.__shown), 1);
  });

  await step('Apps Script tools are not kept: they reload each time, as before', async () => {
    await open('GEM Graphic Capacity Board', CAP);
    await home();
    const f = await frames();
    assert.strictEqual(f.filter(x => x.url === CAP).length, 0, JSON.stringify(f));
    assert.strictEqual(f.filter(x => x.url === 'task-hub.html').length, 1, 'Task Hub still kept');
  });

  await step('at most 3 kept on a desktop; the least recently used goes first', async () => {
    await page.evaluate(() => KEEP_ALIVE_PAGES.push('user-admin.html', 'content-performance.html'));
    await open('Content Planner', 'content-planner.html?v=t');
    await open('Users', 'user-admin.html');
    await open('Perf', 'content-performance.html');
    await home();
    const f = await frames();
    const kept = f.filter(x => !x.shown && x.url).map(x => x.url);
    assert.strictEqual(kept.length, 3, JSON.stringify(f));
    assert.ok(kept.indexOf('task-hub.html') === -1, 'oldest (Task Hub) dropped: ' + kept);
  });

  await step('a different login (or sign-out) drops every kept page', async () => {
    await page.evaluate(() => { localStorage.setItem('th_session', JSON.stringify('x'.repeat(48))); syncAdminMenu(); });
    const f = await frames();
    assert.strictEqual(f.filter(x => !x.shown && x.url).length, 0, JSON.stringify(f));
    assert.strictEqual(f.length, 1, 'only the (blank) frame on screen remains');
  });

  await step('refresh button still reloads the open page', async () => {
    await open('GEM Capacity Board', CAP);
    await page.evaluate(() => { document.getElementById('tool-frame').dataset.probe = '1'; });
    await page.evaluate(() => refreshCurrentTool());
    await page.waitForFunction(() => !document.getElementById('toolRefreshBtn').disabled);
    assert.strictEqual(await page.evaluate(() => document.getElementById('tool-frame').dataset.probe), '1');
  });

  await browser.close(); srv.close();
  console.log(failures ? failures + ' failed' : 'all passed');
  process.exit(failures ? 1 : 0);
})();
