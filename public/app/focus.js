'use strict';
/* უბნების მენეჯერი — „ჩემი საქმე / მთელი კრება“: რა ჩანს მენიუში, დაფაზე და შეხსენებებში.
   უფლებებს არ ცვლის (ისინი როლებშია, src/domain.js). ვინც ყველაფერს ხედავს (მფლობელი, სრული რედაქტორი),
   თავის პასუხისმგებლობებს ირჩევს და გადამრთველით ხედს ავიწროებს; როლით შეზღუდულ რედაქტორს მხოლოდ თავისი გვერდები უჩანს. */

const FOCUS_MODE_KEY = 'ubnebi.focusMode';
const FOCUS_WEEKS = 4; // რამდენი კვირით წინ ვიყურებით (სტენდი, განრიგები)
const FOCUS_CLEAN_DAYS = 21;

const focusEmail = () => (SERVER_MODE || !window.LocalStore ? '' : LocalStore.meta.user || (window.Drive && Drive.state.email) || '');

/** მხოლოდ სტენდი ან ანგარიშებია გახსნილი: კრების დანარჩენი მონაცემები ამ მოწყობილობაზე არ არის. */
const focusSolo = () => !SERVER_MODE && (standMode() || reportsMode());

/** ყველაფერს ხედავს: მფლობელი, სრული რედაქტორი, ლოკალური კრება, სერვერის რეჟიმი. მხოლოდ მათ აქვთ გადამრთველი. */
function focusWide() {
  if (SERVER_MODE || !window.LocalStore) return true;
  const m = LocalStore.meta;
  if (m.stand || m.reports || isViewer()) return false;
  if (m.role === 'owner' || (!m.drive && !m.dataOf)) return true;
  return Ubnebi.domain.viewCapsOf(state.settings, m.user) === null;
}
/** ჯგუფის ზედამხედველობა ანგარიშების ხედია: ვისაც ანგარიშების უფლება არ აქვს (მაგ. სრული რედაქტორი), ვერ ირჩევს —
 *  თორემ მხოლოდ ჯგუფის მონიშვნით ცარიელ დაფაზე დარჩებოდა. */
const focusGroupsOn = () => !SERVER_MODE && typeof reportsOn === 'function' && reportsOn();
const focusIds = () => {
  const ids = Ubnebi.domain.focusOf(state.settings, focusEmail());
  return focusGroupsOn() ? ids : ids.filter((id) => !id.startsWith('group:'));
};
/** დემოს არჩევანი მხოლოდ ამ ჩანართშია — ნამდვილი კრების ხედს არ ცვლის. */
const focusStorage = () => (isDemo() ? sessionStorage : localStorage);
/** 'mine' — მხოლოდ ჩემი პასუხისმგებლობები; 'all' — მთელი კრება. ბოლო არჩევანი ამ მოწყობილობაზე ინახება. */
function focusMode() {
  if (!focusWide()) return 'all';
  let v = '';
  try {
    v = focusStorage().getItem(FOCUS_MODE_KEY) || '';
  } catch (e) {
    /* რაც არის */
  }
  return v === 'mine' && focusIds().length ? 'mine' : 'all';
}
/** უფლებები, რომელთა გვერდებიც ჩანს; null — ყველაფერი. */
function shownCaps() {
  if (focusWide()) return focusMode() === 'mine' ? Ubnebi.domain.focusCaps(focusIds()) : null;
  const m = LocalStore.meta;
  if (m.stand || m.reports || isViewer()) return null;
  const caps = Ubnebi.domain.viewCapsOf(state.settings, m.user);
  return caps && repScoped() ? [...new Set([...caps, 'reports'])] : caps; // ჯგუფის ზედამხედველს ანგარიშების გვერდიც უჩანს
}
const sees = (...caps) => {
  const s = shownCaps();
  return !s || caps.some((c) => s.includes(c));
};
/** მდივანი: მაუწყებლები და მთელი კრების ანგარიშები აბარია (არა მხოლოდ თავისი ჯგუფი). */
const seesSecretary = () => {
  const s = shownCaps();
  return !!s && !repScoped() && s.includes('members') && s.includes('reports');
};
/** ფინანსების განცხადება: პასუხისმგებელს და მდივანს, რომ წაკითხვა არ გამორჩეთ. მდივანი მხოლოდ ხედავს (finCanEdit). */
const seesFinance = () => sees('finance') || seesSecretary();
const TERR_CAPS = ['assign', 'history', 'territories', 'cards', 'map'];
/** ვინც უბნებს გასცემს და იბარებს (არა მხოლოდ ხაზავს) — ვადები და ქაღალდი მისი საქმეა. */
const seesTerrDue = () => !focusSolo() && sees('assign', 'history');
/** უბნების შეხსენებები (ვადები, ქაღალდი): უბნების გამცემს და მას, ვინც მთელ კრებაზე აგებს პასუხს. */
const seesTerrAlerts = () => focusWide() || seesTerrDue();

