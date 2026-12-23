'use strict';
/* უბნების მენეჯერი — დარბაზის დალაგების გრაფიკი: გვერდი, წესების ფორმა, ბეჭდვა, Excel.
   გრაფიკი არ ინახება — წესებიდან ითვლება (settings.cleaning; იხ. src/cleaning.js). */

let clTab = 'days'; // 'days' — დღეები თვეებად, 'all' — მთლიანი ცხრილი
let clGroup = ''; // არჩეული ჯგუფი: ჩანს მხოლოდ მისი დღეები (კომპიუტერზე სხვები მკრთალია)
let clPast = false; // გასული დღეებიც ჩანს
let clPick = ''; // ღია დღე (თარიღი)
let clCols = 0; // მთლიან ცხრილში რამდენი დღეა ერთ ბლოკში

const cleanCfg = () => state.settings.cleaning || {};
const cleanGroups = () => state.settings.groups || [];
/** გრაფიკს ცვლის ის, ვინც მაუწყებლებს (ჯგუფებს) ან პარამეტრებს მართავს. */
const cleanCanEdit = () => !isViewer() && can('cleaning');
const cleanPlan = () => Ubnebi.cleaning.plan(cleanCfg(), cleanGroups());
/** სტრიქონის სახელი: ზედამხედველი, თუ მითითებულია; თორემ ჯგუფის სახელი. */
const cleanLabel = (g) => Ubnebi.cleaning.overseerOf(g, state.members) || g.name;
/** მოკლედ, ღილაკებისთვის: ზედამხედველის გვარი. */
const cleanShort = (g) => groupLabel(g.id, g.name);

function cleanTable(p, long = false) {
  const C = Ubnebi.cleaning;
  const today = Ubnebi.dates.localDate();
  const next = (p.dates.find((d) => d.date >= today) || {}).date;
  return {
    dates: p.dates.map((d) => ({ date: d.date, label: long ? C.longDate(d.date) : C.shortDate(d.date), next: d.date === next, past: d.date < today })),
    rows: p.order.map((g, i) => ({ id: g.id, no: i + 1, name: cleanLabel(g), sub: '', cells: p.dates.map((d) => ({ on: d.groupId === g.id, deep: d.deep, moved: d.moved && d.groupId === g.id })) })),
  };
}
const cleanSkipped = (p) => p.skipped.map((s) => ({ label: Ubnebi.cleaning.shortDate(s.date), note: s.note }));

const cleanWeekday = (iso) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = ორშაბათი

/** დღეები თვეების მიხედვით, უქმეებიც თავის ადგილას (Views.cleaning.page → months). */
function cleanMonths(p, phone) {
  const C = Ubnebi.cleaning;
  const today = Ubnebi.dates.localDate();
  const next = (p.dates.find((d) => d.date >= today) || {}).date;
  const monday = (iso) => Ubnebi.meetings.addDays(iso, -cleanWeekday(iso));
  const names = new Map(p.order.map((g) => [g.id, g]));
  const short = WEEKDAYS_SHORT();
  const out = [];
  let last = '';
  for (const d of [...p.dates, ...p.skipped.map((s) => ({ ...s, off: true }))].sort((a, b) => a.date.localeCompare(b.date))) {
    const other = !!clGroup && d.groupId !== clGroup;
    if ((!clPast && d.date < today) || (phone && other)) continue;
    const key = d.date.slice(0, 7);
    let month = out[out.length - 1];
    if (!month || month.key !== key) {
      const title = C.longDate(d.date).replace(/^\d+\s*/, '');
      out.push((month = { key, title: key.slice(0, 4) === today.slice(0, 4) ? title : `${title} ${key.slice(0, 4)}`, days: [] }));
    }
    const g = names.get(d.groupId);
    month.days.push({
      date: d.date,
      day: +d.date.slice(8),
      wd: short[cleanWeekday(d.date)],
      week: month.days.length > 0 && monday(last) !== monday(d.date),
      past: d.date < today,
      next: d.date === next,
      on: d.date === clPick,
      dim: other,
      off: !!d.off,
      note: d.note || '',
      name: g ? cleanLabel(g) : '',
      sub: '',
      deep: !!d.deep,
      moved: !!d.moved,
    });
    last = d.date;
  }
  return out;
}

