// ============================================================
// Access — which member may open which NinaAgent Hub tool.
//
//   TOOLS (below) is the ONE list of tools. A new tool = one line here
//   (id, name, guard). Until someone ticks it for a role, a tool missing
//   from defaults is visible to system admins only.
//
//   Effective access for a member, per tool:
//     system admin                         -> always yes
//     else a per-member row (AccessMembers) -> that value
//     else yes if ANY of the member's roles allows it:
//          a per-role row (AccessRoles)    -> that value
//          else the tool's built-in default (all roles, or listed roles)
//
//   guard 'server' = the tool checks `me.tools` on its server (real block);
//   guard 'menu'   = the tool has no login yet, the Hub only hides the menu.
//
// Tables live in the private Ops sheet; admins edit them on user-admin.html.
// Results are cached per member; any admin change bumps a version so the
// cache is dropped at once.
// ============================================================

var TOOLS = [
  { id: 'taskhub', name: 'Task Hub', guard: 'server', defaultRoles: 'ALL' },
  { id: 'capacity', name: 'Capacity Board', guard: 'server', defaultRoles: 'ALL' },
  // PH-9: no default roles — only system admins until someone ticks it on user-admin.html (pilot switch).
  { id: 'production', name: 'Production Hub', guard: 'server', defaultRoles: [] },
  { id: 'statusboard', name: 'PM Status Board', guard: 'server', defaultRoles: 'ALL' },
  { id: 'meeting', name: 'Meeting Agent', guard: 'server', defaultRoles: ['PM', 'COO', 'CEO'] },
  { id: 'planner', name: 'Content Planner', guard: 'server', defaultRoles: 'ALL' },
  { id: 'queue', name: 'GEM คิวงาน', guard: 'menu', defaultRoles: 'ALL' },
  { id: 'performance', name: 'Content Performance', guard: 'menu', defaultRoles: 'ALL' }
];

// A member with no Role in Notion is treated as this role.
var NO_ROLE = '(ไม่มี Role)';

