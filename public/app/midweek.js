'use strict';
/* უბნების მენეჯერი — შუა კვირის შეხვედრის განრიგი. ინახება settings.midweek-ში (იხ. src/midweek.js); გვერდის ლოგიკა
   საერთოა „საგუშაგო განრიგთან“ — app/weekplan.js. */

const mwPage = weekPage({
  key: 'midweek',
  pre: 'mw',
  M: Ubnebi.midweek,
  title: () => _t('შუა კვირის შეხვედრა'),
  rows: (w) => {
    const L = Ubnebi.midweek.LABEL();
    const min = (n) => `${n} ${_t('წთ')}`;
    const one = (id, sec, label, o) => ({ id, sec, type: id, fields: [id], need: 1, label, ...o });
    return [
      one('chairman', '', L.chairman),
      one('openPrayer', '', L.openPrayer),
      { id: 'mics', sec: '', type: 'mics', fields: ['mic1', 'mic2'], need: 2, label: L.mics },
      one('talk', 'treasures', L.talk, { sub: min(10) }),
      one('digging', 'treasures', L.digging, { sub: min(10) }),
      one('reading', 'treasures', L.reading),
      // წყვილი ან ერთი ადამიანი, დებიც და ძმებიც
      ...w.ministry.map((m, i) => ({ id: `ministry.${i}`, sec: 'ministry', type: 'ministry', fields: [`ministry.${i}.a`, `ministry.${i}.b`], need: 1, all: true, label: _t('{n}. დავალება', { n: i + 1 }), sub: min(m.min), min: m.min, del: w.ministry.length > 1 })),
      ...w.living.map((l, i) => ({ id: `living.${i}`, sec: 'living', type: 'living', fields: [`living.${i}.assignee`], need: 1, label: w.living.length > 1 ? _t('{n}. მოხსენება', { n: i + 1 }) : L.talk, sub: min(l.min), min: l.min, del: w.living.length > 1 })),
      one('conductor', 'living', L.conductor),
      one('reader', 'living', L.reader),
      one('closePrayer', 'living', L.closePrayer),
    ];
  },
  sections: (w) => {
    const M = Ubnebi.midweek;
    const S = M.SECTION();
    return [
      { key: '', title: '', col: 0 },
      { key: 'treasures', title: S.treasures, col: 0 },
      { key: 'ministry', title: S.ministry, col: 1, add: w.ministry.length < M.MAX_MINISTRY ? _t('დავალების დამატება') : '' },
      { key: 'living', title: S.living, col: 1, add: w.living.length < M.MAX_LIVING ? _t('მოხსენების დამატება') : '' },
    ];
  },
  add: (w, sec) => (sec === 'ministry' ? Ubnebi.midweek.addMinistry(w) : Ubnebi.midweek.addLiving(w)),
  del: (w, id) => {
    const [part, i] = id.split('.');
    return part === 'ministry' ? Ubnebi.midweek.removeMinistry(w, +i) : Ubnebi.midweek.removeLiving(w, +i);
  },
  setMin: (w, id, n) => Ubnebi.midweek.setVal(w, `${id}.min`, Math.max(1, n)),
  paper: (p) => Views.midweek.paper(mwPaperModel(p)),
});
const mwCanEdit = mwPage.canEdit;
const mwPeriod = mwPage.period;
const mwQueued = mwPage.queued;
const renderMidweek = mwPage.render;
const midweekActions = mwPage.actions;

function mwPaperModel(p) {
  const M = Ubnebi.midweek;
  const weeks = p.weeks.map((w, i) => ({ span: M.weekSpan(M.dateOf(p, i)), v: w }));
  return {
    title: _t('შუა კვირის შეხვედრა'),
    congregationName: state.settings.congregationName || '',
    range: weeks.length ? `${M.longDate(weeks[0].span.from)} – ${M.longDate(weeks[weeks.length - 1].span.to)}` : '',
    layout: weeks.length > 5 ? 'grid' : 'rows',
    weeks,
  };
}
