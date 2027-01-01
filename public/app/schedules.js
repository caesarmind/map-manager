'use strict';
/* უბნების მენეჯერი — „ცხრილები“: დამტკიცებული განრიგები და ჯგუფების სია ყველასთვის, ვისაც რაიმე აბარია (ნახვა, ბეჭდვა, სურათი,
   Excel, გაზიარება). ვისაც მხოლოდ სტენდი ან ჯგუფი აქვს, იმავეს თავისი ფაილიდან კითხულობს (src/board.js).
   აქვეა დამტკიცება პასუხისმგებლის გვერდებზე. ასლები: settings.approved* (src/schedules.js) და stand.json → approved (src/stand.js). */

const SCHED = {
  midweek: { title: () => _t('შუა კვირის შეხვედრა'), icon: 'calendar', canEdit: () => mwCanEdit() },
  meetings: { title: () => _t('საგუშაგო განრიგი'), icon: 'calendar', canEdit: () => mtCanEdit() },
  cleaning: { title: () => _t('დარბაზის დალაგება'), icon: 'sparkles', canEdit: () => cleanCanEdit() },
  stand: { title: () => _t('სტენდი'), icon: 'stand', canEdit: () => standCanEdit() },
  finance: { title: () => _t('ფინანსები'), icon: 'wallet', canEdit: () => finCanEdit() },
  groups: { title: () => _t('ჯგუფები'), icon: 'users', canEdit: () => false },
};
const schedView = { kind: '', key: '', html: '', fit: null };
const schedStandOn = () => !SERVER_MODE && !!window.StandStore;

/** კრების მონაცემები ამ მოწყობილობაზე არ არის: მხოლოდ სტენდი ან ანგარიშებია გახსნილი. */
const schedSolo = () => !SERVER_MODE && (standMode() || reportsMode());
const schedBoard = () => Ubnebi.board.later(standMode() ? StandStore.doc.board || null : null, reportsMode() ? ReportsStore.index.doc.board || null : null) || {};
const schedCong = () => (schedSolo() ? (standMode() && StandStore.doc.congregationName) || (reportsMode() && ReportsStore.index.doc.congregationName) : state.settings.congregationName) || '';
/** სამქადაგებლო ჯგუფები: სახელი, დრო, ზედამხედველი და ვინ არის. */
const schedGroups = () => (schedSolo() ? schedBoard().groups || [] : Ubnebi.board.groupsOf(Ubnebi.stand.groupBoard(memberGroups(), state.members), memberGroups(), state.members));

/** დამტკიცებული ასლები ერთი ფორმით: [{ key, start, end, at, by, … }] თარიღის რიგით. */
function schedItems(kind) {
  if (kind === 'groups') {
    const groups = schedGroups();
    return groups.length ? [{ key: 'all', start: Ubnebi.dates.localDate(), end: '9999-12-31', groups }] : [];
  }
  if (kind === 'stand') {
    const S = Ubnebi.stand;
    const list = (doc) => (doc ? S.approvedList(doc).map((x) => ({ ...x, key: x.id, start: x.from, end: x.to })) : []);
    if (!schedSolo()) return list(schedStandOn() ? StandStore.doc : null);
    // თავისი სტენდის ფაილი თუ აღარ უჩანს (წვდომა მოეხსნა) ან ცარიელია, ცხრილი ანგარიშების ფაილის დაფიდან მოდის
    const own = standMode() && !StandStore.state.noAccess ? list(StandStore.doc) : [];
    return own.length ? own : list(S.normalize({ approved: schedBoard().stand }));
  }
  if (schedSolo()) return ((schedBoard()[kind] || {}).items || []).map((x) => ({ ...x, key: x.start }));
  return Ubnebi.schedules.itemsOf(state.settings[Ubnebi.schedules.KEY[kind]]).map((x) => ({ ...x, key: x.start }));
}
function schedLabel(kind, x) {
  if (kind === 'stand') return Ubnebi.stand.rangeTitle({ from: x.from, to: x.to });
  if (kind === 'cleaning') return `${fmtDate(x.start)} – ${fmtDate(x.end)}`;
  if (kind === 'finance') return Ubnebi.finance.label(x.start);
  return kind === 'groups' ? '' : Ubnebi[kind].rangeLabel(x, true);
}
/** ასლი იმ ფორმით, რომელსაც stand.js-ის ფუნქციები კითხულობს. */
const schedStandDoc = (x) => ({ ...x, congregationName: schedCong() });

