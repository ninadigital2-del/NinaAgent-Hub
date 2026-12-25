// Loads every GAS source file of GEM_Task_Hub_API into one vm context
// (Apps Script shares one global scope across files) with in-memory mocks
// of the GAS services the code uses. Node-only; never pushed by clasp.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const SRC_DIR = path.join(__dirname, '..');
const FILES = ['Config.js', 'Rules.js', 'Insights.js', 'Logs.js', 'OpsStore.js', 'Jwt.js', 'Principal.js',
  'Permissions.js', 'Auth.js', 'Idempotency.js', 'NotionRepo.js', 'Drafts.js', 'TaskService.js', 'Admin.js', 'Access.js',
  'Guard.js', 'Jobs.js', 'Router.js'];

let failures = 0;
let passes = 0;
async function test(name, fn) {
  try {
    await fn();
    passes++;
    console.log('  ok - ' + name);
  } catch (err) {
    failures++;
    console.log('  FAIL - ' + name);
    console.log('    ' + (err && err.stack ? err.stack.split('\n').slice(0, process.env.TEST_STACK ? 12 : 3).join('\n    ') : err));
  }
}
function done() {
  console.log(`\n${passes} passed, ${failures} failed`);
  if (failures) process.exitCode = 1;
}

function signedBytes(buf) { return Array.from(buf).map(b => (b > 127 ? b - 256 : b)); }
function toBuf(bytes) { return Buffer.from(bytes.map(b => (b < 0 ? b + 256 : b))); }

