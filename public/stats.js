/* =========================================================
   სტატისტიკა — გვერდი: მთავარი მაჩვენებლები (ბოლო M თვე წინა M თვის გვერდით), გრაფიკები,
   რუკა უბნების „სიახლით“, სიები და „ზედამხედველისთვის“ ამობეჭდვა.
   გამოთვლები — stats-calc.js (UbnebiStats.compute). app.js-ის გლობალურებს იყენებს.
   ========================================================= */
'use strict';

let statsMonths = 6;
let statsMap = null;

const fmtNum = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toFixed(d).replace(/\.0+$/, ''));
const svgEsc = (s) => esc(String(s));

/* ---------------- მაჩვენებლის ფილა ---------------- */
/** better: 'up' — მეტი უკეთესია, 'down' — ნაკლები; unit — ერთეული; d — ათწილადები. */
function kpi({ label, cur, prev, unit = '', d = 0, better = 'up', hint = '' }) {
  let delta = '';
  if (cur !== null && prev !== null && cur !== undefined && prev !== undefined) {
    const diff = cur - prev;
    const same = Math.abs(diff) < (d ? 0.05 : 0.5);
    const good = same ? null : better === 'up' ? diff > 0 : diff < 0;
    const cls = same ? 'flat' : good ? 'good' : 'bad';
    const arrow = same ? '＝' : diff > 0 ? '▲' : '▼';
    const word = same ? 'უცვლელი' : good ? 'უკეთესია' : 'უარესია';
    delta = `<span class="kpi-delta ${cls}" title="${word}"><span aria-hidden="true">${arrow}</span> ${same ? 'უცვლელი' : `${diff > 0 ? '+' : '−'}${fmtNum(Math.abs(diff), d)}${unit}`}<span class="sr-only"> — ${word}</span></span>`;
  }
  return `<div class="kpi" ${hint ? `title="${esc(hint)}"` : ''}>
    <div class="kpi-label">${label}</div>
    <div class="kpi-value">${fmtNum(cur, d)}<span class="kpi-unit">${cur === null || cur === undefined ? '' : unit}</span></div>
    <div class="kpi-foot"><span class="muted">წინა: ${fmtNum(prev, d)}${prev === null || prev === undefined ? '' : unit}</span>${delta}</div>
  </div>`;
}

