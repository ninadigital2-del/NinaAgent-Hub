// What a notification says (D-060 / D-061) and when it may be sent.
// Bangkok time; quiet 20:00–08:00 and Saturday–Sunday.

const TZ_MS = 7 * 3600000;
const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสฯ', 'ศุกร์', 'เสาร์'];
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export function bangkok(nowMs) {
  const d = new Date(nowMs + TZ_MS);
  return { hour: d.getUTCHours(), dow: d.getUTCDay(), date: d.toISOString().slice(0, 10) };
}

export function isQuiet(nowMs) {
  const b = bangkok(nowMs);
  return b.dow === 0 || b.dow === 6 || b.hour < 8 || b.hour >= 20;
}

// '2026-12-11' or an ISO time -> 'ศุกร์ 11 ธ.ค.'
export function thaiDay(due) {
  if (!due) return '';
  const t = /^\d{4}-\d{2}-\d{2}$/.test(due) ? Date.parse(due + 'T00:00:00Z') : Date.parse(due) + TZ_MS;
  if (isNaN(t)) return '';
  const d = new Date(t);
  return DAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
}

const clip = (s, n) => (String(s || '').length > n ? String(s).slice(0, n - 1) + '…' : String(s || ''));

export function taskLink(taskId) {
  return /^[A-Za-z0-9-]{1,40}$/.test(String(taskId || '')) ? 'task-hub.html?task=' + taskId : 'task-hub.html';
}

// Task assigned by someone else. Subject only travels in the encrypted payload.
export function assignedMessage(ev) {
  const by = clip(ev.byName, 30);
  const due = thaiDay(ev.dueDate);
  return {
    title: '🆕 งานใหม่' + (by ? 'จาก' + by : ''),
    body: clip(ev.subject || ev.taskId, 120) + (due ? ' · ส่ง' + due : ''),
    url: taskLink(ev.taskId), tag: 'task-' + (ev.taskId || 'new')
  };
}

// Retry copy: D1 keeps no subject, so a retried alert names only the Task ID.
export function assignedRetryMessage(taskId, byName) {
  return { title: '🆕 งานใหม่' + (byName ? 'จาก' + clip(byName, 30) : ''), body: (taskId || 'งานใหม่') + ' · แตะเพื่อดูงาน',
    url: taskLink(taskId), tag: 'task-' + (taskId || 'new') };
}

// Many tasks assigned at once: one push, no subjects (D-064).
export function assignedBulkMessage(n) {
  return { title: '🆕 มีงานใหม่ ' + (n || '') + ' งาน', body: 'แตะเพื่อดูรายการงานของคุณ', url: 'task-hub.html', tag: 'task-bulk' };
}

// D-112: counts first, then the names of up to 2 urgent tasks (overdue before due-today) and "+ อีก N งาน".
// Without names (old Task Hub API, or nothing urgent) it is the counts only, as before.
export function digestBody(n) {
  const parts = [];
  if (n.overdue) parts.push('เลยกำหนด ' + n.overdue);
  if (n.today) parts.push('ครบวันนี้ ' + n.today);
  if (n.tomorrow) parts.push('พรุ่งนี้ ' + n.tomorrow);
  if (n.newTasks) parts.push('งานใหม่ ' + n.newTasks);
  if (n.inbox) parts.push('Inbox รอคัด ' + n.inbox);
  const lines = [parts.join(' · ')];
  const items = Array.isArray(n.items) ? n.items.slice(0, 2) : [];
  items.forEach(it => { if (it && it.t) lines.push('• ' + (it.k === 'o' ? 'เลยกำหนด: ' : '') + clip(it.t, 40)); });
  const urgent = (n.overdue || 0) + (n.today || 0);
  if (items.length && urgent > items.length) lines.push('+ อีก ' + (urgent - items.length) + ' งาน');
  return parts.length ? lines.join('\n') : '';
}

export function digestMessage(n) {
  const body = digestBody(n);
  return body ? { title: '☀️ งานวันนี้ของคุณ', body, url: 'task-hub.html', tag: 'digest' } : null;
}

// D-114: the LINE morning reminder for CEO / PM. Sent every working day; with nothing urgent it still points at My Task.
export function lineDigestText(n, url) {
  const body = digestBody(n);
  if (!body) return 'อรุณสวัสดิ์ครับ ☀️ เช้านี้ยังไม่มีงานด่วนใน My Task\n\nเปิดดูภาพรวมงาน\n' + url;
  return 'อรุณสวัสดิ์ครับ ☀️ เช้านี้ใน My Task\n' + body + '\n\nเปิด My Task\n' + url;
}

// ---------- D-118: the LINE morning reminder as a Flex card ----------
// Colours follow the design system (docs/gem-os/16_DESIGN_SYSTEM.md). Fonts cannot be chosen in LINE, so the
// personality is in the structure: the three counts are tiles coloured by urgency, tasks carry a matching bar.
const C = { primary: '#4f46e5', primarySoft: '#eef2ff', danger: '#b91c1c', dangerSoft: '#fef2f2', warn: '#b45309', warnSoft: '#fffbeb',
  text: '#0f172a', text2: '#475569', text3: '#64748b', line: '#e2e8f0', onPrimary: '#ffffff', onPrimarySoft: '#c7d2fe' };
