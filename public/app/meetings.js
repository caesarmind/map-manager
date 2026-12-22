'use strict';
/* უბნების მენეჯერი — საჯარო შეხვედრისა და „საგუშაგო კოშკის“ შესწავლის განრიგი: გვერდი, პერიოდები, ბეჭდვა, Excel.
   განრიგი ხელით ივსება (ავტომატური განაწილება არ არის) და ინახება settings.meetings-ში (იხ. src/meetings.js). */

const mtCfg = () => state.settings.meetings || { periods: [] };
/** განრიგს ცვლის ის, ვინც მაუწყებლებს ან პარამეტრებს მართავს (როგორც დალაგების გრაფიკს). */
const mtCanEdit = () => !isViewer() && can('meetings');
let mtSel = null; // გახსნილი პერიოდის პირველი თარიღი

function mtPeriod() {
  const M = Ubnebi.meetings;
  const list = M.periodsOf(mtCfg());
  if (!list.some((p) => p.start === mtSel)) mtSel = M.current(mtCfg(), Ubnebi.dates.localDate());
  return list.find((p) => p.start === mtSel) || null;
}

/** სიაში მხოლოდ აქტიური ძმები (მაუწყებლების გვერდზე „ძმა“ ნიშნით). */
const mtBrothers = () =>
  state.members
    .filter((m) => m.gender === 'm')
    .map((m) => m.name)
    .sort((a, b) => a.localeCompare(b, 'ka'));

function renderMeetings() {
  const el = $('#view-meetings');
  if (!el) return;
  const M = Ubnebi.meetings;
  const p = mtPeriod();
  const today = Ubnebi.dates.localDate();
  const name = state.settings.congregationName;
  const brothers = mtBrothers();
  // აკრეფა არ უნდა დაიკარგოს: შენახვის შემდეგ გვერდი თავიდან იხატება, ამ დროს კი შეიძლება უკვე შემდეგ ველში წერდნენ
  const a = document.activeElement;
  const keep = a && el.contains(a) && a.dataset.mt ? { key: a.dataset.mt, value: a.value, from: a.selectionStart, to: a.selectionEnd } : null;
  let next = -1;
  if (p) next = p.weeks.findIndex((w, i) => M.dateOf(p, i) >= today);
  el.innerHTML = Views.meetings.page({
    canEdit: mtCanEdit(),
    sub: p ? `${M.rangeLabel(p, true)}${name ? ` · ${esc(name)}` : ''}` : esc(name || ''),
    periods: [...M.periodsOf(mtCfg())].reverse().map((x) => ({ start: x.start, label: M.rangeLabel(x, true), selected: x.start === mtSel })),
    brothers,
    noBrothers: !brothers.length,
    weeks: p ? p.weeks.map((w, i) => ({ i, date: M.slashDate(M.dateOf(p, i)), long: M.longDate(M.dateOf(p, i)), next: i === next, v: w, clash: M.clashes(w) })) : null,
  });
  if (keep) {
    const again = $(`[data-mt="${keep.key}"]`, el);
    if (again) {
      const saved = again.value;
      again.value = keep.value;
      again.focus();
      try {
        again.setSelectionRange(keep.from, keep.to);
      } catch (e) {
        /* */
      }
      // აკრეფილი ჯერ არ შენახულა, მნიშვნელობა კი ფოკუსამდე ჩაიწერა — ველიდან გასვლისას ბრაუზერი change-ს აღარ
      // გაუშვებს (მისთვის არაფერი შეცვლილა). ამიტომ გასვლისას თავად ვინახავთ
      if (keep.value !== saved) {
        const start = mtSel;
        again.addEventListener('blur', () => mtQueued(() => mtInput(again, start)), { once: true });
      }
    }
  }
}

const mtSave = (cfg, msg) => act(() => api('PUT', '/api/settings', { meetings: cfg }), msg);
/* ველები რიგრიგობით ინახება: ყოველი შენახვა მთელ განრიგს წერს, ამიტომ მეორე ველი წინას დასრულებას (და ახალ
   state-ს) ელოდება — თორემ ძველი ასლიდან აწყობილი განრიგი წინა ველს გადაფარავდა */
let mtQueue = Promise.resolve();
const mtQueued = (fn) => (mtQueue = mtQueue.then(() => fn()).catch(() => {}));

