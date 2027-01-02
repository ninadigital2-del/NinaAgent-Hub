// Production Hub · "งานของฉัน" (PH-3 · D-083, D-093, D-108 · 13 §7.4).
// One page for the graphic's day: clear old jobs (once) → start the day → work and send
// in rounds → close the day. "+ งานแทรก" (D-109) and "แจ้งไม่อยู่" (D-110) from the day view.
// PM / traffic get "รอ PM ยืนยัน": งานแทรก, who is away, old jobs (D-108).
// PH-4: reviewers get "รอตรวจ" (replaces the old Review Queue page, 13 §11): approve / ask for changes
// one job at a time, undo within 5 min; PM / traffic confirm delivery of approved jobs in "รอ PM ยืนยัน".
// Tabs follow the role: a CD with no jobs of their own never sees "งานของฉัน".
//
// Talks only to the gem-edge Worker with the Task Hub session already in this browser
// (localStorage th_session — same login as the Hub). Until the pilot the Worker is the
// staging one: it reads the real Notion queue but writes nothing back (13 §19, D-099).
//
// D-107: one request opens the page (/prod/me); history loads per job on demand; no
// refresh while the tab is hidden; after a press only /prod/me is read again.
(function () {
  'use strict';
  var EDGE = /[?&]edge=prod\b/.test(location.search) ? 'https://gem-edge.nina-digital2.workers.dev'
    : 'https://gem-edge-staging.nina-digital2.workers.dev';
  var STALE_MS = 60000;
  var WAIT_REASONS = [['brief', 'บรีฟ'], ['client_file', 'ไฟล์/ข้อมูลลูกค้า'], ['pm_answer', 'คำตอบ PM'], ['other', 'อื่น ๆ']];
  var WD = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var PARTS = [['full', 'ทั้งวัน'], ['am', 'ครึ่งเช้า'], ['pm', 'ครึ่งบ่าย']];
  var BRAND_COLORS = ['#4f46e5', '#db2777', '#0891b2', '#ca8a04', '#059669', '#7c3aed', '#ea580c'];

  var main = document.getElementById('main'), net = document.getElementById('net'), toastEl = document.getElementById('toast');
  var me = null, loadedAt = 0, view = 'auto', filter = '', pm = null, lastFocus = null, inflight = 0;
  var rv = null, rvf = 'wait', rvSort = 'priority';
  var team = null, viewId = '', viewed = null;   // D-121 "งานรายคน": read-only view of one graphic's page

  // ---------------------------------------------------------------- helpers
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function I(n) { return '<svg aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
  function session() { try { return JSON.parse(localStorage.getItem('th_session')); } catch (e) { return null; } }
  function rid() {
    var a = new Uint8Array(16); crypto.getRandomValues(a);
    return 'w' + Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function netOn(on) { inflight += on ? 1 : -1; net.classList.toggle('on', inflight > 0); }
  function api(path, data, quiet) {
    if (!quiet) netOn(true);
    return fetch(EDGE + path, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit',
      body: JSON.stringify(Object.assign({ session: session() }, data || {})) })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: { code: 'NETWORK', message: 'เชื่อมต่อไม่ได้ กรุณาลองใหม่' } }; })
      .then(function (r) { if (!quiet) netOn(false); return r; });
  }
  function say(m, act, fn) {
    toastEl.textContent = m; toastEl.classList.toggle('act', !!act);
    if (act) { var b = document.createElement('button'); b.type = 'button'; b.textContent = act; b.addEventListener('click', function () { fn(b); }); toastEl.appendChild(b); }
    toastEl.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(function () { toastEl.classList.remove('on', 'act'); }, act ? 10000 : 3200);
  }
  // Rule 2: the pressed button shows a spinner + label and is disabled until the server answers.
  function busy(btn, label) {
    if (!btn) return function () {};
    var html = btn.innerHTML; btn.disabled = true;
    btn.innerHTML = '<svg class="spin" aria-hidden="true"><use href="#i-refresh"/></svg>' + (btn.classList.contains('ib') ? '' : esc(label));
    return function () { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } };
  }

  // Bangkok clock (the team works on Bangkok time whatever the device says).
  function bkk(t) { var d = new Date(t + 7 * 3600000); return { day: d.toISOString().slice(0, 10), hm: d.toISOString().slice(11, 16), wd: d.getUTCDay(), date: d.getUTCDate(), mon: d.getUTCMonth() }; }
  function nowMs() { return me ? me.now + (Date.now() - loadedAt) : Date.now(); }
  function dayDiff(a, b) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000); }
  function dueLabel(due) {
    if (!due) return { t: 'ไม่มีกำหนดส่ง', c: '' };
    var today = bkk(nowMs()).day, n = dayDiff(due, today);
    if (n < 0) return { t: 'เลย ' + (-n) + ' วัน', c: 'bad' };
    if (n === 0) return { t: 'วันนี้', c: 'wait' };
    if (n === 1) return { t: 'พรุ่งนี้', c: '' };
    var d = new Date(due + 'T00:00:00Z');
    return { t: WD[d.getUTCDay()] + ' ' + d.getUTCDate() + (n > 25 ? ' ' + MON[d.getUTCMonth()] : ''), c: '' };
  }
  function hm(t) { return t ? bkk(t).hm : ''; }
  function longDay(t) { var b = bkk(t); return ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'][b.wd] + ' ' + b.date + ' ' + MON[b.mon]; }
  function brandTag(b) {
    if (!b) return '';
    var h = 0; for (var i = 0; i < b.length; i++) h = (h * 31 + b.charCodeAt(i)) >>> 0;
    return '<span class="br" style="--c:' + BRAND_COLORS[h % BRAND_COLORS.length] + '">' + esc(b) + '</span>';
  }
  function jobNo(t) { return esc(t.jobNumber || 'ยังไม่มีเลขงาน'); }
  // Review rounds: which have passed, the next one, and the round a job sent at time t goes to.
  function roundAfter(t) {
    var r = (me && me.rounds) || [], h = hm(t);
    for (var i = 0; i < r.length; i++) if (h <= r[i]) return r[i];
    return r.length ? 'พรุ่งนี้ ' + r[0] : '';
  }
  function reasonLabel(c) { for (var i = 0; i < WAIT_REASONS.length; i++) if (WAIT_REASONS[i][0] === c) return WAIT_REASONS[i][1]; return c || ''; }
  function awayLabel(a, withDay) {
    var d = new Date(a.day + 'T00:00:00Z'), day = withDay ? WD[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' · ' : '';
    if (a.kind === 'leave') return day + 'ลา' + (PARTS.filter(function (p) { return p[0] === a.part; })[0] || PARTS[0])[1];
    return day + a.start + '–' + a.end + ' ' + (a.note || 'ประชุม / พบลูกค้า');
  }
  function todayAway() { var d = bkk(nowMs()).day; return (me.away || []).filter(function (a) { return a.day === d; }); }
  function find(id) { return (me.tasks || []).concat(me.cleanup || []).filter(function (t) { return t.taskId === id; })[0]; }

  // ---------------------------------------------------------------- load
  function load(btn) {
    var done = busy(btn, 'กำลังโหลด...');
    if (!session()) { done(); return renderLogin(); }
    return api('/prod/me').then(function (r) {
      done();
      if (!r.ok) return renderError(r.error);
      me = r.data; loadedAt = Date.now();
      render();
      if (btn) say('อัปเดตแล้ว');
    });
  }
  function refreshIfStale() { if (!document.hidden && me && Date.now() - loadedAt > STALE_MS && !document.querySelector('.ov')) load(); }
  document.addEventListener('visibilitychange', refreshIfStale);
  window.addEventListener('focus', refreshIfStale);
  window.addEventListener('storage', function (e) { if (e.key === 'th_session') load(); });

  function renderLogin() {
    main.innerHTML = '<div class="pt"><div><h2>Production Hub</h2><div class="sub">ต้องเข้าสู่ระบบที่ NinaAgent Hub ก่อน</div></div></div>' +
      '<div class="banner">' + I('alert') + '<div>เปิด <a href="index.html">NinaAgent Hub</a> แล้วเข้าสู่ระบบด้วย Google จากนั้นกลับมาที่หน้านี้</div></div>';
  }
  function renderError(e) {
    var code = e && e.code, msg = (e && e.message) || 'เกิดข้อผิดพลาด';
    if (code === 'UNAUTHENTICATED') return renderLogin();
    if (code === 'NOT_FOUND') msg = 'Production Hub ยังไม่เปิดใช้';
    main.innerHTML = '<div class="pt"><div><h2>Production Hub</h2></div></div><div class="err-box">' + esc(msg) +
      '</div><div class="foot"><span></span><button class="btn" data-act="reload">' + I('refresh') + 'ลองใหม่</button></div>';
  }

  // ---------------------------------------------------------------- views
  // PH-4: tabs by role. A reviewer starts on "รอตรวจ", PM / traffic on "รอ PM ยืนยัน"; "งานของฉัน"
  // shows only for someone with jobs of their own (or no other role), so a CD is never asked to start a day.
  function hasOwn() { return !!(me.tasks.length || (me.cleanup || []).length || (me.today && me.today.startedAt)); }
  function mineTab() { var r = me.roles || {}; return hasOwn() || !(r.reviewer || r.traffic); }
  function pick() {
    var r = me.roles || {};
    if (view === 'auto') {
      var want = (/[?&]view=(review|pm)\b/.exec(location.search) || [])[1];   // links in the LINE card / Web Push (PH-7)
      if (want === 'review' && (r.reviewer || r.traffic)) return 'review';
      if (want === 'pm' && r.traffic) return 'pm';
      if (r.reviewer) return 'review'; if (r.traffic) return 'pm'; return minePick();
    }
    if (view === 'mine') return minePick();
    return view;
  }
  function minePick() {
    if ((me.cleanup || []).length && sessionStorage.getItem('ph_cleanup_skip') !== me.day) return 'cleanup';
    var t = me.today;
    var leave = todayAway().some(function (a) { return a.kind === 'leave' && a.part === 'full'; });
    if (!leave && (!t || (!t.startedAt && !t.skippedAt))) return me.tasks.length ? 'start' : 'day';
    return 'day';
  }
  function render() {
    var v = pick();
    var tabs = '<nav class="tabs" aria-label="หน้า">' + (mineTab() ? '<a href="#" data-view="day"' + (v === 'day' || v === 'start' || v === 'close' || v === 'cleanup' ? ' aria-current="page"' : '') + '>งานของฉัน</a>' : '') +
      (me.roles && (me.roles.reviewer || me.roles.traffic) ? '<a href="#" data-view="review"' + (v === 'review' ? ' aria-current="page"' : '') + '>รอตรวจ' +
        (me.reviewWaiting ? ' <b class="cnt">' + me.reviewWaiting + '</b>' : '') + '</a>' : '') +
      (me.roles && me.roles.traffic ? '<a href="#" data-view="pm"' + (v === 'pm' ? ' aria-current="page"' : '') + '>รอ PM ยืนยัน</a>' : '') +
      (me.roles && me.roles.exec ? '<a href="#" data-view="metrics"' + (v === 'metrics' ? ' aria-current="page"' : '') + '>ตัวชี้วัด pilot</a>' : '') +
      (me.roles && me.roles.viewer ? '<a href="#" data-view="team"' + (v === 'team' ? ' aria-current="page"' : '') + '>งานรายคน</a>' : '') + '</nav>';
    main.innerHTML = tabs + ({ day: dayView, start: startView, close: closeView, cleanup: cleanupView, pm: pmView, review: reviewView, team: teamView, metrics: metricsView }[v])();
    if (v === 'pm' && !pm) loadPm();
    if (v === 'review' && !rv) loadRv();
  }

  // PH-9: ตัวชี้วัด pilot (§18.5), COO / CEO — loaded once when the tab opens (both weeks), no auto refresh
  var mt = null, mwk = 'this';
  function metricsView() {
    var head = '<div class="pt"><div><h2>ตัวชี้วัด pilot</h2><div class="sub">เกณฑ์ Go / No-go · คน pilot: ' + (mt ? esc(mt.pilot.join(', ')) : '') + '</div></div>' +
      '<div class="seg" role="group" aria-label="ช่วงเวลา"><button data-mwk="this" aria-pressed="' + (mwk === 'this') + '">สัปดาห์นี้</button><button data-mwk="last" aria-pressed="' + (mwk === 'last') + '">สัปดาห์ก่อน</button></div></div>';
    if (!mt) { loadMt(); return head + '<div class="loading"><svg class="spin" aria-hidden="true"><use href="#i-refresh"/></svg>กำลังโหลด...</div>'; }
    var w = mt[mwk], pass = w.rows.filter(function (r) { return r.ok === true; }).length, fail = w.rows.filter(function (r) { return r.ok === false; }).length;
    var verdict = fail ? '<div class="mv bad">' + I('alert') + '<div><b>ยังไม่ผ่าน ' + fail + ' ข้อ</b> · ' + esc(w.range) + '<br><span>แก้แล้ววัดใหม่ 1 สัปดาห์ หรือถอยระดับคน (§19)</span></div></div>'
      : '<div class="mv ok">' + I('check') + '<div><b>ผ่านทุกข้อที่วัดได้ (' + pass + ' ข้อ)</b> · ' + esc(w.range) + '</div></div>';
    var rows = w.rows.map(function (r) {
      var tag = r.ok === true ? '<span class="pill p-ok">ผ่าน</span>' : r.ok === false ? '<span class="pill p-danger">ไม่ผ่าน</span>' : '<span class="pill p-n">ยังวัดไม่ได้</span>';
      return '<div class="mr"><div class="x"><b>' + esc(r.name) + '</b><span>เกณฑ์: ' + esc(r.goal) + (r.note ? ' · ' + esc(r.note) : '') + '</span></div><div class="val">' + esc(r.value) + '</div>' + tag + '</div>';
    }).join('');
    var ovr = '<div class="grp"><h3>แก้แทน ' + w.overrides.length + ' ครั้ง</h3><small>ใครแก้ · แก้ให้ใคร · เพราะอะไร</small></div><div class="card">' +
      (w.overrides.length ? w.overrides.map(function (o) { return '<div class="mo"><b>' + esc(o.by) + '</b> แก้แทน <b>' + esc(o.for) + '</b> · ' + esc(o.what) + '<span>' + esc(o.when) + ' · "' + esc(o.reason) + '"</span></div>'; }).join('') : '<div class="empty">ไม่มีการแก้แทน</div>') + '</div>';
    return head + verdict + '<div class="card mt">' + rows + '</div>' + ovr;
  }
  function loadMt() { if (loadMt.on) return; loadMt.on = true; api('/prod/metrics').then(function (r) { loadMt.on = false; if (!r.ok) { say(r.error.message); view = 'auto'; render(); return; } mt = r.data; if (view === 'metrics') render(); }); }
  function teamSum(p) {
    if (p.away) return p.away;
    if (!p.started) return 'ยังไม่เริ่มวัน · ' + p.queued + ' งานในคิว';
    return [p.active ? 'กำลังทำ ' + p.active : '', p.review ? 'รอตรวจ ' + p.review : '', p.blocked ? 'ติด ' + p.blocked : ''].filter(Boolean).join(' · ') || 'ไม่มีงานค้าง';
  }
  function teamView() {
    var head = '<div class="pt"><div><h2>งานรายคน</h2><div class="sub">ดูอย่างเดียว · เห็นหน้าจอแบบที่กราฟิกคนนั้นเห็น</div></div></div>';
    var spin = '<div class="loading">' + '<svg class="spin" aria-hidden="true"><use href="#i-refresh"/></svg>กำลังโหลด...</div>';
    if (!team) { loadTeam(); return head + spin; }
    if (!team.people.length) return head + '<div class="vnone">' + I('users') + esc(team.error || 'ยังไม่มีกราฟิกที่มีงานในระบบผลิต') + '</div>';
    var chips = '<div class="vpick" role="radiogroup" aria-label="เลือกคน">' + team.people.map(function (p) {
      return '<button type="button" role="radio" aria-checked="' + (p.memberId === viewId) + '" data-vid="' + esc(p.memberId) + '"' + (p.flag ? ' class="f-' + p.flag + '"' : '') + '>' +
        '<b>' + esc(p.name) + '</b><span>' + esc(teamSum(p)) + '</span></button>';
    }).join('') + '</div>';
    if (!viewId) return head + chips + '<div class="vnone">' + I('users') + 'เลือกคนด้านบนเพื่อดูงานของเขา</div>';
    if (!viewed) return head + chips + spin;
    var mine = me, body, who = team.people.filter(function (p) { return p.memberId === viewId; })[0];
    me = viewed;
    try { var pv = minePick(); body = (pv === 'start' ? startView : pv === 'cleanup' ? cleanupView : dayView)(); } finally { me = mine; }
    return head + chips +
      '<div class="vbanner" role="status">' + I('eye') + '<div><b>กำลังดูงานของ ' + esc(who ? who.name : '') + '</b> · ดูอย่างเดียว ปุ่มในหน้านี้กดไม่ได้</div>' +
      (viewed.tasks.some(function (t) { return OVR[t.state]; }) ? '<button class="btn" data-act="v-ovr">' + I('alert') + 'แก้แทน</button>' : '') + '<button class="btn" data-act="v-close">' + I('x') + 'ปิด</button></div>' +
      '<div class="vo" inert>' + body + '</div>';
  }
  function loadTeam() {
    api('/prod/team').then(function (r) {
      if (!r.ok) { team = { people: [], error: r.error.message }; say(r.error.message); } else team = r.data;
      if (view === 'team') render();
    });
  }
  function openView(id) {
    viewId = id; viewed = null; render();
    api('/prod/view', { memberId: id }).then(function (r) {
      if (!r.ok) { viewId = ''; render(); return say(r.error.message); }
      if (viewId === id) { viewed = r.data; render(); }
    });
  }
  function groups() {
    var g = { now: [], review: [], wait: [], queue: [], pm: [] };
    me.tasks.forEach(function (t) {
      if (t.pendingPm) return g.pm.push(t);
      if (t.state === 'active' || t.state === 'revision') g.now.push(t);
      else if (t.state === 'in_review') g.review.push(t);
      else if (t.state === 'blocked') g.wait.push(t);
      else if (t.state === 'queued') g.queue.push(t);
    });
    var byDue = function (a, b) { return (a.due || '9999').localeCompare(b.due || '9999'); };
    g.now.sort(function (a, b) { return (b.state === 'revision') - (a.state === 'revision') || byDue(a, b); });
    var plan = (me.today && me.today.plan) || [];
    g.queue.sort(function (a, b) { return (plan.indexOf(b.taskId) !== -1) - (plan.indexOf(a.taskId) !== -1) || b.briefOk - a.briefOk || byDue(a, b); });
    g.review.sort(byDue); g.wait.sort(byDue);
    return g;
  }
  function row(t, next, nextCls, acts, cls, tag) {
    var d = dueLabel(t.due);
    return '<div class="job ' + (cls || '') + '" data-id="' + esc(t.taskId) + '"><div><div class="t">' + esc(t.title || 'ไม่มีชื่องาน') + '</div>' +
      (next ? '<div class="next ' + (nextCls || '') + '">' + next + '</div>' : '') + '</div>' +
      '<div class="d ' + d.c + '">' + d.t + '</div><div class="tg">' + brandTag(t.brand) + '<span>' + jobNo(t) + '</span>' + (tag || '') +
      (t.capture === 'waiting' ? '<span class="pill p-warn">งานแทรก · รอ PM ยืนยัน</span>' : t.capture === 'confirmed' ? '<span class="pill p-n">งานแทรก</span>' : '') +
      (t.briefOk || t.capture ? '' : '<span class="pill p-n">' + I('unlink') + 'ไม่มีบรีฟ</span>') + '</div><div class="acts">' + acts + '</div></div>';
  }
  function dayView() {
    var g = groups(), now = nowMs(), today = bkk(now).day, h = bkk(now).hm;
    var urgent = me.tasks.filter(function (t) { return t.due && t.due <= today && t.state !== 'in_review' && !t.pendingPm; });
    var t = me.today || {};
    var sub = longDay(now) + (t.startedAt ? ' · เริ่มวัน ' + hm(t.startedAt) : t.skippedAt ? ' · ยังไม่เริ่มวัน' : '') + (t.closedAt ? ' · ปิดวันแล้ว ' + hm(t.closedAt) : '');
    var r = me.rounds || [], nextR = null;
    var rounds = r.map(function (x) {
      if (x < h) return '<span class="s done">' + x + '</span>';
      if (!nextR) { nextR = x; var mins = (Number(x.slice(0, 2)) * 60 + Number(x.slice(3))) - (Number(h.slice(0, 2)) * 60 + Number(h.slice(3)));
        return '<span class="s next">' + x + ' · อีก ' + (mins >= 60 ? Math.floor(mins / 60) + ' ชม. ' : '') + (mins % 60) + ' นาที</span>'; }
      return '<span class="s">' + x + '</span>';
    }).join('');
    var plan = (t.plan || []).length, sent = me.sentToday || 0, total = Math.max(plan, sent + g.now.length, sent);
    var pct = total ? Math.round(sent * 100 / total) : 0;
    var f = function (k) { return filter === k ? 'true' : 'false'; };
    var show = function (k) { return !filter || filter === k; };
    var out = '<div class="pt"><div><h2>งานของฉัน</h2><div class="sub">' + esc(sub) + '</div></div>' +
      '<div class="r">อัปเดต ' + hm(me.now) + '<button class="ib" data-act="reload" aria-label="รีเฟรช">' + I('refresh') + '</button>' +
      (t.startedAt && !t.closedAt ? '<button class="btn" data-view="close">' + I('moon') + 'ปิดวัน</button>' : '') +
      (!t.startedAt ? '<button class="btn" data-view="start">' + I('sun') + 'เริ่มวัน</button>' : '') + '</div></div>' +
      '<div class="today" role="group" aria-label="สรุปวันนี้">' +
      '<button class="bad" data-filter="urgent" aria-pressed="' + f('urgent') + '"><b>' + urgent.length + '</b><span>ส่งวันนี้ / เลยกำหนด</span></button>' +
      '<button data-filter="now" aria-pressed="' + f('now') + '"><b>' + g.now.length + '</b><span>กำลังทำ</span></button>' +
      '<button data-filter="review" aria-pressed="' + f('review') + '"><b>' + g.review.length + '</b><span>รอ CD ตรวจ</span></button>' +
      '<button class="wait" data-filter="wait" aria-pressed="' + f('wait') + '"><b>' + g.wait.length + '</b><span>รอข้อมูล</span></button></div>' +
      (r.length ? '<div class="round">' + I('clock') + '<b>รอบตรวจ CD</b>' + rounds + (nextR ? '' : '<span class="s next">รอบถัดไป พรุ่งนี้ ' + r[0] + '</span>') +
        '<span class="gap"></span><span class="prog">ส่งแล้ววันนี้ <b>' + sent + ' จาก ' + total + '</b><i style="--w:' + pct + '%"></i></span></div>' : '') +
      quickBar();
    if (filter === 'urgent') {
      out += '<div class="grp"><h3>ส่งวันนี้ / เลยกำหนด ' + urgent.length + ' งาน</h3></div><div class="rows">' +
        (urgent.length ? urgent.map(function (x) { return anyRow(x); }).join('') : '<div class="empty">ไม่มีงานที่ต้องส่งวันนี้</div>') + '</div>';
      return out;
    }
    if (show('now')) out += '<div class="grp"><h3>กำลังทำ ' + g.now.length + ' งาน</h3><small>' + (nextR ? 'ส่งก่อน ' + nextR + ' = ได้ผลวันนี้' : 'เรียงตามกำหนดส่ง') + '</small></div>' +
      '<div class="rows now">' + (g.now.length ? g.now.map(nowRow).join('') : '<div class="empty">ยังไม่มีงานที่กำลังทำ · กด Start จากคิวด้านล่าง</div>') + '</div>';
    if (show('review') && (g.review.length || filter)) out += '<div class="grp"><h3>รอ CD ตรวจ ' + g.review.length + ' งาน</h3></div><div class="rows">' +
      (g.review.length ? g.review.map(reviewRow).join('') : '<div class="empty">ไม่มีงานรอตรวจ</div>') + '</div>';
    if (show('wait') && (g.wait.length || filter)) out += '<div class="grp"><h3>รอข้อมูล ' + g.wait.length + ' งาน</h3></div><div class="rows">' +
      (g.wait.length ? g.wait.map(waitRow).join('') : '<div class="empty">ไม่มีงานรอข้อมูล</div>') + '</div>';
    if (!filter) {
      out += '<div class="grp"><h3>คิวของฉัน ' + g.queue.length + ' งาน</h3><small>งานพร้อมทำขึ้นก่อน</small></div><div class="rows">' +
        (g.queue.length ? g.queue.map(queueRow).join('') : '<div class="empty">ไม่มีงานในคิว</div>') + '</div>';
      if (g.pm.length) out += '<div class="grp"><h3>รอ PM ยืนยันปิดงาน ' + g.pm.length + ' งาน</h3><small>จากการเคลียร์งานเก่า</small></div><div class="rows">' +
        g.pm.map(function (x) { return row(x, 'บอก PM แล้วว่าเสร็จ · รอ PM ยืนยัน', '', '', 'dim'); }).join('') + '</div>';
    }
    return out;
  }
  function quickBar() {
    var soon = (me.away || []).slice(0, 3);
    return '<div class="quick"><div class="aw">' + (soon.length ? 'ไม่อยู่: ' + soon.map(function (a) { return '<span>' + esc(awayLabel(a, true)) + '</span>'; }).join('') +
      ((me.away || []).length > 3 ? '<span>+' + (me.away.length - 3) + '</span>' : '') : '') + '</div>' +
      '<button class="btn ghost" data-dlg="away">' + I('clock') + 'แจ้งไม่อยู่</button><button class="btn" data-dlg="capture">+ งานแทรก</button></div>';
  }
  function anyRow(t) {
    if (t.state === 'active' || t.state === 'revision') return nowRow(t);
    if (t.state === 'blocked') return waitRow(t);
    if (t.state === 'queued') return queueRow(t);
    return reviewRow(t);
  }
  // What to change (D-115: typed on the web or after "มีปรับแก้" in LINE) — on the graphic's own row.
  function fixText(t) {
    var f = t.fix || {}, who = f.by === 'pm' ? 'ลูกค้า/PM ขอแก้' : 'CD ขอแก้';
    if (f.text) return '<b class="fix">' + who + ':</b> "' + esc(f.text) + '"';
    return who + ' · รอความเห็นจาก CD';
  }
  function nowRow(t) {
    var rev = t.state === 'revision';
    var next = rev ? fixText(t) : (roundAfter(nowMs()).indexOf('พรุ่งนี้') === 0 ? 'ส่งตอนนี้ → CD ตรวจรอบ ' + esc(roundAfter(nowMs())) : 'ส่งก่อนรอบ ' + esc(roundAfter(nowMs())) + ' = ได้ผลวันนี้');
    return row(t, next, rev ? 'bad' : '', '<button class="btn ghost" data-dlg="wait" data-id="' + esc(t.taskId) + '">' + I('hour') + 'รอข้อมูล</button>' +
      '<button class="btn pri" data-dlg="send" data-id="' + esc(t.taskId) + '">' + I('send') + 'ส่งงาน</button>' +
      '<span class="menu"><button class="ib" data-act="more" aria-haspopup="true" aria-expanded="false" aria-label="เพิ่มเติม">' + I('more') + '</button></span>',
      '', rev ? '<span class="pill p-danger">แก้ไข · รอบ ' + (t.reviewRound + 1) + '</span>' : '');
  }
  function reviewRow(t) {
    var s = t.lastSubmittedAt;
    return row(t, 'รอตรวจ · รอบ ' + t.reviewRound + (s ? ' · ส่ง ' + hm(s) + ' · เข้ารอบตรวจ ' + esc(roundAfter(s)) : ''), '',
      '<button class="btn ghost" data-act="hist" data-id="' + esc(t.taskId) + '">' + I('history') + 'ประวัติ</button>');
  }
  function waitRow(t) {
    var w = t.wait || {};
    return row(t, 'รอ' + esc(reasonLabel(w.reason)) + (w.since ? ' · ตั้งแต่ ' + hm(w.since) : '') + (w.note ? ' · "' + esc(w.note) + '"' : ''), 'wait',
      '<button class="btn" data-act="info_sent" data-id="' + esc(t.taskId) + '">ได้ข้อมูลแล้ว · ทำต่อ</button>');
  }
  function queueRow(t) {
    var planned = ((me.today && me.today.plan) || []).indexOf(t.taskId) !== -1;
    return row(t, planned ? 'แผนวันนี้' : (t.briefOk ? '' : 'รอบรีฟ · ขาดลิงก์บรีฟ'), t.briefOk ? '' : 'wait',
      '<button class="btn" data-act="start" data-id="' + esc(t.taskId) + '">' + I('play') + 'Start</button>', t.briefOk ? '' : 'dim');
  }

  function ck(t, on) {
    var d = dueLabel(t.due);
    return '<label class="ck"><input type="checkbox" value="' + esc(t.taskId) + '"' + (on ? ' checked' : '') + '><span class="x"><b>' + esc(t.title || 'ไม่มีชื่องาน') +
      '</b><span>' + jobNo(t) + (t.brand ? ' · ' + esc(t.brand) : '') + (t.briefOk ? '' : ' · ไม่มีบรีฟ') + '</span></span><span class="d" style="color:var(--' +
      (d.c === 'bad' ? 'danger' : d.c === 'wait' ? 'warn' : 'text-2') + ')">' + d.t + '</span></label>';
  }
  function startView() {
    var g = groups(), tomorrow = bkk(nowMs() + 86400000).day;
    var carry = g.now, q = g.queue;
    var on = function (t) { return t.briefOk && t.due && t.due <= tomorrow; };
    var n = carry.length + q.filter(on).length;
    return '<div class="pt"><div><h2>อรุณสวัสดิ์ · ' + esc(longDay(nowMs())) + '</h2><div class="sub">เลือกงานที่จะทำวันนี้ · ติ๊กไว้ให้แล้วตามกำหนดส่ง (เป็นแผน ไม่ใช่สัญญา)</div></div></div>' +
      (todayAway().length ? '<div class="banner">' + I('clock') + '<div><b>วันนี้ไม่อยู่บางช่วง:</b> ' + todayAway().map(function (a) { return esc(awayLabel(a)); }).join(' · ') + ' — วางแผนงานให้พอดีเวลา</div></div>' : '') +
      (me.yesterdayAutoClosed ? '<div class="banner">' + I('alert') + '<div><b>เมื่อวานยังไม่ได้ปิดวัน</b> ระบบปิดให้หลัง 23:59 · มีงานไหนเสร็จแล้ว กด "ส่งงาน" ในหน้างานของฉันได้เลย</div></div>' : '') +
      (carry.length ? '<div class="grp"><h3>ค้างจากเมื่อวาน ' + carry.length + ' งาน</h3></div><div class="card">' + carry.map(function (t) { return ck(t, true); }).join('') + '</div>' : '') +
      '<div class="grp"><h3>งานในคิว ' + q.length + ' งาน</h3></div><div class="card">' + (q.length ? q.map(function (t) { return ck(t, on(t)); }).join('') : '<div class="empty">ไม่มีงานในคิว</div>') + '</div>' +
      '<div class="foot"><button class="btn ghost" data-act="skip">ข้ามไปก่อน</button><button class="btn pri" data-act="startday">' + I('sun') + '<span>เริ่มวัน (' + n + ' งาน)</span></button></div>';
  }
  function closeView() {
    var g = groups();
    var last = (me.rounds || [])[me.rounds.length - 1];
    return '<div class="pt"><div><h2>ปิดวัน · ' + esc(longDay(nowMs())) + '</h2><div class="sub">เลือกให้ทุกงาน · ตั้ง "ทำต่อพรุ่งนี้" ไว้ให้แล้ว</div></div></div>' +
      '<div class="grp"><h3>กำลังทำ ' + g.now.length + ' งาน</h3>' + (last ? '<small>ส่งหลัง ' + last + ' → CD ตรวจรอบ ' + me.rounds[0] + ' พรุ่งนี้</small>' : '') + '</div>' +
      '<div class="card">' + (g.now.length ? g.now.map(function (t) {
        var d = dueLabel(t.due);
        return '<div class="cl" data-id="' + esc(t.taskId) + '"><div><b>' + esc(t.title || 'ไม่มีชื่องาน') + '</b><span>' + jobNo(t) + (t.brand ? ' · ' + esc(t.brand) : '') + ' · ' + d.t + '</span></div>' +
          '<div class="seg" role="group" aria-label="งานนี้"><button data-v="send" aria-pressed="false">' + I('send') + 'ส่งงาน</button><button data-v="tomorrow" aria-pressed="true">' + I('arrow') +
          'ทำต่อพรุ่งนี้</button><button data-v="wait" aria-pressed="false">' + I('hour') + 'รอข้อมูล</button></div><div class="more" hidden></div></div>';
      }).join('') : '<div class="empty">ไม่มีงานที่กำลังทำ</div>') + '</div>' +
      '<div class="foot"><span class="hint">ไม่กดปิดวัน → หลัง 23:59 ระบบปิดให้ (ทุกงาน = ทำต่อพรุ่งนี้)</span><span><button class="btn ghost" data-view="day">ยกเลิก</button> ' +
      '<button class="btn pri" data-act="closeday">' + I('moon') + 'ปิดวัน</button></span></div>';
  }
  function cleanupView() {
    var c = me.cleanup;
    return '<div class="pt"><div><h2>เคลียร์งานเก่าก่อนเริ่มใช้</h2><div class="sub">ทำครั้งเดียว · งานใน Notion ที่เลยกำหนดหรือไม่มีกำหนดส่ง</div></div></div>' +
      '<div class="banner" style="background:var(--primary-soft);color:var(--primary-hover)">' + I('alert') + '<div>เลือกให้ทุกงาน แล้วกดส่งให้ PM · <b>งานจะปิดเมื่อ PM ยืนยัน</b> · งานที่ยังทำอยู่จะเข้า "กำลังทำ" ทันที</div></div>' +
      '<div class="grp"><h3>งานเก่า ' + c.length + ' งาน</h3><small id="left">เลือกแล้ว 0 จาก ' + c.length + '</small></div><div class="card">' +
      c.map(function (t) {
        var d = dueLabel(t.due);
        return '<div class="old" data-id="' + esc(t.taskId) + '"><div><b>' + esc(t.title || 'ไม่มีชื่องาน') + '</b><span class="m">' + jobNo(t) + (t.brand ? ' · ' + esc(t.brand) : '') +
          ' · <span style="color:var(--' + (d.c === 'bad' ? 'danger' : 'text-2') + ')">' + d.t + '</span></span></div>' +
          '<div class="seg" role="group" aria-label="งานนี้"><button class="done" data-v="done" aria-pressed="false">' + I('send') + 'เสร็จแล้ว</button><button data-v="doing" aria-pressed="false">' +
          I('play') + 'ยังทำอยู่</button><button class="no" data-v="not_mine" aria-pressed="false">' + I('x') + 'ไม่ใช่ของฉัน</button></div><div class="more" hidden></div></div>';
      }).join('') + '</div><div class="foot"><span><button class="btn ghost" data-act="cleanup-skip">ข้ามไปก่อน</button> <span class="hint">หน้านี้จะขึ้นทุกวันจนกว่าจะเคลียร์ครบ</span></span>' +
      '<button class="btn pri" data-act="cleanup-send" disabled>' + I('send') + '<span>เลือกให้ครบก่อน (เหลือ ' + c.length + ')</span></button></div>';
  }

  // ---------------------------------------------------------------- PM / traffic (D-108)
  // ---------------------------------------------------------------- รอตรวจ (PH-4 · 13 §11)
  // CD approves / asks for changes one job at a time (D-088: no bulk approve). One request
  // opens the tab (/prod/review-list); after a press only that list is read again (D-107).
  function loadRv(btn) {
    var done = busy(btn, 'กำลังโหลด...');
    return api('/prod/review-list').then(function (r) { done(); if (!r.ok) { say(r.error.message); return; } rv = r.data; render(); });
  }
  // While the รอตรวจ tab is on screen it checks once a minute (one small keyed read, D-107) and
  // shows new jobs without a press; nothing runs when the tab is hidden or a dialog is open.
  var RV_POLL_MS = 60000;
  setInterval(function () {
    if (document.hidden || !me || !rv || pick() !== 'review' || document.querySelector('.ov') || inflight) return;
    var before = {}; rv.waiting.forEach(function (t) { before[t.taskId] = 1; });
    api('/prod/review-list', null, true).then(function (r) {      // quiet: no top bar for a background check
      if (!r.ok || pick() !== 'review' || document.querySelector('.ov') || inflight) return;
      var fresh = r.data.waiting.filter(function (t) { return !before[t.taskId]; }).length;
      if (!fresh && r.data.waiting.length === rv.waiting.length) { rv = r.data; return; }   // nothing new: screen untouched
      var a = document.activeElement;
      if (a && a !== document.body && main.contains(a)) return;       // CD is choosing / pressing something: show it next minute
      rv = r.data;
      var y = window.scrollY; render(); window.scrollTo(0, y);         // keep the CD's place in the list
      if (fresh && !toastEl.classList.contains('act')) say('งานเข้าใหม่ ' + fresh + ' งาน');   // never hide an undo toast
    });
  }, RV_POLL_MS);
  function ageMin(ms) { return Math.max(0, Math.round((nowMs() - ms) / 60000)); }
  function ageText(m) { return m < 60 ? m + ' นาที' : Math.floor(m / 60) + ' ชม.' + (m % 60 ? ' ' + (m % 60) + ' นาที' : ''); }
  function agePill(ms) {
    var m = ageMin(ms);
    return '<span class="pill ' + (m >= rv.ageBadMin ? 'p-danger' : m >= rv.ageWarnMin ? 'p-warn' : 'p-ok') + '">' + I('clock') + 'รอ ' + ageText(m) + '</span>';
  }
  function fileBtn(t) {
    return /^https:\/\//.test(t.fileUrl || '') ? '<a class="btn ghost" href="' + esc(t.fileUrl) + '" target="_blank" rel="noopener">' + I('link') + 'เปิดไฟล์</a>'
      : '<span class="nofile">ไม่มีลิงก์ไฟล์</span>';
  }
  var URGENT = /ด่วน|เร่ง/;   // same rule as the old Review Queue
  function reviewView() {
    if (!rv) return '<div class="loading"><svg class="spin" aria-hidden="true"><use href="#i-refresh"/></svg>กำลังโหลด...</div>';
    var can = !!me.roles.reviewer, w = rv.waiting.slice(), today = bkk(nowMs()).day;
    var badH = Math.round(rv.ageBadMin / 60), warnH = Math.round(rv.ageWarnMin / 60);
    var late = w.filter(function (t) { return ageMin(t.submittedAt) >= rv.ageBadMin; });
    var newToday = w.filter(function (t) { return bkk(t.submittedAt).day === today; }).length;
    var oldest = w.reduce(function (a, t) { return !a || t.submittedAt < a.submittedAt ? t : a; }, null);
    var bySent = function (a, b) { return a.submittedAt - b.submittedAt; };
    var sorts = {
      priority: function (a, b) { return (URGENT.test(b.title) ? 1 : 0) - (URGENT.test(a.title) ? 1 : 0) || bySent(a, b); },
      oldest: bySent,
      due: function (a, b) { return (a.due || '9999').localeCompare(b.due || '9999') || bySent(a, b); }
    };
    var f = function (k) { return rvf === k ? 'true' : 'false'; };
    var urgentPill = function (t) { return URGENT.test(t.title) ? '<span class="pill p-danger">ด่วน</span>' : ''; };
    var out = '<div class="pt"><div><h2>รอตรวจ</h2><div class="sub">' + (rv.rounds.length ? 'รอบตรวจ ' + esc(rv.rounds.join(' · ')) + ' · ' : '') +
      'อนุมัติทีละงาน' + (can ? '' : ' · ดูอย่างเดียว (เฉพาะผู้ตรวจกดได้)') + '</div></div>' +
      '<div class="r">อัปเดต ' + hm(rv.now) + '<button class="ib" data-act="rv-reload" aria-label="รีเฟรช">' + I('refresh') + '</button></div></div>' +
      '<div class="today" role="group" aria-label="สรุปงานรอตรวจ">' +
      '<button data-rvf="wait" aria-pressed="' + f('wait') + '"><b>' + w.length + '</b><span>รอตรวจ · วันนี้ +' + newToday + '</span></button>' +
      '<button class="bad" data-rvf="late" aria-pressed="' + f('late') + '"><b>' + late.length + '</b><span>รอเกิน ' + badH + ' ชม.</span></button>' +
      '<button class="wait" data-rvf="revision" aria-pressed="' + f('revision') + '"><b>' + rv.revision.length + '</b><span>ส่งกลับให้แก้</span></button>' +
      '<button data-rvf="approved" aria-pressed="' + f('approved') + '"><b>' + rv.approvedToday.length + '</b><span>อนุมัติวันนี้</span></button></div>';
    if (rvf === 'wait' || rvf === 'late') {
      var list = (rvf === 'late' ? late : w).sort(sorts[rvSort] || sorts.priority);
      out += '<div class="grp"><h3>' + (rvf === 'late' ? 'รอเกิน ' + badH + ' ชม. ' : 'รอตรวจ ') + list.length + ' งาน</h3>' +
        (oldest ? '<small>รอนานสุด ' + ageText(ageMin(oldest.submittedAt)) + ' · ' + esc(oldest.title || 'ไม่มีชื่องาน') + '</small>' : '') +
        '<label class="sort">เรียง<select data-act="rv-sort" aria-label="เรียงงาน">' +
        [['priority', 'งานเร่งก่อน'], ['oldest', 'งานเก่าก่อน'], ['due', 'กำหนดส่งใกล้ก่อน']].map(function (o) {
          return '<option value="' + o[0] + '"' + (rvSort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
        '<div class="legend" aria-label="สีตามเวลาที่รอ"><span class="lg ok">ไม่เกิน ' + warnH + ' ชม.</span><span class="lg warn">' + warnH + '–' + badH + ' ชม.</span><span class="lg bad">เกิน ' + badH + ' ชม.</span></div>' +
        '<div class="rows">' + (list.length ? list.map(function (t) {
          return row(t, '<b>' + esc(t.assignee || 'ไม่ทราบชื่อ') + '</b> · รอบ ' + t.round + ' · ส่ง ' + hm(t.submittedAt) + (t.mustReview ? ' · PM ตั้งให้ต้องตรวจ' : ''), '',
            fileBtn(t) + (can ? '<button class="btn" data-dlg="revise" data-id="' + esc(t.taskId) + '">ขอแก้</button>' +
              '<button class="btn pri" data-act="rv-approve" data-id="' + esc(t.taskId) + '">' + I('check') + 'อนุมัติ</button>' : ''), '', urgentPill(t) + agePill(t.submittedAt));
        }).join('') : '<div class="empty">' + (rvf === 'late' ? 'ไม่มีงานที่รอเกิน ' + badH + ' ชม.' : 'ไม่มีงานรอตรวจ') + '</div>') + '</div>';
    } else if (rvf === 'revision') {
      out += '<div class="grp"><h3>ส่งกลับให้แก้ ' + rv.revision.length + ' งาน</h3><small>รอกราฟิกแก้แล้วกดส่งใหม่</small></div><div class="rows">' +
        (rv.revision.length ? rv.revision.map(function (t) {
          return row(t, esc(t.assignee || '') + ' · ขอแก้ ' + hm(t.reviewedAt) + ' · รอทีมแก้ ' + ageText(ageMin(t.reviewedAt)) + ' · ' + (t.feedback ? '"' + esc(t.feedback) + '"' : 'ยังไม่ได้พิมพ์ความเห็น'), 'bad',
            '<button class="btn ghost" data-act="hist" data-id="' + esc(t.taskId) + '">' + I('history') + 'ประวัติ</button>', '', urgentPill(t) + '<span class="pill p-danger">แก้รอบ ' + (t.round + 1) + '</span>');
        }).join('') : '<div class="empty">ไม่มีงานที่ส่งกลับให้แก้</div>') + '</div>';
    } else {
      out += '<div class="grp"><h3>อนุมัติวันนี้ ' + rv.approvedToday.length + ' งาน</h3><small>PM ยืนยันส่งมอบในแท็บ "รอ PM ยืนยัน"</small></div><div class="rows">' +
        (rv.approvedToday.length ? rv.approvedToday.map(function (t) {
          var took = t.submittedAt && t.reviewedAt > t.submittedAt ? ' · รีวิวใช้เวลา ' + ageText(Math.max(1, Math.round((t.reviewedAt - t.submittedAt) / 60000))) : '';
          return row(t, esc(t.assignee || '') + ' · อนุมัติ ' + hm(t.reviewedAt) + took + (t.state === 'delivered' ? ' · ส่งมอบแล้ว' : ' · รอ PM ส่งมอบ'), '', fileBtn(t), 'dim',
            t.round > 1 ? '<span class="pill p-n">' + t.round + ' รอบ</span>' : '<span class="pill p-ok">ผ่านรอบแรก</span>');
        }).join('') : '<div class="empty">ยังไม่มีงานที่อนุมัติวันนี้</div>') + '</div>';
    }
    return out;
  }
  function rvFind(id) { return rv && rv.waiting.filter(function (t) { return t.taskId === id; })[0]; }
  function rvPress(btn, t, action, extra, label, msg) {
    var done = busy(btn, label);
    return api('/prod/transition', Object.assign({ requestId: rid(), taskId: t.taskId, action: action, version: t.version }, extra || {})).then(function (r) {
      if (!r.ok) { done(); say(r.error.message); if (/CONFLICT|BAD_STATE/.test(r.error.code)) { closeDlg(); loadRv(); } return false; }
      closeDlg(); if (msg) say(msg);
      return loadRv().then(function () { return true; });
    });
  }
  // Undo my approve (5 min, server checks it was mine and nothing happened since).
  function undoApprove(btn, taskId) {
    var done = busy(btn, 'กำลังยกเลิก...');
    api('/prod/transition', { requestId: rid(), taskId: taskId, action: 'unapprove' }).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      say('ยกเลิกการอนุมัติแล้ว · งานกลับไปรอตรวจ'); rvf = 'wait'; loadRv();
    });
  }
  function deliverPress(btn) {
    var ids = checked('dlv');
    if (!ids.length) return say('ยังไม่ได้เลือกงาน');
    var done = busy(btn, 'กำลังบันทึก...');
    api('/prod/deliver', { requestId: rid(), taskIds: ids }).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      pm = r.data.list; render();
      say('ยืนยันส่งมอบแล้ว ' + r.data.ok + ' งาน · ตั้ง Done ใน Notion' + (r.data.skipped ? ' · ข้าม ' + r.data.skipped + ' งาน (มีการเปลี่ยนแปลง)' : ''));
    });
  }
  function reopenPress(btn, id) {
    var t = (pm.toDeliver || []).filter(function (x) { return x.taskId === id; })[0];
    if (!t) return;
    var done = busy(btn, 'กำลังส่งกลับ...');
    api('/prod/transition', { requestId: rid(), taskId: id, action: 'reopen', version: t.version }).then(function (r) {
      done();
      if (!r.ok) { say(r.error.message); return loadPm(); }
      say('ส่งกลับให้กราฟิกแก้แล้ว ' + (t.jobNumber || '')); loadPm();
    });
  }
  function openRevise(t, from) {
    lastFocus = from;
    document.getElementById('app').insertAdjacentHTML('beforeend', '<div class="ov" role="dialog" aria-modal="true" aria-labelledby="dt"><form class="dlg" novalidate>' +
      '<header><div><b id="dt">ขอแก้</b><small>' + jobNo(t) + ' · ' + esc(t.title) + ' · ' + esc(t.assignee || '') + '</small></div><button type="button" class="ib" data-close aria-label="ปิด">' + I('x') + '</button></header>' +
      '<div class="bd"><label class="fld">สิ่งที่ต้องแก้<textarea id="fb" rows="4" maxlength="1000" placeholder="เช่น โลโก้เล็กไป · เปลี่ยนพื้นหลังเป็นโทนสีแบรนด์"></textarea></label>' +
      '<span class="err" id="fberr" hidden>พิมพ์สิ่งที่ต้องแก้ก่อนส่ง (กราฟิกเห็นความเห็นในระบบเท่านั้น)</span>' +
      '<span class="hint">กราฟิกได้แจ้งเตือนทันที · งานกลับไปที่ "กำลังทำ" ของกราฟิกเป็นรอบ ' + (t.round + 1) + '</span></div>' +
      '<div class="ft"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn pri" id="ok">' + I('send') + 'ส่งกลับให้แก้</button></div></form></div>');
    var ov = document.querySelector('.ov'), fm = ov.querySelector('form'), fb = fm.querySelector('#fb'), err = fm.querySelector('#fberr');
    fb.focus();
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('[data-close]')) closeDlg(); });
    fm.addEventListener('input', function () { err.hidden = true; });
    fm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!fb.value.trim()) { err.hidden = false; fb.focus(); return; }
      rvPress(fm.querySelector('#ok'), t, 'revise', { feedback: fb.value.trim() }, 'กำลังส่ง...', 'ส่งกลับให้แก้แล้ว ' + (t.jobNumber || '') + ' · แจ้งกราฟิกแล้ว');
    });
  }

  function loadPm(btn) {
    var done = busy(btn, 'กำลังโหลด...');
    return api('/prod/cleanup-list').then(function (r) { done(); if (!r.ok) { say(r.error.message); return; } pm = r.data; render(); });
  }
  // D-123: a PM gets only their own projects' jobs; COO / CEO / Traffic get all, with the PM's name on each job.
  function pmOf(i) {
    if (!pm.scope || !pm.scope.all) return '';
    return ' · ' + (i.pm ? 'PM ' + esc(String(i.pm).replace(/PM - /g, '')) : 'ยังไม่มี PM');
  }
  function pmScopeText() {
    var s = pm.scope;
    if (!s) return '';
    return s.all ? 'ทุกโปรเจกต์' : s.pm ? 'เฉพาะโปรเจกต์ของ ' + esc(s.pm) : 'บัญชีนี้ยังไม่มีชื่อเล่น จึงยังไม่เห็นงาน แจ้งผู้ดูแล';
  }
  function pmView() {
    if (!pm) return '<div class="loading"><svg class="spin" aria-hidden="true"><use href="#i-refresh"/></svg>กำลังโหลด...</div>';
    var by = function (c) { return pm.items.filter(function (i) { return i.choice === c; }); };
    var done = by('done'), doing = by('doing'), no = by('not_mine');
    var caps = pm.captures || [], away = pm.away || [];
    var capHtml = '<div class="grp"><h3>งานแทรก รอยืนยัน ' + caps.length + ' งาน</h3><small>กราฟิกเริ่มทำแล้ว · ย้าย Project ได้ใน Capacity Board (อยู่ใน Bot Inbox ของ PM ที่สั่ง)</small></div><div class="card">' +
      (caps.length ? caps.map(function (i) {
        var d = dueLabel(i.due);
        return '<label class="pmr"><input type="checkbox" data-sec="cap" value="' + esc(i.taskId) + '" checked><span class="x"><b>' + esc(i.title || 'ไม่มีชื่องาน') + '</b><span><span class="who">' + esc(i.assignee) + '</span> · สั่งโดย ' +
          esc(String(i.pm).replace(/^PM - /, '')) + ' · บันทึก ' + esc(bkk(i.createdAt).day === bkk(nowMs()).day ? hm(i.createdAt) : longDay(i.createdAt)) + (i.due ? ' · ส่ง ' + d.t : '') + '</span></span></label>';
      }).join('') : '<div class="empty">ไม่มีงานแทรกรอยืนยัน</div>') + '</div>' +
      (caps.length ? '<div class="foot"><button class="btn ghost" data-act="cap-reject">ไม่ยืนยัน (เอาออกจากกราฟิก)</button><button class="btn pri" data-act="cap-ok">' + I('send') + 'ยืนยันงานแทรก</button></div>' : '');
    var dl = pm.toDeliver || [];
    var dlvHtml = '<div class="grp"><h3>อนุมัติแล้ว รอส่งมอบ ' + dl.length + ' งาน</h3><small>ยืนยัน = ส่งลูกค้าแล้ว · ตั้ง Done ใน Notion</small></div><div class="card">' +
      (dl.length ? dl.map(function (i) {
        return '<div class="pmr"><input type="checkbox" data-sec="dlv" id="dl-' + esc(i.taskId) + '" value="' + esc(i.taskId) + '"><label class="x" for="dl-' + esc(i.taskId) + '"><b>' + esc(i.title || 'ไม่มีชื่องาน') + '</b><span>' +
          esc(i.jobNumber || 'ยังไม่มีเลขงาน') + (i.brand ? ' · ' + esc(i.brand) : '') + pmOf(i) + ' · <span class="who">' + esc(i.assignee || '') + '</span> · ' +
          (i.self ? '<span class="pill p-warn">กราฟิกส่งเอง ไม่ผ่าน CD</span>' : 'CD อนุมัติ ' + esc(bkk(i.approvedAt).day === bkk(nowMs()).day ? hm(i.approvedAt) : longDay(i.approvedAt))) +
          (i.due ? ' · ส่ง ' + dueLabel(i.due).t : '') + '</span></label><span class="a">' + fileBtn(i) +
          '<button class="btn" data-act="dlv-reopen" data-id="' + esc(i.taskId) + '">ลูกค้าขอแก้</button></span></div>';
      }).join('') : '<div class="empty">ไม่มีงานรอส่งมอบ</div>') + '</div>' +
      (dl.length ? '<div class="foot"><span class="hint">เลือกงานที่ส่งลูกค้าแล้ว</span><button class="btn pri" data-act="dlv-ok">' + I('check') + 'ยืนยันส่งมอบ</button></div>' : '');
    var awayHtml = '<div class="grp"><h3>ใครไม่อยู่ 7 วันข้างหน้า</h3><small>จาก "แจ้งไม่อยู่" ของกราฟิก</small></div><div class="card">' +
      (away.length ? away.map(function (a) { return '<div class="pmr"><span class="x"><b>' + esc(a.name || 'ไม่ทราบชื่อ') + '</b><span>' + esc(awayLabel(a, true)) + '</span></span></div>'; }).join('')
        : '<div class="empty">ไม่มีใครแจ้งไม่อยู่</div>') + '</div>';
    var oldOn = pm.cleanupDay || pm.items.length;
    var meta = function (i) { var d = dueLabel(i.due); return esc(i.jobNumber || 'ยังไม่มีเลขงาน') + (i.brand ? ' · ' + esc(i.brand) : '') + pmOf(i) + ' · ' + esc(i.assignee) + (i.due ? ' · ' + d.t : ''); };
    return '<div class="pt"><div><h2>รอ PM ยืนยัน</h2><div class="sub">' + (pmScopeText() ? '<b>' + pmScopeText() + '</b> · ' : '') + 'รอส่งมอบ · งานแทรก · ใครไม่อยู่ · งานเก่า' + (pm.cleanupDay ? ' (ก่อน ' + esc(pm.cleanupDay) + ')' : '') + '</div></div>' +
      '<div class="r"><button class="ib" data-act="pm-reload" aria-label="รีเฟรช">' + I('refresh') + '</button></div></div>' +
      dlvHtml + capHtml + awayHtml + (oldOn ? '<h2 style="margin-top:28px;font-size:20px">ยืนยันงานเก่า</h2>' +
      '<div class="today" role="group" aria-label="สรุป"><button disabled><b>' + done.length + '</b><span>กราฟิกบอกว่าเสร็จแล้ว</span></button><button class="wait" disabled><b>' + doing.length +
      '</b><span>ยังทำอยู่ / ขอวันใหม่</span></button><button class="bad" disabled><b>' + no.length + '</b><span>ไม่ใช่งานของคนนี้</span></button><button disabled><b>' + pm.waiting + '</b><span>รอกราฟิกเลือก</span></button></div>' +
      '<div class="grp"><h3>เสร็จแล้ว รอยืนยันส่งมอบ ' + done.length + ' งาน</h3><small>ยืนยัน = ตั้ง Done ใน Notion</small></div><div class="card">' +
      (done.length ? done.map(function (i) { return '<label class="pmr"><input type="checkbox" data-sec="old" value="' + esc(i.taskId) + '" checked><span class="x"><b>' + esc(i.title || 'ไม่มีชื่องาน') + '</b><span>' + meta(i) + '</span></span></label>'; }).join('') : '<div class="empty">ไม่มีรายการ</div>') + '</div>' +
      (done.length ? '<div class="foot"><button class="btn ghost" data-act="pm-return">ส่งคืนกราฟิก (ยังไม่เสร็จ)</button><button class="btn pri" data-act="pm-deliver">' + I('send') + 'ยืนยันส่งมอบ</button></div>' : '') +
      '<div class="grp"><h3>ยังทำอยู่ ' + doing.length + ' งาน</h3><small>กราฟิกเสนอวันส่งใหม่</small></div><div class="card">' +
      (doing.length ? doing.map(function (i) {
        return '<div class="pmr"><span class="x"><b>' + esc(i.title || 'ไม่มีชื่องาน') + '</b><span>' + meta(i) + (i.proposedDue ? ' → เสนอ ' + dueLabel(i.proposedDue).t + ' (' + esc(i.proposedDue) + ')' : ' · ไม่ได้เสนอวัน') + '</span></span><span class="a">' +
          '<button class="btn" data-act="pm-handled" data-id="' + esc(i.taskId) + '">แก้วันเองแล้ว</button>' +
          (i.proposedDue ? '<button class="btn" data-act="pm-due" data-id="' + esc(i.taskId) + '">ใช้วันที่เสนอ</button>' : '') + '</span></div>';
      }).join('') : '<div class="empty">ไม่มีรายการ</div>') + '</div>' +
      '<div class="grp"><h3>ไม่ใช่งานของคนนี้ ' + no.length + ' งาน</h3><small>เปลี่ยนคน / ยกเลิก ทำใน Capacity Board</small></div><div class="card">' +
      (no.length ? no.map(function (i) {
        return '<div class="pmr"><span class="x"><b>' + esc(i.title || 'ไม่มีชื่องาน') + '</b><span>' + meta(i) + (i.note ? ' · "' + esc(i.note) + '"' : '') + '</span></span><span class="a">' +
          '<button class="btn" data-act="pm-handled" data-id="' + esc(i.taskId) + '">จัดการใน Capacity Board แล้ว</button></span></div>';
      }).join('') : '<div class="empty">ไม่มีรายการ</div>') + '</div>' : '');
  }
  function pmDecide(btn, ids, decision, label, msg) {
    if (!ids.length) return say('ยังไม่ได้เลือกงาน');
    var done = busy(btn, label);
    api('/prod/cleanup-decide', { taskIds: ids, decision: decision }).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      pm = r.data.list; render(); say(msg.replace('{n}', r.data.ok));
    });
  }

  // ---------------------------------------------------------------- presses
  function press(btn, body, label, msg) {
    var done = busy(btn, label);
    var t = find(body.taskId);
    return api('/prod/transition', Object.assign({ requestId: rid(), version: t ? t.version : undefined }, body)).then(function (r) {
      if (!r.ok) {
        done(); say(r.error.message);
        if (/CONFLICT|REASSIGNED|BAD_STATE|ALREADY_DECIDED/.test(r.error.code)) load();
        return false;
      }
      return load().then(function () { say(msg); return true; });
    });
  }
  function closeMenus() { document.querySelectorAll('.menu .pop').forEach(function (p) { p.remove(); }); document.querySelectorAll('[data-act=more]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); }); }

  main.addEventListener('change', function (e) {
    if (e.target.matches('select[data-act=rv-sort]')) { rvSort = e.target.value; render(); }
  });
  main.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-view]');
    if (a) { e.preventDefault(); view = a.dataset.view === 'day' ? 'mine' : a.dataset.view; filter = ''; if (view === 'team') { team = null; if (viewId) { openView(viewId); return; } } if (view === 'metrics') mt = null; render(); return; }
    var b = e.target.closest('button');
    if (!b) { closeMenus(); return; }
    if (!b.closest('.menu')) closeMenus();
    var id = b.dataset.id || (b.closest('[data-id]') || {}).dataset && b.closest('[data-id]').dataset.id;
    if (b.dataset.vid) return openView(b.dataset.vid);
    if (b.dataset.mwk) { mwk = b.dataset.mwk; render(); return; }
    if (b.dataset.act === 'v-ovr') return openOverride(b);
    if (b.dataset.act === 'v-close') { viewId = ''; viewed = null; render(); return; }
    if (b.dataset.view) { view = b.dataset.view; filter = ''; render(); return; }
    if (b.dataset.filter) { filter = filter === b.dataset.filter ? '' : b.dataset.filter; render(); return; }
    if (b.dataset.rvf) { rvf = b.dataset.rvf; render(); return; }
    if (b.dataset.dlg === 'revise') { var rt = rvFind(id); return rt && openRevise(rt, b); }
    if (b.dataset.dlg) return openDlg(b.dataset.dlg, b.dataset.id, b);
    if (b.closest('.seg')) return segPress(b);
    switch (b.dataset.act) {
      case 'reload': return load(b);
      case 'more': {
        var open = b.getAttribute('aria-expanded') === 'true'; closeMenus(); if (open) return;
        b.setAttribute('aria-expanded', 'true');
        b.parentElement.insertAdjacentHTML('beforeend', '<div class="pop" role="menu"><button role="menuitem" data-act="requeue" data-id="' + esc(id) + '">คืนเข้าคิว</button></div>');
        b.parentElement.querySelector('.pop button').focus(); return;
      }
      case 'requeue':
        closeMenus();
        if (!confirm('คืนงานนี้เข้าคิว? งานจะออกจาก "กำลังทำ"')) return;
        return press(null, { taskId: id, action: 'requeue' }, '', 'คืนเข้าคิวแล้ว');
      case 'start': return press(b, { taskId: id, action: 'start' }, 'กำลังเริ่ม...', 'เพิ่มเข้างานที่กำลังทำแล้ว');
      case 'info_sent': return press(b, { taskId: id, action: 'info_sent' }, 'กำลังบันทึก...', 'กลับเข้างานที่กำลังทำแล้ว');
      case 'hist': return toggleHist(b, id);
      case 'skip': return dayAct(b, { action: 'skip' }, 'กำลังบันทึก...', 'ข้ามไปก่อน · PM จะเห็นว่ายังไม่เริ่มวัน');
      case 'startday': {
        var plan = Array.prototype.map.call(main.querySelectorAll('.ck input:checked'), function (x) { return x.value; });
        return dayAct(b, { action: 'start', plan: plan }, 'กำลังเริ่มวัน...', 'เริ่มวันแล้ว · แผนวันนี้ ' + plan.length + ' งาน');
      }
      case 'closeday': return closeDay(b);
      case 'cleanup-skip': sessionStorage.setItem('ph_cleanup_skip', me.day); view = 'mine'; render(); return;
      case 'cleanup-send': return sendCleanup(b);
      case 'pm-reload': return loadPm(b);
      case 'rv-reload': return loadRv(b);
      case 'rv-approve': {
        var at = rvFind(id); if (!at) return;
        return rvPress(b, at, 'approve', null, 'กำลังอนุมัติ...', null).then(function (ok) {
          if (ok) say('อนุมัติแล้ว ' + (at.jobNumber || at.title) + ' · แจ้งกราฟิกและ PM แล้ว', 'ยกเลิก', function (ub) { undoApprove(ub, at.taskId); });
        });
      }
      case 'dlv-ok': return deliverPress(b);
      case 'dlv-reopen': return reopenPress(b, id);
      case 'pm-deliver': return pmDecide(b, checked('old'), 'deliver', 'กำลังบันทึก...', 'ยืนยันส่งมอบแล้ว {n} งาน · ตั้ง Done ใน Notion');
      case 'pm-return': return pmDecide(b, checked('old'), 'return', 'กำลังบันทึก...', 'ส่งคืนกราฟิกแล้ว {n} งาน');
      case 'pm-due': return pmDecide(b, [id], 'use_due', 'กำลังบันทึก...', 'ใช้วันที่เสนอแล้ว · อัปเดต Due Date ใน Notion');
      case 'cap-ok': return capDecide(b, 'ok');
      case 'cap-reject': return capDecide(b, 'reject');
      case 'away-cancel': return awayCancel(b, Number(b.dataset.aid));
      case 'pm-handled': return pmDecide(b, [id], 'handled', 'กำลังบันทึก...', 'บันทึกแล้ว');
    }
  });
  main.addEventListener('change', function (e) {
    if (e.target.matches('.ck input')) {
      var n = main.querySelectorAll('.ck input:checked').length, s = main.querySelector('[data-act=startday] span');
      if (s) s.textContent = 'เริ่มวัน (' + n + ' งาน)';
    }
  });
  function checked(sec) {
    return Array.prototype.map.call(main.querySelectorAll('.pmr input[data-sec="' + sec + '"]:checked'), function (x) { return x.value; });
  }
  function capDecide(btn, decision) {
    var ids = checked('cap');
    if (!ids.length) return say('ยังไม่ได้เลือกงาน');
    if (decision === 'reject' && !confirm('ไม่ยืนยัน ' + ids.length + ' งาน? งานจะออกจากกราฟิก และกลับไปรอ assign ใน Capacity Board')) return;
    var done = busy(btn, 'กำลังบันทึก...');
    api('/prod/capture-decide', { taskIds: ids, decision: decision }).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      pm = r.data.list; render();
      say(decision === 'ok' ? 'ยืนยันงานแทรกแล้ว ' + r.data.ok + ' งาน' : 'เอาออกจากกราฟิกแล้ว ' + r.data.ok + ' งาน · ไปจัดการต่อใน Capacity Board');
    });
  }

  function dayAct(btn, body, label, msg) {
    var done = busy(btn, label);
    return api('/prod/day', body).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      me = r.data; loadedAt = Date.now(); view = 'mine'; render(); say(msg);
    });
  }
  function toggleHist(btn, id) {
    var j = btn.closest('.job'), h = j.querySelector('.hist');
    if (h) return h.remove();
    var done = busy(btn, 'กำลังโหลด...');
    api('/prod/history', { taskId: id }).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      var label = { assign: 'ได้รับงาน', reassign: 'ย้ายงานมา', start: 'เริ่มทำ', submit: 'ส่งงาน', approve: 'CD อนุมัติ', revise: 'CD ขอแก้', wait_info: 'รอข้อมูล',
        info_sent: 'ได้ข้อมูลแล้ว', requeue: 'คืนเข้าคิว', reopen: 'เปิดแก้อีกครั้ง', deliver: 'ส่งมอบ', set_review: 'ตั้งให้ต้องตรวจ', external_close: 'ปิดจาก Notion', cleanup_deliver: 'PM ยืนยันส่งมอบ' };
      var items = r.data.events.map(function (ev) {
        var b = bkk(ev.at), today = bkk(nowMs()).day;
        var when = (b.day === today ? '' : b.date + ' ' + MON[b.mon] + ' ') + b.hm;
        var extra = ev.detail && ev.detail.round ? ' รอบ ' + ev.detail.round : '';
        return '<li>' + esc(when) + ' ' + esc(label[ev.type] || ev.type) + esc(extra) + '</li>';
      });
      j.insertAdjacentHTML('beforeend', '<div class="hist"><ol>' + (items.join('') || '<li>ยังไม่มีประวัติ</li>') + '</ol></div>');
    });
  }

  // Close the day: each job's choice is pressed through the usual path first, then the day is closed.
  // File link is optional (COO 2026-12-24); if typed it must be a real https address, or LINE drops the button.
  function linkBad(v) { return !!v && !/^https:\/\/[^\s/?#]+\.[a-z]{2,}([/?#]\S*)?$/i.test(v); }
  function closeDay(btn) {
    var rows = Array.prototype.slice.call(main.querySelectorAll('.cl[data-id]')), jobs = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], v = r.querySelector('.seg [aria-pressed=true]').dataset.v, id = r.dataset.id;
      if (v === 'send') {
        var link = r.querySelector('input[type=url]');
        if (linkBad(link.value.trim())) { r.querySelector('.err').hidden = false; link.focus(); return; }
        jobs.push({ taskId: id, action: 'submit', deliverableUrl: link.value.trim(), mode: r.querySelector('input[name=direct-' + i + ']:checked') ? 'direct' : 'review' });
      }
      if (v === 'wait') jobs.push({ taskId: id, action: 'wait_info', reason: r.querySelector('select').value });
    }
    var done = busy(btn, 'กำลังปิดวัน...'), sent = 0, waits = 0, failed = [];
    var step = function (k) {
      if (k >= jobs.length) return api('/prod/day', { action: 'close' });
      var t = find(jobs[k].taskId);
      return api('/prod/transition', Object.assign({ requestId: rid(), version: t ? t.version : undefined }, jobs[k])).then(function (res) {
        if (res.ok) { if (jobs[k].action === 'submit') sent++; else waits++; } else failed.push(res.error.message);
        return step(k + 1);
      });
    };
    step(0).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      me = r.data; loadedAt = Date.now(); view = 'mine'; render();
      say(failed.length ? 'ปิดวันแล้ว · ทำไม่สำเร็จ ' + failed.length + ' งาน: ' + failed[0] : 'ปิดวันแล้ว · ส่ง ' + sent + ' · รอข้อมูล ' + waits + ' · ทำต่อพรุ่งนี้ ' + (rows.length - sent - waits));
    });
  }

  function segPress(b) {
    b.parentElement.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    var host = b.closest('.old, .cl'), m = host.querySelector('.more'), v = b.dataset.v;
    if (host.classList.contains('cl')) {
      var i = Array.prototype.indexOf.call(main.querySelectorAll('.cl'), host);
      m.hidden = v === 'tomorrow';
      m.innerHTML = v === 'send' ? '<input type="url" inputmode="url" placeholder="ลิงก์ชิ้นงาน (ไม่บังคับ) เช่น Google Drive" aria-label="ลิงก์ชิ้นงาน (ไม่บังคับ)">' +
        (find(host.dataset.id) && find(host.dataset.id).mustReview ? '<span class="hint">งานนี้ต้องส่งตรวจ</span>' : '<label><input type="checkbox" name="direct-' + i + '"> ส่ง PM เลย (ไม่ผ่านตรวจ)</label>') +
        '<span class="err" style="color:var(--danger)" hidden>ลิงก์ต้องขึ้นต้นด้วย https:// เช่น ลิงก์ Google Drive</span>'
        : v === 'wait' ? '<label>รออะไร <select aria-label="รออะไร">' + WAIT_REASONS.map(function (w) { return '<option value="' + w[0] + '">' + w[1] + '</option>'; }).join('') + '</select></label>' : '';
      return;
    }
    m.hidden = v === 'done';
    m.innerHTML = v === 'doing' ? '<label>เสนอวันส่งใหม่ให้ PM <input type="date" min="' + bkk(nowMs()).day + '"></label>'
      : v === 'not_mine' ? '<label style="flex:1">บอก PM สั้น ๆ (ไม่บังคับ) <input style="width:100%" maxlength="200" placeholder="เช่น งานนี้ยกเลิกไปแล้ว"></label>' : '';
    var n = main.querySelectorAll('.old .seg [aria-pressed=true]').length, t = main.querySelectorAll('.old').length, sb = main.querySelector('[data-act=cleanup-send]');
    main.querySelector('#left').textContent = 'เลือกแล้ว ' + n + ' จาก ' + t;
    sb.disabled = n < t;
    sb.querySelector('span').textContent = n < t ? 'เลือกให้ครบก่อน (เหลือ ' + (t - n) + ')' : 'ส่งให้ PM (' + t + ' งาน)';
  }
  function sendCleanup(btn) {
    var items = Array.prototype.map.call(main.querySelectorAll('.old'), function (o) {
      var v = o.querySelector('.seg [aria-pressed=true]').dataset.v, inp = o.querySelector('.more input');
      return { taskId: o.dataset.id, choice: v, due: v === 'doing' && inp ? inp.value : undefined, note: v === 'not_mine' && inp ? inp.value : undefined };
    });
    var done = busy(btn, 'กำลังส่ง...');
    api('/prod/cleanup', { items: items }).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      me = r.data.me; loadedAt = Date.now(); view = 'mine'; render();
      say('ส่งให้ PM แล้ว · เสร็จ ' + r.data.done + ' · ทำต่อ ' + r.data.doing + ' · ไม่ใช่ของฉัน ' + r.data.not_mine);
    });
  }

  // ---------------------------------------------------------------- dialogs (send / wait)
  function openDlg(kind, id, from) {
    if (kind === 'capture' || kind === 'away') return openForm(kind, from);
    var t = find(id); if (!t) return;
    lastFocus = from;
    var head = '<header><div><b id="dt">' + (kind === 'send' ? 'ส่งงาน' : 'รอข้อมูล') + '</b><small>' + jobNo(t) + ' · ' + esc(t.title) + '</small></div>' +
      '<button type="button" class="ib" data-close aria-label="ปิด">' + I('x') + '</button></header>';
    var r = roundAfter(nowMs());
    var body = kind === 'send'
      ? '<div class="bd"><label class="fld">ลิงก์ชิ้นงาน (ไม่บังคับ)<input id="link" type="url" inputmode="url" placeholder="วางลิงก์ไฟล์งาน เช่น Google Drive"><span class="err" hidden>ลิงก์ต้องขึ้นต้นด้วย https:// เช่น ลิงก์ Google Drive</span></label>' +
        '<label class="opt"><input type="radio" name="to" value="review" checked><span><b>ส่งตรวจ (CD)</b><span>เข้ารอบตรวจ ' + esc(r) + (r.indexOf('พรุ่งนี้') === 0 ? '' : ' · ได้ผลภายในวันนี้') + '</span></span></label>' +
        (t.mustReview ? '<span class="hint">งานนี้ PM ตั้งให้ต้องส่งตรวจ</span>' : '<label class="opt"><input type="radio" name="to" value="direct"><span><b>เสร็จ — ส่ง PM เลย</b><span>ไม่ผ่านตรวจ · PM เห็นใน "พร้อมส่งมอบ"</span></span></label>') + '</div>' +
        '<div class="ft"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn pri" id="ok">' + I('send') + 'ส่งงาน</button></div>'
      : '<div class="bd"><div class="fld">รออะไร<div class="chips">' + WAIT_REASONS.map(function (w, i) { return '<label><input type="radio" name="why" value="' + w[0] + '"' + (i === 1 ? ' checked' : '') + '>' + w[1] + '</label>'; }).join('') + '</div></div>' +
        '<label class="fld">ข้อความถึง PM (ไม่บังคับ)<textarea id="msg" rows="2" maxlength="500" placeholder="เช่น ขอโลโก้ไฟล์ AI"></textarea></label></div>' +
        '<div class="ft"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn pri" id="ok">' + I('hour') + 'บันทึกให้ PM เห็น</button></div>';
    document.getElementById('app').insertAdjacentHTML('beforeend', '<div class="ov" role="dialog" aria-modal="true" aria-labelledby="dt"><form class="dlg" novalidate>' + head + body + '</form></div>');
    var ov = document.querySelector('.ov'), f = ov.querySelector('form');
    (ov.querySelector('input:not([type=radio]),textarea') || ov.querySelector('input,button')).focus();
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('[data-close]')) closeDlg(); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = f.querySelector('#ok');
      if (kind === 'send') {
        var l = f.querySelector('#link'), err = l.nextElementSibling;
        if (linkBad(l.value.trim())) { err.hidden = false; l.focus(); return; }
        var to = f.querySelector('input[name=to]:checked').value;
        press(ok, { taskId: id, action: 'submit', deliverableUrl: l.value.trim(), mode: to }, 'กำลังส่ง...',
          to === 'direct' ? 'ส่ง PM แล้ว ' + (t.jobNumber || '') : 'ส่งตรวจแล้ว ' + (t.jobNumber || '') + ' · เข้ารอบ ' + r).then(function (done) { if (done) closeDlg(); });
      } else {
        press(ok, { taskId: id, action: 'wait_info', reason: f.querySelector('input[name=why]:checked').value, note: f.querySelector('#msg').value },
          'กำลังบันทึก...', 'ย้ายไป "รอข้อมูล" แล้ว').then(function (done) { if (done) closeDlg(); });
      }
    });
  }
  function awayList() {
    var a = me.away || [];
    return a.length ? '<div class="fld">ที่แจ้งไว้<div class="awl">' + a.map(function (x) {
      return '<div><b>' + esc(awayLabel(x, true)) + '</b><button type="button" class="btn ghost" data-act="away-cancel" data-aid="' + x.id + '">ยกเลิก</button></div>';
    }).join('') + '</div></div>' : '';
  }
  function awayCancel(btn, id) {
    var done = busy(btn, 'กำลังยกเลิก...');
    api('/prod/away', { action: 'cancel', id: id }).then(function (r) {
      done();
      if (!r.ok) return say(r.error.message);
      me = r.data; loadedAt = Date.now(); render();
      var l = document.querySelector('.ov .awl'); if (l) l.closest('.fld').outerHTML = awayList();
      say('ยกเลิกแล้ว');
    });
  }
  function openForm(kind, from) {
    lastFocus = from;
    var today = bkk(nowMs()).day, pms = me.pms || [];
    var head = '<header><div><b id="dt">' + (kind === 'capture' ? 'บันทึกงานแทรก' : 'แจ้งไม่อยู่') + '</b><small>' +
      (kind === 'capture' ? 'งานใหม่ที่มีคนสั่งตรงมา · เริ่มทำได้เลย PM ยืนยันตามหลัง' : 'ไม่อยู่โต๊ะตั้งแต่ 1 ชั่วโมง · PM เห็นเวลา assign งาน') + '</small></div>' +
      '<button type="button" class="ib" data-close aria-label="ปิด">' + I('x') + '</button></header>';
    var body = kind === 'capture'
      ? '<div class="bd"><label class="fld">ชื่องาน<input id="ct" maxlength="120" placeholder="เช่น ป้ายหน้าร้าน BR ขนาด A1"><span class="err" hidden>ใส่ชื่องาน</span></label>' +
        '<label class="fld">ใครสั่ง' + (pms.length ? '<select id="cp"><option value="">เลือก PM</option>' + pms.map(function (p) { return '<option value="' + esc(p) + '">' + esc(p.replace(/^PM - /, '')) + '</option>'; }).join('') + '</select>'
          : '<span class="err">ยังไม่มีรายชื่อ PM — ระบบดึงจาก Notion วันละครั้ง ลองใหม่พรุ่งนี้</span>') + '<span class="err" hidden>เลือกว่าใครสั่งงานนี้</span></label>' +
        '<label class="fld">ต้องส่งเมื่อไร (ไม่บังคับ)<input id="cd" type="date" min="' + today + '"></label>' +
        '<span class="hint">ใช้กับงานใหม่ที่ยังไม่อยู่ในคิว · งานแก้ของงานเดิม หรืองานไม่กี่นาที ไม่ต้องบันทึก</span></div>' +
        '<div class="ft"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn pri" id="ok"' + (pms.length ? '' : ' disabled') + '>' + I('play') + 'บันทึกและเริ่มทำ</button></div>'
      : '<div class="bd"><div class="seg" role="group" aria-label="ประเภท"><button type="button" data-k="leave" aria-pressed="true">ลา</button><button type="button" data-k="meeting" aria-pressed="false">ประชุม / พบลูกค้า</button></div>' +
        '<div id="lv"><div class="two"><label class="fld">ตั้งแต่<input id="lf" type="date" min="' + today + '" value="' + today + '"></label><label class="fld">ถึง (ไม่บังคับ)<input id="lt" type="date" min="' + today + '"></label></div>' +
        '<div class="fld" style="margin-top:12px">ช่วง<div class="chips">' + PARTS.map(function (p, i) { return '<label><input type="radio" name="part" value="' + p[0] + '"' + (i ? '' : ' checked') + '>' + p[1] + '</label>'; }).join('') + '</div></div></div>' +
        '<div id="mt" hidden><label class="fld">วันที่<input id="md" type="date" min="' + today + '" value="' + today + '"></label>' +
        '<div class="two" style="margin-top:12px"><label class="fld">เริ่ม<input id="ms" type="time" value="13:00"></label><label class="fld">จบ<input id="me" type="time" value="15:00"></label></div>' +
        '<label class="fld" style="margin-top:12px">หัวข้อ (ไม่บังคับ)<input id="mn" maxlength="80" placeholder="เช่น พบลูกค้า BR"></label></div>' +
        '<span class="err" id="aerr" style="color:var(--danger);font-size:14px" hidden></span>' + awayList() + '</div>' +
        '<div class="ft"><button type="button" class="btn" data-close>ปิด</button><button class="btn pri" id="ok">' + I('clock') + 'บันทึก</button></div>';
    document.getElementById('app').insertAdjacentHTML('beforeend', '<div class="ov" role="dialog" aria-modal="true" aria-labelledby="dt"><form class="dlg" novalidate>' + head + body + '</form></div>');
    var ov = document.querySelector('.ov'), f = ov.querySelector('form');
    (f.querySelector('#ct') || f.querySelector('.seg button')).focus();
    ov.addEventListener('click', function (e) {
      if (e.target === ov || e.target.closest('[data-close]')) return closeDlg();
      var k = e.target.closest('.seg button');
      if (k) {
        k.parentElement.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === k ? 'true' : 'false'); });
        f.querySelector('#lv').hidden = k.dataset.k !== 'leave'; f.querySelector('#mt').hidden = k.dataset.k === 'leave';
      }
      var c = e.target.closest('[data-act=away-cancel]');
      if (c) awayCancel(c, Number(c.dataset.aid));
    });
    f.addEventListener('input', function (e) { var er = e.target.nextElementSibling; if (er && er.classList.contains('err')) er.hidden = true; });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = f.querySelector('#ok'), done;
      if (kind === 'capture') {
        var t = f.querySelector('#ct'), p = f.querySelector('#cp');
        t.nextElementSibling.hidden = t.value.trim().length >= 2; p.nextElementSibling.hidden = !!p.value;
        if (t.value.trim().length < 2) return t.focus();
        if (!p.value) return p.focus();
        done = busy(ok, 'กำลังสร้างงาน...');
        api('/prod/capture', { requestId: rid(), title: t.value.trim(), pm: p.value, due: f.querySelector('#cd').value || undefined }).then(function (r) {
          done();
          if (!r.ok) return say(r.error.message);
          me = r.data.me; loadedAt = Date.now(); view = 'mine'; filter = ''; closeDlg(); render();
          say('บันทึกงานแทรกแล้ว · อยู่ใน "กำลังทำ" · รอ PM ยืนยัน');
        });
        return;
      }
      var leave = f.querySelector('.seg [aria-pressed=true]').dataset.k === 'leave', err = f.querySelector('#aerr'), body;
      if (leave) {
        var lf = f.querySelector('#lf').value, lt = f.querySelector('#lt').value;
        body = { kind: 'leave', from: lf, to: lt || lf, part: f.querySelector('input[name=part]:checked').value };
        err.textContent = !lf ? 'เลือกวันที่ลา' : lt && lt < lf ? 'วันที่ "ถึง" ต้องไม่ก่อนวันเริ่ม' : '';
      } else {
        body = { kind: 'meeting', from: f.querySelector('#md').value, start: f.querySelector('#ms').value, end: f.querySelector('#me').value, note: f.querySelector('#mn').value };
        err.textContent = !body.from ? 'เลือกวันที่' : !body.start || !body.end || body.end <= body.start ? 'เวลาจบต้องหลังเวลาเริ่ม' : '';
      }
      err.hidden = !err.textContent;
      if (err.textContent) return;
      done = busy(ok, 'กำลังบันทึก...');
      api('/prod/away', Object.assign({ action: 'add', requestId: rid() }, body)).then(function (r) {
        done();
        if (!r.ok) { err.textContent = r.error.message; err.hidden = false; return; }
        me = r.data; loadedAt = Date.now(); closeDlg(); render();
        say(leave ? 'แจ้งลาแล้ว · PM เห็นในหน้า "รอ PM ยืนยัน"' : 'แจ้งไม่อยู่แล้ว ' + body.start + '–' + body.end);
      });
    });
  }
  // PH-9 / D-122 แก้แทน (override): pick a job, the new state, a reason (required, one tap for the usual ones).
  // Opens from data already on screen; one call saves and returns the person's page (no second load).
  var OVR = { active: [['requeue', 'คืนเข้าคิว', 'เช่น กดเริ่มผิดงาน / ลาป่วย'], ['wait_info', 'รอข้อมูล', 'งานติด รอไฟล์หรือคำตอบ'], ['submit', 'ส่งตรวจแล้ว', 'ส่งไฟล์ให้ CD นอกระบบแล้ว · เข้ารอบตรวจถัดไป']],
    revision: [['wait_info', 'รอข้อมูล', 'งานติด รอไฟล์หรือคำตอบ'], ['submit', 'ส่งตรวจแล้ว', 'ส่งไฟล์แก้ให้ CD นอกระบบแล้ว']],
    queued: [['wait_info', 'รอข้อมูล', 'งานติด รอไฟล์หรือคำตอบ']],
    blocked: [['info_sent', 'ได้ข้อมูลแล้ว · ทำต่อ', 'กลับไปสถานะก่อนติด']] };
  var QUICK = ['ส่งไฟล์ทางแชทแล้ว', 'ลา / ป่วย', 'กดผิดงาน', 'รอไฟล์ลูกค้า'];
  var STATE_TH = { active: 'กำลังทำ', revision: 'แก้ตาม CD', queued: 'ในคิว', blocked: 'รอข้อมูล', in_review: 'รอ CD ตรวจ' };
  function openOverride(from, pickId) {
    lastFocus = from;
    var who = team.people.filter(function (p) { return p.memberId === viewId; })[0];
    var jobs = viewed.tasks.filter(function (t) { return OVR[t.state]; });
    var cur = jobs.filter(function (t) { return t.taskId === pickId; })[0] || jobs[0];
    var opts = function (t) { return OVR[t.state].map(function (o, i) { return '<label class="opt"><input type="radio" name="to" value="' + o[0] + '"' + (i === 0 ? ' checked' : '') + '><span><b>' + o[1] + '</b><span>' + o[2] + '</span></span></label>'; }).join(''); };
    document.getElementById('app').insertAdjacentHTML('beforeend', '<div class="ov" role="dialog" aria-modal="true" aria-labelledby="dt"><form class="dlg" novalidate>' +
      '<header><div><b id="dt">แก้แทน ' + esc(who.name) + '</b><small>ใช้เมื่อเจ้าตัวกดเองไม่ได้ · ประวัติบันทึกชื่อคุณพร้อมเหตุผล</small></div><button type="button" class="ib" data-close aria-label="ปิด">' + I('x') + '</button></header>' +
      '<div class="bd"><label class="fld">งาน<select id="job">' + jobs.map(function (t) { return '<option value="' + esc(t.taskId) + '"' + (t === cur ? ' selected' : '') + '>' + esc((t.jobNumber ? t.jobNumber + ' · ' : '') + t.title) + ' (ตอนนี้: ' + STATE_TH[t.state] + ')</option>'; }).join('') + '</select></label>' +
      '<div class="fld">เปลี่ยนเป็น<div class="ovo" style="display:grid;gap:8px">' + opts(cur) + '</div></div>' +
      '<div class="fld">เหตุผล (บังคับ)<div class="chips qr">' + QUICK.map(function (q) { return '<button type="button" class="btn" data-q="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</div></div>' +
      '<label class="fld">รายละเอียด<textarea id="why" rows="3" maxlength="300" placeholder="เช่น โอมส่งไฟล์ทางแชทแล้ว แต่ลาบ่าย กดเองไม่ได้"></textarea></label>' +
      '<span class="err" id="werr" hidden>พิมพ์เหตุผลก่อนบันทึก · เจ้าของงานจะเห็นข้อความนี้</span>' +
      '<span class="hint">' + esc(who.name) + ' ได้แจ้งเตือนทันที · นับใน "แก้แทน n ครั้ง/สัปดาห์" ของ pilot</span></div>' +
      '<div class="ft"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn pri" id="ok">' + I('check') + 'บันทึกแก้แทน</button></div></form></div>');
    var ov = document.querySelector('.ov'), fm = ov.querySelector('form'), why = fm.querySelector('#why'), err = fm.querySelector('#werr');
    fm.querySelector('#job').addEventListener('change', function (e) { var t = jobs.filter(function (x) { return x.taskId === e.target.value; })[0]; fm.querySelector('.ovo').innerHTML = opts(t); });
    ov.addEventListener('click', function (e) {
      var q = e.target.closest('[data-q]');
      if (q) { why.value = q.dataset.q + (why.value.trim() && why.value.indexOf(q.dataset.q) === -1 ? ' · ' + why.value.trim() : ''); err.hidden = true; return; }
      if (e.target === ov || e.target.closest('[data-close]')) closeDlg();
    });
    fm.addEventListener('input', function () { err.hidden = true; });
    fm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (why.value.trim().length < 3) { err.hidden = false; why.focus(); return; }
      var done = busy(fm.querySelector('#ok'), 'กำลังบันทึก...');
      var tid = fm.querySelector('#job').value, job = jobs.filter(function (x) { return x.taskId === tid; })[0];
      api('/prod/override', { requestId: rid(), memberId: viewId, taskId: tid, version: job.version, action: fm.querySelector('input[name=to]:checked').value, reason: why.value.trim() }).then(function (r) {
        done(); if (!r.ok) return say(r.error.message);
        closeDlg(); viewed = r.data.page; recount(who, viewed); render(); say('แก้แทนแล้ว · แจ้ง ' + who.name + ' แล้ว');
      });
    });
  }
  function recount(p, page) {   // the person's card summary, from the page we already have (no reload of the list)
    p.queued = p.active = p.blocked = p.review = 0;
    page.tasks.forEach(function (t) { if (t.state === 'in_review') p.review++; else if (t.state === 'revision' || t.state === 'active') p.active++; else if (t.state === 'blocked') p.blocked++; else if (t.state === 'queued') p.queued++; });
  }
  function closeDlg() { var ov = document.querySelector('.ov'); if (ov) { ov.remove(); if (lastFocus && lastFocus.isConnected) lastFocus.focus(); } }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeDlg(); closeMenus(); } });

  load();
})();
