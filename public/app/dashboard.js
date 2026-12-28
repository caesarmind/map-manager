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
    tasks: bellTasks(),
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

/* ---------------- მოსაგვარებელი და „ჩემი საქმე“ ---------------- */
const TODO_ROWS = 3;

/** უბნების ბლოკი მას, ვინც უბნებს გასცემს: ოთხი მთვლელი და ვადები. */
function terrBlock() {
  const T = state.territories;
  if (!seesTerrDue() || !T.length) return null;
  const late = T.filter((t) => t.status === 'overdue').sort((x, y) => x.current.daysLeft - y.current.daysLeft);
  const soon = T.filter((t) => t.status === 'dueSoon').sort((x, y) => x.current.daysLeft - y.current.daysLeft);
  const who = (t) => [terrTitle(t), t.current.memberName].filter(Boolean).join(' · ');
  const tasks = [];
  if (late.length) tasks.push({ tone: 'late', lead: _t('{n} უბანს ვადა გადასცდა', { n: late.length }), rows: late.map((t) => ({ title: who(t), meta: _t('{n} დღე გადაცდა', { n: -t.current.daysLeft }) })), total: late.length, action: 'goto-terr', id: 'overdue' });
  if (soon.length) tasks.push({ tone: 'warn', lead: _t('{n} უბანს ვადა უახლოვდება', { n: soon.length }), rows: soon.map((t) => ({ title: who(t), meta: fmtDate(t.current.dueAt) })), total: soon.length, action: 'goto-terr', id: 'dueSoon' });
  return { id: 'terr', title: _t('უბნები'), icon: 'shape', view: 'territories', more: _t('უბნების გახსნა'), stats: true, tone: tasks.length ? 'warn' : 'ok', lead: tasks.length ? '' : _t('ვადაგადაცილებული უბანი არ არის'), tasks };
}

/** საქმეების ბლოკები უბნების გარდა — ერთი წყარო დაფისთვის და ზარისთვის. compact: „მთელი კრება“ */
const workBlocks = (compact) => [compact ? null : createBlock(), ...focusBlocks()].filter(Boolean);

/** ზარის „მოსაგვარებელი“: იგივე საქმეები, რაც დაფაზეა, უბნების გარდა (მათ ზარში თავისი სიები აქვს). */
const bellTasks = () =>
  isViewer() && !focusSolo()
    ? []
    : workBlocks(focusWide() && focusMode() === 'all').flatMap((b) => b.tasks.map((t) => ({ text: `${b.title}: ${t.lead}`, view: b.view, icon: b.icon })));

/** ზარის რიცხვი ისევე ითვლის, როგორც დაფა: საქმეებს და არა თითო უბანს. */
function bellCount() {
  const has = (s) => (state.territories.some((t) => t.status === s) ? 1 : 0);
  const full = seesTerrDue();
  return bellTasks().length + (seesTerrAlerts() ? has('overdue') : 0) + (full ? has('dueSoon') + (paperCount() ? 1 : 0) : 0);
}

/** უბნების შემქმნელის ბლოკი: რომელ უბანს აკლია საზღვარი. */
function createBlock() {
  const T = state.territories;
  if (focusSolo() || !sees('territories') || !T.length) return null;
  const bare = T.filter((t) => !t.geometry).sort((x, y) => numSort(x.number, y.number));
  return {
    id: 'create',
    title: _t('უბნების შექმნა'),
    icon: 'map',
    view: 'map',
    more: _t('რუკის გახსნა'),
    tone: bare.length ? 'warn' : 'ok',
    pct: focusPct(T.length - bare.length, T.length),
    lead: _t('{n} უბნიდან {k}-ს საზღვარი დახაზული აქვს', { n: T.length, k: T.length - bare.length }),
    tasks: bare.length ? [{ tone: 'warn', lead: _t('{n} უბანს საზღვარი არ აქვს', { n: bare.length }), rows: bare.map((t) => ({ title: terrTitle(t), meta: '' })), total: bare.length }] : [],
  };
}

/**
 * „მოსაგვარებელი“ დაფის თავში, ყველა საქმიდან ერთ სიაში: ჯერ წითელი (ვადა გადასცდა ან ხვალვეა), მერე ნარინჯისფერი, ბოლოს ქაღალდი.
 * „მთელ კრებაზე“ (compact) სახელები არ იშლება და დანარჩენი საქმეები ერთ გასაშლელ სტრიქონშია; „ჩემ საქმეში“ მათ ბლოკები აქვს.
 */
