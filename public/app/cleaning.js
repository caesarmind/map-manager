'use strict';
/* უბნების მენეჯერი — დარბაზის დალაგების გრაფიკი: გვერდი, წესების ფორმა, ბეჭდვა, Excel.
   გრაფიკი არ ინახება — წესებიდან ითვლება (settings.cleaning; იხ. src/cleaning.js). */

const cleanCfg = () => state.settings.cleaning || {};
const cleanGroups = () => state.settings.groups || [];
/** გრაფიკს ცვლის ის, ვინც მაუწყებლებს (ჯგუფებს) ან პარამეტრებს მართავს. */
const cleanCanEdit = () => !isViewer() && can('cleaning');
const cleanPlan = () => Ubnebi.cleaning.plan(cleanCfg(), cleanGroups());
/** სტრიქონის სახელი: ზედამხედველი, თუ მითითებულია; თორემ ჯგუფის სახელი. */
const cleanLabel = (g) => Ubnebi.cleaning.overseerOf(g, state.members) || g.name;

function cleanTable(p, long = false) {
  const C = Ubnebi.cleaning;
  const today = Ubnebi.dates.localDate();
  const next = (p.dates.find((d) => d.date >= today) || {}).date;
  return {
    dates: p.dates.map((d) => ({ date: d.date, label: long ? C.longDate(d.date) : C.shortDate(d.date), next: d.date === next })),
    rows: p.order.map((g, i) => {
      const overseer = C.overseerOf(g, state.members);
      return { id: g.id, no: i + 1, name: overseer || g.name, sub: overseer ? g.name : '', cells: p.dates.map((d) => ({ on: d.groupId === g.id, deep: d.deep, moved: d.moved && d.groupId === g.id })) };
    }),
  };
}
const cleanSkipped = (p) => p.skipped.map((s) => ({ label: Ubnebi.cleaning.shortDate(s.date), note: s.note }));

function renderCleaning() {
  const el = $('#view-cleaning');
  if (!el) return;
  const miss = Ubnebi.cleaning.missing(cleanCfg(), cleanGroups());
  const p = miss ? null : cleanPlan();
  const name = state.settings.congregationName;
  el.innerHTML = Views.cleaning.page({
    canEdit: cleanCanEdit(),
    canGroups: can('groups') && !isViewer(),
    missing: miss,
    sub: p && p.dates.length ? `${fmtDate(p.dates[0].date)} – ${fmtDate(p.end)}${name ? ` · ${name}` : ''}` : name || '',
    table: p ? cleanTable(p) : null,
    skipped: p ? cleanSkipped(p) : [],
    waiting: p ? p.waiting.map((g) => g.name) : [],
  });
}

const cleanSave = (patch, msg) => act(() => api('PUT', '/api/settings', { cleaning: Ubnebi.cleaning.pin({ ...cleanCfg(), ...patch }, cleanGroups()) }), msg);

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
      groups: groups.map((g) => {
        const overseer = C.overseerOf(g, state.members);
        return { id: g.id, name: g.name, sub: overseer, on: !skip.has(g.id) };
      }),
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

/** უჯრაზე დაჭერა: საკუთარ (ნაცრისფერ) უჯრაზე — „ს“; სხვა ჯგუფის სტრიქონში — დღე ამ ჯგუფზე გადადის. */
function cleanCell(key) {
  if (!cleanCanEdit()) return;
  const [date, gid] = String(key).split('|');
  const d = cleanPlan().dates.find((x) => x.date === date);
  if (!d) return;
  const cfg = cleanCfg();
  if (d.groupId === gid) {
    const flip = new Set(cfg.deepFlip || []);
    if (flip.has(date)) flip.delete(date);
    else flip.add(date);
    return cleanSave({ deepFlip: [...flip].sort() });
  }
  const swaps = { ...(cfg.swaps || {}) };
  if (gid === d.baseGroupId) delete swaps[date];
  else swaps[date] = gid;
  return cleanSave({ swaps });
}

function cleanPaperModel(p) {
  const C = Ubnebi.cleaning;
  const cfg = cleanCfg();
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
  'cl-cell': (key) => cleanCell(key),
  'cl-print': () => {
    const p = cleanPlan();
    if (!p.dates.length) return;
    printHtml(Views.cleaning.paper(cleanPaperModel(p)));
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
    const text = Ubnebi.cleaning.textFor(cleanPlan(), g, state.settings.congregationName);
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
