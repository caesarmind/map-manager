'use strict';
/* უბნების მენეჯერი — უბნები: სია, დეტალები, ფორმა. იერსახე: views/territories.js. */

/** ვიწრო ეკრანი: ბარათების ნაცვლად ორი მოკლე სია (Views.territories.phone) და ქვემოდან ამოსული ფანჯრები */
const terrNarrow = matchMedia('(max-width: 640px)');
terrNarrow.addEventListener('change', () => view === 'territories' && renderTerritories());

/* ---------- territories ---------- */
/** უბანი და მისი ფორმები გვერდით პანელში იხსნება: ფართო ეკრანი და უბნების გვერდი. სხვაგან ჩვეულებრივი ფანჯარაა. */
const terrPanelOn = () => view === 'territories' && !terrNarrow.matches;
/** რომელი სიაა ღია, როცა terrTab ორივეს ეხება („ყველა“, „ხარვეზი აქვს“, „ბარათი დაკარგულია“, „დასაბეჭდია“): 'free' | 'given' */
let terrSide = 'free';
/** ცხრილის რიგი { k, d }; null — სიის თავისი რიგი */
let terrSort = null;
/** ტელეფონზე სია ნომრით ლაგდება და არა თავისი რიგით; არჩევანი ამ მოწყობილობას ახსოვს */
const TERR_BY_NUM_KEY = 'terrByNum';
let terrByNum = false;
try {
  terrByNum = localStorage.getItem(TERR_BY_NUM_KEY) === '1';
} catch {
  /* მეხსიერება დაკეტილია — სიის თავისი რიგი */
}
let terrSel = null; // პანელში გახსნილი უბანი — ცხრილში მონიშნულია
const markTerrRow = () => $$('#terrList tr[data-id]').forEach((r) => r.classList.toggle('on', r.dataset.id === terrSel));

function renderTerritories() {
  $('#view-territories').innerHTML = Views.territories.page({ wide: !terrNarrow.matches, count: state.territories.length, search: terrSearch, menu: terrPageMenu() });
  $('#terrSearch').addEventListener('input', (e) => {
    terrSearch = e.target.value;
    renderTerrList();
  });
  renderTerrList();
  // გვერდი განახლდა (მაგ. სხვამ დააბრუნა) — ღია პანელმაც ახალი უნდა აჩვენოს
  if (terrSel && $('#modal-root .overlay--side .tp-view')) {
    if (byId(state.territories, terrSel)) showTerritory(terrSel);
    else closeModal(true);
  }
}

const terrMatches = (t, q) => [t.number, t.name, t.description, t.current && t.current.memberName].some((v) => String(v || '').toLowerCase().includes(q));
const TERR_KEYS = {
  num: (t) => String(t.number),
  who: (t) => (t.current ? t.current.memberName : t.lastMemberName) || '',
  from: (t) => (t.current ? t.current.assignedAt : ''),
  due: (t) => (t.current ? t.current.dueAt : ''),
  back: (t) => t.lastReturnedAt || '',
};

function renderTerrList() {
  const T = state.territories;
  const q = terrSearch.trim().toLowerCase();
  if (terrTab === 'available') terrSide = 'free';
  else if (['assigned', 'overdue', 'dueSoon'].includes(terrTab)) terrSide = 'given';
  const mine = T.filter((t) => isAssigned(t) === (terrSide === 'given'));
  const test = { all: () => true, overdue: (t) => t.status === 'overdue', dueSoon: (t) => t.status === 'dueSoon', issue: (t) => !!t.issue, lost: (t) => !!t.cardLostAt, print: (t) => !!t.cardPrintAt };
  const chips = Object.keys(test).map((id) => ({ id, n: mine.filter(test[id]).length })).filter((c) => c.n);
  // ფილტრი დაცარიელდა (მაგ. ბოლო ვადაგადაცილებული დაბრუნდა) — მთელი სია ჩანს
  const active = chips.some((c) => c.id === terrTab) ? terrTab : 'all';
  // ძებნა ორივე სიაში ეძებს. გასაცემი: ყველაზე დიდხანს გაუცემელი ზემოთ; გაცემული: ვისაც ვადა ყველაზე ადრე უწევს
  const kind = q ? 'found' : terrSide;
  const own = { free: { k: 'back', d: 1 }, given: { k: 'due', d: 1 }, found: { k: 'num', d: 1 } }[kind];
  const picked = terrNarrow.matches ? terrByNum && { k: 'num', d: 1 } : terrSort;
  const sort = picked && !(q && !['num', 'who'].includes(picked.k)) ? picked : own;
  const key = TERR_KEYS[sort.k];
  const items = (q ? T.filter((t) => terrMatches(t, q)) : mine.filter(test[active])).sort((a, b) => sort.d * key(a).localeCompare(key(b), undefined, { numeric: true }));
  $('#terrTabs').innerHTML = Views.territories.tabs({ side: q ? '' : terrSide, free: T.filter((t) => !isAssigned(t)).length, given: T.filter(isAssigned).length });
  $('#terrChips').innerHTML = Views.territories.chips({ found: q ? items.length : null, active, chips });
  $('#terrOrder').innerHTML = terrNarrow.matches && !q && items.length > 1 ? Views.territories.order({ side: terrSide, byNum: terrByNum }) : '';
  $('#terrLost').innerHTML = !q && (active === 'lost' || active === 'print') ? Views.territories.markBar(active, T.filter(test[active]).length) : '';
  $('#terrList').innerHTML = Views.territories.list({ items, total: T.length, table: terrNarrow.matches ? null : { kind, sort } });
  terrShownSort = sort;
  markTerrRow();
}
let terrShownSort = null;

