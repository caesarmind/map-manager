'use strict';
/* უბნების მენეჯერი — უბნები: სია, დეტალები, ფორმა. იერსახე: views/territories.js. */

/** სტატუსების სახელები იერსახისთვის: { available, assigned, dueSoon, overdue } */
const terrStatusLabels = () => Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.label]));

/* ---------- territories ---------- */
function renderTerritories() {
  $('#view-territories').innerHTML = Views.territories.page({
    count: state.territories.length,
    search: terrSearch,
    view: terrView,
  });
  $('#terrSearch').addEventListener('input', (e) => {
    terrSearch = e.target.value;
    renderTerrList();
  });
  $('#terrViewGrid').addEventListener('click', () => setTerrView('grid'));
  $('#terrViewList').addEventListener('click', () => setTerrView('list'));
  renderTerrList();
}

function renderTerrList() {
  const T = state.territories;
  const counts = {
    available: T.filter((t) => !isAssigned(t)).length,
    assigned: T.filter(isAssigned).length,
    overdue: T.filter((t) => t.status === 'overdue').length,
    all: T.length,
    lost: T.filter((t) => t.cardLostAt).length,
  };
  $('#terrLost').innerHTML = terrTab === 'lost' && counts.lost ? Views.territories.lostBar(counts.lost) : '';
  $('#terrTabs').innerHTML = Views.territories.tabs({ active: terrTab, counts });
  $$('#terrTabs .subtab').forEach((b) =>
    b.addEventListener('click', () => {
      terrTab = b.dataset.tab;
      renderTerrList();
    })
  );

  const q = terrSearch.trim().toLowerCase();
  let list = T.filter((t) => {
    if (terrTab === 'all') return true;
    if (terrTab === 'available') return !isAssigned(t);
    if (terrTab === 'assigned') return isAssigned(t);
    if (terrTab === 'lost') return !!t.cardLostAt;
    return t.status === 'overdue';
  });
  // „გასაცემი“: ზემოთ ყველაზე დიდხანს გაუცემელი — ჯერ არასდროს გაცემული, მერე უძველესი დაბრუნებით (თანაბარზე ნომრის რიგი რჩება)
  if (terrTab === 'available') list = [...list].sort((a, b) => (a.lastReturnedAt || '').localeCompare(b.lastReturnedAt || ''));
  if (q) {
    list = list.filter((t) =>
      [t.number, t.name, t.description, t.current && t.current.memberName].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(q)
      )
    );
  }
  $('#terrList').innerHTML = Views.territories.list({ view: terrView, items: list, total: T.length, labels: terrStatusLabels() });
}

function setTerrView(v) {
  terrView = v;
  localStorage.setItem('terrView', v);
  $('#terrViewGrid').setAttribute('aria-pressed', String(v === 'grid'));
  $('#terrViewList').setAttribute('aria-pressed', String(v === 'list'));
  renderTerrList();
}

function showTerritory(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  detailCtx = { type: 'territory', id };
  if (t.imageUrl) mapFile(t); // გაზიარებისთვის წინასწარ (ბარათს აქ არ ვხატავთ — ზედმეტი ფილები ტელეფონზე)
  const history = state.assignments
    .filter((a) => a.territoryId === id)
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  openModal({
    title: terrTitle(t),
    wide: true,
    body: Views.territories.detail({
      t,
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
      form.image.addEventListener('change', () => {
        const f = form.image.files[0];
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = f ? URL.createObjectURL(f) : null;
        if (previewUrl) $('#imgPreview', el).innerHTML = Views.territories.imgPreview(previewUrl);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        fd.set('cardLost', form.cardLost.checked ? '1' : '0'); // მოუნიშნავი ველი ფორმას არ მიჰყვება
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
  if (!can('territories') && !can('assign')) return toast(_t('თქვენს როლს ეს არ შეუძლია'), 'error');
  const lost = !t.cardLostAt;
  const ctx = detailCtx;
  const ok = await act(async () => {
    await api('PUT', `/api/territories/${id}/card-lost`, { lost });
    closeModal(false);
  }, lost ? _t('მოინიშნა: ბარათი დაკარგულია') : _t('ნიშანი მოიხსნა: ბარათი გვაქვს'));
  if (ok) reopenDetail(ctx);
}

async function deleteTerritory(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  if (t.current) return toast(_t('უბანი გაცემულია — ჯერ დააბრუნეთ'), 'error');
  const ok = await confirmDialog(_t('წავშალოთ უბანი {title}? წაიშლება მისი სურათი, საზღვარი და მთელი ისტორია.', { title: terrTitle(t) }), {
    okLabel: _t('წაშლა'),
    danger: true,
  });
  if (!ok) return;
  detailCtx = null;
  await act(() => api('DELETE', `/api/territories/${id}`), _t('უბანი წაიშალა'));
}
