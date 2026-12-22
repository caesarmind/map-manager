/* =========================================================
   სტატისტიკა — წმინდა გამოთვლები (DOM-ის გარეშე; Node-შიც მუშაობს ტესტებისთვის).
   შესავალი: snapshot-ის მსგავსი { territories, assignments, members, notes }.
   ყველა მაჩვენებელი ითვლება ორ ფანჯარაზე: ბოლო M თვე (cur) და მის წინა M თვე (prev).
   ========================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UbnebiStats = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // თარგმანი: ბრაუზერში გლობალური _t (i18n.js), Node-ში (ტესტები) — ქართული უცვლელად
  const _t = (typeof self !== 'undefined' && self._t) || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s));
  // სახელების დალაგება ინტერფეისის ენით
  const LOC = (typeof self !== 'undefined' && self.I18N && self.I18N.LOCALE) || 'ka';

  const domain = typeof module === 'object' && module.exports ? require('../src/domain') : self.Ubnebi.domain;
  const DAY = 86400000;
  const toMs = (d) => Date.parse(`${String(d).slice(0, 10)}T00:00:00Z`);
  const toDay = (ms) => new Date(ms).toISOString().slice(0, 10);
  const days = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);

  /** თვეების დამატება YYYY-MM-DD-ზე (თვის ბოლოზე ჭრით). */
  function addMonths(day, n) {
    const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return toDay(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last)));
  }

  const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  function median(xs) {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
  }
  const pct = (a, b) => (b ? (100 * a) / b : null);
  const inWin = (day, w) => !!day && day > w.from && day <= w.to;

  /** უბნის ბოლო დაბრუნება day-მდე (ჩათვლით); skip — თვითონ ეს გაცემა არ ითვლება (იმავე დღეს გაცემა-დაბრუნება). */
  function lastDoneBefore(byTerr, tid, day, skip) {
    let best = null;
    for (const a of byTerr.get(tid) || []) if (a !== skip && a.returnedAt && a.returnedAt <= day && (!best || a.returnedAt > best)) best = a.returnedAt;
    return best;
  }

  /** ერთი ფანჯრის მაჩვენებლები. */
  function windowMetrics(input, w, ctx) {
    const { territories, assignments, members } = input;
    const { months, normDays, staleMonths, byTerr } = ctx;
    // უბანი არსებობდა, თუ მანამდე შეიქმნა ან გაიცა (იმპორტირებულს createdAt იმპორტის დღეა)
    const existing = territories.filter(
      (t) => !t.createdAt || t.createdAt.slice(0, 10) <= w.to || (byTerr.get(t.id) || []).some((a) => a.assignedAt && a.assignedAt <= w.to)
    );
    const returns = assignments.filter((a) => inWin(a.returnedAt, w));
    const assigns = assignments.filter((a) => inWin(a.assignedAt, w));
    const durations = returns.map((a) => days(a.assignedAt, a.returnedAt)).filter((d) => d >= 0);
    const doneTerr = new Set(returns.map((a) => a.territoryId));
    // დაუმუშავებელი staleMonths+ ფანჯრის ბოლოს: ბოლო დასრულება უფრო ძველია ან არასდროს
    const staleCut = addMonths(w.to, -staleMonths);
    const stale = existing.filter((t) => {
      const last = lastDoneBefore(byTerr, t.id, w.to);
      return !last || last <= staleCut;
    }).length;
    // ლოდინი: დაბრუნებიდან იმავე უბნის შემდეგ გაცემამდე
    const idle = [];
    for (const a of assigns) {
      const prev = lastDoneBefore(byTerr, a.territoryId, a.assignedAt, a);
      if (prev) idle.push(days(prev, a.assignedAt));
    }
    const onTime = returns.filter((a) => a.dueAt && a.returnedAt <= a.dueAt).length;
    const withinNorm = durations.filter((d) => d <= normDays).length;
    const activeMembers = members.length;
    const participants = new Set(assigns.map((a) => a.memberId)).size;
    const doneCount = doneTerr.size;
    return {
      territories: existing.length,
      completed: returns.length,
      completedTerritories: doneCount,
      coverage: pct(doneCount, existing.length),
      assigned: assigns.length,
      perMonthAssigned: assigns.length / months,
      perMonthCompleted: returns.length / months,
      avgDays: avg(durations),
      medianDays: median(durations),
      onTimePct: pct(onTime, returns.length),
      withinNormPct: pct(withinNorm, durations.length),
      stale,
      avgIdleDays: avg(idle),
      participants,
      // წაშლილი წევრი სიაში აღარ ითვლება, ამიტომ პროცენტშიც არ შედის (თორემ 100%-ს გადააჭარბებდა)
      participationPct: pct(members.filter((m) => assigns.some((a) => a.memberId === m.id)).length, activeMembers),
      // მთელი ტერიტორიის დაფარვა ამ ტემპით (თვე)
      fullCoverMonths: doneCount ? (existing.length / doneCount) * months : null,
    };
  }

  const BUCKETS = [
    { key: 'b4', label: '4 თვემდე', max: 4 },
    { key: 'b6', label: '4–6 თვე', max: 6 },
    { key: 'b12', label: '6–12 თვე', max: 12 },
    { key: 'old', label: '12 თვეზე მეტი', max: Infinity },
    { key: 'never', label: 'არასდროს', max: null },
  ];
  const DURATION_BINS = [
    { label: '< 1 თვე', short: '< 1', max: 30 },
    { label: '1–2 თვე', short: '1–2', max: 61 },
    { label: '2–3 თვე', short: '2–3', max: 91 },
    { label: '3–4 თვე', short: '3–4', max: 122 },
    { label: '4–6 თვე', short: '4–6', max: 183 },
    { label: '6+ თვე', short: '6+', max: Infinity },
  ];
  const MONTH_NAMES = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];

  /**
   * opts: { today: 'YYYY-MM-DD', months = 6, normDays = 122 (4 თვე), staleMonths = 12, seriesMonths = 12 }
   */
  function compute(input, opts) {
    const o = opts || {};
    const today = o.today || toDay(Date.now());
    const months = o.months || 6;
    const normDays = o.normDays || 122;
    const staleMonths = o.staleMonths || 12;
    const seriesMonths = o.seriesMonths || 12;
    const data = {
      territories: input.territories || [],
      // სინქრონიზაციამ დახურული ორმაგი გაცემა უბნის დამუშავება არ არის
      assignments: (input.assignments || []).filter((a) => !domain.isAutoReturned(a)),
      members: input.members || [],
      notes: input.notes || [],
    };
    const byTerr = new Map();
    for (const a of data.assignments) {
      if (!byTerr.has(a.territoryId)) byTerr.set(a.territoryId, []);
      byTerr.get(a.territoryId).push(a);
    }
    const ctx = { months, normDays, staleMonths, byTerr };
    const cur = { from: addMonths(today, -months), to: today };
    const prev = { from: addMonths(today, -2 * months), to: cur.from };

    // უბნების „სიახლე“ — ბოლო დასრულებიდან გასული დრო
    const territories = data.territories.map((t) => {
      const last = lastDoneBefore(byTerr, t.id, today);
      const active = (byTerr.get(t.id) || []).find((a) => !a.returnedAt) || null;
      let bucket = 'never';
      if (last) {
        const ago = days(last, today) / 30.44;
        bucket = BUCKETS.find((b) => b.max !== null && ago < b.max).key;
      }
      return {
        id: t.id,
        number: t.number,
        name: t.name || '',
        geometry: t.geometry || null,
        lastDone: last,
        monthsAgo: last ? days(last, today) / 30.44 : null,
        bucket,
        assigned: !!active,
        memberName: active ? active.memberName : null,
        overdue: !!(active && active.dueAt && active.dueAt < today),
        dueAt: active ? active.dueAt : null,
      };
    });
    const freshness = BUCKETS.map((b) => ({ ...b, label: _t(b.label), count: territories.filter((t) => t.bucket === b.key).length }));

    // თვიური სერია: გაცემა / დაბრუნება
    const series = [];
    const [ty, tm] = today.split('-').map(Number);
    for (let i = seriesMonths - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(ty, tm - 1 - i, 1));
      const key = d.toISOString().slice(0, 7);
      series.push({
        key,
        label: `${_t(MONTH_NAMES[d.getUTCMonth()])}${d.getUTCMonth() === 0 || i === seriesMonths - 1 ? ' ' + String(d.getUTCFullYear()).slice(2) : ''}`,
        assigned: data.assignments.filter((a) => (a.assignedAt || '').startsWith(key)).length,
        completed: data.assignments.filter((a) => (a.returnedAt || '').startsWith(key)).length,
        inCur: `${key}-31` > cur.from,
      });
    }

    // დამუშავების ხანგრძლივობის განაწილება (ბოლო 12 თვის დაბრუნებები)
    const yearWin = { from: addMonths(today, -12), to: today };
    const durs = data.assignments.filter((a) => inWin(a.returnedAt, yearWin)).map((a) => days(a.assignedAt, a.returnedAt));
    const durationBins = DURATION_BINS.map((b, i) => ({
      label: _t(b.label),
      short: b.short,
      overNorm: (i ? DURATION_BINS[i - 1].max : 0) >= normDays,
      count: durs.filter((d) => d >= (i ? DURATION_BINS[i - 1].max : 0) && d < b.max).length,
    }));

    // წევრები: ბოლო M თვის დასრულებები
    const memberRows = new Map();
    for (const a of data.assignments) {
      // დასრულებული — ამ პერიოდში დაბრუნებული; „ახლა აქვს“ — ყველა დაუბრუნებელი, როდისაც არ უნდა გაცემულიყო
      if (a.returnedAt ? !inWin(a.returnedAt, cur) : false) continue;
      // ძველ (იმპორტირებულ) ჩანაწერებს წევრის id შეიძლება არ ჰქონდეთ — მაშინ სახელით ვაჯგუფებთ
      const key = a.memberId || `name:${a.memberName || ''}`;
      const r = memberRows.get(key) || { memberId: a.memberId, name: a.memberName || '—', completed: 0, open: 0, overdue: 0, durations: [] };
      if (a.returnedAt) {
        r.completed++;
        r.durations.push(days(a.assignedAt, a.returnedAt));
      } else {
        r.open++;
        if (a.dueAt && a.dueAt < today) r.overdue++;
      }
      memberRows.set(key, r);
    }
    const people = [...memberRows.values()]
      .map((r) => ({ ...r, avgDays: avg(r.durations) }))
      .sort((a, b) => b.completed - a.completed || a.name.localeCompare(b.name, LOC));
    const totalDone = people.reduce((s, p) => s + p.completed, 0);
    const top3 = people.slice(0, 3).reduce((s, p) => s + p.completed, 0);
    const idleMembers = data.members
      .filter((m) => !data.assignments.some((a) => a.memberId === m.id && (a.assignedAt || '') > yearWin.from))
      .map((m) => m.name)
      .sort((a, b) => a.localeCompare(b, LOC));

    // ჩანაწერების სისრულე
    const issues = data.notes.filter((n) => n.type === 'issue');
    const quality = {
      noGeometry: data.territories.filter((t) => !t.geometry).length,
      noCard: data.territories.filter((t) => !t.hasCard).length,
      noImage: data.territories.filter((t) => !t.image && !t.imageUrl).length,
      openIssues: issues.filter((n) => !n.resolvedAt).length,
      resolvedIssues: issues.filter((n) => n.resolvedAt).length,
      avgIssueDays: avg(issues.filter((n) => n.resolvedAt && n.createdAt).map((n) => days(n.createdAt, n.resolvedAt))),
    };

    return {
      today,
      months,
      normDays,
      staleMonths,
      windows: { cur, prev },
      cur: windowMetrics(data, cur, ctx),
      prev: windowMetrics(data, prev, ctx),
      now: {
        total: data.territories.length,
        assigned: territories.filter((t) => t.assigned).length,
        overdue: territories.filter((t) => t.overdue).length,
        available: territories.filter((t) => !t.assigned).length,
      },
      freshness,
      territories,
      series,
      durationBins,
      people,
      concentrationPct: pct(top3, totalDone),
      idleMembers,
      quality,
    };
  }

  return { compute, addMonths, BUCKETS };
});
