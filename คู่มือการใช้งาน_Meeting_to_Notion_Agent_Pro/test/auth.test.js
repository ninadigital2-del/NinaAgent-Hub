'use strict';
// SEC-4: every Meeting Agent entry point needs a Hub login with the Meeting Agent tick.
// Run: node "คู่มือการใช้งาน_Meeting_to_Notion_Agent_Pro/test/auth.test.js"
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DIR = path.join(__dirname, '..');
const SERVER_FILES = fs.readdirSync(DIR).filter(f => f.endsWith('.js'));
let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ok - ' + name); }
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message).split('\n').slice(0, 3).join('\n    ')); }
}

const PM = 'p'.repeat(48), DESIGNER = 'd'.repeat(48), TICKED = 't'.repeat(48), UNTICKED_PM = 'u'.repeat(48), ADMIN = 'a'.repeat(48);
const M1 = '11111111-1111-1111-1111-111111111111';
const WHO = {
  [PM]: { memberId: M1, nickname: 'ยู้', roles: ['PM'] },                                  // old Task Hub: no tools list
  [DESIGNER]: { memberId: 'm2', nickname: 'วิว', roles: ['Graphic Designer'] },
  [TICKED]: { memberId: 'm3', nickname: 'แบม', roles: ['Copywriter'], tools: ['taskhub', 'meeting'] },
  [UNTICKED_PM]: { memberId: 'm4', nickname: 'หนิง', roles: ['PM'], tools: ['taskhub'] },
  [ADMIN]: { memberId: 'm5', nickname: 'ชัย', roles: [], tools: [], isAdmin: true },
};

function load(opts) {
  opts = opts || {};
  const props = {}, cache = {}, calls = [], impl = [], logs = [];
  if (!opts.noHub) props.TASK_HUB_API_URL = 'https://hub.example/exec';
  const ctx = {
    console: { log: s => logs.push(String(s)), error() {} },
    Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (a, s) => Array.from(crypto.createHash('sha256').update(String(s), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
    },
    UrlFetchApp: { fetch(url, o) {
      const body = JSON.parse(o.payload); calls.push(body);
      if (opts.hubDown) throw new Error('down');
      const me = body.action === 'whoami' && WHO[body.session];
      const out = me ? { ok: true, data: { me } } : { ok: false, error: { code: 'UNAUTHENTICATED' } };
      return { getContentText: () => JSON.stringify(out) };
    } },
    HtmlService: {
      createHtmlOutputFromFile: f => ({ getContent: () => fs.readFileSync(path.join(DIR, f + '.html'), 'utf8') }),
      createHtmlOutput: h => { const o = { html: h, setTitle: () => o, addMetaTag: () => o, setXFrameOptionsMode: () => o, setSandboxMode: () => o }; return o; },
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' }, SandboxMode: { IFRAME: 'IFRAME' },
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => { const o = { text: t, setMimeType: m => { o.mime = m; return o; } }; return o; } },
  };
  vm.createContext(ctx);
  SERVER_FILES.forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f }));
  Object.keys(ctx).filter(k => /^meeting(Bootstrap|BrandOptions|BrandLookups|CreateBrand|Quota|UploadFile|ConvertDriveFile|Analyze|Create)_$/.test(k))
    .forEach(k => { ctx[k] = function () { impl.push({ fn: k, args: Array.from(arguments) }); return { ok: true, success: true, count: 2 }; }; });
  return { ctx, calls, impl, logs };
}

const ENDPOINTS = ['maWhoami', 'meetingBootstrap', 'meetingBrandOptions', 'meetingBrandLookups', 'meetingCreateBrand', 'meetingQuota', 'meetingUploadFile', 'meetingConvertDriveFile', 'meetingAnalyze', 'meetingCreate', 'sopProbe', 'sopSuggest'];

