'use strict';
/* უბნების მენეჯერი — საერთო ძებნა: დაფაზე (ველი და სწრაფი ბმულები) და ზედა ზოლიდან ყველა გვერდზე (ფანჯარა).
   ლოგიკა — src/search.js; იერსახე — Views.searchBox / Views.searchResults (views/dashboard.js).
   რა ჩანს, მენიუ წყვეტს: ძებნაში მხოლოდ ის გვერდები და მონაცემები ხვდება, რაც ამ ადამიანს მენიუშიც უჩანს. */

/** მენიუს პუნქტი ჩანს? (როლით დამალული — hidden ან display:none რომელიმე მშობელზე; დახურული მენიუ ტელეფონზე არ ითვლება) */
function searchNavVisible(el) {
  const nav = $('#sideNav');
  for (let n = el; n && n !== nav; n = n.parentElement) {
    if (n.hidden || getComputedStyle(n).display === 'none') return false;
  }
  return true;
}
const searchNavHas = (view) => {
  const el = $(`#sideNav [data-view="${view}"]`);
  return !!el && searchNavVisible(el);
};

/** გვერდები და პარამეტრები: [{ key, label, meta, icon, keys, go }] */
function searchPages() {
  const out = [];
  const S = Views.settings;
  const owner = !SERVER_MODE && window.Drive && !isDemo() && Drive.state.folder && Drive.state.folder.role === 'owner';
  if (owner) out.push({ key: 'invite', label: _t('მოწვევა'), meta: S.subTitle('access'), icon: 'users', keys: 'invite', go: () => openSettingsAt('access', 'drvInvite') });
  for (const el of $$('#sideNav .side-nav__link')) {
    if (el.tagName === 'SUMMARY' || !searchNavVisible(el)) continue;
    const c = el.cloneNode(true);
    $$('.badge', c).forEach((b) => b.remove());
    const use = $('use', el);
    out.push({
      key: el.dataset.view || el.dataset.action || el.getAttribute('href') || '',
      label: c.textContent.replace(/\s+/g, ' ').trim(),
      meta: '',
      icon: use ? (use.getAttribute('href') || '').replace('#i-', '') : 'doc',
      go: () => el.click(),
    });
  }
  if (searchNavHas('settings')) {
    const o = settingsOverviewModel();
    for (const g of [...o.left, ...o.right])
      for (const r of g.rows)
        out.push({ key: `set:${r.sub || r.href}:${r.anchor || ''}`, label: r.label, meta: `${_t('პარამეტრები')} → ${g.title}`, icon: r.icon, go: () => (r.href ? (location.href = r.href) : openSettingsAt(r.sub, r.anchor)) });
  }
  return out;
}

/** სწრაფი ბმულები ძებნის ქვეშ: ხშირი საქმეები, რომლებიც ამ ადამიანს უჩანს. */
const SEARCH_CHIPS = ['invite', 'print.html', 'reports', 'stand', 'paper-import'];
const searchChips = (pages) => SEARCH_CHIPS.map((k) => pages.find((p) => p.key === k)).filter(Boolean);

function searchSource(pages) {
  return {
    territories: searchNavHas('territories') ? state.territories.map((t) => ({ id: t.id, number: t.number, name: t.name, holder: t.current ? t.current.memberName : '', t })) : [],
    members: searchNavHas('members') ? state.members.map((m) => ({ id: m.id, name: m.name, m })) : [],
    pages,
  };
}

function searchResultsModel(q, pages) {
  const r = Ubnebi.search.search(q, searchSource(pages));
  const groups = new Map(memberGroups().map((g) => [g.id, g.name]));
  const STATUS = { dueSoon: _t('ვადა ახლოვდება'), overdue: _t('ვადაგადაცილებული') };
  return {
    q,
    territories: r.territories.map(({ t }) => ({
      id: t.id,
      number: t.number,
      name: t.name || '',
      late: t.status === 'overdue',
      meta: t.current
        ? [STATUS[t.status], `${_t('გაიცა')} ${fmtDate(t.current.assignedAt)}`, t.current.memberName].filter(Boolean).join(' · ')
        : [_t('გასაცემი'), t.lastReturnedAt ? `${_t('დაბრუნდა')} ${fmtDate(t.lastReturnedAt)}` : ''].filter(Boolean).join(' · '),
      act: t.current ? 'return' : 'assign',
      asgId: t.current ? t.current.id : '',
    })),
    members: r.members.map(({ m }) => ({
      id: m.id,
      name: m.name,
      meta: [groups.get(m.groupId), state.territories.filter((t) => t.current && t.current.memberId === m.id).map((t) => `№${t.number}`).join(', ')].filter(Boolean).join(' · '),
    })),
    pages: r.pages.map((p) => ({ i: pages.indexOf(p), label: p.label, meta: p.meta, icon: p.icon })),
  };
}

