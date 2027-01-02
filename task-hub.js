// GEM Task Hub — frontend (no framework). Talks only to the Task Hub API.
// Rules: render with textContent only; credentials in POST body only;
// never show "saved" until the API returns ok with a Task ID.
(function () {
  'use strict';

  // Content Planner opens a task in a modal with ?embed=1 -- only the
  // drawer card should show (see task-hub.css), not the board/sidebar.
  // Applied as early as possible (this script runs right after the HTML
  // parses) to avoid a flash of the full board before it's hidden.
  var deepLink = new URLSearchParams(location.search);
  var embedded = window.parent !== window && deepLink.get('embed') === '1';
  var embeddedCreate = embedded && deepLink.get('new') === '1';
  if (embedded && (embeddedCreate || deepLink.has('task'))) document.body.classList.add('embed');
  if (embeddedCreate) document.body.classList.add('embed-create');
  if (window.parent !== window) document.body.classList.add('embedded'); // the Hub frame: its sidebar has the account

  // Fill in after deploying each GAS web app (see GEM_Task_Hub_API/SETUP.md).
  var API_URLS = {
    staging: '',
    production: 'https://script.google.com/macros/s/AKfycbyOMGwYwEv8q91yG2ElQCjbr0P0725h65IejsmT98v-xLXEr7asBi6mK7_i8BGIqVnr/exec'
  };
  var ENV = new URLSearchParams(location.search).get('env') === 'staging' ? 'staging' : 'production';
  var API_URL = API_URLS[ENV];
  // Test-only override, honoured on localhost ONLY. Never in production:
  // pointing the page at another API would hand it Google sign-in tokens.
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    API_URL = new URLSearchParams(location.search).get('api') || API_URL;
  }

  var FLAG_LABELS = {
    overdue: 'เลยกำหนด', dueToday: 'ครบวันนี้', followUpDue: 'ถึงวันติดตาม', stale: 'ไม่มีความคืบหน้า',
    unassigned: 'ยังไม่มีเจ้าของ', staleInbox: 'Inbox ค้าง', acknowledgementPending: 'รอรับทราบ',
    unacknowledged: 'ยังไม่รับทราบเกินกำหนด', missingNextAction: 'ไม่มี Next Action', missingFollowUp: 'Waiting ไม่ครบ',
    invalidClosure: 'ปิดงานไม่มีผลลัพธ์', ownerInactive: 'เจ้าของงานไม่ได้ใช้งานแล้ว — มอบหมายใหม่', editedOutsideHub: 'ถูกแก้ใน Notion', possibleDuplicate: 'อาจซ้ำ',
    waitingClient: '⏳ รอลูกค้า', clientChase: 'ถึงวันตามลูกค้า', clientLate: 'ลูกค้าเงียบ >2 วันทำการ — โทร/สรุปส่ง',
    clientEscalate: 'ลูกค้าเงียบ >5 วันทำการ — PM ยกระดับ', clientStalled: 'ลูกค้าเงียบ ≥14 วัน — PM ตัดสินใจพัก/ยกเลิก'
  };
  var HOT_FLAGS = ['overdue', 'unacknowledged', 'staleInbox', 'invalidClosure', 'missingFollowUp', 'clientEscalate', 'clientStalled'];
  var CARDS = [
    ['open', 'งานเปิดอยู่', ''], ['overdue', 'เลยกำหนด', 'alert'], ['dueToday', 'ครบวันนี้', 'warn'],
    ['waiting', 'รออยู่', ''], ['followUpDue', 'ถึงวันติดตาม', 'warn'], ['stale', 'ไม่มีความคืบหน้า', 'warn'],
    ['inbox', 'Inbox', ''], ['staleInbox', 'Inbox ค้าง', 'alert'], ['unassigned', 'ยังไม่มีเจ้าของ', 'warn'],
    ['acknowledgementPending', 'รอรับทราบ', 'warn'], ['unacknowledged', 'ไม่รับทราบเกินกำหนด', 'alert'],
    ['missingNextAction', 'ไม่มี Next Action', 'warn'], ['missingFollowUp', 'Waiting ไม่ครบ', 'alert'],
    ['invalidClosure', 'ปิดไม่มีผลลัพธ์', 'alert'], ['editedOutsideHub', 'แก้ใน Notion', 'warn'],
    ['waitingClient', 'รอลูกค้า', ''], ['clientChase', 'ถึงวันตามลูกค้า', 'warn'], ['clientLate', 'ลูกค้าเงียบ >2 วัน', 'warn'],
    ['clientEscalate', 'PM ยกระดับ', 'alert'], ['clientStalled', 'ลูกค้าเงียบ ≥14 วัน', 'alert']
  ];
  // Attention → Responsibility → Delegation → Organization → History. Filters per view unchanged.
  // UX-02 (D-072/D-073): งานของฉัน · ต้องจัดการ · [Inbox when there is work to triage] · ที่ฉันมอบหมาย · เพิ่มเติม ▾.
  // "รอติดตาม" is now the Status = Waiting filter.
  var MAIN_TABS = [['my', 'งานของฉัน'], ['attention', 'ต้องจัดการ'], ['inbox', 'Inbox'], ['delegated', 'ที่ฉันมอบหมาย']];
  var MORE_TABS = [['inbox', 'Inbox'], ['all', 'ทั้งหมด'], ['completed', 'ปิดแล้ว (7 วัน)']];
  var TABS = [['my', 'งานของฉัน'], ['attention', 'ต้องจัดการ'], ['delegated', 'ที่ฉันมอบหมาย'], ['inbox', 'Inbox'], ['all', 'ทั้งหมด'], ['completed', 'ปิดแล้ว (7 วัน)']];
  var STATUSES = ['Inbox', 'Open', 'In Progress', 'Waiting', 'Done', 'Cancelled'];
  var PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];
  var TASK_TYPES = ['Client Commitment', 'Follow-up', 'Coordination', 'Internal Management', 'Decision Required', 'Business Opportunity', 'Other'];

  var INSIGHTS_TAB = ['insights', 'ภาพรวมทีม'];
  var DOW = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
  // xf = extra list filters set by clicking a day or a number in ภาพรวมทีม (xfLabel says what they are).
  var state = { hiddenSeq: 0, me: null, view: 'my', card: null, xf: null, xfLabel: '', members: [], board: null, current: null, insights: null };
  var $ = function (id) { return document.getElementById(id); };

  // ---------- small DOM helpers (textContent only) ----------
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== undefined && attrs[k] !== null && attrs[k] !== false) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function opt(value, label) { return el('option', { value: value, text: label }); }

  function toast(msg, isErr, action) {
    var t = clear($('toast'));
    t.className = 'toast' + (isErr ? ' err' : '');
    t.appendChild(el('span', { text: msg }));
    if (action) t.appendChild(el('button', { class: 'btn', text: action.label, onclick: function () { t.hidden = true; action.fn(); } }));
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, action ? 12000 : 5000);
  }

  function fmtDate(v) {
    if (!v) return '—';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    var d = new Date(v);
    return isNaN(d) ? v : d.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
  }

  // ---------- session ----------
  // The login (session + me) is kept in localStorage so every tab — and the
  // Content Planner on the same site — shares it until it expires on the
  // server (4 h idle / 12 h max) or someone signs out. Everything else stays
  // per tab in sessionStorage.
  var SHARED_KEYS = ['session', 'me', 'groupBrand', 'openGroups', 'lk_brands', 'lk_projects', 'lk_members'];

  // Brand / project / team-member lists change rarely: keep a copy in this
  // browser for LOOKUP_KEEP_MS (QW-5) so opening Task Hub skips those
  // requests. Names only, cleared at sign-out, tied to the person signed in.
  var LOOKUP_KEEP_MS = 10 * 60 * 1000;
  function lookupCached(type) {
    var c = store.get('lk_' + type), me = store.get('me');
    if (!c || !Array.isArray(c.items) || !me || c.who !== me.memberId) return null;
    if (!(Date.now() - c.at < LOOKUP_KEEP_MS)) return null;
    return c.items;
  }
  function lookupKeep(type, items) {
    var me = store.get('me');
    if (me && Array.isArray(items)) store.set('lk_' + type, { who: me.memberId, at: Date.now(), items: items });
  }
  function bucket(k) {
    try { return SHARED_KEYS.indexOf(k) !== -1 ? localStorage : sessionStorage; } catch (e) { return null; }
  }
  var store = {
    get: function (k) { try { return JSON.parse(bucket(k).getItem('th_' + k)); } catch (e) { return null; } },
    set: function (k, v) { try { bucket(k).setItem('th_' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del: function (k) { try { bucket(k).removeItem('th_' + k); } catch (e) { /* ignore */ } }
  };

  // ---------- API ----------
  // Every request moves the top progress bar, so users always see that
  // something is happening (UI rule: any press must show activity).
  var inflight = 0;
  function netBusy(delta) {
    inflight = Math.max(0, inflight + delta);
    var bar = $('netbar');
    if (bar) bar.classList.toggle('on', inflight > 0);
    document.body.setAttribute('aria-busy', inflight > 0 ? 'true' : 'false');
  }

  // Button feedback: spinner + label + disabled until done. Returns restore().
  function busy(btn, label) {
    if (!btn) return function () {};
    var orig = btn.textContent;
    btn.disabled = true;
    btn.classList.add('is-busy');
    if (label) btn.textContent = label;
    return function () { btn.disabled = false; btn.classList.remove('is-busy'); btn.textContent = orig; };
  }

  // opts.quiet: background check — no top bar (it would flash every minute).
  function api(action, data, extra, opts) {
    var quiet = !!(opts && opts.quiet);
    if (!quiet) netBusy(1);
    var body = Object.assign({ action: action, data: data || {} }, extra || {});
    var s = store.get('session');
    if (s && action !== 'login' && action !== 'loginStart') body.session = s;
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 45000);
    return fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined, credentials: 'omit', redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: { code: 'NETWORK', message: 'เชื่อมต่อไม่ได้ — ยังไม่แน่ใจว่าบันทึกหรือยัง', retryable: true } }; })
      .then(function (res) {
        clearTimeout(timer);
        if (!quiet) netBusy(-1);
        if (!res.ok && res.error && res.error.code === 'UNAUTHENTICATED' && action !== 'login') { signedOut(res.error.message); }
        return res;
      });
  }

  // ---------- writes with recovery queue ----------
  function pendingList() { return store.get('pending') || []; }
  function savePending(list) { store.set('pending', list); renderPending(); }

  function write(action, data, label) {
    // QW-4: send the open task's pageId too, so the server reads that page
    // directly (it checks the page really is this Task ID).
    var cur = state.current;
    if (data && data.taskId && !data.pageId && cur && cur.taskId === data.taskId && cur.pageId) data = Object.assign({}, data, { pageId: cur.pageId });
    var item = { requestId: uuid(), action: action, data: data, label: label, at: Date.now() };
    savePending(pendingList().concat([item]));
    return send(item);
  }

  function send(item) {
    return api(item.action, item.data, { requestId: item.requestId }).then(function (res) {
      if (res.ok || (res.error && !res.error.retryable)) savePending(pendingList().filter(function (p) { return p.requestId !== item.requestId; }));
      if (res.ok) {
        var w = res.warnings || [];
        if (w.some(function (x) { return x.indexOf('POSSIBLE_DUPLICATE') === 0; })) toast('บันทึกแล้ว ' + res.data.task.taskId + ' — มีงานชื่อคล้ายกันอยู่ ' + w.filter(function (x) { return x.indexOf('POSSIBLE_DUPLICATE') === 0; }).map(function (x) { return x.split(':')[1]; }).join(', '));
        else if (w.indexOf('NOTE_NOT_COUNTED_AS_PROGRESS') !== -1) toast('บันทึกแล้ว — note นี้ซ้ำหรือสั้นเกินไป จึงไม่นับเป็นความคืบหน้า');
        else toast('บันทึกแล้ว ' + (res.data.task && res.data.task.taskId || ''));
        if (embeddedCreate && item.action === 'createTask') {
          closeCapture();
          notifyPlanner('ninaTaskCreated', $('toast').textContent);
        }
      } else if (res.error.retryable) {
        toast(res.error.message, true, { label: 'ลองใหม่', fn: function () { send(item).then(afterWrite); } });
      } else {
        toast(res.error.message, true);
      }
      if (res && typeof res === 'object') res.sent = item.data;   // for afterWrite (this page only)
      return res;
    });
  }

  function renderPending() {
    var list = pendingList();
    var bar = clear($('pendingBar'));
    bar.hidden = !list.length || !state.me;
    if (!list.length) return;
    bar.appendChild(el('strong', { text: 'มี ' + list.length + ' รายการรอยืนยันการบันทึก:' }));
    list.forEach(function (p) {
      bar.appendChild(el('span', { text: p.label }));
      bar.appendChild(el('button', { class: 'btn', text: 'ลองใหม่', onclick: function (e) { var done = busy(e.currentTarget, 'กำลังลอง...'); send(p).then(function (r) { done(); afterWrite(r); }); } }));
      bar.appendChild(el('button', { class: 'btn btn-ghost', text: 'ทิ้ง', onclick: function () {
        if (confirm('ทิ้งรายการนี้? ถ้าระบบบันทึกไปแล้ว งานจะยังอยู่ใน Task Hub')) savePending(pendingList().filter(function (x) { return x.requestId !== p.requestId; }));
      } }));
    });
  }

  // After refresh: ask the server what happened to each pending write.
  function reconcilePending() {
    var list = pendingList();
    return Promise.all(list.map(function (p) {
      return api('getRequestStatus', { requestId: p.requestId, action: p.action }).then(function (r) {
        if (r.ok && r.data.state === 'SUCCEEDED') {
          savePending(pendingList().filter(function (x) { return x.requestId !== p.requestId; }));
          toast('ยืนยันแล้ว: ' + p.label + (r.data.taskId ? ' (' + r.data.taskId + ')' : ''));
        }
      });
    })).then(renderPending);
  }

  // QW-3: the save's answer already holds the task as it is now, so the open
  // task window shows it without asking again. Only a save that wrote a note
  // (progress / reason) re-reads the task, to show the new note line.
  function afterWrite(res) {
    if (!(res && res.ok)) return res;
    loadBoard(); loadList();
    var t = res.data && res.data.task, sent = res.sent || {};
    if (!state.current || !t) return res;
    var wroteNote = ['note', 'reason'].some(function (k) { return typeof sent[k] === 'string' && sent[k].trim(); });
    var full = typeof t.subject === 'string' && t.can && t.pageId === state.current.pageId;
    if (wroteNote || !full) { openTask(t.taskId, t.pageId); return res; }
    t.progressNotes = state.current.progressNotes || [];
    state.current = t;
    state.drawerSnap = null;
    $('dTaskId').textContent = t.taskId;
    renderDrawer(t);
    return res;
  }

  // ---------- auth ----------
  // Nonce lives 10 min, single use: refresh a login screen that sat open (Mac asleep overnight).
  var nonceAt = 0, NONCE_MAX_AGE = 8 * 60 * 1000;
  function refreshLoginIfStale() {
    if ($('loginView').hidden) return;
    if (nonceAt && Date.now() - nonceAt > NONCE_MAX_AGE) showLogin();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshLoginIfStale(); });
  window.addEventListener('focus', refreshLoginIfStale);
  window.addEventListener('pageshow', refreshLoginIfStale);
  setInterval(refreshLoginIfStale, 60000);

  function showLogin(msg) {
    nonceAt = Date.now();
    $('mainView').hidden = true; $('userArea').hidden = true; $('loginView').hidden = false;
    $('loginMsg').textContent = msg || '';
    renderPending();
    api('loginStart').then(function (r) {
      if (!r.ok) { $('loginMsg').textContent = r.error.message; return; }
      waitForGis(function () {
        google.accounts.id.initialize({ client_id: r.data.clientId, nonce: r.data.nonce, callback: onCredential,
          ux_mode: 'popup', auto_select: false, itp_support: true, use_fedcm_for_prompt: true });
        google.accounts.id.renderButton(clear($('gsiButton')), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'th' });
      });
    });
  }

  function waitForGis(cb, tries) {
    if (window.google && google.accounts && google.accounts.id) return cb();
    if ((tries || 0) > 50) { $('loginMsg').textContent = 'โหลด Google Sign-In ไม่สำเร็จ'; return; }
    setTimeout(function () { waitForGis(cb, (tries || 0) + 1); }, 200);
  }

  function onCredential(resp) {
    $('loginMsg').textContent = '';
    $('loginMsg').appendChild(el('span', { class: 'spinner' }));
    $('loginMsg').appendChild(document.createTextNode(' กำลังเข้าสู่ระบบ...'));
    api('login', { idToken: resp.credential }).then(function (r) {
      if (!r.ok) { showLogin(/nonce/i.test(r.error.message || '') ? 'หน้านี้เปิดค้างนานเกินไป กดปุ่ม Google อีกครั้ง' : r.error.message); return; }
      store.set('session', r.data.session);
      store.set('me', r.data.me);
      start();
    });
  }

  function signedOut(msg) {
    $('logoutBtn').disabled = false; $('logoutBtn').classList.remove('is-busy'); $('logoutBtn').textContent = 'ออกจากระบบ';
    store.del('session'); store.del('me'); store.del('view'); store.del('homeBoard'); state.me = null;
    ['brands', 'projects', 'members'].forEach(function (t) { store.del('lk_' + t); });
    showLogin(msg);
  }

  function logout() {
    busy($('logoutBtn'), 'กำลังออก...');
    api('logout').then(function () {
      if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
      store.del('pending');
      signedOut('ออกจากระบบแล้ว');
    });
  }

  // ---------- board ----------
  function loadBoard() {
    return api('getBoard').then(function (r) {
      $('boardError').hidden = true;
      if (!r.ok) {
        state.board = null;
        clear($('cards'));
        $('upcomingWrap').hidden = true;
        state.boardAt = null; renderBoardTime();
        $('boardError').textContent = 'โหลด Morning Board ไม่สำเร็จ: ' + r.error.message + ' (ไม่แสดงตัวเลขเก่า)';
        $('boardError').hidden = false;
        return;
      }
      state.board = r.data; store.set('homeBoard', { cards: r.data.cards, at: Date.now(), who: (store.get('me') || {}).memberId }); // Hub home page
      if (r.data.version) state.version = r.data.version;
      state.boardAt = Date.parse(r.data.generatedAt) || Date.now();
      renderBoardTime();
      renderBanners(r.data.banners || []);
      renderCards();
      renderTabs();
      // QW-3: newer API sends the tab badges with the board; older one: ask.
      var tc = r.data.tabCounts;
      if (tc) {
        if (typeof tc.myNew === 'number') state.myNew = tc.myNew;
        if (typeof tc.attention === 'number') state.attentionCount = tc.attention;
        renderTabs();
      } else loadMyNewCount();
      renderUpcoming();
    });
  }

  // UX-01: four numbers, always shown. Everything else lives in ต้องจัดการ / ภาพรวมทีม.
  var BOARD_CARDS = ['overdue', 'dueToday', 'followUpDue', 'acknowledgementPending'];
  function pickCard(key) { state.card = key; state.xf = null; state.view = 'all'; renderTabs(); loadBoardHighlight(); loadList(); }

  function renderCards() {
    var cards = clear($('cards'));
    var data = state.board;
    if (!data) return;
    BOARD_CARDS.forEach(function (key) {
      var n = data.cards[key] || 0, c = CARDS.filter(function (x) { return x[0] === key; })[0];
      cards.appendChild(el('button', { class: 'card ' + (n ? c[2] : 'zero') + (state.card === key ? ' active' : ''), type: 'button',
        onclick: function () { pickCard(key); } },
        [el('span', { class: 'n', text: String(n) }), el('span', { class: 'l', text: c[1] })]));
    });
  }

  function loadBoardHighlight() {
    $('clearCard').hidden = !state.card && !state.xf;
    $('clearCard').textContent = state.xf && state.xfLabel ? 'ล้างตัวกรอง: ' + state.xfLabel : 'ล้างตัวกรองการ์ด';
    renderCards();
    renderUpcoming();
  }

  function renderBanners(list) {
    var area = clear($('bannerArea'));
    if (!list.length) return;
    var box = el('div', { class: 'banner' }, [el('strong', { text: '⚠ สถานะระบบ (เห็นเฉพาะผู้ดูแล):' })]);
    list.forEach(function (b) { box.appendChild(el('span', { text: b })); });
    area.appendChild(box);
  }

  // "อัปเดต 08:42 (5 นาทีที่แล้ว)" — ticks every minute, orange after 30 minutes.
  function renderBoardTime() {
    var box = $('boardTime');
    if (!state.boardAt) { box.textContent = ''; box.classList.remove('old'); return; }
    var mins = Math.max(0, Math.floor((Date.now() - state.boardAt) / 60000));
    var d = new Date(state.boardAt);
    var hhmm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    box.textContent = 'อัปเดต ' + hhmm + ' (' + (mins ? mins + ' นาทีที่แล้ว' : 'เมื่อสักครู่') + ')';
    box.classList.toggle('old', mins > 30);
  }

  // ---------- 7 days ahead ----------
  function upcomingMode() {
    var u = state.board && state.board.upcoming;
    if (!u || !u.days[0].team) return 'mine';
    try { return localStorage.getItem('th_upMode') === 'team' ? 'team' : 'mine'; } catch (e) { return state.upMode || 'mine'; }
  }
  function setUpcomingMode(m) {
    state.upMode = m;
    try { localStorage.setItem('th_upMode', m); } catch (e) { /* private mode: keep in memory */ }
    if (state.xf && state.xf.onDate) pickDay(state.xf.onDate); else renderUpcoming();
  }
  function dayLabel(date) {
    var d = new Date(date + 'T00:00:00Z');
    return DOW[d.getUTCDay()] + ' ' + d.getUTCDate();
  }

  function renderUpcoming() {
    var wrap = $('upcomingWrap'), u = state.board && state.board.upcoming;
    wrap.hidden = !(u && u.days && u.days.length);   // old Apps Script: no strip, nothing breaks
    if (wrap.hidden) return;
    var mode = upcomingMode(), canTeam = !!u.days[0].team;
    var tog = clear($('upToggle'));
    tog.hidden = !canTeam;
    if (canTeam) [['mine', 'ของฉัน'], ['team', 'ทั้งทีม']].forEach(function (x) {
      tog.appendChild(el('button', { type: 'button', class: 'seg-btn' + (mode === x[0] ? ' on' : ''), 'aria-pressed': String(mode === x[0]), text: x[1],
        onclick: function () { setUpcomingMode(x[0]); } }));
    });
    var strip = clear($('upStrip'));
    u.days.forEach(function (d, i) {
      var b = mode === 'team' ? d.team : d.mine;
      var who = mode === 'team' && b.busiest && b.busiest.total >= u.threshold ? b.busiest : null;
      var busy = mode === 'team' ? !!who : b.total >= u.threshold;
      var dow = new Date(d.date + 'T00:00:00Z').getUTCDay();
      var cls = 'day' + (i === 0 ? ' today' : '') + (dow === 0 || dow === 6 ? ' weekend' : '') + (busy ? ' busy' : '') +
        (b.total ? '' : ' empty') + (state.xf && state.xf.onDate === d.date ? ' active' : '');
      var tip = busy ? (who ? (who.name || 'มีคน') + ' ' + who.total + ' งาน' : 'คุณมี ' + b.total + ' งาน') : '';
      strip.appendChild(el('button', { type: 'button', class: cls, title: tip, onclick: function () { pickDay(d.date); } }, [
        el('span', { class: 'd', text: (i === 0 ? 'วันนี้ · ' : '') + dayLabel(d.date) }),
        el('span', { class: 'n', text: String(b.total) }),
        el('span', { class: 's', text: 'ครบ ' + b.due + ' · ติดตาม ' + b.followUp }),
        busy ? el('span', { class: 'w', text: '⚠ ' + tip }) : null
      ]));
    });
  }

  function pickDay(date) {
    var team = upcomingMode() === 'team';
    state.card = null; state.view = team ? 'all' : 'my';
    state.xf = { onDate: date }; state.xfLabel = dayLabel(date) + (team ? ' (ทั้งทีม)' : '');
    renderTabs(); loadBoardHighlight(); loadList();
  }

  // ---------- ภาพรวมทีม (CEO/COO) ----------
  // Every number jumps back to the task list with a matching filter.
  function goList(o) {
    state.view = o.view || 'all'; state.card = o.card || null;
    state.xf = o.xf || null; state.xfLabel = o.label || '';
    $('searchInput').value = ''; $('fStatus').value = ''; $('fPriority').value = ''; if ($('fBrand')) $('fBrand').value = '';
    $('fOwner').value = o.ownerId || '';
    renderFilterUi();
    renderTabs(); loadBoardHighlight(); loadList();
    window.scrollTo(0, 0);
  }

  function loadInsights(fresh, btn) {
    var box = clear($('insightsView'));
    var done = busy(btn, 'กำลังโหลด...');
    if (!btn) box.appendChild(el('p', { class: 'muted' }, [el('span', { class: 'spinner' }), ' กำลังโหลดภาพรวมทีม...']));
    return api('getInsights', fresh ? { fresh: true } : {}).then(function (r) {
      done();
      if (state.view !== INSIGHTS_TAB[0]) return;
      if (!r.ok) {   // never show old numbers
        state.insights = null;
        clear(box).appendChild(el('div', { class: 'error-box' }, [
          el('span', { text: 'โหลดภาพรวมทีมไม่สำเร็จ: ' + r.error.message + ' ' }),
          el('button', { class: 'btn', type: 'button', text: 'ลองใหม่', onclick: function (e) { loadInsights(true, e.currentTarget); } })]));
        return;
      }
      state.insights = r.data;
      renderInsights(r.data);
    });
  }

  function num(v, o, cls) {
    return el('button', { type: 'button', class: 'num' + (cls ? ' ' + cls : '') + (v ? '' : ' zero'), text: String(v), onclick: function () { goList(o); } });
  }
  function pctText(v) { return v === null || v === undefined ? '–' : v + '%'; }
  function bars(values, weeks, fmt) {
    var max = Math.max.apply(null, values.map(function (v) { return v || 0; }).concat([1]));
    return el('div', { class: 'bars' }, values.map(function (v, i) {
      return el('div', { class: 'bar-col' + (i === values.length - 1 ? ' now' : '') }, [
        el('span', { class: 'bv', text: v === null ? '–' : fmt(v) }),
        el('div', { class: 'bar-track' }, [el('div', { class: 'bar', style: 'height:' + (v === null ? 0 : Math.max(4, Math.round(v / max * 100))) + '%' })]),
        el('span', { class: 'bl', text: i === values.length - 1 ? 'สัปดาห์นี้' : thaiDate(weeks[i]) })]);
    }));
  }

  function tile(title, big, bigCls, sub, kids, onclick) {
    return el('div', { class: 'tile' }, [
      el('h4', { text: title }),
      el('button', { type: 'button', class: 'tile-big ' + (bigCls || ''), text: big, onclick: onclick }),
      sub ? el('p', { class: 'muted', text: sub }) : null].concat(kids || []));
  }

  function renderInsights(o) {
    var box = clear($('insightsView'));
    var sc = o.scorecard, w = o.weeks, ot = sc.onTime[3], ack = sc.ackHours[3], hy = sc.hygiene;
    var refresh = el('button', { class: 'btn btn-refresh', type: 'button', onclick: function (e) { loadInsights(true, e.currentTarget); } },
      [el('span', { class: 'ico', 'aria-hidden': 'true', text: '⟳' }), ' รีเฟรช']);
    box.appendChild(el('div', { class: 'section-head' }, [el('h2', { text: 'ภาพรวมทีม' }), refresh,
      el('span', { class: 'board-time', text: 'ข้อมูล ณ ' + fmtDate(o.generatedAt) })]));
    box.appendChild(el('p', { class: 'muted ins-note', text: 'ใช้วัดระบบและกระจายงาน ไม่ใช่จัดอันดับคน · สัปดาห์เริ่มวันจันทร์' }));

    // 1) keeping promises
    box.appendChild(el('h3', { text: 'ทีมรักษาคำสัญญาได้ดีแค่ไหน' }));
    var onTimeVals = sc.onTime.map(function (x) { return x.pct; });
    var ackVals = sc.ackHours.map(function (x) { return x.hours; });
    var hyRow = function (label, v, card) {
      return el('button', { type: 'button', class: 'hy-row', onclick: function () { goList({ card: card }); } },
        [el('span', { text: label }), el('b', { class: v !== null && v < 80 ? 'warn' : '', text: pctText(v) })]);
    };
    box.appendChild(el('div', { class: 'tiles' }, [
      tile('ปิดงานตรงเวลา', pctText(ot.pct), ot.pct !== null && ot.pct < 80 ? 'warn' : 'good',
        ot.total ? ot.onTime + ' จาก ' + ot.total + ' งานที่มี Due Date (สัปดาห์นี้)' : 'สัปดาห์นี้ยังไม่มีงานที่มี Due Date ปิด',
        [bars(onTimeVals, w, function (v) { return v + '%'; })], function () { goList({ view: 'completed' }); }),
      tile('เวลาเฉลี่ยจนกดรับทราบ', ack.hours === null ? '–' : ack.hours + ' ชม.', ack.hours !== null && ack.hours > 24 ? 'warn' : '',
        ack.n ? 'จาก ' + ack.n + ' งานที่มอบให้คนอื่น (สัปดาห์นี้)' : 'สัปดาห์นี้ยังไม่มีงานที่ถูกรับทราบ',
        [bars(ackVals, w, function (v) { return v + 'ช'; })], function () { goList({ card: 'acknowledgementPending' }); }),
      tile('งานข้อมูลครบ', pctText(hy.overall), hy.overall !== null && hy.overall < 80 ? 'warn' : 'good', 'ค่าเฉลี่ยของ 4 ข้อ', [
        el('div', { class: 'hy' }, [hyRow('มีเจ้าของ', hy.owner, 'unassigned'), hyRow('มี Next Action', hy.nextAction, 'missingNextAction'),
          hyRow('Waiting มีวันติดตาม', hy.followUp, 'missingFollowUp'), hyRow('ปิดพร้อมผลลัพธ์ (28 วัน)', hy.outcome, 'invalidClosure')])],
        function () { goList({ view: 'attention' }); }),
      tile('เลยกำหนดแต่ไม่มีคนขยับ', String(sc.overdueNoAttention), sc.overdueNoAttention ? 'bad' : 'good',
        'ไม่มีความคืบหน้าเกิน 2 วันทำการ · เป้าหมาย 0', null, function () { goList({ card: 'overdue' }); })
    ]));

    // 2) workload per person
    box.appendChild(el('h3', { text: 'ภาระงานรายคน' }));
    var maxOpen = Math.max.apply(null, o.people.map(function (r) { return r.open; }).concat([1]));
    var today = state.board && state.board.upcoming ? state.board.upcoming.days[0].date : null;
    var in7 = state.board && state.board.upcoming ? state.board.upcoming.days[6].date : null;
    var ptbl = el('table', { class: 'table ins-table' });
    ptbl.appendChild(el('thead', {}, [el('tr', {}, ['คน', 'งานเปิด', 'ครบใน 7 วัน', 'เลยกำหนด', 'รอรับทราบ', 'ไม่คืบหน้า', 'ปิดตรงเวลา (4 สัปดาห์)']
      .map(function (h) { return el('th', { text: h }); }))]));
    var pb = el('tbody');
    o.people.forEach(function (r) {
      var who = { ownerId: r.memberId };
      pb.appendChild(el('tr', { class: r.busy ? 'busy' : '' }, [
        el('td', {}, [el('div', { class: 'who' }, [el('span', { text: r.name }),
          el('span', { class: 'load', title: r.busy ? 'มีวันที่งาน ' + r.busiestDay + ' ชิ้นใน 7 วันข้างหน้า' : '' },
            [el('i', { style: 'width:' + Math.round(r.open / maxOpen * 100) + '%' })]),
          r.busy ? el('span', { class: 'busy-tag', text: '⚠ วันละ ' + r.busiestDay + ' งาน' }) : null])]),
        el('td', {}, [num(r.open, Object.assign({ card: 'open', label: r.name + ' · งานเปิด' }, who))]),
        el('td', {}, [num(r.dueIn7, Object.assign({ card: 'open', xf: today ? { dueFrom: today, dueBefore: in7 } : null, label: r.name + ' · ครบใน 7 วัน' }, who))]),
        el('td', {}, [num(r.overdue, Object.assign({ card: 'overdue' }, who), r.overdue ? 'hot' : '')]),
        el('td', {}, [num(r.ackPending, Object.assign({ card: 'acknowledgementPending' }, who), r.ackPending ? 'warn' : '')]),
        el('td', {}, [num(r.stale, Object.assign({ card: 'stale' }, who), r.stale ? 'warn' : '')]),
        el('td', {}, [el('button', { type: 'button', class: 'num', text: pctText(r.onTime4w), onclick: function () { goList(Object.assign({ view: 'completed' }, who)); } })])
      ]));
    });
    ptbl.appendChild(pb);
    box.appendChild(el('div', { class: 'table-scroll' }, [ptbl]));
    box.appendChild(el('p', { class: 'muted', text: 'แถบหลังชื่อ = งานเปิดเทียบคนที่มากที่สุด · สีแดง = มีวันที่งาน ≥ 3 ชิ้นใน 7 วันข้างหน้า' }));

    // 3) clients to watch
    box.appendChild(el('h3', { text: 'ลูกค้าที่ต้องจับตา' }));
    if (!o.brands.length) {
      box.appendChild(el('p', { class: 'muted ok-line', text: '✓ ไม่มีลูกค้าที่มีความเสี่ยงตอนนี้' }));
    } else {
      var btbl = el('table', { class: 'table ins-table' });
      btbl.appendChild(el('thead', {}, [el('tr', {}, ['Brand', 'ความเสี่ยง', 'งานเปิด', 'เลยกำหนด', 'ถึงวันติดตาม', 'ครบใน 7 วัน', 'ค้างนานสุด']
        .map(function (h) { return el('th', { text: h }); }))]));
      var bb = el('tbody');
      o.brands.forEach(function (b) {
        var nm = b.name || 'Brand';
        var xf = function (extra) { return Object.assign({ brandId: b.brandId }, extra || {}); };
        bb.appendChild(el('tr', {}, [
          el('td', { text: nm }),
          el('td', {}, [el('span', { class: 'risk ' + b.risk, text: b.risk === 'high' ? 'สูง' : 'กลาง' })]),
          el('td', {}, [num(b.open, { card: 'open', xf: xf(), label: nm })]),
          el('td', {}, [num(b.overdue, { card: 'overdue', xf: xf(), label: nm }, b.overdue ? 'hot' : '')]),
          el('td', {}, [num(b.followUpDue, { card: 'followUpDue', xf: xf(), label: nm }, b.followUpDue ? 'warn' : '')]),
          el('td', {}, [num(b.dueIn7, { card: 'open', xf: xf(today ? { dueFrom: today, dueBefore: in7 } : null), label: nm + ' · ครบใน 7 วัน' })]),
          el('td', {}, [num(b.oldestDays + ' วัน', { xf: xf(), label: nm }, b.oldestDays > 14 ? 'warn' : '')])
        ]));
      });
      btbl.appendChild(bb);
      box.appendChild(el('div', { class: 'table-scroll' }, [btbl]));
    }
  }

  // ---------- Inbox badge (notification style) ----------
  // Old Apps Script without inboxNew: fall back to the total, as before.
  function inboxBadge() {
    var b = state.board;
    if (!b || !b.canTriage) return 0;
    return typeof b.inboxNew === 'number' ? b.inboxNew : (b.cards.inbox || 0);
  }
  function markInboxSeen() {
    if (!state.board || !state.board.canTriage || !inboxBadge()) return;
    state.board.inboxNew = 0;          // clear right away; the server keeps it cleared
    renderTabs(); renderCards();
    api('markInboxSeen', {}, null, { quiet: true });
  }

  // ---------- auto update ----------
  // Every minute while the page is visible, ask whether anything changed
  // (one cache read on the server). If so, reload board + list in place.
  // Never while a task or the capture form is open: then right after it closes.
  var POLL_MS = 60000;
  // Hidden = this tab is hidden, or the Hub has put this page aside while
  // another menu is open (QW-6: the frame is kept, display:none).
  function pageHidden() {
    if (document.hidden) return true;
    try { var f = window.frameElement; return !!(f && f.getClientRects().length === 0); } catch (e) { return false; }
  }
  function formOpen() { return !$('drawer').hidden || !$('captureModal').hidden; }
  function checkForChanges() {
    if (!state.me || !state.version || pageHidden() || state.polling === false) return;
    api('getVersion', {}, null, { quiet: true }).then(function (r) {
      if (!r.ok) { if (r.error && r.error.code === 'VALIDATION') state.polling = false; return; } // old Apps Script
      if (r.data.version === state.version) return;
      state.version = r.data.version;
      if (formOpen()) { state.stale = true; return; }
      autoRefresh();
    });
  }
  function autoRefresh() {
    state.stale = false;
    var before = state.board ? (state.board.cards.inbox || 0) : null;
    var y = window.scrollY;
    loadBoard().then(function () {
      var after = state.board ? (state.board.cards.inbox || 0) : null;
      if (before !== null && after > before && state.board.canTriage) toast('มีงานใหม่เข้า Inbox ' + (after - before) + ' งาน');
      if (state.view === 'inbox' && !state.card) markInboxSeen();   // already looking at it
    });
    var p = loadList();
    if (p && p.then) p.then(function () { window.scrollTo(0, y); });
  }
  function afterFormClosed() { if (state.stale) autoRefresh(); }

  // ---------- list ----------
  // Tab badges (counts are tasks, never flags; the server applies who may see what):
  //  ต้องจัดการ = tasks in that tab · งานของฉัน = handed to me, not acknowledged yet.
  function loadMyNewCount() {
    api('listTasks', { view: 'my', card: 'acknowledgementPending', pageSize: 1 }, null, { quiet: true }).then(function (r) {
      if (!r.ok) return;
      state.myNew = r.data.total || 0;
      renderTabs();
    });
    api('listTasks', { view: 'attention', pageSize: 1 }, null, { quiet: true }).then(function (r) {
      if (!r.ok) return;
      state.attentionCount = r.data.total || 0;
      renderTabs();
    });
  }

  // ---------- which tab opens ----------
  // CEO/COO start on ต้องจัดการ, everyone else on งานของฉัน. A tab the person
  // picks is remembered for this browser tab, so a refresh keeps it.
  function defaultView() {
    return 'my';   // งานของฉัน is the first tab for everyone (COO 2026-12-15)
  }
  function canInsights() {
    if (state.board) return !!state.board.canInsights;
    return ((state.me && state.me.permissions) || []).indexOf('summary.team') !== -1;
  }
  function initialView() {
    var v = store.get('view');
    if (v === INSIGHTS_TAB[0] && canInsights()) return v;
    return TABS.some(function (t) { return t[0] === v; }) ? v : defaultView();
  }
  function chooseView(v) {
    state.view = v; state.card = null; state.xf = null; $('searchInput').value = '';
    store.set('view', v);
    if (v === 'inbox') markInboxSeen();
    renderTabs(); loadBoardHighlight(); loadList();
  }

  function inboxDirect() { return !!(state.board && state.board.canTriage && ((state.board.cards.inbox || 0) > 0 || state.view === 'inbox')); }
  function tabBadge(k) { return k === 'attention' ? (state.attentionCount || 0) : k === 'inbox' ? inboxBadge() : k === 'my' ? (state.myNew || 0) : 0; }
  function renderTabs() {
    var tabs = clear($('tabs'));
    var direct = inboxDirect();
    MAIN_TABS.forEach(function (t) {
      if (t[0] === 'inbox' && !direct) return;
      var n = tabBadge(t[0]);
      tabs.appendChild(el('button', { class: 'tab' + (state.view === t[0] && !state.card ? ' active' : ''), type: 'button',
        onclick: function () { chooseView(t[0]); } },
        [t[0] === 'delegated' ? el('span', {}, [el('span', { class: 'lbl-full', text: t[1] }), el('span', { class: 'lbl-short', text: 'มอบหมาย' })]) : el('span', { text: t[1] })]
          .concat(n ? [el('span', { class: 'badge', text: String(n) })] : [])));
    });
    // เพิ่มเติม: Inbox (when not a direct tab and the person may triage) · ทั้งหมด · ปิดแล้ว.
    var more = MORE_TABS.filter(function (t) { return t[0] !== 'inbox' || (!direct && state.board && state.board.canTriage); });
    var inMore = !state.card && more.some(function (t) { return t[0] === state.view; });
    var moreN = more.some(function (t) { return t[0] === 'inbox'; }) ? inboxBadge() : 0;
    var wrap = el('div', { class: 'more-wrap' });
    var btn = el('button', { class: 'tab tab-more' + (inMore ? ' active' : ''), type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false' },
      [el('span', { text: 'เพิ่มเติม' })].concat(moreN ? [el('span', { class: 'badge', text: String(moreN) })] : []).concat([el('span', { class: 'chev', 'aria-hidden': 'true', text: '▾' })]));
    var menu = el('div', { class: 'more-menu', role: 'menu', hidden: 'hidden' });
    more.forEach(function (t) {
      var n = t[0] === 'inbox' ? inboxBadge() : 0;
      menu.appendChild(el('button', { class: 'more-item' + (!state.card && state.view === t[0] ? ' on' : ''), type: 'button', role: 'menuitem',
        onclick: function () { chooseView(t[0]); } }, [el('span', { text: t[1] })].concat(n ? [el('span', { class: 'badge', text: String(n) })] : [])));
    });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    });
    wrap.appendChild(btn); wrap.appendChild(menu); tabs.appendChild(wrap);
    // ภาพรวมทีม is a management view, not a list filter: its own button on the right.
    if (canInsights()) {
      tabs.appendChild(el('button', { class: 'tab tab-insights' + (state.view === INSIGHTS_TAB[0] ? ' active' : ''), type: 'button',
        onclick: function () { chooseView(INSIGHTS_TAB[0]); } }, [el('span', {}, [el('span', { class: 'lbl-full', text: INSIGHTS_TAB[1] }), el('span', { class: 'lbl-short', text: 'ทีม' })])]));
    }
  }
  document.addEventListener('click', function () {
    var m = document.querySelector('.more-menu'); if (m && !m.hidden) { m.hidden = true; var b = document.querySelector('.tab-more'); if (b) b.setAttribute('aria-expanded', 'false'); }
  });

  // ---------- UX-04: filter panel, active chips, hidden-work warning, sorting ----------
  var PRI_RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
  function sortMode() { return $('fSort') ? $('fSort').value : 'due'; }
  // 'due' = the server's order. Tier order (needs action → doing → waiting) is applied after this and always wins.
  function sortList(tasks) {
    var m = sortMode();
    if (m === 'due') return tasks;
    var idx = tasks.map(function (t, i) { return { t: t, i: i }; });
    idx.sort(function (a, b) {
      if (m === 'priority') { var d = (PRI_RANK[a.t.priority] != null ? PRI_RANK[a.t.priority] : 2) - (PRI_RANK[b.t.priority] != null ? PRI_RANK[b.t.priority] : 2); if (d) return d; return a.i - b.i; }
      var ca = a.t.createdAt || '', cb = b.t.createdAt || ''; if (ca !== cb) return ca < cb ? 1 : -1; return a.i - b.i;
    });
    return idx.map(function (x) { return x.t; });
  }
  function selLabel(id) { var s = $(id); return s.value ? s.options[s.selectedIndex].text : ''; }
  function activeFilters() {
    var out = [];
    [['fStatus', 'สถานะ'], ['fPriority', 'Priority'], ['fOwner', 'ผู้รับผิดชอบ'], ['fBrand', 'แบรนด์']].forEach(function (x) {
      if ($(x[0]).value) out.push({ id: x[0], label: x[1] + ': ' + selLabel(x[0]) });
    });
    if (sortMode() !== 'due') out.push({ id: 'fSort', label: 'เรียง: ' + $('fSort').options[$('fSort').selectedIndex].text });
    return out;
  }
  function renderFilterUi() {
    var act = activeFilters(), chips = clear($('activeChips'));
    $('fpCount').hidden = !act.length; $('fpCount').textContent = String(act.length);
    chips.hidden = !act.length;
    if (!act.length) return;
    chips.appendChild(el('span', { class: 'muted', text: 'กำลังใช้:' }));
    act.forEach(function (a) {
      chips.appendChild(el('button', { class: 'chip', type: 'button', title: 'เอาออก', 'aria-label': 'เอา ' + a.label + ' ออก',
        onclick: function () { $(a.id).value = a.id === 'fSort' ? 'due' : ''; loadList(); } }, [el('span', { text: a.label }), el('b', { text: '×' })]));
    });
    chips.appendChild(el('button', { class: 'link-btn', type: 'button', text: 'ล้างทั้งหมด', onclick: clearAllFilters }));
  }
  function clearAllFilters() { ['fStatus', 'fPriority', 'fOwner', 'fBrand'].forEach(function (id) { $(id).value = ''; }); $('fSort').value = 'due'; loadList(); }
  function setPanel(open) {
    $('fPanel').hidden = !open; $('fpShade').hidden = !open; $('fpBtn').setAttribute('aria-expanded', String(open));
  }
  // Filters must never hide work that needs action without saying so: compare with the same list, unfiltered.
  function checkHidden(shown) {
    var bar = $('warnBar'), mine = ++state.hiddenSeq;
    bar.hidden = true;
    var f = filters();
    if (!['status', 'priority', 'ownerId', 'brandId'].some(function (k) { return f[k]; })) return;
    if ($('searchInput').value.trim().length >= 2) return;
    var xf = state.xf ? { onDate: state.xf.onDate } : null;
    api('listTasks', { view: state.view, card: state.card, filters: xf || {}, pageSize: 100 }, null, { quiet: true }).then(function (r) {
      if (!r.ok || mine !== state.hiddenSeq) return;
      var ids = {}; shown.forEach(function (t) { ids[t.taskId] = true; });
      var n = r.data.tasks.filter(function (t) { return !ids[t.taskId] && (t.flags || []).some(function (x) { return NEEDS_ACTION.indexOf(x) !== -1; }); }).length;
      if (!n) return;
      clear(bar).appendChild(document.createTextNode('ตัวกรองกำลังซ่อนงานที่ต้องจัดการ ' + n + ' งาน · '));
      bar.appendChild(el('button', { class: 'link-btn', type: 'button', text: 'ล้างตัวกรองเพื่อดูทั้งหมด', onclick: clearAllFilters }));
      bar.hidden = false;
    });
  }

  function filters() {
    var f = {};
    if ($('fStatus').value) f.status = $('fStatus').value === 'Waiting:client' ? 'Waiting' : $('fStatus').value;
    if ($('fPriority').value) f.priority = $('fPriority').value;
    if ($('fOwner').value) f.ownerId = $('fOwner').value;
    if ($('fBrand') && $('fBrand').value) f.brandId = $('fBrand').value;
    if (state.xf) Object.keys(state.xf).forEach(function (k) { f[k] = state.xf[k]; });
    return f;
  }

  function loadList(keepRows) {
    // ภาพรวมทีม replaces the board, filters and list.
    var ins = state.view === INSIGHTS_TAB[0];
    ['boardSection', 'filtersBar', 'listInfo', 'taskList'].forEach(function (id) { $(id).hidden = ins; });
    $('insightsView').hidden = !ins;
    if (ins) return loadInsights(false);
    var q = $('searchInput').value.trim();
    var list = $('taskList');
    if (keepRows !== true) clear(list);
    clear($('listInfo')).appendChild(el('span', { class: 'spinner' }));
    $('listInfo').appendChild(document.createTextNode(' กำลังโหลด...'));
    list.classList.add('is-loading');
    var p = q.length >= 2 ? api('searchTasks', { q: q }) : api('listTasks', { view: state.view, card: state.card, filters: filters(), pageSize: 100 });
    // Brand names for the tags; the list still shows if the brand list fails.
    var names = loadBrands().then(fillBrandFilter, function () {});
    return Promise.all([p, names]).then(function (all) { var r = all[0];
      clear(list);
      list.classList.remove('is-loading');
      if (!r.ok) { $('listInfo').textContent = 'โหลดรายการไม่สำเร็จ: ' + r.error.message; return; }
      var tasks = r.data.tasks, total = r.data.total;
      // "Waiting — เฉพาะรอลูกค้า" is a screen filter (the server already narrowed to Waiting).
      if ($('fStatus').value === 'Waiting:client') { tasks = tasks.filter(function (t) { return t.waitingOnClient; }); total = tasks.length; }
      tasks = sortList(tasks);
      renderFilterUi(); checkHidden(tasks);
      $('listInfo').textContent = tasks.length ? ((total || tasks.length) + ' รายการ') : 'ไม่มีงานในมุมมองนี้';
      var allBrands = !$('fBrand').value && q.length < 2;
      $('groupBrand').hidden = !allBrands;
      $('expandAll').hidden = true;
      $('groupBrand').classList.toggle('on', groupOn());
      $('groupBrand').setAttribute('aria-pressed', groupOn() ? 'true' : 'false');
      if (allBrands && groupOn() && tasks.length) {
        var gs = groupByBrand(tasks);
        $('listInfo').textContent += ' · ' + gs.length + ' กลุ่ม';
        var open = openGroups();
        $('expandAll').hidden = false;
        var allOpen = gs.every(function (g) { return open[g.id || '_']; });
        $('expandAll').textContent = allOpen ? 'ย่อทั้งหมด' : 'ขยายทั้งหมด';
        state.groupIds = gs.map(function (g) { return g.id || '_'; });
        gs.forEach(function (g) {
          var k = g.id || '_', isOpen = !!open[k];
          var rows = el('div', { class: 'brand-rows' }, tierSort(g.tasks).map(taskRow));
          rows.hidden = !isOpen;
          var head = el('button', { class: 'brand-grp' + (isOpen ? ' open' : ''), type: 'button', 'aria-expanded': isOpen ? 'true' : 'false',
            onclick: function () {
              var o = openGroups(); o[k] = !o[k]; if (!o[k]) delete o[k];
              store.set('openGroups', o);
              rows.hidden = !o[k]; head.classList.toggle('open', !!o[k]); head.setAttribute('aria-expanded', o[k] ? 'true' : 'false');
              $('expandAll').textContent = state.groupIds.every(function (x) { return o[x]; }) ? 'ย่อทั้งหมด' : 'ขยายทั้งหมด';
            } }, [el('span', { class: 'chev', text: isOpen ? '▾' : '▸' }), brandTag(g.id), el('span', { class: 'n', text: g.tasks.length + ' งาน' })]);
          head.addEventListener('click', function () { head.querySelector('.chev').textContent = head.classList.contains('open') ? '▾' : '▸'; });
          list.appendChild(head); list.appendChild(rows);
        });
      } else if (q.length >= 2 || state.view === 'completed' || state.view === 'inbox') tasks.forEach(function (t) { list.appendChild(taskRow(t)); });
      else renderTiered(list, tasks);
    });
  }

  function flagChips(flags) {
    return (flags || []).filter(function (f) { return FLAG_LABELS[f] && f !== 'unassigned'; /* the row already says ยังไม่มีเจ้าของ */ }).map(function (f) {
      return el('span', { class: 'flag' + (HOT_FLAGS.indexOf(f) !== -1 ? ' hot' : ''), text: (HOT_FLAGS.indexOf(f) !== -1 ? '⚠ ' : '') + FLAG_LABELS[f] });
    });
  }

  // ---------- Thai dates (Asia/Bangkok) ----------
  var TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  function bkkDay(v) {            // 'YYYY-MM-DD' of a date or datetime, Bangkok calendar
    if (!v) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    var ms = Date.parse(v);
    return isNaN(ms) ? '' : new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
  }
  function bkkTime(v) { var ms = Date.parse(v); return isNaN(ms) ? '' : new Date(ms + 7 * 3600000).toISOString().slice(11, 16); }
  function thaiDate(day, withYear) {
    if (!day) return '';
    var y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)), d = Number(day.slice(8, 10));
    return d + ' ' + TH_MONTHS[m - 1] + (withYear ? ' ' + (y + 543) : '');
  }
  function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

  // Right side of a row: Due (main) + when it was created and how long ago (quiet).
  function rowDates(t) {
    var due = bkkDay(t.dueDate);
    var made = bkkDay(t.createdAt), today = bkkDay(new Date().toISOString());
    var closed = t.status === 'Done' || t.status === 'Cancelled';
    var age = made ? daysBetween(made, today) : null;
    var madeText = !made ? '' : age === 0 ? 'สร้างวันนี้ ' + bkkTime(t.createdAt)
      : 'สร้าง ' + thaiDate(made, made.slice(0, 4) !== today.slice(0, 4)) + (closed ? '' : ' · ' + age + ' วัน');
    return el('span', { class: 'right' }, [
      el('span', { class: 'due' + (due ? '' : ' none'), text: due ? 'Due ' + thaiDate(due, true) : 'ไม่มี Due' }),
      madeText ? el('span', { class: 'made', title: t.createdAt ? 'สร้างเมื่อ ' + thaiDate(made, true) + ' ' + bkkTime(t.createdAt) : '', text: madeText }) : null]);
  }

  // Brand in front of the name; no brand = internal GEM work (COO 2026-12-10).
  function brandTag(id) {
    return el('span', { class: 'btag ' + (id ? 'b' + brandHue(id) : 'none'), text: id ? (brandName(id) || 'แบรนด์') : 'ภายใน' });
  }
  // Each brand keeps one of 8 colours: same id → same colour for everyone (no stored setting).
  function brandHue(id) {
    var h = 0, k = String(id);
    for (var i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
    return h % 8;
  }
  // "ทุกแบรนด์" + toggle on: rows grouped under a brand header (internal last, brands A→Z).
  function groupByBrand(tasks) {
    var map = {}, order = [];
    tasks.forEach(function (t) {
      var k = t.brandId || '';
      if (!map[k]) { map[k] = []; order.push(k); }
      map[k].push(t);
    });
    order.sort(function (a, b) {
      if (!a) return 1; if (!b) return -1;
      return (brandName(a) || '').localeCompare(brandName(b) || '', 'th');
    });
    return order.map(function (k) { return { id: k, tasks: map[k] }; });
  }
  function openGroups() { var o = store.get('openGroups'); return o && typeof o === 'object' ? o : {}; }
  function groupOn() { return store.get('groupBrand') !== false; }

  // UX-03: title first, Next Action second, one quiet supporting line, ONE top flag (all flags: in the task view).
  // Task ID / created date / age / status chip moved out of the row (hover title + task view).
  var TOP_FLAG_ORDER = ['overdue', 'unacknowledged', 'staleInbox', 'invalidClosure', 'missingFollowUp', 'clientEscalate', 'clientStalled',
    'dueToday', 'followUpDue', 'acknowledgementPending', 'clientLate', 'clientChase', 'missingNextAction', 'stale', 'ownerInactive',
    'editedOutsideHub', 'possibleDuplicate', 'waitingClient'];
  var NEEDS_ACTION = ['overdue', 'dueToday', 'followUpDue', 'stale', 'staleInbox', 'acknowledgementPending', 'unacknowledged', 'missingNextAction',
    'missingFollowUp', 'invalidClosure', 'ownerInactive', 'clientChase', 'clientLate', 'clientEscalate', 'clientStalled'];
  function shownFlags(flags) { return (flags || []).filter(function (f) { return FLAG_LABELS[f] && f !== 'unassigned'; }); }
  // The flag of the card that is open comes first, so the row says why it is in this list.
  function topFlag(flags) {
    var f = shownFlags(flags);
    if (!f.length) return null;
    if (state.card && f.indexOf(state.card) !== -1) return state.card;
    for (var i = 0; i < TOP_FLAG_ORDER.length; i++) if (f.indexOf(TOP_FLAG_ORDER[i]) !== -1) return TOP_FLAG_ORDER[i];
    return f[0];
  }
  function tierOf(t) {
    var needs = (t.flags || []).some(function (f) { return NEEDS_ACTION.indexOf(f) !== -1; });
    return needs ? 0 : t.status === 'Waiting' ? 2 : 1;
  }
  var TIERS = ['ต้องจัดการก่อน', 'กำลังทำ', 'กำลังรอ'];
  function shortDate(day) { var y = new Date().getFullYear(); return thaiDate(day, Number(day.slice(0, 4)) !== y); }
  // Owner = thin person icon + nickname (no initial-letter circle: the first letter of a Thai name says nothing).
  function personIcon() {
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'pi'); svg.setAttribute('aria-hidden', 'true');
    var c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '12'); c.setAttribute('cy', '8'); c.setAttribute('r', '4');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M4 21c1-4.5 4.5-6 8-6s7 1.5 8 6');
    svg.appendChild(c); svg.appendChild(p); return svg;
  }
  function ownerLabel(name) { return name ? el('span', { class: 'own' }, [personIcon(), name]) : el('span', { class: 'own none', text: 'ยังไม่มีเจ้าของ' }); }

  function taskRow(t) {
    var due = bkkDay(t.dueDate), fu = bkkDay(t.followUpDate), today = bkkDay(new Date().toISOString());
    // "ลูกค้าเป็นผู้ทำ" has its own badge, so the plain ⏳ flag is not repeated as the top flag.
    var rowFlags = t.waitingOnClient ? (t.flags || []).filter(function (f) { return f !== 'waitingClient'; }) : t.flags;
    rowFlags = (rowFlags || []).filter(function (f) { return f !== 'overdue' && f !== 'dueToday'; });
    var tf = topFlag(rowFlags), all = shownFlags(rowFlags), more = all.length - (tf ? 1 : 0);
    var closed = t.status === 'Done' || t.status === 'Cancelled';
    var late = !closed && due && due < today, dueNow = !closed && due === today;
    var urgentPri = t.priority === 'High' || t.priority === 'Urgent';
    var sub = [brandTag(t.brandId),
      // In งานของฉัน every row is mine: say nothing (an unowned task would still be flagged, but that cannot be in this tab).
      state.view === 'my' && !state.card && t.ownerName ? null : ownerLabel(t.ownerName),
      fu && !closed ? el('span', { class: 'fu', text: 'ติดตาม ' + shortDate(fu) }) : null,
      ['Inbox', 'Waiting', 'Done', 'Cancelled'].indexOf(t.status) !== -1 ? el('span', { class: 'st', text: t.status }) : null,
      t.clientVisible ? el('span', { class: 'client-pill', text: 'ลูกค้าเห็น' }) : null,
      urgentPri ? el('span', { class: 'flag hot', text: 'ด่วน' }) : null,
      t.waitingOnClient && !closed ? el('span', { class: 'client-wait', title: t.waitingFor ? 'รอ: ' + t.waitingFor : 'ลูกค้าเป็นผู้ทำ', text: 'รอลูกค้า' }) : null,
      tf ? el('span', { class: 'flag' + (HOT_FLAGS.indexOf(tf) !== -1 ? ' hot' : ''), title: all.map(function (f) { return FLAG_LABELS[f]; }).join(' · '),
        text: FLAG_LABELS[tf] }) : null,
      more > 0 ? el('span', { class: 'more-flags', title: all.map(function (f) { return FLAG_LABELS[f]; }).join(' · '), text: '+' + more }) : null];
    return el('button', { class: 'task', type: 'button', title: t.taskId, onclick: function () { openTask(t.taskId, t.pageId); } }, [
      el('span', { class: 'subj' }, [document.createTextNode(t.subject)]),
      el('span', { class: 'due' + (late ? ' late' : dueNow ? ' now' : '') + (due ? '' : ' none'), title: due ? 'ครบ ' + shortDate(due) : '', text: !due ? 'ไม่มี Due' : late ? 'เลย ' + daysBetween(due, today) + ' วัน' : dueNow ? 'วันนี้' : shortDate(due) }),
      t.nextAction ? el('span', { class: 'nx', text: t.nextAction }) : null,
      el('span', { class: 'meta' }, sub)
    ]);
  }
  // Stable order by urgency tier; headers only when the list is not grouped by brand.
  function tierSort(tasks) {
    return tasks.map(function (t, i) { return { t: t, i: i, k: tierOf(t) }; })
      .sort(function (a, b) { return a.k - b.k || a.i - b.i; }).map(function (x) { return x.t; });
  }
  function renderTiered(list, tasks) {
    var sorted = tierSort(tasks), last = -1, count = [0, 0, 0];
    sorted.forEach(function (t) { count[tierOf(t)]++; });
    sorted.forEach(function (t) {
      var k = tierOf(t);
      if (k !== last) {
        last = k;
        list.appendChild(el('div', { class: 'tier t' + k }, [el('i', { class: 'td' }), el('b', { text: TIERS[k] }), el('span', { text: count[k] + ' งาน' })]));
      }
      list.appendChild(taskRow(t));
    });
  }

  // ---------- drawer ----------
  function openTask(taskId, pageId) {
    $('drawer').hidden = false; $('drawerShade').hidden = false;
    $('dTaskId').textContent = taskId;
    var body = clear($('drawerBody'));
    body.appendChild(el('p', { class: 'muted' }, [el('span', { class: 'spinner' }), ' กำลังโหลด...']));
    api('getTask', pageId ? { taskId: taskId, pageId: pageId } : { taskId: taskId }).then(function (r) {
      clear(body);
      if (!r.ok) { body.appendChild(el('div', { class: 'error-box', text: r.error.message })); return; }
      state.current = r.data.task;
      renderDrawer(r.data.task);
    });
  }

  // Unsaved edits in the drawer: the drawer's fields are snapshotted the
  // first time the person focuses one (after any async filling is done), and
  // compared again on close. A save re-renders the drawer, which clears it.
  function drawerFields() {
    return Array.prototype.map.call($('drawerBody').querySelectorAll('input, select, textarea'), function (f) {
      return f.type === 'checkbox' || f.type === 'radio' ? String(f.checked) : f.value;
    }).join('\u0001');
  }
  function drawerDirty() { return state.drawerSnap != null && drawerFields() !== state.drawerSnap; }
  // ✕ / Esc: ask before throwing away edits. Clicking outside never closes.
  function requestCloseDrawer() {
    if ($('drawer').hidden) return;
    if (drawerDirty() && !confirm('มีการแก้ไขที่ยังไม่ได้บันทึก — ปิดและทิ้งการแก้ไขไหม?')) return;
    closeDrawer();
  }
  function closeDrawer() { state.drawerSnap = null; var was = !$('drawer').hidden; $('drawer').hidden = true; $('drawerShade').hidden = true; state.current = null; if (was) afterFormClosed(); }

  // Called by the parent page (Content Planner's modal, embed=1 mode) before
  // it tears the iframe down -- same unsaved-edit guard as the drawer's own
  // close button, so closing from outside can't silently drop typed notes.
  // Returns true if it's safe to close now (either nothing was dirty, or the
  // user confirmed discarding it).
  window.embedRequestClose = function () {
    if (embeddedCreate && !$('captureModal').hidden) {
      if ($('captureSubmit').disabled) {
        toast('กำลังบันทึกงาน — รอให้เสร็จก่อนปิด', true);
        return false;
      }
      if (state.captureDirty && !confirm('มีงานที่ยังไม่ได้บันทึก — ปิดและทิ้งการแก้ไขไหม?')) return false;
      closeCapture();
    }
    if (drawerDirty() && !confirm('มีการแก้ไขที่ยังไม่ได้บันทึก — ปิดและทิ้งการแก้ไขไหม?')) return false;
    closeDrawer();
    return true;
  };

  function memberName(id) { var m = state.members.filter(function (x) { return x.id === id; })[0]; return m ? m.name : '—'; }

  // Next Action is the focus of the task view; one-line inline edit (single field, saved on its own).
  function nextActionBlock(t, closed) {
    var box = el('div', { class: 'nx-focus' + (t.nextAction ? '' : ' empty') });
    function show() {
      clear(box);
      box.appendChild(el('div', { class: 'nx-head' }, [el('span', { class: 'nx-label', text: 'Next Action' })]));
      box.appendChild(el('div', { class: 'nx-text', text: t.nextAction || (closed ? '—' : 'ยังไม่มี Next Action — ระบุสิ่งที่ต้องทำต่อ') }));
      if (t.can.write && !closed) box.firstChild.appendChild(el('button', { class: 'link-btn nx-edit', type: 'button', text: t.nextAction ? 'แก้ไข' : '+ เพิ่ม', onclick: edit }));
    }
    function edit() {
      clear(box);
      var inp = el('input', { type: 'text', maxlength: 500, 'aria-label': 'Next Action', placeholder: 'ขั้นตอนถัดไปที่ต้องทำ' });
      inp.value = t.nextAction || '';
      var save = el('button', { class: 'btn btn-primary', type: 'button', text: 'บันทึก' });
      var cancel = el('button', { class: 'btn btn-ghost', type: 'button', text: 'ยกเลิก', onclick: show });
      save.addEventListener('click', function () {
        var v = inp.value.trim();
        if (!v) { toast('Next Action ต้องไม่ว่าง', true); inp.focus(); return; }
        if (v === (t.nextAction || '')) { show(); return; }
        var done = busy(save, 'กำลังบันทึก...');
        write('updateTask', { taskId: t.taskId, nextAction: v, expectedVersion: t.version }, 'Next Action ' + t.taskId).then(function (r) { done(); afterWrite(r); });
      });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
      box.appendChild(el('div', { class: 'nx-head' }, [el('span', { class: 'nx-label', text: 'Next Action' })]));
      box.appendChild(inp); box.appendChild(el('div', { class: 'nx-btns' }, [save, cancel]));
      inp.focus();
    }
    show();
    return box;
  }
  // Due and Follow-up are different questions ("when is it due" vs "when do I check again"): never one merged field.
  function datesRow(t, closed) {
    var today = bkkDay(new Date().toISOString()), due = bkkDay(t.dueDate), fu = bkkDay(t.followUpDate);
    function cell(label, day, cls) { return el('div', { class: 'dcell' }, [el('span', { class: 'dl', text: label }), el('span', { class: 'dv ' + (day ? cls : 'none'), text: day ? thaiDate(day, true) + (label === 'Due Date' && cls === 'late' ? ' · เลย ' + daysBetween(day, today) + ' วัน' : '') : '—' })]); }
    return el('div', { class: 'dates' }, [
      cell('Due Date', due, !closed && due && due < today ? 'late' : !closed && due === today ? 'now' : ''),
      cell('Follow-up', fu, !closed && fu && fu <= today ? 'now' : '')]);
  }

  function renderDrawer(t) {
    state.drawerSnap = null;
    var body = clear($('drawerBody'));
    // UX-05: action-first. Title → who/what → Next Action (the focus) → waiting box → Due vs Follow-up → actions → details (folded).
    var closedNow = t.status === 'Done' || t.status === 'Cancelled';
    body.appendChild(el('h2', {}, [document.createTextNode(t.subject)]));
    body.appendChild(el('div', { class: 'meta' }, [el('span', { class: 'status ' + t.status.replace(' ', ''), text: t.status }),
      ownerLabel(t.ownerName),
      t.brandId ? brandTag(t.brandId) : null, t.clientVisible ? el('span', { class: 'client-pill', text: 'ลูกค้าเห็น' }) : null, t.priority === 'High' || t.priority === 'Urgent' ? el('span', { class: 'flag hot', text: 'ด่วน' }) : null].concat(flagChips((t.flags || []).filter(function (f) { return f !== 'overdue' && f !== 'dueToday'; })))));
    body.appendChild(nextActionBlock(t, closedNow));
    // Client is the one to act: say so right at the top (no need to open รอติดตาม to find out).
    if (t.waitingOnClient && t.status !== 'Done' && t.status !== 'Cancelled') {
      var need = bkkDay(t.followUpDate);
      body.appendChild(el('div', { class: 'client-box' }, [
        el('b', { text: 'ลูกค้าเป็นผู้ทำ' }),
        el('span', { text: t.waitingFor ? 'รอ: ' + t.waitingFor : 'รอให้ลูกค้าดำเนินการ' }),
        need ? el('span', { class: 'need', text: 'ต้องการภายใน ' + thaiDate(need, true) }) : null]));
    } else if (t.status === 'Waiting') {
      var fu0 = bkkDay(t.followUpDate);
      body.appendChild(el('div', { class: 'client-box plain' }, [
        el('b', { text: 'กำลังรอ' }), el('span', { text: t.waitingFor ? 'รอ: ' + t.waitingFor : 'ยังไม่ได้ระบุว่ารออะไร' }),
        fu0 ? el('span', { class: 'need', text: 'ติดตาม ' + thaiDate(fu0, true) }) : null]));
    }
    body.appendChild(datesRow(t, closedNow));
    if (t.flags.indexOf('editedOutsideHub') !== -1) body.appendChild(el('div', { class: 'banner', text: 'งานนี้ถูกแก้ใน Notion โดย ' + (t.editedBy || 'ไม่ทราบ') + ' — ตรวจแล้วกด "ยืนยันการตรวจ" ด้านล่าง' }));
    var closed = t.status === 'Done' || t.status === 'Cancelled';
    var v = t.version, id = t.taskId;
    // Big status bar right under the title: one tap opens just that form (mock: drawer redesign).
    if (t.can.acknowledge) body.appendChild(el('button', { class: 'btn btn-primary sbtn sbtn-ack', type: 'button', text: 'รับทราบงานนี้', onclick: function (e) { var done = busy(e.currentTarget, 'กำลังบันทึก...'); write('acknowledgeTask', { taskId: id }, 'รับทราบ ' + id).then(function (r) { done(); afterWrite(r); }); } }));
    var panels = [];
    if (t.can.write && !closed) panels = [
      ['prog', '', 'อัปเดตงาน', formGroup('อัปเดตความคืบหน้า', [['note', 'textarea', 'สิ่งที่ทำไปแล้ว (นับเป็นความคืบหน้า)'], ['nextAction', 'input', 'Next Action ถัดไป (ไม่บังคับ)', t.nextAction]],
        'บันทึกความคืบหน้า', function (d) { var data = { taskId: id, note: d.note }; if (d.nextAction !== t.nextAction) data.nextAction = d.nextAction; if (t.status !== 'In Progress') data.status = 'In Progress'; return ['updateProgress', data]; })],
      ['wait', '', 'รอติดตาม', formGroup('รอติดตาม (Waiting)', [['waitingFor', 'input', 'รออะไร / รอใคร', t.waitingFor], ['followUpDate', 'date', 'วันติดตาม (ถ้ารอลูกค้า = วันที่ต้องการ)', t.followUpDate], ['waitingOnClient', 'check', 'ลูกค้าเป็นผู้ทำ (ลูกค้าเห็นว่าต้องส่งอะไร)', t.waitingOnClient, !t.brandId], ['note', 'input', 'note (ไม่บังคับ)']],
        'บันทึกเป็นรอติดตาม', function (d) { return ['setWaiting', { taskId: id, waitingFor: d.waitingFor, followUpDate: d.followUpDate, waitingOnClient: d.waitingOnClient === true, note: d.note || undefined, expectedVersion: v }]; })],
      ['done', '', 'เสร็จแล้ว', formGroup('ปิดงาน', [['completionNote', 'textarea', 'ผลลัพธ์ของงาน (บังคับ)']],
        'ปิดงาน (Done)', function (d) { return ['completeTask', { taskId: id, completionNote: d.completionNote, expectedVersion: v }]; })],
      ['more', '⋯', '', formGroup('ยกเลิกงาน', [['reason', 'textarea', 'เหตุผลที่ยกเลิก (บังคับ)']],
        'ยกเลิกงาน', function (d) { return ['cancelTask', { taskId: id, reason: d.reason, expectedVersion: v }]; }, true)]
    ];
    else if (t.can.write && closed) panels = [['reopen', '↺', 'เปิดงานใหม่', formGroup('เปิดงานใหม่', [['reason', 'textarea', 'เหตุผลที่เปิดใหม่']],
      'เปิดงานใหม่', function (d) { return ['reopenTask', { taskId: id, reason: d.reason, expectedVersion: v }]; })]];
    panels.forEach(function (p) {
      if (p[0] === 'prog' && t.status !== 'In Progress') p[3].insertBefore(el('p', { class: 'hint', text: 'บันทึกแล้ว สถานะจะเปลี่ยนเป็น In Progress (กำลังทำ)' }), p[3].lastChild);
      if (p[0] === 'wait') { var di = p[3].querySelector('input[type=date]'); if (di) di.parentNode.parentNode.insertBefore(quickDates(di), di.parentNode.nextSibling); }
    });
    if (panels.length) {
      var bar = el('div', { class: 'sbar' + (closed ? ' closed' : '') }), slot = el('div', { class: 'spanel' });
      panels.forEach(function (p) {
        p[3].hidden = true;
        var b = el('button', { class: 'btn sbtn sbtn-' + p[0], type: 'button', title: p[0] === 'more' ? 'ตัวเลือกอื่น (ยกเลิกงาน)' : p[2], 'aria-expanded': 'false' },
          [el('span', { class: 'ic', text: p[1] })].concat(p[2] ? [el('span', { text: p[2] })] : []));
        b.addEventListener('click', function () {
          var open = p[3].hidden;
          panels.forEach(function (q) { q[3].hidden = true; q[4].classList.remove('on'); q[4].setAttribute('aria-expanded', 'false'); });
          if (open) { p[3].hidden = false; b.classList.add('on'); b.setAttribute('aria-expanded', 'true'); var f = p[3].querySelector('textarea,input'); if (f) f.focus(); }
        });
        p.push(b); bar.appendChild(b); slot.appendChild(p[3]);
      });
      body.appendChild(el('div', { class: 'sbar-wrap' }, [bar, slot]));
    }
    var kv = el('dl', { class: 'kv' });
    var brandDd = el('dd', { text: t.brandId ? (brandName(t.brandId) || '…') : '—' });
    if (t.brandId && !brandName(t.brandId)) loadBrands().then(function () { brandDd.textContent = brandName(t.brandId) || '—'; }, function () { brandDd.textContent = '—'; });
    kv.appendChild(el('dt', { text: 'แบรนด์' })); kv.appendChild(brandDd);
    if (t.projectId) {
      // Project name from the open-projects list; a closed project still gets the Notion link.
      var projLink = el('a', { href: notionUrl(t.projectId), target: '_blank', rel: 'noopener noreferrer', text: projectName(t.projectId) || 'เปิดใน Notion' });
      if (!projectName(t.projectId)) loadProjects().then(function () { var n = projectName(t.projectId); if (n) projLink.textContent = n; }, function () {});
      kv.appendChild(el('dt', { text: 'Project' })); kv.appendChild(el('dd', {}, [projLink, document.createTextNode(' ↗')]));
    }
    kv.appendChild(el('dt', { text: 'ลูกค้าเห็น' }));
    kv.appendChild(el('dd', { class: t.clientVisible ? 'cv-yes' : '', text: t.clientVisible ? 'ใช่ — แสดงในลิงก์ Content Planner ของแบรนด์' : 'ไม่' }));
    [['ผู้รับผิดชอบ', t.ownerName || '—'], ['มอบหมายโดย', t.assignedByName || '—'], ['สร้างโดย', t.createdByName || '—'],
      ['สร้างเมื่อ', t.createdAt ? thaiDate(bkkDay(t.createdAt), true) + ' ' + bkkTime(t.createdAt) : '—'],
      ['Priority', t.priority], ['Task Type', t.taskType || '—'], ['รายละเอียด', t.context || '—'],
      ['รับทราบเมื่อ', fmtDate(t.acknowledgedAt)], ['ความคืบหน้าล่าสุด', fmtDate(t.lastProgressAt)], ['ผลลัพธ์ / เหตุผล', t.completionNote || '—']
    ].forEach(function (x) { kv.appendChild(el('dt', { text: x[0] })); kv.appendChild(el('dd', { text: x[1] })); });
    var info = el('details', { class: 'fold more-info' }, [el('summary', { text: 'รายละเอียดเพิ่มเติม' }), kv]);
    if (t.url) info.appendChild(el('a', { href: t.url, target: '_blank', rel: 'noopener noreferrer', text: 'เปิดใน Notion (อ่านอย่างเดียว)' }));
    body.appendChild(info);

    if (t.can.write && !closed) {
      var more = el('details', { class: 'more-edit' }, [el('summary', { text: 'แก้ไข — มอบหมาย · แบรนด์ · วันที่ · รายละเอียด' })]);
      more.appendChild(editForm(t));
      body.appendChild(more);
    }
    if (t.can.write && t.flags.indexOf('editedOutsideHub') !== -1) body.appendChild(formGroup('ยืนยันการตรวจการแก้ใน Notion', [['note', 'input', 'ตรวจแล้ว เห็นว่า…']],
      'ยืนยันการตรวจ', function (d) { return ['updateTask', { taskId: id, markReviewed: true, note: d.note, expectedVersion: v }]; }));

    var pn = t.progressNotes || [];
    var notes = el('details', { class: 'fold notes' }, [el('summary', { text: 'ประวัติความคืบหน้า (' + pn.length + ')' })]);
    pn.slice().reverse().forEach(function (n) { notes.appendChild(el('p', { text: n })); });
    if (!pn.length) notes.appendChild(el('p', { text: 'ยังไม่มี' }));
    body.appendChild(notes);
  }

  // One-tap follow-up dates (Bangkok calendar): พรุ่งนี้ / อีก 3 วัน / สัปดาห์หน้า (next Monday).
  function quickDates(input) {
    var today = bkkDay(new Date().toISOString());
    function plus(n) { var d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    var dow = new Date(today + 'T00:00:00Z').getUTCDay();
    var chips = [['พรุ่งนี้', plus(1)], ['อีก 3 วัน', plus(3)], ['สัปดาห์หน้า', plus(((8 - dow) % 7) || 7)]].map(function (c) {
      var b = el('button', { class: 'chip', type: 'button', text: c[0], title: thaiDate(c[1], true) });
      b.addEventListener('click', function () { input.value = c[1]; input.dispatchEvent(new Event('input', { bubbles: true })); sync(); });
      return b;
    });
    function sync() { chips.forEach(function (b, i) { b.classList.toggle('on', input.value === [plus(1), plus(3), plus(((8 - dow) % 7) || 7)][i]); }); }
    input.addEventListener('change', sync); sync();
    return el('div', { class: 'quick-dates' }, chips);
  }

  function group(title, kids) { return el('div', { class: 'action-group' }, [el('h4', { text: title })].concat(kids)); }

  function formGroup(title, fields, btnLabel, build, danger) {
    var inputs = {};
    var kids = fields.map(function (f) {
      if (f[1] === 'check') {
        var cbx = el('input', { type: 'checkbox' }); cbx.checked = !!f[3]; cbx.disabled = !!f[4];
        inputs[f[0]] = cbx;
        return el('label', { class: 'check-row' }, [cbx, el('span', { text: ' ' + f[2] })]);
      }
      var inp = f[1] === 'textarea' ? el('textarea', { rows: 2, placeholder: f[2], maxlength: 2000 }) : el('input', { type: f[1] === 'date' ? 'date' : 'text', placeholder: f[2], maxlength: 2000 });
      if (f[3]) inp.value = f[3];
      if (f[0] === 'context' && f[1] === 'textarea') {
        inp.classList.add('edit-context');
        inp.setAttribute('aria-label', f[2]);
        inp.addEventListener('input', function () { fitEditContext(inp); });
      }
      inputs[f[0]] = inp;
      return f[1] === 'date' ? el('label', { text: f[2] }, [inp]) : inp;
    });
    var btn = el('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), type: 'button', text: btnLabel });
    btn.addEventListener('click', function () {
      var d = {}; Object.keys(inputs).forEach(function (k) { d[k] = inputs[k].type === 'checkbox' ? inputs[k].checked : inputs[k].value.trim(); });
      var call = build(d);
      var done = busy(btn, 'กำลังบันทึก...');
      write(call[0], call[1], btnLabel + ' ' + state.current.taskId).then(function (r) { done(); afterWrite(r); });
    });
    return group(title, kids.concat([btn]));
  }

  function fitEditContext(input) {
    input.style.height = 'auto';
    input.style.height = (input.scrollHeight + 2) + 'px';
  }

  // One edit form, one Save: only the fields that changed are sent. Behind it the Hub still
  // calls one action per kind (details / due date / assign) and chains the version between them.
  function editForm(t) {
    var orig = { ownerId: t.ownerId || '', brandId: t.brandId || '', clientVisible: !!t.clientVisible,
      dueDate: (t.dueDate || '').slice(0, 10), subject: t.subject || '', nextAction: t.nextAction || '', context: t.context || '' };
    function field(label, ctl) { return el('label', { text: label }, [ctl]); }
    var owner = el('select', {}, [opt('', '— เลือกผู้รับผิดชอบ —')].concat(state.members.map(function (m) { return opt(m.id, m.name); })));
    owner.value = orig.ownerId;
    var brand = el('select', {}, [opt('', 'กำลังโหลด...')]); brand.disabled = true;
    var cv = el('input', { type: 'checkbox' }); cv.checked = orig.clientVisible;
    var cvLab = el('label', { class: 'client-visible' }, [el('span', { class: 'cv-box' }, [cv, el('span', { class: 'cv-text', text: 'ให้ลูกค้าเห็น' }), el('small', { class: 'cv-hint', text: '(เลือกแบรนด์ก่อน)' })])]);
    var due = el('input', { type: 'date' }); due.value = orig.dueDate;
    var reason = el('input', { type: 'text', placeholder: 'เหตุผลที่เลื่อน (ไม่บังคับ)', maxlength: 500 });
    var reasonRow = el('label', { text: 'เหตุผลที่เปลี่ยน Due Date' }, [reason]); reasonRow.hidden = true;
    var subject = el('input', { type: 'text', maxlength: 500 }); subject.value = orig.subject;
    var next = el('input', { type: 'text', maxlength: 500 }); next.value = orig.nextAction;
    var ctx = el('textarea', { rows: 2, maxlength: 2000, class: 'edit-context' }); ctx.value = orig.context;
    ctx.addEventListener('input', function () { fitEditContext(ctx); });
    var cnt = el('span', { class: 'edit-count' }), msg = el('div', { class: 'edit-result', hidden: true });
    var save = el('button', { class: 'btn btn-primary', type: 'button', text: 'บันทึกการแก้ไข' });
    var reset = el('button', { class: 'btn', type: 'button', text: 'ยกเลิกการแก้' });
    var brandReady = false;
    function cvSync() { var on = !!brand.value; cv.disabled = !on; if (!on) cv.checked = false; cvLab.classList.toggle('is-disabled', !on); }
    function changes() {
      var c = {};
      if (owner.value && owner.value !== orig.ownerId) c.owner = true;
      if (brandReady && (brand.value !== orig.brandId || cv.checked !== orig.clientVisible)) c.brand = true;
      if (due.value !== orig.dueDate) c.due = true;
      if (subject.value.trim() !== orig.subject) c.subject = true;
      if (next.value.trim() !== orig.nextAction) c.next = true;
      if (ctx.value.trim() !== orig.context) c.context = true;
      return c;
    }
    var marks = [[owner, 'owner'], [brand, 'brand'], [cv, 'brand'], [due, 'due'], [subject, 'subject'], [next, 'next'], [ctx, 'context']];
    function refresh() {
      var c = changes(), n = Object.keys(c).length;
      marks.forEach(function (m) { (m[0].parentNode.classList.contains('cv-box') ? m[0].parentNode : m[0]).classList.toggle('changed', !!c[m[1]]); });
      reasonRow.hidden = !c.due;
      save.disabled = !n; reset.disabled = !n;
      cnt.textContent = n ? '● แก้ ' + n + ' รายการ' : 'ยังไม่ได้แก้อะไร';
    }
    [owner, brand, cv, due, subject, next, ctx].forEach(function (x) { x.addEventListener('input', refresh); x.addEventListener('change', refresh); });
    brand.addEventListener('change', cvSync);
    loadBrands().then(function (items) {
      clear(brand).appendChild(opt('', '— ไม่ระบุ —'));
      items.forEach(function (i) { brand.appendChild(opt(i.id, i.name)); });
      brand.value = orig.brandId; brand.disabled = false; brandReady = true; cvSync(); refresh();
    }, function () { clear(brand).appendChild(opt('', 'โหลดรายการแบรนด์ไม่สำเร็จ')); });
    reset.addEventListener('click', function () {
      owner.value = orig.ownerId; brand.value = orig.brandId; cv.checked = orig.clientVisible; due.value = orig.dueDate; reason.value = '';
      subject.value = orig.subject; next.value = orig.nextAction; ctx.value = orig.context; cvSync(); refresh(); msg.hidden = true;
    });
    save.addEventListener('click', function () {
      var c = changes();
      if (c.subject && !subject.value.trim()) { toast('หัวข้องานต้องไม่ว่าง', true); subject.focus(); return; }
      var ver = t.version, steps = [];
      if (c.subject || c.next || c.context || c.brand) {
        var d = { taskId: t.taskId };
        if (c.subject) d.subject = subject.value.trim();
        if (c.next) d.nextAction = next.value.trim();
        if (c.context) d.context = ctx.value.trim();
        if (c.brand) { d.brandId = brand.value; d.clientVisible = !!(brand.value && cv.checked); }
        var names = [c.subject && 'หัวข้อ', c.next && 'Next Action', c.context && 'รายละเอียด', c.brand && 'แบรนด์/ลูกค้าเห็น'].filter(Boolean).join(', ');
        steps.push({ names: names, keys: ['subject', 'next', 'context', 'brand'], action: 'updateTask', data: d });
      }
      if (c.due) steps.push({ names: 'Due Date', keys: ['due'], action: 'changeDueDate', data: { taskId: t.taskId, date: due.value || null, reason: reason.value.trim() || undefined } });
      if (c.owner) steps.push({ names: 'ผู้รับผิดชอบ', keys: ['owner'], action: 'assignTask', data: { taskId: t.taskId, ownerId: owner.value } });
      var done = busy(save, 'กำลังบันทึก...'); reset.disabled = true;
      var ok = [], failed = [], last = null;
      (function run(i) {
        if (i >= steps.length || failed.length) {
          done(); msg.hidden = false; clear(msg);
          if (ok.length) msg.appendChild(el('div', { class: 'ok', text: '✓ บันทึกแล้ว: ' + ok.join(', ') }));
          if (failed.length) msg.appendChild(el('div', { class: 'bad', text: '✗ ไม่สำเร็จ: ' + failed.join(' ') }));
          if (failed.length) { msg.appendChild(el('div', { class: 'hint', text: 'ช่องที่ไม่สำเร็จยังค้างอยู่ แก้แล้วกดบันทึกอีกครั้ง' })); if (last) { loadBoard(); loadList(); } refresh(); }
          else if (last) afterWrite(last);
          return;
        }
        var st = steps[i]; st.data.expectedVersion = ver;
        write(st.action, st.data, 'แก้ ' + st.names + ' ' + t.taskId).then(function (r) {
          if (r && r.ok) { ok.push(st.names); last = r; if (r.data && r.data.task) { ver = r.data.task.version; orig = origAfter(st, r.data.task); } run(i + 1); }
          else { failed.push(st.names + ' — ' + ((r && r.error && r.error.message) || 'ไม่สำเร็จ')); run(i + 1); }
        });
      })(0);
    });
    // After a step succeeds its fields are the new baseline, so a retry only resends what still differs.
    function origAfter(st, nt) {
      var o = Object.assign({}, orig);
      if (st.action === 'updateTask') { o.subject = nt.subject || ''; o.nextAction = nt.nextAction || ''; o.context = nt.context || ''; o.brandId = nt.brandId || ''; o.clientVisible = !!nt.clientVisible; }
      if (st.action === 'changeDueDate') o.dueDate = (nt.dueDate || '').slice(0, 10);
      if (st.action === 'assignTask') o.ownerId = nt.ownerId || '';
      return o;
    }
    var form = el('div', { class: 'edit-form' }, [
      el('div', { class: 'row' }, [field('ผู้รับผิดชอบ', owner), field('แบรนด์', brand)]), cvLab,
      el('div', { class: 'row' }, [field('Due Date', due), reasonRow]),
      field('หัวข้อ', subject), field('Next Action', next), field('รายละเอียด', ctx), msg,
      el('div', { class: 'edit-bar' }, [cnt, el('span', { class: 'edit-btns' }, [reset, save])])]);
    refresh();
    return form;
  }

  // ---------- quick capture ----------
  // "+ New Task" has two modes: พิมพ์เอง (this form) and ให้ AI อ่าน (task-hub-capture.js,
  // shown only to people with the Meeting Agent tick).
  function setCaptureMode(mode) {
    if (!$('capMode')) return; // an older task-hub.html still in the browser cache
    var ai = mode === 'ai' && !!window.THCapture && THCapture.available();
    $('captureForm').hidden = ai; $('aiPane').hidden = !ai;
    Array.prototype.forEach.call($('capMode').children, function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === (ai ? 'ai' : 'form')); });
    if (ai) THCapture.show(); else if (window.THCapture) THCapture.hide();
  }
  // D-048: "+ New Task" opens ให้ AI อ่าน by default and remembers each person's last tab.
  function lastCaptureMode() {
    try { return localStorage.getItem('th_capMode') === 'form' ? 'form' : 'ai'; } catch (e) { return state.capMode || 'ai'; }
  }
  function rememberCaptureMode(m) {
    state.capMode = m;
    try { localStorage.setItem('th_capMode', m); } catch (e) { /* private mode: keep in memory */ }
  }

  function openCapture(prefill) {
    if ($('capMode')) $('capMode').hidden = embeddedCreate || !(window.THCapture && THCapture.available());
    // A deep link from the Content Planner (?new=1&brand=…) fills the typed form, so open that.
    var fromLink = !!(prefill && typeof prefill.brand === 'string');
    var f = $('captureForm');
    f.reset();
    state.captureDirty = false;
    f.priority.value = 'Normal'; // reset() would fall back to the first option (Low)
    state.prefillBrand = (prefill && prefill.brand) || '';
    syncClientVisible();
    $('captureMsg').textContent = '';
    $('captureModal').hidden = false;
    ensureLookups();
    setCaptureMode(fromLink ? 'form' : lastCaptureMode());
    if (!$('captureForm').hidden) f.subject.focus();
  }
  // "ให้ลูกค้าเห็น" only works with a brand: the Content Planner shows tasks per brand.
  function syncClientVisible() {
    var f = $('captureForm'), on = !!f.brandId.value;
    f.clientVisible.disabled = !on;
    if (!on) f.clientVisible.checked = false;
    $('cvLabel').classList.toggle('is-disabled', !on);
    // "ลูกค้าเป็นผู้ทำ" also needs a brand; it forces client-visible and asks what we need from them.
    f.waitingOnClient.disabled = !on;
    if (!on) f.waitingOnClient.checked = false;
    $('cwLabel').classList.toggle('is-disabled', !on);
    var cw = on && f.waitingOnClient.checked;
    if (cw) { f.clientVisible.checked = true; }
    f.clientVisible.disabled = !on || cw;
    $('cwAskRow').hidden = !cw;
  }
  function closeCapture() {
    var was = !$('captureModal').hidden;
    if (was && window.THCapture && THCapture.busy()) { toast('AI กำลังทำงานอยู่ — รอให้เสร็จก่อนปิด', true); return; }
    var left = was && window.THCapture && THCapture.left ? THCapture.left() : 0;
    if (left) {
      // D-067: when the draft is saved nothing is lost — say so; otherwise keep the strong warning.
      var saved = window.THCapture.draftSaved && THCapture.draftSaved();
      var msg = saved
        ? 'ยังมีงานที่ AI อ่านมา ' + left + ' รายการที่ยังไม่ได้สร้าง — บันทึกเป็นร่างไว้แล้ว เปิดต่อได้ภายหลังที่แท็บ "ให้ AI อ่าน" → "ร่างที่ยังไม่ยืนยัน" ปิดเลยไหม?'
        : 'ยังมีงานที่ AI อ่านมา ' + left + ' รายการที่ยังไม่ได้สร้าง และร่างยังไม่ถูกบันทึก (กำลังบันทึกหรือบันทึกไม่สำเร็จ) — ปิดตอนนี้งานเหล่านี้อาจหายไป ปิดเลยไหม?';
      if (!window.confirm(msg)) return;
    }
    $('captureModal').hidden = true; if (was) afterFormClosed();
  }

  function notifyPlanner(type, message) {
    window.parent.postMessage({ type: type, message: message || '' }, location.origin);
  }

  function submitCapture(ev) {
    ev.preventDefault();
    var f = $('captureForm');
    var subject = f.subject.value.trim();
    if (!subject) { $('captureMsg').textContent = 'ต้องระบุหัวข้องาน'; f.subject.focus(); return; }
    var data = { subject: subject };
    ['ownerId', 'dueDate', 'followUpDate', 'context', 'nextAction', 'priority', 'taskType', 'brandId', 'sourceRef'].forEach(function (k) {
      var v = f[k].value.trim(); if (v) data[k] = v;
    });
    if (data.priority === 'Normal') delete data.priority;
    if (data.brandId && f.clientVisible.checked) data.clientVisible = true;
    if (data.brandId && f.waitingOnClient.checked) {
      var ask = f.waitingFor.value.trim();
      if (!ask || !data.followUpDate || !data.ownerId) { $('captureMsg').textContent = 'ลูกค้าเป็นผู้ทำ: ต้องระบุผู้รับผิดชอบฝั่งเรา, สิ่งที่ต้องการจากลูกค้า และวันที่ต้องการ (Follow-up)'; return; }
      data.waitingOnClient = true; data.waitingFor = ask; data.clientVisible = true;
    }
    var done = busy($('captureSubmit'), 'กำลังบันทึก...');
    $('captureMsg').textContent = '';
    write('createTask', data, 'งานใหม่: ' + subject.slice(0, 40)).then(function (r) {
      done();
      if (r.ok) { if (!embeddedCreate) { closeCapture(); afterWrite(r); } }
      else $('captureMsg').textContent = r.error.message + (r.error.retryable ? ' — ดูแถบ "รอยืนยัน" ด้านบนเพื่อลองใหม่ (ไม่สร้างซ้ำ)' : '');
    });
  }

  // Brand: ready-to-pick dropdown with the full list, loaded once per page
  // (same as the Capacity Board create-task form). Company is filled in by the
  // server from the brand; Project is not asked for.
  var LOOKUP_FIELDS = { brands: 'brandId' };
  function fillLookup(type, items) {
    var sel = $('captureForm')[LOOKUP_FIELDS[type]];
    var keep = sel.value;
    clear(sel).appendChild(opt('', '— ไม่ระบุ —'));
    items.forEach(function (i) { sel.appendChild(opt(i.id, i.name)); });
    sel.disabled = false;
    if (keep) sel.value = keep;
    if (type === 'brands' && state.prefillBrand) {
      var want = String(state.prefillBrand).trim().toLowerCase();
      var hit = items.filter(function (i) { return i.id === state.prefillBrand || i.name.trim().toLowerCase() === want; })[0];
      if (hit) sel.value = hit.id;
      state.prefillBrand = '';
    }
    if (type === 'brands') syncClientVisible();
  }
  function loadBrands() {
    state.lookups = state.lookups || {};
    if (state.lookups.brands) return Promise.resolve(state.lookups.brands);
    // A link that names a brand (?brand=) may name one just created: ask the server.
    var kept = (state.prefillBrand || deepLink.get('brand')) ? null : lookupCached('brands');
    if (kept) { state.lookups.brands = kept; return Promise.resolve(kept); }
    if (!state.brandsP) {
      state.brandsP = api('lookup', { type: 'brands' }).then(function (r) {
        state.brandsP = null;
        if (!r.ok) throw r.error;
        state.lookups.brands = r.data.items;
        lookupKeep('brands', r.data.items);
        return r.data.items;
      });
    }
    return state.brandsP;
  }
  function fillBrandFilter(items) {
    var sel = $('fBrand');
    if (!sel || sel.options.length > 2) return;
    items.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'th'); }).forEach(function (b) { sel.appendChild(opt(b.id, b.name)); });
  }
  function loadProjects() {
    state.lookups = state.lookups || {};
    if (state.lookups.projects) return Promise.resolve(state.lookups.projects);
    var kept = lookupCached('projects');
    if (kept) { state.lookups.projects = kept; return Promise.resolve(kept); }
    if (!state.projectsP) {
      state.projectsP = api('lookup', { type: 'projects' }).then(function (r) {
        state.projectsP = null;
        if (!r.ok) throw r.error;
        state.lookups.projects = r.data.items;
        lookupKeep('projects', r.data.items);
        return r.data.items;
      });
    }
    return state.projectsP;
  }
  function projectName(id) {
    var p = ((state.lookups && state.lookups.projects) || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.name : '';
  }
  function notionUrl(id) { return 'https://www.notion.so/' + String(id).replace(/-/g, ''); }
  function brandName(id) {
    var b = ((state.lookups && state.lookups.brands) || []).filter(function (x) { return x.id === id; })[0];
    return b ? b.name : '';
  }
  function ensureLookups() {
    state.lookups = state.lookups || {};
    Object.keys(LOOKUP_FIELDS).forEach(function (type) {
      if (state.lookups[type]) { fillLookup(type, state.lookups[type]); return; }
      var sel = $('captureForm')[LOOKUP_FIELDS[type]];
      clear(sel).appendChild(opt('', 'กำลังโหลด...'));
      sel.disabled = true;
      loadBrands().then(function (items) { fillLookup(type, items); }, function () {
        clear(sel).appendChild(opt('', 'โหลดรายการไม่สำเร็จ — เปิดฟอร์มใหม่เพื่อลองอีกครั้ง')); sel.disabled = false;
      });
    });
  }
  // ---------- boot ----------
  function fillStatic() {
    STATUSES.forEach(function (s) { $('fStatus').appendChild(opt(s, s)); if (s === 'Waiting') $('fStatus').appendChild(opt('Waiting:client', 'Waiting — เฉพาะรอลูกค้า')); });
    PRIORITIES.forEach(function (p) { $('fPriority').appendChild(opt(p, p)); $('captureForm').priority.appendChild(opt(p, p)); });
    $('captureForm').priority.value = 'Normal';
    TASK_TYPES.forEach(function (t) { $('captureForm').taskType.appendChild(opt(t, t)); });
  }

  function loadMembers() {
    var kept = lookupCached('members');
    var got = kept ? Promise.resolve({ ok: true, data: { items: kept } }) : api('lookup', { type: 'members' });
    return got.then(function (r) {
      if (!r.ok) return;
      state.members = r.data.items;
      if (!kept) lookupKeep('members', r.data.items);
      var own = $('captureForm').ownerId, fo = $('fOwner');
      state.members.forEach(function (m) { own.appendChild(opt(m.id, m.name)); fo.appendChild(opt(m.id, m.name)); });
    });
  }

  // Logged in, but the admin has not ticked Task Hub for this person
  // (me.tools comes from the central access list; old logins have none).
  function noAccess(me) {
    return !!me && !me.isAdmin && Array.isArray(me.tools) && me.tools.indexOf('taskhub') === -1;
  }

  function showNoAccess() {
    $('mainView').hidden = true; $('userArea').hidden = false; $('loginView').hidden = false;
    $('meName').textContent = state.me ? state.me.nickname : '';
    clear($('gsiButton'));
    $('loginMsg').textContent = 'บัญชีนี้ยังไม่มีสิทธิ์ใช้ Task Hub — ติดต่อผู้ดูแลระบบให้ติ๊กสิทธิ์ที่หน้า "จัดการผู้ใช้"';
  }

  function start() {
    state.me = store.get('me');
    if (noAccess(state.me)) { showNoAccess(); return; }
    $('loginView').hidden = true; $('mainView').hidden = false; $('userArea').hidden = false;
    $('meName').textContent = state.me ? state.me.nickname : '';
    state.view = initialView();
    renderTabs();
    loadMembers();
    reconcilePending().then(function () { loadBoard(); loadList(); });
    handleDeepLink();
  }

  // task-hub.html?new=1&brand=<name|id> opens the new-task form with the brand
  // picked (used by the Content Planner's "+ เพิ่ม"); ?task=<Task ID> opens a task.
  function handleDeepLink() {
    var q = new URLSearchParams(location.search);
    var task = q.get('task'), isNew = q.get('new') === '1', brand = q.get('brand') || '', subject = (q.get('subject') || '').slice(0, 500);
    if (!task && !isNew) return;
    ['task', 'new', 'brand', 'subject'].forEach(function (k) { q.delete(k); });
    var rest = q.toString();
    try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch (e) { /* ignore */ }
    if (isNew) { openCapture({ brand: brand }); if (subject) $('captureForm').subject.value = subject; }
    else if (/^[A-Za-z0-9-]{1,40}$/.test(task)) openTask(task);
  }

  // Report height to the Hub (mobile auto-height protocol used by other tools).
  function reportHeight() {
    if (window.parent === window) return;
    window.parent.postMessage({ ninaHubResize: true, height: document.documentElement.scrollHeight }, '*');
  }

  document.addEventListener('DOMContentLoaded', function () {
    var backToHub = $('backToHub');
    if (backToHub) backToHub.hidden = window.parent !== window || !(navigator.standalone || window.matchMedia('(display-mode: standalone)').matches);
    $('envBadge').hidden = ENV !== 'staging';
    if (!API_URL) { $('loginView').hidden = false; $('loginMsg').textContent = 'ยังไม่ได้ตั้งค่า API URL สำหรับ ' + ENV + ' (ดู GEM_Task_Hub_API/SETUP.md)'; return; }
    fillStatic();
    if (window.parent === window && window.matchMedia('(max-width: 680px)').matches) $('app').appendChild($('logoutBtn'));
    $('logoutBtn').addEventListener('click', logout);
    $('newTaskBtn').addEventListener('click', openCapture);
    function cancelCapture() {
      if (embeddedCreate) notifyPlanner('ninaTaskCaptureClose');
      else closeCapture();
    }
    $('captureCancel').addEventListener('click', cancelCapture);
    // Guarded: a cached older task-hub.html has no AI tab elements; the page must still work.
    if ($('capClose')) $('capClose').addEventListener('click', closeCapture);
    if ($('capMode')) $('capMode').addEventListener('click', function (e) { var b = e.target.closest('[data-mode]'); if (b) { rememberCaptureMode(b.getAttribute('data-mode')); setCaptureMode(b.getAttribute('data-mode')); } });
    if (window.THCapture && $('aiPane')) THCapture.init({
      session: function () { return store.get('session'); },
      me: function () { return state.me; },
      members: function () { return state.members || []; },
      toast: toast, busy: busy, netBusy: netBusy, api: api, uuid: uuid,
      onCreated: function () { loadBoard(); loadList(); },
      close: closeCapture
    });
    $('captureForm').addEventListener('submit', submitCapture);
    $('captureForm').addEventListener('input', function () { state.captureDirty = true; });
    $('captureForm').addEventListener('change', function () { state.captureDirty = true; });
    $('drawerClose').addEventListener('click', requestCloseDrawer);
    // pointerdown too: Safari doesn't focus a checkbox/select when it's clicked.
    ['focusin', 'pointerdown'].forEach(function (ev) {
      $('drawerBody').addEventListener(ev, function () { if (state.drawerSnap == null && state.current) state.drawerSnap = drawerFields(); }, true);
    });
    $('drawerBody').addEventListener('toggle', function (e) {
      if (!e.target.open || !e.target.matches('.more-edit')) return;
      var input = e.target.querySelector('.edit-context');
      if (input) fitEditContext(input);
    }, true);
    $('refreshBtn').addEventListener('click', function () {
      var done = busy($('refreshBtn'), 'กำลังโหลด...');
      Promise.all([loadBoard(), loadList(true)]).then(done, done);
    });
    $('clearCard').addEventListener('click', function () { state.card = null; state.xf = null; state.view = store.get('view') || defaultView(); $('fOwner').value = ''; renderTabs(); loadBoardHighlight(); loadList(); });
    setInterval(renderBoardTime, 60000);
    setInterval(checkForChanges, POLL_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checkForChanges(); });
    window.addEventListener('ninaHubShown', checkForChanges);   // back from another Hub menu
    $('expandAll').addEventListener('click', function () {
      var o = openGroups(), all = (state.groupIds || []).every(function (x) { return o[x]; }), n = {};
      if (!all) (state.groupIds || []).forEach(function (x) { n[x] = true; });
      store.set('openGroups', n); loadList(true);
    });
    $('groupBrand').addEventListener('click', function () { store.set('groupBrand', !groupOn()); loadList(); });
    ['fStatus', 'fPriority', 'fOwner', 'fBrand', 'fSort'].forEach(function (id) { if ($(id)) $(id).addEventListener('change', loadList); });
    $('fpBtn').addEventListener('click', function (e) { e.stopPropagation(); setPanel($('fPanel').hidden); });
    $('fpDone').addEventListener('click', function () { setPanel(false); });
    $('fpShade').addEventListener('click', function () { setPanel(false); });
    $('fpClear').addEventListener('click', clearAllFilters);
    document.addEventListener('click', function (e) { if (!$('fPanel').hidden && !$('fPanel').contains(e.target) && e.target !== $('fpBtn')) setPanel(false); });
    var t; $('searchInput').addEventListener('input', function () { clearTimeout(t); t = setTimeout(loadList, 400); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (!$('fPanel').hidden) { setPanel(false); return; } if (!$('captureModal').hidden) cancelCapture(); requestCloseDrawer(); } });
    if (window.ResizeObserver) new ResizeObserver(reportHeight).observe(document.body);
    $('captureForm').brandId.addEventListener('change', syncClientVisible);
    $('captureForm').waitingOnClient.addEventListener('change', syncClientVisible);
    // Another tab signed in or out: follow it.
    window.addEventListener('storage', function (e) {
      if (e.key !== 'th_session') return;
      if (!e.newValue && state.me) signedOut('ออกจากระบบแล้ว (จากอีกแท็บ)');
      else if (e.newValue && !state.me && !$('loginView').hidden) start();
    });
    if (store.get('session')) start(); else showLogin();
  });
})();