function schedPaper(kind, x) {
  const congregationName = schedCong();
  if (kind === 'midweek') return Views.midweek.paper({ ...mwPaperModel(x), congregationName });
  if (kind === 'meetings') return Views.meetings.paper({ ...mtPaperModel(x), congregationName });
  if (kind === 'cleaning') return Views.cleaning.paper({ ...cleanPaperModel(x, x), congregationName });
  if (kind === 'finance') return finPaper(x);
  if (kind === 'groups') return groupsPaperBest(schedGroupsTitle(), x.groups.map((g) => ({ id: g.id, head: Ubnebi.stand.groupHead(g), people: g.people.map((name) => ({ id: '', name })) })));
  const S = Ubnebi.stand;
  const doc = schedStandDoc(x);
  const range = { from: x.from, to: x.to };
  return Views.stand.paper({
    title: _t('სტენდის განრიგი'),
    sub: `${S.rangeTitle(range)}${doc.congregationName ? ` · ${doc.congregationName}` : ''}`,
    cols: standCols(doc, S.columns(doc, range), null),
  });
}
const schedGroupsTitle = () => [_t('სამქადაგებლო ჯგუფები'), schedCong()].filter(Boolean).join(' · ');
function schedSheet(kind, x) {
  const congregationName = schedCong();
  // ასლში ძმა/და არ წერია, ამიტომ რიგი აქ აღარ იცვლება: ზედამხედველი, ძმები, დები
  if (kind === 'groups') return Ubnebi.stand.boardSheet(x.groups.map((g) => ({ ...g, members: g.people.map((name) => ({ name })) })), schedGroupsTitle());
  if (kind === 'cleaning') return Ubnebi.cleaning.sheet(x, { title: x.title, notes: x.notes, congregationName, label: (g) => g.name });
  if (kind === 'stand') return Ubnebi.stand.monthSheet(schedStandDoc(x), { from: x.from, to: x.to });
  return Ubnebi[kind].sheet(x, { congregationName });
}

/** გახსნილი ცხრილი: { kind, items, item } ან null, თუ დამტკიცებული არაფერია. */
function schedCurrent() {
  const kinds = Object.keys(SCHED).filter((k) => schedItems(k).length);
  if (!kinds.length) return null;
  if (!kinds.includes(schedView.kind)) Object.assign(schedView, { kind: kinds[0], key: '' });
  const items = schedItems(schedView.kind);
  const item = items.find((x) => x.key === schedView.key) || Ubnebi.schedules.current(items, Ubnebi.dates.localDate());
  schedView.key = item.key;
  return { kind: schedView.kind, kinds, items, item };
}
const schedWho = (x) => [fmtWhen(x.at, true), x.by && personName(x.by)].filter((s) => s && s !== '—').join(' · ');

/** ცხრილების სია ასარჩევად; label — რომელი თარიღები გაიხსნება. */
const schedTabs = (cur) =>
  cur.kinds.map((k) => {
    const on = k === cur.kind;
    const x = on ? cur.item : Ubnebi.schedules.current(schedItems(k), Ubnebi.dates.localDate());
    return { kind: k, title: SCHED[k].title(), icon: SCHED[k].icon, on, label: k === 'groups' ? _t('{n} ჯგუფის სია', { n: x.groups.length }) : schedLabel(k, x) };
  });

