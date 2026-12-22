// ============================================================
// BrandCreate — add a new Brand (+ Company + Contacts) from the Task Hub
// "ให้ AI อ่าน" review page (D-079). No Notion schema change: only writes
// pages into the existing Brand / Companies / Contacts databases.
// Every function here ends with "_" (private). The public entry points are
// cbBrandLookups / cbCreateBrand in Auth.js. Same logic as the Meeting Agent's
// BrandCreate.js (separate Apps Script project) — keep the two in step.
// ============================================================

function cbNotionKey_() {
  const k = PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
  if (!k || !k.trim()) throw new Error('ยังไม่ได้ตั้งค่า NOTION_API_KEY ใน Script Properties');
  return k.trim();
}

const BC_BRAND_DB_ID_ = '2eb9dccd181d808fb888cdf883503df6';
const BC_COMPANIES_DB_ID_ = '2e69dccd181d813d9513f95aefbe5e04';
const BC_CONTACTS_DB_ID_ = '2e69dccd181d810bb092e486e4d9c7db';
const BC_METHODS_ = ['Line', 'Email', 'Call'];

function bcNorm_(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }
function bcStr_(s, max) { return String(s == null ? '' : s).trim().slice(0, max || 200); }

/** Reads every page of a Notion database (max 5 pages of 100). */
function bcQueryAll_(dbId, key, body) {
  const out = [];
  let cursor = null;
  for (let i = 0; i < 5; i++) {
    const payload = Object.assign({ page_size: 100 }, body || {});
    if (cursor) payload.start_cursor = cursor;
    const res = notionFetch_('databases/' + dbId + '/query', 'POST', payload, key);
    if (!res || !res.results) throw new Error((res && res.message) || 'อ่านข้อมูลจาก Notion ไม่สำเร็จ');
    res.results.forEach(function(p) { out.push(p); });
    if (!res.has_more) break;
    cursor = res.next_cursor;
  }
  return out;
}

function bcTitle_(p, prop) {
  const t = p.properties && p.properties[prop] && p.properties[prop].title;
  return (t || []).map(function(x) { return x.plain_text || ''; }).join('');
}
function bcText_(p, prop) {
  const t = p.properties && p.properties[prop] && p.properties[prop].rich_text;
  return (t || []).map(function(x) { return x.plain_text || ''; }).join('');
}

/** Companies and Contacts the PM can pick from in steps 2 and 3. */
function cbBrandLookups_() {
  try {
    const key = cbNotionKey_();
    const companies = bcQueryAll_(BC_COMPANIES_DB_ID_, key, { sorts: [{ property: 'Name', direction: 'ascending' }] })
      .map(function(p) { return { id: p.id, name: bcTitle_(p, 'Name') }; }).filter(function(c) { return c.name; });
    const contacts = bcQueryAll_(BC_CONTACTS_DB_ID_, key, { sorts: [{ property: 'Contact Name', direction: 'ascending' }] })
      .map(function(p) {
        return { id: p.id, name: bcTitle_(p, 'Contact Name'), email: (p.properties['Email'] && p.properties['Email'].email) || '',
          companyIds: ((p.properties['Companies'] && p.properties['Companies'].relation) || []).map(function(r) { return r.id; }) };
      }).filter(function(c) { return c.name; });
    return { ok: true, companies: companies, contacts: contacts };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
}

/** Returns an error text or '' — the same rules the page applies. */
function bcValidate_(input) {
  const b = input.brand || {};
  if (!input.brandId) {
    if (!bcStr_(b.name)) return 'กรอกชื่อแบรนด์';
    if (!/^[A-Z0-9]{2,5}$/.test(bcStr_(b.code))) return 'Client Code ต้องเป็น A-Z หรือ 0-9 ยาว 2–5 ตัว';
  }
  const c = input.company;
  if (c && !c.id && !bcStr_(c.name)) return 'กรอกชื่อบริษัท หรือข้ามขั้นบริษัท';
  const cts = input.contacts || [];
  if (cts.length > 10) return 'เพิ่มผู้ติดต่อได้ครั้งละไม่เกิน 10 คน';
  for (let i = 0; i < cts.length; i++) {
    const x = cts[i];
    if (!x.id && !bcStr_(x.name)) return 'ผู้ติดต่อคนที่ ' + (i + 1) + ' ยังไม่มีชื่อ';
    if (!x.id && BC_METHODS_.indexOf(x.method || 'Line') === -1) return 'ช่องทางติดต่อหลักไม่ถูกต้อง';
  }
  return '';
}

function bcContactProps_(x, brandId, companyId) {
  const method = BC_METHODS_.indexOf(x.method) !== -1 ? x.method : 'Line';
  const value = bcStr_(x.value, 120);
  const props = {
    'Contact Name': { title: [{ text: { content: bcStr_(x.name, 120) } }] },
    'Preferred Contact Method': { select: { name: method } },
    'Is Active': { checkbox: true },
    'Brand': { relation: [{ id: brandId }] },
  };
  // Notion has Phone + Email only (no LINE field): Line and Call go to Phone.
  if (value) { if (method === 'Email') props['Email'] = { email: value }; else props['Phone'] = { phone_number: value }; }
  if (companyId) props['Companies'] = { relation: [{ id: companyId }] };
  return props;
}

/**
 * Asks the Content Planner to pull the Brand list now (otherwise it waits for
 * its 07:00 sync). Needs Script Properties CONTENT_PLANNER_API_URL and
 * CONTENT_PLANNER_SERVICE_KEY (the same pair the Capacity Board uses).
 * Never fails the brand: returns 'ok' | 'not_configured' | 'failed'.
 */
function bcSyncPlanner_() {
  try {
    const props = PropertiesService.getScriptProperties();
    const url = props.getProperty('CONTENT_PLANNER_API_URL'), key = props.getProperty('CONTENT_PLANNER_SERVICE_KEY');
    if (!url || !key) return 'not_configured';
    const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain;charset=utf-8', muteHttpExceptions: true, followRedirects: true,
      payload: JSON.stringify({ action: 'syncBrands', serviceKey: key }) });
    const out = JSON.parse(res.getContentText());
    return out && out.success ? 'ok' : 'failed';
  } catch (e) { return 'failed'; }
}