/**
 * უბნის ფანჯარა ან ფორმა: უბნების გვერდზე ფართო ეკრანზე გვერდითი პანელია, სხვაგან ჩვეულებრივი ფანჯარა.
 * back — „გაუქმება“ უკან, უბნის ფანჯარაში აბრუნებს.
 */
function terrModal(id, { back = false, onMount, onClose, ...opts }) {
  const side = terrPanelOn();
  const el = openModal({
    ...opts,
    side,
    onMount(m) {
      if (back) $$('.modal-body [data-close]', m).forEach((b) => b.addEventListener('click', () => showTerritory(id)));
      if (onMount) onMount(m);
    },
    onClose() {
      terrSel = null;
      markTerrRow();
      if (onClose) onClose();
    },
  });
  terrSel = side ? id : null;
  markTerrRow();
  return el;
}
/** საიდან გაიხსნა ფორმა. პანელში სხვა უბანი თუ იყო ღია, მას აღარ ვუბრუნდებით. */
const terrCtx = (id) => (detailCtx && detailCtx.type === 'territory' && detailCtx.id !== id ? null : detailCtx);

/** „⋯“ ფანჯარა: ჯერ მენიუ იხურება, მერე სრულდება მოქმედება (main.js-ის საერთო დამმუშავებელი) */
function terrMenuModal(title, items) {
  openModal({ title, body: Views.territories.menu(items), onMount: (el) => el.addEventListener('click', (e) => e.target.closest('.sp-row') && closeModal(false)) });
}

const terrPageMenu = () => [
  ...(terrNarrow.matches && can('territories') ? [{ action: 'terr-add', icon: 'plus', label: _t('უბნის დამატება') }] : []),
  { href: 'print.html', icon: 'print', label: _t('ბარათების ბეჭდვა') },
  ...(can('cards') ? [{ href: 'card.html?new=1', icon: 'card', label: _t('ახალი ბარათი') }] : []),
];

const canMark = () => can('territories') || can('assign');
function terrMenu(t) {
  const id = t.id;
  return [
    (t.imageUrl || t.geometry || t.mapLink) && { action: 'terr-share', id, icon: 'send', label: _t('რუკის გაზიარება') },
    t.geometry && mapShown() && { action: 'terr-map', id, icon: 'map', label: _t('რუკაზე ნახვა') },
    // საზღვრის ხაზვა ტელეფონზე მხოლოდ რუკის გვერდიდანაა
    !terrNarrow.matches && can('territories') && { action: 'terr-geom', id, icon: 'pen-tool', label: t.geometry ? _t('საზღვრის რედაქტირება') : _t('საზღვრის დახაზვა') },
    can('cards') && { href: `card.html?t=${id}`, icon: 'card', label: _t('ბარათის რედაქტორი') },
    t.current && can('history') && { action: 'asg-edit', id: t.current.id, icon: 'calendar', label: _t('გაცემის ჩანაწერის შესწორება') },
    canMark() && { action: 'terr-card-lost', id, icon: t.cardLostAt ? 'check' : 'alert', label: t.cardLostAt ? _t('ბარათი მოიძებნა') : _t('ბარათი დაკარგულია') },
    canMark() && { action: 'terr-card-print', id, icon: t.cardPrintAt ? 'check' : 'print', label: t.cardPrintAt ? _t('ბარათი დაიბეჭდა') : _t('ბარათი დასაბეჭდია') },
    can('territories') && { action: 'terr-edit', id, icon: 'edit', label: _t('რედაქტირება') },
    can('territories') && { action: 'terr-delete', id, icon: 'trash', label: _t('უბნის წაშლა'), danger: true },
  ].filter(Boolean);
}

