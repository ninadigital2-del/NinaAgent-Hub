// CI only: fills wrangler.toml with the D1 database id (creating the
// database on the first run) and the Task Hub URL the Hub already uses.
// TARGET=staging prepares the staging Worker's own database instead (D-099).
// Prints no secrets. Run from gem-edge/.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const wrangler = (...args) => execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const STAGING = process.env.TARGET === 'staging';
const NAME = STAGING ? 'gem-edge-staging' : 'gem-edge';
const PLACEHOLDER = STAGING ? '__D1_ID_STAGING__' : '__D1_ID__';

function findDb(name) {
  const list = JSON.parse(wrangler('d1', 'list', '--json'));
  return list.find(d => d.name === name);
}

let db = findDb(NAME);
if (!db) {
  console.log('Creating D1 database ' + NAME);
  wrangler('d1', 'create', NAME);
  db = findDb(NAME);
}
if (!db || !/^[0-9a-f-]{36}$/.test(db.uuid)) throw new Error('D1 database not found after create');

const hub = fs.readFileSync('../hub-auth.js', 'utf8');
const m = hub.match(/production:\s*'(https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec)'/);
if (!m) throw new Error('Task Hub production URL not found in hub-auth.js');

let toml = fs.readFileSync('wrangler.toml', 'utf8');
// The Capacity Board address is already public in the Hub page (app.js, line marked "// Capacity Board").
const app = fs.readFileSync('../app.js', 'utf8');
const cb = app.match(/'(https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec)',?\s*\/\/ Capacity Board/);
if (!cb) throw new Error('Capacity Board URL not found in app.js');
toml = toml.replace(PLACEHOLDER, db.uuid).split('__TASK_HUB_URL__').join(m[1]).split('__CAPACITY_BOARD_URL__').join(cb[1]);
fs.writeFileSync('wrangler.toml', toml);
console.log('wrangler.toml ready');