/* ---------------- მენიუ ---------------- */
const NAV_CAPS = {
  territories: TERR_CAPS,
  journal: ['assign', 'history', 'territories'],
  stats: ['history', 'territories', 'map'],
  map: ['history', 'territories', 'map', 'cards'],
  stand: ['stand'],
  reports: ['reports'],
  cleaning: ['cleaning'],
  finance: ['finance'],
  midweek: ['midweek'],
  meetings: ['meetings'],
};
/** შესადგენი განრიგები: მნახველს დამუშავების ეტაპი არ უჩანს — დამტკიცებულს „ცხრილებში“ ხედავს. */
const DRAFT_VIEWS = ['cleaning', 'midweek', 'meetings', 'finance'];
const viewShown = (v) => (v === 'finance' ? seesFinance() : !NAV_CAPS[v] || sees(...NAV_CAPS[v])) && !(DRAFT_VIEWS.includes(v) && isViewer());
/** რუკის გვერდი ეხსნება? იგივე პირობა, რითაც render() სხვის გვერდს ხურავს. */
const mapShown = () => focusWide() || viewShown('map');

/** render()-იდან, სტენდის/ანგარიშების პუნქტების შემდეგ: რაც არ ეხება, იმალება; ცარიელი ჯგუფიც. */
function applyFocusNav() {
  const nav = $('#sideNav');
  if (!nav) return;
  $$('.tab[data-view]', nav).forEach((b) => {
    const v = b.dataset.view;
    const li = b.closest('li');
    if (!viewShown(v)) li.hidden = true;
    else if (v !== 'stand' && v !== 'reports') li.hidden = false;
  });
  const hideIf = (sel, hide) => {
    const el = $(sel, nav);
    if (el && hide) el.closest('li').hidden = true;
    else if (el && sel.startsWith('a')) el.closest('li').hidden = false;
  };
  hideIf('[data-action="cong-manage"]', !sees('map'));
  // დაბეჭდვა გამცემსაც სჭირდება; ახალი ბარათი და QR-ები — უბნების შემქმნელს, ქაღალდის ისტორია — მომსახურეს
  hideIf('a[href="print.html"]', !sees('cards', 'history'));
  hideIf('a[href^="card.html"]', !sees('cards'));
  const showLi = (sel, on) => {
    const el = $(sel, nav);
    if (el) el.closest('li').hidden = !on;
  };
  showLi('[data-action="paper-import"]', sees('history'));
  showLi('[data-action="qr-scan"]', sees('territories'));
  const tools = $('[data-group="tools"]', nav);
  if (tools) tools.hidden = !sees('cards', 'history', 'territories');
  $$('.side-nav__more', nav).forEach((box) => (box.hidden = $$('li', box).every((li) => li.hidden)));
  const slot = $('#focusNav');
  if (slot) {
    const html = focusWide() ? Views.focusSwitch(focusSwitchModel()) : '';
    slot.hidden = !html;
    if (slot._html !== html) slot.innerHTML = slot._html = html;
  }
}

function focusSwitchModel() {
  const ids = focusIds();
  return { mode: focusMode(), names: [...Ubnebi.domain.FOCUS.filter((f) => ids.includes(f.id)).map((f) => _t(f.name)), ...focusMyGroups().map((g) => {
    const label = groupLabel(g.id, g.name);
    return label === g.name ? label : _t('ჯგუფი: {name}', { name: label });
  })] };
}

/** ჩემი ჯგუფები (სადაც ზედამხედველი ვარ) — მხოლოდ ისინი, რომლებიც კრებაში ჯერ კიდევ არსებობს. */
function focusMyGroups() {
  const mine = Ubnebi.domain.focusGroups(focusIds());
  return (state.settings.groups || []).filter((g) => mine.includes(g.id));
}

/** მენიუს „ჩემი ჯგუფი“: { n — რამდენი ჯგუფი, gid — რომელი იხსნება, alone — სხვისი ანგარიშები არ უჩანს და „ანგარიშები“ ზედმეტია }; null — არ ჩანს. */
function navMyGroup() {
  if (SERVER_MODE || !reportsOn()) return null;
  if (reportsMode()) {
    const only = LocalStore.meta.reports.only;
    return Array.isArray(only) ? { n: only.length || 1, gid: '', alone: true } : null;
  }
  if (focusWide() && focusMode() !== 'mine') return null;
  const mine = focusMyGroups();
  if (!mine.length) return null;
  const alone = repScoped() || !!focusReportGroups();
  return { n: mine.length, gid: alone && mine.length > 1 ? '' : mine[0].id, alone };
}
/** რომელია მონიშნული: „ჩემი ჯგუფი“ თუ „ანგარიშები“ — ეს გახსნილ ჯგუფზეა დამოკიდებული. */
function navReportsMark() {
  const me = navMyGroup();
  const own = view === 'reports' && !!me && (me.alone || repMine(reportsView.gid));
  const btn = $('#sideNav .nav-mygroup .side-nav__link');
  if (btn) btn.classList.toggle('active', own);
  const rep = $('#sideNav .nav-reports .tab');
  if (rep) rep.classList.toggle('active', view === 'reports' && !own);
}