const terrActions = {
  'terr-tab': (id) => {
    terrTab = id === 'given' ? 'assigned' : 'available';
    terrSearch = '';
    terrSort = null;
    renderTerritories();
  },
  'terr-filter': (id) => {
    terrTab = id === 'all' ? (terrSide === 'given' ? 'assigned' : 'available') : id;
    renderTerrList();
  },
  'terr-order': (id) => {
    terrByNum = id === 'num';
    try {
      localStorage.setItem(TERR_BY_NUM_KEY, terrByNum ? '1' : '0');
    } catch {
      /* მეხსიერება დაკეტილია — არჩევანი გვერდის დახურვამდე მოქმედებს */
    }
    renderTerrList();
    const b = $(`#terrOrder [data-id="${id}"]`);
    if (b) b.focus();
  },
  'terr-sort': (k) => {
    terrSort = { k, d: terrShownSort && terrShownSort.k === k ? -terrShownSort.d : 1 };
    renderTerrList();
    const b = $(`#terrList [data-action="terr-sort"][data-id="${k}"]`);
    if (b) b.focus();
  },
  'terr-menu': () => terrMenuModal(_t('მოქმედებები'), terrPageMenu()),
  'terr-more': (id) => {
    const t = byId(state.territories, id);
    if (t) terrMenuModal(terrTitle(t), terrMenu(t));
  },
  'terr-remind': (id) => {
    const t = byId(state.territories, id);
    if (!t || !t.current) return;
    terrModal(id, {
      title: _t('შეხსენება — {title}', { title: terrTitle(t) }),
      body: Views.territories.remind({ t, s: sendModel(t) }),
      onMount: (el) => el.addEventListener('click', (e) => e.target.closest('[data-action="reminded"]') && closeModal(false)),
    });
  },
};

function showTerritory(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  detailCtx = { type: 'territory', id };
  if (t.imageUrl) mapFile(t); // გაზიარებისთვის წინასწარ (ბარათს აქ არ ვხატავთ — ზედმეტი ფილები ტელეფონზე)
  const history = state.assignments
    .filter((a) => a.territoryId === id)
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  if (terrNarrow.matches || terrPanelOn()) {
    terrModal(id, {
      title: terrTitle(t),
      extra: !terrNarrow.matches ? Views.territories.dropMenu(terrMenu(t), 'icon-btn tp-more') : `<button class="icon-btn tp-more" data-action="terr-more" data-id="${id}">${ico('more', '', _t('მოქმედებები'))}</button>`,
      body: Views.territories.panel({ t, notes: terrNotesModel(id), history, canAssign: can('assign'), canHistory: can('history'), canMark: canMark(), canMap: mapShown() }),
    });
    detailCtx = { type: 'territory', id }; // წინა ფანჯრის დახურვას შეიძლება თავისი უბანი დაებრუნებინა
    return;
  }
  openModal({
    title: terrTitle(t),
    wide: true,
    body: Views.territories.detail({
      t,
      canMark: canMark(),
      canMap: mapShown(),
      statusLabel: STATUS[t.status].label,
      send: t.current ? sendModel(t) : null,
      notes: terrNotesModel(id),
      history,
    }),
  });
}

/** უბანზე მიბმული შენიშვნები Views.territories.notes-ისთვის: [{ note, icon }] */
function terrNotesModel(id) {
  return notes()
    .filter((n) => n.territoryId === id)
    .map((n) => ({ note: n, icon: (NOTE_KINDS[n.type] || NOTE_KINDS.info).icon }));
}

