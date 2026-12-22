'use strict';
/* უბნების მენეჯერი — „საგუშაგო განრიგი“: საჯარო შეხვედრა და „საგუშაგო კოშკის“ შესწავლა. ინახება settings.meetings-ში
   (იხ. src/meetings.js); გვერდის ლოგიკა საერთოა შუა კვირასთან — app/weekplan.js. */

const mtPage = weekPage({
  key: 'meetings',
  pre: 'mt',
  M: Ubnebi.meetings,
  title: () => _t('საგუშაგო განრიგი'),
  rows: () => {
    const L = Ubnebi.meetings.LABEL();
    const one = (id, sec, label, o) => ({ id, sec, type: id, fields: [id], need: 1, label, ...o });
    return [
      one('chairman', 'talk', L.chairman),
      one('speaker', 'talk', L.speaker),
      one('talk', 'talk', _t('თემა'), { kind: 'text' }),
      one('song', 'talk', L.song, { kind: 'num' }),
      one('conductor', 'tower', _t('წამყვანი')),
      one('reader', 'tower', L.reader),
      { id: 'mics', sec: '', type: 'mics', fields: ['mic1', 'mic2'], need: 2, label: L.mics },
      one('prayer', '', L.prayer),
    ];
  },
  sections: () => [{ key: 'talk', title: _t('საჯარო მოხსენება'), col: 0 }, { key: 'tower', title: Ubnebi.meetings.LABEL().conductor, col: 1 }, { key: '', title: '', col: 1 }],
  // მომხსენებლის შეცვლისას ლოცვა მას მიჰყვება, თუ ცარიელია ან წინა მომხსენებელი ეწერა
  fix: (week, old, field) => (field === 'speaker' && (!old.prayer || old.prayer === old.speaker) ? { ...week, prayer: week.speaker } : week),
  paper: (p) => Views.meetings.paper(mtPaperModel(p)),
});
const mtCanEdit = mtPage.canEdit;
const mtPeriod = mtPage.period;
const mtQueued = mtPage.queued;
const renderMeetings = mtPage.render;
const meetingActions = mtPage.actions;

function mtPaperModel(p) {
  const M = Ubnebi.meetings;
  return {
    title: M.DEFAULT_TITLE(),
    congregationName: state.settings.congregationName || '',
    range: M.rangeLabel(p, true),
    weeks: p.weeks.map((w, i) => ({ date: M.slashDate(M.dateOf(p, i)), v: w })),
  };
}