function todoModel(blocks, compact) {
  if (!blocks.length) return null;
  const all = blocks.flatMap((b) =>
    b.tasks.map((t) => {
      const rows = compact ? [] : t.rows.slice(0, TODO_ROWS);
      return { tone: t.tone, title: b.title, lead: t.lead, rows, more: rows.length ? Math.max(t.total || 0, t.rows.length) - rows.length : 0, action: t.action || 'goto-view', id: t.id || b.view };
    })
  );
  const items = [...all.filter((t) => t.tone === 'late'), ...all.filter((t) => t.tone !== 'late')];
  const paper = blocks.some((b) => b.id === 'terr') ? paperCount() : 0;
  if (paper) items.push({ tone: 'warn', title: _t('ქაღალდზე გადასატანი'), lead: _t('{n} უბანი ქაღალდზე გადასატანია', { n: paper }), rows: [], more: 0, action: 'paper-open', id: '' });
  const calm = compact ? blocks.filter((b) => !b.tasks.length).map((b) => ({ title: b.title, lead: b.lead, view: b.view, tone: b.tone })) : [];
  // სტენდი და ანგარიშები ცალკე ფაილებიდან მოდის: სანამ იკითხება, „არაფერია“ ნაადრევია
  return { items, calm, busy: focusWarm.stand === 1 || focusWarm.reports === 1 };
}

/** „ჩემი საქმე“: თითო საქმეზე ერთი ბლოკი. ერთადერთი ყოველთვის გაშლილია; რამდენიმედან რიგზე მყოფები ერთ სტრიქონად იკეცება. */
function mineModel(blocks) {
  const calm = blocks.length > 1 ? blocks.filter((b) => b.tone === 'ok') : [];
  return blocks.length ? { cards: blocks.filter((b) => !calm.includes(b)), calm: calm.map((b) => ({ title: b.title, lead: b.lead, view: b.view, tone: b.tone })) } : null;
}

function dashboardModel() {
  const T = state.territories;
  const count = (s) => T.filter((t) => t.status === s).length;
  const canT = can('territories');
  const canM = can('members');
  const solo = focusSolo();
  const viewer = isViewer() && !solo;
  const wide = focusWide() && !viewer;
  const compact = wide && focusMode() === 'all';
  const blocks = viewer ? [] : [terrBlock(), ...workBlocks(compact)].filter(Boolean);
  const terr = !solo && sees(...TERR_CAPS);
  // ცარიელი კრება — „საიდან დავიწყოთ“ მხოლოდ იმას აჩვენებს, რისი უფლებაც აქვს
  const start = !T.length && !isViewer() && !secureEmpty() && (canT || canM) ? { territories: canT, members: canM, settings: can('settings') } : null;
  let todo = todoModel(blocks, compact);
  const devs = devTodo(); // დადასტურება ყველას ეხება, ვისაც თავისი საქმე არ აქვს, იმასაც
  if (devs.length) todo = { ...(todo || { calm: [], busy: false }), items: [...devs, ...(todo ? todo.items : [])] };
  return {
    solo,
    duties: focusDuties(),
    terr: terr && !viewer,
    // უბნების მთვლელები „მთელ კრებაზე“ მარჯვნივ დგას, „ჩემ საქმეში“ — უბნების ბლოკშია
    stats: terr && compact,
    // ცარიელ კრებაში „მოსაგვარებელი არაფერია“ დაწყების მითითებას ეწინააღმდეგება
    todo: start && todo && !todo.items.length ? null : todo,
    mine: compact ? null : mineModel(blocks),
    schedules: schedDashboard(),
    focus: wide ? focusSwitchModel() : null,
    congName: schedCong(),
    // „სალამი, ლევან!“ — თუ მფლობელმა ჩემი სახელი მიუთითა
    hello: SERVER_MODE ? null : Ubnebi.domain.firstName(state.settings, (window.Drive && Drive.state.email) || (window.LocalStore && LocalStore.meta.user)),
    a2hs: needsA2hs(),
    search: solo ? null : searchBoxModel(),
    // ჩემთვის როლი ვერ მოიძებნა (მკაცრი რეჟიმი) ან ჩემი როლი წაიშალა — რატომ ვერაფერს ვცვლი
    noRole:
      !SERVER_MODE && !isViewer() && !!(LocalStore.meta.drive || LocalStore.meta.dataOf) && LocalStore.meta.role !== 'owner' && !LocalStore.capabilities().length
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
