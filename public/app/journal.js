/* =========================================================
   ჟურნალი — ორი ჩანართი:
   1. უბნების მოძრაობა: გაცემა/დაბრუნება ქაღალდის ჩანაწერში გადასატანად (ქრონოლოგიურად ან
      უბნების მიხედვით, ან S-13 ფურცლებად — ქაღალდთან შესადარებლად), „ქაღალდზე გადატანილია“ ნიშნით — შემდეგ ჯერზე მხოლოდ ახალი ჩანს.
   2. ყველა ქმედება: ვინ, როდის, რა შეცვალა (domain.js-ის ჟურნალი, /api/log).
   ლოგიკა: მონაცემები, ფილტრები, Excel, ღილაკები; HTML — views/journal.js (Views.journal). app/*.js-ის გლობალურებს იყენებს.
   ========================================================= */
'use strict';

let journalTab = 'moves'; // moves | log
let movesPeriod = null; // since | sy | prevsy | all — პირველად: ნიშნის არსებობის მიხედვით
let movesLayout = null; // time | terr | s13 — პირველად: თუ ჩასაწერია რამე, S-13 (იქ ჩანს, რა სად ჩაიწეროს)
let sheetAt = 0; // S-13: რომელი ფურცელია გახსნილი
let sheetTodo = true; // S-13: მარტო ჩასაწერი უბნები გვერდიგვერდ (თორემ სრული ფურცლები)
const SHEET_ROWS_KEY = 'ubnebi.s13Rows';
let sheetRows = 25; // რამდენი ჩანაწერი ეტევა სვეტში
try {
  sheetRows = Math.min(40, Math.max(5, Number(localStorage.getItem(SHEET_ROWS_KEY)) || 25));
} catch (e) {
  /* რაც არის */
}
let journalLog = null; // /api/log-ის პასუხი (ქეში ჩანართზე)
let logFilter = { q: '', by: '', col: '', from: '', to: '' };
// ტელეფონზე ჩანაწერი რამდენიმე სტრიქონია, ამიტომ ერთბაშად ნაკლები ჩანს
const logPage = () => (matchMedia('(max-width: 640px)').matches ? 50 : 200);
let logShown = logPage();

const ACTION_LABEL = {
  create: _t('დამატება'),
  update: _t('შეცვლა'),
  delete: _t('წაშლა'),
  assign: _t('გაცემა'),
  return: _t('დაბრუნება'),
  remind: _t('შეხსენება'),
  import: _t('იმპორტი'),
  paper: _t('ქაღალდზე გადატანა'),
};
const COLLECTION_LABEL = {
  territories: _t('უბნები'),
  members: _t('წევრები'),
  assignments: _t('გაცემა/დაბრუნება'),
  cards: _t('ბარათები'),
  notes: _t('შენიშვნები რუკაზე'),
  congregation: _t('კრების ტერიტორია'),
  settings: _t('პარამეტრები'),
};
const FIELD_LABEL = {
  strictRoles: _t('მკაცრი რეჟიმი'),
  name: _t('სახელი'),
  phone: _t('ტელეფონი'),
  email: _t('ელფოსტა'),
  notes: _t('შენიშვნა'),
  active: _t('სტენდი'),
  gender: _t('ძმა / და'),
  pioneer: _t('პიონერი'),
  groupId: _t('სამქადაგებლო ჯგუფი'),
  number: _t('ნომერი'),
  description: _t('აღწერა'),
  image: _t('სურათი'),
  geometry: _t('საზღვარი'),
  cardLostAt: _t('ბარათი დაკარგულია'),
  cardPrintAt: _t('დასაბეჭდია'),
  issue: _t('ხარვეზი'),
  assignedAt: _t('გაცემა'),
  dueAt: _t('ვადა'),
  returnedAt: _t('დაბრუნება'),
  remindedAt: _t('შეხსენება'),
  member: _t('წევრი'),
  text: _t('ტექსტი'),
  type: _t('ტიპი'),
  territoryId: _t('უბანი'),
  resolvedAt: _t('მოგვარებულია'),
  overlays: _t('ნახაზები'),
  frame: _t('ჩარჩო'),
  locality: _t('დასახლება'),
  base: _t('ფონი'),
  baseOpacity: _t('ფონის სიმკვეთრე'),
  xray: _t('რენტგენი'),
  qr: 'QR',
  mapLink: _t('რუკის ბმული'),
  compass: _t('კომპასი'),
  building: _t('შენობა'),
  congregationName: _t('კრების სახელი'),
  defaultMonths: _t('ვადა (თვე)'),
  warnDays: _t('გაფრთხილება (დღე)'),
  signInDays: _t('შესვლის გარეშე (დღე)'),
  reminderOverdue: _t('შეხსენების ტექსტი (ვადაგადაცილებული)'),
  reminderSoon: _t('შეხსენების ტექსტი (ახლოვდება)'),
  cardCenter: _t('ბარათის ცენტრი'),
  cardLocality: _t('ბარათის დასახლება'),
  paperMarkAt: _t('ქაღალდზე გადატანა'),
  roles: _t('როლები'),
  roleOf: _t('როლების მინიჭება'),
};

