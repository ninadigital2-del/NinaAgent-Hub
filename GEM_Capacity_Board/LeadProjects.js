// ============================================================
// Lead Projects (D-076) — งานที่ยังอยู่ระหว่าง Pitching
// ============================================================
// ใช้ property "Lead Status" เดิมของฐาน Projects (ไม่แก้ schema)
//   Lead - Initial Brief → Lead - Planning → Lead - Awaiting Presentaion
//   → Lead - Presented → Lead - Pending Decision → Won / Lost
// (สะกด "Presentaion" ตรงกับ option จริงใน Notion — อย่าแก้)
//
// หน้า PM Task Status Board แท็บ "Lead Projects": ดู/เปลี่ยนสถานะ Lead
// และเมื่อ Won กด "สร้าง Project ปกติ" ได้ทันทีโดยไม่บังคับ QT (D-045)
// Lead เดิมคงอยู่ ไม่ถูกลบ/ไม่ถูกแก้ชื่อ
//
// ฟังก์ชันที่ไม่ลงท้าย _ เรียกจากภายนอกได้ — endpoint สาธารณะอยู่ใน Auth.js
// (ตรวจ session + สิทธิ์ก่อนเสมอ) ที่นี่เป็น implementation ภายในเท่านั้น
// ============================================================

const LEAD_PROJECTS_DB_ID = '2e69dccd181d81fabee1e65a00e86e72';
const LEAD_OPEN_STATUSES = ['Lead - Initial Brief', 'Lead - Planning', 'Lead - Awaiting Presentaion',
  'Lead - Presented', 'Lead - Pending Decision'];
const LEAD_ALL_STATUSES = LEAD_OPEN_STATUSES.concat(['Won', 'Lost']);
const LEAD_WON_WINDOW_DAYS = 30;

function leadTitle_(page) {
  const t = page && page.properties && page.properties['Project Name'];
  return (t && t.title && t.title.map(function (x) { return x.plain_text; }).join('')) || '';
}

function leadStatusOf_(page) {
  const s = page && page.properties && page.properties['Lead Status'];
  return (s && s.status && s.status.name) || '';
}

function leadNotionKey_() {
  return PropertiesService.getScriptProperties().getProperty('NOTION_API_KEY');
}

// Projects ปกติ (ไม่ใช่ Lead) ที่ชื่อตรงกับ Lead นี้ — ใช้เช็กว่าสร้างไปแล้วหรือยัง
function leadFindNormalProject_(name, excludeId, key) {
  if (!name) return null;
  const res = notionFetch_('databases/' + LEAD_PROJECTS_DB_ID + '/query', 'POST', {
    page_size: 10,
    filter: { and: [
      { property: 'Project Name', title: { equals: name } },
      { or: [
        { property: 'Lead Status', status: { is_empty: true } },
        { property: 'Lead Status', status: { equals: '-' } }
      ] }
    ] }
  }, key);
  if (!res || !res.results) return null;
  for (let i = 0; i < res.results.length; i++) {
    if (res.results[i].id !== excludeId) return res.results[i];
  }
  return null;
}

function leadBrandNames_() {
  const map = {};
  try {
    const b = getNotionBrands_();
    if (b && b.ok) b.brands.forEach(function (x) { map[x.id] = x.name; });
  } catch (e) { /* ไม่มีชื่อแบรนด์ก็ยังแสดงรายการได้ */ }
  return map;
}

// รายการ Lead ที่ยังเปิดอยู่ + Won ล่าสุด (30 วัน) — Lost ไม่แสดง
function getLeadProjects_() {
  const key = leadNotionKey_();
  const since = new Date(Date.now() - LEAD_WON_WINDOW_DAYS * 86400000).toISOString();
  const filter = { or: LEAD_OPEN_STATUSES.map(function (s) {
    return { property: 'Lead Status', status: { equals: s } };
  }).concat([{ and: [
    { property: 'Lead Status', status: { equals: 'Won' } },
    { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } }
  ] }]) };

  let results = [];
  let cursor = null;
  do {
    const payload = { page_size: 100, filter: filter };
    if (cursor) payload.start_cursor = cursor;
    const res = notionFetch_('databases/' + LEAD_PROJECTS_DB_ID + '/query', 'POST', payload, key);
    if (!res || !res.results) return { ok: false, error: (res && res.message) || 'ดึง Lead Projects จาก Notion ไม่สำเร็จ' };
    results = results.concat(res.results);
    cursor = res.has_more ? res.next_cursor : null;
  } while (cursor);

  const brands = leadBrandNames_();
  const leads = results.map(function (p) {
    const brandId = (((p.properties['Brand'] || {}).relation || [])[0] || {}).id || '';
    const owners = ((p.properties['Owner'] || {}).multi_select || []).map(function (o) { return o.name; });
    const name = leadTitle_(p);
    const lead = { id: p.id, name: name, brand: brands[brandId] || '', owner: owners.join(', '),
      leadStatus: leadStatusOf_(p), edited: p.last_edited_time || '' };
    if (lead.leadStatus === 'Won') {
      // Won แล้ว: มี Project ปกติหรือยัง / ผูก QT (Scope Item) แล้วหรือยัง
      const normal = leadFindNormalProject_(name, p.id, key);
      lead.hasProject = !!normal;
      lead.needsQuote = !!normal && !(((normal.properties['Scope Item'] || {}).relation || []).length);
    }
    return lead;
  });
  const rank = function (s) { return LEAD_ALL_STATUSES.indexOf(s); };
  leads.sort(function (a, b) { return rank(a.leadStatus) - rank(b.leadStatus) || a.name.localeCompare(b.name); });
  return { ok: true, leads: leads, statuses: LEAD_ALL_STATUSES };
}