/** ველის შეცვლა. მომხსენებლის შეცვლისას ლოცვა მას მიჰყვება, თუ ცარიელია ან წინა მომხსენებელი ეწერა. */
function mtInput(input, start) {
  if (!mtCanEdit()) return;
  const M = Ubnebi.meetings;
  // start — პერიოდი, რომელიც ველის შეცვლისას იყო გახსნილი (რიგში ლოდინისას სხვა პერიოდი შეიძლება გაიხსნას)
  const p = M.periodsOf(mtCfg()).find((x) => x.start === start) || null;
  const [i, f] = String(input.dataset.mt).split('|');
  const old = p && p.weeks[+i];
  if (!old || !M.FIELDS.includes(f)) return;
  const week = M.cleanWeek({ ...old, [f]: input.value });
  if (week[f] === old[f]) return;
  if (f === 'speaker' && (!old.prayer || old.prayer === old.speaker)) week.prayer = week.speaker;
  return mtSave(M.put(mtCfg(), { ...p, weeks: p.weeks.map((w, n) => (n === +i ? week : w)) }));
}

function mtPeriodForm(isNew) {
  const M = Ubnebi.meetings;
  const cur = isNew ? null : mtPeriod();
  const draft = cur || M.nextPeriod(mtCfg(), Ubnebi.dates.localDate());
  openModal({
    title: isNew ? _t('ახალი პერიოდი') : _t('პერიოდი'),
    body: Views.meetings.form({ isNew, start: draft.start, weeks: draft.weeks.length, max: M.MAX_WEEKS, canDelete: !isNew }),
    onMount(el) {
      const form = $('#mtForm', el);
      form.addEventListener('click', async (e) => {
        if (!e.target.closest('[data-mtf="delete"]')) return;
        const ok = await confirmDialog(_t('პერიოდი {range} წაიშლება ყველა ჩანაწერით. გავაგრძელო?', { range: M.rangeLabel(cur, true) }), { okLabel: _t('პერიოდის წაშლა'), danger: true });
        if (!ok) return;
        const saved = await mtSave(M.remove(mtCfg(), cur.start), _t('პერიოდი წაიშალა'));
        if (saved) closeModal(false);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const start = String(fd.get('start') || '');
        if (!M.validDate(start)) return toast(_t('მიუთითეთ პირველი შეხვედრის თარიღი'), 'error');
        if (M.periodsOf(mtCfg()).some((x) => x.start === start && (!cur || x.start !== cur.start))) return toast(_t('ამ თარიღით პერიოდი უკვე არის'), 'error');
        const next = M.resize({ start, weeks: cur ? cur.weeks : [] }, fd.get('weeks'));
        const clash = M.overlaps(mtCfg(), next, cur ? cur.start : undefined);
        if (clash) return toast(_t('ეს კვირები უკვე სხვა პერიოდშია ({range}). შეცვალეთ თარიღი ან კვირების რაოდენობა.', { range: M.rangeLabel(clash, true) }), 'error');
        const lost = cur ? cur.weeks.slice(next.weeks.length).filter(M.filled).length : 0;
        if (lost && !(await confirmDialog(_t('ბოლო {n} კვირის ჩანაწერები წაიშლება. გავაგრძელო?', { n: lost }), { okLabel: _t('შენახვა'), danger: true }))) return;
        const saved = await mtSave(M.put(mtCfg(), next, cur ? cur.start : undefined), isNew ? _t('პერიოდი შეიქმნა') : undefined);
        if (!saved) return;
        mtSel = start;
        closeModal(false);
        renderMeetings();
      });
    },
  });
}

function mtPaperModel(p) {
  const M = Ubnebi.meetings;
  return {
    title: M.DEFAULT_TITLE(),
    congregationName: state.settings.congregationName || '',
    range: M.rangeLabel(p, true),
    weeks: p.weeks.map((w, i) => ({ date: M.slashDate(M.dateOf(p, i)), v: w })),
  };
}

// ველის შენახვა — როცა ველიდან გადიან (change); პერიოდის არჩევა
document.addEventListener('change', (e) => {
  const t = e.target;
  if (!t || !t.closest || !t.closest('#view-meetings')) return;
  if (t.id === 'mtPeriod') {
    mtSel = t.value;
    return renderMeetings();
  }
  if (t.dataset && t.dataset.mt) {
    const start = mtSel;
    mtQueued(() => mtInput(t, start));
  }
});

const meetingActions = {
  'mt-new': () => mtCanEdit() && mtPeriodForm(true),
  'mt-period': () => mtCanEdit() && mtPeriod() && mtPeriodForm(false),
  'mt-print': () => {
    const p = mtPeriod();
    if (p) printHtml(Views.meetings.paper(mtPaperModel(p)));
  },
  'mt-xlsx': () => {
    const p = mtPeriod();
    if (p) saveXlsx([Ubnebi.meetings.sheet(p, { congregationName: state.settings.congregationName })], _t('შეხვედრის განრიგი'));
  },
};
