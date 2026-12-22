'use strict';
/* უბნების მენეჯერი — იერსახე: ჟურნალი (უბნების მოძრაობა და ყველა ქმედება). წესები: views/common.js. */

/** „ვინ“ ფილტრში „ეს კომპიუტერი / უცნობი“ (ჩანაწერს ავტორი არ აქვს) — ცარიელი მნიშვნელობა „ყველას“ ნიშნავს. */
const UNKNOWN_BY = '~unknown~';

Views.journal = {
  /** გვერდის ჩარჩო ჩანართებით. tab = 'moves' | 'log' */
  page: (tab) => `
    ${pageHead(
      _t('ჟურნალი'),
      _t('უბნების მოძრაობა ქაღალდზე გადასატანად და სისტემის ყველა ქმედება'),
      `<button class="btn" id="journalXlsx" title="${_t('ჩამოტვირთვა Excel-ისთვის')}">${ico('download')}Excel</button>
       <button class="btn" id="journalPrint">${ico('print')}${_t('ბეჭდვა')}</button>`
    )}
    <div class="subtabs no-print" id="journalTabs">
      <button class="subtab ${tab === 'moves' ? 'active' : ''}" data-tab="moves">${_t('უბნების მოძრაობა')}</button>
      <button class="subtab ${tab === 'log' ? 'active' : ''}" data-tab="log">${_t('ყველა ქმედება')}</button>
    </div>
    <div id="journalBody"></div>`,

  /**
   * უბნების მოძრაობა.
   * m = { period ('since'|'sy'|'prevsy'|'all'), layout ('time'|'terr'), mark (ბოლო გადატანის დრო | ''), newCount, viewer,
   *       syLabel, prevSyLabel (სამსახურებრივი წლები), congName, rangeLabel,
   *       events: [{ date, kind ('out'|'in'), terrNo, terrName, memberName, rec, isNew }],
   *       groups: [{ terrNo, terrName, lastDone, rows: [{ memberName, assignedAt, returnedAt }] }] — მხოლოდ layout 'terr'-ზე }
   */
  moves: (m) => {
    const mark = m.mark;
    const controls = `
    <div class="toolbar journal-filters no-print">
      <label>${_t('პერიოდი')} <select id="movesPeriod">
        <option value="since" ${m.period === 'since' ? 'selected' : ''}>${mark ? _t('ბოლო გადატანის შემდეგ') : _t('გადატანა ჯერ არ მონიშნულა')}</option>
        <option value="sy" ${m.period === 'sy' ? 'selected' : ''}>${_t('მიმდინარე სამსახურებრივი წელი ({y})', { y: m.syLabel })}</option>
        <option value="prevsy" ${m.period === 'prevsy' ? 'selected' : ''}>${_t('წინა სამსახურებრივი წელი ({y})', { y: m.prevSyLabel })}</option>
        <option value="all" ${m.period === 'all' ? 'selected' : ''}>${_t('მთელი ისტორია')}</option>
      </select></label>
      <span class="tool-group actions" role="group" aria-label="${_t('დალაგება')}">
        <button class="btn sm" id="movesTime" aria-pressed="${m.layout === 'time'}">${ico('list')}${_t('თარიღით')}</button>
        <button class="btn sm" id="movesTerr" aria-pressed="${m.layout === 'terr'}">${ico('shape')}${_t('უბნების მიხედვით')}</button>
      </span>
    </div>
    <div class="journal-mark no-print">
      <p>${
        mark
          ? _t('ქაღალდზე ბოლოს გადატანილად მოინიშნა <b>{date}</b>. მას შემდეგ ჩაწერილი: <b>{n}</b>', { date: esc(fmtWhen(mark, true)), n: m.newCount })
          : _t('ქაღალდზე გადატანა ჯერ არ მონიშნულა — ყველა ჩანაწერი ახალია.')
      }</p>
      ${m.viewer ? '' : `<button class="btn" id="paperMark" ${m.newCount ? '' : 'disabled'} title="${_t('ახლანდელი მომენტი დაიმახსოვრება — შემდეგ ჯერზე მხოლოდ ამის მერე ჩაწერილი ჩანს')}">${ico('check')}${_t('ქაღალდზე გადატანილია')}</button>`}
    </div>`;

    let body;
    if (!m.events.length) body = `<p class="empty">${_t('ამ პერიოდში გაცემა/დაბრუნება არ არის')}</p>`;
    else if (m.layout === 'time') {
      body = `<div class="table-wrap"><table class="table journal-table"><thead><tr><th>${_t('თარიღი')}</th><th>${_t('მოქმედება')}</th><th>${_t('უბანი')}</th><th>${_t('წევრი')}</th><th class="no-print">${_t('ჩაწერილია')}</th></tr></thead><tbody>${m.events
        .map(
          (e) => `<tr class="${e.isNew && mark ? 'is-new' : ''}">
          <td class="nowrap">${fmtDate(e.date)}</td>
          <td><span class="move-kind ${e.kind}">${e.kind === 'out' ? _t('გაიცა') : _t('დაბრუნდა')}</span></td>
          <td class="nowrap">№${esc(e.terrNo)}${e.terrName ? ` <span class="muted">${esc(e.terrName)}</span>` : ''}</td>
          <td>${esc(e.memberName)}</td>
          <td class="no-print muted small nowrap">${e.rec ? esc(fmtWhen(e.rec, true)) : '—'}${e.isNew && mark ? ` <span class="status-pill dueSoon">${_t('ახალი')}</span>` : ''}</td>
        </tr>`
        )
        .join('')}</tbody></table></div>`;
    } else {
      // ქაღალდის ჩანაწერის სახით: უბანი → ვინ, როდის გაიცა, როდის დაბრუნდა
      body = m.groups
        .map(
          (g) => `<section class="journal-terr">
          <h3>${_t('უბანი №{n}', { n: esc(g.terrNo) })}${g.terrName ? ` · ${esc(g.terrName)}` : ''}
            <span class="muted small">${_t('ბოლოს დასრულდა: {date}', { date: g.lastDone ? fmtDate(g.lastDone) : '—' })}</span></h3>
          <table class="table journal-table"><thead><tr><th>${_t('წევრი')}</th><th>${_t('გაიცა')}</th><th>${_t('დაბრუნდა')}</th></tr></thead><tbody>${g.rows
            .map(
              (a) => `<tr><td>${esc(a.memberName)}</td><td class="nowrap">${fmtDate(a.assignedAt)}</td><td class="nowrap">${
                a.returnedAt ? fmtDate(a.returnedAt) : `<span class="muted">${_t('გაცემულია')}</span>`
              }</td></tr>`
            )
            .join('')}</tbody></table>
        </section>`
        )
        .join('');
    }

    return `${controls}
    <h2 class="print-only">${esc(m.congName || '')} — ${_t('უბნების მოძრაობა')} · ${esc(m.rangeLabel)}</h2>
    ${body}`;
  },

  /** „ყველა ქმედება“ — ჩატვირთვისას. */
  loading: () => `<p class="empty">${_t('იტვირთება…')}</p>`,
  /** „ყველა ქმედება“ — ჩატვირთვის შეცდომა. */
  loadError: (msg) => `<p class="empty">${_t('ჟურნალი ვერ ჩაიტვირთა: {msg}', { msg: esc(msg) })}</p>`,

  /**
   * ფილტრები და ცარიელი ადგილი სტრიქონებისთვის (#logRows).
   * m = { filter: { q, by, col, from, to }, people: [სახელი], cols: [{ value, label }] }
   */
  logFilters: (m) => {
    const f = m.filter;
    return `
    <div class="toolbar journal-filters no-print">
      <label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="logQ" placeholder="${_t('ძებნა: უბანი, წევრი, ველი…')}" value="${esc(f.q)}"></label>
      <select id="logBy" aria-label="${_t('ვინ')}"><option value="">${_t('ყველა ადამიანი')}</option>${m.people
        .map((p) => `<option value="${p ? esc(p) : UNKNOWN_BY}" ${f.by === (p || UNKNOWN_BY) ? 'selected' : ''}>${p ? esc(p) : _t('ეს კომპიუტერი / უცნობი')}</option>`)
        .join('')}</select>
      <select id="logCol" aria-label="${_t('რა')}"><option value="">${_t('ყველაფერი')}</option>${m.cols
        .map((c) => `<option value="${esc(c.value)}" ${f.col === c.value ? 'selected' : ''}>${esc(c.label)}</option>`)
        .join('')}</select>
      <label class="nowrap">${_t('დან')} <input type="date" id="logFrom" value="${esc(f.from)}"></label>
      <label class="nowrap">${_t('მდე')} <input type="date" id="logTo" value="${esc(f.to)}"></label>
    </div>
    <div id="logRows"></div>`;
  },

  /**
   * ჟურნალის სტრიქონები.
   * m = { count (გაფილტრულის რაოდენობა), total (სულ ჩამოსული), rest (დაუმალავი დარჩენილი),
   *       rows: [{ at, by, action, actionLabel (თარგმნილი ან ''), label, details }] }
   */
  logRows: (m) =>
    m.count
      ? `<p class="muted small no-print">${_t('{n} ჩანაწერი', { n: m.count })}${m.total >= 5000 ? ` ${_t('(ინახება ბოლო 5000)')}` : ''}</p>
        <div class="table-wrap"><table class="table journal-table"><thead><tr><th>${_t('როდის')}</th><th>${_t('ვინ')}</th><th>${_t('ქმედება')}</th><th>${_t('რა')}</th><th>${_t('დეტალები')}</th></tr></thead><tbody>${m.rows
          .map(
            (e) => `<tr>
              <td class="nowrap">${esc(fmtWhen(e.at, true))}</td>
              <td class="small">${e.by ? esc(e.by) : '<span class="muted">—</span>'}</td>
              <td class="nowrap"><span class="log-action ${esc(e.action)}">${e.actionLabel || esc(e.action)}</span></td>
              <td>${esc(e.label)}</td>
              <td class="small">${esc(e.details)}</td>
            </tr>`
          )
          .join('')}</tbody></table></div>
        ${m.rest > 0 ? `<div class="btn-row no-print"><button class="btn" id="logMore">${_t('მეტის ჩვენება ({n})', { n: m.rest })}</button></div>` : ''}`
      : `<p class="empty">${_t('ჩანაწერი არ მოიძებნა')}</p>`,
};
