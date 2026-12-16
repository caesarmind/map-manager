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
 *       overdue: [reminderItem], soon: [reminderItem], idle: [უბანი] }
 */
Views.dashboard = (m) => `
    ${pageHead(
      m.hello ? esc(_t('სალამი, {name}!', { name: m.hello })) : _t('დაფა'),
      `${m.congName ? esc(m.congName) + ' · ' : ''}${_t('{n} უბანი', { n: m.total })} · ${_t('{n} აქტიური წევრი', { n: m.activeMembers })}`,
      `<button class="btn" data-action="quick-assign">${ico('hand-out')}${_t('გაცემა')}</button>
       <button class="btn primary" data-action="quick-return">${ico('return')}${_t('დაბრუნება')}</button>`
    )}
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
    <div class="stats">
      ${stat(_t('სულ უბანი'), m.total, '', 'all')}
      ${stat(_t('გასაცემი'), m.counts.available, 'available', 'available')}
      ${stat(_t('გაცემული'), m.counts.assigned, 'assigned', 'assigned')}
      ${stat(_t('ვადა ახლოვდება'), m.counts.dueSoon, 'dueSoon', 'assigned')}
      ${stat(_t('ვადაგადაცილებული'), m.counts.overdue, 'overdue', 'overdue')}
      <div class="stat" data-action="goto-members"><div class="stat-value">${m.activeMembers}</div><div class="stat-label">${_t('აქტიური წევრი')}</div></div>
    </div>
    ${m.start ? dashboardStart(m.start) : `<section class="home-section">
      ${homeHead(_t('შეხსენებები'), 'bell')}
      ${
        m.overdue.length + m.soon.length === 0
          ? `<div class="notification notification--success">${ico('check-circle')}<div class="notification__body">${_t('ყველაფერი რიგზეა — ვადაგადაცილებული ან ვადამოახლოებული უბანი არ არის.')}</div></div>`
          : ''
      }
      ${m.overdue.length ? `${homeSub(_t('ვადაგადაცილებული'), m.overdue.length, 'overdue', _t('უნდა დაბრუნდეს'))}${Views.reminderList(m.overdue)}` : ''}
      ${m.soon.length ? `${homeSub(_t('ვადა ახლოვდება'), m.soon.length, 'dueSoon', _t('შეახსენე წინასწარ'))}${Views.reminderList(m.soon)}` : ''}
    </section>
    <section class="home-section">
      ${homeHead(_t('ყველაზე დიდხანს გაუცემელი უბნები'), 'clock')}
      ${
        m.idle.length
          ? `<ul class="link-block">${m.idle
              .map(
                (t) => `<li class="link-block__item">
                <div class="link-block__main">
                  <a class="link-block__title" href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a>
                  <div class="link-block__meta">${
                    t.lastReturnedAt ? `${_t('ბოლოს დაბრუნდა {date}', { date: fmtDate(t.lastReturnedAt) })}${t.lastMemberName ? ' · ' + esc(t.lastMemberName) : ''}` : _t('ჯერ არასდროს გაცემულა')
                  }</div>
                </div>
                <div class="link-block__side"><button class="btn sm primary" data-action="assign" data-id="${t.id}">${ico('hand-out')}${_t('გაცემა')}</button></div>
              </li>`
              )
              .join('')}</ul>`
          : `<p class="empty">${_t('გასაცემი უბანი არ არის')}</p>`
      }
    </section>`}`;
