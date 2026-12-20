'use strict';
/* უბნების მენეჯერი — წევრები და სიის ჩასმა. */

/* ---------- members ---------- */
let memberTab = 'list'; // 'list' | 'groups'

function renderMembers() {
  const ids = new Set(memberGroups().map((g) => g.id));
  $('#view-members').innerHTML = Views.members.page({
    activeCount: state.members.filter((m) => m.active).length,
    total: state.members.length,
    search: memberSearch,
    tab: memberTab,
    looseCount: ids.size ? state.members.filter((m) => m.active && !ids.has(m.groupId)).length : 0,
  });
  $$('#memberTabs .subtab').forEach((b) =>
    b.addEventListener('click', () => {
      memberTab = b.dataset.tab;
      renderMembers();
    })
  );
  if (memberTab === 'groups') return renderMemberGroups();
  $('#memberSearch').addEventListener('input', (e) => {
    memberSearch = e.target.value;
    renderMemberList();
  });
  renderMemberList();
}

/* ---------- სამქადაგებლო ჯგუფები (settings.groups; წევრს — groupId) ---------- */
const memberGroups = () => state.settings.groups || [];
const WEEKDAYS_SHORT = () => [_t('ორშ'), _t('სამ'), _t('ოთხ'), _t('ხუთ'), _t('პარ'), _t('შაბ'), _t('კვ')];
const WEEKDAYS_LONG = () => [_t('ორშაბათი'), _t('სამშაბათი'), _t('ოთხშაბათი'), _t('ხუთშაბათი'), _t('პარასკევი'), _t('შაბათი'), _t('კვირა')];

/** ზედამხედველის სახელი ჯგუფის სათაურისთვის (თუ მითითებულია). */
function groupOverseerTail(id) {
  const g = memberGroups().find((x) => x.id === id);
  const m = g && g.overseerId ? byId(state.members, g.overseerId) : null;
  return m ? ` · ${_t('ზედამხ.')} ${m.name}` : '';
}

/** ჯგუფების დაფა: თითო ჯგუფი — სვეტი, ზემოთ სახელი და შეხვედრის დრო; ბოლოს — ჯგუფის გარეშე დარჩენილები. */
const groupBoardModel = () => Ubnebi.stand.groupBoard(memberGroups(), state.members).map((g) => ({ id: g.id, head: Ubnebi.stand.groupHead(g) + groupOverseerTail(g.id), names: g.members.map((m) => m.name) }));

function renderMemberGroups() {
  const el = $('#memberGroups');
  if (!el || memberTab !== 'groups') return;
  const board = groupBoardModel();
  const loose = board.find((g) => !g.id);
  el.innerHTML = Views.members.groups({ board, groupCount: memberGroups().length, looseCount: loose ? loose.names.length : 0 });
}

function groupForm(id) {
  const groups = memberGroups();
  const group = id ? groups.find((g) => g.id === id) : null;
  if (id && !group) return;
  const nameOf = new Map(groups.map((g) => [g.id, g.name]));
  const long = WEEKDAYS_LONG();
  openModal({
    title: group ? _t('ჯგუფის რედაქტირება') : _t('ახალი ჯგუფი'),
    body: Views.members.groupForm({
      group,
      overseerId: (group && group.overseerId) || '',
      days: long.map((label, i) => ({ value: i + 1, label, time: (((group && group.meetings) || []).find((m) => m.weekday === i + 1) || {}).time || '' })),
      members: state.members
        .filter((m) => m.active || (group && m.groupId === group.id))
        .map((m) => ({ id: m.id, name: m.name, checked: !!group && m.groupId === group.id, other: group && m.groupId === group.id ? '' : nameOf.get(m.groupId) || '' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }),
    onMount(el) {
      const form = $('#groupForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const gid = group ? group.id : crypto.randomUUID();
        const next = {
          id: gid,
          name: String(fd.get('name') || '').trim(),
          meetings: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekday: d, time: fd.get(`t${d}`) })).filter((m) => m.time),
          ...(fd.get('overseerId') ? { overseerId: String(fd.get('overseerId')) } : {}),
        };
        const picked = new Set(fd.getAll('m'));
        await act(async () => {
          await api('PUT', '/api/settings', { groups: group ? groups.map((g) => (g.id === gid ? next : g)) : [...groups, next] });
          for (const m of state.members) {
            const inNow = m.groupId === gid;
            if (picked.has(m.id) && !inNow) await api('PUT', `/api/members/${m.id}`, { groupId: gid });
            else if (!picked.has(m.id) && inNow) await api('PUT', `/api/members/${m.id}`, { groupId: '' });
          }
          closeModal(false);
        }, _t('ჯგუფი შენახულია'));
      });
    },
  });
}

