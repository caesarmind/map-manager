'use strict';
/* უბნების მენეჯერი — იერსახე: „ცხრილები“ (დამტკიცებული განრიგები) და დამტკიცების ზოლი ოთხ გვერდზე. წესები: views/common.js. */

/** ახალი წვდომის ზოლი. rows = [{ action, id, text, label, later }] */
Views.offers = (rows) =>
  rows
    .map(
      (r) => `<div class="notification notification--info stand-notice no-print">${ico('info')}<span>${esc(r.text)}</span><span class="offer-bar__btns"><button class="btn sm primary" data-action="${r.action}"${r.id ? ` data-id="${esc(r.id)}"` : ''}>${esc(r.label)}</button>${
        r.later ? `<button class="btn sm" data-action="offer-later" data-id="${esc(r.id)}">${_t('მოგვიანებით')}</button>` : ''
      }</span></div>`
    )
    .join('');

Views.schedules = {
  /**
   * გვერდი. m = { phone (ღილაკები ფურცლის ქვეშაა, ჩანართები ერთ ხაზად), sub, tabs: [{ kind, title, icon, on }], periods: [{ key, label, selected }], approved: ტექსტი,
   *               id: 'სახე|გასაღები' | null, share, canWithdraw, pick (სტენდის ფაილი მოსანიშნია) }
   */
  page: (m) => (m.phone ? `<div class="sp">${Views.schedules.body(m)}</div>` : Views.schedules.body(m)),
  body: (m) => `
    ${pageHead(
      _t('ცხრილები'),
      m.phone ? '' : esc(m.sub), // ტელეფონზე კრების სახელი ზედა ზოლშია
      m.id && !m.phone
        ? `${m.share ? `<button class="btn primary" data-action="sched-share">${ico('send')}${_t('გაზიარება')}</button>` : ''}
        <button class="btn" data-action="sched-image" title="${_t('ცხრილის სურათად ჩამოტვირთვა')}">${ico('image')}${_t('სურათი')}</button>
        <button class="btn" data-action="sched-xlsx">${ico('download')}Excel</button>
        <button class="btn" data-action="sched-print" title="${_t('PDF-ად შესანახად ბეჭდვის ფანჯარაში აირჩიეთ „Save as PDF“')}">${ico('print')}${_t('ბეჭდვა / PDF')}</button>`
        : ''
    )}
    ${
      m.pick
        ? `<div class="notification notification--warning stand-notice no-print"><span>${_t('სტენდის ცხრილი რომ გამოჩნდეს, Google-ის ფანჯარაში ერთხელ მონიშნეთ ფაილი stand.json.')}</span><button class="btn sm" data-action="sched-pick">${_t('ფაილის მონიშვნა')}</button></div>`
        : ''
    }
    ${m.phone && m.tabs.length > 1 ? `<div class="sp-chips no-print" role="group" aria-label="${_t('ცხრილები')}">${m.tabs
      .map((t) => `<button type="button" class="sp-chip" data-action="sched-tab" data-id="${t.kind}" aria-pressed="${t.on}">${esc(t.title)}</button>`)
      .join('')}</div>` : ''}
    ${!m.phone && m.tabs.length ? `<div class="subtabs no-print" role="group" aria-label="${_t('ცხრილები')}">${m.tabs
      .map((t) => `<button type="button" class="subtab${t.on ? ' active' : ''}" data-action="sched-tab" data-id="${t.kind}" aria-pressed="${t.on}">${esc(t.title)}</button>`)
      .join('')}</div>` : ''}
    ${
      m.id
        ? `${
            m.periods.length > 1
              ? `<label class="mt-pick">${_t('პერიოდი')}<select id="schedPeriod">${m.periods.map((p) => `<option value="${esc(p.key)}"${p.selected ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>`
              : ''
          }
          <div class="stand-preview sched-paper" id="schedPaper"></div>
          ${m.phone ? `<div class="sched-acts no-print">${m.share ? `<button class="btn primary" data-action="sched-share">${ico('send')}${_t('გაზიარება')}</button>` : ''}
            <button class="btn" data-action="sched-image">${ico('image')}${_t('სურათი')}</button>
            <button class="btn" data-action="sched-xlsx">${ico('download')}Excel</button>
            <button class="btn" data-action="sched-print">${ico('print')}${_t('ბეჭდვა')}</button></div>` : ''}
          <p class="hint sched-foot" ${m.approved ? '' : 'hidden'}><span>${ico('check-circle')} ${esc(m.approved)}</span>${m.canWithdraw ? ` <button class="btn link" data-action="appr-del" data-id="${esc(m.id)}">${_t('დამტკიცების გაუქმება')}</button>` : ''}</p>`
        : `<div class="notification notification--info">${ico('info')}<div class="notification__body">${_t('დამტკიცებული ცხრილი ჯერ არ არის. როცა პასუხისმგებელი განრიგს დაამტკიცებს, აქ გამოჩნდება.')}</div></div>`
    }`,

  /** დაფის სექცია. rows = [{ id, title, day, dow, long, meta }]; ჯგუფების სიას თარიღი არ აქვს */
  dashboard: (rows) => `<section class="home-section sched-home">
      ${homeHead(_t('ცხრილები'), 'doc')}
      <ul class="todo__list">${rows
        .map(
          (r) => `<li><a class="todo__row" href="#" data-action="sched-open" data-id="${esc(r.id)}">
            ${r.day ? `<span class="sched-day" title="${esc(r.long)}"><b>${r.day}</b>${esc(r.dow)}</span>` : ''}
            <span class="todo__main"><b>${esc(r.title)}</b>${r.meta ? `<span class="todo__lead">${esc(r.meta)}</span>` : ''}</span>${ico('chevron-right')}</a></li>`
        )
        .join('')}</ul>
    </section>`,
};
