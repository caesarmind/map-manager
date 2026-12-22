'use strict';
/* უბნების მენეჯერი — დაფა: მონაცემები (model). იერსახე: views/dashboard.js. */

/** შეხსენების სიის ერთი ჩანაწერი Views.reminderList-ისთვის. */
const reminderItem = (t) => ({ territory: t, send: sendModel(t) });

/* iPhone/iPad-ის ბრაუზერში (არა მთავარი ეკრანიდან) Apple საიტის მონაცემებს კვირის უმოქმედობის შემდეგ შლის —
   ერთხელ ვაჩვენებთ, როგორ დაემატოს მთავარ ეკრანზე (მერე ეს წესი აღარ მოქმედებს). */
const A2HS_KEY = 'ubnebi.a2hs';
function needsA2hs() {
  if (SERVER_MODE || isDemo() || !window.LocalStore) return false;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (!ios || standalone) return false;
  try {
    if (localStorage.getItem(A2HS_KEY)) return false;
  } catch (e) {
    return false;
  }
  return !!(LocalStore.meta.drive || LocalStore.meta.dataOf);
}

/** შეხსენებები (ზედა ზოლის ზარი): ვადაგადაცილებული და ვადამოახლოებული უბნები, ყველაზე სასწრაფო — პირველი. */
function remindersModel() {
  const T = state.territories;
  const byDays = (a, b) => a.current.daysLeft - b.current.daysLeft;
  // ვადაგადაცილებული უბნები მასაც მოსდის, ვინც მთელ კრებაზე აგებს პასუხს („ჩემი საქმის“ ხედშიც);
  // ვადამოახლოებული და ქაღალდზე გადასატანი — მხოლოდ მას, ვინც უბნებს გასცემს
  const terr = seesTerrAlerts();
  const full = seesTerrDue();
  return {
    terr,
    tasks: focusAlerts(),
    overdue: terr ? T.filter((t) => t.status === 'overdue').sort(byDays).map(reminderItem) : [],
    soon: full ? T.filter((t) => t.status === 'dueSoon').sort(byDays).map(reminderItem) : [],
    paper: full ? paperModel() : null,
  };
}

/** ქაღალდზე გადასატანი: გაცემა/დაბრუნება, რომელიც ბოლო „ქაღალდზე გადატანილია“ ნიშნის შემდეგ ჩაიწერა — უბნების მიხედვით. */
function paperModel() {
  const mark = state.settings.paperMarkAt || null;
  const fresh = moveEvents().filter(toPaper);
  const by = new Map();
  for (const e of fresh) {
    const cur = by.get(e.a.territoryId);
    if (!cur) by.set(e.a.territoryId, { e, n: 1 });
    else {
      cur.n++;
      if (e.date + e.rec > cur.e.date + cur.e.rec) cur.e = e;
    }
  }
  const terr = new Map(state.territories.map((t) => [t.id, t]));
  const items = [...by.values()]
    .map(({ e, n }) => ({
      territory: terr.get(e.a.territoryId) || { id: e.a.territoryId, number: e.a.territoryNumber, name: '' },
      kind: e.kind,
      date: e.date,
      memberName: e.a.memberName || '',
      more: n - 1,
    }))
    .sort((x, y) => numSort(x.territory.number, y.territory.number));
  return { mark, moves: fresh.length, items, canMark: !isViewer() && can('assign') };
}

/** ზარის მთვლელისთვის: ქაღალდზე გადასატანი უბნები (მხოლოდ თუ გადატანა ერთხელ მაინც მოინიშნა — თორემ მთელი ისტორია „ახალია“). */
function paperCount() {
  const mark = state.settings.paperMarkAt;
  if (!mark) return 0;
  return new Set(moveEvents().filter(toPaper).map((e) => e.a.territoryId)).size;
}

/** „ქაღალდზე გადატანილია“ შეხსენებების ფანჯრიდან — იგივე, რაც ჟურნალში. */
async function paperMarkFromReminders() {
  const n = paperModel().moves;
  const ok = await confirmDialog(_t('{n} ჩანაწერი ქაღალდზე გადატანილად მოინიშნება. შემდეგ ჯერზე „ბოლო გადატანის შემდეგ“ მხოლოდ ამის მერე ჩაწერილს აჩვენებს.', { n }), { okLabel: _t('მონიშვნა') });
  if (ok) await act(() => api('PUT', '/api/settings', { paperMarkAt: new Date().toISOString() }), _t('მოინიშნა: ქაღალდზე გადატანილია'));
  openReminders();
}

