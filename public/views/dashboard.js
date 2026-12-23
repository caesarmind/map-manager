'use strict';
/* უბნების მენეჯერი — იერსახე: დაფა. წესები: views/common.js; model-ს app/dashboard.js ადგენს. */

const stat = (label, value, cls, tab) =>
  `<div class="stat ${cls}" data-action="goto-terr" data-id="${tab}"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;

/** მთავარი გვერდის სექციის სათაური (home-heading): 16px/700 იკონით. */
const homeHead = (title, icon) => `<h2 class="home-heading">${ico(icon)}${title}</h2>`;
/** ქვესათაური მთვლელით — სტატუსი სიტყვით და badge-ით, არა ფერადი სათაურით. */
const homeSub = (title, count, status, note) =>
  `<h3 class="home-subheading">${title} <span class="status-pill ${status}">${count}</span>${note ? `<span class="muted"> — ${note}</span>` : ''}</h3>`;

/** ცარიელი კრება — „ყველაფერი რიგზეა“-ს ნაცვლად: საიდან დავიწყოთ. start = { territories, members, settings } (რა შეუძლია) */
function dashboardStart(start) {
  return `<section class="home-section start-hint">
      ${homeHead(_t('დაიწყეთ კრების შევსებით'), 'sparkles')}
      <ul class="link-block">
        ${start.territories ? `<li class="link-block__item"><div class="link-block__main"><b>${_t('უბნები')}</b><div class="link-block__meta">${_t('ნომერი, დასახელება, საზღვარი რუკაზე, სურათი')}</div></div>
          <div class="link-block__side"><button class="btn primary sm" data-action="terr-add">${ico('plus')}${_t('უბნის დამატება')}</button><a class="btn sm" href="card.html?new=1">${ico('card')}${_t('ბარათის შედგენა')}</a></div></li>` : ''}
        ${start.members ? `<li class="link-block__item"><div class="link-block__main"><b>${_t('წევრები')}</b><div class="link-block__meta">${_t('ვისაც უბნებს გასცემთ; სია შეგიძლიათ Excel-იდან ჩასვათ')}</div></div>
          <div class="link-block__side"><button class="btn sm" data-action="member-import">${ico('list')}${_t('სიის ჩასმა')}</button><button class="btn sm" data-action="member-add">${ico('plus')}${_t('წევრის დამატება')}</button></div></li>` : ''}
        ${start.settings ? `<li class="link-block__item"><div class="link-block__main"><b>${_t('ძველი ვერსიიდან')}</b><div class="link-block__meta">${_t('სერვერული ვერსიის <code>data</code> საქაღალდე ან JSON ასლი')}</div></div>
          <div class="link-block__side"><button class="btn sm" data-action="goto-view" data-id="settings">${ico('upload')}${_t('გადმოტანა')}</button></div></li>` : ''}
      </ul>
    </section>`;
}

/**
 * m = { congName, total, activeMembers, counts: { available, assigned, dueSoon, overdue },
 *       start: null | { territories, members, settings },
 *       hello, a2hs, noRole, search: null | { chips: [სახელი], key },
 *       solo, duties: [რა აბარია], stats, todo: null | { items, calm, busy } (იხ. dashTodo),
 *       mine: null | { cards: [ბლოკი], calm } (იხ. dashMine), schedules,
 *       recent: [{ kind: 'assign'|'return', date, territory, memberName }], coverage: { done, total, pct, stale, avgDays } }
 * რიგი: მოსაგვარებელი, ჩემი საქმე, ცხრილები, მერე უბნების სურათი. ფართო ეკრანზე ცხრილები და უბნები მარჯვენა სვეტშია.
 * შეხსენებები ზედა ზოლის ზარშია (Views.remindersPanel), დიდხანს გაუცემელი უბნები — „უბნები → გასაცემი“.
 */
Views.dashboard = (m) => `
    <div class="dash-head">${pageHead(
      m.hello ? esc(_t('სალამი, {name}!', { name: m.hello })) : _t('დაფა'),
      [m.congName ? `<span class="dash-cong">${esc(m.congName)}</span>` : '', (m.duties || []).length ? `<span class="dash-duties">${esc(m.duties.join(' · '))}</span>` : '', m.solo ? '' : `<span>${m.total ? _t('{n} უბანი', { n: m.total }) + ' · ' : ''}${_t('{n} მაუწყებელი', { n: m.activeMembers })}</span>`].filter(Boolean).join('<span class="dash-dot"> · </span>'),
      m.terr
        ? `<button class="btn" data-action="quick-assign">${ico('hand-out')}${_t('გაცემა')}</button>
       <button class="btn primary" data-action="quick-return">${ico('return')}${_t('დაბრუნება')}</button>`
        : ''
    )}
    ${m.focus ? `<div class="focus-bar">${Views.focusSwitch(m.focus)}</div>` : ''}</div>
    ${m.search ? Views.searchBox(m.search) : ''}
    ${
      m.a2hs
        ? `<div class="notification notification--info a2hs">${ico('info')}<div class="notification__body"><b>${_t('დაამატეთ პროგრამა iPhone-ის მთავარ ეკრანზე')}</b><br>${_t('დააჭირეთ გაზიარების ღილაკს (კვადრატი ისრით ზემოთ) → „Add to Home Screen“ („მთავარ ეკრანზე დამატება“) → „Add“. პროგრამა აპლიკაციასავით გაიხსნება და iPhone მის მონაცემებს აღარ წაშლის.')}</div>
          <button class="btn sm" data-action="a2hs-dismiss">${_t('გასაგებია')}</button></div>`
        : ''
    }
    ${
      m.noRole
        ? `<div class="notification notification--warning">${ico('alert')}<div class="notification__body">${_t('კრების მფლობელს თქვენთვის როლი ჯერ არ მოუნიჭებია, ამიტომ ცვლილებებს ვერ შეიტანთ. სთხოვეთ, წევრების სიაში როლი მოგანიჭოთ ({email}).', { email: esc(m.noRole.email) })}</div></div>`
        : ''
    }
    ${m.start ? dashboardStart(m.start) : ''}
    ${dashBody(m)}`;

function dashBody(m) {
  const main = (m.todo ? dashTodo(m.todo) : '') + (m.mine ? dashMine(m.mine, m.counts) : '');
  const side = (m.schedules && m.schedules.length ? Views.schedules.dashboard(m.schedules) : '') + (m.terr && !m.start ? dashboardTerr(m) : '');
  return `<div class="dash${main && side ? ' dash--two' : ''}">${main ? `<div class="dash__main">${main}</div>` : ''}${side ? `<div class="dash__side">${side}</div>` : ''}</div>`;
}

/**
 * „მოსაგვარებელი“: მთელი სტრიქონი ბმულია იქ, სადაც საქმე გვარდება.
 * m = { items: [{ tone: 'late'|'warn', title, lead, rows: [{ title, meta }], more, action, id }],
 *       calm: [{ title, lead, view, tone }], busy } — calm: რაც რიგზეა ან ჯერ არ დაწყებულა, ერთ გასაშლელ სტრიქონად
 */
function dashTodo(m) {
  const n = m.items.length;
  const item = (t) => `<li><a class="todo__row todo__row--${t.tone}" href="#" data-action="${t.action}" data-id="${esc(t.id || '')}">
      <span class="todo__main"><b>${esc(t.title)}</b><span class="todo__lead">${esc(t.lead)}</span>${
        t.rows.length
          ? `<span class="todo__sub">${t.rows.map((r) => `<span>${esc(r.title)} ${r.meta ? `<i>${esc(r.meta)}</i>` : ''}</span>`).join('')}${t.more ? `<span>${_t('და კიდევ {n}', { n: t.more })}</span>` : ''}</span>`
          : ''
      }</span>${ico('chevron-right')}</a></li>`;
  const fine = m.calm.every((b) => b.tone === 'ok');
  const allFine = !n && !m.busy && fine && m.calm.length > 0; // ერთი სტრიქონი საკმარისია
  return `<section class="home-section todo">
    <h2 class="home-heading">${ico('list')}${_t('მოსაგვარებელი')}${n ? ` <span class="todo__n">${n}</span>` : ''}</h2>
    ${n ? `<ul class="todo__list">${m.items.map(item).join('')}</ul>` : allFine ? '' : `<p class="todo__none">${m.busy ? _t('იტვირთება…') : `${ico('check-circle')}${_t('მოსაგვარებელი არაფერია')}`}</p>`}
    ${
      m.calm.length
        ? `<details class="focus-calm${fine ? '' : ' focus-calm--mixed'}"><summary>${ico(fine ? 'check-circle' : 'more')}<span>${allFine ? _t('ყველაფერი რიგზეა · {n} საქმე', { n: m.calm.length }) : fine ? _t('კიდევ {n} საქმე რიგზეა', { n: m.calm.length }) : _t('დანარჩენი {n} საქმე', { n: m.calm.length })}</span>${ico('chevron-down')}</summary>
      <ul class="todo__list">${m.calm.map(calmRow).join('')}</ul></details>`
        : ''
    }
  </section>`;
}

/** რაც რიგზეა: სტრიქონი გასაშლელ სიაში. */
const calmRow = (b) =>
  `<li><a class="todo__row" href="#" data-action="goto-view" data-id="${b.view}"><span class="todo__main"><b>${esc(b.title)}</b><span class="todo__lead">${esc(b.lead)}</span></span>${b.tone === 'ok' ? ico('check') : ico('chevron-right')}</a></li>`;

/** „ჩემი საქმე“. m = { cards: [ბლოკი (app/focus.js)], calm: [{ title, lead, view, tone }] }, counts — უბნების მთვლელები */
function dashMine(m, counts) {
  return `<section class="home-section dash-mine">
    ${homeHead(_t('ჩემი საქმე'), 'user')}
    ${m.cards.map((b) => focusBlock(b, counts)).join('')}
    ${
      m.calm.length
        ? `<details class="focus-calm"><summary>${ico('check-circle')}<span>${m.cards.length ? _t('კიდევ {n} საქმე რიგზეა', { n: m.calm.length }) : _t('{n} საქმე რიგზეა', { n: m.calm.length })}</span>${ico('chevron-down')}</summary>
      <ul class="todo__list">${m.calm.map(calmRow).join('')}</ul></details>`
        : ''
    }
  </section>`;
}

const terrStats = (c) => `<div class="stats">
        ${stat(_t('გასაცემი'), c.available, 'available', 'available')}
        ${stat(_t('გაცემული'), c.assigned, 'assigned', 'assigned')}
        ${stat(_t('ვადა ახლოვდება'), c.dueSoon, c.dueSoon ? 'dueSoon' : '', c.dueSoon ? 'dueSoon' : 'assigned')}
        ${stat(_t('ვადა გადასცდა'), c.overdue, c.overdue ? 'overdue' : '', 'overdue')}
      </div>`;

/** უბნების ნაწილი: მთვლელები (მხოლოდ „მთელ კრებაზე“), ბოლო მოქმედებები, დაფარვა. */
function dashboardTerr(m) {
  const c = m.coverage;
  return `${m.stats ? `<section class="home-section">
      ${homeHead(_t('უბნები'), 'shape')}
      ${terrStats(m.counts)}
    </section>` : ''}
    <section class="home-section">
      ${homeHead(_t('ბოლო მოქმედებები'), 'clock')}
      ${
        m.recent.length
          ? `<ul class="link-block dash-recent">${m.recent
              .map(
                (e) => `<li class="link-block__item">
              ${ico(e.kind === 'return' ? 'return' : 'hand-out')}
              <div class="link-block__main">
                <a class="link-block__title" href="#" data-action="terr-show" data-id="${e.territory.id}">${esc(terrTitle(e.territory))}</a>
                <div class="link-block__meta">${e.kind === 'return' ? _t('დაბრუნდა') : _t('გაიცა')}${e.memberName ? ` · ${esc(e.memberName)}` : ''}</div>
              </div>
              <span class="dash-recent__date">${fmtDate(e.date)}</span>
            </li>`
              )
              .join('')}</ul>`
          : `<p class="empty">${_t('ჯერ არაფერი გაცემულა')}</p>`
      }
      <p class="dash-more"><a href="#" data-action="goto-view" data-id="journal">${_t('მთელი ჟურნალი')} →</a></p>
    </section>
    <section class="home-section">
      ${homeHead(_t('დაფარვა'), 'target')}
      <div class="cover">
        <div class="cover__big">${c.done} <span>/ ${c.total}</span></div>
        <div class="cover__label">${_t('უბანი დამუშავდა ბოლო 12 თვეში')}</div>
        <div class="cover__bar" role="img" aria-label="${c.pct}%"><span style="width:${Math.min(100, Math.max(0, c.pct))}%"></span></div>
        <ul class="cover__facts">
          <li>${ico('alert')}<a href="#" data-action="goto-view" data-id="stats">${_t('{n} უბანი 6 თვეზე მეტხანს დაუმუშავებელია', { n: c.stale })}</a></li>
          ${c.avgDays !== null ? `<li>${ico('clock')}<span>${_t('უბანი საშუალოდ {n} დღე რჩება გაცემული', { n: c.avgDays })}</span></li>` : ''}
        </ul>
      </div>
      <p class="dash-more"><a href="#" data-action="goto-view" data-id="stats">${_t('სტატისტიკა')} →</a></p>
    </section>`;
}

/* ---------------- „ჩემი საქმე / მთელი კრება“ ---------------- */

/** გადამრთველი. m = { mode: 'mine'|'all', names: [არჩეული პასუხისმგებლობები] } */
Views.focusSwitch = (m) => `<div class="focus-switch" role="group" aria-label="${_t('რას ვხედავ')}">
    <button type="button" class="focus-switch__btn${m.mode === 'mine' ? ' is-on' : ''}" data-action="focus-mode" data-id="mine" aria-pressed="${m.mode === 'mine'}">${ico('user')}${_t('ჩემი საქმე')}</button>
    <button type="button" class="focus-switch__btn${m.mode === 'all' ? ' is-on' : ''}" data-action="focus-mode" data-id="all" aria-pressed="${m.mode === 'all'}">${ico('users')}${_t('მთელი კრება')}</button>
  </div>
  ${m.mode === 'mine' && m.names.length ? `<button type="button" class="focus-mine" data-action="focus-pick" title="${_t('ჩემი საქმის შეცვლა')}">${esc(m.names.join(', '))}${ico('settings')}</button>` : ''}`;

/** „რა არის ჩემი საქმე“. m = { items: [{ id, name, on }] } */
Views.focusPick = (m) => `<form id="focusForm">
    <p class="muted">${_t('მონიშნეთ, რაზე ხართ პასუხისმგებელი. „ჩემი საქმის“ ხედში მენიუ, დაფა და შეხსენებები მხოლოდ ამას აჩვენებს. უფლებები არ იცვლება: „მთელ კრებაზე“ გადართვით ისევ ყველაფერი ჩანს.')}</p>
    <div class="focus-checks">${m.items.map((i) => `<label class="check"><input type="checkbox" name="focus" value="${i.id}"${i.on ? ' checked' : ''}> ${esc(i.name)}</label>`).join('')}</div>
    ${
      m.groups && m.groups.length
        ? `<p class="focus-sub"><b>${_t('ჯგუფის ზედამხედველი')}</b> <span class="muted">${_t('— მონიშნეთ თქვენი ჯგუფი')}</span></p>
    <div class="focus-checks">${m.groups.map((i) => `<label class="check"><input type="checkbox" name="focus" value="${esc(i.id)}"${i.on ? ' checked' : ''}> ${esc(i.name)}</label>`).join('')}</div>`
        : ''
    }
    <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
  </form>`;

/** ერთი პასუხისმგებლობის ბლოკი დაფაზე: რა მდგომარეობაა და ბმული თავის გვერდზე. */
function focusBlock(b, counts) {
  return `<div class="focus-block">
    <h3>${ico(b.icon)}${esc(b.title)}</h3>
    ${b.lead ? `<p class="focus-block__lead">${esc(b.lead)}</p>` : ''}
    ${b.pct === undefined ? '' : `<div class="cover__bar" role="img" aria-label="${b.pct}%"><span style="width:${b.pct}%"></span></div>`}
    ${b.stats && counts ? terrStats(counts) : ''}
    <a class="focus-block__go" href="#" data-action="goto-view" data-id="${b.view}">${esc(b.more)}${ico('chevron-right')}</a>
  </div>`;
}

/* ---------------- საერთო ძებნა ---------------- */

/** ძებნის ველი. m = { chips: [სწრაფი ბმულის სახელი], key: „/“ მინიშნება, modal } — მიბმა: bindSearch (app/search.js) */
Views.searchBox = (m) => `<div class="gsearch${m.modal ? ' gsearch--modal' : ''}">
    <label class="gsearch__box">${ico('search')}
      <input class="gsearch__input" type="search" autocomplete="off" spellcheck="false" placeholder="${_t('ძებნა: უბნის ნომერი, მაუწყებელი, გვერდი ან პარამეტრი')}" aria-label="${_t('ძებნა')}">
      ${m.key ? '<kbd class="gsearch__key">/</kbd>' : ''}
    </label>
    <div class="gsearch__drop" hidden></div>
    ${m.chips.length ? `<div class="gsearch__chips">${m.chips.map((c, i) => `<a href="#" data-gs-chip="${i}">${esc(c)}</a>`).join('')}</div>` : ''}
  </div>`;

/**
 * ძებნის შედეგები. m = { q, territories: [{ id, number, name, meta, late, act: 'assign'|'return', asgId }],
 *   members: [{ id, name, meta }], pages: [{ i, label, meta, icon }] }
 */
Views.searchResults = (m) => {
  const hl = (text) =>
    Ubnebi.search
      .highlight(text, m.q)
      .map((p) => (p.hit ? `<mark>${esc(p.text)}</mark>` : esc(p.text)))
      .join('');
  const item = (gs, icon, title, meta, side, late) =>
    `<div class="gsearch__item" data-gs="${gs}">${ico(icon)}<div class="gsearch__main"><div class="gsearch__title">${title}</div>${meta ? `<div class="gsearch__meta${late ? ' is-late' : ''}">${esc(meta)}</div>` : ''}</div>${side}</div>`;
  const group = (title, list) => (list.length ? `<div class="gsearch__group">${title}</div>${list.join('')}` : '');
  const html =
    group(
      _t('უბნები'),
      m.territories.map((t) =>
        item(
          `t:${esc(t.id)}`,
          'shape',
          `№${hl(t.number)}${t.name ? ` · ${hl(t.name)}` : ''}`,
          t.meta,
          t.act === 'return'
            ? `<button type="button" class="btn sm primary" data-action="return" data-id="${esc(t.asgId)}">${_t('დაბრუნება')}</button>`
            : `<button type="button" class="btn sm" data-action="assign" data-id="${esc(t.id)}">${_t('გაცემა')}</button>`,
          t.late
        )
      )
    ) +
    group(
      _t('მაუწყებლები'),
      m.members.map((p) => item(`m:${esc(p.id)}`, 'user', hl(p.name), p.meta, ico('chevron-right')))
    ) +
    group(
      _t('გვერდები და პარამეტრები'),
      m.pages.map((p) => item(`p:${p.i}`, p.icon, hl(p.label), p.meta, ico('chevron-right')))
    );
  return html
    ? `${html}<div class="gsearch__foot">${_t('↑↓ — არჩევა · Enter — გახსნა · Esc — დახურვა')}</div>`
    : `<div class="gsearch__empty">${esc(_t('„{q}“ ვერ მოიძებნა', { q: m.q.trim() }))}</div>`;
};