/** „ჩემ საქმეში“ ჯგუფის ზედამხედველს ანგარიშებში მხოლოდ თავისი ჯგუფი უჩანს: [id]; null — ყველა (მთელი კრება, მდივანი). */
function focusReportGroups() {
  if (reportsMode() || !focusWide() || focusMode() !== 'mine' || focusIds().includes('secretary')) return null;
  const mine = focusMyGroups();
  return mine.length ? mine.map((g) => g.id) : null;
}

function setFocusMode(mode) {
  if (mode === 'mine' && !focusIds().length) return focusPick();
  try {
    focusStorage().setItem(FOCUS_MODE_KEY, mode);
  } catch (e) {
    /* რაც არის */
  }
  if (!viewShown(view)) view = 'dashboard';
  render();
}

/** ვის რომელი ჯგუფ(ებ)ი აბარია: მფლობელი წერს, სხვა არჩევანი (უბნები, სტენდი…) უცვლელია. */
async function focusGroupsSet(email, gids) {
  const D = Ubnebi.domain;
  const old = D.focusOf(state.settings, email);
  const next = [...old.filter((id) => !id.startsWith('group:')), ...[...new Set(gids)].map((g) => `group:${g}`)];
  if (JSON.stringify(old) === JSON.stringify(next)) return;
  const all = { ...(state.settings.focus || {}) };
  for (const k of Object.keys(all)) if (D.canonEmail(k) === D.canonEmail(email)) delete all[k];
  if (next.length) all[D.focusKey(email)] = next;
  await api('PUT', '/api/settings', { focus: all });
  await refresh();
}

/** „რა არის ჩემი საქმე“ — მოსანიშნები. ინახება კრების პარამეტრებში, რომ ყველა მოწყობილობაზე ერთნაირი იყოს. */
function focusPick() {
  const mine = focusIds();
  openModal({
    title: _t('ჩემი საქმე'),
    body: Views.focusPick({
      items: Ubnebi.domain.focusItems(mine).map((f) => ({ ...f, name: _t(f.name) })),
      groups: !focusGroupsOn() || repScoped() ? [] : (state.settings.groups || []).map((g) => ({ id: `group:${g.id}`, name: groupLabel(g.id, g.name), on: mine.includes(`group:${g.id}`) })),
    }),
    onMount: () => {
      const form = $('#focusForm');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ids = $$('input[name="focus"]:checked', form).map((i) => i.value);
        if (repScoped()) ids.push(...focusIds().filter((id) => id.startsWith('group:'))); // ჯგუფი მფლობელმა მისცა — აქ არ იხსნება
        const all = { ...(state.settings.focus || {}) };
        const key = Ubnebi.domain.focusKey(focusEmail());
        for (const k of Object.keys(all)) if (Ubnebi.domain.canonEmail(k) === Ubnebi.domain.canonEmail(key)) delete all[k];
        if (ids.length) all[key] = ids;
        try {
          focusStorage().setItem(FOCUS_MODE_KEY, ids.length ? 'mine' : 'all');
        } catch (err) {
          /* რაც არის */
        }
        closeModal(true);
        await act(() => api('PUT', '/api/settings', { focus: all }), ids.length ? _t('ახლა მხოლოდ თქვენი საქმე ჩანს') : '');
        if (!viewShown(view)) view = 'dashboard';
        render();
      });
    },
  });
}

const focusActions = {
  'focus-mode': (mode) => setFocusMode(mode === 'mine' ? 'mine' : 'all'),
  'focus-pick': () => focusPick(),
  'my-group': () => {
    const me = navMyGroup();
    if (me) openReports(me.gid);
    else switchView('dashboard');
  },
};