async function deleteGroup(id) {
  const group = memberGroups().find((g) => g.id === id);
  if (!group) return;
  if (!(await confirmDialog(_t('ჯგუფი „{name}“ წაიშლება; მისი მაუწყებლები ჯგუფის გარეშე დარჩებიან. გავაგრძელო?', { name: group.name }), { okLabel: _t('წაშლა'), danger: true }))) return;
  await act(async () => {
    await api('PUT', '/api/settings', { groups: memberGroups().filter((g) => g.id !== id) });
    for (const m of state.members) if (m.groupId === id) await api('PUT', `/api/members/${m.id}`, { groupId: '' });
  }, _t('ჯგუფი წაიშალა'));
}

/** სიიდან ერთი დაჭერით: ძმა → და → არ არის მითითებული; პიონერი კი / არა. */
const memberGroupActions = {
  'group-print': () => {
    const board = groupBoardModel();
    printHtml(Views.members.groupsPaper({ title: `${_t('სამქადაგებლო ჯგუფები')}${state.settings.congregationName ? ` · ${state.settings.congregationName}` : ''}`, board }));
  },
  'group-xlsx': () => saveXlsx([Ubnebi.stand.groupsSheet(memberGroups(), state.members)], _t('სამქადაგებლო ჯგუფები')),
  'group-add': () => groupForm(null),
  'group-edit': (id) => groupForm(id),
  'group-delete': (id) => deleteGroup(id),
  'member-gender': (id) => {
    const m = byId(state.members, id);
    if (m) act(() => api('PUT', `/api/members/${id}`, { gender: m.gender === 'm' ? 'f' : m.gender === 'f' ? '' : 'm' }));
  },
  'member-pioneer': (id) => {
    const m = byId(state.members, id);
    if (m) act(() => api('PUT', `/api/members/${id}`, { pioneer: !m.pioneer }));
  },
};

function renderMemberList() {
  const q = memberSearch.trim().toLowerCase();
  const list = state.members.filter(
    (m) => !q || m.name.toLowerCase().includes(q) || String(m.phone || '').includes(q)
  );
  const groupName = new Map(memberGroups().map((g) => [g.id, g.name]));
  $('#memberList').innerHTML = Views.members.list({ members: list.map((m) => ({ ...m, groupName: groupName.get(m.groupId) || '' })), hasAny: state.members.length > 0 });
}

function showMember(id) {
  const m = byId(state.members, id);
  if (!m) return;
  detailCtx = { type: 'member', id };
  const current = state.territories.filter((t) => t.current && t.current.memberId === id);
  const history = state.assignments
    .filter((a) => a.memberId === id)
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  openModal({
    title: m.name,
    wide: true,
    body: Views.members.detail({
      member: m,
      current: current.map((t) => ({ territory: t, statusLabel: STATUS[t.status].label })),
      history,
    }),
  });
}

