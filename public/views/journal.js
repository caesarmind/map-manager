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
   * m = { period ('since'|'sy'|'prevsy'|'all'), layout ('time'|'terr'|'s13'), mark (ბოლო გადატანის დრო | ''),
   *       newCount (ქაღალდზე ჩასაწერი), imported (ისტორია ქაღალდიდანაა შემოტანილი), viewer,
   *       syLabel, prevSyLabel (სამსახურებრივი წლები), congName, rangeLabel,
   *       events: [{ date, kind ('out'|'in'), terrNo, terrName, memberName, rec, isNew }],
   *       groups: [{ terrNo, terrName, lastDone, rows: [{ memberName, assignedAt, returnedAt, newOut, newIn }] }] — მხოლოდ layout 'terr'-ზე,
   *       sheet, sheetAt, sheetRows, canEdit, todoOnly, blocks (ჩასაწერი უბნები ხუთ-ხუთად: [{ cols }]), pages: [{ from, to, part, parts, todo }] — მხოლოდ layout 's13'-ზე }
   */
  moves: (m) => {
    const mark = m.mark;
    const s13 = m.layout === 's13';
    const filters = `
    <div class="toolbar journal-filters no-print">
      ${s13 ? '' : `<label>${_t('პერიოდი')} <select id="movesPeriod">
        <option value="since" ${m.period === 'since' ? 'selected' : ''}>${_t('მხოლოდ ჩასაწერი')}</option>
        <option value="sy" ${m.period === 'sy' ? 'selected' : ''}>${_t('მიმდინარე სამსახურებრივი წელი ({y})', { y: m.syLabel })}</option>
        <option value="prevsy" ${m.period === 'prevsy' ? 'selected' : ''}>${_t('წინა სამსახურებრივი წელი ({y})', { y: m.prevSyLabel })}</option>
        <option value="all" ${m.period === 'all' ? 'selected' : ''}>${_t('მთელი ისტორია')}</option>
      </select></label>`}
      <span class="tool-group actions" role="group" aria-label="${_t('დალაგება')}">
        <button class="btn sm" id="movesTime" aria-pressed="${m.layout === 'time'}">${ico('list')}${_t('თარიღით')}</button>
        <button class="btn sm" id="movesTerr" aria-pressed="${m.layout === 'terr'}">${ico('shape')}${_t('უბნების მიხედვით')}</button>
        <button class="btn sm" id="movesS13" aria-pressed="${s13}">${ico('grid')}${_t('S-13 ფურცელი')}</button>
      </span>
    </div>`;
    const markBox = `
    <div class="journal-mark no-print">
      <p>${
        m.newCount ? _t('ქაღალდზე ჩასაწერია: <b>{n}</b>. წითლად წერია.', { n: m.newCount }) : _t('ქაღალდზე ჩასაწერი არაფერია.')
      }${m.imported ? ` ${_t('ქაღალდიდან შემოტანილი ჩანაწერები იქ უკვე წერია.')}` : ''}${
        mark ? ` <span class="muted">${_t('ბოლოს მოინიშნა: {date}', { date: esc(fmtWhen(mark, true)) })}</span>` : ''
      }</p>
      ${m.viewer ? '' : `<button class="btn" id="paperMark" ${m.newCount ? '' : 'disabled'} title="${_t('ახლანდელი მომენტი დაიმახსოვრება — შემდეგ ჯერზე მხოლოდ ამის მერე ჩაწერილი ჩანს')}">${ico('check')}${_t('ქაღალდზე გადატანილია')}</button>`}
    </div>`;

    // ფურცელი ზემოთ, გადატანის ნიშანი ქვემოთ: შესადარებლად მთავარი ფურცელია
    if (s13) return m.pages.length ? `${filters}${Views.journal.sheetView(m)}${markBox}` : `${filters}<p class="empty">${_t('უბნები ჯერ არ არის დამატებული')}</p>`;

    let body;
    if (!m.events.length) body = `<p class="empty">${m.period === 'since' ? _t('ქაღალდზე ჩასაწერი არაფერია.') : _t('ამ პერიოდში გაცემა/დაბრუნება არ არის')}</p>`;
    else if (m.layout === 'time') {
      body = `<div class="table-wrap"><table class="table journal-table moves-table"><thead><tr><th>${_t('თარიღი')}</th><th>${_t('მოქმედება')}</th><th>${_t('უბანი')}</th><th>${_t('წევრი')}</th><th>${_t('ქაღალდზე')}</th><th class="no-print">${_t('პროგრამაში ჩაიწერა')}</th></tr></thead><tbody>${m.events
        .map(
          (e) => `<tr class="${e.isNew ? 'is-new' : ''}">
          <td class="nowrap">${fmtDate(e.date)}</td>
          <td><span class="move-kind ${e.kind}">${e.kind === 'out' ? _t('გაიცა') : _t('დაბრუნდა')}</span></td>
          <td class="nowrap">№${esc(e.terrNo)}${e.terrName ? ` <span class="muted">${esc(e.terrName)}</span>` : ''}</td>
          <td>${esc(e.memberName)}</td>
          <td class="nowrap">${e.isNew ? _t('ჩასაწერია') : `<span class="muted">${_t('წერია')}</span>`}</td>
          <td class="no-print muted small nowrap">${e.rec ? esc(fmtWhen(e.rec, true)) : '—'}</td>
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
              (a) => `<tr><td${a.newOut ? ' class="to-paper"' : ''}>${esc(a.memberName)}</td><td class="nowrap${a.newOut ? ' to-paper' : ''}">${fmtDate(a.assignedAt)}</td><td class="nowrap${a.newIn ? ' to-paper' : ''}">${
                a.returnedAt ? fmtDate(a.returnedAt) : `<span class="muted">${_t('გაცემულია')}</span>`
              }</td></tr>`
            )
            .join('')}</tbody></table>
        </section>`
        )
        .join('');
    }

    return `${filters}${markBox}
    <h2 class="print-only">${esc(m.congName || '')} — ${_t('უბნების მოძრაობა')} · ${esc(m.rangeLabel)}</h2>
    ${body}`;
  },

  /** S-13: მარტო ჩასაწერი უბნები, ან გადასაფურცლი ზოლი და ერთი სრული ფურცელი. m — იხ. moves. */
  sheetView: (m) => {
    const label = (p) => `${p.from === p.to ? p.from : `${p.from}–${p.to}`}${p.parts > 1 ? ` (${p.part}/${p.parts})` : ''}`;
    const todo = m.blocks.length > 0;
    const head = `
    <div class="s13-bar no-print">
      <span class="tool-group actions" role="group" aria-label="${_t('რომელი ფურცლები')}">
        <button class="btn sm" id="sheetTodo" aria-pressed="${m.todoOnly}" ${todo ? '' : 'disabled'}>${_t('ჩასაწერი ({n})', { n: m.newCount })}</button>
        <button class="btn sm" id="sheetAll" aria-pressed="${!m.todoOnly}">${_t('ყველა ფურცელი')}</button>
      </span>
      ${todo ? `<span class="s13-key to-paper">${_t('წითელი ქაღალდზე ჩასაწერია')}</span>` : ''}
    </div>`;
    if (m.todoOnly) return `${head}<div class="s13-todo">${Views.journal.todoTables(m.blocks, m.canEdit)}</div>`;
    return `${head}
    <div class="s13-bar no-print">
      <button class="btn" id="sheetPrev" ${m.sheetAt ? '' : 'disabled'} aria-label="${_t('წინა ფურცელი')}" title="${_t('წინა ფურცელი')}">${ico('chevron-left')}</button>
      <label><span class="sr-only">${_t('ფურცელი')}</span><select id="sheetPick">${m.pages
        .map((p, i) => `<option value="${i}" ${i === m.sheetAt ? 'selected' : ''}>${_t('უბნები {range}', { range: esc(label(p)) })}${p.todo ? ` · ${_t('ჩასაწერი: {n}', { n: p.todo })}` : ''}</option>`)
        .join('')}</select></label>
      <button class="btn" id="sheetNext" ${m.sheetAt < m.pages.length - 1 ? '' : 'disabled'} aria-label="${_t('შემდეგი ფურცელი')}" title="${_t('შემდეგი ფურცელი')}">${ico('chevron-right')}</button>
      <span class="muted small">${_t('ფურცელი {i} / {n}', { i: m.sheetAt + 1, n: m.pages.length })}</span>
    </div>
    ${Views.journal.sheetTable(m.sheet, { canEdit: m.canEdit })}
    <div class="s13-foot no-print">
      <label>${_t('ჩანაწერი ერთ სვეტში')} <select id="sheetRows">${Array.from({ length: 36 }, (_, i) => i + 5)
        .map((n) => `<option ${n === m.sheetRows ? 'selected' : ''}>${n}</option>`)
        .join('')}</select></label>
      <button class="btn sm" id="sheetPrintAll">${ico('print')}${_t('ყველა ფურცლის ბეჭდვა')}</button>
    </div>`;
  },

  /** ჩასაწერი უბნები: ყოველ ცხრილში ხუთამდე სვეტი, ზედმეტი ცარიელი სტრიქონების გარეშე. */
  todoTables: (blocks, canEdit = false) => blocks.map((p) => Views.journal.sheetTable(p, { canEdit, rows: Math.max(...p.cols.map((c) => c.list.length)) })).join(''),

  /**
   * ერთი ფურცელი: უბანი — სვეტი, ჩანაწერი — სახელი და ქვემოთ გაცემის და დაბრუნების თარიღი.
   * p = { cols: [{ number, name, missing, list: [{ id, name, out, in, newOut, newIn }] }] }
   * rows — რამდენი სტრიქონი დაიხატოს (ბეჭდვისას ყველა); ეკრანზე ყველაზე გრძელ სვეტს ერთი ცარიელი ემატება.
   */
  sheetTable: (p, { canEdit = false, rows = 0 } = {}) => {
    const n = rows || Math.max(4, ...p.cols.map((c) => c.list.length + 1));
    const cell = (a) => {
      if (!a) return '<td><div class="s13-e"><b></b><span></span><span></span></div></td>';
      const size = [a.name.length > 26 ? 's13-xs' : a.name.length > 19 ? 's13-s' : '', a.name.split(/\s+/).some((w) => w.length > 10) ? 's13-w' : ''].filter(Boolean).join(' ');
      const cls = [size, a.newOut ? 'to-paper' : ''].filter(Boolean).join(' ');
      const inner = `<b${cls ? ` class="${cls}"` : ''}>${esc(a.name)}</b><span${a.newOut ? ' class="to-paper"' : ''}>${a.out}</span><span${a.newIn ? ' class="to-paper"' : ''}>${a.in}</span>`;
      return `<td>${canEdit ? `<button class="s13-e" data-action="asg-edit" data-id="${esc(a.id)}" title="${_t('ჩანაწერის გასწორება')}">${inner}</button>` : `<div class="s13-e">${inner}</div>`}</td>`;
    };
    return `<table class="s13"${p.cols.length < 5 ? ` style="--s13-cols:${p.cols.length}"` : ''}><thead><tr>${p.cols
      .map((c) => `<th scope="col"${c.missing ? ' class="is-missing"' : ''}>${c.number ? `<small>${_t('უბნის №')}</small> ${esc(c.number)}` : ''}${c.missing && c.number ? `<em>${_t('პროგრამაში არ არის')}</em>` : ''}</th>`)
      .join('')}</tr><tr class="s13-sub">${p.cols.map(() => `<th><div><span>${_t('გაიცა')}</span><span>${_t('დაბრუნდა')}</span></div></th>`).join('')}</tr></thead><tbody>${Array.from(
      { length: n },
      (_, i) => `<tr>${p.cols.map((c) => cell(c.list[i])).join('')}</tr>`
    ).join('')}</tbody></table>`;
  },

  /** A4 გვერდი ბეჭდვისთვის. m = { congName, rows } */
  sheetPaper: (p, m) => `<section class="s13-page" style="--s13-rows:${m.rows}">
      <p>${esc(m.congName || '')}<span>${_t('უბნები {range}', { range: esc(p.from === p.to ? p.from : `${p.from}–${p.to}`) })}${p.parts > 1 ? ` · ${p.part}/${p.parts}` : ''}</span></p>
      ${Views.journal.sheetTable(p, { rows: m.rows })}
    </section>`,

  /** მარტო ჩასაწერი, A4-ზე. m = { congName } */
  todoPaper: (blocks, m) => `<section class="s13-page s13-todo" style="--s13-rows:25">
      <p>${esc(m.congName || '')}<span>${_t('წითელი ქაღალდზე ჩასაწერია')}</span></p>
      ${Views.journal.todoTables(blocks)}
    </section>`,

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
    <div class="toolbar journal-filters log-filters no-print">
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
        <div class="table-wrap"><table class="table journal-table log-table"><thead><tr><th>${_t('როდის')}</th><th>${_t('ვინ')}</th><th>${_t('ქმედება')}</th><th>${_t('რა')}</th><th>${_t('დეტალები')}</th></tr></thead><tbody>${m.rows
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
