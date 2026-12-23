// gem-edge — LINE Messaging API webhook (L-1, D-105).
//
//   POST /line/webhook   called by LINE only; every request must carry a valid X-Line-Signature
//                        (HMAC-SHA256 of the raw body with the channel secret).
//
// L-2: the text  ผูก 123456  links this LINE user to a Hub member (see line-link.js); allowed for anyone holding a valid code.
// L-1 scope: 1:1 chats only. Group / room / follow / other events are dropped without a trace.
// Text and images from an ALLOWED person are acknowledged (nothing is read or saved yet — the
// reader and the review card come in L-3). Audio / video / files get a short "not supported" reply.
// Message content is never stored; D1 keeps only an event id, a peppered hash of the sender and a status.
//
// Up to two Official Accounts share this one URL (e.g. team + personal). Each is a set of secrets with
// its own prefix: LINE_ (team) and LINE2_ (second). Per account:
//   <P>CHANNEL_SECRET, <P>CHANNEL_ACCESS_TOKEN, <P>ALLOWED_USER_IDS (comma separated LINE user ids;
//   empty = nobody gets replies except "myid"). The account is found by which channel secret validates
//   X-Line-Signature, so a request can never be answered with the other account's token.

import { channelByPrefix, redeemLinkCode, pruneLink } from './line-link.js';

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

const PREFIXES = ['LINE_', 'LINE2_'];

export function channels(env) {
  return PREFIXES.filter(p => env[p + 'CHANNEL_SECRET']).map(p => ({
    prefix: p, id: (channelByPrefix(p) || {}).id, secret: env[p + 'CHANNEL_SECRET'], token: env[p + 'CHANNEL_ACCESS_TOKEN'],
    allowed: String(env[p + 'ALLOWED_USER_IDS'] || '').split(',').map(x => x.trim()).filter(Boolean)
  }));
}

const TEXT = {
  textOk: 'รับข้อความแล้ว ✅\n(ระบบอ่านงานจากข้อความจะเปิดใช้ในเฟสถัดไป)',
  imageOk: 'รับรูปแล้ว ✅\n(ระบบอ่านงานจากรูปจะเปิดใช้ในเฟสถัดไป)',
  noAudio: 'ยังไม่รับไฟล์เสียง/วิดีโอ/ไฟล์แนบนะครับ — ใช้ไมค์พิมพ์ด้วยเสียงที่คีย์บอร์ดแทนได้เลย หรือส่งเป็นข้อความ/รูป',
  slow: 'ส่งถี่เกินไป รอสักครู่แล้วลองใหม่นะครับ'
};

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
  const allowed = ch.allowed;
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
  const isMyId = kind === 'text' && /^\s*my\s*id\s*$/i.test(String(ev.message.text || ''));
  const isAllowed = allowed.indexOf(src.userId) !== -1;
  if (!isAllowed && !isMyId && !bindMatch) { await setStatus('not_allowed'); return 'not_allowed'; }   // silent: strangers get nothing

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
    return r.status;
  }
  let text;
  if (isMyId) text = 'LINE user id ของคุณ:\n' + src.userId + '\n(ส่งให้ผู้ดูแลระบบเพื่อเปิดสิทธิ์ — ห้ามโพสต์ในที่สาธารณะ)';
  else if (kind === 'text') text = TEXT.textOk;
  else if (kind === 'image') text = TEXT.imageOk;
  else text = TEXT.noAudio;
  const ok = await reply(ch, deps, ev.replyToken, text);
  await setStatus(ok ? 'replied' : 'reply_failed');
  return ok ? 'replied' : 'reply_failed';
}

export async function handleLineWebhook(req, env, deps) {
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
  const out = {};
  for (const ev of events) {
    let s;
    try { s = await handleEvent(env, deps, ev, ch); } catch (e) { console.error('line event: ' + (e && e.message)); s = 'error'; }
    out[s] = (out[s] || 0) + 1;
  }
  return plain(200, 'ok');   // always 200 once the signature is good, so LINE does not retry-storm
}

export async function pruneLine(env, now) {
  await env.DB.prepare('DELETE FROM line_events WHERE created_at < ?').bind(now - KEEP_MS).run();
  await pruneLink(env, now);
}