/** ჟურნალი → უბნების მოძრაობა, ბოლო გადატანის შემდეგ (დასაბეჭდად / გადასაწერად). */
function paperOpenJournal() {
  closeModal(true);
  journalTab = 'moves';
  movesPeriod = state.settings.paperMarkAt ? 'since' : 'sy';
  movesLayout = 'terr';
  if (view === 'journal') render();
  else switchView('journal');
}

function openReminders() {
  openModal({ title: _t('შეხსენებები'), wide: true, body: '<div id="remindersPanel"></div>', onMount: renderReminders });
}

/** გახსნილი შეხსენებების ფანჯარა ცვლილების შემდეგ (მაგ. „შეხსენებულია“) ახლდება. */
function renderReminders() {
  const el = $('#remindersPanel');
  if (!el) return;
  // მხოლოდ ცვლილებისას ვხატავთ: თორემ ყოველი განახლება ღია „გაგზავნა“ მენიუს ხურავს
  const html = Views.remindersPanel(remindersModel());
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}

/** ბლოკიდან „მოსაგვარებელის“ სტრიქონი. rows — რაც შეუვსებელია (სამამდე), მხოლოდ სრულ ხედში. */
const TODO_ROWS = 3;
function todoOf(b, detail) {
  const hot = b.rows.filter((r) => r.warn);
  const rows = detail ? hot.slice(0, TODO_ROWS) : [];
  return { tone: 'warn', title: b.title, lead: b.lead, rows, more: rows.length ? Math.max(b.hot || 0, hot.length) - rows.length : 0, action: 'goto-view', id: b.view };
}

/** უბნების ვადები „მოსაგვარებელში“: { item } — ვადაგადაცილებული, { calm } — დანარჩენი შემთხვევა. */
function todoTerr(detail) {
  const late = state.territories.filter((t) => t.status === 'overdue').sort((a, b) => a.current.daysLeft - b.current.daysLeft);
  const soon = state.territories.filter((t) => t.status === 'dueSoon').length;
  const title = _t('უბნები');
  if (!late.length) {
    const lead = soon ? _t('{n} უბანს ვადა უახლოვდება', { n: soon }) : _t('ვადაგადაცილებული უბანი არ არის');
    return { calm: { title, lead, view: 'territories', tone: soon ? '' : 'ok' } };
  }
  const rows = detail
    ? late.slice(0, TODO_ROWS).map((t) => ({ title: [terrTitle(t), t.current.memberName].filter(Boolean).join(' · '), meta: _t('{n} დღე გადაცდა', { n: -t.current.daysLeft }) }))
    : [];
  const lead = _t('{n} უბანს ვადა გადასცდა', { n: late.length }) + (soon ? ` · ${_t('კიდევ {n}-ს ვადა უახლოვდება', { n: soon })}` : '');
  return { item: { tone: 'late', title, lead, rows, more: rows.length ? late.length - rows.length : 0, action: 'goto-terr', id: 'overdue' } };
}

/**
 * „მოსაგვარებელი“ დაფის თავში: ჯერ ვადაგადაცილებული უბნები, მერე რასაც ყურადღება სჭირდება, ბოლოს ქაღალდი.
 * „მთელ კრებაზე“ (compact) დანარჩენი ერთ გასაშლელ სტრიქონშია; „ჩემ საქმეში“ — ქვემოთ, სრული ბლოკებით.
 */
function todoModel(blocks, compact) {
  if (isViewer()) return null;
  const terr = seesTerrDue() && state.territories.length ? todoTerr(!compact) : null;
  if (!terr && !blocks.length) return null;
  const items = [];
  const calm = [];
  if (terr && terr.item) items.push(terr.item);
  items.push(...blocks.filter((b) => b.tone === 'warn').map((b) => todoOf(b, !compact)));
  const paper = terr ? paperCount() : 0;
  if (paper) items.push({ tone: 'warn', title: _t('ქაღალდზე გადასატანი'), lead: _t('{n} უბანი ქაღალდზე გადასატანია', { n: paper }), rows: [], more: 0, action: 'paper-open', id: '' });
  if (compact) {
    if (terr && terr.calm) calm.push(terr.calm);
    calm.push(...blocks.filter((b) => b.tone !== 'warn').map((b) => ({ title: b.title, lead: b.lead, view: b.view, tone: b.tone })));
  }
  // სტენდი და ანგარიშები ცალკე ფაილებიდან მოდის: სანამ იკითხება, „არაფერია“ ნაადრევია
  return { items, calm, busy: focusWarm.stand === 1 || focusWarm.reports === 1 };
}