function renderSchedules() {
  const el = $('#view-schedules');
  if (!el) return;
  const cur = schedCurrent();
  const page = Views.schedules.page({
    phone: weekNarrow.matches,
    sub: schedCong(),
    tabs: cur ? schedTabs(cur) : [],
    periods: cur ? [...cur.items].reverse().map((x) => ({ key: x.key, label: schedLabel(cur.kind, x), selected: x.key === cur.item.key })) : [],
    approved: cur && cur.item.at ? `${_t('დამტკიცებულია')}: ${schedWho(cur.item)}` : '',
    id: cur ? `${cur.kind}|${cur.item.key}` : null,
    share: canShareImage(),
    canWithdraw: !!cur && SCHED[cur.kind].canEdit(),
    pick: schedStandOn() && !schedSolo() && StandStore.state.needPick,
  });
  const html = cur ? schedPaper(cur.kind, cur.item) : '';
  // ფონური განახლებისას იგივე ცხრილი თავიდან არ იხატება — გადახვეული ადგილი არ იკარგება
  if (el._sig === page + html && el.childElementCount) return;
  el._sig = page + html;
  el.innerHTML = page;
  if (!cur) return;
  if (schedView.html !== html) Object.assign(schedView, { html, fit: cur.kind === 'finance' ? FIN_FIT : fitPaper(html) });
  schedFit();
  const sel = $('#schedPeriod', el);
  if (sel)
    sel.addEventListener('change', () => {
      schedView.key = sel.value;
      renderSchedules();
    });
}
weekNarrow.addEventListener('change', () => view === 'schedules' && renderSchedules());
/** ფურცელი გვერდის სიგანეზე; ტელეფონზე მთლიანად ჩანს და ორი თითით დიდდება (paperZoom). */
function schedFit() {
  const box = $('#schedPaper');
  if (!box || !schedView.fit) return;
  paperPreview(box, schedView.html, null, schedView.fit, schedView.kind === 'finance'); // განცხადება მოკლეა: ცარიელი ფურცელი არ ჩანს
  schedView.width = innerWidth;
}
// ტელეფონზე მისამართის ზოლის დამალვაც resize-ია: სიგანე თუ იგივეა, გადიდებული ადგილი არ იკარგება
window.addEventListener('resize', () => view === 'schedules' && schedView.width !== innerWidth && schedFit());

/* სტენდის ფაილი თავისით ახლდება: ცხრილები და დაფა მხოლოდ მაშინ იხატება, როცა დამტკიცებული ასლი შეიცვალა */
let schedStandSig = '';
function schedRepaint() {
  if (!schedStandOn() || !state) return;
  const b = schedSolo() ? schedBoard() : {};
  const sig = JSON.stringify([StandStore.state.needPick, b.rev, b.standRev, Ubnebi.stand.approvedList(StandStore.doc).map((x) => [x.id, x.updatedAt])]);
  if (sig === schedStandSig) return;
  schedStandSig = sig;
  if (view === 'schedules') renderSchedules();
  else if (view === 'dashboard') renderDashboard();
}
if (window.StandStore) {
  StandStore.onChange(schedRepaint);
  StandStore.ready.then(schedRepaint).catch(() => {});
}
if (window.ReportsStore) ReportsStore.onChange(schedRepaint);

/* ---------------- დაფა ---------------- */
/** 2026-12-24 → { day: 24, dow: 'ხუთ, დეკ', long } */
const schedDay = (iso) => ({ day: Number(iso.slice(8)), dow: `${WEEKDAYS_SHORT()[(new Date(`${iso}T12:00:00`).getDay() + 6) % 7]}, ${Ubnebi.stand.monthName(Number(iso.slice(5, 7))).slice(0, 3)}`, long: Ubnebi.meetings.longDate(iso) });
/** ერთი სტრიქონი თითო ცხრილზე: უახლოესი შეხვედრა, დალაგება ან ცვლა, თარიღის რიგით; ბოლოს ჯგუფების სია.
    დამთავრებული ცხრილი დაფაზე აღარ ჩანს. */
