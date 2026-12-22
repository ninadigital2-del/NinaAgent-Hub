// Browser test for the "add a new brand" popup inside the Capacity Board page (fake data, stubbed Apps Script).
// The popup code is lifted out of Code.js as written (it lives inside the page template).
// Run: NODE_PATH=$(npm root -g) node GEM_Capacity_Board/test/brandmodal.browser.js   (SHOTS_DIR=dir to keep screenshots)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const SHOTS = process.env.SHOTS_DIR;
const src = fs.readFileSync(path.join(__dirname, '..', 'Code.js'), 'utf8');
const unescapeTpl = s => s.replace(/\\\\/g, '\\');
const js = unescapeTpl(src.slice(src.indexOf('// ---------- เพิ่มแบรนด์ใหม่'), src.indexOf('function onNewProjectBrandChange(p)')));
const css = unescapeTpl(src.slice(src.indexOf('.bm-overlay{'), src.indexOf('.bm-overlay{') + src.slice(src.indexOf('.bm-overlay{')).indexOf('.modal-box') ));
const cssBlock = unescapeTpl(src.slice(src.indexOf('.bm-overlay{'), src.indexOf('@media (max-width:480px){.bm-grid')) + '@media (max-width:480px){.bm-grid{grid-template-columns:1fr}.bm-overlay{align-items:flex-end;padding:0}.bm-modal{border-radius:12px 12px 0 0}}');
assert.ok(js.length > 2000 && cssBlock.includes('.bm-modal'), 'popup code found in Code.js');

const page_html = `<!doctype html><meta charset=utf-8><style>body{font-family:sans-serif}.modal-btn{padding:8px 16px;border:1px solid #ddd;border-radius:6px;background:#fff;cursor:pointer}.modal-btn-save{border-color:#378ADD;background:#EBF4FD;color:#185FA5}.modal-title{font-weight:600}${cssBlock}</style>
<body class="cb-can-edit"><select id="ct-new-project-brand"><option value="">— ไม่ระบุ —</option><option>Lumi</option></select><div id="toast"></div>
<script>
var state = { settings: { brands: ['Lumi'] }, brandsList: [{ id: 'b1', name: 'Lumi', code: 'LM', contactIds: [] }] };
var calls = [], changed = [];
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function showToast(m) { document.getElementById('toast').textContent = m; }
function onNewProjectBrandChange(p) { changed.push(document.getElementById(p + '-new-project-brand').value); }
var attempt = 0;
function cbRun() {
  var ok, bad, r = { withSuccessHandler: function (f) { ok = f; return r; }, withFailureHandler: function (f) { bad = f; return r; },
    cbBrandLookups: function () { setTimeout(function () { ok({ ok: true, companies: [{ id: 'co-1', name: 'บริษัท ตัวอย่างหนึ่ง จำกัด' }], contacts: [] }); }, 50); },
    cbCreateBrand: function (input) { calls.push(input); attempt++; setTimeout(function () {
      if (attempt === 1) return ok({ ok: false, brand: { id: 'b-new', name: input.brand.name, code: input.brand.code }, company: { ok: true, id: 'co-new', name: 'c' }, contacts: [{ ok: false, index: 0, name: 'k' }], errors: ['ผู้ติดต่อ k'], profileStatus: 'Draft' });
      ok({ ok: true, brand: { id: 'b-new', name: input.brand ? input.brand.name : 'x', code: 'SMP' }, profileStatus: 'Complete', plannerSync: 'ok', errors: [] }); }, 400); } };
  return r;
}
${js}
bmAddOption_(document.getElementById('ct-new-project-brand'));
</script>`;

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  const test = async (name, fn) => { try { await fn(); console.log('  ok - ' + name); } catch (e) { failed++; console.log('  FAIL - ' + name + '\n    ' + e.message); } };
  console.log('Capacity Board — add a new brand');
  const ctx = await browser.newContext({ viewport: { width: 900, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.setContent(page_html);
  await test('only a PM/COO/CEO (cb-can-edit) gets the option', async () => {
    assert.strictEqual(await page.locator('#ct-new-project-brand option[value=__new_brand__]').count(), 1);
    const p2 = await ctx.newPage(); await p2.setContent(page_html.replace('class="cb-can-edit"', ''));
    assert.strictEqual(await p2.locator('#ct-new-project-brand option[value=__new_brand__]').count(), 0); await p2.close();
  });
  await test('3 steps, duplicate refused, partial failure retried without recreating, brand selected after', async () => {
    await page.evaluate(() => openBrandModal('ct'));
    await page.fill('[data-bm=name]', 'lumi'); await page.fill('[data-bm=code]', 'smp');
    await page.click('[data-bm-act=next]');
    assert.match(await page.textContent('.bm-err'), /อยู่แล้ว/);
    await page.fill('[data-bm=name]', 'แบรนด์ ตัวอย่าง A');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cap-brand-1.png') });
    await page.click('[data-bm-act=next]');
    await page.waitForSelector('[data-bm=cq]');
    await page.click('[data-bm-act=cmode][data-m=new]'); await page.fill('[data-bm=coname]', 'บริษัท ตัวอย่างใหม่ จำกัด');
    await page.click('[data-bm-act=next]');
    await page.click('[data-bm-act=kmode][data-m=new]');
    await page.fill('[data-bm=kname]', 'คุณสมมติ'); await page.selectOption('[data-bm=kmethod]', 'Email');
    assert.match(await page.textContent('.bm-card'), /อีเมล/);
    await page.fill('[data-bm=kvalue]', 'a@example.test');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cap-brand-3.png') });
    await page.click('[data-bm-act=save]');
    assert.match(await page.textContent('.bm-foot'), /กำลังบันทึก/); assert.ok(await page.locator('.bm-foot .modal-btn-save').isDisabled());
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cap-brand-busy.png') });
    await page.waitForFunction(() => /บันทึกไม่ครบ/.test(document.querySelector('.bm-body').textContent));
    await page.click('[data-bm-act=save]');
    await page.waitForSelector('#bm-overlay', { state: 'detached' });
    const c = await page.evaluate(() => calls);
    assert.strictEqual(c[1].brandId, 'b-new'); assert.strictEqual(c[1].company.id, 'co-new');
    assert.strictEqual(await page.inputValue('#ct-new-project-brand'), 'แบรนด์ ตัวอย่าง A');
    assert.deepStrictEqual(await page.evaluate(() => changed), ['แบรนด์ ตัวอย่าง A']);
    assert.match(await page.textContent('#toast'), /ซิงก์ Content Planner/);
  });
  await test('no page errors', async () => assert.deepStrictEqual(errs, []));
  await browser.close();
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