function dashboardModel() {
  const T = state.territories;
  const count = (s) => T.filter((t) => t.status === s).length;
  const canT = can('territories');
  const canM = can('members');
  const wide = focusWide() && !isViewer();
  const compact = wide && focusMode() === 'all';
  const blocks = focusBlocks();
  // ცარიელი კრება — „საიდან დავიწყოთ“ მხოლოდ იმას აჩვენებს, რისი უფლებაც აქვს
  const start = !T.length && !isViewer() && (canT || canM) ? { territories: canT, members: canM, settings: can('settings') } : null;
  const todo = todoModel(blocks, compact);
  return {
    terr: sees(...TERR_CAPS),
    // ცარიელ კრებაში „მოსაგვარებელი არაფერია“ დაწყების მითითებას ეწინააღმდეგება
    todo: start && todo && !todo.items.length ? null : todo,
    blocks: compact ? [] : blocks.filter((b) => b.tone !== 'warn'),
    schedules: schedDashboard(),
    focus: wide ? focusSwitchModel() : null,
    congName: state.settings.congregationName,
    // „სალამი, ლევან!“ — თუ მფლობელმა ჩემი სახელი მიუთითა
    hello: SERVER_MODE ? null : Ubnebi.domain.firstName(state.settings, (window.Drive && Drive.state.email) || (window.LocalStore && LocalStore.meta.user)),
    a2hs: needsA2hs(),
    search: searchBoxModel(),
    // მკაცრი რეჟიმი და ჩემთვის როლი ვერ მოიძებნა — რატომ ვერაფერს ვცვლი
    noRole:
      !SERVER_MODE && !isViewer() && !!state.settings.strictRoles && LocalStore.meta.role !== 'owner' && !LocalStore.capabilities().length
        ? { email: LocalStore.meta.user || '' }
        : null,
    total: T.length,
    activeMembers: state.members.length,
    counts: { available: count('available'), assigned: T.filter(isAssigned).length, dueSoon: count('dueSoon'), overdue: count('overdue') },
    start,
    recent: recentActivity(5),
    coverage: coverageModel(),
  };
}

/** ბოლო მოქმედებები: გაცემა და დაბრუნება თავისი თარიღით (უახლესი ზემოთ; ერთ დღეს დაბრუნება გაცემაზე წინ). */
function recentActivity(n) {
  const terr = new Map(state.territories.map((t) => [t.id, t]));
  const name = (a) => a.memberName || (byId(state.members, a.memberId) || {}).name || '';
  const events = [];
  for (const a of state.assignments) {
    events.push({ kind: 'assign', date: a.assignedAt, a });
    if (a.returnedAt) events.push({ kind: 'return', date: a.returnedAt, a });
  }
  events.sort((x, y) => (y.date || '').localeCompare(x.date || '') || (y.kind === 'return') - (x.kind === 'return'));
  return events.slice(0, n).map(({ kind, date, a }) => ({
    kind,
    date,
    territory: terr.get(a.territoryId) || { id: a.territoryId, number: a.territoryNumber, name: '' },
    memberName: name(a),
  }));
}

/** დაფარვა ბოლო 12 თვეში — იგივე გამოთვლა, რაც სტატისტიკის გვერდზე. */
function coverageModel() {
  const s = UbnebiStats.compute(state, { today: state.today || Ubnebi.dates.localDate(), months: 12 });
  // 6 თვეზე მეტხანს დაუმუშავებელი და ახლა გაუცემელი — სწორედ ესენი უნდა გაიცეს
  const stale = s.territories.filter((t) => !t.assigned && (t.bucket === 'b12' || t.bucket === 'old' || t.bucket === 'never')).length;
  return {
    done: s.cur.completedTerritories,
    total: s.cur.territories,
    pct: s.cur.coverage || 0,
    stale,
    avgDays: s.cur.avgDays ? Math.round(s.cur.avgDays) : null,
  };
}

function renderDashboard() {
  const root = $('#view-dashboard');
  // აკრეფილი მოთხოვნა განახლებისას (მაგ. სინქრონიზაცია) არ უნდა დაიკარგოს
  const old = $('.gsearch__input', root);
  const typed = old ? { q: old.value, focus: document.activeElement === old } : null;
  const unfolded = !!$('.focus-calm[open]', root);
  root.innerHTML = Views.dashboard(dashboardModel());
  const calm = $('.focus-calm', root);
  if (calm && unfolded) calm.open = true;
  const box = $('.gsearch', root);
  if (!box) return;
  bindSearch(box);
  if (typed && typed.q) {
    const input = $('.gsearch__input', box);
    input.value = typed.q;
    if (typed.focus) input.focus();
  }
}