/* ---------------- სტენდისა და ანგარიშების ასლი დაფისთვის ---------------- */
const focusWarm = { stand: 0, reports: 0 }; // 0 — არ წაკითხულა, 1 — იკითხება, 2 — მზადაა
function focusWarmUp() {
  const go = (key, on, store) => {
    if (focusWarm[key] || !on) return;
    focusWarm[key] = 1;
    store
      .refresh()
      .then(() => {
        focusWarm[key] = 2;
        // დაფა მთავარი გვერდია: თავისი ფაილი აქედანვე ახლდება, გვერდის გახსნას არ ელოდება
        if (key === 'stand' && standMode() && !standView.loaded) {
          standView.loaded = true;
          standSyncSoon(0);
        }
        if (key === 'reports' && reportsMode() && !reportsView.loaded) {
          reportsView.loaded = true;
          reportsSyncSoon(0);
        }
        render();
      })
      .catch(() => (focusWarm[key] = 2));
  };
  go('stand', sees('stand') && standOn(), window.StandStore);
  go('reports', sees('reports') && reportsOn(), window.ReportsStore);
}

/** სტენდი და ანგარიშები თავისით ახლდება: დაფა მხოლოდ მაშინ იხატება თავიდან, როცა მასზე რამე შეიცვალა. */
let focusSig = '';
let focusTimer = 0;
function focusRepaint() {
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => {
    if (!state || view !== 'dashboard' || document.body.classList.contains('welcome-mode')) return;
    const sig = JSON.stringify(focusBlocks());
    if (sig === focusSig) return;
    focusSig = sig;
    render();
  }, 100);
}
if (window.StandStore) StandStore.onChange(focusRepaint);
if (window.ReportsStore) ReportsStore.onChange(focusRepaint);

/* ---------------- დაფის ბლოკები ----------------
   ბლოკი = { id, title, icon, view, more, lead, tone: 'ok'|'warn'|'', pct: შესრულებული %-ში (თუ აქვს აზრი),
             tasks: [{ tone: 'late'|'warn', lead, rows: [{ title, meta }], total, title, action, id }] — „მოსაგვარებელის“ სტრიქონები }
   'late' (წითელი) — ვადა გადასცდა ან ხვალვეა; 'warn' (ნარინჯისფერი) — დანარჩენი. */
const focusPct = (a, b) => (b ? Math.round((a / b) * 100) : undefined);
const focusTomorrow = () => Ubnebi.meetings.addDays(focusToday(), 1);
const focusToday = () => state.today || Ubnebi.dates.localDate();

function focusScheduleBlock(id, M, cfg, title) {
  const today = focusToday();
  // განრიგი, რომელიც კრებას არასოდეს შეუდგენია, არ „წუწუნებს“
  if (!M.periodsOf(cfg).length) return { id, title, icon: 'calendar', view: id, more: _t('განრიგის გახსნა'), tone: '', lead: _t('განრიგი ჯერ არ შედგენილა'), tasks: [] };
  const monday = M.addDays(today, -((new Date(`${today}T12:00:00`).getDay() + 6) % 7));
  const byWeek = new Map();
  for (const p of M.periodsOf(cfg)) {
    p.weeks.forEach((w, i) => {
      const d = M.dateOf(p, i);
      const k = Math.floor((Date.parse(d) - Date.parse(monday)) / (7 * 86400000));
      if (k >= 0 && k <= FOCUS_WEEKS) byWeek.set(k, { date: d, week: w });
    });
  }
  // მიმდინარე კვირა ითვლება, თუ შეხვედრა ჯერ წინაა; თორემ მომდევნოდან ვიწყებთ
  const cur = byWeek.get(0);
  const first = cur && (cur.date >= today || cur.date === monday) ? 0 : 1;
  const rows = [];
  let soon = false; // შეუვსებელი კვირა ხვალ ან უკვე ამ კვირაშია
  let missing = 0;
  for (let k = first; k < first + FOCUS_WEEKS; k++) {
    const hit = byWeek.get(k);
    const ok = !!hit && M.filled(hit.week);
    if (ok) continue;
    missing++;
    const from = M.addDays(monday, 7 * k);
    if ((hit ? hit.date : from) <= focusTomorrow()) soon = true;
    rows.push({ title: hit ? M.longDate(hit.date) : `${M.longDate(from)} – ${M.longDate(M.addDays(from, 6))}`, meta: '' });
  }
  const alert = missing ? _t('{title}: მომდევნო {w} კვირიდან {n} შეუვსებელია', { title, w: FOCUS_WEEKS, n: missing }) : '';
  const lead = missing ? _t('მომდევნო {w} კვირიდან {n} შეუვსებელია', { w: FOCUS_WEEKS, n: missing }) : _t('მომდევნო {w} კვირა შევსებულია', { w: FOCUS_WEEKS });
  const tasks = missing ? [{ tone: soon ? 'late' : 'warn', lead: _t('შეუვსებელია {n} კვირა', { n: missing }), rows, total: missing }] : [];
  return { id, title, icon: 'calendar', view: id, more: _t('განრიგის გახსნა'), tone: missing ? 'warn' : 'ok', pct: focusPct(FOCUS_WEEKS - missing, FOCUS_WEEKS), lead, tasks, alert };
}