function cleanMenu(step) {
  const edit = cleanCanEdit();
  const phone = weekNarrow.matches;
  return [
    phone && { action: 'cl-print', icon: 'print', label: _t('ბეჭდვა') },
    { action: 'cl-xlsx', icon: 'download', label: 'Excel' },
    phone && edit && { action: 'cl-setup', icon: 'settings', label: _t('წესები') },
    edit && { action: 'cl-next', icon: 'arrow-right', label: _t('შემდეგი პერიოდი') },
    step && step.id && { action: 'appr-del', id: step.id, icon: 'undo', label: _t('დამტკიცების გაუქმება'), danger: true },
  ].filter(Boolean);
}

/** რამდენი დღის სვეტი ეტევა გვერდის სიგანეზე: დანარჩენი ქვემოთ, შემდეგ ბლოკად იხატება და გვერდზე გადაწევა არ სჭირდება. */
const cleanCols = () => Math.max(6, Math.min(Ubnebi.cleaning.BLOCK, Math.floor(($('#view-cleaning').clientWidth - 265) / 29)));

function cleanModel() {
  const C = Ubnebi.cleaning;
  const missing = C.missing(cleanCfg(), cleanGroups());
  const name = state.settings.congregationName || '';
  const phone = weekNarrow.matches;
  const base = { phone, canEdit: cleanCanEdit(), canGroups: can('groups') && !isViewer(), missing, sub: esc(name) };
  if (missing) return base;
  const p = cleanPlan();
  const today = Ubnebi.dates.localDate();
  if (!p.order.some((g) => g.id === clGroup)) clGroup = '';
  const g = p.order.find((x) => x.id === clGroup);
  const step = schedStep('cleaning');
  return {
    ...base,
    sub: p.dates.length ? `${fmtDate(p.dates[0].date)} – ${fmtDate(p.end)}${name ? ` · ${esc(name)}` : ''}` : esc(name),
    menu: cleanMenu(step),
    tab: clTab,
    step,
    chips: p.order.map((x) => ({ id: x.id, name: cleanShort(x), on: x.id === clGroup })),
    // მთლიან ცხრილში ყველა ჯგუფი ერთად ჩანს — არჩევა მხოლოდ დღეების სიას ეხება
    group: g && clTab === 'days' ? { id: g.id, name: cleanLabel(g), sub: '', n: C.datesOf(p, g.id).filter((d) => d.date >= today).length } : null,
    past: { n: p.dates.filter((d) => d.date < today).length, open: clPast },
    over: !p.dates.some((d) => d.date >= today),
    months: cleanMonths(p, phone),
    table: cleanTable(p),
    cols: (clCols = cleanCols()),
    skipped: cleanSkipped(p),
    waiting: p.waiting.map(cleanShort),
  };
}

function renderCleaning() {
  const el = $('#view-cleaning');
  if (!el) return;
  if (clPick && (!cleanCanEdit() || !cleanDay(clPick))) closeModal(false);
  const chips = $('.sp-chips', el);
  const x = chips ? chips.scrollLeft : 0;
  // გვერდი თავიდან იხატება — კლავიატურით მომუშავეს ადგილი არ უნდა დაეკარგოს
  const a = document.activeElement;
  const focus = a && el.contains(a) && a.dataset.action ? `[data-action="${a.dataset.action}"][data-id="${a.dataset.id || ''}"]` : '';
  el.innerHTML = Views.cleaning.page(cleanModel());
  const again = $('.sp-chips', el);
  if (again) {
    again.scrollLeft = x;
    const on = $('[aria-pressed=true]', again);
    const from = on.offsetLeft - again.offsetLeft;
    if (from < again.scrollLeft || from + on.offsetWidth > again.scrollLeft + again.clientWidth) again.scrollLeft = from - 16;
  }
  const back = focus && $(focus, el);
  if (back) back.focus({ preventScroll: true });
  if (clPick) cleanPicker();
}
weekNarrow.addEventListener('change', () => {
  if (view !== 'cleaning') return;
  if (clPick) closeModal(false);
  renderCleaning();
});

// ფანჯრის ზომა იცვლება ან გვერდითი პანელი იხსნება — ბლოკები სიგანეს უნდა მოერგოს
new ResizeObserver(() => view === 'cleaning' && clTab === 'all' && clCols && !weekNarrow.matches && cleanCols() !== clCols && renderCleaning()).observe($('#view-cleaning'));

