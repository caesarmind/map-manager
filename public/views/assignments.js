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

  /** გაცემის ფორმა. m = { members: [აქტიური წევრი { id, name, activeCount }], today, dueAt (ნაგულისხმევი ვადა) } */
  assignForm: (m) => `<form id="assignForm" class="form">
      ${m.cardLost ? `<div class="notification notification--warning">${ico('alert')}<div class="notification__body">${_t('ამ უბნის ქაღალდის ბარათი დაკარგულია. გაცემის შემდეგ რუკა ტელეფონზე გაუგზავნეთ, ან ჯერ ბარათი დაბეჭდეთ.')}</div></div>` : ''}
      <label>${_t('წევრი')} *<select name="memberId" required><option value="">${_t('— აირჩიეთ წევრი —')}</option>${m.members
        .map(
          (mb) =>
            `<option value="${mb.id}">${esc(mb.name)}${mb.activeCount ? ` (${_t('უკვე აქვს {n} უბანი', { n: mb.activeCount })})` : ''}</option>`
        )
        .join('')}</select></label>
      <div class="row2">
        <label>${_t('გაცემის თარიღი')} *<input type="date" name="assignedAt" value="${m.today}" required></label>
        <label>${_t('დაბრუნების ვადა')} *<input type="date" name="dueAt" value="${m.dueAt}" required></label>
      </div>
      <label>${_t('შენიშვნა')}<input name="notes" placeholder="${_t('არასავალდებულო')}"></label>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${ico('hand-out')}${_t('გაცემა')}</button></div>
    </form>`,

  /** დაბრუნების ფორმა. m = { a (ჩანაწერი), today } */
  returnForm: (m) => `<form id="returnForm" class="form">
      <p class="line">${ico('user')}<b>${esc(m.a.memberName)}</b> · ${_t('გაცემულია {assigned}, ვადა {due}', { assigned: fmtDate(m.a.assignedAt), due: fmtDate(m.a.dueAt) })}</p>
      <label>${_t('დაბრუნების თარიღი')} *<input type="date" name="returnedAt" value="${m.today}" min="${esc(m.a.assignedAt)}" required></label>
      <label>${_t('შენიშვნა')}<input name="notes" placeholder="${_t('მაგ. სრულად დამუშავდა')}"></label>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${ico('return')}${_t('დაბრუნება')}</button></div>
    </form>`,

  /** სწრაფი არჩევის ფანჯრის შიგთავსი: ძებნა + სია. listHtml = Views.assignments.pickList(...) */
  pickBody: (listHtml) => `<label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="qpSearch" placeholder="${_t('ძებნა: ნომერი, დასახელება, წევრი…')}" autocomplete="off"></label>
      <div id="qpList">${listHtml}</div>`,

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

  /** ისტორიის ჩანაწერის რედაქტირება. m = { a (ჩანაწერი), members: [{ id, name }], hasMember (წევრი ჯერ არსებობს) } */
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
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`;
  },
};