function memberForm(m) {
  const isEdit = !!m;
  const ctx = detailCtx;
  openModal({
    title: isEdit ? _t('წევრის რედაქტირება — {name}', { name: m.name }) : _t('ახალი წევრი'),
    body: Views.members.form(m, memberGroups()),
    onMount(el) {
      const form = $('#memberForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          name: form.name.value,
          phone: form.phone.value,
          email: form.email.value,
          notes: form.notes.value,
          active: form.active.checked,
          gender: form.gender.value,
          pioneer: form.pioneer.checked,
          groupId: form.groupId.value,
        };
        const ok = await act(async () => {
          if (isEdit) await api('PUT', `/api/members/${m.id}`, body);
          else await api('POST', '/api/members', body);
          closeModal(false);
        }, _t('წევრი შენახულია'));
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

/* ---------- Excel-ის მსგავსი ცხრილები (public/sheet.js): წევრების სიის ჩასმა და ყველა წევრის რედაქტირება ---------- */
const memberCols = () => ({
  name: { key: 'name', label: _t('სახელი, გვარი'), type: 'text' },
  phone: { key: 'phone', label: _t('ტელეფონი'), type: 'text', normalize: (v) => Ubnebi.tableParse.normalizePhone(v) },
  email: { key: 'email', label: _t('ელფოსტა'), type: 'text' },
  notes: { key: 'notes', label: _t('შენიშვნა'), type: 'text' },
  gender: {
    key: 'gender',
    label: _t('ძმა / და'),
    type: 'select',
    blank: '',
    options: [{ value: '', label: '—' }, { value: 'm', label: _t('ძმა') }, { value: 'f', label: _t('და') }],
    parse: (t) => {
      const s = String(t).trim().toLowerCase();
      if (/^(ძმ|m$|male|brother|бр|муж|м$)/.test(s)) return 'm';
      if (/^(და$|დ$|f$|female|sister|сест|жен|ж$)/.test(s)) return 'f';
      return undefined;
    },
  },
  pioneer: { key: 'pioneer', label: _t('პიონერი'), type: 'check', blank: false },
  groupId: {
    key: 'groupId',
    label: _t('ჯგუფი'),
    type: 'select',
    blank: '',
    options: [{ value: '', label: '—' }, ...memberGroups().map((g) => ({ value: g.id, label: g.name }))],
  },
  active: { key: 'active', label: _t('აქტიური'), type: 'check', blank: true },
});
/** სათაურის სტრიქონი Excel-იდან (სახელი / ტელეფონი / …) → სვეტების გასაღებები, ან null */
function memberHeaderKeys(row) {
  const g = Ubnebi.tableParse.guessMapping([row]);
  return g.header ? g.mapping : null;
}

function memberImportForm() {
  const TP = window.Ubnebi && Ubnebi.tableParse;
  if (!TP || !window.Sheet) return toast(_t('სიის გარჩევის მოდული ვერ ჩაიტვირთა'), 'error');
  const C = memberCols();
  const COLS = [C.name, C.phone, C.email, C.notes, C.active];
  const STATUS_LABEL = { ok: '', empty: _t('სახელი ცარიელია'), exists: _t('უკვე არსებობს'), duplicate: _t('სიაში ორჯერაა') };
  const MIN_ROWS = 8;
  const existing = state.members.map((m) => m.name);
  let members = [];
  let sheet = null;

  openModal({
    title: _t('წევრების სიის ჩასმა'),
    wide: true,
    onClose: () => sheet && sheet.destroy(),
    body: Views.memberImport.form({ rows: MIN_ROWS }),
    onMount(el) {
      const form = $('#importForm', el);
      const summary = $('#importSummary', el);
      const submit = $('#importSubmit', el);
      const countEl = $('#sheetCount', el);
      const syncCount = () => (countEl.value = sheet.count());

      /** ყველა სტრიქონის შემოწმება: სტატუსის უჯრა, ჯამი, ღილაკი. */
      const recompute = () => {
        const rows = sheet.rows();
        const all = TP.toMembers(
          rows.map((r) => [r.values.name, r.values.phone, r.values.email, r.values.notes, r.values.active ? 'დიახ' : 'არა']),
          ['name', 'phone', 'email', 'notes', 'active'],
          false,
          existing
        );
        members = [];
        all.forEach((m, i) => {
          const row = rows[i];
          row.tr.classList.toggle('sheet__row--skip', !row.blank && m.status !== 'ok');
          if (row.blank) sheet.setStatus(i, '');
          else if (m.status === 'ok') {
            sheet.setStatus(i, Views.memberImport.status({ ok: true, active: m.active }));
            members.push(m);
          } else sheet.setStatus(i, Views.memberImport.status({ ok: false, label: STATUS_LABEL[m.status] }));
        });
        const skipped = all.filter((m, i) => !rows[i].blank && m.status !== 'ok').length;
        summary.innerHTML = Views.memberImport.summary(members.length, skipped);
        submit.disabled = !members.length;
        submit.innerHTML = Views.memberImport.submitLabel(members.length);
      };

      sheet = Sheet.mount($('#sheetHost', el), {
        cols: COLS,
        rows: Array.from({ length: MIN_ROWS }, () => ({})),
        status: true,
        selInfo: $('#sheetSel', el),
        delRowsBtn: $('#sheetDelRows', el),
        delRowsLabel: (n) => Views.memberImport.delRowsLabel(n),
        headerKeys: memberHeaderKeys,
        onChange: () => (syncCount(), recompute()),
        onRows: syncCount,
      });
      const setRowCount = (n) => {
        const left = sheet.setRowCount(n);
        if (left > Math.round(Number(n) || 0)) toast(_t('ბოლო შევსებული სტრიქონი {last}-ეა — {count}-მდე ვერ შემცირდება, ჯერ გაასუფთავეთ', { last: left, count: n }), 'warning');
        syncCount();
      };
      countEl.addEventListener('change', () => setRowCount(countEl.value));
      countEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          setRowCount(countEl.value);
          sheet.focusCell(0, 0);
        }
      });
      $('#sheetAddRow', el).addEventListener('click', () => {
        const tr = sheet.addRow();
        syncCount();
        $('input', tr.querySelector('td[data-c]')).focus();
      });
      $('#sheetClear', el).addEventListener('click', () => {
        const n = Math.max(1, Math.min(500, Number(countEl.value) || MIN_ROWS));
        sheet.reset(Array.from({ length: n }, () => ({})));
        sheet.focusCell(0, 0);
      });
      form.file.addEventListener('change', async () => {
        const f = form.file.files[0];
        if (!f) return;
        const text = await f.text();
        form.file.value = '';
        const first = sheet.rows().findIndex((r) => r.blank);
        sheet.fillFrom(text, first < 0 ? sheet.count() : first, 0);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        recompute();
        const ok = members.slice();
        if (!ok.length) return;
        submit.disabled = true;
        let done = 0;
        const success = await act(async () => {
          for (const m of ok) {
            submit.innerHTML = Views.memberImport.progress(done + 1, ok.length);
            await api('POST', '/api/members', { name: m.name, phone: m.phone, email: m.email, notes: m.notes, active: m.active });
            done++;
          }
          closeModal(false);
        }, _t('დაემატა {n} წევრი', { n: ok.length }));
        if (!success) {
          submit.disabled = false;
          submit.innerHTML = Views.memberImport.submitLabel(ok.length - done);
          if (done) toast(_t('დაემატა {n}, დანარჩენი ვერა — შეასწორეთ და სცადეთ ისევ', { n: done }), 'warning');
        }
      });
      recompute();
      countEl.focus();
      countEl.select();
    },
  });
}

/** ყველა წევრი ერთ ცხრილში (Excel-ის რეჟიმი): შეცვლა აკრეფით ან Excel-იდან ჩასმით; ინახება მხოლოდ შეცვლილი სტრიქონები. */
function memberSheetForm() {
  if (!window.Sheet || !window.Ubnebi || !Ubnebi.tableParse) return toast(_t('სიის გარჩევის მოდული ვერ ჩაიტვირთა'), 'error');
  if (!state.members.length) return toast(_t('ჯერ არცერთი წევრი არ არის დამატებული. დააჭირეთ „+ წევრის დამატება“.'), 'info');
  const C = memberCols();
  const COLS = [C.name, C.phone, C.email, C.notes, C.gender, C.pioneer, C.groupId, C.active];
  const KEYS = COLS.map((c) => c.key);
  const list = state.members.slice().sort((a, b) => a.name.localeCompare(b.name));
  const groupIds = new Set(memberGroups().map((g) => g.id));
  const orig = new Map(
    list.map((m) => [
      m.id,
      { name: m.name || '', phone: m.phone || '', email: m.email || '', notes: m.notes || '', gender: m.gender || '', pioneer: !!m.pioneer, groupId: groupIds.has(m.groupId) ? m.groupId : '', active: m.active !== false },
    ])
  );
  const same = (a, b) => KEYS.every((k) => (typeof a[k] === 'boolean' ? a[k] === b[k] : String(a[k]).trim() === String(b[k]).trim()));
  let sheet = null;
  let changes = [];

  openModal({
    title: _t('წევრების რედაქტირება ცხრილად'),
    wide: true,
    onClose: () => sheet && sheet.destroy(),
    body: Views.memberImport.editForm(),
    onMount(el) {
      const form = $('#memberSheetForm', el);
      const submit = $('#memberSheetSubmit', el);
      const summary = $('#importSummary', el);
      const recompute = () => {
        const rows = sheet.rows();
        const names = new Map();
        rows.forEach((r) => {
          const k = r.values.name.trim().toLowerCase();
          if (k) names.set(k, (names.get(k) || 0) + 1);
        });
        changes = [];
        let bad = 0;
        rows.forEach((r, i) => {
          const o = orig.get(r.id);
          const v = r.values;
          const changed = o && !same(o, v);
          let status = '';
          if (!v.name.trim()) {
            status = Views.memberImport.status({ ok: false, label: _t('სახელი ცარიელია') });
            bad++;
          } else if (names.get(v.name.trim().toLowerCase()) > 1) status = Views.memberImport.status({ ok: false, label: _t('სიაში ორჯერაა'), warn: true });
          if (changed && v.name.trim()) {
            changes.push({ id: r.id, body: { ...v, name: v.name.trim() } });
            if (!status) status = `<span class="status-pill available">${_t('შეიცვლება')}</span>`;
          }
          r.tr.classList.toggle('sheet__row--changed', !!changed);
          sheet.setStatus(i, status);
        });
        summary.innerHTML = changes.length ? `<span class="status-pill available">${_t('{n} შეიცვლება', { n: changes.length })}</span>` : '';
        if (bad) summary.innerHTML += `<span class="status-pill dueSoon">${_t('{n} სტრიქონს სახელი არ აქვს — არ შეინახება', { n: bad })}</span>`;
        submit.disabled = !changes.length;
        submit.innerHTML = Views.memberImport.saveLabel(changes.length);
      };
      sheet = Sheet.mount($('#sheetHost', el), {
        cols: COLS,
        fixed: true,
        status: true,
        rows: list.map((m) => ({ id: m.id, values: orig.get(m.id) })),
        selInfo: $('#sheetSel', el),
        headerKeys: memberHeaderKeys,
        onChange: recompute,
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        recompute();
        const todo = changes.slice();
        if (!todo.length) return;
        submit.disabled = true;
        let done = 0;
        const success = await act(async () => {
          for (const c of todo) {
            submit.innerHTML = Views.memberImport.progress(done + 1, todo.length);
            await api('PUT', `/api/members/${c.id}`, c.body);
            done++;
          }
          closeModal(false);
        }, _t('შეიცვალა {n} წევრი', { n: todo.length }));
        if (!success) {
          submit.disabled = false;
          submit.innerHTML = Views.memberImport.saveLabel(todo.length - done);
          if (done) toast(_t('შეიცვალა {n}, დანარჩენი ვერა — შეასწორეთ და სცადეთ ისევ', { n: done }), 'warning');
        }
      });
      recompute();
      sheet.focusCell(0, 0);
    },
  });
}

async function deleteMember(id) {
  const m = byId(state.members, id);
  if (!m) return;
  if (m.activeCount) return toast(_t('წევრს გაცემული უბანი აქვს — ჯერ დააბრუნეთ'), 'error');
  const ok = await confirmDialog(_t('წავშალოთ წევრი „{name}“? ისტორიაში სახელი შენარჩუნდება.', { name: m.name }), {
    okLabel: _t('წაშლა'),
    danger: true,
  });
  if (!ok) return;
  detailCtx = null;
  await act(() => api('DELETE', `/api/members/${id}`), _t('წევრი წაიშალა'));
}
