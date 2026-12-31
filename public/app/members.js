'use strict';
/* უბნების მენეჯერი — წევრები და სიის ჩასმა. */

/* ---------- members ---------- */
let memberTab = 'list'; // 'list' | 'groups'
let memberFilter = 'all'; // 'all' | ჯგუფის id | 'none' (ჯგუფის გარეშე) | 'pio' (პიონერები) | 'stand' / 'nostand' (სტენდზე დგას / არ დგას)
let memberSort = { k: 'name', d: 1 };
let memberMarking = false; // მონიშვნის რეჟიმი: სიაში „პიონერი“ და „სტენდი“ ღილაკებია
let memberPicking = false; // ტელეფონზე ჩექბოქსების რეჟიმი (კომპიუტერზე ჩექბოქსი ყოველთვის ჩანს)
let memberUndo = null; // ბოლო ერთიანი ცვლილება: [{ id, body (რაც მანამდე ეწერა) }]
let memberPickLast = ''; // Shift-ით შუალედის მოსანიშნად
const memberPicked = new Set(); // ჩექბოქსით მონიშნული მაუწყებლები (ფილტრის შეცვლისას რჩება)
let memberSel = null; // პანელში გახსნილი მაუწყებელი — სიაში მონიშნულია

/** ვიწრო ეკრანი: ცხრილის ნაცვლად სტრიქონები და ქვემოდან ამოსული ფანჯრები */
const memberNarrow = matchMedia('(max-width: 640px)');
memberNarrow.addEventListener('change', () => view === 'members' && renderMembers());
/** ბარათი და ფორმა გვერდით პანელში იხსნება: ფართო ეკრანი და მაუწყებლების გვერდი. სხვაგან ჩვეულებრივი ფანჯარაა. */
const memberPanelOn = () => view === 'members' && !memberNarrow.matches;
const memberPickOn = () => can('members') && !memberMarking && memberTab === 'list' && (!memberNarrow.matches || memberPicking);
const markMember = () => $$('#memberList tr[data-id], #memberGroups li a[data-id]').forEach((r) => r.classList.toggle('on', r.dataset.id === memberSel));

const xlsxLabel = () => `${_t('Excel ფაილი')} <span class="mb-n">${memberShown().length}</span>`;
/** „⋯“: კომპიუტერზე ჩამოშლილი, ტელეფონზე ფანჯარა. ჯგუფების ღილაკები კომპიუტერზე თვითონ ჩანართშია. */
function memberPageMenu() {
  const wide = !memberNarrow.matches;
  if (memberTab === 'groups')
    return wide
      ? []
      : [
          can('groups') && { action: 'group-add', icon: 'plus', label: _t('ჯგუფის დამატება') },
          memberGroups().length && { action: 'group-view', icon: 'eye', label: _t('ნახვა') },
          memberGroups().length && { action: 'group-print', icon: 'print', label: _t('ბეჭდვა') },
          memberGroups().length && { action: 'group-xlsx', icon: 'download', label: _t('Excel ფაილი (A4)') },
        ].filter(Boolean);
  return [
    can('members') && !wide && state.members.length && { action: 'member-picking', id: '1', icon: 'check-circle', label: _t('რამდენიმეს მონიშვნა') },
    can('members') && state.members.length && { action: 'member-marking', id: '1', icon: 'check', label: _t('პიონერის და სტენდის მონიშვნა') },
    can('members') && { action: 'member-import', icon: 'list', label: _t('სიის ჩასმა') },
    can('members') && wide && { action: 'member-sheet', icon: 'grid', label: _t('ცხრილად რედაქტირება') },
    state.members.length && { action: 'member-xlsx', icon: 'download', label: xlsxLabel() },
  ].filter(Boolean);
}

function renderMembers() {
  $('#view-members').innerHTML = Views.members.page({
    wide: !memberNarrow.matches,
    tab: memberTab,
    total: state.members.length,
    groupCount: memberGroups().length,
    search: memberSearch,
    menu: memberPageMenu(),
    pick: can('members') && state.members.length > 1,
  });
  $$('#memberTabs [data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      memberTab = b.dataset.tab;
      memberSearch = '';
      memberFilter = 'all';
      memberMarking = false;
      memberPickStop();
      if ($('#modal-root .overlay--side')) closeModal(true);
      renderMembers();
    })
  );
  // გვერდი განახლდა (მაგ. სხვამ შეცვალა) — ღია პანელმაც ახალი უნდა აჩვენოს
  if (memberSel && $('#modal-root .overlay--side .mb-view')) {
    if (byId(state.members, memberSel)) showMember(memberSel);
    else closeModal(true);
  }
  if (memberTab === 'groups') return renderMemberGroups();
  const search = $('#memberSearch');
  if (search)
    search.addEventListener('input', (e) => {
      memberSearch = e.target.value;
      renderMemberList();
    });
  const list = $('#memberList');
  // ჩექბოქსი სტრიქონშია და სტრიქონზე დაჭერა ბარათს ხსნის — აქ აღარ უნდა გავიდეს
  list.addEventListener('click', (e) => {
    const box = e.target.closest('.mb-pick') && e.target.matches('input') && e.target;
    if (e.target.closest('.mb-pick')) e.stopPropagation();
    if (box && box.dataset.pick) memberPickRange(box.dataset.pick, box.checked, e.shiftKey);
  });
  list.addEventListener('change', (e) => {
    if (e.target.id === 'memberPickAll') memberPickMany(memberShown().map((m) => m.id), e.target.checked);
  });
  $('#memberBulk').addEventListener('change', (e) => {
    if (e.target.id !== 'memberBulkGroup' || !e.target.value) return;
    memberBulk({ groupId: e.target.value === '-' ? '' : e.target.value });
  });
  renderMemberList();
}

/* ---------- სამქადაგებლო ჯგუფები (settings.groups; წევრს — groupId) ---------- */
const memberGroups = () => state.settings.groups || [];
const WEEKDAYS_SHORT = () => [_t('ორშ'), _t('სამ'), _t('ოთხ'), _t('ხუთ'), _t('პარ'), _t('შაბ'), _t('კვ')];
const WEEKDAYS_LONG = () => [_t('ორშაბათი'), _t('სამშაბათი'), _t('ოთხშაბათი'), _t('ხუთშაბათი'), _t('პარასკევი'), _t('შაბათი'), _t('კვირა')];

/** ჯგუფი ისე, როგორც ხალხი იცნობს: ზედამხედველის გვარი (Ubnebi.stand.groupNames). fallback — სახელი, თუ ჯგუფი აქ არ არის. */
let groupLabels = { groups: null, members: null, names: new Map() };
function groupLabel(id, fallback) {
  const groups = memberGroups();
  if (groupLabels.groups !== groups || groupLabels.members !== state.members) groupLabels = { groups, members: state.members, names: Ubnebi.stand.groupNames(groups, state.members) };
  return groupLabels.names.get(id) || fallback || '';
}
/** ვისაც ზედამხედველი არ აქვს მითითებული (ან სიიდან წაიშალა): ასეთი ჯგუფი ნომრით ჩანს */
const groupsBare = () => memberGroups().filter((g) => !byId(state.members, g.overseerId));
const bareModel = () => (can('groups') ? groupsBare().length : 0);

