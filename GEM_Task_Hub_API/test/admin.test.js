'use strict';
// Run: node GEM_Task_Hub_API/test/admin.test.js
const assert = require('assert');
const { test, done } = require('./harness');
const { IDS, setup } = require('./fixtures');

const logins = env => env.tabs.Logins.slice(1).map(r => r[0] + '>' + r[1]);

(async () => {
  console.log('Admin — จัดการผู้ใช้ (Logins tab)');

  await test('only system admins (by session) may call admin actions', () => {
    const env = setup();
    for (const action of ['adminListUsers', 'adminAddLogin', 'adminRemoveLogin']) {
      assert.strictEqual(env.as(IDS.pm)(action, {}).error.code, 'FORBIDDEN', action + ' as PM');
      assert.strictEqual(env.as(IDS.ceo)(action, {}).error.code, 'FORBIDDEN', action + ' as non-admin CEO');
      assert.strictEqual(env.call(action, {}).error.code, 'UNAUTHENTICATED', action + ' without session');
    }
  });

  await test('agent keys can never reach admin actions, even one bound to an admin', () => {
    const env = setup();
    const crypto = require('crypto');
    const key = 'k'.repeat(64);
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    env.props.AGENT_KEYS = JSON.stringify({ [hash]: { agentId: 'x', memberId: IDS.coo, allowedActions: ['adminListUsers'], enabled: true } });
    const r = env.call('adminListUsers', {}, { agentKey: key });
    assert.strictEqual(r.error.code, 'FORBIDDEN');
  });

  await test('list shows every member with emails, status and orphan rows', () => {
    const env = setup();
    env.tabs.Logins.push(['typo@gmail.com', '99999999-9999-9999-9999-999999999999', 'x']);
    const r = env.as(IDS.coo)('adminListUsers', {});
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    const by = Object.fromEntries(r.data.users.map(u => [u.id, u]));
    assert.deepStrictEqual(by[IDS.coo].emails, ['coo-login@gmail.com']);
    assert.strictEqual(by[IDS.coo].status, 'ok');
    assert.strictEqual(by[IDS.coo].isAdmin, true);
    assert.strictEqual(by[IDS.pm2].status, 'noEmail');
    assert.strictEqual(by[IDS.gone].status, 'inactive');
    assert.ok(by[IDS.coo].notionUrl.indexOf('https://www.notion.so/') === 0);
    assert.deepStrictEqual(r.data.orphans.map(o => o.email), ['typo@gmail.com']);
    assert.strictEqual(r.data.pilotAll, false);
    assert.strictEqual(r.data.users[r.data.users.length - 1].status, 'inactive', 'inactive members listed last');
  });

  await test('add: validates email and member, stores lowercase, idempotent, logged', () => {
    const env = setup();
    const as = env.as(IDS.coo);
    assert.strictEqual(as('adminAddLogin', { memberId: IDS.pm2, email: 'not-an-email' }).error.code, 'VALIDATION');
    assert.strictEqual(as('adminAddLogin', { memberId: 'nope', email: 'a@b.co' }).error.code, 'VALIDATION');
    assert.strictEqual(as('adminAddLogin', { memberId: '99999999-9999-9999-9999-999999999999', email: 'a@b.co' }).error.code, 'VALIDATION');
    const r = as('adminAddLogin', { memberId: IDS.pm2, email: '  Or-Login@Gmail.com ' });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.data.added, true);
    assert.ok(logins(env).includes('or-login@gmail.com>' + IDS.pm2));
    assert.strictEqual(as('adminAddLogin', { memberId: IDS.pm2, email: 'or-login@gmail.com' }).data.added, false);
    assert.strictEqual(logins(env).filter(x => x.startsWith('or-login@')).length, 1);
    const log = env.tabs.Activity.slice(1).find(row => row[4] === 'admin.loginAdd');
    assert.ok(log, 'audit row written');
    assert.strictEqual(log[3], IDS.coo, 'actor recorded');
    assert.ok(String(log[7]).indexOf('or-login@gmail.com') === -1, 'email masked in the log');
  });

  await test('add: one email cannot belong to two members', () => {
    const env = setup();
    const r = env.as(IDS.coo)('adminAddLogin', { memberId: IDS.pm2, email: 'yu-login@gmail.com' });
    assert.strictEqual(r.error.code, 'CONFLICT');
  });

  await test('removed email loses its login row and the member sessions end', () => {
    const env = setup();
    const pmSession = env.session(IDS.pm);
    assert.strictEqual(env.call('whoami', {}, { session: pmSession }).ok, true);
    const r = env.as(IDS.coo)('adminRemoveLogin', { email: 'YU-login@gmail.com' });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.data.sessionsRevoked, 1);
    assert.ok(!logins(env).some(x => x.startsWith('yu-login@')));
    assert.strictEqual(env.call('whoami', {}, { session: pmSession }).error.code, 'UNAUTHENTICATED');
    assert.strictEqual(env.as(IDS.coo)('adminRemoveLogin', { email: 'yu-login@gmail.com' }).error.code, 'NOT_FOUND');
  });

  await test('removing an email frees its Google binding so it can go to someone else', () => {
    const env = setup();
    env.tabs.Identity.push(['g-sub-yu', IDS.pm, 'yu-login@gmail.com', '2026-12-01T00:00:00Z', 'Logins']);
    env.as(IDS.coo)('adminRemoveLogin', { email: 'yu-login@gmail.com' });
    assert.ok(!env.tabs.Identity.slice(1).some(r => r[0] === 'g-sub-yu'));
  });

  await test('admin cannot remove their own last email', () => {
    const env = setup();
    const as = env.as(IDS.coo);
    assert.strictEqual(as('adminRemoveLogin', { email: 'coo-login@gmail.com' }).error.code, 'VALIDATION');
    as('adminAddLogin', { memberId: IDS.coo, email: 'coo-2@gmail.com' });
    assert.strictEqual(as('adminRemoveLogin', { email: 'coo-login@gmail.com' }).ok, true);
  });

  await test('PILOT_MEMBER_IDS = ALL lets every Active member in, still not inactive ones', () => {
    const env = setup({ props: { PILOT_MEMBER_IDS: 'ALL' } });
    env.notion.addMember({ id: '66666666-6666-6666-6666-666666666666', nickname: 'วิว', email: 'v@gmail.com', roles: ['Graphic Designer'] });
    assert.strictEqual(env.call('whoami', {}, { session: env.session('66666666-6666-6666-6666-666666666666') }).ok, true);
    assert.strictEqual(env.call('whoami', {}, { session: env.session(IDS.gone) }).error.code, 'UNAUTHENTICATED');
    const r = env.as(IDS.coo)('adminListUsers', {});
    assert.strictEqual(r.data.pilotAll, true);
  });

  await test('without ALL, a member outside the list shows as notPilot', () => {
    const env = setup({ props: { PILOT_MEMBER_IDS: JSON.stringify([IDS.coo]) } });
    const by = Object.fromEntries(env.as(IDS.coo)('adminListUsers', {}).data.users.map(u => [u.id, u]));
    assert.strictEqual(by[IDS.pm].status, 'notPilot');
  });

  await test('user-admin.js and hub-auth.js point at the same Task Hub API as task-hub.js', () => {
    const fs = require('fs');
    const path = require('path');
    const urls = f => (fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8').match(/var API_URLS = \{[\s\S]*?\};/) || [''])[0];
    assert.ok(urls('task-hub.js').indexOf('production') !== -1);
    assert.strictEqual(urls('user-admin.js'), urls('task-hub.js'));
    assert.strictEqual(urls('hub-auth.js'), urls('task-hub.js'));
  });

  done();
})();
