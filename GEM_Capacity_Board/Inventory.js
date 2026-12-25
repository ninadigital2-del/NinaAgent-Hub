// ============================================================
// PH-8 step 1 · Inventory, read-only (13 §18.2 step 1, §18.2a MG-1…MG-8, T35)
// ============================================================
// Asked for by the gem-edge Worker with the edge-production key (Auth.js CB_EDGE_ACTIONS ·
// prodInventory): Claude/the COO sets `inventory.request` in D1, the next cron run calls this.
//   * READS the 7 graphic sheets (SHEET_IDS in Code.js) and the Notion Tasks database
//   * WRITES NOTHING to them: no sheet cell, no Notion page
//   * puts the list in a NEW spreadsheet in the owner's Drive (private to them)
//     and writes its link and the counts to the log
// Ask again on cutover day: each run makes a new file, so the earlier ones stay as they were.
//
// Every open row (Check not Done / Cancelled, with a task name) gets one destination (T35):
//   merge   → the job is already in Notion → the move only updates that task. Matched by Job No.,
//             else by the exact task name (as Capacity Board's findNotionPageId_ does): the sheets
//             mostly carry their own AUTO-… codes, which Notion never has
//   create  → not in Notion → the move creates a task (MG-8: open rows only)
//   skip    → not production work (leave, meeting, …) → not moved, with the reason (MG-6)
//   review  → a PM decides; nothing is guessed (MG-1, MG-3)
// Review state (status + round) comes from the old Review Queue, matched by Job No. + graphic
// (+ task name when one code has several rows). A job in review or revision is never `stale`, however old
// (the Review Queue's own rule: never skip active tasks regardless of date).
//   stale   → last sheet date over 30 days ago: proposed NOT moved (probably never closed);
//             the PM confirms the group at once and pulls back only jobs still in work (COO 2026-12-25)
// Rows of the same job (same person + Job No., or the same name when there is no Job No.)
// count as one job (MG consolidation); its state is the Check of the latest dated row (MG-3).
// ============================================================

const PH8_STALE_DAYS_ = 30;
// GEM_Graphic_Master (same file as Code.js's header note): the live Review Queue keeps one row per job
// in review in its `AD_REVIEW_QUEUE` tab — Job No. (the sheets' AUTO-… code), Task Name, Worker,
// Review Status, Round. Columns are found by their header names.
const PH8_MASTER_ID_ = '144OB0gy5dJ8MOnc5Te0k1KpltrDoG4ocnxcS3t4MR4g';
const PH8_ACTIVE_REVIEW_ = { 'รอรีวิว': 1, 'มีปรับแก้': 1 };
const PH8_SKIP_RE_ = /^(ลา|หยุด|ประชุม|ประชุุม|meeting|stand ?by|วันหยุด|ป่วย|ไปโรงงาน|ไปพบ|ไปถ่าย|ไปออก)|ลาป่วย|ลากิจ|ลาพักร้อน|^ไป\S|^\s*$/i;

function prodInventory_() {
  const out = ph8Inventory_(new Date());
  const url = ph8WriteFile_(out);
  // A compact copy for the Worker (kept in D1, private) so the review can be summarised without the file.
  const jobs = out.jobs.map(function (j) {
    return { p: j.person, d: j.dest, r: j.reason.slice(0, 160), n: j.name.slice(0, 80), b: j.brand.slice(0, 30), s: j.state, rv: j.review, rd: j.round, l: j.last, c: j.count, m: j.matchedBy, ns: j.notionStatus };
  });
  return { ok: true, url: url, summary: out.summary, jobs: jobs };
}

function ph8Day_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd');
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})([A-Za-z]{3})(\d{2})$/);
  if (m) {
    const mi = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase());
    if (mi >= 0) return Utilities.formatDate(new Date(2000 + +m[3], mi, +m[1]), 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  const d = new Date(s);
  return isNaN(d) ? '' : Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd');
}

// Column positions from the header row (row 4); the fixed positions Capacity Board reads are the fallback.
function ph8Cols_(header) {
  const h = header.map(function (x) { return String(x || '').replace(/\s+/g, ''); });
  const at = function (re, dflt) { const i = h.findIndex(function (x) { return re.test(x); }); return i >= 0 ? i : dflt; };
  return { check: at(/^Check$/i, 0), hr: at(/^Hr$/i, 2), date: at(/^วันที่ส่งงาน/, 4), type: at(/ประเภทงาน/, 7),
    job: at(/^JobNo/i, 9), brand: at(/^แบรนด์/, 10), name: at(/^ชื่อชิ้นงาน/, 11), owner: at(/^เจ้าของงาน/, 12), brief: at(/บรีฟ/, -1) };
}