const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const isStamp = (v) => /^\d{4}-\d{2}-\d{2}T/.test(v || '');
/** თარიღი და დრო ფაილისა და ბეჭდვისთვის: „დღეს“ იქ ხვალვე აღარაფერს ნიშნავს */
const fmtStamp = (iso) => `${fmtDate(Ubnebi.dates.localDate(new Date(iso)))} ${fmtWhen(iso).slice(-5)}`;
const fmtVal = (v, field) => (field === 'groupId' ? groupLabel(v, _t('(წაშლილი ჯგუფი)')) : isDay(v) ? fmtDate(v) : isStamp(v) ? fmtWhen(v, true) : v);

/** სამსახურებრივი წელი: 1 სექტემბერი — 31 აგვისტო. offset 0 — მიმდინარე, -1 — წინა. */
function serviceYear(offset) {
  const now = new Date();
  const startYear = (now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1) + offset;
  return { from: `${startYear}-09-01`, to: `${startYear + 1}-08-31`, label: `${startYear}/${String(startYear + 1).slice(2)}` };
}

/* ---------------- უბნების მოძრაობა ---------------- */
const moveEvents = () => Ubnebi.domain.paperMoves(state.assignments);

/** ეს მოძრაობა ქაღალდიდანაა შემოტანილი — იქ უკვე წერია და გადატანა არ სჭირდება.
    დაბრუნება, რომელიც შემოტანის შემდეგ პროგრამაში ჩაიწერა, ამაში არ შედის. */
const fromPaper = (e) => e.a.source === 'paper' && (e.kind === 'out' || Math.abs(Date.parse(e.rec) - Date.parse(e.a.createdAt)) < 5000);
let paperRule = { settings: null, pending: null };
/** ბოლო მონიშვნის შემდეგ ჩაწერილი (ან დაგვიანებით სინქრონიზებული) და ქაღალდზე გადასატანი */
function toPaper(e) {
  if (paperRule.settings !== state.settings) paperRule = { settings: state.settings, pending: Ubnebi.domain.paperPending(state.settings) };
  return paperRule.pending(e) && !fromPaper(e);
}

function movesRange() {
  const mark = state.settings.paperMarkAt;
  if (movesPeriod === 'since') return { todo: true, label: mark ? _t('ბოლო გადატანის ({date}) შემდეგ', { date: fmtStamp(mark) }) : _t('მხოლოდ ჩასაწერი') };
  if (movesPeriod === 'sy') {
    const y = serviceYear(0);
    return { from: y.from, to: y.to, label: _t('სამსახურებრივი წელი {y}', { y: y.label }) };
  }
  if (movesPeriod === 'prevsy') {
    const y = serviceYear(-1);
    return { from: y.from, to: y.to, label: _t('სამსახურებრივი წელი {y}', { y: y.label }) };
  }
  return { label: _t('მთელი ისტორია') };
}

const inRange = (ev, r) => (r.todo ? toPaper(ev) : (!r.from || ev.date >= r.from) && (!r.to || ev.date <= r.to));
const terrNo = (a) => {
  const t = state.territories.find((x) => x.id === a.territoryId);
  return t ? t.number : a.territoryNumber;
};
const terrName = (a) => {
  const t = state.territories.find((x) => x.id === a.territoryId);
  return t ? t.name || '' : '';
};
const numSort = (x, y) => String(x).localeCompare(String(y), I18N.LOCALE, { numeric: true });

