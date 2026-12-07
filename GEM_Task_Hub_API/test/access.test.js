'use strict';
// Run: node GEM_Task_Hub_API/test/access.test.js
const assert = require('assert');
const { test, done } = require('./harness');
const { IDS, setup } = require('./fixtures');

const me = (env, id) => env.call('whoami', {}, { session: env.session(id) });
const tools = (env, id) => me(env, id).data.me.tools;

(async () => {
  console.log('Access — which member may open which Hub tool');

  await test('defaults: everyone gets every tool except Meeting Agent (PM/COO/CEO); admin gets all', () => {
    const env = setup();
    env.notion.addMember({ id: '66666666-6666-6666-6666-666666666666', nickname: 'วิว', email: 'v@x.co', roles: ['Graphic Designer'] });
    env.props.PILOT_MEMBER_IDS = 'ALL';
    assert.ok(tools(env, IDS.pm).includes('meeting'));
    assert.ok(tools(env, IDS.ceo).includes('meeting'));
    const view = tools(env, '66666666-6666-6666-6666-666666666666');
    assert.ok(!view.includes('meeting'));
    assert.deepStrictEqual(view.slice().sort(), ['capacity', 'performance', 'planner', 'queue', 'statusboard', 'taskhub']);
    assert.strictEqual(tools(env, IDS.coo).length, 7);
  });

  await test('role tick changes everyone in that role; member tick overrides; null resets', () => {
    const env = setup();
    const as = env.as(IDS.coo);
    assert.strictEqual(as('adminSetRoleAccess', { role: 'PM', toolId: 'performance', allowed: false }).ok, true);
    assert.ok(!tools(env, IDS.pm).includes('performance'));
    assert.ok(!tools(env, IDS.pm2).includes('performance'));
    assert.strictEqual(as('adminSetMemberAccess', { memberId: IDS.pm, toolId: 'performance', allowed: true }).ok, true);
    assert.ok(tools(env, IDS.pm).includes('performance'));
    assert.ok(!tools(env, IDS.pm2).includes('performance'), 'override is per member');
    assert.strictEqual(as('adminSetMemberAccess', { memberId: IDS.pm, toolId: 'performance', allowed: null }).ok, true);
    assert.ok(!tools(env, IDS.pm).includes('performance'), 'back to role default');
    assert.strictEqual(env.tabs.AccessMembers.length, 1, 'override row removed');
  });

  await test('changes apply at once (cache dropped), are logged, and one row per key', () => {
    const env = setup();
    const as = env.as(IDS.coo);
    assert.ok(tools(env, IDS.pm).includes('queue'));
    as('adminSetRoleAccess', { role: 'PM', toolId: 'queue', allowed: false });
    as('adminSetRoleAccess', { role: 'PM', toolId: 'queue', allowed: false });
    assert.ok(!tools(env, IDS.pm).includes('queue'));
    assert.strictEqual(env.tabs.AccessRoles.length, 2, 'header + one row');
    assert.ok(env.tabs.Activity.slice(1).some(r => r[4] === 'admin.accessRole' && r[3] === IDS.coo));
  });

  await test('a person in two roles gets a tool if either role allows it', () => {
    const env = setup();
    env.notion.pages[IDS.pm].properties['Role'].multi_select = [{ name: 'PM' }, { name: 'Copywriter' }];
    const as = env.as(IDS.coo);
    as('adminSetRoleAccess', { role: 'PM', toolId: 'planner', allowed: false });
    assert.ok(tools(env, IDS.pm).includes('planner'), 'Copywriter still allows it');
    as('adminSetRoleAccess', { role: 'Copywriter', toolId: 'planner', allowed: false });
    env.cacheStore.clear();
    assert.ok(!tools(env, IDS.pm).includes('planner'));
  });

  await test('without the Task Hub tick a person cannot use Task Hub, but whoami still works', () => {
    const env = setup();
    env.as(IDS.coo)('adminSetMemberAccess', { memberId: IDS.pm, toolId: 'taskhub', allowed: false });
    const r = env.as(IDS.pm)('getBoard', {});
    assert.strictEqual(r.error.code, 'FORBIDDEN');
    assert.strictEqual(me(env, IDS.pm).ok, true);
    assert.ok(!me(env, IDS.pm).data.me.tools.includes('taskhub'));
  });

  await test('admins cannot be restricted; unknown tool / bad values refused; non-admin refused', () => {
    const env = setup();
    const as = env.as(IDS.coo);
    assert.strictEqual(as('adminSetMemberAccess', { memberId: IDS.coo, toolId: 'taskhub', allowed: false }).error.code, 'VALIDATION');
    assert.strictEqual(as('adminSetRoleAccess', { role: 'PM', toolId: 'nope', allowed: false }).error.code, 'VALIDATION');
    assert.strictEqual(as('adminSetRoleAccess', { role: 'PM', toolId: 'queue', allowed: 'no' }).error.code, 'VALIDATION');
    assert.strictEqual(env.as(IDS.pm)('adminSetRoleAccess', { role: 'PM', toolId: 'queue', allowed: false }).error.code, 'FORBIDDEN');
    assert.strictEqual(env.as(IDS.pm)('adminGetAccess', {}).error.code, 'FORBIDDEN');
  });

  await test('matrix lists tools with guard, roles with source, active members with cells', () => {
    const env = setup();
    env.as(IDS.coo)('adminSetMemberAccess', { memberId: IDS.pm, toolId: 'queue', allowed: false });
    const m = env.as(IDS.coo)('adminGetAccess', {}).data;
    assert.strictEqual(m.tools.length, 7);
    assert.strictEqual(m.tools.find(t => t.id === 'queue').guard, 'menu');
    const pmRole = m.roles.find(r => r.role === 'PM');
    assert.deepStrictEqual(pmRole.cells.meeting, { allowed: true, source: 'default' });
    const yu = m.members.find(x => x.id === IDS.pm);
    assert.deepStrictEqual(yu.cells.queue, { allowed: false, override: true, byRole: true });
    assert.ok(!m.members.some(x => x.id === IDS.gone), 'inactive members not listed');
    assert.strictEqual(m.members.find(x => x.id === IDS.coo).cells.queue.admin, true);
  });

  await test('Ops sheet down: tools fall back to built-in defaults, never an error', () => {
    const env = setup();
    const s = env.session(IDS.pm);
    env.g('Access').bump();
    env.setSheetFail(true);
    const t = env.g('Access').toolsFor({ id: IDS.pm, roles: ['PM'] }, false);
    env.setSheetFail(false);
    assert.strictEqual(t.length, 7);
    assert.ok(s);
  });

  done();
})();