function makeEnv(opts) {
  opts = opts || {};
  const props = Object.assign({
    NOTION_API_KEY: 'ntn_test_secret', NOTION_BOT_ID: 'bot-1', TASK_HUB_DB_ID: 'db-hub',
    TEAM_MEMBER_DB_ID: 'db-tm', GOOGLE_CLIENT_ID: 'client-123.apps.googleusercontent.com',
    OPS_SHEET_ID: 'ops-1', ADMIN_ALERT_EMAIL: 'admin@example.com'
  }, opts.props || {});
  const clock = { now: opts.now || Date.parse('2026-12-02T03:00:00Z') };

  // ---- PropertiesService
  const scriptProps = {
    getProperty: k => (k in props ? props[k] : null),
    setProperty: (k, v) => { props[k] = String(v); },
    deleteProperty: k => { delete props[k]; },
    getProperties: () => Object.assign({}, props),
    getKeys: () => Object.keys(props),
  };

  // ---- CacheService (TTL respected against the fake clock)
  const cacheStore = new Map();
  const cache = {
    get: k => { const e = cacheStore.get(k); if (!e) return null; if (e.exp < clock.now) { cacheStore.delete(k); return null; } return e.v; },
    // Mirrors Apps Script's limits: a value over 100 KB (UTF-8) or a key over
    // 250 chars is rejected with an error, as CacheService does.
    put: (k, v, ttl) => {
      if (String(k).length > 250) throw new Error('Argument too large: key');
      if (Buffer.byteLength(String(v), 'utf8') > 100 * 1024) throw new Error('Argument too large: value');
      cacheStore.set(k, { v: String(v), exp: clock.now + (ttl || 600) * 1000 });
    },
    remove: k => { cacheStore.delete(k); },
    getAll: keys => { const out = {}; keys.forEach(k => { const v = cache.get(k); if (v !== null) out[k] = v; }); return out; },
    putAll: (obj, ttl) => { Object.keys(obj).forEach(k => cache.put(k, obj[k], ttl)); },
    removeAll: keys => { keys.forEach(k => cacheStore.delete(k)); },
  };

  // ---- SpreadsheetApp (tabs as arrays of rows, header in row 1)
  const tabs = {};
  let sheetFail = false;
  function sheet(name) {
    return {
      getName: () => name,
      getLastRow: () => { if (sheetFail) throw new Error('sheet unavailable'); return tabs[name].length; },
      getLastColumn: () => (tabs[name][0] || []).length,
      appendRow: row => { if (sheetFail) throw new Error('sheet unavailable'); tabs[name].push(row.slice()); },
      getRange: (r, c, nr, nc) => ({
        getValues: () => { if (sheetFail) throw new Error('sheet unavailable'); const out = []; for (let i = 0; i < (nr || 1); i++) { const row = tabs[name][r - 1 + i] || []; const s = []; for (let j = 0; j < (nc || 1); j++) s.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]); out.push(s); } return out; },
        setValues: vals => { if (sheetFail) throw new Error('sheet unavailable'); vals.forEach((v, i) => { const row = tabs[name][r - 1 + i]; v.forEach((x, j) => { row[c - 1 + j] = x; }); }); },
        setFontWeight() { return this; }, setBackground() { return this; },
      }),
      deleteRows: (start, n) => { tabs[name].splice(start - 1, n); },
      setFrozenRows() {},
    };
  }
  const spreadsheet = {
    getId: () => 'ops-1',
    getSheetByName: n => (tabs[n] ? sheet(n) : null),
    insertSheet: n => { tabs[n] = []; return sheet(n); },
  };

  // ---- Notion fake (minimal API surface used by NotionRepo)
  const notion = opts.notion || makeFakeNotion(clock);

  // ---- UrlFetchApp: routes Notion + Google JWKS
  const fetchLog = [];
  const UrlFetchApp = {
    fetch: (url, params) => {
      params = params || {};
      fetchLog.push({ url, method: params.method || 'get' });
      if (url.indexOf('https://api.notion.com/v1/') === 0) return notion.handle(url.slice('https://api.notion.com/v1/'.length), params);
      if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
        const body = JSON.stringify({ keys: (opts.jwks || []) });
        return resp(200, body, { 'Cache-Control': 'public, max-age=20000' });
      }
      throw new Error('unexpected fetch ' + url);
    },
  };

  const Utilities = {
    computeDigest: (alg, value) => signedBytes(crypto.createHash('sha256').update(typeof value === 'string' ? Buffer.from(value, 'utf8') : toBuf(value)).digest()),
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    base64DecodeWebSafe: s => signedBytes(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    base64EncodeWebSafe: b => toBuf(typeof b === 'string' ? Array.from(Buffer.from(b, 'utf8')) : b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    newBlob: bytes => ({ getDataAsString: () => toBuf(bytes).toString('utf8') }),
    getUuid: () => crypto.randomUUID(),
    sleep: ms => { clock.now += ms; },
  };

  const mails = [];
  const ctx = {
    console: { log() {}, error() {}, warn() {} },
    PropertiesService: { getScriptProperties: () => scriptProps },
    CacheService: { getScriptCache: () => cache },
    SpreadsheetApp: { openById: () => spreadsheet },
    LockService: { getScriptLock: () => ({ waitLock: () => { if (opts.lockBusy) throw new Error('Lock timeout'); }, tryLock: () => !opts.lockBusy, releaseLock: () => {} }) },
    UrlFetchApp,
    Utilities,
    MailApp: { sendEmail: m => mails.push(m) },
    ScriptApp: { getProjectTriggers: () => (opts.triggers || []).map(h => ({ getHandlerFunction: () => h })) },
    DriveApp: { getFileById: () => ({ getSharingAccess: () => (opts.sharing || 'PRIVATE'), getEditors: () => [] }), Access: { PRIVATE: 'PRIVATE' } },
    ContentService: { createTextOutput: s => ({ _s: s, setMimeType() { return this; }, getContent() { return this._s; } }), MimeType: { JSON: 'json' } },
    HtmlService: { createHtmlOutput: s => ({ _s: s }) },
    Date: makeDate(clock),
    JSON, Math, Object, Array, String, Number, Boolean, Error, RegExp, BigInt, parseInt, isNaN, encodeURIComponent,
  };
  vm.createContext(ctx);
  // TEST_BUNDLE=1 runs the suites against the single-file build instead.
  const code = process.env.TEST_BUNDLE
    ? fs.readFileSync(path.join(SRC_DIR, 'dist', 'TaskHubAPI.gs'), 'utf8')
    : FILES.filter(f => fs.existsSync(path.join(SRC_DIR, f))).map(f => fs.readFileSync(path.join(SRC_DIR, f), 'utf8')).join('\n;\n');
  vm.runInContext(code, ctx, { filename: 'gas-bundle.js' });
  const g = name => vm.runInContext(name, ctx);

  return { ctx, g, props, clock, cache, cacheStore, tabs, notion, mails, fetchLog,
    setSheetFail: v => { sheetFail = v; } };
}

function resp(code, body, headers) {
  return { getResponseCode: () => code, getContentText: () => body, getHeaders: () => headers || {}, getAllHeaders: () => headers || {} };
}

// Date whose "now" follows the fake clock.
function makeDate(clock) {
  const RealDate = Date;
  function FakeDate(...a) {
    if (!(this instanceof FakeDate)) return new RealDate(clock.now).toString();
    return a.length ? new RealDate(...a) : new RealDate(clock.now);
  }
  FakeDate.now = () => clock.now;
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  FakeDate.prototype = RealDate.prototype;
  return FakeDate;
}

// In-memory Notion: pages for the Task Hub DB and Team Member DB.
function makeFakeNotion(clock) {
  const pages = {};
  let seq = 0;
  const failNext = [];         // queue of { match: fn(path, method), mode: 'timeout-after-write'|'500'|'429'|'timeout' }
  const calls = [];

  function iso() { return new Date(clock.now).toISOString(); }
  function minuteIso() { return new Date(Math.floor(clock.now / 60000) * 60000).toISOString(); }

  function addMember(m) {
    const id = m.id;
    pages[id] = { object: 'page', id, parent: { database_id: 'db-tm' }, last_edited_time: minuteIso(), last_edited_by: { id: 'user-x', type: 'person' }, properties: {
      'Name': { type: 'title', title: [{ plain_text: m.name || m.nickname }] },
      'ชื่อเล่น': { type: 'rich_text', rich_text: [{ plain_text: m.nickname }] },
      'Email': { type: 'email', email: m.email },
      'Role': { type: 'multi_select', multi_select: (m.roles || []).map(r => ({ name: r })) },
      'Active': { type: 'checkbox', checkbox: m.active !== false },
    }, children: [] };
  }

  function matches(page, filter) {
    if (!filter) return true;
    if (filter.and) return filter.and.every(f => matches(page, f));
    if (filter.or) return filter.or.some(f => matches(page, f));
    if (filter.timestamp === 'last_edited_time') return true;
    const p = page.properties[filter.property];
    if (!p) return false;
    if (filter.status) {
      const v = p.status && p.status.name;
      if ('equals' in filter.status) return v === filter.status.equals;
      if ('does_not_equal' in filter.status) return v !== filter.status.does_not_equal;
    }
    if (filter.rich_text) {
      const v = (p.rich_text || []).map(x => x.plain_text || (x.text && x.text.content) || '').join('');
      if ('equals' in filter.rich_text) return v === filter.rich_text.equals;
      if ('contains' in filter.rich_text) return v.indexOf(filter.rich_text.contains) !== -1;
    }
    if (filter.select) return !!(p.select && p.select.name === filter.select.equals);
    if (filter.title) {
      const v = (p.title || []).map(x => x.plain_text || (x.text && x.text.content) || '').join('');
      if ('equals' in filter.title) return v === filter.title.equals;
      return v.toLowerCase().indexOf(String(filter.title.contains).toLowerCase()) !== -1;
    }
    if (filter.email) return (p.email || '').toLowerCase() === String(filter.email.equals).toLowerCase();
    if (filter.date) { const v = p && p.date && p.date.start; if ('on_or_after' in filter.date) return !!v && v.slice(0, 10) >= filter.date.on_or_after; if ('is_empty' in filter.date) return !v; }
    if (filter.unique_id) return p.unique_id && p.unique_id.number === filter.unique_id.equals;
    if (filter.checkbox) return p.checkbox === filter.checkbox.equals;
    if (filter.relation) { const has = (p.relation || []).some(r => r.id === (filter.relation.contains || filter.relation.does_not_contain)); return 'does_not_contain' in filter.relation ? !has : has; }
    return false;
  }

  // Convert write-format property values into read-format.
  function toRead(name, v, existing) {
    if (v.title) return { type: 'title', title: v.title.map(x => ({ plain_text: x.text.content })) };
    if (v.rich_text) return { type: 'rich_text', rich_text: v.rich_text.map(x => ({ plain_text: x.text.content })) };
    if ('status' in v) return { type: 'status', status: v.status };
    if ('select' in v) return { type: 'select', select: v.select };
    if ('relation' in v) return { type: 'relation', relation: v.relation };
    if ('date' in v) return { type: 'date', date: v.date };
    if ('url' in v) return { type: 'url', url: v.url };
    return v;
  }

  function handle(p, params) {
    const method = (params.method || 'get').toLowerCase();
    const body = params.payload ? JSON.parse(params.payload) : null;
    calls.push({ path: p, method, body });
    const fi = failNext.findIndex(f => f.match(p, method));
    let failMode = null;
    if (fi !== -1) { failMode = failNext[fi].mode; failNext.splice(fi, 1); }
    if (failMode === '500') return resp(500, JSON.stringify({ object: 'error', message: 'boom' }));
    if (failMode === '429') return resp(429, JSON.stringify({ object: 'error', message: 'rate limited' }));
    if (failMode === 'timeout') throw new Error('Timeout: request timed out');

    let m;
    if ((m = p.match(/^databases\/([^/]+)\/query$/)) && method === 'post') {
      const db = m[1];
      const results = Object.values(pages).filter(pg => pg.parent.database_id === db && !pg.archived && matches(pg, body && body.filter));
      return resp(200, JSON.stringify({ results, has_more: false, next_cursor: null }));
    }
    if (p === 'pages' && method === 'post') {
      const id = 'page-' + (++seq);
      const props = {};
      Object.keys(body.properties).forEach(k => { props[k] = toRead(k, body.properties[k]); });
      const db = body.parent.database_id;
      if (db === 'db-hub') {
        const n = Object.values(pages).filter(x => x.parent.database_id === 'db-hub').length + 1;
        props['Task ID'] = { type: 'unique_id', unique_id: { prefix: 'HUBSTG', number: n } };
        props['Created At'] = { type: 'created_time', created_time: iso() };
      }
      pages[id] = { object: 'page', id, url: 'https://notion.so/' + id, parent: { database_id: db }, created_time: iso(), last_edited_time: minuteIso(), last_edited_by: { id: 'bot-1', type: 'bot' }, properties: props, children: (body.children || []).slice() };
      if (failMode === 'timeout-after-write') throw new Error('Timeout: response lost');
      return resp(200, JSON.stringify(pages[id]));
    }
    if ((m = p.match(/^pages\/([^/]+)$/))) {
      const pg = pages[m[1]];
      if (!pg) return resp(404, JSON.stringify({ object: 'error', message: 'not found' }));
      if (method === 'get') return resp(200, JSON.stringify(pg));
      if (method === 'patch') {
        if (body.archived) { pg.archived = true; return resp(200, JSON.stringify(pg)); }
        Object.keys(body.properties || {}).forEach(k => { pg.properties[k] = toRead(k, body.properties[k]); });
        pg.last_edited_time = minuteIso();
        pg.last_edited_by = { id: 'bot-1', type: 'bot' };
        if (failMode === 'timeout-after-write') throw new Error('Timeout: response lost');
        return resp(200, JSON.stringify(pg));
      }
    }
    if ((m = p.match(/^blocks\/([^/]+)\/children$/)) && method === 'patch') {
      const pg = pages[m[1]];
      pg.children = pg.children.concat(body.children);
      return resp(200, JSON.stringify({ results: body.children }));
    }
    if ((m = p.match(/^blocks\/([^/]+)\/children/)) && method === 'get') {
      const pg = pages[m[1]];
      return resp(200, JSON.stringify({ results: pg ? pg.children : [], has_more: false }));
    }
    return resp(400, JSON.stringify({ object: 'error', message: 'unhandled ' + method + ' ' + p }));
  }

  // Simulate a person editing a page directly in Notion.
  function humanEdit(pageId, propsWrite, userId) {
    const pg = pages[pageId];
    Object.keys(propsWrite).forEach(k => { pg.properties[k] = toRead(k, propsWrite[k]); });
    pg.last_edited_time = minuteIso();
    pg.last_edited_by = { id: userId || 'user-x', type: 'person' };
  }

  return { pages, calls, failNext, addMember, handle, humanEdit };
}

module.exports = { test, done, makeEnv, makeFakeNotion };
