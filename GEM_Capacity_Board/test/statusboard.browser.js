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
  window.__calls = [];
  window.cbStart = f => f();
  window.cbRun = () => {
    let ok, bad;
    const r = {
      withSuccessHandler(f) { ok = f; return r; },
      withFailureHandler(f) { bad = f; return r; },
      getTasksForStatusBoard() { setTimeout(() => (window.__refetchFails ? bad(new Error('x')) : ok({ ok: true, tasks: window.__tasks.slice() })), window.__slowCheck && window.__calls.length ? 1200 : 150); },
      bulkUpdateStatus(ids, st) {
        window.__calls.push(ids.slice());
        setTimeout(() => {
          const m = window.__mode;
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

  console.log('statusboard browser tests: 4/4 passed');
})().catch(e => { console.error(e); process.exit(1); });
