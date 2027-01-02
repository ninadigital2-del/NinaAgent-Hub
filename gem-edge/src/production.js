// Production Hub — execution state in D1 (PH-1 · D-081, D-083, D-093, D-104 · 13 §7, §14, §15).
//
// Graphic owns the execution state (D-104). Every press is one D1 batch (CC-1):
// audit event + outbox rows + state update, all conditional on the version the
// server read, so a concurrent change makes the whole press a no-op (CC-3).
// request_id makes a repeated press return the first answer (CC-2).
// Notion is written later from prod_outbox (PH-2) — the button never waits for it.
//
// D-107: every query is served by a primary key or index (checked in tests);
// "my work" reads only the caller's open tasks; history loads 20 at a time on demand.

export class ProdError extends Error {
  constructor(status, code, msg, extra) { super(msg); this.status = status; this.code = code; this.extra = extra; }
}

export const OPEN_STATES = ['queued', 'active', 'blocked', 'in_review', 'revision'];
const BLOCK_REASONS = ['brief', 'client_file', 'pm_answer', 'other'];
const UNDO_MS = 5 * 60000;

// Notion `Production Stage` mirror values (D-098, written by the outbox in PH-2).
export const STAGE = { queued: 'Queued', active: 'In Progress', blocked: 'Waiting Info', in_review: 'In Review',
  revision: 'Revision', approved: 'Approved', delivered: 'Delivered', closed: 'Closed' };

// who: assignee = the graphic the task is assigned to · reviewer / traffic = lists in prod_config.
const ACTIONS = {
  start:     { from: ['queued', 'revision'], who: ['assignee'], to: () => 'active' },
  requeue:   { from: ['active'], who: ['assignee'], to: () => 'queued' },                       // ⋯ คืนเข้าคิว
  wait_info: { from: ['queued', 'active', 'revision'], who: ['assignee'], to: () => 'blocked' },  // รอข้อมูล (13 §7.4a)
  info_sent: { from: ['blocked'], who: ['assignee', 'traffic'], to: ex => ex.blocked_from || 'queued' },
  submit:    { from: ['active', 'revision'], who: ['assignee'], to: (ex, b) => (b.mode === 'direct' ? 'approved' : 'in_review') },
  approve:   { from: ['in_review'], who: ['reviewer'], to: () => 'approved' },
  revise:    { from: ['in_review'], who: ['reviewer'], to: () => 'revision' },
  reopen:    { from: ['approved'], who: ['traffic'], to: () => 'revision' },                     // CPI-2 / PM after approval
  deliver:   { from: ['approved'], who: ['traffic'], to: () => 'delivered' },                    // D-082: PM confirms delivery
  unapprove: { from: ['approved'], who: ['reviewer'], to: () => 'in_review' }                    // PH-4: undo my approve (5 min)
};

const EXEC_COLS = 'task_id, member_id, state, blocked_from, must_review, review_round, client_round, version, first_started_at, last_submitted_at, updated_at';

function clean(s, max) { return s == null ? null : String(s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) || null; }
function idOk(s) { return typeof s === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(s); }

export async function rolesOf(db, memberId) {
  const rows = (await db.prepare("SELECT key, value FROM prod_config WHERE key IN ('role.reviewer', 'role.traffic')").all()).results || [];
  const has = k => { const r = rows.find(x => x.key === k); return !!r && r.value.split(',').map(s => s.trim()).indexOf(memberId) !== -1; };
  return { reviewer: has('role.reviewer'), traffic: has('role.traffic') };
}