function schedDashboard() {
  const today = Ubnebi.dates.localDate();
  const out = [];
  for (const kind of Object.keys(SCHED).filter((k) => k !== 'groups' && k !== 'finance')) {
    const x = Ubnebi.schedules.current(schedItems(kind), today);
    if (!x || x.end < today) continue;
    let next = '';
    let meta = '';
    if (kind === 'cleaning') {
      const d = x.dates.find((y) => y.date >= today);
      next = d.date;
      meta = `${(x.order.find((g) => g.id === d.groupId) || {}).name || ''}${d.deep ? ` · ${_t('საფუძვლიანი')}` : ''}`;
    } else if (kind === 'stand') {
      const s = [...x.slots].sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from)).find((y) => y.date >= today);
      if (!s) continue;
      const name = new Map(x.members.map((m) => [m.id, m.name]));
      next = s.date;
      meta = [`${s.from}–${s.to}`, s.memberIds.map((id) => name.get(id)).filter(Boolean).join(', ')].filter(Boolean).join(' · ');
    } else {
      const M = Ubnebi[kind];
      const i = x.weeks.findIndex((w, n) => M.dateOf(x, n) >= today);
      next = M.dateOf(x, i);
      meta = x.weeks[i].chairman ? `${_t('თავმჯდომარე')}: ${x.weeks[i].chairman}` : '';
    }
    out.push({ id: `${kind}|${x.key}`, title: SCHED[kind].title(), next, meta });
  }
  out.sort((a, b) => a.next.localeCompare(b.next));
  // ფინანსები: ბოლო დამტკიცებული თვე, მომდევნო თვის ბოლომდე (მერე ახალი განცხადებაა)
  const fin = schedItems('finance').pop();
  if (fin && today < Ubnebi.finance.shift(fin.start, 2)) out.push({ id: `finance|${fin.key}`, title: _t('ფინანსები'), next: '', meta: `${Ubnebi.finance.label(fin.start)} · ${_t('დარჩა')} ${Ubnebi.finance.money(fin.balance)}` });
  const n = schedGroups().length;
  if (n) out.push({ id: 'groups|all', title: _t('სამქადაგებლო ჯგუფები'), next: '', meta: _t('{n} ჯგუფის სია', { n }) });
  return out.map((r) => ({ ...r, ...(r.next ? schedDay(r.next) : {}) }));
}

/* ---------------- დამტკიცება ---------------- */
const schedMe = () => (isDemo() ? '' : focusEmail());
/** გვერდზე ახლა გახსნილი განრიგის ასლი; null — ცარიელია, დასამტკიცებელი არაფერია. */
function schedDraft(kind) {
  if (kind === 'cleaning') {
    if (Ubnebi.cleaning.missing(cleanCfg(), cleanGroups())) return null;
    return Ubnebi.schedules.ofCleaning(cleanPlan(), cleanCfg(), cleanLabel);
  }
  if (kind === 'finance') return Ubnebi.schedules.ofFinance(finMonth());
  const p = kind === 'midweek' ? mwPeriod() : mtPeriod();
  return p && p.weeks.some((w) => Ubnebi[kind].filled(w)) ? Ubnebi.schedules.ofPeriod(Ubnebi[kind], p) : null;
}
/** დამტკიცების მდგომარეობა განრიგის გვერდისთვის (სტენდს თავისი აქვს — app/stand.js); null — ვერ ცვლის ან დასამტკიცებელი არაფერია.
    → { state: 'none' | 'changed' | 'ok', by (როდის და ვინ), id (გასაუქმებლად), seeId („ცხრილებში“ სანახავად) } */
function schedStep(kind) {
  const draft = SCHED[kind].canEdit() ? schedDraft(kind) : null;
  if (!draft) return null;
  const S = Ubnebi.schedules;
  const { state: now, item: x } = S.status(S.itemsOf(state.settings[S.KEY[kind]]), draft);
  const id = x ? `${kind}|${x.start}` : '';
  return { state: now, by: x ? schedWho(x) : '', id, seeId: standMode() ? '' : id };
}

async function schedApprove(kind) {
  if (!SCHED[kind] || !SCHED[kind].canEdit()) return;
  const done = _t('ცხრილი დამტკიცდა და „ცხრილებში“ ჩანს');
  if (kind === 'stand') {
    const range = standRange();
    const r = await standDo((doc) => Ubnebi.stand.approve(doc, range, schedMe()));
    if (r.ok) {
      toast(done);
      pushNotify('stand', 'stand');
    }
    return;
  }
  const save = async () => {
    const draft = schedDraft(kind);
    if (!draft) return null;
    const key = Ubnebi.schedules.KEY[kind];
    const ok = await act(() => api('PUT', '/api/settings', { [key]: Ubnebi.schedules.put(state.settings[key], { ...draft, at: new Date().toISOString(), by: schedMe() }) }), done);
    if (ok) pushNotify(kind, 'main');
    return ok;
  };
  // ღილაკზე დაჭერამდე აკრეფილი ველი ჯერ უნდა შეინახოს, თორემ ასლში არ მოხვდება
  if (kind === 'midweek') return mwQueued(save);
  if (kind === 'meetings') return mtQueued(save);
  if (kind === 'finance') return save();
  return cleanQueued(save);
}