// เปลี่ยน Lead Status ของ Lead (เฉพาะค่าที่อนุญาต; ไม่แตะ field อื่น)
function handleUpdateLeadStatus_(body) {
  const b = body || {};
  if (!/^[0-9a-f-]{32,36}$/i.test(String(b.pageId || ''))) return { ok: false, error: 'ไม่พบ Lead ที่จะเปลี่ยน' };
  if (LEAD_ALL_STATUSES.indexOf(b.status) === -1) return { ok: false, error: 'สถานะนี้ไม่อยู่ในรายการ Lead' };
  const key = leadNotionKey_();
  const page = notionFetch_('pages/' + b.pageId, 'GET', null, key);
  if (!page || page.object === 'error') return { ok: false, error: (page && page.message) || 'อ่าน Lead จาก Notion ไม่สำเร็จ' };
  // กันเปลี่ยน Project ปกติโดยบังเอิญ: ต้องเป็น Lead อยู่แล้วเท่านั้น
  const cur = leadStatusOf_(page);
  if (LEAD_ALL_STATUSES.indexOf(cur) === -1) return { ok: false, error: 'รายการนี้ไม่ใช่ Lead Project' };
  const res = notionFetch_('pages/' + b.pageId, 'PATCH', { properties: { 'Lead Status': { status: { name: b.status } } } }, key);
  if (!res || res.object === 'error') return { ok: false, error: (res && res.message) || 'Notion API error' };
  return { ok: true, leadStatus: b.status };
}

// Won → ตั้งสถานะ Won + สร้าง Project ปกติ (ใหม่) ทันที ไม่บังคับ QT
// ทำซ้ำได้ปลอดภัย: ถ้ามี Project ปกติชื่อเดียวกันอยู่แล้ว จะไม่สร้างซ้ำ
function handleCreateProjectFromLead_(body) {
  const b = body || {};
  if (!/^[0-9a-f-]{32,36}$/i.test(String(b.pageId || ''))) return { ok: false, error: 'ไม่พบ Lead ที่จะสร้าง Project' };
  const key = leadNotionKey_();
  const page = notionFetch_('pages/' + b.pageId, 'GET', null, key);
  if (!page || page.object === 'error') return { ok: false, error: (page && page.message) || 'อ่าน Lead จาก Notion ไม่สำเร็จ' };
  const cur = leadStatusOf_(page);
  if (LEAD_ALL_STATUSES.indexOf(cur) === -1) return { ok: false, error: 'รายการนี้ไม่ใช่ Lead Project' };
  if (cur === 'Lost') return { ok: false, error: 'Lead นี้เป็น Lost — เปลี่ยนเป็น Won ก่อนจึงจะสร้าง Project ได้' };

  const name = leadTitle_(page);
  if (!name) return { ok: false, error: 'Lead นี้ไม่มีชื่อ' };

  const existing = leadFindNormalProject_(name, page.id, key);
  if (existing) {
    // มีแล้ว: แค่ให้แน่ใจว่า Lead เป็น Won
    if (cur !== 'Won') handleUpdateLeadStatus_({ pageId: page.id, status: 'Won' });
    return { ok: true, created: false, projectId: existing.id, message: 'มี Project ปกติชื่อนี้อยู่แล้ว ไม่สร้างซ้ำ' };
  }

  const brandId = (((page.properties['Brand'] || {}).relation || [])[0] || {}).id || '';
  const brandName = leadBrandNames_()[brandId] || '';
  const owners = ((page.properties['Owner'] || {}).multi_select || []);
  const ownerName = owners.length ? owners[0].name : '';
  const serviceTypeId = (((page.properties['Service Type'] || {}).relation || [])[0] || {}).id || '';
  const contactIds = ((page.properties['Contacts'] || {}).relation || []).map(function (r) { return r.id; });

  const created = createNotionProject_(name, brandName, ownerName, [], serviceTypeId || null, contactIds, key);
  if (!created.ok) return { ok: false, error: 'สร้าง Project ไม่สำเร็จ: ' + created.error };

  const out = { ok: true, created: true, projectId: created.id };
  if (cur !== 'Won') {
    const r = handleUpdateLeadStatus_({ pageId: page.id, status: 'Won' });
    if (!r.ok) out.warning = 'สร้าง Project แล้ว แต่ตั้งสถานะ Lead เป็น Won ไม่สำเร็จ: ' + r.error;
  }
  if (owners.length > 1 || (brandId && !brandName)) {
    out.warning = (out.warning ? out.warning + ' · ' : '') + 'ตรวจ Owner/Brand ของ Project ใหม่ใน Notion อีกครั้ง (ใส่ได้เพียงบางส่วน)';
  }
  return out;
}
