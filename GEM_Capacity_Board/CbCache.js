// ============================================================
// CbCache — short cache for the Capacity Board's main read (QW-7).
// ============================================================
// getAllData_ opens every designer's Graphic Sheet and reads every open
// production task from Notion. The board calls it on open, after every
// change and every 60 s, from every open board. Its result is now kept in
// the script cache for CB_DATA_CACHE_SEC under a version key:
//   - every change made through the board (cbDo_, ActivityLog.js) bumps the
//     version, so the next read after a change is always fresh;
//   - an edit made outside the board (straight in a Graphic Sheet or in
//     Notion) shows within CB_DATA_CACHE_SEC, as the 60 s auto-refresh did;
//   - only a fully successful read is cached; any cache error just means a
//     normal read. Permission checks stay per request (Auth.js).
// Big values are split into pieces (CacheService refuses a value > 100 KB):
//   <key> = '<count>:<putId>' (written last) · <key>#<putId>:<i> = piece i
// ============================================================

const CB_DATA_CACHE_SEC = 60;
const CB_PIECE_CHARS = 30000;   // < 100 KB even if every char is 3-byte Thai
const CB_MAX_PIECES = 40;

function cbDataVersion_() {
  try { return CacheService.getScriptCache().get('cb:ver') || '0'; } catch (e) { return '0'; }
}

function cbBumpDataVersion_() {
  try {
    CacheService.getScriptCache().put('cb:ver', String(Date.now()) + Math.random().toString(36).slice(2, 6), 21600);
  } catch (e) {
    // Cache down: reads skip it too (version stays readable or not at all).
  }
}

function cbSplitPieces_(s) {
  const out = [];
  let at = 0;
  while (at < s.length) {
    let end = Math.min(s.length, at + CB_PIECE_CHARS);
    const code = s.charCodeAt(end - 1);
    if (end < s.length && code >= 0xD800 && code <= 0xDBFF) end--; // keep surrogate pairs whole
    out.push(s.slice(at, end));
    at = end;
  }
  return out.length ? out : [''];
}

function cbBigGet_(key) {
  try {
    const c = CacheService.getScriptCache();
    const head = c.get(key);
    const m = head && /^(\d+):([A-Za-z0-9]+)$/.exec(head);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    if (!(n > 0 && n <= CB_MAX_PIECES)) return null;
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(key + '#' + m[2] + ':' + i);
    const got = c.getAll(keys);
    const parts = [];
    for (let j = 0; j < n; j++) {
      if (typeof got[keys[j]] !== 'string') return null;
      parts.push(got[keys[j]]);
    }
    return JSON.parse(parts.join(''));
  } catch (e) {
    return null;
  }
}

function cbBigPut_(key, value, ttl) {
  try {
    const pieces = cbSplitPieces_(JSON.stringify(value));
    if (pieces.length > CB_MAX_PIECES) return false;
    const id = Math.random().toString(36).slice(2, 8) || 'p';
    const obj = {};
    pieces.forEach((piece, i) => { obj[key + '#' + id + ':' + i] = piece; });
    const c = CacheService.getScriptCache();
    c.putAll(obj, ttl);
    c.put(key, pieces.length + ':' + id, ttl); // head last: a reader sees a whole set or nothing
    return true;
  } catch (e) {
    return false;
  }
}

function getAllDataCached_() {
  const key = 'cb:all:' + cbDataVersion_(); // version read BEFORE the data
  const hit = cbBigGet_(key);
  if (hit) { hit.cached = true; return hit; }
  const data = getAllData_();
  if (data && data.ok && data.capacity && data.capacity.ok && data.tasks && data.tasks.ok) {
    cbBigPut_(key, data, CB_DATA_CACHE_SEC);
  }
  return data;
}