var Access = (function () {
  var VERSION_KEY = 'access:version';
  var CACHE_SEC = 300;

  function toolIds() { return TOOLS.map(function (t) { return t.id; }); }
  function tool(id) { return TOOLS.filter(function (t) { return t.id === id; })[0] || null; }

  function truthy(v) { return v === true || String(v).toUpperCase() === 'TRUE' || v === 1 || v === '1'; }

  function version() { return CacheService.getScriptCache().get(VERSION_KEY) || '0'; }
  function bump() { CacheService.getScriptCache().put(VERSION_KEY, Date.now() + '-' + Math.random().toString(36).slice(2, 8), 21600); }

  function roleRows() {
    var map = {};
    OpsStore.readAll('AccessRoles').forEach(function (r) {
      if (r.role && tool(String(r.toolId))) map[String(r.role) + '|' + r.toolId] = { allowed: truthy(r.allowed), _row: r._row };
    });
    return map;
  }

  function memberRows() {
    var map = {};
    OpsStore.readAll('AccessMembers').forEach(function (r) {
      if (r.memberId && tool(String(r.toolId))) map[String(r.memberId) + '|' + r.toolId] = { allowed: truthy(r.allowed), _row: r._row };
    });
    return map;
  }

  function roleDefault(t, role) {
    return t.defaultRoles === 'ALL' || (Array.isArray(t.defaultRoles) && t.defaultRoles.indexOf(role) !== -1);
  }

  // { allowed, source: 'sheet'|'default' } for one role.
  function forRole(roles, role, t) {
    var r = roles[role + '|' + t.id];
    return r ? { allowed: r.allowed, source: 'sheet' } : { allowed: roleDefault(t, role), source: 'default' };
  }

  function rolesOf(m) { return m.roles && m.roles.length ? m.roles : [NO_ROLE]; }

  // { toolId: { allowed, override } } for one member.
  function cellsFor(m, isAdmin, roles, members) {
    var out = {};
    TOOLS.forEach(function (t) {
      if (isAdmin) { out[t.id] = { allowed: true, override: false, admin: true }; return; }
      var o = members[m.id + '|' + t.id];
      var byRole = rolesOf(m).some(function (role) { return forRole(roles, role, t).allowed; });
      out[t.id] = o ? { allowed: o.allowed, override: true, byRole: byRole } : { allowed: byRole, override: false };
    });
    return out;
  }

  // Tool ids this member may open. Cached; never throws (falls back to
  // built-in defaults if the Ops sheet cannot be read).
  function toolsFor(m, isAdmin) {
    if (isAdmin) return toolIds();
    var cache = CacheService.getScriptCache();
    var key = 'access:' + version() + ':' + m.id + ':' + rolesOf(m).join(',');
    var hit = cache.get(key);
    if (hit) return JSON.parse(hit);
    var roles = {}, members = {};
    try { roles = roleRows(); members = memberRows(); } catch (e) { Logs.error('Access', 'read', e); }
    var cells = cellsFor(m, false, roles, members);
    var ids = toolIds().filter(function (id) { return cells[id].allowed; });
    cache.put(key, JSON.stringify(ids), CACHE_SEC);
    return ids;
  }

  function can(p, toolId) { return !!p && (p.isAdmin || (p.tools || []).indexOf(toolId) !== -1); }

  // ---------- admin ----------

  function matrix(allMembers) {
    var roles = roleRows();
    var members = memberRows();
    var roleNames = {};
    allMembers.forEach(function (m) { rolesOf(m).forEach(function (r) { roleNames[r] = true; }); });
    ['PM', 'COO', 'CEO'].forEach(function (r) { roleNames[r] = true; });
    var roleList = Object.keys(roleNames).sort(function (a, b) {
      if (a === NO_ROLE) return 1; if (b === NO_ROLE) return -1; return a.localeCompare(b);
    });
    return {
      tools: TOOLS.map(function (t) { return { id: t.id, name: t.name, guard: t.guard }; }),
      roles: roleList.map(function (role) {
        var cells = {};
        TOOLS.forEach(function (t) { cells[t.id] = forRole(roles, role, t); });
        return { role: role, cells: cells };
      }),
      members: allMembers.filter(function (m) { return m.active; }).map(function (m) {
        var admin = Principal.isAdmin(m.id);
        return { id: m.id, nickname: m.nickname, roles: m.roles, isAdmin: admin, cells: cellsFor(m, admin, roles, members) };
      })
    };
  }

  function upsert(tab, keyFields, obj) {
    var rows = OpsStore.readAll(tab).filter(function (r) {
      return keyFields.every(function (k) { return String(r[k]) === String(obj[k]); });
    });
    if (rows.length) {
      OpsStore.update(tab, rows[0]._row, obj);
      rows.slice(1).sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { OpsStore.removeRow(tab, r._row); });
    } else {
      OpsStore.append(tab, obj);
    }
  }

  function removeWhere(tab, keyFields, obj) {
    OpsStore.readAll(tab).filter(function (r) {
      return keyFields.every(function (k) { return String(r[k]) === String(obj[k]); });
    }).sort(function (a, b) { return b._row - a._row; }).forEach(function (r) { OpsStore.removeRow(tab, r._row); });
  }

  function setRole(actorId, role, toolId, allowed) {
    if (!tool(toolId)) throw apiError('VALIDATION', 'ไม่รู้จักเครื่องมือนี้');
    role = String(role || '').trim();
    if (!role || role.length > 80) throw apiError('VALIDATION', 'ไม่ระบุ Role');
    if (typeof allowed !== 'boolean') throw apiError('VALIDATION', 'allowed ต้องเป็น true/false');
    upsert('AccessRoles', ['role', 'toolId'], { role: role, toolId: toolId, allowed: allowed, updatedBy: actorId, updatedAt: new Date().toISOString() });
    bump();
    Logs.activity('', '', actorId, 'admin.accessRole', ['allowed'], null, { role: role, tool: toolId, allowed: allowed });
    return { role: role, toolId: toolId, allowed: allowed };
  }

  // allowed: true/false = per-member override; null = back to role default.
  function setMember(actorId, memberId, toolId, allowed) {
    if (!tool(toolId)) throw apiError('VALIDATION', 'ไม่รู้จักเครื่องมือนี้');
    if (!/^[0-9a-f-]{32,36}$/i.test(String(memberId || ''))) throw apiError('VALIDATION', 'กรุณาเลือกสมาชิก');
    if (allowed !== null && typeof allowed !== 'boolean') throw apiError('VALIDATION', 'allowed ต้องเป็น true/false/null');
    if (Principal.isAdmin(memberId)) throw apiError('VALIDATION', 'ผู้ดูแลระบบเห็นทุกหน้าเสมอ');
    if (!Principal.getMember(memberId)) throw apiError('VALIDATION', 'ไม่พบสมาชิกนี้ใน GEM Team Member');
    if (allowed === null) removeWhere('AccessMembers', ['memberId', 'toolId'], { memberId: memberId, toolId: toolId });
    else upsert('AccessMembers', ['memberId', 'toolId'], { memberId: memberId, toolId: toolId, allowed: allowed, updatedBy: actorId, updatedAt: new Date().toISOString() });
    bump();
    Logs.activity('', memberId, actorId, 'admin.accessMember', ['allowed'], null, { tool: toolId, allowed: allowed === null ? 'role default' : allowed });
    return { memberId: memberId, toolId: toolId, allowed: allowed };
  }

  return { toolsFor: toolsFor, can: can, matrix: matrix, setRole: setRole, setMember: setMember, toolIds: toolIds, bump: bump };
})();
