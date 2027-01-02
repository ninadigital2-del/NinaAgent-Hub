'use strict';
// Browser end-to-end: real task-hub.html/js in Chromium; every API call is
// routed into the real GAS backend running in Node (Notion + Sheets faked).
// Google Sign-In itself cannot run here, so tests start with a session.
// Run: node GEM_Task_Hub_API/test/e2e.browser.js
const path = require('path');
const http = require('http');
const fs = require('fs');
const assert = require('assert');
const { chromium, devices } = require('playwright');
const { test, done } = require('./harness');
const { IDS, setup } = require('./fixtures');

const ROOT = path.join(__dirname, '..', '..');
const SHOTS = process.env.SHOTS_DIR || '';
const BRAND_DB = '2eb9dccd181d808fb888cdf883503df6';
const AIS = 'aaaaaaaa-0000-0000-0000-0000000000a1', BK = 'aaaaaaaa-0000-0000-0000-0000000000b2';
function addBrands(env) {
  [[AIS, 'AIS'], [BK, 'BURGER KING']].forEach(([id, name]) => { env.notion.pages[id] = { id, parent: { database_id: BRAND_DB },
    properties: { Name: { type: 'title', title: [{ plain_text: name }] }, 'Active = Yes': { checkbox: true }, Companies: { relation: [] } }, children: [] }; });
}
function hubPages(env) { return Object.values(env.notion.pages).filter(p => p.parent.database_id === 'db-hub'); }

function serve() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://localhost');
      let p = u.pathname === '/' ? '/task-hub.html' : u.pathname;
      if (p === '/frame.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><body style="margin:0"><iframe id="f" src="/task-hub.html' + u.search + '" style="width:1200px;height:900px;border:0"></iframe>'); return; }
      const f = path.join(ROOT, path.normalize(p));
      if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'text/plain';
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      res.end(fs.readFileSync(f));
    });
    srv.listen(0, () => resolve(srv));
  });
}

