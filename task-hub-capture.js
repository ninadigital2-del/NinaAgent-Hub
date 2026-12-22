// GEM Task Hub — "ให้ AI อ่าน" tab inside "+ New Task" (CR-1, D-044 / D-054 / D-055).
// Talks to the Meeting Agent JSON API (doPost) with the same Task Hub login.
// D-056 / D-057: QT quota per card (read from the Scope Baseline formulas via
// the Meeting Agent) and a duplicate check of follow-ups (Task Hub similarTasks).
// The review step is the one in use in the Meeting Agent page since 2026-12-08:
// one card per Project, Project picker on every card, "ไม่ผูก Project" for
// follow-ups, follow-up / production switch per row, "สร้างงาน N รายการ".
// D-067: what the AI extracted is saved as a per-person draft (Task Hub API
// saveDraft/listDrafts/getDraft/discardDraft) so a closed tab loses nothing.
// Rules: every value from the server or the person goes through esc() before it
// joins HTML; no inline handlers (CSP) — clicks are delegated via data-act.
(function () {
  'use strict';

  var MA_URLS = {
    staging: '',
    production: 'https://script.google.com/macros/s/AKfycbzPkqKjpJWP8f4y7Uw5d0h-ClzrpGLKqk_JE-NeqTQvHDeBO0KwbIeiEU1fehjT_PQg/exec'
  };
  var q = new URLSearchParams(location.search);
  var MA_URL = MA_URLS[q.get('env') === 'staging' ? 'staging' : 'production'];
  // Test-only override, honoured on localhost ONLY (same rule as the Task Hub API).
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') MA_URL = q.get('ma') || MA_URL;

  var FOLLOW_UP_TYPES = ['General', 'Operation', 'Project Management'];
  var NEW_PROJECT = '__new', NO_PROJECT = '__none';
  var DROP_MAX_BYTES = 8 * 1024 * 1024;
  var MA_ROLES = ['PM', 'COO', 'CEO'];
  var IC = {
    plus: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M10 4v12M4 10h12"/></svg>',
    trash: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10"/></svg>',
    person: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="7" r="3"/><path d="M4 17c1-3 3.5-4.5 6-4.5s5 1.5 6 4.5"/></svg>',
    clip: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.4 11.1l-9.2 9.2a6 6 0 01-8.5-8.5l9.2-9.2a4 4 0 015.7 5.7l-9.2 9.2a2 2 0 01-2.8-2.8l8.5-8.5"/></svg>',
    link: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></svg>'
  };

  var host = null;   // functions from task-hub.js (session, me, toast, busy, netBusy, onCreated)
  var S = null;      // tab state
  function fresh() {
    return { view: 'input', text: '', title: '', date: today(), sources: [], driveOpen: false,
      boot: null, tasks: [], phase: 'review', busy: false, savedFolderUrl: '', meetingDate: '', meetingTitle: '',
      brandOptions: {}, errors: [], doneList: [], doneText: '', quota: {},
      draftId: '', drafts: null, draftSave: '', draftAt: '', confirmDel: '', openingId: '' };
  }
  var seq = 0;
  function newId(p) { return p + (++seq) + Math.random().toString(36).slice(2, 8); }
  function today() { var t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function pane() { return $('aiPane'); }

  function canUse(me) {
    if (!MA_URL || !me) return false;
    if (me.isAdmin === true) return true;
    if (Array.isArray(me.tools)) return me.tools.indexOf('meeting') !== -1;
    return (me.roles || []).some(function (r) { return MA_ROLES.indexOf(r) !== -1; });
  }

  // ---------- Meeting Agent API ----------
  function call(action, data, timeoutMs) {
    host.netBusy(1);
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, timeoutMs || 60000);
    return fetch(MA_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, session: host.session(), data: data || {} }),
      signal: ctrl ? ctrl.signal : undefined, credentials: 'omit', redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: { code: 'NETWORK', message: 'เชื่อมต่อ Meeting Agent ไม่ได้ กรุณาลองใหม่' } }; })
      .then(function (res) {
        clearTimeout(timer); host.netBusy(-1);
        if (!res || !res.ok) throw new Error((res && res.error && res.error.message) || 'ระบบขัดข้อง');
        return res.data;
      });
  }

  // ---------- drafts (D-067) ----------
  var SAVE_DELAY = 1500, saveTimer = null, saving = false, saveAgain = false;
  var TRANSIENT = { dup: 1, dupMode: 1, _dupChecked: 1, _quota: 1, _noteReq: 1 };
  function clock(d) { d = d || new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function snapshot() {
    return JSON.parse(JSON.stringify({ v: 1, date: S.date, meetingDate: S.meetingDate, meetingTitle: S.meetingTitle, savedFolderUrl: S.savedFolderUrl, phase: S.phase, tasks: S.tasks },
      function (k, v) { return TRANSIENT[k] ? undefined : v; }));
  }
  function draftCounts() {
    var total = 0, created = 0;
    S.tasks.forEach(function (p) { (p.sub_tasks || []).forEach(function (x) { total++; if (x.synced || x.notion_page_id) created++; }); });
    return { total: total, created: created, projects: S.tasks.length };
  }
  function draftTitle() {
    var t = String(S.meetingTitle || S.title || '').trim();
    if (!t && S.tasks.length) t = cardLabel(S.tasks[0]);
    return t || 'ร่างจากการให้ AI อ่าน';
  }
  function autoLine() {
    var el = $('aiAutoLine'); if (!el) return;
    var m = S.draftSave;
    el.innerHTML = m === 'saving' ? '<span class="autosave"><i class="dot-spin"></i> กำลังบันทึกร่าง…</span>' :
      m === 'err' ? '<div class="errbox"><span>⚠️ บันทึกร่างไม่สำเร็จ — งานที่แก้ยังอยู่ในหน้านี้ ระบบจะลองใหม่เมื่อมีการแก้ไข</span><button type="button" class="btn" data-act="retrysave">ลองบันทึกใหม่</button></div>' :
      m === 'ok' ? '<span class="autosave ok">บันทึกร่างอัตโนมัติ ' + esc(S.draftAt) + '</span>' : '';
  }
  function saveDraftNow() {
    clearTimeout(saveTimer); saveTimer = null;
    if (S.view !== 'review' || !S.tasks.length || S.busy) return Promise.resolve();
    if (saving) { saveAgain = true; return Promise.resolve(); }
    saving = true; S.draftSave = 'saving'; autoLine();
    var c = draftCounts(), mine = S;
    return host.api('saveDraft', { draftId: S.draftId, title: draftTitle(), payload: snapshot(), total: c.total, created: c.created, projects: c.projects }, null, { quiet: true })
      .then(function (res) {
        if (mine !== S) return;   // the tab was reset meanwhile
        if (res && res.ok) { S.draftId = res.data.draftId; S.draftSave = 'ok'; S.draftAt = clock(); }
        else { S.draftSave = 'err'; if (res && res.error && res.error.code === 'VALIDATION') host.toast(res.error.message, true); }
      }).catch(function () { S.draftSave = 'err'; })
      .then(function () {
        saving = false; autoLine();
        if (saveAgain) { saveAgain = false; scheduleSave(); }
      });
  }
  function scheduleSave() {
    if (S.view !== 'review' || !S.tasks.length || S.busy) return;
    clearTimeout(saveTimer); saveTimer = setTimeout(saveDraftNow, SAVE_DELAY);
  }
  // Everything created (or the person left on purpose): the draft has done its job.
  function dropDraft() {
    clearTimeout(saveTimer); saveTimer = null; saveAgain = false;
    var id = S.draftId; S.draftId = ''; S.draftSave = '';
    if (id) host.api('discardDraft', { draftId: id }, null, { quiet: true }).catch(function () {});
    S.drafts = null;
  }
  function loadDrafts() {
    return host.api('listDrafts', {}, null, { quiet: true }).then(function (res) {
      S.drafts = res && res.ok ? res.data.drafts : null;
      if (S.view === 'input') showBanner();
      else if (S.view === 'drafts') renderDrafts();
    }).catch(function () {});
  }
  function daysLeft(iso) { return Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400000)); }
  function whenText(iso) {
    var d = new Date(iso), n = new Date();
    if (d.toDateString() === n.toDateString()) return 'วันนี้ ' + clock(d);
    return d.getDate() + ' ' + (TH_MONTHS[d.getMonth()] || '');
  }
  function showBanner() {
    var old = pane().querySelector('.dbanner'); if (old) old.remove();
    if (S.view !== 'input' || !S.drafts || !S.drafts.length) return;
    var soon = S.drafts.reduce(function (m, d) { return Math.min(m, daysLeft(d.expiresAt)); }, 99);
    pane().insertAdjacentHTML('afterbegin', '<div class="dbanner"><span>📝 คุณมี <b>ร่างที่ยังไม่ยืนยัน ' + S.drafts.length + ' รายการ</b> · ร่างเก่าสุดจะหมดอายุใน ' + soon + ' วัน</span>' +
      '<button type="button" class="btn" data-act="opendrafts">ดูร่างของฉัน</button></div>');
  }
  function renderDrafts() {
    if (S.view !== 'drafts') return;
    setWide(false);
    var list = S.drafts;
    var body = list === null ? '<div class="empty"><span class="spinner"></span> กำลังโหลด…</div>' :
      !list.length ? '<div class="empty">ไม่มีร่างค้าง — งานที่ AI อ่านแล้วแต่ยังไม่ยืนยัน จะมารออยู่ที่นี่</div>' :
      '<div class="dlist">' + list.map(function (d) {
        var m = d.summary || {}, left = daysLeft(d.expiresAt), rest = Math.max(0, m.total - m.created), pct = m.total ? Math.round(m.created / m.total * 100) : 0;
        var opening = S.openingId === d.draftId, confirm = S.confirmDel === d.draftId;
        var tag = left <= 7 ? '<span class="dtag exp">หมดอายุใน ' + left + ' วัน</span>' : m.created ? '<span class="dtag part">ยืนยันแล้ว ' + m.created + '/' + m.total + '</span>' : '<span class="dtag review">รอตรวจ</span>';
        var acts = confirm ?
          '<div class="confirmbox"><b>ทิ้งร่าง “' + esc(d.title) + '” ?</b><span class="muted">ลบแล้วกู้คืนไม่ได้ · งานที่สร้างไปแล้วไม่ถูกลบ</span><div class="acts"><button type="button" class="btn" data-act="draftno">ยกเลิก</button><button type="button" class="btn btn-danger" data-act="draftyes" data-id="' + esc(d.draftId) + '">ทิ้งร่าง</button></div></div>' :
          '<div class="acts"><button type="button" class="danger-lk" data-act="draftdel" data-id="' + esc(d.draftId) + '"' + (S.openingId ? ' disabled' : '') + '>ทิ้งร่าง</button>' +
          '<button type="button" class="btn btn-primary" data-act="draftopen" data-id="' + esc(d.draftId) + '"' + (S.openingId ? ' disabled' : '') + '>' + (opening ? '<span class="dot-spin"></span> กำลังเปิด…' : 'เปิดต่อ') + '</button></div>';
        return '<div class="dcard' + (left <= 7 ? ' warn' : '') + '"><div class="top"><div><h3>' + esc(d.title) + '</h3><div class="meta"><span>' + m.total + ' งาน · ' + m.projects + ' Project</span><span>·</span><span>แก้ล่าสุด ' + esc(whenText(d.updatedAt)) + '</span></div></div>' + tag + '</div>' +
          '<div class="prog"><i style="width:' + pct + '%"></i></div><div class="meta"><span>เหลือ ' + rest + ' งานรอตรวจ · หมดอายุใน ' + left + ' วัน</span></div>' + acts + '</div>';
      }).join('') + '</div>';
    pane().innerHTML = '<div class="cap-head"><h3>ร่างที่ยังไม่ยืนยัน' + (list && list.length ? ' <span class="dtag review">' + list.length + '</span>' : '') + '</h3><button type="button" class="btn" data-act="draftsback">← กลับ</button></div>' + body +
      '<p class="legend">เห็นเฉพาะร่างของตัวเอง · ร่างที่ไม่ได้แตะ 30 วันจะถูกลบ</p>';
  }
  function openDraft(id) {
    if (S.openingId) return;
    S.openingId = id; S.confirmDel = ''; renderDrafts();
    var mine = S;
    Promise.all([host.api('getDraft', { draftId: id }, null, { quiet: false }), call('bootstrap', {}, 120000)]).then(function (r) {
      if (mine !== S) return;
      var g = r[0], boot = r[1];
      if (!g || !g.ok) throw new Error((g && g.error && g.error.message) || 'เปิดร่างไม่สำเร็จ');
      if (!boot || !boot.ok) throw new Error((boot && boot.error) || 'โหลดรายชื่อ Project ไม่สำเร็จ');
      var d = g.data.payload || {};
      S.boot = boot; S.draftId = g.data.draftId; S.date = d.date || S.date; S.meetingDate = d.meetingDate || ''; S.meetingTitle = d.meetingTitle || '';
      S.title = S.meetingTitle; S.savedFolderUrl = d.savedFolderUrl || ''; S.phase = d.phase === 'partial' ? 'partial' : 'review'; S.errors = [];
      S.tasks = Array.isArray(d.tasks) ? d.tasks : [];
      S.openingId = ''; S.draftSave = 'ok'; S.draftAt = clock(new Date(g.data.updatedAt));
      S.tasks.forEach(function (p) { if (p._sop && p._sop.state === 'loading') p._sop = null; });
      var made = draftCounts().created;
      S.view = 'review'; renderReview();
      S.tasks.forEach(loadQuota); S.tasks.forEach(loadSop); checkDuplicates();
      if (made) host.toast('กลับมาจากร่างเดิม — ' + made + ' งานสร้างไปแล้ว (ล็อกไว้ ไม่สร้างซ้ำ)');
    }).catch(function (e) {
      if (mine !== S) return;
      S.openingId = ''; host.toast(e.message, true); loadDrafts(); renderDrafts();
    });
  }

  // ---------- step 1: text + files ----------
  function fileToBase64(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(',')[1] || ''); };
      fr.onerror = function () { reject(new Error('อ่านไฟล์ในเครื่องไม่สำเร็จ')); };
      fr.readAsDataURL(file);
    });
  }
  function addFiles(list) {
    Array.prototype.forEach.call(list || [], function (file) {
      var src = { id: newId('s'), name: file.name, size: file.size, file: file, ref: '', status: 'working', text: '' };
      S.sources.push(src); ingest(src);
    });
    renderInput();
  }
  function addDrive(ref) {
    ref = String(ref || '').trim();
    if (!ref) { host.toast('วางลิงก์หรือ ID ไฟล์จาก Drive ก่อน', true); return; }
    if (S.sources.some(function (x) { return x.ref === ref && x.status !== 'error'; })) { host.toast('ไฟล์นี้เพิ่มไว้แล้ว', true); return; }
    var src = { id: newId('s'), name: 'ไฟล์จาก Drive', ref: ref, drive: true, status: 'working', text: '' };
    S.sources.push(src); S.driveOpen = false; convert(src); renderInput();
  }
  function ingest(src) {
    src.status = 'working'; src.error = '';
    var file = src.file;
    var p;
    if (file.size > DROP_MAX_BYTES) p = Promise.reject(new Error('ไฟล์ใหญ่เกิน 8 MB — อัปโหลดเข้า Drive แล้วใช้ "ลิงก์ Drive" แทน'));
    else if (/\.txt$/i.test(file.name) || file.type === 'text/plain') {
      p = file.text().then(function (t) { if (!t.trim()) throw new Error('ไฟล์ว่างเปล่า'); src.text = t; src.label = 'ข้อความ / แชท'; src.status = 'done'; });
    } else {
      p = (src.ref ? Promise.resolve() : fileToBase64(file).then(function (b64) {
        return call('uploadFile', { name: file.name, mime: file.type || '', base64: b64 }, 120000).then(function (up) {
          if (!up || !up.ok) throw new Error((up && up.error) || 'อัปโหลดไม่สำเร็จ');
          src.ref = up.id;
        });
      })).then(function () { return convert(src, true); });
    }
    return p.catch(function (e) { src.status = 'error'; src.error = e.message; }).then(renderInput);
  }
  function convert(src, inner) {
    src.status = 'working'; src.error = '';
    if (!inner) renderInput();
    // Transcribing a long recording can take minutes (Apps Script allows 6).
    return call('convertDriveFile', { ref: src.ref }, 370000).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || 'แปลงไม่สำเร็จ');
      src.name = r.name || src.name; src.label = String(r.label || '').replace(/^[^฀-๿A-Za-z]+/, '');
      src.text = r.text || ''; src.status = 'done';
    }).catch(function (e) { src.status = 'error'; src.error = e.message; }).then(function () { if (!inner) renderInput(); });
  }
  function mb(n) { return n ? (n / 1048576).toFixed(n < 1048576 ? 2 : 1) + ' MB' : ''; }

  function combinedText() {
    var parts = [S.text.trim()];
    S.sources.forEach(function (s) { if (s.status === 'done' && s.text) parts.push('=== ' + (s.label || 'ไฟล์') + ' · ' + s.name + ' ===\n' + s.text); });
    return parts.filter(Boolean).join('\n\n');
  }

  function renderInput() {
    if (S.view !== 'input') return;
    var files = S.sources.map(function (s) {
      var st = s.status === 'working' ? '<span class="spinner"></span> กำลังแปลง…' :
        s.status === 'error' ? '<span class="err">' + esc(s.error || 'ไม่สำเร็จ') + '</span> <button type="button" class="rm" data-act="retry" data-id="' + esc(s.id) + '">ลองใหม่</button>' :
        esc(s.label || '') + (s.size ? ' · ' + mb(s.size) : '') + (s.drive ? ' · Drive' : '');
      return '<span class="file ' + s.status + '"><b>' + esc(s.name) + '</b> ' + st + ' <button type="button" class="rm" data-act="rmfile" data-id="' + esc(s.id) + '">ลบ</button></span>';
    }).join('');
    var waiting = S.sources.some(function (s) { return s.status === 'working'; });
    var drive = S.driveOpen ? '<div class="drive"><input id="aiDrive" placeholder="วางลิงก์หรือ ID ไฟล์จาก Google Drive" autocomplete="off"><button type="button" class="btn" data-act="adddrive">เพิ่ม</button></div>' : '';
    pane().innerHTML =
      '<div class="composer" id="aiDrop">' +
        '<textarea id="aiText" placeholder="วางข้อความประชุม แชท LINE หรือโน้ต — หรือแนบไฟล์เสียง รูป PDF Word ด้านล่าง (วางรูปจากคลิปบอร์ดด้วย Ctrl/Cmd+V ได้)">' + esc(S.text) + '</textarea>' +
        (files ? '<div class="files">' + files + '</div>' : '') + drive +
        '<div class="tools"><div class="l">' +
          '<button type="button" class="ib" data-act="pick">' + IC.clip + 'แนบไฟล์</button>' +
          '<button type="button" class="ib" data-act="drive">' + IC.link + 'ลิงก์ Drive</button>' +
        '</div><span class="muted">รูป · ลายมือ · PDF · Word · เสียง · แชท LINE (.txt)</span></div>' +
        '<input type="file" id="aiFile" multiple hidden accept="audio/*,image/*,application/pdf,.pdf,.doc,.docx,.txt,text/plain">' +
      '</div>' +
      '<div class="ctx">' +
        '<label class="pillsel"><span class="k">ชื่อประชุม</span><input id="aiTitle" placeholder="ไม่บังคับ" maxlength="200" value="' + esc(S.title) + '"></label>' +
        '<label class="pillsel"><span class="k">วันที่ประชุม</span><input id="aiDate" type="date" value="' + esc(S.date) + '"></label>' +
      '</div>' +
      '<div class="foot"><span class="muted">AI ทำร่างให้ตรวจก่อนเสมอ · งานติดตามที่ไม่รู้เจ้าของ = คุณ</span>' +
        '<button type="button" class="btn btn-primary go" id="aiGo" data-act="analyze"' + (waiting ? ' disabled' : '') + '>' + (waiting ? 'รอไฟล์แปลงเสร็จ…' : 'ให้ AI อ่าน') + '</button></div>';
    if (S.driveOpen) $('aiDrive').focus();
  }

  // ---------- step 2: analyze ----------
  function analyze(btn) {
    var text = combinedText();
    if (!text) { host.toast('ยังไม่มีข้อความ — พิมพ์ วาง หรือแนบไฟล์ก่อน', true); return; }
    if (S.sources.some(function (s) { return s.status === 'working'; })) return;
    var restore = host.busy(btn, 'กำลังส่งให้ AI...');
    var n = S.sources.filter(function (s) { return s.status === 'done'; }).length;
    S.view = 'reading'; setWide(false);
    pane().innerHTML = '<div class="reading"><div class="orb"></div><h3>AI กำลังอ่าน' + (n ? ' ' + n + ' ไฟล์และข้อความ' : 'ข้อความ') + '…</h3>' +
      '<div class="checks">' + (n ? '<div class="d">แปลงไฟล์เป็นข้อความ</div>' : '') + '<div class="n">แยกงาน + จับคู่ Project</div></div>' +
      '<span class="muted">ปกติไม่เกิน 1 นาที</span></div>';
    S.meetingText = text;
    call('analyze', { input: { text: text, meetingDate: S.date, title: S.title } }, 370000).then(function (r) {
      restore();
      if (!r || !r.ok) throw new Error((r && r.error) || 'วิเคราะห์ไม่สำเร็จ');
      S.boot = r.boot; S.meetingDate = r.meetingDate; S.meetingTitle = S.title; S.savedFolderUrl = r.savedFolderUrl || '';
      S.phase = 'review'; S.errors = [];
      S.tasks = (r.projects || []).map(function (p) {
        var proj = Object.assign({}, p, {
          _aiMatch: p.match_status, _aiName: /ยังไม่ระบุ Project/.test(p.project_name || '') ? '' : (p.project_name || ''),
          scopeItemIds: [], _projSyncId: newId('p_'),
          sub_tasks: (p.sub_tasks || []).map(function (s) { return Object.assign({}, s, { _syncId: newId('t_'), checked: true, synced: false }); })
        });
        if (proj.project_id) applyProjectMeta(proj, proj.project_id, true);
        if (proj.match_status === 'uncertain') proj.project_id = '';
        return proj;
      });
      if (r.saveWarning) host.toast(r.saveWarning, true);
      S.draftSave = '';
      S.view = 'review'; renderReview();
      S.tasks.forEach(loadQuota);
      S.tasks.forEach(loadSop);
      checkDuplicates();
      saveDraftNow();
    }).catch(function (e) {
      restore();
      S.view = 'input'; renderInput();
      host.toast('วิเคราะห์ไม่สำเร็จ: ' + e.message, true);
    });
  }

  // ---------- step 3: review (same rules as the Meeting Agent page) ----------
  function brandNameById(id) { var b = id && S.boot.brands.filter(function (x) { return x.id === id; })[0]; return b ? b.name : ''; }
  function applyProjectMeta(proj, id, fromAi) {
    var np = S.boot.projects.filter(function (x) { return x.id === id; })[0];
    if (!np) return;
    proj.project_id = np.id; proj.project_name = np.name; proj.match_status = 'exact';
    var bn = brandNameById(np.brandId);
    if (bn || !fromAi) proj.brand = bn;
    if (np.owner || !fromAi) proj.owner = np.owner || '';
  }
  function hasBrand(name) { return !!name && S.boot.brands.some(function (b) { return b.name === name; }); }

  // ---------- owner of each follow-up (COO 2026-12-10) ----------
  // Card owner: picked by a person, else the Project's PM, else whoever presses create.
  // Row owner: picked by a person, else the name the AI heard (only when it is exactly
  // one team member), else the card owner. Production rows are assigned on the Capacity Board.
  function members() { return (host.members && host.members()) || []; }
  function meId() { var me = host.me(); return (me && me.memberId) || ''; }
  function memberName(mid) { var m = members().filter(function (x) { return x.id === mid; })[0]; return m ? m.name : ''; }
  function normName(v) {
    return String(v || '').toLowerCase().replace(/^\s*pm\s*-\s*/, '').replace(/^\s*(พี่|น้อง|คุณ|p'|p\.|k\.|khun)\s*/, '').replace(/[\s'’.]/g, '');
  }
  function memberByName(v) {
    var found = {};
    String(v || '').split(/[,/&+]|และ/).forEach(function (part) {
      var n = normName(part); if (n.length < 2) return;
      var hits = members().filter(function (m) { return normName(m.name) === n; });
      if (hits.length === 1) found[hits[0].id] = true;
    });
    var ids = Object.keys(found);
    return ids.length === 1 ? ids[0] : '';
  }
  function cardOwner(p) {
    if (p._ownerManual && p.owner_id) return p.owner_id;
    return (p.match_status !== 'none' && memberByName(p.owner)) || meId();
  }
  function rowGuess(s) {
    var key = members().length + '|' + (s.owner_hint || '');   // members may arrive after the first render
    if (s._guessFor !== key) { s._guessFor = key; s._guess = memberByName(s.owner_hint); }
    return s._guess;
  }
  function rowOwner(p, s) {
    if (s._ownerManual && s.owner_id) return s.owner_id;
    return rowGuess(s) || cardOwner(p);
  }
  function memberOptions(value) {
    var list = members();
    if (value && !list.some(function (m) { return m.id === value; })) list = [{ id: value, name: memberName(value) || 'คุณ' }].concat(list);
    return optionList(list, value, id, nm);
  }
  function pickProject(i, value) {
    var p = S.tasks[i]; if (!p) return;
    p._picked = true; p._leadTouched = false;
    if (value === NO_PROJECT) { p.match_status = 'none'; p.project_id = ''; if (!hasBrand(p.brand)) p.brand = ''; }
    else if (value === NEW_PROJECT) {
      p.match_status = 'new'; p.project_id = ''; p.project_name = p._aiName || '';
      if (!hasBrand(p.brand)) p.brand = '';
      if (S.boot.owners.indexOf(p.owner) === -1) p.owner = '';
      if (p.brand) loadBrandOptions(i);
    } else if (value) applyProjectMeta(p, value, false);
    else { p.match_status = 'uncertain'; p.project_id = ''; }
    p.scope_changed = false; p._qtEdit = false; if (value !== NEW_PROJECT) p.scopeItemIds = [];
    loadQuota(p); loadSop(p);
    renderReview();
  }
  // C: a follow-up in a card with a Project can be linked to the brand only (COO 2026-12-09).
  function unlinked(s) { return s.link_project === false && effectiveTarget(s) === 'taskhub' && !s.notion_page_id; }
  function pending(s) { return !s.synced && !s.notion_page_id && !s.noted; }
  function cardLabel(p) {
    if (p.match_status === 'none') return 'ไม่ผูก Project' + (p.brand ? ' · ' + p.brand : '');
    return String(p.project_name || '').trim() || (p.match_status === 'new' ? 'Project ใหม่ (ยังไม่ตั้งชื่อ)' : 'ยังไม่เลือก Project');
  }
  function newCard(brand) {
    return { project_name: '', brand: brand || '', owner: '', match_status: 'new', project_id: '', _aiMatch: '', _aiName: '', _picked: true, scopeItemIds: [], lead_status: '-', _projSyncId: newId('p_'), sub_tasks: [] };
  }
  // B: move one row to another card (or to a new Project card). Undo puts it back.
  function moveRow(pi, si, dest) {
    var from = S.tasks[pi], row = from && from.sub_tasks[si]; if (!row || row.synced) return;
    var to = dest === 'new' ? newCard(from.brand) : S.tasks[+dest];
    if (!to || to === from) return;
    if (dest === 'new') S.tasks.splice(pi + 1, 0, to);
    from.sub_tasks.splice(si, 1); to.sub_tasks.push(row);
    if (to.match_status === 'none') row.link_project = true;
    renderReview();
    if (dest === 'new' && to.brand) loadBrandOptions(S.tasks.indexOf(to));
    host.toast('ย้าย “' + String(row.name || 'งาน').slice(0, 40) + '” ไป ' + cardLabel(to) + ' แล้ว', false, { label: 'เลิกทำ', fn: function () {
      var at = to.sub_tasks.indexOf(row); if (at < 0 || row.synced) return;
      to.sub_tasks.splice(at, 1); from.sub_tasks.splice(Math.min(si, from.sub_tasks.length), 0, row);
      if (dest === 'new' && !to.sub_tasks.length) { var ci = S.tasks.indexOf(to); if (ci >= 0) S.tasks.splice(ci, 1); }
      renderReview();
    } });
  }
  function effectiveTarget(s) {
    if (s.target === 'taskhub' || s.target === 'production') return s.target;
    return FOLLOW_UP_TYPES.indexOf(s.work_type) !== -1 ? 'taskhub' : 'production';
  }
  function isTaskHubDone(s) { return String(s.notion_page_id || '').indexOf('th:') === 0; }

  // ---------- Lead Project + tasks suggested from the SOP (D-076, SOP Intelligence block A) ----------
  // A Lead Project is work still being pitched. Ticked = Pitching SOP and no QT quota; unticked = the
  // Service Type SOP. Default: the Project's own Lead Status, or the AI's guess for a new one. The AI only
  // suggests; every SOP row starts unticked and a person adds what they want (D-047).
  var LEAD_RE = /^Lead -/;
  function projectMeta(p) { return p.project_id ? S.boot.projects.filter(function (x) { return x.id === p.project_id; })[0] : null; }
  function leadApplies(p) { return p.match_status === 'new' || !!p.project_id; }
  function ensureLead(p) {
    if (p._leadTouched) return;
    var np = projectMeta(p);
    p.is_lead = leadApplies(p) && LEAD_RE.test((np ? np.leadStatus : p.lead_status) || '');
  }
  function sopServiceId(p) { var np = projectMeta(p); return np && np.serviceTypeId || ''; }
  function sopKey(p) { return p.is_lead ? 'lead' : 'svc:' + sopServiceId(p); }
  var sopQueue = Promise.resolve();
  function loadSop(p) {
    ensureLead(p);
    if (!leadApplies(p) || (!p.is_lead && !sopServiceId(p))) { p._sop = null; return; }
    var key = sopKey(p);
    if (p._sop && p._sop.key === key && p._sop.state !== 'error') return;
    var mine = S, req = p._sop = { key: key, state: 'loading' };
    sopQueue = sopQueue.then(function () {
      if (mine !== S || p._sop !== req) return null;
      var st = (S.boot.serviceTypes || []).filter(function (x) { return x.id === sopServiceId(p); })[0];
      return call('sopSuggest', { input: { isLead: !!p.is_lead, serviceTypeId: sopServiceId(p), serviceType: st ? st.name : '', projectName: p.project_name || '',
        meetingText: S.meetingText || '', meetingTasks: (p.sub_tasks || []).map(function (x) { return String(x.name || '').trim(); }).filter(Boolean) } }, 120000);
    }).then(function (r) {
      if (r === null || p._sop !== req) return;
      if (!r || !r.ok) throw new Error((r && r.error) || 'ไม่สำเร็จ');
      p._sop = Object.assign({ key: key, state: 'ok' }, r);
    }).catch(function () { if (p._sop === req) p._sop = { key: key, state: 'error' }; })
      .then(function () { if (mine === S && S.view === 'review') { renderReview(); scheduleSave(); } });
  }
  function sopPicked(p, key) { return (p.sub_tasks || []).some(function (x) { return x.from_sop === key; }); }
  function toggleSop(p, key, on) {
    var all = ((p._sop && p._sop.suggestions) || []).concat((p._sop && p._sop.optional) || []);
    var r = all.filter(function (x) { return x.key === key; })[0];
    if (!r) return;
    if (!on) { p.sub_tasks = (p.sub_tasks || []).filter(function (x) { return x.from_sop !== key || x.synced; }); return; }
    if (sopPicked(p, key)) return;
    p.sub_tasks = (p.sub_tasks || []).concat([{ name: r.name, work_type: 'General', target: r.destination === 'production' ? 'production' : 'taskhub', status: 'Not started',
      due_date: '', owner_hint: '', from_sop: r.key, _syncId: newId('t_'), checked: true, synced: false }]);
  }
  function leadBoxHTML(p, i) {
    if (!leadApplies(p)) return '';
    var locked = (p.sub_tasks || []).some(function (s) { return s.synced; });
    return '<div class="leadbox"><label><input type="checkbox" data-act="lead" data-i="' + i + '"' + (p.is_lead ? ' checked' : '') + (locked ? ' disabled' : '') + '> เป็น Lead Project</label>' +
      '<div class="why">งานที่อยู่ระหว่าง Pitching ยังไม่ได้งาน</div></div>';
  }
  function sopRowHTML(r, i, p) {
    var tag = r.level === 'Core' ? '<span class="tag t-ok">หลัก</span>' : '<span class="tag t-fu">ตามเงื่อนไข</span>';
    var sub = [r.reason, r.destination === 'production' ? 'Production' : 'Task Hub', r.role].filter(Boolean).map(esc).join(' · ');
    return '<label class="sop-row"><input type="checkbox" data-act="sop" data-i="' + i + '" data-k="' + esc(r.key) + '"' + (sopPicked(p, r.key) ? ' checked' : '') + ' aria-label="' + esc(r.name) + '">' +
      '<span><span class="t">' + esc(r.name) + '</span>' + tag + '<br><span class="sub">' + sub + '</span></span></label>';
  }
  function sopHTML(p, i) {
    var s = p._sop; if (!s) return '';
    if (s.state === 'loading') return '<div class="sopsec"><div class="sopmeta"><span class="spinner"></span> กำลังหางานจาก SOP…</div></div>';
    if (s.state === 'error') return '<div class="sopsec"><div class="sopmeta">หางานจาก SOP ไม่สำเร็จ <button type="button" class="lk" data-act="sopretry" data-i="' + i + '">ลองใหม่</button></div></div>';
    var rows = s.suggestions || [], extra = s.optional || [];
    if (!s.sop || !s.sop.total) return '<div class="sopmeta quiet">ยังไม่มีสูตรงานจาก SOP สำหรับ Project นี้ ระบบจึงแสดงเฉพาะงานจากการประชุม</div>';
    if (!rows.length && !extra.length) return '';
    var draft = s.sop.status && s.sop.status !== 'Active' ? '<div class="soft">' + esc(s.sop.title) + ' ยังเป็น ' + esc(s.sop.status) + ' ใช้เป็นแนวทางเท่านั้น</div>' : '';
    return '<div class="sopsec"><div class="sophead"><b>งานแนะนำจาก ' + esc(s.sop.title) + '</b><span>แนะนำ ' + rows.length + ' จาก ' + s.sop.total + ' งาน · ยังไม่ติ๊ก</span></div>' + draft +
      rows.map(function (r) { return sopRowHTML(r, i, p); }).join('') +
      (extra.length ? '<details><summary>งานเสริมจาก SOP (' + extra.length + ')</summary>' + extra.map(function (r) { return sopRowHTML(r, i, p); }).join('') + '</details>' : '') + '</div>';
  }

  // ---------- QT quota (D-050 / D-057): numbers come from the Scope Baseline formulas ----------
  // The formulas count every task of every Project on the QT line, except Project
  // Management / Operation, by Due Date month (Retainer) or in total (Deliverable).
  // This page only adds the rows it is about to create; it never blocks.
  var NOT_COUNTED_TYPES = ['Project Management', 'Operation'];
  var TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  function thMonth(ym) { return TH_MONTHS[+String(ym).slice(5, 7) - 1] || ym; }
  function quotaKey(p) {
    if (p.is_lead) return '';
    if (p.match_status === 'none' || p.match_status === 'uncertain') return '';
    if (p.project_id && !p.scope_changed) return 'p:' + p.project_id;
    if (p.project_id || p.match_status === 'new') return 's:' + (p.scopeItemIds || []).slice().sort().join(',');
    return '';
  }
  function loadQuota(p) {
    var key = quotaKey(p);
    if (!key || S.quota[key] || key === 's:') return;
    S.quota[key] = { loading: true };
    var data = key.indexOf('p:') === 0 ? { projectId: p.project_id } : { scopeItemIds: (p.scopeItemIds || []).slice() };
    call('quota', data).then(function (r) {
      S.quota[key] = r && r.ok ? { lines: r.lines || [], ids: r.scopeItemIds || [] } : { error: (r && r.error) || 'โหลดไม่สำเร็จ' };
    }).catch(function (e) { S.quota[key] = { error: e.message }; })
      .then(function () { if (S.view === 'review') renderReview(); });
  }
  function quotaOf(p) {
    var key = quotaKey(p);
    if (key === 's:') return { lines: [], ids: [] };
    return key ? S.quota[key] || null : null;
  }
  function counts(s) {
    return !s.synced && !s.notion_page_id && s.checked && s.dupMode !== 'skip' && effectiveTarget(s) === 'production' &&
      NOT_COUNTED_TYPES.indexOf(s.work_type) === -1;
  }
  function lineLabel(l) {
    var name = String(l.item || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean).pop() || l.item || '';
    return (l.lineNo ? 'L' + l.lineNo + ' · ' : '') + name;
  }
  // Per card: the numbers after this create, and which lines go over.
  function quotaCalc(p) {
    var q = quotaOf(p);
    if (!q || !q.lines) return null;
    var month = today().slice(0, 7), rows = (p.sub_tasks || []).filter(counts);
    var nowN = rows.filter(function (s) { return String(s.due_date || '').slice(0, 7) === month; }).length;
    var out = { lines: [], over: [], monthly: false, total: false };
    q.lines.forEach(function (l) {
      var o = { l: l, label: lineLabel(l) };
      if (l.itemType === 'Retainer' && l.monthTarget) {
        out.monthly = true;
        o.kind = 'month'; o.target = l.monthTarget; o.used = l.monthPlanned || 0; o.add = nowN;
      } else if (l.itemType === 'Deliverable' && l.totalTarget) {
        out.total = true;
        o.kind = 'total'; o.target = l.totalTarget; o.used = l.totalUsed || 0; o.add = rows.length;
      } else o.kind = 'none';
      if (o.kind !== 'none') { o.left = o.target - o.used; o.after = o.left - o.add; if (o.after < 0) out.over.push(o); }
      out.lines.push(o);
    });
    return out;
  }
  function rowQuotaTag(s, calc) {
    if (!calc || !calc.lines.length || effectiveTarget(s) !== 'production' || s.synced || s.notion_page_id) return '';
    if (NOT_COUNTED_TYPES.indexOf(s.work_type) !== -1) return '<span class="mtag later">ไม่นับโควตา (' + esc(s.work_type) + ')</span>';
    if (calc.monthly) {
      if (!s.due_date) return '<span class="mtag nodate">ยังไม่นับโควตา — ใส่วันส่ง</span>';
      var ym = String(s.due_date).slice(0, 7);
      return ym === today().slice(0, 7) ? '<span class="mtag now">นับโควตาเดือนนี้</span>' : '<span class="mtag later">นับโควตาเดือน ' + esc(thMonth(ym)) + '</span>';
    }
    return calc.total ? '<span class="mtag now">นับโควตารวมของใบเสนอราคา</span>' : '';
  }
  function quotaText(s, calc) { return rowQuotaTag(s, calc).replace(/<[^>]+>/g, ''); }

  function quotaHTML(p, i, calc) {
    if (p.match_status === 'none' || p.match_status === 'uncertain' || (!p.project_id && p.match_status !== 'new')) return '';
    var q = quotaOf(p), existing = !!p.project_id;
    var change = existing && !p._locked ? '<button type="button" class="lk" data-act="qtedit" data-i="' + i + '">' + (p._qtEdit ? 'เสร็จ' : (q && q.lines && q.lines.length ? 'เปลี่ยน' : 'เลือกใบเสนอราคา')) + '</button>' : '';
    var pick = existing && p._qtEdit ? qtPickHTML(p, i) : '';
    if (!q) return pick;
    if (q.loading) return '<div class="quota"><span class="muted"><span class="spinner"></span> กำลังโหลดโควตา...</span></div>' + pick;
    if (q.error) return '<div class="qtline none">โหลดโควตาไม่ได้: ' + esc(q.error) + ' ' + change + '</div>' + pick;
    if (!calc.lines.length) {
      if (!existing) return pick;
      return '<div class="qtline none">ยังไม่ผูกใบเสนอราคา — งานในการ์ดนี้ไม่นับโควตา ' + change + '</div>' + pick;
    }
    var qts = calc.lines.map(function (o) { return o.l.qtNo; }).filter(function (x, k, a) { return x && a.indexOf(x) === k; });
    var html = '<div class="quota"><div class="qh"><span>ใบเสนอราคา <b>' + esc(qts.join(', ') || '—') + '</b>' + (calc.monthly ? ' · โควตาเดือนนี้ (' + esc(thMonth(today())) + ')' : '') + '</span>' + change + '</div>';
    calc.lines.forEach(function (o) {
      var nums;
      if (o.kind === 'none') nums = 'ไม่มีเป้าจำนวน — ไม่นับโควตา';
      else {
        nums = (o.kind === 'total' ? 'รวมทั้งใบ: เป้า ' + o.target + ' · สร้างงานแล้ว ' : 'เป้า ' + o.target + ' · วางแผนแล้ว ') + o.used + ' · เหลือ ' + Math.max(o.left, 0) +
          (o.left < 0 ? ' (เกินอยู่แล้ว ' + (-o.left) + ')' : '');
        if (o.add) nums += ' → ' + (o.after < 0 ? '<span class="bad">เกิน ' + (-o.after) + '</span>' : '<span class="ok">' + o.after + ' หลังสร้าง</span>');
      }
      html += '<div class="ql"><span>' + esc(o.label) + '</span><span class="nums">' + nums + '</span></div>';
    });
    if (calc.lines.length > 1) html += '<div class="multi">Project นี้ผูก ' + calc.lines.length + ' บรรทัด — งานผลิตทุกชิ้นนับเข้าทุกบรรทัด (ตามสูตรใน Notion)</div>';
    return html + '</div>' + pick;
  }
  function qtPickHTML(p, i) {
    var b = S.boot.brands.filter(function (x) { return x.name === p.brand; })[0];
    var opts = b ? S.brandOptions[b.id] : null;
    if (!b) return '<div class="qtpick muted">Project นี้ไม่มีแบรนด์ — ผูกใบเสนอราคาใน Notion แทน</div>';
    if (!opts) return '<div class="qtpick muted"><span class="spinner"></span> กำลังโหลด...</div>';
    if (opts.error) return '<div class="qtpick muted err">โหลดไม่สำเร็จ: ' + esc(opts.error) + '</div>';
    var list = (opts.scopeItems || []).slice(), q = S.quota['p:' + p.project_id];
    ((q && q.lines) || []).forEach(function (l) { if (!list.some(function (c) { return c.id === l.id; })) list.unshift({ id: l.id, item: l.item, qtNo: l.qtNo }); });
    return '<div class="qtpick pick-list">' + (list.map(function (c) {
      return '<label class="pick"><input type="checkbox" data-act="scope" data-i="' + i + '" data-id="' + esc(c.id) + '"' + ((p.scopeItemIds || []).indexOf(c.id) !== -1 ? ' checked' : '') + '> ' + esc(c.item) + (c.qtNo ? ' · ' + esc(c.qtNo) : '') + '</label>';
    }).join('') || '<div class="muted">ไม่มีบรรทัดใบเสนอราคาที่เปิดอยู่</div>') + '</div>';
  }
  function editScope(i) {
    var p = S.tasks[i];
    if (p._qtEdit) { p._qtEdit = false; renderReview(); return; }
    if (!p.scope_changed) { var q = S.quota['p:' + p.project_id]; p.scopeItemIds = ((q && q.ids) || []).slice(); }
    p._qtEdit = true; loadBrandOptions(i); renderReview();
  }

  // ---------- duplicate check (D-056): follow-ups similar to an open Task Hub task ----------
  function brandIdByName(name) { var b = name && S.boot.brands.filter(function (x) { return x.name === name; })[0]; return b ? b.id : ''; }
  function checkDuplicates() {
    if (!host.api) return;
    var rows = [], items = [];
    S.tasks.forEach(function (p) { (p.sub_tasks || []).forEach(function (s) {
      if (s._dupChecked || s.synced || s.notion_page_id || effectiveTarget(s) !== 'taskhub' || String(s.name || '').trim().length < 3) return;
      s._dupChecked = true; rows.push(s);
      items.push({ key: s._syncId, subject: String(s.name).trim(), brandId: brandIdByName(p.brand) || null });
    }); });
    if (!items.length) return;
    host.api('similarTasks', { items: items }, null, { quiet: true }).then(function (res) {
      var m = (res && res.ok && res.data && res.data.matches) || {};
      rows.forEach(function (s) {
        var d = m[s._syncId];
        if (d && !s.dup) { s.dup = d; s.dupMode = d.canWrite ? 'note' : 'new'; }
      });
      if (S.view === 'review' && Object.keys(m).length) renderReview();
    }).catch(function () {});
  }
  function isNote(s) { return !!s.dup && s.dupMode === 'note' && effectiveTarget(s) === 'taskhub' && !s.notion_page_id; }
  function isSkip(s) { return !!s.dup && s.dupMode === 'skip' && effectiveTarget(s) === 'taskhub' && !s.notion_page_id; }
  function dupHTML(s, at) {
    if (!s.dup || s.synced || s.notion_page_id || effectiveTarget(s) !== 'taskhub') return '';
    var d = s.dup, b = function (m, label, dis) {
      return '<button type="button" class="' + (s.dupMode === m ? 'on' : '') + '" data-act="dupmode" data-m="' + m + '"' + at + (dis ? ' disabled title="ไม่มีสิทธิ์แก้งานนี้"' : '') + '>' + label + '</button>';
    };
    return '<div class="note dup"><span>คล้ายงานที่มีอยู่ <b>' + esc(d.taskId) + '</b> “' + esc(d.subject) + '”' + (d.ownerName ? ' · ' + esc(d.ownerName) : '') +
      (d.dueDate ? ' · ครบ ' + esc(thDate(d.dueDate)) : '') + '</span>' +
      '<span class="mini-seg">' + b('note', 'เพิ่มเป็นโน้ตในงานเดิม', !d.canWrite) + b('new', 'สร้างใหม่') + b('skip', 'ข้าม') + '</span></div>';
  }
  function thDate(iso) { var x = String(iso).slice(0, 10).split('-'); return x.length === 3 ? (+x[2]) + ' ' + thMonth(x[0] + '-' + x[1]) : iso; }

  function loadBrandOptions(i) {
    var p = S.tasks[i];
    var b = p && S.boot.brands.filter(function (x) { return x.name === p.brand; })[0];
    if (!b || S.brandOptions[b.id]) return;
    p._loadingBrand = true;
    call('brandOptions', { brandId: b.id }).then(function (r) { S.brandOptions[b.id] = r && r.ok ? r : { scopeItems: [], error: (r && r.error) || 'โหลดไม่สำเร็จ' }; })
      .catch(function (e) { S.brandOptions[b.id] = { scopeItems: [], error: e.message }; })
      .then(function () { p._loadingBrand = false; if (S.view === 'review') renderReview(); });
  }

  function selection() {
    var r = { left: 0, n: 0, fu: 0, pd: 0, needProject: 0, newIncomplete: 0, emptyName: 0, sent: 0, pdNoProject: 0, notes: 0, over: 0, dups: 0 };
    S.tasks.forEach(function (p) {
      (p.sub_tasks || []).forEach(function (s) { if (s.checked && !isTaskHubDone(s)) { if (isNote(s)) r.notes++; if (s.dup && !s.synced) r.dups++; } });
      var calc = quotaCalc(p); if (calc) r.over += calc.over.length;
      var picked = (p.sub_tasks || []).filter(function (s) { return s.checked && !isTaskHubDone(s) && !isNote(s) && !isSkip(s); });
      r.sent += (p.sub_tasks || []).filter(function (s) { return s.synced; }).length;
      r.left += (p.sub_tasks || []).filter(function (s) { return pending(s) && !isSkip(s); }).length;
      picked.forEach(function (s) { r.n++; if (effectiveTarget(s) === 'taskhub' && !s.notion_page_id) r.fu++; else r.pd++; if (!String(s.name || '').trim()) r.emptyName++; });
      if (!picked.length) return;
      picked = picked.filter(function (s) { return !unlinked(s); });
      if (!picked.length) return;
      if (p.match_status === 'none') { r.pdNoProject += picked.filter(function (s) { return effectiveTarget(s) !== 'taskhub' || s.notion_page_id; }).length; return; }
      if (p.match_status === 'uncertain' || (!p.project_id && p.match_status !== 'new')) r.needProject++;
      else if (!p.project_id && (!String(p.project_name || '').trim() || !p.brand || !p.owner)) r.newIncomplete++;
    });
    return r;
  }

  function updateSummary() {
    scheduleSave();
    var s = selection();
    var tags = [];
    if (s.fu) tags.push('<span class="tag t-fu">งานติดตาม ' + s.fu + ' → Task Hub</span>');
    if (s.pd) tags.push('<span class="tag t-pd">งานผลิต ' + s.pd + ' → Capacity Board</span>');
    if (s.dups) tags.push('<span class="tag t-dup">อาจซ้ำ ' + s.dups + '</span>');
    if (s.over) tags.push('<span class="tag t-oos">เกินโควตา ' + s.over + '</span>');
    if (s.needProject) tags.push('<span class="tag t-warn">เลือก Project อีก ' + s.needProject + '</span>');
    if (s.newIncomplete) tags.push('<span class="tag t-warn">ใส่ข้อมูล Project ใหม่</span>');
    if (s.sent) tags.push('<span class="tag t-ok">สร้างแล้ว ' + s.sent + '</span>');
    if (s.sent && s.left) tags.push('<span class="tag t-warn">ยังไม่สร้าง ' + s.left + '</span>');
    var total = S.tasks.reduce(function (a, p) { return a + (p.sub_tasks || []).length; }, 0);
    var line = $('aiSumline');
    if (line) line.innerHTML = 'AI พบ <b>' + total + ' งาน</b> ' + tags.join('');
    var btn = $('aiCreate'), sum = $('aiSum');
    if (!btn || S.busy) return;
    var label, ok = false;
    if (!s.n && !s.notes) label = 'เลือกงานอย่างน้อย 1 รายการ';
    else if (s.needProject) label = 'เลือก Project ก่อน';
    else if (s.pdNoProject) label = 'งานผลิตต้องเลือก Project';
    else if (s.newIncomplete) label = 'ใส่ชื่อ / แบรนด์ / PM ของ Project ใหม่';
    else if (s.emptyName) label = 'ใส่ชื่องานให้ครบ';
    else {
      label = !s.n ? 'เพิ่มโน้ต ' + s.notes + ' รายการ' : (S.phase === 'partial' ? 'ส่งที่ค้าง ' : 'สร้างงาน ') + s.n + ' รายการ' + (s.notes ? ' + โน้ต ' + s.notes : '');
      ok = true;
    }
    btn.textContent = label; btn.disabled = !ok;
    var by = {}, order = [], others = 0;
    S.tasks.forEach(function (p) {
      (p.sub_tasks || []).forEach(function (x) {
        if (!x.checked || x.synced || x.notion_page_id || isNote(x) || isSkip(x) || effectiveTarget(x) !== 'taskhub') return;
        var o = rowOwner(p, x); if (!by[o]) { by[o] = 0; order.push(o); } by[o]++; if (o !== meId()) others++;
      });
    });
    var whoLine = order.length && members().length ? '<br><span class="whosum">ผู้รับผิดชอบ: ' + order.map(function (o) { return '<b>' + esc(memberName(o) || '—') + ' ' + by[o] + '</b>'; }).join(' · ') +
      (others ? ' — คนอื่นจะได้แจ้งเตือนงานใหม่' : '') + '</span>' : '';
    sum.innerHTML = 'เลือก <b>' + (s.n + s.notes) + ' งาน</b> · งานติดตาม ' + s.fu + ' → Task Hub' + (s.notes ? ' · โน้ตในงานเดิม ' + s.notes : '') + ' · งานผลิต ' + s.pd + ' → Capacity Board' + whoLine;
  }

  function optionList(list, value, getV, getL) {
    return list.map(function (x) { var v = getV(x); return '<option value="' + esc(v) + '"' + (v === value ? ' selected' : '') + '>' + esc(getL(x)) + '</option>'; }).join('');
  }
  function id(x) { return x.id; } function nm(x) { return x.name; } function self(x) { return x; }

  function newProjectHTML(p, i) {
    var b = S.boot.brands.filter(function (x) { return x.name === p.brand; })[0];
    var opts = b ? S.brandOptions[b.id] : null;
    var qt = '<div class="muted">เลือกแบรนด์ก่อน</div>';
    if (p.is_lead) qt = '<div class="muted">Lead Project ยังไม่ต้องเลือกใบเสนอราคา — ผูกได้ตอนชนะงาน</div>';
    else if (p._loadingBrand) qt = '<div class="muted"><span class="spinner"></span> กำลังโหลด...</div>';
    else if (opts && opts.error) qt = '<div class="muted err">โหลดไม่สำเร็จ: ' + esc(opts.error) + '</div>';
    else if (opts) qt = (opts.scopeItems || []).map(function (c) {
      return '<label class="pick"><input type="checkbox" data-act="scope" data-i="' + i + '" data-id="' + esc(c.id) + '"' + ((p.scopeItemIds || []).indexOf(c.id) !== -1 ? ' checked' : '') + '> ' + esc(c.item) + (c.qtNo ? ' · ' + esc(c.qtNo) : '') + '</label>';
    }).join('') || '<div class="muted">ไม่มีบรรทัดใบเสนอราคาที่เปิดอยู่ (ไม่บังคับ)</div>';
    return '<div class="newproj">' +
      '<label>ชื่อ Project ใหม่ *<input class="sel" data-f="project_name" data-i="' + i + '" value="' + esc(p.project_name) + '" placeholder="เช่น Lumi — Product Launch" maxlength="200"></label>' +
      '<label>แบรนด์ *<select class="sel" data-f="brand" data-i="' + i + '"><option value="">— เลือกแบรนด์ —</option>' + optionList(S.boot.brands, p.brand, nm, nm) + (canAddBrand() ? '<option value="' + NEW_BRAND + '">+ เพิ่มแบรนด์ใหม่...</option>' : '') + '</select>' + (p._newBrandNote && p.brand ? '<span class="bm-note">' + esc(p._newBrandNote) + '</span>' : '') + '</label>' +
      '<label>PM *<select class="sel" data-f="owner" data-i="' + i + '"><option value="">— เลือก PM —</option>' + optionList(S.boot.owners, p.owner, self, self) + '</select></label>' +
      '<div class="qt"><span>บรรทัดใบเสนอราคา (ไม่บังคับ)</span><div class="pick-list">' + qt + '</div></div>' +
    '</div>';
  }

  function headHTML(p, i, calc) {
    var isNew = p.match_status === 'new', isNone = p.match_status === 'none';
    var value = isNew ? NEW_PROJECT : isNone ? NO_PROJECT : (p.match_status === 'uncertain' ? '' : (p.project_id || ''));
    var locked = (p.sub_tasks || []).some(function (s) { return s.synced; }) && (!!p.project_id || isNone);
    p._locked = locked;
    // The two special choices sit at the top (COO 2026-12-08): no scrolling past every project to reach them.
    var opts = value ? '' : '<option value="" selected>— เลือก Project —</option>';
    opts += '<option value="' + NEW_PROJECT + '"' + (isNew ? ' selected' : '') + '>+ สร้าง Project ใหม่</option>';
    opts += '<option value="' + NO_PROJECT + '"' + (isNone ? ' selected' : '') + '>ไม่ผูก Project (งานติดตามภายใน)</option>';
    var list = optionList(S.boot.projects, value, id, nm);
    if (value && !isNew && !isNone && !S.boot.projects.some(function (x) { return x.id === value; })) list = '<option value="' + esc(value) + '" selected>' + esc(p.project_name) + '</option>' + list;
    opts += '<optgroup label="Project ที่มีอยู่">' + list + '</optgroup>';
    var badge = p.match_status === 'uncertain' ? '<span class="tag t-warn">AI ไม่แน่ใจ — เลือกให้ตรง</span>' :
      isNew ? '<span class="tag t-fu">Project ใหม่</span>' :
      (!p._picked && p._aiMatch === 'exact') ? '<span class="tag t-ok">AI จับคู่ตรง</span>' : '';
    var chips = isNew ? '' : isNone ?
      '<span class="plabel">แบรนด์</span><select class="sel" data-f="brand" data-i="' + i + '"' + (locked ? ' disabled' : '') + '><option value="">ไม่ระบุแบรนด์</option>' + optionList(S.boot.brands, p.brand, nm, nm) + '</select>' +
      '<div class="aiheard plain">งานในการ์ดนี้เข้า Task Hub เป็นงานติดตาม ไม่ผูก Project · งานผลิตต้องอยู่ในการ์ดที่มี Project</div>' :
      '<span class="chip">แบรนด์ ' + esc(p.brand || '—') + '</span>' + (p.project_id ? '<span class="chip">PM ' + esc(String(p.owner || '—').replace(/^PM\s*-\s*/, '')) + '</span>' : '');
    var heard = p.match_status === 'uncertain' && p._aiName ? '<div class="aiheard">AI ได้ยินว่า “' + esc(p._aiName) + '” — ถ้าไม่มีในรายการ เลือก “+ สร้าง Project ใหม่”</div>' : '';
    return '<div class="chead"><div class="pline"><span class="plabel">Project</span>' +
      '<select class="sel psel" data-act="project" data-i="' + i + '"' + (locked ? ' disabled' : '') + ' aria-label="Project">' + opts + '</select>' + badge + chips +
      (members().length ? '<span class="owner-all"><span class="plabel">ผู้รับผิดชอบ</span><select class="sel" data-act="cardowner" data-i="' + i + '" aria-label="ผู้รับผิดชอบทั้งการ์ด">' + memberOptions(cardOwner(p)) + '</select>' +
        '<small>' + (p._ownerManual ? 'ใช้กับทุกแถว · เปลี่ยนรายแถวได้' : p.match_status !== 'none' && memberByName(p.owner) ? 'ค่าเริ่มต้น = PM ของ Project' : 'ค่าเริ่มต้น = คุณ — เปลี่ยนได้') + '</small></span>' : '') + heard +
      quotaHTML(p, i, calc) + '</div>' +
      '<button type="button" class="del" data-act="delproj" data-i="' + i + '">' + IC.trash + 'ลบ Project</button></div>';
  }

  function p0x(pi) { return S.tasks[pi]; }
  function rowHTML(s, pi, si, brand, calc, overNote) {
    var th = isTaskHubDone(s);
    var target = s.notion_page_id ? (th ? 'taskhub' : 'production') : effectiveTarget(s);
    var wts = (S.boot.workTypes && S.boot.workTypes.length) ? S.boot.workTypes : ['General'];
    if (s.work_type && wts.indexOf(s.work_type) === -1) wts = [s.work_type].concat(wts);
    var done = s.synced ? '<span class="tag t-ok">' + (s.noted ? 'เพิ่มโน้ตใน ' + esc(s.dup.taskId) + ' แล้ว' : th ? 'เข้า Task Hub แล้ว' + (s._sentOwner ? ' · ' + esc(memberName(s._sentOwner)) : '') : 'สร้างใน Capacity Board แล้ว') + '</span>' : '';
    var owner = rowOwner(p0x(pi), s), heardTxt = s.owner_hint ? esc(s.owner_hint) : '';
    var who = '';
    if (target === 'taskhub' && !s.synced && !isNote(s) && !isSkip(s) && members().length) {
      var kind = s._ownerManual ? ' other' : rowGuess(s) ? ' guess' : '';
      who = '<span class="own' + kind + '">' + IC.person + '<select data-act="rowowner"' + ' data-p="' + pi + '" data-s="' + si + '" aria-label="ผู้รับผิดชอบ">' + memberOptions(owner) + '</select></span>' +
        (s._ownerManual ? '' : rowGuess(s) ? '<span class="gtag">AI เดาจาก “' + heardTxt + '” ในโน้ต — ตรวจก่อนสร้าง</span>' :
          heardTxt ? '<span class="gtag off">โน้ตพูดถึง “' + heardTxt + '” — ไม่พบในทีม ใช้ผู้รับผิดชอบของการ์ด</span>' : '');
    } else if (target === 'production' && !s.synced && !s.notion_page_id) {
      who = '<span class="pd-own">' + IC.person + 'งานผลิต — คนจ่ายงานเลือกกราฟิกใน Capacity Board' + (heardTxt ? ' · โน้ตพูดถึง “' + heardTxt + '”' : '') + '</span>';
    } else if (heardTxt && !s.synced) who = '<span class="who">' + IC.person + 'คนที่พูดถึง: ' + heardTxt + '</span>';
    var dis = th || s.synced ? ' disabled' : '', segDis = s.synced ? ' disabled' : '';
    var at = ' data-p="' + pi + '" data-s="' + si + '"';
    // ให้ลูกค้าเห็น: follow-ups only, off unless a person ticks it, needs the card's brand (Content Planner shows tasks per brand).
    var cv = target === 'taskhub' && !s.synced && !isNote(s) && !isSkip(s) ?
      '<label class="cv' + (brand ? '' : ' off') + '"><input type="checkbox" data-act="cv"' + at + (brand && (s.client_visible || s.waiting_on_client) ? ' checked' : '') + (brand && !s.waiting_on_client ? '' : ' disabled') + '> ให้ลูกค้าเห็น' + (brand ? '' : ' <small>(เลือกแบรนด์ก่อน)</small>') + '</label>' : '';
    // ลูกค้าเป็นผู้ทำ (D-070): the AI only suggests (client_ask/client_by); a person ticks it. Needs the card's brand.
    var cwOn = !!(brand && s.waiting_on_client);
    var cw = target === 'taskhub' && !s.synced && !isNote(s) && !isSkip(s) ?
      '<label class="cv' + (brand ? '' : ' off') + '"><input type="checkbox" data-act="cw"' + at + (cwOn ? ' checked' : '') + (brand ? '' : ' disabled') + '> ลูกค้าเป็นผู้ทำ' + (brand ? '' : ' <small>(เลือกแบรนด์ก่อน)</small>') + '</label>' +
        (brand && s.client_ask && !cwOn ? '<span class="gtag">AI เห็นว่าลูกค้าเป็นผู้ทำ — ตรวจก่อนติ๊ก</span>' : '') : '';
    var cwBox = cwOn && cw ?
      '<div class="cwbox"><label>ต้องการอะไรจากลูกค้า <input class="sel" data-sf="client_ask"' + at + ' value="' + esc(s.client_ask || '') + '" maxlength="300" placeholder="เช่น ไฟล์โลโก้ .ai"></label>' +
      '<label>ต้องการภายใน <input class="sel" type="date" data-sf="client_by"' + at + ' value="' + esc(s.client_by || '') + '"></label></div>' : '';
    var p0 = S.tasks[pi];
    var link = target === 'taskhub' && !s.notion_page_id && !s.synced && !isNote(s) && !isSkip(s) && p0 && p0.match_status !== 'none' ?
      '<label class="cv lnk"><input type="checkbox" data-act="link"' + at + (s.link_project === false ? '' : ' checked') + '> ผูก Project นี้' + (s.link_project === false ? ' <small>(ผูกแค่แบรนด์' + (brand ? ' ' + esc(brand) : '') + ')</small>' : '') + '</label>' : '';
    var qtag = link + rowQuotaTag(s, calc);
    var hint = (s.from_sop ? '<span class="tag t-fu">จาก SOP</span>' : '') + who + cv + cw + qtag + done;
    return '<div class="trow' + (s.synced ? ' okrow' : '') + (s.checked && !th && !isSkip(s) ? '' : ' off') + (isNote(s) ? ' merged' : '') + '">' +
      '<input type="checkbox" data-act="check"' + at + (s.checked && !th ? ' checked' : '') + dis + ' aria-label="เลือกงานนี้">' +
      '<div class="tmain"><input class="tname" data-sf="name"' + at + ' value="' + esc(s.name) + '" placeholder="ชื่องาน" maxlength="500"' + dis + '>' + (hint ? '<div class="hint">' + hint + '</div>' : '') + cwBox + '</div>' +
      '<div class="tctl">' +
        '<select class="sel" data-sf="work_type"' + at + dis + ' aria-label="ประเภทงาน">' + optionList(wts, s.work_type, self, self) + '</select>' +
        '<input class="sel" type="date" data-sf="due_date"' + at + ' value="' + esc(s.due_date || '') + '"' + dis + ' aria-label="กำหนดส่ง">' +
        '<div class="seg"><button type="button" class="fu' + (target === 'taskhub' ? ' on' : '') + '" data-act="target" data-t="taskhub"' + at + segDis + '>งานติดตาม</button>' +
        '<button type="button" class="pd' + (target === 'production' ? ' on' : '') + '" data-act="target" data-t="production"' + at + segDis + '>งานผลิต</button></div>' +
        (s.synced ? '' : '<select class="sel mv" data-act="move"' + at + ' aria-label="ย้ายไป Project อื่น"><option value="">ย้ายไป…</option>' +
          S.tasks.map(function (c, ci) { return ci === pi ? '' : '<option value="' + ci + '">' + esc(cardLabel(c)) + '</option>'; }).join('') +
          '<option value="new">+ Project ใหม่</option></select>') +
        '<button type="button" class="del" data-act="delrow"' + at + dis + '>' + IC.trash + 'ลบ</button>' +
      '</div>' + dupHTML(s, at) + (overNote || '') + '</div>';
  }

  function renderReview() {
    if (S.view !== 'review') return;
    setWide(true);
    var body = $('aiCards'), keep = body ? body.scrollTop : 0;
    S.tasks.forEach(ensureLead);
    var cards = S.tasks.length ? S.tasks.map(function (p, i) {
      var calc = quotaCalc(p), subs = p.sub_tasks || [], lastCounted = -1;
      var month = today().slice(0, 7);
      // The note sits under the last row that actually adds to a line going over.
      subs.forEach(function (s, si) { if (counts(s) && (calc && calc.over.some(function (o) { return o.kind === 'total'; }) || String(s.due_date || '').slice(0, 7) === month)) lastCounted = si; });
      var over = calc && calc.over.length ? '<div class="note oos"><span>หลังสร้าง ' + calc.over.map(function (o) {
        return esc(o.label) + ' เกินโควตา' + (o.kind === 'month' ? 'เดือนนี้ ' : 'รวม ') + (-o.after) + ' ชิ้น';
      }).join(' · ') + ' — สร้างได้ แต่ควรแจ้งลูกค้าหรือเสนอราคาเพิ่ม</span></div>' : '';
      var rows = subs.map(function (s, si) { return rowHTML(s, i, si, p.brand, calc, si === lastCounted ? over : ''); }).join('') || '<div class="notasks">ยังไม่มีงานใน Project นี้</div>';
      return '<div class="pcard' + (p.match_status === 'uncertain' ? ' warn' : '') + '">' + headHTML(p, i, calc) + leadBoxHTML(p, i) +
        (p.match_status === 'new' && !p.project_id ? newProjectHTML(p, i) : '') + rows + sopHTML(p, i) +
        '<div class="cfoot"><button type="button" class="add" data-act="addrow" data-i="' + i + '">' + IC.plus + 'เพิ่มงาน</button></div></div>';
    }).join('') : '<div class="notasks">ไม่มีงานในรายการ — กด “เพิ่ม Project” หรือกลับไปแก้ข้อมูลแล้วให้ AI อ่านใหม่</div>';
    var errs = S.errors.length ? '<div class="errbox"><b>สร้างไม่ครบ ' + S.errors.length + ' รายการ</b> — ที่สร้างสำเร็จแล้วถูกติ๊กออกให้ กด “ส่งที่ค้าง” เพื่อส่งเฉพาะที่เหลือ<ul>' +
      S.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></div>' : '';
    pane().innerHTML = '<div class="sumline" id="aiSumline"></div><div class="autoline" id="aiAutoLine"></div>' + errs +
      '<div class="ai-cards" id="aiCards">' + cards +
        '<button type="button" class="lk" data-act="addproj">' + IC.plus + 'เพิ่ม Project</button>' +
        (S.savedFolderUrl ? '<div class="muted">เก็บข้อความประชุมไว้ใน Drive แล้ว · <a href="' + esc(S.savedFolderUrl) + '" target="_blank" rel="noopener">เปิดโฟลเดอร์</a></div>' : '') +
      '</div>' +
      '<div class="foot stick"><button type="button" class="lk" data-act="back">← แก้ข้อมูลที่ใส่</button>' +
        '<div class="go-wrap"><span class="sum" id="aiSum"></span><button type="button" class="btn btn-primary go" id="aiCreate" data-act="create" disabled></button></div></div>';
    // Button state first: reading scrollTop forces a style pass, and a button
    // drawn disabled then enabled after it would fade in on every re-render.
    updateSummary(); autoLine();
    if ($('aiCards')) $('aiCards').scrollTop = keep;
  }

  // ---------- step 4: create ----------
  function noteText(s) {
    return ['จากประชุม' + (S.meetingTitle ? ': ' + S.meetingTitle : '') + (S.meetingDate ? ' (' + S.meetingDate + ')' : '') + ' — ' + String(s.name || '').trim(),
      s.owner_hint ? 'คนที่พูดถึง: ' + s.owner_hint : '', s.due_date ? 'กำหนด: ' + s.due_date : ''].filter(Boolean).join(' · ');
  }
  // Follow-ups the person chose to add to an existing task: one progress note each,
  // with a requestId kept on the row so a retry never writes the note twice.
  function sendNotes() {
    var rows = [];
    S.tasks.forEach(function (p) { (p.sub_tasks || []).forEach(function (s) { if (s.checked && !s.synced && isNote(s)) rows.push(s); }); });
    return rows.reduce(function (chain, s) {
      return chain.then(function () {
        s._noteReq = s._noteReq || host.uuid();
        return host.api('updateProgress', { taskId: s.dup.taskId, note: noteText(s) }, { requestId: s._noteReq }).then(function (res) {
          if (res && res.ok) {
            s.synced = true; s.noted = true; s.checked = false; s.notion_page_id = 'th:note';
            S.doneList.push({ note: true, name: s.dup.taskId + ' ' + s.dup.subject });
          } else S.errors.push(s.name + ' (โน้ตใน ' + s.dup.taskId + '): ' + ((res && res.error && res.error.message) || 'ไม่สำเร็จ'));
        });
      });
    }, Promise.resolve());
  }

  // Rows go to the Meeting Agent in batches: one Apps Script run stops at 6 minutes and
  // each follow-up is its own Task Hub call (COO 2026-12-10: 65 rows in one go timed out).
  // The payload is rebuilt each round, so a Project created in round 1 is reused after.
  var CREATE_BATCH = 15;
  function buildPayload(limit) {
    var payload = [], taken = 0;
    S.tasks.forEach(function (p) {
      if (taken >= limit) return;
      var calc = quotaCalc(p);
      var subs = (p.sub_tasks || []).filter(function (x) { return x.checked && !x.synced && !isTaskHubDone(x) && !isNote(x) && !isSkip(x); })
        .slice(0, limit - taken).map(function (x) {
          x._quota = quotaText(x, calc);
          var th = !x.notion_page_id && effectiveTarget(x) === 'taskhub';
          return { _syncId: x._syncId, notion_page_id: x.notion_page_id || null, name: String(x.name || '').trim(), work_type: x.work_type || 'General',
            target: x.notion_page_id ? '' : effectiveTarget(x), owner_id: th ? rowOwner(p, x) : '',
            client_visible: !!((x.client_visible || x.waiting_on_client) && p.brand && effectiveTarget(x) === 'taskhub'),
            waiting_on_client: !!(x.waiting_on_client && p.brand && effectiveTarget(x) === 'taskhub'), client_ask: x.client_ask || '', client_by: x.client_by || '', owner_hint: x.owner_hint || '', due_date: x.due_date || '', status: x.status || 'Not started' };
        });
      if (!subs.length) return;
      taken += subs.length;
      var byId = {}; (p.sub_tasks || []).forEach(function (x) { byId[x._syncId] = x; });
      var loose = p.match_status === 'none' ? [] : subs.filter(function (x) { return unlinked(byId[x._syncId]); });
      if (loose.length) {
        payload.push({ _projSyncId: p._projSyncId + ':brand', project_id: '', no_project: true, project_name: '', brand: p.brand || '', owner: '',
          serviceTypeId: '', contactIds: [], scopeItemIds: [], scope_changed: false, deadline: '', lead_status: '-', sub_tasks: loose });
        subs = subs.filter(function (x) { return loose.indexOf(x) < 0; });
        if (!subs.length) return;
      }
      payload.push({ _projSyncId: p._projSyncId, project_id: p.project_id || '', no_project: p.match_status === 'none' && !p.project_id,
        project_name: String(p.project_name || '').trim() || 'Untitled Project', brand: p.brand || '', owner: p.owner || '',
        serviceTypeId: '', contactIds: [], scopeItemIds: p.is_lead && !p.project_id ? [] : (p.scopeItemIds || []), scope_changed: !!(p.project_id && p.scope_changed), deadline: p.deadline || '', lead_status: payloadLeadStatus(p), sub_tasks: subs });
    });
    return { payload: payload, count: taken };
  }

  // Only a NEW Project gets a Lead Status written (the server ignores it for an existing one): ticked = the AI's
  // Lead stage or Lead - Initial Brief; unticked = none.
  function payloadLeadStatus(p) {
    if (p.project_id) return p.lead_status || '-';
    if (!p.is_lead) return '-';
    return LEAD_RE.test(p.lead_status || '') ? p.lead_status : 'Lead - Initial Brief';
  }
  function applyCreateResult(r, owners) {
    Object.keys(r.updatedProjects || {}).forEach(function (k) {
      S.tasks.forEach(function (p) { if (p._projSyncId === k) { p.project_id = r.updatedProjects[k]; p.match_status = 'exact'; p.scope_changed = false; } });
    });
    S.tasks.forEach(function (p) {
      if (p.project_id && p.scope_changed && !(r.errors || []).length) p.scope_changed = false;
      (p.sub_tasks || []).forEach(function (x) {
        var tid = r.taskIds && r.taskIds[x._syncId];
        if (tid) {
          var hub = tid.indexOf('th:') === 0;
          x.notion_page_id = tid; x.synced = true; x.checked = false; if (hub) x._sentOwner = owners[x._syncId] || '';
          S.doneList.push({ hub: hub, owner: hub ? x._sentOwner : '', name: x.name, project: p.match_status === 'none' || x.link_project === false ? '' : p.project_name, quota: hub ? '' : x._quota });
        }
      });
    });
    if (r.warnings && r.warnings.length) host.toast(r.warnings.join(' · '), true);
    S.errors = S.errors.concat((r.errors || []).slice());
    if (!r.success) S.errors.push('ระบบสร้างงานไม่ครบ');
    return r.count || 0;
  }

  function create(btn) {
    var s = selection();
    if ((!s.n && !s.notes) || s.needProject || s.pdNoProject || s.newIncomplete || s.emptyName) { updateSummary(); return; }
    S.busy = true; S.errors = [];
    var total = buildPayload(Infinity).count, sent = 0, created = 0;
    var restore = host.busy(btn, 'กำลังสร้างงาน...');
    function round() {
      var b = buildPayload(CREATE_BATCH);
      if (!b.count || S.errors.length) return Promise.resolve();
      var owners = {};
      b.payload.forEach(function (e) { e.sub_tasks.forEach(function (x) { owners[x._syncId] = x.owner_id; }); });
      restore(); restore = host.busy(btn, total > CREATE_BATCH ? 'กำลังสร้างงาน ' + Math.min(sent + b.count, total) + '/' + total + '...' : 'กำลังสร้างงาน...');
      return call('create', { payload: { meeting: { title: S.meetingTitle || '', date: S.meetingDate || '', sourceRef: S.savedFolderUrl || '' }, projects: b.payload } }, 370000)
        .then(function (r) {
          var made = applyCreateResult(r, owners);
          created += made; sent += b.count;
          if (!made && !S.errors.length) S.errors.push('ระบบไม่ได้สร้างงานในรอบนี้');
          if (made && created > 0) host.onCreated();
          return round();
        });
    }
    round().then(sendNotes)
      .then(function () {
        if (S.doneList.some(function (d) { return d.note; })) host.onCreated();
        if (S.errors.length) { S.phase = 'partial'; host.toast('สร้างไม่ครบ ' + S.errors.length + ' รายการ', true); return; }
        var left = selection().left;
        if (left) { S.phase = 'review'; host.toast('สร้างแล้ว ' + S.doneList.length + ' รายการ · ยังเหลือ ' + left + ' งานในหน้านี้ — ติ๊กแล้วกดสร้างต่อได้'); return; }
        S.phase = 'done'; S.view = 'done'; dropDraft();
        host.toast('เสร็จแล้ว ' + S.doneList.length + ' รายการ');
      })
      .catch(function (e) {
        S.phase = 'partial';
        host.toast('สร้างไม่สำเร็จ: ' + e.message + (created ? ' — สร้างไปแล้ว ' + created + ' รายการ (ติ๊กออกให้แล้ว)' : '') + ' · รอบล่าสุดอาจสร้างไปบางส่วน ตรวจในรายการงานก่อนกดอีกครั้ง', true);
      })
      .then(function () { S.busy = false; restore(); if (S.view === 'done') renderDone(); else { renderReview(); saveDraftNow(); } });
  }

  function renderDone() {
    setWide(false);
    var notes = S.doneList.filter(function (d) { return d.note; }).length;
    var hub = S.doneList.filter(function (d) { return d.hub; }).length, made = S.doneList.length - notes;
    pane().innerHTML = '<div class="done"><div class="ok">✓</div><h3>' + (made ? 'สร้างแล้ว ' + made + ' รายการ' : '') + (made && notes ? ' · ' : '') + (notes ? 'เพิ่มโน้ต ' + notes : '') + '</h3>' +
      '<span class="muted">งานติดตาม ' + hub + ' → Task Hub · งานผลิต ' + (made - hub) + ' → Capacity Board (รอ assign)</span></div>' +
      '<div class="res">' + S.doneList.map(function (d) {
        if (d.note) return '<div><span class="tag t-dup">โน้ต</span><span>' + esc(d.name) + ' <span class="muted">· เพิ่มโน้ตจากประชุมแล้ว</span></span></div>';
        return '<div>' + (d.hub ? '<span class="tag t-fu">Task Hub</span>' : '<span class="tag t-pd">งานผลิต</span>') + '<span>' + esc(d.name) +
          (d.hub && d.owner ? ' <span class="ow">→ ' + esc(memberName(d.owner) || '—') + '</span>' : '') +
          (d.project ? ' <span class="muted">→ ' + esc(d.project) + (d.quota ? ' · ' + esc(d.quota) : '') + '</span>' : '') + '</span></div>';
      }).join('') + '</div>' +
      '<div class="foot"><span></span><div class="go-wrap"><button type="button" class="btn" data-act="again">ใส่งานต่อ</button><button type="button" class="btn btn-primary go" data-act="close">เสร็จ</button></div></div>';
  }

  function setWide(on) { var c = $('capCard'); if (c) c.classList.toggle('wide', !!on); }

  function render() {
    if (S.view === 'review') renderReview();
    else if (S.view === 'done') renderDone();
    else if (S.view === 'drafts') renderDrafts();
    else { S.view = 'input'; setWide(false); renderInput(); showBanner(); }
  }

  // ---------- events (delegated) ----------
  function bind() {
    var el = pane();
    el.addEventListener('click', function (e) {
      var t = e.target.closest('[data-act]');
      if (!t || t.disabled || !el.contains(t)) return;
      var a = t.getAttribute('data-act'), i = +t.getAttribute('data-i'), pi = +t.getAttribute('data-p'), si = +t.getAttribute('data-s');
      if (a === 'pick') $('aiFile').click();
      else if (a === 'drive') { S.driveOpen = !S.driveOpen; renderInput(); }
      else if (a === 'adddrive') addDrive($('aiDrive').value);
      else if (a === 'rmfile') { S.sources = S.sources.filter(function (s) { return s.id !== t.getAttribute('data-id'); }); renderInput(); }
      else if (a === 'retry') { var src = S.sources.filter(function (s) { return s.id === t.getAttribute('data-id'); })[0]; if (src) { if (src.file) ingest(src); else convert(src); renderInput(); } }
      else if (a === 'analyze') analyze(t);
      else if (a === 'back') { S.view = 'input'; setWide(false); renderInput(); showBanner(); loadDrafts(); }
      else if (a === 'target') { var s = S.tasks[pi].sub_tasks[si]; if (!s.synced) { s.target = t.getAttribute('data-t'); renderReview(); checkDuplicates(); } }
      else if (a === 'dupmode') { var ds = S.tasks[pi].sub_tasks[si]; ds.dupMode = t.getAttribute('data-m'); renderReview(); }
      else if (a === 'qtedit') editScope(i);
      else if (a === 'delrow') {
        var p = S.tasks[pi], row = p.sub_tasks.splice(si, 1)[0]; renderReview();
        host.toast('ลบงานแล้ว', false, { label: 'เลิกทำ', fn: function () { if (S.tasks.indexOf(p) !== -1) { p.sub_tasks.splice(si, 0, row); renderReview(); } } });
      }
      else if (a === 'delproj') {
        var nLeft = (S.tasks[i].sub_tasks || []).filter(pending).length;
        if (nLeft && !window.confirm('Project นี้ยังมีงาน ' + nLeft + ' รายการ — ลบพร้อมงานทั้งหมด?\n\nถ้าจะเก็บงานไว้ กด “ยกเลิก” แล้วใช้ “ย้ายไป…” ในแต่ละแถว')) return;
        var gone = S.tasks.splice(i, 1)[0]; renderReview();
        host.toast('ลบ Project แล้ว', false, { label: 'เลิกทำ', fn: function () { S.tasks.splice(Math.min(i, S.tasks.length), 0, gone); renderReview(); } });
      }
      else if (a === 'addrow') { S.tasks[i].sub_tasks.push({ name: '', work_type: 'General', owner_hint: '', due_date: '', status: 'Not started', _syncId: newId('t_'), checked: true }); renderReview(); var names = el.querySelectorAll('.pcard')[i].querySelectorAll('.tname'); names[names.length - 1].focus(); }
      else if (a === 'addproj') {
        S.tasks.push({ project_name: '', brand: '', owner: '', match_status: 'new', project_id: '', _aiMatch: '', _aiName: '', _picked: true, scopeItemIds: [], lead_status: '-', _projSyncId: newId('p_'), sub_tasks: [] });
        S.phase = S.phase === 'done' ? 'review' : S.phase; renderReview();
      }
      else if (a === 'create') create(t);
      else if (a === 'opendrafts') { S.view = 'drafts'; S.confirmDel = ''; renderDrafts(); loadDrafts(); }
      else if (a === 'draftsback') { S.view = 'input'; S.openingId = ''; renderInput(); showBanner(); }
      else if (a === 'draftopen') openDraft(t.getAttribute('data-id'));
      else if (a === 'draftdel') { S.confirmDel = t.getAttribute('data-id'); renderDrafts(); }
      else if (a === 'draftno') { S.confirmDel = ''; renderDrafts(); }
      else if (a === 'draftyes') {
        var did = t.getAttribute('data-id'), restoreD = host.busy(t, 'กำลังลบ...');
        host.api('discardDraft', { draftId: did }).then(function (res) {
          restoreD(); S.confirmDel = '';
          if (res && res.ok) { S.drafts = (S.drafts || []).filter(function (x) { return x.draftId !== did; }); host.toast('ทิ้งร่างแล้ว'); } else host.toast((res && res.error && res.error.message) || 'ทิ้งร่างไม่สำเร็จ', true);
          renderDrafts();
        });
      }
      else if (a === 'sopretry') { var rp = S.tasks[+t.getAttribute('data-i')]; if (rp) { rp._sop = null; loadSop(rp); renderReview(); } }
      else if (a === 'retrysave') saveDraftNow();
      else if (a === 'again') { S = fresh(); render(); loadDrafts(); }
      else if (a === 'close') { S = fresh(); host.close(); }
    });
    el.addEventListener('change', function (e) {
      var t = e.target, a = t.getAttribute('data-act'), f = t.getAttribute('data-f'), sf = t.getAttribute('data-sf');
      if (t.id === 'aiFile') { addFiles(t.files); t.value = ''; return; }
      if (t.id === 'aiDate') { S.date = t.value; return; }
      if (a === 'project') { pickProject(+t.getAttribute('data-i'), t.value); return; }
      if (a === 'move') { if (t.value) moveRow(+t.getAttribute('data-p'), +t.getAttribute('data-s'), t.value); return; }
      if (a === 'lead') {
        var lp = S.tasks[+t.getAttribute('data-i')]; lp.is_lead = t.checked; lp._leadTouched = true;
        if (t.checked && !lp.project_id) lp.scopeItemIds = [];
        loadQuota(lp); loadSop(lp); renderReview(); return;
      }
      if (a === 'sop') { toggleSop(S.tasks[+t.getAttribute('data-i')], t.getAttribute('data-k'), t.checked); renderReview(); return; }
      if (a === 'link') { S.tasks[+t.getAttribute('data-p')].sub_tasks[+t.getAttribute('data-s')].link_project = t.checked; renderReview(); return; }
      if (a === 'cardowner') { var cp = S.tasks[+t.getAttribute('data-i')]; cp.owner_id = t.value; cp._ownerManual = true; renderReview(); return; }
      if (a === 'rowowner') { var rs = S.tasks[+t.getAttribute('data-p')].sub_tasks[+t.getAttribute('data-s')]; rs.owner_id = t.value; rs._ownerManual = true; renderReview(); return; }
      if (a === 'cw') { var cs = S.tasks[+t.getAttribute('data-p')].sub_tasks[+t.getAttribute('data-s')]; cs.waiting_on_client = t.checked; if (t.checked) cs.client_visible = true; renderReview(); return; }
      if (a === 'cv') { S.tasks[+t.getAttribute('data-p')].sub_tasks[+t.getAttribute('data-s')].client_visible = t.checked; return; }
      if (a === 'check') { S.tasks[+t.getAttribute('data-p')].sub_tasks[+t.getAttribute('data-s')].checked = t.checked; renderReview(); return; }
      if (a === 'scope') {
        var p = S.tasks[+t.getAttribute('data-i')], sid = t.getAttribute('data-id'), at = p.scopeItemIds.indexOf(sid);
        if (t.checked && at < 0) p.scopeItemIds.push(sid); if (!t.checked && at >= 0) p.scopeItemIds.splice(at, 1);
        if (p.project_id) p.scope_changed = true;
        loadQuota(p); renderReview();
        return;
      }
      if (f === 'brand' && t.value === NEW_BRAND) { var bi = +t.getAttribute('data-i'); renderReview(); openBrandModal(bi); return; }
      if (f) {
        var pr = S.tasks[+t.getAttribute('data-i')]; pr[f] = t.value;
        if (f === 'brand') { pr.scopeItemIds = []; if (pr.match_status === 'new') loadBrandOptions(+t.getAttribute('data-i')); renderReview(); return; }
        updateSummary(); return;
      }
      if (sf) {
        var s = S.tasks[+t.getAttribute('data-p')].sub_tasks[+t.getAttribute('data-s')]; s[sf] = t.value;
        if (sf === 'work_type' || sf === 'due_date') renderReview(); else updateSummary();
        if (sf === 'name' && !s.dup) { s._dupChecked = false; checkDuplicates(); }
      }
    });
    el.addEventListener('input', function (e) {
      var t = e.target;
      if (t.id === 'aiText') S.text = t.value;
      else if (t.id === 'aiTitle') S.title = t.value;
      else if (t.getAttribute('data-sf') === 'name') { S.tasks[+t.getAttribute('data-p')].sub_tasks[+t.getAttribute('data-s')].name = t.value; updateSummary(); }
      else if (t.getAttribute('data-sf') === 'client_ask' || t.getAttribute('data-sf') === 'client_by') { S.tasks[+t.getAttribute('data-p')].sub_tasks[+t.getAttribute('data-s')][t.getAttribute('data-sf')] = t.value; }
      else if (t.getAttribute('data-f') === 'project_name') { S.tasks[+t.getAttribute('data-i')].project_name = t.value; updateSummary(); }
    });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'aiDrive') { e.preventDefault(); addDrive(e.target.value); } });
    ['dragenter', 'dragover'].forEach(function (ev) { el.addEventListener(ev, function (e) { if (S.view !== 'input') return; e.preventDefault(); var z = $('aiDrop'); if (z) z.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { el.addEventListener(ev, function (e) { if (S.view !== 'input') return; e.preventDefault(); var z = $('aiDrop'); if (z) z.classList.remove('over'); }); });
    el.addEventListener('drop', function (e) { if (S.view === 'input' && e.dataTransfer) addFiles(e.dataTransfer.files); });
    // Ctrl/Cmd+V with a screenshot or copied file on the clipboard → attach it (plain text still pastes into the box).
    el.addEventListener('paste', function (e) {
      if (S.view !== 'input' || !e.clipboardData) return;
      var files = Array.prototype.filter.call(e.clipboardData.files || [], function (f) { return f && f.size > 0; });
      if (!files.length) return;
      e.preventDefault();
      files = files.map(function (f, i) {
        if (f.name && f.name !== 'image.png') return f;       // a copied file keeps its own name
        var ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        return new File([f], 'รูปที่วาง ' + (S.sources.length + i + 1) + '.' + ext, { type: f.type });
      });
      addFiles(files);
      host.toast('แนบ ' + files.length + ' ไฟล์จากคลิปบอร์ดแล้ว');
    });
  }

  // ---------- add a new brand (+ company + contacts) — D-079 ----------
  var NEW_BRAND = '__new_brand__';
  var METHODS = { Line: { label: 'เบอร์โทรที่ใช้ LINE', type: 'tel', ph: 'เช่น 08x-xxx-xxxx' }, Email: { label: 'อีเมล', type: 'email', ph: 'name@example.com' }, Call: { label: 'เบอร์โทร', type: 'tel', ph: 'เช่น 08x-xxx-xxxx' } };
  var BM = null;
  function canAddBrand() {
    var me = host.me() || {};
    return me.isAdmin === true || (me.roles || []).some(function (r) { return r === 'PM' || r === 'COO' || r === 'CEO'; });
  }
  function bmNorm(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
  function bmContact() { return { name: '', method: 'Line', value: '' }; }
  function openBrandModal(i) {
    BM = { i: i, card: S.tasks[i], step: 1, name: '', code: '', cMode: 'pick', cId: '', cName: '', cQuery: '', coName: '', taxId: '',
      kMode: 'pick', kPicked: [], kQuery: '', kNew: [bmContact()], lookups: null, lookErr: '', err: '', busy: false, saved: null };
    bmRender();
    call('brandLookups', {}).then(function (r) { BM.lookups = r && r.ok ? r : { companies: [], contacts: [] }; if (!(r && r.ok)) BM.lookErr = (r && r.error) || 'โหลดรายการไม่สำเร็จ'; bmRender(); })
      .catch(function (e) { BM.lookups = { companies: [], contacts: [] }; BM.lookErr = e.message; bmRender(); });
  }
  function closeBrandModal() { BM = null; var o = $('bmOverlay'); if (o) o.remove(); }
  function bmStepDone(n) { return n < BM.step; }
  function bmTitle() { return ['', 'แบรนด์ใหม่', 'บริษัทของแบรนด์นี้', 'ผู้ติดต่อของลูกค้า'][BM.step]; }
  function bmField(label, inner, hint) { return '<label class="bm-f">' + label + (hint ? ' <span class="muted">' + hint + '</span>' : '') + inner + '</label>'; }
  function bmBody() {
    var L = BM.lookups;
    if (BM.step === 1) {
      return bmField('ชื่อแบรนด์ *', '<input class="sel" data-bm="name" value="' + esc(BM.name) + '" maxlength="120" autocomplete="off">') +
        bmField('Client Code *', '<input class="sel" data-bm="code" value="' + esc(BM.code) + '" maxlength="5" autocomplete="off" style="text-transform:uppercase">', 'A-Z / 0-9 ยาว 2–5 ตัว ใช้ในเลข Job') +
        '<div class="muted">แบรนด์จะเป็น Active ทันที และเลือกให้ในการ์ดหลังบันทึก</div>';
    }
    if (!L) return '<div class="muted"><span class="spinner"></span> กำลังโหลด...</div>';
    var warn = BM.lookErr ? '<div class="errbox">โหลดรายการที่มีอยู่ไม่สำเร็จ: ' + esc(BM.lookErr) + ' — เพิ่มใหม่แทนได้</div>' : '';
    if (BM.step === 2) {
      var q = bmNorm(BM.cQuery);
      var list = L.companies.filter(function (c) { return !q || bmNorm(c.name).indexOf(q) !== -1; }).slice(0, 30).map(function (c) {
        return '<label class="bm-pick"><input type="radio" name="bmco" data-bm="cid" value="' + esc(c.id) + '"' + (BM.cId === c.id ? ' checked' : '') + '> ' + esc(c.name) + '</label>';
      }).join('') || '<div class="muted">ไม่พบบริษัท</div>';
      return warn + '<div class="bm-tabs"><button type="button" class="btn' + (BM.cMode === 'pick' ? ' on' : '') + '" data-bm-act="cmode" data-m="pick">เลือกบริษัทที่มีอยู่</button><button type="button" class="btn' + (BM.cMode === 'new' ? ' on' : '') + '" data-bm-act="cmode" data-m="new">เพิ่มบริษัทใหม่</button></div>' +
        (BM.cMode === 'pick' ? '<input class="sel" type="search" data-bm="cq" placeholder="ค้นหาบริษัท" value="' + esc(BM.cQuery) + '"><div class="bm-list">' + list + '</div>'
          : bmField('ชื่อบริษัท *', '<input class="sel" data-bm="coname" value="' + esc(BM.coName) + '" maxlength="200">') +
            '<details class="bm-more"' + (BM.taxId ? ' open' : '') + '><summary>เพิ่มเลขประจำตัวผู้เสียภาษี (ถ้ามี)</summary><input class="sel" data-bm="tax" value="' + esc(BM.taxId) + '" maxlength="40" inputmode="numeric"></details>') +
        '<div class="muted">ข้ามได้ — ผูกบริษัทภายหลังใน Notion</div>';
    }
    var k = bmNorm(BM.kQuery), cid = BM.cMode === 'pick' ? BM.cId : '';
    var contacts = L.contacts.filter(function (c) { return (!k || bmNorm(c.name).indexOf(k) !== -1) && (!cid || !c.companyIds.length || c.companyIds.indexOf(cid) !== -1); }).slice(0, 30).map(function (c) {
      return '<label class="bm-pick"><input type="checkbox" data-bm="kpick" value="' + esc(c.id) + '"' + (BM.kPicked.indexOf(c.id) !== -1 ? ' checked' : '') + '> ' + esc(c.name) + (c.email ? ' <span class="muted">' + esc(c.email) + '</span>' : '') + '</label>';
    }).join('') || '<div class="muted">ไม่พบผู้ติดต่อ</div>';
    var news = BM.kNew.map(function (x, n) {
      var m = METHODS[x.method];
      return '<div class="bm-card">' + bmField('ชื่อผู้ติดต่อ', '<input class="sel" data-bm="kname" data-n="' + n + '" value="' + esc(x.name) + '" maxlength="120">') +
        '<div class="bm-grid">' + bmField('ช่องทางติดต่อหลัก', '<select class="sel" data-bm="kmethod" data-n="' + n + '">' + ['Line', 'Email', 'Call'].map(function (v) { return '<option' + (x.method === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select>') +
        bmField(m.label, '<input class="sel" type="' + m.type + '" data-bm="kvalue" data-n="' + n + '" value="' + esc(x.value) + '" placeholder="' + esc(m.ph) + '" maxlength="120">', 'ไม่บังคับ') + '</div>' +
        (BM.kNew.length > 1 ? '<button type="button" class="btn btn-ghost" data-bm-act="krm" data-n="' + n + '">ลบคนนี้</button>' : '') + '</div>';
    }).join('');
    return warn + '<div class="bm-tabs"><button type="button" class="btn' + (BM.kMode === 'pick' ? ' on' : '') + '" data-bm-act="kmode" data-m="pick">เลือกที่มีอยู่</button><button type="button" class="btn' + (BM.kMode === 'new' ? ' on' : '') + '" data-bm-act="kmode" data-m="new">เพิ่มผู้ติดต่อใหม่</button></div>' +
      (BM.kMode === 'pick' ? '<input class="sel" type="search" data-bm="kq" placeholder="ค้นหาผู้ติดต่อ" value="' + esc(BM.kQuery) + '"><div class="bm-list">' + contacts + '</div>'
        : news + '<button type="button" class="btn btn-ghost" data-bm-act="kadd">+ เพิ่มผู้ติดต่ออีกคน</button>') +
      '<div class="muted">ผู้ติดต่อใช้คำนวณ "Company" ของ Project · ข้ามได้ แต่ Company จะว่างจนกว่าจะเติม</div>' + bmSummary();
  }
  function bmPayload() {
    var contacts = BM.kPicked.map(function (id) { var c = (BM.lookups.contacts.filter(function (x) { return x.id === id; })[0]) || {}; return { id: id, name: c.name || '' }; });
    BM.kNew.forEach(function (x) { if (String(x.name).trim()) contacts.push({ name: x.name.trim(), method: x.method, value: x.value.trim() }); });
    var company = null;
    if (BM.cMode === 'pick' && BM.cId) company = { id: BM.cId, name: BM.cName };
    else if (BM.cMode === 'new' && BM.coName.trim()) company = { name: BM.coName.trim(), taxId: BM.taxId.trim() };
    return { brand: { name: BM.name.trim(), code: BM.code.trim().toUpperCase() }, company: company, contacts: contacts };
  }
  function bmSummary() {
    var p = bmPayload();
    return '<div class="bm-sum"><div><b>แบรนด์</b> ' + esc(p.brand.name) + ' · ' + esc(p.brand.code) + '</div><div><b>บริษัท</b> ' + (p.company ? esc(p.company.name || 'ที่เลือกไว้') : '— ข้าม —') + '</div><div><b>ผู้ติดต่อ</b> ' + (p.contacts.length ? p.contacts.length + ' คน' : '— ข้าม —') + '</div></div>';
  }
  function bmRender() {
    if (!BM) return;
    var o = $('bmOverlay');
    if (!o) { o = document.createElement('div'); o.id = 'bmOverlay'; o.className = 'bm-overlay'; document.body.appendChild(o); bmBind(o); }
    var steps = ['แบรนด์', 'บริษัท', 'ผู้ติดต่อ'].map(function (t, n) {
      return '<div class="bm-st' + (BM.step === n + 1 ? ' cur' : bmStepDone(n + 1) ? ' done' : '') + '"><i></i>' + (n + 1) + ' ' + t + '</div>';
    }).join('');
    var last = BM.step === 3, dis = BM.busy ? ' disabled' : '';
    var saved = BM.saved && !BM.saved.ok ? '<div class="errbox">บันทึกไม่ครบ: ' + esc(BM.saved.errors.join(', ')) + ' — แบรนด์ถูกสร้างแล้ว กด "ลองบันทึกส่วนที่ไม่สำเร็จ" เพื่อทำต่อ (ไม่สร้างซ้ำ)</div>' : '';
    o.innerHTML = '<div class="bm-modal" role="dialog" aria-modal="true" aria-label="เพิ่มแบรนด์ใหม่"><div class="bm-head"><h3>' + bmTitle() + '</h3><div class="bm-steps">' + steps + '</div></div>' +
      '<div class="bm-body">' + (BM.err ? '<div class="errbox">' + esc(BM.err) + '</div>' : '') + saved + bmBody() + '</div>' +
      '<div class="bm-foot"><button type="button" class="btn btn-ghost" data-bm-act="cancel"' + dis + '>ยกเลิก</button><span class="bm-sp"></span>' +
      (BM.step > 1 && !BM.saved ? '<button type="button" class="btn" data-bm-act="back"' + dis + '>ย้อนกลับ</button>' : '') +
      (BM.step > 1 && !BM.saved ? '<button type="button" class="btn btn-ghost" data-bm-act="skip"' + dis + '>ข้ามขั้นนี้</button>' : '') +
      '<button type="button" class="btn btn-primary" data-bm-act="' + (last ? 'save' : 'next') + '"' + dis + '>' + (BM.saved ? 'ลองบันทึกส่วนที่ไม่สำเร็จ' : last ? 'บันทึกแบรนด์' : 'ถัดไป') + '</button></div></div>';
  }
  function bmBind(o) {
    o.addEventListener('input', function (e) {
      var t = e.target, k = t.getAttribute('data-bm'), n = +t.getAttribute('data-n');
      if (k === 'name') BM.name = t.value; else if (k === 'code') BM.code = t.value.toUpperCase();
      else if (k === 'coname') BM.coName = t.value; else if (k === 'tax') BM.taxId = t.value;
      else if (k === 'kname') BM.kNew[n].name = t.value; else if (k === 'kvalue') BM.kNew[n].value = t.value;
      if (k === 'kname' || k === 'kvalue') { var sm = o.querySelector('.bm-sum'); if (sm) sm.outerHTML = bmSummary(); }
      else if (k === 'cq') { BM.cQuery = t.value; bmRender(); var s = o.querySelector('[data-bm=cq]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
      else if (k === 'kq') { BM.kQuery = t.value; bmRender(); var s2 = o.querySelector('[data-bm=kq]'); if (s2) { s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); } }
    });
    o.addEventListener('change', function (e) {
      var t = e.target, k = t.getAttribute('data-bm'), n = +t.getAttribute('data-n');
      if (k === 'cid') { BM.cId = t.value; BM.cName = (BM.lookups.companies.filter(function (c) { return c.id === t.value; })[0] || {}).name || ''; }
      else if (k === 'kpick') { var at = BM.kPicked.indexOf(t.value); if (t.checked && at < 0) BM.kPicked.push(t.value); if (!t.checked && at >= 0) BM.kPicked.splice(at, 1); }
      else if (k === 'kmethod') { BM.kNew[n].method = t.value; BM.kNew[n].value = ''; bmRender(); }
    });
    o.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !BM.busy) closeBrandModal(); });
    o.addEventListener('click', function (e) {
      var t = e.target.closest('[data-bm-act]'); if (!t || t.disabled) return;
      var a = t.getAttribute('data-bm-act'), n = +t.getAttribute('data-n');
      BM.err = '';
      if (a === 'cancel') { closeBrandModal(); return; }
      if (a === 'cmode') { BM.cMode = t.getAttribute('data-m'); bmRender(); return; }
      if (a === 'kmode') { BM.kMode = t.getAttribute('data-m'); bmRender(); return; }
      if (a === 'kadd') { BM.kNew.push(bmContact()); bmRender(); return; }
      if (a === 'krm') { BM.kNew.splice(n, 1); bmRender(); return; }
      if (a === 'back') { BM.step--; bmRender(); return; }
      if (a === 'next') {
        if (BM.step === 1) {
          if (!BM.name.trim()) { BM.err = 'กรอกชื่อแบรนด์'; bmRender(); return; }
          if (!/^[A-Z0-9]{2,5}$/.test(BM.code.trim().toUpperCase())) { BM.err = 'Client Code ต้องเป็น A-Z หรือ 0-9 ยาว 2–5 ตัว'; bmRender(); return; }
          var dup = S.boot.brands.filter(function (b) { return bmNorm(b.name) === bmNorm(BM.name); })[0];
          if (dup) { BM.err = 'มีแบรนด์ "' + dup.name + '" อยู่แล้ว — เลือกจากรายการแทน'; bmRender(); return; }
        }
        if (BM.step === 2 && BM.cMode === 'new' && !BM.coName.trim() && (BM.taxId.trim())) { BM.err = 'กรอกชื่อบริษัท หรือข้ามขั้นนี้'; bmRender(); return; }
        BM.step++; bmRender(); return;
      }
      if (a === 'skip') {
        if (BM.step === 2) { BM.cId = ''; BM.coName = ''; BM.taxId = ''; }
        if (BM.step === 3) { BM.kPicked = []; BM.kNew = [bmContact()]; bmSave(t); return; }
        BM.step++; bmRender(); return;
      }
      if (a === 'save') bmSave(t);
    });
  }
  function bmSave(btn) {
    var p = bmPayload();
    if (BM.kMode === 'new' && BM.kNew.some(function (x) { return !String(x.name).trim() && String(x.value).trim(); })) { BM.err = 'ผู้ติดต่อที่กรอกเบอร์/อีเมลไว้ ยังไม่มีชื่อ'; bmRender(); return; }
    var input = p;
    if (BM.saved) {   // retry: reuse what already exists, redo only what failed
      var sv = BM.saved;
      input = { brandId: sv.brand.id, brand: sv.brand, company: sv.company && sv.company.ok ? { id: sv.company.id, name: sv.company.name } : p.company, contacts: p.contacts.map(function (c, n) {
        var done = sv.contacts.filter(function (x) { return x.index === n && x.ok; })[0]; return done ? { id: done.id, name: done.name } : c; }) };
    }
    var restore = host.busy(btn, 'กำลังบันทึก...'); BM.busy = true;
    var mine = BM;
    call('createBrand', { input: input }, 90000).then(function (r) {
      restore(); mine.busy = false;
      if (BM !== mine) return;
      if (r.brand && !r.ok) { mine.saved = r; mine.name = r.brand.name || mine.name; bmRender(); host.toast('บันทึกไม่ครบ: ' + r.errors.join(', '), true); return; }
      if (!r.ok) { mine.err = r.error || 'บันทึกไม่สำเร็จ'; bmRender(); host.toast(mine.err, true); return; }
      bmDone(r);
    }).catch(function (e) {
      restore(); mine.busy = false;
      if (BM !== mine) return;
      mine.err = e.message + ' · ตรวจใน Notion ก่อนกดซ้ำ เผื่อบันทึกไปแล้ว'; bmRender(); host.toast(mine.err, true);
    });
  }
  function bmDone(r) {
    var card = BM.card, i = S.tasks.indexOf(card);
    S.boot.brands.push({ id: r.brand.id, name: r.brand.name });
    S.boot.brands.sort(function (a, b) { return a.name.localeCompare(b.name, 'th'); });
    closeBrandModal();
    if (i < 0) return;
    card.brand = r.brand.name; card.scopeItemIds = []; card._newBrandNote = r.profileStatus === 'Complete' ? '' : 'ยังไม่มีผู้ติดต่อ/บริษัทครบ — "Company" ของ Project จะว่างจนกว่าจะเติมใน Notion';
    loadBrandOptions(i); renderReview();
    host.toast('เพิ่มแบรนด์ "' + r.brand.name + '" แล้ว (โปรไฟล์ ' + r.profileStatus + ')' + (r.plannerSync === 'ok' ? ' · ซิงก์ Content Planner แล้ว' : r.plannerSync ? ' · Content Planner จะเห็นหลังรอบซิงก์ 07:00' : ''));
  }

  window.THCapture = {
    // host: { session(), me(), toast(msg, isErr, action), busy(btn, label), netBusy(delta), onCreated(), close(),
    //         api(action, data, extra, opts) = Task Hub API, uuid() }
    init: function (h) { host = h; S = fresh(); bind(); },
    available: function () { return !!host && canUse(host.me()); },
    show: function () { render(); if (S.view === 'input') loadDrafts(); },
    hide: function () { setWide(false); },
    left: function () { return S && S.view === 'review' ? selection().left : 0; },
    // true only when the latest edit is already saved as a draft (nothing waiting, nothing failed)
    draftSaved: function () { return !!S && S.draftSave === 'ok' && !saveTimer && !saving && !saveAgain; },
    busy: function () { return !!S && (S.busy || S.view === 'reading' || S.sources.some(function (s) { return s.status === 'working'; })); }
  };
})();
