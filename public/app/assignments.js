'use strict';
/* უბნების მენეჯერი — გაცემა და დაბრუნება. იერსახე: views/assignments.js. */

/* ---------- assignments ---------- */
/** ტელეფონზე openModal-ის ფოკუსი კლავიატურას გახსნიდა და სიას დაფარავდა */
const blurOnPhone = () => terrNarrow.matches && document.activeElement && document.activeElement.blur();

/** ვის შეიძლება მიეცეს უბანი: ჯერ ისინი, ვისაც ახლა უბანი არ აქვს */
function assignPeople(q) {
  const has = new Map();
  for (const t of state.territories) if (t.current) has.set(t.current.memberId, [...(has.get(t.current.memberId) || []), `№${t.number}`]);
  return state.members
    .filter((m) => m.name.toLowerCase().includes(q))
    .map((m) => ({ id: m.id, name: m.name, group: groupLabel(m.groupId), has: has.get(m.id) || [] }))
    .sort((a, b) => !!a.has.length - !!b.has.length || a.name.localeCompare(b.name));
}

/** გაცემის ფანჯარა: სახელის არჩევა და შეცვლა, თარიღების გახსნა */
function bindAssignForm(el, form) {
  const search = $('#asgSearch', el);
  const pick = (id) => {
    const m = byId(state.members, id);
    form.memberId.value = m ? m.id : '';
    $('#asgName', el).textContent = m ? m.name : '';
    $('#asgFind', el).hidden = !!m;
    $('#asgRest', el).hidden = !m;
    // კლავიატურით: სახელის შემდეგ Enter გასცემს, „სხვა სახელი“ ისევ ძებნაზე აბრუნებს
    if (!terrNarrow.matches) (m ? $('[type=submit]:not([disabled])', form) || $('[name=card]:checked', form) : search).focus();
  };
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    $('#asgPeople', el).innerHTML = Views.assignments.people(assignPeople(q), !!q);
  });
  // Enter პირველ ნაპოვნს ირჩევს და ფორმას არ აგზავნის
  search.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = search.value.trim().toLowerCase();
    const first = q && assignPeople(q)[0];
    if (first) pick(first.id);
  });
  $('#asgPeople', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-member]');
    if (b) pick(b.dataset.member);
  });
  $('#asgChange', el).addEventListener('click', () => pick(''));
  // დასაბეჭდი ან დაკარგული ბარათი: სხვა პასუხის არჩევა ღილაკს ხსნის, „დაბლოკილია“ ისევ კეტავს
  const lock = $('#asgLock', el);
  if (lock)
    lock.addEventListener('change', () => {
      const locked = form.card.value === 'locked';
      const btn = $('[type=submit]', form);
      btn.disabled = locked;
      btn.innerHTML = Views.assignments.submitLabel(locked);
      $('svg', lock).outerHTML = ico(locked ? 'lock' : 'unlock');
    });
  $('#asgDates', el).addEventListener('click', () => {
    $('#asgSum', el).hidden = true;
    $('#asgDateBox', el).hidden = false;
  });
}

function assignForm(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t) return;
  if (t.current) return toast(_t('ეს უბანი უკვე გაცემულია'), 'error');
  if (!state.members.length) return toast(_t('ჯერ დაამატეთ კრების წევრები'), 'error');
  const ctx = terrCtx(territoryId);
  const today = todayNow();
  const months = state.settings.defaultMonths;
  terrModal(territoryId, {
    title: _t('უბნის გაცემა — {title}', { title: terrTitle(t) }),
    body: Views.assignments.assignForm({
      cardLost: !!t.cardLostAt,
      cardPrint: !!t.cardPrintAt,
      issue: t.issue && t.issue.text,
      dates: !terrNarrow.matches,
      today,
      dueAt: addMonths(today, months),
      months,
      people: Views.assignments.people(assignPeople('')),
    }),
    back: terrPanelOn() && !!ctx,
    onMount(el) {
      const form = $('#assignForm', el);
      bindAssignForm(el, form);
      form.assignedAt.addEventListener('change', () => {
        if (form.assignedAt.value) form.dueAt.value = addMonths(form.assignedAt.value, months);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (form.card && form.card.value === 'locked') return;
        const have = !!form.card && ['printed', 'found'].includes(form.card.value); // ბარათი ხელთაა — ნიშანი იხსნება
        const body = {
          territoryId,
          memberId: form.memberId.value,
          assignedAt: form.assignedAt.value,
          dueAt: form.dueAt.value,
          notes: form.notes.value,
        };
        const ok = await act(async () => {
          await api('POST', '/api/assignments', body);
          if (have) await api('PUT', `/api/territories/${territoryId}/${t.cardLostAt ? 'card-lost' : 'card-print'}`, t.cardLostAt ? { lost: false } : { print: false });
          closeModal(false);
        }, _t('უბანი {title} გაიცა', { title: terrTitle(t) }));
        if (ok) pushPaper();
        if (ok) shareAfterAssign(territoryId, ctx);
      });
    },
  });
  blurOnPhone();
}

