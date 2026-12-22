'use strict';
/* უბნების მენეჯერი — „ჩემი საქმე / მთელი კრება“: რა ჩანს მენიუში, დაფაზე და შეხსენებებში.
   უფლებებს არ ცვლის (ისინი როლებშია, src/domain.js). ვინც ყველაფერს ხედავს (მფლობელი, სრული რედაქტორი),
   თავის პასუხისმგებლობებს ირჩევს და გადამრთველით ხედს ავიწროებს; როლით შეზღუდულ რედაქტორს მხოლოდ თავისი გვერდები უჩანს. */

const FOCUS_MODE_KEY = 'ubnebi.focusMode';
const FOCUS_WEEKS = 4; // რამდენი კვირით წინ ვიყურებით (სტენდი, განრიგები)
const FOCUS_CLEAN_DAYS = 21;

const focusEmail = () => (SERVER_MODE || !window.LocalStore ? '' : LocalStore.meta.user || (window.Drive && Drive.state.email) || '');

/** ყველაფერს ხედავს: მფლობელი, სრული რედაქტორი, ლოკალური კრება, სერვერის რეჟიმი. მხოლოდ მათ აქვთ გადამრთველი. */
function focusWide() {
  if (SERVER_MODE || !window.LocalStore) return true;
  const m = LocalStore.meta;
  if (m.stand || m.reports || m.role === 'viewer') return false;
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
  if (m.stand || m.reports || m.role === 'viewer') return null;
  return Ubnebi.domain.viewCapsOf(state.settings, m.user);
}
const sees = (...caps) => {
  const s = shownCaps();
  return !s || caps.some((c) => s.includes(c));
};
const TERR_CAPS = ['assign', 'history', 'territories', 'cards', 'map'];
/** ვინც უბნებს გასცემს და იბარებს (არა მხოლოდ ხაზავს) — ვადები და ქაღალდი მისი საქმეა. */
const seesTerrDue = () => sees('assign', 'history');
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
  midweek: ['midweek'],
  meetings: ['meetings'],
};
/** შესადგენი განრიგები: მნახველს დამუშავების ეტაპი არ უჩანს — დამტკიცებულს „ცხრილებში“ ხედავს. */
const DRAFT_VIEWS = ['cleaning', 'midweek', 'meetings'];
const viewShown = (v) => (!NAV_CAPS[v] || sees(...NAV_CAPS[v])) && !(DRAFT_VIEWS.includes(v) && isViewer());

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
    const html = focusWide() && !document.body.classList.contains('stand-mode') ? Views.focusSwitch(focusSwitchModel()) : '';
    slot.hidden = !html;
    if (slot._html !== html) slot.innerHTML = slot._html = html;
  }
}

function focusSwitchModel() {
  const ids = focusIds();
  return { mode: focusMode(), names: [...Ubnebi.domain.FOCUS.filter((f) => ids.includes(f.id)).map((f) => _t(f.name)), ...focusMyGroups().map((g) => g.name)] };
}

