'use strict';
// Lower-tier brand theming: one seed hex color, saved per brand in its own
// BrandColors sheet tab, auto-derived into a full theme via
// deriveThemeFromColor_ -- and CLIENT_THEMES (the hand-written tier) always
// wins when both exist for the same brand.
// Run with: node Content_Planner_GAS/test/brand-color.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadCodeGs } = require('./mock-gas');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}

const GOOD = 'g'.repeat(48);
function env() {
  const { context } = loadCodeGs([]);
  context.ContentService = { createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }), MimeType: { JSON: 'JSON' } };
  const props = context.PropertiesService.getScriptProperties();
  props.setProperty('CLIENT_LINK_SECRET', 'test-secret');
  props.setProperty('TASK_HUB_API_URL', 'https://hub.example/exec');
  context.UrlFetchApp = { fetch(url, o) {
    const body = JSON.parse(o.payload);
    const out = body.action === 'whoami'
      ? (body.session === GOOD ? { ok: true, data: { me: { nickname: 'ชัย' } } } : { ok: false, error: { code: 'UNAUTHENTICATED' } })
      : { ok: false };
    return { getContentText: () => JSON.stringify(out) };
  } };
  const post = b => context.doPost({ postData: { contents: JSON.stringify(b) } });
  const get = p => context.doGet({ parameter: p });
  return { context, post, get };
}

// ---------------------------------------------------------------------
test('setBrandColor_/getBrandColor_ round-trip, and never leak between brands', () => {
  const { context } = env();
  context.setBrandColor_('GreenLeaf Cafe', '#228b22');
  context.setBrandColor_('Nina Cosmetics', '#e11d8f');
  assert.strictEqual(context.getBrandColor_('GreenLeaf Cafe'), '#228b22');
  assert.strictEqual(context.getBrandColor_('Nina Cosmetics'), '#e11d8f');
  assert.strictEqual(context.getBrandColor_('Urban Fit Studio'), '', 'a brand with no saved color gets empty, not another brand\'s');
});

// ---------------------------------------------------------------------
test('setBrandColor_ overwrites the same brand\'s row instead of appending a second one', () => {
  const { context } = env();
  context.setBrandColor_('GreenLeaf Cafe', '#228b22');
  context.setBrandColor_('GreenLeaf Cafe', '#1a6b1a');
  const sheet = context.getSpreadsheet().getSheetByName('BrandColors');
  const dataRows = sheet.getLastRow() - 1; // minus header
  assert.strictEqual(dataRows, 1, 'one row per brand, not one per save');
  assert.strictEqual(context.getBrandColor_('GreenLeaf Cafe'), '#1a6b1a');
});

// ---------------------------------------------------------------------
test('getClientTheme_ derives a theme from a saved brand color when no CLIENT_THEMES entry exists', () => {
  const { context } = env();
  context.setBrandColor_('GreenLeaf Cafe', '#228b22');
  const theme = context.getClientTheme_('GreenLeaf Cafe');
  assert.ok(theme, 'a derived theme must come back, not null');
  assert.strictEqual(theme.light.brand, '#228b22');
  assert.strictEqual(theme.dark.brand, '#228b22');
  assert.strictEqual(theme.title, 'GreenLeaf Cafe');
});

// ---------------------------------------------------------------------
test('CLIENT_THEMES always wins over a saved brand color for the same brand', () => {
  const { context } = env();
  context.setBrandColor_('AIS', '#ff00ff'); // if this leaked through, title/brand below would differ
  context.PropertiesService.getScriptProperties().setProperty('CLIENT_THEMES', JSON.stringify({
    AIS: { title: 'AIS Retail Connect', light: { brand: '#BDDF19' }, dark: { brand: '#BDDF19' } },
  }));
  const theme = context.getClientTheme_('AIS');
  assert.strictEqual(theme.title, 'AIS Retail Connect');
  assert.strictEqual(theme.light.brand, '#BDDF19');
});

// ---------------------------------------------------------------------
test('a brand with neither CLIENT_THEMES nor a saved color still gets null (today\'s default look)', () => {
  const { context } = env();
  assert.strictEqual(context.getClientTheme_('Urban Fit Studio'), null);
});