const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export function thaiDateLabel(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return TH_DAYS[d.getUTCDay()] + ' ' + (+m[3]) + ' ' + TH_MONTHS[+m[2] - 1];
}
const txt = (text, o) => Object.assign({ type: 'text', text: String(text) }, o);
function tile(n, label, fg, bg) {
  return { type: 'box', layout: 'vertical', flex: 1, backgroundColor: bg, cornerRadius: '12px', paddingAll: '12px', spacing: 'xs',
    contents: [txt(n, { size: 'xxl', weight: 'bold', color: fg }), txt(label, { size: 'xxs', color: C.text2, wrap: true })] };
}
export function lineDigestFlex(n, url, dateYmd) {
  const urgent = (n.overdue || 0) + (n.today || 0);
  const hasAny = !!digestBody(n);
  const headline = urgent ? 'เช้านี้มี ' + urgent + ' งานที่ต้องเคลียร์' : hasAny ? 'เช้านี้ไม่มีงานด่วน · มีเรื่องที่ต้องเตรียมรับ' : 'เช้านี้ยังไม่มีงานด่วน';
  const header = { type: 'box', layout: 'vertical', backgroundColor: C.primary, paddingAll: '20px', spacing: 'sm', contents: [
    { type: 'box', layout: 'horizontal', contents: [
      txt('MY TASK', { size: 'xxs', weight: 'bold', color: C.onPrimarySoft, flex: 1 }),
      txt(thaiDateLabel(dateYmd), { size: 'xxs', color: C.onPrimarySoft, align: 'end', flex: 2 })] },
    txt('อรุณสวัสดิ์ครับ ☀️', { size: 'xl', weight: 'bold', color: C.onPrimary, margin: 'md' }),
    txt(headline, { size: 'sm', color: '#e0e7ff', wrap: true })] };
  const body = [];
  const tiles = [];
  if (n.overdue) tiles.push(tile(n.overdue, 'เลยกำหนด', C.danger, C.dangerSoft));
  if (n.today) tiles.push(tile(n.today, 'ครบวันนี้', C.primary, C.primarySoft));
  if (n.tomorrow) tiles.push(tile(n.tomorrow, 'พรุ่งนี้', C.warn, C.warnSoft));
  if (tiles.length) body.push({ type: 'box', layout: 'horizontal', spacing: 'sm', contents: tiles });
  const items = Array.isArray(n.items) ? n.items.slice(0, 2) : [];
  items.forEach(it => {
    if (!it || !it.t) return;
    const color = it.k === 'o' ? C.danger : C.primary;
    body.push({ type: 'box', layout: 'horizontal', spacing: 'md', contents: [
      { type: 'box', layout: 'vertical', width: '4px', backgroundColor: color, cornerRadius: '2px', contents: [{ type: 'filler' }] },
      { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', contents: [].concat(
        it.k === 'o' ? [txt('เลยกำหนด', { size: 'xxs', weight: 'bold', color: C.danger })] : [],
        [txt(clip(it.t, 40), { size: 'sm', color: C.text, wrap: true, maxLines: 2 })]) }] });
  });
  if (items.length && urgent > items.length) body.push(txt('+ อีก ' + (urgent - items.length) + ' งาน', { size: 'xs', color: C.text3 }));
  const extras = [];
  if (n.newTasks) extras.push('งานใหม่ ' + n.newTasks);
  if (n.inbox) extras.push('Inbox รอคัด ' + n.inbox);
  if (extras.length) body.push(txt(extras.join(' · '), { size: 'xs', color: C.text2, wrap: true }));
  if (!body.length) body.push(txt('ไม่มีงานเลยกำหนดหรือครบวันนี้ เปิดดูภาพรวมงานของทีมได้ที่ My Task', { size: 'sm', color: C.text2, wrap: true }));
  return { type: 'bubble', size: 'mega',
    header: { type: 'box', layout: 'vertical', paddingAll: '0px', contents: [header] },
    body: { type: 'box', layout: 'vertical', spacing: 'lg', paddingAll: '20px', contents: body },
    footer: { type: 'box', layout: 'vertical', paddingAll: '16px', paddingTop: '0px', contents: [
      { type: 'button', style: 'primary', height: 'sm', color: C.primary, action: { type: 'uri', label: 'เปิด My Task', uri: url } }] } };
}
export function lineDigestMessages(n, url, dateYmd) {
  const alt = (digestBody(n) ? 'อรุณสวัสดิ์ครับ ' + digestBody(n).split('\n')[0] : 'อรุณสวัสดิ์ครับ เช้านี้ยังไม่มีงานด่วนใน My Task').slice(0, 380);
  return [{ type: 'flex', altText: alt, contents: lineDigestFlex(n, url, dateYmd) }];
}

export const TEST_MESSAGE = { title: '🔔 ทดสอบแจ้งเตือน', body: 'ถ้าเห็นข้อความนี้ แปลว่าเครื่องนี้พร้อมรับแจ้งเตือนแล้ว',
  url: 'task-hub.html', tag: 'test' };

// D-106: D1 quota warning to the COO. level 100 = write brake on.
export function usageMessage(level, pct) {
  if (level >= 100) return { title: '🛑 ระบบหยุดบันทึกชั่วคราว', body: `ใช้โควตาเขียนข้อมูลวันนี้ถึงจุดเบรกแล้ว (${pct}%) ทีมยังดูงานได้ · เปิดบันทึกอีกครั้ง 07:00 หรือเมื่อแก้สาเหตุแล้ว`, url: 'index.html', tag: 'usage' };
  if (level >= 90) return { title: '⚠️ D1 ใกล้เต็มโควตาวันนี้', body: `ใช้ไปแล้ว ${pct}% ของโควตาฟรี · ถ้าเต็ม ระบบจะหยุดถึง 07:00`, url: 'index.html', tag: 'usage' };
  return { title: 'D1 ใช้เกินครึ่งของโควตาวันนี้', body: `ใช้ไปแล้ว ${pct}% (ปกติ ~5%) · Claude จะตรวจหาสาเหตุ`, url: 'index.html', tag: 'usage' };
}
