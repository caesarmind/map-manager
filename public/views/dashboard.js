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
 *       recent: [{ kind: 'assign'|'return', date, territory, memberName }], coverage: { done, total, pct, stale, avgDays } }
 * შეხსენებები ზედა ზოლის ზარშია (Views.remindersPanel), დიდხანს გაუცემელი უბნები — „უბნები → გასაცემი“.
 */
Views.dashboard = (m) => `
    ${pageHead(
      m.hello ? esc(_t('სალამი, {name}!', { name: m.hello })) : _t('დაფა'),
      `${m.congName ? esc(m.congName) + ' · ' : ''}${m.terr ? _t('{n} უბანი', { n: m.total }) + ' · ' : ''}${_t('{n} მაუწყებელი', { n: m.activeMembers })}`,
      m.terr
        ? `<button class="btn" data-action="quick-assign">${ico('hand-out')}${_t('გაცემა')}</button>
       <button class="btn primary" data-action="quick-return">${ico('return')}${_t('დაბრუნება')}</button>`
        : ''
    )}
    ${m.focus ? `<div class="focus-bar">${Views.focusSwitch(m.focus)}</div>` : ''}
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
    ${m.compact && m.blocks.length ? focusOverview(m.blocks) : ''}
    ${!m.compact && m.blocks.length ? `<div class="dash-cols focus-blocks">${m.blocks.map(focusBlock).join('')}</div>` : ''}
    ${m.terr ? dashboardTerr(m) : ''}`;

/** უბნების ნაწილი: მთვლელები, ბოლო მოქმედებები, დაფარვა. */
const dashboardTerr = (m) => `
    <div class="stats">
      ${stat(_t('სულ უბანი'), m.total, '', 'all')}
      ${stat(_t('გასაცემი'), m.counts.available, 'available', 'available')}
      ${stat(_t('გაცემული'), m.counts.assigned, 'assigned', 'assigned')}
      ${stat(_t('ვადა ახლოვდება'), m.counts.dueSoon, 'dueSoon', 'assigned')}
      ${stat(_t('ვადაგადაცილებული'), m.counts.overdue, 'overdue', 'overdue')}
      <div class="stat" data-action="goto-members"><div class="stat-value">${m.activeMembers}</div><div class="stat-label">${_t('მაუწყებელი')}</div></div>
    </div>
    ${m.start ? dashboardStart(m.start) : dashboardCols(m)}`;

/** ორი სვეტი: ბოლო მოქმედებები და დაფარვა. */
function dashboardCols(m) {
  const c = m.coverage;
  return `<div class="dash-cols">
    <section class="home-section">
      ${homeHead(_t('ბოლო მოქმედებები'), 'clock')}
      ${
        m.recent.length
          ? `<ul class="link-block">${m.recent
              .map(
                (e) => `<li class="link-block__item">
              <div class="link-block__main">
                <a class="link-block__title" href="#" data-action="terr-show" data-id="${e.territory.id}">${esc(terrTitle(e.territory))}</a>
                <div class="link-block__meta">
                  <span class="line">${ico(e.kind === 'return' ? 'return' : 'hand-out')}${e.kind === 'return' ? _t('დაბრუნდა') : _t('გაიცა')} ${fmtDate(e.date)}</span>
                  ${e.memberName ? `<span class="line">${ico('user')}${esc(e.memberName)}</span>` : ''}
                </div>
              </div>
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
    </section>
  </div>`;
}

/* ---------------- „ჩემი საქმე / მთელი კრება“ ---------------- */

/** გადამრთველი. m = { mode: 'mine'|'all', names: [არჩეული პასუხისმგებლობები] } */
Views.focusSwitch = (m) => `<div class="focus-switch" role="group" aria-label="${_t('რას ვხედავ')}">
    <button type="button" class="focus-switch__btn${m.mode === 'mine' ? ' is-on' : ''}" data-action="focus-mode" data-id="mine" aria-pressed="${m.mode === 'mine'}">${ico('user')}${_t('ჩემი საქმე')}</button>
    <button type="button" class="focus-switch__btn${m.mode === 'all' ? ' is-on' : ''}" data-action="focus-mode" data-id="all" aria-pressed="${m.mode === 'all'}">${ico('users')}${_t('მთელი კრება')}</button>
  </div>
  ${m.names.length ? `<button type="button" class="focus-mine" data-action="focus-pick" title="${_t('ჩემი საქმის შეცვლა')}">${esc(m.names.join(', '))}${ico('settings')}</button>` : ''}`;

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

const focusPill = (b) => (b.tone ? `<span class="status-pill ${b.tone === 'warn' ? 'dueSoon' : 'available'}">${b.tone === 'warn' ? _t('ყურადღება') : _t('რიგზეა')}</span>` : '');

/** ერთი პასუხისმგებლობის ბლოკი დაფაზე. */
function focusBlock(b) {
  return `<section class="home-section focus-block">
    ${homeHead(esc(b.title), b.icon)}
    <p class="focus-block__lead">${esc(b.lead)} ${focusPill(b)}</p>
    ${
      b.rows.length
        ? `<ul class="link-block">${b.rows
            .map((r) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(r.title)}</b><div class="link-block__meta${r.warn ? ' focus-warn' : ''}">${esc(r.meta)}</div></div></li>`)
            .join('')}</ul>`
        : ''
    }
    <p class="dash-more"><a href="#" data-action="goto-view" data-id="${b.view}">${esc(b.more)} →</a></p>
  </section>`;
}

/**
 * „მთელი კრება“: თითო პასუხისმგებლობა ერთ სტრიქონად. ზემოთ — რასაც ყურადღება სჭირდება და რაც ჯერ არ დაწყებულა
 * (tone 'warn' ან ცარიელი); რაც რიგზეა (tone 'ok'), ერთ გასაშლელ სტრიქონად იკეცება.
 */
function focusOverview(blocks) {
  const row = (b) =>
    `<li class="link-block__item"><div class="link-block__main"><a class="link-block__title" href="#" data-action="goto-view" data-id="${b.view}">${esc(b.title)}</a><div class="link-block__meta">${esc(b.lead)}</div></div><div class="link-block__side">${b.tone === 'warn' ? focusPill(b) : ''}</div></li>`;
  const open = blocks.filter((b) => b.tone !== 'ok');
  const calm = blocks.filter((b) => b.tone === 'ok');
  return `<section class="home-section focus-overview">
    ${homeHead(_t('კრების საქმეები'), 'list')}
    ${open.length ? `<ul class="link-block">${open.map(row).join('')}</ul>` : ''}
    ${
      calm.length
        ? `<details class="focus-calm"><summary>${ico('check-circle')}<span>${open.length ? _t('კიდევ {n} საქმე რიგზეა', { n: calm.length }) : _t('ყველაფერი რიგზეა · {n} საქმე', { n: calm.length })}</span>${ico('chevron-down')}</summary>
      <ul class="link-block">${calm.map(row).join('')}</ul></details>`
        : ''
    }
  </section>`;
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

