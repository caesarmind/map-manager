/**
 * უბნების მენეჯერი — კრების ფინანსების ყოველთვიური განცხადება, S-30 (წმინდა ფუნქციები; Node-შიც და ბრაუზერშიც: window.Ubnebi.finance).
 *
 * ბუღალტერია აქ არ არის: მზა ანგარიშიდან მხოლოდ სამი ჯამი იწერება და განცხადების ტექსტი დგება.
 *
 *   settings.finance = { months: [{ start: 'YYYY-MM-01'   თვე (გასაღები 'start' — შერწყმისთვის, domain.merge3; იწმინდება domain.cleanFinance-ით)
 *                                   income, expense, balance   თეთრებში, მთელი რიცხვი
 *                                   announced: 'YYYY-MM-DD' | '' }] }   როდის გამოცხადდა
 *
 * განცხადება კეთდება მომდევნო თვის მეორე შუაკვირის შეხვედრაზე; თუ ვერ ხერხდება — ერთი კვირით გვიან.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).finance = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const _t = (s, v) => (typeof self !== 'undefined' && self._t ? self._t(s, v) : v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const MAX = 1e11; // თეთრი

  const iso = (d) => d.toISOString().slice(0, 10);
  const utc = (s) => new Date(`${s}T00:00:00Z`);
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s).getTime()) && iso(utc(s)) === s;
  const addDays = (s, n) => iso(new Date(utc(s).getTime() + n * 86400000));
  /** თვის პირველი რიცხვი n თვის შემდეგ. */
  const shift = (date, n) => iso(new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1 + n, 1)));

  const monthsOf = (cfg) => (isObj(cfg) && Array.isArray(cfg.months) ? cfg.months : []);
  const get = (cfg, start) => monthsOf(cfg).find((m) => m.start === start) || null;
  const put = (cfg, m) => ({ months: [...monthsOf(cfg).filter((x) => x.start !== m.start), m].sort((a, b) => a.start.localeCompare(b.start)) });
  const remove = (cfg, start) => ({ months: monthsOf(cfg).filter((x) => x.start !== start) });

  /** „1 252,5“, „₾ 1,252.00“, „350“ → თეთრი; გაუგებარზე null. ბოლო მძიმე ან წერტილი ათწილადია, თუ მერე ერთი-ორი ციფრია. */
  function parse(text) {
    const s = String(text == null ? '' : text).replace(/[₾\s]/g, '').replace(/^[−–]/, '-');
    const m = /^(-?)(\d+|\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(s);
    if (!m) return null;
    const v = Number(m[2].replace(/[.,]/g, '')) * 100 + Number((m[3] || '').padEnd(2, '0'));
    return v > MAX ? null : m[1] && v ? -v : v;
  }
  /** 25200 → „252.00“ (ველისთვის) */
  const plain = (v) => `${v < 0 ? '-' : ''}${Math.floor(Math.abs(v) / 100)}.${String(Math.abs(v) % 100).padStart(2, '0')}`;
  /** 125200 → „₾ 1,252.00“ */
  const money = (v) => `₾ ${plain(v).replace(/\B(?=(\d{3})+\.)/g, ',')}`;

  /** წინა თვის ნაშთით რამდენი უნდა დარჩეს; წინა თვე თუ არ წერია — null. */
  function expected(cfg, start, income, expense) {
    const prev = get(cfg, shift(start, -1));
    return prev && income !== null && expense !== null ? prev.balance + income - expense : null;
  }

  const MONTHS = () => [_t('იანვარი'), _t('თებერვალი'), _t('მარტი'), _t('აპრილი'), _t('მაისი'), _t('ივნისი'), _t('ივლისი'), _t('აგვისტო'), _t('სექტემბერი'), _t('ოქტომბერი'), _t('ნოემბერი'), _t('დეკემბერი')];
  /** '2026-11-01' → „ნოემბერი, 2026“ */
  const label = (start) => `${MONTHS()[+start.slice(5, 7) - 1]}, ${start.slice(0, 4)}`;

  /** რომელი თვეა გამოსაცხადებელი დღეს: წინა. */
  const dueMonth = (today) => shift(today, -1);
  /**
   * როდის ცხადდება: { from, to } — ერთი დღე, თუ შუაკვირის შეხვედრის დღე ცნობილია (midweek — settings.midweek);
   * სხვაგვარად მეორე შეხვედრა 8–14 რიცხვში ხვდება. late — ამ დღის მერე უკვე დაგვიანებულია (ერთი კვირის მარაგით).
   */
  function when(start, midweek) {
    const first = shift(start, 1);
    const day8 = addDays(first, 7);
    const periods = isObj(midweek) && Array.isArray(midweek.periods) ? midweek.periods.filter((p) => isDate(p.start)) : [];
    // ამ თვის განრიგი თუ უკვე არსებობს — მისი დღე; თუ არა — ბოლო ცნობილი
    const p = periods.filter((x) => x.start <= addDays(day8, 6)).pop() || periods[0];
    const from = p ? addDays(day8, (utc(p.start).getUTCDay() - utc(day8).getUTCDay() + 7) % 7) : day8;
    const to = p ? from : addDays(day8, 6);
    return { from, to, late: addDays(to, 7) };
  }

  /** განცხადება ნაწილებად: [{ t, b (მუქად) }] — S-30-ის ტექსტი სიტყვასიტყვით. */
  function parts(m) {
    // წინადადებაში თვე ენის წესით იწერება: „დეკემბერი, 2026“, „December 2026“, „декабрь 2026 г.“
    const lang = typeof self !== 'undefined' && self.I18N ? self.I18N.lang : 'ka';
    const name = MONTHS()[+m.start.slice(5, 7) - 1];
    const month = _t('{month}, {year}', { month: lang === 'ru' ? name.toLowerCase() : name, year: m.start.slice(0, 4) });
    const v = { month, income: money(m.income), expense: money(m.expense), balance: money(m.balance) };
    const s = _t('{month}-ის „კრების ფინანსების ყოველთვიური ანგარიშის“ ასლი გამოკრული იქნება საინფორმაციო დაფაზე. კრებაში ჯამში შემოვიდა {income}. ამ თვეში კრების გასავალმა შეადგინა {expense}. კრებაში თვის ბოლოს დარჩენილია {balance}.');
    return s.split(/(\{\w+\})/).filter(Boolean).map((x) => (/^\{\w+\}$/.test(x) ? { t: v[x.slice(1, -1)], b: true } : { t: x, b: false }));
  }
  const text = (m) => parts(m).map((x) => x.t).join('');

  /** Excel-ის ფურცელი: განცხადების სამი ჯამი. */
  const sheet = (m, { congregationName } = {}) => ({
    name: _t('ფინანსები'),
    cols: [34, 16],
    rows: [[[_t('ფინანსები'), label(m.start), congregationName].filter(Boolean).join(' · ')], [], [_t('ჯამში შემოვიდა'), money(m.income)], [_t('კრების გასავალი'), money(m.expense)], [_t('თვის ბოლოს დარჩა'), money(m.balance)]],
  });

  return { monthsOf, get, put, remove, parse, plain, money, expected, label, dueMonth, when, shift, parts, text, sheet };
});
