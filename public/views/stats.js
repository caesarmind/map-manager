'use strict';
/* უბნების მენეჯერი — იერსახე: სტატისტიკის გვერდი (მაჩვენებლები, SVG გრაფიკები, სიები, რუკის მინიშნება). წესები: views/common.js.
   მონაცემები — UbnebiStats.compute()-ის შედეგი (s), stats-calc.js. */

Views.stats = {
  /** რიცხვი ჩვენებისთვის: null/NaN — „—“, d — ათწილადები. */
  num: (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toFixed(d).replace(/\.0+$/, '')),
  svgEsc: (s) => esc(String(s)),

  /* ---------- მაჩვენებლის ფილა ---------- */
  /** better: 'up' — მეტი უკეთესია, 'down' — ნაკლები; unit — ერთეული; d — ათწილადები; prevOk=false — წინა პერიოდის ჩანაწერები არასრულია, არ ვადარებთ. */
  kpi({ label, cur, prev, unit = '', d = 0, better = 'up', hint = '', prevOk = true }) {
    if (!prevOk) prev = null;
    const V = Views.stats;
    let delta = '';
    if (cur !== null && prev !== null && cur !== undefined && prev !== undefined) {
      const diff = Number(cur.toFixed(d)) - Number(prev.toFixed(d)); // ნაჩვენები რიცხვების სხვაობა, რომ ჯამი თვალით ემთხვეოდეს
      const same = Math.abs(diff) < (d ? 0.05 : 0.5);
      const good = same ? null : better === 'up' ? diff > 0 : diff < 0;
      const cls = same ? 'flat' : good ? 'good' : 'bad';
      const arrow = same ? '＝' : diff > 0 ? '▲' : '▼';
      const word = same ? _t('უცვლელი') : good ? _t('უკეთესია') : _t('უარესია');
      delta = `<span class="kpi-delta ${cls}" title="${word}"><span aria-hidden="true">${arrow}</span> ${same ? _t('უცვლელი') :`${diff > 0 ? '+' : '−'}${V.num(Math.abs(diff), d)}${unit}`}<span class="sr-only"> — ${word}</span></span>`;
    }
    return `<div class="kpi" ${hint ? `title="${esc(hint)}"` : ''}>
    <div class="kpi-label">${label}</div>
    <div class="kpi-value">${V.num(cur, d)}<span class="kpi-unit">${cur === null || cur === undefined ? '' : unit}</span></div>
    <div class="kpi-foot"><span class="muted">${_t('წინა: {v}', { v: `${V.num(prev, d)}${prev === null || prev === undefined ? '' : unit}` })}</span>${delta}</div>
  </div>`;
  },
  /* ---------- SVG დამხმარეები ---------- */
  /** მართკუთხედი მომრგვალებული ზედა კუთხეებით (ბოლო ღერძზეა მიბმული). */
  barPath(x, y, w, h, r = 4) {
    if (h <= 0) return '';
    const rr = Math.min(r, w / 2, h);
    return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
  },
  /** ჰორიზონტალური ზოლი მომრგვალებული მარჯვენა ბოლოთი. */
  hbarPath(x, y, w, h, r = 4) {
    if (w <= 0) return '';
    const rr = Math.min(r, h / 2, w);
    return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
  },
  niceMax(v) {
    if (v <= 4) return 4;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  },
  tableView: (head, rows) =>
    `<details class="viz-table no-print"><summary>${_t('ცხრილად')}</summary><div class="table-wrap"><table class="table"><thead><tr>${head
      .map((h) => `<th>${h}</th>`)
      .join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`,

  /* ---------- 1. თვიური გაცემა / დასრულება ---------- */
  monthlyChart(s) {
    const V = Views.stats;
    const W = 720;
    const H = 250;
    const L = 34;
    const R = 8;
    const T = 14;
    const B = 30;
    const n = s.series.length;
    const max = V.niceMax(Math.max(1, ...s.series.map((m) => Math.max(m.assigned, m.completed))));
    const slot = (W - L - R) / n;
    const bw = Math.max(4, Math.min(18, (slot - 8) / 2));
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const ticks = [0, max / 4, max / 2, (3 * max) / 4, max].filter((v) => Number.isInteger(v));
    let out = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${_t('გაცემა და დასრულება თვეების მიხედვით')}">`;
    for (const v of ticks) out += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    // ფანჯრების ფონი: წინა და მიმდინარე პერიოდი
    const firstCur = s.series.findIndex((m) => m.inCur);
    const firstPrev = Math.max(0, firstCur - Math.max(1, Math.round(s.months)));
    if (firstCur > 0) {
      out += `<rect class="win-cur" x="${L + firstCur * slot}" y="${T}" width="${(n - firstCur) * slot}" height="${H - T - B}"/>`;
      out += `<text class="axis win-label" x="${L + firstCur * slot + 4}" y="${T + 10}">${s.from ? _t('მონახულებიდან') : _t('ბოლო {n} თვე', { n: s.months })}</text>`;
      if (firstCur > 1) out += `<text class="axis win-label" x="${L + firstPrev * slot + 4}" y="${T + 10}">${s.from ? _t('წინა პერიოდი') : _t('წინა {n} თვე', { n: s.months })}</text>`;
    }
    s.series.forEach((m, i) => {
      const x0 = L + i * slot + (slot - (2 * bw + 2)) / 2;
      const tip = _t('{label}: გაიცა {a}, დასრულდა {c}', { label: m.label, a: m.assigned, c: m.completed });
      out += `<g class="hit" data-tip="${V.svgEsc(tip)}"><rect class="hit-area" x="${L + i * slot}" y="${T}" width="${slot}" height="${H - T - B}"/>`;
      out += `<path class="s-assigned" d="${V.barPath(x0, y(m.assigned), bw, y(0) - y(m.assigned))}"/>`;
      out += `<path class="s-completed" d="${V.barPath(x0 + bw + 2, y(m.completed), bw, y(0) - y(m.completed))}"/></g>`;
      out += `<text class="axis" x="${L + i * slot + slot / 2}" y="${H - 10}" text-anchor="middle">${V.svgEsc(m.label)}</text>`;
    });
    // საშუალო დასრულება თვეში — ორივე პერიოდისთვის
    if (firstCur > 0) {
      const seg = (from, to, v, label) =>
        v === null
          ? ''
          : `<line class="avg-line" x1="${L + from * slot}" x2="${L + to * slot}" y1="${y(v)}" y2="${y(v)}"/><text class="avg-label" x="${L + to * slot - 4}" y="${y(v) - 5}" text-anchor="end">${label} ${V.num(v, 1)}</text>`;
      out += seg(firstPrev, firstCur, s.prev.perMonthCompleted, _t('საშ.'));
      out += seg(firstCur, n, s.cur.perMonthCompleted, _t('საშ.'));
    }
    out += `<line class="baseline" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
    return `<div class="viz-legend"><span><i class="sw s-assigned"></i>${_t('გაიცა')}</span><span><i class="sw s-completed"></i>${_t('დასრულდა (დაბრუნდა)')}</span><span><i class="sw avg"></i>${_t('საშუალოდ დასრულდა თვეში')}</span></div>
    ${out}
    ${V.tableView([_t('თვე'), _t('გაიცა'), _t('დასრულდა')], s.series.map((m) => [esc(m.label), m.assigned, m.completed]))}`;
  },
  /* ---------- 2. უბნების სიახლე ---------- */
  freshnessBar(s) {
    const V = Views.stats;
    const total = s.freshness.reduce((t, b) => t + b.count, 0);
    if (!total) return `<p class="empty">${_t('უბნები ჯერ არ არის')}</p>`;
    const W = 720;
    const H = 34;
    let x = 0;
    let out = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${_t('უბნები ბოლო დამუშავების სიძველით')}"><defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="f-never"/><line x1="0" y1="0" x2="0" y2="6" class="hatch-line"/></pattern></defs>`;
    const parts = s.freshness.filter((b) => b.count);
    parts.forEach((b, i) => {
      const w = (W * b.count) / total - (i < parts.length - 1 ? 2 : 0);
      const r = 4;
      const first = i === 0;
      const last = i === parts.length - 1;
      const d = `M${x + (first ? r : 0)},0H${x + w - (last ? r : 0)}${last ? `Q${x + w},0 ${x + w},${r}V${H - r}Q${x + w},${H} ${x + w - r},${H}` : `V${H}`}H${x + (first ? r : 0)}${
      first ? `Q${x},${H} ${x},${H - r}V${r}Q${x},0 ${x + r},0` : `V0`
    }Z`;
      out += `<g class="hit" data-tip="${V.svgEsc(_t('{label}: {n} უბანი ({p}%)', { label: b.label, n: b.count, p: V.num((100 * b.count) / total) }))}"><path class="f-${b.key}" d="${d}"/>`;
      if (w > 30) out += `<text class="bar-label" x="${x + w / 2}" y="${H / 2 + 5}" text-anchor="middle">${b.count}</text>`;
      out += '</g>';
      x += w + 2;
    });
    out += '</svg>';
    return `${out}<div class="viz-legend">${s.freshness
    .map((b) => `<span><i class="sw f-${b.key}"></i>${b.label} <b>${b.count}</b></span>`)
    .join('')}</div>
    <p class="hint">${_t('ბოლო დასრულებიდან (დაბრუნებიდან) გასული დრო. „არასდროს“ — ჩანაწერებში დაბრუნება არ არის.')}${s.territories.some((t) => t.isNew) ? ` ${_t('მათგან ახალი, ბოლო 12 თვეში დამატებული: {n}.', { n: s.territories.filter((t) => t.isNew).length })}` : ''}</p>`;
  },
  /* ---------- 3. დამუშავების ხანგრძლივობა ---------- */
  durationChart(s) {
    const V = Views.stats;
    const W = 440;
    const H = 230;
    const L = 34;
    const R = 8;
    const T = 18;
    const B = 30;
    const bins = s.durationBins;
    const max = V.niceMax(Math.max(1, ...bins.map((b) => b.count)));
    const slot = (W - L - R) / bins.length;
    const bw = Math.min(48, slot - 10);
    const y = (v) => T + (H - T - B) * (1 - v / max);
    let out = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${_t('რამდენ ხანში დასრულდა უბნები (ბოლო 12 თვე)')}">`;
    for (const v of [0, max / 2, max].filter(Number.isInteger)) out += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    const normIdx = bins.findIndex((b) => b.overNorm);
    bins.forEach((b, i) => {
      const x = L + i * slot + (slot - bw) / 2;
      out += `<g class="hit" data-tip="${V.svgEsc(`${_t('{label}: {n} უბანი', { label: b.label, n: b.count })}${b.overNorm ? ` — ${_t('ნორმაზე მეტი')}` : ''}`)}"><rect class="hit-area" x="${L + i * slot}" y="${T}" width="${slot}" height="${H - T - B}"/>`;
      out += `<path class="${b.overNorm ? 's-over' : 's-duration'}" d="${V.barPath(x, y(b.count), bw, y(0) - y(b.count))}"/>`;
      if (b.count) out += `<text class="bar-value" x="${x + bw / 2}" y="${y(b.count) - 5}" text-anchor="middle">${b.count}</text>`;
      out += `</g><text class="axis" x="${L + i * slot + slot / 2}" y="${H - 10}" text-anchor="middle">${V.svgEsc(b.short || b.label)}</text>`;
    });
    if (normIdx > 0) {
      const nx = L + normIdx * slot;
      out += `<line class="norm-line" x1="${nx}" x2="${nx}" y1="${T - 8}" y2="${y(0)}"/><text class="avg-label" x="${nx + 5}" y="${T}">${_t('ნორმა: {n} თვე', { n: s.normMonths })}</text>`;
    }
    out += `<line class="baseline" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/><text class="axis" x="${W - R}" y="${H}" text-anchor="end">${_t('თვე')}</text></svg>`;
    return `${out}
    <div class="viz-legend"><span><i class="sw s-duration"></i>${_t('ნორმის ფარგლებში')}</span><span><i class="sw s-over"></i>${_t('ნორმაზე მეტი')}</span></div>
    ${V.tableView([_t('ხანგრძლივობა'), _t('უბანი')], bins.map((b) => [esc(b.label), b.count]))}`;
  },
  /* ---------- 4. წევრები ---------- */
  peopleChart(s) {
    const V = Views.stats;
    const rows = s.people.filter((p) => p.completed).slice(0, 10);
    if (!rows.length) return `<p class="empty">${s.from ? _t('ამ პერიოდში დასრულებული უბანი არ არის') : _t('ბოლო {n} თვეში დასრულებული უბანი არ არის', { n: s.months })}</p>`;
    const W = 440;
    const rowH = 26;
    const L = 150;
    const R = 30;
    const H = rows.length * rowH + 4;
    const max = Math.max(...rows.map((r) => r.completed));
    let out = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${_t('ვინ რამდენი უბანი დაასრულა')}">`;
    rows.forEach((r, i) => {
      const yy = i * rowH + 4;
      const w = ((W - L - R) * r.completed) / max;
      const name = r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name;
      out += `<g class="hit" data-tip="${V.svgEsc(`${_t('{name}: დაასრულა {n}', { name: r.name, n: r.completed })}${r.avgDays !== null ? _t(', საშუალოდ {n} დღეში', { n: Math.round(r.avgDays), v: V.num(r.avgDays) }) : ''}${r.open ? _t('; ახლა აქვს {n}', { n: r.open }) : ''}`)}">`;
      out += `<rect class="hit-area" x="0" y="${yy - 2}" width="${W}" height="${rowH}"/>`;
      out += `<text class="axis name" x="${L - 8}" y="${yy + 15}" text-anchor="end">${V.svgEsc(name)}</text>`;
      out += `<path class="s-assigned" d="${V.hbarPath(L, yy + 3, w, rowH - 10)}"/>`;
      out += `<text class="bar-value" x="${L + w + 6}" y="${yy + 15}">${r.completed}</text></g>`;
    });
    out += `<line class="baseline" x1="${L}" x2="${L}" y1="0" y2="${H}"/></svg>`;
    return `${out}${V.tableView(
    [_t('წევრი'), _t('დაასრულა'), _t('საშ. დღე'), _t('ახლა აქვს'), _t('ვადაგადაც.')],
    s.people.map((p) => [esc(p.name), p.completed, V.num(p.avgDays), p.open, p.overdue])
  )}`;
  },
  /* ---------- რუკა ---------- */
  /** უბნის მინიშნება სტატისტიკის რუკაზე. t — s.territories-ის ელემენტი. */
  mapTip(t) {
    const V = Views.stats;
    const when = t.lastDone
      ? _t('ბოლოს დასრულდა {date} ({m} თვის წინ)', { date: fmtDate(t.lastDone), m: V.num(t.monthsAgo, 1) })
      : t.isNew ? _t('ახალი უბანი, ჯერ არ დასრულებულა') : _t('ჯერ არასდროს დასრულებულა');
    return `<b>№${esc(t.number)}${t.name ? ' · ' + esc(t.name) : ''}</b><br>${when}${t.assigned ? `<br>${_t('ახლა: {name}', { name: esc(t.memberName) })}${t.overdue ? ` — ${_t('ვადაგადაცილებული')}` : ''}` : ''}`;
  },

  /* ---------- სიები ---------- */
  /** დიდი ხნის დაუმუშავებელი თავისუფალი უბნები (ახლახან დამატებული არ შედის); viewer — გაცემის ღილაკის გარეშე. */
  stale: (s) => s.territories.filter((t) => t.waiting),
  staleList(s, viewer) {
    const list = Views.stats.stale(s)
      .sort((a, b) => (b.monthsAgo === null ? 1e9 : b.monthsAgo) - (a.monthsAgo === null ? 1e9 : a.monthsAgo))
      .slice(0, 12);
    if (!list.length) return `<p class="empty">${_t('6 თვეზე დიდხანს დაუმუშავებელი თავისუფალი უბანი არ არის')}</p>`;
    return `<div class="table-wrap"><table class="table"><thead><tr><th>${_t('უბანი')}</th><th>${_t('ბოლოს დასრულდა')}</th><th>${_t('გავიდა')}</th><th class="no-print"></th></tr></thead><tbody>${list
    .map(
      (t) => `<tr><td><a href="#" data-action="terr-show" data-id="${t.id}">№${esc(t.number)}${t.name ? ' · ' + esc(t.name) : ''}</a></td>
        <td>${t.lastDone ? fmtDate(t.lastDone) : '<span class="muted">—</span>'}</td>
        <td><span class="status-pill ${t.bucket === 'b12' ? 'dueSoon' : 'overdue'}">${t.lastDone ? _t('{n} თვე', { n: Math.round(t.monthsAgo) }) : _t('არასდროს')}</span></td>
        <td class="no-print">${viewer ? '' : `<button class="btn sm" data-action="assign" data-id="${t.id}">${ico('hand-out')}${_t('გაცემა')}</button>`}</td></tr>`
    )
    .join('')}</tbody></table></div>`;
  },
  overdueList(s) {
    const list = s.territories.filter((t) => t.overdue).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    if (!list.length) return `<p class="empty">${_t('ვადაგადაცილებული უბანი არ არის')}</p>`;
    return `<div class="table-wrap"><table class="table"><thead><tr><th>${_t('უბანი')}</th><th>${_t('ვისთანაა')}</th><th>${_t('ვადა')}</th></tr></thead><tbody>${list
    .map(
      (t) => `<tr><td><a href="#" data-action="terr-show" data-id="${t.id}">№${esc(t.number)}${t.name ? ' · ' + esc(t.name) : ''}</a></td><td>${esc(t.memberName || '')}</td><td class="c-overdue">${fmtDate(t.dueAt)}</td></tr>`
    )
    .join('')}</tbody></table></div>`;
  },
  qualityList(s) {
    const V = Views.stats;
    const q = s.quality;
    const row = (ok, text, n) => `<li class="${ok ? 'ok' : 'warn'}">${ico(ok ? 'check' : 'alert')}<span>${text}${n !== undefined ? `: <b>${n}</b>` : ''}</span></li>`;
    return `<ul class="quality-list">
    ${row(!q.noGeometry, _t('უბანი საზღვრის გარეშე'), q.noGeometry)}
    ${row(!q.noCard, _t('უბანი ბარათის გარეშე'), q.noCard)}
    ${row(!q.openIssues, _t('მოუგვარებელი ხარვეზი რუკაზე'), q.openIssues)}
    ${q.avgIssueDays !== null ? `<li class="ok">${ico('clock')}<span>${_t('ხარვეზი საშუალოდ გვარდება <b>{v}</b> დღეში', { v: V.num(q.avgIssueDays), n: Math.round(q.avgIssueDays) })}</span></li>` : ''}
    ${s.idleMembers.length ? `<li class="warn">${ico('users')}<span>${_t('წევრი, რომელსაც 12 თვეში უბანი არ ჰქონია:')} <b>${s.idleMembers.length}</b> <span class="muted">(${esc(s.idleMembers.slice(0, 8).join(', '))}${s.idleMembers.length > 8 ? '…' : ''})</span></span></li>` : ''}
    ${s.concentrationPct !== null ? `<li class="${s.concentrationPct > 60 ? 'warn' : 'ok'}">${ico('target')}<span>${_t('დასრულებების <b>{p}%</b> მოდის 3 ყველაზე აქტიურ წევრზე', { p: V.num(s.concentrationPct) })}</span></li>` : ''}
  </ul>`;
  },
  /* ---------- მთავარი შეჯამება სიტყვებით ---------- */
  summarySentence(s) {
    const V = Views.stats;
    const c = s.cur;
    const parts = [];
    if (c.coverage !== null)
      parts.push(
        s.from
          ? _t('მონახულებიდან ({date}) დამუშავდა უბნების <b>{p}%</b> ({done} / {total})', { date: fmtDate(s.from), p: V.num(c.coverage), done: c.completedTerritories, total: c.territories })
          : _t('ბოლო {n} თვეში დამუშავდა უბნების <b>{p}%</b> ({done} / {total})', { n: s.months, p: V.num(c.coverage), done: c.completedTerritories, total: c.territories })
      );
    if (c.fullCoverMonths !== null)
      parts.push(_t('ამ ტემპით მთელი ტერიტორია დამუშავდება დაახლოებით <b>{n} თვეში</b>', { n: Math.round(c.fullCoverMonths) }));
    if (c.stale) parts.push(_t('<b>{n}</b> უბანი {m} თვეზე მეტია არ დამუშავებულა', { n: c.stale, m: s.staleMonths }) + (c.staleOut ? ` ${_t('(მათგან ახლა გაცემულია {n})', { n: c.staleOut })}` : ''));
    if (s.now.overdue) parts.push(_t('<b>{n}</b> ვადაგადაცილებულია', { n: s.now.overdue }));
    return parts.length ? `<p class="stats-summary">${parts.join('; ')}.</p>` : '';
  },
  /** წინა პერიოდიდან გადმოსული უბნები, ახალი უბნები და ჩანაწერების დასაწყისი: რა როგორ ჩაითვალა. */
  flow(s) {
    const c = s.cur;
    const f = c.flow;
    const row = (label, n, back, out) => `<tr><td>${label}</td><td>${n}</td><td>${back}</td><td>${out}</td></tr>`;
    const h = s.history;
    const notes = [_t('უბანი დამუშავებულად იმ პერიოდში ითვლება, რომელშიც დაბრუნდა, თუნდაც უფრო ადრე იყოს გაცემული.')];
    if (c.added) notes.push(_t('ამ პერიოდში დაემატა ახალი უბანი: <b>{n}</b>, უკვე დამუშავდა {done}. დაფარვის პროცენტში ახალი უბნები არ შედის, ამიტომ წინა პერიოდთან შედარებას არ ცვლის.', { n: c.added, done: c.addedDone }));
    if (h.from && !h.prevOk) notes.push(_t('უბნების ჩანაწერები სრულად {date}-დან იწყება და წინა პერიოდს ბოლომდე ვერ ფარავს, ამიტომ მას არ ვადარებთ.', { date: fmtDate(h.from) }));
    return `<div class="table-wrap"><table class="table stats-flow"><thead><tr><th></th><th>${_t('გაიცა')}</th><th>${_t('დაბრუნდა')}</th><th>${_t('დარჩა')}</th></tr></thead><tbody>
      ${row(_t('{date}-მდე გაცემული', { date: fmtDate(s.windows.cur.from) }), f.carried, f.carriedReturned, f.carriedOut)}
      ${row(_t('ამ პერიოდში გაცემული'), f.fresh, f.freshReturned, f.freshOut)}
      ${row(`<b>${_t('სულ')}</b>`, f.carried + f.fresh, f.carriedReturned + f.freshReturned, f.carriedOut + f.freshOut)}
    </tbody></table></div>${notes.map((n) => `<p class="hint">${n}</p>`).join('')}`;
  },
  /** ბარათი: ტელეფონზე დაკეცილი, სათაურში რაოდენობით; კომპიუტერზე ყოველთვის გაშლილი. n — რაოდენობა ან null */
  fold: (phone, title, icon, n, body) =>
    phone
      ? `<details class="stats-card stats-fold"><summary>${ico(icon)}<b>${title}</b>${n === null ? '' : `<span class="stats-fold__n">${n}</span>`}${ico('chevron-down')}</summary>${body}</details>`
      : `<section class="stats-card">${panelHead(title, icon)}${body}</section>`,

  /* ---------- გვერდი ---------- */
  /**
   * მთელი გვერდი (#view-stats).
   * model = { s (UbnebiStats.compute-ის შედეგი), months (არჩეული პერიოდი: 3|6|12, ან 'visit'), visit (ბოლო მონახულების დღე ან ''), today, congName, viewer, phone }
   */
  page(model) {
    const V = Views.stats;
    const s = model.s;
    const c = s.cur;
    const p = s.prev;
    const w = s.windows;
    const range = { from: fmtDate(w.cur.from), to: fmtDate(w.cur.to) };
    const prevOk = s.history.prevOk;
    return `
    ${pageHead(
      _t('სტატისტიკა'),
      s.from ? _t('მონახულებიდან დღემდე ({from} – {to}), მანამდე ამდენივე დღესთან შედარებით', range) : _t('ბოლო {n} თვე ({from} – {to}) წინა {n} თვესთან შედარებით', { n: s.months, ...range }),
      `<button class="btn" id="statsPrint" title="${_t('ერთი ამონაბეჭდი სარაიონო ზედამხედველის მონახულებისთვის')}">${ico('print')}${_t('ზედამხედველისთვის')}</button>`
    )}
    <div class="stats-root">
      <div id="vizTip" class="viz-tip" hidden></div>
      <div class="toolbar no-print">
        <span class="tool-group actions" role="group" aria-label="${_t('შედარების პერიოდი')}">
          ${[3, 6, 12].map((m) => `<button class="btn sm" data-months="${m}" aria-pressed="${model.months === m}">${_t('{n} თვე', { n: m })}</button>`).join('')}${model.visit ? `<button class="btn sm" data-months="visit" aria-pressed="${model.months === 'visit'}">${_t('მონახულებიდან')}</button>` : ''}
        </span>
        <label class="stats-visit">${_t('ბოლო მონახულება')} <input type="date" id="statsVisit" value="${esc(model.visit || '')}" max="${esc(model.today)}"></label>
      </div>
      <h2 class="print-only">${esc(model.congName || '')} — ${_t('უბნების სტატისტიკა')} · ${range.from} – ${range.to}</h2>
      ${V.summarySentence(s)}

      <div class="kpi-grid">
        ${V.kpi({ label: _t('დამუშავებული უბნები'), cur: c.coverage, prev: p.coverage, unit: '%', prevOk, hint: _t('ამ პერიოდში დაბრუნებული უბნები, პერიოდის დასაწყისში არსებულთა %') })}
        ${V.kpi({ label: _t('დაუმუშავებელი {n}+ თვე', { n: s.staleMonths }), cur: c.stale, prev: p.stale, better: 'down', prevOk: s.history.stalePrevOk, hint: _t('უბნები, რომლებიც {n} თვეზე მეტია არ დასრულებულა (ან არასდროს) — პერიოდის ბოლოს. ახლახან დამატებული არ შედის', { n: s.staleMonths }) })}
        ${V.kpi({ label: _t('დამუშავების დრო (მედიანა)'), cur: c.medianDays, prev: p.medianDays, prevOk, unit: _t(' დღე'), better: 'down', hint: _t('გაცემიდან დაბრუნებამდე; საშუალო: {v} დღე', { v: V.num(c.avgDays) }) })}
        ${V.kpi({ label: _t('ნორმაში დასრულდა'), cur: c.withinNormPct, prev: p.withinNormPct, prevOk, unit: '%', hint: _t('დაბრუნებული {n} თვეში ან უფრო ადრე', { n: s.normMonths }) })}
        ${V.kpi({ label: _t('ვადაში დაბრუნდა'), cur: c.onTimePct, prev: p.onTimePct, prevOk, unit: '%', hint: _t('დაბრუნების თარიღი ≤ დათქმული ვადა') })}
        ${V.kpi({ label: _t('დასრულება თვეში (საშ.)'), cur: c.perMonthCompleted, prev: p.perMonthCompleted, prevOk, d: 1 })}
        ${V.kpi({ label: _t('გაცემა თვეში (საშ.)'), cur: c.perMonthAssigned, prev: p.perMonthAssigned, prevOk, d: 1 })}
        ${V.kpi({ label: _t('წევრების მონაწილეობა'), cur: c.participationPct, prev: p.participationPct, prevOk, unit: '%', hint: _t('ვისაც ამ პერიოდში უბანი ჰქონდა, ადრე აღებულიც ითვლება ({n})', { n: c.participants }) })}
        ${V.kpi({ label: _t('ლოდინი ხელახლა გაცემამდე'), cur: c.avgIdleDays, prev: p.avgIdleDays, prevOk, unit: _t(' დღე'), better: 'down', hint: _t('დაბრუნებიდან იმავე უბნის შემდეგ გაცემამდე, საშუალოდ') })}
        ${V.kpi({ label: _t('მთელი ტერიტორიის დაფარვა'), cur: c.fullCoverMonths, prev: p.fullCoverMonths, prevOk, unit: _t(' თვე'), better: 'down', hint: _t('რამდენ თვეში დამუშავდება ყველა უბანი ამ პერიოდის ტემპით') })}
      </div>

      <div class="now-strip">
        <span>${_t('<b>{n}</b> უბანი', { n: s.now.total })}</span>
        <span>${_t('{pill} გაცემულია', { pill: `<span class="status-pill assigned">${s.now.assigned}</span>` })}</span>
        <span>${_t('{pill} თავისუფალია', { pill: `<span class="status-pill available">${s.now.available}</span>` })}</span>
        <span>${_t('{pill} ვადაგადაცილებული', { pill: `<span class="status-pill overdue">${s.now.overdue}</span>` })}</span>
      </div>

      <section class="stats-card">${panelHead(_t('ადრე გაცემული და ახალი უბნები'), 'return')}${V.flow(s)}</section>
      <section class="stats-card">${panelHead(_t('გაცემა და დასრულება თვეების მიხედვით'), 'calendar')}${V.monthlyChart(s)}</section>
      <section class="stats-card">${panelHead(_t('რამდენი ხნის წინ დამუშავდა უბნები'), 'clock')}${V.freshnessBar(s)}<div id="statsMap" class="stats-map"></div></section>
      <div class="stats-two">
        ${V.fold(model.phone, _t('რამდენ ხანში სრულდება უბანი'), 'target', null, `<p class="hint">${_t('ბოლო 12 თვის დაბრუნებები')}</p>${V.durationChart(s)}`)}
        ${V.fold(model.phone, s.from ? _t('ვინ რამდენი დაასრულა მონახულებიდან') : _t('ვინ რამდენი დაასრულა ({n} თვე)', { n: s.months }), 'users', null, V.peopleChart(s))}
      </div>
      <div class="stats-two">
        ${V.fold(model.phone, _t('დიდი ხნის დაუმუშავებელი თავისუფალი უბნები'), 'alert', V.stale(s).length, V.staleList(s, model.viewer))}
        ${V.fold(model.phone, _t('ვადაგადაცილებული'), 'bell', s.now.overdue, V.overdueList(s))}
      </div>
      <section class="stats-card">${panelHead(_t('ჩანაწერების სისრულე'), 'check')}${V.qualityList(s)}</section>
    </div>`;
  },
};