// D-123: a PM works only on jobs of their own projects ("PM - <nickname>" in the project's Owner, the
// same rule as the LINE confirm button). null = every project: COO / CEO (Executive in Task Hub) and
// the Traffic people in prod_config 'role.traffic_all', who stand in when a PM is away.
// '' = no nickname known → nothing. The scope is remembered (written only when it changes) so that
// push messages go to the PM who owns the job (prodnotify.js).
export async function pmScope(db, me) {
  const key = 'pm.scope.' + me.memberId;
  const rows = (await db.prepare("SELECT key, value FROM prod_config WHERE key IN ('role.traffic_all', ?)").bind(key).all()).results || [];
  const val = k => { const r = rows.find(x => x.key === k); return r ? r.value : ''; };
  const all = !!me.exec || val('role.traffic_all').split(',').map(s => s.trim()).indexOf(me.memberId) !== -1;
  const name = String(me.name || '').trim();
  const scope = all ? null : name ? 'PM - ' + name : '';
  const keep = all ? 'all' : scope;
  if (keep && val(key) !== keep) {
    await db.prepare('INSERT INTO prod_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, keep).run();
  }
  return scope;
}
// SQL condition for that scope; a project may have several owners ("PM - A, PM - B").
export function ownSql(scope, col) {
  if (scope === null) return { sql: '', args: [] };
  if (!scope) return { sql: ' AND 0', args: [] };
  return { sql: ` AND instr(', ' || COALESCE(${col}, '') || ', ', ', ' || ? || ', ') > 0`, args: [scope] };
}
// Which of these jobs may this person decide on? (checked again at the press, not only in the list)
export async function ownIds(db, scope, ids) {
  if (scope === null || !ids.length) return new Set(ids);
  const own = ownSql(scope, "COALESCE(NULLIF(c.pm, ''), p.pm)"), ph = ids.map(() => '?').join(', ');
  const rows = (await db.prepare(`SELECT e.task_id FROM prod_execution e LEFT JOIN prod_task_cache c ON c.task_id = e.task_id
    LEFT JOIN prod_capture p ON p.task_id = e.task_id WHERE e.task_id IN (${ph})${own.sql}`).bind(...ids, ...own.args).all()).results || [];
  return new Set(rows.map(r => r.task_id));
}
// A PM's single presses on a job ("ลูกค้าขอแก้", "ได้ข้อมูลแล้ว", deliver); the graphic's own presses pass.
export async function requireOwnJob(db, me, body) {
  if (['deliver', 'reopen', 'info_sent'].indexOf(body && body.action) === -1 || !idOk(body.taskId)) return;
  const ex = await readExec(db, body.taskId);
  if (!ex || ex.member_id === me.memberId) return;
  if (!(await ownIds(db, await pmScope(db, me), [body.taskId])).has(body.taskId)) {
    throw new ProdError(403, 'NOT_OWNER', 'งานนี้อยู่ในโปรเจกต์ของ PM คนอื่น');
  }
}

async function readExec(db, taskId) {
  return db.prepare(`SELECT ${EXEC_COLS} FROM prod_execution WHERE task_id = ?`).bind(taskId).first();
}

function view(ex) {
  return { taskId: ex.task_id, state: ex.state, version: ex.version, reviewRound: ex.review_round, clientRound: ex.client_round,
    mustReview: !!ex.must_review, blockedFrom: ex.blocked_from || null, firstStartedAt: ex.first_started_at,
    lastSubmittedAt: ex.last_submitted_at, updatedAt: ex.updated_at };
}

// Outbox row inserted only if the task is still at the version we read.
export function outboxStmt(db, requestId, kind, taskId, version, payload, now) {
  return db.prepare(`INSERT INTO prod_outbox (event_id, kind, task_id, seq, payload_json, next_at)
    SELECT ?, ?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM prod_outbox WHERE task_id = ?), ?, ?
    WHERE EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`)
    .bind(requestId + ':' + kind, kind, taskId, taskId, JSON.stringify(payload), now, taskId, version);
}

async function replay(db, requestId) {
  const ev = await db.prepare('SELECT task_id, to_state, version FROM prod_events WHERE request_id = ?').bind(requestId).first();
  if (!ev) return null;
  const ex = await readExec(db, ev.task_id);
  return Object.assign(view(ex), { replay: true });
}

// The one write path for a graphic / reviewer / traffic press.
export async function transition(db, actorId, body, now, opt) {
  const ovr = opt && opt.override;   // PH-9: someone changing the job for its graphic (role + reason checked in override())
  const { requestId, taskId, action } = body;
  if (!idOk(requestId)) throw new ProdError(400, 'VALIDATION', 'requestId ไม่ถูกต้อง');
  if (!idOk(taskId)) throw new ProdError(400, 'VALIDATION', 'taskId ไม่ถูกต้อง');
  const spec = ACTIONS[action];
  if (!spec) throw new ProdError(400, 'VALIDATION', 'ไม่รู้จักคำสั่งนี้');

  const again = await replay(db, requestId);
  if (again) return again;

  const ex = await readExec(db, taskId);
  if (!ex) throw new ProdError(404, 'NOT_FOUND', 'ไม่พบงานนี้ในระบบผลิต');
  const roles = (spec.who.indexOf('reviewer') !== -1 || spec.who.indexOf('traffic') !== -1) ? await rolesOf(db, actorId) : {};
  const isAssignee = ex.member_id === actorId;
  const allowed = spec.who.some(w => (w === 'assignee' ? isAssignee : roles[w]));
  if (!allowed && !ovr) {
    if (spec.who.length === 1 && spec.who[0] === 'assignee') throw new ProdError(409, 'REASSIGNED', 'งานนี้ย้ายไปให้คนอื่นแล้ว');
    throw new ProdError(403, 'FORBIDDEN', spec.who[0] === 'reviewer' ? 'เฉพาะผู้ตรวจที่ได้รับสิทธิ์' : 'ไม่มีสิทธิ์ทำรายการนี้');
  }
  if (body.version != null && Number(body.version) !== ex.version) {
    throw new ProdError(409, 'CONFLICT', 'มีการเปลี่ยนแปลง โหลดใหม่', { current: view(ex) });
  }
  if (spec.from.indexOf(ex.state) === -1) {
    if ((action === 'approve' || action === 'revise') && (ex.state === 'approved' || ex.state === 'revision' || ex.state === 'delivered')) {
      const last = await db.prepare("SELECT type, at FROM prod_events WHERE task_id = ? AND type IN ('approve', 'revise') ORDER BY id DESC LIMIT 1").bind(taskId).first();
      const when = last ? new Date(last.at + 7 * 3600000).toISOString().slice(11, 16) : '';
      throw new ProdError(409, 'ALREADY_DECIDED', last ? 'งานนี้ตรวจแล้ว (' + (last.type === 'approve' ? 'อนุมัติ' : 'ขอแก้') + ' ' + when + ')' : 'งานนี้ตรวจแล้ว', { current: view(ex) });
    }
    throw new ProdError(409, 'BAD_STATE', 'ทำรายการนี้กับงานในสถานะนี้ไม่ได้', { current: view(ex) });
  }
  if (action === 'submit' && body.mode === 'direct' && ex.must_review) {
    throw new ProdError(409, 'MUST_REVIEW', 'งานนี้ PM ตั้งให้ต้องส่งตรวจ');
  }
  if (action === 'unapprove') {  // only my own approve, the last thing that happened, within 5 minutes
    const last = await db.prepare('SELECT type, actor_id, at FROM prod_events WHERE task_id = ? ORDER BY id DESC LIMIT 1').bind(taskId).first();
    if (!last || last.type !== 'approve' || last.actor_id !== actorId || now - last.at > UNDO_MS) {
      throw new ProdError(409, 'UNDO_EXPIRED', 'ยกเลิกไม่ได้แล้ว (เกิน 5 นาที หรือมีการเปลี่ยนแปลงต่อ)');
    }
  }
  if (action === 'wait_info' && BLOCK_REASONS.indexOf(body.reason) === -1) {
    throw new ProdError(400, 'VALIDATION', 'เลือกว่ารอข้อมูลอะไร');
  }

  const to = spec.to(ex, body);
  const v = ex.version, v2 = v + 1;
  const n = {
    state: to,
    blocked_from: action === 'wait_info' ? ex.state : null,
    review_round: ex.review_round + (action === 'submit' && to === 'in_review' ? 1 : 0),
    client_round: ex.client_round + (action === 'reopen' ? 1 : 0),
    first_started_at: ex.first_started_at || (to === 'active' ? now : null),
    last_submitted_at: action === 'submit' ? now : ex.last_submitted_at
  };
  const note = clean(body.note || body.feedback, 1000);
  const payload = { mode: action === 'submit' ? (to === 'approved' ? 'self_approved' : 'review') : undefined,
    round: action === 'submit' || action === 'approve' || action === 'revise' || action === 'unapprove' ? (to === 'in_review' ? n.review_round : ex.review_round) : undefined,
    deliverable: clean(body.deliverableUrl, 500) || undefined, note: note || undefined,
    feedbackInChat: action === 'revise' && !note ? true : undefined,
    override: ovr ? { reason: clean(ovr.reason, 300), by: clean(ovr.by, 40) || undefined } : undefined };

  const stmts = [
    db.prepare(`INSERT INTO prod_events (request_id, task_id, actor_id, type, from_state, to_state, reason, payload_json, version, at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`)
      .bind(requestId, taskId, actorId, action, ex.state, to, ovr ? 'override' : clean(body.reason, 40), JSON.stringify(payload), v2, now, taskId, v),
    outboxStmt(db, requestId, 'stage', taskId, v, { stage: STAGE[to] }, now)
  ];
  if (to === 'active' && !ex.first_started_at) stmts.push(outboxStmt(db, requestId, 'lifecycle', taskId, v, { status: 'In progress', source: 'production_hub' }, now));
  if (action === 'deliver') stmts.push(outboxStmt(db, requestId, 'lifecycle', taskId, v, { status: 'Done', source: 'production_hub', by: actorId }, now));
  const notifyTo = { submit: to === 'in_review' ? 'reviewers' : 'pm', approve: 'assignee', revise: 'assignee', wait_info: 'pm', info_sent: 'assignee', reopen: 'assignee' }[action];
  // Override: the graphic is told who changed their job and why; the CD still gets the card on submit;
  // nobody else is told (the PM / traffic did it themselves).
  if (ovr) stmts.push(outboxStmt(db, requestId + ':ovr', 'notify', taskId, v, { event: 'override', to: 'assignee', action, by: clean(ovr.by, 40) || '', reason: clean(ovr.reason, 300) }, now));
  if (notifyTo && (!ovr || notifyTo === 'reviewers')) stmts.push(outboxStmt(db, requestId, 'notify', taskId, v, { event: action, to: notifyTo, round: payload.round, reason: body.reason || undefined }, now));
  if (action === 'wait_info') {
    stmts.push(db.prepare(`INSERT INTO prod_blockers (task_id, reason_code, note, opened_by, opened_at)
      SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`)
      .bind(taskId, body.reason, note, actorId, now, taskId, v));
  }
  if (action === 'info_sent') {
    stmts.push(db.prepare(`UPDATE prod_blockers SET closed_by = ?, closed_at = ? WHERE task_id = ? AND closed_at IS NULL
      AND EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`).bind(actorId, now, taskId, taskId, v));
  }
  // Last: the state itself. Everything above was conditional on the same version.
  stmts.push(db.prepare(`UPDATE prod_execution SET state = ?, blocked_from = ?, review_round = ?, client_round = ?, first_started_at = ?,
    last_submitted_at = ?, version = ?, updated_at = ? WHERE task_id = ? AND version = ?`)
    .bind(n.state, n.blocked_from, n.review_round, n.client_round, n.first_started_at, n.last_submitted_at, v2, now, taskId, v));

  let res;
  try { res = await db.batch(stmts); }
  catch (e) {
    if (/UNIQUE/i.test(String(e && e.message))) { const r = await replay(db, requestId); if (r) return r; } // same press arrived twice
    throw e;
  }
  const changed = res[res.length - 1] && res[res.length - 1].meta && res[res.length - 1].meta.changes === 1;
  if (!changed) {
    const cur = await readExec(db, taskId);
    if (cur && cur.member_id !== ex.member_id && isAssignee) throw new ProdError(409, 'REASSIGNED', 'งานนี้ย้ายไปให้คนอื่นแล้ว');
    throw new ProdError(409, 'CONFLICT', 'มีการเปลี่ยนแปลง โหลดใหม่', { current: cur ? view(cur) : null });
  }
  return view(Object.assign({}, ex, n, { version: v2, updated_at: now }));
}

// New assignment or move to another graphic (from the Notion sync in PH-2 / Capacity Board invalidate).
// Rounds and state are kept on a move (13 §7.4b): the round belongs to the task, not the person.
// quiet: the first full sync seeds existing work without telling anyone (PH-2).
// A task that was closed (graphic removed in Notion) and is assigned again starts over in the queue.
export async function assign(db, { requestId, taskId, memberId, actorId, mustReview, note, quiet }, now) {
  if (!idOk(requestId) || !idOk(taskId) || !idOk(memberId)) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  const again = await replay(db, requestId);
  if (again) return again;
  const ex = await readExec(db, taskId);
  const mr = mustReview ? 1 : 0;
  if (!ex) {
    await db.batch([
      db.prepare(`INSERT INTO prod_execution (task_id, member_id, state, must_review, version, updated_at) VALUES (?, ?, 'queued', ?, 1, ?)`)
        .bind(taskId, memberId, mr, now),
      db.prepare(`INSERT INTO prod_events (request_id, task_id, actor_id, type, to_state, payload_json, version, at) VALUES (?, ?, ?, 'assign', 'queued', ?, 1, ?)`)
        .bind(requestId, taskId, actorId, JSON.stringify({ to: memberId, note: clean(note, 500) || undefined }), now),
      ...(quiet ? [] : [outboxStmt(db, requestId, 'notify', taskId, 1, { event: 'assign', to: 'assignee' }, now)]),
      outboxStmt(db, requestId, 'stage', taskId, 1, { stage: STAGE.queued }, now)
    ]);
    return view(await readExec(db, taskId));
  }
  const reopen = ex.state === 'closed';
  if (!reopen && ex.member_id === memberId && ex.must_review === mr) return view(ex);
  const v = ex.version, v2 = v + 1;
  const type = reopen ? 'reassign' : ex.member_id === memberId ? 'set_review' : 'reassign';
  const state = reopen ? 'queued' : ex.state;
  const stmts = [
    db.prepare(`INSERT INTO prod_events (request_id, task_id, actor_id, type, from_state, to_state, payload_json, version, at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`)
      .bind(requestId, taskId, actorId, type, ex.state, state,
        JSON.stringify({ from: ex.member_id, to: memberId, mustReview: !!mr, note: clean(note, 500) || undefined }), v2, now, taskId, v)
  ];
  if (type === 'reassign' && !quiet) stmts.push(outboxStmt(db, requestId, 'notify', taskId, v, { event: 'reassign', to: 'assignee', from: ex.member_id }, now));
  if (reopen) stmts.push(outboxStmt(db, requestId, 'stage', taskId, v, { stage: STAGE.queued }, now));
  stmts.push(db.prepare('UPDATE prod_execution SET member_id = ?, must_review = ?, state = ?, blocked_from = NULL, version = ?, updated_at = ? WHERE task_id = ? AND version = ?')
    .bind(memberId, mr, state, v2, now, taskId, v));
  const res = await db.batch(stmts);
  if (!(res[res.length - 1].meta && res[res.length - 1].meta.changes === 1)) throw new ProdError(409, 'CONFLICT', 'มีการเปลี่ยนแปลง โหลดใหม่');
  return view(await readExec(db, taskId));
}

// PH-10 (CC-5 ②): the graphic pressed Start, then the live check found the job had already been moved
// to someone else in Notion. The move keeps state (§7.4b), which would hand the new graphic a job marked
// "กำลังทำ" that nobody started: put it back in their queue, recorded as reassigned_before_start
// (that start is not working time for anyone).
export async function requeueMovedStart(db, { requestId, taskId }, now) {
  if (!idOk(requestId) || !idOk(taskId)) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  const ex = await readExec(db, taskId);
  if (!ex || ex.state !== 'active') return ex ? view(ex) : null;
  const v = ex.version, v2 = v + 1;
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO prod_events (request_id, task_id, actor_id, type, from_state, to_state, reason, version, at)
      SELECT ?, ?, 'notion', 'reassigned_before_start', 'active', 'queued', 'moved_in_notion', ?, ? WHERE EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`)
      .bind(requestId, taskId, v2, now, taskId, v),
    outboxStmt(db, requestId, 'stage', taskId, v, { stage: STAGE.queued }, now),
    db.prepare("UPDATE prod_execution SET state = 'queued', version = ?, updated_at = ? WHERE task_id = ? AND version = ?").bind(v2, now, taskId, v)
  ]);
  return view(await readExec(db, taskId));
}

// PH-9 (13 §16, D-122): override — COO / CEO / PM / Traffic change a job's state for its graphic when
// the graphic cannot press (forgot, on leave, pressed the wrong job). A reason is required; the event
// carries the real presser and reason = 'override' (counted for the pilot metric §18.5).
// Only the moves that make sense from the state the job is in now:
export const OVERRIDE = { active: ['requeue', 'wait_info', 'submit'], revision: ['wait_info', 'submit'], queued: ['wait_info'], blocked: ['info_sent'] };
export async function override(db, actor, body, now) {
  const { requestId, taskId, memberId, action } = body || {};
  const reason = clean(body && body.reason, 300);
  if (!idOk(requestId) || !idOk(taskId) || !idOk(memberId)) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  if (!reason || reason.length < 3) throw new ProdError(400, 'VALIDATION', 'พิมพ์เหตุผลก่อนบันทึก');
  const again = await replay(db, requestId);
  if (again) return again;
  const ex = await readExec(db, taskId);
  if (!ex) throw new ProdError(404, 'NOT_FOUND', 'ไม่พบงานนี้ในระบบผลิต');
  if (ex.member_id !== memberId) throw new ProdError(409, 'REASSIGNED', 'งานนี้ย้ายไปให้คนอื่นแล้ว');
  if (ex.member_id === actor.memberId) throw new ProdError(409, 'OWN_JOB', 'งานของคุณเอง กดที่ "งานของฉัน" ได้เลย');
  if ((OVERRIDE[ex.state] || []).indexOf(action) === -1) throw new ProdError(409, 'BAD_STATE', 'งานนี้เปลี่ยนเป็นสถานะนี้ไม่ได้แล้ว โหลดใหม่', { current: view(ex) });
  const b = { requestId, taskId, action, version: body.version };
  if (action === 'wait_info') Object.assign(b, { reason: 'other', note: reason });
  if (action === 'submit') b.mode = 'review';   // an override always goes to the CD, never "done without review"
  return transition(db, actor.memberId, b, now, { override: { reason, by: actor.name } });
}

// Notion changed under us (PH-2 sync): Done there = delivered here; graphic removed or page
// deleted = closed. Recorded as a system event; Status is not written back (it came from Notion).
export async function closeExternal(db, { requestId, taskId, to, reason }, now) {
  if (!idOk(requestId) || !idOk(taskId) || (to !== 'delivered' && to !== 'closed')) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  const ex = await readExec(db, taskId);
  if (!ex || ex.state === 'delivered' || ex.state === 'closed') return ex ? view(ex) : null;
  const v = ex.version, v2 = v + 1;
  const res = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO prod_events (request_id, task_id, actor_id, type, from_state, to_state, reason, version, at)
      SELECT ?, ?, 'notion', 'external_close', ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`)
      .bind(requestId, taskId, ex.state, to, clean(reason, 40), v2, now, taskId, v),
    outboxStmt(db, requestId, 'stage', taskId, v, { stage: STAGE[to] }, now),
    db.prepare(`UPDATE prod_blockers SET closed_by = 'notion', closed_at = ? WHERE task_id = ? AND closed_at IS NULL
      AND EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`).bind(now, taskId, taskId, v),
    db.prepare('UPDATE prod_execution SET state = ?, blocked_from = NULL, version = ?, updated_at = ? WHERE task_id = ? AND version = ?')
      .bind(to, v2, now, taskId, v)
  ]);
  if (!(res[res.length - 1].meta && res[res.length - 1].meta.changes === 1)) throw new ProdError(409, 'CONFLICT', 'มีการเปลี่ยนแปลง โหลดใหม่');
  return view(await readExec(db, taskId));
}

