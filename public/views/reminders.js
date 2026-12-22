'use strict';
/* უბნების მენეჯერი — იერსახე: შეხსენების გაგზავნის მენიუ და შეხსენებების სია. წესები: views/common.js. */

/**
 * „გაგზავნა“ ღილაკი ვარიანტებით.
 * s = { territoryId, memberName, memberPhone, text (შეხსენების ტექსტი), intl (ნომერი +-ის გარეშე), ios, canCopyImage }
 */
Views.sendMenu = (s, cls = 'sm', iconOnly = false) => {
  if (!s) return '';
  const tel = !!s.memberPhone; // ნომრის გარეშე: დარეკვა, WhatsApp, Viber და SMS არ ჩანს
  const text = encodeURIComponent(s.text);
  const smsSep = s.ios ? '&' : '?'; // iOS: sms:…&body=
  return `<details class="send-menu">
      <summary class="btn ${cls}" title="${tel ? _t('შეხსენების გაგზავნა — {name}, {phone}', { name: esc(s.memberName), phone: esc(s.memberPhone) }) : _t('შეხსენების გაგზავნა — {name}', { name: esc(s.memberName) })}">${iconOnly ? ico('message', '', _t('გაგზავნა')) : `${ico('message')}${_t('გაგზავნა')}`}</summary>
      <div class="send-menu__list" role="menu">
        ${iconOnly && tel ? `<a role="menuitem" href="tel:${esc(phoneMain(s.memberPhone))}">${ico('phone')}${_t('დარეკვა')} <span class="muted nowrap">${esc(s.memberPhone)}</span></a>` : ''}
        <a role="menuitem" href="#" data-action="terr-share" data-id="${s.territoryId}">${ico('image')}${_t('რუკის გაზიარება')}</a>
        ${s.canCopyImage ? `<a role="menuitem" href="#" data-action="terr-copy-img" data-id="${s.territoryId}">${ico('copy')}${_t('სურათის კოპირება')}</a>` : ''}
        ${
          tel
            ? `<a role="menuitem" href="https://wa.me/${s.intl}?text=${text}" target="_blank" rel="noopener">${ico('message')}WhatsApp</a>
        <a role="menuitem" href="#" data-action="send-viber" data-id="${s.territoryId}">${ico('message')}Viber</a>
        <a role="menuitem" href="sms:${esc(phoneMain(s.memberPhone))}${smsSep}body=${text}">${ico('message')}SMS</a>`
            : ''
        }
        <a role="menuitem" href="#" data-action="copy-text" data-id="${s.territoryId}">${ico('copy')}${_t('ტექსტის კოპირება')}</a>
        ${tel ? '' : `<p class="send-menu__note">${_t('ტელეფონის ნომერი მიწერილი არ არის, ამიტომ დარეკვა, WhatsApp, Viber და SMS არ ჩანს.')}</p>`}
      </div>
    </details>`;
};

/** შეხსენებების ფანჯარა (ზედა ზოლის ზარი). m = { overdue: [reminderItem], soon: [reminderItem] } */
Views.remindersPanel = (m) =>
  `${m.tasks && m.tasks.length ? `<section class="rem-tasks">${homeSub(_t('მოსაგვარებელი'), m.tasks.length, 'dueSoon')}<ul class="rem-list">${m.tasks.map((t) => `<li class="rem-row"><div class="rem-row__main"><a class="rem-row__title" href="#" data-action="rem-goto" data-id="${t.view}">${ico(t.icon)}${esc(t.text)}</a></div></li>`).join('')}</ul></section>` : ''}
   ${m.paper && m.paper.items.length ? Views.paperPending(m.paper) : ''}
   ${
     m.terr === false
       ? m.tasks && m.tasks.length ? '' : `<div class="notification notification--success">${ico('check-circle')}<div class="notification__body">${_t('ყველაფერი რიგზეა.')}</div></div>`
       : m.overdue.length + m.soon.length === 0
       ? `<div class="notification notification--success">${ico('check-circle')}<div class="notification__body">${_t('ყველაფერი რიგზეა — ვადაგადაცილებული ან ვადამოახლოებული უბანი არ არის.')}</div></div>`
       : `${m.overdue.length ? `${homeSub(_t('ვადაგადაცილებული'), m.overdue.length, 'overdue', _t('უნდა დაბრუნდეს'))}${Views.reminderList(m.overdue)}` : ''}
       ${m.soon.length ? `${homeSub(_t('ვადა ახლოვდება'), m.soon.length, 'dueSoon', _t('შეახსენე წინასწარ'))}${Views.reminderList(m.soon)}` : ''}`
   }`;

