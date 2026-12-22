/**
 * უბნების მენეჯერი — შუა კვირის შეხვედრის განრიგი (წმინდა ფუნქციები).
 *
 * განრიგი ხელით ივსება და ინახება კრების პარამეტრებში (settings.midweek):
 *
 *   { periods: [ { start: 'YYYY-MM-DD',
 *                  weeks: [ { chairman, openPrayer, closePrayer, mic1, mic2,
 *                             talk, digging, reading,
 *                             ministry: [{ min, a, b }],
 *                             living:   [{ min, assignee }],
 *                             conductor, reader } ] } ] }
 *
 * სამი სექცია:
 *   1. ღვთის სიტყვის საუნჯე — მოხსენება (10 წთ), სიღრმეები (10 წთ), ბიბლიის კითხვა
 *   2. ქრისტიანული მსახურება — ცვლადი რაოდენობა, წყვილი ან ერთი ადამიანი, წუთები
 *   3. ქრისტიანული ცხოვრება — ცვლადი რაოდენობა + კრების ბიბლიის შესწავლა (წამყვანი, კითხულობს)
 *
 * მიკროფონზე ყოველთვის 2 ძმა. ბიბლიის კითხვა და კითხულობს მხოლოდ ძმები.
 * მსახურების სტრიქონი — წყვილი (ორივე სქესი) ან ერთი ადამიანი.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).midweek = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const _t = (s, v) => (typeof self !== 'undefined' && self._t ? self._t(s, v) : v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
  const DAY = 86400000;
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MAX_PERIODS = 40;
  const MAX_WEEKS = 8;
  const DEFAULT_WEEKS = 5;
  const MAX_MINISTRY = 6;
  const MAX_LIVING = 4;
  const DEFAULT_MINISTRY = [{ min: 3, a: '', b: '' }, { min: 4, a: '', b: '' }, { min: 5, a: '', b: '' }];
  const DEFAULT_LIVING = [{ min: 15, assignee: '' }];
  const NAME_LIMIT = 80;

  const FIXED_FIELDS = ['chairman', 'openPrayer', 'closePrayer', 'mic1', 'mic2', 'talk', 'digging', 'reading', 'conductor', 'reader'];
  const PEOPLE_FIELDS = ['chairman', 'openPrayer', 'closePrayer', 'mic1', 'mic2', 'talk', 'digging', 'reading', 'conductor', 'reader'];

  const toMs = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const addDays = (iso, n) => toIso(toMs(iso) + n * DAY);
  const validDate = (v) => typeof v === 'string' && ISO.test(v) && toIso(toMs(v)) === v;
  const text = (v, max) => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim().slice(0, max || NAME_LIMIT);

  function cleanMinistry(raw) {
    if (!raw || typeof raw !== 'object') return { min: 3, a: '', b: '' };
    const mn = Math.min(30, Math.max(1, Math.round(Number(raw.min)) || 3));
    return { min: mn, a: text(raw.a), b: text(raw.b) };
  }

  function cleanLiving(raw) {
    if (!raw || typeof raw !== 'object') return { min: 15, assignee: '' };
    const mn = Math.min(60, Math.max(1, Math.round(Number(raw.min)) || 15));
    return { min: mn, assignee: text(raw.assignee) };
  }

  function emptyWeek() {
    return {
      chairman: '', openPrayer: '', closePrayer: '', mic1: '', mic2: '',
      talk: '', digging: '', reading: '',
      ministry: DEFAULT_MINISTRY.map((m) => ({ ...m })),
      living: DEFAULT_LIVING.map((l) => ({ ...l })),
      conductor: '', reader: '',
    };
  }

  function cleanWeek(raw) {
    const w = raw && typeof raw === 'object' ? raw : {};
    const fixed = Object.fromEntries(FIXED_FIELDS.map((f) => [f, text(w[f])]));
    const ministry = (Array.isArray(w.ministry) ? w.ministry : DEFAULT_MINISTRY).slice(0, MAX_MINISTRY).map(cleanMinistry);
    const living = (Array.isArray(w.living) ? w.living : DEFAULT_LIVING).slice(0, MAX_LIVING).map(cleanLiving);
    return { ...fixed, ministry, living };
  }

  function clean(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const byStart = new Map();
    for (const p of Array.isArray(raw.periods) ? raw.periods : []) {
      if (!p || typeof p !== 'object' || !validDate(p.start)) continue;
      const weeks = (Array.isArray(p.weeks) ? p.weeks : []).slice(0, MAX_WEEKS).map(cleanWeek);
      if (!weeks.length) continue;
      byStart.set(p.start, { start: p.start, weeks });
    }
    const periods = [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start));
    return { periods: periods.slice(-MAX_PERIODS) };
  }

  const periodsOf = (cfg) => (cfg && Array.isArray(cfg.periods) ? cfg.periods : []);
  const dateOf = (period, i) => addDays(period.start, 7 * i);
  const endOf = (period) => dateOf(period, period.weeks.length - 1);

  function current(cfg, today) {
    const list = periodsOf(cfg);
    if (!list.length) return null;
    const now = list.find((p) => p.start <= today && addDays(endOf(p), 6) >= today);
    return (now || list.find((p) => p.start > today) || list[list.length - 1]).start;
  }

  function nextPeriod(cfg, today) {
    const list = periodsOf(cfg);
    const last = list[list.length - 1];
    return {
      start: last ? addDays(endOf(last), 7) : today,
      weeks: Array.from({ length: last ? last.weeks.length : DEFAULT_WEEKS }, emptyWeek),
    };
  }

  /** კვირის ორშაბათი */
  const mondayOf = (iso) => addDays(iso, -((new Date(toMs(iso)).getUTCDay() + 6) % 7));
  /** პერიოდი, რომელსაც period-თან ერთი კვირა მაინც ემთხვევა (oldStart — თვითონ ის, რომელიც იცვლება), ან null. */
  function overlaps(cfg, period, oldStart) {
    const weeksOf = (p) => p.weeks.map((w, i) => mondayOf(dateOf(p, i)));
    const mine = new Set(weeksOf(period));
    return periodsOf(cfg).find((p) => p.start !== oldStart && weeksOf(p).some((w) => mine.has(w))) || null;
  }

  function put(cfg, period, oldStart) {
    const rest = periodsOf(cfg).filter((p) => p.start !== period.start && p.start !== oldStart);
    return clean({ periods: [...rest, period] });
  }
  const remove = (cfg, start) => clean({ periods: periodsOf(cfg).filter((p) => p.start !== start) });

  function resize(period, n) {
    const count = Math.min(MAX_WEEKS, Math.max(1, Math.round(Number(n)) || DEFAULT_WEEKS));
    const weeks = period.weeks.slice(0, count);
    while (weeks.length < count) weeks.push(emptyWeek());
    return { ...period, weeks };
  }

  function addMinistry(week) {
    if (week.ministry.length >= MAX_MINISTRY) return week;
    return { ...week, ministry: [...week.ministry, { min: 3, a: '', b: '' }] };
  }
  function removeMinistry(week, idx) {
    if (week.ministry.length <= 1) return week;
    return { ...week, ministry: week.ministry.filter((_, i) => i !== idx) };
  }
  function addLiving(week) {
    if (week.living.length >= MAX_LIVING) return week;
    return { ...week, living: [...week.living, { min: 15, assignee: '' }] };
  }
  function removeLiving(week, idx) {
    if (week.living.length <= 1) return week;
    return { ...week, living: week.living.filter((_, i) => i !== idx) };
  }

  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  function allPeople(week) {
    const list = [];
    for (const f of PEOPLE_FIELDS) if (week[f]) list.push({ key: f, name: week[f] });
    week.ministry.forEach((m, i) => {
      if (m.a) list.push({ key: `ministry.${i}.a`, name: m.a });
      if (m.b) list.push({ key: `ministry.${i}.b`, name: m.b });
    });
    week.living.forEach((l, i) => {
      if (l.assignee) list.push({ key: `living.${i}`, name: l.assignee });
    });
    return list;
  }

  /** ველის წაკითხვა და შეცვლა: 'chairman', 'ministry.0.a', 'living.1.assignee', 'ministry.0.min'. */
  const valOf = (week, field) => field.split('.').reduce((o, k) => (o == null ? o : o[k]), week) || '';
  function setVal(week, field, value) {
    const [part, i, f] = field.split('.');
    return f ? { ...week, [part]: week[part].map((x, n) => (n === +i ? { ...x, [f]: value } : x)) } : { ...week, [field]: value };
  }
  /** ამ კვირაში კიდევ რომელ ველებშია ეს სახელი (fields — ველები, რომლებიც არ ითვლება). */
  function othersOf(week, name, fields) {
    const k = norm(name);
    return k ? allPeople(week).map((p) => ({ ...p, key: /^living\.\d+$/.test(p.key) ? `${p.key}.assignee` : p.key })).filter((p) => norm(p.name) === k && !fields.includes(p.key)).map((p) => p.key) : [];
  }

  function clashes(week) {
    const where = new Map();
    for (const p of allPeople(week)) {
      const k = norm(p.name);
      if (!k) continue;
      if (!where.has(k)) where.set(k, []);
      where.get(k).push(p.key);
    }
    const out = new Set();
    for (const fields of where.values()) {
      if (fields.length > 1) fields.forEach((f) => out.add(f));
    }
    return out;
  }

  const filled = (week) => FIXED_FIELDS.some((f) => week[f]) || week.ministry.some((m) => m.a || m.b) || week.living.some((l) => l.assignee);

  /* ---------- წარწერები ---------- */
  const MONTHS = () => [_t('იანვარი'), _t('თებერვალი'), _t('მარტი'), _t('აპრილი'), _t('მაისი'), _t('ივნისი'), _t('ივლისი'), _t('აგვისტო'), _t('სექტემბერი'), _t('ოქტომბერი'), _t('ნოემბერი'), _t('დეკემბერი')];
  const longDate = (iso) => `${+iso.slice(8, 10)} ${MONTHS()[+iso.slice(5, 7) - 1]}`;
  const slashDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  function rangeLabel(period, withYear) {
    const a = period.start;
    const b = endOf(period);
    const y = withYear || a.slice(0, 4) !== b.slice(0, 4);
    return `${longDate(a)}${y && a.slice(0, 4) !== b.slice(0, 4) ? ` ${a.slice(0, 4)}` : ''} – ${longDate(b)}${y ? ` ${b.slice(0, 4)}` : ''}`;
  }

  /** შეხვედრის კვირა ორშაბათიდან კვირამდე: { from, to, label } — label: „14–20.12“ ან „28.12–03.01“. */
  function weekSpan(iso) {
    const from = addDays(iso, -((new Date(toMs(iso)).getUTCDay() + 6) % 7));
    const to = addDays(from, 6);
    const dm = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
    return { from, to, label: from.slice(5, 7) === to.slice(5, 7) ? `${from.slice(8, 10)}–${dm(to)}` : `${dm(from)}–${dm(to)}` };
  }

  const DEFAULT_TITLE = () => _t('შუა კვირის შეხვედრის განრიგი');

  const SECTION = () => ({
    treasures: _t('ღვთის სიტყვის საუნჯე'),
    ministry: _t('ქრისტიანული მსახურება'),
    living: _t('ქრისტიანული ცხოვრება'),
  });

  const LABEL = () => ({
    chairman: _t('თავმჯდომარე'),
    openPrayer: _t('საწყისი ლოცვა'),
    closePrayer: _t('დასკვნითი ლოცვა'),
    mics: _t('მიკროფონზე'),
    talk: _t('მოხსენება'),
    digging: _t('სიღრმეები'),
    reading: _t('ბიბლიის კითხვა'),
    conductor: _t('კრების ბიბლიის შესწავლა'),
    reader: _t('კითხულობს'),
  });

  const micsOf = (w) => [w.mic1, w.mic2].filter(Boolean).join(' / ');
  const ministryOf = (m) => [m.a, m.b].filter(Boolean).join(' / ');

  function sheet(period, o) {
    const L = LABEL();
    const S = SECTION();
    const rows = [];
    const merges = [];
    const heights = {};
    const wide = (cell, h) => {
      rows.push([cell]);
      merges.push(`A${rows.length}:F${rows.length}`);
      if (h) heights[rows.length - 1] = h;
    };
    wide({ v: DEFAULT_TITLE(), s: 'ctitle' }, 26);
    wide({ v: [o && o.congregationName ? `${_t('კრება')}: ${o.congregationName}` : '', rangeLabel(period, true)].filter(Boolean).join(' · '), s: 'center' }, 20);

    period.weeks.forEach((w, i) => {
      rows.push([]);
      heights[rows.length - 1] = 8;
      const top = rows.length + 1;

      const line = (a, av, b, bv) => {
        rows.push([{ v: '', s: 'head' }, { v: a, s: 'time' }, { v: av, s: 'plain' }, { v: b || '', s: b ? 'time' : 'plain' }, { v: bv || '', s: 'plain' }, { v: '', s: 'plain' }]);
        heights[rows.length - 1] = 21;
        if (!b) merges.push(`C${rows.length}:F${rows.length}`);
      };
      const section = (title) => {
        rows.push([{ v: '', s: 'head' }, { v: title, s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }]);
        merges.push(`B${rows.length}:F${rows.length}`);
        heights[rows.length - 1] = 20;
      };

      line(L.chairman, w.chairman, L.openPrayer, w.openPrayer);
      line(L.mics, micsOf(w));

      section(S.treasures);
      line(`${L.talk} · 10 ${_t('წთ')}`, w.talk);
      line(`${L.digging} · 10 ${_t('წთ')}`, w.digging);
      line(L.reading, w.reading);

      section(S.ministry);
      w.ministry.forEach((m) => {
        line(`${m.min} ${_t('წთ')}`, ministryOf(m));
      });

      section(S.living);
      w.living.forEach((l) => {
        line(`${l.min} ${_t('წთ')}`, l.assignee);
      });
      line(L.conductor, w.conductor, L.reader, w.reader);
      line(L.closePrayer, w.closePrayer);

      rows[top - 1][0] = { v: slashDate(dateOf(period, i)), s: 'head' };
      const rowCount = rows.length - top + 1;
      if (rowCount > 1) merges.push(`A${top}:A${top + rowCount - 1}`);
    });
    return { name: _t('შუა კვირა'), cols: [9, 22, 28, 15, 20, 1], rows, merges, heights, landscape: false, onePage: true };
  }

  return {
    clean, cleanWeek, emptyWeek, periodsOf, dateOf, endOf, current, nextPeriod, overlaps,
    put, remove, resize,
    addMinistry, removeMinistry, addLiving, removeLiving,
    clashes, filled, allPeople, othersOf, valOf, setVal, norm,
    longDate, slashDate, rangeLabel, weekSpan, micsOf, ministryOf,
    sheet,
    addDays, validDate,
    DEFAULT_TITLE, SECTION, LABEL,
    FIXED_FIELDS, PEOPLE_FIELDS,
    MAX_WEEKS, MAX_PERIODS, DEFAULT_WEEKS, MAX_MINISTRY, MAX_LIVING,
  };
});
