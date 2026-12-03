// GEM Task Hub — frontend (no framework). Talks only to the Task Hub API.
// Rules: render with textContent only; credentials in POST body only;
// never show "saved" until the API returns ok with a Task ID.
(function () {
  'use strict';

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
    invalidClosure: 'ปิดงานไม่มีผลลัพธ์', editedOutsideHub: 'ถูกแก้ใน Notion', possibleDuplicate: 'อาจซ้ำ'
  };
  var HOT_FLAGS = ['overdue', 'unacknowledged', 'staleInbox', 'invalidClosure', 'missingFollowUp'];
  var CARDS = [
    ['open', 'งานเปิดอยู่', ''], ['overdue', 'เลยกำหนด', 'alert'], ['dueToday', 'ครบวันนี้', 'warn'],
    ['waiting', 'รออยู่', ''], ['followUpDue', 'ถึงวันติดตาม', 'warn'], ['stale', 'ไม่มีความคืบหน้า', 'warn'],
    ['inbox', 'Inbox', ''], ['staleInbox', 'Inbox ค้าง', 'alert'], ['unassigned', 'ยังไม่มีเจ้าของ', 'warn'],
    ['acknowledgementPending', 'รอรับทราบ', 'warn'], ['unacknowledged', 'ไม่รับทราบเกินกำหนด', 'alert'],
    ['missingNextAction', 'ไม่มี Next Action', 'warn'], ['missingFollowUp', 'Waiting ไม่ครบ', 'alert'],
    ['invalidClosure', 'ปิดไม่มีผลลัพธ์', 'alert'], ['editedOutsideHub', 'แก้ใน Notion', 'warn']
  ];
  var TEAM_COLS = [['open', 'เปิด'], ['overdue', 'เลยกำหนด'], ['dueToday', 'ครบวันนี้'], ['waiting', 'รอ'],
    ['followUpDue', 'ติดตาม'], ['stale', 'ไม่คืบหน้า'], ['unacknowledged', 'ไม่รับทราบ']];
  var TABS = [['my', 'งานของฉัน'], ['delegated', 'ที่ฉันมอบหมาย'], ['attention', 'ต้องดูแล'], ['inbox', 'Inbox'],
    ['waiting', 'Waiting & Follow-up'], ['all', 'ทั้งหมด'], ['completed', 'ปิดแล้ว (7 วัน)']];
  var STATUSES = ['Inbox', 'Open', 'In Progress', 'Waiting', 'Done', 'Cancelled'];
  var PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];
  var TASK_TYPES = ['Client Commitment', 'Follow-up', 'Coordination', 'Internal Management', 'Decision Required', 'Business Opportunity', 'Other'];

  var state = { me: null, view: 'my', card: null, members: [], board: null, current: null };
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

  // ---------- session (sessionStorage: per tab, cleared on close) ----------
  var store = {
    get: function (k) { try { return JSON.parse(sessionStorage.getItem('th_' + k)); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem('th_' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del: function (k) { try { sessionStorage.removeItem('th_' + k); } catch (e) { /* ignore */ } }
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

  function api(action, data, extra) {
    netBusy(1);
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
        netBusy(-1);
        if (!res.ok && res.error && res.error.code === 'UNAUTHENTICATED' && action !== 'login') { signedOut(res.error.message); }
        return res;
      });
  }

  // ---------- writes with recovery queue ----------
  function pendingList() { return store.get('pending') || []; }
  function savePending(list) { store.set('pending', list); renderPending(); }

  function write(action, data, label) {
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
      } else if (res.error.retryable) {
        toast(res.error.message, true, { label: 'ลองใหม่', fn: function () { send(item).then(afterWrite); } });
      } else {
        toast(res.error.message, true);
      }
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

  function afterWrite(res) {
    if (res && res.ok) { loadBoard(); loadList(); if (state.current && res.data.task) openTask(res.data.task.taskId); }
    return res;
  }

  // ---------- auth ----------
  function showLogin(msg) {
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
      if (!r.ok) { showLogin(r.error.message); return; }
      store.set('session', r.data.session);
      store.set('me', r.data.me);
      start();
    });
  }

  function signedOut(msg) {
    $('logoutBtn').disabled = false; $('logoutBtn').classList.remove('is-busy'); $('logoutBtn').textContent = 'ออกจากระบบ';
    store.del('session'); store.del('me'); state.me = null;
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
        $('teamWrap').hidden = true;
        $('boardTime').textContent = '';
        $('boardError').textContent = 'โหลด Morning Board ไม่สำเร็จ: ' + r.error.message + ' (ไม่แสดงตัวเลขเก่า)';
        $('boardError').hidden = false;
        return;
      }
      state.board = r.data;
      $('boardTime').textContent = 'อัปเดต ' + fmtDate(r.data.generatedAt);
      renderBanners(r.data.banners || []);
      renderCards();
      renderTabs();
      loadMyNewCount();
      renderTeam(r.data.team || []);
    });
  }

  // Big cards = things to act on this morning. Context counts (open / waiting /
  // inbox) sit on one small summary line above them.
  var ACTION_CARDS = ['overdue', 'dueToday', 'followUpDue', 'stale'];
  var TRIAGE_CARDS = ['staleInbox'];
  var SUMMARY = [['open', 'เปิดอยู่'], ['waiting', 'รออยู่'], ['inbox', 'Inbox']];
  function pickCard(key) { state.card = key; state.view = 'all'; renderTabs(); loadBoardHighlight(); loadList(); }

  function renderCards() {
    var cards = clear($('cards'));
    var sum = clear($('summaryLine'));
    var data = state.board;
    if (!data) return;
    SUMMARY.forEach(function (x, i) {
      if (x[0] === 'inbox' && !data.canTriage) return;
      if (i) sum.appendChild(el('span', { class: 'sum-sep', text: '·' }));
      sum.appendChild(el('button', { class: 'sum-item' + (state.card === x[0] ? ' active' : ''), type: 'button', onclick: function () { pickCard(x[0]); } },
        [el('span', { text: x[1] + ' ' }), x[0] === 'inbox' && data.cards.inbox ? el('span', { class: 'badge', text: String(data.cards.inbox) }) : el('b', { text: String(data.cards[x[0]] || 0) })]));
    });
    // "No owner" outside Inbox only happens when an owner was removed in Notion: show it then.
    var strayUnassigned = (data.cards.unassigned || 0) - (data.cards.inbox || 0);
    CARDS.forEach(function (c) {
      var key = c[0], n = data.cards[key] || 0;
      if (key === 'open' || key === 'waiting' || key === 'inbox') return;
      if (key === 'unassigned') n = Math.max(0, strayUnassigned);
      var alwaysShow = ACTION_CARDS.indexOf(key) !== -1 || (data.canTriage && TRIAGE_CARDS.indexOf(key) !== -1);
      if (!n && !alwaysShow) return;
      cards.appendChild(el('button', { class: 'card ' + (n ? c[2] : 'zero') + (state.card === key ? ' active' : ''), type: 'button',
        onclick: function () { pickCard(key); } },
        [el('span', { class: 'n', text: String(n) }), el('span', { class: 'l', text: c[1] })]));
    });
  }

  function loadBoardHighlight() {
    $('clearCard').hidden = !state.card;
    renderCards();
  }

  function renderBanners(list) {
    var area = clear($('bannerArea'));
    if (!list.length) return;
    var box = el('div', { class: 'banner' }, [el('strong', { text: '⚠ สถานะระบบ (เห็นเฉพาะผู้ดูแล):' })]);
    list.forEach(function (b) { box.appendChild(el('span', { text: b })); });
    area.appendChild(box);
  }

  function renderTeam(rows) {
    var tbl = clear($('teamTable'));
    $('teamWrap').hidden = !rows.length;
    if (!rows.length) return;
    var head = el('tr', {}, [el('th', { text: 'ผู้รับผิดชอบ' })].concat(TEAM_COLS.map(function (c) { return el('th', { text: c[1] }); })));
    tbl.appendChild(el('thead', {}, [head]));
    var body = el('tbody');
    rows.forEach(function (r) {
      body.appendChild(el('tr', {}, [el('td', { text: r.ownerName || '—' })].concat(TEAM_COLS.map(function (c) {
        var v = r.counts[c[0]] || 0;
        return el('td', { class: v && ['overdue', 'unacknowledged'].indexOf(c[0]) !== -1 ? 'hot' : '', text: String(v) });
      }))));
    });
    tbl.appendChild(body);
  }

  // ---------- list ----------
  // Tasks someone handed to me that I have not acknowledged yet → red badge on "งานของฉัน".
  function loadMyNewCount() {
    api('listTasks', { view: 'my', card: 'acknowledgementPending', pageSize: 1 }).then(function (r) {
      if (!r.ok) return;
      state.myNew = r.data.total || 0;
      renderTabs();
    });
  }

  function renderTabs() {
    var tabs = clear($('tabs'));
    TABS.forEach(function (t) {
      // Inbox and งานของฉัน carry a red notification badge with the count of tasks waiting to be assigned.
      var n = t[0] === 'inbox' && state.board ? (state.board.cards.inbox || 0) : t[0] === 'my' ? (state.myNew || 0) : 0;
      tabs.appendChild(el('button', { class: 'tab' + (state.view === t[0] && !state.card ? ' active' : ''), type: 'button',
        onclick: function () { state.view = t[0]; state.card = null; $('searchInput').value = ''; renderTabs(); loadBoardHighlight(); loadList(); } },
        [el('span', { text: t[1] })].concat(n ? [el('span', { class: 'badge', text: String(n) })] : [])));
    });
  }

  function filters() {
    var f = {};
    if ($('fStatus').value) f.status = $('fStatus').value;
    if ($('fPriority').value) f.priority = $('fPriority').value;
    if ($('fOwner').value) f.ownerId = $('fOwner').value;
    return f;
  }

  function loadList() {
    var q = $('searchInput').value.trim();
    var list = clear($('taskList'));
    clear($('listInfo')).appendChild(el('span', { class: 'spinner' }));
    $('listInfo').appendChild(document.createTextNode(' กำลังโหลด...'));
    list.classList.add('is-loading');
    var p = q.length >= 2 ? api('searchTasks', { q: q }) : api('listTasks', { view: state.view, card: state.card, filters: filters(), pageSize: 100 });
    return p.then(function (r) {
      list.classList.remove('is-loading');
      if (!r.ok) { $('listInfo').textContent = 'โหลดรายการไม่สำเร็จ: ' + r.error.message; return; }
      var tasks = r.data.tasks;
      $('listInfo').textContent = tasks.length ? ((r.data.total || tasks.length) + ' รายการ') : 'ไม่มีงานในมุมมองนี้';
      tasks.forEach(function (t) { list.appendChild(taskRow(t)); });
    });
  }

  function flagChips(flags) {
    return (flags || []).filter(function (f) { return FLAG_LABELS[f] && f !== 'unassigned'; /* the row already says ยังไม่มีเจ้าของ */ }).map(function (f) {
      return el('span', { class: 'flag' + (HOT_FLAGS.indexOf(f) !== -1 ? ' hot' : ''), text: (HOT_FLAGS.indexOf(f) !== -1 ? '⚠ ' : '') + FLAG_LABELS[f] });
    });
  }

  function taskRow(t) {
    return el('button', { class: 'task', type: 'button', onclick: function () { openTask(t.taskId); } }, [
      el('span', { class: 'subj', text: t.subject }),
      el('span', { class: 'right', text: t.dueDate ? 'Due ' + fmtDate(t.dueDate) : '' }),
      el('span', { class: 'meta' }, [el('span', { class: 'task-id', text: t.taskId }), el('span', { class: 'status ' + t.status.replace(' ', ''), text: t.status }),
        el('span', { text: t.ownerName ? '👤 ' + t.ownerName : 'ยังไม่มีเจ้าของ' })].concat(flagChips(t.flags)))
    ]);
  }

  // ---------- drawer ----------
  function openTask(taskId) {
    $('drawer').hidden = false; $('drawerShade').hidden = false;
    $('dTaskId').textContent = taskId;
    var body = clear($('drawerBody'));
    body.appendChild(el('p', { class: 'muted' }, [el('span', { class: 'spinner' }), ' กำลังโหลด...']));
    api('getTask', { taskId: taskId }).then(function (r) {
      clear(body);
      if (!r.ok) { body.appendChild(el('div', { class: 'error-box', text: r.error.message })); return; }
      state.current = r.data.task;
      renderDrawer(r.data.task);
    });
  }

  function closeDrawer() { $('drawer').hidden = true; $('drawerShade').hidden = true; state.current = null; }

  function memberName(id) { var m = state.members.filter(function (x) { return x.id === id; })[0]; return m ? m.name : '—'; }

  function renderDrawer(t) {
    var body = clear($('drawerBody'));
    body.appendChild(el('h2', { text: t.subject }));
    body.appendChild(el('div', { class: 'meta' }, [el('span', { class: 'status ' + t.status.replace(' ', ''), text: t.status })].concat(flagChips(t.flags))));
    if (t.flags.indexOf('editedOutsideHub') !== -1) body.appendChild(el('div', { class: 'banner', text: 'งานนี้ถูกแก้ใน Notion โดย ' + (t.editedBy || 'ไม่ทราบ') + ' — ตรวจแล้วกด "ยืนยันการตรวจ" ด้านล่าง' }));
    var kv = el('dl', { class: 'kv' });
    [['ผู้รับผิดชอบ', t.ownerName || '—'], ['มอบหมายโดย', t.assignedByName || '—'], ['สร้างโดย', t.createdByName || '—'],
      ['Next Action', t.nextAction || '—'], ['Due Date', fmtDate(t.dueDate)], ['Follow-up', fmtDate(t.followUpDate)],
      ['รออะไร', t.waitingFor || '—'], ['Priority', t.priority], ['Task Type', t.taskType || '—'], ['รายละเอียด', t.context || '—'],
      ['รับทราบเมื่อ', fmtDate(t.acknowledgedAt)], ['ความคืบหน้าล่าสุด', fmtDate(t.lastProgressAt)], ['ผลลัพธ์ / เหตุผล', t.completionNote || '—']
    ].forEach(function (x) { kv.appendChild(el('dt', { text: x[0] })); kv.appendChild(el('dd', { text: x[1] })); });
    body.appendChild(kv);
    if (t.url) body.appendChild(el('a', { href: t.url, target: '_blank', rel: 'noopener noreferrer', text: 'เปิดใน Notion (อ่านอย่างเดียว)' }));

    var closed = t.status === 'Done' || t.status === 'Cancelled';
    var v = t.version, id = t.taskId;
    if (t.can.acknowledge) body.appendChild(group('รับทราบงาน', [el('button', { class: 'btn btn-primary', text: 'รับทราบ', onclick: function (e) { var done = busy(e.currentTarget, 'กำลังบันทึก...'); write('acknowledgeTask', { taskId: id }, 'รับทราบ ' + id).then(function (r) { done(); afterWrite(r); }); } })]));
    if (t.can.write && !closed) {
      body.appendChild(formGroup('อัปเดตความคืบหน้า', [['note', 'textarea', 'สิ่งที่ทำไปแล้ว (นับเป็นความคืบหน้า)'], ['nextAction', 'input', 'Next Action ถัดไป (ไม่บังคับ)', t.nextAction]],
        'บันทึก', function (d) { var data = { taskId: id, note: d.note }; if (d.nextAction !== t.nextAction) data.nextAction = d.nextAction; return ['updateProgress', data]; }));
      body.appendChild(formGroup('รอสิ่งอื่น (Waiting)', [['waitingFor', 'input', 'รออะไร / รอใคร', t.waitingFor], ['followUpDate', 'date', 'วันติดตาม', t.followUpDate], ['note', 'input', 'note (ไม่บังคับ)']],
        'ตั้งเป็น Waiting', function (d) { return ['setWaiting', { taskId: id, waitingFor: d.waitingFor, followUpDate: d.followUpDate, note: d.note || undefined, expectedVersion: v }]; }));
      body.appendChild(assignGroup(t));
      body.appendChild(formGroup('เปลี่ยนวัน', [['dueDate', 'date', 'Due Date', t.dueDate && t.dueDate.slice(0, 10)], ['reason', 'input', 'เหตุผล (ไม่บังคับ)']],
        'เปลี่ยน Due Date', function (d) { return ['changeDueDate', { taskId: id, date: d.dueDate || null, reason: d.reason || undefined, expectedVersion: v }]; }));
      body.appendChild(formGroup('แก้รายละเอียด', [['subject', 'input', 'หัวข้อ', t.subject], ['nextAction', 'input', 'Next Action', t.nextAction], ['context', 'textarea', 'รายละเอียด', t.context]],
        'บันทึกการแก้', function (d) { return ['updateTask', { taskId: id, subject: d.subject, nextAction: d.nextAction, context: d.context, expectedVersion: v }]; }));
      body.appendChild(formGroup('ปิดงาน', [['completionNote', 'textarea', 'ผลลัพธ์ของงาน (บังคับ)']],
        'ปิดงาน (Done)', function (d) { return ['completeTask', { taskId: id, completionNote: d.completionNote, expectedVersion: v }]; }));
      body.appendChild(formGroup('ยกเลิกงาน', [['reason', 'textarea', 'เหตุผลที่ยกเลิก (บังคับ)']],
        'ยกเลิกงาน', function (d) { return ['cancelTask', { taskId: id, reason: d.reason, expectedVersion: v }]; }, true));
    }
    if (t.can.write && closed) body.appendChild(formGroup('เปิดงานใหม่', [['reason', 'textarea', 'เหตุผลที่เปิดใหม่']],
      'เปิดงานใหม่', function (d) { return ['reopenTask', { taskId: id, reason: d.reason, expectedVersion: v }]; }));
    if (t.can.write && t.flags.indexOf('editedOutsideHub') !== -1) body.appendChild(formGroup('ยืนยันการตรวจการแก้ใน Notion', [['note', 'input', 'ตรวจแล้ว เห็นว่า…']],
      'ยืนยันการตรวจ', function (d) { return ['updateTask', { taskId: id, markReviewed: true, note: d.note, expectedVersion: v }]; }));

    var notes = el('div', { class: 'notes' }, [el('h4', { text: 'บันทึกความคืบหน้า' })]);
    (t.progressNotes || []).slice().reverse().forEach(function (n) { notes.appendChild(el('p', { text: n })); });
    if (!(t.progressNotes || []).length) notes.appendChild(el('p', { text: 'ยังไม่มี' }));
    body.appendChild(notes);
  }

  function group(title, kids) { return el('div', { class: 'action-group' }, [el('h4', { text: title })].concat(kids)); }

  function formGroup(title, fields, btnLabel, build, danger) {
    var inputs = {};
    var kids = fields.map(function (f) {
      var inp = f[1] === 'textarea' ? el('textarea', { rows: 2, placeholder: f[2], maxlength: 2000 }) : el('input', { type: f[1] === 'date' ? 'date' : 'text', placeholder: f[2], maxlength: 2000 });
      if (f[3]) inp.value = f[3];
      inputs[f[0]] = inp;
      return f[1] === 'date' ? el('label', { text: f[2] }, [inp]) : inp;
    });
    var btn = el('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), type: 'button', text: btnLabel });
    btn.addEventListener('click', function () {
      var d = {}; Object.keys(inputs).forEach(function (k) { d[k] = inputs[k].value.trim(); });
      var call = build(d);
      var done = busy(btn, 'กำลังบันทึก...');
      write(call[0], call[1], btnLabel + ' ' + state.current.taskId).then(function (r) { done(); afterWrite(r); });
    });
    return group(title, kids.concat([btn]));
  }

  function assignGroup(t) {
    var sel = el('select', {}, [opt('', '— เลือกผู้รับผิดชอบ —')].concat(state.members.map(function (m) { return opt(m.id, m.name); })));
    if (t.ownerId) sel.value = t.ownerId;
    var btn = el('button', { class: 'btn btn-primary', type: 'button', text: 'มอบหมาย' });
    btn.addEventListener('click', function () {
      if (!sel.value) { sel.focus(); return; }
      var done = busy(btn, 'กำลังมอบหมาย...');
      write('assignTask', { taskId: t.taskId, ownerId: sel.value, expectedVersion: t.version }, 'มอบหมาย ' + t.taskId + ' ให้ ' + memberName(sel.value))
        .then(function (r) { done(); afterWrite(r); });
    });
    return group('มอบหมาย / เปลี่ยนผู้รับผิดชอบ', [sel, btn]);
  }

  // ---------- quick capture ----------
  function openCapture() {
    var f = $('captureForm');
    f.reset();
    f.priority.value = 'Normal'; // reset() would fall back to the first option (Low)
    $('captureMsg').textContent = '';
    $('captureModal').hidden = false;
    ensureLookups();
    f.subject.focus();
  }
  function closeCapture() { $('captureModal').hidden = true; }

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
    var done = busy($('captureSubmit'), 'กำลังบันทึก...');
    $('captureMsg').textContent = '';
    write('createTask', data, 'งานใหม่: ' + subject.slice(0, 40)).then(function (r) {
      done();
      if (r.ok) { closeCapture(); afterWrite(r); }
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
  }
  function ensureLookups() {
    state.lookups = state.lookups || {};
    Object.keys(LOOKUP_FIELDS).forEach(function (type) {
      if (state.lookups[type]) { fillLookup(type, state.lookups[type]); return; }
      var sel = $('captureForm')[LOOKUP_FIELDS[type]];
      clear(sel).appendChild(opt('', 'กำลังโหลด...'));
      sel.disabled = true;
      api('lookup', { type: type }).then(function (r) {
        if (r.ok) { state.lookups[type] = r.data.items; fillLookup(type, r.data.items); }
        else { clear(sel).appendChild(opt('', 'โหลดรายการไม่สำเร็จ — เปิดฟอร์มใหม่เพื่อลองอีกครั้ง')); sel.disabled = false; }
      });
    });
  }
  // ---------- boot ----------
  function fillStatic() {
    STATUSES.forEach(function (s) { $('fStatus').appendChild(opt(s, s)); });
    PRIORITIES.forEach(function (p) { $('fPriority').appendChild(opt(p, p)); $('captureForm').priority.appendChild(opt(p, p)); });
    $('captureForm').priority.value = 'Normal';
    TASK_TYPES.forEach(function (t) { $('captureForm').taskType.appendChild(opt(t, t)); });
  }

  function loadMembers() {
    return api('lookup', { type: 'members' }).then(function (r) {
      if (!r.ok) return;
      state.members = r.data.items;
      var own = $('captureForm').ownerId, fo = $('fOwner');
      state.members.forEach(function (m) { own.appendChild(opt(m.id, m.name)); fo.appendChild(opt(m.id, m.name)); });
    });
  }

  function start() {
    state.me = store.get('me');
    $('loginView').hidden = true; $('mainView').hidden = false; $('userArea').hidden = false;
    $('meName').textContent = state.me ? state.me.nickname : '';
    renderTabs();
    loadMembers();
    reconcilePending().then(function () { loadBoard(); loadList(); });
  }

  // Report height to the Hub (mobile auto-height protocol used by other tools).
  function reportHeight() {
    if (window.parent === window) return;
    window.parent.postMessage({ ninaHubResize: true, height: document.documentElement.scrollHeight }, '*');
  }

  document.addEventListener('DOMContentLoaded', function () {
    $('envBadge').hidden = ENV !== 'staging';
    if (!API_URL) { $('loginView').hidden = false; $('loginMsg').textContent = 'ยังไม่ได้ตั้งค่า API URL สำหรับ ' + ENV + ' (ดู GEM_Task_Hub_API/SETUP.md)'; return; }
    fillStatic();
    $('logoutBtn').addEventListener('click', logout);
    $('newTaskBtn').addEventListener('click', openCapture);
    $('captureCancel').addEventListener('click', closeCapture);
    $('captureForm').addEventListener('submit', submitCapture);
    $('drawerClose').addEventListener('click', closeDrawer);
    $('drawerShade').addEventListener('click', closeDrawer);
    $('refreshBtn').addEventListener('click', function () {
      var done = busy($('refreshBtn'), 'กำลังโหลด...');
      Promise.all([loadBoard(), loadList()]).then(done, done);
    });
    $('clearCard').addEventListener('click', function () { state.card = null; state.view = 'my'; renderTabs(); loadBoardHighlight(); loadList(); });
    ['fStatus', 'fPriority', 'fOwner'].forEach(function (id) { $(id).addEventListener('change', loadList); });
    var t; $('searchInput').addEventListener('input', function () { clearTimeout(t); t = setTimeout(loadList, 400); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeCapture(); closeDrawer(); } });
    if (window.ResizeObserver) new ResizeObserver(reportHeight).observe(document.body);
    if (store.get('session')) start(); else showLogin();
  });
})();
