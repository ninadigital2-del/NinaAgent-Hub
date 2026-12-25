'use strict';
// Run: node GEM_Task_Hub_API/test/auth.test.js
const assert = require('assert');
const { test, done } = require('./harness');
const { IDS, signJwt, otherKey, setup } = require('./fixtures');

const CLIENT = 'client-123.apps.googleusercontent.com';

function claims(env, over) {
  const now = Math.floor(env.clock.now / 1000);
  return Object.assign({ iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub: 'g-sub-coo',
    email: 'coo-login@gmail.com', email_verified: true, iat: now - 10, exp: now + 3500 }, over);
}

function loginWith(env, over, opts) {
  const start = env.call('loginStart', {});
  const nonce = start.data.nonce;
  const token = signJwt(claims(env, Object.assign({ nonce }, over)), opts);
  return env.call('login', { idToken: token });
}

(async () => {
  console.log('Auth — Google ID token verification');
  await test('valid token logs in, binds sub, returns session + me', () => {
    const env = setup();
    const r = loginWith(env);
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.ok(r.data.session && r.data.session.length >= 32);
    assert.strictEqual(r.data.me.memberId, IDS.coo);
    assert.strictEqual(env.tabs.Identity.length, 2);
    assert.strictEqual(env.notion.pages[IDS.coo].properties['Email'].email, 'coo@gmail.com', 'Team Member email untouched');
    assert.strictEqual(env.tabs.Identity[1][0], 'g-sub-coo');
  });
  const bad = [
    ['wrong signing key', {}, { key: otherKey }],
    ['alg none', {}, { header: { alg: 'none' } }],
    ['unknown kid', {}, { header: { kid: 'nope' } }],
    ['wrong audience', { aud: 'other.apps.googleusercontent.com' }],
    ['wrong azp', { azp: 'other' }],
    ['wrong issuer', { iss: 'https://evil.example.com' }],
    ['expired', { exp: Math.floor(Date.parse('2026-12-02T01:00:00Z') / 1000), iat: Math.floor(Date.parse('2026-12-02T00:00:00Z') / 1000) }],
    ['email not verified', { email_verified: false }],
    ['issued in the future', { iat: Math.floor(Date.parse('2026-12-02T04:00:00Z') / 1000) }],
  ];
  for (const [name, over, opts] of bad) {
    await test('rejects: ' + name, () => {
      const env = setup();
      const r = loginWith(env, over, opts);
      assert.strictEqual(r.ok, false);
      assert.strictEqual(r.error.code, 'UNAUTHENTICATED');
      assert.strictEqual(env.tabs.Identity.length, 1, 'must not bind on failure');
    });
  }
  await test('rejects tampered payload (signature over different claims)', () => {
    const env = setup();
    const start = env.call('loginStart', {});
    const good = signJwt(claims(env, { nonce: start.data.nonce }));
    const parts = good.split('.');
    parts[1] = Buffer.from(JSON.stringify(claims(env, { nonce: start.data.nonce, email: 'ceo@gmail.com' }))).toString('base64url');
    const r = env.call('login', { idToken: parts.join('.') });
    assert.strictEqual(r.error.code, 'UNAUTHENTICATED');
  });
  await test('nonce is single-use and must be one we issued', () => {
    const env = setup();
    const start = env.call('loginStart', {});
    const tok = signJwt(claims(env, { nonce: start.data.nonce }));
    assert.strictEqual(env.call('login', { idToken: tok }).ok, true);
    assert.strictEqual(env.call('login', { idToken: tok }).error.code, 'UNAUTHENTICATED');
    const forged = signJwt(claims(env, { nonce: 'made-up-nonce-0000000000000000000000' }));
    assert.strictEqual(env.call('login', { idToken: forged }).error.code, 'UNAUTHENTICATED');
  });
  await test('email of an inactive member cannot log in', () => {
    const env = setup();
    const r = loginWith(env, { sub: 'g-gone', email: 'gone-login@gmail.com' });
    assert.strictEqual(r.error.code, 'UNAUTHENTICATED');
  });
  await test('member outside the pilot allowlist cannot log in', () => {
    const env = setup({ props: { PILOT_MEMBER_IDS: JSON.stringify([IDS.coo]) } });
    const r = loginWith(env, { sub: 'g-pm', email: 'yu-login@gmail.com' });
    assert.strictEqual(r.error.code, 'UNAUTHENTICATED');
  });
  await test('Team Member email (used by other workflows) does NOT grant login', () => {
    const env = setup();
    assert.strictEqual(loginWith(env, { sub: 'g-x', email: 'coo@gmail.com' }).error.code, 'UNAUTHENTICATED');
  });
  await test('removing the Logins row blocks the next login', () => {
    const env = setup();
    assert.strictEqual(loginWith(env).ok, true);
    env.tabs.Logins = env.tabs.Logins.filter(r => r[0] !== 'coo-login@gmail.com');
    assert.strictEqual(loginWith(env).error.code, 'UNAUTHENTICATED');
  });
  await test('Google account bound to one member cannot be moved to another by editing Logins', () => {
    const env = setup();
    assert.strictEqual(loginWith(env).ok, true);
    env.tabs.Logins.forEach(r => { if (r[0] === 'coo-login@gmail.com') r[1] = IDS.pm; });
    assert.strictEqual(loginWith(env).error.code, 'UNAUTHENTICATED');
  });
  await test('login throttle closes login after repeated failures (global)', () => {
    const env = setup();
    for (let i = 0; i < 30; i++) env.call('login', { idToken: 'x.y.z' });
    const r = loginWith(env);
    assert.strictEqual(r.error.code, 'RATE_LIMITED');
  });

  console.log('Auth — sessions');
  await test('no / fake session -> UNAUTHENTICATED, without touching Notion', () => {
    const env = setup();
    const before = env.notion.calls.length;
    assert.strictEqual(env.call('getBoard', {}).error.code, 'UNAUTHENTICATED');
    assert.strictEqual(env.call('getBoard', {}, { session: 'f'.repeat(64) }).error.code, 'UNAUTHENTICATED');
    assert.strictEqual(env.notion.calls.length, before);
  });
  await test('logout invalidates the session immediately', () => {
    const env = setup();
    const s = env.session(IDS.coo);
    assert.strictEqual(env.call('getBoard', {}, { session: s }).ok, true);
    env.call('logout', {}, { session: s });
    assert.strictEqual(env.call('getBoard', {}, { session: s }).error.code, 'UNAUTHENTICATED');
  });
  await test('idle and absolute expiry', () => {
    const env = setup();
    const s = env.session(IDS.coo);
    env.clock.now += 5 * 3600000; // > 4h idle
    assert.strictEqual(env.call('getBoard', {}, { session: s }).error.code, 'UNAUTHENTICATED');
  });
  await test('deactivated member: existing session revoked on next request after cache TTL', () => {
    const env = setup();
    const s = env.session(IDS.pm);
    assert.strictEqual(env.call('getBoard', {}, { session: s }).ok, true);
    env.notion.pages[IDS.pm].properties['Active'].checkbox = false;
    env.clock.now += 301000; // principal cache 300s
    assert.strictEqual(env.call('getBoard', {}, { session: s }).error.code, 'UNAUTHENTICATED');
    assert.ok(!Object.keys(env.props).some(k => k.startsWith('sess_') && JSON.parse(env.props[k]).memberId === IDS.pm));
  });
  await test('deactivation takes effect immediately with invalidate()', () => {
    const env = setup();
    const s = env.session(IDS.pm);
    env.call('getBoard', {}, { session: s });
    env.notion.pages[IDS.pm].properties['Active'].checkbox = false;
    env.g('revokeSessionsFor')(IDS.pm);
    assert.strictEqual(env.call('getBoard', {}, { session: s }).error.code, 'UNAUTHENTICATED');
  });
  await test('role change during a session applies to the next request after cache TTL', () => {
    const env = setup();
    const s = env.session(IDS.gfx);
    let r = env.call('getBoard', {}, { session: s });
    assert.strictEqual(r.data.canTriage, false);
    env.notion.pages[IDS.gfx].properties['Role'].multi_select = [{ name: 'COO' }];
    env.clock.now += 301000;
    r = env.call('getBoard', {}, { session: s });
    assert.strictEqual(r.data.canTriage, true);
  });
  await test('session token never stored in plain text', () => {
    const env = setup();
    const s = env.session(IDS.coo);
    assert.ok(!JSON.stringify(env.props).includes(s));
  });

  console.log('Auth — agent keys');
  const KEY = 'a'.repeat(64);
  function agentEnv(memberId, enabled) {
    const env = setup();
    const hash = env.g('Auth').sha256Hex(KEY);
    env.props.AGENT_KEYS = JSON.stringify({ [hash]: { agentId: 'hermes', memberId: memberId || IDS.coo, allowedActions: ['createTask', 'searchTasks', 'listTasks', 'updateProgress', 'completeTask'], enabled: enabled !== false } });
    return env;
  }
  await test('agent can create within allowlist; Created By is the bound member', () => {
    const env = agentEnv();
    const r = env.call('createTask', { subject: 'ตาม Feedback Artwork AIS' }, { agentKey: KEY, requestId: 'hermes-0001' });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    const page = Object.values(env.notion.pages).find(p => p.parent.database_id === 'db-hub');
    assert.strictEqual(page.properties['Created By'].relation[0].id, IDS.coo);
    assert.strictEqual(page.properties['Source'].select.name, 'Hermes');
  });
  await test('agent action outside allowlist -> FORBIDDEN', () => {
    const env = agentEnv();
    assert.strictEqual(env.call('cancelTask', { taskId: '1', reason: 'x' }, { agentKey: KEY, requestId: 'hermes-0002' }).error.code, 'FORBIDDEN');
  });
  await test('agent bound to a deactivated member -> UNAUTHENTICATED', () => {
    const env = agentEnv(IDS.gone);
    assert.strictEqual(env.call('listTasks', {}, { agentKey: KEY }).error.code, 'UNAUTHENTICATED');
  });
  await test('disabled / unknown agent key -> UNAUTHENTICATED', () => {
    const env = agentEnv(IDS.coo, false);
    assert.strictEqual(env.call('listTasks', {}, { agentKey: KEY }).error.code, 'UNAUTHENTICATED');
    assert.strictEqual(env.call('listTasks', {}, { agentKey: 'b'.repeat(64) }).error.code, 'UNAUTHENTICATED');
  });
  await test('ordinary agent may not use actAs', () => {
    const env = agentEnv();
    assert.strictEqual(env.call('listTasks', {}, { agentKey: KEY, actAs: IDS.pm }).error.code, 'FORBIDDEN');
  });

  console.log('Auth — delegate agent (gem-edge LINE gateway)');
  const DKEY = 'd'.repeat(64);
  function delegateEnv(extra) {
    const env = setup(extra);
    const hash = env.g('Auth').sha256Hex(DKEY);
    env.props.AGENT_KEYS = JSON.stringify({ [hash]: { agentId: 'edge-line', delegate: true, source: 'LINE', allowedActions: ['createTask', 'lookup', 'getRequestStatus'] } });
    return env;
  }
  await test('delegate creates as the actAs member; Source = LINE', () => {
    const env = delegateEnv();
    const r = env.call('createTask', { subject: 'ส่งใบเสนอราคาให้ลูกค้า' }, { agentKey: DKEY, actAs: IDS.pm, requestId: 'line-job0001-0' });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    const page = Object.values(env.notion.pages).find(p => p.parent.database_id === 'db-hub');
    assert.strictEqual(page.properties['Created By'].relation[0].id, IDS.pm);
    assert.strictEqual(page.properties['Source'].select.name, 'LINE');
  });
  await test('delegate (registered by registerEdgeLineKeyHash) creates a Follow-up and can cancel it, only as that member', () => {
    const env = setup();
    env.g('registerEdgeLineKeyHash')(env.g('Auth').sha256Hex(DKEY));
    const c = env.call('createTask', { subject: 'ตามใบเสนอราคา', taskType: 'Follow-up', ownerId: IDS.pm, dueDate: '2026-12-25' }, { agentKey: DKEY, actAs: IDS.pm, requestId: 'line-job0003-0' });
    assert.strictEqual(c.ok, true, JSON.stringify(c));
    assert.strictEqual(c.data.task.taskType, 'Follow-up');
    assert.strictEqual(c.data.task.ownerId, IDS.pm);
    const x = env.call('cancelTask', { taskId: c.data.task.taskId, reason: 'ยกเลิกจาก LINE' }, { agentKey: DKEY, actAs: IDS.pm, requestId: 'line-cancel01-0' });
    assert.strictEqual(x.ok, true, JSON.stringify(x));
    assert.strictEqual(x.data.task.status, 'Cancelled');
    assert.strictEqual(env.call('completeTask', { taskId: c.data.task.taskId, completionNote: 'x' }, { agentKey: DKEY, actAs: IDS.pm, requestId: 'line-done001-0' }).error.code, 'FORBIDDEN', 'no other action');
    assert.strictEqual(env.call('lookup', { type: 'brands' }, { agentKey: DKEY, actAs: IDS.pm }).error, undefined, 'brand list is readable');
  });
  await test('delegate: same requestId twice -> one task', () => {
    const env = delegateEnv();
    const a = env.call('createTask', { subject: 'โทรยืนยันนัด' }, { agentKey: DKEY, actAs: IDS.pm, requestId: 'line-job0002-0' });
    const b = env.call('createTask', { subject: 'โทรยืนยันนัด' }, { agentKey: DKEY, actAs: IDS.pm, requestId: 'line-job0002-0' });
    assert.strictEqual(a.data.task.taskId, b.data.task.taskId);
    assert.strictEqual(Object.values(env.notion.pages).filter(p => p.parent.database_id === 'db-hub').length, 1);
  });
  await test('delegate without actAs / malformed actAs -> VALIDATION', () => {
    const env = delegateEnv();
    assert.strictEqual(env.call('lookup', { type: 'members' }, { agentKey: DKEY }).error.code, 'VALIDATION');
    assert.strictEqual(env.call('lookup', { type: 'members' }, { agentKey: DKEY, actAs: 'x' }).error.code, 'VALIDATION');
  });
  await test('delegate acting as an inactive member -> UNAUTHENTICATED', () => {
    const env = delegateEnv();
    assert.strictEqual(env.call('lookup', { type: 'members' }, { agentKey: DKEY, actAs: IDS.gone }).error.code, 'UNAUTHENTICATED');
  });
  await test('delegate acting as a member outside the pilot -> UNAUTHENTICATED', () => {
    const env = delegateEnv({ props: { PILOT_MEMBER_IDS: JSON.stringify([IDS.coo]) } });
    assert.strictEqual(env.call('lookup', { type: 'members' }, { agentKey: DKEY, actAs: IDS.pm }).error.code, 'UNAUTHENTICATED');
  });
  await test('delegate gets the actAs member\'s permissions, not more', () => {
    const env = delegateEnv();
    const own = env.as(IDS.coo)('createTask', { subject: 'งานของ COO', ownerId: IDS.coo });
    assert.strictEqual(own.ok, true, JSON.stringify(own));
    const hash = env.g('Auth').sha256Hex(DKEY);
    env.props.AGENT_KEYS = JSON.stringify({ [hash]: { agentId: 'edge-line', delegate: true, source: 'LINE', allowedActions: ['getTask'] } });
    assert.strictEqual(env.call('getTask', { taskId: own.data.task.taskId }, { agentKey: DKEY, actAs: IDS.gfx }).error.code, 'NOT_FOUND');
  });
  await test('delegate action outside its allowlist -> FORBIDDEN', () => {
    const env = delegateEnv();
    assert.strictEqual(env.call('listTasks', {}, { agentKey: DKEY, actAs: IDS.pm }).error.code, 'FORBIDDEN');
  });
  await test('D-117 syncLineIdentity: creates once, never duplicates, only fills blanks, never archives or overwrites; plain sessions refused', () => {
    const env = delegateEnv();
    const U1 = 'U' + 'a'.repeat(32), U2 = 'U' + 'b'.repeat(32);
    const call = (who, data) => env.call('syncLineIdentity', data, { agentKey: DKEY, actAs: who });
    const rows = () => Object.values(env.notion.pages).filter(pg => pg.parent.database_id === 'db-line' && !pg.archived);
    assert.strictEqual(call(IDS.pm, { op: 'upsert', lineUserId: U1, oaChannel: 'อาร์โนลด์' }).data.skipped, 'not_configured');
    env.props.LINE_IDENTITIES_DB_ID = 'db-line';
    assert.strictEqual(call(IDS.pm, { op: 'upsert', lineUserId: U1, oaChannel: 'อาร์โนลด์', botBasicId: '@bot' }).data.saved, true);
    assert.strictEqual(rows().length, 1);
    assert.strictEqual(rows()[0].properties['Member'].relation[0].id, IDS.pm);
    assert.strictEqual(rows()[0].properties['OA_Channel'].select.name, 'อาร์โนลด์');
    call(IDS.pm, { op: 'upsert', lineUserId: U1, oaChannel: 'อาร์โนลด์' });
    assert.strictEqual(rows().length, 1, 'same user + OA is not duplicated');
    call(IDS.pm2, { op: 'upsert', lineUserId: U1, oaChannel: 'อาร์โนลด์' });
    assert.strictEqual(rows()[0].properties['Member'].relation[0].id, IDS.pm, 'an existing Member is never overwritten');
    call(IDS.pm, { op: 'upsert', lineUserId: U2, oaChannel: 'อาร์โนลด์' });
    assert.strictEqual(rows().length, 2, 'another account of the same person keeps both rows');
    call(IDS.pm, { op: 'upsert', lineUserId: U1, oaChannel: 'ผู้ว่าฯ ชัดช่า' });
    assert.strictEqual(rows().length, 3, 'another OA is a separate row');
    assert.strictEqual(call(IDS.pm, { op: 'remove', lineUserId: U1, oaChannel: 'อาร์โนลด์' }).data.kept, true);
    assert.strictEqual(rows().length, 3, 'remove never deletes');
    assert.strictEqual(call(IDS.pm, { op: 'upsert', lineUserId: 'nope', oaChannel: 'อาร์โนลด์' }).error.code, 'VALIDATION');
    assert.strictEqual(call(IDS.pm, { op: 'upsert', lineUserId: U1, oaChannel: 'unknown OA' }).error.code, 'VALIDATION');
    assert.strictEqual(env.as(IDS.coo)('syncLineIdentity', { op: 'upsert', lineUserId: U1, oaChannel: 'อาร์โนลด์' }).error.code, 'FORBIDDEN');
  });
  done();
})();