function focusCleaningBlock() {
  const C = Ubnebi.cleaning;
  const today = focusToday();
  const groups = state.settings.groups || [];
  const cfg = state.settings.cleaning || {};
  const title = _t('დარბაზის დალაგება');
  const base = { id: 'cleaning', title, icon: 'sparkles', view: 'cleaning', more: _t('გრაფიკის გახსნა'), tone: '', tasks: [] };
  if (C.missing(cfg, groups)) return { ...base, lead: _t('გრაფიკი ჯერ არ შედგენილა') };
  const next = C.plan(cfg, groups).dates.filter((d) => d.date >= today);
  // გრაფიკი მომდევნო 3 კვირას უნდა ფარავდეს: ბოლო თარიღი მანამდე თუ მთავრდება, წინასწარ ვაფრთხილებთ
  const last = next.length ? next[next.length - 1].date : '';
  const covered = !!last && last >= Ubnebi.meetings.addDays(today, FOCUS_CLEAN_DAYS);
  const ending = last ? _t('გრაფიკი {date}-ზე მთავრდება', { date: fmtDate(last) }) : _t('მომდევნო 3 კვირაზე გრაფიკი არ არის');
  return {
    ...base,
    tone: covered ? 'ok' : 'warn',
    lead: covered ? _t('გრაფიკი შედგენილია {date}-მდე', { date: fmtDate(last) }) : ending,
    tasks: covered ? [] : [{ tone: last ? 'warn' : 'late', lead: ending, rows: [] }],
  };
}

/** წინა თვის განცხადება: ჯერ რიცხვები უნდა ჩაიწეროს, მერე კრებაში წაიკითხონ. */
function focusFinanceBlock() {
  const F = Ubnebi.finance;
  const today = focusToday();
  const base = { id: 'finance', title: _t('ფინანსები'), icon: 'wallet', view: 'finance', more: _t('ფინანსების გახსნა'), tone: '', tasks: [] };
  const months = F.monthsOf(state.settings.finance);
  // ვისაც ეს გვერდი არასოდეს გამოუყენებია, იმას არ „წუწუნებს“
  if (!months.length) return { ...base, lead: _t('ჯერ არაფერი ჩაწერილა') };
  const start = F.dueMonth(today);
  const m = F.get(state.settings.finance, start);
  const month = F.label(start);
  const ok = !!m && finState(m) === 'ok';
  if (ok && m.announced) return { ...base, tone: 'ok', lead: _t('{month}: გამოცხადდა', { month }) };
  const w = F.when(start, state.settings.midweek);
  const lead = m ? (ok ? _t('{month}: გამოსაცხადებელია {date}', { month, date: finWhen(w) }) : _t('{month}: დასამტკიცებელია', { month })) : _t('{month}: რიცხვები ჩასაწერია', { month });
  // რიცხვები შეხვედრამდე უნდა იყოს მზად; წასაკითხად კი ერთი კვირის მარაგია
  const late = ok ? today > w.late : today >= w.from;
  return { ...base, tone: 'warn', lead, tasks: [{ tone: late ? 'late' : 'warn', lead, rows: [] }] };
}

function focusStandBlock() {
  const title = _t('სტენდი');
  const base = { id: 'stand', title, icon: 'stand', view: 'stand', more: _t('ცხრილის გახსნა'), tone: '', tasks: [] };
  const doc = window.StandStore && StandStore.doc;
  if (focusWarm.stand < 2 || !doc) return { ...base, lead: _t('იტვირთება…') };
  const S = Ubnebi.stand;
  const today = focusToday();
  const to = Ubnebi.meetings.addDays(today, FOCUS_WEEKS * 7 - 1);
  const slots = S.live(doc.slots)
    .filter((s) => s.date >= today && s.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from));
  if (!S.live(doc.slots).length) return { ...base, lead: _t('ცხრილი ჯერ არ შედგენილა') };
  if (!slots.length) {
    const lead = _t('მომდევნო {w} კვირაზე ცვლები არ არის შედგენილი', { w: FOCUS_WEEKS });
    return { ...base, tone: 'warn', lead, tasks: [{ tone: 'late', lead, rows: [] }] };
  }
  const short = slots.filter((s) => S.isShort(doc, s, today));
  const place = new Map(S.live(doc.places || []).map((p) => [p.id, p.name]));
  const who = new Map((doc.members || []).map((m) => [m.id, m.name]));
  const lead = short.length ? _t('{n} ცვლიდან {k} შეუვსებელია', { n: slots.length, k: short.length }) : _t('{n} ცვლა, ყველა შევსებულია', { n: slots.length });
  const rowOf = (s) => ({
    title: `${Ubnebi.meetings.longDate(s.date)}, ${s.from}–${s.to}${place.get(s.placeId) ? ` · ${place.get(s.placeId)}` : ''}`,
    meta: S.serving(doc, s, today).map((id) => who.get(id)).filter(Boolean).join(', ') || _t('ცარიელია'),
  });
  const now = short.filter((s) => s.date <= focusTomorrow());
  const next = short.filter((s) => s.date > focusTomorrow());
  return {
    ...base,
    tone: short.length ? 'warn' : 'ok',
    pct: focusPct(slots.length - short.length, slots.length),
    lead,
    tasks: [
      now.length && { tone: 'late', lead: _t('დღეს და ხვალ შეუვსებელია {n} ცვლა', { n: now.length }), rows: now.map(rowOf), total: now.length },
      next.length && { tone: 'warn', lead: now.length ? _t('მერე კიდევ {n} ცვლაა შეუვსებელი', { n: next.length }) : _t('შეუვსებელია {n} ცვლა', { n: next.length }), rows: next.map(rowOf), total: next.length },
    ].filter(Boolean),
  };
}

