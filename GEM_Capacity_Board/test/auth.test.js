'use strict';
// S-0: every Capacity Board entry point needs a GEM Task Hub login.
// Run with: node GEM_Capacity_Board/test/auth.test.js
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
  catch (err) { failures++; console.log('  FAIL - ' + name); console.log('    ' + (err.stack || err.message)); }
}

const PM = 'p'.repeat(48), DESIGNER = 'd'.repeat(48), EDGE_KEY = 'e'.repeat(64);
const BOARD_ONLY = 'b'.repeat(48), STATUS_ONLY = 's'.repeat(48), NO_TICK = 'n'.repeat(48);
const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

function load(opts) {
  opts = opts || {};
  const props = {}, cache = {}, calls = [], impl = [], rows = [];
  let created = 0;
  if (!opts.noHub) props.TASK_HUB_API_URL = 'https://hub.example/exec';
  if (opts.edge) props.EDGE_PRODUCTION_KEY_HASH = sha(EDGE_KEY);
  const ctx = {
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (a, s) => Array.from(crypto.createHash('sha256').update(String(s), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
    },
    UrlFetchApp: { fetch(url, o) {
      const body = JSON.parse(o.payload); calls.push(body);
      let out = { ok: false, error: { code: 'UNAUTHENTICATED' } };
      if (body.action === 'whoami' && body.session === PM) out = { ok: true, data: { me: { memberId: 'm1', nickname: 'ชัย', roles: ['PM'] } } };
      if (body.action === 'whoami' && body.session === BOARD_ONLY) out = { ok: true, data: { me: { memberId: 'm3', nickname: 'บี', roles: ['PM'], tools: ['taskhub', 'capacity'] } } };
      if (body.action === 'whoami' && body.session === STATUS_ONLY) out = { ok: true, data: { me: { memberId: 'm4', nickname: 'เอส', roles: ['PM'], tools: ['statusboard'] } } };
      if (body.action === 'whoami' && body.session === NO_TICK) out = { ok: true, data: { me: { memberId: 'm5', nickname: 'เอ็น', roles: ['PM'], tools: ['taskhub'] } } };
      if (body.action === 'whoami' && body.session === DESIGNER) out = { ok: true, data: { me: { memberId: 'm2', nickname: 'อุ้ม', roles: ['Graphic Designer'] } } };
      return { getContentText: () => JSON.stringify(out) };
    } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: {
      create: () => { created++; return sheetBook('LOG1'); },
      openById: id => sheetBook(id),
    },
    ContentService: { createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }), MimeType: { JSON: 'JSON' } },
    HtmlService: {
      createHtmlOutputFromFile: f => ({ getContent: () => fs.readFileSync(path.join(DIR, f + '.html'), 'utf8') }),
      createHtmlOutput: h => { const o = { html: h, setTitle: () => o, addMetaTag: () => o, setXFrameOptionsMode: () => o }; return o; },
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    },
  };
  function sheetBook(id) {
    if (opts.logBroken) throw new Error('Sheets down');
    let tab = null;
    return { getId: () => id, getSheetByName: () => (rows.length ? tab = { appendRow: r => rows.push(JSON.parse(JSON.stringify(r))) } : null),
      insertSheet: () => ({ appendRow: r => rows.push(JSON.parse(JSON.stringify(r))), setFrozenRows() {} }) };
  }
  vm.createContext(ctx);
  SERVER_FILES.forEach(f => vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f }));
  // Replace every private implementation the endpoints use with a spy.
  const seen = [];
  Object.keys(ctx).filter(k => /^(get|handle|analyze|push|bulk|add)[A-Za-z]*_$/.test(k) && typeof ctx[k] === 'function' && k !== 'getHtml_' && (opts.keep || []).indexOf(k) === -1)
    .forEach(k => { ctx[k] = function (b) { impl.push(k); seen.push(b); return { ok: true, fn: k }; }; });
  const post = b => ctx.doPost({ postData: { contents: JSON.stringify(b) } });
  return { ctx, calls, impl, post, rows, props, seen, created: () => created };
}

