// ============================================================
// Config — Script Properties (secrets / ids) + tunable defaults.
// Tunables can be overridden in the Ops sheet "Config" tab (key | value
// | note) without touching business logic. Values there are JSON or
// plain strings.
// ============================================================

var CONFIG_DEFAULTS = {
  TIMEZONE: 'Asia/Bangkok',
  TZ_OFFSET_MINUTES: 420,          // Asia/Bangkok is UTC+7, no DST
  ACK_THRESHOLD_BD: 1,
  STALE_THRESHOLD_BD: 3,
  INBOX_THRESHOLD_BD: 1,
  PROGRESS_NOTE_MIN_CHARS: 5,
  HOLIDAYS: [],                    // ['2026-12-31', ...] (Bangkok dates)
  SESSION_ABS_HOURS: 12,
  SESSION_IDLE_HOURS: 4,
  PRINCIPAL_CACHE_SEC: 300,
  ROWS_CACHE_SEC: 60,
  MAX_PAYLOAD_BYTES: 32768,
  LOGIN_FAIL_LIMIT: 30,            // per 5 minutes, system-wide
  AGENT_FAIL_LIMIT: 10,            // per 5 minutes, system-wide
  LOCK_WAIT_MS: 20000,
  REQUEST_RETENTION_DAYS: 30,
  LOG_RETENTION_DAYS: 180,
  ARCHIVE_DELETE_MONTHS: 24,
  BUSY_DAY_THRESHOLD: 3,           // tasks on one day for one person = busy (orange)
  STALE_BRAND_DAYS: 14,            // brand at medium risk when a task is open longer
  OVERDUE_ATTENTION_BD: 2,         // overdue + no progress this long = no attention
  INSIGHTS_CACHE_SEC: 120,
  // D-032 / D-069: permissions follow the ACCESS LEVEL (Executive · Manager ·
  // Member), not the Job Role. A level comes from the member's Notion
  // `Access Level` when set, else from ACCESS_LEVEL_FROM_ROLE below.
  // (Role names are still honoured in a list so an old role-keyed override
  // in the Ops Config tab keeps working.)
  PERMISSIONS: {
    'task.read.all': ['Executive', 'Manager'],
    'inbox.triage': ['Executive', 'Manager'],
    'summary.team': ['Executive', 'Manager'],
    'task.write.all': ['Executive'],
    'task.assign.any': ['Executive']
  },
  ACCESS_LEVEL_FROM_ROLE: { CEO: 'Executive', COO: 'Executive', PM: 'Manager', 'Art Director': 'Manager' }
};

var REQUIRED_PROPS = [
  'NOTION_API_KEY', 'NOTION_BOT_ID', 'TASK_HUB_DB_ID', 'TEAM_MEMBER_DB_ID',
  'GOOGLE_CLIENT_ID', 'OPS_SHEET_ID', 'ADMIN_ALERT_EMAIL'
];

var Config = (function () {
  var memo = null;

  function prop(name) {
    return PropertiesService.getScriptProperties().getProperty(name) || '';
  }

  function parse(v) {
    if (v === '' || v === null || v === undefined) return v;
    try { return JSON.parse(v); } catch (e) { return v; }
  }

  // Tunables: defaults < Ops sheet Config tab. Read once per execution.
  function load() {
    if (memo) return memo;
    var cfg = JSON.parse(JSON.stringify(CONFIG_DEFAULTS));
    try {
      var rows = OpsStore.readAll('Config');
      rows.forEach(function (r) {
        if (r.key && Object.prototype.hasOwnProperty.call(CONFIG_DEFAULTS, r.key)) cfg[r.key] = parse(r.value);
      });
    } catch (e) {
      // Config tab unavailable: run on defaults, never fail a request for it.
    }
    memo = cfg;
    return cfg;
  }

  function list(name) {
    var v = parse(prop(name));
    if (Array.isArray(v)) return v;
    if (!v) return [];
    return String(v).split(',').map(function (s) { return s.trim(); }).filter(String);
  }

  function missingProps() {
    return REQUIRED_PROPS.filter(function (k) { return !prop(k); });
  }

  return {
    load: load,
    prop: prop,
    list: list,
    missingProps: missingProps,
    _reset: function () { memo = null; }
  };
})();