function topLevelFunctions(src) {
  const out = []; const re = /^function\s+([A-Za-z0-9_$]+)\s*\(/gm; let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}

const authCode = fn => { try { fn(); return 'NO ERROR'; } catch (e) { return (String(e.message).match(/AUTH_[A-Z_]+/) || [e.message])[0]; } };

console.log('Meeting Agent — login (SEC-4)');

test('only doGet, doPost and the Auth.js endpoints can be called from outside (no "_")', () => {
  const pub = [];
  SERVER_FILES.forEach(f => topLevelFunctions(fs.readFileSync(path.join(DIR, f), 'utf8')).forEach(n => { if (!n.endsWith('_')) pub.push(n); }));
  assert.deepStrictEqual(pub.sort(), ['doGet', 'doPost'].concat(ENDPOINTS).sort());
});

test('every endpoint refuses no session, a junk session and an unknown session — before doing any work', () => {
  const { ctx, impl } = load();
  ENDPOINTS.forEach(fn => {
    assert.strictEqual(authCode(() => ctx[fn]()), 'AUTH_REQUIRED', fn + ' without session');
    assert.strictEqual(authCode(() => ctx[fn]('short')), 'AUTH_REQUIRED', fn + ' junk');
    assert.strictEqual(authCode(() => ctx[fn]('x'.repeat(48), {})), 'AUTH_INVALID', fn + ' unknown');
  });
  assert.strictEqual(impl.length, 0);
});

test('access follows the Meeting Agent tick (me.tools); admins always; old Task Hub falls back to PM/COO/CEO', () => {
  const { ctx } = load();
  assert.strictEqual(authCode(() => ctx.meetingBootstrap(TICKED)), 'NO ERROR', 'Copywriter with tick');
  assert.strictEqual(authCode(() => ctx.meetingBootstrap(UNTICKED_PM)), 'AUTH_NO_ACCESS', 'PM with tick removed');
  assert.strictEqual(authCode(() => ctx.meetingBootstrap(ADMIN)), 'NO ERROR', 'admin');
  assert.strictEqual(authCode(() => ctx.meetingBootstrap(PM)), 'NO ERROR', 'PM, no tools list');
  assert.strictEqual(authCode(() => ctx.meetingBootstrap(DESIGNER)), 'AUTH_NO_ACCESS', 'designer, no tools list');
});

test('creating a brand is for PM / COO / CEO / admin only, even with the Meeting Agent tick', () => {
  const { ctx, impl } = load();
  assert.strictEqual(authCode(() => ctx.meetingCreateBrand(TICKED, {})), 'AUTH_NO_ACCESS', 'Copywriter with tick');
  assert.strictEqual(authCode(() => ctx.meetingCreateBrand(PM, {})), 'NO ERROR', 'PM');
  assert.strictEqual(authCode(() => ctx.meetingCreateBrand(ADMIN, {})), 'NO ERROR', 'admin');
  assert.strictEqual(authCode(() => ctx.meetingBrandLookups(TICKED)), 'NO ERROR', 'lookups only need the tick');
  assert.strictEqual(impl.filter(i => i.fn === 'meetingCreateBrand_').length, 2);
});

test('a yes is cached (one whoami), a no is cached too', () => {
  const { ctx, calls } = load();
  ctx.meetingBootstrap(PM); ctx.meetingAnalyze(PM, {}); ctx.maWhoami(PM);
  authCode(() => ctx.meetingBootstrap(DESIGNER)); authCode(() => ctx.meetingBootstrap(DESIGNER));
  assert.strictEqual(calls.filter(c => c.action === 'whoami').length, 2);
});

test('Task Hub down or not configured gives a clear AUTH_ code', () => {
  assert.strictEqual(authCode(() => load({ hubDown: true }).ctx.meetingBootstrap(PM)), 'AUTH_UNAVAILABLE');
  assert.strictEqual(authCode(() => load({ noHub: true }).ctx.meetingBootstrap(PM)), 'AUTH_NOT_CONFIGURED');
});

test('arguments pass through; the creator comes from the login, never from the page', () => {
  const { ctx, impl, logs } = load();
  ctx.meetingBrandOptions(PM, 'brand-1');
  ctx.meetingUploadFile(PM, 'a.m4a', 'audio/mp4', 'QUJD');
  ctx.meetingCreate(PM, [{ project_id: 'p1' }], 'someone-else');
  assert.deepStrictEqual(impl[0].args, ['brand-1']);
  assert.deepStrictEqual(impl[1].args, ['a.m4a', 'audio/mp4', 'QUJD']);
  assert.deepStrictEqual(impl[2].args, [[{ project_id: 'p1' }], M1, PM]);
  const created = logs.map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(x => x && x.action === 'create');
  assert.strictEqual(created.length, 1);
  assert.strictEqual(created[0].who, M1);
  assert.ok(!logs.join('\n').includes('QUJD'), 'file content never logged');
});

test('doGet puts AuthClient into the page; page sends the login on every call and starts the gate', () => {
  const { ctx } = load();
  const html = ctx.doGet({}).html;
  assert.ok(html.includes('id="ma-gate"'));
  assert.ok(!html.includes('<!--MA_AUTH-->'));
  const idx = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8');
  assert.ok(/\[MA_SESSION\]\.concat\(args\)/.test(idx));
  assert.ok(/maStart\(\)/.test(idx));
  const used = [...idx.matchAll(/runGoogleScript\('([A-Za-z]+)'/g)].map(m => m[1]);
  used.forEach(n => assert.ok(ENDPOINTS.includes(n), n + ' is not an Auth.js endpoint'));
});

test('AuthClient.html script has no "//" inside a string', () => {
  const html = fs.readFileSync(path.join(DIR, 'AuthClient.html'), 'utf8').replace(/\r/g, '');
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const bad = [];
  script.split('\n').forEach((line, i) => {
    const at = line.indexOf('//');
    if (at === -1) return;
    const before = line.slice(0, at);
    const quotes = (before.match(/'/g) || []).length + (before.match(/"/g) || []).length;
    if (quotes % 2 === 1) bad.push((i + 1) + ': ' + line.trim().slice(0, 80));
  });
  assert.deepStrictEqual(bad, []);
});

test('login script still goes in when Apps Script drops the MA_AUTH comment', () => {
  const { ctx } = load();
  const withMarker = ctx.maWithAuthClient_('<html><body class="x">\n<!--MA_AUTH-->\n<main></main></body></html>', '<script>var A="$&$1";</script>');
  assert.ok(withMarker.includes('<script>var A="$&$1";</script>') && !withMarker.includes('MA_AUTH'));
  const noMarker = ctx.maWithAuthClient_('<html><body class="x">\n<main></main></body></html>', '<div id="ma-gate"></div>');
  assert.ok(noMarker.indexOf('<body class="x"><div id="ma-gate"></div>') !== -1);
  const idx = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8').replace('<!--MA_AUTH-->', '');
  assert.ok(ctx.maWithAuthClient_(idx, '<div id="ma-gate"></div>').includes('<div id="ma-gate"></div>'));
  assert.throws(() => ctx.maWithAuthClient_('<p>no body</p>', 'x'));
});

const post = (ctx, body) => JSON.parse(ctx.doPost(body === undefined ? {} : { postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text);

test('doPost (Task Hub tab): every action checks the login first; codes match Task Hub', () => {
  const { ctx, impl } = load();
  ['whoami', 'bootstrap', 'brandOptions', 'uploadFile', 'convertDriveFile', 'analyze', 'create'].forEach(a => {
    assert.strictEqual(post(ctx, { action: a }).error.code, 'UNAUTHENTICATED', a + ' no session');
    assert.strictEqual(post(ctx, { action: a, session: 'x'.repeat(48) }).error.code, 'UNAUTHENTICATED', a + ' unknown');
    assert.strictEqual(post(ctx, { action: a, session: DESIGNER }).error.code, 'FORBIDDEN', a + ' no tick');
  });
  assert.strictEqual(impl.length, 0);
  assert.strictEqual(post(load({ hubDown: true }).ctx, { action: 'bootstrap', session: PM }).error.retryable, true);
});

test('doPost passes data through; creator still from the login; bad input is refused', () => {
  const { ctx, impl } = load();
  assert.deepStrictEqual(post(ctx, { action: 'whoami', session: PM }), { ok: true, data: { nickname: 'ยู้' } });
  post(ctx, { action: 'uploadFile', session: PM, data: { name: 'a.m4a', mime: 'audio/mp4', base64: 'QUJD' } });
  post(ctx, { action: 'create', session: PM, data: { payload: { projects: [] }, createdBy: 'someone-else' } });
  assert.strictEqual(JSON.stringify(impl[0].args), JSON.stringify(['a.m4a', 'audio/mp4', 'QUJD']));
  assert.strictEqual(JSON.stringify(impl[1].args), JSON.stringify([{ projects: [] }, M1, PM]));
  assert.strictEqual(post(ctx).error.code, 'BAD_REQUEST');
  assert.strictEqual(post(ctx, 'not json').error.code, 'BAD_REQUEST');
  assert.strictEqual(post(ctx, { action: 'meetingCreate_', session: PM }).error.code, 'UNKNOWN_ACTION');
  assert.strictEqual(post(ctx, { action: 'constructor', session: PM }).error.code, 'UNKNOWN_ACTION');
});

test('doPost hides unexpected errors behind a plain sentence', () => {
  const { ctx } = load();
  ctx.meetingAnalyze_ = () => { throw new Error('internal detail SHOULD-NOT-LEAK'); };
  const r = post(ctx, { action: 'analyze', session: PM, data: { input: {} } });
  assert.strictEqual(r.error.code, 'INTERNAL');
  assert.ok(!JSON.stringify(r).includes('SHOULD-NOT-LEAK'));
});

console.log('');
if (failures) { console.log(failures + ' test(s) failed.'); process.exit(1); }
console.log('All tests passed.');
