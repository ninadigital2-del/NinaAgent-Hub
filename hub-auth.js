// NinaAgent Hub — sign in from the sidebar.
// Uses the same Task Hub login (localStorage th_session / th_me) that Task
// Hub, the Capacity Board and the user admin page already share, so signing
// in here signs in everywhere (and Task Hub's own sign-in still works).
// On every load the stored login is re-checked with the API (whoami), so a
// changed role/admin flag or an ended session shows up right away.
(function () {
  'use strict';

  // Keep in sync with task-hub.js (a test checks they match).
  var API_URLS = {
    staging: '',
    production: 'https://script.google.com/macros/s/AKfycbyOMGwYwEv8q91yG2ElQCjbr0P0725h65IejsmT98v-xLXEr7asBi6mK7_i8BGIqVnr/exec'
  };
  var API_URL = API_URLS.production;

  var box = document.getElementById('hub-account');
  if (!box) return;

  function get(k) { try { return JSON.parse(localStorage.getItem('th_' + k)); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem('th_' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function del(k) { try { localStorage.removeItem('th_' + k); } catch (e) { /* ignore */ } }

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
  // Line icons (Lucide), same set as the menu.
  var ICONS = {
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'
  };
  function icon(name) {
    var s = document.createElement('span');
    s.innerHTML = '<svg class="lu" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>';
    return s.firstChild;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }

  function api(action, data) {
    var body = { action: action, data: data || {} };
    var s = get('session');
    if (s && action !== 'login' && action !== 'loginStart') body.session = s;
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 45000);
    return fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined, credentials: 'omit', redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: { code: 'NETWORK', message: 'เชื่อมต่อไม่ได้ กรุณาลองใหม่' } }; })
      .then(function (res) { clearTimeout(timer); return res; });
  }

  function changed() { if (typeof window.syncAdminMenu === 'function') window.syncAdminMenu(); }

  // ---------- render ----------
  var msg = '';
  var nudge = false;

  function render() {
    clear(box);
    var me = get('me');
    if (get('session') && me) {
      box.className = 'hub-account signed-in';
      var role = (me.roles || []).join(', ');
      var name = me.nickname || 'ผู้ใช้';
      var out = el('button', { class: 'hub-logout', type: 'button', title: 'ออกจากระบบ', 'aria-label': 'ออกจากระบบ', onclick: logout },
        [icon('out')]);
      // 🔔 notification settings (hub-push.js), only once gem-edge is live.
      var bell = window.hubPush && window.hubPush.available()
        ? el('button', { class: 'hub-logout hub-bell', type: 'button', title: 'การแจ้งเตือน', 'aria-label': 'การแจ้งเตือน', onclick: function (e) { window.hubPush.open(e); } },
          [icon('bell')])
        : null;
      box.appendChild(el('div', { class: 'hub-account-row' }, [
        el('div', { class: 'hub-avatar', 'aria-hidden': 'true', text: Array.from(name)[0] || '?' }),
        el('div', { class: 'hub-account-who' }, [
          el('div', { class: 'hub-account-name', text: name }),
          el('div', { class: 'hub-account-role', text: (role || 'สมาชิก') + (me.isAdmin ? ' · ผู้ดูแลระบบ' : '') })
        ]),
        bell,
        out
      ]));
      return;
    }
    box.className = 'hub-account signed-out' + (nudge ? ' nudge' : '');
    box.appendChild(el('div', { class: 'hub-account-msg', role: 'status', 'aria-live': 'polite', text: msg }));
    box.appendChild(el('div', { id: 'hub-gsi', class: 'hub-gsi' }, [el('span', { class: 'hub-spinner', 'aria-hidden': 'true' }), ' กำลังโหลดปุ่มเข้าสู่ระบบ...']));
    box.appendChild(el('div', { class: 'hub-account-hint', text: 'ใช้บัญชีเดียวกับ My Task (Task Hub)' }));
    showGoogleButton();
  }

  function setMsg(text) {
    msg = text || '';
    var m = box.querySelector('.hub-account-msg');
    if (m) m.textContent = msg;
  }

  // ---------- sign in ----------
  function waitForGis(cb, tries) {
    if (window.google && google.accounts && google.accounts.id) return cb();
    if ((tries || 0) > 50) { setMsg('โหลด Google Sign-In ไม่สำเร็จ ลองรีเฟรชหน้า'); return; }
    setTimeout(function () { waitForGis(cb, (tries || 0) + 1); }, 200);
  }

  // The Google sign-in nonce lives 10 min on the server and works once. A page
  // left open (Mac asleep overnight, iPhone app resumed) would hold a dead one,
  // so a login screen older than 8 min asks for a fresh nonce when it comes back.
  var nonceAt = 0, NONCE_MAX_AGE = 8 * 60 * 1000;
  function refreshLoginIfStale() {
    if (get('session') || !document.getElementById('hub-gsi')) return;
    if (nonceAt && Date.now() - nonceAt > NONCE_MAX_AGE) showGoogleButton();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshLoginIfStale(); });
  window.addEventListener('focus', refreshLoginIfStale);
  window.addEventListener('pageshow', refreshLoginIfStale);
  setInterval(refreshLoginIfStale, 60000);

  function showGoogleButton() {
    nonceAt = Date.now(); // set at request time so two triggers do not double-fetch
    api('loginStart').then(function (r) {
      var slot = document.getElementById('hub-gsi');
      if (!slot) return;
      if (!r.ok) { clear(slot); setMsg(r.error.message); return; }
      waitForGis(function () {
        google.accounts.id.initialize({ client_id: r.data.clientId, nonce: r.data.nonce, callback: onCredential,
          ux_mode: 'popup', auto_select: false, itp_support: true, use_fedcm_for_prompt: true });
        // Fit the sidebar exactly (Google allows 200-400px), pill like AI apps.
        var w = Math.max(200, Math.min(400, Math.floor(slot.getBoundingClientRect().width || box.getBoundingClientRect().width || 240)));
        google.accounts.id.renderButton(clear(slot), { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'th', logo_alignment: 'left', width: w });
      });
    });
  }

  function onCredential(resp) {
    var slot = document.getElementById('hub-gsi');
    if (slot) clear(slot).appendChild(el('span', {}, [el('span', { class: 'hub-spinner', 'aria-hidden': 'true' }), ' กำลังเข้าสู่ระบบ...']));
    setMsg('');
    api('login', { idToken: resp.credential }).then(function (r) {
      if (!r.ok) {
        msg = /nonce/i.test(r.error.message || '') ? 'หน้านี้เปิดค้างนานเกินไป กดปุ่ม Google อีกครั้ง' : r.error.message;
        render(); return; // render() asks for a fresh nonce
      }
      set('session', r.data.session);
      set('me', r.data.me);
      msg = ''; nudge = false;
      render();
      changed();
      reloadOpenTool();
      window.dispatchEvent(new Event('ninaHubSignedIn'));
      if (window.hubPush) window.hubPush.afterLogin();
      toast('เข้าสู่ระบบแล้ว: ' + (r.data.me.nickname || ''));
    });
  }

  // ---------- sign out ----------
  function logout(ev) {
    var btn = ev && ev.currentTarget;
    if (btn) { btn.disabled = true; btn.classList.add('is-busy'); btn.title = 'กำลังออก...'; clear(btn).appendChild(el('span', { class: 'hub-spinner', 'aria-label': 'กำลังออก...' })); }
    // Stop notifications on this device first, while the session still works.
    var stopPush = window.hubPush ? window.hubPush.beforeLogout() : Promise.resolve();
    stopPush.then(function () { return api('logout'); }).then(function () {
      if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
      del('session'); del('me'); del('homeBoard');
      msg = 'ออกจากระบบแล้ว';
      render();
      changed();
      reloadOpenTool();
    });
  }

  // A tool already open in the frame keeps the old login until it reloads.
  function reloadOpenTool() {
    var frame = document.getElementById('tool-frame');
    var view = document.getElementById('iframe-view');
    if (!frame || !view || view.style.display === 'none' || !frame.src || frame.src === 'about:blank') return;
    if (/task-hub\.html/.test(frame.src)) return; // follows the login by itself (storage event)
    try { frame.src = frame.src; } catch (e) { /* ignore */ }
  }

  function toast(text) {
    var t = document.getElementById('hub-toast');
    if (!t) { t = el('div', { id: 'hub-toast', class: 'hub-toast', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(t); }
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 4000);
  }

  // ---------- re-check a stored login ----------
  function verify() {
    if (!get('session')) return;
    api('whoami').then(function (r) {
      if (r.ok && r.data && r.data.me) { set('me', r.data.me); render(); changed(); return; }
      if (r.error && r.error.code === 'UNAUTHENTICATED') {
        del('session'); del('me'); del('homeBoard');
        msg = r.error.message || 'กรุณาเข้าสู่ระบบอีกครั้ง';
        render(); changed();
        window.dispatchEvent(new Event('ninaHubSessionExpired'));
      }
      // Network trouble: keep showing the stored login.
    });
  }

  // ---------- public: tools that need a login ----------
  window.hubAuth = {
    signedIn: function () { return !!get('session'); },
    requireLogin: function (text) {
      nudge = true;
      msg = text || 'กรุณาเข้าสู่ระบบก่อน';
      render();
      var sb = document.getElementById('sidebar');
      var ov = document.getElementById('sidebarOverlay');
      if (window.innerWidth <= 768 && sb) { sb.classList.add('open'); if (ov) ov.classList.add('active'); }
      if (document.body.classList.contains('sidebar-collapsed') && typeof window.setSidebarCollapsed === 'function') window.setSidebarCollapsed(false);
      box.scrollIntoView({ block: 'nearest' });
      setTimeout(function () { nudge = false; box.classList.remove('nudge'); }, 1600);
    }
  };

  // Signed in or out in another tab, or inside Task Hub in the frame.
  window.addEventListener('storage', function (e) {
    if (e.key === 'th_session' || e.key === 'th_me' || e.key === null) { if (e.key === 'th_session' && e.newValue) msg = ''; render(); }
  });

  render();
  verify();
})();
