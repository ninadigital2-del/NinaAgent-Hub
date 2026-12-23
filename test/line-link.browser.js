'use strict';
// L-2: "เชื่อม LINE" section of the 🔔 panel. gem-edge is faked; fake names only.
// Run: node test/line-link.browser.js   (SHOTS=/dir to also save screenshots)
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const EDGE = 'https://gem-edge.nina-digital2.workers.dev';
const srv = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://localhost').pathname.replace(/^\//, '') || 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }[path.extname(p)] || 'application/octet-stream';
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
  const SHOTS = process.env.SHOTS;
  const chans = { team: { id: 'team', name: 'LINE ของทีม', hint: 'ช่องทางหลักของ CEO · COO · PM' }, personal: { id: 'personal', name: 'LINE ส่วนตัว (ไว้ทดสอบ)', hint: 'เห็นเฉพาะบัญชีที่ได้รับสิทธิ์' } };

  async function session(viewport, exec) {
    const st = { linked: {}, pending: {}, calls: [], delay: 0, fail: null, code: '482917', old: false };
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.route(u => !String(u).startsWith(base) && !String(u).startsWith(EDGE), r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>x</body></html>' }));
    const view = () => ({ channels: ['team'].concat(exec ? ['personal'] : []).map(id => Object.assign({}, chans[id], {
      linked: !!st.linked[id], linkedAt: st.linked[id] || null, memberName: 'สมชาย (ตัวอย่าง)', pendingUntil: st.pending[id] || null })) });
    await page.route(EDGE + '/**', async route => {
      const url = new URL(route.request().url());
      const body = route.request().postData() ? JSON.parse(route.request().postData()) : {};
      st.calls.push(url.pathname);
      const json = (o, s) => route.fulfill({ status: s || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (st.delay) await new Promise(r => setTimeout(r, st.delay));
      if (url.pathname === '/push/config') return json({ ok: false, error: { code: 'NOT_READY', message: 'x' } }, 503);
      if (url.pathname === '/push/me') return json({ ok: true, data: { devices: [], prefs: { assigned: true, digest: true } } });
      if (url.pathname.indexOf('/line/') === 0 && st.old) return json({ ok: false, error: { code: 'NOT_FOUND', message: 'not found' } }, 404);
      if (st.fail && url.pathname === st.fail) return json({ ok: false, error: { code: 'FORBIDDEN', message: 'บัญชีนี้ไม่มีสิทธิ์ผูก LINE ส่วนตัว' } }, 403);
      if (url.pathname === '/line/me') return json({ ok: true, data: view() });
      if (url.pathname === '/line/link/start') { st.pending[body.channel] = Date.now() + 600000; return json({ ok: true, data: { code: st.code, expiresAt: st.pending[body.channel], channel: body.channel } }); }
      if (url.pathname === '/line/link/cancel') { delete st.pending[body.channel]; return json({ ok: true, data: view() }); }
      if (url.pathname === '/line/unlink') { delete st.linked[body.channel]; return json({ ok: true, data: view() }); }
      return json({ ok: false, error: { code: 'NOT_FOUND', message: 'nf' } }, 404);
    });
    await page.addInitScript(() => {
      localStorage.setItem('th_session', JSON.stringify('s'.repeat(48)));
      localStorage.setItem('th_me', JSON.stringify({ memberId: 'm-test', nickname: 'ทดสอบ', isAdmin: true }));
    });
    await page.goto(base + 'index.html');
    return { st, page, ctx };
  }
  const openPanel = async page => { await page.waitForFunction(() => window.hubPush); await page.evaluate(() => window.hubPush.open()); await page.waitForSelector('.hp-card'); };
  const text = page => page.evaluate(() => document.querySelector('.hp-line').innerText);

  console.log('L-2 เชื่อม LINE (desktop, Executive)');
  const d = await session({ width: 900, height: 900 }, true);
  await step('Executive sees both rows, both "ยังไม่เชื่อม"', async () => {
    await openPanel(d.page);
    await d.page.waitForSelector('.ln-row');
    const rows = await d.page.$$eval('.ln-row', n => n.map(x => x.innerText));
    assert.strictEqual(rows.length, 2, rows.join('|'));
    assert.ok(/LINE ของทีม/.test(rows[0]) && /ยังไม่เชื่อม/.test(rows[0]));
    assert.ok(/LINE ส่วนตัว/.test(rows[1]));
    if (SHOTS) await d.page.screenshot({ path: path.join(SHOTS, 'real-d-a.png') });
  });
  await step('press "ขอรหัสเชื่อม": spinner + disabled while waiting, then the code and steps appear', async () => {
    d.st.delay = 800;
    await d.page.click('.ln-row:nth-of-type(2) .hp-btn.pri');
    const mid = await d.page.evaluate(() => { const b = document.querySelector('.ln-row .hp-btn.is-busy'); return b ? { dis: b.disabled, spin: !!b.querySelector('.hub-spinner'), t: b.textContent } : null; });
    assert.ok(mid && mid.dis && mid.spin && /กำลังขอรหัส/.test(mid.t), JSON.stringify(mid));
    if (SHOTS) await d.page.screenshot({ path: path.join(SHOTS, 'real-d-busy.png') });
    d.st.delay = 0;
    await d.page.waitForSelector('.ln-num');
    assert.strictEqual(await d.page.textContent('.ln-num'), '482 917');
    assert.ok(/ผูก 482917/.test(await text(d.page)));
    assert.ok(/รอการยืนยันใน LINE/.test(await text(d.page)));
    assert.ok(/09:5\d|10:00|09:4\d/.test(await d.page.textContent('[data-ln-left]')));
    if (SHOTS) await d.page.screenshot({ path: path.join(SHOTS, 'real-d-code.png') });
  });
  await step('the new code is scrolled into view even when the row is at the bottom of a short window', async () => {
    await d.page.setViewportSize({ width: 900, height: 520 });
    await d.page.click('.ln-row:nth-of-type(3) .hp-btn.pri');
    await d.page.waitForSelector('[data-ln-code="personal"]');
    await d.page.waitForTimeout(700);
    const ok = await d.page.evaluate(() => { const r = document.querySelector('[data-ln-code="personal"] .ln-num').getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; });
    assert.ok(ok, 'code number is outside the window');
    await d.page.click('.ln-row:nth-of-type(3) .ln-top .hp-btn.lk');
    await d.page.waitForFunction(() => !document.querySelector('[data-ln-code="personal"]'));
    await d.page.setViewportSize({ width: 900, height: 900 });
  });
  await step('the panel updates by itself when LINE confirms the link', async () => {
    d.st.linked.team = Date.now(); delete d.st.pending.team;
    await d.page.waitForSelector('.ln-badge.ok', { timeout: 8000 });
    assert.ok(!(await d.page.$('.ln-num')), 'code box is gone');
    assert.ok(/เชื่อมแล้ว/.test(await text(d.page)) && /สมชาย/.test(await text(d.page)));
    if (SHOTS) await d.page.screenshot({ path: path.join(SHOTS, 'real-d-linked.png') });
  });
  await step('unlink asks first; cancelling the question changes nothing; confirming unlinks', async () => {
    d.page.once('dialog', x => x.dismiss());
    await d.page.click('.ln-row:nth-of-type(2) .hp-btn.lk');
    await d.page.waitForTimeout(200);
    assert.ok(await d.page.$('.ln-badge.ok'));
    d.page.once('dialog', x => x.accept());
    await d.page.click('.ln-row:nth-of-type(2) .hp-btn.lk');
    await d.page.waitForFunction(() => !document.querySelector('.ln-badge.ok'));
  });
  await step('a server refusal is shown as a toast and the button comes back', async () => {
    d.st.fail = '/line/link/start';
    await d.page.click('.ln-row:nth-of-type(3) .hp-btn.pri');
    await d.page.waitForFunction(() => /ไม่มีสิทธิ์ผูก LINE/.test((document.getElementById('hub-toast') || {}).textContent || ''));
    assert.strictEqual(await d.page.$eval('.ln-row:nth-of-type(3) .hp-btn.pri', b => b.disabled), false);
    d.st.fail = null;
  });
  await step('cancel code: back to "ขอรหัสเชื่อม"', async () => {
    await d.page.click('.ln-row:nth-of-type(2) .hp-btn.pri');
    await d.page.waitForSelector('.ln-num');
    await d.page.click('.ln-row:nth-of-type(2) .ln-top .hp-btn.lk');
    await d.page.waitForFunction(() => !document.querySelector('.ln-num'));
    assert.ok(/ขอรหัสเชื่อม/.test(await text(d.page)));
  });
  await step('closing the panel stops polling', async () => {
    await d.page.click('.ln-row:nth-of-type(2) .hp-btn.pri');
    await d.page.waitForSelector('.ln-num');
    await d.page.click('.hp-x');
    const n = d.st.calls.length;
    await d.page.waitForTimeout(3600);
    assert.strictEqual(d.st.calls.length, n, 'requests kept going after close');
  });
  await d.ctx.close();

  console.log('L-2 เชื่อม LINE (mobile, PM)');
  const m = await session({ width: 390, height: 844 }, false);
  await step('a PM sees only "LINE ของทีม"', async () => {
    await openPanel(m.page);
    await m.page.waitForSelector('.ln-row');
    const rows = await m.page.$$eval('.ln-row', n => n.map(x => x.innerText));
    assert.strictEqual(rows.length, 1);
    assert.ok(!/ส่วนตัว/.test(await text(m.page)));
    await m.page.click('.ln-row .hp-btn.pri');
    await m.page.waitForSelector('.ln-num');
    const overflow = await m.page.evaluate(() => document.querySelector('.hp-card').scrollWidth - document.querySelector('.hp-card').clientWidth);
    assert.ok(overflow <= 1, 'horizontal overflow ' + overflow);
    if (SHOTS) await m.page.screenshot({ path: path.join(SHOTS, 'real-m-code.png'), fullPage: false });
  });
  await m.ctx.close();

  console.log('L-2 touch scrolling on a short phone screen');
  const tctx = await browser.newContext({ viewport: { width: 390, height: 420 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const tp = await tctx.newPage(); tp.setDefaultTimeout(8000);
  await tp.route(u => !String(u).startsWith(base) && !String(u).startsWith(EDGE), r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>x</body></html>' }));
  await tp.route(EDGE + '/**', r => {
    const u = new URL(r.request().url()).pathname;
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    const body = u === '/line/me' ? { ok: true, data: { channels: [Object.assign({}, chans.team, { linked: false, linkedAt: null, pendingUntil: null })] } }
      : u === '/push/me' ? { ok: true, data: { devices: [], prefs: { assigned: true, digest: true } } } : { ok: false, error: { code: 'NOT_FOUND', message: 'x' } };
    r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(body) });
  });
  await tp.addInitScript(() => { localStorage.setItem('th_session', JSON.stringify('s'.repeat(48))); localStorage.setItem('th_me', JSON.stringify({ memberId: 'm', nickname: 'ทดสอบ', isAdmin: true })); });
  await tp.goto(base + 'index.html');
  await step('a finger swipe on the panel scrolls the panel, not the page behind it', async () => {
    await openPanel(tp);
    await tp.waitForSelector('.ln-row');
    const snap = () => tp.evaluate(() => { const o = {}; document.querySelectorAll('*').forEach((e, i) => { if (!e.closest('.hp-overlay') && e.scrollTop) o[i + ':' + e.tagName + '.' + e.className] = e.scrollTop; }); o.win = window.scrollY; return o; });
    const before = await snap();
    const cdp = await tctx.newCDPSession(tp);
    // real touch events (synthesizeScrollGesture does not scroll in headless Chromium)
    const swipe = async (y0, y1) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: y0 }] });
      for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: y0 + (y1 - y0) * i / 12 }] }); await new Promise(r => setTimeout(r, 16)); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(380, 130);
    await tp.waitForTimeout(500);
    const top = await tp.$eval('.hp-overlay', n => n.scrollTop);
    assert.ok(top > 50, 'panel did not scroll (scrollTop ' + top + ')');
    assert.deepStrictEqual(await snap(), before, 'the page behind moved');
    await swipe(380, 60); await swipe(380, 60); await swipe(380, 60);   // past the end: still must not move the page
    await tp.waitForTimeout(400);
    assert.deepStrictEqual(await snap(), before, 'the page behind moved at the end of the panel');
    const last = await tp.evaluate(() => { const r = document.querySelector('.hp-foot:last-child, .ln-sec .hp-foot').getBoundingClientRect(); return r.bottom <= window.innerHeight + 1; });
    assert.ok(last, 'bottom of the panel is not reachable');
  });
  await tctx.close();

  console.log('L-2 older gem-edge without LINE');
  const o = await session({ width: 900, height: 900 }, true);
  o.st.old = true;
  await step('the LINE section stays hidden (no error shown)', async () => {
    await openPanel(o.page);
    await o.page.waitForTimeout(600);
    assert.strictEqual(await o.page.$eval('.hp-line', n => n.innerText.trim()), '');
  });
  await o.ctx.close();

  await browser.close(); srv.close();
  console.log(failures ? '\n' + failures + ' FAILED' : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
