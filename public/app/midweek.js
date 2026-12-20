'use strict';
/* უბნების მენეჯერი — შუა კვირის შეხვედრის განრიგი: გვერდი, პერიოდები, ბეჭდვა, Excel.
   განრიგი ხელით ივსება და ინახება settings.midweek-ში (იხ. src/midweek.js). */

const mwCfg = () => state.settings.midweek || { periods: [] };
const mwCanEdit = () => !isViewer() && can('midweek');
let mwSel = null;

function mwPeriod() {
  const M = Ubnebi.midweek;
  const list = M.periodsOf(mwCfg());
  if (!list.some((p) => p.start === mwSel)) mwSel = M.current(mwCfg(), Ubnebi.dates.localDate());
  return list.find((p) => p.start === mwSel) || null;
}

const mwBrothers = () =>
  state.members
    .filter((m) => m.gender === 'm')
    .map((m) => m.name)
    .sort((a, b) => a.localeCompare(b, 'ka'));

const mwAll = () =>
  state.members
    .map((m) => m.name)
    .sort((a, b) => a.localeCompare(b, 'ka'));

function renderMidweek() {
  const el = $('#view-midweek');
  if (!el) return;
  const M = Ubnebi.midweek;
  const p = mwPeriod();
  const today = Ubnebi.dates.localDate();
  const name = state.settings.congregationName;
  const brothers = mwBrothers();
  const all = mwAll();
  const a = document.activeElement;
  const keep = a && el.contains(a) && a.dataset.mw ? { key: a.dataset.mw, value: a.value, from: a.selectionStart, to: a.selectionEnd } : null;
  let next = -1;
  if (p) next = p.weeks.findIndex((w, i) => M.dateOf(p, i) >= today);
  el.innerHTML = Views.midweek.page({
    canEdit: mwCanEdit(),
    sub: p ? `${M.rangeLabel(p, true)}${name ? ` · ${esc(name)}` : ''}` : esc(name || ''),
    periods: [...M.periodsOf(mwCfg())].reverse().map((x) => ({ start: x.start, label: M.rangeLabel(x, true), selected: x.start === mwSel })),
    brothers,
    all,
    noBrothers: !brothers.length,
    weeks: p ? p.weeks.map((w, i) => ({ i, date: M.slashDate(M.dateOf(p, i)), long: M.longDate(M.dateOf(p, i)), next: i === next, v: w, clash: M.clashes(w) })) : null,
  });
  if (keep) {
    const again = $(`[data-mw="${keep.key}"]`, el);
    if (again) {
      again.value = keep.value;
      again.focus();
      try { again.setSelectionRange(keep.from, keep.to); } catch (e) { /* */ }
    }
  }
}

const mwSave = (cfg, msg) => act(() => api('PUT', '/api/settings', { midweek: cfg }), msg);

function mwInput(input) {
  if (!mwCanEdit()) return;
  const M = Ubnebi.midweek;
  const p = mwPeriod();
  const key = String(input.dataset.mw);
  const parts = key.split('|');
  const wi = +parts[0];
  const old = p && p.weeks[wi];
  if (!old) return;

  let week;
  if (parts.length === 2 && M.FIXED_FIELDS.includes(parts[1])) {
    week = M.cleanWeek({ ...old, [parts[1]]: input.value });
    if (week[parts[1]] === old[parts[1]]) return;
  } else if (parts.length === 4 && parts[1] === 'ministry') {
    const mi = +parts[2];
    const mf = parts[3]; // 'a', 'b', 'min'
    const m = old.ministry[mi];
    if (!m) return;
    const updated = { ...m, [mf]: mf === 'min' ? input.value : input.value };
    const ministry = old.ministry.map((x, j) => (j === mi ? updated : x));
    week = M.cleanWeek({ ...old, ministry });
  } else if (parts.length === 4 && parts[1] === 'living') {
    const li = +parts[2];
    const lf = parts[3]; // 'assignee', 'min'
    const l = old.living[li];
    if (!l) return;
    const updated = { ...l, [lf]: input.value };
    const living = old.living.map((x, j) => (j === li ? updated : x));
    week = M.cleanWeek({ ...old, living });
  } else return;

  return mwSave(M.put(mwCfg(), { ...p, weeks: p.weeks.map((w, n) => (n === wi ? week : w)) }));
}

