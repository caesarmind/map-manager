'use strict';
/* უბნების მენეჯერი — იერსახე: უბნების სია, ბარათები, დეტალები, შენიშვნები, ისტორია, ფორმა. წესები: views/common.js; model-ს app/territories.js ადგენს. */

/** გაუცემელი უბნის ხაზი: „ბოლოს დაბრუნდა: 18.05.2026 · სახელი“ ან „ჯერ არ გაცემულა“. */
/** ნიშანი „ბარათი დაკარგულია“ — ქაღალდის ბარათი აღარ გვაქვს. */
const cardLostText = (t) => _t('ბარათი დაკარგულია ({date}-დან)', { date: fmtDate(t.cardLostAt) });
/** ნიშანი „დასაბეჭდია“ — ბარათი არასდროს გვქონია ან ძველი აღარ ვარგა. */
const cardPrintText = (t) => _t('ბარათი დასაბეჭდია ({date}-დან)', { date: fmtDate(t.cardPrintAt) });
/** ორივე ნიშანი მოკლედ, სიისთვის; ერთდროულად ერთი დგას */
const cardMark = (t) => (t.cardLostAt ? _t('ბარათი დაკარგულია') : t.cardPrintAt ? _t('დასაბეჭდია') : '');

const lastReturnText = (t) =>
  t.lastReturnedAt
    ? `${_t('ბოლოს დაბრუნდა: {date}', { date: fmtDate(t.lastReturnedAt) })}${t.lastMemberName ? ' · ' + esc(t.lastMemberName) : ''}`
    : _t('ჯერ არ გაცემულა');

