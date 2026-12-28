// D-114: the morning reminder on LINE for CEO and PM (Task Hub marks them `daily`).
// Sent through the LINE push API to the person's linked account, once per person per day. The team OA is preferred;
// the personal OA is used only when that is the only link. Push messages count against the OA's monthly quota,
// which is why this is limited to a few people. Never throws: a LINE problem must not stop the web-push digest.
import { channels } from './line.js';
import { lineDigestText, lineDigestMessages } from './messages.js';

const ORDER = ['team', 'personal'];

export async function sendLineDigest(env, deps, memberId, n, dateYmd) {
  const key = 'linedigest:' + memberId + ':' + dateYmd;
  try {
    const rows = (await env.DB.prepare('SELECT channel, line_user_id FROM line_bindings WHERE member_id = ? AND revoked_at IS NULL').bind(memberId).all()).results || [];
    if (!rows.length) return 0;
    const chans = channels(env);
    let pick = null;
    for (const id of ORDER) {
      const row = rows.find(r => r.channel === id), ch = chans.find(c => c.id === id);
      if (row && ch && ch.token) { pick = { row, ch }; break; }
    }
    if (!pick) return 0;
    const ins = await env.DB.prepare("INSERT OR IGNORE INTO events (event_key, member_id, kind, body, status, created_at) VALUES (?, ?, 'linedigest', '', 'sent', ?)")
      .bind(key, memberId, deps.now()).run();
    if (!ins.meta || ins.meta.changes !== 1) return 0;   // already sent today
    const url = String(env.HUB_ORIGIN || '').replace(/\/$/, '') + '/NinaAgent-Hub/task-hub.html';
    const push = messages => deps.fetch('https://api.line.me/v2/bot/message/push', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pick.ch.token },
      body: JSON.stringify({ to: pick.row.line_user_id, messages }) });
    let r = await push(lineDigestMessages(n, url, dateYmd));
    // If LINE refuses the card (400), fall back to the plain text so the reminder is never lost.
    if (r.status === 400) r = await push([{ type: 'text', text: lineDigestText(n, url) }]);
    if (r.status >= 200 && r.status < 300) return 1;
    await env.DB.prepare("UPDATE events SET status = 'failed' WHERE event_key = ?").bind(key).run();
    console.error('line digest: HTTP ' + r.status);
    return 0;
  } catch (e) {
    console.error('line digest: ' + (e && e.message));
    return 0;
  }
}
