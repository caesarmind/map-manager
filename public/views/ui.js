'use strict';
/* უბნების მენეჯერი — იერსახე: შეტყობინება (toast), მოდალი, დადასტურება, ლაითბოქსი, ქვედა ზოლი. წესები: views/common.js. */

/** შეტყობინების შიგთავსი: ხატულა და ცარიელი span (ტექსტს ლოგიკა textContent-ით სვამს). */
Views.toast = (icon) => `${ico(icon)}<span></span>`;

/** მოდალის ჩარჩო. m = { title, body (მზა HTML), wide, extra (ღილაკი დახურვის გვერდით) } */
Views.modal = (m) => `<div class="overlay${m.side ? ' overlay--side' : ''}"><div class="modal ${m.wide ? 'wide' : ''}" role="dialog" aria-modal="${!m.side}">
      <div class="modal-head"><h2>${esc(m.title)}</h2>${m.extra || ''}<button class="icon-btn" data-close aria-label="${_t('დახურვა')}">${ico('close')}</button></div>
      <div class="modal-body">${m.body}</div></div></div>`;

/** დადასტურების მოდალის შიგთავსი. m = { text, okLabel, noLabel, danger } */
Views.confirmBody = (m) =>
  `<p>${esc(m.text)}</p><div class="form-actions"><button class="btn" id="cfNo">${esc(m.noLabel || _t('გაუქმება'))}</button><button class="btn ${m.danger ? 'danger' : 'primary'}" id="cfYes">${esc(m.okLabel)}</button></div>`;

/** ლაითბოქსის შიგთავსი. m = { src, caption, touch (სენსორული ეკრანი) } */
Views.lightbox = (m) => `<div class="lb-bar">
      <span class="lb-caption">${esc(m.caption)}</span>
      <span class="lb-tools">
        <button class="lb-btn" data-lb="out" aria-label="${_t('დაშორება')}">${ico('zoom-out')}</button>
        <button class="lb-btn lb-level" data-lb="reset" title="${_t('საწყისი ზომა')}">100%</button>
        <button class="lb-btn" data-lb="in" aria-label="${_t('დაახლოება')}">${ico('zoom-in')}</button>
        <button class="lb-btn" data-lb="close" aria-label="${_t('დახურვა')}">${ico('close')}</button>
      </span>
    </div>
    <img class="lb-img" src="${m.src}" alt="${esc(m.caption)}" draggable="false">
    <div class="lb-hint">${m.touch ? _t('შეეხეთ სურათს დასაახლოებლად · ორი თითით — მასშტაბი') : _t('დააწკაპუნეთ სურათზე დასაახლოებლად · გადაათრიეთ გადასაადგილებლად · Esc — დახურვა')}</div>`;

/** ქვედა ზოლის ტექსტი. m = { name (კრება), app (APP), build } */
Views.footerText = (m) => `${_t('კრების მენეჯერი')}${m.name ? ' · ' + esc(m.name) : ''}${appVersionHtml(m.app, m.build)}`;

/** მონაცემები ვერ ჩაიტვირთა (პირველი ჩატვირთვა). m = { title, error } */
Views.slowStart = () => `<p class="empty">${_t('მონაცემები ჯერ არ იხსნება. შეიძლება პროგრამა სხვა ფანჯარაშიც ღიაა: დახურეთ ის, ან სცადეთ თავიდან.')}</p><p style="text-align:center"><button type="button" class="btn" id="slowRetry">${_t('თავიდან ცდა')}</button></p>`;
Views.loadError = (m) => `<p class="empty">${m.title}: ${esc(m.error)}</p>`;

/** ენის არჩევის ფანჯრის შიგთავსი (Hub-ის ბარათები: ზემოთ ენის სახელი ინგლისურად, ქვემოთ — თავისივე ენაზე). m = { langs: {ka:'ქართული',…}, current } */
Views.langPicker = (m) => {
  const EN = { ka: 'Georgian', ru: 'Russian', en: 'English' };
  return `<ul class="lang-grid">${Object.entries(m.langs)
    .map(
      ([k, name]) => `<li><button type="button" class="lang-card" data-lang="${k}" aria-current="${k === m.current}">${k === m.current ? ico('check') : ''}<span><span class="lang-card__label">${esc(EN[k] || k)}</span><span class="lang-card__value" lang="${k}">${esc(name)}</span></span></button></li>`
    )
    .join('')}</ul>`;
};
