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
      _t('{n} მაუწყებელი', { n: m.total }),
      `<button class="btn" data-action="member-sheet" title="${_t('ყველა წევრი ერთ ცხრილში — შეცვლა აკრეფით ან Excel-იდან ჩასმით')}">${ico('grid')}${_t('ცხრილად რედაქტირება')}</button>
       <button class="btn" data-action="member-import" title="${_t('სიის ჩასმა Excel-იდან ან CSV ფაილიდან')}">${ico('list')}${_t('სიის ჩასმა')}</button>
       <button class="btn primary" data-action="member-add">${ico('plus')}${_t('წევრის დამატება')}</button>`
    )}
    <div class="subtabs no-print" id="memberTabs">
      <button class="subtab ${m.tab === 'groups' ? '' : 'active'}" data-tab="list">${_t('სია')}</button>
      <button class="subtab ${m.tab === 'groups' ? 'active' : ''}" data-tab="groups">${_t('სამქადაგებლო ჯგუფები')}${m.looseCount ? ` <span class="count" title="${_t('ჯგუფის გარეშე')}">${m.looseCount}</span>` : ''}</button>
    </div>
    ${
      m.tab === 'groups'
        ? ''
        : `<div class="toolbar">
      <label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="memberSearch" placeholder="${_t('ძებნა სახელით ან ტელეფონით…')}" value="${esc(m.search)}"></label>
    </div>`
    }
    <div id="memberGroups"></div>
    <div id="memberList"></div>`,

  /** ჯგუფების დაფის სვეტები (ეკრანი და ქაღალდი): b = [{ id, head, names: [სახელი] }], edit — ღილაკებით */
  board: (b, edit) =>
    `<div class="group-board" style="--group-cols:${b.length}">${b
      .map(
        (g) => `<section class="group-col${g.id ? '' : ' group-col--loose'}"><h3 class="group-col__head"><span>${esc(g.head)}</span>${
          edit && g.id
            ? `<span class="group-col__acts"><button class="icon-btn" data-action="group-edit" data-id="${esc(g.id)}" title="${_t('რედაქტირება')}">${ico('edit', '', _t('რედაქტირება'))}</button><button class="icon-btn" data-action="group-delete" data-id="${esc(g.id)}" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button></span>`
            : ''
        }</h3><ol class="group-col__list">${g.names.map((n) => `<li>${esc(n)}</li>`).join('')}</ol>${edit ? `<p class="group-col__foot small muted">${_t('{n} მაუწყებელი', { n: g.names.length })}</p>` : ''}</section>`
      )
      .join('')}</div>`,

  /**
   * ორჯერ ჩაწერილი მაუწყებლების გაფრთხილება. list = [{ name, count, groups: [ჯგუფის სახელი] }]
   * ორ ჯგუფში ერთი ადამიანი მხოლოდ ასე შეიძლება მოხვდეს: ორი ჩანაწერი, თითო — სხვა ჯგუფში.
   */
  twice: (list) =>
    list.length
      ? `<div class="notification notification--warning"><span>${_t('სიაში ორჯერ წერია (ერთი ჩანაწერი წაშალეთ ან სახელი გაასწორეთ):')} ${list
          .map(
            (x) =>
              `<b>${esc(x.name)}</b>${x.count > 2 ? ` × ${x.count}` : ''}${
                x.groups.length > 1 ? ` (${_t('ორ ჯგუფშია: {groups}', { groups: esc(x.groups.join(', ')) })})` : ''
              }`
          )
          .join('; ')}</span></div>`
      : '',

  /**
   * სამქადაგებლო ჯგუფების ჩანართი: თითო ჯგუფი — სვეტი (სტენდის ცხრილი მათი შეხვედრის დროს ითვალისწინებს).
   * m = { board: [{ id, head, names }], groupCount, looseCount, twice }
   */
  groups: (m) => `<div class="panel">
      <div class="btn-row no-print">
        <button class="btn primary" data-action="group-add">${ico('plus')}${_t('ჯგუფის დამატება')}</button>
        ${m.groupCount ? `<button class="btn" data-action="group-sheet" title="${_t('ჯგუფების შევსება Excel-ივით: სახელების აკრეფა ან ჩასმა სვეტებად')}">${ico('list')}${_t('ცხრილის რეჟიმი')}</button>` : ''}
        ${m.groupCount ? `<button class="btn" data-action="group-print">${ico('print')}${_t('ბეჭდვა')}</button><button class="btn" data-action="group-xlsx">${ico('download')}${_t('Excel ფაილი')}</button>` : ''}
      </div>
      ${
        m.groupCount && m.looseCount
          ? `<div class="notification notification--warning"><span>${_t('{n} მაუწყებელი ჯგუფში არ არის განაწილებული — ბოლო სვეტშია.', { n: m.looseCount })}</span></div>`
          : ''
      }
      ${Views.members.twice(m.twice || [])}
      ${
        m.groupCount
          ? Views.members.board(m.board, true)
          : `<p class="hint">${_t('ჯგუფში უთითებთ, ვინ არის მასში და რომელ დღეს, რომელ საათზე იკრიბება სამქადაგებლოდ. სტენდის ცხრილი ამ დროს ითვალისწინებს.')}</p>`
      }
    </div>`,

  /** ჯგუფების ცხრილის რეჟიმი (Excel-ივით): თითო ჯგუფი — სვეტი, უჯრაში — მაუწყებლის სახელი. */
  groupSheet: () => `<form id="groupSheetForm" class="form">
      <p class="hint">${_t('თითო სვეტი ერთი ჯგუფია. აკრიფეთ სახელები ან ჩასვით (Ctrl+V) Excel-ში დაკოპირებული სვეტები; სტრიქონები საჭიროებისამებრ ემატება. სახელი მაუწყებლების სიას თვითონ შეუდარდება.')}</p>
      <div id="groupSheetHost" class="sheet-board"></div>
      <div class="btn-row sheet-tools" style="margin:0;padding:0">
        <button type="button" class="btn sm" id="groupSheetAddRow">${ico('plus')}${_t('სტრიქონი')}</button>
        <span class="hint" id="groupSheetSel"></span>
        <span class="import-summary" id="groupSheetSummary"></span>
      </div>
      <div id="groupSheetIssues"></div>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary" id="groupSheetSubmit" disabled>${ico('check')}${_t('შენახვა')}</button>
      </div>
    </form>`,

  /**
   * რა არის გასარკვევი ცხრილში. m = {
   *   unknown: [{ key, name, group, similar: [{ id, name }] }]  სიაში ვერ მოიძებნა,
   *   twice: [{ name, groups: [სვეტის სახელი] }]                  ერთი ადამიანი ორ უჯრაში,
   *   fresh: [{ key, name, group }]                               დაემატება ახალ მაუწყებლად,
   *   loose: [სახელი]                                             ჯგუფის გარეშე დარჩება }
   */
  groupSheetIssues: (m) => `${
    m.twice.length
      ? `<div class="notification notification--error"><span><b>${_t('ორჯერ წერია — ერთი უჯრა გაასუფთავეთ:')}</b> ${m.twice.map((x) => `${esc(x.name)} (${esc(x.groups.join(', '))})`).join('; ')}</span></div>`
      : ''
  }${
    m.unknown.length
      ? `<div class="notification notification--warning"><div class="gs-issues"><b>${_t('მაუწყებლების სიაში ვერ მოიძებნა — დაამატეთ ან ჩაასწორეთ:')}</b>
          <ul class="gs-issues__list">${m.unknown
            .map(
              (x) => `<li><span class="gs-issues__name">${esc(x.name)}</span> <span class="small muted">${esc(x.group)}</span>
              <span class="gs-issues__acts"><button type="button" class="btn sm" data-gs="new" data-key="${esc(x.key)}">${ico('plus')}${_t('დამატება')}</button>${
                x.similar.length
                  ? `<span class="small muted">${_t('ან ჩასწორება:')}</span>${x.similar.map((s) => `<button type="button" class="btn sm" data-gs="use" data-key="${esc(x.key)}" data-id="${esc(s.id)}">${esc(s.name)}</button>`).join('')}`
                  : `<span class="small muted">${_t('ან ჩაასწორეთ უჯრაში')}</span>`
              }</span></li>`
            )
            .join('')}</ul>
          ${m.unknown.length > 1 ? `<button type="button" class="btn sm" data-gs="new-all">${ico('plus')}${_t('ყველას დამატება ({n})', { n: m.unknown.length })}</button>` : ''}</div></div>`
      : ''
  }${
    m.fresh.length
      ? `<div class="notification notification--success"><span><b>${_t('დაემატება ახალ მაუწყებლად:')}</b> ${m.fresh
          .map((x) => `${esc(x.name)} <button type="button" class="btn sm" data-gs="undo" data-key="${esc(x.key)}">${_t('გაუქმება')}</button>`)
          .join(' ')}</span></div>`
      : ''
  }${m.loose.length ? `<p class="hint">${_t('ჯგუფის გარეშე დარჩება ({n}):', { n: m.loose.length })} ${esc(m.loose.slice(0, 12).join(', '))}${m.loose.length > 12 ? ` ${_t('და კიდევ {n}', { n: m.loose.length - 12 })}` : ''}</p>` : ''}`,

  /** ჯგუფების ქაღალდი დასაბეჭდად. p = { title, board } */
  groupsPaper: (p) => `<div class="stand-paper"><h1 class="stand-paper__title">${esc(p.title)}</h1>${Views.members.board(p.board, false)}</div>`,

  /**
   * ჯგუფის ფორმა. f = { group | null, days: [{ value, label, time }], members: [{ id, name, checked, other (სხვა ჯგუფის სახელი) }] }
   */
  groupForm: (f) => `<form id="groupForm" class="form">
      <label>${_t('ჯგუფის სახელი')} *<input name="name" required maxlength="60" value="${esc(f.group ? f.group.name : '')}" placeholder="${_t('მაგ. ჯგუფი 1 ან ხელმძღვანელის გვარი')}"></label>
      <label>${_t('ჯგუფის ზედამხედველი (დალაგების გრაფიკში ეს სახელი ჩანს)')}<select name="overseerId"><option value="">${_t('— არ არის მითითებული —')}</option>${f.members.map((x) => `<option value="${x.id}"${x.id === f.overseerId ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <fieldset class="group-days"><legend>${_t('სამქადაგებლო შეხვედრის დრო (რომელ დღესაც არ არის, ცარიელი დატოვეთ)')}</legend>
        ${f.days.map((d) => `<label>${esc(d.label)}${timeInput(`t${d.value}`, d.time)}</label>`).join('')}
      </fieldset>
      <fieldset><legend>${_t('ვინ არის ამ ჯგუფში')}</legend>
        ${
          f.members.length
            ? `<div class="stand-pick">${f.members
                .map(
                  (x) => `<label class="check stand-pick__row"><input type="checkbox" name="m" value="${x.id}"${x.checked ? ' checked' : ''}>
                  <span class="stand-pick__name">${esc(x.name)}</span>${x.other ? `<span class="small muted">${esc(x.other)}</span>` : ''}</label>`
                )
                .join('')}</div>`
            : `<p class="hint">${_t('ჯერ მაუწყებლები დაამატეთ.')}</p>`
        }
      </fieldset>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,

  /**
   * წევრების ცხრილი (ან ცარიელი სიის ტექსტი).
   * m = { members (გაფილტრული), hasAny (კრებას საერთოდ ჰყავს წევრი) }
   */
  list: (m) =>
    m.members.length
      ? `<div class="panel flush"><div class="table-wrap"><table class="table"><thead><tr><th>${_t('სახელი')}</th><th>${_t('ტელეფონი')}</th><th>${_t('ჯგუფი')}</th><th>${_t('უბნები')}</th><th>${_t('სტენდი')}</th><th></th></tr></thead><tbody>${m.members
          .map(
            (x) => `<tr>
          <td><a href="#" data-action="member-show" data-id="${x.id}"><b>${esc(x.name)}</b></a>
            <div class="member-tags"><button type="button" class="tag-btn${x.gender ? ` tag-btn--${x.gender}` : ''}" data-action="member-gender" data-id="${x.id}" title="${_t('დააჭირეთ შესაცვლელად: ძმა → და → არ არის მითითებული')}">${x.gender === 'm' ? _t('ძმა') : x.gender === 'f' ? _t('და') : _t('ძმა / და?')}</button><button type="button" class="tag-btn${x.pioneer ? ' tag-btn--on' : ''}" data-action="member-pioneer" data-id="${x.id}" aria-pressed="${x.pioneer ? 'true' : 'false'}" title="${_t('დააჭირეთ, თუ პიონერია')}">${_t('პიონერი')}</button></div></td>
          <td>${x.phone ? `<a href="tel:${esc(phoneMain(x.phone))}">${esc(x.phone)}</a>` : '<span class="muted">—</span>'}</td>
          <td>${x.groupName ? `${esc(x.groupName)}${x.overseer ? `<div class="small muted">${_t('ზედამხ.')} ${esc(x.overseer)}</div>` : ''}` : '<span class="muted">—</span>'}</td>
          <td>${x.activeCount || '<span class="muted">0</span>'}${
            x.overdueCount ? ` <span class="pill overdue">${_t('{n} ვადაგადაცილებული', { n: x.overdueCount })}</span>` : ''
          }</td>
          <td>${x.active ? _t('დიახ') : `<span class="muted">${_t('არა')}</span>`}</td>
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
        ${m.phone ? `<div class="line">${ico('phone')}<a href="tel:${esc(phoneMain(m.phone))}" class="nowrap">${esc(m.phone)}</a></div>` : ''}
        ${m.email ? `<div class="line">${ico('mail')}<a href="mailto:${esc(m.email)}">${esc(m.email)}</a></div>` : ''}
        ${m.notes ? `<div class="muted line">${ico('note')}${esc(m.notes)}</div>` : ''}
        <div class="muted">${m.active ? _t('სტენდზე დგას') : _t('სტენდზე არ დგას')}</div>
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

  /** წევრის ფორმა. m = წევრი (რედაქტირება) ან null (ახალი); groups = [{ id, name }]. */
  form: (m, groups = []) => `<form id="memberForm" class="form">
      <label>${_t('სახელი, გვარი')} *<input name="name" required value="${esc(m ? m.name : '')}"></label>
      <div class="row2">
        <label>${_t('ტელეფონი')}<input name="phone" value="${esc(m ? m.phone : '')}" placeholder="5XX XX XX XX"></label>
        <label>${_t('ელფოსტა')}<input name="email" type="email" value="${esc(m ? m.email : '')}"></label>
      </div>
      <label>${_t('შენიშვნა')}<textarea name="notes" rows="2">${esc(m ? m.notes : '')}</textarea></label>
      <div class="row2">
        <label>${_t('ძმა / და')}<select name="gender"><option value="">${_t('არ არის მითითებული')}</option><option value="m"${m && m.gender === 'm' ? ' selected' : ''}>${_t('ძმა')}</option><option value="f"${m && m.gender === 'f' ? ' selected' : ''}>${_t('და')}</option></select></label>
        <label>${_t('სამქადაგებლო ჯგუფი')}<select name="groupId"><option value="">${_t('არცერთი')}</option>${groups.map((g) => `<option value="${esc(g.id)}"${m && m.groupId === g.id ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
      </div>
      <label class="check"><input type="checkbox" name="pioneer" ${m && m.pioneer ? 'checked' : ''}> ${_t('პიონერი')}</label>
      <label class="check"><input type="checkbox" name="active" ${!m || m.active ? 'checked' : ''}> ${_t('სტენდზე დგას')}</label>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,
};

/** წევრების ცხრილები (Excel-ის მსგავსი, ძრავა — public/sheet.js): სიის ჩასმა და ყველა წევრის რედაქტირება. */
Views.memberImport = {
  /** სიის ჩასმის ფორმა. m = { rows (საწყისი სტრიქონების რაოდენობა) } */
  form: ({ rows }) => `<form id="importForm" class="form">
      <p class="hint">${_t('ცხრილი Excel-ივით მუშაობს: დააწკაპუნეთ უჯრაზე და ჩასვით (Ctrl+V) Excel-ში დაკოპირებული სტრიქონები — ისინი სვეტებად დალაგდება; სათაურის სტრიქონი (სახელი / ტელეფონი / ელფოსტა…) თავად ამოიცნობა. მონიშვნა — გადათრევით, Shift+დაწკაპუნებით ან Shift+ისრებით; № — მთელი სტრიქონი, სვეტის სათაური — მთელი სვეტი; Ctrl+C / Ctrl+X / Ctrl+V — კოპირება, ამოჭრა, ჩასმა; Delete — გასუფთავება.')}</p>
      <div class="sheet-head">
        <label class="sheet-count">${_t('რამდენი წევრი დაემატება')}<input type="number" id="sheetCount" min="1" max="500" step="1" value="${rows}"></label>
        <span class="hint">${_t('ცხრილს ზუსტად ამდენი სტრიქონი ექნება; ჩასმისას ან Enter-ზე საჭიროებისამებრ ემატება.')}</span>
      </div>
      <div id="sheetHost"></div>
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

  /** ყველა წევრის რედაქტირება ცხრილად. */
  editForm: () => `<form id="memberSheetForm" class="form">
      <p class="hint">${_t('ყველა წევრი ერთ ცხრილშია, როგორც Excel-ში: შეცვალეთ უჯრები აკრეფით ან ჩასვით Excel-იდან დაკოპირებული სვეტი (მაგ. ტელეფონები იმავე რიგით). მონიშვნა — გადათრევით ან Shift+ისრებით; Ctrl+C / Ctrl+V — კოპირება და ჩასმა; Delete — გასუფთავება. ინახება მხოლოდ შეცვლილი სტრიქონები. ახალი წევრები „სიის ჩასმით“ ემატება.')}</p>
      <div id="sheetHost"></div>
      <div class="btn-row sheet-tools" style="margin:0;padding:0">
        <span class="hint" id="sheetSel"></span>
        <span class="import-summary" id="importSummary"></span>
      </div>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary" id="memberSheetSubmit" disabled>${Views.memberImport.saveLabel(0)}</button>
      </div>
    </form>`,

  /** სტრიქონის სტატუსის უჯრა. s = { ok, active, label (მიზეზი), warn } */
  status: (s) =>
    s.ok
      ? `<span class="status-pill available">${s.active ? _t('დაემატება') : _t('დაემატება · სტენდზე არა')}</span>`
      : `<span class="status-pill ${s.warn ? '' : 'dueSoon'}">${s.label}</span>`,

  /** „შენახვა“ ღილაკის წარწერა; n > 0 — ფრჩხილებში რაოდენობა. */
  saveLabel: (n) => `${ico('save')}${_t('შენახვა')}${n ? ` (${n})` : ''}`,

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