/** own — ჯგუფები, რომლებსაც თავისი ბლოკი აქვს: მდივანი თავის ჯგუფს აქ მეორედ არ ხედავს. */
function focusReportsBlock(own = []) {
  const title = _t('ანგარიშები');
  const base = { id: 'reports', title, icon: 'clock', view: 'reports:', more: _t('ანგარიშების გახსნა'), tone: '', tasks: [] };
  if (focusWarm.reports < 2) return { ...base, lead: _t('იტვირთება…') };
  const R = Ubnebi.reports;
  const today = focusToday();
  const month = R.defaultMonth(today);
  const hidden = new Set(ReportsStore.state.needPick || []);
  const all = ReportsStore.groups().filter((g) => !hidden.has(g.fileId));
  if (!all.length) return { ...base, lead: _t('ანგარიშები ჯერ არ არის გახსნილი') };
  const groups = all.filter((g) => !own.includes(g.id));
  const shut = repUnopened().filter((g) => !own.includes(g.id)); // ფაილი ამ მოწყობილობაზე ჯერ არ გახსნილა: გაგზავნილია თუ არა, აქედან არ ჩანს
  if (!groups.length && !shut.length) return null;
  const docs = all.map((g) => g.doc);
  if (month >= R.SEND_FROM) {
    // მდივანს ის აინტერესებს, რომელმა ჯგუფმა გაუგზავნა: შევსებულის შუალედი რიცხვები აქ არ ჩანს
    const list = groups
      .filter((g) => R.groupMonth(g.doc, month).length)
      .map((g) => ({ g, doc: R.sentDoc(g.doc, month) || g.doc }))
      .map(({ g, doc }) => ({ doc, title: repGroupName(g), sent: R.sendState(g.doc, month) !== 'draft', changed: !repMine(g.id) && R.sentChanges(g.doc, month).length > 0 })) // საკუთარი შესწორება სიახლე არ არის
      .map((g) => ({ ...g, missing: g.sent ? R.progress(g.doc, month, docs).missing.length : 0 }));
    const owed = list.reduce((n, g) => n + g.missing, 0);
    const waits = list.filter((g) => !g.sent).length;
    const changed = list.filter((g) => g.changed).length;
    const late = month < today.slice(0, 7) || today.slice(8, 10) >= '28';
    const names = (f) => list.filter(f).map((g) => ({ title: g.title, meta: '' }));
    const total = list.length + shut.length;
    const closed = shut.length ? _t('{n} ჯგუფის ანგარიში ამ მოწყობილობაზე ჯერ არ გახსნილა', { n: shut.length }) : '';
    return {
      ...base,
      pct: focusPct(list.length - waits, total),
      tasks: [
        waits && late && { tone: 'late', lead: _t('{month}: {n} ჯგუფს ანგარიში არ გამოუგზავნია', { month: R.monthLabel(month), n: waits }), rows: names((g) => !g.sent), total: waits },
        closed && { tone: 'warn', lead: closed, rows: shut.map((g) => ({ title: repGroupName(g), meta: '' })), total: shut.length },
        changed && { tone: 'warn', lead: _t('გაგზავნილი ანგარიში გასწორდა: {n} ჯგუფი', { n: changed }), rows: names((g) => g.changed), total: changed },
        owed && late && { tone: 'warn', lead: _t('გამოგზავნილ ანგარიშებში {n} მაუწყებელს ჯერ არ ჩაუბარებია', { n: owed }), rows: list.filter((g) => g.missing).map((g) => ({ title: g.title, meta: String(g.missing) })) },
      ].filter(Boolean),
      tone: closed || changed || ((waits || owed) && late) ? 'warn' : waits || owed ? '' : 'ok',
      lead: `${R.monthLabel(month)}: ${_t('გაგზავნილია {a} ჯგუფი {b}-დან', { a: list.length - waits, b: total })}${owed ? ` · ${_t('{n} მაუწყებელს ჯერ არ ჩაუბარებია', { n: owed })}` : ''}`,
    };
  }
  const { total, missing } = R.summary(groups.map((g) => g.doc), month); // მაუწყებელი ერთხელ ითვლება, ჯგუფის შეცვლის თვეშიც
  const rows = groups.map((g) => {
    const p = R.progress(g.doc, month, docs);
    const s = { total: p.total, missing: p.missing.length };
    return { title: repGroupName(g), meta: String(s.missing), miss: s.missing };
  });
  // თვე დასრულდა (ან ბოლო დღეებია) და ვიღაცას ჯერ არ ჩაუბარებია — შეხსენება
  const late = month < today.slice(0, 7) || today.slice(8, 10) >= '28';
  return {
    ...base,
    tone: missing ? (late ? 'warn' : '') : 'ok',
    lead: `${R.monthLabel(month)}: ${_t('ჩააბარა {a} / {b}', { a: total - missing, b: total })}`,
    pct: focusPct(total - missing, total),
    tasks: missing && late ? [{ tone: 'late', lead: _t('{n} მაუწყებელს ანგარიში არ ჩაუბარებია', { n: missing }), rows: rows.filter((r) => r.miss) }] : [],
  };
}

