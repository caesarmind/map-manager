'use strict';
/* უბნების მენეჯერი — იერსახე: „საგუშაგო განრიგის“ (საჯარო შეხვედრა და „საგუშაგო კოშკის“ შესწავლა) დასაბეჭდი ფურცელი.
   გვერდი: views/weekplan.js; model-ს app/meetings.js ადგენს. */

Views.meetings = {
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
};