/* ---------------- S-13 ფურცელი ----------------
   იგივე ისტორია ქაღალდის განლაგებით: ერთ გვერდზე ერთი ფურცელი, 5 უბანი სვეტებად — ქაღალდთან შესადარებლად. */
/** „05.10.26“ — როგორც ქაღალდზე იწერება */
const sheetDate = (iso) => (isDay(iso) ? `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}` : '');

/** ქაღალდზე ჩასაწერი: '<გაცემის id>:out|in' */
const todoIds = () => new Set(moveEvents().filter(toPaper).map((e) => `${e.a.id}:${e.kind}`));

/** ყველა ფურცელი; todo — რამდენი რამ არის მასზე ჩასაწერი */
function allSheets() {
  const fresh = todoIds();
  return Ubnebi.domain.paperSheets(state.territories, state.assignments, sheetRows).map((p) => ({
    ...p,
    cols: p.cols.map((c) => ({
      ...c,
      list: c.list.map((a) => ({
        id: a.id,
        name: a.memberName,
        out: sheetDate(a.assignedAt),
        in: sheetDate(a.returnedAt),
        newOut: fresh.has(`${a.id}:out`),
        newIn: fresh.has(`${a.id}:in`),
      })),
    })),
    todo: p.cols.reduce((n, c) => n + c.list.reduce((k, a) => k + fresh.has(`${a.id}:out`) + fresh.has(`${a.id}:in`), 0), 0),
  }));
}

/** მარტო ჩასაწერი: უბნები, სადაც რამე ჩასაწერია, გვერდიგვერდ (ხუთ-ხუთი), თითოში მხოლოდ ის ჩანაწერი, რომელიც ხელით უნდა ჩაიწეროს */
function todoSheets(all = allSheets()) {
  const byNo = new Map();
  for (const c of all.flatMap((p) => p.cols)) {
    const list = c.list.filter((a) => a.newOut || a.newIn);
    if (!list.length) continue;
    if (byNo.has(c.number)) byNo.get(c.number).list.push(...list); // გრძელი სვეტი რამდენიმე ფურცელზეა
    else byNo.set(c.number, { ...c, list });
  }
  const cols = [...byNo.values()];
  return Array.from({ length: Math.ceil(cols.length / 5) }, (_, i) => ({ cols: cols.slice(i * 5, i * 5 + 5) }));
}

/** რაც ახლა ეკრანზეა და Excel-ში გადის: მარტო ჩასაწერი ან სრული ფურცლები (თუ ჩასაწერი არ არის — ყოველთვის სრული) */
function sheetPages() {
  const all = allSheets();
  const todo = sheetTodo ? todoSheets(all) : [];
  return todo.length ? todo : all;
}

const sheetMeta = () => ({ congName: state.settings.congregationName, rows: sheetRows });

/** A4: ერთი ფურცელი — ერთი გვერდი, ყველა სტრიქონით (ცარიელებიც), როგორც ქაღალდზე */
function printSheets(pages) {
  printHtml(pages.map((p) => Views.journal.sheetPaper(p, sheetMeta())).join(''), { landscape: false, pt: 9, stretch: 1 });
}

/** მარტო ჩასაწერი: ცხრილები ერთმანეთის ქვეშ, რამდენიც გვერდზე დაეტევა */
function printTodo(blocks) {
  printHtml(Views.journal.todoPaper(blocks, sheetMeta()), { landscape: false, pt: 9, stretch: 1 });
}

function sheetGo(at) {
  sheetAt = at;
  const box = $('#journalBody');
  if (box) renderMoves(box);
}

