/* =========================================================
   ჟურნალი — ორი ჩანართი:
   1. უბნების მოძრაობა: გაცემა/დაბრუნება ქაღალდის ჩანაწერში გადასატანად (ქრონოლოგიურად ან
      უბნების მიხედვით), „ქაღალდზე გადატანილია“ ნიშნით — შემდეგ ჯერზე მხოლოდ ახალი ჩანს.
   2. ყველა ქმედება: ვინ, როდის, რა შეცვალა (domain.js-ის ჟურნალი, /api/log).
   app.js-ის გლობალურებს იყენებს (state, api, esc, ico, fmtDate, fmtWhen, pageHead, toast …).
   ========================================================= */
'use strict';

let journalTab = 'moves'; // moves | log
let movesPeriod = null; // since | sy | prevsy | all — პირველად: ნიშნის არსებობის მიხედვით
let movesLayout = 'time'; // time | terr
let journalLog = null; // /api/log-ის პასუხი (ქეში ჩანართზე)
let logFilter = { q: '', by: '', col: '', from: '', to: '' };
let logShown = 200;

const ACTION_LABEL = {
  create: _t('დამატება'),
  update: _t('შეცვლა'),
  delete: _t('წაშლა'),
  assign: _t('გაცემა'),
  return: _t('დაბრუნება'),
  remind: _t('შეხსენება'),
  import: _t('იმპორტი'),
  paper: _t('ქაღალდზე გადატანა'),
};
const COLLECTION_LABEL = {
  territories: _t('უბნები'),
  members: _t('წევრები'),
  assignments: _t('გაცემა/დაბრუნება'),
  cards: _t('ბარათები'),
  notes: _t('შენიშვნები რუკაზე'),
  congregation: _t('კრების ტერიტორია'),
  settings: _t('პარამეტრები'),
};
const FIELD_LABEL = {
  name: _t('სახელი'),
  phone: _t('ტელეფონი'),
  email: _t('ელფოსტა'),
  notes: _t('შენიშვნა'),
  active: _t('აქტიური'),
  number: _t('ნომერი'),
  description: _t('აღწერა'),
  image: _t('სურათი'),
  geometry: _t('საზღვარი'),
  assignedAt: _t('გაცემა'),
  dueAt: _t('ვადა'),
  returnedAt: _t('დაბრუნება'),
  remindedAt: _t('შეხსენება'),
  member: _t('წევრი'),
  text: _t('ტექსტი'),
  type: _t('ტიპი'),
  territoryId: _t('უბანი'),
  resolvedAt: _t('მოგვარებულია'),
  overlays: _t('ნახაზები'),
  frame: _t('ჩარჩო'),
  locality: _t('დასახლება'),
  base: _t('ფონი'),
  baseOpacity: _t('ფონის სიმკვეთრე'),
  xray: _t('რენტგენი'),
  qr: 'QR',
  compass: _t('კომპასი'),
  building: _t('შენობა'),
  congregationName: _t('კრების სახელი'),
  defaultMonths: _t('ვადა (თვე)'),
  warnDays: _t('გაფრთხილება (დღე)'),
  reminderOverdue: _t('შეხსენების ტექსტი (ვადაგადაცილებული)'),
  reminderSoon: _t('შეხსენების ტექსტი (ახლოვდება)'),
  cardCenter: _t('ბარათის ცენტრი'),
  cardLocality: _t('ბარათის დასახლება'),
  paperMarkAt: _t('ქაღალდზე გადატანა'),
  roles: _t('როლები'),
  roleOf: _t('როლების მინიჭება'),
};

const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const isStamp = (v) => /^\d{4}-\d{2}-\d{2}T/.test(v || '');
const fmtVal = (v) => (isDay(v) ? fmtDate(v) : isStamp(v) ? fmtWhen(v, true) : v);

/** სამსახურებრივი წელი: 1 სექტემბერი — 31 აგვისტო. offset 0 — მიმდინარე, -1 — წინა. */
function serviceYear(offset) {
  const now = new Date();
  const startYear = (now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1) + offset;
  return { from: `${startYear}-09-01`, to: `${startYear + 1}-08-31`, label: `${startYear}/${String(startYear + 1).slice(2)}` };
}

