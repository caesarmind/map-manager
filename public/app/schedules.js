'use strict';
/* უბნების მენეჯერი — „ცხრილები“: დამტკიცებული განრიგები ყველასთვის, ვინც კრებაშია მოწვეული (ნახვა, ბეჭდვა, სურათი, Excel, გაზიარება),
   და დამტკიცება პასუხისმგებლის გვერდებზე. ასლები: settings.approved* (src/schedules.js) და stand.json → approved (src/stand.js). */

const SCHED = {
  midweek: { title: () => _t('შუა კვირის შეხვედრა'), icon: 'calendar', canEdit: () => mwCanEdit() },
  meetings: { title: () => _t('საგუშაგო განრიგი'), icon: 'calendar', canEdit: () => mtCanEdit() },
  cleaning: { title: () => _t('დარბაზის დალაგება'), icon: 'sparkles', canEdit: () => cleanCanEdit() },
  stand: { title: () => _t('სტენდი'), icon: 'stand', canEdit: () => standCanEdit() },
};
const schedView = { kind: '', key: '', html: '', fit: null };
const schedStandOn = () => !SERVER_MODE && !!window.StandStore;

/** დამტკიცებული ასლები ერთი ფორმით: [{ key, start, end, at, by, … }] თარიღის რიგით. */
function schedItems(kind) {
  if (kind === 'stand') return schedStandOn() ? Ubnebi.stand.approvedList(StandStore.doc).map((x) => ({ ...x, key: x.id, start: x.from, end: x.to })) : [];
  return Ubnebi.schedules.itemsOf(state.settings[Ubnebi.schedules.KEY[kind]]).map((x) => ({ ...x, key: x.start }));
}
function schedLabel(kind, x) {
  if (kind === 'stand') return Ubnebi.stand.rangeTitle({ from: x.from, to: x.to });
  if (kind === 'cleaning') return `${fmtDate(x.start)} – ${fmtDate(x.end)}`;
  return Ubnebi[kind].rangeLabel(x, true);
}
/** ასლი იმ ფორმით, რომელსაც stand.js-ის ფუნქციები კითხულობს. */
const schedStandDoc = (x) => ({ ...x, congregationName: StandStore.doc.congregationName || state.settings.congregationName || '' });

function schedPaper(kind, x) {
  if (kind === 'midweek') return Views.midweek.paper(mwPaperModel(x));
  if (kind === 'meetings') return Views.meetings.paper(mtPaperModel(x));
  if (kind === 'cleaning') return Views.cleaning.paper(cleanPaperModel(x, x));
  const S = Ubnebi.stand;
  const doc = schedStandDoc(x);
  const range = { from: x.from, to: x.to };
  return Views.stand.paper({
    title: _t('სტენდის განრიგი'),
    sub: `${S.rangeTitle(range)}${doc.congregationName ? ` · ${doc.congregationName}` : ''}`,
    cols: standCols(doc, S.columns(doc, range), null),
  });
}
function schedSheet(kind, x) {
  const congregationName = state.settings.congregationName;
  if (kind === 'cleaning') return Ubnebi.cleaning.sheet(x, { title: x.title, notes: x.notes, congregationName, label: (g) => g.name });
  if (kind === 'stand') return Ubnebi.stand.monthSheet(schedStandDoc(x), { from: x.from, to: x.to });
  return Ubnebi[kind].sheet(x, { congregationName });
}

/** გახსნილი ცხრილი: { kind, items, item } ან null, თუ დამტკიცებული არაფერია. */
function schedCurrent() {
  // სტენდის პასუხისმგებლის მოწყობილობაზე კრების დანარჩენი მონაცემები არ არის
  const kinds = (standMode() ? ['stand'] : Object.keys(SCHED)).filter((k) => schedItems(k).length);
  if (!kinds.length) return null;
  if (!kinds.includes(schedView.kind)) Object.assign(schedView, { kind: kinds[0], key: '' });
  const items = schedItems(schedView.kind);
  const item = items.find((x) => x.key === schedView.key) || Ubnebi.schedules.current(items, Ubnebi.dates.localDate());
  schedView.key = item.key;
  return { kind: schedView.kind, kinds, items, item };
}
const schedWho = (x) => [fmtWhen(x.at, true), x.by && personName(x.by)].filter((s) => s && s !== '—').join(' · ');

function renderSchedules() {
  const el = $('#view-schedules');
  if (!el) return;
  const cur = schedCurrent();
  const page = Views.schedules.page({
    sub: (standMode() && StandStore.doc.congregationName) || state.settings.congregationName || '',
    tabs: cur ? cur.kinds.map((k) => ({ kind: k, title: SCHED[k].title(), on: k === cur.kind })) : [],
    periods: cur ? [...cur.items].reverse().map((x) => ({ key: x.key, label: schedLabel(cur.kind, x), selected: x.key === cur.item.key })) : [],
    approved: cur ? `${_t('დამტკიცებულია')}: ${schedWho(cur.item)}` : '',
    id: cur ? `${cur.kind}|${cur.item.key}` : null,
    share: canShareImage(),
    canWithdraw: !!cur && SCHED[cur.kind].canEdit(),
    pick: schedStandOn() && StandStore.state.needPick,
  });
  const html = cur ? schedPaper(cur.kind, cur.item) : '';
  // ფონური განახლებისას იგივე ცხრილი თავიდან არ იხატება — გადახვეული ადგილი არ იკარგება
  if (el._sig === page + html && el.childElementCount) return;
  el._sig = page + html;
  el.innerHTML = page;
  if (!cur) return;
  if (schedView.html !== html) Object.assign(schedView, { html, fit: fitPaper(html) });
  schedFit();
  const sel = $('#schedPeriod', el);
  if (sel)
    sel.addEventListener('change', () => {
      schedView.key = sel.value;
      renderSchedules();
    });
}
/** ფურცელი გვერდის სიგანეზე; ტელეფონზე ძალიან არ პატარავდება — გვერდზე გადაიწევა. */
function schedFit() {
  const box = $('#schedPaper');
  if (!box || !schedView.fit) return;
  paperPreview(box, schedView.html, null, schedView.fit);
  const sheet = box.firstElementChild;
  if (Number(sheet.style.zoom) < 0.7) sheet.style.zoom = 0.7;
}
window.addEventListener('resize', () => view === 'schedules' && schedFit());