// D-108: PM / traffic confirms that an old job the graphic marked "เสร็จแล้ว" is delivered.
// Works from any open state (the job never went through review here); Notion gets Done
// (D-082: only a PM confirmation sets Done) and Production Stage = Delivered.
export async function deliverOld(db, { requestId, taskId, actorId }, now) {
  if (!idOk(requestId) || !idOk(taskId)) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  const again = await replay(db, requestId);
  if (again) return again;
  const ex = await readExec(db, taskId);
  if (!ex) throw new ProdError(404, 'NOT_FOUND', 'ไม่พบงานนี้ในระบบผลิต');
  if (ex.state === 'delivered' || ex.state === 'closed') return view(ex);
  const v = ex.version, v2 = v + 1;
  const res = await db.batch([
    db.prepare(`INSERT INTO prod_events (request_id, task_id, actor_id, type, from_state, to_state, reason, version, at)
      SELECT ?, ?, ?, 'cleanup_deliver', ?, 'delivered', 'old_job', ?, ? WHERE EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`)
      .bind(requestId, taskId, actorId, ex.state, v2, now, taskId, v),
    outboxStmt(db, requestId, 'lifecycle', taskId, v, { status: 'Done', source: 'production_hub', by: actorId }, now),
    outboxStmt(db, requestId, 'stage', taskId, v, { stage: STAGE.delivered }, now),
    db.prepare(`UPDATE prod_blockers SET closed_by = ?, closed_at = ? WHERE task_id = ? AND closed_at IS NULL
      AND EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`).bind(actorId, now, taskId, taskId, v),
    db.prepare("UPDATE prod_execution SET state = 'delivered', blocked_from = NULL, version = ?, updated_at = ? WHERE task_id = ? AND version = ?")
      .bind(v2, now, taskId, v)
  ]);
  if (!(res[res.length - 1].meta && res[res.length - 1].meta.changes === 1)) throw new ProdError(409, 'CONFLICT', 'มีการเปลี่ยนแปลง โหลดใหม่');
  return view(await readExec(db, taskId));
}

