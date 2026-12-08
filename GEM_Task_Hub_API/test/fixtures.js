'use strict';
const crypto = require('crypto');
const { makeEnv } = require('./harness');

const IDS = {
  coo: '11111111-1111-1111-1111-111111111111',
  pm: '22222222-2222-2222-2222-222222222222',
  pm2: '33333333-3333-3333-3333-333333333333',
  ceo: '44444444-4444-4444-4444-444444444444',
  gone: '55555555-5555-5555-5555-555555555555',
  gfx: '66666666-6666-6666-6666-666666666666',
};

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = Object.assign(publicKey.export({ format: 'jwk' }), { kid: 'kid-1', alg: 'RS256', use: 'sig' });
const { privateKey: otherKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

function b64u(o) { return Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url'); }

function signJwt(payload, opts) {
  opts = opts || {};
  const header = Object.assign({ alg: 'RS256', kid: 'kid-1', typ: 'JWT' }, opts.header || {});
  const input = b64u(header) + '.' + b64u(payload);
  const sig = crypto.sign('sha256', Buffer.from(input), opts.key || privateKey).toString('base64url');
  return input + '.' + sig;
}

function setup(opts) {
  opts = opts || {};
  const props = Object.assign({
    PILOT_MEMBER_IDS: JSON.stringify([IDS.coo, IDS.pm, IDS.pm2, IDS.ceo, IDS.gfx]),
    SYSTEM_ADMIN_MEMBER_IDS: JSON.stringify([IDS.coo]),
  }, opts.props || {});
  const env = makeEnv(Object.assign({}, opts, { jwks: [jwk], props }));
  env.notion.addMember({ id: IDS.coo, nickname: 'COO', email: 'coo@gmail.com', roles: ['COO'] });
  env.notion.addMember({ id: IDS.pm, nickname: 'ยู้', email: 'yu@gmail.com', roles: ['PM'] });
  env.notion.addMember({ id: IDS.pm2, nickname: 'อ้อ', email: 'or@gmail.com', roles: ['PM'] });
  env.notion.addMember({ id: IDS.ceo, nickname: 'CEO', email: 'ceo@gmail.com', roles: ['CEO'] });
  env.notion.addMember({ id: IDS.gfx, nickname: 'อุ้ม', email: 'um@gmail.com', roles: ['Graphic'] });
  env.notion.addMember({ id: IDS.gone, nickname: 'Gone', email: 'gone@gmail.com', roles: ['PM'], active: false });
  env.g('OpsStore').setup();
  // Login emails deliberately differ from Team Member.Email.
  [['coo-login@gmail.com', IDS.coo], ['yu-login@gmail.com', IDS.pm], ['gone-login@gmail.com', IDS.gone]]
    .forEach(([email, memberId]) => env.tabs.Logins.push([email, memberId, 'test']));
  env.session = id => env.g('Auth').createSession(id);
  let n = 0;
  env.call = (action, data, cred) => {
    const body = Object.assign({ action, data: data || {} }, cred || {});
    const out = env.g('handleRequest_')({ postData: { contents: JSON.stringify(body) } });
    return JSON.parse(JSON.stringify(out));
  };
  // Fresh session per call: tests jump the clock by days, which correctly
  // expires idle sessions (session expiry itself is covered in auth.test.js).
  env.as = (memberId) => {
    return (action, data, requestId) => env.call(action, data, { session: env.session(memberId), requestId: requestId === undefined ? 'req-' + (++n) + '-' + Date.now() : requestId });
  };
  return env;
}

module.exports = { IDS, jwk, signJwt, otherKey, setup };