/** ჯგუფის ზედამხედველის ბლოკი: ჩემი ჯგუფიდან ვის არ ჩაუბარებია. */
function focusMyGroupBlock(g) {
  const title = _t('ჩემი ჯგუფი: {name}', { name: g.name });
  const base = { id: `group-${g.id}`, title, icon: 'users', view: `reports:${g.id}`, more: _t('ჩემი ჯგუფის გახსნა'), tone: '', tasks: [] };
  if (focusWarm.reports < 2) return { ...base, lead: _t('იტვირთება…') };
  const R = Ubnebi.reports;
  const today = focusToday();
  const month = R.defaultMonth(today);
  const file = ReportsStore.groups().find((x) => x.id === g.id);
  if (!file || (ReportsStore.state.needPick || []).includes(file.fileId)) return { ...base, lead: _t('ანგარიშები ჯერ არ არის გახსნილი') };
  const hidden = new Set(ReportsStore.state.needPick || []);
  const { total, done, missing } = R.progress(repSeenDoc(file, month), month, ReportsStore.groups().filter((x) => !hidden.has(x.fileId)).map((x) => x.doc));
  const late = month < today.slice(0, 7) || today.slice(8, 10) >= '28';
  const state = R.sendState(file.doc, month);
  const st = state === 'edit' && !repEditing(file, month) ? 'sent' : state; // მდივანი ასწორებს — ჩემთან ისევ გაგზავნილია
  // ყველამ ჩააბარა, მაგრამ მდივანთან არ გაუგზავნია (ან გასწორება შუა გზაზე დარჩა)
  const unsent = total > 0 && (st === 'edit' || (st === 'draft' && !missing.length));
  const lead = `${R.monthLabel(month)}: ${_t('ჩააბარა {a} / {b}', { a: done, b: total })}`;
  base.pct = focusPct(done, total);
  if (late && missing.length) base.tasks = [{ tone: 'late', lead: _t('{n} მაუწყებელს ანგარიში არ ჩაუბარებია', { n: missing.length }), rows: missing.map((m) => ({ title: m.name, meta: '' })), total: missing.length }];
  const fixed = R.sentChanges(file.doc, month, repBy(g.id)).map(repChange);
  if (fixed.length) return { ...base, tone: 'warn', tasks: [...base.tasks, { tone: 'warn', lead: _t('მდივანმა ანგარიში გაასწორა'), rows: fixed.map((c) => ({ title: c.name, meta: `${c.a} → ${c.b}` })), total: fixed.length }], lead: `${lead} · ${_t('მდივანმა ანგარიში გაასწორა')}` };
  if (unsent) return { ...base, tone: 'warn', tasks: [...base.tasks, { tone: late ? 'late' : 'warn', lead: _t('ანგარიში მდივანთან ჯერ არ გაგიგზავნიათ'), rows: [] }], lead: `${lead} · ${_t('ჯერ არ გაგიგზავნიათ')}` };
  return {
    ...base,
    // გაგზავნა ჯერ არ ნიშნავს, რომ რიგზეა: ვისაც არ ჩაუბარებია, ისევ ჩანს
    tone: missing.length ? (late ? 'warn' : '') : 'ok',
    lead: st !== 'sent' ? lead : `${lead} · ${missing.length ? _t('გაგზავნილია, {n} მაუწყებელს ჯერ არ ჩაუბარებია', { n: missing.length }) : _t('გაგზავნილია')}`,
  };
}

