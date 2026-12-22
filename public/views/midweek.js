'use strict';
/* უბნების მენეჯერი — იერსახე: შუა კვირის შეხვედრის განრიგი. წესები: views/common.js; model-ს app/midweek.js ადგენს. */

Views.midweek = {
  page: (m) => `
    ${pageHead(
      _t('შუა კვირის შეხვედრა'),
      m.sub,
      `${m.weeks ? `<button class="btn" data-action="mw-print">${ico('print')}${_t('ბეჭდვა')}</button>
        <button class="btn" data-action="mw-xlsx">${ico('download')}Excel</button>` : ''}
       ${m.canEdit && m.weeks ? `<button class="btn" data-action="mw-period" title="${_t('პირველი თარიღი და კვირების რაოდენობა')}">${ico('calendar')}${_t('პერიოდი')}</button>` : ''}
       ${m.canEdit ? `<button class="btn primary" data-action="mw-new">${ico('plus')}${_t('ახალი პერიოდი')}</button>` : ''}`
    )}
    ${
      !m.weeks
        ? `<div class="notification notification--info">${ico('info')}<div class="notification__body">${
            m.canEdit
              ? _t('განრიგი ჯერ არ არის. დააჭირეთ „ახალ პერიოდს“, მიუთითეთ პირველი შეხვედრის თარიღი და კვირების რაოდენობა.')
              : _t('განრიგი ჯერ არ არის შედგენილი.')
          }</div></div>`
        : `${
            m.periods.length > 1
              ? `<label class="mt-pick">${_t('პერიოდი')}<select id="mwPeriod">${m.periods.map((p) => `<option value="${p.start}"${p.selected ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>`
              : ''
          }
          ${m.canEdit && m.noBrothers ? `<p class="hint">${ico('info')} ${_t('სახელების მინიშნება რომ გამოჩნდეს, მაუწყებლების გვერდზე ძმებს მიუთითეთ „ძმა“.')}</p>` : ''}
          <datalist id="mwBrothers">${m.brothers.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
          <datalist id="mwAll">${m.all.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
          <div class="mt-weeks">${m.weeks.map((w) => Views.midweek.week(w, m.canEdit)).join('')}</div>
          ${m.canEdit ? `<p class="hint">${_t('ველში წერისას სიიდან სახელის არჩევა შეიძლება. ყვითელი ველი ნიშნავს, რომ ერთი ადამიანი იმავე კვირაში ორ დავალებაზეა. „მსახურების" სექციაში დები და ძმები, სხვაგან მხოლოდ ძმები.')}</p>` : ''}`
    }`,

  field: (w, key, canEdit, opts = {}) => {
    const v = typeof opts.value !== 'undefined' ? opts.value : (w.v[key] || '');
    const warn = w.clash.has(key);
    if (!canEdit) return `<span class="mt-val${warn ? ' mt-val--clash' : ''}">${v ? esc(String(v)) : '<span class="muted">—</span>'}</span>`;
    return `<input class="mt-in${warn ? ' mt-in--clash' : ''}${opts.cls ? ` ${opts.cls}` : ''}" type="text" data-mw="${opts.mw || `${w.i}|${key}`}" value="${esc(String(v))}" maxlength="${opts.max || 80}" autocomplete="off"${'list' in opts ? (opts.list ? ` list="${opts.list}"` : '') : ' list="mwBrothers"'}${opts.numeric ? ' inputmode="numeric"' : ''}${warn ? ` title="${_t('ეს ადამიანი ამ კვირაში სხვა დავალებაზეც არის')}"` : ''} aria-label="${esc(opts.label || '')}" style="${opts.width ? `width:${opts.width}` : ''}">`;
  },

  week: (w, canEdit) => {
    const L = Ubnebi.midweek.LABEL();
    const S = Ubnebi.midweek.SECTION();
    const F = (key, o) => Views.midweek.field(w, key, canEdit, { label: L[key] || '', ...o });
    return `<section class="mt-week mw-week${w.next ? ' mt-week--next' : ''}">
      <div class="mt-date"${w.next ? ` title="${_t('უახლოესი შეხვედრა')}"` : ''}><b>${w.date}</b><span>${esc(w.long)}</span></div>
      <div class="mt-body">
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.chairman}</span>${F('chairman')}</label><label class="mt-f mt-f--grow"><span>${L.openPrayer}</span>${F('openPrayer')}</label></div>
        <div class="mt-line"><div class="mt-f mt-f--grow"><span>${L.mics}</span><span class="mt-pair">${F('mic1', { label: `${L.mics} 1` })}${F('mic2', { label: `${L.mics} 2` })}</span></div></div>

        <div class="mw-section mw-section--treasures"><span class="mw-section__title">${S.treasures}</span></div>
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.talk} · 10 ${_t('წთ')}</span>${F('talk')}</label></div>
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.digging} · 10 ${_t('წთ')}</span>${F('digging')}</label></div>
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.reading}</span>${F('reading')}</label></div>

        <div class="mw-section mw-section--ministry"><span class="mw-section__title">${S.ministry}</span></div>
        ${w.v.ministry.map((m, mi) => `<div class="mt-line mw-ministry-line">
          <label class="mt-f" style="flex:0 0 4rem"><span>${_t('წთ')}</span>${Views.midweek.field(w, `ministry.${mi}.min`, canEdit, { mw: `${w.i}|ministry|${mi}|min`, value: m.min, numeric: true, max: 3, width: '3.6rem', list: '', label: _t('წთ') })}</label>
          <label class="mt-f mt-f--grow"><span>${_t('პირველი')}</span>${Views.midweek.field(w, `ministry.${mi}.a`, canEdit, { mw: `${w.i}|ministry|${mi}|a`, value: m.a, list: 'mwAll', label: _t('პირველი') })}</label>
          <label class="mt-f mt-f--grow"><span>${_t('მეორე')}</span>${Views.midweek.field(w, `ministry.${mi}.b`, canEdit, { mw: `${w.i}|ministry|${mi}|b`, value: m.b, list: 'mwAll', label: _t('მეორე') })}</label>
          ${canEdit ? `<button type="button" class="mw-rm" data-mwa="rmMin|${w.i}|${mi}" title="${_t('სტრიქონის წაშლა')}">${ico('trash')}</button>` : ''}
        </div>`).join('')}
        ${canEdit ? `<button type="button" class="btn btn--sm mw-add" data-mwa="addMin|${w.i}">${ico('plus')}${_t('სტრიქონი')}</button>` : ''}

        <div class="mw-section mw-section--living"><span class="mw-section__title">${S.living}</span></div>
        ${w.v.living.map((l, li) => `<div class="mt-line mw-living-line">
          <label class="mt-f" style="flex:0 0 4rem"><span>${_t('წთ')}</span>${Views.midweek.field(w, `living.${li}.min`, canEdit, { mw: `${w.i}|living|${li}|min`, value: l.min, numeric: true, max: 3, width: '3.6rem', list: '', label: _t('წთ') })}</label>
          <label class="mt-f mt-f--grow"><span>${_t('მომხსენებელი')}</span>${Views.midweek.field(w, `living.${li}`, canEdit, { mw: `${w.i}|living|${li}|assignee`, value: l.assignee, label: _t('მომხსენებელი') })}</label>
          ${canEdit ? `<button type="button" class="mw-rm" data-mwa="rmLiv|${w.i}|${li}" title="${_t('სტრიქონის წაშლა')}">${ico('trash')}</button>` : ''}
        </div>`).join('')}
        ${canEdit ? `<button type="button" class="btn btn--sm mw-add" data-mwa="addLiv|${w.i}">${ico('plus')}${_t('სტრიქონი')}</button>` : ''}

        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.conductor}</span>${F('conductor')}</label><label class="mt-f mt-f--grow"><span>${L.reader}</span>${F('reader')}</label></div>
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.closePrayer}</span>${F('closePrayer')}</label></div>
      </div>
    </section>`;
  },

  /** ბეჭდვა Word-ის ნიმუშებით: 5 კვირამდე — თითო კვირა ერთ ზოლად, ფერადი სექციებით; მეტი — ორ სვეტად, ნაცრისფერი სექციებით. */
  paper: (p) => {
    const S = Ubnebi.midweek.SECTION();
    const min = _t('წთ');
    const val = (v, it) => (v ? `<span class="mwp-v${it ? ' mwp-v--it' : ''}">${esc(v)}</span>` : '<span class="mwp-v">—</span>');
    const row = (k, v, o = {}) => `<div class="stand-row mwp-row${o.cls ? ` ${o.cls}` : ''}"><b class="mwp-k${o.kit ? ' mwp-v--it' : ''}">${k}:</b>${val(v, o.it)}</div>`;
    const bar = (key, text) => `<div class="stand-row mwp-bar mwp-bar--${key}">${text}</div>`;
    const w30 = (v) => (p.layout === 'grid' ? row(`30 ${min} ${_t('წამყვანი')}`, v.conductor) : row(`30 ${min}`, v.conductor ? `${_t('წამყვანი')}: ${v.conductor}` : ''));
    const parts = (v) => ({
      top: [row(_t('ლოცვა'), v.openPrayer), row(L().chairman, v.chairman), row(_t('მიკროფონი'), Ubnebi.midweek.micsOf(v))].join(''),
      treasures: [bar('treasures', S.treasures), row(`● 10 ${min}`, v.talk, { it: true }), row(`● 10 ${min}`, v.digging), row(L().reading, v.reading)].join(''),
      ministry: [bar('ministry', S.ministry), ...v.ministry.map((m) => row(`${m.min} ${min}`, Ubnebi.midweek.ministryOf(m)))].join(''),
      living: [
        bar('living', S.living),
        ...v.living.map((l) => row(`${l.min} ${min}`, l.assignee)),
        w30(v),
        row(L().reader, v.reader, { cls: 'mwp-row--in', it: true, kit: true }),
        row(_t('ბოლო ლოცვა'), v.closePrayer),
      ].join(''),
    });
    const L = () => Ubnebi.midweek.LABEL();
    const week = (w) => {
      const x = parts(w.v);
      if (p.layout === 'grid') return `<div class="mwp-card"><div class="mwp-head">${esc(w.span.label)}</div>${x.top}${x.treasures}${x.ministry}${x.living}</div>`;
      const [a, b] = w.span.label.split('–');
      return `<div class="mwp-wk"><div class="mwp-date"><b>${esc(a)}</b><span>–</span><b>${esc(b)}</b></div><div class="mwp-col">${x.top}${x.treasures}</div><div class="mwp-col">${x.ministry}${x.living}</div></div>`;
    };
    return `<div class="stand-paper mw-paper mw-paper--${p.layout}">
      <h1 class="stand-paper__title">${esc(p.title)}</h1>
      <div class="mwp-sub"><span>${p.congregationName ? `<b>${esc(p.congregationName)}</b>` : ''}</span><span>${esc(p.range)}</span></div>
      <div class="mwp-weeks">${p.weeks.map(week).join('')}</div>
    </div>`;
  },

  form: (f) => `<form id="mwForm" class="form">
      <div class="form-row">
        <label>${_t('პირველი შეხვედრის თარიღი')}&nbsp;*<input type="date" name="start" required value="${esc(f.start)}"></label>
        <label>${_t('რამდენი კვირა')}<input type="number" name="weeks" min="1" max="${f.max}" step="1" required value="${f.weeks}"></label>
      </div>
      <p class="hint">${_t('შემდეგი შეხვედრები ყოველ მეშვიდე დღეს ითვლება. კვირების შემცირებისას ბოლო კვირების ჩანაწერები იშლება.')}</p>
      <div class="form-actions">
        ${f.canDelete ? `<button type="button" class="btn danger" data-mwf="delete">${ico('trash')}${_t('პერიოდის წაშლა')}</button>` : ''}
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary">${f.isNew ? _t('შექმნა') : _t('შენახვა')}</button>
      </div>
    </form>`,
};
