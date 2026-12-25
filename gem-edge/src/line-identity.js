// gem-edge — mirror a LINE link into the shared Notion "LINE Identities" DB (D-117).
//
// The Worker has no Notion key: it asks Task Hub (delegate key edge-line) to write the row.
// Best effort: a failure here never breaks linking or the LINE reply (the link in D1 is
// the source for sending; Notion is the shared directory for other GEM bots).

const TIMEOUT_MS = 8000;

async function withTimeout(promise, ms) {
  let t;
  try { return await Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), ms); })]); }
  finally { clearTimeout(t); }
}

async function botBasicId(deps, ch) {
  if (!ch || !ch.token) return '';
  try {
    const res = await withTimeout(deps.fetch('https://api.line.me/v2/bot/info', { headers: { Authorization: 'Bearer ' + ch.token } }), TIMEOUT_MS);
    if (!res.ok) return '';
    const j = await res.json();
    return String((j && j.basicId) || '');
  } catch (e) { return ''; }
}

export async function syncLineIdentity(env, deps, memberId, op, ch, lineUserId) {
  try {
    if (!env.EDGE_LINE_KEY || !env.TASK_HUB_URL || !ch) return false;
    const name = ch.notionName || (ch.id === 'team' ? 'อาร์โนลด์' : ch.id === 'personal' ? 'ผู้ว่าฯ ชัดช่า' : '');
    if (!name) return false;
    const data = { op, lineUserId, oaChannel: name };
    if (op === 'upsert') data.botBasicId = await botBasicId(deps, ch);
    const res = await withTimeout(deps.fetch(env.TASK_HUB_URL, { method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'syncLineIdentity', agentKey: env.EDGE_LINE_KEY, actAs: memberId, data }) }), TIMEOUT_MS);
    const j = await res.json();
    if (!(j && j.ok)) console.log(JSON.stringify({ evt: 'line_identity_sync_rejected', op, code: String((j && j.error && j.error.code) || 'unknown').slice(0, 30) }));
    return !!(j && j.ok);
  } catch (e) {
    console.log(JSON.stringify({ evt: 'line_identity_sync_failed', op, err: String(e && e.message).slice(0, 80) }));
    return false;
  }
}