// D-109: the PM did not confirm a "+ งานแทรก" — the job leaves the graphic now; Notion
// `Graphic Assignee` is cleared through the outbox, so the job waits in the Capacity Board
// queue where the PM deletes or reassigns it (nothing is deleted here).
export async function rejectCapture(db, { requestId, taskId, actorId }, now) {
  if (!idOk(requestId) || !idOk(taskId)) throw new ProdError(400, 'VALIDATION', 'ข้อมูลไม่ครบ');
  const again = await replay(db, requestId);
  if (again) return again;
  const ex = await readExec(db, taskId);
  if (!ex) throw new ProdError(404, 'NOT_FOUND', 'ไม่พบงานนี้ในระบบผลิต');
  if (ex.state === 'delivered' || ex.state === 'closed') return view(ex);
  const v = ex.version, v2 = v + 1;
  const res = await db.batch([
    db.prepare(`INSERT INTO prod_events (request_id, task_id, actor_id, type, from_state, to_state, reason, version, at)
      SELECT ?, ?, ?, 'capture_reject', ?, 'closed', 'pm_not_confirmed', ?, ? WHERE EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`)
      .bind(requestId, taskId, actorId, ex.state, v2, now, taskId, v),
    outboxStmt(db, requestId, 'unassign', taskId, v, { by: actorId }, now),
    db.prepare(`UPDATE prod_blockers SET closed_by = ?, closed_at = ? WHERE task_id = ? AND closed_at IS NULL
      AND EXISTS (SELECT 1 FROM prod_execution WHERE task_id = ? AND version = ?)`).bind(actorId, now, taskId, taskId, v),
    db.prepare("UPDATE prod_execution SET state = 'closed', blocked_from = NULL, version = ?, updated_at = ? WHERE task_id = ? AND version = ?")
      .bind(v2, now, taskId, v)
  ]);
  if (!(res[res.length - 1].meta && res[res.length - 1].meta.changes === 1)) throw new ProdError(409, 'CONFLICT', 'มีการเปลี่ยนแปลง โหลดใหม่');
  return view(await readExec(db, taskId));
}

