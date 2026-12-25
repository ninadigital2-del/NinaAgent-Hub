// gem-edge — LINE Messaging API webhook (L-1, D-105).
//
//   POST /line/webhook   called by LINE only; every request must carry a valid X-Line-Signature
//                        (HMAC-SHA256 of the raw body with the channel secret).
//
// L-2: the text  ผูก 123456  links this LINE user to a Hub member (see line-link.js); allowed for anyone holding a valid code.
// L-1 scope: 1:1 chats only. Group / room / follow / other events are dropped without a trace.
// L-3 (D-111): a LINKED person's text becomes follow-up task(s) in Task Hub at once (see line-task.js);
// "ยกเลิก" undoes the last batch. Not linked = told how to link. Images / audio / files are not read.
// The old allowlist and the "myid" word are retired: being linked (and Active in Task Hub) is the permission.
// Message content is never stored; D1 keeps only an event id, a peppered hash of the sender and a status.
//
// Up to three Official Accounts share this one URL (team + personal + the Review Queue OA, LINE_RQ_ → linereview.js). Each is a set of secrets with
// its own prefix: LINE_ (team) and LINE2_ (second). Per account:
//   <P>CHANNEL_SECRET, <P>CHANNEL_ACCESS_TOKEN. The account is found by which channel secret validates
//   X-Line-Signature, so a request can never be answered with the other account's token.

import { channelByPrefix, redeemLinkCode, pruneLink } from './line-link.js';
import { syncLineIdentity } from './line-identity.js';
import { handleReviewEvents } from './linereview.js';
import { createFollowUps, cancelLast, pruneBatches, CANCEL_WORD, UNLINKED_TEXT, NOT_TEXT } from './line-task.js';

const MAX_BODY = 64 * 1024;
const RATE_PER_MIN = 20;
const KEEP_MS = 30 * 86400000;

const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));

async function hmacB64(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

function sameString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function sha256Hex(s) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
}

const PREFIXES = ['LINE_', 'LINE2_', 'LINE_RQ_'];   // LINE_RQ_ = the Review Queue OA (PH-7, D-115): linereview.js

export function channels(env) {
  return PREFIXES.filter(p => env[p + 'CHANNEL_SECRET']).map(p => ({
    prefix: p, id: p === 'LINE_RQ_' ? 'review' : (channelByPrefix(p) || {}).id, secret: env[p + 'CHANNEL_SECRET'], token: env[p + 'CHANNEL_ACCESS_TOKEN']
  }));
}

const TEXT = { slow: 'ส่งถี่เกินไป รอสักครู่แล้วลองใหม่นะครับ' };

async function reply(ch, deps, replyToken, text) {
  if (!replyToken || !ch.token) return false;
  try {
    const r = await deps.fetch('https://api.line.me/v2/bot/message/reply', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ch.token },
      body: JSON.stringify({ replyToken, messages: [{ type: 'text', text }] }) });
    return r.status >= 200 && r.status < 300;
  } catch (e) { return false; }
}