function returnForm(assignmentId) {
  const a = byId(state.assignments, assignmentId);
  if (!a || a.returnedAt) return toast(_t('ჩანაწერი ვერ მოიძებნა'), 'error');
  const ctx = terrCtx(a.territoryId);
  terrModal(a.territoryId, {
    title: _t('უბნის დაბრუნება — №{number}', { number: a.territoryNumber }),
    body: Views.assignments.returnForm({ a, today: todayNow(), t: byId(state.territories, a.territoryId) }),
    back: terrPanelOn() && !!ctx,
    onMount(el) {
      const form = $('#returnForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ok = await act(async () => {
          await api('POST', `/api/assignments/${assignmentId}/return`, {
            returnedAt: form.returnedAt.value,
            notes: form.notes.value,
          });
          closeModal(false);
        }, _t('უბანი №{number} დაბრუნდა', { number: a.territoryNumber }));
        if (ok) pushPaper();
        if (ok) reopenDetail(ctx);
      });
    },
  });
  blurOnPhone();
}

/** უბნის ძებნით არჩევის ფანჯარა (დაფის სწრაფი მოქმედებები). kind = 'assign' | 'return'; იერსახე: Views.assignments.pickList. */
function quickPickModal({ title, items, query, kind, onPick }) {
  let q = '';
  const draw = () => Views.assignments.pickList({ kind, items: q ? items.filter((t) => query(t, q)) : items });
  openModal({
    title,
    wide: true,
    body: Views.assignments.pickBody(draw()),
    onMount(el) {
      const bind = () =>
        $$('[data-pick]', el).forEach((b) =>
          b.addEventListener('click', () => {
            const t = items.find((x) => x.id === b.dataset.pick);
            if (t) onPick(t);
          })
        );
      $('#qpSearch', el).addEventListener('input', (e) => {
        q = e.target.value.trim().toLowerCase();
        $('#qpList', el).innerHTML = draw();
        bind();
      });
      bind();
    },
  });
}

function quickAssignPicker() {
  const items = state.territories.filter((t) => !isAssigned(t));
  if (!items.length) return toast(_t('გასაცემი უბანი არ არის'), 'error');
  quickPickModal({
    title: _t('უბნის გაცემა — აირჩიეთ უბანი'),
    items,
    query: (t, s) => [t.number, t.name].some((v) => String(v || '').toLowerCase().includes(s)),
    kind: 'assign',
    onPick: (t) => assignForm(t.id),
  });
}

function quickReturnPicker() {
  const items = state.territories.filter(isAssigned);
  if (!items.length) return toast(_t('გაცემული უბანი არ არის'), 'error');
  quickPickModal({
    title: _t('უბნის დაბრუნება — აირჩიეთ უბანი'),
    items,
    query: (t, s) =>
      [t.number, t.name, t.current && t.current.memberName].some((v) => String(v || '').toLowerCase().includes(s)),
    kind: 'return',
    onPick: (t) => returnForm(t.current.id),
  });
}

function assignmentForm(id) {
  const a = byId(state.assignments, id);
  if (!a) return;
  const ctx = detailCtx;
  const members = state.members;
  const hasMember = members.some((m) => m.id === a.memberId);
  openModal({
    title: _t('ჩანაწერის რედაქტირება — №{number}', { number: a.territoryNumber }),
    body: Views.assignments.editForm({ a, members, hasMember, del: can('history') }),
    onMount(el) {
      const form = $('#asgForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          memberId: form.memberId.value,
          assignedAt: form.assignedAt.value,
          dueAt: form.dueAt.value,
          returnedAt: form.returnedAt.value || null,
          notes: form.notes.value,
        };
        const ok = await act(async () => {
          await api('PUT', `/api/assignments/${id}`, body);
          closeModal(false);
        }, _t('ჩანაწერი შენახულია'));
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

async function deleteAssignment(id) {
  const a = byId(state.assignments, id);
  if (!a) return;
  const ctx = detailCtx;
  const ok = await confirmDialog(
    _t('წავშალოთ ჩანაწერი: №{number} — {name}, {date}?', { number: a.territoryNumber, name: a.memberName, date: fmtDate(a.assignedAt) }),
    { okLabel: _t('წაშლა'), danger: true }
  );
  if (!ok) return reopenDetail(ctx);
  const done = await act(() => api('DELETE', `/api/assignments/${id}`), _t('ჩანაწერი წაიშალა'));
  if (done) reopenDetail(ctx);
}