/* ---------------- SVG დამხმარეები ---------------- */
/** მართკუთხედი მომრგვალებული ზედა კუთხეებით (ბოლო ღერძზეა მიბმული). */
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
/** ჰორიზონტალური ზოლი მომრგვალებული მარჯვენა ბოლოთი. */
function hbarPath(x, y, w, h, r = 4) {
  if (w <= 0) return '';
  const rr = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
}
function niceMax(v) {
  if (v <= 4) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
const tableView = (head, rows) =>
  `<details class="viz-table no-print"><summary>ცხრილად</summary><div class="table-wrap"><table class="table"><thead><tr>${head
    .map((h) => `<th>${h}</th>`)
    .join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;

/* ---------------- 1. თვიური გაცემა / დასრულება ---------------- */
function monthlyChart(s) {
  const W = 720;
  const H = 250;
  const L = 34;
  const R = 8;
  const T = 14;
  const B = 30;
  const n = s.series.length;
  const max = niceMax(Math.max(1, ...s.series.map((m) => Math.max(m.assigned, m.completed))));
  const slot = (W - L - R) / n;
  const bw = Math.max(4, Math.min(18, (slot - 8) / 2));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max].filter((v) => Number.isInteger(v));
  let out = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="გაცემა და დასრულება თვეების მიხედვით">`;
  for (const v of ticks) out += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  // ფანჯრების ფონი: წინა და მიმდინარე პერიოდი
  const firstCur = s.series.findIndex((m) => m.inCur);
  if (firstCur > 0) {
    out += `<rect class="win-cur" x="${L + firstCur * slot}" y="${T}" width="${(n - firstCur) * slot}" height="${H - T - B}"/>`;
    out += `<text class="axis win-label" x="${L + firstCur * slot + 4}" y="${T + 10}">ბოლო ${s.months} თვე</text>`;
    out += `<text class="axis win-label" x="${L + 4}" y="${T + 10}">წინა ${s.months} თვე</text>`;
  }
  s.series.forEach((m, i) => {
    const x0 = L + i * slot + (slot - (2 * bw + 2)) / 2;
    const tip = `${m.label}: გაიცა ${m.assigned}, დასრულდა ${m.completed}`;
    out += `<g class="hit" data-tip="${svgEsc(tip)}"><rect class="hit-area" x="${L + i * slot}" y="${T}" width="${slot}" height="${H - T - B}"/>`;
    out += `<path class="s-assigned" d="${barPath(x0, y(m.assigned), bw, y(0) - y(m.assigned))}"/>`;
    out += `<path class="s-completed" d="${barPath(x0 + bw + 2, y(m.completed), bw, y(0) - y(m.completed))}"/></g>`;
    out += `<text class="axis" x="${L + i * slot + slot / 2}" y="${H - 10}" text-anchor="middle">${svgEsc(m.label)}</text>`;
  });
  // საშუალო დასრულება თვეში — ორივე პერიოდისთვის
  if (firstCur > 0) {
    const seg = (from, to, v, label) =>
      v === null
        ? ''
        : `<line class="avg-line" x1="${L + from * slot}" x2="${L + to * slot}" y1="${y(v)}" y2="${y(v)}"/><text class="avg-label" x="${L + to * slot - 4}" y="${y(v) - 5}" text-anchor="end">${label} ${fmtNum(v, 1)}</text>`;
    out += seg(Math.max(0, firstCur - s.months), firstCur, s.prev.perMonthCompleted, 'საშ.');
    out += seg(firstCur, n, s.cur.perMonthCompleted, 'საშ.');
  }
  out += `<line class="baseline" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
  return `<div class="viz-legend"><span><i class="sw s-assigned"></i>გაიცა</span><span><i class="sw s-completed"></i>დასრულდა (დაბრუნდა)</span><span><i class="sw avg"></i>საშუალოდ დასრულდა თვეში</span></div>
    ${out}
    ${tableView(['თვე', 'გაიცა', 'დასრულდა'], s.series.map((m) => [esc(m.label), m.assigned, m.completed]))}`;
}

/* ---------------- 2. უბნების სიახლე ---------------- */
function freshnessBar(s) {
  const total = s.freshness.reduce((t, b) => t + b.count, 0);
  if (!total) return '<p class="empty">უბნები ჯერ არ არის</p>';
  const W = 720;
  const H = 34;
  let x = 0;
  let out = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="უბნები ბოლო დამუშავების სიძველით"><defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="f-never"/><line x1="0" y1="0" x2="0" y2="6" class="hatch-line"/></pattern></defs>`;
  const parts = s.freshness.filter((b) => b.count);
  parts.forEach((b, i) => {
    const w = (W * b.count) / total - (i < parts.length - 1 ? 2 : 0);
    const r = 4;
    const first = i === 0;
    const last = i === parts.length - 1;
    const d = `M${x + (first ? r : 0)},0H${x + w - (last ? r : 0)}${last ? `Q${x + w},0 ${x + w},${r}V${H - r}Q${x + w},${H} ${x + w - r},${H}` : `V${H}`}H${x + (first ? r : 0)}${
      first ? `Q${x},${H} ${x},${H - r}V${r}Q${x},0 ${x + r},0` : `V0`
    }Z`;
    out += `<g class="hit" data-tip="${svgEsc(`${b.label}: ${b.count} უბანი (${fmtNum((100 * b.count) / total)}%)`)}"><path class="f-${b.key}" d="${d}"/>`;
    if (w > 30) out += `<text class="bar-label" x="${x + w / 2}" y="${H / 2 + 5}" text-anchor="middle">${b.count}</text>`;
    out += '</g>';
    x += w + 2;
  });
  out += '</svg>';
  return `${out}<div class="viz-legend">${s.freshness
    .map((b) => `<span><i class="sw f-${b.key}"></i>${b.label} <b>${b.count}</b></span>`)
    .join('')}</div>
    <p class="hint">ბოლო დასრულებიდან (დაბრუნებიდან) გასული დრო. „არასდროს“ — ჯერ არცერთხელ დაბრუნებულა.</p>`;
}

