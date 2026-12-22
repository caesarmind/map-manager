/**
 * უბნების მენეჯერი — საჯარო შეხვედრისა და „საგუშაგო კოშკის“ შესწავლის განრიგი (წმინდა ფუნქციები).
 *
 * განრიგი ხელით ივსება და ინახება კრების პარამეტრებში (settings.meetings):
 *
 *   { periods: [ { start: 'YYYY-MM-DD',      პირველი შეხვედრის თარიღი
 *                  weeks: [ { chairman, song, speaker, talk, conductor, reader, mic1, mic2, prayer } ] } ] }
 *
 * პერიოდები თარიღით ლაგდება; ძველი პერიოდები რჩება (ისტორია). კვირის თარიღი არ ინახება:
 * start + 7 დღე × რიგითი ნომერი. სახელები თავისუფალი ტექსტია (მოწვეული მომხსენებელი სიაში არ არის).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).meetings = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const _t = (s, v) => (typeof self !== 'undefined' && self._t ? self._t(s, v) : v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
  const DAY = 86400000;
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MAX_PERIODS = 40;
  const MAX_WEEKS = 8;
  const DEFAULT_WEEKS = 5;
  /** ველები იმ რიგით, როგორც ფურცელზეა. */
  const FIELDS = ['chairman', 'song', 'speaker', 'talk', 'conductor', 'reader', 'mic1', 'mic2', 'prayer'];
  /** ველები, სადაც ძმის სახელი იწერება (დამთხვევის შემოწმებისთვის). */
  const PEOPLE = ['chairman', 'speaker', 'conductor', 'reader', 'mic1', 'mic2', 'prayer'];
  const LIMIT = { song: 10, talk: 160 };
  const NAME_LIMIT = 80;

  const toMs = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const addDays = (iso, n) => toIso(toMs(iso) + n * DAY);
  const validDate = (v) => typeof v === 'string' && ISO.test(v) && toIso(toMs(v)) === v;
  const text = (v, max) => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim().slice(0, max);

  const emptyWeek = () => Object.fromEntries(FIELDS.map((f) => [f, '']));
  const cleanWeek = (raw) => {
    const w = raw && typeof raw === 'object' ? raw : {};
    return Object.fromEntries(FIELDS.map((f) => [f, text(w[f], LIMIT[f] || NAME_LIMIT)]));
  };

  /** შენახვამდე: არასწორი პერიოდი ამოვარდება, ტექსტი იჭრება, პერიოდები თარიღით ლაგდება. undefined — საერთოდ არასწორია. */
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

  /** რომელი პერიოდი გაიხსნას: რომელშიც დღევანდელი დღეა; თუ არა — უახლოესი მომავალი; თუ არა — ბოლო. */
  function current(cfg, today) {
    const list = periodsOf(cfg);
    if (!list.length) return null;
    const now = list.find((p) => p.start <= today && addDays(endOf(p), 6) >= today);
    return (now || list.find((p) => p.start > today) || list[list.length - 1]).start;
  }

  /** ახალი პერიოდი: წინას ბოლო შეხვედრიდან ერთი კვირის შემდეგ, იმდენივე კვირით. პირველი — მითითებული დღიდან. */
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

  /** პერიოდის დამატება ან შეცვლა (start-ით იძებნება; oldStart — თუ თარიღი შეიცვალა). */
  function put(cfg, period, oldStart) {
    const rest = periodsOf(cfg).filter((p) => p.start !== period.start && p.start !== oldStart);
    return clean({ periods: [...rest, period] });
  }
  const remove = (cfg, start) => clean({ periods: periodsOf(cfg).filter((p) => p.start !== start) });

  /** კვირების რაოდენობის შეცვლა: ზედმეტი ბოლოდან იჭრება, ახალი ცარიელია. */
  function resize(period, n) {
    const count = Math.min(MAX_WEEKS, Math.max(1, Math.round(Number(n)) || DEFAULT_WEEKS));
    const weeks = period.weeks.slice(0, count);
    while (weeks.length < count) weeks.push(emptyWeek());
    return { ...period, weeks };
  }

  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  /**
   * ერთი ძმა ერთ კვირაში ორ დავალებაზე → ველების სია, რომლებიც უნდა მოინიშნოს.
   * მომხსენებელი ჩვეულებრივ ლოცვითაც ამთავრებს — ეს დამთხვევად არ ითვლება.
   */
  function clashes(week) {
    const where = new Map();
    for (const f of PEOPLE) {
      const k = norm(week[f]);
      if (!k) continue;
      if (!where.has(k)) where.set(k, []);
      where.get(k).push(f);
    }
    const out = new Set();
    for (const fields of where.values()) {
      const real = fields.length === 2 && fields.includes('speaker') && fields.includes('prayer') ? [] : fields;
      if (real.length > 1) real.forEach((f) => out.add(f));
    }
    return out;
  }

  const filled = (week) => FIELDS.some((f) => week[f]);
  /** ამ კვირაში კიდევ რომელ ველებშია ეს სახელი (fields — ველები, რომლებიც არ ითვლება). მომხსენებლის ლოცვა დამთხვევა არ არის. */
  function othersOf(week, name, fields) {
    const k = norm(name);
    const pair = (f) => (f === 'prayer' && fields.includes('speaker')) || (f === 'speaker' && fields.includes('prayer'));
    return k ? PEOPLE.filter((f) => !fields.includes(f) && !pair(f) && norm(week[f]) === k) : [];
  }
  /** ველის წაკითხვა და შეცვლა (იგივე სახელები src/midweek.js-შიც არის — app/weekplan.js ორივეს ერთნაირად იყენებს). */
  const valOf = (week, field) => week[field] || '';
  const setVal = (week, field, value) => ({ ...week, [field]: value });

  /* ---------- თარიღის წარწერები ---------- */
  const MONTHS = () => [_t('იანვარი'), _t('თებერვალი'), _t('მარტი'), _t('აპრილი'), _t('მაისი'), _t('ივნისი'), _t('ივლისი'), _t('აგვისტო'), _t('სექტემბერი'), _t('ოქტომბერი'), _t('ნოემბერი'), _t('დეკემბერი')];
  const longDate = (iso) => `${+iso.slice(8, 10)} ${MONTHS()[+iso.slice(5, 7) - 1]}`;
  /** 26/07 — როგორც ფურცელზე. */
  const slashDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  /** „26 ივლისი – 23 აგვისტო“ (წელი — თუ პერიოდი ორ წელს მოიცავს ან წელი მითითებულია). */
  function rangeLabel(period, withYear) {
    const a = period.start;
    const b = endOf(period);
    const y = withYear || a.slice(0, 4) !== b.slice(0, 4);
    return `${longDate(a)}${y && a.slice(0, 4) !== b.slice(0, 4) ? ` ${a.slice(0, 4)}` : ''} – ${longDate(b)}${y ? ` ${b.slice(0, 4)}` : ''}`;
  }

  const DEFAULT_TITLE = () => _t('საჯარო შეხვედრის და „საგუშაგო კოშკის“ შესწავლის განრიგი');
  const LABEL = () => ({
    chairman: _t('თავმჯდომარე'),
    song: _t('სიმღერა'),
    speaker: _t('მომხსენებელი'),
    talk: _t('მოხსენება'),
    conductor: _t('„საგუშაგო კოშკის“ შესწავლა'),
    reader: _t('კითხულობს'),
    mics: _t('მიკროფონზე'),
    prayer: _t('ლოცვა'),
  });
  const micsOf = (w) => [w.mic1, w.mic2].filter(Boolean).join(' / ');

  /** Excel-ის ფურცელი (src/xlsx-lite.js): თითო კვირა — ბლოკი, როგორც დაბეჭდილ ფურცელზე. */
  function sheet(period, o) {
    const L = LABEL();
    const rows = [];
    const merges = [];
    const heights = {};
    const wide = (cell, h) => {
      rows.push([cell]);
      merges.push(`A${rows.length}:E${rows.length}`);
      if (h) heights[rows.length - 1] = h;
    };
    wide({ v: DEFAULT_TITLE(), s: 'ctitle' }, 26);
    wide({ v: [o && o.congregationName ? `${_t('კრება')}: ${o.congregationName}` : '', rangeLabel(period, true)].filter(Boolean).join(' · '), s: 'center' }, 20);
    period.weeks.forEach((w, i) => {
      rows.push([]);
      heights[rows.length - 1] = 8;
      const top = rows.length + 1;
      const line = (a, av, b, bv) => {
        rows.push([{ v: '', s: 'head' }, { v: a, s: 'time' }, { v: av, s: 'plain' }, { v: b || '', s: b ? 'time' : 'plain' }, { v: bv || '', s: 'plain' }]);
        heights[rows.length - 1] = 21;
        if (!b) merges.push(`C${rows.length}:E${rows.length}`);
      };
      line(L.chairman, w.chairman, L.song, w.song);
      line(L.speaker, w.speaker);
      line(L.talk, w.talk);
      line(L.conductor, w.conductor, L.reader, w.reader);
      line(L.mics, micsOf(w));
      line(L.prayer, w.prayer);
      rows[top - 1][0] = { v: slashDate(dateOf(period, i)), s: 'head' };
      merges.push(`A${top}:A${top + 5}`);
    });
    return { name: _t('შეხვედრები'), cols: [9, 26, 30, 13, 22], rows, merges, heights, landscape: false, onePage: true };
  }

  return { clean, cleanWeek, emptyWeek, periodsOf, dateOf, endOf, current, nextPeriod, overlaps, put, remove, resize, clashes, filled, othersOf, valOf, setVal, norm, longDate, slashDate, rangeLabel, micsOf, sheet, addDays, validDate, DEFAULT_TITLE, LABEL, FIELDS, PEOPLE, MAX_WEEKS, MAX_PERIODS, DEFAULT_WEEKS };
});