function renderSheets(box, base) {
  const all = allSheets();
  const blocks = todoSheets(all);
  const only = sheetTodo && blocks.length > 0;
  const pages = all;
  sheetAt = Math.min(Math.max(0, sheetAt), Math.max(0, pages.length - 1));
  box.innerHTML = Views.journal.moves({ ...base, sheet: pages[sheetAt], sheetAt, sheetRows, canEdit: can('history'), todoOnly: only, blocks, pages: pages.map(({ from, to, part, parts, todo: n }) => ({ from, to, part, parts, todo: n })) });
  if (!pages.length) return;
  const show = (v) => () => {
    sheetTodo = v;
    renderMoves(box);
  };
  $('#sheetTodo', box).addEventListener('click', show(true));
  $('#sheetAll', box).addEventListener('click', show(false));
  if (only) return;
  $('#sheetPick', box).addEventListener('change', (e) => sheetGo(Number(e.target.value)));
  $('#sheetPrev', box).addEventListener('click', () => {
    sheetGo(sheetAt - 1);
    if ($('#sheetPrev')) $('#sheetPrev').focus();
  });
  $('#sheetNext', box).addEventListener('click', () => {
    sheetGo(sheetAt + 1);
    if ($('#sheetNext')) $('#sheetNext').focus();
  });
  $('#sheetPrintAll', box).addEventListener('click', () => printSheets(allSheets()));
  $('#sheetRows', box).addEventListener('change', (e) => {
    const first = pages[sheetAt].from;
    sheetRows = Number(e.target.value);
    try {
      localStorage.setItem(SHEET_ROWS_KEY, String(sheetRows));
    } catch (err) {
      /* ამ გახსნაზე მაინც მუშაობს */
    }
    sheetGo(allSheets().findIndex((p) => p.from === first)); // იგივე უბნები რჩება ეკრანზე
  });
}

// ← → ფურცლავს, თუ არც ფანჯარაა გახსნილი და არც ველშია კურსორი
document.addEventListener('keydown', (e) => {
  if (view !== 'journal' || journalTab !== 'moves' || movesLayout !== 's13' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (!/^Arrow(Left|Right)$/.test(e.key) || $('#modal-root .modal') || (e.target.closest && e.target.closest('input, select, textarea'))) return;
  const btn = $(e.key === 'ArrowLeft' ? '#sheetPrev' : '#sheetNext');
  if (btn && !btn.disabled) btn.click();
});

function renderMoves(box) {
  const mark = state.settings.paperMarkAt;
  const newCount = moveEvents().filter(toPaper).length;
  if (!movesPeriod) movesPeriod = newCount ? 'since' : 'sy';
  if (!movesLayout) movesLayout = newCount ? 's13' : 'time';
  const r = movesRange();
  const events = moveEvents()
    .filter((e) => inRange(e, r))
    .sort((x, y) => (x.date + x.rec).localeCompare(y.date + y.rec));

  const ev = (e) => ({
    date: e.date,
    kind: e.kind,
    terrNo: terrNo(e.a),
    terrName: terrName(e.a),
    memberName: e.a.memberName,
    rec: e.rec,
    isNew: toPaper(e),
  });

  // ქაღალდის ჩანაწერის სახით: უბანი → ვინ, როდის გაიცა, როდის დაბრუნდა
  let groups = [];
  const todo = todoIds();
  if (movesLayout !== 'time') {
    const byTerr = new Map();
    for (const e of events) {
      if (!byTerr.has(e.a.territoryId)) byTerr.set(e.a.territoryId, new Map());
      byTerr.get(e.a.territoryId).set(e.a.id, e.a);
    }
    const ids = [...byTerr.keys()].sort((x, y) => numSort(terrNo([...byTerr.get(x).values()][0]), terrNo([...byTerr.get(y).values()][0])));
    groups = ids.map((tid) => {
      const list = [...byTerr.get(tid).values()].sort((x, y) => x.assignedAt.localeCompare(y.assignedAt));
      const first = list[0];
      const before = state.assignments
        .filter((a) => a.territoryId === tid && a.returnedAt && a.returnedAt < first.assignedAt)
        .map((a) => a.returnedAt)
        .sort()
        .pop();
      return { terrNo: terrNo(first), terrName: terrName(first), lastDone: before, rows: list.map((a) => ({ memberName: a.memberName, assignedAt: a.assignedAt, returnedAt: a.returnedAt, newOut: todo.has(`${a.id}:out`), newIn: todo.has(`${a.id}:in`) })) };
    });
  }

  const base = {
    period: movesPeriod,
    layout: movesLayout,
    mark,
    newCount,
    imported: state.assignments.some((a) => a.source === 'paper'),
    viewer: isViewer() || !can('assign'),
    syLabel: serviceYear(0).label,
    prevSyLabel: serviceYear(-1).label,
    congName: state.settings.congregationName,
    rangeLabel: r.label,
    events: events.map(ev),
    groups,
  };
  if (movesLayout === 's13') renderSheets(box, base);
  else {
    box.innerHTML = Views.journal.moves(base);
    $('#movesPeriod', box).addEventListener('change', (e) => {
      movesPeriod = e.target.value;
      renderMoves(box);
    });
  }
  $('#movesS13', box).addEventListener('click', () => {
    movesLayout = 's13';
    renderMoves(box);
  });
  $('#movesTime', box).addEventListener('click', () => {
    movesLayout = 'time';
    renderMoves(box);
  });
  $('#movesTerr', box).addEventListener('click', () => {
    movesLayout = 'terr';
    renderMoves(box);
  });
  const btn = $('#paperMark', box);
  if (btn)
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog(_t('{n} ჩანაწერი ქაღალდზე გადატანილად მოინიშნება და წითლად აღარ გამოჩნდება.', { n: newCount }), {
        okLabel: _t('მონიშვნა'),
      });
      if (!ok) return;
      movesPeriod = 'since';
      await act(() => api('PUT', '/api/settings', { paperMarkAt: new Date().toISOString() }), _t('მოინიშნა: ქაღალდზე გადატანილია'));
    });
}