/** ჩემი ჯგუფები (სადაც ზედამხედველი ვარ) — მხოლოდ ისინი, რომლებიც კრებაში ჯერ კიდევ არსებობს. */
function focusMyGroups() {
  const mine = Ubnebi.domain.focusGroups(focusIds());
  return (state.settings.groups || []).filter((g) => mine.includes(g.id));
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

/** „რა არის ჩემი საქმე“ — მოსანიშნები. ინახება კრების პარამეტრებში, რომ ყველა მოწყობილობაზე ერთნაირი იყოს. */
function focusPick() {
  const mine = focusIds();
  openModal({
    title: _t('ჩემი საქმე'),
    body: Views.focusPick({
      items: Ubnebi.domain.focusItems(mine).map((f) => ({ ...f, name: _t(f.name) })),
      groups: !focusGroupsOn() ? [] : (state.settings.groups || []).map((g) => ({ id: `group:${g.id}`, name: g.name + groupOverseerTail(g.id), on: mine.includes(`group:${g.id}`) })),
    }),
    onMount: () => {
      const form = $('#focusForm');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ids = $$('input[name="focus"]:checked', form).map((i) => i.value);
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
        render();
      })
      .catch(() => (focusWarm[key] = 2));
  };
  go('stand', sees('stand') && standOn() && !standMode(), window.StandStore);
  go('reports', sees('reports') && reportsOn() && !reportsMode(), window.ReportsStore);
}

/* ---------------- დაფის ბლოკები ----------------
   ბლოკი = { id, title, icon, view, more, lead, tone: 'ok'|'warn'|'', rows: [{ title, meta, warn }], alert: ტექსტი ზარისთვის ან '',
             hot: რამდენია სულ მოსაგვარებელი, თუ rows შემოკლებულია } */
const focusToday = () => state.today || Ubnebi.dates.localDate();

function focusScheduleBlock(id, M, cfg, title) {
  const today = focusToday();
  // განრიგი, რომელიც კრებას არასოდეს შეუდგენია, არ „წუწუნებს“
  if (!M.periodsOf(cfg).length) return { id, title, icon: 'calendar', view: id, more: title, tone: '', lead: _t('განრიგი ჯერ არ შედგენილა'), rows: [], alert: '' };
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
  let missing = 0;
  for (let k = first; k < first + FOCUS_WEEKS; k++) {
    const hit = byWeek.get(k);
    const ok = !!hit && M.filled(hit.week);
    if (!ok) missing++;
    const from = M.addDays(monday, 7 * k);
    rows.push({
      title: hit ? M.longDate(hit.date) : `${M.longDate(from)} – ${M.longDate(M.addDays(from, 6))}`,
      meta: ok ? [hit.week.chairman && `${_t('თავმჯდომარე')}: ${hit.week.chairman}`].filter(Boolean).join('') || _t('შევსებულია') : _t('განრიგი არ არის შევსებული'),
      warn: !ok,
    });
  }
  const alert = missing ? _t('{title}: მომდევნო {w} კვირიდან {n} შეუვსებელია', { title, w: FOCUS_WEEKS, n: missing }) : '';
  return { id, title, icon: 'calendar', view: id, more: title, tone: missing ? 'warn' : 'ok', lead: missing ? _t('მომდევნო {w} კვირიდან {n} შეუვსებელია', { w: FOCUS_WEEKS, n: missing }) : _t('მომდევნო {w} კვირა შევსებულია', { w: FOCUS_WEEKS }), rows, alert };
}

function focusCleaningBlock() {
  const C = Ubnebi.cleaning;
  const today = focusToday();
  const groups = state.settings.groups || [];
  const name = new Map(groups.map((g) => [g.id, g.name]));
  const cfg = state.settings.cleaning || {};
  const title0 = _t('დარბაზის დალაგება');
  if (C.missing(cfg, groups)) return { id: 'cleaning', title: title0, icon: 'sparkles', view: 'cleaning', more: title0, tone: '', lead: _t('გრაფიკი ჯერ არ შედგენილა'), rows: [], alert: '' };
  const next = C.plan(cfg, groups).dates.filter((d) => d.date >= today);
  // გრაფიკი მომდევნო 3 კვირას უნდა ფარავდეს: ბოლო თარიღი მანამდე თუ მთავრდება, წინასწარ ვაფრთხილებთ
  const last = next.length ? next[next.length - 1].date : '';
  const covered = !!last && last >= Ubnebi.meetings.addDays(today, FOCUS_CLEAN_DAYS);
  const ending = last ? _t('გრაფიკი {date}-ზე მთავრდება', { date: fmtDate(last) }) : _t('მომდევნო 3 კვირაზე გრაფიკი არ არის');
  const title = _t('დარბაზის დალაგება');
  return {
    id: 'cleaning',
    title,
    icon: 'sparkles',
    view: 'cleaning',
    more: title,
    tone: covered ? 'ok' : 'warn',
    lead: covered ? _t('გრაფიკი შედგენილია {date}-მდე', { date: fmtDate(last) }) : ending,
    rows: next.slice(0, 4).map((d) => ({ title: Ubnebi.meetings.longDate(d.date), meta: `${name.get(d.groupId) || ''}${d.deep ? ` · ${_t('საფუძვლიანი')}` : ''}` })),
    alert: covered ? '' : `${title}: ${ending}`,
  };
}

function focusStandBlock() {
  const title = _t('სტენდი');
  const base = { id: 'stand', title, icon: 'stand', view: 'stand', more: _t('სტენდის ცხრილი'), tone: '', rows: [], alert: '' };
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
    return { ...base, tone: 'warn', lead, alert: `${title}: ${lead}` };
  }
  const short = slots.filter((s) => S.isShort(doc, s, today));
  const place = new Map(S.live(doc.places || []).map((p) => [p.id, p.name]));
  const who = new Map((doc.members || []).map((m) => [m.id, m.name]));
  const lead = short.length ? _t('{n} ცვლიდან {k} შეუვსებელია', { n: slots.length, k: short.length }) : _t('{n} ცვლა, ყველა შევსებულია', { n: slots.length });
  return {
    ...base,
    tone: short.length ? 'warn' : 'ok',
    hot: short.length,
    lead,
    rows: (short.length ? short : slots).slice(0, 4).map((s) => ({
      title: `${Ubnebi.meetings.longDate(s.date)}, ${s.from}–${s.to}${place.get(s.placeId) ? ` · ${place.get(s.placeId)}` : ''}`,
      meta: S.serving(doc, s, today).map((id) => who.get(id)).filter(Boolean).join(', ') || _t('ცარიელია'),
      warn: S.isShort(doc, s, today),
    })),
    alert: short.length ? _t('სტენდი: მომდევნო {w} კვირაში {k} ცვლა შეუვსებელია', { w: FOCUS_WEEKS, k: short.length }) : '',
  };
}