function topLevelFunctions(src) {
  const out = []; const re = /^function\s+([A-Za-z0-9_$]+)\s*\(/gm; let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}


// For each cbRun() chain, the method after the with...Handler(...) calls.
function calledEndpoints(src) {
  const out = []; let i = 0;
  while ((i = src.indexOf('cbRun()', i)) !== -1) {
    let j = i + 7;
    for (;;) {
      while (/\s/.test(src[j])) j++;
      if (src[j] !== '.') break;
      j++; while (/\s/.test(src[j])) j++;
      const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(j))[0]; j += id.length;
      while (/\s/.test(src[j])) j++;
      if (src[j] !== '(') break;
      let depth = 0, q = null;
      for (; j < src.length; j++) {
        const c = src[j];
        if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
        if (c === "'" || c === '"' || c === '`') q = c;
        else if (c === '/' && src[j + 1] === '/') { j = src.indexOf('\n', j); }
        else if (c === '(') depth++;
        else if (c === ')' && --depth === 0) { j++; break; }
      }
      if (id !== 'withSuccessHandler' && id !== 'withFailureHandler') { out.push(id); break; }
    }
    i += 7;
  }
  return out;
}

const authSrc = fs.readFileSync(path.join(DIR, 'Auth.js'), 'utf8');
const ENDPOINTS = topLevelFunctions(authSrc).filter(n => !n.endsWith('_'));

