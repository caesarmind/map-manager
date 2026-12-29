'use strict';
/* უბნების მენეჯერი — იერსახე: გაცემის, დაბრუნების და ჩანაწერის ფორმები, უბნის სწრაფი არჩევა. წესები: views/common.js; model-ს app/assignments.js ადგენს. */

Views.assignments = {
  /** გაცემის შემდეგ — რუკის გაზიარება. m = { t (უბანი current-ით), ready (სურათი მზადაა), canShareFiles, canCopyImage } */
  shareAfter: (m) => `<div class="share-after">
      ${m.t.imageUrl ? `<img class="share-after__img" src="${m.t.imageUrl}" alt="${_t('უბნის სურათი')}">` : ''}
      <p>${_t('უბნის რუკა გაუგზავნეთ მაუწყებელს: {name}. ღილაკი გახსნის „გაზიარების“ ფანჯარას — აირჩიეთ WhatsApp, Viber ან სხვა პროგრამა და მიმღები.', { name: `<b>${esc(m.t.current.memberName)}</b>` })}</p>
      ${
        m.canShareFiles
          ? ''
          : `<p class="muted small">${
              m.canCopyImage
                ? _t('ამ მოწყობილობაზე სურათი ბუფერში დაკოპირდება — მესენჯერში ჩასვით (Ctrl+V).')
                : _t('ამ მოწყობილობაზე სურათი ჩამოიტვირთება და ტექსტი დაკოპირდება — შემდეგ მიამაგრეთ მესენჯერში.')
            }</p>`
      }
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('დახურვა')}</button>${
        m.canCopyImage ? `<button type="button" class="btn" data-action="terr-copy-img" data-id="${m.t.id}"${m.ready ? '' : ' disabled'}>${ico('copy')}${_t('სურათის კოპირება')}</button>` : ''
      }<button type="button" class="btn primary" data-action="terr-share" data-id="${m.t.id}"${m.ready ? '' : ' disabled'}>${ico('send')}${_t('რუკის გაზიარება')}</button></div>
    </div>`,

  /** გაცემა: ჯერ სახელი ძებნით, მერე დადასტურება. m = { cardLost, cardPrint, issue (ხარვეზის ტექსტი), dates (თარიღები თავიდანვე ჩანს), today, dueAt, months, people (Views.assignments.people) } */
  assignForm: (m) => `<form id="assignForm" class="form sp-sheet tp-sheet" novalidate>
      ${m.cardLost ? `<div class="notification notification--warning">${ico('alert')}<div class="notification__body">${_t('ამ უბნის ქაღალდის ბარათი დაკარგულია. გაცემის შემდეგ რუკა ტელეფონზე გაუგზავნეთ, ან ჯერ ბარათი დაბეჭდეთ.')}</div></div>` : ''}
      ${m.cardPrint ? `<div class="notification notification--warning">${ico('print')}<div class="notification__body">${_t('ამ უბნის ქაღალდის ბარათი დასაბეჭდია. გაცემის შემდეგ რუკა ტელეფონზე გაუგზავნეთ, ან ჯერ ბარათი დაბეჭდეთ.')}</div></div>` : ''}
      ${m.issue ? `<div class="notification notification--warning">${ico('alert')}<div class="notification__body">${_t('ხარვეზი: {text}', { text: esc(m.issue) })}</div></div>` : ''}
      <input type="hidden" name="memberId">
      <div id="asgFind">
        <div class="toolbar"><label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="asgSearch" placeholder="${_t('ვის ვაძლევთ? სახელი…')}" autocomplete="off"></label></div>
        <div id="asgPeople">${m.people}</div>
      </div>
      <div id="asgRest" hidden>
        <h3>${_t('ვის')}</h3>
        <div class="sp-seat sp-seat--on"><b id="asgName"></b><button type="button" class="link-btn" id="asgChange">${_t('სხვა სახელი')}</button></div>
        <div class="tp-sum" id="asgSum"${m.dates ? ' hidden' : ''}><span>${_t('გაიცემა დღეს')}<small>${_t('ვადა: {date}', { date: fmtDate(m.dueAt) })} (${_t('{n} თვე', { n: m.months })})</small></span><button type="button" class="link-btn" id="asgDates">${_t('თარიღის შეცვლა')}</button></div>
        <div class="sp-two" id="asgDateBox"${m.dates ? '' : ' hidden'}>
          <label>${_t('გაცემის თარიღი')}<input type="date" name="assignedAt" value="${m.today}" required></label>
          <label>${_t('დაბრუნების ვადა')}<input type="date" name="dueAt" value="${m.dueAt}" required></label>
        </div>
        <label>${_t('შენიშვნა')}<input name="notes" placeholder="${_t('არასავალდებულო')}"></label>
        ${m.cardPrint || m.cardLost ? Views.assignments.cardLock(m.cardLost) : ''}
        <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary"${m.cardPrint || m.cardLost ? ' disabled' : ''}>${Views.assignments.submitLabel(m.cardPrint || m.cardLost)}</button></div>
      </div>
    </form>`,

  /** გაცემის ღილაკის წარწერა; locked — დასაბეჭდი ან დაკარგული ბარათის გამო ჩაკეტილია */
  submitLabel: (locked) => (locked ? `${ico('lock')}${_t('დაბლოკილია')}` : `${ico('hand-out')}${_t('გაცემა')}`),

  /** დასაბეჭდი ან დაკარგული (lost) ბარათი: თავიდან „დაბლოკილია“ მონიშნული, გასაცემად გამცემმა სხვა პასუხი უნდა აირჩიოს */
  cardLock: (lost = false) => `<div class="notification notification--warning" id="asgLock" role="radiogroup" aria-labelledby="asgLockTitle">${ico('lock')}<div class="notification__body">
          <b id="asgLockTitle">${lost ? _t('ბარათი დაკარგულია') : _t('ბარათი დასაბეჭდია')}</b>
          <label class="check"><input type="radio" name="card" value="locked" checked><span>${_t('დაბლოკილია, ჯერ არ გასცეთ')}</span></label>
          ${lost ? `<label class="check"><input type="radio" name="card" value="found"><span>${_t('ბარათი მოიძებნა და იმას ვაძლევ')}</span></label>` : ''}
          <label class="check"><input type="radio" name="card" value="printed"><span>${_t('ახალი ბარათი დაბეჭდილია და იმას ვაძლევ')}</span></label>
          <label class="check"><input type="radio" name="card" value="none"><span>${_t('ბარათის გარეშე ვაძლევ, რუკას ტელეფონზე გავუგზავნი')}</span></label>
        </div></div>`,

  /** ვის შეიძლება მიეცეს. list = [{ id, name, group, has: ['№7', …] }]; first — პირველი მონიშნულია (Enter მას ირჩევს) */
  people: (list, first = false) =>
    list
      .map((p, i) => {
        const more = [p.has.length ? `<span class="c-dueSoon">${_t('უკვე აქვს {list}', { list: esc(p.has.join(', ')) })}</span>` : '', esc(p.group || '')].filter(Boolean).join(' · ');
        return `<button type="button" class="sp-row${first && !i ? ' first' : ''}" data-member="${p.id}"><span class="sp-row__main">${esc(p.name)}${more ? `<small>${more}</small>` : ''}</span></button>`;
      })
      .join('') || `<p class="hint">${_t('ვერავინ მოიძებნა.')}</p>`,

  /** დაბრუნების ფორმა. m = { a (ჩანაწერი), today, t (უბანი current-ით) } */
  returnForm: (m) => `<form id="returnForm" class="form sp-sheet tp-sheet">
      ${Views.territories.who(m.t)}
      <label>${_t('დაბრუნების თარიღი')} *<input type="date" name="returnedAt" value="${m.today}" min="${esc(m.a.assignedAt)}" required></label>
      <label>${_t('შენიშვნა')}<input name="notes" placeholder="${_t('მაგ. სრულად დამუშავდა')}"></label>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${ico('return')}${_t('დაბრუნება')}</button></div>
    </form>`,

  /** სწრაფი არჩევის ფანჯრის შიგთავსი: ძებნა + სია. listHtml = Views.assignments.pickList(...) */
  pickBody: (listHtml) => `<div class="toolbar"><label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="qpSearch" placeholder="${_t('ძებნა: ნომერი, დასახელება, წევრი…')}" autocomplete="off"></label></div>
      <div id="qpList" class="quick-pick">${listHtml}</div>`,

  /**
   * სწრაფი არჩევის სია — ბრენდ-ბუქის ბმულთა ბლოკი.
   * m = { kind: 'assign' | 'return', items: [უბანი; 'return'-ისას current-ით] }
   */
  pickList: (m) => {
    const ret = m.kind === 'return';
    const meta = (t) =>
      ret
        ? `<span class="line">${ico('user')}${esc(t.current.memberName)}</span><span>${_t('ვადა: {date}', { date: fmtDate(t.current.dueAt) })} · ${daysLeftText(t.current.daysLeft)}</span>`
        : t.lastReturnedAt
          ? `${_t('ბოლოს დაბრუნდა: {date}', { date: fmtDate(t.lastReturnedAt) })}${t.lastMemberName ? ' · ' + esc(t.lastMemberName) : ''}`
          : _t('ჯერ არ გაცემულა');
    const action = ret ? `${ico('return')}${_t('დაბრუნება')}` : `${ico('hand-out')}${_t('გაცემა')}`;
    return m.items.length
      ? `<ul class="link-block">${m.items
          .map(
            (t) => `<li class="link-block__item">
              <div class="link-block__main">
                <span class="link-block__title">${esc(terrTitle(t))}</span>
                <div class="link-block__meta">${meta(t)}</div>
              </div>
              <div class="link-block__side"><button class="btn sm primary" data-pick="${t.id}">${action}</button></div>
            </li>`
          )
          .join('')}</ul>`
      : `<p class="empty">${_t('უბანი ვერ მოიძებნა')}</p>`;
  },

  /** ისტორიის ჩანაწერის რედაქტირება. m = { a (ჩანაწერი), members: [{ id, name }], hasMember (წევრი ჯერ არსებობს), del (წაშლის ღილაკიც) } */
  editForm: (m) => {
    const a = m.a;
    return `<form id="asgForm" class="form">
      <label>${_t('წევრი')}<select name="memberId">${
        m.hasMember ? '' : `<option value="${esc(a.memberId || '')}" selected>${esc(a.memberName)} (${_t('წაშლილი წევრი')})</option>`
      }${m.members
        .map((mb) => `<option value="${mb.id}" ${mb.id === a.memberId ? 'selected' : ''}>${esc(mb.name)}</option>`)
        .join('')}</select></label>
      <div class="row3">
        <label>${_t('გაცემა')} *<input type="date" name="assignedAt" value="${esc(a.assignedAt)}" required></label>
        <label>${_t('ვადა')} *<input type="date" name="dueAt" value="${esc(a.dueAt)}" required></label>
        <label>${_t('დაბრუნება')}<input type="date" name="returnedAt" value="${esc(a.returnedAt || '')}"></label>
      </div>
      <p class="hint">${_t('დაბრუნების თარიღი ცარიელი = უბანი ისევ გაცემულია.')}</p>
      <label>${_t('შენიშვნა')}<input name="notes" value="${esc(a.notes || '')}"></label>
      <div class="form-actions">${m.del ? `<button type="button" class="btn danger" data-action="asg-delete" data-id="${a.id}">${_t('წაშლა')}</button>` : ''}<button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`;
  },
};
