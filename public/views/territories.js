'use strict';
/* უბნების მენეჯერი — იერსახე: უბნების სია, ბარათები, დეტალები, შენიშვნები, ისტორია, ფორმა. წესები: views/common.js; model-ს app/territories.js ადგენს. */

/* labels = { available, assigned, dueSoon, overdue } — სტატუსის სახელები (ლოგიკა STATUS-იდან ადგენს). */
/** გაუცემელი უბნის ხაზი: „ბოლოს დაბრუნდა: 18.05.2026 · სახელი“ ან „ჯერ არ გაცემულა“. */
/** ნიშანი „ბარათი დაკარგულია“ — ქაღალდის ბარათი აღარ გვაქვს. */
const cardLostText = (t) => _t('ბარათი დაკარგულია ({date}-დან)', { date: fmtDate(t.cardLostAt) });

const lastReturnText = (t) =>
  t.lastReturnedAt
    ? `${_t('ბოლოს დაბრუნდა: {date}', { date: fmtDate(t.lastReturnedAt) })}${t.lastMemberName ? ' · ' + esc(t.lastMemberName) : ''}`
    : _t('ჯერ არ გაცემულა');

Views.territories = {
  /** გვერდის თავი და ხელსაწყოები. m = { count, search, view: 'grid' | 'list' } */
  page: (m) => `
    ${pageHead(
      _t('უბნები'),
      _t('{n} უბანი', { n: m.count }),
      `<a class="btn" href="print.html" title="${_t('ბარათების დახატვა A4-ზე ორ-ორად და ბეჭდვა/PDF; პაკეტური გენერაცია')}">${ico('print')}${_t('ბარათები')}</a>
       <a class="btn" href="card.html?new=1" title="${_t('ბარათის შედგენა უბნის გარეშე — უბანი ბარათიდან შეიქმნება')}">${ico('card')}${_t('ახალი ბარათი')}</a>
       <button class="btn primary" data-action="terr-add">${ico('plus')}${_t('უბნის დამატება')}</button>`
    )}
    <div class="toolbar">
      <label class="search"><span class="sr-only">${_t('ძებნა')}</span>${ico('search')}<input type="search" id="terrSearch" placeholder="${_t('ძებნა: ნომერი, დასახელება, წევრი…')}" value="${esc(m.search)}"></label>
      <span class="tool-group actions" role="group" aria-label="${_t('ხედის ჩვენება')}">
        <button class="btn sm" id="terrViewGrid" aria-pressed="${m.view === 'grid'}" title="${_t('ბარათებად ჩვენება, სურათებით')}">${ico('grid', '', _t('ბარათები'))}</button>
        <button class="btn sm" id="terrViewList" aria-pressed="${m.view === 'list'}" title="${_t('სიად ჩვენება, სურათების გარეშე')}">${ico('list', '', _t('სია'))}</button>
      </span>
    </div>
    <div class="subtabs" id="terrTabs"></div>
    <div id="terrLost"></div>
    <div id="terrList"></div>`,

  /** „ბარათი დაკარგულია“ ჩანართის თავი: რამდენია და ერთად დაბეჭდვა. n = რაოდენობა */
  lostBar: (n) => `<div class="notification notification--warning">${ico('alert')}<div class="notification__body">${_t('ამ უბნების ქაღალდის ბარათი არ გვაქვს: {n}. დაბეჭდეთ ერთად, მერე ნიშანი მოხსენით.', { n })}
      <a class="btn sm" href="print.html?lost=1">${ico('print')}${_t('დაკარგულების დაბეჭდვა')}</a></div></div>`,

  /** ქვეჩანართები მთვლელებით. m = { active, counts: { available, assigned, overdue, all } } */
  tabs: (m) =>
    [
      ['available', _t('გასაცემი')],
      ['assigned', _t('გაცემული')],
      ['overdue', _t('ვადაგადაცილებული')],
      ['all', _t('ყველა')],
      ...(m.counts.lost || m.active === 'lost' ? [['lost', _t('ბარათი დაკარგულია')]] : []),
    ]
      .map(
        ([k, l]) =>
          `<button class="subtab ${m.active === k ? 'active' : ''}" data-tab="${k}">${l} <span class="count">${m.counts[k]}</span></button>`
      )
      .join(''),

  /** გაფილტრული სია. m = { view, items: [უბანი], total (სულ უბანი — ცარიელი ტექსტისთვის), labels } */
  list: (m) =>
    m.items.length
      ? m.view === 'list'
        ? `<ul class="link-block">${m.items.map((t) => Views.territories.row(t, m.labels)).join('')}</ul>`
        : `<div class="grid">${m.items.map((t) => Views.territories.card(t, m.labels)).join('')}</div>`
      : `<p class="empty">${
          m.total ? _t('უბნები ვერ მოიძებნა') : _t('ჯერ არცერთი უბანი არ არის დამატებული. დააჭირეთ „+ უბნის დამატება“.')
        }</p>`,

  /** გაცემა / დაბრუნება ღილაკი (სიისა და ბარათისთვის). */
  mainBtn: (t) =>
    t.current
      ? `<button class="btn sm primary" data-action="return" data-id="${t.current.id}">${ico('return')}${_t('დაბრუნება')}</button>`
      : `<button class="btn sm primary" data-action="assign" data-id="${t.id}">${ico('hand-out')}${_t('გაცემა')}</button>`,

  /** სიის ერთი სტრიქონი — ბრენდ-ბუქის ბმულთა ბლოკი. t = უბანი current-ით */
  row: (t, labels) => {
    const c = t.current;
    return `<li class="link-block__item">
    <div class="link-block__main">
      <a class="link-block__title" href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a>
      <div class="link-block__meta ${c ? 'link-block__meta--strong' : ''}">
        ${
          c
            ? `<span class="line">${ico('user')}${esc(c.memberName)}</span><span>${_t('ვადა: {date}', { date: fmtDate(c.dueAt) })} · ${daysLeftText(c.daysLeft)}</span>`
            : `<span>${lastReturnText(t)}</span>`
        }
        ${t.geometry ? '' : `<span class="line">${ico('alert')}${_t('რუკაზე საზღვარი არ არის')}</span>`}
        ${t.cardLostAt ? `<span class="line card-lost">${ico('alert')}${cardLostText(t)}</span>` : ''}
      </div>
    </div>
    <div class="link-block__side">
      <span class="status-pill ${t.status}">${labels[t.status]}</span>
      <span class="tool-group actions">
        ${Views.territories.mainBtn(t)}
        <button class="btn sm" data-action="terr-show" data-id="${t.id}">${_t('დეტალები')}</button>
        <button class="btn sm" data-action="terr-map" data-id="${t.id}" title="${_t('რუკაზე ნახვა')}">${ico('map', '', _t('რუკაზე'))}</button>
      </span>
    </div>
  </li>`;
  },

  /** ბარათი სურათით. t = უბანი current-ით */
  card: (t, labels) => {
    const c = t.current;
    return `<div class="card terr-card st-${t.status}">
    <div class="thumb" data-action="terr-show" data-id="${t.id}">${
      t.imageUrl ? `<img src="${t.imageUrl}" alt="" loading="lazy">` : `<span class="thumb-ph">${ico('map')}</span>`
    }</div>
    <div class="card-body">
      <div class="card-title"><a href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a></div>
      <span class="status-pill ${t.status}">${labels[t.status]}</span>
      ${
        c
          ? `<div class="small line">${ico('user')}${esc(c.memberName)}</div><div class="small c-${t.status}">${_t('ვადა: {date}', { date: fmtDate(c.dueAt) })} · ${daysLeftText(c.daysLeft)}</div>`
          : `<div class="small muted">${lastReturnText(t)}</div>`
      }
      ${t.geometry ? '' : `<div class="small muted line">${ico('alert')}${_t('რუკაზე საზღვარი არ არის')}</div>`}
      ${t.cardLostAt ? `<div class="small line card-lost">${ico('alert')}${cardLostText(t)}</div>` : ''}
      <div class="btn-row">
        ${Views.territories.mainBtn(t)}
        <button class="btn sm" data-action="terr-show" data-id="${t.id}">${_t('დეტალები')}</button>
        <button class="btn sm" data-action="terr-map" data-id="${t.id}" title="${_t('რუკაზე ნახვა')}">${ico('map', '', _t('რუკაზე'))}</button>
      </div>
    </div></div>`;
  },

  /**
   * დეტალების ფანჯრის შიგთავსი.
   * m = { t (უბანი current-ით), statusLabel, send (Views.sendMenu-ის model ან null), notes (Views.territories.notes-ის model), history: [ჩანაწერი] }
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
        ${t.cardLostAt ? `<p class="small line card-lost">${ico('alert')}${cardLostText(t)}</p>` : ''}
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
              ? `<button class="btn" data-action="terr-map" data-id="${t.id}">${ico('map')}${_t('რუკაზე')}</button>
                 <button class="btn" data-action="terr-geom" data-id="${t.id}">${ico('pen-tool')}${_t('საზღვრის რედაქტირება')}</button>`
              : `<button class="btn" data-action="terr-geom" data-id="${t.id}">${ico('pen-tool')}${_t('საზღვრის დახაზვა')}</button>`
          }
          <a class="btn" href="card.html?t=${t.id}" title="${_t('უბნის ბარათის რედაქტორი — ჩარჩო, ნახაზები, QR, ამობეჭდვა')}">${ico('card')}${_t('ბარათი')}${t.hasCard ? ico('check') : ''}</a>
          <button class="btn" data-action="terr-card-lost" data-id="${t.id}" title="${_t('ქაღალდის ბარათი არ გვაქვს — დასაბეჭდია')}">${ico(t.cardLostAt ? 'check' : 'alert')}${t.cardLostAt ? _t('ბარათი გვაქვს') : _t('ბარათი დაკარგულია')}</button>
          <button class="btn" data-action="terr-edit" data-id="${t.id}">${ico('edit')}${_t('რედაქტირება')}</button>
          <button class="btn danger" data-action="terr-delete" data-id="${t.id}">${ico('trash')}${_t('წაშლა')}</button>
        </div>
      </div>
    </div>
    <h3>${_t('შენიშვნები და ხარვეზები რუკაზე')}</h3>
    ${Views.territories.notes(m.notes)}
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

  /** უბანზე მიბმული შენიშვნები. items = [{ note, icon (სახეობის იკონი) }] */
  notes: (items) => {
    const rows = items
      .map(({ note: n, icon }) => `<li class="note-row${n.resolvedAt ? ' done' : ''}">
        <span class="note-pin ${n.type}${n.resolvedAt ? ' done' : ''}">${ico(n.resolvedAt ? 'check' : icon)}</span>
        <span class="note-row-text">${esc(n.text)}<span class="muted small"> · ${fmtDate(
          String(n.createdAt).slice(0, 10)
        )}</span></span>
        <span class="nowrap">
          <button class="icon-btn" data-action="note-show" data-id="${n.id}" title="${_t('რუკაზე ჩვენება')}">${ico('map', '', _t('რუკაზე ჩვენება'))}</button>
          <button class="icon-btn" data-action="note-edit" data-id="${n.id}" title="${_t('რედაქტირება')}">${ico('edit', '', _t('რედაქტირება'))}</button>
          <button class="icon-btn" data-action="note-delete" data-id="${n.id}" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button>
        </span>
      </li>`)
      .join('');
    return `${items.length ? `<ul class="note-list">${rows}</ul>` : `<p class="empty">${_t('ხარვეზები და შენიშვნები არ არის')}</p>`}
    <div class="btn-row">
      <button class="btn sm" data-action="note-add" data-id="issue">${ico('alert')}${_t('საზღვრის ხარვეზის მონიშვნა')}</button>
      <button class="btn sm" data-action="note-add" data-id="info">${ico('info')}${_t('შენიშვნის დამატება')}</button>
    </div>`;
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
      <label class="check"><input type="checkbox" name="cardLost" value="1"${t && t.cardLostAt ? ' checked' : ''}> ${_t('ბარათი დაკარგულია')}<span class="small muted"> — ${_t('ქაღალდის ბარათი არ გვაქვს — დასაბეჭდია')}</span></label>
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