/* ---------------- უბნების მოძრაობა ---------------- */
/** ყველა გაცემა/დაბრუნება მოვლენად: date — რა დღით, rec — როდის ჩაიწერა პროგრამაში. */
function moveEvents() {
  const out = [];
  for (const a of state.assignments) {
    out.push({ a, kind: 'out', date: a.assignedAt, rec: a.createdAt || '' });
    if (a.returnedAt) out.push({ a, kind: 'in', date: a.returnedAt, rec: a.returnRecordedAt || a.updatedAt || '' });
  }
  return out;
}

function movesRange() {
  const mark = state.settings.paperMarkAt;
  if (movesPeriod === 'since') return { since: mark, label: mark ? _t('ბოლო გადატანის ({date}) შემდეგ', { date: fmtWhen(mark, true) }) : _t('ყველა') };
  if (movesPeriod === 'sy') {
    const y = serviceYear(0);
    return { from: y.from, to: y.to, label: _t('სამსახურებრივი წელი {y}', { y: y.label }) };
  }
  if (movesPeriod === 'prevsy') {
    const y = serviceYear(-1);
    return { from: y.from, to: y.to, label: _t('სამსახურებრივი წელი {y}', { y: y.label }) };
  }
  return { label: _t('მთელი ისტორია') };
}

const inRange = (ev, r) => (r.since ? ev.rec > r.since : (!r.from || ev.date >= r.from) && (!r.to || ev.date <= r.to));
const terrNo = (a) => {
  const t = state.territories.find((x) => x.id === a.territoryId);
  return t ? t.number : a.territoryNumber;
};
const terrName = (a) => {
  const t = state.territories.find((x) => x.id === a.territoryId);
  return t ? t.name || '' : '';
};
const numSort = (x, y) => String(x).localeCompare(String(y), I18N.LOCALE, { numeric: true });