const cleanSave = (patch, msg) => act(() => api('PUT', '/api/settings', { cleaning: Ubnebi.cleaning.pin({ ...cleanCfg(), ...patch }, cleanGroups()) }), msg);
/* ცვლილებები რიგრიგობით ინახება: ყოველი შენახვა ყველა წესს წერს, ამიტომ მეორე წინას დასრულებას (და ახალ state-ს) ელოდება */
let cleanQueue = Promise.resolve();
const cleanQueued = (fn) => (cleanQueue = cleanQueue.then(() => fn()).catch(() => {}));

/* ---------- ერთი დღე ---------- */
const cleanDay = (date) => (Ubnebi.cleaning.missing(cleanCfg(), cleanGroups()) ? null : cleanPlan().dates.find((d) => d.date === date) || null);
/** დღის გადაცემა სხვა ჯგუფისთვის; თავის რიგით ჯგუფზე დაბრუნება ხელით შეცვლას აუქმებს. */
const cleanSwap = (date, gid) =>
  cleanQueued(() => {
    const d = cleanDay(date);
    if (!cleanCanEdit() || !d || d.groupId === gid) return null;
    const swaps = { ...(cleanCfg().swaps || {}) };
    if (gid === d.baseGroupId) delete swaps[date];
    else swaps[date] = gid;
    return cleanSave({ swaps });
  });
const cleanDeep = (date, on) =>
  cleanQueued(() => {
    const d = cleanDay(date);
    if (!cleanCanEdit() || !d || d.deep === on) return null;
    const flip = new Set(cleanCfg().deepFlip || []);
    if (flip.has(date)) flip.delete(date);
    else flip.add(date);
    return cleanSave({ deepFlip: [...flip].sort() });
  });

/** ხსნის დღის ფანჯარას ან, თუ უკვე ღიაა, შიგთავსს ცვლის. */
function cleanPicker() {
  const C = Ubnebi.cleaning;
  const d = cleanDay(clPick);
  const title = `${C.longDate(d.date)}, ${WEEKDAYS_LONG()[cleanWeekday(d.date)]}`;
  const html = Views.cleaning.picker({
    deep: d.deep,
    groups: cleanPlan().order.map((g) => ({ id: g.id, name: cleanLabel(g), sub: '', on: g.id === d.groupId, base: d.moved && g.id === d.baseGroupId })),
  });
  const open = $('#clSheet');
  if (open) {
    const a = document.activeElement;
    const focus = a && open.contains(a) ? (a.id ? `#${a.id}` : a.dataset.id ? `[data-id="${a.dataset.id}"]` : '') : '';
    $('.modal-head h2', open.closest('.modal')).textContent = title;
    open.innerHTML = html;
    if (focus && $(focus, open)) $(focus, open).focus({ preventScroll: true });
    return;
  }
  openModal({
    title,
    body: `<div class="sp-sheet tp-sheet" id="clSheet">${html}</div>`,
    side: !weekNarrow.matches,
    focus: false,
    onMount: (m) =>
      m.addEventListener('change', (e) => {
        modalTyped = false; // აქ ყველაფერი თავისით ინახება
        if (e.target.id === 'clDeep') cleanDeep(clPick, e.target.checked);
      }),
    onClose: () => {
      const row = $(`#view-cleaning [data-action="cl-day"][data-id="${clPick}"]`);
      clPick = '';
      $$('#view-cleaning .cl-d[aria-current]').forEach((x) => x.removeAttribute('aria-current'));
      if (row) row.focus({ preventScroll: true });
    },
  });
}

