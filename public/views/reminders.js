'use strict';
/* უბნების მენეჯერი — იერსახე: შეხსენების გაგზავნის მენიუ და შეხსენებების სია. წესები: views/common.js. */

/**
 * „გაგზავნა“ ღილაკი ვარიანტებით.
 * s = { territoryId, memberName, memberPhone, text (შეხსენების ტექსტი), intl (ნომერი +-ის გარეშე), ios, canCopyImage }
 */
Views.sendMenu = (s, cls = 'sm') => {
  if (!s) return '';
  const tel = !!s.memberPhone; // ნომრის გარეშე: დარეკვა, WhatsApp, Viber და SMS არ ჩანს
  const text = encodeURIComponent(s.text);
  const smsSep = s.ios ? '&' : '?'; // iOS: sms:…&body=
  return `<details class="send-menu">
      <summary class="btn ${cls}" title="${tel ? _t('შეხსენების გაგზავნა — {name}, {phone}', { name: esc(s.memberName), phone: esc(s.memberPhone) }) : _t('შეხსენების გაგზავნა — {name}', { name: esc(s.memberName) })}">${ico('message')}${_t('გაგზავნა')}</summary>
      <div class="send-menu__list" role="menu">
        <a role="menuitem" href="#" data-action="terr-share" data-id="${s.territoryId}">${ico('image')}${_t('რუკის გაზიარება')}</a>
        ${s.canCopyImage ? `<a role="menuitem" href="#" data-action="terr-copy-img" data-id="${s.territoryId}">${ico('copy')}${_t('სურათის კოპირება')}</a>` : ''}
        ${
          tel
            ? `<a role="menuitem" href="https://wa.me/${s.intl}?text=${text}" target="_blank" rel="noopener">${ico('message')}WhatsApp</a>
        <a role="menuitem" href="#" data-action="send-viber" data-id="${s.territoryId}">${ico('message')}Viber</a>
        <a role="menuitem" href="sms:${esc(s.memberPhone)}${smsSep}body=${text}">${ico('message')}SMS</a>`
            : ''
        }
        <a role="menuitem" href="#" data-action="copy-text" data-id="${s.territoryId}">${ico('copy')}${_t('ტექსტის კოპირება')}</a>
        ${tel ? '' : `<p class="send-menu__note">${_t('ტელეფონის ნომერი მიწერილი არ არის, ამიტომ დარეკვა, WhatsApp, Viber და SMS არ ჩანს.')}</p>`}
      </div>
    </details>`;
};

/** შეხსენებების ფანჯარა (ზედა ზოლის ზარი). m = { overdue: [reminderItem], soon: [reminderItem] } */
Views.remindersPanel = (m) =>
  m.overdue.length + m.soon.length === 0
    ? `<div class="notification notification--success">${ico('check-circle')}<div class="notification__body">${_t('ყველაფერი რიგზეა — ვადაგადაცილებული ან ვადამოახლოებული უბანი არ არის.')}</div></div>`
    : `${m.overdue.length ? `${homeSub(_t('ვადაგადაცილებული'), m.overdue.length, 'overdue', _t('უნდა დაბრუნდეს'))}${Views.reminderList(m.overdue)}` : ''}
       ${m.soon.length ? `${homeSub(_t('ვადა ახლოვდება'), m.soon.length, 'dueSoon', _t('შეახსენე წინასწარ'))}${Views.reminderList(m.soon)}` : ''}`;

/**
 * შეხსენებების სია — ბრენდ-ბუქის ბმულთა ბლოკი: სათაური, წევრი, თარიღები; მარჯვნივ ვადის badge და მოქმედებები.
 * items: [{ territory (უბანი current-ით), send (Views.sendMenu-ის model ან null) }]
 */
Views.reminderList = (items) =>
  `<ul class="link-block">${items
    .map(({ territory: t, send }) => {
      const c = t.current;
      return `<li class="link-block__item">
        <div class="link-block__main">
          <a class="link-block__title" href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a>
          <div class="link-block__meta link-block__meta--strong">
            <span class="line">${ico('user')}<a href="#" data-action="member-show" data-id="${c.memberId}">${esc(c.memberName)}</a></span>
            ${c.memberPhone ? `<span class="line">${ico('phone')}<a class="nowrap" href="tel:${esc(c.memberPhone)}">${esc(c.memberPhone)}</a></span>` : ''}
          </div>
          <div class="link-block__meta">
            <span>${_t('გაცემა {date}', { date: fmtDate(c.assignedAt) })}</span><span>${_t('ვადა {date}', { date: fmtDate(c.dueAt) })}</span>
            <span>${c.remindedAt ? _t('შეხსენება {date}', { date: fmtDate(c.remindedAt) }) : _t('შეხსენება არ გაგზავნილა')}</span>
          </div>
        </div>
        <div class="link-block__side">
          <span class="status-pill ${t.status}">${daysLeftText(c.daysLeft)}</span>
          <span class="tool-group actions">
            ${send ? Views.sendMenu(send) : `<button class="btn sm" data-action="copy-text" data-id="${t.id}" title="${_t('შეხსენების ტექსტის კოპირება')}">${ico('copy', '', _t('ტექსტის კოპირება'))}</button>`}
            <button class="btn sm" data-action="reminded" data-id="${c.id}" title="${_t('შეხსენება გაგზავნილად მონიშვნა')}">${ico('check', '', _t('შეხსენებულია'))}</button>
            <button class="btn sm primary" data-action="return" data-id="${c.id}" title="${_t('უბნის დაბრუნება')}">${ico('return')}${_t('დაბრუნება')}</button>
          </span>
        </div>
      </li>`;
    })
    .join('')}</ul>`;
