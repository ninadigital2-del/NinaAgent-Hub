// gem-edge — linking a LINE account to a Hub member (L-2, D-106).
//
// Hub (browser, Task Hub session in the body):
//   /line/me            which LINE channels this person may link, and their state
//   /line/link/start    new one-time code for a channel (6 digits, 10 minutes, once)
//   /line/link/cancel   drop the waiting code
//   /line/unlink        remove my own link
// LINE (webhook, see line.js): the person types  ผูก 123456  in the chat of that channel.
//
// Rules: the personal channel is only for Executive / admin accounts. A code works only in the
// channel it was issued for. Codes are stored as a peppered hash. Guessing is throttled.

import { syncLineIdentity } from './line-identity.js';

export const CHANNELS = [
  { id: 'team', notionName: 'อาร์โนลด์', prefix: 'LINE_', name: 'LINE ของทีม', hint: 'ช่องทางหลักของ CEO · COO · PM', execOnly: false },
  { id: 'personal', notionName: 'ผู้ว่าฯ ชัดช่า', prefix: 'LINE2_', name: 'LINE ส่วนตัว (ไว้ทดสอบ)', hint: 'เห็นเฉพาะบัญชีที่ได้รับสิทธิ์', execOnly: true }
];
export const channelById = id => CHANNELS.find(c => c.id === id) || null;
export const channelByPrefix = p => CHANNELS.find(c => c.prefix === p) || null;

const CODE_TTL_MS = 10 * 60000;
const MAX_FAILS_USER = 5;          // wrong codes per LINE user per 10 minutes
const MAX_FAILS_ALL = 20;          // wrong codes from everyone per channel per 10 minutes → pause linking
const WINDOW_MS = 10 * 60000;
const START_COOLDOWN_MS = 5000;

class LinkError extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; this.isRouteError = true; } }

async function codeHash(env, channel, code) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode((env.SESSION_PEPPER || '') + ':linkcode:' + channel + ':' + code));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
}

function newCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(n).padStart(6, '0');
}

function configured(env, ch) { return !!env[ch.prefix + 'CHANNEL_SECRET']; }

function visible(env, me) {
  return CHANNELS.filter(c => configured(env, c) && (!c.execOnly || me.exec));
}

function requireChannel(env, me, body) {
  const ch = channelById(String(body.channel || ''));
  if (!ch || !configured(env, ch)) throw new LinkError(400, 'VALIDATION', 'ไม่พบช่อง LINE นี้');
  if (ch.execOnly && !me.exec) throw new LinkError(403, 'FORBIDDEN', 'บัญชีนี้ไม่มีสิทธิ์ผูก LINE ส่วนตัว');
  return ch;
}

async function stateFor(env, deps, me) {
  const now = deps.now();
  const out = [];
  for (const ch of visible(env, me)) {
    const b = await env.DB.prepare('SELECT verified_at FROM line_bindings WHERE channel = ? AND member_id = ? AND revoked_at IS NULL')
      .bind(ch.id, me.memberId).first();
    const c = await env.DB.prepare('SELECT expires_at FROM line_link_codes WHERE channel = ? AND member_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1')
      .bind(ch.id, me.memberId, now).first();
    out.push({ id: ch.id, name: ch.name, hint: ch.hint, linked: !!b, linkedAt: b ? b.verified_at : null,
      memberName: me.name, pendingUntil: c ? c.expires_at : null });
  }
  return { channels: out };
}

