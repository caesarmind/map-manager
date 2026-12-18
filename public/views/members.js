'use strict';
/* უბნების მენეჯერი — იერსახე: წევრების სია, წევრის ბარათი, ფორმა და სიის ჩასმის ცხრილი. წესები: views/common.js. */

Views.members = {
  /**
   * წევრების გვერდი: სათაური, ძებნა, სიის ადგილი (#memberList).
   * m = { activeCount, total, search }
   */
  page: (m) => `
    ${pageHead(
      _t('მაუწყებლები'),
      `${_t('{n} აქტიური', { n: m.activeCount })} · ${_t('{n} სულ', { n: m.total })}`,
      `<button class="btn" data-action="member-import" title="${_t('სიის ჩასმა Excel-იდან ან CSV ფაილიდან')}">${ico('list')}${_t('სიის ჩასმა')}</button>
       <button class="btn primary" data-action="member-add">${ico('plus')}${_t('წევრის დამატება')}</button>`
    )}
    <div class="toolbar">
      <label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="memberSearch" placeholder="${_t('ძებნა სახელით ან ტელეფონით…')}" value="${esc(m.search)}"></label>
    </div>
    <div id="memberList"></div>`,

  /**
   * წევრების ცხრილი (ან ცარიელი სიის ტექსტი).
   * m = { members (გაფილტრული), hasAny (კრებას საერთოდ ჰყავს წევრი) }
   */
  list: (m) =>
    m.members.length
      ? `<div class="panel flush"><div class="table-wrap"><table class="table"><thead><tr><th>${_t('სახელი')}</th><th>${_t('ტელეფონი')}</th><th>${_t('უბნები')}</th><th>${_t('სტატუსი')}</th><th></th></tr></thead><tbody>${m.members
          .map(
            (x) => `<tr class="${x.active ? '' : 'inactive'}">
          <td><a href="#" data-action="member-show" data-id="${x.id}"><b>${esc(x.name)}</b></a></td>
          <td>${x.phone ? `<a href="tel:${esc(x.phone)}">${esc(x.phone)}</a>` : '<span class="muted">—</span>'}</td>
          <td>${x.activeCount || '<span class="muted">0</span>'}${
            x.overdueCount ? ` <span class="pill overdue">${_t('{n} ვადაგადაცილებული', { n: x.overdueCount })}</span>` : ''
          }</td>
          <td>${x.active ? _t('აქტიური') : `<span class="muted">${_t('არააქტიური')}</span>`}</td>
          <td class="nowrap"><button class="icon-btn" data-action="member-edit" data-id="${x.id}" title="${_t('რედაქტირება')}">${ico('edit', '', _t('რედაქტირება'))}</button><button class="icon-btn" data-action="member-delete" data-id="${x.id}" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button></td>
        </tr>`
          )
          .join('')}</tbody></table></div></div>`
      : `<p class="empty">${m.hasAny ? _t('წევრი ვერ მოიძებნა') : _t('ჯერ არცერთი წევრი არ არის დამატებული. დააჭირეთ „+ წევრის დამატება“.')}</p>`,

  /**
   * წევრის ბარათის (მოდალის) შიგთავსი.
   * m = { member, current: [{ territory (current-ით), statusLabel }], history: [assignment] }
   */
  detail: ({ member: m, current, history }) => `
      <div class="member-info">
        ${m.phone ? `<div class="line">${ico('phone')}<a href="tel:${esc(m.phone)}" class="nowrap">${esc(m.phone)}</a></div>` : ''}
        ${m.email ? `<div class="line">${ico('mail')}<a href="mailto:${esc(m.email)}">${esc(m.email)}</a></div>` : ''}
        ${m.notes ? `<div class="muted line">${ico('note')}${esc(m.notes)}</div>` : ''}
        <div>${m.active ? `<span class="c-available"><span class="dot available"></span>${_t('აქტიური')}</span>` : `<span class="muted"><span class="dot"></span>${_t('არააქტიური')}</span>`}</div>
      </div>
      <div class="btn-row">
        <button class="btn" data-action="member-edit" data-id="${m.id}">${ico('edit')}${_t('რედაქტირება')}</button>
        <button class="btn danger" data-action="member-delete" data-id="${m.id}">${ico('trash')}${_t('წაშლა')}</button>
      </div>
      <h3>${_t('მიმდინარე უბნები ({count})', { count: current.length })}</h3>
      ${
        current.length
          ? `<div class="table-wrap"><table class="table"><thead><tr><th>${_t('უბანი')}</th><th>${_t('სტატუსი')}</th><th>${_t('გაცემა')}</th><th>${_t('ვადა')}</th><th></th></tr></thead><tbody>${current
              .map(
                ({ territory: t, statusLabel }) => `<tr>
                <td><a href="#" data-action="terr-show" data-id="${t.id}"><b>${esc(terrTitle(t))}</b></a></td>
                <td><span class="status-pill ${t.status}">${statusLabel}</span></td>
                <td>${fmtDate(t.current.assignedAt)}</td>
                <td class="c-${t.status}">${fmtDate(t.current.dueAt)}<div class="small">${daysLeftText(t.current.daysLeft)}</div></td>
                <td class="nowrap"><button class="btn sm primary" data-action="return" data-id="${t.current.id}">${ico('return')}${_t('დაბრუნება')}</button></td></tr>`
              )
              .join('')}</tbody></table></div>`
          : `<p class="empty">${_t('ამჟამად უბანი არ აქვს')}</p>`
      }
      <h3>${_t('ისტორია ({count})', { count: history.length })}</h3>
      ${
        history.length
          ? `<div class="table-wrap"><table class="table"><thead><tr><th>${_t('უბანი')}</th><th>${_t('გაცემა')}</th><th>${_t('ვადა')}</th><th>${_t('დაბრუნება')}</th><th>${_t('შენიშვნა')}</th></tr></thead><tbody>${history
              .map(
                (a) => `<tr><td>№${esc(a.territoryNumber)}</td><td>${fmtDate(a.assignedAt)}</td><td>${fmtDate(a.dueAt)}</td>
                <td>${a.returnedAt ? fmtDate(a.returnedAt) : `<span class="c-assigned">${_t('გაცემულია')}</span>`}</td><td class="small">${esc(a.notes || '')}</td></tr>`
              )
              .join('')}</tbody></table></div>`
          : `<p class="empty">${_t('ისტორია ცარიელია')}</p>`
      }`,

  /** წევრის ფორმა. m = წევრი (რედაქტირება) ან null (ახალი). */
  form: (m) => `<form id="memberForm" class="form">
      <label>${_t('სახელი, გვარი')} *<input name="name" required value="${esc(m ? m.name : '')}"></label>
      <div class="row2">
        <label>${_t('ტელეფონი')}<input name="phone" value="${esc(m ? m.phone : '')}" placeholder="5XX XX XX XX"></label>
        <label>${_t('ელფოსტა')}<input name="email" type="email" value="${esc(m ? m.email : '')}"></label>
      </div>
      <label>${_t('შენიშვნა')}<textarea name="notes" rows="2">${esc(m ? m.notes : '')}</textarea></label>
      <label class="check"><input type="checkbox" name="active" ${!m || m.active ? 'checked' : ''}> ${_t('აქტიური (შეუძლია უბნის აღება)')}</label>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,
};

/**
 * წევრების ჯგუფურად დამატების ცხრილი (Excel-ის მსგავსი).
 * sheet = { cols: ['name', 'phone', …, 'active'], labels: { name: 'სახელი, გვარი', … } }
 */
Views.memberImport = {
  /** ერთი უჯრა: active — მოსანიშნი, დანარჩენი — ტექსტის ველი. */
  cell: (sheet, col, value) => {
    const c = sheet.cols.indexOf(col);
    return col === 'active'
      ? `<td class="sheet__check" data-c="${c}"><input type="checkbox" data-col="${col}" ${value === false ? '' : 'checked'} aria-label="${_t('აქტიური')}"></td>`
      : `<td data-c="${c}"><input type="text" data-col="${col}" value="${esc(value || '')}" aria-label="${sheet.labels[col]}" autocomplete="off" spellcheck="false"></td>`;
  },

  /** ცხრილის სტრიქონი n ნომრით; r — უჯრების მნიშვნელობები სვეტის სახელით. */
  row: (sheet, n, r = {}) =>
    `<tr><td class="sheet__n" title="${_t('სტრიქონის მონიშვნა')}">${n}</td>${sheet.cols.map((c) => Views.memberImport.cell(sheet, c, r[c])).join('')}<td class="sheet__status"></td><td class="sheet__del"><button type="button" class="icon-btn" data-del title="${_t('სტრიქონის წაშლა')}">${ico('trash', '', _t('სტრიქონის წაშლა'))}</button></td></tr>`,

  /** n ცარიელი სტრიქონი. */
  rows: (sheet, n) => Array.from({ length: n }, (_, i) => Views.memberImport.row(sheet, i + 1)).join(''),

  /** მთელი ფორმა. m = { sheet, rows (საწყისი სტრიქონების რაოდენობა) } */
  form: ({ sheet, rows }) => `<form id="importForm" class="form">
      <p class="hint">${_t('ცხრილი Excel-ივით მუშაობს: დააწკაპუნეთ უჯრაზე და ჩასვით (Ctrl+V) Excel-ში დაკოპირებული სტრიქონები — ისინი სვეტებად დალაგდება; სათაურის სტრიქონი (სახელი / ტელეფონი / ელფოსტა…) თავად ამოიცნობა. მონიშვნა — გადათრევით, Shift+დაწკაპუნებით ან Shift+ისრებით; № — მთელი სტრიქონი, სვეტის სათაური — მთელი სვეტი; Ctrl+C / Ctrl+X / Ctrl+V — კოპირება, ამოჭრა, ჩასმა; Delete — გასუფთავება.')}</p>
      <div class="sheet-head">
        <label class="sheet-count">${_t('რამდენი წევრი დაემატება')}<input type="number" id="sheetCount" min="1" max="500" step="1" value="${rows}"></label>
        <span class="hint">${_t('ცხრილს ზუსტად ამდენი სტრიქონი ექნება; ჩასმისას ან Enter-ზე საჭიროებისამებრ ემატება.')}</span>
      </div>
      <div class="sheet-wrap">
        <table class="sheet" id="sheet">
          <thead><tr><th class="sheet__n" title="${_t('ყველას მონიშვნა')}">#</th>${sheet.cols.map((c, i) => `<th data-c="${i}" title="${_t('სვეტის მონიშვნა')}">${sheet.labels[c]}</th>`).join('')}<th>${_t('სტატუსი')}</th><th class="sheet__del"></th></tr></thead>
          <tbody id="sheetBody">${Views.memberImport.rows(sheet, rows)}</tbody>
        </table>
      </div>
      <div class="btn-row sheet-tools" style="margin:0;padding:0">
        <button type="button" class="btn sm" id="sheetAddRow">${ico('plus')}${_t('სტრიქონი')}</button>
        <label class="btn sm">${ico('upload')}${_t('ფაილიდან (CSV, TSV)')}<input type="file" name="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" hidden></label>
        <button type="button" class="btn sm" id="sheetDelRows" hidden>${Views.memberImport.delRowsLabel()}</button>
        <button type="button" class="btn sm" id="sheetClear">${ico('close')}${_t('გასუფთავება')}</button>
        <span class="hint" id="sheetSel"></span>
        <span class="import-summary" id="importSummary"></span>
      </div>
      <p class="hint">${_t('Excel-ის .xlsx ფაილი პირდაპირ არ იკითხება — ან დააკოპირეთ უჯრები, ან შეინახეთ CSV-ად (ფაილი → შენახვა როგორც → CSV UTF-8).')}</p>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary" id="importSubmit" disabled>${Views.memberImport.submitLabel(0)}</button>
      </div>
    </form>`,

  /** სტრიქონის სტატუსის უჯრა. s = { ok, active, label (გამოტოვების მიზეზი) } */
  status: (s) =>
    s.ok
      ? `<span class="status-pill available">${s.active ? _t('დაემატება') : _t('დაემატება · არააქტიური')}</span>`
      : `<span class="status-pill dueSoon">${s.label}</span>`,

  /** ჯამი ცხრილის ქვეშ: რამდენი დაემატება, რამდენი გამოტოვდება. */
  summary: (added, skipped) =>
    added || skipped
      ? `<span class="status-pill available">${_t('{n} დაემატება', { n: added })}</span>${skipped ? `<span class="status-pill">${_t('{n} გამოტოვდება', { n: skipped })}</span>` : ''}`
      : '',

  /** „დამატება“ ღილაკის წარწერა; n > 0 — ფრჩხილებში რაოდენობა. */
  submitLabel: (n) => `${ico('plus')}${_t('დამატება')}${n ? ` (${n})` : ''}`,

  /** შენახვის მიმდინარეობა ღილაკზე: ⟳ 3 / 10 */
  progress: (done, total) => `<span class="spinner"></span> ${done} / ${total}`,

  /** „სტრიქონების წაშლა“ ღილაკის წარწერა; n — მონიშნული სტრიქონები (არჩევითი). */
  delRowsLabel: (n) => `${ico('trash')}${_t('სტრიქონების წაშლა')}${n ? ` (${n})` : ''}`,
};
