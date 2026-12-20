'use strict';
/* უბნების მენეჯერი — გაცემა და დაბრუნება. იერსახე: views/assignments.js. */

/* ---------- assignments ---------- */
function assignForm(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t) return;
  if (t.current) return toast(_t('ეს უბანი უკვე გაცემულია'), 'error');
  const members = state.members.filter((m) => m.active);
  if (!members.length) return toast(_t('ჯერ დაამატეთ კრების წევრები'), 'error');
  const ctx = detailCtx;
  const today = state.today;
  openModal({
    title: _t('უბნის გაცემა — {title}', { title: terrTitle(t) }),
    body: Views.assignments.assignForm({ cardLost: !!t.cardLostAt, members, today, dueAt: addMonths(today, state.settings.defaultMonths) }),
    onMount(el) {
      const form = $('#assignForm', el);
      form.assignedAt.addEventListener('change', () => {
        if (form.assignedAt.value) form.dueAt.value = addMonths(form.assignedAt.value, state.settings.defaultMonths);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          territoryId,
          memberId: form.memberId.value,
          assignedAt: form.assignedAt.value,
          dueAt: form.dueAt.value,
          notes: form.notes.value,
        };
        const ok = await act(async () => {
          await api('POST', '/api/assignments', body);
          closeModal(false);
        }, _t('უბანი {title} გაიცა', { title: terrTitle(t) }));
        if (ok) shareAfterAssign(territoryId, ctx);
      });
    },
  });
}

function returnForm(assignmentId) {
  const a = byId(state.assignments, assignmentId);
  if (!a || a.returnedAt) return toast(_t('ჩანაწერი ვერ მოიძებნა'), 'error');
  const ctx = detailCtx;
  openModal({
    title: _t('უბნის დაბრუნება — №{number}', { number: a.territoryNumber }),
    body: Views.assignments.returnForm({ a, today: state.today }),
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
        if (ok) reopenDetail(ctx);
      });
    },
  });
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
    body: Views.assignments.editForm({ a, members, hasMember }),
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