export const LINE_ROUTES = {
  async '/line/me'(env, deps, memberId, body, req, me) { return stateFor(env, deps, me); },

  async '/line/link/start'(env, deps, memberId, body, req, me) {
    const ch = requireChannel(env, me, body);
    const now = deps.now();
    const last = await env.DB.prepare('SELECT created_at FROM line_link_codes WHERE member_id = ? ORDER BY created_at DESC LIMIT 1').bind(memberId).first();
    if (last && now - last.created_at < START_COOLDOWN_MS) throw new LinkError(429, 'RATE_LIMITED', 'เพิ่งขอรหัสไป รอสักครู่แล้วลองใหม่');
    // a new code replaces any waiting code of this person on this channel
    await env.DB.prepare('UPDATE line_link_codes SET used_at = ? WHERE member_id = ? AND channel = ? AND used_at IS NULL').bind(now, memberId, ch.id).run();
    let code = '', h = '';
    for (let i = 0; i < 5; i++) {
      code = newCode(); h = await codeHash(env, ch.id, code);
      const clash = await env.DB.prepare('SELECT 1 AS x FROM line_link_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?').bind(h, now).first();
      if (!clash) break;
      code = '';
    }
    if (!code) throw new LinkError(503, 'BUSY', 'ขอรหัสไม่สำเร็จ กรุณาลองใหม่');
    await env.DB.prepare('INSERT OR REPLACE INTO line_link_codes (code_hash, channel, member_id, member_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(h, ch.id, memberId, me.name || '', now, now + CODE_TTL_MS).run();
    return { code, expiresAt: now + CODE_TTL_MS, channel: ch.id, channelName: ch.name };
  },

  async '/line/link/cancel'(env, deps, memberId, body, req, me) {
    const ch = requireChannel(env, me, body);
    await env.DB.prepare('UPDATE line_link_codes SET used_at = ? WHERE member_id = ? AND channel = ? AND used_at IS NULL').bind(deps.now(), memberId, ch.id).run();
    return stateFor(env, deps, me);
  },

  async '/line/unlink'(env, deps, memberId, body, req, me) {
    const ch = requireChannel(env, me, body);
    const old = await env.DB.prepare('SELECT line_user_id FROM line_bindings WHERE channel = ? AND member_id = ? AND revoked_at IS NULL').bind(ch.id, memberId).first();
    await env.DB.prepare('UPDATE line_bindings SET revoked_at = ?, revoked_by = ? WHERE channel = ? AND member_id = ? AND revoked_at IS NULL')
      .bind(deps.now(), memberId, ch.id, memberId).run();
    if (old) await syncLineIdentity(env, deps, memberId, 'remove', ch, old.line_user_id);
    return stateFor(env, deps, me);
  }
};

// Called by the webhook for  ผูก <code>.  Returns the text to reply with.
export async function redeemLinkCode(env, deps, ch, lineUserId, userHash, code) {
  const now = deps.now();
  const since = now - WINDOW_MS;
  const failsUser = await env.DB.prepare("SELECT COUNT(*) AS n FROM line_events WHERE user_hash = ? AND status = 'bind_failed' AND created_at > ?").bind(userHash, since).first();
  const failsAll = await env.DB.prepare("SELECT COUNT(*) AS n FROM line_events WHERE kind = 'text' AND status = 'bind_failed' AND created_at > ?").bind(since).first();
  if ((failsUser && failsUser.n >= MAX_FAILS_USER) || (failsAll && failsAll.n >= MAX_FAILS_ALL)) return { status: 'bind_blocked', text: 'ลองผิดหลายครั้ง ระบบพักการผูกชั่วคราว รอ 10 นาทีแล้วขอรหัสใหม่จากหน้า Hub' };
  const h = await codeHash(env, ch.id, code);
  const row = await env.DB.prepare('SELECT member_id, member_name FROM line_link_codes WHERE code_hash = ? AND channel = ? AND used_at IS NULL AND expires_at > ?').bind(h, ch.id, now).first();
  if (!row) return { status: 'bind_failed', text: 'รหัสไม่ถูกต้องหรือหมดอายุแล้ว — กลับไปที่ Hub แล้วกด “ขอรหัสเชื่อม” ใหม่' };
  const used = await env.DB.prepare('UPDATE line_link_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL').bind(now, h).run();
  if (!used.meta || used.meta.changes !== 1) return { status: 'bind_failed', text: 'รหัสนี้ถูกใช้ไปแล้ว — ขอรหัสใหม่จากหน้า Hub' };
  // one LINE user per member per channel, and one member per LINE user
  await env.DB.batch([
    env.DB.prepare('UPDATE line_bindings SET revoked_at = ?, revoked_by = ? WHERE channel = ? AND member_id = ? AND revoked_at IS NULL').bind(now, 'relink', ch.id, row.member_id),
    env.DB.prepare('INSERT OR REPLACE INTO line_bindings (channel, line_user_id, member_id, member_name, verified_at, revoked_at, revoked_by) VALUES (?, ?, ?, ?, ?, NULL, NULL)')
      .bind(ch.id, lineUserId, row.member_id, row.member_name || '', now)
  ]);
  return { status: 'bound', memberId: row.member_id, text: 'ผูกกับบัญชี GEM Hub ของคุณ' + (row.member_name ? ' (' + row.member_name + ')' : '') + ' แล้ว ✅\nช่องนี้ไว้ลง งานติดตาม เท่านั้น\nพิมพ์งานสั้น ๆ ได้เลย เช่น\n"ตามใบเสนอราคาลูกค้าเอ ศุกร์นี้"\nหลายงาน: ขึ้นบรรทัดใหม่ (ครั้งละไม่เกิน 5)\nงานผลิต (ภาพ/โพสต์/คลิป) สร้างที่หน้า "ให้ AI อ่าน" ใน Hub' };
}

export async function pruneLink(env, now) {
  await env.DB.prepare('DELETE FROM line_link_codes WHERE expires_at < ?').bind(now - 86400000).run();
}