async function schedWithdraw(id) {
  const [kind, key] = String(id).split('|');
  if (!SCHED[kind] || !SCHED[kind].canEdit()) return;
  if (!(await confirmDialog(_t('ეს ცხრილი „ცხრილებიდან“ და დაფიდან გაქრება. თავად განრიგი არ წაიშლება. გავაუქმო დამტკიცება?'), { okLabel: _t('დამტკიცების გაუქმება'), danger: true }))) return;
  const done = _t('დამტკიცება გაუქმდა');
  pushDrop(kind);
  if (kind === 'stand') {
    const r = await standDo((doc) => Ubnebi.stand.unapprove(doc, key));
    if (r.ok) toast(done);
    return;
  }
  const k = Ubnebi.schedules.KEY[kind];
  await act(() => api('PUT', '/api/settings', { [k]: Ubnebi.schedules.remove(state.settings[k], key) }), done);
}

/* ---------------- ჩამოტვირთვა და გაზიარება ---------------- */
const schedFileName = (cur) => `${SCHED[cur.kind].title()} ${cur.item.start}`;
let schedBusy = false;
async function schedImage(share) {
  const cur = schedCurrent();
  if (!cur || schedBusy) return;
  // სტენდზე ჯერ ირჩევენ, რომელი დღეები გაიგზავნოს ერთად
  if (cur.kind === 'stand') {
    const doc = schedStandDoc(cur.item);
    const range = { from: cur.item.from, to: cur.item.to };
    if (Ubnebi.stand.parts(doc, range).length > 1) return standPrintForm({ doc, range, share: true });
  }
  if (share) {
    const title = [SCHED[cur.kind].title(), schedLabel(cur.kind, cur.item)].filter(Boolean).join(' · ');
    return shareTable({ title, html: schedView.html, fit: schedView.fit || undefined, file: schedFileName(cur), sheets: () => [schedSheet(cur.kind, cur.item)] });
  }
  schedBusy = true;
  try {
    saveFile((await paperImage(schedView.html, schedView.fit)).blob, `${schedFileName(cur)}.png`, 'image/png');
  } catch (e) {
    toast(e.message, 'error');
  }
  schedBusy = false;
}

const scheduleActions = {
  'appr-put': (kind) => schedApprove(kind),
  'appr-del': (id) => schedWithdraw(id),
  'sched-open': (id) => {
    const [kind, key] = String(id).split('|');
    Object.assign(schedView, { kind, key: key || '' });
    if (view === 'schedules') renderSchedules();
    else switchView('schedules');
  },
  'sched-tab': (kind) => {
    Object.assign(schedView, { kind, key: '' });
    renderSchedules();
  },
  'sched-list': () => {
    const cur = schedCurrent();
    if (!cur) return;
    // სიის დახურვა ისტორიაში უკან დაბრუნებაა (back.js) და ბრაუზერი ძველ გადახვეულ ადგილს აღადგენდა
    history.scrollRestoration = 'manual';
    window.addEventListener('popstate', () => setTimeout(() => (history.scrollRestoration = 'auto'), 300), { once: true });
    openModal({ title: _t('აირჩიე ცხრილი'), body: Views.schedules.list(schedTabs(cur)) });
  },
  'sched-choose': (kind) => {
    closeModal();
    if (kind !== schedView.kind) {
      scheduleActions['sched-tab'](kind);
      window.scrollTo(0, 0); // ახალი ცხრილი თავიდან იკითხება
    }
    const btn = $('#view-schedules .sched-pick__btn');
    if (btn) btn.focus({ preventScroll: true });
  },
  'sched-print': () => schedCurrent() && printHtml(schedView.html, schedView.fit),
  'sched-xlsx': () => {
    const cur = schedCurrent();
    if (cur) saveXlsx([schedSheet(cur.kind, cur.item)], schedFileName(cur));
  },
  'sched-image': () => schedImage(false),
  'sched-share': () => schedImage(true),
  'sched-pick': async () => {
    try {
      const id = StandStore.info.fileId;
      if (id && (await Drive.stand.pick(id))) await standAfterMainSync();
      else toast(_t('ფაილი არ მონიშნულა'), 'info');
    } catch (e) {
      toast(e.message, 'error');
    }
    if (view === 'schedules') renderSchedules();
  },
};
