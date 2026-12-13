// ============================================================
// Permissions — server-side authorization. UI filters are views only.
// Role -> permission table lives in Config (PERMISSIONS). ADR-014.
// ============================================================

var Permissions = (function () {
  function has(p, perm) { return !!(p.permissions && p.permissions[perm]); }

  function related(p, t) {
    return t.ownerId === p.memberId || t.createdById === p.memberId || t.assignedById === p.memberId;
  }

  // Inbox of others is visible only to triage roles (Review §3).
  function canSeeTask(p, t) {
    if (has(p, 'task.read.all')) return true;
    if (related(p, t)) return true;
    return t.status === STATUS.INBOX && !t.ownerId && has(p, 'inbox.triage');
  }

  function canWrite(p, t) {
    if (has(p, 'task.write.all')) return true;
    if (related(p, t)) return true;
    return t.status === STATUS.INBOX && !t.ownerId && has(p, 'inbox.triage');
  }

  function canAssign(p, t, newOwnerId) {
    if (has(p, 'task.assign.any')) return true;
    // Triage = giving an owner to an ownerless Inbox task (Manager + Executive, D-069).
    if (t.status === STATUS.INBOX && !t.ownerId && has(p, 'inbox.triage')) return true;
    return canWrite(p, t) && (newOwnerId === p.memberId || t.createdById === p.memberId || t.assignedById === p.memberId);
  }

  // Only the verified current Owner. No role may acknowledge for others.
  function canAcknowledge(p, t) {
    return !!t.ownerId && t.ownerId === p.memberId;
  }

  function assertSee(p, t) { if (!canSeeTask(p, t)) throw apiError('NOT_FOUND', 'ไม่พบงานนี้'); }
  function assertWrite(p, t) { if (!canWrite(p, t)) throw apiError('FORBIDDEN', 'ไม่มีสิทธิ์แก้ไขงานนี้'); }

  return { has: has, related: related, canSeeTask: canSeeTask, canWrite: canWrite, canAssign: canAssign,
    canAcknowledge: canAcknowledge, assertSee: assertSee, assertWrite: assertWrite };
})();
