'use strict';
/* უბნების მენეჯერი — იერსახე: სტენდის ცხრილი (თვე, კვირის განრიგი, წესები, დანიშვნა, წვდომა). წესები: views/common.js. */

Views.stand = {
  /**
   * გვერდი ფართო ეკრანზე: ჩანართები „ცხრილი“, „გაგზავნა“, „პარამეტრები“; ერთი მთავარი ღილაკი (next), დანარჩენი „⋯“ მენიუშია.
   * m = { title, monthLabel, periodLabel, canEdit, status: { kind, text }, notice, slotCount, menu (standMenuItems), send,
   *   pattern, rules, people, access, account, list } — list: იხ. phone
   */
  page: (m) => {
    const p = m.list;
    const tab = (id, label) => `<button role="tab" aria-selected="${p.tab === id}" data-action="stand-tab" data-id="${id}">${label}</button>`;
    return `<div class="sd">
    ${pageHead(
      esc(m.title),
      '', // კრების სახელი ზედა ზოლშია
      `<span class="stand-status stand-status--${m.status.kind}" id="standStatus">${m.status.kind === 'busy' ? '<span class="spinner"></span>' : ''}${esc(m.status.text)}</span>
       ${m.status.canSync ? `<button class="btn" data-action="stand-sync" title="${_t('ცხრილის სინქრონიზაცია Google Drive-თან')}">${ico('refresh')}<span class="sr-only">${_t('სინქრონიზაცია')}</span></button>` : ''}`
    )}
    ${Views.stand.notice(m.notice)}${Views.stand.notice(m.lock)}${m.last ? `<p class="muted small no-print" id="standLast">${esc(m.last)}</p>` : ''}
    <div class="sd-tabs no-print" role="tablist">${tab('list', _t('ცხრილი'))}${tab('send', _t('გაგზავნა'))}${tab('set', _t('პარამეტრები'))}</div>
    ${p.tab === 'set' ? Views.stand.settings(m) : Views.stand.periodBar(m) + (p.tab === 'send' ? Views.stand.send(m) : Views.stand.next(m) + Views.stand.week(m))}
    </div>`;
  },

  /** პერიოდი და მის გვერდით ის, რაც ყოველთვის საჭიროა */
  periodBar: (m) => {
    const print = m.slotCount ? `<button class="btn" data-action="stand-view" title="${_t('როგორ გამოიყურება მზა ცხრილი')}">${ico('eye')}${_t('ნახვა')}</button><button class="btn" data-action="stand-print" title="${_t('ჯერ ირჩევთ, რა დაიბეჭდოს, და ხედავთ, როგორ გამოვა')}">${ico('print')}${_t('ბეჭდვა და Excel')}</button>` : '';
    const menu = m.menu.length
      ? `<details class="send-menu sd-menu"><summary class="btn" title="${_t('მოქმედებები')}">${ico('more', '', _t('მოქმედებები'))}</summary>
        <div class="send-menu__list" role="menu">${m.menu.map((x) => `<a role="menuitem" href="#"${x.danger ? ' class="sp-danger"' : ''} data-action="${x.action}"${x.id ? ` data-id="${esc(x.id)}"` : ''}>${ico(x.icon)}${esc(x.label)}</a>`).join('')}</div></details>`
      : '';
    return `<div class="sd-bar no-print">
      <button class="icon-btn" data-action="stand-month" data-id="-1" title="${_t('წინა პერიოდი')}">${ico('chevron-left', '', _t('წინა პერიოდი'))}</button>
      <b class="stand-month__label">${esc(m.monthLabel)}</b>
      <button class="icon-btn" data-action="stand-month" data-id="1" title="${_t('შემდეგი პერიოდი')}">${ico('chevron-right', '', _t('შემდეგი პერიოდი'))}</button>
      ${m.canEdit ? `<button class="link-btn" data-action="stand-tab" data-id="set">${esc(m.periodLabel)} · ${_t('შეცვლა')}</button>` : `<span class="muted small">${esc(m.periodLabel)}</span>`}
      <span class="sd-acts">${print}${menu}</span>
    </div>`;
  },

  /** უკან დაბრუნება მდგომარეობის გვერდით („⋯“ მენიუშიც არის): ხალხის ამოშლა და დამტკიცების გაუქმება. ორივე ჯერ კითხულობს. */
  clearLink: (f) => (f.again ? ` · <button class="link-btn" data-action="stand-clear-assigned">${_t('გასუფთავება')}</button>` : ''),
  undoLink: (f) => (f.apprId ? ` · <button class="link-btn" data-action="appr-del" data-id="${esc(f.apprId)}">${_t('დამტკიცების გაუქმება')}</button>` : ''),

  /** რა მდგომარეობაა და რა არის შემდეგი ნაბიჯი — ერთი ლურჯი ღილაკით. foot: იხ. phoneFoot */
  next: (m) => {
    const f = m.list.foot;
    if (!f.kind) return '';
    const btn = (action, id, icon, label, cls = '') => `<button class="btn${cls}" data-action="${action}"${id ? ` data-id="${id}"` : ''}>${ico(icon)}${label}</button>`;
    const box = (text, small, btns) => `<div class="sd-next sd-next--${f.kind} no-print"><p>${text}${small ? `<small>${small}</small>` : ''}</p>${btns}</div>`;
    const see = `<button class="link-btn" data-action="stand-only">${m.list.only ? _t('ყველას ჩვენება') : _t('მხოლოდ ესენი')}</button>`;
    const left = f.short ? `<b>${_t('{n} ცვლა შეუვსებელია', { n: f.short })}</b> · ${see}` : `<b>${_t('ყველა ცვლა შევსებულია.')}</b>`;
    const ok = () => (f.again ? btn('stand-refill', '', 'refresh', _t('თავიდან')) : '') + btn('appr-put', 'stand', 'check', _t('დამტკიცება'), ' primary');
    return {
      pattern: () => box(`<b>${_t('ჯერ შეავსეთ კვირის განრიგი')}</b>`, _t('რომელ დღეს და რომელ საათებში დგას სტენდი.'), btn('stand-tab', 'set', 'settings', _t('კვირის განრიგის შევსება'), ' primary')),
      fill: () => box(`<b>${m.slotCount ? _t('დარჩენილ დღეებში ცვლები აღარ არის.') : _t('ცხრილი ჯერ ცარიელია')}</b>`, _t('ცვლები კვირის განრიგიდან შეიქმნება.'), btn('stand-fill', '', 'calendar', _t('ცვლების შექმნა'), ' primary')),
      auto: () => box(left + Views.stand.clearLink(f), _t('თავისუფალ ადგილებზე ხალხი წესების მიხედვით განაწილდება.'), btn('stand-auto', '', 'sparkles', _t('ავტომატური განაწილება'), ' primary')),
      approve: () => box(left + Views.stand.clearLink(f), _t('სხვებს დამტკიცების შემდეგ გამოუჩნდება.'), ok()),
      changed: () => box(left + Views.stand.clearLink(f), _t('შეიცვალა დამტკიცების შემდეგ. სხვებს ჯერ ძველი უჩანთ.') + Views.stand.undoLink(f), ok()),
      next: () =>
        box(
          `<b class="sd-ok">${ico('check-circle')} ${_t('დამტკიცებულია')}</b>${f.short ? ` · ${left}` : ''}`,
          esc(f.by) + (f.seeId ? ` · <button class="link-btn" data-action="sched-open" data-id="${esc(f.seeId)}">${_t('ცხრილებში ნახვა')}</button>` : '') + Views.stand.undoLink(f),
          btn('stand-tab', 'send', 'send', _t('გაგზავნა')) + btn('stand-month', '1', 'chevron-right', _t('შემდეგი პერიოდი'))
        ),
    }[f.kind]();
  },

  /** სვეტი — კვირის დღე, შიგნით თარიღები ზემოდან ქვემოთ */
  week: (m) => {
    const p = m.list;
    const wds = [...new Set(p.days.map((d) => d.weekday))].sort((a, b) => a - b);
    return `${p.past ? `<button class="sd-past no-print" data-action="stand-past">${p.pastOpen ? _t('გასული დღეების დამალვა') : _t('გასული დღეები · {n}', { n: p.past })}</button>` : ''}
      ${
        p.days.length
          ? `<div class="sd-cols">${wds.map((w) => `<div>${p.days.filter((d) => d.weekday === w).map((d) => Views.stand.weekDay(d, m.canEdit)).join('')}</div>`).join('')}</div>`
          : ['pattern', 'fill'].includes(p.foot.kind) ? '' : `<p class="empty">${esc(p.empty)}</p>`
      }
      <div class="notification notification--warning" id="standFitWarn" hidden></div>`;
  },

  /** ერთი დღე; ცვლა მთლიანად ღილაკია. ორზე მეტი ადგილი მომდევნო ხაზზე გადადის, რომ სახელები არ დავიწროვდეს */
  weekDay: (d, edit) => {
    const row = (s) => {
      const free = d.past ? 0 : Math.max(0, s.count - s.names.length);
      const body = `<span class="sp-time">${esc(s.from)}<small>${esc(s.to)}</small></span><span class="sd-who">${s.names.map((n) => Views.stand.name(n)).join('')}${`<span class="sd-free">${_t('თავისუფალია')}</span>`.repeat(free)}${
        s.pioneers && !d.pioneers ? `<small>${_t('მხოლოდ პიონერები')}</small>` : ''
      }${s.notes ? `<small>${esc(s.notes)}</small>` : ''}${s.by ? `<small class="stand-by">${esc(s.by)}</small>` : ''}</span>`;
      const cls = `sd-shift${d.seats > 1 ? ' sd-shift--two' : ''}`;
      return edit ? `<button class="${cls}" data-action="stand-open" data-id="${s.id}">${body}</button>` : `<div class="${cls}">${body}</div>`;
    };
    return `<section class="sp-day${d.today ? ' sp-day--today' : ''}${d.past ? ' sp-day--past' : ''}"><h2>${d.today ? `${_t('დღეს')} · ` : ''}${esc(d.title)}${d.pioneers ? ` <small>${_t('პიონერები')}</small>` : ''}</h2>${d.slots.map(row).join('')}</section>`;
  },

  /** ვის რა ცვლები აქვს და მისთვის გაგზავნა. m.send = { warn, q, sort }; people = [{ id, name, gender, phone, count, when, … }] */
  send: (m) => {
    const s = m.send;
    return `${s.warn ? `<div class="notification notification--warning stand-notice"><span>${s.warn === 'none' ? _t('ცხრილი ჯერ დამტკიცებული არ არის. გაგზავნამდე სჯობს დაამტკიცოთ.') : _t('ცხრილი დამტკიცების შემდეგ შეიცვალა. გაგზავნამდე სჯობს თავიდან დაამტკიცოთ.')}</span></div>` : ''}
      ${
        m.people.length
          ? `<div class="sd-bar"><input id="standFindPerson" type="search" placeholder="${_t('ძებნა სახელით…')}" aria-label="${_t('ძებნა სახელით…')}" value="${esc(s.q)}">
        <select id="standSort" aria-label="${_t('დალაგება')}"><option value="">${_t('ანბანით')}</option><option value="n"${s.sort === 'n' ? ' selected' : ''}>${_t('ვისაც მეტი ცვლა აქვს')}</option></select>
        <span class="sd-acts"><button class="btn" data-action="stand-share-month">${ico('image')}${_t('სურათად გაზიარება')}</button><button class="btn" data-action="stand-copy-month">${ico('copy')}${_t('მთელი ცხრილის ტექსტი')}</button></span></div>
      <div class="sd-send" id="standPeople">${m.people
        .map(
          (p) => `<div class="sd-person" data-name="${esc(p.name.toLowerCase())}"><div class="sd-person__main">${Views.stand.name({ name: p.name, gender: p.gender })}
            <small>${_t('{n} ცვლა', { n: p.count })}: ${esc(p.when)}${p.phone ? ` · <span class="sd-phone">${esc(p.phone)}</span>` : ''}</small></div>${Views.stand.memberSend(p)}</div>`
        )
        .join('')}</div>
      <p class="empty" id="standNobody" hidden>${_t('ვერავინ მოიძებნა.')}</p>`
          : `<p class="empty">${_t('ჯერ არავინ არის განაწილებული.')}</p>`
      }`;
  },

  /* ---------- ტელეფონის გვერდი ---------- */
  /**
   * ორი ჩანართი („ცხრილი“, „პარამეტრები“), დღეები თარიღის რიგით და ქვემოთ ერთი მთავარი ღილაკი.
   * m — იგივე, რაც page-ს, და m.list = { tab, wd, wds: [{ id, label }], days: [{ title, today, pioneers, slots }], past, pastOpen, only,
   *   empty (ტექსტი, როცა სიაში არაფერია), foot: { kind, short, again, by, seeId }, next }
   */
  phone: (m) => {
    const p = m.list;
    const tab = (id, label) => `<button role="tab" aria-selected="${p.tab === id}" data-action="stand-tab" data-id="${id}">${label}</button>`;
    return `<div class="sp">
      ${pageHead(
        esc(m.title),
        // კრების სახელი ზედა ზოლშია; აქ სინქრონიზაციის მდგომარეობა უფრო საჭიროა
        `<span class="stand-status stand-status--${m.status.kind}" id="standStatus">${m.status.kind === 'busy' ? '<span class="spinner"></span>' : ''}${esc(m.status.text)}</span>`,
        `
         ${m.status.canSync ? `<button class="btn" data-action="stand-sync" title="${_t('ცხრილის სინქრონიზაცია Google Drive-თან')}">${ico('refresh')}<span class="sr-only">${_t('სინქრონიზაცია')}</span></button>` : ''}
         ${m.slotCount ? `<button class="btn" data-action="stand-view" title="${_t('როგორ გამოიყურება მზა ცხრილი')}">${ico('eye', '', _t('ნახვა'))}</button>` : ''}
         ${m.canEdit || m.slotCount ? `<button class="btn" data-action="stand-menu" title="${_t('მოქმედებები')}">${ico('more')}<span class="sr-only">${_t('მოქმედებები')}</span></button>` : ''}`
      )}
      ${Views.stand.notice(m.notice)}${Views.stand.notice(m.lock)}${m.last ? `<p class="muted small no-print" id="standLast">${esc(m.last)}</p>` : ''}
      <div class="sp-tabs" role="tablist">${tab('list', _t('ცხრილი'))}${tab('set', _t('პარამეტრები'))}</div>
      ${p.tab === 'set' ? Views.stand.settings(m) : Views.stand.phoneList(m)}
    </div>`;
  },

  phoneList: (m) => {
    const p = m.list;
    const chip = (id, label) => `<button class="sp-chip" data-action="stand-day" data-id="${id}" aria-pressed="${p.wd === id}">${esc(label)}</button>`;
    const periodName = m.canEdit
      ? `<button class="link-btn" data-action="stand-tab" data-id="set">${esc(m.periodLabel)} · ${_t('შეცვლა')}</button>`
      : `<span class="muted small">${esc(m.periodLabel)}</span>`;
    return `<div class="sp-period">
        <button class="icon-btn" data-action="stand-month" data-id="-1">${ico('chevron-left', '', _t('წინა პერიოდი'))}</button>
        <div><b class="stand-month__label">${esc(m.monthLabel)}</b>${periodName}</div>
        <button class="icon-btn" data-action="stand-month" data-id="1">${ico('chevron-right', '', _t('შემდეგი პერიოდი'))}</button>
      </div>
      ${p.wds.length > 1 ? `<div class="sp-chips">${chip(0, _t('ყველა'))}${p.wds.map((w) => chip(w.id, w.label)).join('')}</div>` : ''}
      ${p.past ? `<button class="sp-past" data-action="stand-past">${p.pastOpen ? _t('გასული დღეების დამალვა') : _t('გასული დღეები · {n}', { n: p.past })}</button>` : ''}
      ${p.days.map((d) => Views.stand.phoneDay(d, m.canEdit)).join('') || `<p class="empty">${esc(p.empty)}</p>`}
      ${Views.stand.phoneFoot(p)}`;
  },

  /** ერთი დღე: ცვლა მთლიანად ღილაკია. d = { title, today, pioneers, slots } */
  phoneDay: (d, edit) => {
    const row = (s) => {
      const free = d.past ? 0 : s.count - s.names.length; // გასულ დღეს აღარაფერი აკლია
      const body = `<span class="sp-time">${esc(s.from)}<small>${esc(s.to)}</small></span>
        <span class="sp-who">${s.names.map((n) => `<span class="sp-name sp-name--${n.gender || 'x'}">${Views.stand.name(n)}</span>`).join('')}${
        free > 0 ? `<span class="sp-name sp-name--free">${s.names.length ? _t('აკლია {n}', { n: free }) : _t('თავისუფალია')}</span>` : ''
      }${s.pioneers && !d.pioneers ? `<small>${_t('მხოლოდ პიონერები')}</small>` : ''}${s.notes ? `<small>${esc(s.notes)}</small>` : ''}${s.by ? `<small class="stand-by">${esc(s.by)}</small>` : ''}</span>`;
      return edit ? `<button class="sp-shift" data-action="stand-open" data-id="${s.id}">${body}${ico('chevron-right')}</button>` : `<div class="sp-shift">${body}</div>`;
    };
    return `<section class="sp-day${d.today ? ' sp-day--today' : ''}${d.past ? ' sp-day--past' : ''}"><h2>${d.today ? `${_t('დღეს')} · ` : ''}${esc(d.title)}${d.pioneers ? ` <small>${_t('პიონერები')}</small>` : ''}</h2>${d.slots.map(row).join('')}</section>`;
  },

  /** მთავარი ღილაკი: რა არის შემდეგი ნაბიჯი. foot.kind: '' | 'pattern' | 'fill' | 'auto' | 'approve' | 'changed' | 'next' */
  phoneFoot: (p) => {
    const f = p.foot;
    if (!f.kind) return '';
    const btn = (action, id, icon, label, cls = ' primary') => `<button class="btn${cls}" data-action="${action}"${id ? ` data-id="${id}"` : ''}>${ico(icon)}${label}</button>`;
    const see = `<button class="link-btn" data-action="stand-only">${p.only ? _t('ყველას ჩვენება') : _t('მხოლოდ ესენი')}</button>`;
    const left = f.short ? `${_t('{n} ცვლა შეუვსებელია', { n: f.short })} · ${see}` : _t('ყველა ცვლა შევსებულია.');
    const again = f.again ? btn('stand-refill', '', 'refresh', _t('თავიდან'), '') : '';
    const ok = `<div class="sp-foot__row">${again}${btn('appr-put', 'stand', 'check', _t('დამტკიცება'))}</div>`;
    const body = {
      pattern: () => btn('stand-tab', 'set', 'settings', _t('კვირის განრიგის შევსება')),
      fill: () => btn('stand-fill', '', 'calendar', _t('ცვლების შექმნა')),
      auto: () => `<p>${left}${Views.stand.clearLink(f)}</p>${btn('stand-auto', '', 'sparkles', _t('ავტომატური განაწილება'))}`,
      approve: () => `<p>${left}${Views.stand.clearLink(f)}<br>${_t('სხვებს დამტკიცების შემდეგ გამოუჩნდება.')}</p>${ok}`,
      changed: () => `<p>${left}${Views.stand.clearLink(f)}<br>${_t('შეიცვალა დამტკიცების შემდეგ. სხვებს ჯერ ძველი უჩანთ.')}${Views.stand.undoLink(f)}</p>${ok}`,
      next: () =>
        `<p>${ico('check-circle')} ${_t('დამტკიცებულია')}${Views.stand.undoLink(f)}${f.short ? `<br>${left}` : ''}</p><div class="sp-foot__row sp-foot__row--wrap">${f.seeId ? btn('sched-open', esc(f.seeId), 'doc', _t('ცხრილის ნახვა'), '') : ''}${btn('stand-month', '1', 'chevron-right', _t('შემდეგი პერიოდი'), '')}</div>`,
    }[f.kind];
    return `<div class="sp-foot no-print">${body()}</div>`;
  },

  /** პერიოდი, კვირის განრიგი, წესები, წვდომა — ტელეფონზეც და ფართო ეკრანზეც (იქ ორ სვეტად) */
  settings: (m) => `<div class="stand-two"><div>
    ${
      m.canEdit
        ? `<div class="panel">${panelHead(_t('პერიოდი'), 'calendar')}<div class="form">
      <label>${_t('რამდენ ხანს მოიცავს ერთი ცხრილი')}<select id="standPeriod">${m.periods.map((x) => `<option value="${x.value}"${x.value === m.period ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
      ${m.period ? `<label>${_t('იწყება')}<input type="date" id="standStart" value="${esc(m.start)}"></label>` : ''}
      <p class="hint">${_t('ახლა: {now}. შემდეგი: {next}.', { now: esc(m.monthLabel), next: esc(m.list.next) })}</p></div></div>`
        : ''
    }
    ${Views.stand.pattern(m)}</div><div>
    ${Views.stand.rules(m)}
    ${m.access ? Views.stand.access(m.access) : ''}
    ${m.account ? Views.stand.account(m.account) : ''}</div></div>`,

  /** „⋯“ მენიუ. items = [{ action, id, icon, label, danger }] */
  menu: (items) =>
    `<div class="sp-sheet sp-menu">${items.map((x) => `<button class="sp-row${x.danger ? ' sp-danger' : ''}" data-action="${x.action}"${x.id ? ` data-id="${esc(x.id)}"` : ''}>${ico(x.icon)}<span class="sp-row__main">${esc(x.label)}</span></button>`).join('')}</div>`,

  /** ვის რამდენი ცვლა აქვს. list = [{ name, gender, count }] */
  counts: (list) =>
    `<div class="sp-sheet">${
      list.map((x) => `<div class="sp-row"><span class="sp-row__main"><span class="sp-name sp-name--${x.gender || 'x'}">${esc(x.name)}</span></span><small>${_t('{n} ცვლა', { n: x.count })}</small></div>`).join('') ||
      `<p class="hint">${_t('ჯერ არავინ არის განაწილებული.')}</p>`
    }</div>`,

  /** ერთი ცვლა: ხალხი, შენიშვნა, დრო და წაშლა ერთად; ფართო ეკრანზე მარცხნივ ვინ დგას, მარჯვნივ ვინ შეიძლება ჩაიწეროს. f = { slot, whos, max, seats, cands } */
  sheet: (f) => `<form id="standSheet" class="form sp-sheet">
      <div class="sp-cols"><div><h3>${_t('ამ ცვლაში')}</h3>
      <div id="standSeats">${Views.stand.sheetSeats(f.seats)}</div></div>
      <div class="sp-pick"><p class="hint" id="standFull"${f.seats.full ? '' : ' hidden'}>${_t('ადგილები შევსებულია. სხვის ჩასაწერად ჯერ ვინმე მოხსენით.')}</p>
      <div id="standFind"${f.seats.full ? ' hidden' : ''}><h3>${_t('ვინ ჩავწეროთ')}</h3>
        <input type="search" id="standSheetSearch" placeholder="${_t('ძებნა სახელით…')}" aria-label="${_t('ძებნა სახელით…')}">
        <div id="standCands">${Views.stand.sheetCands(f.cands)}</div></div></div>
      <div><label>${_t('შენიშვნა')}<input name="notes" maxlength="200" value="${esc(f.slot.notes)}"></label>
      <details class="sp-more"><summary>${_t('თარიღი, დრო, ადამიანების რაოდენობა')}</summary>
        <label>${_t('თარიღი')}<input name="date" type="date" required value="${esc(f.slot.date)}"></label>
        <div class="sp-two"><label>${_t('დაწყება')}${timeInput('from', f.slot.from, true)}</label><label>${_t('დასრულება')}${timeInput('to', f.slot.to, true)}</label></div>
        <label>${_t('ვინ მონაწილეობს')}<select name="who">${f.whos.map((w) => `<option value="${w.value}"${f.slot.who === w.value ? ' selected' : ''}>${esc(w.label)}</option>`).join('')}</select></label>
        <label>${_t('რამდენი ადამიანი')}<input name="count" type="number" min="1" max="${f.max}" value="${f.slot.count}" required></label>
      </details></div></div>
      <div class="sp-end"><button type="button" class="sp-row sp-danger" id="standSheetDel">${ico('trash')}<span class="sp-row__main">${_t('ცვლის წაშლა')}</span></button>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div></div>
    </form>`,

  /** s = { people: [{ id, name, gender }], free, full } */
  sheetSeats: (s) =>
    s.people.map((x) => `<div class="sp-seat sp-seat--on"><span class="sp-name sp-name--${x.gender || 'x'}">${esc(x.name)}</span><button type="button" class="icon-btn" data-off="${esc(x.id)}">${ico('close', '', _t('მოხსნა'))}</button></div>`).join('') +
    `<div class="sp-seat">${_t('თავისუფალი ადგილი')}</div>`.repeat(s.free),

  /** c = { list: [{ id, name, gender, meta, why, count }], more (სულ რამდენია, თუ ყველა არ ჩანს), none (სიაში საერთოდ არავინაა) } */
  sheetCands: (c) =>
    (c.list
      .map(
        (x) => `<button type="button" class="sp-row" data-on="${esc(x.id)}"><span class="sp-row__main"><span class="sp-name sp-name--${x.gender || 'x'}">${esc(x.name)}</span><small>${x.why ? `<span class="sp-why">${esc(x.why)}</span>${x.meta ? ' · ' : ''}` : ''}${esc(x.meta)}</small></span><small>${x.count ? _t('{n} ცვლა', { n: x.count }) : ''}</small></button>`
      )
      .join('') || `<p class="hint">${c.none ? _t('მაუწყებლების სია ცარიელია. სია მთავარი პროგრამიდან მოდის — იქ დაამატეთ წევრები.') : _t('ვერავინ მოიძებნა.')}</p>`) + (c.more ? `<button type="button" class="link-btn sp-all" data-all>${_t('ყველას ნახვა · {n}', { n: c.more })}</button>` : ''),

  notice: (n) => {
    if (!n) return '';
    const btn = n.action ? `<button class="btn sm" data-action="${n.action}"${n.id ? ` data-id="${esc(n.id)}"` : ''}>${esc(n.actionLabel)}</button>` : '';
    return `<div class="notification notification--${n.tone || 'info'} stand-notice no-print"><span>${esc(n.text)}</span>${btn}</div>`;
  },

  /** სახელის წინ წერტილი: ძმა ლურჯი, და წითელი, მიუთითებელი — ნაცრისფერი. ნამდვილი ელემენტია, რომ სურათშიც გადავიდეს (paper-image.js) */
  dot: (gender) => `<i class="stand-dot${gender ? ` stand-dot--${gender}` : ''}"></i>`,

  /** ერთი სახელი წერტილით. n = { name, gender, clash, warn } */
  name: (n) => {
    const tip = n.clash ? _t('ამავე დროს სხვა ცვლაშიც წერია') : n.warn || '';
    return `<span class="stand-name${n.clash ? ' stand-name--clash' : n.warn ? ' stand-name--warn' : ''}"${tip ? ` title="${esc(tip)}"` : ''}>${Views.stand.dot(n.gender)}${esc(n.name)}</span>`;
  },

  /**
   * ერთი დღის ბარათი ქაღალდზე, Excel-ის ცხრილივით: დრო | მაუწყებელი | მაუწყებელი …
   * თითო სახელის უჯრა თავისი ფერითაა (ძმა ლურჯი, და წითელი), ამიტომ შერეული წყვილიც სწორად ჩანს.
   * d = { title, seats (ადგილების რაოდენობა — სვეტში ერთნაირი, რომ ცხრილები ერთმანეთს გაუსწორდეს), pioneers, slots }
   */
  dayCard: (d) => {
    const seats = d.seats;
    const cell = (s, i) => {
      const n = s.names[i];
      if (n) return `<td class="stand-cell${n.gender ? ` stand-cell--${n.gender}` : ''}">${Views.stand.name(n)}</td>`;
      return i < s.count ? '<td class="stand-cell stand-cell--free"></td>' : '<td class="stand-cell stand-cell--na"></td>';
    };
    const row = (s) =>
      `<tr class="stand-tr"><td class="stand-time">${esc(s.time)}${s.pioneers && !d.pioneers ? ` <span class="stand-pio" title="${_t('მხოლოდ პიონერები')}">${_t('პ')}</span>` : ''}</td>${Array.from({ length: seats }, (_, i) => cell(s, i)).join('')}</tr>${
        s.notes ? `<tr class="stand-noterow"><td></td><td colspan="${seats}">${esc(s.notes)}</td></tr>` : ''
      }`;
    return `<section class="stand-daycard"><table class="stand-grid">
      <colgroup><col class="stand-grid__time">${'<col>'.repeat(seats)}</colgroup>
      <thead><tr><th class="stand-daycard__head" colspan="${1 + seats}">${esc(d.title)}${d.pioneers ? ` · ${_t('პიონერები')}` : ''}</th></tr></thead>
      <tbody>${d.slots.map(row).join('')}</tbody>
    </table></section>`;
  },

  /** ქაღალდი (ბეჭდვა და წინასწარი ნახვა): ყოველთვის ღია ფერებით. p = { title, sub, cols } */
  paper: (p) =>
    `<div class="stand-paper"><h1 class="stand-paper__title">${esc(p.title)}</h1>${p.sub ? `<p class="stand-paper__sub">${esc(p.sub)}</p>` : ''}${
      p.cols.length
        ? `<div class="stand-cols" style="--stand-cols:${p.cols.length}">${p.cols.map((c) => `<div class="stand-col">${c.days.map(Views.stand.dayCard).join('')}</div>`).join('')}</div>`
        : `<p class="stand-paper__sub">${_t('არაფერია არჩეული.')}</p>`
    }</div>`,

  /** ფურცლის ზომის ღილაკები (app/stand.js → paperZoom) */
  paperZoom: () => `<div class="paper-zoom" role="group" aria-label="${_t('ფურცელი')}">
        <button type="button" class="btn sm" data-zoom="out" aria-label="${_t('დაშორება')}" title="${_t('დაშორება')}">${ico('zoom-out')}</button>
        <button type="button" class="btn sm" data-zoom="in" aria-label="${_t('დაახლოება')}" title="${_t('დაახლოება')}">${ico('zoom-in')}</button>
        <button type="button" class="btn sm" data-zoom="all">${_t('მთელი ფურცელი')}</button>
      </div>`,

  /** ცხრილის ნახვა ფანჯარაში (app/stand.js → paperView). f = { canShare, xlsx } */
  paperView: (f) => `<div class="form paper-view">
      <p id="paperViewFit"></p>
      <div class="stand-preview" id="paperView" tabindex="0" role="region" aria-label="${_t('ფურცელი')}"></div>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('დახურვა')}</button>
        ${f.xlsx ? `<button type="button" class="btn" id="paperViewXlsx">${ico('download')}Excel</button>` : ''}
        ${f.canShare ? `<button type="button" class="btn" id="paperViewShare">${ico('send')}${_t('გაზიარება')}</button>` : `<button type="button" class="btn" id="paperViewImage">${ico('image')}${_t('სურათი')}</button>`}
        <button type="button" class="btn primary" id="paperViewPrint">${ico('print')}${_t('ბეჭდვა')}</button>
      </div>
    </div>`,

  /** ბეჭდვამდე ან გაზიარებამდე: რომელი დღეები გვინდა და როგორ გამოიყურება. f = { parts: [{ key, label, checked }], share, canShare, canCopy } */
  printForm: (f) => `<form id="standPrintForm" class="form">
      <fieldset><legend>${f.share ? _t('რა გავაზიაროთ') : _t('რა დაიბეჭდოს')}</legend>
        <div class="stand-parts">${f.parts.map((x) => `<label class="check"><input type="checkbox" name="part" value="${esc(x.key)}"${x.checked ? ' checked' : ''}> ${esc(x.label)}</label>`).join('')}</div>
      </fieldset>
      ${
        f.share
          ? `<p class="hint">${_t('მონიშნული დღეები ერთ სურათად გაიგზავნება.')}</p>`
          : `<p class="hint">${_t('მაგალითად, პიონერების ცვლები ცალკე ფურცლად დაბეჭდეთ: მონიშნეთ მხოლოდ ისინი და დააჭირეთ „ბეჭდვა“.')}</p>
      <p class="hint" id="standFit"></p>`
      }
      <div class="stand-preview" id="standPreview"></div>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('დახურვა')}</button>
        ${
          f.share
            ? `<button type="button" class="btn" id="standShareText">${ico('message')}${_t('ტექსტად')}</button>
        ${f.canCopy ? `<button type="button" class="btn" id="standImageCopy">${ico('copy')}${_t('სურათის კოპირება')}</button>` : ''}
        <button type="button" class="btn${f.canShare ? '' : ' primary'}" id="standImageSave">${ico('download')}${_t('სურათის შენახვა')}</button>
        ${f.canShare ? `<button type="button" class="btn primary" id="standShareGo">${ico('send')}${_t('გაზიარება')}</button>` : ''}`
            : `<button type="button" class="btn" id="standCopyTable">${ico('copy')}${_t('კოპირება Excel-ისთვის')}</button>
        <button type="button" class="btn" id="standXlsx">${ico('download')}${_t('Excel ფაილი')}</button>
        <button type="button" class="btn primary" id="standPrintGo">${ico('print')}${_t('ბეჭდვა')}</button>`
        }
      </div>
    </form>`,

  /** ერთი მაუწყებლის ცვლების გაგზავნა. ნომრის გარეშე — მხოლოდ ტექსტის კოპირება. p = { id, phone, intl, text, ios } */
  memberSend: (p) => {
    const tel = !!p.phone;
    const text = encodeURIComponent(p.text);
    return `<details class="send-menu">
      <summary class="btn sm">${ico('send')}${_t('გაგზავნა')}</summary>
      <div class="send-menu__list" role="menu">
        ${
          tel
            ? `<a role="menuitem" href="https://wa.me/${esc(p.intl)}?text=${text}" target="_blank" rel="noopener">${ico('message')}WhatsApp</a>
        <a role="menuitem" href="viber://chat?number=%2B${esc(p.intl)}&draft=${text}">${ico('message')}Viber</a>
        <a role="menuitem" href="sms:${esc(phoneMain(p.phone))}${p.ios ? '&' : '?'}body=${text}">${ico('message')}SMS</a>`
            : ''
        }
        <a role="menuitem" href="#" data-action="stand-copy-member" data-id="${p.id}">${ico('copy')}${_t('ტექსტის კოპირება')}</a>
        ${tel ? '' : `<p class="send-menu__note">${_t('ტელეფონის ნომერი მიწერილი არ არის, ამიტომ WhatsApp, Viber და SMS არ ჩანს.')}</p>`}
      </div>
    </details>`;
  },

  /** კვირის განრიგი: რომელ დღეს, რომელ საათებში, რამდენსაათიანი ცვლებით და ვინ მონაწილეობს. */
  pattern: (m) => `<div class="panel">
      ${panelHead(_t('კვირის განრიგი'), 'clock')}
      ${
        m.pattern.length
          ? `<ul class="link-block">${m.pattern
              .map(
                (p) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(p.day)}</b> ${esc(p.time)}<div class="link-block__meta">${esc(p.meta)}</div></div>
                ${m.canEdit ? `<div class="link-block__side"><button class="icon-btn" data-action="stand-pattern-edit" data-id="${p.id}" title="${_t('რედაქტირება')}">${ico('edit', '', _t('რედაქტირება'))}</button><button class="icon-btn" data-action="stand-pattern-del" data-id="${p.id}" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button></div>` : ''}</li>`
              )
              .join('')}</ul>`
          : `<p class="hint">${_t('რომელ დღეს და რომელ საათებში დგას სტენდი ყოველ კვირას და რამდენსაათიანია ერთი ცვლა. აქედან იქმნება ცვლები.')}</p>`
      }
      ${m.canEdit ? `<div class="btn-row"><button class="btn" data-action="stand-pattern-add">${ico('plus')}${_t('დღის დამატება')}</button></div>` : ''}
    </div>`,

  /** განაწილების წესები და რა აკლია მაუწყებლების სიას. r = { gap, gaps: [{ value, label }], mixed, mixes: [{ value, label }], groups, noGroup: [name], noGender: [name], solo } */
  rules: (m) => {
    const r = m.rules;
    const some = (list) => esc(list.slice(0, 8).join(', ')) + (list.length > 8 ? ` ${_t('და კიდევ {n}', { n: list.length - 8 })}` : '');
    return `<div class="panel">
      ${panelHead(_t('განაწილების წესები'), 'settings')}
      <div class="form stand-rules">
        <label>${_t('სამქადაგებლო ჯგუფის შეხვედრა')}<select id="standGap"${m.canEdit ? '' : ' disabled'}>${r.gaps.map((g) => `<option value="${g.value}"${g.value === r.gap ? ' selected' : ''}>${esc(g.label)}</option>`).join('')}</select></label>
        <label>${_t('შერეული წყვილები (ძმა დასთან)')}<select id="standMixed"${m.canEdit ? '' : ' disabled'}>${r.mixes.map((g) => `<option value="${g.value}"${g.value === r.mixed ? ' selected' : ''}>${esc(g.label)}</option>`).join('')}</select></label>
      </div>
      ${r.mixed > 0 ? `<p class="hint">${_t('წილი მთელ პერიოდზე ითვლება, ხელით ჩაწერილი ცვლების ჩათვლით. თუ შესაფერისი ადამიანი არ მოიძებნა, ცვლა მაინც შეივსება.')}</p>` : ''}
      <p class="hint">${_t('ავტომატური განაწილება ასევე თანაბრად ანაწილებს ცვლებს და ცდილობს, ადრინდელი წყვილები არ გაიმეოროს.')}</p>
      ${
        r.groups
          ? r.noGroup.length
            ? `<div class="notification notification--warning stand-gap"><span>${_t('{n} მაუწყებელი სამქადაგებლო ჯგუფში არ არის განაწილებული, ამიტომ მათი ჯგუფის დრო ვერ გაითვალისწინება:', { n: r.noGroup.length })} ${some(r.noGroup)}</span></div>`
            : ''
          : `<p class="hint">${_t('სამქადაგებლო ჯგუფები ჯერ არ არის შეყვანილი, ამიტომ მათი შეხვედრის დრო არ გაითვალისწინება.')}</p>`
      }
      ${(r.twice || []).length ? `<div class="notification notification--warning stand-gap"><span>${_t('სიაში ორჯერ წერია, ამიტომ ცხრილში შეიძლება ორჯერ მოხვდეს:')} ${(r.twice || []).map((x) => `<b>${esc(x.name)}</b>${x.groups.length > 1 ? ` (${esc(x.groups.join(', '))})` : ''}`).join('; ')}</span></div>` : ''}
      ${r.mixed !== -1 && r.noGender.length ? `<div class="notification notification--warning stand-gap"><span>${_t('{n} მაუწყებელს ძმა / და მითითებული არ აქვს, ამიტომ ნებისმიერთან შეიძლება მოხვდეს:', { n: r.noGender.length })} ${some(r.noGender)}</span></div>` : ''}
      <p class="hint">${r.solo ? _t('ჯგუფები, პიონერები და ძმა / და კრების მთავარ პროგრამაში ივსება („მაუწყებლები“); აქ თავისით ახლდება.') : _t('ჯგუფები, პიონერები და ძმა / და გვერდზე „მაუწყებლები“ ივსება.')}</p>
    </div>`;
  },

  /** მფლობელი: ვის აქვს წვდომა მხოლოდ სტენდის ცხრილზე. a = { ready, link, people: [{ id, email }] | null, error } */
  access: (a) => `<div class="panel no-print" id="standAccess">
      ${panelHead(_t('სტენდის პასუხისმგებელი'), 'lock')}
      <p class="hint">${_t('მოწვეული ხედავს და ავსებს მხოლოდ სტენდის ცხრილს. უბნები, ბარათები და გაცემის ისტორია მას არ უჩანს; მაუწყებლების სიიდან — სახელი, ტელეფონი, ჯგუფი და ნიშნები „პიონერი“ და „ძმა / და“.')}</p>
      ${
        a.ready
          ? `${
              a.people === null
                ? `<p class="hint"><span class="spinner"></span>${_t('იტვირთება…')}</p>`
                : a.people.length
                  ? `<ul class="link-block">${a.people
                      .map(
                        (p) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(p.email)}</b></div>
                        <div class="link-block__side"><button class="btn sm danger" data-action="stand-revoke" data-id="${esc(p.id)}">${_t('წვდომის მოხსნა')}</button></div></li>`
                      )
                      .join('')}</ul>`
                  : `<p class="hint">${a.error ? esc(a.error) : _t('ჯერ არავინ არის მოწვეული.')}</p>`
            }
            <form id="standInviteForm" class="form stand-invite">
              <label>${_t('პასუხისმგებლის Gmail')}<input name="email" type="email" required placeholder="name@gmail.com" autocomplete="off"></label>
              <button type="submit" class="btn primary">${ico('mail')}${_t('მოწვევა')}</button>
            </form>
            <p class="hint">${_t('Google მას წერილს გაუგზავნის. ამის შემდეგ გაუგზავნეთ ეს ბმულიც — ის პროგრამას პირდაპირ ცხრილზე ხსნის:')}</p>
            <div class="stand-link"><input readonly id="standLink" value="${esc(a.link)}"><button class="btn" data-action="stand-copy-link">${ico('copy')}${_t('ბმულის კოპირება')}</button></div>`
          : `<p class="hint">${esc(a.why)}</p>${a.canCreate ? `<div class="btn-row"><button class="btn" data-action="stand-create">${ico('cloud')}${_t('ცხრილის შენახვა Drive-ზე')}</button></div>` : ''}`
      }
    </div>`,

  /** სტენდის რეჟიმი: ანგარიში, ენა, გასვლა. a = { email, langSelect } */
  account: (a) => `<div class="panel no-print">
      ${panelHead(_t('ანგარიში'), 'user')}
      <p>${a.email ? _t('შესული ხართ როგორც {email}', { email: `<b>${esc(a.email)}</b>` }) : _t('Google-ში შესული არ ხართ.')}</p>
      <div class="btn-row">
        ${a.langSelect}
        ${a.signedIn ? '' : `<button class="btn primary" data-action="stand-login">${ico('login')}${_t('შესვლა Google-ით')}</button>`}
        <button class="btn danger" data-action="stand-leave">${ico('logout')}${_t('ცხრილის მოხსნა ამ მოწყობილობიდან')}</button>
      </div>
    </div>`,

  /* ---------- ფორმები ---------- */
  /** f = { p (რედაქტირებისას) | null, days: [{ value, label }], lens: [{ value, label }], whos: [{ value, label }], max } */
  patternForm: (f) => {
    const p = f.p || { weekday: 6, from: '11:00', to: '17:00', len: 60, count: 2, who: 'all' };
    return `<form id="standPatternForm" class="form">
      <label>${_t('კვირის დღე')}<select name="weekday">${f.days.map((d) => `<option value="${d.value}"${d.value === p.weekday ? ' selected' : ''}>${esc(d.label)}</option>`).join('')}</select></label>
      <div class="row2">
        <label>${_t('სტენდი დგას — დან')}${timeInput('from', p.from, true)}</label>
        <label>${_t('მდე')}${timeInput('to', p.to, true)}</label>
      </div>
      <div class="row2">
        <label>${_t('ერთი ცვლის ხანგრძლივობა')}<select name="len">${f.lens.map((l) => `<option value="${l.value}"${l.value === f.len ? ' selected' : ''}>${esc(l.label)}</option>`).join('')}</select></label>
        <label>${_t('რამდენი ადამიანი ერთ ცვლაში')}<input name="count" type="number" min="1" max="${f.max}" value="${p.count}" required></label>
      </div>
      <label>${_t('ვინ მონაწილეობს')}<select name="who">${f.whos.map((w) => `<option value="${w.value}"${w.value === p.who ? ' selected' : ''}>${esc(w.label)}</option>`).join('')}</select></label>
      ${f.p ? `<p class="hint">${_t('ცვლილება ახალ ცვლებზე იმოქმედებს. უკვე შექმნილი ცვლები არ იცვლება — საჭიროებისას წაშალეთ თავისუფალი ცვლები და თავიდან შექმენით.')}</p>` : ''}
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${f.p ? _t('შენახვა') : _t('დამატება')}</button></div>
    </form>`;
  },

  /** f = { slot | null, date, whos, max } */
  slotForm: (f) => `<form id="standSlotForm" class="form">
      <label>${_t('თარიღი')}<input name="date" type="date" required value="${esc(f.date)}"></label>
      <div class="row2">
        <label>${_t('დაწყება')}${timeInput('from', '10:00', true)}</label>
        <label>${_t('დასრულება')}${timeInput('to', '11:00', true)}</label>
      </div>
      <div class="row2">
        <label>${_t('ვინ მონაწილეობს')}<select name="who">${f.whos.map((w) => `<option value="${w.value}">${esc(w.label)}</option>`).join('')}</select></label>
        <label>${_t('რამდენი ადამიანი')}<input name="count" type="number" min="1" max="${f.max}" value="2" required></label>
      </div>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,
};