/** „შაბათი 10:00, კვირა 11:00“. g — Ubnebi.stand.groupBoard-ის ჯგუფი */
const groupWhen = (g) => g.times.map((t) => `${WEEKDAYS_LONG()[t.weekday - 1]} ${t.time}`).join(', ');

/** ჯგუფი ტელეფონზე: ვინ არის და როდის იკრიბება. id '' — ჯგუფის გარეშე დარჩენილები */
function showGroup(id) {
  const g = Ubnebi.stand.groupBoard(memberGroups(), state.members).find((x) => x.id === id);
  if (!g) return;
  const own = (memberGroups().find((x) => x.id === id) || {}).name;
  openModal({
    title: g.name,
    extra: id && can('groups') ? `<button class="icon-btn tp-more" data-action="group-more" data-id="${esc(id)}">${ico('more', '', _t('მოქმედებები'))}</button>` : '',
    body: Views.members.groupCard({ id, own: own === g.name ? '' : own, overseer: g.overseer, when: groupWhen(g), people: g.members, canEdit: can('groups') }),
  });
}

/** ჯგუფების დაფა: თითო ჯგუფი — სვეტი, ზემოთ ზედამხედველი და შეხვედრის დრო; ბოლოს — ჯგუფის გარეშე დარჩენილები. */
/** edit — გვერდზე, სადაც ჯგუფები იცვლება, სათაურში ზედამხედველიც წერია; ფურცელზე მხოლოდ დრო */
const groupBoardModel = (edit = false) => Ubnebi.stand.groupBoard(memberGroups(), state.members).map((g) => ({ id: g.id, head: Ubnebi.stand[edit ? 'groupHeadFull' : 'groupHead'](g), people: g.members.map((m) => ({ id: m.id, name: m.name })) }));

function renderMemberGroups() {
  const el = $('#memberGroups');
  if (!el || memberTab !== 'groups') return;
  if (memberNarrow.matches) {
    const list = memberGroups().length ? Ubnebi.stand.groupBoard(memberGroups(), state.members) : [];
    el.innerHTML = Views.members.groupList({ list: list.map((g) => ({ id: g.id, label: g.name, when: groupWhen(g), count: g.members.length, loose: !g.id })), bare: bareModel(), twice: twiceModel() });
    return;
  }
  const board = groupBoardModel(true);
  const loose = board.find((g) => !g.id);
  el.innerHTML = Views.members.groups({ board, groupCount: memberGroups().length, looseCount: loose ? loose.people.length : 0, bare: bareModel(), twice: twiceModel() });
  markMember();
}