async function openFP(page) { if (await page.locator('#fPanel').isHidden()) await page.click('#fpBtn'); await page.waitForSelector('#fPanel', { state: 'visible' }); }
async function newPage(browser, env, memberId, opts) {
  opts = opts || {};
  const ctx = await browser.newContext(opts.device ? devices[opts.device] : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const state = { apiDown: false, dropNextCreateResponse: false, delayMs: 0 };
  await ctx.route('https://accounts.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  if (!SHOTS) await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.route('**/fake-api', async route => {
    if (state.apiDown) return route.abort('failed');
    if (state.delayMs) await new Promise(r => setTimeout(r, state.delayMs));
    const body = JSON.parse(route.request().postData());
    const out = env.call(body.action, body.data, { session: body.session, requestId: body.requestId });
    if (state.dropNextCreateResponse && body.action === 'createTask') { state.dropNextCreateResponse = false; return route.abort('failed'); }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  const session = env.session(memberId);
  // Same shape as the real login response (Auth.publicMe).
  const role = memberId === IDS.coo ? 'COO' : memberId === IDS.ceo ? 'CEO' : 'PM';
  const me = { memberId, nickname: memberId === IDS.coo ? 'COO' : memberId === IDS.ceo ? 'CEO' : 'ยู้', roles: [role],
    permissions: role === 'PM' ? [] : ['task.read.all', 'summary.team'] };
  if (!opts.noSession) await ctx.addInitScript(([s, m, g]) => { if (!sessionStorage.getItem('th_seeded')) { sessionStorage.setItem('th_seeded', '1'); localStorage.setItem('th_session', JSON.stringify(s)); localStorage.setItem('th_me', JSON.stringify(m)); if (!g) localStorage.setItem('th_groupBrand', 'false'); } }, [session, me, !!opts.group]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts|gsi|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { ctx, page, state, errors };
}

(async () => {
  const srv = await serve();
  const base = 'http://localhost:' + srv.address().port;
  const browser = await chromium.launch();
  const url = base + '/task-hub.html?env=staging&api=' + encodeURIComponent(base + '/fake-api');

  console.log('E2E — desktop');
  await test('Task Hub keeps its actions in view, marks client-visible work and expands edit details', async () => {
    const env = setup();
    addBrands(env);
    const { page, state, ctx } = await newPage(browser, env, IDS.coo);
    try {
      for (let i = 0; i < 18; i++) {
        const detail = Array(10).fill('รายละเอียดงานตัวอย่าง').join('\n');
        const res = env.call('createTask', { subject: 'งานตัวอย่าง ' + i, ownerId: IDS.coo, brandId: AIS, clientVisible: i === 0, context: detail }, { session: env.session(IDS.coo), requestId: 'layout-test-' + i });
        assert.ok(res.ok);
      }
      await page.goto(url);
      await page.click('.tab:has-text("งานของฉัน")');
      await page.locator('.task .client-pill').waitFor();
      assert.strictEqual(await page.locator('.task .client-pill').count(), 1);
      await page.evaluate(() => window.scrollTo(0, 650));
      assert.ok(await page.evaluate(() => window.scrollY > 100));
      for (const id of ['newTaskBtn', 'refreshBtn']) {
        assert.ok(await page.locator('#' + id).evaluate(el => el.getBoundingClientRect().top >= 0));
      }
      state.delayMs = 1500;
      await page.click('#refreshBtn');
      await page.waitForSelector('#refreshBtn:disabled');
      assert.match(await page.locator('#refreshBtn').textContent(), /กำลังโหลด/);
      assert.ok(await page.evaluate(() => window.scrollY > 100));
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'task-hub-sticky-preview.png') });
      await page.waitForSelector('#refreshBtn:not(:disabled)');
      state.delayMs = 0;
      await page.locator('.task').filter({ has: page.locator('.client-pill') }).click();
      await page.locator('.more-edit > summary').click();
      const input = page.locator('.edit-context');
      await input.fill('รายละเอียดสั้น');
      const firstHeight = await input.evaluate(el => el.clientHeight);
      assert.ok(firstHeight >= 110);
      await input.fill(Array(16).fill('รายละเอียดงานตัวอย่าง').join('\n'));
      assert.ok(await input.evaluate(el => el.clientHeight) > firstHeight);
      if (SHOTS) {
        await input.scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(SHOTS, 'task-hub-edit-preview.png') });
      }
    } finally {
      await ctx.close();
    }
  });

  await test('Planner embed uses the capture form, preselects brand and reports a saved task', async () => {
    const env = setup();
    addBrands(env);
    const { page, state, ctx } = await newPage(browser, env, IDS.coo);
    try {
      const query = new URL(url).search + '&embed=1&new=1&brand=AIS';
      await page.addInitScript(() => {
        if (window.parent === window) window.addEventListener('message', e => {
          if (e.origin === location.origin && e.data.type === 'ninaTaskCreated') window.createdNotice = e.data.message;
        });
      });
      await page.goto(base + '/frame.html' + query);
      const frame = page.frameLocator('#f');
      await frame.locator('#captureForm').waitFor();
      await frame.locator('select[name=brandId] option[value="' + AIS + '"]').waitFor({ state: 'attached' });
      assert.strictEqual(await frame.locator('select[name=brandId]').inputValue(), AIS);
      assert.ok(await frame.locator('.topbar').isHidden());
      assert.ok(await frame.locator('#capMode').isHidden());
      await frame.locator('input[name=subject]').fill('งานตัวอย่างจาก Planner');
      await frame.locator('input[name=clientVisible]').check();
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'task-hub-planner-preview.png') });
      page.once('dialog', dialog => dialog.dismiss());
      assert.strictEqual(await page.frames()[1].evaluate(() => window.embedRequestClose()), false);
      state.delayMs = 450;
      await frame.locator('#captureSubmit').click();
      assert.ok(await frame.locator('#captureSubmit').isDisabled());
      await page.waitForFunction(() => /บันทึกแล้ว HUBSTG-/.test(window.createdNotice || ''));
      assert.ok(await frame.locator('#captureModal').isHidden());
      assert.strictEqual(hubPages(env).length, 1);
    } finally {
      await ctx.close();
    }
  });

  await test('board loads, quick capture with subject only creates an Inbox task', async () => {
    const env = setup();
    const { page, errors, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.fill('input[name=subject]', 'ส่งราคาโฆษณา Q1 ให้คุณเอ');
    if (SHOTS) { await page.click('#captureForm details summary'); await page.waitForTimeout(800); await page.screenshot({ path: path.join(SHOTS, 'capture-form.png') }); await page.click('#captureForm details summary'); }
    await page.click('#captureSubmit');
    await page.waitForSelector('#toast:not([hidden])');
    assert.match(await page.textContent('#toast'), /บันทึกแล้ว HUBSTG-1/);
    await page.click('.tab:has-text("Inbox")');
    await page.waitForSelector('.task');
    assert.match(await page.textContent('.task'), /ส่งราคาโฆษณา/);
    const created = Object.values(env.notion.pages).find(p => p.parent.database_id === 'db-hub');
    assert.strictEqual(created.properties['Priority'].select.name, 'Normal', 'default priority must be Normal');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'desktop-board.png'), fullPage: true });
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('assign -> owner sees pending ack, acknowledges; manager has no ack button', async () => {
    const env = setup();
    const coo = await newPage(browser, env, IDS.coo);
    await coo.page.goto(url);
    await coo.page.waitForSelector('.card');
    await coo.page.click('#newTaskBtn');
    await coo.page.fill('input[name=subject]', 'ตาม Feedback Artwork AIS');
    await coo.page.selectOption('select[name=ownerId]', IDS.pm);
    await coo.page.fill('input[name=dueDate]', '2026-12-04');
    await coo.page.click('#captureSubmit');
    await coo.page.waitForSelector('#toast:not([hidden])');
    await coo.page.click('.tab:has-text("ที่ฉันมอบหมาย")');
    await coo.page.click('.task');
    await coo.page.waitForSelector('.drawer-body h2');
    assert.strictEqual(await coo.page.locator('.drawer-body button:has-text("รับทราบ")').count(), 0);
    const pm = await newPage(browser, env, IDS.pm);
    await pm.page.goto(url);
    await pm.page.waitForSelector('.task');
    assert.match(await pm.page.textContent('.task'), /รอรับทราบ/);
    await pm.page.click('.task');
    await pm.page.click('.drawer-body button:has-text("รับทราบ")');
    await pm.page.waitForFunction(() => /บันทึกแล้ว/.test(document.getElementById('toast').textContent));
    await coo.ctx.close(); await pm.ctx.close();
  });

  await test('close without outcome is refused with the server message', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    env.call('createTask', { subject: 'งานทดสอบปิด', ownerId: IDS.coo, nextAction: 'x' }, { session: env.session(IDS.coo), requestId: 'seed-0001' });
    await page.goto(url);
    await page.click('.tab:has-text("งานของฉัน")');
    await page.waitForSelector('.task');
    await page.click('.task');
    await page.click('.sbtn-done');
    await page.click('button:has-text("ปิดงาน (Done)")');
    await page.waitForSelector('#toast.err:not([hidden])');
    assert.match(await page.textContent('#toast'), /ผลลัพธ์/);
    await ctx.close();
  });

  await test('#31 network lost after create -> pending bar; refresh confirms without duplicate', async () => {
    const env = setup();
    const { page, state, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.waitForSelector('.card');
    state.dropNextCreateResponse = true;
    await page.click('#newTaskBtn');
    await page.fill('input[name=subject]', 'งานที่เน็ตหลุด');
    await page.click('#captureSubmit');
    await page.waitForSelector('#pendingBar:not([hidden])');
    // The message is empty while saving; wait for the failure text itself (was a race).
    await page.waitForFunction(() => document.getElementById('captureMsg').textContent.trim() !== '');
    assert.match(await page.textContent('#captureMsg'), /ไม่สร้างซ้ำ|ยังไม่แน่ใจ/);
    await page.reload();
    await page.waitForFunction(() => /ยืนยันแล้ว/.test(document.getElementById('toast').textContent));
    assert.ok(await page.locator('#pendingBar').isHidden());
    const pages = Object.values(env.notion.pages).filter(p => p.parent.database_id === 'db-hub');
    assert.strictEqual(pages.length, 1);
    await ctx.close();
  });

  await test('#13 API down -> board shows an error, never old numbers', async () => {
    const env = setup();
    const { page, state, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.waitForSelector('.card');
    state.apiDown = true;
    await page.click('#refreshBtn');
    await page.waitForSelector('#boardError:not([hidden])');
    assert.strictEqual(await page.locator('.card').count(), 0);
    await ctx.close();
  });

  await test('expired session returns to the login screen', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    env.clock.now += 13 * 3600000;
    await page.goto(url);
    await page.waitForSelector('#loginView:not([hidden])');
    await ctx.close();
  });

  await test('#32 runs inside the Hub iframe (same origin)', async () => {
    const env = setup();
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(base + '/frame.html?env=staging&api=' + encodeURIComponent(base + '/fake-api'));
    const frame = page.frameLocator('#f');
    await frame.locator('.card').first().waitFor();
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  console.log('E2E — Morning Board v2 & ภาพรวมทีม');
  await test('7-day strip: clicking a day filters the list to that day; clear restores', async () => {
    const env = setup();
    const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'ส่งใบเสนอราคา', ownerId: IDS.coo, dueDate: '2026-12-04' });
    coo('createTask', { subject: 'งานวันอื่น', ownerId: IDS.coo, dueDate: '2026-12-06' });
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.click('#upcomingWrap summary');
    await page.waitForSelector('#upStrip .day');
    assert.strictEqual(await page.locator('#upStrip .day').count(), 7);
    assert.ok(await page.locator('#upToggle .seg-btn').count() === 2, 'COO gets the ของฉัน/ทั้งทีม toggle');
    await page.locator('#upStrip .day').nth(2).click();
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 1);
    assert.match(await page.locator('.task').textContent(), /ส่งใบเสนอราคา/);
    assert.match(await page.locator('#clearCard').textContent(), /ล้างตัวกรอง/);
    await page.click('#clearCard');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 2);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('refresh shows a spinner and cannot be pressed twice while loading', async () => {
    const env = setup();
    const { page, ctx, state } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.waitForSelector('.card');
    assert.match(await page.locator('#boardTime').textContent(), /อัปเดต \d\d:\d\d \(/);
    state.delayMs = 3000;
    await page.click('#refreshBtn');
    await page.waitForSelector('#refreshBtn.is-busy:disabled');
    assert.match(await page.locator('#refreshBtn').textContent(), /กำลังโหลด/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'refresh-busy.png') });
    await page.waitForSelector('#refreshBtn:not(.is-busy):not(:disabled)', { timeout: 10000 });
    await ctx.close();
  });

  await test('PM sees ภาพรวมทีม and the team toggle (D-052: PM reads the whole team)', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.pm);
    await page.goto(url);
    await page.click('#upcomingWrap summary');
    await page.waitForSelector('#upStrip .day');
    assert.strictEqual(await page.locator('.tab:has-text("ภาพรวมทีม")').count(), 1);
    assert.ok(await page.locator('#upToggle').isVisible());
    await ctx.close();
  });

  await test('COO opens ภาพรวมทีม: board and list hidden; a number jumps to the filtered list', async () => {
    const env = setup();
    const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'งานของยู้', ownerId: IDS.pm, dueDate: '2026-12-04' });
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.click('.tab:has-text("ภาพรวมทีม")');
    await page.waitForSelector('.tile');
    assert.strictEqual(await page.locator('.tile').count(), 4);
    assert.ok(await page.locator('#boardSection').isHidden());
    assert.ok(await page.locator('#taskList').isHidden());
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'insights.png'), fullPage: true });
    const row = page.locator('.ins-table tr', { hasText: 'ยู้' }).first();
    await row.locator('.num').first().click();
    await page.waitForSelector('#boardSection:not([hidden])');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 1);
    assert.match(await page.locator('.task').textContent(), /งานของยู้/);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('Inbox badge clears when opened (stays cleared after reload) and comes back for a new task', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'เข้า Inbox 1' }); coo('createTask', { subject: 'เข้า Inbox 2' });
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.clock.install();
    await page.goto(url);
    const badge = page.locator('.tab:has-text("Inbox") .badge');
    await badge.waitFor();
    assert.strictEqual(await badge.textContent(), '2');
    await page.click('.tab:has-text("Inbox")');
    await badge.waitFor({ state: 'detached' });
    await page.click('.tab:has-text("งานของฉัน")');
    await page.reload();
    await page.waitForSelector('.card');
    await page.waitForTimeout(300);
    assert.strictEqual(await badge.count(), 0, 'seen on the server, not just in this browser');
    // Someone else adds a task; within a minute the page updates by itself.
    env.as(IDS.ceo)('createTask', { subject: 'งานใหม่จาก CEO' });
    await page.clock.fastForward(61000);
    await badge.waitFor({ timeout: 5000 });
    assert.strictEqual(await badge.textContent(), '1');
    await page.waitForFunction(() => /มีงานใหม่เข้า Inbox 1 งาน/.test(document.getElementById('toast').textContent));
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('auto update waits while a task is open, then refreshes when it closes', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'งานเดิม', ownerId: IDS.coo });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.clock.install();
    await page.goto(url);
    await page.click('.tab:has-text("งานของฉัน")');
    await page.click('.task');
    await page.waitForSelector('.drawer-body h2');
    coo('createTask', { subject: 'งานเพิ่ม', ownerId: IDS.coo });
    await page.clock.fastForward(61000);
    await page.waitForTimeout(500);
    assert.strictEqual(await page.locator('.task').count(), 1, 'no refresh under an open task');
    await page.click('#drawerClose');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 2, null, { timeout: 5000 });
    await ctx.close();
  });

  console.log('E2E — UX refinement V1.1');
  await test('tabs in the new order; ภาพรวมทีม is a separate button at the right', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.waitForSelector('.card');
    const names = await page.$$eval('#tabs .tab:not(.tab-insights) > span:first-child', els => els.map(e => (e.querySelector('.lbl-full') || e).textContent));
    // Inbox is a direct tab only while there is something to triage; otherwise it sits in เพิ่มเติม.
    assert.deepStrictEqual(names, ['งานของฉัน', 'ต้องจัดการ', 'ที่ฉันมอบหมาย', 'เพิ่มเติม']);
    await page.click('.tab-more');
    const more = await page.$$eval('.more-item > span:first-child', els => els.map(e => e.textContent));
    assert.deepStrictEqual(more, ['Inbox', 'ทั้งหมด', 'ปิดแล้ว (7 วัน)']);
    await page.keyboard.press('Escape'); await page.click('h1, .brand');
    env.as(IDS.coo)('createTask', { subject: 'ยังไม่มีเจ้าของ' });
    await page.click('#refreshBtn'); await page.waitForSelector('#tabs .tab:has-text("Inbox")');
    const names2 = await page.$$eval('#tabs .tab:not(.tab-insights) > span:first-child', els => els.map(e => (e.querySelector('.lbl-full') || e).textContent));
    assert.deepStrictEqual(names2, ['งานของฉัน', 'ต้องจัดการ', 'Inbox', 'ที่ฉันมอบหมาย', 'เพิ่มเติม']);
    const ins = page.locator('#tabs .tab-insights');
    assert.strictEqual(await ins.count(), 1);
    const [last, insBox] = await Promise.all([page.locator('#tabs .tab-more').boundingBox(), ins.boundingBox()]);
    assert.ok(insBox.x > last.x + last.width + 40, 'set apart on the right');
    await ctx.close();
  });

  await test('default tab: งานของฉัน for everyone, COO/CEO included (2026-12-15)', async () => {
    const env = setup();
    for (const [id, want] of [[IDS.coo, 'งานของฉัน'], [IDS.ceo, 'งานของฉัน'], [IDS.pm, 'งานของฉัน']]) {
      const { page, ctx } = await newPage(browser, env, id);
      await page.goto(url);
      await page.waitForSelector('.tab.active');
      assert.match(await page.locator('.tab.active').textContent(), new RegExp(want), 'role default for ' + id);
      await ctx.close();
    }
  });

  await test('brand tags: one fixed colour per brand; ทุกแบรนด์ groups by brand (toggle, remembered); one brand or search = no groups', async () => {
    const env = setup(); addBrands(env);
    env.as(IDS.coo)('createTask', { subject: 'งานแบรนด์', brandId: BK, ownerId: IDS.coo, nextAction: 'โทร', dueDate: '2026-12-30' });
    env.as(IDS.coo)('createTask', { subject: 'งานภายใน', ownerId: IDS.coo, nextAction: 'โทร', dueDate: '2026-12-30' });
    const { page, ctx } = await newPage(browser, env, IDS.coo, { group: true });
    await page.goto(url);
    await page.waitForSelector('.brand-grp');
    assert.strictEqual(await page.locator('.brand-grp').count(), 2, 'brand group + internal group');
    assert.strictEqual(await page.locator('.task:visible').count(), 0, 'groups start collapsed');
    await page.locator('.brand-grp').first().click();
    assert.strictEqual(await page.locator('.task:visible').count(), 1, 'one group opened');
    await page.reload(); await page.waitForSelector('.brand-grp');
    assert.strictEqual(await page.locator('.task:visible').count(), 1, 'open group remembered');
    await page.click('#expandAll');
    await page.waitForFunction(() => document.querySelectorAll('.task').length && [].every.call(document.querySelectorAll('.brand-rows'), r => !r.hidden));
    assert.strictEqual(await page.locator('#expandAll').textContent(), 'ย่อทั้งหมด');
    assert.match(await page.locator('.brand-grp').last().textContent(), /ภายใน/, 'internal last');
    const cls = await page.locator('.task .btag:not(.none)').first().getAttribute('class');
    assert.match(cls, /\bb[0-7]\b/, 'brand tag has a colour class');
    await openFP(page); await page.click('#groupBrand'); await page.click('#fpDone');
    await page.waitForFunction(() => !document.querySelector('.brand-grp'));
    await page.reload(); await page.waitForSelector('.task');
    assert.strictEqual(await page.locator('.brand-grp').count(), 0, 'toggle off is remembered');
    await openFP(page); await page.click('#groupBrand'); await page.click('#fpDone');
    await page.waitForSelector('.brand-grp');
    await openFP(page); await page.selectOption('#fBrand', BK); await page.click('#fpDone');
    await page.waitForFunction(() => document.querySelector('#groupBrand').hidden);
    assert.strictEqual(await page.locator('.brand-grp').count(), 0, 'one brand = no groups');
    await ctx.close();
  });

  await test('the chosen tab survives a page refresh and the in-page refresh', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.click('.tab:has-text("ที่ฉันมอบหมาย")');
    await page.click('#refreshBtn');
    await page.waitForSelector('#refreshBtn:not(.is-busy)');
    assert.match(await page.locator('.tab.active').textContent(), /ที่ฉันมอบหมาย/);
    await page.reload();
    await page.waitForSelector('.tab.active');
    assert.match(await page.locator('.tab.active').textContent(), /ที่ฉันมอบหมาย/);
    await ctx.close();
  });

  await test('ต้องจัดการ badge = number of tasks in that tab (a task with several flags counts once)', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'หลายปัญหา', ownerId: IDS.pm, dueDate: '2026-11-20' }); // overdue + no next action + ack pending
    coo('createTask', { subject: 'ปกติ', ownerId: IDS.coo, nextAction: 'โทรหาลูกค้า', dueDate: '2026-12-20' });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    const badge = page.locator('.tab:has-text("ต้องจัดการ") .badge');
    await badge.waitFor();
    await page.waitForFunction(() => /รายการ/.test(document.getElementById('listInfo').textContent));
    const listed = await page.locator('.task').count();
    assert.strictEqual(await badge.textContent(), String(listed));
    assert.strictEqual(listed, 1);
    await ctx.close();
  });

  await test('UX-01 board: exactly 4 numbers (overdue, due today, follow-up due, waiting to acknowledge), one row on desktop AND phone, no sideways scroll', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'เลย', ownerId: IDS.coo, dueDate: '2026-11-20' });
    for (const dev of [null, 'iPhone 13']) {
      const { page, ctx } = await newPage(browser, env, IDS.coo, dev ? { device: dev } : undefined);
      await page.goto(url); await page.waitForSelector('.card');
      const labels = await page.$$eval('.card .l', els => els.map(e => e.textContent));
      assert.deepStrictEqual(labels, ['เลยกำหนด', 'ครบวันนี้', 'ถึงวันติดตาม', 'รอรับทราบ']);
      const tops = await page.$$eval('.card', els => [...new Set(els.map(e => Math.round(e.getBoundingClientRect().top)))]);
      assert.strictEqual(tops.length, 1, 'one row ' + (dev || 'desktop'));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll');
      assert.strictEqual(await page.locator('#summaryLine').count(), 0);
      assert.ok(await page.evaluate(() => { const t = document.getElementById('tabs'); return t.scrollWidth <= t.clientWidth + 1; }), 'all tabs fit without sideways scroll ');
      await page.click('.tab-more');
      const mb = await page.locator('.more-menu').boundingBox();
      assert.ok(mb.x >= 0 && mb.x + mb.width <= (await page.viewportSize()).width, 'เพิ่มเติม menu stays on screen');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, dev ? 'more-phone.png' : 'more-desktop.png') });
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, dev ? 'cards-phone.png' : 'cards-one-row.png') });
      await ctx.close();
    }
  });

  await test('UX-01 board number = rows shown when clicked (4 cards)', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'เลย1', ownerId: IDS.coo, dueDate: '2026-11-20' });
    coo('createTask', { subject: 'เลย2', ownerId: IDS.pm, dueDate: '2026-11-21' });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url); await page.waitForSelector('.card');
    for (let i = 0; i < 4; i++) {
      const n = Number(await page.locator('.card .n').nth(i).textContent());
      await page.locator('.card').nth(i).click();
      await page.waitForFunction(() => !document.querySelector('#taskList.is-loading') && !/กำลังโหลด/.test(document.getElementById('listInfo').textContent));
      assert.strictEqual(await page.locator('.task').count(), n, 'card ' + i);
    }
    await ctx.close();
  });

  await test('UX-03 row: title first, Next Action second, Due in Thai, one top flag (+N), no Task ID/created in the row; the task view still shows สร้างเมื่อ', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'มีกำหนด', ownerId: IDS.coo, nextAction: 'โทรหาลูกค้า', dueDate: '2026-12-05', priority: 'High' });
    coo('createTask', { subject: 'ไม่มีกำหนด', ownerId: IDS.coo, nextAction: 'x' });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.click('.tab:has-text("งานของฉัน")');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 2);
    const rows = await page.$$eval('.task', els => els.map(e => ({ subj: e.querySelector('.subj').textContent, due: e.querySelector('.due').textContent,
      nx: (e.querySelector('.nx') || {}).textContent || '', flags: e.querySelectorAll('.meta .flag:not(.hot)').length, hot: (e.querySelector('.meta .flag.hot') || {}).textContent, text: e.textContent})));
    const withDue = rows.find(r => r.subj === 'มีกำหนด');
    assert.match(withDue.due, /^(5 ธ\.ค\.( 2569)?|วันนี้|เลย \d+ วัน)$/, 'Due: date, today or how late');
    assert.strictEqual(withDue.hot, 'ด่วน', 'High priority gets a ด่วน tag');
    assert.strictEqual(withDue.nx, 'โทรหาลูกค้า');
    assert.ok(rows.some(r => r.due === 'ไม่มี Due'));
    rows.forEach(r => { assert.ok(r.flags <= 1, 'one top flag besides ด่วน'); assert.ok(!/HUBSTG-\d|สร้าง /.test(r.text), 'no task id / created in the row'); });
    // One framed list per group (D-126): rows of a group touch, no separate cards.
    const gaps = await page.$$eval('.task + .task', els => els.map(e => Math.round(e.getBoundingClientRect().top - e.previousElementSibling.getBoundingClientRect().bottom)));
    assert.ok(gaps.every(g => g <= 0), 'no gap between rows ' + gaps);
    assert.ok(await page.locator('.tier').count() >= 1, 'urgency tier headers');
    assert.strictEqual(await page.locator('.task').first().getAttribute('title'), 'HUBSTG-1', 'task id on hover');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'rows-ux03.png') });
    await page.click('.task');
    await page.waitForSelector('.drawer-body h2');
    assert.match(await page.locator('.kv').textContent(), /สร้างเมื่อ\d+ [ก-๙.]+ 25\d\d \d\d:\d\d/);
    await ctx.close();
  });

  await test('badge "รอลูกค้า" on rows where the client is the one to act; plain Waiting has none', async () => {
    const env = setup(); const coo = env.as(IDS.coo); addBrands(env);
    const mk = (subject, extra) => { const t = coo('createTask', { subject, ownerId: IDS.coo, nextAction: 'x', brandId: BK }).data.task;
      return coo('setWaiting', Object.assign({ taskId: t.taskId, waitingFor: 'ไฟล์โลโก้', followUpDate: '2026-12-20', expectedVersion: t.version }, extra)); };
    mk('รอไฟล์จากลูกค้า', { waitingOnClient: true }); mk('รอผู้ผลิต', {});
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url); await page.click('.tab:has-text("งานของฉัน")');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 2);
    const rows = await page.$$eval('.task', els => els.map(e => ({ s: e.querySelector('.subj').textContent, b: e.querySelectorAll('.client-wait').length })));
    assert.deepStrictEqual(rows.sort((a, b) => a.s.localeCompare(b.s, 'th')).map(r => r.s + ':' + r.b), ['รอผู้ผลิต:0', 'รอไฟล์จากลูกค้า:1']);
    assert.strictEqual(await page.locator('.client-wait').first().getAttribute('title'), 'รอ: ไฟล์โลโก้');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'rows-client-wait.png') });
    await page.locator('.task').filter({ has: page.locator('.client-wait') }).click();
    await page.waitForSelector('.drawer-body .client-box');
    const box = await page.locator('.client-box').textContent();
    assert.match(box, /ลูกค้าเป็นผู้ทำ/); assert.match(box, /รอ: ไฟล์โลโก้/); assert.match(box, /ต้องการภายใน 20 ธ\.ค\. 2569/);
    assert.strictEqual(await page.locator('.client-box').isVisible(), true, 'visible without opening รอติดตาม');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'drawer-client-box.png') });
    await page.click('#drawerClose'); await page.waitForSelector('#drawer', { state: 'hidden' });
    await page.locator('.task').filter({ hasNot: page.locator('.client-wait') }).click();
    await page.waitForSelector('.drawer-body h2');
    assert.strictEqual(await page.locator('.client-box:not(.plain)').count(), 0, 'plain Waiting has no client box');
    assert.match(await page.locator('.client-box.plain').textContent(), /กำลังรอ.*รอ: ไฟล์โลโก้/, 'plain Waiting shows what it waits for');
    await ctx.close();
  });

  await test('UX-05 task view: Next Action is the focus (inline edit, validated), Due and Follow-up are separate, details/history are folded', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'ส่งใบเสนอราคา', ownerId: IDS.coo, nextAction: 'โทรหาลูกค้า', dueDate: '2026-12-20', followUpDate: '2026-12-18', priority: 'High' }).data.task;
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url + '&task=' + t.taskId);
    await page.waitForSelector('.drawer-body .nx-focus');
    assert.strictEqual((await page.locator('.nx-text').textContent()).trim(), 'โทรหาลูกค้า');
    assert.match(await page.locator('.drawer-body h2').textContent(), /^ส่งใบเสนอราคา/);
    const cells = await page.$$eval('.dcell', els => els.map(e => e.textContent));
    assert.match(cells[0], /^Due Date20 ธ\.ค\. 2569( · (วันนี้|เลย \d+ วัน))?$/);
    assert.match(cells[1], /^Follow-up18 ธ\.ค\. 2569/); assert.strictEqual(cells.length, 2);
    assert.strictEqual(await page.locator('details.more-info').getAttribute('open'), null, 'details folded');
    assert.strictEqual(await page.locator('details.notes').getAttribute('open'), null, 'history folded');
    // Order on screen: Next Action → dates → action buttons → folded details
    const ys = await page.evaluate(() => ['.nx-focus', '.dates', '.sbar', '.more-info'].map(s => document.querySelector(s).getBoundingClientRect().top));
    assert.deepStrictEqual(ys.slice().sort((a, b) => a - b), ys, 'order nx → dates → actions → details');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'drawer-ux05.png') });
    // inline edit: empty is refused, a new value saves and shows
    await page.click('.nx-edit');
    await page.fill('.nx-focus input', '   ');
    await page.click('.nx-focus .btn-primary');
    assert.match(await page.textContent('#toast'), /ต้องไม่ว่าง/);
    await page.fill('.nx-focus input', 'ส่งอีเมลใบเสนอราคา');
    await page.click('.nx-focus .btn-primary');
    await page.waitForFunction(() => /ส่งอีเมลใบเสนอราคา/.test((document.querySelector('.nx-text') || {}).textContent || ''));
    assert.strictEqual(env.as(IDS.coo)('getTask', { taskId: t.taskId }).data.task.nextAction, 'ส่งอีเมลใบเสนอราคา');
    // no Next Action → amber prompt to add
    const t2 = coo('createTask', { subject: 'ไม่มีขั้นต่อไป', ownerId: IDS.coo }).data.task;
    await page.goto(url + '&task=' + t2.taskId);
    await page.waitForSelector('.nx-focus.empty');
    assert.match(await page.locator('.nx-focus').textContent(), /ยังไม่มี Next Action/);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('UX-05 phone: the task view fits the screen, Next Action first', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'งานบนมือถือ', ownerId: IDS.coo, nextAction: 'โทรหาลูกค้า', dueDate: '2026-12-20' }).data.task;
    const { page, ctx } = await newPage(browser, env, IDS.coo, { device: 'iPhone 13' });
    await page.goto(url + '&task=' + t.taskId);
    await page.waitForSelector('.drawer-body .nx-focus');
    assert.ok(await page.evaluate(() => document.getElementById('drawer').scrollWidth <= document.getElementById('drawer').clientWidth + 1), 'no sideways scroll in the task view');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'drawer-ux05-phone.png') });
    await ctx.close();
  });

  await test('owner label: person icon + name (no initial circle); hidden in งานของฉัน, shown elsewhere', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'ของฉัน', ownerId: IDS.coo, nextAction: 'x' });
    coo('createTask', { subject: 'ของคนอื่น', ownerId: IDS.pm, nextAction: 'x' });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url); await page.click('.tab:has-text("งานของฉัน")');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 1);
    assert.strictEqual(await page.locator('.task .own').count(), 0, 'no owner in งานของฉัน');
    await page.click('.tab:has-text("ที่ฉันมอบหมาย")');
    await page.waitForFunction(() => document.querySelectorAll('.task').length >= 1 && document.querySelector('.task .own'));
    assert.strictEqual(await page.locator('.task .own svg.pi').count() > 0, true, 'person icon');
    assert.strictEqual(await page.locator('.av').count(), 0, 'no initial circle');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'owner-icon.png') });
    await page.locator('.task').first().click();
    await page.waitForSelector('.drawer-body .meta .own svg.pi');
    assert.strictEqual(await page.locator('.drawer-body .av').count(), 0);
    await ctx.close();
  });

  await test('UX-03 open card: the due column says how late, the other flags stay tags with a hover title', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'เลย', ownerId: IDS.coo, dueDate: '2026-11-20' });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url); await page.waitForSelector('.card');
    await page.click('.tab:has-text("ต้องจัดการ")');
    await page.waitForSelector('.task .flag');
    // Late is said once, in the due column (D-126), not again as a flag.
    assert.match(await page.locator('.task .due').first().textContent(), /^เลย \d+ วัน$/);
    assert.match(await page.locator('.task .due').first().getAttribute('title'), /^ครบ 20 พ\.ย\./);
    assert.doesNotMatch((await page.locator('.task .flag').allTextContents()).join(), /เลยกำหนด/);
    assert.match(await page.locator('.task .flag').first().textContent(), /ไม่มี Next Action/);
    assert.match(await page.locator('.task .flag').first().getAttribute('title'), /ไม่มี Next Action/);
    await ctx.close();
  });

  await test('UX-04 filters: one button with a count, active chips (× removes, ล้างทั้งหมด clears), Waiting — เฉพาะรอลูกค้า', async () => {
    const env = setup(); const coo = env.as(IDS.coo); addBrands(env);
    const mk = (subject, extra) => { const t = coo('createTask', { subject, ownerId: IDS.coo, nextAction: 'x', brandId: BK }).data.task;
      coo('setWaiting', Object.assign({ taskId: t.taskId, waitingFor: 'ไฟล์', followUpDate: '2026-12-20', expectedVersion: t.version }, extra)); };
    mk('รอไฟล์ลูกค้า', { waitingOnClient: true }); mk('รอผู้ผลิต', {});
    coo('createTask', { subject: 'งานเปิด', ownerId: IDS.coo, nextAction: 'x' });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url); await page.click('.tab:has-text("งานของฉัน")');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 3);
    assert.strictEqual(await page.locator('#fpCount').isHidden(), true);
    assert.strictEqual(await page.locator('#fStatus').isVisible(), false, 'selects live in the panel');
    await openFP(page);
    await page.selectOption('#fStatus', 'Waiting:client');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 1);
    assert.match(await page.locator('.task').textContent(), /รอไฟล์ลูกค้า/);
    assert.strictEqual(await page.locator('#fpCount').textContent(), '1');
    assert.match(await page.locator('#activeChips').textContent(), /Waiting — เฉพาะรอลูกค้า/);
    await page.selectOption('#fStatus', 'Waiting');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 2);
    await page.click('#fpDone');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'filters-chips.png') });
    await page.click('.chip');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 3);
    await openFP(page); await page.selectOption('#fPriority', 'Normal'); await page.selectOption('#fSort', 'created');
    await page.waitForFunction(() => document.getElementById('fpCount').textContent === '2');
    await page.click('#fpClear');
    await page.waitForFunction(() => document.getElementById('fpCount').hidden && document.getElementById('activeChips').hidden);
    await ctx.close();
  });

  await test('UX-04 a filter that hides work needing action says so (and ล้างตัวกรอง restores it)', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'เลยกำหนด', ownerId: IDS.coo, nextAction: 'x', dueDate: '2026-11-20', priority: 'Low' });
    coo('createTask', { subject: 'ปกติ', ownerId: IDS.coo, nextAction: 'x', priority: 'High' });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url); await page.click('.tab:has-text("งานของฉัน")');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 2);
    assert.strictEqual(await page.locator('#warnBar').isHidden(), true, 'no filter, no warning');
    await openFP(page); await page.selectOption('#fPriority', 'High'); await page.click('#fpDone');
    await page.waitForSelector('#warnBar:not([hidden])');
    assert.match(await page.locator('#warnBar').textContent(), /ตัวกรองกำลังซ่อนงานที่ต้องจัดการ 1 งาน/);
    assert.strictEqual(await page.locator('.task').count(), 1);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'filters-warn.png') });
    await page.click('#warnBar .link-btn');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 2 && document.getElementById('warnBar').hidden);
    await ctx.close();
  });

  await test('UX-04 sorting never breaks tier order: work needing action stays on top', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'เลยกำหนด-ต่ำ', ownerId: IDS.coo, nextAction: 'x', dueDate: '2026-11-20', priority: 'Low' });
    coo('createTask', { subject: 'ปกติ-สูง', ownerId: IDS.coo, nextAction: 'x', priority: 'Urgent' });
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url); await page.click('.tab:has-text("งานของฉัน")');
    await page.waitForFunction(() => document.querySelectorAll('.task').length === 2);
    await openFP(page);
    for (const m of ['priority', 'created', 'due']) {
      await page.selectOption('#fSort', m);
      await page.waitForFunction(() => !document.querySelector('#taskList.is-loading') && document.querySelectorAll('.task').length === 2);
      const order = await page.$$eval('.task .subj', els => els.map(e => e.textContent.replace('!', '')));
      assert.deepStrictEqual(order, ['เลยกำหนด-ต่ำ', 'ปกติ-สูง'], 'sort ' + m);
    }
    await ctx.close();
  });

  await test('UX-04 phone: the filter panel is a bottom sheet inside the screen', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo, { device: 'iPhone 13' });
    await page.goto(url); await page.waitForSelector('.card');
    await page.click('#fpBtn'); await page.waitForSelector('#fPanel', { state: 'visible' });
    const b = await page.locator('#fPanel').boundingBox(), vp = page.viewportSize();
    assert.ok(b.x >= 0 && b.x + b.width <= vp.width + 1 && b.y + b.height <= vp.height + 1, 'sheet inside viewport ' + JSON.stringify(b));
    assert.ok(Math.abs(b.y + b.height - vp.height) <= 2, 'docked at the bottom');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'filters-phone-sheet.png') });
    await page.click('#fpDone'); await page.waitForSelector('#fPanel', { state: 'hidden' });
    await ctx.close();
  });

  console.log('E2E — brand & client visible');
  await test('list: brand tag in front of each name (ภายใน when none) and a brand filter', async () => {
    const env = setup(); addBrands(env);
    const coo = env.as(IDS.coo);
    coo('createTask', { subject: 'ส่งราคาโฆษณา Q1', ownerId: IDS.coo, nextAction: 'ส่ง', brandId: AIS });
    coo('createTask', { subject: 'ตามรูปเมนูใหม่', ownerId: IDS.coo, nextAction: 'ตาม', brandId: BK });
    coo('createTask', { subject: 'จองห้องประชุมทีม', ownerId: IDS.coo, nextAction: 'จอง' });
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.click('.tab:has-text("งานของฉัน")');
    await page.waitForFunction(() => document.querySelectorAll('#taskList .task').length === 3);
    const tags = async () => page.$$eval('#taskList .task', rows => rows.map(r => r.querySelector('.btag').textContent + '|' + r.querySelector('.subj').textContent));
    assert.deepStrictEqual((await tags()).sort(), ['AIS|ส่งราคาโฆษณา Q1', 'BURGER KING|ตามรูปเมนูใหม่', 'ภายใน|จองห้องประชุมทีม'].sort());
    const opts = await page.$$eval('#fBrand option', o => o.map(x => x.textContent));
    assert.deepStrictEqual(opts, ['ทุกแบรนด์', 'ภายใน (ไม่มีแบรนด์)', 'AIS', 'BURGER KING']);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'brand-list.png') });
    await openFP(page); await page.selectOption('#fBrand', BK); await page.click('#fpDone');
    await page.waitForFunction(() => document.querySelectorAll('#taskList .task').length === 1);
    assert.match(await page.textContent('#taskList'), /ตามรูปเมนูใหม่/);
    await openFP(page); await page.selectOption('#fBrand', 'none'); await page.click('#fpDone');
    await page.waitForFunction(() => /จองห้องประชุมทีม/.test(document.getElementById('taskList').textContent) && document.querySelectorAll('#taskList .task').length === 1);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'brand-filter-none.png') });
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('brand sits right under the subject; ให้ลูกค้าเห็น (dark) works only after a brand is picked', async () => {
    const env = setup(); addBrands(env);
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.waitForFunction(() => document.querySelector('select[name=brandId]').options.length > 2);
    const pos = await page.evaluate(() => ({ subject: document.querySelector('input[name=subject]').getBoundingClientRect().bottom,
      brand: document.querySelector('select[name=brandId]').getBoundingClientRect().top,
      owner: document.querySelector('select[name=ownerId]').getBoundingClientRect().top }));
    assert.ok(pos.brand > pos.subject && pos.brand < pos.owner, 'brand must be right under the subject ' + JSON.stringify(pos));
    assert.strictEqual(await page.isDisabled('input[name=clientVisible]'), true);
    const look = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.cv-text')); return { same: c.color === getComputedStyle(document.body).color, w: Number(c.fontWeight) }; });
    assert.ok(look.same && look.w >= 600, 'main text colour and bold ' + JSON.stringify(look));
    await page.fill('input[name=subject]', 'ส่งแบนเนอร์ชุดแรก');
    if (SHOTS) await page.locator('#captureForm').screenshot({ path: path.join(SHOTS, 'capture-no-brand.png') });
    await page.selectOption('select[name=brandId]', AIS);
    assert.strictEqual(await page.isDisabled('input[name=clientVisible]'), false);
    await page.check('input[name=clientVisible]');
    if (SHOTS) await page.locator('#captureForm').screenshot({ path: path.join(SHOTS, 'capture-brand.png') });
    await page.selectOption('select[name=brandId]', '');
    assert.strictEqual(await page.isChecked('input[name=clientVisible]'), false, 'clearing the brand unticks it');
    await page.selectOption('select[name=brandId]', AIS);
    await page.check('input[name=clientVisible]');
    await page.click('#captureSubmit');
    await page.waitForSelector('#toast:not([hidden])');
    const pg = hubPages(env)[0];
    assert.strictEqual(pg.properties['Client Visible'].checkbox, true);
    assert.strictEqual(pg.properties['Brand'].relation[0].id, AIS);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('task view shows the brand and lets you turn ให้ลูกค้าเห็น on', async () => {
    const env = setup(); addBrands(env);
    const t = env.as(IDS.coo)('createTask', { subject: 'ตามไฟล์', brandId: BK, ownerId: IDS.coo, nextAction: 'โทร' }).data.task;
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url + '&task=' + t.taskId);
    await page.waitForSelector('.drawer-body h2');
    await page.waitForFunction(() => /BURGER KING/.test((document.querySelector('.kv') || {}).textContent || ''));
    await page.click('.more-edit > summary');
    const grp = page.locator('.edit-form');
    await grp.locator('select:not([disabled])').nth(1).waitFor();
    await grp.locator('input[type=checkbox]').check();
    if (SHOTS) await grp.screenshot({ path: path.join(SHOTS, 'drawer-brand.png') });
    await grp.getByRole('button', { name: 'บันทึกการแก้ไข' }).click();
    await page.waitForFunction(() => /ลูกค้าเห็นใช่/.test((document.querySelector('.kv') || {}).textContent || ''));
    assert.strictEqual(hubPages(env)[0].properties['Client Visible'].checkbox, true);
    assert.ok(!/task=/.test(page.url()), 'deep link is removed from the address after use');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('drawer edit form: one Save sends only what changed (subject + due date + owner together)', async () => {
    const env = setup(); addBrands(env);
    const t = env.as(IDS.coo)('createTask', { subject: 'ชื่อเดิม', brandId: BK, ownerId: IDS.coo, nextAction: 'โทร', dueDate: '2026-12-30' }).data.task;
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url + '&task=' + t.taskId);
    await page.waitForSelector('.drawer-body h2');
    await page.click('.more-edit > summary');
    const f = page.locator('.edit-form'), save = f.getByRole('button', { name: 'บันทึกการแก้ไข' });
    await f.locator('select:not([disabled])').nth(1).waitFor();
    assert.strictEqual(await save.isDisabled(), true, 'nothing changed yet');
    await f.locator('label', { hasText: 'หัวข้อ' }).locator('input').fill('ชื่อใหม่');
    await f.locator('input[type=date]').fill('2026-12-31');
    await f.locator('select').first().selectOption(IDS.pm);
    assert.match(await f.locator('.edit-count').textContent(), /แก้ 3 รายการ/);
    if (SHOTS) await f.screenshot({ path: path.join(SHOTS, 'drawer-edit-form.png') });
    await save.click();
    await page.waitForFunction(() => /ชื่อใหม่/.test((document.querySelector('.drawer-body h2') || {}).textContent || ''));
    const pg = hubPages(env)[0].properties;
    assert.strictEqual(pg['Due Date'].date.start.slice(0, 10), '2026-12-31');
    assert.strictEqual(pg['Owner'].relation[0].id, IDS.pm);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('drawer: clicking outside never closes it; ✕/Esc asks first only when there are unsaved edits', async () => {
    const env = setup(); addBrands(env);
    const t = env.as(IDS.coo)('createTask', { subject: 'ห้ามหาย', brandId: BK, ownerId: IDS.coo, nextAction: 'โทร' }).data.task;
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url + '&task=' + t.taskId);
    await page.waitForSelector('.drawer-body h2');
    await page.mouse.click(10, 300);                      // the dark area outside the drawer
    assert.ok(await page.isVisible('#drawer'), 'outside click keeps the drawer open');
    await page.click('.sbtn-prog');
    const field = page.locator('.drawer-body textarea, .drawer-body input[type=text]').first();
    await field.fill('พิมพ์ค้างไว้');
    let asked = 0;
    page.once('dialog', d => { asked++; d.dismiss(); });
    await page.click('#drawerClose');
    assert.strictEqual(asked, 1, 'asks before discarding edits');
    assert.ok(await page.isVisible('#drawer'), 'cancel keeps the drawer and the text');
    assert.strictEqual(await field.inputValue(), 'พิมพ์ค้างไว้');
    page.once('dialog', d => { asked++; d.accept(); });
    await page.keyboard.press('Escape');
    assert.strictEqual(asked, 2);
    assert.ok(!(await page.isVisible('#drawer')), 'confirmed → closed');
    // No edits → closes at once, no question.
    await page.goto(url + '&task=' + t.taskId);
    await page.waitForSelector('.drawer-body h2');
    await page.click('.sbtn-prog');
    await page.locator('.drawer-body textarea, .drawer-body input[type=text]').first().click();
    await page.click('#drawerClose');
    assert.strictEqual(asked, 2, 'no question without edits');
    assert.ok(!(await page.isVisible('#drawer')));
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('?new=1&brand=AIS (from the Content Planner) opens the new-task form with AIS picked', async () => {
    const env = setup(); addBrands(env);
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url + '&new=1&brand=' + encodeURIComponent('ais'));
    await page.waitForSelector('#captureModal:not([hidden])');
    await page.waitForFunction(id => document.querySelector('select[name=brandId]').value === id, AIS);
    assert.strictEqual(await page.isDisabled('input[name=clientVisible]'), false);
    assert.ok(!/new=1/.test(page.url()));
    await ctx.close();
  });

  await test('login is remembered across tabs; signing out in one tab signs out the other', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await page.goto(url);
    await page.waitForSelector('.card');
    const tab2 = await ctx.newPage();
    await tab2.goto(url);
    await tab2.waitForSelector('.card');
    assert.strictEqual(await tab2.isHidden('#loginView'), true, 'second tab must not ask to log in again');
    await page.click('#logoutBtn');
    await tab2.waitForSelector('#loginView:not([hidden])');
    await ctx.close();
  });

  console.log('E2E — mobile');
  await test('drawer status bar: one form at a time; update sets In Progress; รอติดตาม with one-tap dates; ack on top', async () => {
    const env = setup();
    const t = env.as(IDS.coo)('createTask', { subject: 'ส่งราคา Q1', ownerId: IDS.coo, nextAction: 'โทรหา media' }).data.task;
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(url + '&task=' + t.taskId);
    await page.waitForSelector('.sbar');
    const labels = (await page.locator('.sbar .sbtn').allTextContents()).map(x => x.trim());
    assert.deepStrictEqual(labels, ['อัปเดตงาน', 'รอติดตาม', 'เสร็จแล้ว', '⋯']);
    assert.strictEqual(await page.locator('.spanel .action-group:visible').count(), 0, 'no form open at first');
    await page.click('.sbtn-done');
    await page.click('.sbtn-wait');
    assert.strictEqual(await page.locator('.spanel .action-group:visible').count(), 1, 'only one form open');
    assert.match(await page.locator('.spanel .action-group:visible h4').textContent(), /รอติดตาม/);
    await page.click('.sbtn-wait');
    assert.strictEqual(await page.locator('.spanel .action-group:visible').count(), 0, 'tap again closes it');
    // อัปเดตงาน → status In Progress
    await page.click('.sbtn-prog');
    assert.match(await page.textContent('.spanel'), /In Progress/);
    await page.fill('.spanel textarea', 'คุยกับ media แล้ว ได้ 2 จาก 3 ชุด');
    await page.click('button:has-text("บันทึกความคืบหน้า")');
    await page.waitForFunction(() => /บันทึกแล้ว/.test(document.getElementById('toast').textContent));
    assert.strictEqual(env.as(IDS.coo)('getTask', { taskId: t.taskId }).data.task.status, 'In Progress');
    // รอติดตาม → quick date chip fills the follow-up date
    await page.waitForSelector('.sbtn-wait');
    await page.click('.sbtn-wait');
    await page.fill('.spanel .action-group:visible input[type=text] >> nth=0', 'ลูกค้าเลือกชุดงบ');
    await page.click('.quick-dates .chip:has-text("อีก 3 วัน")');
    const day = await page.locator('.spanel .action-group:visible input[type=date]').inputValue();
    const today = new Date(Date.now() + 7 * 3600000); today.setUTCDate(today.getUTCDate() + 3);
    assert.strictEqual(day, today.toISOString().slice(0, 10));
    assert.ok(await page.locator('.quick-dates .chip.on').filter({ hasText: 'อีก 3 วัน' }).isVisible());
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'drawer-waiting.png') });
    await page.click('button:has-text("บันทึกเป็นรอติดตาม")');
    await page.waitForFunction(() => /Waiting/.test((document.querySelector('.drawer-body .meta') || {}).textContent || ''));
    assert.deepStrictEqual(errors, []);
    await ctx.close();
    // Assignee sees a full-width acknowledge button above the bar.
    const a = env.as(IDS.coo)('createTask', { subject: 'ตรวจ artwork', ownerId: IDS.pm, nextAction: 'ดู feedback' }).data.task;
    const pm = await newPage(browser, env, IDS.pm);
    await pm.page.goto(url + '&task=' + a.taskId);
    await pm.page.waitForSelector('.sbtn-ack');
    const ackBox = await pm.page.locator('.sbtn-ack').boundingBox(), barBox = await pm.page.locator('.sbar').boundingBox();
    assert.ok(ackBox.y < barBox.y && ackBox.height >= 48, 'ack button is big and on top');
    await pm.ctx.close();
  });

  await test('#32 mobile (iPhone) layout: capture + drawer usable, no horizontal scroll', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo, { device: 'iPhone 13' });
    await page.goto(url);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.fill('input[name=subject]', 'งานจากมือถือ');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mobile-capture.png') });
    await page.click('#captureSubmit');
    await page.waitForSelector('#toast:not([hidden])');
    await page.click('.tab:has-text("Inbox")');
    await page.click('.task');
    await page.waitForSelector('.drawer-body h2');
    const mob = Object.values(env.notion.pages).find(p => p.parent.database_id === 'db-hub');
    assert.strictEqual(mob.properties['Priority'].select.name, 'Normal', 'reset() must not change default priority');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, 'horizontal overflow ' + overflow);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mobile-drawer.png') });
    await ctx.close();
  });

  // ---------- "ให้ AI อ่าน" tab (Meeting Agent JSON API, faked here) ----------
  const maUrl = url + '&ma=' + encodeURIComponent(base + '/fake-ma');
  const MA_BOOT = {
    projects: [{ id: 'p-lumi', name: 'Lumi — Dec Campaign', brandId: 'b-lumi', owner: 'PM - ชัย' }, { id: 'p-ais', name: 'AIS - Q4 Campaign', brandId: 'b-ais', owner: 'PM - ยู้' }],
    brands: [{ id: 'b-lumi', name: 'Lumi' }, { id: 'b-ais', name: 'AIS' }], owners: ['PM - ชัย', 'PM - ยู้'],
    workTypes: ['Content', 'Graphic / Artwork', 'Video', 'Project Management', 'Operation', 'General']
  };
  const MA_ANALYZE = { ok: true, meetingDate: '2026-12-05', boot: MA_BOOT, savedFolderUrl: 'https://drive.google.com/fake-folder', projects: [
    { project_name: 'Lumi — Dec Campaign', project_id: 'p-lumi', match_status: 'exact', brand: 'Lumi', owner: 'PM - ชัย', sub_tasks: [
      { name: 'โพสต์ปีใหม่ ×3 (Feed)', work_type: 'Content', owner_hint: '', due_date: '2026-12-20' },
      { name: 'ส่งใบเสนอราคา Q1 ให้ Lumi', work_type: 'Project Management', owner_hint: 'PM', due_date: '2026-12-11' }] },
    { project_name: 'Lumi Packaging', project_id: '', match_status: 'uncertain', brand: 'Lumi', owner: '', sub_tasks: [
      { name: 'รีทัชรูปสินค้าใหม่ ×8', work_type: 'Graphic / Artwork', owner_hint: '', due_date: '' }] },
    { project_name: 'ยังไม่ระบุ Project', project_id: '', match_status: 'none', brand: '', owner: '', sub_tasks: [
      { name: 'นัดประชุมสรุปแคมเปญ ม.ค.', work_type: 'General', owner_hint: '', due_date: '' }] }] };
  async function fakeMeeting(ctx, opts) {
    opts = opts || {};
    const calls = [];
    await ctx.route('**/fake-ma', async route => {
      const body = JSON.parse(route.request().postData());
      calls.push(body);
      if (opts.delayMs) await new Promise(r => setTimeout(r, opts.delayMs));
      let data;
      if (!body.session) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'UNAUTHENTICATED', message: 'กรุณาเข้าสู่ระบบ' } }) });
      if (body.action === 'analyze') data = opts.analyze || MA_ANALYZE;
      else if (body.action === 'quota') {
        const all = opts.lines || [];
        const ids = body.data.scopeItemIds || all.map(l => l.id);
        data = { ok: true, scopeItemIds: ids, lines: all.filter(l => ids.includes(l.id)) };
      }
      else if (body.action === 'brandOptions') data = { ok: true, contacts: [], scopeItems: [{ id: 's1', item: 'Design Packaging', qtNo: 'QT2026120007' }].concat(opts.lines || []) };
      else if (body.action === 'sopSuggest') data = typeof opts.sop === 'function' ? opts.sop(body.data.input) : (opts.sop || { ok: true, sop: null, suggestions: [], optional: [], questions: [], warnings: [] });
      else if (body.action === 'brandLookups') data = { ok: true, companies: [{ id: 'co-1', name: 'บริษัท ตัวอย่างหนึ่ง จำกัด' }], contacts: [{ id: 'ct-1', name: 'คุณสมมติ หนึ่ง', email: 'one@example.test', companyIds: ['co-1'] }] };
      else if (body.action === 'createBrand') data = typeof opts.createBrand === 'function' ? opts.createBrand(body.data.input) : { ok: true, brand: { id: 'b-new', name: body.data.input.brand.name, code: body.data.input.brand.code }, company: null, contacts: [], errors: [], profileStatus: 'Draft' };
      else if (body.action === 'bootstrap') data = Object.assign({ ok: true, today: '2026-12-13' }, MA_BOOT);
      else if (body.action === 'uploadFile') data = { ok: true, id: 'drive-1', name: body.data.name };
      else if (body.action === 'convertDriveFile') data = { ok: true, name: 'brief.pdf', label: 'เอกสาร PDF', text: 'Brief: ทำโพสต์ปีใหม่' };
      else if (body.action === 'create') {
        const out = { success: true, count: 0, followUpCount: 0, productionCount: 0, errors: [], warnings: [], updatedProjects: {}, taskIds: {} };
        body.data.payload.projects.forEach(p => {
          if (!p.project_id && !p.no_project) out.updatedProjects[p._projSyncId] = 'p-new';
          p.sub_tasks.forEach(t => { out.count++; if (t.target === 'taskhub') out.followUpCount++; else out.productionCount++; out.taskIds[t._syncId] = (t.target === 'taskhub' ? 'th:' : '') + 'id-' + out.count; });
        });
        data = out;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data }) });
    });
    return calls;
  }

  await test('AI tab: Lead Project tick (default from Lead Status) + tasks suggested from the SOP start unticked and join the card when ticked', async () => {
    const env = setup();
    const { page, errors, ctx } = await newPage(browser, env, IDS.coo);
    const boot = Object.assign({}, MA_BOOT, {
      projects: [{ id: 'p-lead', name: 'Lumi — Pitch Q1', brandId: 'b-lumi', owner: 'PM - ชัย', leadStatus: 'Lead - Planning', serviceTypeId: 'st-1' },
                 { id: 'p-won', name: 'AIS - Q4 Campaign', brandId: 'b-ais', owner: 'PM - ยู้', leadStatus: 'Won', serviceTypeId: 'st-2' }],
      serviceTypes: [{ id: 'st-1', name: 'Social Media' }, { id: 'st-2', name: 'Influencer & KOL' }] });
    const analyze = { ok: true, meetingDate: '2026-12-05', boot, savedFolderUrl: '', projects: [
      { project_name: 'Lumi — Pitch Q1', project_id: 'p-lead', match_status: 'exact', brand: 'Lumi', owner: 'PM - ชัย', sub_tasks: [{ name: 'ทำ Proposal ส่งลูกค้า', work_type: 'Content', owner_hint: '', due_date: '' }] },
      { project_name: 'AIS - Q4 Campaign', project_id: 'p-won', match_status: 'exact', brand: 'AIS', owner: 'PM - ยู้', sub_tasks: [{ name: 'ส่งสินค้าให้ KOL', work_type: 'General', owner_hint: '', due_date: '' }] },
      { project_name: 'แคมเปญใหม่', project_id: '', match_status: 'new', brand: 'Lumi', owner: 'PM - ชัย', lead_status: 'Lead - Presented', sub_tasks: [{ name: 'นัดพรีเซนต์', work_type: 'General', owner_hint: '', due_date: '' }] }] };
    const sopSeen = [];
    const calls = await fakeMeeting(ctx, { analyze, sop: (input) => {
      sopSeen.push(input);
      if (!input.isLead) return { ok: true, sop: null, suggestions: [], optional: [], questions: [], warnings: [] };
      return { ok: true, sop: { title: 'Pitching SOP', status: 'Draft', total: 6 },
        suggestions: [{ key: 'PIT-01', name: 'รวบรวม Brief จากลูกค้า', level: 'Core', destination: 'taskhub', role: 'PM', reason: 'ยังไม่มีสรุป Brief', defaultSelected: false },
                      { key: 'PIT-05', name: 'ทำ Mockup', level: 'Conditional', destination: 'production', role: 'Designer', reason: 'ลูกค้าอยากเห็นภาพ', defaultSelected: false }],
        optional: [{ key: 'PIT-09', name: 'แผนสำรอง', level: 'Optional', destination: 'taskhub', role: 'PM', reason: '', defaultSelected: false }], questions: [], warnings: [] };
    } });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.click('#capMode [data-mode=ai]');
    await page.fill('#aiText', 'ประชุม Pitch Lumi — ลูกค้าขอ Proposal');
    await page.click('#aiGo');
    await page.waitForSelector('.ai .pcard');
    await page.waitForSelector('.ai .sop-row');
    // defaults: Lead - Planning → ticked; Won → not ticked; new project with the AI's Lead stage → ticked
    assert.deepStrictEqual(await page.$$eval('.ai [data-act=lead]', els => els.map(e => e.checked)), [true, false, true]);
    assert.match(await page.textContent('.ai .leadbox .why'), /ระหว่าง Pitching ยังไม่ได้งาน/);
    // the Service Type SOP lookup for the Won project found nothing: only a quiet line, no buttons
    assert.match(await page.textContent('.ai .pcard >> nth=1'), /ยังไม่มีสูตรงานจาก SOP/);
    // SOP rows start unticked; Optional is folded
    assert.strictEqual(await page.locator('.ai .pcard >> nth=0 >> .sop-row [data-act=sop]:checked').count(), 0);
    assert.match(await page.textContent('.ai .pcard >> nth=0 >> .sophead'), /แนะนำ 2 จาก 6 งาน/);
    assert.match(await page.textContent('.ai .pcard >> nth=0 >> .sopsec .soft'), /Draft/);
    assert.ok(await page.isVisible('.ai .pcard >> nth=0 >> .sopsec details summary'));
    // the request carried the Lead flag, the task names already on the card and (for the real project) its Service Type
    assert.strictEqual(sopSeen[0].isLead, true);
    assert.deepStrictEqual(sopSeen[0].meetingTasks, ['ทำ Proposal ส่งลูกค้า']);
    assert.match(sopSeen[0].meetingText, /Pitch Lumi/);
    // tick one → it becomes a real row on the card (production target) and the count goes up; untick removes it again
    const before = await page.locator('.ai .pcard >> nth=0 >> .trow').count();
    await page.check('.ai .pcard >> nth=0 >> [data-k=PIT-05]');
    assert.strictEqual(await page.locator('.ai .pcard >> nth=0 >> .trow').count(), before + 1);
    assert.match(await page.textContent('.ai .pcard >> nth=0 >> .trow >> nth=-1'), /จาก SOP/);
    await page.uncheck('.ai .pcard >> nth=0 >> [data-k=PIT-05]');
    assert.strictEqual(await page.locator('.ai .pcard >> nth=0 >> .trow').count(), before);
    // Lead off → the Service Type SOP is asked for; Lead on again → the Pitching SOP
    await page.uncheck('.ai .pcard >> nth=0 >> [data-act=lead]');
    await page.waitForFunction(() => document.querySelector('.ai .pcard .sopmeta.quiet'));
    assert.strictEqual(sopSeen[sopSeen.length - 1].isLead, false);
    assert.strictEqual(sopSeen[sopSeen.length - 1].serviceTypeId, 'st-1');
    await page.check('.ai .pcard >> nth=0 >> [data-act=lead]');
    await page.waitForSelector('.ai .pcard >> nth=0 >> .sop-row');
    // a new Lead project hides the QT picker and writes Lead stage only on creation
    await page.selectOption('.ai .pcard >> nth=2 >> .newproj select[data-f=owner]', 'PM - ชัย');
    assert.match(await page.textContent('.ai .pcard >> nth=2 >> .newproj'), /ไม่ต้องเลือกใบเสนอราคา/);
    await page.check('.ai .pcard >> nth=0 >> [data-k=PIT-01]');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ai-lead-sop.png'), fullPage: true });
    await page.click('#aiCreate');
    await page.waitForSelector('.ai .done');
    const proj = calls.find(c => c.action === 'create').data.payload.projects;
    assert.strictEqual(proj[2].lead_status, 'Lead - Presented', 'new Lead project keeps the AI stage');
    assert.deepStrictEqual(proj[2].scopeItemIds, []);
    assert.ok(proj[0].sub_tasks.some(t => t.name === 'รวบรวม Brief จากลูกค้า' && t.target === 'taskhub'), 'ticked SOP row is created');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('AI tab: add a new brand from a new Project card (3-step popup, D-079) incl. partial failure retry', async () => {
    const env = setup();
    const { page, errors, ctx } = await newPage(browser, env, IDS.coo);
    const analyze = { ok: true, meetingDate: '2026-12-05', boot: MA_BOOT, savedFolderUrl: '', projects: [
      { project_name: 'Pitch เครื่องดื่ม (ตัวอย่าง)', project_id: '', match_status: 'new', brand: '', owner: 'PM - ชัย', sub_tasks: [{ name: 'ทำ Proposal', work_type: 'Content', owner_hint: '', due_date: '' }] }] };
    let attempt = 0;
    const calls = await fakeMeeting(ctx, { analyze, createBrand: input => {
      attempt++;
      if (attempt === 1) return { ok: false, brand: { id: 'b-new', name: input.brand.name, code: input.brand.code }, company: { ok: true, id: 'co-new', name: input.company.name }, contacts: [{ ok: false, name: 'คุณสมมติ ใหม่', index: 1, error: 'x' }], errors: ['ผู้ติดต่อ คุณสมมติ ใหม่'], profileStatus: 'Draft' };
      return { ok: true, brand: { id: 'b-new', name: input.brand.name, code: input.brand.code }, company: { ok: true, id: 'co-new', name: 'c' }, contacts: [{ ok: true, id: 'ct-1', index: 0, name: 'k' }, { ok: true, id: 'ct-2', index: 1, name: 'k2' }], errors: [], profileStatus: 'Complete' };
    } });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.click('#capMode [data-mode=ai]');
    await page.fill('#aiText', 'ประชุม Pitch เครื่องดื่ม');
    await page.click('#aiGo');
    await page.waitForSelector('.ai .newproj');
    await page.selectOption('.ai .newproj select[data-f=brand]', '__new_brand__');
    await page.waitForSelector('#bmOverlay .bm-modal');
    // step 1: validation + duplicate against the loaded brands
    await page.click('[data-bm-act=next]');
    assert.match(await page.textContent('#bmOverlay .errbox'), /ชื่อแบรนด์/);
    await page.fill('[data-bm=name]', 'lumi'); await page.fill('[data-bm=code]', 'a');
    await page.click('[data-bm-act=next]');
    assert.match(await page.textContent('#bmOverlay .errbox'), /Client Code|อยู่แล้ว/);
    await page.fill('[data-bm=code]', 'smp');
    await page.click('[data-bm-act=next]');
    assert.match(await page.textContent('#bmOverlay .errbox'), /อยู่แล้ว/, 'duplicate of Lumi, ignoring case');
    await page.fill('[data-bm=name]', 'แบรนด์ ตัวอย่าง A');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'brand-1.png') });
    await page.click('[data-bm-act=next]');
    // step 2: company new, tax id folded
    await page.click('[data-bm-act=cmode][data-m=new]');
    await page.fill('[data-bm=coname]', 'บริษัท ตัวอย่างใหม่ จำกัด');
    assert.strictEqual(await page.locator('[data-bm=tax]').isVisible(), false, 'tax id is folded away');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'brand-2.png') });
    await page.click('[data-bm-act=next]');
    // step 3: two new contacts; the value field follows the channel
    await page.click('[data-bm-act=kmode][data-m=new]');
    await page.fill('[data-bm=kname][data-n="0"]', 'คุณสมมติ หนึ่ง');
    await page.selectOption('[data-bm=kmethod][data-n="0"]', 'Email');
    assert.match(await page.textContent('#bmOverlay .bm-card'), /อีเมล/);
    await page.fill('[data-bm=kvalue][data-n="0"]', 'one@example.test');
    await page.click('[data-bm-act=kadd]');
    await page.fill('[data-bm=kname][data-n="1"]', 'คุณสมมติ ใหม่');
    await page.fill('[data-bm=kvalue][data-n="1"]', '0800000000');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'brand-3.png') });
    await page.click('[data-bm-act=save]');
    await page.waitForFunction(() => /บันทึกไม่ครบ/.test(document.querySelector('#bmOverlay .bm-body').textContent));
    assert.match(await page.textContent('#bmOverlay'), /ไม่สร้างซ้ำ/);
    const first = calls.filter(c => c.action === 'createBrand')[0].data.input;
    assert.deepStrictEqual(first.brand, { name: 'แบรนด์ ตัวอย่าง A', code: 'SMP' });
    assert.strictEqual(first.company.name, 'บริษัท ตัวอย่างใหม่ จำกัด');
    assert.strictEqual(first.contacts.length, 2);
    assert.strictEqual(first.contacts[0].method, 'Email'); assert.strictEqual(first.contacts[1].method, 'Line');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'brand-partial.png') });
    // retry: reuses the brand and company, no new brand created
    await page.click('[data-bm-act=save]');
    await page.waitForSelector('#bmOverlay', { state: 'detached' });
    const retry = calls.filter(c => c.action === 'createBrand')[1].data.input;
    assert.strictEqual(retry.brandId, 'b-new'); assert.strictEqual(retry.company.id, 'co-new');
    assert.strictEqual(await page.inputValue('.ai .newproj select[data-f=brand]'), 'แบรนด์ ตัวอย่าง A');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('AI tab: only PM / COO / CEO see "add a new brand"', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    const boot = Object.assign({}, MA_BOOT);
    await fakeMeeting(ctx, { analyze: { ok: true, meetingDate: '2026-12-05', boot, savedFolderUrl: '', projects: [{ project_name: 'x', project_id: '', match_status: 'new', brand: '', owner: '', sub_tasks: [{ name: 't', work_type: 'General', owner_hint: '', due_date: '' }] }] } });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn'); await page.click('#capMode [data-mode=ai]');
    await page.fill('#aiText', 'x'); await page.click('#aiGo');
    await page.waitForSelector('.ai .newproj');
    assert.strictEqual(await page.locator('.ai .newproj select[data-f=brand] option[value=__new_brand__]').count(), 1, 'COO sees it');
    await ctx.close();
  });

  await test('AI tab: Ctrl+V of a screenshot attaches it (named, not duplicated); plain text still pastes into the box', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await fakeMeeting(ctx, { delayMs: 50 });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.click('#capMode [data-mode=ai]');
    const fire = (withFile) => page.evaluate((withFile) => {
      const dt = new DataTransfer();
      if (withFile) dt.items.add(new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], 'image.png', { type: 'image/png' }));
      else dt.setData('text/plain', 'ข้อความ');
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      document.querySelector('#aiText').dispatchEvent(ev);
      return ev.defaultPrevented;
    }, withFile);
    assert.strictEqual(await fire(false), false, 'text paste is left alone');
    assert.strictEqual(await fire(true), true, 'image paste is taken');
    await fire(true);
    await page.waitForSelector('.files');
    const names = await page.$$eval('.files', els => els.map(e => e.textContent).join('|'));
    assert.match(names, /รูปที่วาง 1\.png/); assert.match(names, /รูปที่วาง 2\.png/);
    await ctx.close();
  });

  await test('AI tab: text → review (card per Project) → create; button says what is missing; login sent on every call', async () => {
    const env = setup();
    const { page, errors, ctx } = await newPage(browser, env, IDS.coo);
    const calls = await fakeMeeting(ctx, { delayMs: 300 });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    assert.ok(await page.isVisible('#capMode'), 'mode switch shown to COO');
    await page.click('#capMode [data-mode=ai]');
    assert.ok(await page.isHidden('#captureForm'));
    await page.fill('#aiText', 'คุณเมย์ (Lumi) ขอโพสต์ปีใหม่ 3 ชิ้น ส่ง 20 ธ.ค.\n- ส่งใบเสนอราคา Q1 ภายในศุกร์นี้');
    await page.fill('#aiTitle', 'Lumi รายเดือน ธ.ค.');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ai-1-input.png') });
    await page.click('#aiGo');
    await page.waitForSelector('.ai .reading');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ai-2-reading.png') });
    await page.waitForSelector('.ai .pcard');
    assert.strictEqual(await page.locator('.ai .pcard').count(), 3);
    assert.strictEqual(await page.textContent('#aiCreate'), 'เลือก Project ก่อน');
    const firstOpts = await page.$$eval('.ai .pcard >> nth=1 >> .psel option', o => o.slice(0, 3).map(x => x.value));
    assert.deepStrictEqual(firstOpts, ['', '__new', '__none'], 'new / no project are at the top of the list');
    assert.ok(await page.isDisabled('#aiCreate'));
    // the AI-less card is "ไม่ผูก Project"; the uncertain one becomes a new project
    await page.selectOption('.ai .pcard >> nth=1 >> .psel', '__new');
    await page.waitForSelector('.ai .newproj .pick');
    assert.strictEqual(await page.textContent('#aiCreate'), 'ใส่ชื่อ / แบรนด์ / PM ของ Project ใหม่');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ai-3-review-missing.png'), fullPage: true });
    await page.selectOption('.ai .newproj select[data-f=owner]', 'PM - ชัย');
    await page.check('.ai .newproj .pick input');
    assert.strictEqual(await page.textContent('#aiCreate'), 'สร้างงาน 4 รายการ');
    // switch one row: follow-up → production on the no-project card is refused by the button
    await page.click('.ai .pcard >> nth=2 >> .seg .pd');
    assert.strictEqual(await page.textContent('#aiCreate'), 'งานผลิตต้องเลือก Project');
    await page.click('.ai .pcard >> nth=2 >> .seg .fu');
    // ให้ลูกค้าเห็น: on follow-up rows only, needs a brand on the card
    assert.strictEqual(await page.locator('.ai .pcard >> nth=0 >> [data-act=cv]').count(), 1, 'one follow-up row on the Lumi card');
    assert.ok(await page.isDisabled('.ai .pcard >> nth=2 >> [data-act=cv]'), 'no brand → cannot tick');
    await page.check('.ai .pcard >> nth=0 >> [data-act=cv]');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ai-3-review-ready.png'), fullPage: true });
    await page.click('#aiCreate');
    await page.waitForSelector('.ai .done');
    const create = calls.find(c => c.action === 'create').data.payload;
    assert.strictEqual(create.meeting.title, 'Lumi รายเดือน ธ.ค.');
    assert.strictEqual(create.projects.length, 3);
    assert.deepStrictEqual(create.projects[1].scopeItemIds, ['s1']);
    assert.strictEqual(create.projects[1].owner, 'PM - ชัย');
    assert.strictEqual(create.projects[2].no_project, true);
    assert.strictEqual(create.projects[0].sub_tasks[1].target, 'taskhub');
    assert.strictEqual(create.projects[0].sub_tasks[0].target, 'production');
    assert.strictEqual(create.projects[0].sub_tasks[1].client_visible, true);
    assert.strictEqual(create.projects[2].sub_tasks[0].client_visible, false);
    assert.ok(calls.every(c => c.session && c.session.length > 30), 'every call carries the Task Hub login');
    assert.match(await page.textContent('.ai .done h3'), /สร้างแล้ว 4 รายการ/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ai-4-done.png') });
    await page.click('.ai [data-act=close]');
    assert.ok(await page.isHidden('#captureModal'));
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('AI tab: owner per card and per row (guess from the note, manual pick), sent in batches of 15', async () => {
    const env = setup();
    const { page, errors, ctx } = await newPage(browser, env, IDS.coo);
    const many = Array.from({ length: 14 }, (_, i) => ({ name: 'ตามงานย่อย ' + (i + 1), work_type: 'General', owner_hint: '', due_date: '' }));
    const analyze = { ok: true, meetingDate: '2026-12-05', boot: MA_BOOT, projects: [
      { project_name: 'ยังไม่ระบุ Project', project_id: '', match_status: 'none', brand: 'Lumi', owner: '', sub_tasks: [
        { name: 'ส่ง Brief คลิปรีวิว', work_type: 'General', owner_hint: 'พี่อ้อ', due_date: '' },
        { name: 'ขอราคาโฆษณา', work_type: 'General', owner_hint: "P'Ploy", due_date: '' },
        { name: 'อนุมัติงบ ม.ค.', work_type: 'General', owner_hint: '', due_date: '' }].concat(many) },
      { project_name: 'AIS - Q4 Campaign', project_id: 'p-ais', match_status: 'exact', brand: 'AIS', owner: 'PM - ยู้', sub_tasks: [
        { name: 'ตามไฟล์โลโก้', work_type: 'General', owner_hint: '', due_date: '' },
        { name: 'ภาพ KV', work_type: 'Graphic / Artwork', owner_hint: '', due_date: '' }] }] };
    const calls = await fakeMeeting(ctx, { analyze });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.click('#capMode [data-mode=ai]');
    await page.fill('#aiText', 'โน้ตประชุม');
    await page.click('#aiGo');
    await page.waitForSelector('.ai .pcard');
    const c0 = '.ai .pcard >> nth=0', c1 = '.ai .pcard >> nth=1';
    const val = sel => page.$eval(sel, e => e.options[e.selectedIndex].textContent);
    assert.strictEqual(await val(c0 + ' >> [data-act=cardowner]'), 'COO', 'no Project -> the presser');
    assert.strictEqual(await val(c1 + ' >> [data-act=cardowner]'), 'ยู้', 'Project -> its PM');
    const rows0 = c0 + ' >> [data-act=rowowner]';
    assert.strictEqual(await val(rows0 + ' >> nth=0'), 'อ้อ', 'guessed from “พี่อ้อ”');
    assert.match(await page.textContent(c0 + ' >> .trow >> nth=0'), /AI เดาจาก/);
    assert.strictEqual(await val(rows0 + ' >> nth=1'), 'COO', 'unknown name -> card owner');
    assert.match(await page.textContent(c0 + ' >> .trow >> nth=1'), /ไม่พบในทีม/);
    assert.strictEqual(await page.locator(c1 + ' >> [data-act=rowowner]').count(), 1, 'production row has no owner picker');
    assert.match(await page.textContent(c1 + ' >> .trow >> nth=1'), /Capacity Board/);
    // pick one row by hand, then change the whole card: the manual row and the guess stay
    await page.selectOption(rows0 + ' >> nth=2', IDS.coo);
    await page.selectOption(rows0 + ' >> nth=2', IDS.ceo);
    await page.selectOption(c0 + ' >> [data-act=cardowner]', IDS.pm);
    assert.strictEqual(await val(rows0 + ' >> nth=0'), 'อ้อ');
    assert.strictEqual(await val(rows0 + ' >> nth=1'), 'ยู้');
    assert.strictEqual(await val(rows0 + ' >> nth=2'), 'CEO');
    assert.match(await page.textContent('#aiSum'), /ผู้รับผิดชอบ: อ้อ 1 · ยู้ 16 · CEO 1 — คนอื่นจะได้แจ้งเตือนงานใหม่/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'owner-review.png'), fullPage: true });
    await page.click('#aiCreate');
    await page.waitForSelector('.ai .done');
    const creates = calls.filter(c => c.action === 'create').map(c => c.data.payload.projects);
    assert.strictEqual(creates.length, 2, '19 rows -> 2 rounds');
    creates.forEach(ps => assert.ok(ps.reduce((a, p) => a + p.sub_tasks.length, 0) <= 15));
    const subs = [].concat(...creates.map(ps => [].concat(...ps.map(p => p.sub_tasks))));
    const by = n => subs.find(x => x.name === n);
    assert.strictEqual(by('ส่ง Brief คลิปรีวิว').owner_id, IDS.pm2);
    assert.strictEqual(by('ขอราคาโฆษณา').owner_id, IDS.pm);
    assert.strictEqual(by('อนุมัติงบ ม.ค.').owner_id, IDS.ceo);
    assert.strictEqual(by('ตามไฟล์โลโก้').owner_id, IDS.pm);
    assert.strictEqual(by('ภาพ KV').owner_id, '', 'production: no owner');
    assert.strictEqual(subs.length, 19);
    assert.match(await page.textContent('.ai .res'), /ส่ง Brief คลิปรีวิว → อ้อ/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'owner-done.png') });
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('AI tab: QT quota per card (formula numbers + rows about to be made), over-quota note, change lines; similar follow-up → note in the old task', async () => {
    const env = setup();
    const old = env.as(IDS.coo)('createTask', { subject: 'ส่งใบเสนอราคา Q1 ให้ลูกค้า Lumi', ownerId: IDS.coo }).data.task;
    const pad = n => String(n).padStart(2, '0'), d = new Date();
    const ym = d.getFullYear() + '-' + pad(d.getMonth() + 1), nx = new Date(d.getFullYear(), d.getMonth() + 1, 3);
    const nym = nx.getFullYear() + '-' + pad(nx.getMonth() + 1);
    const TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const lines = [
      { id: 'L1', item: 'LUM | Dec | Feed post', itemType: 'Retainer', qtNo: 'QT2026120007', lineNo: '1', monthTarget: 10, monthPlanned: 8, totalTarget: null, totalUsed: null, projectCount: 1 },
      { id: 'L2', item: 'LUM | Dec | Story', itemType: 'Retainer', qtNo: 'QT2026120007', lineNo: '2', monthTarget: 4, monthPlanned: 3, totalTarget: null, totalUsed: null, projectCount: 1 }];
    const analyze = { ok: true, meetingDate: ym + '-05', boot: MA_BOOT, projects: [
      { project_name: 'Lumi — Dec Campaign', project_id: 'p-lumi', match_status: 'exact', brand: 'Lumi', owner: 'PM - ชัย', sub_tasks: [
        { name: 'โพสต์ปีใหม่ (Feed)', work_type: 'Content', due_date: ym + '-20' },
        { name: 'Story ปีใหม่', work_type: 'Content', due_date: ym + '-22' },
        { name: 'โพสต์ต้อนรับปีใหม่', work_type: 'Content', due_date: nym + '-03' },
        { name: 'ภาพ KV แคมเปญ', work_type: 'Graphic / Artwork', due_date: '' },
        { name: 'ส่งใบเสนอราคา Q1 ให้ Lumi', work_type: 'Project Management', owner_hint: 'PM', due_date: ym + '-11' }] }] };
    const { page, errors, ctx } = await newPage(browser, env, IDS.coo);
    const calls = await fakeMeeting(ctx, { analyze, lines });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.click('#capMode [data-mode=ai]');
    await page.fill('#aiText', 'ประชุม Lumi');
    await page.click('#aiGo');
    await page.waitForSelector('.ai .quota .ql');
    await page.waitForSelector('.ai .note.dup');
    const q = await page.textContent('.ai .quota');
    assert.match(q, /QT2026120007/);
    assert.match(q, /L1 · Feed post.*เป้า 10 · วางแผนแล้ว 8 · เหลือ 2 → 0 หลังสร้าง/);
    assert.match(q, /L2 · Story.*เหลือ 1 → เกิน 1/);
    assert.match(q, /ผูก 2 บรรทัด/);
    const tags = await page.$$eval('.ai .trow .mtag', x => x.map(e => e.textContent));
    assert.deepStrictEqual(tags, ['นับโควตาเดือนนี้', 'นับโควตาเดือนนี้', 'นับโควตาเดือน ' + TH[nx.getMonth()], 'ยังไม่นับโควตา — ใส่วันส่ง']);
    assert.match(await page.textContent('.ai .note.oos'), /L2 · Story เกินโควตาเดือนนี้ 1 ชิ้น/);
    assert.match(await page.textContent('#aiSumline'), /อาจซ้ำ 1.*เกินโควตา 1/);
    assert.match(await page.textContent('.ai .note.dup'), new RegExp(old.taskId));
    assert.strictEqual(await page.textContent('#aiCreate'), 'สร้างงาน 4 รายการ + โน้ต 1');
    assert.ok(!(await page.isDisabled('#aiCreate')), 'create button enabled');
    assert.match(await page.textContent('.ai .trow >> nth=1'), /เกินโควตา/, 'over note under the Story row');
    if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, 'ai-5-quota-dup.png'), fullPage: true }); }
    // a date into this month moves the KV row into this month's count
    await page.fill('.ai .trow >> nth=3 >> input[type=date]', ym + '-25');
    await page.dispatchEvent('.ai .trow >> nth=3 >> input[type=date]', 'change');
    assert.match(await page.textContent('.ai .quota'), /L1 · Feed post.*เหลือ 2 → เกิน 1/);
    // change the QT lines of this Project: drop L2
    await page.click('.ai .quota [data-act=qtedit]');
    await page.waitForSelector('.ai .qtpick .pick');
    await page.uncheck('.ai .qtpick input[data-id=L2]');
    await page.waitForFunction(() => !/L2/.test(document.querySelector('.ai .quota').textContent));
    // the row asked to be skipped/kept works both ways
    await page.click('.ai [data-act=dupmode][data-m=skip]');
    assert.strictEqual(await page.textContent('#aiCreate'), 'สร้างงาน 4 รายการ');
    await page.click('.ai [data-act=dupmode][data-m=note]');
    await page.click('#aiCreate');
    await page.waitForSelector('.ai .done');
    const create = calls.find(c => c.action === 'create').data.payload.projects[0];
    assert.strictEqual(create.scope_changed, true);
    assert.deepStrictEqual(create.scopeItemIds, ['L1']);
    assert.strictEqual(create.sub_tasks.length, 4, 'the follow-up became a note, not a task');
    assert.match(await page.textContent('.ai .done h3'), /สร้างแล้ว 4 รายการ · เพิ่มโน้ต 1/);
    const notes = JSON.stringify(Object.values(env.notion.pages).find(p => p.properties && JSON.stringify(p.properties).includes('ส่งใบเสนอราคา Q1 ให้ลูกค้า Lumi')).children || []);
    assert.match(notes, /จากประชุม.*ส่งใบเสนอราคา Q1 ให้ Lumi/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ai-6-done-note.png') });
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('AI tab: hidden for someone without the Meeting Agent tick; พิมพ์เอง still works', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    await ctx.addInitScript(() => { const m = JSON.parse(localStorage.getItem('th_me') || 'null'); if (m) { m.tools = ['taskhub']; localStorage.setItem('th_me', JSON.stringify(m)); } });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    assert.ok(await page.isHidden('#capMode'));
    assert.ok(await page.isVisible('#captureForm'));
    await ctx.close();
  });

  await test('AI tab: move a row to a new Project, follow-up linked to the brand only, create part now and keep the rest', async () => {
    const env = setup();
    const { page, errors, ctx } = await newPage(browser, env, IDS.coo);
    const analyze = { ok: true, meetingDate: '2026-12-05', boot: MA_BOOT, projects: [
      { project_name: 'Lumi — Dec Campaign', project_id: 'p-lumi', match_status: 'exact', brand: 'Lumi', owner: 'PM - ชัย', sub_tasks: [
        { name: 'โพสต์ปีใหม่ ×3 (Feed)', work_type: 'Content', owner_hint: '', due_date: '2026-12-20' },
        { name: 'วิดีโอทีเซอร์ Event ม.ค.', work_type: 'Video', owner_hint: '', due_date: '2027-01-10' },
        { name: 'ตามบิลค้างเดือน ต.ค.', work_type: 'General', owner_hint: 'บัญชี', due_date: '' }] },
      { project_name: 'AIS - Q4 Campaign', project_id: 'p-ais', match_status: 'exact', brand: 'AIS', owner: 'PM - ยู้', sub_tasks: [
        { name: 'แบนเนอร์ 12.12', work_type: 'Graphic / Artwork', owner_hint: '', due_date: '2026-12-10' }] }] };
    const calls = await fakeMeeting(ctx, { analyze });
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.fill('#aiText', 'ประชุม Lumi + AIS');
    await page.click('#aiGo');
    await page.waitForSelector('.ai .pcard');
    // B: move the Event row out of the Lumi card into a new Project card
    await page.selectOption('.ai .pcard >> nth=0 >> .trow >> nth=1 >> select.mv', 'new');
    assert.strictEqual(await page.locator('.ai .pcard').count(), 3);
    assert.strictEqual(await page.locator('.ai .pcard >> nth=0 >> .trow').count(), 2);
    assert.strictEqual(await page.inputValue('.ai .pcard >> nth=1 >> .tname'), 'วิดีโอทีเซอร์ Event ม.ค.');
    assert.strictEqual(await page.inputValue('.ai .pcard >> nth=1 >> select[data-f=brand]'), 'Lumi', 'new card keeps the brand');
    assert.strictEqual(await page.inputValue('.ai .pcard >> nth=1 >> .psel'), '__new');
    // C: the bill follow-up keeps the brand but not the Project
    await page.uncheck('.ai .pcard >> nth=0 >> [data-act=link]');
    assert.match(await page.textContent('.ai .pcard >> nth=0 >> .lnk'), /ผูกแค่แบรนด์ Lumi/);
    // A: leave the Event card for later
    await page.uncheck('.ai .pcard >> nth=1 >> .trow input[data-act=check]');
    assert.strictEqual(await page.textContent('#aiCreate'), 'สร้างงาน 3 รายการ');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'abc-1-review.png'), fullPage: true });
    await page.click('#aiCreate');
    await page.waitForFunction(() => /ยังไม่สร้าง 1/.test(document.getElementById('aiSumline').textContent));
    assert.strictEqual(await page.locator('.ai .done').count(), 0, 'stays on the review page');
    const projects = calls.find(c => c.action === 'create').data.payload.projects;
    const brandOnly = projects.find(x => x.no_project);
    assert.strictEqual(brandOnly.brand, 'Lumi');
    assert.deepStrictEqual(brandOnly.sub_tasks.map(t => t.name), ['ตามบิลค้างเดือน ต.ค.']);
    assert.deepStrictEqual(projects.find(x => x.project_id === 'p-lumi').sub_tasks.map(t => t.name), ['โพสต์ปีใหม่ ×3 (Feed)']);
    assert.ok(!projects.some(x => x.sub_tasks.some(t => /Event/.test(t.name))), 'the Event row was not sent');
    assert.strictEqual(await page.locator('.ai .tag.t-ok', { hasText: 'สร้างใน Capacity Board แล้ว' }).count(), 2);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'abc-2-after-part.png'), fullPage: true });
    // closing now asks first; deleting a card that still has work asks first
    let asked = 0, closeMsg = '';
    await page.waitForSelector('.autosave.ok');            // draft saved → the calm wording
    page.once('dialog', d => { asked++; closeMsg = d.message(); d.dismiss(); });
    await page.click('#capClose');
    assert.ok(/บันทึกเป็นร่างไว้แล้ว/.test(closeMsg) && !/หายไป/.test(closeMsg), 'saved draft → says it is kept: ' + closeMsg);
    assert.ok(await page.isVisible('#captureModal'), 'kept open after ยกเลิก');
    page.once('dialog', d => { asked++; d.dismiss(); });
    await page.click('.ai .pcard >> nth=1 >> [data-act=delproj]');
    assert.strictEqual(await page.locator('.ai .pcard').count(), 3, 'card kept after ยกเลิก');
    assert.strictEqual(asked, 2);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('D-048: + New Task opens ให้ AI อ่าน first, then remembers the last tab (also after reload); Content Planner link still opens พิมพ์เอง', async () => {
    const env = setup(); addBrands(env);
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    assert.ok(await page.isVisible('#aiPane'), 'first open = ให้ AI อ่าน');
    assert.ok(await page.isHidden('#captureForm'));
    assert.ok(await page.isVisible('#capMode [data-mode=ai].on'));
    if (SHOTS) await page.locator('#captureModal .modal, #captureModal > *').first().screenshot({ path: path.join(SHOTS, 'd048-1-default-ai.png') });
    await page.click('#capMode [data-mode=form]');
    await page.click('#capClose');
    await page.click('#newTaskBtn');
    assert.ok(await page.isVisible('#captureForm'), 'reopen = last tab (พิมพ์เอง)');
    await page.reload();
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    assert.ok(await page.isVisible('#captureForm'), 'remembered after reload');
    await page.click('#capMode [data-mode=ai]');
    await page.click('#capClose');
    await page.goto(maUrl + '&new=1&brand=ais');
    await page.waitForSelector('#captureModal:not([hidden])');
    assert.ok(await page.isVisible('#captureForm'), 'deep link with a brand fills the typed form');
    await page.click('#capClose');
    await page.click('#newTaskBtn');
    assert.ok(await page.isVisible('#aiPane'), 'deep link does not change the remembered tab');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('AI tab on a phone: review usable, no sideways scroll', async () => {
    const env = setup();
    const { page, ctx } = await newPage(browser, env, IDS.coo, { device: 'iPhone 13' });
    await fakeMeeting(ctx);
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.click('#capMode [data-mode=ai]');
    await page.fill('#aiText', 'ประชุม Lumi');
    await page.click('#aiGo');
    await page.waitForSelector('.ai .pcard');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, 'horizontal overflow ' + overflow);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ai-mobile-review.png') });
    await ctx.close();
  });

  await test('AI tab drafts (D-067): autosave after AI reads → close → banner → open → created rows locked, none sent twice → done clears it', async () => {
    const env = setup();
    const { page, errors, ctx } = await newPage(browser, env, IDS.coo);
    const calls = await fakeMeeting(ctx);
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    assert.strictEqual(await page.locator('.ai .dbanner').count(), 0, 'no banner when there is no draft');
    await page.fill('#aiText', 'ประชุม Lumi'); await page.fill('#aiTitle', 'Kickoff Lumi (ทดสอบ)');
    await page.click('#aiGo');
    await page.waitForSelector('.ai .pcard');
    await page.waitForSelector('.ai .autosave.ok');
    assert.strictEqual((await page.textContent('#aiAutoLine')).includes('บันทึกร่างอัตโนมัติ'), true);
    // an edit is saved by itself (debounced)
    await page.fill('.ai .pcard >> nth=0 >> .tname >> nth=0', 'โพสต์ปีใหม่ ×4 (แก้ในร่าง)');
    await page.waitForFunction(() => /กำลังบันทึกร่าง/.test(document.getElementById('aiAutoLine').textContent), null, { timeout: 4000 }).catch(() => {});
    await page.waitForSelector('.ai .autosave.ok');
    // create only the first card, then leave the page
    await page.selectOption('.ai .pcard >> nth=1 >> .psel', '__none');
    await page.uncheck('.ai .pcard >> nth=1 >> .trow input[data-act=check]');
    await page.uncheck('.ai .pcard >> nth=2 >> .trow input[data-act=check]');
    await page.click('#aiCreate');
    await page.waitForFunction(() => /ยังไม่สร้าง 2/.test(document.getElementById('aiSumline').textContent));
    await page.waitForSelector('.ai .autosave.ok');
    const first = calls.filter(c => c.action === 'create');
    assert.strictEqual(first.length, 1);
    await page.waitForTimeout(300);
    // a fresh page (closed tab / another device): the banner is there, the list shows progress
    const page2 = await ctx.newPage();
    await page2.clock.setFixedTime(new Date('2026-12-03T10:00:00+07:00')); // same days as the test backend, so the draft never expires with the real date
    await page2.goto(maUrl);
    await page2.waitForSelector('.card');
    await page2.click('#newTaskBtn');
    await page2.waitForSelector('.ai .dbanner');
    assert.match(await page2.textContent('.ai .dbanner'), /ร่างที่ยังไม่ยืนยัน 1 รายการ/);
    if (SHOTS) await page2.screenshot({ path: path.join(SHOTS, 'draft-1-banner.png') });
    await page2.click('[data-act=opendrafts]');
    await page2.waitForSelector('.ai .dcard');
    assert.match(await page2.textContent('.ai .dcard'), /Kickoff Lumi \(ทดสอบ\)/);
    assert.match(await page2.textContent('.ai .dcard'), /ยืนยันแล้ว 2\/4/);
    if (SHOTS) await page2.screenshot({ path: path.join(SHOTS, 'draft-2-list.png') });
    await page2.click('[data-act=draftopen]');
    await page2.waitForSelector('.ai .pcard');
    assert.strictEqual(await page2.locator('.ai .trow.okrow').count(), 2, 'rows created before are locked green');
    assert.ok(await page2.isDisabled('.ai .trow.okrow >> nth=0 >> .tname'), 'locked row cannot be edited');
    assert.strictEqual(await page2.inputValue('.ai .pcard >> nth=0 >> .tname >> nth=0'), 'โพสต์ปีใหม่ ×4 (แก้ในร่าง)', 'the edit survived');
    assert.strictEqual(await page2.textContent('#aiCreate'), 'เลือกงานอย่างน้อย 1 รายการ', 'rows left unticked stay unticked');
    if (SHOTS) await page2.screenshot({ path: path.join(SHOTS, 'draft-3-reopened.png'), fullPage: true });
    // finish: the rest is created, nothing already created is sent again
    await page2.selectOption('.ai .pcard >> nth=1 >> .psel', 'p-lumi');
    await page2.check('.ai .pcard >> nth=1 >> .trow input[data-act=check]');
    await page2.check('.ai .pcard >> nth=2 >> .trow input[data-act=check]');
    await page2.click('#aiCreate');
    await page2.waitForSelector('.ai .done');
    const second = calls.filter(c => c.action === 'create')[1].data.payload.projects;
    const sentNames = second.reduce((a, pr) => a.concat(pr.sub_tasks.map(t => t.name)), []);
    assert.ok(!sentNames.includes('โพสต์ปีใหม่ ×4 (แก้ในร่าง)') && !sentNames.includes('ส่งใบเสนอราคา Q1 ให้ Lumi'), 'created rows are not sent again: ' + sentNames);
    await page2.click('[data-act=again]');
    await page2.waitForTimeout(400);
    assert.strictEqual(await page2.locator('.ai .dbanner').count(), 0, 'finished → the draft is gone');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });
  await test('AI tab drafts: discard asks first; failed save shows a retry; another person sees no draft', async () => {
    const env = setup();
    const { page, ctx, state } = await newPage(browser, env, IDS.coo);
    await fakeMeeting(ctx);
    await page.goto(maUrl);
    await page.waitForSelector('.card');
    await page.click('#newTaskBtn');
    await page.fill('#aiText', 'ประชุม Lumi'); await page.click('#aiGo');
    await page.waitForSelector('.ai .autosave.ok');
    // the network drops while editing → a clear warning with a retry button; the page keeps the edit
    state.apiDown = true;
    await page.fill('.ai .pcard >> nth=0 >> .tname >> nth=0', 'แก้ตอนเน็ตหลุด');
    await page.waitForSelector('#aiAutoLine .errbox', { timeout: 6000 });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'draft-4-save-error.png') });
    state.apiDown = false;
    await page.click('[data-act=retrysave]');
    await page.waitForSelector('.ai .autosave.ok');
    // another person cannot see it
    const pm = await newPage(browser, env, IDS.pm);
    await fakeMeeting(pm.ctx);
    await pm.page.goto(maUrl); await pm.page.waitForSelector('.card');
    assert.strictEqual(await pm.page.locator('.ai .dbanner').count(), 0);
    assert.strictEqual(env.call('listDrafts', {}, { session: env.session(IDS.pm) }).data.drafts.length, 0);
    await pm.ctx.close();
    // discard: asks first, "ยกเลิก" keeps it, "ทิ้งร่าง" deletes it
    await page.click('[data-act=back]');
    await page.waitForSelector('.ai .dbanner');
    await page.click('[data-act=opendrafts]');
    await page.click('[data-act=draftdel]');
    await page.waitForSelector('.ai .confirmbox');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'draft-5-confirm.png') });
    await page.click('[data-act=draftno]');
    assert.strictEqual(await page.locator('.ai .dcard').count(), 1);
    await page.click('[data-act=draftdel]'); await page.click('[data-act=draftyes]');
    await page.waitForSelector('.ai .empty');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'draft-6-empty.png') });
    await ctx.close();
  });

  console.log('QW-3 / QW-4 fewer requests after a save');
  await test('QW-3 a save shows the answer in the task window without getTask; tabs come with getBoard; a note re-reads once', async () => {
    const env = setup(); const coo = env.as(IDS.coo);
    const t = coo('createTask', { subject: 'ส่งใบเสนอราคา', ownerId: IDS.coo, nextAction: 'โทรหาลูกค้า', dueDate: '2026-12-20' }).data.task;
    coo('createTask', { subject: 'รอรับทราบ', ownerId: IDS.coo, nextAction: 'x' });
    const { page, ctx, errors } = await newPage(browser, env, IDS.coo);
    const calls = [];
    page.on('request', r => { if (!/fake-api/.test(r.url())) return; let b = null; try { b = JSON.parse(r.postData() || 'null'); } catch (e) { b = null; } if (b && b.action) calls.push(b); });
    try {
      await page.goto(url + '&task=' + t.taskId);
      await page.waitForSelector('.drawer-body .nx-focus');
      await page.waitForTimeout(400);
      assert.strictEqual(calls.filter(c => c.action === 'listTasks' && c.data.pageSize === 1).length, 0, 'tab badges must come with getBoard');
      calls.length = 0;
      // plain field save: no getTask, pageId sent, drawer shows the new value
      await page.click('.nx-edit');
      await page.fill('.nx-focus input', 'ส่งอีเมลใบเสนอราคา');
      await page.click('.nx-focus .btn-primary');
      await page.waitForFunction(() => /ส่งอีเมลใบเสนอราคา/.test((document.querySelector('.nx-text') || {}).textContent || ''));
      await page.waitForTimeout(400);
      const up = calls.filter(c => c.action === 'updateTask')[0];
      assert.ok(up && up.data.pageId === t.pageId, 'save sends the pageId');
      assert.deepStrictEqual(calls.map(c => c.action).filter(a => a !== 'updateTask' && a !== 'getVersion').sort(), ['getBoard', 'listTasks'], 'after save: ' + calls.map(c => c.action));
      // the drawer still works on the new version: a second save is not a conflict
      await page.click('.nx-edit');
      await page.fill('.nx-focus input', 'นัดคุยวันศุกร์');
      await page.click('.nx-focus .btn-primary');
      await page.waitForFunction(() => /นัดคุยวันศุกร์/.test((document.querySelector('.nx-text') || {}).textContent || ''));
      assert.strictEqual(coo('getTask', { taskId: t.taskId }).data.task.nextAction, 'นัดคุยวันศุกร์');
      // a progress note: the task is read once more, to show the note line
      calls.length = 0;
      await page.click('.sbtn-prog');
      await page.fill('.spanel textarea', 'คุยกับลูกค้าแล้ว รอเลือกแพ็กเกจ');
      await page.click('button:has-text("บันทึกความคืบหน้า")');
      await page.waitForFunction(() => /รอเลือกแพ็กเกจ/.test(document.getElementById('drawerBody').textContent));
      assert.strictEqual(calls.filter(c => c.action === 'getTask').length, 1, 'note → one getTask');
      assert.deepStrictEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  console.log('QW-5 brand / project / member lists kept in the browser');
  await test('QW-5 opening Task Hub again within 10 min skips the lookup requests; sign-out clears them', async () => {
    const env = setup();
    addBrands(env);
    const { page, ctx } = await newPage(browser, env, IDS.coo);
    const asked = [];
    page.on('request', r => { if (!/fake-api/.test(r.url())) return; let b = null; try { b = JSON.parse(r.postData() || 'null'); } catch (e) { b = null; } if (b && b.action === 'lookup') asked.push(b.data.type); });
    try {
      await page.goto(url);
      await page.waitForFunction(() => document.querySelectorAll('#fOwner option').length > 1 && document.querySelectorAll('#fBrand option').length > 2);
      const first = asked.slice().sort();
      assert.ok(first.indexOf('brands') !== -1 && first.indexOf('members') !== -1, 'first open asks: ' + first);
      asked.length = 0;
      await page.reload();
      await page.waitForFunction(() => document.querySelectorAll('#fOwner option').length > 1 && document.querySelectorAll('#fBrand option').length > 2);
      await page.waitForTimeout(300);
      assert.deepStrictEqual(asked, [], 'reopen within 10 min asked again: ' + asked);
      // the kept lists still fill the form and filters
      assert.ok(await page.locator('#fBrand option', { hasText: 'AIS' }).count() === 1);
      // a link that names a brand asks the server (the brand may be new)
      await page.goto(url + '&new=1&brand=AIS');
      await page.waitForFunction(() => document.querySelectorAll('#fBrand option').length > 2);
      assert.ok(asked.indexOf('brands') !== -1, 'brand link must ask: ' + asked);
      // sign-out clears the kept lists
      await page.goto(url);
      await page.waitForSelector('#logoutBtn');
      await page.click('#logoutBtn');
      await page.waitForSelector('#loginView:not([hidden])');
      const left = await page.evaluate(() => Object.keys(localStorage).filter(k => /^th_lk_/.test(k)));
      assert.deepStrictEqual(left, []);
    } finally {
      await ctx.close();
    }
  });

  await browser.close();
  srv.close();
  done();
})();