// ---------------------------------------------------------------------
test('deriveThemeFromColor_ keeps semantic status colors fixed regardless of the seed color', () => {
  const { context } = env();
  const green = context.deriveThemeFromColor_('A', '#228b22');
  const pink = context.deriveThemeFromColor_('B', '#e11d8f');
  ['infoBg', 'infoFg', 'warnBg', 'warnFg', 'critBg', 'critFg'].forEach(k => {
    assert.strictEqual(green.light[k], pink.light[k], k + ' (light) must not vary by brand color');
    assert.strictEqual(green.dark[k], pink.dark[k], k + ' (dark) must not vary by brand color');
  });
  // ...but the brand/accent colors do vary, and brand is the seed verbatim.
  assert.strictEqual(green.light.brand, '#228b22');
  assert.strictEqual(pink.light.brand, '#e11d8f');
  assert.notStrictEqual(green.light.accent, pink.light.accent);
});

// ---------------------------------------------------------------------
test('deriveThemeFromColor_ picks a readable brandInk for both a dark and a light seed color', () => {
  const { context } = env();
  const dark = context.deriveThemeFromColor_('A', '#1a1a2e'); // dark navy
  const light = context.deriveThemeFromColor_('B', '#f5e642'); // bright yellow
  assert.strictEqual(dark.light.brandInk, '#ffffff', 'white text on a dark brand color');
  assert.strictEqual(light.light.brandInk, '#1e293b', 'dark text on a light brand color');
});

// ---------------------------------------------------------------------
test('setBrandColor (POST action) requires a team login, same as every other admin action', () => {
  const { post } = env();
  assert.strictEqual(post({ action: 'setBrandColor', brand: 'AIS', color: '#228b22' }).error, 'AUTH_REQUIRED');
  assert.strictEqual(post({ action: 'setBrandColor', brand: 'AIS', color: '#228b22', session: 'x'.repeat(48) }).error, 'AUTH_INVALID');
});

// ---------------------------------------------------------------------
test('setBrandColor (POST action) rejects a malformed color instead of saving garbage', () => {
  const { post, context } = env();
  const bad = post({ action: 'setBrandColor', brand: 'AIS', color: 'not-a-color', session: GOOD });
  assert.strictEqual(bad.error, 'INVALID_COLOR');
  assert.strictEqual(context.getBrandColor_('AIS'), '', 'nothing saved on a rejected call');
  const bad2 = post({ action: 'setBrandColor', brand: 'AIS', color: '#fff', session: GOOD }); // 3-digit shorthand not accepted
  assert.strictEqual(bad2.error, 'INVALID_COLOR');
  const good = post({ action: 'setBrandColor', brand: 'AIS', color: '#228B22', session: GOOD });
  assert.strictEqual(good.success, true);
  assert.strictEqual(context.getBrandColor_('AIS'), '#228B22');
});

// ---------------------------------------------------------------------
test('getBrandColor (team read) needs a login; a client link cannot reach it at all', () => {
  const { post, get, context } = env();
  assert.strictEqual(post({ action: 'getBrandColor', brand: 'AIS' }).error, 'AUTH_REQUIRED');
  context.setBrandColor_('AIS', '#228b22');
  assert.strictEqual(post({ action: 'getBrandColor', brand: 'AIS', session: GOOD }).color, '#228b22');
  const t = context.signClientLink_('AIS');
  assert.strictEqual(get({ action: 'getBrandColor', brand: 'AIS', t }).error.indexOf('Action not allowed') === 0, true);
});

// ---------------------------------------------------------------------
test('source: setBrandColor is never reachable from the client-link branch of doPost', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
  const doPostBody = src.slice(src.indexOf('function doPost'), src.indexOf('function jsonResponse'));
  const clientBranchStart = doPostBody.indexOf('if (clientBrand && clientSig) {');
  const clientBranchEnd = doPostBody.indexOf("return jsonResponse({ success: false, error: 'Action not allowed for client link: ' + action });");
  assert.ok(clientBranchStart !== -1 && clientBranchEnd !== -1 && clientBranchEnd > clientBranchStart);
  const clientBranch = doPostBody.slice(clientBranchStart, clientBranchEnd);
  assert.ok(!clientBranch.includes('setBrandColor'), 'setBrandColor must not be listed as a client-link action');
});

console.log('');
if (failures) {
  console.log(failures + ' test(s) failed.');
  process.exit(1);
} else {
  console.log('All tests passed.');
}
