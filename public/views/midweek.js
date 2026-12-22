'use strict';
/* უბნების მენეჯერი — იერსახე: შუა კვირის შეხვედრის დასაბეჭდი ფურცელი. გვერდი: views/weekplan.js; model-ს app/midweek.js ადგენს. */

Views.midweek = {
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
};
