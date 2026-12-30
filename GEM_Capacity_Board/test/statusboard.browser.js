// Browser test for the bulk-result feedback on PMTaskStatusBoard.html (fake data, stubbed Apps Script).
// Run: NODE_PATH=$(npm root -g) node GEM_Capacity_Board/test/statusboard.browser.js   (SHOTS_DIR=dir to keep screenshots)
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const FILE = 'file://' + path.join(__dirname, '..', 'PMTaskStatusBoard.html');
const SHOTS = process.env.SHOTS_DIR;

const initScript = () => {
  const mk = n => Array.from({ length: n }, (_, i) => ({ id: 'id' + i, name: 'งานทดสอบ ' + i, brand: 'แบรนด์ตัวอย่าง', jobNumber: 'T-' + i,
    owner: 'PM1', priority: 'Medium', status: 'In progress', dueDate: null, workBy: '' }));
  window.__tasks = mk(6);
  window.__calls = []; window.__lcalls = [];
  window.__lstat = ['Lead - Initial Brief', 'Lead - Planning', 'Lead - Awaiting Presentaion', 'Lead - Presented', 'Lead - Pending Decision', 'Won', 'Lost'];
  window.__leads = [
    { id: 'l1', name: 'แคมเปญตัวอย่าง A', brand: 'แบรนด์ตัวอย่าง', owner: 'PM - ทดสอบ', leadStatus: 'Lead - Planning' },
    { id: 'l2', name: 'งานอีเวนต์ตัวอย่าง', brand: 'แบรนด์ B', owner: 'PM - ทดสอบ', leadStatus: 'Lead - Pending Decision' },
    { id: 'l3', name: 'เว็บไซต์ตัวอย่าง', brand: '', owner: '', leadStatus: 'Won', hasProject: false },
    { id: 'l4', name: 'งานที่ชนะ มี Project', brand: 'แบรนด์ C', owner: 'PM - ทดสอบ', leadStatus: 'Won', hasProject: true, needsQuote: true }];
  document.addEventListener('DOMContentLoaded', () => document.body.classList.add('cb-can-edit'));
  window.cbStart = f => f();
  window.cbRun = () => {
    let ok, bad;
    const r = {
      withSuccessHandler(f) { ok = f; return r; },
      withFailureHandler(f) { bad = f; return r; },
      getTasksForStatusBoard() { setTimeout(() => (window.__refetchFails ? bad(new Error('x')) : ok({ ok: true, tasks: window.__tasks.slice() })), window.__slowCheck && window.__calls.length ? 1200 : 150); },
      getLeadProjects() { setTimeout(() => ok({ ok: true, statuses: window.__lstat, leads: window.__leads.map(l => Object.assign({}, l)) }), 400); },
      handleUpdateLeadStatus(b) {
        window.__lcalls.push(['status', b.pageId, b.status]);
        setTimeout(() => { if (window.__leadFail) return bad(new Error('Notion down')); const l = window.__leads.find(x => x.id === b.pageId); l.leadStatus = b.status; if (b.status === 'Lost') window.__leads = window.__leads.filter(x => x !== l); ok({ ok: true }); }, 1200);
      },
      handleCreateProjectFromLead(b) {
        window.__lcalls.push(['create', b.pageId]);
        setTimeout(() => { const l = window.__leads.find(x => x.id === b.pageId); l.leadStatus = 'Won'; l.hasProject = true; l.needsQuote = true; ok({ ok: true, created: true }); }, 1200);
      },
      bulkUpdateStatus(ids, st) {
        window.__calls.push(ids.slice());
        setTimeout(() => {
          const m = window.__mode;
          if (m === 'rules') {
            // PH-10: id0 + id1 are Production Hub jobs not yet approved; id2 fails on Notion
            const rule = ids.filter(id => id === 'id0' || id === 'id1'), net = ids.filter(id => id === 'id2');
            window.__tasks.forEach(t => { if (ids.includes(t.id) && !rule.includes(t.id) && !net.includes(t.id)) t.status = st; });
            window.__tasks = window.__tasks.filter(t => t.status !== 'Done');
            return ok({ ok: false, updated: ids.length - rule.length - net.length, failed: rule.map(id => ({ pageId: id, code: 'NOT_READY', error: 'ยังไม่ผ่านตรวจ — ตอนนี้งานอยู่ขั้น "รอ CD ตรวจ" (Production Hub)' })).concat(net.map(id => ({ pageId: id, code: 'NOTION', error: 'timeout' }))) });
          }
          if (m === 'ok' || m === 'partial') {
            const refused = m === 'partial' && !window.__retried ? ids.slice(0, 2) : [];
            window.__tasks.forEach(t => { if (ids.includes(t.id) && !refused.includes(t.id)) t.status = st; });
            window.__tasks = window.__tasks.filter(t => t.status !== 'Done');
            if (refused.length) window.__retried = true;
            ok({ ok: !refused.length, updated: ids.length - refused.length, failed: refused.map(id => ({ pageId: id, error: 'nope' })) });
          } else {
            // 'broken': the write happened, the reply is an error
            window.__tasks.forEach(t => { if (ids.includes(t.id)) t.status = st; });
            window.__tasks = window.__tasks.filter(t => t.status !== 'Done');
            bad(new Error('You do not have permission to access the requested document.'));
          }
        }, 300);
      },
    };
    return r;
  };
};