/* ---------------- 3. დამუშავების ხანგრძლივობა ---------------- */
function durationChart(s) {
  const W = 440;
  const H = 230;
  const L = 34;
  const R = 8;
  const T = 18;
  const B = 30;
  const bins = s.durationBins;
  const max = niceMax(Math.max(1, ...bins.map((b) => b.count)));
  const slot = (W - L - R) / bins.length;
  const bw = Math.min(48, slot - 10);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  let out = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="რამდენ ხანში დასრულდა უბნები (ბოლო 12 თვე)">`;
  for (const v of [0, max / 2, max].filter(Number.isInteger)) out += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  const normIdx = bins.findIndex((b) => b.overNorm);
  bins.forEach((b, i) => {
    const x = L + i * slot + (slot - bw) / 2;
    out += `<g class="hit" data-tip="${svgEsc(`${b.label}: ${b.count} უბანი${b.overNorm ? ' — ნორმაზე მეტი' : ''}`)}"><rect class="hit-area" x="${L + i * slot}" y="${T}" width="${slot}" height="${H - T - B}"/>`;
    out += `<path class="${b.overNorm ? 's-over' : 's-duration'}" d="${barPath(x, y(b.count), bw, y(0) - y(b.count))}"/>`;
    if (b.count) out += `<text class="bar-value" x="${x + bw / 2}" y="${y(b.count) - 5}" text-anchor="middle">${b.count}</text>`;
    out += `</g><text class="axis" x="${L + i * slot + slot / 2}" y="${H - 10}" text-anchor="middle">${svgEsc(b.label.replace(' თვე', ''))}</text>`;
  });
  if (normIdx > 0) {
    const nx = L + normIdx * slot;
    out += `<line class="norm-line" x1="${nx}" x2="${nx}" y1="${T - 8}" y2="${y(0)}"/><text class="avg-label" x="${nx + 5}" y="${T}">ნორმა: ${Math.round(s.normDays / 30.44)} თვე</text>`;
  }
  out += `<line class="baseline" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/><text class="axis" x="${W - R}" y="${H}" text-anchor="end">თვე</text></svg>`;
  return `${out}
    <div class="viz-legend"><span><i class="sw s-duration"></i>ნორმის ფარგლებში</span><span><i class="sw s-over"></i>ნორმაზე მეტი</span></div>
    ${tableView(['ხანგრძლივობა', 'უბანი'], bins.map((b) => [esc(b.label), b.count]))}`;
}

/* ---------------- 4. წევრები ---------------- */
function peopleChart(s) {
  const rows = s.people.filter((p) => p.completed).slice(0, 10);
  if (!rows.length) return `<p class="empty">ბოლო ${s.months} თვეში დასრულებული უბანი არ არის</p>`;
  const W = 440;
  const rowH = 26;
  const L = 150;
  const R = 30;
  const H = rows.length * rowH + 4;
  const max = Math.max(...rows.map((r) => r.completed));
  let out = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="ვინ რამდენი უბანი დაასრულა">`;
  rows.forEach((r, i) => {
    const yy = i * rowH + 4;
    const w = ((W - L - R) * r.completed) / max;
    const name = r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name;
    out += `<g class="hit" data-tip="${svgEsc(`${r.name}: დაასრულა ${r.completed}${r.avgDays !== null ? `, საშუალოდ ${fmtNum(r.avgDays)} დღეში` : ''}${r.open ? `; ახლა აქვს ${r.open}` : ''}`)}">`;
    out += `<rect class="hit-area" x="0" y="${yy - 2}" width="${W}" height="${rowH}"/>`;
    out += `<text class="axis name" x="${L - 8}" y="${yy + 15}" text-anchor="end">${svgEsc(name)}</text>`;
    out += `<path class="s-assigned" d="${hbarPath(L, yy + 3, w, rowH - 10)}"/>`;
    out += `<text class="bar-value" x="${L + w + 6}" y="${yy + 15}">${r.completed}</text></g>`;
  });
  out += `<line class="baseline" x1="${L}" x2="${L}" y1="0" y2="${H}"/></svg>`;
  return `${out}${tableView(
    ['წევრი', 'დაასრულა', 'საშ. დღე', 'ახლა აქვს', 'ვადაგადაც.'],
    s.people.map((p) => [esc(p.name), p.completed, fmtNum(p.avgDays), p.open, p.overdue])
  )}`;
}

