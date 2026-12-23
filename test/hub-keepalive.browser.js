'use strict';
// QW-6: the Hub keeps pages it can keep (Task Hub, Content Planner, and the
// Capacity Board / PM Task Status Board on Apps Script) when you switch menus,
// instead of reloading them. Other Apps Script tools still reload.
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
  // Capacity Board: Google's outer page holds the board in a frame on another
  // domain. The inner page runs the board's real on-screen check (Code.js).
  const code = fs.readFileSync(path.join(ROOT, 'GEM_Capacity_Board', 'Code.js'), 'utf8');
  const page0 = code.slice(code.indexOf('function getHtml_()'));
  const onScreen = page0.slice(page0.indexOf('var shownOnScreen'), page0.indexOf('function autoRefresh()'));
  assert.ok(/IntersectionObserver/.test(onScreen), 'on-screen check found in Code.js');
  const INNER = 'https://n-test-0lu-script.googleusercontent.com/userCodeAppPanel';
  const innerHtml = '<html><body style="margin:0"><div style="height:400px">board</div><script>' +
    'var lastLoadAt = Date.now() - 120000; var refreshes = 0;' +
    'function autoRefresh(){ if (document.hidden || !shownOnScreen) return; refreshes++; lastLoadAt = Date.now(); }' +
    onScreen + '</script></body></html>';
  await page.route(u => !String(u).startsWith(base), r => {
    const u = r.request().url();
    if (u.indexOf(INNER) === 0) return r.fulfill({ status: 200, contentType: 'text/html', body: innerHtml });
    if (/^https:\/\/script\.google\.com\/macros\/s\/AKfycbw8/.test(u)) return r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body style="margin:0"><iframe src="' + INNER + '" style="width:100%;height:600px;border:0"></iframe></body></html>' });
    return r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>tool</body></html>' });
  });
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
  const CAP = await page.evaluate(() => SESSION_TOOL_URLS[0]);
  const STATUS = CAP + '?action=status-board';
  const MEETING = await page.evaluate(() => SESSION_TOOL_URLS[1]);
  const board = () => page.frames().find(f => f.url().indexOf(INNER) === 0);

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

  await step('Capacity Board is kept; hidden it does not refresh; shown again it catches up once', async () => {
    await open('GEM Graphic Capacity Board', CAP);
    for (let i = 0; i < 50 && !board(); i++) await page.waitForTimeout(100);
    const b = board();
    assert.ok(b, 'board frame loaded');
    await b.waitForFunction(() => typeof shownOnScreen !== 'undefined', null, { polling: 100 });
    await page.waitForTimeout(200);
    assert.strictEqual(await b.evaluate(() => shownOnScreen), true, 'on screen at first');
    const before = await b.evaluate(() => refreshes);
    await home();
    await b.waitForFunction(() => shownOnScreen === false, null, { timeout: 3000, polling: 100 });
    await b.evaluate(() => autoRefresh());   // the 60-second timer firing while hidden
    assert.strictEqual(await b.evaluate(() => refreshes), before, 'no refresh while hidden in the Hub');
    let f = await frames();
    assert.strictEqual(f.filter(x => x.url === CAP && !x.shown).length, 1, JSON.stringify(f));
    await b.evaluate(() => { lastLoadAt = Date.now() - 120000; });
    await open('GEM Graphic Capacity Board', CAP);
    await b.waitForFunction(() => shownOnScreen === true, null, { timeout: 3000, polling: 100 });
    assert.strictEqual(board(), b, 'same page, not reloaded');
    assert.strictEqual(await b.evaluate(() => refreshes), before + 1, 'caught up once when shown');
    assert.strictEqual(f.filter(x => x.url === 'task-hub.html').length, 1, 'Task Hub still kept');
  });

  await step('Capacity Board shown again within 60 s: no extra refresh', async () => {
    const b = board();
    await b.evaluate(() => { lastLoadAt = Date.now(); });
    const n = await b.evaluate(() => refreshes);
    await home();
    await b.waitForFunction(() => shownOnScreen === false, null, { timeout: 3000, polling: 100 });
    await open('GEM Graphic Capacity Board', CAP);
    await b.waitForFunction(() => shownOnScreen === true, null, { timeout: 3000, polling: 100 });
    assert.strictEqual(await b.evaluate(() => refreshes), n);
  });

  await step('a kept Capacity Board shown again still gets the login (session answer)', async () => {
    const got = await board().evaluate(() => new Promise(res => {
      window.addEventListener('message', e => { if (e.data && 'cbSession' in e.data) res(e.data.cbSession); });
      window.top.postMessage({ cbSessionRequest: true }, '*');
      setTimeout(() => res('timeout'), 2000);
    }));
    assert.strictEqual(got, 's'.repeat(48));
  });

  await step('PM Task Status Board is kept; Meeting Agent still reloads each time', async () => {
    await open('PM Task Status Board', STATUS);
    await open('Meeting', MEETING);
    await home();
    const f = await frames();
    assert.strictEqual(f.filter(x => x.url === STATUS && !x.shown).length, 1, JSON.stringify(f));
    assert.strictEqual(f.filter(x => x.url === MEETING).length, 0, JSON.stringify(f));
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