/* ---------------- ყველა ქმედება ---------------- */
function changesText(changes) {
  return (changes || [])
    .map((c) => {
      const f = FIELD_LABEL[c.field] || c.field;
      if (c.from === null || c.to === null) {
        if (c.from === '' && c.to === null) return `${f}: ${_t('დაემატა')}`;
        if (c.from === null && c.to === '') return `${f}: ${_t('მოიხსნა')}`;
        return `${f}: ${_t('შეიცვალა')}`;
      }
      if (c.from === '') return `${f}: ${fmtVal(c.to, c.field)}`;
      if (c.to === '') return `${f}: ${fmtVal(c.from, c.field)} → ${_t('(ცარიელი)')}`;
      return `${f}: ${fmtVal(c.from, c.field)} → ${fmtVal(c.to, c.field)}`;
    })
    .join('; ');
}

function filteredLog() {
  const f = logFilter;
  const q = f.q.trim().toLowerCase();
  return (journalLog || []).filter((e) => {
    if (f.by && (e.by || '') !== (f.by === UNKNOWN_BY ? '' : f.by)) return false;
    if (f.col && (e.collection || '') !== f.col) return false;
    const day = e.at ? Ubnebi.dates.localDate(new Date(e.at)) : ''; // ადგილობრივი თარიღი (ცხრილიც ასე აჩვენებს), არა UTC
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (q && !`${e.label} ${changesText(e.changes)} ${e.by || ''} ${ACTION_LABEL[e.action] || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

async function renderLog(box) {
  if (!journalLog) {
    box.innerHTML = Views.journal.loading();
    try {
      journalLog = (await api('GET', '/api/log')).entries || [];
    } catch (e) {
      box.innerHTML = Views.journal.loadError(e.message);
      return;
    }
    if (!box.isConnected) return;
  }
  const people = [...new Set(journalLog.map((e) => e.by || ''))].sort();
  const cols = [...new Set(journalLog.map((e) => e.collection).filter(Boolean))];
  box.innerHTML = Views.journal.logFilters({ filter: logFilter, people, cols: cols.map((c) => ({ value: c, label: COLLECTION_LABEL[c] || c })) });
  const rows = $('#logRows', box);
  const draw = () => {
    const list = filteredLog();
    rows.innerHTML = Views.journal.logRows({
      count: list.length,
      total: journalLog.length,
      rest: list.length - logShown,
      rows: list.slice(0, logShown).map((e) => ({
        at: e.at,
        by: e.by,
        action: e.action,
        actionLabel: ACTION_LABEL[e.action] || '',
        label: e.label,
        details: changesText(e.changes),
      })),
    });
    const more = $('#logMore', rows);
    if (more)
      more.addEventListener('click', () => {
        logShown += logPage() === 50 ? 100 : 500;
        draw();
      });
  };
  const bind = (sel, key, ev = 'change') =>
    $(sel, box).addEventListener(ev, (e) => {
      logFilter[key] = e.target.value;
      logShown = logPage();
      draw();
    });
  bind('#logQ', 'q', 'input');
  bind('#logBy', 'by');
  bind('#logCol', 'col');
  bind('#logFrom', 'from');
  bind('#logTo', 'to');
  draw();
}

/* ---------------- Excel ----------------
   CSV აღარ: ქართული Windows-ის Excel მძიმეს გამყოფად არ თვლის და ყველაფერს ერთ სვეტში ხსნიდა. */
function journalXlsx() {
  let rows;
  let name;
  if (journalTab === 'moves' && movesLayout === 's13') return sheetsXlsx();
  if (journalTab === 'moves') {
    const r = movesRange();
    rows = [[_t('თარიღი'), _t('მოქმედება'), _t('უბანი'), _t('დასახელება'), _t('წევრი'), _t('ქაღალდზე')]].concat(
      moveEvents()
        .filter((e) => inRange(e, r))
        .sort((x, y) => (x.date + x.rec).localeCompare(y.date + y.rec))
        .map((e) => [fmtDate(e.date), e.kind === 'out' ? _t('გაიცა') : _t('დაბრუნდა'), terrNo(e.a), terrName(e.a), e.a.memberName, toPaper(e) ? _t('ჩასაწერია') : _t('წერია')])
    );
    name = 'ubnebis-modzraoba';
  } else {
    rows = [[_t('როდის'), _t('ვინ'), _t('ქმედება'), _t('რა'), _t('დეტალები')]].concat(
      filteredLog().map((e) => [e.at ? fmtStamp(e.at) : '', e.by || '', ACTION_LABEL[e.action] || e.action, e.label, changesText(e.changes)])
    );
    name = 'jurnali';
  }
  const cells = rows.map((r, i) => r.map((v) => ({ v: v === undefined || v === null ? '' : String(v), s: i ? 'plain' : 'head' })));
  const cols = journalTab === 'moves' ? [12, 14, 10, 28, 28, 14] : [18, 28, 16, 40, 70];
  saveXlsx([{ name: _t('ჟურნალი'), cols, rows: cells }], `${name}-${Ubnebi.dates.localDate()}`);
}

/** S-13 Excel-ში: ფურცლები ერთმანეთის ქვეშ, უბანი — ორი სვეტი (სახელი; ქვემოთ გაცემა და დაბრუნება) */
function sheetsXlsx() {
  const rows = [];
  const line = (vals, s) => rows.push(vals.map((v) => (v && v.red ? { v: v.red, s: 'f' } : { v: v || '', s })));
  const red = (v, on) => (on && v ? { red: v } : v); // ქაღალდზე ჩასაწერი
  for (const p of sheetPages()) {
    line(p.cols.flatMap((c) => [c.number ? _t('უბანი №{n}', { n: c.number }) : '', '']), 'head');
    const n = Math.max(1, ...p.cols.map((c) => c.list.length));
    for (let i = 0; i < n; i++) {
      line(p.cols.flatMap((c) => [c.list[i] && red(c.list[i].name, c.list[i].newOut), '']), 'plain');
      line(p.cols.flatMap((c) => (c.list[i] ? [red(c.list[i].out, c.list[i].newOut), red(c.list[i].in, c.list[i].newIn)] : ['', ''])), 'plain');
    }
    line(Array(10).fill(''), 'plain');
  }
  saveXlsx([{ name: 'S-13', cols: Array(10).fill(13), rows }], `s-13-${Ubnebi.dates.localDate()}`);
}

/* ---------------- ხედი ---------------- */
function renderJournal() {
  const root = $('#view-journal');
  root.innerHTML = Views.journal.page(journalTab);
  $$('#journalTabs .subtab', root).forEach((b) =>
    b.addEventListener('click', () => {
      journalTab = b.dataset.tab;
      renderJournal();
    })
  );
  $('#journalPrint', root).addEventListener('click', () => {
    const s13 = journalTab === 'moves' && movesLayout === 's13';
    const todo = s13 && sheetTodo ? todoSheets() : [];
    const pages = s13 ? allSheets() : [];
    if (todo.length) printTodo(todo); // რაც ეკრანზეა
    else if (pages.length) printSheets([pages[sheetAt]]);
    else window.print();
  });
  $('#journalXlsx', root).addEventListener('click', journalXlsx);
  const body = $('#journalBody', root);
  if (journalTab === 'moves') renderMoves(body);
  else {
    journalLog = null; // ყოველ გახსნაზე ახალი (სინქრონიზაციამ შეიძლება დაამატა)
    renderLog(body);
  }
}
