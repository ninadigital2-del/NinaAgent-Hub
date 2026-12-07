// Builds _site/ from site-files.txt and checks that every local file a
// published page links to is also published. Usage: node scripts/check-site-files.mjs [--build]
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const list = fs.readFileSync(path.join(root, 'site-files.txt'), 'utf8')
  .split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
const listed = new Set(list);
const problems = [];

for (const f of list) {
  if (!fs.existsSync(path.join(root, f))) problems.push(`listed but missing: ${f}`);
}

// Local references in published HTML/JS/CSS: href/src attributes and quoted
// file names with a web extension. External URLs, data: and templates are skipped.
const REF = /(?:href|src)\s*=\s*["']([^"'#?]+)|['"`]([A-Za-z0-9_\-./]+\.(?:html|js|css|png|jpe?g|svg|gif|webp|ico|json|pdf|webmanifest))(?:\?[^'"`]*)?['"`]/g;
for (const f of list.filter(f => /\.(html|js|css)$/.test(f))) {
  const text = fs.readFileSync(path.join(root, f), 'utf8');
  for (const m of text.matchAll(REF)) {
    const ref = (m[1] || m[2] || '').trim();
    if (!ref || /^(https?:|\/\/|data:|mailto:|tel:|javascript:|#|\$\{)/.test(ref) || ref.includes('${')) continue;
    const target = path.normalize(path.join(path.dirname(f), ref)).replace(/^\.\//, '');
    if (target.startsWith('..')) continue;
    if (fs.existsSync(path.join(root, target)) && !listed.has(target)) {
      problems.push(`${f} links to ${ref} but it is not in site-files.txt`);
    }
  }
}

if (problems.length) {
  console.error('site-files check failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}

if (process.argv.includes('--build')) {
  const out = path.join(root, '_site');
  fs.rmSync(out, { recursive: true, force: true });
  for (const f of list) {
    fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
    fs.copyFileSync(path.join(root, f), path.join(out, f));
  }
  console.log(`built _site with ${list.length} files`);
} else {
  console.log(`site-files ok (${list.length} files)`);
}