function focusReportsBlock() {
  const title = _t('ანგარიშები');
  const base = { id: 'reports', title, icon: 'clock', view: 'reports', more: title, tone: '', rows: [], alert: '' };
  if (focusWarm.reports < 2) return { ...base, lead: _t('იტვირთება…') };
  const R = Ubnebi.reports;
  const today = focusToday();
  const month = R.defaultMonth(today);
  const hidden = new Set(ReportsStore.state.needPick || []);
  const groups = ReportsStore.groups().filter((g) => !hidden.has(g.fileId));
  if (!groups.length) return { ...base, lead: _t('ანგარიშები ჯერ არ არის გახსნილი') };
  const docs = groups.map((g) => g.doc);
  if (month >= R.SEND_FROM) {
    // მდივანს ის აინტერესებს, რომელმა ჯგუფმა გაუგზავნა: შევსებულის შუალედი რიცხვები აქ არ ჩანს
    const list = groups
      .filter((g) => R.groupMonth(g.doc, month).length)
      .map((g) => ({ g, doc: R.sentDoc(g.doc, month) || g.doc }))
      .map(({ g, doc }) => ({ doc, title: repGroupName(g), sent: R.sendState(g.doc, month) !== 'draft', changed: !repMine(g.id) && R.sentChanges(g.doc, month).length > 0 })) // საკუთარი შესწორება სიახლე არ არის
      .map((g, i, all) => ({ ...g, missing: g.sent ? R.progress(g.doc, month, all.map((x) => x.doc)).missing.length : 0 }));
    const owed = list.reduce((n, g) => n + g.missing, 0);
    const waits = list.filter((g) => !g.sent).length;
    const changed = list.filter((g) => g.changed).length;
    const late = month < today.slice(0, 7) || today.slice(8, 10) >= '28';
    return {
      ...base,
      tone: changed || ((waits || owed) && late) ? 'warn' : waits || owed ? '' : 'ok',
      lead: `${R.monthLabel(month)}: ${_t('გაგზავნილია {a} ჯგუფი {b}-დან', { a: list.length - waits, b: list.length })}`,
      rows: list.map((g) => ({ title: g.title, meta: g.changed ? _t('გასწორდა') : g.missing ? _t('გაგზავნილია, {n} მაუწყებელს ჯერ არ ჩაუბარებია', { n: g.missing }) : g.sent ? _t('გაგზავნილია') : _t('ჯერ არ გაუგზავნია'), warn: g.changed || (late && (!g.sent || g.missing > 0)) })),
      alert: changed ? _t('ანგარიშები, {month}: გაგზავნილი გასწორდა ({n} ჯგუფი)', { month: R.monthLabel(month), n: changed }) : waits && late ? _t('ანგარიშები, {month}: {n} ჯგუფს ჯერ არ გაუგზავნია', { month: R.monthLabel(month), n: waits }) : '',
    };
  }
  const { total, missing } = R.summary(docs, month); // მაუწყებელი ერთხელ ითვლება, ჯგუფის შეცვლის თვეშიც
  const rows = groups.map((g) => {
    const p = R.progress(g.doc, month, docs);
    const s = { total: p.total, missing: p.missing.length };
    return { title: repGroupName(g), meta: _t('ჩააბარა {a} / {b}', { a: s.total - s.missing, b: s.total }), miss: s.missing };
  });
  // თვე დასრულდა (ან ბოლო დღეებია) და ვიღაცას ჯერ არ ჩაუბარებია — შეხსენება
  const late = month < today.slice(0, 7) || today.slice(8, 10) >= '28';
  return {
    ...base,
    tone: missing ? (late ? 'warn' : '') : 'ok',
    lead: `${R.monthLabel(month)}: ${_t('ჩააბარა {a} / {b}', { a: total - missing, b: total })}`,
    rows: rows.map((r) => ({ title: r.title, meta: r.meta, warn: late && r.miss > 0 })),
    alert: missing && late ? _t('ანგარიშები, {month}: {n} მაუწყებელს ჯერ არ ჩაუბარებია', { month: R.monthLabel(month), n: missing }) : '',
  };
}