function renderMoves(box) {
  const mark = state.settings.paperMarkAt;
  if (!movesPeriod) movesPeriod = mark ? 'since' : 'sy';
  const r = movesRange();
  const events = moveEvents()
    .filter((e) => inRange(e, r))
    .sort((x, y) => (x.date + x.rec).localeCompare(y.date + y.rec));
  const isNew = (e) => !mark || e.rec > mark;
  const newCount = moveEvents().filter(isNew).length;

  const controls = `
    <div class="toolbar journal-filters no-print">
      <label>${_t('პერიოდი')} <select id="movesPeriod">
        <option value="since" ${movesPeriod === 'since' ? 'selected' : ''}>${mark ? _t('ბოლო გადატანის შემდეგ') : _t('გადატანა ჯერ არ მონიშნულა')}</option>
        <option value="sy" ${movesPeriod === 'sy' ? 'selected' : ''}>${_t('მიმდინარე სამსახურებრივი წელი ({y})', { y: serviceYear(0).label })}</option>
        <option value="prevsy" ${movesPeriod === 'prevsy' ? 'selected' : ''}>${_t('წინა სამსახურებრივი წელი ({y})', { y: serviceYear(-1).label })}</option>
        <option value="all" ${movesPeriod === 'all' ? 'selected' : ''}>${_t('მთელი ისტორია')}</option>
      </select></label>
      <span class="tool-group actions" role="group" aria-label="${_t('დალაგება')}">
        <button class="btn sm" id="movesTime" aria-pressed="${movesLayout === 'time'}">${ico('list')}${_t('თარიღით')}</button>
        <button class="btn sm" id="movesTerr" aria-pressed="${movesLayout === 'terr'}">${ico('shape')}${_t('უბნების მიხედვით')}</button>
      </span>
    </div>
    <div class="journal-mark no-print">
      <p>${
        mark
          ? _t('ქაღალდზე ბოლოს გადატანილად მოინიშნა <b>{date}</b>. მას შემდეგ ჩაწერილი: <b>{n}</b>', { date: esc(fmtWhen(mark, true)), n: newCount })
          : _t('ქაღალდზე გადატანა ჯერ არ მონიშნულა — ყველა ჩანაწერი ახალია.')
      }</p>
      ${isViewer() ? '' : `<button class="btn" id="paperMark" ${newCount ? '' : 'disabled'} title="${_t('ახლანდელი მომენტი დაიმახსოვრება — შემდეგ ჯერზე მხოლოდ ამის მერე ჩაწერილი ჩანს')}">${ico('check')}${_t('ქაღალდზე გადატანილია')}</button>`}
    </div>`;

  let body;
  if (!events.length) body = `<p class="empty">${_t('ამ პერიოდში გაცემა/დაბრუნება არ არის')}</p>`;
  else if (movesLayout === 'time') {
    body = `<div class="table-wrap"><table class="table journal-table"><thead><tr><th>${_t('თარიღი')}</th><th>${_t('მოქმედება')}</th><th>${_t('უბანი')}</th><th>${_t('წევრი')}</th><th class="no-print">${_t('ჩაწერილია')}</th></tr></thead><tbody>${events
      .map(
        (e) => `<tr class="${isNew(e) && mark ? 'is-new' : ''}">
          <td class="nowrap">${fmtDate(e.date)}</td>
          <td><span class="move-kind ${e.kind}">${e.kind === 'out' ? _t('გაიცა') : _t('დაბრუნდა')}</span></td>
          <td class="nowrap">№${esc(terrNo(e.a))}${terrName(e.a) ? ` <span class="muted">${esc(terrName(e.a))}</span>` : ''}</td>
          <td>${esc(e.a.memberName)}</td>
          <td class="no-print muted small nowrap">${e.rec ? esc(fmtWhen(e.rec, true)) : '—'}${isNew(e) && mark ? ` <span class="status-pill dueSoon">${_t('ახალი')}</span>` : ''}</td>
        </tr>`
      )
      .join('')}</tbody></table></div>`;
  } else {
    // ქაღალდის ჩანაწერის სახით: უბანი → ვინ, როდის გაიცა, როდის დაბრუნდა
    const byTerr = new Map();
    for (const e of events) {
      if (!byTerr.has(e.a.territoryId)) byTerr.set(e.a.territoryId, new Map());
      byTerr.get(e.a.territoryId).set(e.a.id, e.a);
    }
    const ids = [...byTerr.keys()].sort((x, y) => numSort(terrNo([...byTerr.get(x).values()][0]), terrNo([...byTerr.get(y).values()][0])));
    body = ids
      .map((tid) => {
        const list = [...byTerr.get(tid).values()].sort((x, y) => x.assignedAt.localeCompare(y.assignedAt));
        const first = list[0];
        const before = state.assignments
          .filter((a) => a.territoryId === tid && a.returnedAt && a.returnedAt < first.assignedAt)
          .map((a) => a.returnedAt)
          .sort()
          .pop();
        return `<section class="journal-terr">
          <h3>${_t('უბანი №{n}', { n: esc(terrNo(first)) })}${terrName(first) ? ` · ${esc(terrName(first))}` : ''}
            <span class="muted small">${_t('ბოლოს დასრულდა: {date}', { date: before ? fmtDate(before) : '—' })}</span></h3>
          <table class="table journal-table"><thead><tr><th>${_t('წევრი')}</th><th>${_t('გაიცა')}</th><th>${_t('დაბრუნდა')}</th></tr></thead><tbody>${list
            .map(
              (a) => `<tr><td>${esc(a.memberName)}</td><td class="nowrap">${fmtDate(a.assignedAt)}</td><td class="nowrap">${
                a.returnedAt ? fmtDate(a.returnedAt) : `<span class="muted">${_t('გაცემულია')}</span>`
              }</td></tr>`
            )
            .join('')}</tbody></table>
        </section>`;
      })
      .join('');
  }

  box.innerHTML = `${controls}
    <h2 class="print-only">${esc(state.settings.congregationName || '')} — ${_t('უბნების მოძრაობა')} · ${esc(r.label)}</h2>
    ${body}`;

  $('#movesPeriod', box).addEventListener('change', (e) => {
    movesPeriod = e.target.value;
    renderMoves(box);
  });
  $('#movesTime', box).addEventListener('click', () => {
    movesLayout = 'time';
    renderMoves(box);
  });
  $('#movesTerr', box).addEventListener('click', () => {
    movesLayout = 'terr';
    renderMoves(box);
  });
  const btn = $('#paperMark', box);
  if (btn)
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog(_t('{n} ჩანაწერი ქაღალდზე გადატანილად მოინიშნება. შემდეგ ჯერზე „ბოლო გადატანის შემდეგ“ მხოლოდ ამის მერე ჩაწერილს აჩვენებს.', { n: newCount }), {
        okLabel: _t('მონიშვნა'),
      });
      if (!ok) return;
      movesPeriod = 'since';
      await act(() => api('PUT', '/api/settings', { paperMarkAt: new Date().toISOString() }), _t('მოინიშნა: ქაღალდზე გადატანილია'));
    });
}