/**
 * ძებნის ველის მიბმა. root — Views.searchBox-ის ელემენტი (.gsearch). before — გამოიძახება შედეგზე გადასვლამდე
 * (ფანჯარაში: ფანჯრის დახურვა).
 */
function bindSearch(root, before) {
  const input = $('.gsearch__input', root);
  const drop = $('.gsearch__drop', root);
  let pages = null;
  const hide = () => (drop.hidden = true);
  const show = () => {
    const q = input.value;
    if (!q.trim()) return hide();
    pages = pages || searchPages();
    drop.innerHTML = Views.searchResults(searchResultsModel(q, pages));
    const first = $('.gsearch__item', drop);
    if (first) first.classList.add('is-active');
    drop.hidden = false;
  };
  const run = (fn) => {
    hide();
    input.value = '';
    if (before) before();
    fn();
  };
  input.addEventListener('input', show);
  input.addEventListener('focus', () => {
    pages = null; // მენიუ და როლი შეიძლება შეიცვალა — სია თავიდან დგება
    show();
  });
  input.addEventListener('keydown', (e) => {
    const items = $$('.gsearch__item', drop);
    const i = items.findIndex((x) => x.classList.contains('is-active'));
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length && !drop.hidden) {
      e.preventDefault();
      const n = (i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      if (i >= 0) items[i].classList.remove('is-active');
      items[n].classList.add('is-active');
      items[n].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (i >= 0 && !drop.hidden) items[i].click();
    } else if (e.key === 'Escape' && !drop.hidden) {
      e.stopPropagation();
      hide();
    }
  });
  drop.addEventListener('click', (e) => {
    const item = e.target.closest('.gsearch__item');
    if (!item) return;
    // „გაცემა“ / „დაბრუნება“ ღილაკი: მოქმედებას საერთო დამმუშავებელი ასრულებს (data-action), აქ მხოლოდ სია იკეცება
    if (e.target.closest('[data-action]')) {
      hide();
      input.value = '';
      return;
    }
    const [kind, id] = (item.dataset.gs || '').split(':');
    if (kind === 't') run(() => showTerritory(id));
    else if (kind === 'm') run(() => showMember(id));
    else if (kind === 'p' && pages && pages[Number(id)]) run(pages[Number(id)].go);
  });
  root.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-gs-chip]');
    if (!chip) return;
    e.preventDefault();
    const p = searchChips(searchPages())[Number(chip.dataset.gsChip)];
    if (p) run(p.go);
  });
}

// ველის გარეთ დაწკაპუნება შედეგებს კეცავს (ერთი დამმუშავებელი ყველა ველისთვის)
document.addEventListener('click', (e) => {
  for (const d of $$('.gsearch__drop')) if (!d.hidden && !d.parentElement.contains(e.target)) d.hidden = true;
});

/** დაფის model-ისთვის: null — ძებნა არ ჩანს (საწყისი ეკრანი, მხოლოდ სტენდის ან ანგარიშების რეჟიმი). */
function searchBoxModel() {
  if (!searchNavHas('dashboard')) return null;
  return { chips: searchChips(searchPages()).map((p) => p.label), key: true };
}

/** ძებნა ფანჯარაში — ზედა ზოლის ღილაკიდან და „/“ კლავიშით ნებისმიერ გვერდზე. */
function openSearch() {
  openModal({
    title: _t('ძებნა'),
    body: Views.searchBox({ chips: [], key: false, modal: true }),
    onMount: (modal) => bindSearch($('.gsearch', modal), () => closeModal(false)),
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t && t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
  if ($('#modal-root .modal') || !$('#welcome').hidden) return;
  e.preventDefault();
  const inline = view === 'dashboard' && $('#view-dashboard .gsearch__input');
  if (inline && inline.offsetParent) inline.focus(); // ტელეფონზე დაფის ველი დამალულია
  else openSearch();
});