test('every public server function is doGet/doPost or a checked endpoint in Auth.js', () => {
  SERVER_FILES.forEach(f => {
    const src = fs.readFileSync(path.join(DIR, f), 'utf8');
    // getHtml_ returns the page as one template string; only look outside it.
    const server = f === 'Code.js' ? src.slice(0, src.indexOf('function getHtml_()')) : src;
    topLevelFunctions(server).filter(n => !n.endsWith('_')).forEach(n => {
      assert.ok(n === 'doGet' || n === 'doPost' || (f === 'Auth.js' && ENDPOINTS.indexOf(n) !== -1), f + ': ' + n + ' is callable by anyone — end it with _ or guard it in Auth.js');
    });
  });
  ENDPOINTS.forEach(n => {
    const body = authSrc.slice(authSrc.indexOf('function ' + n + '('));
    const first = body.slice(body.indexOf('{') + 1).trim();
    assert.ok(/^(const p = )?(cbRequireEdit_\(|cbRequireTool_\()?cbPrincipal_\(session\)/.test(first), n + ' must check the session first');
  });
});

test('every inline script on both pages parses (a broken script = endless spinner)', () => {
  // The board page is a template string in Code.js: \/ inside it loses its
  // backslash, so a regex like /^https?:\/\//  turns into a // comment.
  const code = fs.readFileSync(path.join(DIR, 'Code.js'), 'utf8');
  const c = {}; vm.createContext(c);
  vm.runInContext(code.slice(code.indexOf('function getHtml_()')), c);
  const pages = { board: c.getHtml_(), statusBoard: fs.readFileSync(path.join(DIR, 'PMTaskStatusBoard.html'), 'utf8'),
    authClient: fs.readFileSync(path.join(DIR, 'AuthClient.html'), 'utf8') };
  Object.keys(pages).forEach(name => {
    const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g; let m, n = 0;
    while ((m = re.exec(pages[name]))) { n++; assert.doesNotThrow(() => new vm.Script(m[1]), name + ' script ' + n); }
    assert.ok(n > 0, name + ' has scripts');
  });
});

test('pages only call the server through cbRun(), and only endpoints that exist', () => {
  const client = fs.readFileSync(path.join(DIR, 'AuthClient.html'), 'utf8');
  const fns = JSON.parse(client.match(/var CB_FNS = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
  assert.deepStrictEqual(fns.slice().sort(), ENDPOINTS.slice().sort());
  const code = fs.readFileSync(path.join(DIR, 'Code.js'), 'utf8');
  const pages = [code.slice(code.indexOf('function getHtml_()')), fs.readFileSync(path.join(DIR, 'PMTaskStatusBoard.html'), 'utf8')];
  pages.forEach(p => {
    assert.strictEqual(p.indexOf('google.script.run'), -1, 'raw google.script.run skips the login');
    assert.ok(p.indexOf('<!--CB_AUTH-->') !== -1);
    let n = 0;
    calledEndpoints(p).forEach(name => { n++; assert.ok(fns.indexOf(name) !== -1, 'page calls unknown endpoint ' + name); });
    assert.ok(n > 0);
  });
});

test('no login, or a bad one: refused before any work', () => {
  const { ctx, impl } = load();
  assert.throws(() => ctx.getAllData(), /AUTH_REQUIRED/);
  assert.throws(() => ctx.handleCreateTask(undefined, { taskName: 'x' }), /AUTH_REQUIRED/);
  assert.throws(() => ctx.handleDeleteNotionTask('x'.repeat(48), { pageId: 'p' }), /AUTH_INVALID/);
  assert.deepStrictEqual(impl, []);
});

test('Task Hub URL missing: a clear "not configured" error', () => {
  const { ctx } = load({ noHub: true });
  assert.throws(() => ctx.getAllData(PM), /AUTH_NOT_CONFIGURED/);
});

test('a valid login works; Task Hub is asked once, then cached', () => {
  const { ctx, calls, impl } = load();
  assert.strictEqual(ctx.getAllData(DESIGNER).fn, 'getAllDataCached_');
  ctx.handleAssign(DESIGNER, { taskId: 't' });
  ctx.getScopeItemsForBrand(DESIGNER, 'b1');
  assert.strictEqual(calls.filter(c => c.action === 'whoami').length, 1);
  assert.deepStrictEqual(impl, ['getAllDataCached_', 'handleAssign_', 'getScopeItemsForBrand_']);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.cbWhoami(DESIGNER))), { nickname: 'อุ้ม', canEdit: false });
});

test('edit / delete / bulk status / add option: PM, COO, CEO only', () => {
  const { ctx, impl } = load();
  ['handleEditTask', 'handleEditNotionTask', 'handleDeleteTaskPermanently', 'handleDeleteNotionTask', 'bulkUpdateStatus', 'addSetting']
    .forEach(fn => assert.throws(() => ctx[fn](DESIGNER, {}), /FORBIDDEN/, fn));
  assert.deepStrictEqual(impl, []);
  ctx.handleDeleteNotionTask(PM, { pageId: 'p' });
  ctx.bulkUpdateStatus(PM, ['a'], 'Done');
  ctx.addSetting(PM, { type: 'brand', newValue: 'X' });
  assert.deepStrictEqual(impl, ['handleDeleteNotionTask_', 'bulkUpdateStatus_', 'addDropdownSetting_']);
  assert.strictEqual(ctx.cbWhoami(PM).canEdit, true);
});

test('doPost needs a login too, with the same role rules', () => {
  const { post, impl } = load();
  assert.match(post({ action: 'createTask', taskName: 'x' }).error, /AUTH_REQUIRED/);
  assert.match(post({ action: 'deleteNotion', session: DESIGNER }).error, /FORBIDDEN/);
  assert.deepStrictEqual(impl, []);
  assert.strictEqual(post({ action: 'createTask', session: DESIGNER, taskName: 'x' }).fn, 'handleCreateTask_');
  assert.strictEqual(post({ action: 'nope', session: PM }).error, 'Unknown action');
  assert.strictEqual(post({ action: 'toString', session: PM }).error, 'Unknown action');
});

test('edge-production key: create unassigned tasks only; off when no hash is set', () => {
  let env = load();
  assert.strictEqual(env.post({ action: 'createTask', agentKey: EDGE_KEY, taskName: 'x' }).error, 'AUTH_INVALID');
  env = load({ edge: true });
  assert.strictEqual(env.post({ action: 'createTask', agentKey: 'f'.repeat(64), taskName: 'x' }).error, 'AUTH_INVALID');
  assert.match(env.post({ action: 'createTask', agentKey: EDGE_KEY, taskName: 'x', assignee: 'อุ้ม' }).error, /unassigned/);
  assert.match(env.post({ action: 'assign', agentKey: EDGE_KEY, taskId: 't' }).error, /FORBIDDEN/);
  assert.match(env.post({ action: 'deleteNotion', agentKey: EDGE_KEY }).error, /FORBIDDEN/);
  assert.deepStrictEqual(env.impl, []);
  assert.strictEqual(env.post({ action: 'createTask', agentKey: EDGE_KEY, taskName: 'x' }).fn, 'handleCreateTask_');
});

test('the old open JSON reads are closed; the pages still load with the login script', () => {
  const { ctx } = load();
  ['getAll', 'getTasks', 'getCapacity', 'getBrands'].forEach(a => assert.strictEqual(ctx.doGet({ parameter: { action: a } }).error, 'AUTH_REQUIRED'));
  const board = ctx.doGet({ parameter: {} }).html;
  assert.ok(board.indexOf('function cbRun()') !== -1 && board.indexOf('<!--CB_AUTH-->') === -1);
  assert.ok(board.indexOf('cbStart(init)') !== -1);
  const sb = ctx.doGet({ parameter: { action: 'status-board' } }).html;
  assert.ok(sb.indexOf('function cbRun()') !== -1 && sb.indexOf('cbStart(loadTasks)') !== -1);
});

test('every change is logged with who did it; reads are not; refused edits are logged', () => {
  const { ctx, rows, props, created } = load();
  ctx.getAllData(DESIGNER);
  assert.strictEqual(rows.length, 0, 'reads are not logged');
  ctx.handleAssign(DESIGNER, { taskName: 'โพสต์ ธ.ค.', jobNumber: 'J-12', assignee: 'อุ้ม', briefLink: 'https://secret.example' });
  assert.deepStrictEqual(rows[0], ['time', 'memberId', 'ชื่อ', 'ทางเข้า', 'action', 'ผล', 'งาน', 'รายละเอียด']);
  const r = rows[1];
  assert.deepStrictEqual(r.slice(1, 7), ['m2', 'อุ้ม', 'session', 'assign', 'ok', 'โพสต์ ธ.ค. (J-12)']);
  assert.ok(r[7].indexOf('secret.example') === -1, 'brief links are not logged');
  assert.strictEqual(props.ACTIVITY_LOG_SHEET_ID, 'LOG1');
  assert.throws(() => ctx.handleDeleteNotionTask(DESIGNER, { pageId: 'pg1' }), /FORBIDDEN/);
  assert.deepStrictEqual(rows[2].slice(2, 6), ['อุ้ม', 'session', 'delete', 'denied: not PM/COO/CEO']);
  ctx.bulkUpdateStatus(PM, ['a', 'b'], 'Done');
  assert.deepStrictEqual(rows[3].slice(2, 7), ['ชัย', 'session', 'bulkStatus', 'ok', '2 งาน']);
  assert.strictEqual(created(), 1, 'one log spreadsheet');
});

test('a failed action is logged as failed; doPost and the edge key are labelled', () => {
  const env = load({ edge: true });
  env.ctx.handleCreateTask_ = () => ({ ok: false, error: 'ไม่มีชื่อชิ้นงาน' });
  env.ctx.handleCreateTask(PM, {});
  assert.strictEqual(env.rows[1][5], 'failed: ไม่มีชื่อชิ้นงาน');
  env.post({ action: 'createTask', agentKey: EDGE_KEY, taskName: 'จาก LINE' });
  assert.deepStrictEqual(env.rows[2].slice(2, 7), ['edge-production', 'edge-production', 'create', 'failed: ไม่มีชื่อชิ้นงาน', 'จาก LINE']);
  env.post({ action: 'markDone', session: DESIGNER, taskName: 'x' });
  assert.deepStrictEqual(env.rows[3].slice(3, 6), ['api', 'markDone', 'ok']);
});

test('if the log sheet is broken, the action still works', () => {
  const { ctx, impl } = load({ logBroken: true });
  assert.strictEqual(ctx.handleAssign(PM, { taskName: 'x' }).fn, 'handleAssign_');
  assert.deepStrictEqual(impl, ['handleAssign_']);
});

test('who created the task comes from the login, never from the page', () => {
  const env = load({ edge: true });
  env.ctx.handleCreateTask(PM, { taskName: 'x', createdById: 'fake-id-from-browser' });
  assert.strictEqual(env.seen[0].createdById, 'm1');
  env.ctx.handleBulkCreateCalendarPlan(DESIGNER, { items: [], createdById: 'fake' });
  assert.strictEqual(env.seen[1].createdById, 'm2');
  env.post({ action: 'createTask', session: DESIGNER, taskName: 'y', createdById: 'fake' });
  assert.strictEqual(env.seen[2].createdById, 'm2');
  env.post({ action: 'createTask', agentKey: EDGE_KEY, taskName: 'z', createdById: 'fake' });
  assert.strictEqual(env.seen[3].createdById, '');
});

test('Notion task gets "Created By (Hub)"; if Notion refuses it, the task is still created without it', () => {
  const MEMBER = '3b59dccd-181d-8170-830e-d1557bf1998f';
  const env = load({ keep: ['handleCreateTask_'] });
  const posts = [];
  let refuse = false;
  env.ctx.notionFetch_ = (ep, method, payload) => {
    posts.push(JSON.parse(JSON.stringify(payload)));
    if (refuse && payload.properties['Created By (Hub)']) return { object: 'error', message: 'Created By (Hub) is not a property' };
    return { id: 'page-' + posts.length };
  };
  env.ctx.applyWorkTypeDefaults_ = () => {};
  env.ctx.getOrCreateBotInboxProjectId_ = () => ({ ok: true, id: 'proj' });
  let r = env.ctx.handleCreateTask_({ taskName: 'A', projectId: 'proj', createdById: MEMBER });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(posts[0].properties['Created By (Hub)'], { relation: [{ id: MEMBER }] });
  r = env.ctx.handleCreateTask_({ taskName: 'B', projectId: 'proj', createdById: 'not an id' });
  assert.strictEqual(posts[1].properties['Created By (Hub)'], undefined);
  refuse = true;
  r = env.ctx.handleCreateTask_({ taskName: 'C', projectId: 'proj', createdById: MEMBER });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(posts.length, 4, 'one retry');
  assert.strictEqual(posts[3].properties['Created By (Hub)'], undefined);
});

test('per-page ticks: board needs "capacity", status board needs "statusboard", look-ups need either', () => {
  const code = fn => { try { fn(); return 'ok'; } catch (e) { return (String(e.message).match(/AUTH_[A-Z_]+/) || [e.message])[0]; } };
  const { ctx, impl, post } = load();
  assert.strictEqual(code(() => ctx.getAllData(BOARD_ONLY)), 'ok');
  assert.strictEqual(code(() => ctx.getTasksForStatusBoard(BOARD_ONLY)), 'AUTH_NO_ACCESS');
  assert.strictEqual(code(() => ctx.bulkUpdateStatus(BOARD_ONLY, ['x'], 'Done')), 'AUTH_NO_ACCESS');
  assert.strictEqual(code(() => ctx.getTasksForStatusBoard(STATUS_ONLY)), 'ok');
  assert.strictEqual(code(() => ctx.getAllData(STATUS_ONLY)), 'AUTH_NO_ACCESS');
  assert.strictEqual(code(() => ctx.handleAssign(STATUS_ONLY, {})), 'AUTH_NO_ACCESS');
  assert.strictEqual(code(() => ctx.getNotionBrands(STATUS_ONLY)), 'ok');
  assert.strictEqual(code(() => ctx.cbWhoami(NO_TICK)), 'AUTH_NO_ACCESS');
  assert.strictEqual(code(() => ctx.cbWhoami(NO_TICK)), 'AUTH_NO_ACCESS', 'cached no is still no');
  assert.ok(/AUTH_NO_ACCESS/.test(post({ action: 'assign', session: STATUS_ONLY }).error));
  assert.strictEqual(code(() => ctx.getAllData(PM)), 'ok', 'older Task Hub without tools: no limit');
  assert.ok(!impl.includes('getTasksForStatusBoard_') || impl.filter(x => x === 'getTasksForStatusBoard_').length === 1);
});

test('Lead Projects: reading needs the status-board tick; changes are PM/COO/CEO only and logged', () => {
  const code = fn => { try { fn(); return 'ok'; } catch (e) { return (String(e.message).match(/AUTH_[A-Z_]+|FORBIDDEN/) || [e.message])[0]; } };
  const { ctx, impl, rows } = load();
  assert.strictEqual(code(() => ctx.getLeadProjects(BOARD_ONLY)), 'AUTH_NO_ACCESS');
  assert.strictEqual(code(() => ctx.getLeadProjects(STATUS_ONLY)), 'ok');
  assert.strictEqual(code(() => ctx.handleUpdateLeadStatus(DESIGNER, { pageId: 'p', status: 'Won' })), 'FORBIDDEN');
  assert.strictEqual(code(() => ctx.handleCreateProjectFromLead(DESIGNER, { pageId: 'p' })), 'FORBIDDEN');
  assert.strictEqual(code(() => ctx.handleCreateProjectFromLead(BOARD_ONLY, { pageId: 'p' })), 'AUTH_NO_ACCESS');
  assert.deepStrictEqual(impl, ['getLeadProjects_']);
  ctx.handleUpdateLeadStatus(PM, { pageId: 'p1', name: 'Lead ตัวอย่าง', status: 'Lead - Planning' });
  ctx.handleCreateProjectFromLead(PM, { pageId: 'p1', name: 'Lead ตัวอย่าง' });
  assert.deepStrictEqual(impl.slice(1), ['handleUpdateLeadStatus_', 'handleCreateProjectFromLead_']);
  assert.ok(rows.some(r => r[4] === 'leadStatus' && r[5] === 'ok'));
  assert.ok(rows.some(r => r[4] === 'leadWon' && r[5] === 'ok'));
});

test('new Lead Project from the create form: no Scope Item, Lead Status set; a failed tag only warns', () => {
  const env = load({ keep: ['handleCreateTask_'] });
  const sent = []; let leadFails = false;
  env.ctx.notionFetch_ = (ep, method, payload) => {
    sent.push({ ep, method, payload: JSON.parse(JSON.stringify(payload || {})) });
    if (method === 'PATCH' && leadFails) return { object: 'error', message: 'nope' };
    return { id: 'page-' + sent.length };
  };
  env.ctx.createNotionProject_ = (...a) => { sent.push({ project: JSON.parse(JSON.stringify(a)) }); return { ok: true, id: 'proj1' }; };
  env.ctx.applyWorkTypeDefaults_ = () => {};
  let r = env.ctx.handleCreateTask_({ taskName: 'A', newProjectName: 'Lead ใหม่', newProjectLead: true, newProjectScopeItemIds: ['scope1'] });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.warning, undefined);
  assert.deepStrictEqual(sent[0].project[3], [], 'no Scope Item for a Lead');
  assert.strictEqual(sent[1].payload.properties['Lead Status'].status.name, 'Lead - Initial Brief');
  sent.length = 0;
  env.ctx.handleCreateTask_({ taskName: 'B', newProjectName: 'ปกติ', newProjectScopeItemIds: ['scope1'] });
  assert.deepStrictEqual(sent[0].project[3], ['scope1']);
  assert.ok(!sent.some(x => x.method === 'PATCH'), 'normal project: Lead Status untouched');
  sent.length = 0; leadFails = true;
  r = env.ctx.handleCreateTask_({ taskName: 'C', newProjectName: 'Lead 2', newProjectLead: true });
  assert.strictEqual(r.ok, true); assert.match(r.warning, /Lead Project/);
});

if (failures) { console.log(failures + ' failing'); process.exit(1); }
console.log('all passed');
