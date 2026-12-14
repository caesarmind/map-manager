'use strict';
/* უბნების მენეჯერი — იერსახე: რუკა (ლეგენდა, უბნის ამომხტარი ფანჯრები, უბნების სია, ხელსაწყოთა ზოლი). წესები: views/common.js. */

Views.map = {
  /** რუკის ლეგენდა. statuses = [{ key, label }] — სტატუსები რიგით. */
  legend: (statuses) =>
    statuses.map((s) => `<span><i class="${s.key}"></i>${s.label}</span>`).join('') +
    `<span><i class="cong-swatch"></i>${_t('კრების ტერიტორია')}</span>`,

  /**
   * ერთი უბნის ამომხტარი ფანჯარა.
   * m = { territory (უბანი current-ით), statusLabel, openIssues (ღია ხარვეზების რაოდენობა საზღვარში) }
   */
  popup: (m) => {
    const t = m.territory;
    const c = t.current;
    return `<div class="popup">
    <div class="popup-head">
      <span class="popup-title">${esc(terrTitle(t))}</span>
      <span class="status-pill ${t.status}">${m.statusLabel}</span>
    </div>
    ${
      c
        ? `<div class="popup-line">${ico('user')}${esc(c.memberName)}</div><div class="popup-line c-${t.status}">${_t('ვადა: {date}', { date: fmtDate(c.dueAt) })} · ${daysLeftText(c.daysLeft)}</div>`
        : `<div class="popup-line muted">${t.lastReturnedAt ? _t('ბოლოს დაბრუნდა {date}', { date: fmtDate(t.lastReturnedAt) }) : _t('ჯერ არ გაცემულა')}</div>`
    }
    ${
      m.openIssues
        ? `<div class="popup-line c-overdue">${ico('alert')}${_t('{n} ხარვეზი საზღვარში', {
            n: m.openIssues,
          })}</div>`
        : ''
    }
    <button class="btn sm primary popup-cta" data-action="terr-show" data-id="${t.id}">${_t('დეტალები')}</button>
  </div>`;
  },

  /** ერთი საზღვრის მქონე რამდენიმე უბნის (ერთი შენობა) საერთო ფანჯარა. rows = [{ territory, statusLabel }] */
  stackPopup: (rows) => `<div class="popup">
    <div class="popup-head"><span class="popup-title">${_t('{n} უბანი ერთ შენობაში', { n: rows.length })}</span></div>
    ${rows
      .map(({ territory: t, statusLabel }) => {
        const c = t.current;
        return `<div class="popup-row">
          <a href="#" data-action="terr-show" data-id="${t.id}"><b>${esc(terrTitle(t))}</b></a>
          <span class="status-pill ${t.status}">${statusLabel}</span>
          ${c ? `<div class="popup-line small">${ico('user')}${esc(c.memberName)} · ${_t('ვადა {date}', { date: fmtDate(c.dueAt) })}</div>` : ''}
        </div>`;
      })
      .join('')}
  </div>`,

  /** უბნის ასარჩევი სია (#mapSel-ის option-ები). territories = [უბანი] */
  selectOptions: (territories) =>
    `<option value="">${_t('— აირჩიეთ უბანი —')}</option>` +
    territories
      .map((t) => `<option value="${t.id}">${esc(terrTitle(t))}${t.geometry ? '' : ` — ${_t('რუკაზე არ არის')}`}</option>`)
      .join(''),

  /** „შენახვა“ ღილაკის შიგთავსი; n — დახაზული ნაწილების რაოდენობა. */
  saveLabel: (n) => `${ico('save')}${_t('შენახვა')}${n > 1 ? ` (${n})` : ''}`,
};