/* ---------------- რუკა ---------------- */
const BUCKET_COLOR_VAR = { b4: '--fresh-1', b6: '--fresh-2', b12: '--fresh-3', old: '--fresh-4', never: '--fresh-never' };
function drawStatsMap(s) {
  const el = $('#statsMap');
  if (statsMap) {
    statsMap.remove();
    statsMap = null;
  }
  const withGeo = s.territories.filter((t) => t.geometry);
  if (!el || !withGeo.length || !window.L) {
    if (el) el.closest('.stats-card').hidden = true;
    return;
  }
  statsMap = L.map(el, { zoomControl: true, attributionControl: false, scrollWheelZoom: false });
  MapKit.attachBasemaps(statsMap, { storage: 'stats' });
  const css = getComputedStyle(el);
  const group = L.featureGroup().addTo(statsMap);
  for (const t of withGeo) {
    const color = css.getPropertyValue(BUCKET_COLOR_VAR[t.bucket]).trim() || '#888';
    const layer = L.geoJSON(t.geometry, {
      style: { color: '#fff', weight: 1.5, fillColor: color, fillOpacity: t.bucket === 'never' ? 0.55 : 0.75, dashArray: t.bucket === 'never' ? '4 3' : null },
    });
    const when = t.lastDone ? `ბოლოს დასრულდა ${fmtDate(t.lastDone)} (${fmtNum(t.monthsAgo, 1)} თვის წინ)` : 'ჯერ არასდროს დასრულებულა';
    layer.bindTooltip(`<b>№${esc(t.number)}${t.name ? ' · ' + esc(t.name) : ''}</b><br>${when}${t.assigned ? `<br>ახლა: ${esc(t.memberName)}${t.overdue ? ' — ვადაგადაცილებული' : ''}` : ''}`, { sticky: true });
    layer.on('click', () => {
      const a = document.createElement('a');
      a.dataset.action = 'terr-show';
      a.dataset.id = t.id;
      dispatchAction(a);
    });
    group.addLayer(layer);
  }
  statsMap.fitBounds(group.getBounds(), { padding: [12, 12] });
}

/* ---------------- tooltip ---------------- */
function bindTips(root) {
  const tip = $('#vizTip', root);
  root.addEventListener('pointermove', (e) => {
    const g = e.target.closest('[data-tip]');
    if (!g) {
      tip.hidden = true;
      $$('.hit.on', root).forEach((x) => x.classList.remove('on'));
      return;
    }
    $$('.hit.on', root).forEach((x) => x !== g && x.classList.remove('on'));
    g.classList.add('on');
    tip.textContent = g.dataset.tip;
    tip.hidden = false;
    const r = root.getBoundingClientRect();
    const x = Math.min(e.clientX - r.left + 14, r.width - tip.offsetWidth - 8);
    tip.style.left = `${Math.max(4, x)}px`;
    tip.style.top = `${e.clientY - r.top + 16}px`;
  });
  root.addEventListener('pointerleave', () => (tip.hidden = true));
}

/* ---------------- სიები ---------------- */
function staleList(s) {
  const list = s.territories
    .filter((t) => !t.assigned && (t.bucket === 'old' || t.bucket === 'never' || t.bucket === 'b12'))
    .sort((a, b) => (b.monthsAgo === null ? 1e9 : b.monthsAgo) - (a.monthsAgo === null ? 1e9 : a.monthsAgo))
    .slice(0, 12);
  if (!list.length) return '<p class="empty">6 თვეზე დიდხანს დაუმუშავებელი თავისუფალი უბანი არ არის</p>';
  return `<div class="table-wrap"><table class="table"><thead><tr><th>უბანი</th><th>ბოლოს დასრულდა</th><th>გავიდა</th><th class="no-print"></th></tr></thead><tbody>${list
    .map(
      (t) => `<tr><td><a href="#" data-action="terr-show" data-id="${t.id}">№${esc(t.number)}${t.name ? ' · ' + esc(t.name) : ''}</a></td>
        <td>${t.lastDone ? fmtDate(t.lastDone) : '<span class="muted">—</span>'}</td>
        <td><span class="status-pill ${t.bucket === 'b12' ? 'dueSoon' : 'overdue'}">${t.lastDone ? `${fmtNum(t.monthsAgo)} თვე` : 'არასდროს'}</span></td>
        <td class="no-print">${isViewer() ? '' : `<button class="btn sm" data-action="assign" data-id="${t.id}">${ico('hand-out')}გაცემა</button>`}</td></tr>`
    )
    .join('')}</tbody></table></div>`;
}

function overdueList(s) {
  const list = s.territories.filter((t) => t.overdue).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  if (!list.length) return '<p class="empty">ვადაგადაცილებული უბანი არ არის</p>';
  return `<div class="table-wrap"><table class="table"><thead><tr><th>უბანი</th><th>ვისთანაა</th><th>ვადა</th></tr></thead><tbody>${list
    .map(
      (t) => `<tr><td><a href="#" data-action="terr-show" data-id="${t.id}">№${esc(t.number)}${t.name ? ' · ' + esc(t.name) : ''}</a></td><td>${esc(t.memberName || '')}</td><td class="c-overdue">${fmtDate(t.dueAt)}</td></tr>`
    )
    .join('')}</tbody></table></div>`;
}

