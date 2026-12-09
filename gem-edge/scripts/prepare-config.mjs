// CI only: fills wrangler.toml with the D1 database id (creating the
// database on the first run) and the Task Hub URL the Hub already uses.
// Prints no secrets. Run from gem-edge/.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const wrangler = (...args) => execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const NAME = 'gem-edge';

function findDb() {
  const list = JSON.parse(wrangler('d1', 'list', '--json'));
  return list.find(d => d.name === NAME);
}

let db = findDb();
if (!db) {
  console.log('Creating D1 database ' + NAME);
  wrangler('d1', 'create', NAME);
  db = findDb();
}
if (!db || !/^[0-9a-f-]{36}$/.test(db.uuid)) throw new Error('D1 database not found after create');

const hub = fs.readFileSync('../hub-auth.js', 'utf8');
const m = hub.match(/production:\s*'(https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec)'/);
if (!m) throw new Error('Task Hub production URL not found in hub-auth.js');

let toml = fs.readFileSync('wrangler.toml', 'utf8');
toml = toml.replace('__D1_ID__', db.uuid).replace('__TASK_HUB_URL__', m[1]);
fs.writeFileSync('wrangler.toml', toml);
console.log('wrangler.toml ready');