// D-108: PM / traffic accepted the date the graphic proposed — Notion `Due Date` via the outbox.
export async function setDue(db, { requestId, taskId, due }, now) {
  if (!idOk(requestId) || !idOk(taskId) || !/^\d{4}-\d{2}-\d{2}$/.test(String(due))) throw new ProdError(400, 'VALIDATION', 'วันที่ไม่ถูกต้อง');
  const ex = await readExec(db, taskId);
  if (!ex) throw new ProdError(404, 'NOT_FOUND', 'ไม่พบงานนี้ในระบบผลิต');
  const res = await db.batch([outboxStmt(db, requestId, 'due', taskId, ex.version, { due }, now)]);
  if (!(res[0].meta && res[0].meta.changes === 1)) throw new ProdError(409, 'CONFLICT', 'มีการเปลี่ยนแปลง โหลดใหม่');
}

// "My work": only the caller's open tasks (FE-1) — about 5–15 rows.
export async function myWork(db, memberId) {
  const ph = OPEN_STATES.map(() => '?').join(', ');
  const rows = (await db.prepare(`SELECT ${EXEC_COLS} FROM prod_execution WHERE member_id = ? AND state IN (${ph}) ORDER BY updated_at DESC LIMIT 100`)
    .bind(memberId, ...OPEN_STATES).all()).results || [];
  return { tasks: rows.map(view) };
}