function territoryForm(t) {
  const isEdit = !!t;
  let previewUrl = null; // სურათის გადახედვა; წინა თავისუფლდება ახლის არჩევისას და ფანჯრის დახურვისას
  const ctx = detailCtx;
  openModal({
    title: isEdit ? _t('უბნის რედაქტირება — {title}', { title: terrTitle(t) }) : _t('ახალი უბანი'),
    body: Views.territories.form(t || null),
    // ფანჯრის დახურვისას (შენახვითაც) ბოლო გადახედვის blob URL თავისუფლდება
    onClose: () => previewUrl && URL.revokeObjectURL(previewUrl),
    onMount(el) {
      const form = $('#terrForm', el);
      let markTouched = false;
      form.cardMark.addEventListener('change', () => (markTouched = true));
      form.image.addEventListener('change', () => {
        const f = form.image.files[0];
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = f ? URL.createObjectURL(f) : null;
        if (previewUrl) $('#imgPreview', el).innerHTML = Views.territories.imgPreview(previewUrl);
        // ახალ უბანს ბარათის სურათი თუ აქვს, ბარათიც გვაქვს
        if (!isEdit && !markTouched) form.cardMark.value = f ? '' : 'print';
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        fd.delete('cardMark');
        for (const [k, v] of [['cardLost', 'lost'], ['cardPrint', 'print']]) fd.set(k, form.cardMark.value === v ? '1' : '0');
        const ok = await act(async () => {
          if (isEdit) await api('PUT', `/api/territories/${t.id}`, fd, true);
          else await api('POST', '/api/territories', fd, true);
          closeModal(false);
        }, _t('უბანი შენახულია'));
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

/** ნიშნის „ბარათი დაკარგულია“ დასმა/მოხსნა დეტალებიდან. უბნების რედაქტორს და მასაც, ვინც უბნებს გასცემს. */
async function toggleCardLost(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  if (!canMark()) return toast(_t('თქვენს როლს ეს არ შეუძლია'), 'error');
  const lost = !t.cardLostAt;
  const ctx = detailCtx;
  const ok = await act(async () => {
    await api('PUT', `/api/territories/${id}/card-lost`, { lost });
    closeModal(false);
  }, lost ? _t('მოინიშნა: ბარათი დაკარგულია') : _t('ნიშანი მოიხსნა: ბარათი გვაქვს'));
  if (ok) reopenDetail(ctx);
}

/** ნიშნის „დასაბეჭდია“ დასმა/მოხსნა. დაკარგულზე დასმისას „დაკარგულია“ იხსნება. */
async function toggleCardPrint(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  if (!canMark()) return toast(_t('თქვენს როლს ეს არ შეუძლია'), 'error');
  const print = !t.cardPrintAt;
  const ctx = detailCtx;
  const ok = await act(async () => {
    await api('PUT', `/api/territories/${id}/card-print`, { print });
    closeModal(false);
  }, print ? _t('მოინიშნა: ბარათი დასაბეჭდია') : _t('ნიშანი მოიხსნა: ბარათი დაიბეჭდა'));
  if (ok) reopenDetail(ctx);
}

/** საზღვარი შეიცვალა — ძველი ბარათი შეიძლება აღარ გამოდგეს. */
async function askReprint(id) {
  const t = byId(state.territories, id);
  if (!t || t.cardPrintAt || !canMark()) return;
  const yes = await confirmDialog(_t('უბნის {title} საზღვარი შეიცვალა. ქაღალდის ბარათი ხელახლა დასაბეჭდია?', { title: terrTitle(t) }), { okLabel: _t('კი, დასაბეჭდია'), noLabel: _t('არა') });
  if (yes) await act(() => api('PUT', `/api/territories/${id}/card-print`, { print: true }), _t('მოინიშნა: ბარათი დასაბეჭდია'));
}

/** „ხარვეზი აქვს“: რა ხარვეზია — ჩაწერა ან შესწორება. გაცემულ უბანზეც იწერება. */
function terrIssueForm(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  if (!canMark()) return toast(_t('თქვენს როლს ეს არ შეუძლია'), 'error');
  const ctx = terrCtx(id);
  terrModal(id, {
    title: _t('ხარვეზი — {title}', { title: terrTitle(t) }),
    body: Views.territories.issueForm(t),
    back: true,
    onMount(el) {
      const form = $('#terrIssueForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = form.text.value.trim();
        if (!text) return form.text.focus();
        const ok = await act(async () => {
          await api('PUT', `/api/territories/${id}/issue`, { text });
          closeModal(false);
        }, _t('ხარვეზი ჩაიწერა'));
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

/** ხარვეზი მოგვარდა — ნიშანი იხსნება, რა ეწერა, ჟურნალში რჩება. თუ ბარათიც შეიცვალა, უბანი დასაბეჭდი ხდება. */
function resolveTerrIssue(id) {
  const t = byId(state.territories, id);
  if (!t || !t.issue) return;
  if (!canMark()) return toast(_t('თქვენს როლს ეს არ შეუძლია'), 'error');
  const ctx = terrCtx(id);
  terrModal(id, {
    title: _t('ხარვეზი — {title}', { title: terrTitle(t) }),
    body: Views.territories.issueDoneForm(t),
    back: true,
    onMount(el) {
      const form = $('#terrIssueDone', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const print = form.print.checked;
        const ok = await act(async () => {
          await api('PUT', `/api/territories/${id}/issue`, { text: '', print });
          closeModal(false);
        }, print ? _t('ხარვეზი მოგვარდა, ბარათი დასაბეჭდია') : _t('ხარვეზი მოგვარდა, ნიშანი მოიხსნა'));
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

async function deleteTerritory(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  if (t.current) return toast(_t('უბანი გაცემულია — ჯერ დააბრუნეთ'), 'error');
  const ok = await confirmDialog(_t('წავშალოთ უბანი {title}? წაიშლება მისი სურათი, საზღვარი და მთელი ისტორია.', { title: terrTitle(t) }), {
    okLabel: _t('წაშლა'),
    danger: true,
  });
  if (!ok) return reopenDetail(detailCtx);
  detailCtx = null;
  await act(() => api('DELETE', `/api/territories/${id}`), _t('უბანი წაიშალა'));
}
