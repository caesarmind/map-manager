'use strict';
/* უბნების მენეჯერი — იერსახე: საჯარო შეხვედრისა და „საგუშაგო კოშკის“ შესწავლის განრიგი. წესები: views/common.js; model-ს app/meetings.js ადგენს. */

Views.meetings = {
  /**
   * გვერდი. m = { canEdit, sub, periods: [{ start, label, selected }], brothers: [სახელი], noBrothers,
   *               weeks: [{ i, date ('26/07'), long ('26 ივლისი'), next, v: { ველი: ტექსტი }, clash: Set(ველი) }] | null }
   */
  page: (m) => `
    ${pageHead(
      _t('შეხვედრის განრიგი'),
      m.sub,
      `${m.weeks ? `<button class="btn" data-action="mt-print">${ico('print')}${_t('ბეჭდვა')}</button>
        <button class="btn" data-action="mt-xlsx">${ico('download')}Excel</button>` : ''}
       ${m.canEdit && m.weeks ? `<button class="btn" data-action="mt-period" title="${_t('პირველი თარიღი და კვირების რაოდენობა')}">${ico('calendar')}${_t('პერიოდი')}</button>` : ''}
       ${m.canEdit ? `<button class="btn primary" data-action="mt-new">${ico('plus')}${_t('ახალი პერიოდი')}</button>` : ''}`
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
              ? `<label class="mt-pick">${_t('პერიოდი')}<select id="mtPeriod">${m.periods.map((p) => `<option value="${p.start}"${p.selected ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>`
              : ''
          }
          ${m.canEdit && m.noBrothers ? `<p class="hint">${ico('info')} ${_t('სახელების მინიშნება რომ გამოჩნდეს, მაუწყებლების გვერდზე ძმებს მიუთითეთ „ძმა“.')}</p>` : ''}
          <datalist id="mtBrothers">${m.brothers.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
          <div class="mt-weeks">${m.weeks.map((w) => Views.meetings.week(w, m.canEdit)).join('')}</div>
          ${m.canEdit ? `<p class="hint">${_t('ველში წერისას სიიდან ძმის არჩევა შეიძლება; სხვა კრებიდან მოწვეულის სახელი ხელით ჩაწერეთ. ლოცვა მომხსენებლით ივსება, თუ სხვას არ ჩაწერთ. ყვითელი ველი ნიშნავს, რომ ერთი ძმა იმავე კვირაში ორ დავალებაზეა.')}</p>` : ''}`
    }`,

  /** ერთი ველი: რედაქტირებისას input, სხვა შემთხვევაში ტექსტი. */
  field: (w, f, canEdit, opts = {}) => {
    const v = w.v[f] || '';
    const warn = w.clash.has(f);
    if (!canEdit) return `<span class="mt-val${warn ? ' mt-val--clash' : ''}">${v ? esc(v) : '<span class="muted">—</span>'}</span>`;
    return `<input class="mt-in${warn ? ' mt-in--clash' : ''}${opts.cls ? ` ${opts.cls}` : ''}" type="text" data-mt="${w.i}|${f}" value="${esc(v)}" maxlength="${opts.max || 80}" autocomplete="off"${opts.people === false ? '' : ' list="mtBrothers"'}${opts.numeric ? ' inputmode="numeric"' : ''}${warn ? ` title="${_t('ეს ძმა ამ კვირაში სხვა დავალებაზეც არის')}"` : ''} aria-label="${esc(opts.label || '')}">`;
  },

  week: (w, canEdit) => {
    const L = Ubnebi.meetings.LABEL();
    const F = (f, o) => Views.meetings.field(w, f, canEdit, { label: L[f] || L.mics, ...o });
    return `<section class="mt-week${w.next ? ' mt-week--next' : ''}">
      <div class="mt-date"${w.next ? ` title="${_t('უახლოესი შეხვედრა')}"` : ''}><b>${w.date}</b><span>${esc(w.long)}</span></div>
      <div class="mt-body">
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.chairman}</span>${F('chairman')}</label><label class="mt-f mt-f--song"><span>${L.song}</span>${F('song', { people: false, numeric: true, max: 10 })}</label></div>
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.speaker}</span>${F('speaker')}</label></div>
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.talk}</span>${F('talk', { people: false, max: 160 })}</label></div>
        <div class="mt-line"><label class="mt-f mt-f--grow"><span>${L.conductor}</span>${F('conductor')}</label><label class="mt-f mt-f--grow"><span>${L.reader}</span>${F('reader')}</label></div>
        <div class="mt-line"><div class="mt-f mt-f--grow"><span>${L.mics}</span><span class="mt-pair">${F('mic1', { label: `${L.mics} 1` })}${F('mic2', { label: `${L.mics} 2` })}</span></div><label class="mt-f mt-f--grow"><span>${L.prayer}</span>${F('prayer')}</label></div>
      </div>
    </section>`;
  },

  /**
   * დასაბეჭდი ფურცელი (A4), როგორც კრების ჩვეულებრივი განრიგი.
   * p = { title, congregationName, range, weeks: [{ date, v }] }
   */
  paper: (p) => {
    const L = Ubnebi.meetings.LABEL();
    const kv = (k, v, cls = '') => `<span class="mt-kv${cls ? ` ${cls}` : ''}"><span class="mt-k">${k}:</span> <b>${esc(v || '')}</b></span>`;
    return `<div class="stand-paper mt-paper">
      <h1 class="stand-paper__title">${esc(p.title)}</h1>
      <p class="stand-paper__sub">${p.congregationName ? `${_t('კრება')}: <b>${esc(p.congregationName)}</b> · ` : ''}${esc(p.range)}</p>
      ${p.weeks
        .map(
          (w) => `<div class="mt-pweek">
        <div class="mt-pdate">${w.date}</div>
        <div class="mt-pbody">
          <div class="stand-row mt-pline">${kv(L.chairman, w.v.chairman)}${kv(L.song, w.v.song, 'mt-kv--right')}</div>
          <div class="stand-row mt-pline">${kv(L.speaker, w.v.speaker)}</div>
          <div class="stand-row mt-pline">${kv(L.talk, w.v.talk)}</div>
          <div class="stand-row mt-pline">${kv(L.conductor, w.v.conductor)}${kv(L.reader, w.v.reader, 'mt-kv--right')}</div>
          <div class="stand-row mt-pline">${kv(L.mics, Ubnebi.meetings.micsOf(w.v))}</div>
          <div class="stand-row mt-pline">${kv(L.prayer, w.v.prayer)}</div>
        </div>
      </div>`
        )
        .join('')}
    </div>`;
  },

  /** პერიოდის ფორმა. f = { isNew, start, weeks, max, canDelete } */
  form: (f) => `<form id="mtForm" class="form">
      <div class="form-row">
        <label>${_t('პირველი შეხვედრის თარიღი')}&nbsp;*<input type="date" name="start" required value="${esc(f.start)}"></label>
        <label>${_t('რამდენი კვირა')}<input type="number" name="weeks" min="1" max="${f.max}" step="1" required value="${f.weeks}"></label>
      </div>
      <p class="hint">${_t('შემდეგი შეხვედრები ყოველ მეშვიდე დღეს ითვლება. კვირების შემცირებისას ბოლო კვირების ჩანაწერები იშლება.')}</p>
      <div class="form-actions">
        ${f.canDelete ? `<button type="button" class="btn danger" data-mtf="delete">${ico('trash')}${_t('პერიოდის წაშლა')}</button>` : ''}
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary">${f.isNew ? _t('შექმნა') : _t('შენახვა')}</button>
      </div>
    </form>`,
};