// One event. Returns the status recorded for it.
async function handleEvent(env, deps, ev, ch) {
  const now = deps.now();
  const src = ev && ev.source;
  if (!ev || ev.type !== 'message' || !src || src.type !== 'user' || typeof src.userId !== 'string' || !ev.message) return 'ignored';
  const id = String(ev.webhookEventId || (ev.message && ev.message.id) || '');
  if (!id) return 'ignored';
  const kind = String(ev.message.type || 'unknown').slice(0, 20);
  const userHash = (await sha256Hex((env.SESSION_PEPPER || '') + ':line:' + ch.prefix + src.userId)).slice(0, 32);
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO line_events (event_id, user_hash, kind, status, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, userHash, kind, 'received', now).run();
  if (!ins.meta || ins.meta.changes !== 1) return 'duplicate';       // LINE retried a delivery we already handled

  const setStatus = s => env.DB.prepare('UPDATE line_events SET status = ? WHERE event_id = ?').bind(s, id).run();
  const bindMatch = kind === 'text' ? /^\s*ผูก\s*(\d{6})\s*$/.exec(String(ev.message.text || '')) : null;

  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM line_events WHERE user_hash = ? AND created_at > ?').bind(userHash, now - 60000).first();
  if (recent && recent.n > RATE_PER_MIN) {
    await setStatus('rate_limited');
    if (recent.n === RATE_PER_MIN + 1) await reply(ch, deps, ev.replyToken, TEXT.slow);
    return 'rate_limited';
  }
  if (bindMatch) {
    const r = await redeemLinkCode(env, deps, ch, src.userId, userHash, bindMatch[1]);
    const okSend = await reply(ch, deps, ev.replyToken, r.text);
    await setStatus(r.status === 'bound' ? (okSend ? 'bound' : 'reply_failed') : r.status);
    if (r.status === 'bound' && r.memberId) await syncLineIdentity(env, deps, r.memberId, 'upsert', ch, src.userId);
    return r.status;
  }
  const member = await env.DB.prepare('SELECT member_id, member_name FROM line_bindings WHERE channel = ? AND line_user_id = ? AND revoked_at IS NULL').bind(ch.id, src.userId).first();
  let r;
  if (!member) r = { status: 'unlinked', text: UNLINKED_TEXT };
  else if (kind !== 'text') r = { status: 'not_text', text: NOT_TEXT };
  else if (CANCEL_WORD.test(String(ev.message.text || ''))) r = await cancelLast(env, deps, member.member_id);
  else r = await createFollowUps(env, deps, member, String(ev.message.text || ''), id);
  const ok = await reply(ch, deps, ev.replyToken, r.text);
  await setStatus(ok ? r.status : 'reply_failed');
  return ok ? r.status : 'reply_failed';
}

export async function handleLineWebhook(req, env, deps, ctx) {
  const plain = (status, msg) => new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (req.method !== 'POST') return plain(405, 'method not allowed');
  const chs = channels(env);
  if (!chs.length) return plain(503, 'LINE is not configured');
  const raw = await req.text();
  if (raw.length > MAX_BODY) return plain(413, 'too large');
  const sig = req.headers.get('X-Line-Signature') || '';
  let ch = null;
  for (const c of chs) if (sameString(sig, await hmacB64(c.secret, raw))) { ch = c; break; }
  if (!ch) return plain(401, 'bad signature');
  let body;
  try { body = JSON.parse(raw); } catch (e) { return plain(400, 'invalid JSON'); }
  const events = Array.isArray(body && body.events) ? body.events.slice(0, 20) : [];   // LINE's "Verify" sends an empty list
  // Reading, creating tasks and replying can take many seconds (Task Hub + AI), longer than LINE waits for
  // our answer. So with a real Worker context the work continues in the background and LINE gets its 200 at once;
  // without one (tests) it is simply awaited.
  const work = ch.prefix === 'LINE_RQ_' ? () => handleReviewEvents(env, deps, body, raw, sig, events).catch(e => console.error('rq webhook: ' + (e && e.message))) : async () => {
    for (const ev of events) {
      try { await handleEvent(env, deps, ev, ch); }
      catch (e) {
        console.error('line event: ' + (e && e.message));
        const id = ev && (ev.webhookEventId || (ev.message && ev.message.id));
        if (id) { try { await env.DB.prepare("UPDATE line_events SET status = 'error' WHERE event_id = ? AND status = 'received'").bind(String(id)).run(); } catch (x) { /* ignore */ } }
      }
    }
  };
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work()); else await work();
  return plain(200, 'ok');   // always 200 once the signature is good, so LINE does not retry-storm
}

export async function pruneLine(env, now) {
  await env.DB.prepare('DELETE FROM line_events WHERE created_at < ?').bind(now - KEEP_MS).run();
  await pruneLink(env, now);
  await pruneBatches(env, now);
}