function focusGroupsBlock() {
  const groups = state.settings.groups || [];
  const ids = new Set(groups.map((g) => g.id));
  // ყველა მაუწყებელი, როგორც მაუწყებლების გვერდზე: active მხოლოდ „სტენდზე დგას“ ნიშანია
  const active = state.members;
  const loose = active.filter((m) => !m.groupId || !ids.has(m.groupId)).length;
  const title = _t('სამქადაგებლო ჯგუფები');
  return {
    id: 'groups',
    title,
    icon: 'users',
    view: 'members',
    more: _t('ჯგუფების გახსნა'),
    tone: loose ? 'warn' : 'ok',
    lead: loose ? _t('{n} ჯგუფი · {k} მაუწყებელი ჯგუფის გარეშეა', { n: groups.length, k: loose }) : _t('{n} ჯგუფი · ყველა მაუწყებელი ჯგუფშია', { n: groups.length }),
    tasks: loose ? [{ tone: 'warn', lead: _t('{n} მაუწყებელი ჯგუფის გარეშეა', { n: loose }), rows: active.filter((m) => !m.groupId || !ids.has(m.groupId)).map((m) => ({ title: m.name, meta: '' })), total: loose }] : [],
  };
}

/** რა აბარია ამ ადამიანს, მოკლედ — დაფის თავში. „ჩემი საქმის“ არჩევანი გადამრთველთან წერია და აქ არ მეორდება. */
function focusDuties() {
  if (SERVER_MODE) return [];
  const D = Ubnebi.domain;
  const over = _t('ჯგუფის ზედამხედველი');
  if (focusSolo()) return [reportsMode() && (Array.isArray(LocalStore.meta.reports.only) ? over : _t('ანგარიშები')), standMode() && _t('სტენდი')].filter(Boolean);
  if (isViewer()) return [];
  const m = LocalStore.meta;
  if (focusWide()) return m.role === 'owner' && m.drive ? [_t('მფლობელი')] : [];
  const id = D.roleIdOf(state.settings, m.user);
  const short = (p) => ((D.FOCUS.find((f) => f.id === p.focus) || p).name || '').split(' — ')[0];
  const parts = (D.comboParts(id) || []).map((x) => D.PRESET_ROLES.find((p) => p.id === x)).filter(Boolean);
  const role = D.roleFor(state.settings, id);
  return [...(parts.length ? parts.map(short) : role ? [role.name] : []), focusMyGroups().length && over].filter(Boolean);
}

/** რომელი ბლოკები ჩანს ამ მომხმარებელთან (უბნები ცალკეა — app/dashboard.js). */
function focusBlocks() {
  const out = [];
  if (focusSolo()) {
    if (reportsMode()) {
      const groups = focusWarm.reports < 2 || !Array.isArray(LocalStore.meta.reports.only) ? [] : ReportsStore.groups();
      if (groups.length) groups.forEach((g) => out.push(focusMyGroupBlock({ id: g.id, name: repGroupName(g) })));
      else out.push(focusReportsBlock());
    }
    if (standMode()) out.push(focusStandBlock());
    return out;
  }
  if (!SERVER_MODE && isViewer()) return out;
  // „ჩემ საქმეში“ ჯგუფის ზედამხედველს თავისი ჯგუფი უჩანს; მთელი კრების ანგარიშები — მდივანს
  const mine = focusWide() && focusMode() === 'mine';
  const myGroups = (mine || !focusWide() || repScoped()) && reportsOn() ? focusMyGroups() : [];
  myGroups.forEach((g) => out.push(focusMyGroupBlock({ id: g.id, name: groupLabel(g.id, g.name) })));
  if (sees('reports') && reportsOn() && !repScoped() && (!mine || focusIds().includes('secretary'))) out.push(focusReportsBlock(myGroups.map((g) => g.id)));
  if (sees('groups', 'members')) out.push(focusGroupsBlock());
  if (sees('stand') && standOn()) out.push(focusStandBlock());
  if (sees('midweek')) out.push(focusScheduleBlock('midweek', Ubnebi.midweek, state.settings.midweek, _t('შუა კვირის შეხვედრა')));
  if (sees('meetings')) out.push(focusScheduleBlock('meetings', Ubnebi.meetings, state.settings.meetings, _t('საგუშაგო განრიგი')));
  if (sees('cleaning')) out.push(focusCleaningBlock());
  if (seesFinance()) out.push(focusFinanceBlock());
  return out.filter(Boolean);
}