/** რამდენი უბანი ჩანს ქაღალდის სიაში ფანჯარაში (დანარჩენი — ჟურნალში). */
const PAPER_SHOW = 8;

/**
 * ქაღალდზე გადასატანი უბნები — შეხსენებების თავში.
 * p = { mark (ბოლო გადატანა ან null), moves (ჩანაწერების რაოდენობა), items: [{ territory, kind: 'out'|'in', date, memberName, more }], canMark }
 */
Views.paperPending = (p) => `<section class="paper-pending">
    ${homeSub(_t('ქაღალდზე გადასატანი'), p.items.length, 'assigned', p.mark ? _t('ბოლო გადატანის ({date}) შემდეგ', { date: esc(fmtWhen(p.mark, true)) }) : _t('გადატანა ჯერ არ მონიშნულა'))}
    <ul class="rem-list">${p.items
      .slice(0, PAPER_SHOW)
      .map(
        (i) => `<li class="rem-row">
        <div class="rem-row__main">
          <a class="rem-row__title" href="#" data-action="terr-show" data-id="${i.territory.id}">${esc(terrTitle(i.territory))}</a>
          <div class="rem-row__meta">
            <span class="move-kind ${i.kind}">${i.kind === 'out' ? _t('გაიცა') : _t('დაბრუნდა')}</span>
            <span class="nowrap">${fmtDate(i.date)}</span>
            ${i.memberName ? `<span class="rem-row__who">${esc(i.memberName)}</span>` : ''}
            ${i.more ? `<span class="muted nowrap">+${i.more}</span>` : ''}
          </div>
        </div>
      </li>`
      )
      .join('')}</ul>
    ${p.items.length > PAPER_SHOW ? `<p class="muted small paper-pending__more">${_t('და კიდევ {n} უბანი — ჟურნალში', { n: p.items.length - PAPER_SHOW })}</p>` : ''}
    <div class="btn-row paper-pending__actions">
      <button class="btn sm" data-action="paper-open">${ico('list')}${_t('ჟურნალში ნახვა')}</button>
      ${p.canMark ? `<button class="btn sm primary" data-action="paper-mark">${ico('check')}${_t('ქაღალდზე გადატანილია')}</button>` : ''}
    </div>
  </section>`;

/**
 * შეხსენებების სია — კომპაქტური: თითო უბანი ორ სტრიქონად (ბევრი შეხსენება ერთ ეკრანზე ეტევა).
 * 1: №, დასახელება · 2: მაუწყებელი, ვადის badge, ✓ თარიღი (თუ შეხსენება გაიგზავნა). მარჯვნივ — იკონა-ღილაკები.
 * ტელეფონი „გაგზავნის“ მენიუშია („დარეკვა“), თარიღები — უბნის დეტალებში.
 * items: [{ territory (უბანი current-ით), send (Views.sendMenu-ის model ან null) }]
 */
Views.reminderList = (items) =>
  `<ul class="rem-list">${items
    .map(({ territory: t, send }) => {
      const c = t.current;
      return `<li class="rem-row">
        <div class="rem-row__main">
          <a class="rem-row__title" href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a>
          <div class="rem-row__meta">
            <span class="status-pill ${t.status}" title="${daysLeftText(c.daysLeft)}">${c.daysLeft === 0 ? _t('დღეს') : _t('{n} დღე', { n: Math.abs(c.daysLeft) })}</span>
            <a class="rem-row__who" href="#" data-action="member-show" data-id="${c.memberId}">${esc(c.memberName)}</a>
            ${c.remindedAt ? `<span class="rem-row__done" title="${_t('შეხსენება {date}', { date: fmtDate(c.remindedAt) })}">${ico('check')}${fmtDate(c.remindedAt).slice(0, 5)}</span>` : ''}
          </div>
        </div>
        <span class="tool-group actions rem-row__actions">
          ${send ? Views.sendMenu(send, 'sm', true) : `<button class="btn sm" data-action="copy-text" data-id="${t.id}" title="${_t('შეხსენების ტექსტის კოპირება')}">${ico('copy', '', _t('ტექსტის კოპირება'))}</button>`}
          <button class="btn sm" data-action="reminded" data-id="${c.id}" title="${_t('შეხსენება გაგზავნილად მონიშვნა')}">${ico('check', '', _t('შეხსენებულია'))}</button>
          <button class="btn sm primary" data-action="return" data-id="${c.id}" title="${_t('უბნის დაბრუნება')}">${ico('return', '', _t('დაბრუნება'))}</button>
        </span>
      </li>`;
    })
    .join('')}</ul>`;