function groupForm(id) {
  const groups = memberGroups();
  const group = id ? groups.find((g) => g.id === id) : null;
  if (id && !group) return;
  const nameOf = new Map(groups.map((g) => [g.id, groupLabel(g.id)]));
  const long = WEEKDAYS_LONG();
  openModal({
    title: group ? _t('ჯგუფის რედაქტირება') : _t('ახალი ჯგუფი'),
    body: Views.members.groupForm({
      group,
      overseerId: (group && group.overseerId) || '',
      days: long.map((label, i) => ({ value: i + 1, label, time: (((group && group.meetings) || []).find((m) => m.weekday === i + 1) || {}).time || '' })),
      members: state.members
        .map((m) => ({ id: m.id, name: m.name, checked: !!group && m.groupId === group.id, other: group && m.groupId === group.id ? '' : nameOf.get(m.groupId) || '' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }),
    onMount(el) {
      const form = $('#groupForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const gid = group ? group.id : Ubnebi.domain.makeCtx().uuid(); // crypto.randomUUID http-ზე (LAN) არ არის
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

/** ყველა ჯგუფის ზედამხედველი ერთ ფანჯარაში. ვინც ჯგუფის ზედამხედველად მოწვეულია, წინასწარ არჩეულია — შენახვამდე არაფერი იცვლება. */
function groupOverseersForm() {
  const groups = memberGroups();
  if (!groups.length || !can('groups')) return;
  const S = Ubnebi.stand;
  const D = Ubnebi.domain;
  const focus = state.settings.focus || {};
  const byName = (a, b) => a.name.localeCompare(b.name);
  const guess = (g) => {
    for (const email of Object.keys(focus)) {
      if (!D.focusGroups(D.focusOf(state.settings, email)).includes(g.id)) continue;
      const key = S.nameKey(D.nameOf(state.settings, email) || '');
      const m = state.members.find((x) => (x.email && x.email.toLowerCase() === email.toLowerCase()) || (key && S.nameKey(x.name) === key));
      if (m) return m.id;
    }
    return '';
  };
  openModal({
    title: _t('ჯგუფების ზედამხედველები'),
    body: Views.members.overseersForm(
      groups.map((g) => {
        const set = byId(state.members, g.overseerId);
        const id = set ? set.id : guess(g);
        const men = state.members.filter((m) => m.gender !== 'f' || m.id === id);
        return {
          id: g.id,
          name: g.name,
          when: groupWhen({ times: g.meetings || [] }),
          who: state.members.filter((m) => m.groupId === g.id).sort(byName).slice(0, 3).map((m) => m.name).join(', '),
          overseerId: id,
          guessed: !set && !!id,
          mine: men.filter((m) => m.groupId === g.id).sort(byName),
          others: men.filter((m) => m.groupId !== g.id).sort(byName),
        };
      })
    ),
    focus: !memberNarrow.matches,
    onMount(el) {
      const form = $('#overseersForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        // ფანჯრის გახსნის მერე ჯგუფები შეიძლება სინქრონიზაციამ შეცვალა — ახლანდელზე იწერება
        const next = memberGroups().map(({ overseerId, ...g }) => {
          const id = fd.has(g.id) ? String(fd.get(g.id)) : overseerId;
          return id ? { ...g, overseerId: id } : g;
        });
        const ok = await act(() => api('PUT', '/api/settings', { groups: next }), _t('ზედამხედველები შენახულია'));
        if (ok) closeModal(false);
      });
    },
  });
}

/**
 * ჯგუფების ცხრილის რეჟიმი: თითო ჯგუფი — სვეტი, უჯრაში — სახელი. ჩასმული სახელები მაუწყებლების სიას ედრება
 * (სიტყვების რიგის გარეშე); ვინც ვერ მოიძებნა — „დამატება“ ან ჩასწორება; გაურკვეველი ან ორჯერ ჩაწერილი სახელით არ ინახება.
 */
function groupSheetForm() {
  const S = Ubnebi.stand;
  const groups = memberGroups();
  if (!groups.length || !window.Sheet) return;
  const cols = groups.map((g, i) => ({ key: `g${i}`, label: groupLabel(g.id), type: 'text' }));
  const board = S.groupBoard(groups, state.members).filter((g) => g.id);
  const max = Math.max(0, ...board.map((g) => g.members.length));
  const byKey = new Map(); // სახელის გასაღები → მაუწყებლები (ერთი სახელი ორს შეიძლება ერქვას)
  for (const m of state.members) byKey.set(S.nameKey(m.name), [...(byKey.get(S.nameKey(m.name)) || []), m]);
  const groupIds = new Set(groups.map((g) => g.id));
  const lower = (s) => String(s || '').trim().toLowerCase();
  const asNew = new Set(); // სახელის გასაღებები, რომლებიც ახალ მაუწყებლად დაემატება
  let sheet = null;
  let plan = null; // { moves: [{ id, groupId }], fresh: [{ name, groupId }] } ან null, თუ გასარკვევია

  openModal({
    title: _t('სამქადაგებლო ჯგუფები — ცხრილის რეჟიმი'),
    wide: true,
    onClose: () => sheet && sheet.destroy(),
    body: Views.members.groupSheet(),
    onMount(el) {
      const form = $('#groupSheetForm', el);
      const submit = $('#groupSheetSubmit', el);
      const summary = $('#groupSheetSummary', el);
      const issues = $('#groupSheetIssues', el);
      const inputOf = (tr, c) => $(`td[data-c="${c}"] input`, tr);

      /** შევსებული უჯრები: [{ tr, c, name, key }] */
      const cells = () => {
        const out = [];
        for (const row of sheet.rows())
          cols.forEach((col, c) => {
            const name = String(row.values[col.key] || '').replace(/\s+/g, ' ').trim();
            const key = S.nameKey(name);
            const td = $(`td[data-c="${c}"]`, row.tr);
            td.className = '';
            td.title = '';
            if (key) out.push({ tr: row.tr, td, c, name, key });
          });
        return out;
      };

      const recompute = () => {
        const all = cells();
        const where = new Map();
        for (const x of all) where.set(x.key, [...(where.get(x.key) || []), x]);
        const unknown = [];
        const twice = [];
        const fresh = [];
        const moves = [];
        const placed = new Map(); // მაუწყებლის id → ჯგუფის id
        const used = new Set(where.keys());
        for (const [key, list] of where) {
          const same = byKey.get(key) || [];
          const gname = cols[list[0].c].label;
          if (list.length > Math.max(1, same.length)) {
            twice.push({ name: list[0].name, groups: list.map((x) => cols[x.c].label) });
            list.forEach((x) => (x.td.className = 'sheet__cell--bad', x.td.title = _t('ორჯერ წერია')));
          } else if (same.length) {
            // ჯერ ის, ვინც ამ ჯგუფში უკვეა; მერე — ვინც სხვა ჯგუფიდან გადმოვიდა; ბოლოს — უჯგუფო
            const left = same.slice();
            const take = (x, i) => i >= 0 && placed.set(left.splice(i, 1)[0].id, groups[x.c].id);
            const rest = list.filter((x) => !take(x, left.findIndex((m) => m.groupId === groups[x.c].id)));
            for (const x of rest) take(x, Math.max(0, left.findIndex((m) => groupIds.has(m.groupId))));
          }
          else if (asNew.has(key)) {
            fresh.push({ key, name: list[0].name, group: gname, groupId: groups[list[0].c].id });
            list[0].td.className = 'sheet__cell--new';
            list[0].td.title = _t('დაემატება ახალ მაუწყებლად');
          } else {
            unknown.push({ key, name: list[0].name, group: gname, similar: S.similar(list[0].name, state.members, 3, used).map((s) => ({ id: s.id, name: s.name })) });
            list[0].td.className = 'sheet__cell--warn';
            list[0].td.title = _t('სიაში ვერ მოიძებნა — დაამატეთ ან ჩაასწორეთ');
          }
        }
        const loose = [];
        for (const m of state.members) {
          const to = placed.get(m.id) || (groupIds.has(m.groupId) ? '' : m.groupId || '');
          if (to !== (m.groupId || '')) moves.push({ id: m.id, groupId: to });
          if (!placed.has(m.id)) loose.push(m.name);
        }
        const blocked = unknown.length + twice.length;
        plan = blocked ? null : { moves, fresh };
        issues.innerHTML = Views.members.groupSheetIssues({ unknown, twice, fresh, loose: loose.sort((a, b) => a.localeCompare(b)) });
        summary.textContent = blocked
          ? _t('გასარკვევია: {n}', { n: blocked })
          : moves.length + fresh.length
            ? [moves.length ? _t('ჯგუფი შეეცვლება: {n}', { n: moves.length }) : '', fresh.length ? _t('დაემატება: {n}', { n: fresh.length }) : ''].filter(Boolean).join(' · ')
            : _t('ცვლილება არ არის');
        submit.disabled = !!blocked || !(moves.length + fresh.length);
      };

      /** Excel-იდან ჩასმა: ნომრების სვეტი გამოიტოვება; თუ პირველი სტრიქონი ჯგუფების სახელებია — სვეტები სახელით ლაგდება. */
      const pasteMap = (rows, start) => {
        const width = Math.max(...rows.map((r) => r.length));
        const keep = [];
        for (let j = 0; j < width; j++) if (rows.some((r) => String(r[j] || '').trim() && !/^\d+[.)]?$/.test(String(r[j]).trim()))) keep.push(j);
        if (!keep.length) return [];
        const head = keep.map((j) => {
          const t = lower(rows[0][j]);
          // სვეტის თავზე ზედამხედველის სახელიც შეიძლება ეწეროს. ის სიაშიც პირველია, ამიტომ სათაურად მხოლოდ მაშინ ითვლება, თუ დრო ახლავს ან ქვემოთაც მეორდება
          const over = (n) => n && ((t.startsWith(`${n} `) && /\d:\d\d/.test(t)) || (t === n && rows[1] && lower(rows[1][j]) === n));
          return groups.findIndex((g, i) => t && (t === lower(g.name) || t.startsWith(`${lower(g.name)} `) || t === lower(cols[i].label) || over(lower((byId(state.members, g.overseerId) || {}).name))));
        });
        const hasHead = head.some((i) => i >= 0);
        const data = hasHead ? rows.slice(1) : rows;
        const colOf = keep.map((_, n) => (hasHead ? head[n] : start.c + n));
        return data.map((r, i) => ({
          r: start.r + i,
          values: Object.fromEntries(keep.map((j, n) => [colOf[n] >= 0 && colOf[n] < cols.length ? cols[colOf[n]].key : '', /^\d+[.)]?$/.test(String(r[j] || '').trim()) ? '' : r[j] || '']).filter(([k]) => k)),
        }));
      };

      sheet = Sheet.mount($('#groupSheetHost', el), {
        cols,
        rows: Array.from({ length: Math.max(8, max + 3) }, (_, i) => ({ values: Object.fromEntries(board.map((g, c) => [cols[c].key, g.members[i] ? g.members[i].name : ''])) })),
        selInfo: $('#groupSheetSel', el),
        pasteMap,
        onChange: recompute,
      });
      recompute();

      $('#groupSheetAddRow', el).addEventListener('click', () => {
        const tr = sheet.addRow();
        $('input', tr.querySelector('td[data-c]')).focus();
      });
      issues.addEventListener('click', (e) => {
        const b = e.target.closest('[data-gs]');
        if (!b) return;
        const key = b.dataset.key;
        if (b.dataset.gs === 'new') asNew.add(key);
        else if (b.dataset.gs === 'undo') asNew.delete(key);
        else if (b.dataset.gs === 'new-all') $$('[data-gs="new"]', issues).forEach((x) => asNew.add(x.dataset.key));
        else if (b.dataset.gs === 'use') {
          const m = byId(state.members, b.dataset.id);
          if (m) for (const x of cells()) if (x.key === key) inputOf(x.tr, x.c).value = m.name;
        }
        recompute();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        recompute();
        if (!plan) return toast(_t('ჯერ გაარკვიეთ მონიშნული სახელები'), 'warning');
        const todo = plan;
        submit.disabled = true;
        const ok = await act(async () => {
          for (const f of todo.fresh) {
            const m = await api('POST', '/api/members', { name: f.name });
            await api('PUT', `/api/members/${m.id}`, { groupId: f.groupId });
          }
          for (const mv of todo.moves) await api('PUT', `/api/members/${mv.id}`, { groupId: mv.groupId });
          closeModal(false);
        }, _t('ჯგუფები შენახულია'));
        if (!ok) submit.disabled = false;
      });
      sheet.focusCell(0, 0);
    },
  });
}

async function deleteGroup(id) {
  const group = memberGroups().find((g) => g.id === id);
  if (!group) return;
  if (!(await confirmDialog(_t('ჯგუფი „{name}“ წაიშლება; მისი მაუწყებლები ჯგუფის გარეშე დარჩებიან. გავაგრძელო?', { name: groupLabel(id) }), { okLabel: _t('წაშლა'), danger: true }))) return;
  await act(async () => {
    await api('PUT', '/api/settings', { groups: memberGroups().filter((g) => g.id !== id) });
    for (const m of state.members) if (m.groupId === id) await api('PUT', `/api/members/${m.id}`, { groupId: '' });
  }, _t('ჯგუფი წაიშალა'));
}

const congTitle = (t) => [t, state.settings.congregationName].filter(Boolean).join(' · ');
/** ჯგუფების ფურცელი: ყველა ერთ რიგში, ხუთი და მეტი კი ორ-სამ რიგად, თუ ასე სახელები უფრო მსხვილია ან ორ ხაზად აღარ იშლება. */
let groupsPaperLast = { key: '', html: '' }; // გაზომვა ძვირია და გვერდი ხშირად იხატება
function groupsPaperBest(title, board) {
  const key = JSON.stringify([title, board]);
  if (groupsPaperLast.key === key) return groupsPaperLast.html;
  let best = null;
  for (let bands = 1; bands <= (board.length > 4 ? 3 : 1); bands++) {
    const html = Views.members.groupsPaper({ title, board, per: Math.ceil(board.length / bands) });
    if (board.length < 5) best = { html };
    else {
      const fit = fitPaper(html);
      const score = fit.pt - (fit.wrap ? 5 : 0) - (fit.fits ? 0 : 20);
      if (!best || score >= best.score + 1) best = { html, score };
    }
  }
  groupsPaperLast = { key, html: best.html };
  return best.html;
}
const groupsPaperHtml = () => groupsPaperBest(congTitle(_t('სამქადაგებლო ჯგუფები')), groupBoardModel());
const groupsXlsxSheet = () => Ubnebi.stand.groupsSheet(memberGroups(), state.members, congTitle(_t('სამქადაგებლო ჯგუფები')));
const memberGroupActions = {
  'group-print': () => printHtml(groupsPaperHtml()),
  'group-view': () => paperView({ title: _t('სამქადაგებლო ჯგუფები'), html: groupsPaperHtml(), file: _t('სამქადაგებლო ჯგუფები'), sheets: () => [groupsXlsxSheet()] }),
  'group-overseers': () => groupOverseersForm(),
  'group-xlsx': () => saveXlsx([groupsXlsxSheet()], _t('სამქადაგებლო ჯგუფები')),
  'group-show': (id) => showGroup(id || ''),
  'group-more': (id) => terrMenuModal(groupLabel(id), [{ action: 'group-delete', id, icon: 'trash', label: _t('ჯგუფის წაშლა'), danger: true }]),
  'group-add': () => groupForm(null),
  'group-sheet': () => groupSheetForm(),
  'group-edit': (id) => groupForm(id),
  'group-delete': (id) => deleteGroup(id),
  'member-menu': () => terrMenuModal(_t('მოქმედებები'), memberPageMenu()),
  'member-more': (id) => {
    const m = byId(state.members, id);
    if (m) terrMenuModal(m.name, memberMenu(id));
  },
  'member-marking': (on) => {
    closeModal(true);
    memberPickStop();
    memberMarking = !!on;
    // პიონერების ან სტენდის ფილტრში შეცვლილი სახელი მაშინვე გაქრებოდა
    if (on && ['pio', 'stand', 'nostand'].includes(memberFilter)) memberFilter = 'all';
    renderMemberList();
    window.scrollTo(0, 0);
  },
  'member-picking': (on) => {
    closeModal(true);
    const next = !!on && !memberPicking; // იმავე ღილაკზე მეორე დაჭერა რეჟიმს ხურავს
    memberPickStop();
    memberMarking = false;
    memberPicking = next;
    renderMemberList();
  },
  'member-pick-all': () => memberPickMany(memberShown().map((m) => m.id), true),
  'member-bulk': (field) => memberBulk({ [field]: memberBulkState(field) !== 'true' }),
  'member-bulk-undo': () => memberBulkUndo(),
  'member-mark': (key, el) => memberMark(...key.split('|'), el),
  'member-filter': (id) => {
    memberFilter = id;
    renderMemberList();
  },
  'member-sort': (k) => {
    memberSort = { k, d: memberSort.k === k ? -memberSort.d : 1 };
    renderMemberList();
    const b = $(`#memberList [data-action="member-sort"][data-id="${k}"]`);
    if (b) b.focus();
  },
  'member-copy': async (id) => {
    const m = byId(state.members, id);
    if (!m) return;
    try {
      await navigator.clipboard.writeText(phoneMain(m.phone));
      toast(_t('ნომერი დაკოპირდა'));
    } catch (e) {
      window.prompt(_t('დააკოპირეთ ტექსტი:'), phoneMain(m.phone));
    }
  },
  'member-xlsx': () => memberXlsx(),
};

/** სიაში ორჯერ ჩაწერილი აქტიური მაუწყებლები (ერთნაირი სახელით) და რომელ ჯგუფებში არიან. */
const twiceModel = () => Ubnebi.stand.twice(state.members, memberGroups()).map((x) => ({ name: x.name, count: x.members.length, groups: x.groups }));

const memberMatches = (m, q) =>
  m.name.toLowerCase().includes(q) || String(m.phone || '').includes(q) || (/^[+\d][\d\s()-]*$/.test(q) && String(m.phone || '').replace(/\D/g, '').includes(q.replace(/\D/g, '')));
const MEMBER_FITS = {
  all: () => true,
  none: (m) => !memberGroups().some((g) => g.id === m.groupId),
  pio: (m) => !!m.pioneer,
  stand: (m) => !!m.active,
  nostand: (m) => !m.active,
};
const memberFits = (m, f) => (MEMBER_FITS[f] ? MEMBER_FITS[f](m) : m.groupId === f);
/** ფილტრები: ყველა, თითო ჯგუფი ზედამხედველის გვარით, ჯგუფის გარეშე, პიონერები, სტენდზე დგას / არ დგას. ცარიელი არ ჩანს. */
function memberChips() {
  const groups = memberGroups();
  return [
    { id: 'all', label: _t('ყველა') },
    ...groups.map((g) => ({ id: g.id, label: groupLabel(g.id) })),
    ...(groups.length ? [{ id: 'none', label: _t('ჯგუფის გარეშე') }] : []),
    { id: 'pio', label: _t('პიონერები') },
    { id: 'stand', label: _t('სტენდზე დგას') },
    { id: 'nostand', label: _t('სტენდზე არ დგას') },
  ]
    .map((c) => ({ ...c, n: state.members.filter((m) => memberFits(m, c.id)).length }))
    .filter((c) => c.n);
}
const memberQuery = () => memberSearch.trim().toLowerCase();
const MEMBER_KEYS = {
  name: (x) => x.name,
  group: (x) => x.group || '\uffff',
  stand: (x) => (x.active ? '0' : '1'),
  terr: (x) => String(999 - x.terrs.length),
};
/** რაც სიაში ახლა ჩანს (ფილტრი ან ძებნა, რიგი). ძებნა ყველა ჯგუფში ეძებს. Excel-შიც ეს მიდის. */
function memberShown() {
  const q = memberQuery();
  const held = new Map();
  for (const t of state.territories) {
    if (!t.current) continue;
    const left = t.current.daysLeft;
    const x = { number: t.number, cls: `c-${t.status}`, left: left < 0 ? _t('{n} დღე გადაცდა', { n: -left }) : daysLeftText(left) };
    held.set(t.current.memberId, [...(held.get(t.current.memberId) || []), x]);
  }
  const sort = memberNarrow.matches ? { k: 'name', d: 1 } : memberSort;
  const key = MEMBER_KEYS[sort.k];
  return state.members
    .filter((m) => (q ? memberMatches(m, q) : memberFits(m, memberFilter)))
    .map((m) => ({ ...m, group: groupLabel(m.groupId), terrs: held.get(m.id) || [] }))
    .sort((a, b) => sort.d * key(a).localeCompare(key(b), undefined, { numeric: true }) || a.name.localeCompare(b.name));
}

function renderMemberList() {
  const el = $('#memberList');
  if (!el || memberTab === 'groups') return;
  const q = memberQuery();
  const chips = memberChips();
  // ფილტრი დაცარიელდა (მაგ. ბოლო ჯგუფგარეშე ჯგუფში ჩაწერეს) — მთელი სია ჩანს
  if (!chips.some((c) => c.id === memberFilter)) memberFilter = 'all';
  const items = memberShown();
  const bar = $('#memberChips');
  if (bar) bar.innerHTML = Views.members.chips({ found: q ? items.length : null, active: memberFilter, chips });
  for (const id of memberPicked) if (!byId(state.members, id)) memberPicked.delete(id);
  el.innerHTML = (q ? '' : Views.members.bare(bareModel()) + Views.members.twice(twiceModel())) + (memberMarking && can('members') ? Views.members.marking(items) : Views.members.list({ items, total: state.members.length, sort: memberNarrow.matches ? null : memberSort, picked: memberPickOn() ? memberPicked : null }));
  renderMemberBulk(items);
  $$('#view-members .mb-n').forEach((n) => (n.textContent = items.length));
  markMember();
}

/* ---------- ჩექბოქსები: რამდენიმე მაუწყებლის ერთად შეცვლა ---------- */
function memberPickStop() {
  memberPicked.clear();
  memberPicking = false;
  memberUndo = null;
  memberPickLast = '';
}
/** სია თავიდან არ იხატება: მხოლოდ ჩექბოქსები და ქვედა ზოლი */
function memberPickPaint() {
  $$('#memberList [data-pick]').forEach((x) => (x.checked = memberPicked.has(x.dataset.pick)));
  renderMemberBulk();
}
function memberPickMany(ids, on) {
  for (const id of ids) on ? memberPicked.add(id) : memberPicked.delete(id);
  memberPickPaint();
}
function memberPickRange(id, on, shift) {
  const ids = $$('#memberList [data-pick]').map((x) => x.dataset.pick);
  const [a, b] = [ids.indexOf(memberPickLast), ids.indexOf(id)].sort((x, y) => x - y);
  memberPickLast = id;
  memberPickMany(shift && a >= 0 ? ids.slice(a, b + 1) : [id], on);
}
const memberPickedList = () => state.members.filter((m) => memberPicked.has(m.id));
/** 'true' — ყველა მონიშნულს აქვს, 'false' — არცერთს, 'mixed' — ზოგს */
function memberBulkState(field) {
  const list = memberPickedList();
  const n = list.filter((m) => m[field]).length;
  return !n ? 'false' : n === list.length ? 'true' : 'mixed';
}
function renderMemberBulk(items = memberShown()) {
  const el = $('#memberBulk');
  if (!el) return;
  const n = memberPicked.size;
  const all = $('#memberPickAll');
  if (all) {
    const on = items.filter((m) => memberPicked.has(m.id)).length;
    all.checked = !!on && on === items.length;
    all.indeterminate = !!on && on < items.length;
  }
  const show = memberPickOn() && (n || memberPicking);
  const a = document.activeElement;
  const key = a && el.contains(a) ? (a.id ? `#${a.id}` : `[data-action="${a.dataset.action}"][data-id="${a.dataset.id || ''}"]`) : '';
  el.innerHTML = show
    ? Views.members.bulk({
        n,
        more: items.filter((m) => !memberPicked.has(m.id)).length,
        shown: items.length,
        groups: memberGroups().map((g) => ({ id: g.id, name: groupLabel(g.id) })),
        pioneer: memberBulkState('pioneer'),
        active: memberBulkState('active'),
        undo: !!memberUndo,
      })
    : '';
  if (key && $(key, el)) $(key, el).focus({ preventScroll: true });
}
let memberBulkBusy = false;
async function memberBulkSave(todo) {
  if (memberBulkBusy) return false;
  memberBulkBusy = true;
  // მალე დასახატი ერთი დაჭერის ცვლილებები ჯერ შეინახოს
  await markQueue;
  const ok = await act(async () => {
    for (const x of todo) await api('PUT', `/api/members/${x.id}`, x.body);
  }, _t('შეიცვალა {n} მაუწყებელი', { n: todo.length }));
  memberBulkBusy = false;
  return ok;
}
async function memberBulk(body) {
  const [[field, value]] = Object.entries(body);
  const list = memberPickedList().filter((m) => (field === 'groupId' ? (m.groupId || '') !== value : !!m[field] !== value));
  if (!list.length) {
    renderMemberBulk();
    return toast(_t('ყველა მონიშნულს უკვე ასე უწერია'), 'info');
  }
  const before = list.map((m) => ({ id: m.id, body: { [field]: field === 'groupId' ? m.groupId || '' : !!m[field] } }));
  const names = new Map(list.map((m) => [m.id, m.name]));
  if (!(await memberBulkSave(list.map((m) => ({ id: m.id, body }))))) return;
  memberUndo = before;
  renderMemberBulk();
  if (field === 'active' && !value) for (const [id, name] of names) await standOffWarn(id, name);
}
async function memberBulkUndo() {
  const todo = (memberUndo || []).filter((x) => byId(state.members, x.id));
  if (!todo.length || !(await memberBulkSave(todo))) return;
  memberUndo = null;
  renderMemberBulk();
}

/** ნაჩვენები სია Excel-ად, A4 ფურცელზე */
function memberXlsx() {
  const items = memberShown();
  if (!items.length) return toast(_t('მაუწყებელი ვერ მოიძებნა'), 'error');
  const chip = !memberQuery() && memberFilter !== 'all' && memberChips().find((c) => c.id === memberFilter);
  const name = [_t('მაუწყებლები'), chip && chip.label].filter(Boolean).join(' · ');
  saveXlsx([Ubnebi.stand.membersSheet(items, congTitle(name))], name.replace(/[\\/:*?"<>|]/g, ' '));
}

/** ბარათი ან ფორმა: მაუწყებლების გვერდზე ფართო ეკრანზე გვერდითი პანელია. back — „გაუქმება“ უკან, ბარათზე აბრუნებს. */
function memberModal(id, { back = false, onMount, ...opts }) {
  const side = memberPanelOn();
  openModal({
    ...opts,
    side,
    onMount(m) {
      if (back) $$('.modal-body [data-close]', m).forEach((b) => b.addEventListener('click', () => showMember(id)));
      if (onMount) onMount(m);
    },
    onClose() {
      memberSel = null;
      markMember();
    },
  });
  memberSel = side ? id : null;
  markMember();
}

const memberMenu = (id) => [{ action: 'member-delete', id, icon: 'trash', label: _t('სიიდან წაშლა'), danger: true }];

function showMember(id) {
  const m = byId(state.members, id);
  if (!m) return;
  const narrow = memberNarrow.matches;
  memberModal(id, {
    title: m.name,
    extra: !can('members')
      ? ''
      : narrow
        ? `<button class="icon-btn tp-more" data-action="member-more" data-id="${id}">${ico('more', '', _t('მოქმედებები'))}</button>`
        : Views.territories.dropMenu(memberMenu(id), 'icon-btn tp-more'),
    body: Views.members.detail({
      member: m,
      narrow,
      group: groupLabel(m.groupId),
      intl: m.phone ? phoneIntl(m.phone) : '',
      current: state.territories.filter((t) => t.current && t.current.memberId === id),
      history: state.assignments.filter((a) => a.memberId === id && a.returnedAt).sort((a, b) => b.returnedAt.localeCompare(a.returnedAt)),
      canEdit: can('members'),
      canHistory: can('history'),
    }),
  });
  detailCtx = { type: 'member', id };
}

/* ---------- „პიონერი“ და „სტენდი“ ერთი დაჭერით ---------- */
let markQueue = Promise.resolve();
let markTimer = 0;
/** გვერდი მაშინ იხატება თავიდან, როცა დაჭერა შეწყდა: თორემ შემდეგი ღილაკი თითის ქვეშ შეიცვლებოდა */
function markRefreshSoon() {
  clearTimeout(markTimer);
  markTimer = setTimeout(async () => {
    markTimer = 0;
    await markQueue;
    const a = document.activeElement;
    const key = a && a.dataset && a.dataset.action === 'member-mark' ? `[data-action="member-mark"][data-id="${CSS.escape(a.dataset.id)}"]` : a && a.id === 'memberSearch' ? '#memberSearch' : '';
    const caret = key === '#memberSearch' ? a.selectionStart : null;
    await refresh().catch((e) => toast(e.message, 'error'));
    const again = key && !document.activeElement.matches(key) && ($(`#modal-root ${key}`) || $(key));
    if (again) again.focus({ preventScroll: true });
    if (again && caret !== null) again.setSelectionRange(caret, caret);
  }, 900);
}
document.addEventListener('pointerdown', () => markTimer && markRefreshSoon(), true);

function memberMark(id, field, el) {
  const m = byId(state.members, id);
  if (!m || !['pioneer', 'active'].includes(field)) return;
  const on = !m[field];
  m[field] = on;
  el.setAttribute('aria-pressed', on);
  markQueue = markQueue.then(async () => {
    try {
      await api('PUT', `/api/members/${id}`, { [field]: on });
      if (field === 'active' && !on) await standOffWarn(id, m.name);
    } catch (e) {
      toast(e.message, 'error');
    }
  });
  markRefreshSoon();
}

/** სტენდიდან მოიხსნა, ცხრილში კი მომავალი ცვლები უწერია */
async function standOffWarn(id, name) {
  const shifts = await standUpcoming(id);
  if (shifts.length) toast(_t('{name} სტენდის {n} მომავალ ცვლაშია ჩაწერილი ({list}). ეს ადგილები ახლა თავისუფლად ითვლება — ცხრილში სხვა ჩაწერეთ.', { name, n: shifts.length, list: standSlotList(shifts) }), 'error');
}

const nameKey = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

function memberForm(m) {
  const isEdit = !!m;
  const ctx = detailCtx;
  const back = isEdit && !!ctx && ctx.type === 'member' && ctx.id === m.id;
  const inGroup = !isEdit && view === 'members' && memberTab === 'list' && !memberQuery() && !MEMBER_FITS[memberFilter] ? memberFilter : '';
  memberModal(isEdit ? m.id : null, {
    back,
    focus: !isEdit || !memberNarrow.matches, // ტელეფონზე შესწორებისას კლავიატურა ფორმას არ ფარავს
    title: isEdit ? _t('რედაქტირება') : _t('ახალი მაუწყებელი'),
    body: Views.members.form(m, memberGroups().map((g) => ({ ...g, name: groupLabel(g.id) })), inGroup),
    onMount(el) {
      const form = $('#memberForm', el);
      form.name.addEventListener('input', () => {
        const key = nameKey(form.name.value);
        $('#memberTwin', el).hidden = !key || !state.members.some((x) => (!isEdit || x.id !== m.id) && nameKey(x.name) === key);
      });
      // მონიშნულზე მეორე დაჭერა მონიშვნას ხსნის
      const sexes = $$('[data-sex]', form);
      sexes.forEach((b) =>
        b.addEventListener('click', () => {
          form.gender.value = form.gender.value === b.dataset.sex ? '' : b.dataset.sex;
          sexes.forEach((x) => x.setAttribute('aria-pressed', x.dataset.sex === form.gender.value));
          markModalDirty();
        })
      );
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
        let made = null;
        const ok = await act(async () => {
          if (isEdit) await api('PUT', `/api/members/${m.id}`, body);
          else made = await api('POST', '/api/members', body);
          closeModal(false);
        }, _t('წევრი შენახულია'));
        if (ok && isEdit && m.active && !body.active) await standOffWarn(m.id, body.name);
        if (!ok) return;
        if (made && made.id && view === 'members') showMember(made.id);
        else reopenDetail(ctx);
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
    options: [{ value: '', label: '—' }, ...memberGroups().map((g) => ({ value: g.id, label: groupLabel(g.id) }))],
    // Excel-იდან ჩასმისას ზედამხედველის გვარიც გამოდგება და ჯგუფის საკუთარი სახელიც
    parse: (t) => (memberGroups().find((g) => [g.name, groupLabel(g.id)].some((n) => n.trim().toLowerCase() === String(t).trim().toLowerCase())) || {}).id,
  },
  active: { key: 'active', label: _t('სტენდი'), type: 'check', blank: true },
});
/** სათაურის სტრიქონი Excel-იდან (სახელი / ტელეფონი / …) → სვეტების გასაღებები, ან null */
const memberHeaderKeys = (row) => Ubnebi.tableParse.memberHeaderKeys(row);

const importStatus = () => ({ ok: '', empty: _t('სახელი ცარიელია'), exists: _t('უკვე არსებობს'), duplicate: _t('სიაში ორჯერაა') });

/** სიის შენახვა სათითაოდ. existing-ს დამატებული სახელები ემატება — გამეორებისას ისინი აღარ იგზავნება. */
async function saveImported(list, existing, submit, again) {
  submit.disabled = true;
  let done = 0;
  const success = await act(async () => {
    for (const m of list) {
      submit.innerHTML = Views.memberImport.progress(done + 1, list.length);
      await api('POST', '/api/members', { name: m.name, phone: m.phone, email: m.email, notes: m.notes, active: m.active });
      existing.push(m.name);
      done++;
    }
    closeModal(false);
  }, _t('დაემატა {n} წევრი', { n: list.length }));
  if (success) return;
  again(); // უკვე დამატებულები „უკვე არსებობს“ ხდება
  if (done) toast(_t('დაემატა {n}, დანარჩენი ვერა — შეასწორეთ და სცადეთ ისევ', { n: done }), 'warning');
}

/** ტელეფონზე ცხრილი არ ეტევა: ერთი ველი ჩასასმელად და ქვემოთ სია — ვინ დაემატება და ვინ არა. */
function memberPasteForm() {
  const TP = Ubnebi.tableParse;
  const existing = state.members.map((m) => m.name);
  const LABEL = importStatus();
  let members = [];
  const el = openModal({
    title: _t('წევრების სიის ჩასმა'),
    body: Views.memberImport.pasteForm({ canPaste: !!(navigator.clipboard && navigator.clipboard.readText) }),
    onMount(el) {
      const form = $('#pasteForm', el);
      const submit = $('#pasteSubmit', el);
      const recompute = () => {
        const all = TP.parseList(form.list.value, existing);
        members = all.filter((m) => m.status === 'ok');
        $('#pasteList', el).innerHTML = Views.memberImport.pasteList({
          ok: members.map((m) => ({ name: m.name, sub: [m.phone, m.email, m.notes].filter(Boolean).join(' · ') })),
          skip: all.filter((m) => m.status !== 'ok').map((m) => ({ name: m.name || m.phone || m.email || m.notes || '—', sub: LABEL[m.status] })),
        });
        submit.disabled = !members.length;
        submit.innerHTML = Views.memberImport.submitLabel(members.length);
      };
      const put = (text) => {
        if (!String(text || '').trim()) return toast(_t('ჩასასმელი ტექსტი არ არის. ჯერ სია დააკოპირეთ.'), 'info');
        const had = form.list.value.trimEnd();
        form.list.value = (had ? had + '\n' : '') + String(text).replace(/\r\n?/g, '\n').trimEnd();
        markModalDirty();
        recompute();
      };
      form.list.addEventListener('input', recompute);
      const paste = $('#pasteBtn', el);
      if (paste)
        paste.addEventListener('click', async () => {
          let text;
          try {
            text = await navigator.clipboard.readText();
          } catch {
            // ბრაუზერმა ბუფერი არ მისცა — ველში ხელით ჩაისმება
            form.list.focus();
            return toast(_t('დააჭირეთ ველს დიდხანს და აირჩიეთ „ჩასმა“'), 'info');
          }
          put(text);
        });
      form.file.addEventListener('change', async () => {
        const f = form.file.files[0];
        if (!f) return;
        const text = await f.text();
        form.file.value = '';
        put(text);
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        recompute();
        if (members.length) saveImported(members.slice(), existing, submit, recompute);
      });
    },
  });
  // კლავიატურა მაშინვე არ ამოდის: ჯერ „ჩასმა“ ჩანს
  if ($('#pasteBtn', el)) $('#pasteBtn', el).focus();
  else document.activeElement.blur();
}

function memberImportForm() {
  const TP = window.Ubnebi && Ubnebi.tableParse;
  if (TP && memberNarrow.matches) return memberPasteForm();
  if (!TP || !window.Sheet) return toast(_t('სიის გარჩევის მოდული ვერ ჩაიტვირთა'), 'error');
  const C = memberCols();
  const COLS = [C.name, C.phone, C.email, C.notes, C.active];
  const STATUS_LABEL = importStatus();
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
        sheet.fillFrom(text, first < 0 ? sheet.count() : first, 0, true);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        recompute();
        if (members.length) await saveImported(members.slice(), existing, submit, recompute);
      });
      recompute();
      sheet.focusCell(0, 0); // Ctrl+V მაშინვე მუშაობს
    },
  });
}

/** ყველა წევრი ერთ ცხრილში (Excel-ის რეჟიმი): შეცვლა აკრეფით ან Excel-იდან ჩასმით; ინახება მხოლოდ შეცვლილი სტრიქონები. */
let memberSheetGroup = ''; // ცხრილში ბოლოს არჩეული ჯგუფის ტაბი
function memberSheetForm() {
  if (!window.Sheet || !window.Ubnebi || !Ubnebi.tableParse) return toast(_t('სიის გარჩევის მოდული ვერ ჩაიტვირთა'), 'error');
  if (!state.members.length) return toast(_t('ჯერ არცერთი წევრი არ არის დამატებული. დააჭირეთ „+ წევრის დამატება“.'), 'info');
  const C = memberCols();
  const COLS = [C.name, C.phone, C.email, C.notes, C.gender, C.pioneer, C.groupId, C.active];
  const KEYS = COLS.map((c) => c.key);
  const list = state.members.slice().sort((a, b) => a.name.localeCompare(b.name));
  const groupIds = new Set(memberGroups().map((g) => g.id));
  // უჯრა ერთხაზიანია: მრავალხაზიანი შენიშვნა ერთ ხაზად ჩანს და, თუ არ შეცვალეს, უცვლელი რჩება
  const oneLine = (s) => String(s || '').replace(/\s*\n\s*/g, ' ').trim();
  const orig = new Map(
    list.map((m) => [
      m.id,
      { name: m.name || '', phone: m.phone || '', email: m.email || '', notes: oneLine(m.notes), gender: m.gender || '', pioneer: !!m.pioneer, groupId: groupIds.has(m.groupId) ? m.groupId : '', active: m.active !== false },
    ])
  );
  const sameKey = (a, b, k) => (typeof a[k] === 'boolean' ? a[k] === b[k] : String(a[k]).trim() === String(b[k]).trim());
  const same = (a, b) => KEYS.every((k) => sameKey(a, b, k));
  const NONE = '_none';
  const drafts = new Map(); // შეცვლილი სტრიქონები (ყველა ტაბიდან): id → მნიშვნელობები
  const nowOf = (id) => drafts.get(id) || orig.get(id);
  const tabOf = (id) => nowOf(id).groupId || NONE;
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
        rows.forEach((r) => (same(orig.get(r.id), r.values) ? drafts.delete(r.id) : drafts.set(r.id, r.values)));
        const names = new Map();
        list.forEach((m) => {
          const k = nowOf(m.id).name.trim().toLowerCase();
          if (k) names.set(k, (names.get(k) || 0) + 1);
        });
        // სხვა ტაბზე შეცვლილიც ითვლება და ინახება
        changes = [];
        let bad = 0;
        for (const [id, v] of drafts) {
          const o = orig.get(id);
          if (!v.name.trim()) bad++;
          // მხოლოდ შეცვლილი სვეტები იგზავნება (სახელი — ყოველთვის)
          else changes.push({ id, body: Object.fromEntries(KEYS.filter((k) => k === 'name' || !sameKey(o, v, k)).map((k) => [k, k === 'name' ? v.name.trim() : v[k]])) });
        }
        rows.forEach((r, i) => {
          const v = r.values;
          const changed = drafts.has(r.id);
          let status = '';
          if (!v.name.trim()) status = Views.memberImport.status({ ok: false, label: _t('სახელი ცარიელია') });
          else if (names.get(v.name.trim().toLowerCase()) > 1) status = Views.memberImport.status({ ok: false, label: _t('სიაში ორჯერაა'), warn: true });
          else if (changed) status = `<span class="status-pill available">${_t('შეიცვლება')}</span>`;
          r.tr.classList.toggle('sheet__row--changed', !!changed);
          sheet.setStatus(i, status);
        });
        summary.innerHTML = changes.length ? `<span class="status-pill available">${_t('{n} შეიცვლება', { n: changes.length })}</span>` : '';
        if (bad) summary.innerHTML += `<span class="status-pill dueSoon">${_t('{n} სტრიქონს სახელი არ აქვს — არ შეინახება', { n: bad })}</span>`;
        submit.disabled = !changes.length;
        submit.innerHTML = Views.memberImport.saveLabel(changes.length);
      };
      const tabsEl = $('#memberSheetTabs', el);
      const mount = () => {
        const count = (id) => list.filter((m) => tabOf(m.id) === id).length;
        const tabs = [...memberGroups().map((g) => ({ id: g.id, name: groupLabel(g.id), count: count(g.id) })), { id: NONE, name: _t('ჯგუფის გარეშე'), count: count(NONE) }].filter((t) => t.count);
        if (!tabs.some((t) => t.id === memberSheetGroup)) memberSheetGroup = '';
        tabsEl.hidden = tabs.length < 2;
        if (tabsEl.hidden) memberSheetGroup = '';
        tabsEl.innerHTML = Views.memberImport.groupTabs([{ id: '', name: _t('ყველა'), count: list.length }, ...tabs], memberSheetGroup);
        if (sheet) sheet.destroy();
        $('#sheetSel', el).textContent = '';
        sheet = Sheet.mount($('#sheetHost', el), {
          cols: COLS,
          fixed: true,
          status: true,
          rows: list.filter((m) => !memberSheetGroup || tabOf(m.id) === memberSheetGroup).map((m) => ({ id: m.id, values: nowOf(m.id) })),
          selInfo: $('#sheetSel', el),
          headerKeys: memberHeaderKeys,
          onChange: recompute,
        });
        recompute();
      };
      tabsEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-group]');
        if (!b || b.dataset.group === memberSheetGroup) return;
        recompute(); // ამ ტაბზე შეცვლილი რჩება
        memberSheetGroup = b.dataset.group;
        mount();
        $('.subtab.active', tabsEl).focus();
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
      mount();
      sheet.focusCell(0, 0);
    },
  });
}

async function deleteMember(id) {
  const m = byId(state.members, id);
  if (!m) return;
  if (m.activeCount) return toast(_t('წევრს გაცემული უბანი აქვს — ჯერ დააბრუნეთ'), 'error');
  const shifts = await standUpcoming(id);
  const text = [_t('წავშალოთ წევრი „{name}“? ისტორიაში სახელი შენარჩუნდება.', { name: m.name })];
  if (shifts.length) text.push(_t('ის სტენდის {n} მომავალ ცვლაშია ჩაწერილი ({list}). წაშლის შემდეგ ეს ადგილები თავისუფალი იქნება — ცხრილში სხვა ჩაწერეთ.', { n: shifts.length, list: standSlotList(shifts) }));
  const ok = await confirmDialog(text.join(' '), {
    okLabel: _t('წაშლა'),
    danger: true,
  });
  if (!ok) return reopenDetail(detailCtx);
  detailCtx = null;
  await act(() => api('DELETE', `/api/members/${id}`), _t('წევრი წაიშალა'));
}