/* სტენდის ფაილი თავისით ახლდება: ცხრილები და დაფა მხოლოდ მაშინ იხატება, როცა დამტკიცებული ასლი შეიცვალა */
let schedStandSig = '';
function schedRepaint() {
  if (!schedStandOn() || !state) return;
  const sig = JSON.stringify([StandStore.state.needPick, Ubnebi.stand.approvedList(StandStore.doc).map((x) => [x.id, x.updatedAt])]);
  if (sig === schedStandSig) return;
  schedStandSig = sig;
  if (view === 'schedules') renderSchedules();
  else if (view === 'dashboard') renderDashboard();
}
if (window.StandStore) {
  StandStore.onChange(schedRepaint);
  StandStore.ready.then(schedRepaint).catch(() => {});
}

/* ---------------- დაფა ---------------- */
/** ერთი სტრიქონი თითო ცხრილზე: უახლოესი შეხვედრა, დალაგება ან ცვლა. დამთავრებული ცხრილი დაფაზე აღარ ჩანს. */
function schedDashboard() {
  const today = Ubnebi.dates.localDate();
  const out = [];
  for (const kind of Object.keys(SCHED)) {
    const x = Ubnebi.schedules.current(schedItems(kind), today);
    if (!x || x.end < today) continue;
    const long = Ubnebi.meetings.longDate;
    let next = '';
    let meta = '';
    if (kind === 'cleaning') {
      const d = x.dates.find((y) => y.date >= today);
      next = long(d.date);
      meta = `${(x.order.find((g) => g.id === d.groupId) || {}).name || ''}${d.deep ? ` · ${_t('საფუძვლიანი')}` : ''}`;
    } else if (kind === 'stand') {
      const s = [...x.slots].sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from)).find((y) => y.date >= today);
      if (!s) continue;
      const name = new Map(x.members.map((m) => [m.id, m.name]));
      next = `${long(s.date)}, ${s.from}–${s.to}`;
      meta = s.memberIds.map((id) => name.get(id)).filter(Boolean).join(', ');
    } else {
      const M = Ubnebi[kind];
      const i = x.weeks.findIndex((w, n) => M.dateOf(x, n) >= today);
      next = long(M.dateOf(x, i));
      meta = x.weeks[i].chairman ? `${_t('თავმჯდომარე')}: ${x.weeks[i].chairman}` : '';
    }
    out.push({ id: `${kind}|${x.key}`, title: SCHED[kind].title(), icon: SCHED[kind].icon, next, meta });
  }
  return out;
}

/* ---------------- დამტკიცება ---------------- */
const schedMe = () => (isDemo() ? '' : focusEmail());
/** გვერდზე ახლა გახსნილი განრიგის ასლი; null — ცარიელია, დასამტკიცებელი არაფერია. */
function schedDraft(kind) {
  if (kind === 'cleaning') {
    if (Ubnebi.cleaning.missing(cleanCfg(), cleanGroups())) return null;
    return Ubnebi.schedules.ofCleaning(cleanPlan(), cleanCfg(), cleanLabel);
  }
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
    if (r.ok) toast(done);
    return;
  }
  const save = () => {
    const draft = schedDraft(kind);
    if (!draft) return null;
    const key = Ubnebi.schedules.KEY[kind];
    return act(() => api('PUT', '/api/settings', { [key]: Ubnebi.schedules.put(state.settings[key], { ...draft, at: new Date().toISOString(), by: schedMe() }) }), done);
  };
  // ღილაკზე დაჭერამდე აკრეფილი ველი ჯერ უნდა შეინახოს, თორემ ასლში არ მოხვდება
  if (kind === 'midweek') return mwQueued(save);
  if (kind === 'meetings') return mtQueued(save);
  return cleanQueued(save);
}

async function schedWithdraw(id) {
  const [kind, key] = String(id).split('|');
  if (!SCHED[kind] || !SCHED[kind].canEdit()) return;
  if (!(await confirmDialog(_t('ეს ცხრილი „ცხრილებიდან“ და დაფიდან გაქრება. თავად განრიგი არ წაიშლება. გავაუქმო დამტკიცება?'), { okLabel: _t('დამტკიცების გაუქმება'), danger: true }))) return;
  const done = _t('დამტკიცება გაუქმდა');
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
  schedBusy = true;
  try {
    const { blob } = await paperImage(schedView.html, schedView.fit);
    const name = `${schedFileName(cur)}.png`;
    if (share) await shareImage(blob, name, `${SCHED[cur.kind].title()} · ${schedLabel(cur.kind, cur.item)}`);
    else saveFile(blob, name, 'image/png');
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
