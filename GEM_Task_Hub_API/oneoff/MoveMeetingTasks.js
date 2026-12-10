// One-off tool (not part of dist/TaskHubAPI.gs).
// Moves follow-ups that the "ให้ AI อ่าน" tab created under the wrong person
// (the one who pressed create) to the person they belong to, in one go.
//
// How to use, in the Task Hub API Apps Script project:
//   1. + (Add a file) -> Script -> name it MoveMeetingTasks -> paste this file.
//   2. Check MOVE_FROM / MOVE_TO / MOVE_SINCE_HOURS below.
//   3. Run previewMoveMeetingTasks -> read the list in the Execution log.
//   4. Run moveMeetingTasks. Stops itself before the 6 min limit: run again
//      until it says "เหลือ 0".
//   5. Delete this file.
// Each move goes through the normal assignTask path (permissions, history log,
// assigned-by, the assignee's acknowledgement and phone notification).
// No deployment / new version is needed.

var MOVE_FROM = 'ชัย';          // nickname of the person who pressed create
var MOVE_TO = 'ยู้';            // nickname of the person the work belongs to
var MOVE_SINCE_HOURS = 48;     // only tasks created within this many hours

function moveMember_(nick) {
  var want = String(nick).trim();
  var hits = Principal.listActiveMembers().filter(function (m) { return String(m.nickname || '').trim() === want; });
  if (hits.length !== 1) throw new Error('หาชื่อ "' + want + '" ได้ ' + hits.length + ' คน (ต้องเจอ 1 คนพอดี)');
  return hits[0];
}

function moveCandidates_(fromId) {
  var since = Date.now() - MOVE_SINCE_HOURS * 3600 * 1000;
  return TaskService.workingSet().filter(function (t) {
    return !Rules.isClosed(t) && t.ownerId === fromId && t.createdById === fromId &&
      /^จากประชุม/.test(t.context || '') && Date.parse(t.createdAt || '') >= since;
  });
}

function previewMoveMeetingTasks() {
  var from = moveMember_(MOVE_FROM), to = moveMember_(MOVE_TO);
  var list = moveCandidates_(from.id);
  var lines = list.map(function (t) { return t.taskId + '  ' + t.subject; });
  var out = 'จะย้าย ' + list.length + ' งาน จาก ' + from.nickname + ' ไป ' + to.nickname + '\n' + lines.join('\n');
  console.log(out);
  return out;
}

function moveMeetingTasks() {
  var started = Date.now();
  var from = moveMember_(MOVE_FROM), to = moveMember_(MOVE_TO);
  var p = Principal.resolve(from.id);
  p.via = 'session';
  var list = moveCandidates_(from.id);
  var moved = 0, failed = [];
  for (var i = 0; i < list.length; i++) {
    if (Date.now() - started > 4.5 * 60 * 1000) break;
    var t = list[i];
    var requestId = 'move-' + t.pageId.replace(/-/g, '').slice(0, 32) + '-' + to.id.replace(/-/g, '').slice(0, 8);
    try {
      TaskService.handle(p, { action: 'assignTask', requestId: requestId,
        data: { taskId: t.taskId, ownerId: to.id, expectedVersion: t.version } });
      moved++;
    } catch (e) {
      failed.push(t.taskId + ': ' + (e && e.message || e));
    }
  }
  var left = moveCandidates_(from.id).length;
  var out = 'ย้ายแล้ว ' + moved + ' งาน ไป ' + to.nickname + ' · เหลือ ' + left +
    (left ? ' (กด Run moveMeetingTasks อีกครั้ง)' : '') + (failed.length ? '\nไม่สำเร็จ:\n' + failed.join('\n') : '');
  console.log(out);
  return out;
}
