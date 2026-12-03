// ============================================================
// Insights — PURE functions for the Morning Board "7 days ahead" strip
// and the CEO/COO "ภาพรวมทีม" tab. No GAS services, no I/O.
// Spec: docs/superpowers/specs/2026-12-03-task-hub-board-insights-design.md
// All dates are Bangkok calendar dates 'YYYY-MM-DD'; weeks start Monday.
// ============================================================

var Insights = (function () {
  var HOUR_MS = 3600000;

  // Calendar day a Notion date value falls on (date-only kept as is).
  function dayOf(v, cfg) {
    if (!v) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    return Rules.localDate(v, cfg);
  }

  function weekStart(dateStr) {
    var dow = new Date(dateStr + 'T00:00:00Z').getUTCDay(); // 0 Sun .. 6 Sat
    return Rules.addDays(dateStr, -((dow + 6) % 7));
  }

  // When a closed task was closed: Closed At, else best available guess.
  function closedAt(t) { return t.closedAt || t.lastHubWrite || t.lastEditedTime || null; }

  function pct(n, d) { return d ? Math.round((n / d) * 100) : null; }

  function openTasks(tasks) { return tasks.filter(function (t) { return !Rules.isClosed(t); }); }

  // ---------- 7 days ahead ----------

  // Per day: due / followUp counts and total distinct tasks. Overdue and
  // past follow-ups are left to the cards.
  function dayBuckets(tasks, days, cfg) {
    var idx = {};
    days.forEach(function (d, i) { idx[d] = i; });
    var out = days.map(function (d) { return { date: d, due: 0, followUp: 0, total: 0 }; });
    tasks.forEach(function (t) {
      var dd = dayOf(t.dueDate, cfg), fd = dayOf(t.followUpDate, cfg);
      var hit = {};
      if (dd in idx) { out[idx[dd]].due++; hit[dd] = 1; }
      if (fd in idx) { out[idx[fd]].followUp++; hit[fd] = 1; }
      Object.keys(hit).forEach(function (d) { out[idx[d]].total++; });
    });
    return out;
  }

  function nextDays(now, cfg) {
    var today = Rules.localDate(now, cfg);
    var days = [];
    for (var i = 0; i < 7; i++) days.push(Rules.addDays(today, i));
    return days;
  }

  // tasks: already filtered to what the caller may see.
  // Returns { days:[{date, mine, team}], threshold }; team is null unless
  // includeTeam. team.busiest = the owner with the most tasks that day.
  function upcoming(tasks, now, cfg, meId, includeTeam, names) {
    var days = nextDays(now, cfg);
    var open = openTasks(tasks);
    var mine = dayBuckets(open.filter(function (t) { return t.ownerId === meId; }), days, cfg);
    var team = null, perOwner = {};
    if (includeTeam) {
      team = dayBuckets(open, days, cfg);
      var owners = {};
      open.forEach(function (t) { if (t.ownerId) (owners[t.ownerId] = owners[t.ownerId] || []).push(t); });
      Object.keys(owners).forEach(function (id) { perOwner[id] = dayBuckets(owners[id], days, cfg); });
    }
    return {
      threshold: cfg.BUSY_DAY_THRESHOLD,
      days: days.map(function (d, i) {
        var row = { date: d, mine: strip(mine[i]), team: null };
        if (team) {
          var best = null;
          Object.keys(perOwner).forEach(function (id) {
            var n = perOwner[id][i].total;
            if (n && (!best || n > best.total)) best = { memberId: id, name: (names && names[id]) || '', total: n };
          });
          row.team = strip(team[i]);
          row.team.busiest = best;
        }
        return row;
      })
    };
  }

  function strip(b) { return { due: b.due, followUp: b.followUp, total: b.total }; }

  // Max tasks on any single day of the next 7, for one owner.
  function busiestDay(ownerTasks, now, cfg) {
    return dayBuckets(ownerTasks, nextDays(now, cfg), cfg).reduce(function (m, b) { return Math.max(m, b.total); }, 0);
  }

  // ---------- scorecard ----------

  function weeks(now, cfg) {
    var w0 = weekStart(Rules.localDate(now, cfg));
    return [Rules.addDays(w0, -21), Rules.addDays(w0, -14), Rules.addDays(w0, -7), w0];
  }

  function inWeek(day, start) { return !!day && day >= start && day < Rules.addDays(start, 7); }

  // Done tasks with a due date, closed in the week, closed on/before due.
  function onTime(tasks, start, end, cfg) {
    var n = 0, total = 0;
    tasks.forEach(function (t) {
      if (t.status !== STATUS.DONE || !t.dueDate) return;
      var cd = dayOf(closedAt(t), cfg);
      if (!cd || cd < start || cd >= end) return;
      total++;
      if (cd <= dayOf(t.dueDate, cfg)) n++;
    });
    return { pct: pct(n, total), onTime: n, total: total };
  }

  function ackHours(tasks, start, cfg) {
    var sum = 0, n = 0;
    tasks.forEach(function (t) {
      if (!t.acknowledgedAt || !t.assignedAt || !t.ownerId || t.ownerId === t.assignedById) return;
      if (!inWeek(dayOf(t.acknowledgedAt, cfg), start)) return;
      var h = (Rules.ms(t.acknowledgedAt) - Rules.ms(t.assignedAt)) / HOUR_MS;
      if (h >= 0) { sum += h; n++; }
    });
    return { hours: n ? Math.round((sum / n) * 10) / 10 : null, n: n };
  }

  function hygiene(tasks, now, cfg) {
    var active = tasks.filter(Rules.isActive);
    var waiting = active.filter(function (t) { return t.status === STATUS.WAITING; });
    var from = Rules.addDays(Rules.localDate(now, cfg), -27);
    var closed = tasks.filter(function (t) { return Rules.isClosed(t) && dayOf(closedAt(t), cfg) >= from; });
    function has(list, f) { return pct(list.filter(f).length, list.length); }
    var parts = {
      owner: has(active, function (t) { return !!t.ownerId; }),
      nextAction: has(active, function (t) { return !!String(t.nextAction || '').trim(); }),
      followUp: has(waiting, function (t) { return !!t.followUpDate; }),
      outcome: has(closed, function (t) { return !!String(t.completionNote || '').trim(); })
    };
    var vals = Object.keys(parts).map(function (k) { return parts[k]; }).filter(function (v) { return v !== null; });
    parts.overall = vals.length ? Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : null;
    return parts;
  }

  function overdueNoAttention(tasks, now, cfg) {
    return openTasks(tasks).filter(function (t) {
      return Rules.isOverdue(t.dueDate, now, cfg) &&
        Rules.windowExpired(t.lastProgressAt || t.assignedAt || t.createdAt, cfg.OVERDUE_ATTENTION_BD, now, cfg);
    }).length;
  }

  // ---------- people & brands ----------

  function people(tasks, now, cfg, members) {
    var today = Rules.localDate(now, cfg), in7 = Rules.addDays(today, 7);
    var from = Rules.addDays(weekStart(today), -21);
    return members.map(function (m) {
      var mine = tasks.filter(function (t) { return t.ownerId === m.id; });
      var open = openTasks(mine);
      var row = { memberId: m.id, name: m.name, open: 0, dueIn7: 0, overdue: 0, ackPending: 0, stale: 0 };
      open.forEach(function (t) {
        var f = Rules.computeFlags(t, now, cfg);
        if (Rules.isActive(t)) row.open++;
        var dd = dayOf(t.dueDate, cfg);
        if (dd && dd >= today && dd < in7) row.dueIn7++;
        if (f.indexOf('overdue') !== -1) row.overdue++;
        if (f.indexOf('acknowledgementPending') !== -1) row.ackPending++;
        if (f.indexOf('stale') !== -1) row.stale++;
      });
      row.onTime4w = onTime(mine, from, Rules.addDays(today, 1), cfg).pct;
      row.busiestDay = busiestDay(open, now, cfg);
      row.busy = row.busiestDay >= cfg.BUSY_DAY_THRESHOLD;
      return row;
    });
  }

  function brands(tasks, now, cfg, brandNames) {
    var today = Rules.localDate(now, cfg), in7 = Rules.addDays(today, 7);
    var by = {};
    openTasks(tasks).forEach(function (t) {
      if (!t.brandId) return;
      var b = by[t.brandId] = by[t.brandId] || { brandId: t.brandId, name: (brandNames && brandNames[t.brandId]) || '', open: 0, overdue: 0,
        followUpDue: 0, followUpPast: 0, dueIn7: 0, oldestDays: 0 };
      b.open++;
      if (Rules.isOverdue(t.dueDate, now, cfg)) b.overdue++;
      var fd = dayOf(t.followUpDate, cfg);
      if (fd && fd <= today) b.followUpDue++;
      if (fd && fd < today) b.followUpPast++;
      var dd = dayOf(t.dueDate, cfg);
      if (dd && dd >= today && dd < in7) b.dueIn7++;
      var age = t.createdAt ? Math.floor((Date.parse(today + 'T00:00:00Z') - Date.parse(dayOf(t.createdAt, cfg) + 'T00:00:00Z')) / 86400000) : 0;
      b.oldestDays = Math.max(b.oldestDays, age);
    });
    return Object.keys(by).map(function (k) {
      var b = by[k];
      b.risk = (b.overdue || b.followUpPast) ? 'high'
        : (b.oldestDays > cfg.STALE_BRAND_DAYS || b.dueIn7 >= cfg.BUSY_DAY_THRESHOLD) ? 'medium' : null;
      delete b.followUpPast;
      return b;
    }).filter(function (b) { return b.risk; }).sort(function (a, b) {
      return (a.risk === b.risk ? 0 : a.risk === 'high' ? -1 : 1) || (b.overdue - a.overdue) || (b.oldestDays - a.oldestDays);
    }).slice(0, 15);
  }

  // tasks: working set + tasks closed in the last ~4 weeks (deduped).
  function overview(tasks, now, cfg, members, brandNames) {
    var ws = weeks(now, cfg);
    return {
      weeks: ws,
      scorecard: {
        onTime: ws.map(function (w) { return onTime(tasks, w, Rules.addDays(w, 7), cfg); }),
        ackHours: ws.map(function (w) { return ackHours(tasks, w, cfg); }),
        hygiene: hygiene(tasks, now, cfg),
        overdueNoAttention: overdueNoAttention(tasks, now, cfg)
      },
      people: people(tasks, now, cfg, members),
      brands: brands(tasks, now, cfg, brandNames)
    };
  }

  return { upcoming: upcoming, overview: overview, weekStart: weekStart, dayOf: dayOf, closedAt: closedAt,
    onTime: onTime, ackHours: ackHours, hygiene: hygiene, people: people, brands: brands, overdueNoAttention: overdueNoAttention };
})();