Views.territories = {
  /**
   * გვერდის ჩარჩო; ჩანართებს, ფილტრებსა და სიას app/territories.js ავსებს.
   * m = { wide (კომპიუტერი: ცხრილი და გვერდითი პანელი), count, search, menu („⋯“-ის პუნქტები, Views.territories.menu) }
   */
  page: (m) => {
    const search = `<label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="terrSearch" placeholder="${_t('ნომერი, დასახელება ან სახელი')}" value="${esc(m.search)}" autocomplete="off"></label>`;
    const actions = m.wide
      ? `${Views.territories.dropMenu(m.menu)}<button class="btn primary" data-action="terr-add">${ico('plus')}${_t('უბნის დამატება')}</button>`
      : `<button class="btn" data-action="terr-menu" title="${_t('მოქმედებები')}">${ico('more', '', _t('მოქმედებები'))}</button>`;
    return `<div class="${m.wide ? 'tw' : 'sp tp'}">
    ${pageHead(_t('უბნები'), _t('{n} უბანი', { n: m.count }), actions)}
    <div class="${m.wide ? 'sd-tabs' : 'sp-tabs'}" role="tablist" id="terrTabs"></div>
    <div class="${m.wide ? 'tw-bar' : 'tp-bar'}"${m.count ? '' : ' hidden'}><div class="toolbar">${search}</div><div id="terrChips"></div></div>
    <div id="terrLost"></div>
    <div id="terrOrder"></div>
    <div id="terrList"></div></div>`;
  },

  /** „ბარათი დაკარგულია“ და „დასაბეჭდია“ ფილტრების თავი: რამდენია და ერთად დაბეჭდვა. kind = 'lost' | 'print', n = რაოდენობა */
  markBar: (kind, n) => `<div class="notification notification--warning">${ico('alert')}<div class="notification__body">${
    kind === 'lost'
      ? _t('ამ უბნების ბარათი დაკარგულია: {n}. ჯერ ჰკითხეთ, ვისაც ბოლოს ჰქონდა. თუ ვერ მოიძებნა, დაბეჭდეთ.', { n })
      : _t('ამ უბნების ბარათი დასაბეჭდია: {n}. დაბეჭდეთ ერთად, მერე ნიშანი მოხსენით.', { n })
  }</div><a class="btn sm" href="print.html?${kind}=1">${ico('print')}${_t('დაბეჭდვა')}</a></div>`,

  /**
   * დეტალების ფანჯრის შიგთავსი (რუკიდან, დაფიდან და სხვა გვერდებიდან გახსნილი).
   * m = { t (უბანი current-ით), canMark, canMap, statusLabel, send (Views.sendMenu-ის model ან null), notes (Views.territories.notes-ის model), history: [ჩანაწერი] }
   */
  detail: (m) => {
    const t = m.t;
    const c = t.current;
    return `
    <div class="detail">
      <div class="detail-media">${
        t.imageUrl
          ? `<button type="button" class="media-zoom" data-action="img-zoom" data-id="${t.id}" title="${_t('დაახლოება')}"><img src="${t.imageUrl}" alt="${_t('უბნის სურათი')}"><span class="zoom-badge">${ico('zoom-in')}${_t('დაახლოება')}</span></button>`
          : `<div class="no-image">${_t('სურათი არ არის ატვირთული')}</div>`
      }</div>
      <div class="detail-info">
        <span class="status-pill ${t.status}">${m.statusLabel}</span>
        ${t.description ? `<p>${esc(t.description)}</p>` : ''}
        ${t.notes ? `<p class="muted small line">${ico('note')}${esc(t.notes)}</p>` : ''}
        ${Views.territories.cardBox(t, m.canMark)}
        ${Views.territories.issueBox(t, m.canMark)}
        ${t.mapLink ? `<p class="small line">${ico('map')}<a href="${esc(t.mapLink)}" target="_blank" rel="noopener noreferrer">${_t('რუკის ბმული')}</a></p>` : ''}
        ${
          c
            ? `<div class="current-box ${t.status}">
                <div class="line">${ico('user')}<b><a href="#" data-action="member-show" data-id="${c.memberId}">${esc(c.memberName)}</a></b>${
                  c.memberPhone ? ` · <a href="tel:${esc(phoneMain(c.memberPhone))}">${esc(c.memberPhone)}</a>` : ''
                }</div>
                <div>${_t('გაცემის თარიღი: {date}', { date: fmtDate(c.assignedAt) })}</div>
                <div>${_t('დაბრუნების ვადა: {date}', { date: fmtDate(c.dueAt) })} · <b class="c-${t.status}">${daysLeftText(c.daysLeft)}</b></div>
                ${c.remindedAt ? `<div class="muted small">${_t('ბოლო შეხსენება: {date}', { date: fmtDate(c.remindedAt) })}</div>` : ''}
              </div>`
            : `<p class="muted">${
                t.lastReturnedAt ? `${_t('ბოლოს დაბრუნდა {date}', { date: fmtDate(t.lastReturnedAt) })} (${esc(t.lastMemberName)})` : _t('ჯერ არასდროს გაცემულა')
              }</p>`
        }
        <div class="btn-row">
          ${
            c
              ? `<button class="btn primary" data-action="return" data-id="${c.id}">${ico('return')}${_t('დაბრუნება')}</button>${Views.sendMenu(m.send, '')}`
              : `<button class="btn primary" data-action="assign" data-id="${t.id}">${ico('hand-out')}${_t('გაცემა')}</button>`
          }
          ${
            t.imageUrl || t.geometry || t.mapLink
              ? `<button class="btn" data-action="terr-share" data-id="${t.id}" title="${_t('უბნის რუკის გაზიარება — WhatsApp, Viber…')}">${ico('send')}${_t('რუკის გაზიარება')}</button>`
              : ''
          }
          ${
            t.geometry
              ? `${m.canMap ? `<button class="btn" data-action="terr-map" data-id="${t.id}">${ico('map')}${_t('რუკაზე')}</button>` : ''}
                 <button class="btn" data-action="terr-geom" data-id="${t.id}">${ico('pen-tool')}${_t('საზღვრის რედაქტირება')}</button>`
              : `<button class="btn" data-action="terr-geom" data-id="${t.id}">${ico('pen-tool')}${_t('საზღვრის დახაზვა')}</button>`
          }
          <a class="btn" href="card.html?t=${t.id}" title="${_t('უბნის ბარათის რედაქტორი — ჩარჩო, ნახაზები, QR, ამობეჭდვა')}">${ico('card')}${_t('ბარათი')}${t.hasCard ? ico('check') : ''}</a>
          ${
            m.canMark && !cardMark(t)
              ? `<button class="btn" data-action="terr-card-lost" data-id="${t.id}">${ico('alert')}${_t('ბარათი დაკარგულია')}</button>
                 <button class="btn" data-action="terr-card-print" data-id="${t.id}">${ico('print')}${_t('ბარათი დასაბეჭდია')}</button>`
              : ''
          }
          <button class="btn" data-action="terr-edit" data-id="${t.id}">${ico('edit')}${_t('რედაქტირება')}</button>
          <button class="btn danger" data-action="terr-delete" data-id="${t.id}">${ico('trash')}${_t('წაშლა')}</button>
        </div>
      </div>
    </div>
    <h3>${_t('შენიშვნები და ხარვეზები რუკაზე')}</h3>
    ${Views.territories.notes(m.notes, true, m.canMap)}
    <h3>${_t('გაცემის ისტორია')}</h3>
    ${Views.territories.history(m.history)}`;
  },

  /** უბნის გაცემის ისტორიის ცხრილი. history = [ჩანაწერი] (ახლიდან ძველისკენ) */
  history: (history) =>
    history.length
      ? `<div class="table-wrap"><table class="table"><thead><tr><th>${_t('წევრი')}</th><th>${_t('გაცემა')}</th><th>${_t('ვადა')}</th><th>${_t('დაბრუნება')}</th><th>${_t('შენიშვნა')}</th><th></th></tr></thead><tbody>${history
          .map(
            (a) => `<tr>
              <td>${esc(a.memberName)}</td><td>${fmtDate(a.assignedAt)}</td><td>${fmtDate(a.dueAt)}</td>
              <td>${a.returnedAt ? fmtDate(a.returnedAt) : `<span class="c-assigned">${_t('გაცემულია')}</span>`}</td>
              <td class="small">${esc(a.notes || '')}</td>
              <td class="nowrap"><button class="icon-btn" data-action="asg-edit" data-id="${a.id}" title="${_t('რედაქტირება')}">${ico('edit', '', _t('რედაქტირება'))}</button><button class="icon-btn" data-action="asg-delete" data-id="${a.id}" title="${_t('ჩანაწერის წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button></td></tr>`
          )
          .join('')}</tbody></table></div>`
      : `<p class="empty">${_t('ისტორია ცარიელია')}</p>`,

  /** უბანზე მიბმული შენიშვნები. items = [{ note, icon (სახეობის იკონი) }]; add — დამატების ღილაკებიც; canMap — რუკის გვერდი აქვს */
  notes: (items, add = true, canMap = true) => {
    const rows = items
      .map(({ note: n, icon }) => `<li class="note-row${n.resolvedAt ? ' done' : ''}">
        <span class="note-pin ${n.type}${n.resolvedAt ? ' done' : ''}">${ico(n.resolvedAt ? 'check' : icon)}</span>
        <span class="note-row-text">${esc(n.text)}<span class="muted small"> · ${fmtDate(
          String(n.createdAt).slice(0, 10)
        )}</span></span>
        <span class="nowrap">
          ${canMap ? `<button class="icon-btn" data-action="note-show" data-id="${n.id}" title="${_t('რუკაზე ჩვენება')}">${ico('map', '', _t('რუკაზე ჩვენება'))}</button>` : ''}
          <button class="icon-btn" data-action="note-edit" data-id="${n.id}" title="${_t('რედაქტირება')}">${ico('edit', '', _t('რედაქტირება'))}</button>
          <button class="icon-btn" data-action="note-delete" data-id="${n.id}" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button>
        </span>
      </li>`)
      .join('');
    return `${items.length ? `<ul class="note-list">${rows}</ul>` : `<p class="empty">${_t('ხარვეზები და შენიშვნები არ არის')}</p>`}${
      add
        ? `
    <div class="btn-row">
      <button class="btn sm" data-action="note-add" data-id="issue">${ico('alert')}${_t('საზღვრის ხარვეზის მონიშვნა')}</button>
      <button class="btn sm" data-action="note-add" data-id="info">${ico('info')}${_t('შენიშვნის დამატება')}</button>
    </div>`
        : ''
    }`;
  },

  /* ---------- ორი სია (ტელეფონზე სტრიქონები, კომპიუტერზე ცხრილი), უბნის ფანჯარა, მენიუ, შეხსენება ---------- */
  /** m = { side: 'free' | 'given' | '' (ძებნისას), free, given (რაოდენობები) } */
  tabs: (m) =>
    [['free', _t('გასაცემი')], ['given', _t('გაცემული')]]
      .map(([k, l]) => `<button role="tab" aria-selected="${m.side === k}" data-action="terr-tab" data-id="${k}">${l} <span>${m[k]}</span></button>`)
      .join(''),

  /** ფილტრები, ან ძებნისას — რამდენი მოიძებნა. m = { found (რიცხვი ან null), active, chips: [{ id, n }] }; ცარიელი ფილტრი არ ჩანს */
  chips: (m) => {
    if (m.found !== null) return `<p class="hint">${_t('ნაპოვნია {n}, ორივე სიიდან', { n: m.found })}</p>`;
    const label = { all: _t('ყველა'), overdue: _t('ვადაგადაცილებული'), dueSoon: _t('ვადა ახლოვდება'), issue: _t('ხარვეზი აქვს'), lost: _t('ბარათი დაკარგულია'), print: _t('დასაბეჭდია') };
    return m.chips.length > 1
      ? `<div class="sp-chips">${m.chips.map((c) => `<button class="sp-chip" data-action="terr-filter" data-id="${c.id}" aria-pressed="${m.active === c.id}">${label[c.id]} <span>${c.n}</span></button>`).join('')}</div>`
      : '';
  },

  /** ტელეფონზე სიის რიგი (კომპიუტერზე სვეტის სათაურია). m = { side: 'free' | 'given', byNum } */
  order: (m) => {
    const btn = (id, on, label) => `<button data-action="terr-order" data-id="${id}" aria-pressed="${on}">${label}</button>`;
    return `<div class="tp-order" role="group" aria-label="${_t('რიგი')}"><span aria-hidden="true">${_t('რიგი')}:</span>${btn('own', !m.byNum, m.side === 'given' ? _t('ვადით') : _t('დაბრუნების დროით'))}${btn('num', m.byNum, _t('ნომრით'))}</div>`;
  },

  /** m = { items, total, table (კომპიუტერზე: Views.territories.table-ის model) } */
  list: (m) =>
    m.items.length
      ? m.table
        ? Views.territories.table({ ...m.table, items: m.items })
        : `<ul class="tp-list">${m.items.map(Views.territories.row).join('')}</ul>`
      : m.total
        ? `<p class="empty">${_t('უბნები ვერ მოიძებნა')}</p>`
        : `<div class="empty"><p>${_t('უბნები ჯერ არ არის.')}</p><button class="btn primary" data-action="terr-add">${ico('plus')}${_t('უბნის დამატება')}</button></div>`,

  /** ნიშანი „ხარვეზი აქვს“; რა ხარვეზია — მაუსის მიტანისას და უბნის ფანჯარაში */
  issueTag: (t) => (t.issue ? `<span class="tp-tag" title="${esc(t.issue.text)}">${_t('ხარვეზი აქვს')}</span>` : ''),

  /** გაცემა ან დაბრუნება სიიდან */
  mainBtn: (t) =>
    t.current
      ? `<button class="btn sm" data-action="return" data-id="${t.current.id}">${_t('დაბრუნება')}</button>`
      : `<button class="btn sm" data-action="assign" data-id="${t.id}">${_t('გაცემა')}</button>`,

  /**
   * ცხრილი. m = { items, kind: 'free' | 'given' | 'found' (ძებნა — ორივე სიიდან), sort: { k, d } }
   * სტრიქონზე დაჭერა უბანს პანელში ხსნის. tw-x სვეტი ღია პანელისას იმალება.
   */
  table: (m) => {
    const th = (k, name, cls = '') => {
      const on = m.sort.k === k;
      return `<th${cls ? ` class="${cls}"` : ''}${on ? ` aria-sort="${m.sort.d > 0 ? 'ascending' : 'descending'}"` : ''}><button data-action="terr-sort" data-id="${k}">${name}${on ? (m.sort.d > 0 ? ' ↑' : ' ↓') : ''}</button></th>`;
    };
    const left = (t) => `<span class="c-${t.status}">${t.current.daysLeft < 0 ? _t('{n} დღე გადაცდა', { n: -t.current.daysLeft }) : daysLeftText(t.current.daysLeft)}</span>`;
    const back = (t) => (t.lastReturnedAt ? fmtDate(t.lastReturnedAt) : _t('ჯერ არ გაცემულა'));
    const heads = {
      free: th('back', _t('ბოლოს დაბრუნდა')) + th('who', _t('ვის ჰქონდა'), 'tw-x'),
      given: th('who', _t('ვის აქვს')) + th('from', _t('გაიცა'), 'tw-x') + th('due', _t('ვადა')),
      found: `${th('who', _t('ვის აქვს'))}<th>${_t('მდგომარეობა')}</th>`,
    };
    const cells = {
      free: (t) => `<td class="tw-date">${back(t)}</td><td class="tw-x">${esc(t.lastMemberName || '')}</td>`,
      given: (t) => `<td>${esc(t.current.memberName)}</td><td class="tw-date tw-x">${fmtDate(t.current.assignedAt)}</td><td class="tw-date">${fmtDate(t.current.dueAt)}<small>${left(t)}</small></td>`,
      found: (t) => (t.current ? `<td>${esc(t.current.memberName)}</td><td>${left(t)}</td>` : `<td></td><td>${t.lastReturnedAt ? _t('ბოლოს დაბრუნდა {date}', { date: back(t) }) : back(t)}</td>`),
    };
    return `<table class="tw-table"><thead><tr>${th('num', _t('უბანი'))}${heads[m.kind]}<th></th></tr></thead><tbody>${m.items
      .map(
        (t) => `<tr data-action="terr-show" data-id="${t.id}"><td><button class="tw-terr tp-${t.status}" data-action="terr-show" data-id="${t.id}"><b>${esc(t.number)}</b><span>${t.name ? `${esc(t.name)} ` : ''}${Views.territories.issueTag(t)}${cardMark(t) ? `<small class="${t.cardLostAt ? 'card-lost' : 'card-print'}">${cardMark(t)}</small>` : ''}</span></button></td>${cells[m.kind](t)}<td>${Views.territories.mainBtn(t)}</td></tr>`
      )
      .join('')}</tbody></table>`;
  },

  /** სტრიქონი ტელეფონზე: დაჭერა უბანს ხსნის, ღილაკი გასცემს ან აბრუნებს */
  row: (t) => {
    const c = t.current;
    const small = (x, cls = '') => (x ? `<small${cls ? ` class="${cls}"` : ''}>${x}</small>` : '');
    const back = t.lastReturnedAt ? _t('ბოლოს დაბრუნდა {date}', { date: fmtDate(t.lastReturnedAt) }) : _t('ჯერ არ გაცემულა');
    const text = c
      ? `${esc(c.memberName)}${small(c.daysLeft < 0 ? _t('{n} დღე გადაცდა', { n: -c.daysLeft }) : daysLeftText(c.daysLeft), `c-${t.status}`)}${small(esc(t.name || ''))}`
      : `${esc(t.name || '')}${small(back)}`;
    return `<li class="tp-row tp-${t.status}"><button class="tp-open" data-action="terr-show" data-id="${t.id}"><b class="tp-num">${esc(t.number)}</b><span class="tp-text">${text}${
      small(cardMark(t), 'c-dueSoon')
    }${Views.territories.issueTag(t)}</span></button>${Views.territories.mainBtn(t)}</li>`;
  },

  /** ვის აქვს უბანი. link — სახელი მაუწყებლის ბარათს ხსნის */
  who: (t, link = false) => {
    const c = t.current;
    const name = c && esc(c.memberName);
    return `<div class="tp-who tp-${t.status}"><div>${
      c
        ? `<b>${link ? `<a href="#" data-action="member-show" data-id="${c.memberId}">${name}</a>` : name}</b>
          <small><span class="c-${t.status}">${daysLeftText(c.daysLeft)}</span> · <span class="nowrap">${_t('ვადა: {date}', { date: fmtDate(c.dueAt) })}</span></small>
          <small>${_t('გაცემის თარიღი: {date}', { date: fmtDate(c.assignedAt) })}</small>${c.remindedAt ? `<small>${_t('ბოლო შეხსენება: {date}', { date: fmtDate(c.remindedAt) })}</small>` : ''}`
        : `<b>${_t('გასაცემია')}</b><small>${lastReturnText(t)}</small>`
    }${cardMark(t) && !link ? `<small class="c-dueSoon">${t.cardLostAt ? cardLostText(t) : cardPrintText(t)}</small>` : ''}${t.issue && !link ? `<small class="c-dueSoon">${_t('ხარვეზი: {text}', { text: esc(t.issue.text) })}</small>` : ''}</div>${
      c && c.memberPhone ? `<a class="icon-btn" href="tel:${esc(phoneMain(c.memberPhone))}" title="${esc(c.memberPhone)}">${ico('phone', '', _t('დარეკვა'))}</a>` : ''
    }</div>`;
  },

  /** ქაღალდის ბარათის ნიშანი და რა უნდა გაკეთდეს: დაკარგული იძებნება ან იბეჭდება, დასაბეჭდი იბეჭდება. can — ნიშნის შეცვლა შეუძლია */
  cardBox: (t, can) => {
    if (!cardMark(t)) return '';
    const btn = (action, icon, label) => `<button class="btn sm" data-action="${action}" data-id="${t.id}">${ico(icon)}${label}</button>`;
    const lost = !!t.cardLostAt;
    return `<div class="tp-issue tp-card"><b class="line">${ico(lost ? 'alert' : 'print')}${lost ? cardLostText(t) : cardPrintText(t)}</b>${
      lost && !t.current && t.lastMemberName ? `<p>${_t('ბოლოს ჰქონდა: {name}', { name: esc(t.lastMemberName) })}</p>` : ''
    }${
      can
        ? `<div class="btn-row">${
            lost
              ? btn('terr-card-lost', 'check', _t('მოიძებნა')) + btn('terr-card-print', 'print', _t('ვერ მოიძებნა, დასაბეჭდია'))
              : btn('terr-card-print', 'check', _t('დაიბეჭდა'))
          }</div>`
        : ''
    }</div>`;
  },

  /** ჩაწერილი ხარვეზი, ან ღილაკი მის ჩასაწერად. can — ნიშნის დასმა შეუძლია */
  issueBox: (t, can) =>
    t.issue
      ? `<div class="tp-issue"><b class="line">${ico('alert')}${_t('ხარვეზი აქვს')}</b><p>${esc(t.issue.text)}</p><small>${_t('ჩაიწერა {date}', { date: fmtDate(t.issue.at) })}</small>${
          can
            ? `<div class="btn-row"><button class="btn sm" data-action="terr-issue" data-id="${t.id}">${ico('edit')}${_t('შესწორება')}</button><button class="btn sm" data-action="terr-issue-done" data-id="${t.id}">${ico('check')}${_t('მოგვარდა')}</button></div>`
            : ''
        }</div>`
      : can
        ? `<button class="btn sm tp-issue-add" data-action="terr-issue" data-id="${t.id}">${ico('alert')}${_t('ხარვეზის ჩაწერა')}</button>`
        : '',

  /** ხარვეზის ჩაწერა ან შესწორება. t = უბანი */
  issueForm: (t) => `<form id="terrIssueForm" class="form sp-sheet tp-sheet">
      <label>${_t('რა ხარვეზია')}<textarea name="text" rows="4" maxlength="500" required placeholder="${_t('მაგ. ბარათზე მე-3 კორპუსი აკლია')}">${esc(t.issue ? t.issue.text : '')}</textarea></label>
      <p class="hint">${_t('უბანს მიეწერება ნიშანი „ხარვეზი აქვს“. გაცემასა და დაბრუნებას ხელს არ უშლის.')}</p>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,

  /** ხარვეზი მოგვარდა: ბარათიც ხომ არ არის ხელახლა დასაბეჭდი. t = უბანი */
  issueDoneForm: (t) => `<form id="terrIssueDone" class="form sp-sheet tp-sheet">
      <p>${_t('ხარვეზი: {text}', { text: esc(t.issue ? t.issue.text : '') })}</p>
      <label class="check"><input type="checkbox" name="print" checked> ${_t('ბარათი ხელახლა დასაბეჭდია')}</label>
      <p class="hint">${_t('მონიშვნა მოხსენით, თუ ბარათი სწორია და მხოლოდ აპის რუკა გასწორდა.')}</p>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('მოგვარდა')}</button></div>
    </form>`,

  /** უბნის ფანჯარა: ტელეფონზე ქვემოდან, კომპიუტერზე გვერდით პანელში. m = { t, notes, history (ახლიდან ძველისკენ), canAssign, canHistory, canMark, canMap } */
  panel: (m) => {
    const t = m.t;
    const past = m.history.filter((a) => a.returnedAt);
    const row = (a) => {
      const body = `<span class="sp-row__main">${esc(a.memberName)}<small>${fmtDate(a.assignedAt)} – ${fmtDate(a.returnedAt)}${a.notes ? ` · ${esc(a.notes)}` : ''}</small></span>`;
      return m.canHistory ? `<button class="sp-row" data-action="asg-edit" data-id="${a.id}">${body}${ico('chevron-right')}</button>` : `<div class="sp-row">${body}</div>`;
    };
    return `<div class="sp-sheet tp-sheet tp-view">
      ${t.imageUrl ? `<button type="button" class="tp-thumb" data-action="img-zoom" data-id="${t.id}" title="${_t('დაახლოება')}"><img src="${t.imageUrl}" alt="${_t('უბნის სურათი')}"></button>` : ''}
      ${Views.territories.who(t, true)}
      ${Views.territories.cardBox(t, m.canMark)}
      ${Views.territories.issueBox(t, m.canMark)}
      ${t.geometry ? '' : `<p class="muted small line">${ico('alert')}${_t('რუკაზე საზღვარი არ არის')}</p>`}
      ${t.description ? `<p>${esc(t.description)}</p>` : ''}
      ${t.notes ? `<p class="muted small line">${ico('note')}${esc(t.notes)}</p>` : ''}
      ${t.mapLink ? `<p class="small line">${ico('map')}<a href="${esc(t.mapLink)}" target="_blank" rel="noopener noreferrer">${_t('რუკის ბმული')}</a></p>` : ''}
      ${m.notes.length ? `<h3>${_t('შენიშვნები და ხარვეზები რუკაზე')}</h3>${Views.territories.notes(m.notes, false, m.canMap)}` : ''}
      <h3>${_t('ვის ჰქონდა')}</h3>
      ${past.slice(0, 3).map(row).join('') || `<p class="hint">${_t('ჯერ არავის.')}</p>`}
      ${past.length > 3 ? `<details class="sp-more"><summary>${_t('კიდევ {n} ჩანაწერი', { n: past.length - 3 })}</summary>${past.slice(3).map(row).join('')}</details>` : ''}
      ${
        t.current
          ? `<div class="form-actions"><button class="btn" data-action="terr-remind" data-id="${t.id}">${ico('message')}${_t('შეხსენება')}</button>${m.canAssign ? `<button class="btn primary" data-action="return" data-id="${t.current.id}">${ico('return')}${_t('დაბრუნება')}</button>` : ''}</div>`
          : m.canAssign
            ? `<div class="form-actions"><button class="btn primary" data-action="assign" data-id="${t.id}">${ico('hand-out')}${_t('გაცემა')}</button></div>`
            : ''
      }</div>`;
  },

  /** იგივე „⋯“ კომპიუტერზე, ჩამოშლილად */
  dropMenu: (items, cls = 'btn') =>
    `<details class="send-menu sd-menu"><summary class="${cls}" title="${_t('მოქმედებები')}">${ico('more', '', _t('მოქმედებები'))}</summary><div class="send-menu__list" role="menu">${items
      .map((x) => `<a role="menuitem" href="${esc(x.href || '#')}"${x.danger ? ' class="sp-danger"' : ''}${x.action ? ` data-action="${x.action}" data-id="${esc(x.id || '')}"` : ''}>${ico(x.icon)}${x.label}</a>`)
      .join('')}</div></details>`,

  /** „⋯“ მენიუ. items = [{ action, id, href, icon, label, danger }] */
  menu: (items) =>
    `<div class="sp-sheet tp-sheet">${items
      .map((x) => {
        const inner = `${ico(x.icon)}<span class="sp-row__main">${x.label}</span>`;
        return x.href ? `<a class="sp-row" href="${esc(x.href)}">${inner}</a>` : `<button class="sp-row${x.danger ? ' sp-danger' : ''}" data-action="${x.action}" data-id="${esc(x.id || '')}">${inner}</button>`;
      })
      .join('')}</div>`,

  /** შეხსენების ფანჯარა. m = { t (უბანი current-ით), s (Views.sendMenu-ის model) } */
  remind: (m) => {
    const s = m.s;
    const text = encodeURIComponent(s.text);
    const row = (attrs, icon, label) => `<a class="sp-row" ${attrs}>${ico(icon)}<span class="sp-row__main">${label}</span></a>`;
    const btn = (action, id, icon, label) => `<button class="sp-row" data-action="${action}" data-id="${id}">${ico(icon)}<span class="sp-row__main">${label}</span></button>`;
    return `<div class="sp-sheet tp-sheet">${Views.territories.who(m.t)}
      ${
        s.memberPhone
          ? `${row(`href="https://wa.me/${s.intl}?text=${text}" target="_blank" rel="noopener"`, 'message', 'WhatsApp')}
      ${btn('send-viber', m.t.id, 'message', 'Viber')}
      ${row(`href="sms:${esc(phoneMain(s.memberPhone))}${s.ios ? '&' : '?'}body=${text}"`, 'message', 'SMS')}`
          : `<p class="hint">${_t('ტელეფონის ნომერი მიწერილი არ არის.')}</p>`
      }
      ${btn('copy-text', m.t.id, 'copy', _t('ტექსტის კოპირება'))}
      ${btn('reminded', m.t.current.id, 'check', _t('უკვე შევახსენე, მოინიშნოს'))}</div>`;
  },

  /** უბნის დამატების / რედაქტირების ფორმა. t = უბანი ან null (ახალი) */
  form: (t) => `<form id="terrForm" class="form">
      <div class="row2">
        <label>${_t('ნომერი')} *<input name="number" required value="${esc(t ? t.number : '')}" placeholder="${_t('მაგ. 12')}"></label>
        <label>${_t('დასახელება')}<input name="name" value="${esc(t ? t.name : '')}" placeholder="${_t('მაგ. ვაკე, ჭავჭავაძის გამზ.')}"></label>
      </div>
      <label>${_t('აღწერა')}<textarea name="description" rows="3" placeholder="${_t('ქუჩები, საზღვრები, კორპუსები…')}">${esc(t ? t.description : '')}</textarea></label>
      <label>${_t('შენიშვნა')}<textarea name="notes" rows="2">${esc(t ? t.notes : '')}</textarea></label>
      <label>${_t('რუკის ბმული')}<input type="url" name="mapLink" inputmode="url" value="${esc(t && t.mapLink ? t.mapLink : '')}" placeholder="https://maps.google.com/?q=…"><span class="small muted">${_t('ძველი ბარათის QR-ის ბმული. ცარიელი თუა, „QR-ების წაკითხვა“ შეავსებს')}</span></label>
      <label>${_t('უბნის სურათი (რუკის ფოტო / სკანი)')}<input type="file" name="image" accept="image/*"></label>
      <label>${_t('ქაღალდის ბარათი')}<select name="cardMark">${[['', _t('გვაქვს')], ['print', _t('დასაბეჭდია')], ['lost', _t('დაკარგულია')]]
        .map(([v, l]) => `<option value="${v}"${v === (!t || t.cardPrintAt ? 'print' : t.cardLostAt ? 'lost' : '') ? ' selected' : ''}>${l}</option>`)
        .join('')}</select></label>
      <div class="img-preview" id="imgPreview">${
        t && t.imageUrl
          ? `<img src="${t.imageUrl}" alt=""><label class="check"><input type="checkbox" name="removeImage" value="1"> ${_t('სურათის წაშლა')}</label>`
          : ''
      }</div>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,

  /** „QR-ების წაკითხვა“. m = { todo: ბმულის გარეშე უბნების რაოდენობა, total } */
  qrScan: (m) => `<div class="form qr-scan">
      <p>${_t('ყველა უბნის სურათს გადავხედავთ: თუ ზედ ბარათის QR-ია, მისი ბმული უბანზე შეინახება და რუკის გაზიარებას მიჰყვება. სურათზე QR თუ ვერ მოიძებნა, ბმული აქ შედგენილი ბარათის QR-ის წერტილიდან შედგება.')}</p>
      <p class="muted small" id="qrTodo">${m.todo ? _t('ბმული ჯერ არ აქვს: {n} უბანს {total}-დან. უკვე შევსებულ ბმულებს არ შევცვლით.', { n: m.todo, total: m.total }) : _t('ყველა უბანს ბმული უკვე აქვს.')}</p>
      <p class="muted small" id="qrProgress" aria-live="polite"></p>
      <div id="qrResult"></div>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('დახურვა')}</button>${
        m.todo ? `<button type="button" class="btn primary" id="qrStart">${ico('search')}${_t('დაწყება')}</button>` : ''
      }</div>
    </div>`,

  /** წაკითხვის შედეგი. m = { fromCard, fromQr: რაოდენობები; notFound, notLink, outside, notLocal, failed: უბნების სახელები; noImage; dirty } */
  qrScanResult: (m) => {
    const row = (names, text, cls = '') =>
      names.length ? `<li class="${cls}">${text}: <b>${names.map(esc).join(', ')}</b></li>` : '';
    const saved = m.fromCard + m.fromQr;
    return `<ul class="qr-result">
      <li class="c-available">${ico('check-circle')}${_t('ბმული შეინახა: {n} (ბარათიდან {card}, QR-იდან {qr})', { n: saved, card: m.fromCard, qr: m.fromQr })}</li>
      ${row(m.notFound, _t('QR ვერ წაიკითხა — ჩაწერეთ ხელით (რედაქტირება → „რუკის ბმული“)'), 'c-dueSoon')}
      ${row(m.outside, _t('QR-ის წერტილი უბნის საზღვრის გარეთაა — არ შეინახა, შეამოწმეთ სურათი'), 'c-overdue')}
      ${row(m.notLink, _t('QR-ში ბმული არ არის'))}
      ${row(m.notLocal, _t('სურათი ამ მოწყობილობაზე ჯერ არ არის — განაახლეთ და ისევ სცადეთ'))}
      ${row(m.failed, _t('შეცდომა'), 'c-overdue')}
      ${m.noImage ? `<li class="muted">${_t('სურათის გარეშე: {n}', { n: m.noImage })}</li>` : ''}
    </ul>${saved && m.dirty ? `<p class="small">${_t('ცვლილებები გამოაქვეყნეთ, რომ სხვებმაც ნახონ.')}</p>` : ''}`;
  },

  /** ახლად არჩეული სურათის გადახედვა ფორმაში. url = blob: ბმული */
  imgPreview: (url) => `<img src="${url}" alt="">`,
};