function cleanForm() {
  const C = Ubnebi.cleaning;
  const cfg = cleanCfg();
  // ახალი ჯგუფი ამ გრაფიკში ჯერ არ არის: მოუნიშნავი ჩანს, რომ სხვა წესის შეცვლამ დარიგებული დღეები არ გადაანაცვლოს
  const waiting = new Set(C.split(cfg, cleanGroups()).waiting.map((g) => g.id));
  const skip = new Set([...(cfg.skip || []), ...waiting]);
  const groups = [...C.orderOf({ order: cfg.order }, cleanGroups())];
  openModal({
    title: _t('დალაგების გრაფიკის წესები'),
    wide: true,
    body: Views.cleaning.form({
      days: WEEKDAYS_LONG().map((label, i) => ({ value: i + 1, label, checked: (cfg.weekdays || []).includes(i + 1) })),
      start: cfg.start || Ubnebi.dates.localDate(),
      mode: cfg.mode === 'meeting' ? 'meeting' : 'week',
      cycles: cfg.cycles || C.fillCycles(cfg.weekdays && cfg.weekdays.length ? cfg : { ...cfg, weekdays: [1, 2] }, cleanGroups()),
      deepAuto: (cfg.deep && cfg.deep.auto) || 'off',
      deepN: (cfg.deep && cfg.deep.n) || 4,
      groups: groups.map((g) => ({ id: g.id, name: cleanLabel(g), sub: '', on: !skip.has(g.id) })),
      off: cfg.off || [],
      title: cfg.title || C.DEFAULT_TITLE(),
      notes: cfg.notes == null ? C.DEFAULT_NOTES() : cfg.notes,
    }),
    onMount(el) {
      const form = $('#cleanForm', el);
      // რამდენი დღე გამოდის: ერთი ციკლი × ციკლების რაოდენობა; ფურცელზე ორ ბლოკად 40 დღე ეტევა
      let cyclesTouched = !!cfg.cycles;
      const count = () => {
        const fd = new FormData(form);
        const on = new Set(fd.getAll('on'));
        const draft = { weekdays: fd.getAll('wd').map(Number), mode: fd.get('mode'), skip: fd.getAll('g').filter((id) => !on.has(id)) };
        const per = C.perCycle(draft, cleanGroups());
        if (!cyclesTouched && draft.weekdays.length) form.elements.cycles.value = C.fillCycles(draft, cleanGroups());
        const total = per * (Number(form.elements.cycles.value) || 0);
        $('#clCount', el).textContent = draft.weekdays.length && per ? _t('ერთი ციკლი — {per} დღე, სულ {total} დღე. ერთ ფურცელზე ორ ბლოკად {max} დღე ეტევა.', { per, total, max: C.SHEET_DAYS }) : '';
        $('#clCount', el).classList.toggle('cl-over', total > C.SHEET_DAYS);
      };
      form.addEventListener('input', (e) => {
        if (e.target.name === 'cycles') cyclesTouched = true;
        count();
      });
      form.addEventListener('change', count);
      count();
      form.elements.deepAuto.addEventListener('change', (e) => ($('#clDeepN', el).hidden = e.target.value !== 'nth'));
      form.addEventListener('click', (e) => {
        const b = e.target.closest('[data-cl]');
        if (!b) return;
        const row = b.closest('.cl-order__row');
        if (b.dataset.cl === 'up' && row && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
        else if (b.dataset.cl === 'down' && row && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
        else if (b.dataset.cl === 'off-add') $('#clOff', el).insertAdjacentHTML('beforeend', Views.cleaning.offRow({}));
        else if (b.dataset.cl === 'off-del') b.closest('.cl-off__row').remove();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const weekdays = fd.getAll('wd').map(Number);
        if (!weekdays.length) return toast(_t('მონიშნეთ შეხვედრის ერთი დღე მაინც'), 'error');
        const order = fd.getAll('g');
        const on = new Set(fd.getAll('on'));
        if (order.length && !order.some((id) => on.has(id))) return toast(_t('გრაფიკში ერთი ჯგუფი მაინც უნდა იყოს'), 'error');
        const from = fd.getAll('offFrom');
        const to = fd.getAll('offTo');
        const note = fd.getAll('offNote');
        const off = from.map((f, i) => ({ from: f, to: to[i] || f, note: String(note[i] || '').trim() })).filter((o) => o.from);
        if (off.some((o) => o.to < o.from)) return toast(_t('უქმე დღეებში „მდე“ თარიღი „დან“ თარიღზე ადრეა'), 'error');
        const title = String(fd.get('title') || '').trim();
        const notes = String(fd.get('notes') || '').trim();
        const ok = await cleanSave(
          C.prune({
            ...cleanCfg(),
            weekdays,
            start: fd.get('start'),
            mode: fd.get('mode') === 'meeting' ? 'meeting' : 'week',
            cycles: Number(fd.get('cycles')) || 1,
            order: order.filter((id) => on.has(id) || !waiting.has(id)),
            skip: order.filter((id) => !on.has(id) && !waiting.has(id)),
            off,
            deep: { auto: fd.get('deepAuto'), n: Number(fd.get('deepN')) || 4 },
            // ნაგულისხმევ ტექსტს არ ვინახავთ: ენის შეცვლისას ის თარგმნილი დარჩება
            title: title === C.DEFAULT_TITLE() ? '' : title,
            notes: notes === C.DEFAULT_NOTES() ? null : notes,
          }),
          _t('გრაფიკი შედგა')
        );
        if (ok) closeModal(false);
      });
    },
  });
}

/** cfg — საიდან აიღოს სათაური და მითითებები (დამტკიცებულ ცხრილს თავისი აქვს). */
function cleanPaperModel(p, cfg = cleanCfg()) {
  const C = Ubnebi.cleaning;
  return {
    title: cfg.title || C.DEFAULT_TITLE(),
    congregationName: state.settings.congregationName || '',
    table: cleanTable(p, true), // ფურცელზე თვე სრულად წერია
    skipped: cleanSkipped(p),
    notes: String(cfg.notes == null ? C.DEFAULT_NOTES() : cfg.notes).split('\n').map((s) => s.trim()).filter(Boolean),
  };
}

const cleaningActions = {
  'cl-setup': () => cleanCanEdit() && cleanForm(),
  'cl-groups': () => {
    memberTab = 'groups';
    switchView('members');
  },
  'cl-menu': () => terrMenuModal(_t('მოქმედებები'), cleanModel().menu),
  'cl-tab': (id) => {
    if (clPick) closeModal(false);
    clTab = id;
    renderCleaning();
  },
  'cl-group': (id) => {
    if (clPick) closeModal(false);
    clGroup = id;
    renderCleaning();
  },
  'cl-past': () => {
    clPast = !clPast;
    renderCleaning();
  },
  'cl-day': (date) => {
    if (!cleanCanEdit() || !cleanDay(date)) return;
    clPick = date;
    renderCleaning();
  },
  'cl-swap': (gid) => clPick && cleanSwap(clPick, gid),
  'cl-done': () => closeModal(false),
  'cl-print': () => {
    const p = cleanPlan();
    if (!p.dates.length) return;
    printHtml(Views.cleaning.paper(cleanPaperModel(p)));
  },
  'cl-view': () => {
    const p = cleanPlan();
    if (!p.dates.length) return;
    if (clPick) closeModal(false);
    paperView({ title: _t('დარბაზის დალაგება'), html: Views.cleaning.paper(cleanPaperModel(p)), file: `${_t('დარბაზის დალაგება')} ${p.dates[0].date}`, xlsx: cleaningActions['cl-xlsx'] });
  },
  'cl-xlsx': () => {
    const p = cleanPlan();
    if (!p.dates.length) return;
    const cfg = cleanCfg();
    saveXlsx([Ubnebi.cleaning.sheet(p, { title: cfg.title, notes: cfg.notes, congregationName: state.settings.congregationName, label: cleanLabel })], _t('დარბაზის დალაგება'));
  },
  'cl-copy': async (id) => {
    const g = cleanGroups().find((x) => x.id === id);
    if (!g) return;
    const text = Ubnebi.cleaning.textFor(cleanPlan(), { ...g, name: cleanLabel(g) }, state.settings.congregationName);
    try {
      await navigator.clipboard.writeText(text);
      toast(_t('ტექსტი დაკოპირდა — გაუგზავნეთ ჯგუფის ზედამხედველს'));
    } catch (e) {
      window.prompt(_t('დააკოპირეთ ტექსტი:'), text);
    }
  },
  'cl-next': async () => {
    if (!cleanCanEdit()) return;
    const p = cleanPlan();
    const start = Ubnebi.cleaning.nextStart(p);
    if (!start) return;
    const ok = await confirmDialog(_t('ახალი გრაფიკი დაიწყება {date}-დან, იმავე წესებით და რიგით. ახლანდელი გრაფიკი ეკრანიდან გაქრება — თუ გჭირდებათ, ჯერ დაბეჭდეთ. გავაგრძელო?', { date: fmtDate(start) }), { okLabel: _t('შემდეგი პერიოდი') });
    if (!ok) return;
    const cfg = cleanCfg();
    const order = [...p.order, ...p.waiting].map((g) => g.id); // ელოდებოდა ახალი ჯგუფი — ამ პერიოდიდან ისიც შედის
    await cleanSave(Ubnebi.cleaning.prune({ ...cfg, start, order: [...order, ...(cfg.skip || []).filter((id) => !order.includes(id))] }), _t('გრაფიკი შედგა'));
  },
};