/** ჯგუფის ზედამხედველის ბლოკი: ჩემი ჯგუფიდან ვის არ ჩაუბარებია. */
function focusMyGroupBlock(g) {
  const title = _t('ჩემი ჯგუფი: {name}', { name: g.name });
  const base = { id: `group-${g.id}`, title, icon: 'users', view: 'reports', more: _t('ანგარიშები'), tone: '', rows: [], alert: '' };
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
  const fixed = R.sentChanges(file.doc, month, repBy(g.id)).map(repChange);
  if (fixed.length) return { ...base, tone: 'warn', hot: fixed.length, rows: fixed.slice(0, 12).map((c) => ({ title: c.name, meta: `${c.a} → ${c.b}`, warn: true })), lead: `${lead} · ${_t('მდივანმა ანგარიში გაასწორა')}`, alert: _t('{group}, {month}: მდივანმა ანგარიში გაასწორა', { group: g.name, month: R.monthLabel(month) }) };
  const rows = missing.slice(0, 12).map((m) => ({ title: m.name, meta: _t('ჯერ არ ჩაუბარებია'), warn: late }));
  const hot = late ? missing.length : 0;
  if (unsent) return { ...base, tone: 'warn', hot, rows, lead: `${lead} · ${_t('ჯერ არ გაგიგზავნიათ')}`, alert: _t('{group}, {month}: ანგარიში მდივანთან ჯერ არ გაგიგზავნიათ', { group: g.name, month: R.monthLabel(month) }) };
  return {
    ...base,
    // გაგზავნა ჯერ არ ნიშნავს, რომ რიგზეა: ვისაც არ ჩაუბარებია, ისევ ჩანს
    tone: missing.length ? (late ? 'warn' : '') : 'ok',
    hot,
    lead: st !== 'sent' ? lead : `${lead} · ${missing.length ? _t('გაგზავნილია, {n} მაუწყებელს ჯერ არ ჩაუბარებია', { n: missing.length }) : _t('გაგზავნილია')}`,
    rows,
    alert: missing.length && late ? _t('{group}, {month}: {n} მაუწყებელს ჯერ არ ჩაუბარებია', { group: g.name, month: R.monthLabel(month), n: missing.length }) : '',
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
    more: _t('მაუწყებლები'),
    tone: loose ? 'warn' : 'ok',
    lead: loose ? _t('{n} ჯგუფი · {k} მაუწყებელი ჯგუფის გარეშეა', { n: groups.length, k: loose }) : _t('{n} ჯგუფი · ყველა მაუწყებელი ჯგუფშია', { n: groups.length }),
    rows: groups.map((g) => ({ title: g.name + groupOverseerTail(g.id), meta: _t('{n} მაუწყებელი', { n: active.filter((m) => m.groupId === g.id).length }) })),
    alert: '',
  };
}

/** რომელი ბლოკები ჩანს ამ მომხმარებელთან (უბნები ცალკეა — app/dashboard.js). */
function focusBlocks() {
  if (SERVER_MODE ? false : isViewer() || standMode() || reportsMode()) return [];
  const out = [];
  // „ჩემ საქმეში“ ჯგუფის ზედამხედველს თავისი ჯგუფი უჩანს; მთელი კრების ანგარიშები — მდივანს
  const mine = focusWide() && focusMode() === 'mine';
  const myGroups = mine && reportsOn() ? focusMyGroups() : [];
  myGroups.forEach((g) => out.push(focusMyGroupBlock(g)));
  if (sees('reports') && reportsOn() && (!mine || focusIds().includes('secretary'))) out.push(focusReportsBlock());
  if (sees('groups', 'members')) out.push(focusGroupsBlock());
  if (sees('stand') && standOn()) out.push(focusStandBlock());
  if (sees('midweek')) out.push(focusScheduleBlock('midweek', Ubnebi.midweek, state.settings.midweek, _t('შუა კვირის შეხვედრა')));
  if (sees('meetings')) out.push(focusScheduleBlock('meetings', Ubnebi.meetings, state.settings.meetings, _t('საგუშაგო განრიგი')));
  if (sees('cleaning')) out.push(focusCleaningBlock());
  return out;
}
/** ზარისთვის: მოსაგვარებელი საქმეები უბნების გარდა. */
const focusAlerts = () => focusBlocks().filter((b) => b.alert).map((b) => ({ text: b.alert, view: b.view, icon: b.icon }));