function qualityList(s) {
  const q = s.quality;
  const row = (ok, text, n) => `<li class="${ok ? 'ok' : 'warn'}">${ico(ok ? 'check' : 'alert')}<span>${text}${n !== undefined ? `: <b>${n}</b>` : ''}</span></li>`;
  return `<ul class="quality-list">
    ${row(!q.noGeometry, 'უბანი საზღვრის გარეშე', q.noGeometry)}
    ${row(!q.noCard, 'უბანი ბარათის გარეშე', q.noCard)}
    ${row(!q.noImage, 'უბანი სურათის გარეშე', q.noImage)}
    ${row(!q.openIssues, 'მოუგვარებელი ხარვეზი რუკაზე', q.openIssues)}
    ${q.avgIssueDays !== null ? `<li class="ok">${ico('clock')}<span>ხარვეზი საშუალოდ გვარდება <b>${fmtNum(q.avgIssueDays)}</b> დღეში</span></li>` : ''}
    ${s.idleMembers.length ? `<li class="warn">${ico('users')}<span>აქტიური წევრი, რომელსაც 12 თვეში უბანი არ აუღია: <b>${s.idleMembers.length}</b> <span class="muted">(${esc(s.idleMembers.slice(0, 8).join(', '))}${s.idleMembers.length > 8 ? '…' : ''})</span></span></li>` : ''}
    ${s.concentrationPct !== null ? `<li class="${s.concentrationPct > 60 ? 'warn' : 'ok'}">${ico('target')}<span>დასრულებების <b>${fmtNum(s.concentrationPct)}%</b> მოდის 3 ყველაზე აქტიურ წევრზე</span></li>` : ''}
  </ul>`;
}

/* ---------------- მთავარი შეჯამება სიტყვებით ---------------- */
function summarySentence(s) {
  const c = s.cur;
  const parts = [];
  if (c.coverage !== null) parts.push(`ბოლო ${s.months} თვეში დამუშავდა უბნების <b>${fmtNum(c.coverage)}%</b> (${c.completedTerritories} / ${c.territories})`);
  if (c.fullCoverMonths !== null) parts.push(`ამ ტემპით მთელი ტერიტორია დამუშავდება დაახლოებით <b>${fmtNum(c.fullCoverMonths)} თვეში</b>`);
  if (c.stale) parts.push(`<b>${c.stale}</b> უბანი ${s.staleMonths} თვეზე მეტია არ დამუშავებულა`);
  if (s.now.overdue) parts.push(`<b>${s.now.overdue}</b> ვადაგადაცილებულია`);
  return parts.length ? `<p class="stats-summary">${parts.join('; ')}.</p>` : '';
}

