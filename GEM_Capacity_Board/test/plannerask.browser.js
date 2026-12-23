// Browser test for "ลง Content Planner ด้วย" in the create-task form and the edit-task modal (fake data, stubbed Apps Script).
// The block's JS/CSS are lifted out of Code.js as written.  Run: NODE_PATH=$(npm root -g) node GEM_Capacity_Board/test/plannerask.browser.js  (SHOTS_DIR=dir for screenshots)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const SHOTS = process.env.SHOTS_DIR;
const src = fs.readFileSync(path.join(__dirname, '..', 'Code.js'), 'utf8');
const un = s => s.replace(/\\\\/g, '\\');
const js = un(src.slice(src.indexOf('// ---------- ลง Content Planner ด้วย'), src.indexOf('function submitCreateTask() {')));
const cssStart = src.indexOf('.ed-warn{');
const css = un(src.slice(cssStart, src.indexOf('</style>', cssStart)));
assert.ok(js.includes('function cpRead_') && js.includes('function finishEditSave_'), 'block found in Code.js');
const html = `<!doctype html><meta charset=utf-8><style>body{font-family:sans-serif;max-width:560px;margin:16px auto}.modal-form-group label{display:block;font-size:12px;color:#888;margin-bottom:4px}.modal-btn{padding:8px 16px;border:1px solid #ddd;border-radius:6px;background:#fff;cursor:pointer}.modal-btn-save{background:#378ADD;color:#fff}.ed-spin{display:inline-block;width:12px;height:12px;border:2px solid #fff;border-top-color:transparent;border-radius:50%}${css}</style>
<input id=ct-due-date value="2026-12-28"><input id=edit-post-date value="2026-12-30"><input id=edit-task-name value="ชื่องานตัวอย่าง">
<div id=ct-cp-slot></div><hr><div id=edit-cp-slot></div><button id=btn-save-edit class="modal-btn modal-btn-save">บันทึก</button><div id=toast></div>
<script>
var CAL_PLATFORMS=['Facebook','Instagram','TikTok','LINE','YouTube'];
var state={}; var calls=[], closedLog=[], mode='ok';
function showToast(m){document.getElementById('toast').textContent=m}
function closeCreateModal(){closedLog.push('create')} function closeEditModal(){closedLog.push('edit')}
function ensureProjectOwnersLoaded_(cb){cb()}
function fillProjectOwnerSelect_(id){document.getElementById(id).innerHTML='<option value="">— เลือก PM —</option><option>PM - ทดสอบ</option>'}
function cbRun(){var ok,bad,r={withSuccessHandler:function(f){ok=f;return r},withFailureHandler:function(f){bad=f;return r},
  pushTaskToPlanner:function(b){calls.push(['edit',b]);setTimeout(function(){mode==='ok'?ok({ok:true}):ok({ok:false,error:'Content Planner ไม่ตอบ'})},300)},
  pushPostsToContentPlanner:function(b){calls.push(['retry',b]);setTimeout(function(){mode==='ok'?ok({ok:true,createdCount:1}):ok({ok:false,error:'ยังไม่ตอบ'})},300)}};return r}
${js}
</script>`;
(async () => {
  const browser = await chromium.launch(); let failed = 0;
  const test = async (n, f) => { try { await f(); console.log('  ok - ' + n); } catch (e) { failed++; console.log('  FAIL - ' + n + '\n    ' + e.message); } };
  console.log('Capacity Board — ลง Content Planner ด้วย (UI)');
  for (const [w, tag] of [[900, 'd'], [390, 'm']]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.setContent(html);
    await test(tag + ': create form — unticked means nothing is sent; ticked defaults the date to Due Date and needs a platform', async () => {
      await page.evaluate(() => cpInit_('ct'));
      assert.strictEqual(await page.evaluate(() => cpRead_('ct')), null);
      await page.check('#ct-cp-enabled');
      assert.strictEqual(await page.inputValue('#ct-cp-date'), '2026-12-28');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cp-' + tag + '-create-on.png') });
      await page.click('#ct-cp-platforms .cal-chip.on'); // un-pick Facebook
      assert.strictEqual((await page.evaluate(() => cpRead_('ct'))).ok, false);
      assert.match(await page.textContent('#toast'), /แพลตฟอร์ม/);
      await page.click('#ct-cp-platforms .cal-chip:nth-child(3)'); // TikTok
      await page.fill('#ct-cp-title', 'หัวข้อ');
      const r = await page.evaluate(() => cpRead_('ct'));
      assert.strictEqual(r.ok, true); assert.deepStrictEqual(r.value.platforms, ['TikTok']); assert.strictEqual(r.value.title, 'หัวข้อ'); assert.strictEqual(r.value.time, '10:00');
    });
    await test(tag + ': create form — Task made but planner failed → message + retry, retry succeeds and closes', async () => {
      await page.evaluate(() => { mode = 'bad'; });
      await page.evaluate(() => cpCreateRetry_({ error: 'ไม่ตอบ', request: { posts: [] } }, 'งานตัวอย่าง'));
      assert.match(await page.textContent('#ct-cp-msg'), /สร้าง Task "งานตัวอย่าง" แล้ว/);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cp-' + tag + '-create-fail.png') });
      await page.click('#ct-cp-msg button');
      assert.match(await page.textContent('#ct-cp-msg button'), /กำลังส่ง/); assert.ok(await page.locator('#ct-cp-msg button').isDisabled());
      await page.waitForFunction(() => /ยังไม่ตอบ/.test(document.getElementById('ct-cp-msg').textContent));
      await page.evaluate(() => { mode = 'ok'; }); await page.click('#ct-cp-msg button');
      await page.waitForFunction(() => closedLog.indexOf('create') >= 0);
    });
    await test(tag + ': edit modal — three states from the server (none / exists / unknown)', async () => {
      await page.evaluate(() => { cpInit_('edit'); cpApplyEditState_({ found: true, taskId: 't-1', planner: { state: 'none' } }); });
      assert.ok(await page.locator('#edit-cp-main').isVisible()); assert.ok(await page.locator('#edit-cp-enabled').isEnabled());
      await page.check('#edit-cp-enabled'); assert.strictEqual(await page.inputValue('#edit-cp-date'), '2026-12-30');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cp-' + tag + '-edit-new.png') });
      await page.evaluate(() => { cpInit_('edit'); cpApplyEditState_({ found: true, taskId: 't-1', planner: { state: 'exists', post: { status: 'Draft', scheduledAt: '2026-12-28T03:00:00.000Z', platforms: ['Facebook', 'Instagram'] } } }); });
      assert.ok(!(await page.locator('#edit-cp-main').isVisible()));
      assert.match(await page.textContent('#edit-cp-exists'), /ลงแล้ว · Draft/); assert.match(await page.textContent('#edit-cp-exists'), /ไม่ลงซ้ำ/);
      assert.strictEqual(await page.evaluate(() => cpRead_('edit')), null);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cp-' + tag + '-edit-done.png') });
      await page.evaluate(() => { cpInit_('edit'); cpApplyEditState_({ found: true, planner: { state: 'unknown', reason: 'ตรวจสถานะ Content Planner ไม่สำเร็จ' } }); });
      assert.ok(await page.locator('#edit-cp-enabled').isDisabled()); assert.match(await page.textContent('#edit-cp-exists'), /ตรวจสถานะ/);
    });
    await test(tag + ': edit modal — save then push; failure keeps the modal open with a message, success closes', async () => {
      await page.evaluate(() => { calls.length = 0; closedLog.length = 0; cpInit_('edit'); cpApplyEditState_({ found: true, taskId: 't-1', planner: { state: 'none' } }); });
      await page.check('#edit-cp-enabled'); await page.click('#edit-cp-platforms .cal-chip:nth-child(2)');
      await page.evaluate(() => { mode = 'bad'; });
      await page.evaluate(() => finishEditSave_(cpRead_('edit')));
      assert.ok(await page.locator('#btn-save-edit').isDisabled()); assert.match(await page.textContent('#btn-save-edit'), /กำลังลง Content Planner/);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cp-' + tag + '-edit-busy.png') });
      await page.waitForFunction(() => /ลง Content Planner ไม่สำเร็จ/.test(document.getElementById('edit-cp-msg').textContent));
      assert.ok(await page.locator('#btn-save-edit').isEnabled()); assert.strictEqual(await page.evaluate(() => closedLog.length), 0);
      await page.evaluate(() => { mode = 'ok'; });
      await page.evaluate(() => finishEditSave_(cpRead_('edit')));
      await page.waitForFunction(() => closedLog.indexOf('edit') >= 0);
      const c = await page.evaluate(() => calls.filter(x => x[0] === 'edit').pop()[1]);
      assert.strictEqual(c.taskId, 't-1'); assert.deepStrictEqual(c.platforms, ['Facebook', 'Instagram']); assert.strictEqual(c.date, '2026-12-30');
    });
    await test(tag + ': no page errors', async () => assert.deepStrictEqual(errs, []));
    await ctx.close();
  }
  await browser.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all passed');
})();