async function run(mode, pick, check, shot, extra) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 900, height: 800 }, deviceScaleFactor: 2 });
  await p.addInitScript(initScript);
  await p.addInitScript(m => { window.__mode = m; window.__slowCheck = true; }, mode);
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto(FILE);
  await p.waitForSelector('.row-chk');
  for (let i = 0; i < pick; i++) await p.locator('.row-chk').nth(i).check();
  await p.selectOption('#statusSelect', 'Done');
  if (extra) await extra(p);
  await p.click('#applyBtn');
  await check(p);
  if (SHOTS && shot) await p.screenshot({ path: path.join(SHOTS, shot), fullPage: true });
  assert.deepStrictEqual(errors, [], 'page errors: ' + errors.join('; '));
  await b.close();
}

(async () => {
  // 1) full success: truthful toast with counts, list reloaded
  await run('ok', 6, async p => {
    await p.waitForFunction(() => document.getElementById('toast').classList.contains('is-visible'));
    assert.match(await p.textContent('#toast'), /อัปเดตแล้ว 6 จาก 6 งาน/);
    assert.strictEqual(await p.locator('.task-row').count(), 0);
  }, 'sb-ok.png');

  // 2) partial: banner stays, failed rows ticked + marked, retry only those
  await run('partial', 6, async p => {
    await p.waitForSelector('.result-banner.is-warn');
    assert.match(await p.textContent('#resultBanner'), /สำเร็จ 4 จาก 6 งาน · 2 งานยังไม่เปลี่ยน/);
    assert.strictEqual(await p.locator('.task-row.is-failed').count(), 2);
    assert.strictEqual(await p.locator('.row-chk:checked').count(), 2);
    await p.waitForTimeout(3600); // must outlive the old 3.2s toast
    assert.ok(await p.locator('.result-banner').isVisible());
    await p.screenshot({ path: SHOTS ? path.join(SHOTS, 'sb-partial.png') : '/dev/null', fullPage: true });
    await p.click('#retryBtn');
    await p.waitForFunction(() => document.getElementById('toast').classList.contains('is-visible'));
    assert.deepStrictEqual(await p.evaluate(() => window.__calls[1]), ['id0', 'id1']);
    assert.match(await p.textContent('#toast'), /อัปเดตแล้ว 2 จาก 2 งาน/);
    assert.strictEqual(await p.locator('.result-banner').count(), 0);
  });

  // 2b) PH-10: refused by the Production Hub rules — the reason shows, retry offers only the Notion failure
  await run('rules', 6, async p => {
    await p.waitForSelector('.result-banner.is-warn');
    const t = await p.textContent('#resultBanner');
    assert.match(t, /สำเร็จ 3 จาก 6 งาน · 3 งานยังไม่เปลี่ยน/);
    assert.match(t, /ยังไม่ผ่านตรวจ/);
    assert.match(await p.textContent('#retryBtn'), /ลองใหม่เฉพาะ 1 งาน/);
    await p.screenshot({ path: SHOTS ? path.join(SHOTS, 'sb-rules.png') : '/dev/null', fullPage: true });
    await p.click('#retryBtn');
    await p.waitForFunction(() => window.__calls.length > 1);
    assert.deepStrictEqual(await p.evaluate(() => window.__calls[1]), ['id2']);
  });

  // 3) reply is an error but Notion changed: banner checks, then says all done (no raw error text)
  await run('broken', 6, async p => {
    await p.waitForSelector('.rb-spin');
    assert.strictEqual(await p.locator('#applyBtn').isDisabled(), true);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'sb-checking.png'), fullPage: true });
    await p.waitForSelector('.result-banner.is-ok');
    assert.match(await p.textContent('#resultBanner'), /ตรวจแล้ว: เปลี่ยนครบ 6 จาก 6 งาน/);
    assert.ok(!(await p.innerText('body')).includes('permission'));
  }, 'sb-verified.png');

  // 4) reply is an error and the re-check fails too: honest "unknown" message
  await run('broken', 3, async p => {
    await p.waitForSelector('.result-banner.is-warn');
    assert.match(await p.textContent('#resultBanner'), /ยังไม่ทราบว่างานเปลี่ยนหรือยัง/);
  }, null, p => p.evaluate(() => { window.__refetchFails = false; const orig = window.cbRun; window.cbRun = () => { const r = orig(); const g = r.getTasksForStatusBoard; r.getTasksForStatusBoard = function () { if (window.__calls.length) { window.__refetchFails = true; } return g.call(r); }; return r; }; }));

  // 5) Lead Projects tab: grouped list, warning banner, status change with busy state, Won dialog
  {
    const b = await chromium.launch();
    const p = await b.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
    await p.addInitScript(initScript);
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(FILE);
    await p.waitForSelector('.row-chk');
    await p.click('#tabLeads');
    assert.strictEqual(await p.isVisible('#bulkbar'), false);
    await p.waitForSelector('.lead-row');
    assert.strictEqual(await p.locator('.lead-row').count(), 4);
    assert.match(await p.textContent('#leadNote'), /ชนะแล้ว 2 งาน/);
    assert.strictEqual(await p.textContent('#leadCount'), '4');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'lead-list.png'), fullPage: true });
    // plain stage change: select disabled + "กำลังบันทึก..." while saving, then reloaded truth
    await p.selectOption('[data-lead="l1"]', 'Lead - Presented');
    assert.strictEqual(await p.locator('[data-lead="l1"]').isDisabled(), true);
    assert.match(await p.textContent('.lead-row[data-id="l1"]'), /กำลังบันทึก/);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'lead-saving.png'), fullPage: true });
    await p.waitForFunction(() => document.getElementById('toast').classList.contains('is-visible') && /Presented|Presentation/.test(document.getElementById('toast').textContent));
    await p.waitForFunction(() => !document.querySelector('.lead-row[data-id="l1"] select').disabled);
    assert.deepStrictEqual(await p.evaluate(() => window.__lcalls[0]), ['status', 'l1', 'Lead - Presented']);
    // Won opens the dialog; cancel changes nothing
    await p.selectOption('[data-lead="l2"]', 'Won');
    assert.ok(await p.locator('#wonModal.is-open').count());
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'lead-won-dialog.png'), fullPage: true });
    await p.click('#wonCancel');
    assert.strictEqual(await p.locator('#wonModal.is-open').count(), 0);
    assert.strictEqual(await p.inputValue('[data-lead="l2"]'), 'Lead - Pending Decision');
    assert.strictEqual(await p.evaluate(() => window.__lcalls.length), 1);
    // Won + create project: busy label, then the row shows the QT warning tag
    await p.selectOption('[data-lead="l2"]', 'Won');
    await p.click('#wonCreate');
    assert.strictEqual(await p.locator('#wonCreate').isDisabled(), true);
    assert.match(await p.textContent('#wonCreate'), /กำลังสร้าง/);
    await p.waitForFunction(() => !document.querySelector('#wonModal.is-open'));
    await p.waitForFunction(() => /สร้าง Project ปกติแล้ว/.test(document.getElementById('toast').textContent));
    assert.deepStrictEqual(await p.evaluate(() => window.__lcalls[1]), ['create', 'l2']);
    await p.waitForFunction(() => /ยังไม่ผูก QT/.test(document.querySelector('.lead-row[data-id="l2"]').textContent));
    // Won without a project has its own button
    assert.ok(await p.locator('[data-create="l3"]').count());
    // a failing save tells the truth and reloads the real state
    await p.evaluate(() => { window.__leadFail = true; });
    await p.selectOption('[data-lead="l1"]', 'Lead - Planning');
    await p.waitForFunction(() => /บันทึกไม่สำเร็จ/.test(document.getElementById('toast').textContent));
    assert.strictEqual(await p.inputValue('[data-lead="l1"]'), 'Lead - Presented');
    // viewers without edit rights see no controls
    await p.evaluate(() => document.body.classList.remove('cb-can-edit'));
    assert.strictEqual(await p.locator('.lead-act select').first().isVisible(), false);
    assert.deepStrictEqual(errors, [], 'page errors: ' + errors.join('; '));
    await b.close();
  }

  console.log('statusboard browser tests: 5/5 passed');
})().catch(e => { console.error(e); process.exit(1); });