/* ---------------- ყველა ქმედება ---------------- */
function changesText(changes) {
  return (changes || [])
    .map((c) => {
      const f = FIELD_LABEL[c.field] || c.field;
      if (c.from === null || c.to === null) {
        if (c.from === '' && c.to === null) return `${f}: ${_t('დაემატა')}`;
        if (c.from === null && c.to === '') return `${f}: ${_t('მოიხსნა')}`;
        return `${f}: ${_t('შეიცვალა')}`;
      }
      if (c.from === '') return `${f}: ${fmtVal(c.to)}`;
      if (c.to === '') return `${f}: ${fmtVal(c.from)} → ${_t('(ცარიელი)')}`;
      return `${f}: ${fmtVal(c.from)} → ${fmtVal(c.to)}`;
    })
    .join('; ');
}

function filteredLog() {
  const f = logFilter;
  const q = f.q.trim().toLowerCase();
  return (journalLog || []).filter((e) => {
    if (f.by && (e.by || '') !== f.by) return false;
    if (f.col && (e.collection || '') !== f.col) return false;
    const day = (e.at || '').slice(0, 10);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (q && !`${e.label} ${changesText(e.changes)} ${e.by || ''} ${ACTION_LABEL[e.action] || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

async function renderLog(box) {
  if (!journalLog) {
    box.innerHTML = `<p class="empty">${_t('იტვირთება…')}</p>`;
    try {
      journalLog = (await api('GET', '/api/log')).entries || [];
    } catch (e) {
      box.innerHTML = `<p class="empty">${_t('ჟურნალი ვერ ჩაიტვირთა: {msg}', { msg: esc(e.message) })}</p>`;
      return;
    }
    if (!box.isConnected) return;
  }
  const people = [...new Set(journalLog.map((e) => e.by || ''))].sort();
  const cols = [...new Set(journalLog.map((e) => e.collection).filter(Boolean))];
  box.innerHTML = `
    <div class="toolbar journal-filters no-print">
      <label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="logQ" placeholder="${_t('ძებნა: უბანი, წევრი, ველი…')}" value="${esc(logFilter.q)}"></label>
      <select id="logBy" aria-label="${_t('ვინ')}"><option value="">${_t('ყველა ადამიანი')}</option>${people
        .map((p) => `<option value="${esc(p)}" ${logFilter.by === p ? 'selected' : ''}>${p ? esc(p) : _t('ეს კომპიუტერი / უცნობი')}</option>`)
        .join('')}</select>
      <select id="logCol" aria-label="${_t('რა')}"><option value="">${_t('ყველაფერი')}</option>${cols
        .map((c) => `<option value="${c}" ${logFilter.col === c ? 'selected' : ''}>${COLLECTION_LABEL[c] || c}</option>`)
        .join('')}</select>
      <label class="nowrap">${_t('დან')} <input type="date" id="logFrom" value="${esc(logFilter.from)}"></label>
      <label class="nowrap">${_t('მდე')} <input type="date" id="logTo" value="${esc(logFilter.to)}"></label>
    </div>
    <div id="logRows"></div>`;
  const rows = $('#logRows', box);
  const draw = () => {
    const list = filteredLog();
    rows.innerHTML = list.length
      ? `<p class="muted small no-print">${_t('{n} ჩანაწერი', { n: list.length })}${journalLog.length >= 5000 ? ` ${_t('(ინახება ბოლო 5000)')}` : ''}</p>
        <div class="table-wrap"><table class="table journal-table"><thead><tr><th>${_t('როდის')}</th><th>${_t('ვინ')}</th><th>${_t('ქმედება')}</th><th>${_t('რა')}</th><th>${_t('დეტალები')}</th></tr></thead><tbody>${list
          .slice(0, logShown)
          .map(
            (e) => `<tr>
              <td class="nowrap">${esc(fmtWhen(e.at, true))}</td>
              <td class="small">${e.by ? esc(e.by) : '<span class="muted">—</span>'}</td>
              <td class="nowrap"><span class="log-action ${esc(e.action)}">${ACTION_LABEL[e.action] || esc(e.action)}</span></td>
              <td>${esc(e.label)}</td>
              <td class="small">${esc(changesText(e.changes))}</td>
            </tr>`
          )
          .join('')}</tbody></table></div>
        ${list.length > logShown ? `<div class="btn-row no-print"><button class="btn" id="logMore">${_t('მეტის ჩვენება ({n})', { n: list.length - logShown })}</button></div>` : ''}`
      : `<p class="empty">${_t('ჩანაწერი არ მოიძებნა')}</p>`;
    const more = $('#logMore', rows);
    if (more)
      more.addEventListener('click', () => {
        logShown += 500;
        draw();
      });
  };
  const bind = (sel, key, ev = 'change') =>
    $(sel, box).addEventListener(ev, (e) => {
      logFilter[key] = e.target.value;
      logShown = 200;
      draw();
    });
  bind('#logQ', 'q', 'input');
  bind('#logBy', 'by');
  bind('#logCol', 'col');
  bind('#logFrom', 'from');
  bind('#logTo', 'to');
  draw();
}

/* ---------------- CSV (Excel-ისთვის) ---------------- */
function journalCsv() {
  const cell = (v) => `"${String(v === undefined || v === null ? '' : v).replace(/"/g, '""')}"`;
  let rows;
  let name;
  if (journalTab === 'moves') {
    const r = movesRange();
    rows = [[_t('თარიღი'), _t('მოქმედება'), _t('უბანი'), _t('დასახელება'), _t('წევრი')]].concat(
      moveEvents()
        .filter((e) => inRange(e, r))
        .sort((x, y) => (x.date + x.rec).localeCompare(y.date + y.rec))
        .map((e) => [fmtDate(e.date), e.kind === 'out' ? _t('გაიცა') : _t('დაბრუნდა'), terrNo(e.a), terrName(e.a), e.a.memberName])
    );
    name = 'ubnebis-modzraoba';
  } else {
    rows = [[_t('როდის'), _t('ვინ'), _t('ქმედება'), _t('რა'), _t('დეტალები')]].concat(
      filteredLog().map((e) => [fmtWhen(e.at, true), e.by || '', ACTION_LABEL[e.action] || e.action, e.label, changesText(e.changes)])
    );
    name = 'jurnali';
  }
  const csv = '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------- ხედი ---------------- */
function renderJournal() {
  const root = $('#view-journal');
  root.innerHTML = `
    ${pageHead(
      _t('ჟურნალი'),
      _t('უბნების მოძრაობა ქაღალდზე გადასატანად და სისტემის ყველა ქმედება'),
      `<button class="btn" id="journalCsv" title="${_t('ჩამოტვირთვა Excel-ისთვის (CSV)')}">${ico('download')}CSV</button>
       <button class="btn" id="journalPrint">${ico('print')}${_t('ბეჭდვა')}</button>`
    )}
    <div class="subtabs no-print" id="journalTabs">
      <button class="subtab ${journalTab === 'moves' ? 'active' : ''}" data-tab="moves">${_t('უბნების მოძრაობა')}</button>
      <button class="subtab ${journalTab === 'log' ? 'active' : ''}" data-tab="log">${_t('ყველა ქმედება')}</button>
    </div>
    <div id="journalBody"></div>`;
  $$('#journalTabs .subtab', root).forEach((b) =>
    b.addEventListener('click', () => {
      journalTab = b.dataset.tab;
      renderJournal();
    })
  );
  $('#journalPrint', root).addEventListener('click', () => window.print());
  $('#journalCsv', root).addEventListener('click', journalCsv);
  const body = $('#journalBody', root);
  if (journalTab === 'moves') renderMoves(body);
  else {
    journalLog = null; // ყოველ გახსნაზე ახალი (სინქრონიზაციამ შეიძლება დაამატა)
    renderLog(body);
  }
}