// Pure part (tested): sheet rows + Notion matches → the list. `read(person)` returns
// {header, rows} (rows from row 5); `review` = {exact: {job::name::graphic: st}, loose: {job::graphic: st}} or null; `notion(jobNos, names)` returns {jobNo: [task, …], 'n:'+ph8Key_(name): [task, …]}.
function ph8Key_(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }

function ph8Build_(people, read, notion, members, today, review) {
  review = review || { exact: {}, loose: {} };
  const todayStr = Utilities.formatDate(today, 'Asia/Bangkok', 'yyyy-MM-dd');
  const staleStr = Utilities.formatDate(new Date(today.getTime() - PH8_STALE_DAYS_ * 86400000), 'Asia/Bangkok', 'yyyy-MM-dd');
  const all = [], skipped = [], errors = [];
  let openRows = 0;
  people.forEach(function (person) {
    let sheet;
    try { sheet = read(person); } catch (e) { errors.push(person + ': ' + e.message); return; }
    if (!sheet) { errors.push(person + ': ไม่มีชีท'); return; }
    const c = ph8Cols_(sheet.header || []);
    (sheet.rows || []).forEach(function (r, i) {
      const check = String(r[c.check] || '').trim();
      const name = String(r[c.name] || '').trim();
      if (!name || check === 'Cancelled') return;
      // Graphics often tick Done when they SEND a job to review: a Done row whose code is still
      // waiting for review / in revision in AD_REVIEW_QUEUE is open work, not finished work.
      if (check === 'Done') {
        const jb = String(r[c.job] || '').trim();
        const st = jb ? (review.exact[ph8Key_([jb, name, person].join('::'))] || review.loose[ph8Key_(jb + '::' + person)]) : null;
        if (!st || !PH8_ACTIVE_REVIEW_[st.status]) return;
      }
      openRows++;
      const rawDate = r[c.date] instanceof Date ? ph8Day_(r[c.date]) : String(r[c.date] || '').trim();
      const row = { person: person, row: i + 5, check: check || '(ว่าง)', day: ph8Day_(r[c.date]), rawDate: rawDate, hr: Number(r[c.hr]) || 0,
        job: String(r[c.job] || '').trim(), brand: String(r[c.brand] || '').trim(), name: name,
        type: String(r[c.type] || '').trim(), owner: String(r[c.owner] || '').trim(),
        brief: c.brief >= 0 ? String(r[c.brief] || '').trim() : '' };
      if (PH8_SKIP_RE_.test(name)) { skipped.push(Object.assign(row, { reason: 'ไม่ใช่งานผลิต (ลา/ประชุม/ไปนอกสถานที่)' })); return; }
      all.push(row);
    });
  });

  // One job = rows of one person that share a Job No. OR the same brand + name (the sheets often give
  // a new AUTO-… code to each day of the same job). Union-find over both links.
  const parent = all.map(function (_, i) { return i; });
  const find = function (i) { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const link = {};
  all.forEach(function (r, i) {
    const keys = ['N:' + r.person + '|' + ph8Key_(r.brand) + '|' + ph8Key_(r.name.replace(/\s*\((ทำต่อ|แก้\s*\d*)\)\s*$/, ''))];
    if (r.job) keys.push('J:' + r.person + '|' + r.job.toLowerCase());
    keys.forEach(function (k) { if (link[k] === undefined) link[k] = i; else parent[find(i)] = find(link[k]); });
  });
  const groups = {};
  all.forEach(function (r, i) { const g = find(i); (groups[g] = groups[g] || []).push(r); });

  const jobNos = {}, names = {};
  Object.keys(groups).forEach(function (k) {
    groups[k].forEach(function (r) { if (r.job) jobNos[r.job] = 1; names[r.name] = 1; });
  });
  const found = notion(Object.keys(jobNos), Object.keys(names));

  const jobs = Object.keys(groups).map(function (k) {
    const rows = groups[k].slice().sort(function (a, b) { return (a.day || '').localeCompare(b.day || '') || a.row - b.row; });
    const last = rows[rows.length - 1];
    const days = rows.map(function (r) { return r.day; }).filter(Boolean);
    const checks = rows.map(function (r) { return r.check; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    const briefs = rows.map(function (r) { return r.brief; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
    const upcoming = days.filter(function (d) { return d >= todayStr; });
    const job = {
      person: last.person, memberId: members[prodNorm_(last.person)] || members['~' + prodLoose_(last.person)] || '',
      job: last.job, brand: last.brand, name: last.name, type: last.type, owner: last.owner,
      state: last.check, checks: checks.join(' / '), rows: rows.map(function (r) { return r.row; }).join(', '), count: rows.length,
      first: days[0] || '', last: days[days.length - 1] || '',
      scheduled: upcoming[0] || days[days.length - 1] || '',          // MG-2
      hr: rows.reduce(function (s, r) { return s + r.hr; }, 0),       // MG-5
      brief: briefs[0] || '', moreBriefs: briefs.length - 1,           // MG-4
      dest: '', reason: '', notionUrl: '', notionStatus: '', notionGraphic: '', matchedBy: '', review: '', round: ''
    };
    for (let i = rows.length - 1; i >= 0 && !job.review; i--) {   // latest row first (MG-3)
      const r = rows[i];
      const st = r.job ? (review.exact[ph8Key_([r.job, r.name, r.person].join('::'))] || review.loose[ph8Key_(r.job + '::' + r.person)]) : null;
      if (st && st.status) { job.review = st.status; job.round = st.round || ''; }
    }
    let hits = job.job ? (found[job.job] || []) : [];
    if (hits.length) job.matchedBy = 'เลขงาน';
    else {
      const seen = {};
      rows.forEach(function (r) { (found['n:' + ph8Key_(r.name)] || []).forEach(function (t) { if (!seen[t.url]) { seen[t.url] = 1; hits.push(t); } }); });
      if (hits.length) job.matchedBy = 'ชื่องาน';
    }
    const notes = [];
    if (!job.memberId) notes.push('หาชื่อ "' + job.person + '" ในทีม Notion ไม่เจอ');
    const stale = !!job.last && job.last < staleStr && !PH8_ACTIVE_REVIEW_[job.review];
    if (!job.last) notes.push('ไม่มีวันที่ส่งงาน');
    if (hits.length === 1) {
      const t = hits[0];
      job.notionUrl = t.url; job.notionStatus = t.status; job.notionGraphic = t.graphic;
      if (t.status === 'Done') notes.push('Notion ปิดแล้ว แต่ชีทยังเปิด');
      else if (t.graphic && prodNorm_(t.graphic) !== prodNorm_(job.person) && prodLoose_(t.graphic) !== prodLoose_(job.person)) notes.push('Notion ระบุกราฟิกคนอื่น (' + t.graphic + ')');
      job.dest = 'merge';
    } else if (hits.length > 1) {
      notes.push('เลขงานนี้มี ' + hits.length + ' งานใน Notion');
      job.notionUrl = hits.map(function (t) { return t.url; }).join(' ');
      job.dest = 'merge';
    } else {
      job.dest = 'create';
    }
    if (stale) {
      job.reason = ['ค้างเกิน ' + PH8_STALE_DAYS_ + ' วัน น่าจะลืมปิด · ถ้ายังทำอยู่ให้ย้าย (' + (hits.length === 1 ? 'รวมเข้างานใน Notion' : hits.length ? 'เลือกงานใน Notion' : 'สร้างงานใหม่') + ')'].concat(notes).join(' · ');
      job.dest = 'stale'; job.proposed = 'skip';
    } else if (notes.length) { job.reason = notes.join(' · '); job.dest = 'review'; job.proposed = hits.length === 1 ? 'merge' : (hits.length ? 'merge?' : 'create'); }
    else job.proposed = job.dest;
    return job;
  }).sort(function (a, b) { return a.person.localeCompare(b.person, 'th') || (a.last || '').localeCompare(b.last || ''); });

  if (review.error) errors.push(review.error);
  const summary = { people: people.length, openRows: openRows, jobs: jobs.length, skippedRows: skipped.length, errors: errors,
    inReview: jobs.filter(function (j) { return j.review === 'รอรีวิว'; }).length,
    inRevision: jobs.filter(function (j) { return j.review === 'มีปรับแก้'; }).length,
    approved: jobs.filter(function (j) { return j.review === 'อนุมัติแล้ว'; }).length };
  ['merge', 'create', 'review', 'stale'].forEach(function (d) { summary[d] = jobs.filter(function (j) { return j.dest === d; }).length; });
  summary.perPerson = {};
  people.forEach(function (p) {
    const mine = jobs.filter(function (j) { return j.person === p; });
    summary.perPerson[p] = { merge: 0, create: 0, review: 0, stale: 0, skip: skipped.filter(function (s) { return s.person === p; }).length };
    mine.forEach(function (j) { summary.perPerson[p][j.dest]++; });
  });
  // T35: every open row has exactly one destination
  summary.rowsAccounted = jobs.reduce(function (s, j) { return s + j.count; }, 0) + skipped.length;
  summary.missedRows = openRows - summary.rowsAccounted;
  return { jobs: jobs, skipped: skipped, summary: summary, at: todayStr };
}

function ph8Inventory_(today) {
  const key = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
  const members = prodMemberMap_(key) || {};
  const people = Object.keys(SHEET_IDS);
  const read = function (person) {
    const sh = SpreadsheetApp.openById(SHEET_IDS[person]).getSheets()[0];
    const lastRow = sh.getLastRow(), lastCol = Math.max(sh.getLastColumn(), 14);
    const header = sh.getRange(4, 1, 1, lastCol).getValues()[0];
    return { header: header, rows: lastRow >= 5 ? sh.getRange(5, 1, lastRow - 4, lastCol).getValues() : [] };
  };
  const notion = function (jobNos, names) {
    const map = {}, got = {};
    const add = function (k, p, v) { const l = map[k] = map[k] || []; if (!l.some(function (t) { return t.url === p.url; })) l.push({ url: p.url || '', status: v.status, graphic: v.assignee }); };
    const ask = function (list, cond) {
      for (let i = 0; i < list.length; i += 50) {
        const r = queryAllNotionDatabasePages_(PROD_TASKS_DB_ID_, { filter: { or: list.slice(i, i + 50).map(cond) } }, key);
        if (!r.ok) throw new Error('Notion: ' + r.error);
        r.results.forEach(function (p) {
          if (p.archived || p.in_trash || got[p.id]) return;
          got[p.id] = 1;
          const v = prodTaskView_(p, members);
          if (v.jobNumber) add(v.jobNumber, p, v);
          add('n:' + ph8Key_((p.properties.Name?.title || []).map(function (t) { return t.plain_text; }).join('')), p, v);
        });
      }
    };
    ask(jobNos.filter(function (j) { return !/^AUTO-/i.test(j); }), function (j) { return { property: 'Job Number', formula: { string: { equals: j } } }; });
    ask(names.map(function (n) { return n.slice(0, 1900); }), function (n) { return { property: 'Name', title: { equals: n } }; });
    return map;
  };
  return ph8Build_(people, read, notion, members, today, ph8ReviewState_());
}

// AD_REVIEW_QUEUE rows (header first) → {exact: job::name::graphic, loose: job::graphic}.
function ph8ReviewMap_(values) {
  const exact = {}, loose = {};
  values = values || [];
  const h = (values[0] || []).map(function (x) { return String(x || '').replace(/\s+/g, '').toLowerCase(); });
  const at = function (names) { for (let i = 0; i < names.length; i++) { const k = h.indexOf(names[i]); if (k >= 0) return k; } return -1; };
  const cJob = at(['jobno', 'taskkeyid', 'taskkey']), cName = at(['taskname']), cWho = at(['worker']), cSt = at(['reviewstatus']), cRd = at(['round']);
  if (cJob < 0 || cWho < 0 || cSt < 0) return { exact: exact, loose: loose, error: 'หัวคอลัมน์ AD_REVIEW_QUEUE ไม่ตรง' };
  values.slice(1).forEach(function (v) {
    const job = String(v[cJob] || '').trim(), who = String(v[cWho] || '').trim(), status = String(v[cSt] || '').trim();
    if (!job || !status) return;
    const st = { status: status, round: cRd >= 0 ? (parseInt(v[cRd], 10) || 1) : 1 };
    if (cName >= 0) exact[ph8Key_([job, v[cName], who].join('::'))] = st;
    loose[ph8Key_(job + '::' + who)] = st;
  });
  return { exact: exact, loose: loose };
}

function ph8ReviewState_() {
  try {
    const sh = SpreadsheetApp.openById(PH8_MASTER_ID_).getSheetByName('AD_REVIEW_QUEUE');
    return sh ? ph8ReviewMap_(sh.getDataRange().getValues()) : { exact: {}, loose: {}, error: 'ไม่พบแท็บ AD_REVIEW_QUEUE' };
  } catch (e) { return { exact: {}, loose: {}, error: 'อ่าน Review Queue ไม่ได้: ' + e.message }; }
}

function ph8WriteFile_(out) {
  const ss = SpreadsheetApp.create('PH-8 Inventory (dry-run) ' + out.at);
  const s = out.summary;
  const label = { merge: 'รวมเข้างานที่มีใน Notion', create: 'สร้างงานใหม่ใน Notion', review: 'PM ตัดสิน', stale: 'เสนอไม่ย้าย (ค้างเกิน ' + PH8_STALE_DAYS_ + ' วัน)', skip: 'ไม่ย้าย' };
  const sum = ss.getSheets()[0].setName('สรุป');
  const rows = [['PH-8 Inventory (อ่านอย่างเดียว ไม่ได้แก้ชีทหรือ Notion)', out.at], [], ['แถวที่ยังเปิด', s.openRows], ['รวมเป็นงาน', s.jobs],
    [label.merge, s.merge], [label.create, s.create], [label.review, s.review], [label.stale, s.stale], ['แถวที่ไม่ย้าย (ลา/ประชุม)', s.skippedRows],
    ['แถวตกหล่น (ต้องเป็น 0)', s.missedRows], ['ในนี้: รอ CD ตรวจ / มีปรับแก้ / อนุมัติแล้ว (จาก Review Queue)', s.inReview + ' / ' + s.inRevision + ' / ' + s.approved], ['อ่านไม่ได้', s.errors.join(' · ') || '-'], [], ['กราฟิก', label.merge, label.create, label.review, label.stale, 'แถวไม่ย้าย (ลา/ประชุม)']];
  Object.keys(s.perPerson).forEach(function (p) { const x = s.perPerson[p]; rows.push([p, x.merge, x.create, x.review, x.stale, x.skip]); });
  const w = Math.max.apply(null, rows.map(function (r) { return r.length; }));
  sum.getRange(1, 1, rows.length, w).setValues(rows.map(function (r) { const c = r.slice(); while (c.length < w) c.push(''); return c; }));

  const head = ['กราฟิก', 'ปลายทาง', 'เหตุผล / สิ่งที่ต้องตัดสิน', 'ข้อเสนอ', 'Job No.', 'แบรนด์', 'ชื่องาน', 'สถานะในชีท (แถวล่าสุด)', 'สถานะตรวจ (Review Queue)', 'รอบแก้', 'สถานะทุกแถว',
    'วันแรก', 'วันล่าสุด', 'Scheduled Date ที่จะตั้ง', 'จำนวนแถว', 'แถวในชีท', 'Hr รวม', 'ลิงก์บรีฟ', 'ลิงก์บรีฟอื่น', 'เจ้าของงาน', 'Notion', 'จับคู่ด้วย', 'สถานะ Notion', 'กราฟิกใน Notion'];
  const list = ss.insertSheet('รายการงาน');
  const data = [head].concat(out.jobs.map(function (j) {
    return [j.person, label[j.dest], j.reason, label[j.proposed] || j.proposed, j.job, j.brand, j.name, j.state, j.review, j.review === 'มีปรับแก้' || j.round > 1 ? j.round : '', j.checks, j.first, j.last, j.scheduled,
      j.count, j.rows, j.hr, j.brief, j.moreBriefs > 0 ? j.moreBriefs : '', j.owner, j.notionUrl, j.matchedBy, j.notionStatus, j.notionGraphic];
  }));
  list.getRange(1, 1, data.length, head.length).setValues(data);
  list.setFrozenRows(1);

  const skip = ss.insertSheet('ไม่ย้าย');
  const sk = [['กราฟิก', 'แถว', 'วันที่', 'ชื่อในชีท', 'Check', 'เหตุผล']].concat(out.skipped.map(function (r) { return [r.person, r.row, r.day, r.name, r.check, r.reason]; }));
  skip.getRange(1, 1, sk.length, 6).setValues(sk);
  skip.setFrozenRows(1);
  return ss.getUrl();
}
