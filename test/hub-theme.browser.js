'use strict';
// D-126: light / dark follows the device, can be locked from the menu, and the
// pages inside the Hub follow. Home page: cards open the menu item, today's
// numbers belong to the signed-in person only.
// Run: node test/hub-theme.browser.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const srv = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://localhost').pathname.replace(/^\//, '') || 'index.html';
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
  const open = async (opts, me) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' }, opts));
    await ctx.route(u => !String(u).startsWith(base), r => r.request().resourceType() === 'script'
      ? r.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
      : r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false,"error":{"code":"NETWORK","message":"x"}}' }));
    await ctx.addInitScript(m => {
      if (localStorage.getItem('seeded')) return;
      localStorage.setItem('seeded', '1');
      localStorage.setItem('th_homeBoard', JSON.stringify({ cards: { overdue: 3, dueToday: 0, followUpDue: 1, acknowledgementPending: 0 }, at: Date.now(), who: 'm-1' }));
      if (m) { localStorage.setItem('th_session', JSON.stringify('s'.repeat(48))); localStorage.setItem('th_me', JSON.stringify(m)); }
    }, me);
    const page = await ctx.newPage();
    page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
    await page.goto(base + 'index.html');
    return page;
  };
  const theme = (f) => f.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const ME = { memberId: 'm-1', nickname: 'ทดสอบ', isAdmin: true };

  await step('follows the device, and changes with it while open', async () => {
    const p = await open({ colorScheme: 'dark' }, ME);
    assert.strictEqual(await theme(p), 'dark');
    await p.emulateMedia({ colorScheme: 'light' });
    await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
    assert.deepStrictEqual(p.errors, []);
  });

  await step('locking a mode survives a reload, reaches My Task in the frame, and ตามเครื่อง undoes it', async () => {
    const p = await open({}, ME);
    await p.click('.tool[data-tool="taskhub"] .go');
    await p.waitForFunction(() => { const d = document.getElementById('tool-frame').contentDocument; return d && d.readyState === 'complete' && d.documentElement.getAttribute('data-theme'); });
    const frame = await (await p.$('#tool-frame')).contentFrame();
    assert.strictEqual(await theme(frame), 'light');
    await p.click('[data-theme-set="dark"]');
    assert.strictEqual(await theme(p), 'dark');
    await frame.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    assert.strictEqual(await p.getAttribute('[data-theme-set="dark"]', 'aria-pressed'), 'true');
    await p.reload();
    assert.strictEqual(await theme(p), 'dark');
    await p.click('[data-theme-set="auto"]');
    assert.strictEqual(await theme(p), 'light');
  });

  await step('today strip: shown to its owner, opens My Task; hidden for someone else and when signed out', async () => {
    const p = await open({}, ME);
    assert.deepStrictEqual(await p.$$eval('#todayStrip b', b => b.map(x => x.textContent)), ['3', '0', '1', '0']);
    assert.match(await p.textContent('#helloName'), /สวัสดี ทดสอบ/);
    await p.click('#todayStrip button');
    assert.match(await p.getAttribute('#tool-frame', 'src'), /task-hub\.html/);
    const other = await open({}, { memberId: 'm-2', nickname: 'อีกคน', isAdmin: true });
    assert.strictEqual(await other.isVisible('#todayBox'), false);
    const out = await open({}, null);
    assert.strictEqual(await out.isVisible('#todayBox'), false);
    assert.strictEqual(await out.isVisible('.tool[data-tool="production"]'), false);
  });

  await step('access: a tool without a tick is hidden in the menu and on the home page, empty groups too', async () => {
    const p = await open({}, { memberId: 'm-1', nickname: 'ทดสอบ', isAdmin: false, tools: ['taskhub', 'planner'] });
    const shown = await p.$$eval('.tool', t => t.filter(x => x.offsetParent).map(x => x.dataset.tool));
    assert.deepStrictEqual(shown, ['taskhub', 'planner']);
    assert.deepStrictEqual(await p.$$eval('.sidebar-tool-link', t => t.filter(x => x.offsetParent).map(x => x.dataset.tool)), ['taskhub', 'planner']);
    assert.deepStrictEqual(await p.$$eval('.tgroup h3', h => h.filter(x => x.offsetParent).map(x => x.textContent)), ['งานประจำวัน', 'คอนเทนต์']);
  });

  await step('phone: no sideways scroll in either mode', async () => {
    for (const colorScheme of ['light', 'dark']) {
      const p = await open({ viewport: { width: 360, height: 740 }, colorScheme }, ME);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  });

  await browser.close(); srv.close();
  console.log(failures ? failures + ' failed' : 'all passed');
  process.exit(failures ? 1 : 0);
})();
