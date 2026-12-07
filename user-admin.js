// จัดการผู้ใช้ — admin page for the Task Hub "Logins" list.
// Uses the Task Hub login (localStorage th_session); the server decides who
// is an admin, this page only shows what the API returns.
// Rules: render with textContent only; credentials in POST body only.
(function () {
  'use strict';

  // Keep in sync with task-hub.js (a test checks they match).
  var API_URLS = {
    staging: '',
    production: 'https://script.google.com/macros/s/AKfycbyOMGwYwEv8q91yG2ElQCjbr0P0725h65IejsmT98v-xLXEr7asBi6mK7_i8BGIqVnr/exec'
  };
  var ENV = new URLSearchParams(location.search).get('env') === 'staging' ? 'staging' : 'production';
  var API_URL = API_URLS[ENV];
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    API_URL = new URLSearchParams(location.search).get('api') || API_URL;
  }

  var STATUS_LABELS = { ok: 'ใช้งานได้', noEmail: 'ยังไม่มีอีเมล login', notPilot: 'ยังไม่อยู่ในรายชื่อทดลอง', inactive: 'ปิดใช้งานใน Notion' };
  // Seniority order for every list on this page: CEO > COO > PM > other roles
  // (A-Z) > no role. A person with several roles sorts by their highest.
  var ROLE_RANK = ['CEO', 'COO', 'PM'];
  var NO_ROLE_NAME = '(ไม่มี Role)';
  function roleRank(r) {
    var i = ROLE_RANK.indexOf(r);
    if (i !== -1) return i;
    return !r || r === NO_ROLE_NAME ? 9 : 5;
  }
  function byRole(a, b) {
    var d = roleRank(a) - roleRank(b);
    return d || String(a).localeCompare(String(b), 'th');
  }
  function topRole(roles) { return (roles && roles.length ? roles.slice().sort(byRole)[0] : ''); }
  function bySeniority(a, b) {
    var ra = topRole(a.roles), rb = topRole(b.roles);
    return roleRank(ra) - roleRank(rb) || byRole(ra || NO_ROLE_NAME, rb || NO_ROLE_NAME) ||
      String(a.nickname || '').localeCompare(String(b.nickname || ''), 'th');
  }

  var state = { data: null, filter: 'active', q: '', tab: 'emails', access: null, accessQ: '' };
  var $ = function (id) { return document.getElementById(id); };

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

  function toast(msg, isErr) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast' + (isErr ? ' err' : '');
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 5000);
  }

  function session() { try { return JSON.parse(localStorage.getItem('th_session')); } catch (e) { return null; } }
  function me() { try { return JSON.parse(localStorage.getItem('th_me')); } catch (e) { return null; } }

  var inflight = 0;
  function netBusy(d) {
    inflight = Math.max(0, inflight + d);
    $('netbar').classList.toggle('on', inflight > 0);
    document.body.setAttribute('aria-busy', inflight > 0 ? 'true' : 'false');
  }

  function busy(btn, label) {
    if (!btn) return function () {};
    var orig = btn.textContent;
    btn.disabled = true;
    btn.classList.add('is-busy');
    if (label) btn.textContent = label;
    return function () { btn.disabled = false; btn.classList.remove('is-busy'); btn.textContent = orig; };
  }

  function api(action, data) {
    netBusy(1);
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 45000);
    return fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, data: data || {}, session: session() }),
      signal: ctrl ? ctrl.signal : undefined, credentials: 'omit', redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: { code: 'NETWORK', message: 'เชื่อมต่อไม่ได้ กรุณาลองใหม่' } }; })
      .then(function (res) {
        clearTimeout(timer);
        netBusy(-1);
        if (!res.ok && res.error && (res.error.code === 'UNAUTHENTICATED' || res.error.code === 'FORBIDDEN') && action === 'adminListUsers') gate(res.error.code);
        else if (!res.ok && res.error && res.error.code === 'UNAUTHENTICATED') gate('UNAUTHENTICATED');
        return res;
      });
  }

  // ---------- gate (not logged in / not admin) ----------
  function gate(code) {
    $('loadingView').hidden = true;
    $('mainView').hidden = true;
    $('reloadBtn').hidden = true;
    $('gateView').hidden = false;
    var noLogin = code === 'UNAUTHENTICATED';
    $('gateTitle').textContent = noLogin ? 'กรุณาเข้าสู่ระบบ Task Hub ก่อน' : 'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น';
    $('gateText').textContent = noLogin
      ? 'เข้าสู่ระบบที่ Task Hub แล้วกลับมาเปิดหน้านี้อีกครั้ง'
      : 'บัญชีของคุณไม่มีสิทธิ์จัดการผู้ใช้ หากต้องการสิทธิ์ กรุณาติดต่อผู้ดูแลระบบ';
    $('gateLink').hidden = !noLogin;
  }

  // ---------- load + render ----------
  function load(btn) {
    var restore = busy(btn, 'กำลังโหลด...');
    return api('adminListUsers').then(function (res) {
      restore();
      if (!res.ok) {
        if (res.error.code !== 'UNAUTHENTICATED' && res.error.code !== 'FORBIDDEN') {
          $('loadingView').hidden = true;
          toast(res.error.message, true);
        }
        return;
      }
      state.data = res.data;
      if (state.data.users) state.data.users.sort(bySeniority);
      $('loadingView').hidden = true;
      $('gateView').hidden = true;
      $('mainView').hidden = false;
      $('reloadBtn').hidden = false;
      render();
      if (btn) toast('โหลดรายชื่อล่าสุดแล้ว');
    });
  }

  function render() {
    var d = state.data;
    var mode = $('modeBar');
    mode.className = 'ua-mode ' + (d.pilotAll ? 'all' : 'pilot');
    mode.textContent = d.pilotAll
      ? 'โหมด: เปิดให้ทุกคนที่ Active ใน Notion และมีอีเมลในหน้านี้ เข้าใช้ได้'
      : 'โหมดทดลอง: เข้าได้เฉพาะ ' + d.pilotCount + ' คนที่อยู่ใน PILOT_MEMBER_IDS — ตั้งค่าเป็น ALL ใน Script Properties เพื่อเปิดให้ทุกคน';

    var counts = { ok: 0, noEmail: 0, notPilot: 0, inactive: 0 };
    d.users.forEach(function (u) { counts[u.status]++; });
    var c = clear($('counts'));
    Object.keys(counts).forEach(function (k) {
      if (k === 'notPilot' && d.pilotAll) return;
      c.appendChild(el('button', { class: 'ua-count' + (state.filter === k ? ' on' : ''), type: 'button',
        onclick: function () { state.filter = state.filter === k ? 'active' : k; $('statusFilter').value = state.filter; render(); } },
        [el('b', { text: String(counts[k]) }), STATUS_LABELS[k]]));
    });

    var q = state.q.trim().toLowerCase();
    var list = d.users.filter(function (u) {
      if (state.filter === 'active' && u.status === 'inactive') return false;
      if (state.filter !== 'active' && state.filter !== 'all' && u.status !== state.filter) return false;
      if (!q) return true;
      return [u.nickname, u.name].concat(u.emails).some(function (s) { return String(s || '').toLowerCase().indexOf(q) !== -1; });
    });
    var box = clear($('userList'));
    if (!list.length) box.appendChild(el('div', { class: 'ua-empty', text: 'ไม่พบรายชื่อที่ตรงกับเงื่อนไข' }));
    list.forEach(function (u) { box.appendChild(userRow(u)); });

    var orphans = d.orphans || [];
    $('orphanSection').hidden = !orphans.length;
    var ob = clear($('orphanList'));
    orphans.forEach(function (o) {
      ob.appendChild(el('div', { class: 'ua-email' }, [el('code', { text: o.email }), el('span', { class: 'ua-note', text: 'memberId: ' + (o.memberId || '(ว่าง)') }), removeBtn(o.email, '(ไม่ทราบชื่อ)')]));
    });
  }

  function userRow(u) {
    var who = el('div', { class: 'ua-who' }, [
      el('div', { class: 'ua-name' }, [u.nickname || u.name || '(ไม่มีชื่อ)',
        el('span', { class: 'ua-pill ' + u.status, text: STATUS_LABELS[u.status] }),
        u.isAdmin ? el('span', { class: 'ua-pill admin', text: 'ผู้ดูแลระบบ' }) : null]),
      el('div', { class: 'ua-roles', text: u.roles.length ? u.roles.join(', ') : 'ยังไม่มี Role' }),
      el('a', { class: 'ua-notion', href: u.notionUrl, target: '_blank', rel: 'noopener noreferrer', text: 'เปิดใน Notion ↗' })
    ]);
    var emails = el('div', { class: 'ua-emails' });
    u.emails.forEach(function (e) { emails.appendChild(el('div', { class: 'ua-email' }, [el('code', { text: e }), removeBtn(e, u.nickname)])); });
    if (!u.emails.length) emails.appendChild(el('div', { class: 'ua-note', text: 'ยังไม่มีอีเมล — คนนี้ยังเข้าสู่ระบบไม่ได้' }));
    if (u.active) {
      var input = el('input', { type: 'email', placeholder: 'อีเมล Google ที่ใช้ login', 'aria-label': 'เพิ่มอีเมลให้ ' + u.nickname, autocomplete: 'off' });
      var addBtn = el('button', { class: 'btn btn-primary', type: 'button', text: 'เพิ่ม' });
      var submit = function () { addEmail(u, input, addBtn); };
      addBtn.addEventListener('click', submit);
      input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') submit(); });
      emails.appendChild(el('div', { class: 'ua-add' }, [input, addBtn]));
    } else if (u.emails.length) {
      emails.appendChild(el('div', { class: 'ua-note', text: 'ปิดใช้งานใน Notion แล้ว — ลบอีเมลออกได้เลย' }));
    }
    return el('div', { class: 'ua-user ' + u.status }, [who, emails]);
  }

  function removeBtn(email, name) {
    var b = el('button', { class: 'btn btn-danger', type: 'button', text: 'ลบ' });
    b.addEventListener('click', function () {
      if (!window.confirm('ลบอีเมล ' + email + ' ของ ' + name + '?\nคนนี้จะเข้าสู่ระบบด้วยอีเมลนี้ไม่ได้อีก')) return;
      var restore = busy(b, 'กำลังลบ...');
      api('adminRemoveLogin', { email: email }).then(function (res) {
        restore();
        if (!res.ok) { toast(res.error.message, true); return; }
        toast('ลบ ' + email + ' แล้ว' + (res.data.sessionsRevoked ? ' — ออกจากระบบ ' + res.data.sessionsRevoked + ' เครื่อง' : ''));
        load();
      });
    });
    return b;
  }

  function addEmail(u, input, btn) {
    var email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('รูปแบบอีเมลไม่ถูกต้อง', true); input.focus(); return; }
    var restore = busy(btn, 'กำลังบันทึก...');
    input.disabled = true;
    api('adminAddLogin', { memberId: u.id, email: email }).then(function (res) {
      restore();
      input.disabled = false;
      if (!res.ok) { toast(res.error.message, true); return; }
      toast(res.data.added ? 'เพิ่ม ' + res.data.email + ' ให้ ' + u.nickname + ' แล้ว' : 'อีเมลนี้มีอยู่แล้ว');
      load();
    });
  }

  // ---------- tabs ----------
  function showTab(name) {
    state.tab = name;
    document.querySelectorAll('.ua-tabs .tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    ['emails', 'access', 'roles'].forEach(function (n) { $('tab-' + n).hidden = n !== name; });
    if (state.access) renderSaveBar();
    if (name !== 'emails' && !state.access) loadAccess();
    else if (name !== 'emails') renderAccess();
  }

  // ---------- per-page access ----------
  function loadingBox(box) {
    clear(box).appendChild(el('div', { class: 'ua-loading' }, [el('span', { class: 'spinner' }), ' กำลังโหลด...']));
  }

  function loadAccess(btn) {
    var restore = busy(btn, 'กำลังโหลด...');
    if (!state.access) { loadingBox($('accessBox')); loadingBox($('rolesBox')); }
    return api('adminGetAccess').then(function (res) {
      restore();
      if (!res.ok) {
        var msg = el('div', { class: 'ua-empty', text: res.error.message });
        clear($('accessBox')).appendChild(msg);
        clear($('rolesBox')).appendChild(msg.cloneNode(true));
        toast(res.error.message, true);
        return false;
      }
      state.access = res.data;
      state.access.members.sort(bySeniority);
      state.access.roles.sort(function (a, b) { return byRole(a.role, b.role); });
      renderAccess();
      if (btn) toast('โหลดสิทธิ์ล่าสุดแล้ว');
      return true;
    });
  }

  function toolHead(t) {
    return el('th', { scope: 'col' }, [t.name, t.guard === 'server'
      ? el('small', { class: 'lock', text: '🔒 ตรวจที่ server' })
      : el('small', { class: 'eye', text: '👁 ซ่อนเมนู' })]);
  }

  function renderAccess() {
    var a = state.access;
    if (!a) return;
    renderMembers(a);
    renderRoles(a);
    renderSaveBar();
  }

  function renderMembers(a) {
    var q = state.accessQ.trim().toLowerCase();
    var head = el('tr', {}, [el('th', { class: 'mxwho', scope: 'col', text: 'สมาชิก' })].concat(a.tools.map(toolHead)));
    var rows = a.members.filter(function (m) {
      if (!q) return true;
      return [m.nickname].concat(m.roles || []).some(function (x) { return String(x || '').toLowerCase().indexOf(q) !== -1; });
    }).map(function (m) {
      var who = el('td', { class: 'mxwho' }, [m.nickname || '(ไม่มีชื่อ)',
        el('small', { text: m.isAdmin ? 'ผู้ดูแลระบบ' : ((m.roles || []).join(', ') || 'ยังไม่มี Role') })]);
      if (m.isAdmin) return el('tr', {}, [who, el('td', { class: 'all', colspan: String(a.tools.length), text: '✓ ทุกหน้า (ผู้ดูแลระบบ)' })]);
      return el('tr', {}, [who].concat(a.tools.map(function (t) { return memberCell(m, t); })));
    });
    var box = clear($('accessBox'));
    if (!rows.length) { box.appendChild(el('div', { class: 'ua-empty', text: 'ไม่พบรายชื่อที่ตรงกับเงื่อนไข' })); return; }
    box.appendChild(el('div', { class: 'mx-wrap' }, [el('table', { class: 'mx' }, [el('thead', {}, [head]), el('tbody', {}, rows)])]));
  }

  // Ticks are kept here until "บันทึก" (key -> change). Ticking a box back
  // to what is saved removes it from the list.
  state.pending = {};
  function pendingCount() { return Object.keys(state.pending).length; }
  function setPending(key, change) {
    if (change) state.pending[key] = change; else delete state.pending[key];
    renderAccess();
  }

  function memberCell(m, t) {
    var c = m.cells[t.id] || { allowed: false, override: false };
    var key = 'm|' + m.id + '|' + t.id;
    var p = state.pending[key];
    var byRole = c.override ? !!c.byRole : !!c.allowed;
    // What the box shows: the pending choice if any, else what is saved.
    var shown = p ? (p.data.allowed === null ? byRole : p.data.allowed) : !!c.allowed;
    var isOverride = p ? p.data.allowed !== null : c.override;
    var td = el('td', { class: 'c' + (isOverride ? ' ov' : ' dim') + (p ? ' pend' : '') });
    var box = el('input', { type: 'checkbox', 'aria-label': (m.nickname || '') + ' — ' + t.name });
    box.checked = shown;
    td.title = p ? 'ยังไม่บันทึก' : (c.override ? 'ตั้งเฉพาะคน — ติ๊กให้ตรงกับ Role (' + (byRole ? 'เห็น' : 'ไม่เห็น') + ') เพื่อยกเลิก' : 'ได้จาก Role');
    box.addEventListener('change', function () {
      var want = box.checked;
      var allowed = want === byRole ? null : want;            // same as role = no special setting
      var savedAllowed = c.override ? c.allowed : null;
      setPending(key, allowed === savedAllowed ? null : {
        action: 'adminSetMemberAccess', data: { memberId: m.id, toolId: t.id, allowed: allowed },
        label: m.nickname + ' · ' + t.name
      });
    });
    td.appendChild(el('label', {}, [box]));
    return td;
  }

  function renderRoles(a) {
    var head = el('tr', {}, [el('th', { class: 'mxwho', scope: 'col', text: 'Role' })].concat(a.tools.map(toolHead)));
    var rows = a.roles.map(function (r) {
      return el('tr', {}, [el('td', { class: 'mxwho' }, [r.role])].concat(a.tools.map(function (t) {
        var c = r.cells[t.id] || { allowed: false, source: 'default' };
        var key = 'r|' + r.role + '|' + t.id;
        var p = state.pending[key];
        var td = el('td', { class: 'c' + (p ? ' pend' : '') });
        var box = el('input', { type: 'checkbox', 'aria-label': r.role + ' — ' + t.name });
        box.checked = p ? p.data.allowed : !!c.allowed;
        box.addEventListener('change', function () {
          var want = box.checked;
          setPending(key, want === !!c.allowed ? null : {
            action: 'adminSetRoleAccess', data: { role: r.role, toolId: t.id, allowed: want },
            label: 'Role ' + r.role + ' · ' + t.name
          });
        });
        td.appendChild(el('label', {}, [box]));
        if (p) td.appendChild(el('span', { class: 'mx-src pend-note', text: 'ยังไม่บันทึก' }));
        else if (c.source === 'default') td.appendChild(el('span', { class: 'mx-src', text: 'ค่าเริ่มต้น' }));
        return td;
      })));
    });
    clear($('rolesBox')).appendChild(el('div', { class: 'mx-wrap' }, [el('table', { class: 'mx' }, [el('thead', {}, [head]), el('tbody', {}, rows)])]));
    renderSaveBar();
  }

  // When Role defaults change, per-person settings that end up the SAME as
  // their Role are removed, so they follow the Role again (only differing
  // ones stay as exceptions). Returns [{key, change}].
  function staleOverrides() {
    var a = state.access, out = [];
    if (!a) return out;
    var roleKeys = Object.keys(state.pending).filter(function (k) { return k.charAt(0) === 'r'; });
    if (!roleKeys.length) return out;
    var roleNow = {};
    a.roles.forEach(function (r) { a.tools.forEach(function (t) { roleNow[r.role + '|' + t.id] = !!(r.cells[t.id] && r.cells[t.id].allowed); }); });
    roleKeys.forEach(function (k) { var ch = state.pending[k]; roleNow[ch.data.role + '|' + ch.data.toolId] = ch.data.allowed; });
    a.members.forEach(function (m) {
      if (m.isAdmin) return;
      var roles = m.roles && m.roles.length ? m.roles : ['(ไม่มี Role)'];
      a.tools.forEach(function (t) {
        var c = m.cells[t.id], key = 'm|' + m.id + '|' + t.id;
        if (!c || !c.override || state.pending[key]) return;
        var byRole = roles.some(function (r) { return roleNow[r + '|' + t.id] === true; });
        if (c.allowed === byRole) out.push({ key: key, change: { action: 'adminSetMemberAccess', data: { memberId: m.id, toolId: t.id, allowed: null }, label: m.nickname + ' · ' + t.name + ' (กลับไปตาม Role)' } });
      });
    });
    return out;
  }

  // Bottom bar: "เปลี่ยน N รายการ · ยกเลิก · บันทึก".
  function renderSaveBar() {
    var n = pendingCount();
    var bar = $('saveBar');
    bar.hidden = n === 0 || state.tab === 'emails';
    $('saveCount').textContent = 'ยังไม่บันทึก ' + n + ' รายการ';
    var roles = 0;
    Object.keys(state.pending).forEach(function (k) { if (k.charAt(0) === 'r') roles++; });
    var stale = staleOverrides().length;
    $('saveNote').textContent = roles ? 'รวมค่าเริ่มต้นของ Role ' + roles + ' รายการ (มีผลกับทุกคนใน Role นั้น)' +
      (stale ? ' · จะล้างค่าเฉพาะคนที่ตรงกับ Role แล้ว ' + stale + ' ช่อง' : '') : '';
    $('saveBtn').textContent = 'บันทึก ' + n + ' รายการ';
  }

  // Role changes first (they move many people), then per-person ones, one by
  // one. Stops at the first error and keeps what was not saved.
  var saving = false;
  function saveAll() {
    if (saving || !pendingCount()) return;
    saving = true;
    staleOverrides().forEach(function (x) { state.pending[x.key] = x.change; });
    var keys = Object.keys(state.pending).sort(function (a, b) { return (a.charAt(0) === 'r' ? 0 : 1) - (b.charAt(0) === 'r' ? 0 : 1); });
    var total = keys.length, done = 0;
    var btn = $('saveBtn');
    var restore = busy(btn, 'กำลังบันทึก 0/' + total + '...');
    $('cancelBtn').disabled = true;
    document.querySelectorAll('.mx input, .mx .rs, .ua-tabs .tab').forEach(function (n) { n.disabled = true; });
    function next() {
      if (!keys.length) return finish(null);
      var k = keys.shift(), ch = state.pending[k];
      return api(ch.action, ch.data).then(function (res) {
        if (!res.ok) return finish(ch.label + ': ' + res.error.message);
        delete state.pending[k];
        done++;
        btn.textContent = 'กำลังบันทึก ' + done + '/' + total + '...';
        return next();
      });
    }
    function finish(err) {
      return loadAccess().then(function () {
        saving = false;
        restore();
        $('cancelBtn').disabled = false;
        document.querySelectorAll('.ua-tabs .tab').forEach(function (n) { n.disabled = false; });
        renderAccess();
        if (err) toast('บันทึกได้ ' + done + '/' + total + ' รายการ — ' + err, true);
        else toast('บันทึกแล้ว ' + done + ' รายการ — มีผลภายใน 5 นาที');
      });
    }
    next();
  }

  function cancelAll() {
    if (!pendingCount()) return;
    if (!window.confirm('ยกเลิกการเปลี่ยนแปลงที่ยังไม่บันทึก ' + pendingCount() + ' รายการ?')) return;
    state.pending = {};
    renderAccess();
    toast('ยกเลิกการเปลี่ยนแปลงแล้ว');
  }

  // ---------- start ----------
  document.addEventListener('DOMContentLoaded', function () {
    $('envBadge').hidden = ENV !== 'staging';
    var m = me();
    if (m && m.nickname) $('meName').textContent = m.nickname;
    $('reloadBtn').addEventListener('click', function () {
      if (state.tab === 'emails') { load($('reloadBtn')); return; }
      if (pendingCount() && !window.confirm('มีการเปลี่ยนแปลงที่ยังไม่บันทึก ' + pendingCount() + ' รายการ — รีเฟรชแล้วจะหายไป ต่อไหม?')) return;
      state.pending = {};
      loadAccess($('reloadBtn'));
    });
    $('saveBtn').addEventListener('click', saveAll);
    $('cancelBtn').addEventListener('click', cancelAll);
    window.addEventListener('beforeunload', function (e) { if (pendingCount()) { e.preventDefault(); e.returnValue = ''; } });
    document.querySelectorAll('.ua-tabs .tab').forEach(function (t) { t.addEventListener('click', function () { showTab(t.getAttribute('data-tab')); }); });
    $('accessQ').addEventListener('input', function () { state.accessQ = this.value; if (state.access) renderMembers(state.access); });
    $('q').addEventListener('input', function () { state.q = this.value; if (state.data) render(); });
    $('statusFilter').addEventListener('change', function () { state.filter = this.value; if (state.data) render(); });
    if (!session()) { gate('UNAUTHENTICATED'); return; }
    load();
  });
})();