/* ---------------- ხედი ---------------- */
function renderStats() {
  const root = $('#view-stats');
  const today = state.today || new Date().toISOString().slice(0, 10);
  const s = UbnebiStats.compute(state, { today, months: statsMonths, seriesMonths: Math.max(12, 2 * statsMonths) });
  const c = s.cur;
  const p = s.prev;
  const w = s.windows;
  root.innerHTML = `
    ${pageHead(
      'სტატისტიკა',
      `ბოლო ${s.months} თვე (${fmtDate(w.cur.from)} – ${fmtDate(w.cur.to)}) წინა ${s.months} თვესთან შედარებით`,
      `<button class="btn" id="statsPrint" title="ერთი ამონაბეჭდი სარაიონო ზედამხედველის მონახულებისთვის">${ico('print')}ზედამხედველისთვის</button>`
    )}
    <div class="stats-root">
      <div id="vizTip" class="viz-tip" hidden></div>
      <div class="toolbar no-print">
        <span class="tool-group actions" role="group" aria-label="შედარების პერიოდი">
          ${[3, 6, 12].map((m) => `<button class="btn sm" data-months="${m}" aria-pressed="${statsMonths === m}">${m} თვე</button>`).join('')}
        </span>
        <span class="muted small">შედარება: ბოლო ${s.months} თვე ↔ წინა ${s.months} თვე</span>
      </div>
      <h2 class="print-only">${esc(state.settings.congregationName || '')} — უბნების სტატისტიკა · ${fmtDate(today)}</h2>
      ${summarySentence(s)}

      <div class="kpi-grid">
        ${kpi({ label: 'დამუშავებული უბნები', cur: c.coverage, prev: p.coverage, unit: '%', hint: `რამდენი უბანი დაბრუნდა (დასრულდა) ბოლო ${s.months} თვეში, მთლიანის %` })}
        ${kpi({ label: `დაუმუშავებელი ${s.staleMonths}+ თვე`, cur: c.stale, prev: p.stale, better: 'down', hint: `უბნები, რომლებიც ${s.staleMonths} თვეზე მეტია არ დასრულებულა (ან არასდროს) — პერიოდის ბოლოს` })}
        ${kpi({ label: 'დამუშავების დრო (მედიანა)', cur: c.medianDays, prev: p.medianDays, unit: ' დღე', better: 'down', hint: `გაცემიდან დაბრუნებამდე; საშუალო: ${fmtNum(c.avgDays)} დღე` })}
        ${kpi({ label: 'ნორმაში დასრულდა', cur: c.withinNormPct, prev: p.withinNormPct, unit: '%', hint: `დაბრუნებული ${Math.round(s.normDays / 30.44)} თვეში ან უფრო ადრე` })}
        ${kpi({ label: 'ვადაში დაბრუნდა', cur: c.onTimePct, prev: p.onTimePct, unit: '%', hint: 'დაბრუნების თარიღი ≤ დათქმული ვადა' })}
        ${kpi({ label: 'დასრულება თვეში (საშ.)', cur: c.perMonthCompleted, prev: p.perMonthCompleted, d: 1 })}
        ${kpi({ label: 'გაცემა თვეში (საშ.)', cur: c.perMonthAssigned, prev: p.perMonthAssigned, d: 1 })}
        ${kpi({ label: 'წევრების მონაწილეობა', cur: c.participationPct, prev: p.participationPct, unit: '%', hint: `აქტიური წევრებიდან რამდენმა აიღო უბანი (${c.participants})` })}
        ${kpi({ label: 'ლოდინი ხელახლა გაცემამდე', cur: c.avgIdleDays, prev: p.avgIdleDays, unit: ' დღე', better: 'down', hint: 'დაბრუნებიდან იმავე უბნის შემდეგ გაცემამდე, საშუალოდ' })}
        ${kpi({ label: 'მთელი ტერიტორიის დაფარვა', cur: c.fullCoverMonths, prev: p.fullCoverMonths, unit: ' თვე', better: 'down', hint: 'რამდენ თვეში დამუშავდება ყველა უბანი ამ პერიოდის ტემპით' })}
      </div>

      <div class="now-strip">
        <span><b>${s.now.total}</b> უბანი</span>
        <span><span class="status-pill assigned">${s.now.assigned}</span> გაცემულია</span>
        <span><span class="status-pill available">${s.now.available}</span> თავისუფალია</span>
        <span><span class="status-pill overdue">${s.now.overdue}</span> ვადაგადაცილებული</span>
      </div>

      <section class="stats-card">${panelHead('გაცემა და დასრულება თვეების მიხედვით', 'calendar')}${monthlyChart(s)}</section>
      <section class="stats-card">${panelHead('რამდენი ხნის წინ დამუშავდა უბნები', 'clock')}${freshnessBar(s)}<div id="statsMap" class="stats-map"></div></section>
      <div class="stats-two">
        <section class="stats-card">${panelHead('რამდენ ხანში სრულდება უბანი', 'target')}<p class="hint">ბოლო 12 თვის დაბრუნებები</p>${durationChart(s)}</section>
        <section class="stats-card">${panelHead(`ვინ რამდენი დაასრულა (${s.months} თვე)`, 'users')}${peopleChart(s)}</section>
      </div>
      <div class="stats-two">
        <section class="stats-card">${panelHead('დიდი ხნის დაუმუშავებელი თავისუფალი უბნები', 'alert')}${staleList(s)}</section>
        <section class="stats-card">${panelHead('ვადაგადაცილებული', 'bell')}${overdueList(s)}</section>
      </div>
      <section class="stats-card">${panelHead('ჩანაწერების სისრულე', 'check')}${qualityList(s)}</section>
    </div>`;

  $$('[data-months]', root).forEach((b) =>
    b.addEventListener('click', () => {
      statsMonths = Number(b.dataset.months);
      renderStats();
    })
  );
  $('#statsPrint', root).addEventListener('click', () => window.print());
  bindTips($('.stats-root', root));
  drawStatsMap(s);
}