// History of one task, 20 events per page, newest first (FE-6). Assignee, reviewer or traffic only.
export async function history(db, memberId, body) {
  if (!idOk(body.taskId)) throw new ProdError(400, 'VALIDATION', 'taskId ไม่ถูกต้อง');
  const ex = await readExec(db, body.taskId);
  if (!ex) throw new ProdError(404, 'NOT_FOUND', 'ไม่พบงานนี้ในระบบผลิต');
  if (ex.member_id !== memberId) {
    const r = await rolesOf(db, memberId);
    if (!r.reviewer && !r.traffic) throw new ProdError(403, 'FORBIDDEN', 'ไม่มีสิทธิ์ดูประวัติงานนี้');
  }
  const before = Number.isInteger(body.before) && body.before > 0 ? body.before : Number.MAX_SAFE_INTEGER;
  const rows = (await db.prepare(`SELECT id, type, from_state, to_state, reason, payload_json, actor_id, at FROM prod_events
    WHERE task_id = ? AND id < ? ORDER BY id DESC LIMIT 20`).bind(body.taskId, before).all()).results || [];
  return { events: rows.map(r => ({ id: r.id, type: r.type, from: r.from_state, to: r.to_state, reason: r.reason,
    detail: r.payload_json ? JSON.parse(r.payload_json) : null, by: r.actor_id, at: r.at })),
    more: rows.length === 20 ? rows[rows.length - 1].id : null };
}
