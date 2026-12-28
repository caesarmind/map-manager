'use strict';
/* უბნების მენეჯერი — იერსახე: წევრების სია, წევრის ბარათი, ფორმა და სიის ჩასმის ცხრილი. წესები: views/common.js. */

Views.members = {
  /**
   * გვერდის ჩარჩო; ფილტრებსა და სიას app/members.js ავსებს.
   * m = { wide (კომპიუტერი: ცხრილი და გვერდითი პანელი), tab: 'list' | 'groups', total, groupCount, search, menu („⋯“-ის პუნქტები), pick (რამდენიმეს მონიშვნა შეიძლება) }
   */
  page: (m) => {
    const list = m.tab !== 'groups';
    const add = _t('მაუწყებლის დამატება');
    const menu = !m.menu.length
      ? ''
      : m.wide
        ? Views.territories.dropMenu(m.menu)
        : `<button class="btn" data-action="member-menu" title="${_t('მოქმედებები')}">${ico('more', '', _t('მოქმედებები'))}</button>`;
    const plus = !list ? '' : m.wide ? `<button class="btn primary" data-action="member-add">${ico('plus')}${add}</button>` : `<button class="btn primary" data-action="member-add" title="${add}">${ico('plus', '', add)}</button>`;
    const tab = (k, l, n) => `<button role="tab" aria-selected="${m.tab === k}" data-tab="${k}">${l} <span>${n}</span></button>`;
    return `<div class="${m.wide ? 'tw' : 'sp tp'} mb">
    ${pageHead(_t('მაუწყებლები'), '', menu + plus)}
    <div class="${m.wide ? 'sd-tabs' : 'sp-tabs'} no-print" role="tablist" id="memberTabs">${tab('list', _t('სია'), m.total)}${tab('groups', _t('ჯგუფები'), m.groupCount)}</div>
    ${
      list && m.total
        ? `<div class="${m.wide ? 'tw-bar' : 'tp-bar'}"><div class="toolbar"><label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="memberSearch" placeholder="${_t('სახელი ან ტელეფონი')}" value="${esc(m.search)}" autocomplete="off"></label>${m.pick && !m.wide ? `<button class="btn mb-pickbtn" data-action="member-picking" data-id="1" title="${_t('რამდენიმეს მონიშვნა')}">${ico('check-circle', '', _t('რამდენიმეს მონიშვნა'))}</button>` : ''}</div><div id="memberChips"></div></div>`
        : ''
    }
    <div id="memberGroups"></div>
    <div id="memberList"></div>
    ${list ? '<div id="memberBulk" class="no-print"></div>' : ''}</div>`;
  },

  /** ფილტრები, ან ძებნისას — რამდენი მოიძებნა. m = { found (რიცხვი ან null), active, chips: [{ id, label, n }] } */
  chips: (m) =>
    m.found !== null
      ? `<p class="hint">${_t('ნაპოვნია {n}, ყველა ჯგუფიდან', { n: m.found })}</p>`
      : m.chips.length > 1
        ? `<div class="sp-chips">${m.chips.map((c) => `<button class="sp-chip" data-action="member-filter" data-id="${esc(c.id)}" aria-pressed="${m.active === c.id}">${esc(c.label)} <span>${c.n}</span></button>`).join('')}</div>`
        : '',

  /** ლაბელები: მხოლოდ ჩანს, იცვლება ბარათიდან, ფორმიდან ან მონიშვნის რეჟიმში */
  tags: (x) =>
    (x.gender === 'm' ? `<span class="mb-tag mb-tag--m">${_t('ძმა')}</span>` : x.gender === 'f' ? `<span class="mb-tag mb-tag--f">${_t('და')}</span>` : '') +
    (x.pioneer ? `<span class="mb-tag mb-tag--on">${_t('პიონერი')}</span>` : ''),

  /** ჯგუფების დაფის სვეტები (ეკრანი და ქაღალდი): b = [{ id, head, people: [{ id, name }] }], edit — ღილაკებით და სახელზე დაჭერით */
  board: (b, edit) =>
    `<div class="group-board" style="--group-cols:${b.length}">${b
      .map(
        (g) => `<section class="group-col${g.id ? '' : ' group-col--loose'}"><h3 class="group-col__head"><span>${esc(g.head)}</span>${
          edit && g.id
            ? `<span class="group-col__acts"><button class="icon-btn" data-action="group-edit" data-id="${esc(g.id)}" title="${_t('რედაქტირება')}">${ico('edit', '', _t('რედაქტირება'))}</button><button class="icon-btn" data-action="group-delete" data-id="${esc(g.id)}" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button></span>`
            : ''
        }</h3><ol class="group-col__list">${g.people.map((p) => `<li>${edit ? `<a href="#" data-action="member-show" data-id="${esc(p.id)}">${esc(p.name)}</a>` : esc(p.name)}</li>`).join('')}</ol>${edit ? `<p class="group-col__foot small muted">${_t('{n} მაუწყებელი', { n: g.people.length })}</p>` : ''}</section>`
      )
      .join('')}</div>`,

  /** ჯგუფები ნომრით ჩანს, სანამ ზედამხედველი მითითებული არ არის. n — ასეთი ჯგუფების რაოდენობა */
  bare: (n) =>
    n
      ? `<div class="notification notification--info mb-bare"><span>${_t('{n} ჯგუფს ზედამხედველი არ აქვს მითითებული, ამიტომ სახელით ჩანს. მიუთითეთ და ყველგან მისი გვარი გამოჩნდება.', { n })}</span><button class="btn sm" data-action="group-overseers">${_t('მითითება')}</button></div>`
      : '',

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
   * m = { board: [{ id, head, people }], groupCount, looseCount, bare (ზედამხედველის გარეშე), twice }
   */
  groups: (m) => `<div class="panel">
      <div class="btn-row no-print">
        <button class="btn primary" data-action="group-add">${ico('plus')}${_t('ჯგუფის დამატება')}</button>
        ${m.groupCount ? `<button class="btn sheet-only" data-action="group-sheet" title="${_t('ჯგუფების შევსება Excel-ივით: სახელების აკრეფა ან ჩასმა სვეტებად')}">${ico('list')}${_t('ცხრილის რეჟიმი')}</button>` : ''}
        ${m.groupCount ? `<button class="btn" data-action="group-view">${ico('eye')}${_t('ნახვა')}</button>` : ''}
        ${m.groupCount ? `<button class="btn" data-action="group-print">${ico('print')}${_t('ბეჭდვა')}</button><button class="btn" data-action="group-xlsx">${ico('download')}${_t('Excel ფაილი (A4)')}</button>` : ''}
      </div>
      ${
        m.groupCount && m.looseCount
          ? `<div class="notification notification--warning"><span>${_t('{n} მაუწყებელი ჯგუფში არ არის განაწილებული — ბოლო სვეტშია.', { n: m.looseCount })}</span></div>`
          : ''
      }
      ${Views.members.bare(m.bare)}
      ${Views.members.twice(m.twice || [])}
      ${
        m.groupCount
          ? Views.members.board(m.board, true)
          : `<p class="hint">${_t('ჯგუფში უთითებთ, ვინ არის მასში და რომელ დღეს, რომელ საათზე იკრიბება სამქადაგებლოდ. სტენდის ცხრილი ამ დროს ითვალისწინებს.')}</p>`
      }
    </div>`,

  /** ჯგუფები ტელეფონზე: მოკლე სია, დაჭერა ხალხს ხსნის. m = { list: [{ id, label, when, count, loose }], bare, twice } */
  groupList: (m) =>
    Views.members.bare(m.bare) +
    Views.members.twice(m.twice || []) +
    (m.list.length
      ? `<ul class="tp-list">${m.list
          .map(
            (g) => `<li class="tp-row"><button class="tp-open" data-action="group-show" data-id="${esc(g.id)}"><span class="tp-text${g.loose ? ' c-dueSoon' : ''}">${esc(g.label)}<small>${[esc(g.when), _t('{n} მაუწყებელი', { n: g.count })].filter(Boolean).join(' · ')}</small></span></button>${ico('chevron-right')}</li>`
          )
          .join('')}</ul>`
      : `<div class="empty"><p>${_t('ჯგუფები ჯერ არ არის.')}</p><button class="btn primary" data-action="group-add">${ico('plus')}${_t('ჯგუფის დამატება')}</button></div>`),

  /** ერთი ჯგუფი ტელეფონზე. g = { id, own (ჯგუფის საკუთარი სახელი, თუ სათაურში გვარია), overseer, when, people: [{ id, name }] }; id '' — ჯგუფის გარეშე დარჩენილები */
  groupCard: (g) => `<div class="sp-sheet tp-sheet">
      ${g.id ? `<dl class="mb-facts"><dt>${_t('ზედამხედველი')}</dt><dd>${g.overseer ? esc(g.overseer) : _t('არ არის მითითებული')}</dd>${g.own ? `<dt>${_t('ჯგუფის სახელი')}</dt><dd>${esc(g.own)}</dd>` : ''}<dt>${_t('იკრიბება')}</dt><dd>${g.when ? esc(g.when) : _t('დრო მითითებული არ არის')}</dd></dl>` : ''}
      <h3>${_t('{n} მაუწყებელი', { n: g.people.length })}</h3>
      ${g.people.map((p) => `<button class="sp-row" data-action="member-show" data-id="${esc(p.id)}"><span class="sp-row__main">${esc(p.name)}</span>${ico('chevron-right')}</button>`).join('')}
      ${g.id && g.canEdit ? `<div class="form-actions"><button class="btn primary" data-action="group-edit" data-id="${esc(g.id)}">${ico('edit')}${_t('ჯგუფის რედაქტირება')}</button></div>` : ''}
    </div>`,

  /** ჯგუფების ცხრილის რეჟიმი (Excel-ივით): თითო ჯგუფი — სვეტი, უჯრაში — მაუწყებლის სახელი. */
  groupSheet: () => `<form id="groupSheetForm" class="form">
      ${Views.sheetHelp(_t('თითო სვეტი ერთი ჯგუფია. აკრიფეთ სახელები ან ჩასვით სვეტები Excel-იდან.'))}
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
  // ერთი ცხრილი და არა ცალკე სვეტები: სტრიქონის ხაზი ყველა ჯგუფზე ერთ სიმაღლეზე გადის.
  // p.per — რამდენი ჯგუფი დგას ერთ რიგში (ბევრი ჯგუფი ორ რიგად უფრო მსხვილად იბეჭდება)
  groupsPaper: (p) => {
    const per = p.per || p.board.length || 1;
    const band = (list) => {
      const rows = Array.from({ length: Math.max(0, ...list.map((g) => g.people.length)) }, (_, i) => list.map((g) => g.people[i]));
      return `<table class="group-sheet" style="width:${(100 * list.length) / per}%"><thead><tr>${list
        .map((g) => `<th${g.id ? '' : ' class="group-sheet__loose"'}>${esc(g.head)}</th>`)
        .join('')}</tr></thead><tbody>${rows
        .map((r, i) => `<tr>${r.map((x) => `<td>${x ? `<span class="group-sheet__no">${i + 1}</span> ${esc(x.name)}` : ''}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>`;
    };
    const bands = [];
    for (let i = 0; i < p.board.length; i += per) bands.push(band(p.board.slice(i, i + per)));
    return `<div class="stand-paper"><h1 class="stand-paper__title">${esc(p.title)}</h1>${bands.join('')}</div>`;
  },

  /**
   * ჯგუფის ფორმა. f = { group | null, days: [{ value, label, time }], members: [{ id, name, checked, other (სხვა ჯგუფის სახელი) }] }
   */
  groupForm: (f) => `<form id="groupForm" class="form">
      <label>${_t('ჯგუფის სახელი')} *<input name="name" required maxlength="60" value="${esc(f.group ? f.group.name : '')}" placeholder="${_t('მაგ. ჯგუფი 1 ან ხელმძღვანელის გვარი')}"></label>
      <label>${_t('ჯგუფის ზედამხედველი (ჯგუფი ყველგან მისი გვარით ჩანს)')}<select name="overseerId"><option value="">${_t('— არ არის მითითებული —')}</option>${f.members.map((x) => `<option value="${x.id}"${x.id === f.overseerId ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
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

  /** ყველა ჯგუფის ზედამხედველი. list = [{ id, name, when, who (რამდენიმე სახელი), overseerId, guessed, mine: [მაუწყებელი], others: [მაუწყებელი] }] */
  overseersForm: (list) => {
    const opts = (people, on) => people.map((x) => `<option value="${esc(x.id)}"${x.id === on ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
    return `<form id="overseersForm" class="form sp-sheet tp-sheet">
      <p class="hint">${_t('ჯგუფი ყველგან ზედამხედველის გვარით გამოჩნდება: სიებში, ანგარიშებში, დალაგების გრაფიკში და დაბეჭდილზე.')}</p>
      ${list
        .map(
          (g) => `<label>${esc(g.name)}${g.when ? ` · ${esc(g.when)}` : ''}<select name="${esc(g.id)}"><option value="">${_t('— არ არის მითითებული —')}</option><optgroup label="${_t('ამ ჯგუფიდან')}">${opts(g.mine, g.overseerId)}</optgroup><optgroup label="${_t('სხვები')}">${opts(g.others, g.overseerId)}</optgroup></select><small class="muted">${g.guessed ? _t('მოწვევის მიხედვით შევარჩიეთ, გადაამოწმეთ.') : g.who ? `${esc(g.who)}…` : _t('ჯგუფში ჯერ არავინ არის.')}</small></label>`
        )
        .join('')}
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`;
  },

  /** ჩექბოქსი სტრიქონში */
  pick: (x, picked) => `<label class="mb-pick"><input type="checkbox" data-pick="${esc(x.id)}"${picked.has(x.id) ? ' checked' : ''} aria-label="${esc(x.name)}"></label>`,

  /**
   * მონიშნულების ზოლი ქვემოთ. m = { n (რამდენია მონიშნული), more (ნაჩვენებიდან რამდენია მოუნიშნავი), shown, groups: [{ id, name }],
   *   pioneer, active: 'true' | 'false' | 'mixed', undo }
   */
  bulk: (m) => {
    const box = (field, label) => `<button type="button" class="mb-check" role="checkbox" aria-checked="${m[field]}" data-action="member-bulk" data-id="${field}"${m.n ? '' : ' disabled'}>${label}</button>`;
    return `<div class="sp-foot mb-bulk">
      <p><b>${m.n ? _t('{n} მონიშნულია', { n: m.n }) : _t('მონიშნეთ მაუწყებლები')}</b>${m.more ? ` · <button class="link-btn" data-action="member-pick-all">${_t('ყველას მონიშვნა ({n})', { n: m.shown })}</button>` : ''}${m.undo ? ` · <button class="link-btn" data-action="member-bulk-undo">${_t('ცვლილების დაბრუნება')}</button>` : ''}</p>
      <div class="mb-bulk__row">
        ${m.groups.length ? `<select id="memberBulkGroup" aria-label="${_t('ჯგუფში გადაყვანა')}"${m.n ? '' : ' disabled'}><option value="">${_t('ჯგუფში გადაყვანა')}</option>${m.groups.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}<option value="-">${_t('ჯგუფის გარეშე')}</option></select>` : ''}
        ${box('pioneer', _t('პიონერი'))}${box('active', _t('სტენდი'))}
        <button type="button" class="btn" data-action="member-picking" data-id="">${_t('მზადაა')}</button>
      </div></div>`;
  },

  /**
   * სია: კომპიუტერზე ცხრილი, ტელეფონზე სტრიქონები დარეკვის ღილაკით.
   * m = { items: [{ ...member, group (სახელი ან ''), terrs: [{ number, cls, left }] }], total, sort ({ k, d } — ცხრილისთვის; ტელეფონზე null),
   *   picked (მონიშნულების Set) ან null, თუ ჩექბოქსები არ ჩანს }
   */
  list: (m) =>
    m.items.length
      ? m.sort
        ? Views.members.table(m)
        : `<ul class="tp-list">${m.items.map((x) => (m.picked ? Views.members.pickRow(x, m.picked) : Views.members.row(x))).join('')}</ul>`
      : m.total
        ? `<p class="empty">${_t('მაუწყებელი ვერ მოიძებნა')}</p>`
        : `<div class="empty"><p>${_t('სია ჯერ ცარიელია.')}</p><button class="btn primary" data-action="member-add">${ico('plus')}${_t('მაუწყებლის დამატება')}</button> <button class="btn" data-action="member-import">${ico('list')}${_t('სიის ჩასმა')}</button></div>`,

  /** სტრიქონზე დაჭერა ბარათს გვერდით პანელში ხსნის. tw-x სვეტი ღია პანელისას იმალება. */
  table: (m) => {
    const th = (k, name, cls = '') => {
      const on = m.sort.k === k;
      return `<th${cls ? ` class="${cls}"` : ''}${on ? ` aria-sort="${m.sort.d > 0 ? 'ascending' : 'descending'}"` : ''}><button data-action="member-sort" data-id="${k}">${name}${on ? (m.sort.d > 0 ? ' ↑' : ' ↓') : ''}</button></th>`;
    };
    return `<table class="tw-table mb-table"><thead><tr>${m.picked ? `<th class="mb-pickcell"><label class="mb-pick"><input type="checkbox" id="memberPickAll" aria-label="${_t('ყველას მონიშვნა')}"></label></th>` : ''}${th('name', _t('სახელი'))}${th('group', _t('ჯგუფი'))}<th>${_t('ტელეფონი')}</th>${th('stand', _t('სტენდი'), 'tw-x')}${th('terr', _t('უბანი'), 'tw-x')}</tr></thead><tbody>${m.items
      .map(
        (x) => `<tr data-action="member-show" data-id="${x.id}">${m.picked ? `<td class="mb-pickcell">${Views.members.pick(x, m.picked)}</td>` : ''}<td><span class="mb-line"><button class="mb-name" data-action="member-show" data-id="${x.id}">${esc(x.name)}</button>${Views.members.tags(x)}</span></td><td>${x.group ? esc(x.group) : `<span class="c-dueSoon">${_t('ჯგუფის გარეშე')}</span>`}</td><td class="tw-date">${x.phone ? esc(x.phone) : '<span class="muted">—</span>'}</td><td class="tw-x">${x.active ? _t('დგას') : `<span class="muted">${_t('არა')}</span>`}</td><td class="tw-x">${x.terrs.map((t) => `<span class="nowrap ${t.cls}" title="${esc(t.left)}">№${esc(t.number)}</span>`).join(', ')}</td></tr>`
      )
      .join('')}</tbody></table>`;
  },

  /** „პიონერი“ და „სტენდი“ ღილაკებად: დაჭერა მაშინვე ინახება (ბარათი და მონიშვნის რეჟიმი) */
  marks: (x) =>
    `<div class="mb-marks">${[['pioneer', _t('პიონერი')], ['active', _t('სტენდი')]]
      .map(([k, l]) => `<button type="button" class="sp-chip" data-action="member-mark" data-id="${esc(`${x.id}|${k}`)}" aria-pressed="${!!x[k]}" aria-label="${esc(`${x.name}: ${l}`)}">${l}</button>`)
      .join('')}</div>`,

  /** მონიშვნის რეჟიმი: სია ღილაკებით, ქვემოთ „მზადაა“ */
  marking: (items) =>
    `${items.length ? `<ul class="tp-list">${items.map((x) => `<li class="tp-row mb-mark"><span class="tp-text">${esc(x.name)}<small>${x.group ? esc(x.group) : _t('ჯგუფის გარეშე')}</small></span>${Views.members.marks(x)}</li>`).join('')}</ul>` : `<p class="empty">${_t('მაუწყებელი ვერ მოიძებნა')}</p>`}
    <div class="sp-foot"><p>${_t('დაჭერა მაშინვე ინახება, მეორე დაჭერა ხსნის.')}</p><button class="btn primary" data-action="member-marking" data-id="">${_t('მზადაა')}</button></div>`,

  /** ტელეფონზე მონიშვნისას მთელი სტრიქონი ჩექბოქსია */
  pickRow: (x, picked) =>
    `<li class="tp-row"><label class="mb-pick mb-pick--row"><input type="checkbox" data-pick="${esc(x.id)}"${picked.has(x.id) ? ' checked' : ''}><span class="tp-text"><span class="mb-line">${esc(x.name)}${Views.members.tags(x)}</span><small class="mb-line">${x.group ? esc(x.group) : _t('ჯგუფის გარეშე')}${x.active ? `<span class="mb-tag mb-tag--st">${_t('სტენდი')}</span>` : ''}</small></span></label></li>`,

  row: (x) =>
    `<li class="tp-row"><button class="tp-open" data-action="member-show" data-id="${x.id}"><span class="tp-text"><span class="mb-line">${esc(x.name)}${Views.members.tags(x)}</span><small class="mb-line">${x.group ? esc(x.group) : _t('ჯგუფის გარეშე')}${x.active ? `<span class="mb-tag mb-tag--st">${_t('სტენდი')}</span>` : ''}</small></span></button>${
      x.phone ? `<a class="icon-btn" href="tel:${esc(phoneMain(x.phone))}" title="${esc(x.phone)}">${ico('phone', '', _t('დარეკვა'))}</a>` : ''
    }</li>`,

  /**
   * მაუწყებლის ბარათი: ტელეფონზე ქვემოდან, კომპიუტერზე გვერდით პანელში.
   * m = { member, group, narrow, intl (ნომერი WhatsApp-ისთვის), current: [უბანი current-ით], history: [დაბრუნებული ჩანაწერი, ახლიდან ძველისკენ], canEdit, canHistory }
   */
  detail: (m) => {
    const p = m.member;
    const left = (t) => (t.current.daysLeft < 0 ? _t('{n} დღე გადაცდა', { n: -t.current.daysLeft }) : daysLeftText(t.current.daysLeft));
    const kind = [p.gender === 'm' ? _t('ძმა') : p.gender === 'f' ? _t('და') : '', p.pioneer && !m.canEdit ? _t('პიონერი') : ''].filter(Boolean).join(' · ');
    const fact = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : '');
    const past = (a) => {
      const body = `<span class="sp-row__main">№${esc(a.territoryNumber)}<small>${fmtDate(a.assignedAt)} – ${fmtDate(a.returnedAt)}${a.notes ? ` · ${esc(a.notes)}` : ''}</small></span>`;
      return m.canHistory ? `<button class="sp-row" data-action="asg-edit" data-id="${a.id}">${body}${ico('chevron-right')}</button>` : `<div class="sp-row">${body}</div>`;
    };
    return `<div class="sp-sheet tp-sheet tp-view mb-view">
      ${
        p.phone
          ? `<div class="mb-call">${m.narrow ? `<a class="btn" href="tel:${esc(phoneMain(p.phone))}">${ico('phone')}${_t('დარეკვა')}</a>` : `<button class="btn" data-action="member-copy" data-id="${p.id}">${ico('copy')}${_t('კოპირება')}</button>`}${m.intl ? `<a class="btn" href="https://wa.me/${esc(m.intl)}" target="_blank" rel="noopener">${ico('message')}WhatsApp</a>` : ''}</div>`
          : `<p class="hint">${_t('ტელეფონის ნომერი მიწერილი არ არის.')}</p>`
      }
      <dl class="mb-facts">${fact(_t('ტელეფონი'), esc(p.phone || ''))}${fact(_t('ჯგუფი'), m.group ? esc(m.group) : _t('არცერთი'))}${fact(_t('ვინ არის'), kind || _t('ძმა / და მითითებული არ არის'))}${m.canEdit ? '' : fact(_t('სტენდი'), p.active ? _t('დგას') : _t('არ დგას'))}${fact(_t('ელფოსტა'), p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '')}${fact(_t('შენიშვნა'), esc(p.notes || ''))}</dl>
      ${m.canEdit ? Views.members.marks(p) : ''}
      <h3>${_t('ახლა აქვს')}</h3>
      ${m.current.map((t) => `<button class="sp-row" data-action="terr-show" data-id="${t.id}"><span class="sp-row__main">${esc(terrTitle(t))}<small class="c-${t.status}">${left(t)}</small></span>${ico('chevron-right')}</button>`).join('') || `<p class="hint">${_t('უბანი არ აქვს.')}</p>`}
      ${m.history.length ? `<h3>${_t('ადრე ჰქონდა')}</h3>${m.history.slice(0, 3).map(past).join('')}` : ''}
      ${m.history.length > 3 ? `<details class="sp-more"><summary>${_t('კიდევ {n} ჩანაწერი', { n: m.history.length - 3 })}</summary>${m.history.slice(3).map(past).join('')}</details>` : ''}
      ${m.canEdit ? `<div class="form-actions"><button class="btn primary" data-action="member-edit" data-id="${p.id}">${ico('edit')}${_t('რედაქტირება')}</button></div>` : ''}</div>`;
  },

  /** ფორმა. m = მაუწყებელი ან null (ახალი); groups = [{ id, name }]; groupId — ახლისთვის წინასწარ არჩეული ჯგუფი */
  form: (m, groups = [], groupId = '') => {
    const gid = m ? m.groupId : groupId;
    const sex = (m && m.gender) || '';
    return `<form id="memberForm" class="form sp-sheet tp-sheet">
      <label>${_t('სახელი, გვარი')} *<input name="name" required autocomplete="off" value="${esc(m ? m.name : '')}"></label>
      <p class="mb-twin c-dueSoon" id="memberTwin" role="status" hidden>${_t('ასეთი სახელი სიაში უკვე არის.')}</p>
      <label>${_t('ტელეფონი')}<input name="phone" type="tel" value="${esc(m ? m.phone : '')}" placeholder="5XX XX XX XX"></label>
      <div class="mb-field"><span id="memberSex">${_t('ძმა / და')}</span><div class="mb-seg" role="group" aria-labelledby="memberSex">${[['m', _t('ძმა')], ['f', _t('და')]].map(([k, l]) => `<button type="button" data-sex="${k}" aria-pressed="${sex === k}">${l}</button>`).join('')}</div><input type="hidden" name="gender" value="${esc(sex)}"></div>
      <label>${_t('სამქადაგებლო ჯგუფი')}<select name="groupId"><option value="">${_t('არცერთი')}</option>${groups.map((g) => `<option value="${esc(g.id)}"${gid === g.id ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="pioneer" ${m && m.pioneer ? 'checked' : ''}> ${_t('პიონერი')}</label>
      <label class="check"><input type="checkbox" name="active" ${!m || m.active ? 'checked' : ''}> ${_t('სტენდზე დგას')}</label>
      <label>${_t('ელფოსტა')}<input name="email" type="email" value="${esc(m ? m.email : '')}"></label>
      <label>${_t('შენიშვნა')}<textarea name="notes" rows="2">${esc(m ? m.notes : '')}</textarea></label>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`;
  },
};

/**
 * ცხრილის მოკლე ახსნა: ერთი წინადადება და დაკეცილი კლავიშები (სენსორულ ეკრანზე კლავიშები საერთოდ არ ჩანს).
 * line — მზა ტექსტი; more — დამატებითი წინადადებები დაკეცილში.
 */
Views.sheetHelp = (line, more = []) => `<div class="sheet-help">
      <p>${line}</p>
      <details><summary>${_t('კლავიშები')}</summary>
        <dl>${[
          ['Ctrl+V', _t('ჩასმა')],
          ['Ctrl+C', _t('მონიშნულის კოპირება')],
          ['Delete', _t('მონიშნულის გასუფთავება')],
          [_t('Shift + ისრები'), _t('რამდენიმე უჯრის მონიშვნა (გადათრევითაც შეიძლება)')],
          [_t('№ ან სვეტის სათაური'), _t('მთელი სტრიქონის ან სვეტის მონიშვნა')],
        ]
          .map(([k, t]) => `<dt>${k}</dt><dd>${t}</dd>`)
          .join('')}</dl>${more.map((t) => `<p>${t}</p>`).join('')}
      </details>
    </div>`;

/** წევრების ცხრილები (Excel-ის მსგავსი, ძრავა — public/sheet.js): სიის ჩასმა და ყველა წევრის რედაქტირება. */
Views.memberImport = {
  /** სიის ჩასმის ფორმა. m = { rows (საწყისი სტრიქონების რაოდენობა) } */
  form: ({ rows }) => `<form id="importForm" class="form">
      ${Views.sheetHelp(_t('დააკოპირეთ სტრიქონები Excel-ში და ჩასვით პირველ უჯრაში.'), [
        _t('სათაურის სტრიქონი (სახელი, ტელეფონი, ელფოსტა) თვითონ ამოიცნობა.'),
        _t('.xlsx ფაილი პირდაპირ არ იკითხება: დააკოპირეთ უჯრები ან შეინახეთ CSV UTF-8-ად.'),
      ])}
      <div id="sheetHost"></div>
      <div class="btn-row sheet-tools" style="margin:0;padding:0">
        <label class="sheet-count">${_t('სტრიქონები')}<input type="number" id="sheetCount" min="1" max="500" step="1" value="${rows}"></label>
        <button type="button" class="btn sm" id="sheetAddRow">${ico('plus')}${_t('სტრიქონი')}</button>
        <label class="btn sm">${ico('upload')}${_t('ფაილიდან (CSV, TSV)')}<input type="file" name="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" hidden></label>
        <button type="button" class="btn sm" id="sheetDelRows" hidden>${Views.memberImport.delRowsLabel()}</button>
        <button type="button" class="btn sm" id="sheetClear">${ico('close')}${_t('გასუფთავება')}</button>
        <span class="hint" id="sheetSel"></span>
        <span class="import-summary" id="importSummary"></span>
      </div>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary" id="importSubmit" disabled>${Views.memberImport.submitLabel(0)}</button>
      </div>
    </form>`,

  /** სიის ჩასმა ტელეფონზე: ცხრილის ნაცვლად ერთი ველი და ქვემოთ რა გამოვიდა. m = { canPaste (ბუფერის წაკითხვა შეიძლება) } */
  pasteForm: (m) => `<form id="pasteForm" class="form sp-sheet tp-sheet paste-form" novalidate>
      <p>${_t('დააკოპირეთ სია Excel-იდან ან მესენჯერიდან და აქ ჩასვით. თითო მაუწყებელი ცალკე სტრიქონზე.')}</p>
      <div class="sp-two">
        ${m.canPaste ? `<button type="button" class="btn" id="pasteBtn">${ico('copy')}${_t('ჩასმა')}</button>` : ''}
        <label class="btn">${ico('upload')}${_t('CSV ფაილიდან')}<input type="file" name="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" hidden></label>
      </div>
      <textarea name="list" rows="5" aria-label="${_t('სია')}" placeholder="${_t('ნინო ბერიძე 599 12 34 56')}" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
      <div id="pasteList" aria-live="polite"></div>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary" id="pasteSubmit" disabled>${Views.memberImport.submitLabel(0)}</button>
      </div>
    </form>`,

  /** რა გამოვიდა ჩასმული სიიდან. ok, skip = [{ name, sub }]; გამოტოვებული ზემოთაა, რომ არ გამოგრჩეთ. */
  pasteList: ({ ok, skip }) => {
    const part = (title, list, cls) =>
      list.length ? `<h3>${title}</h3><ul class="paste-list${cls}">${list.map((x) => `<li><b>${esc(x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</li>`).join('')}</ul>` : '';
    return part(_t('{n} გამოტოვდება', { n: skip.length }), skip, ' paste-list--skip') + part(_t('{n} დაემატება', { n: ok.length }), ok, '');
  },

  /** ყველა წევრის რედაქტირება ცხრილად. */
  /** ჯგუფების ტაბები ცხრილის თავზე. tabs = [{ id, name, count }], on — არჩეულის id ('' — ყველა). */
  groupTabs: (tabs, on) =>
    tabs.map((t) => `<button type="button" class="subtab${t.id === on ? ' active' : ''}" data-group="${esc(t.id)}" aria-pressed="${t.id === on}">${esc(t.name)} <span class="count">${t.count}</span></button>`).join(''),

  editForm: () => `<form id="memberSheetForm" class="form">
      ${Views.sheetHelp(_t('შეცვალეთ უჯრა აკრეფით ან ჩასვით სვეტი Excel-იდან. ინახება მხოლოდ შეცვლილი სტრიქონები.'), [_t('ახალი მაუწყებლები „სიის ჩასმით“ ემატება.')])}
      <div class="subtabs sheet-tabs" id="memberSheetTabs" role="group" aria-label="${_t('ჯგუფი')}"></div>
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