/**
 * Creates what is missing and reports each part, so a half-done run can be
 * retried for the failed part only: input.brandId / input.company.id /
 * input.contacts[i].id carry what already exists.
 */
function cbCreateBrand_(input) {
  input = input || {};
  const bad = bcValidate_(input);
  if (bad) return { ok: false, error: bad };
  const key = cbNotionKey_();
  const result = { ok: true, brand: null, company: null, contacts: [], errors: [] };
  const b = input.brand || {};
  let brandId = input.brandId || '';
  let name = bcStr_(b.name), code = bcStr_(b.code);

  if (!brandId) {
    let all;
    try { all = bcQueryAll_(BC_BRAND_DB_ID_, key, {}); } catch (e) { return { ok: false, error: 'ตรวจชื่อแบรนด์ซ้ำไม่สำเร็จ: ' + e.message }; }
    const dupName = all.filter(function(p) { return bcNorm_(bcTitle_(p, 'Name')) === bcNorm_(name); })[0];
    if (dupName) return { ok: false, error: 'มีแบรนด์ชื่อนี้อยู่แล้ว (' + bcTitle_(dupName, 'Name') + ') — เลือกจากรายการแทน', duplicate: 'name' };
    const dupCode = all.filter(function(p) { return bcNorm_(bcText_(p, 'Client Code')) === bcNorm_(code); })[0];
    if (dupCode) return { ok: false, error: 'Client Code นี้ถูกใช้แล้วโดย ' + bcTitle_(dupCode, 'Name'), duplicate: 'code' };
    const created = notionFetch_('pages', 'POST', {
      parent: { database_id: BC_BRAND_DB_ID_ },
      properties: {
        'Name': { title: [{ text: { content: name } }] },
        'Client Code': { rich_text: [{ text: { content: code } }] },
        'Active = Yes': { checkbox: true },
        'Profile Status': { select: { name: 'Draft' } },
      },
    }, key);
    if (!created || created.object === 'error') return { ok: false, error: 'สร้างแบรนด์ใน Notion ไม่สำเร็จ: ' + ((created && created.message) || 'ไม่ทราบสาเหตุ') };
    brandId = created.id;
  }
  result.brand = { id: brandId, name: name, code: code };

  // Company (optional)
  let companyId = '';
  const c = input.company;
  if (c) {
    if (c.id) { companyId = c.id; result.company = { ok: true, id: c.id, name: bcStr_(c.name) }; }
    else {
      const props = { 'Name': { title: [{ text: { content: bcStr_(c.name, 200) } }] }, 'Brand': { relation: [{ id: brandId }] } };
      if (bcStr_(c.taxId, 40)) props['Tax ID'] = { rich_text: [{ text: { content: bcStr_(c.taxId, 40) } }] };
      const res = notionFetch_('pages', 'POST', { parent: { database_id: BC_COMPANIES_DB_ID_ }, properties: props }, key);
      if (res && res.object !== 'error' && res.id) { companyId = res.id; result.company = { ok: true, id: res.id, name: bcStr_(c.name) }; }
      else { result.company = { ok: false, error: (res && res.message) || 'สร้างบริษัทไม่สำเร็จ' }; result.errors.push('บริษัท'); }
    }
  }

  // Contacts (optional, several)
  const contactIds = [];
  (input.contacts || []).forEach(function(x, i) {
    if (x.id) { contactIds.push(x.id); result.contacts.push({ ok: true, id: x.id, name: bcStr_(x.name), index: i }); return; }
    const res = notionFetch_('pages', 'POST', { parent: { database_id: BC_CONTACTS_DB_ID_ }, properties: bcContactProps_(x, brandId, companyId) }, key);
    if (res && res.object !== 'error' && res.id) { contactIds.push(res.id); result.contacts.push({ ok: true, id: res.id, name: bcStr_(x.name), index: i }); }
    else { result.contacts.push({ ok: false, name: bcStr_(x.name), index: i, error: (res && res.message) || 'สร้างผู้ติดต่อไม่สำเร็จ' }); result.errors.push('ผู้ติดต่อ ' + (bcStr_(x.name) || (i + 1))); }
  });

  // Link everything on the Brand side and set the profile status
  const failedAny = result.errors.length > 0;
  const complete = !!companyId && contactIds.length > 0 && !failedAny;
  const patch = { 'Profile Status': { select: { name: complete ? 'Complete' : 'Draft' } } };
  if (companyId) patch['Companies'] = { relation: [{ id: companyId }] };
  if (contactIds.length) patch['Contacts'] = { relation: contactIds.map(function(id) { return { id: id }; }) };
  const pr = notionFetch_('pages/' + brandId, 'PATCH', { properties: patch }, key);
  if (!pr || pr.object === 'error') result.errors.push('การผูกข้อมูลกับแบรนด์');
  result.profileStatus = complete && !(pr && pr.object === 'error') ? 'Complete' : 'Draft';
  result.ok = result.errors.length === 0;
  result.plannerSync = bcSyncPlanner_();
  return result;
}
