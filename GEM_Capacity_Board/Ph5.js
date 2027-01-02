// PH-5 (13 §8, D-120): pilot graphics' cards read Production Hub instead of their sheet.
//
// The gem-edge Worker sends a small snapshot with the prodQueue call it already makes every
// 2 minutes (Auth.js CB_EDGE_ACTIONS → prodQueue_). It is kept in the script cache; the board
// page reads it with getAllData, so loading the board makes no extra call.
//   capacity = { src: production|staging, at, day, pilot: [names], people: { name: { n, noDate, toDeliver, flag, away?, tasks? } } }
// Everyone else keeps the sheet count, plus "(ใหม่: n)" from the same snapshot (§8.4 shadow run);
// the sheet count of the day goes back to the Worker with the next prodQueue answer (`shadow`).

const PH5_SNAP_KEY_ = 'ph5:snap';
const PH5_OLD_KEY_ = 'ph5:old';
const PH5_TTL_SEC_ = 21600;           // the cache's maximum; a snapshot older than this is not shown
const PH5_STALE_MS_ = 10 * 60000;     // older than this: the card says when it was last updated

function ph5Store_(snap) {
  if (!snap || typeof snap !== 'object' || !snap.people || typeof snap.people !== 'object' || !Array.isArray(snap.pilot)) return false;
  // Staging and production both call this board: production wins; staging fills in only when
  // production has not sent anything for 10 minutes (before the pilot it is the only sender).
  const cache = CacheService.getScriptCache();
  if (snap.src !== 'production') {
    try {
      const cur = JSON.parse(cache.get(PH5_SNAP_KEY_) || 'null');
      if (cur && cur.snap && cur.snap.src === 'production' && Date.now() - cur.got < PH5_STALE_MS_) return false;
    } catch (e) { /* replace a broken entry */ }
  }
  const text = JSON.stringify({ got: Date.now(), snap: snap });
  if (text.length > 95000) { console.error('PH-5 snapshot too large: ' + text.length); return false; }
  cache.put(PH5_SNAP_KEY_, text, PH5_TTL_SEC_);
  return true;
}

// What the board showed today from the sheets, for the Worker's shadow log.
function ph5Shadow_() {
  const hit = CacheService.getScriptCache().get(PH5_OLD_KEY_);
  try { return hit ? JSON.parse(hit) : null; } catch (e) { return null; }
}

function ph5Task_(t, todayStr) {
  const d = String(t.d || '');
  const dt = new Date(d + 'T00:00:00+07:00');
  return {
    taskId: String(t.id || ''), name: String(t.t || ''), brand: String(t.b || ''), jobNumber: String(t.j || ''), workType: '',
    rawDate: d, dateStr: isNaN(dt.getTime()) ? d : Utilities.formatDate(dt, 'Asia/Bangkok', 'd MMM'),
    status: '', exec: String(t.s || 'queued'), round: Number(t.r) || 0, at: Number(t.at) || 0, why: String(t.why || ''), today: d === todayStr
  };
}

// people: the sheet cards from getCapacityData_ (name, open, flag, todayTasks, periodTasks).
function ph5Merge_(people, todayStr) {
  const hit = CacheService.getScriptCache().get(PH5_SNAP_KEY_);
  if (!hit) return people;
  let box;
  try { box = JSON.parse(hit); } catch (e) { return people; }
  const snap = box && box.snap;
  if (!snap || !snap.people) return people;
  const byName = {};
  Object.keys(snap.people).forEach(function (n) { byName[prodNorm_(n)] = snap.people[n]; });
  const pilot = {};
  (snap.pilot || []).forEach(function (n) { pilot[prodNorm_(n)] = 1; });
  const old = {};
  const stale = Date.now() - box.got > PH5_STALE_MS_;
  const out = people.map(function (p) {
    const key = prodNorm_(p.name);
    const s = byName[key] || { n: 0, noDate: 0, toDeliver: 0, flag: 'green' };
    old[p.name] = p.open;
    if (!pilot[key]) return Object.assign({}, p, { shadow: s.n });
    const tasks = (s.tasks || []).map(function (t) { return ph5Task_(t, todayStr); });
    return Object.assign({}, p, {
      pilot: true, sheetOpen: p.open, open: s.n, flag: s.flag,
      todayTasks: tasks.filter(function (t) { return t.today; }),
      periodTasks: tasks.filter(function (t) { return !t.today; }),
      noDate: s.noDate || 0, toDeliver: s.toDeliver || 0, away: s.away || [],
      phAt: box.got, phStale: stale
    });
  });
  if (snap.day === todayStr) CacheService.getScriptCache().put(PH5_OLD_KEY_, JSON.stringify({ day: todayStr, old: old }), PH5_TTL_SEC_);
  return out;
}