function mwAddMinistry(weekIdx) {
  if (!mwCanEdit()) return;
  const M = Ubnebi.midweek;
  const p = mwPeriod();
  if (!p || !p.weeks[weekIdx]) return;
  const week = M.addMinistry(p.weeks[weekIdx]);
  return mwSave(M.put(mwCfg(), { ...p, weeks: p.weeks.map((w, n) => (n === weekIdx ? week : w)) }));
}
function mwRemoveMinistry(weekIdx, partIdx) {
  if (!mwCanEdit()) return;
  const M = Ubnebi.midweek;
  const p = mwPeriod();
  if (!p || !p.weeks[weekIdx]) return;
  const week = M.removeMinistry(p.weeks[weekIdx], partIdx);
  return mwSave(M.put(mwCfg(), { ...p, weeks: p.weeks.map((w, n) => (n === weekIdx ? week : w)) }));
}
function mwAddLiving(weekIdx) {
  if (!mwCanEdit()) return;
  const M = Ubnebi.midweek;
  const p = mwPeriod();
  if (!p || !p.weeks[weekIdx]) return;
  const week = M.addLiving(p.weeks[weekIdx]);
  return mwSave(M.put(mwCfg(), { ...p, weeks: p.weeks.map((w, n) => (n === weekIdx ? week : w)) }));
}
function mwRemoveLiving(weekIdx, partIdx) {
  if (!mwCanEdit()) return;
  const M = Ubnebi.midweek;
  const p = mwPeriod();
  if (!p || !p.weeks[weekIdx]) return;
  const week = M.removeLiving(p.weeks[weekIdx], partIdx);
  return mwSave(M.put(mwCfg(), { ...p, weeks: p.weeks.map((w, n) => (n === weekIdx ? week : w)) }));
}

function mwPeriodForm(isNew) {
  const M = Ubnebi.midweek;
  const cur = isNew ? null : mwPeriod();
  const draft = cur || M.nextPeriod(mwCfg(), Ubnebi.dates.localDate());
  openModal({
    title: isNew ? _t('ახალი პერიოდი') : _t('პერიოდი'),
    body: Views.midweek.form({ isNew, start: draft.start, weeks: draft.weeks.length, max: M.MAX_WEEKS, canDelete: !isNew }),
    onMount(el) {
      const form = $('#mwForm', el);
      form.addEventListener('click', async (e) => {
        if (!e.target.closest('[data-mwf="delete"]')) return;
        const ok = await confirmDialog(_t('პერიოდი {range} წაიშლება ყველა ჩანაწერით. გავაგრძელო?', { range: M.rangeLabel(cur, true) }), { okLabel: _t('პერიოდის წაშლა'), danger: true });
        if (!ok) return;
        const saved = await mwSave(M.remove(mwCfg(), cur.start), _t('პერიოდი წაიშალა'));
        if (saved) closeModal(false);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const start = String(fd.get('start') || '');
        if (!M.validDate(start)) return toast(_t('მიუთითეთ პირველი შეხვედრის თარიღი'), 'error');
        if (M.periodsOf(mwCfg()).some((x) => x.start === start && (!cur || x.start !== cur.start))) return toast(_t('ამ თარიღით პერიოდი უკვე არის'), 'error');
        const next = M.resize({ start, weeks: cur ? cur.weeks : [] }, fd.get('weeks'));
        const lost = cur ? cur.weeks.slice(next.weeks.length).filter(M.filled).length : 0;
        if (lost && !(await confirmDialog(_t('ბოლო {n} კვირის ჩანაწერები წაიშლება. გავაგრძელო?', { n: lost }), { okLabel: _t('შენახვა'), danger: true }))) return;
        const saved = await mwSave(M.put(mwCfg(), next, cur ? cur.start : undefined), isNew ? _t('პერიოდი შეიქმნა') : undefined);
        if (!saved) return;
        mwSel = start;
        closeModal(false);
        renderMidweek();
      });
    },
  });
}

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

document.addEventListener('change', (e) => {
  const t = e.target;
  if (!t || !t.closest || !t.closest('#view-midweek')) return;
  if (t.id === 'mwPeriod') {
    mwSel = t.value;
    return renderMidweek();
  }
  if (t.dataset && t.dataset.mw) mwInput(t);
});

document.addEventListener('click', (e) => {
  const btn = e.target && e.target.closest && e.target.closest('[data-mwa]');
  if (!btn || !btn.closest('#view-midweek')) return;
  const [action, ...args] = btn.dataset.mwa.split('|');
  if (action === 'addMin') mwAddMinistry(+args[0]);
  else if (action === 'rmMin') mwRemoveMinistry(+args[0], +args[1]);
  else if (action === 'addLiv') mwAddLiving(+args[0]);
  else if (action === 'rmLiv') mwRemoveLiving(+args[0], +args[1]);
});

const midweekActions = {
  'mw-new': () => mwCanEdit() && mwPeriodForm(true),
  'mw-period': () => mwCanEdit() && mwPeriod() && mwPeriodForm(false),
  'mw-print': () => {
    const p = mwPeriod();
    if (p) printHtml(Views.midweek.paper(mwPaperModel(p)));
  },
  'mw-xlsx': () => {
    const p = mwPeriod();
    if (p) saveXlsx([Ubnebi.midweek.sheet(p, { congregationName: state.settings.congregationName })], _t('შუა კვირის განრიგი'));
  },
};
