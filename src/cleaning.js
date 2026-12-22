/**
 * უბნების მენეჯერი — დარბაზის დალაგების გრაფიკი (წმინდა ფუნქციები; Node-შიც და ბრაუზერშიც: window.Ubnebi.cleaning).
 *
 * გრაფიკი არ ინახება — ყოველ ჯერზე წესებიდან ითვლება (settings.cleaning), ამიტომ უქმე დღის დამატებისას
 * დანარჩენი თვითონ გადაინაცვლებს:
 *
 *   { weekdays: [1 = ორშ … 7 = კვ]   შეხვედრის დღეები
 *     start: 'YYYY-MM-DD'             პირველი დღე
 *     mode: 'week' | 'meeting'        ერთი ჯგუფი კვირის ყველა შეხვედრაზე, ან ყოველ შეხვედრაზე ახალი ჯგუფი
 *     cycles: 1…40                    რამდენჯერ ჩაივლის რიგი ყველა ჯგუფს
 *     order: [groupId], skip: [groupId]   რიგი და ამოღებული ჯგუფები (settings.groups-იდან)
 *     off: [{ from, to, note }]       უქმე დღეები (კონგრესი და სხვ.)
 *     deep: { auto: 'off' | 'nth' | 'month', n }   საფუძვლიანი დალაგება („ს“) ავტომატურად
 *     deepFlip: [date]                ხელით შეცვლილი „ს“ (ავტომატურის საპირისპირო)
 *     swaps: { date: groupId }        ხელით გადატანილი დღეები
 *     pinned: true                    რიგი დაფიქსირებულია: მერე შექმნილი ჯგუფი შემდეგ პერიოდს ელოდება (ძველ წესებში არ წერია)
 *     title, notes }                  ფურცლის სათაური და მითითებები
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).cleaning = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const _t = (s, v) => (typeof self !== 'undefined' && self._t ? self._t(s, v) : v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
  const DAY = 86400000;
  const MAX_DAYS = 1100; // ძებნის ზღვარი (დაახლ. 3 წელი)
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  const toMs = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);
  /** 1 = ორშაბათი … 7 = კვირა */
  const weekdayOf = (ms) => ((new Date(ms).getUTCDay() + 6) % 7) + 1;
  /** კვირის ორშაბათი (კვირის გასაღები) */
  const weekOf = (ms) => ms - (weekdayOf(ms) - 1) * DAY;
  const addDays = (iso, n) => toIso(toMs(iso) + n * DAY);

  const MONTHS = () => [_t('იან'), _t('თებ'), _t('მარ'), _t('აპრ'), _t('მაი'), _t('ივნ'), _t('ივლ'), _t('აგვ'), _t('სექ'), _t('ოქტ'), _t('ნოე'), _t('დეკ')];
  /** '2026-12-16' → '16 დეკ' */
  const shortDate = (iso) => `${+iso.slice(8, 10)} ${MONTHS()[+iso.slice(5, 7) - 1]}`;
  const MONTHS_LONG = () => [_t('იანვარი'), _t('თებერვალი'), _t('მარტი'), _t('აპრილი'), _t('მაისი'), _t('ივნისი'), _t('ივლისი'), _t('აგვისტო'), _t('სექტემბერი'), _t('ოქტომბერი'), _t('ნოემბერი'), _t('დეკემბერი')];
  /** '2026-12-16' → '16 დეკემბერი' (ფურცელზე და Excel-ში) */
  const longDate = (iso) => `${+iso.slice(8, 10)} ${MONTHS_LONG()[+iso.slice(5, 7) - 1]}`;

  const DEFAULT_TITLE = () => _t('დარბაზის დასუფთავების გრაფიკი');
  const DEFAULT_NOTES = () =>
    [
      _t('დასუფთავების კოორდინატორი ადგენს სამქადაგებლო ჯგუფების დალაგების გეგმას ყოველი შეხვედრისთვის. თუ ჯგუფს უწევს საფუძვლიანი დალაგება, იმ დღის უჯრაში წერია ასო „ს“.'),
      _t('სამქადაგებლო ჯგუფის ზედამხედველი თავად ანაწილებს დასალაგებელ ინვენტარს და შესასრულებელ სამუშაოებს. ის აგრეთვე ამზადებს იატაკის, სკამების გასაწმენდ, თუ სხვა ხსნარს.'),
      _t('უკეთესი იქნება, თუ ყოველი მომდევნო დასუფთავების დროს სამქადაგებლო ჯგუფის ზედამხედველი მაუწყებელს განსხვავებულ სამუშაოს დაავალებს (მაგ. თუ წინა ჯერზე მაუწყებელმა გაწმინდა სკამები, მომდევნო დასუფთავებაზე შეიძლება დაალაგოს საპირფარეშო და ა. შ.).'),
      _t('ერთ შესასრულებელ სამუშაოზე სამქადაგებლო ჯგუფის ზედამხედველს შეუძლია დანიშნოს ერთი, ორი ან მეტი მაუწყებელი, სამუშაოს მოცულობიდან გამომდინარე.'),
      _t('სამქადაგებლო ჯგუფის ზედამხედველი პასუხისმგებელია, რომ განაწილებული სამუშაოები ხარისხიანად შესრულდეს და მაუწყებლებს დალაგების დროს დროულად მიეწოდოთ საჭირო მითითებები, დასალაგებელი ინვენტარი და სპეციალური ხსნარები. ის აგრეთვე უკან იბარებს ყველა დასალაგებელ ინვენტარს, ტილოებს გარეცხავს და გადაკიდებს გასაშრობად, ხოლო იარაღებს გაწმინდავს სადეზინფექციო ხსნარით და დაალაგებს მათთვის განკუთვნილ ადგილას, გაამშრალებს ონკანს და დარწმუნდება, რომ ნაგვის ურნები დაცლილია და ახალი ცელოფნები ჩაფენილი.'),
      _t('სამქადაგებლო ჯგუფის ზედამხედველი ბოლოს დარწმუნდება, რომ ყველა სისტემა გამორთულია (გათბობა/გაგრილება, აუდიო/ვიდეო, განათება და ა. შ.) და ფანჯრები/კარები დაკეტილია.'),
    ].join('\n');

  /** უქმეა ეს დღე? აბრუნებს ჩანაწერს (შენიშვნით) ან null-ს. */
  function offOn(cfg, iso) {
    for (const o of (cfg && cfg.off) || []) if (o && ISO.test(o.from) && iso >= o.from && iso <= (ISO.test(o.to) ? o.to : o.from)) return o;
    return null;
  }

  /** ჯგუფების რიგი: ჯერ cfg.order-ის მიხედვით, მერე დანარჩენები (ახალი ჯგუფი ბოლოში ჯდება), cfg.skip-ის გარეშე. */
  function orderOf(cfg, groups) {
    const byId = new Map((groups || []).map((g) => [g.id, g]));
    const skip = new Set((cfg && cfg.skip) || []);
    const out = [];
    const seen = new Set();
    for (const id of [...((cfg && cfg.order) || []), ...byId.keys()]) {
      if (seen.has(id) || !byId.has(id)) continue;
      seen.add(id);
      if (!skip.has(id)) out.push(byId.get(id));
    }
    return out;
  }

  /**
   * ვინ არის ახლანდელ გრაფიკში. რიგი წესების შენახვისას ფიქსირდება: მოგვიანებით შექმნილი ჯგუფი უკვე დარიგებულ
   * დღეებს არ ცვლის — ის waiting-შია და შემდეგ პერიოდში (ან წესებში მონიშვნისას) ემატება.
   * → { order: [ჯგუფი], waiting: [ჯგუფი] }
   */
  function split(cfg, groups) {
    const all = orderOf(cfg, groups);
    // ძველი ვერსიით შენახულ წესებში ახალი ჯგუფი რიგს თვითონ ემატებოდა — დაბეჭდილი გრაფიკი განახლებამ არ უნდა შეცვალოს
    if (!cfg || !cfg.pinned) return { order: all, waiting: [] };
    const fixed = new Set((cfg && cfg.order) || []);
    const order = all.filter((g) => fixed.has(g.id));
    return order.length ? { order, waiting: all.filter((g) => !fixed.has(g.id)) } : { order: all, waiting: [] };
  }

  /** ახლანდელი რიგის დაფიქსირება (ყოველ შენახვაზე): ამის მერე შექმნილი ჯგუფი დღეებს აღარ ცვლის. */
  function pin(cfg, groups) {
    if (cfg.pinned) return cfg;
    const order = orderOf(cfg, groups).map((g) => g.id);
    return { ...cfg, order: [...order, ...(cfg.skip || []).filter((id) => !order.includes(id))], pinned: true };
  }

  /** მზადაა გრაფიკის დასათვლელად? აბრუნებს მიზეზს ('groups' | 'days' | 'start') ან null-ს. */
  function missing(cfg, groups) {
    if (!orderOf(cfg, groups).length) return 'groups';
    if (!cfg || !Array.isArray(cfg.weekdays) || !cfg.weekdays.length) return 'days';
    if (!ISO.test(cfg.start || '')) return 'start';
    return null;
  }

  const MAX_CYCLES = 40;
  /** ფურცელზე ორ ბლოკად ამდენი დღე ეტევა (თითო ბლოკში BLOCK სვეტი). */
  const BLOCK = 20;
  const SHEET_DAYS = 2 * BLOCK;

  /** რამდენი დალაგების დღეა ერთ ციკლში (უქმე დღეების გარეშე). */
  function perCycle(cfg, groups) {
    const n = split(cfg, groups).order.length;
    const wd = new Set((cfg && cfg.weekdays) || []).size;
    return n * (cfg && cfg.mode === 'meeting' ? 1 : Math.max(1, wd));
  }

  /** რამდენი სრული ციკლი ეტევა ფურცელზე (target დღეში); ერთი მაინც. */
  function fillCycles(cfg, groups, target = SHEET_DAYS) {
    const per = perCycle(cfg, groups);
    return per ? Math.min(MAX_CYCLES, Math.max(1, Math.floor(target / per))) : 1;
  }

  /** n სვეტის დაყოფა თანაბარ ბლოკებად, თითოში არაუმეტეს size. → [[from, to), …] */
  function blocks(n, size = BLOCK) {
    const k = Math.max(1, Math.ceil(n / size));
    const per = Math.ceil(n / k);
    const out = [];
    for (let i = 0; i < n; i += per) out.push([i, Math.min(n, i + per)]);
    return out;
  }

  /**
   * გრაფიკი წესებიდან.
   * → { order: [ჯგუფი], waiting: [ახალი ჯგუფი, რომელიც შემდეგ პერიოდს ელოდება], dates: [{ date, groupId, baseGroupId, deep, moved }], skipped: [{ date, note }], end }
   *   skipped — შეხვედრის დღეები, რომლებიც უქმე დღეს დაემთხვა (გრაფიკის ფარგლებში).
   */
  function plan(cfg, groups) {
    const { order, waiting } = split(cfg, groups);
    const empty = { order, waiting, dates: [], skipped: [], end: null };
    if (missing(cfg, groups)) return empty;
    const n = order.length;
    const days = new Set(cfg.weekdays);
    const cycles = Math.min(MAX_CYCLES, Math.max(1, Number(cfg.cycles) || 1));
    const turns = n * cycles;
    const byWeek = cfg.mode !== 'meeting';
    const dates = [];
    const skipped = [];
    let turn = -1;
    let week = null;
    let pending = []; // უქმე დღეები, რომლებიც ჯერ არ ვიცით, გრაფიკის ფარგლებშია თუ მის შემდეგ
    const start = toMs(cfg.start);
    for (let i = 0; i < MAX_DAYS; i++) {
      const ms = start + i * DAY;
      if (!days.has(weekdayOf(ms))) continue;
      const iso = toIso(ms);
      const off = offOn(cfg, iso);
      if (off) {
        pending.push({ date: iso, note: off.note || '' });
        continue;
      }
      if (byWeek) {
        const w = weekOf(ms);
        if (w !== week) {
          week = w;
          turn++;
        }
      } else turn++;
      if (turn >= turns) break;
      skipped.push(...pending);
      pending = [];
      dates.push({ date: iso, baseGroupId: order[turn % n].id });
    }
    // „ს“: ავტომატური წესი, შემდეგ ხელით შეცვლილი დღეები
    const deep = (cfg.deep && cfg.deep.auto) || 'off';
    const every = Math.min(30, Math.max(2, Number(cfg.deep && cfg.deep.n) || 4));
    const flip = new Set(cfg.deepFlip || []);
    const ids = new Set(order.map((g) => g.id));
    const swaps = cfg.swaps || {};
    dates.forEach((d, i) => {
      let on = false;
      if (deep === 'nth') on = (i + 1) % every === 0;
      else if (deep === 'month') on = i === 0 ? d.date.slice(8, 10) <= '07' : dates[i - 1].date.slice(0, 7) !== d.date.slice(0, 7);
      d.deep = flip.has(d.date) ? !on : on;
      const to = swaps[d.date];
      d.moved = !!to && ids.has(to) && to !== d.baseGroupId;
      d.groupId = d.moved ? to : d.baseGroupId;
    });
    return { order, waiting, dates, skipped, end: dates.length ? dates[dates.length - 1].date : null };
  }

  /** ჯგუფის დალაგების დღეები: [{ date, deep }] */
  const datesOf = (p, groupId) => p.dates.filter((d) => d.groupId === groupId);

  /** ზედამხედველის სახელი (თუ მითითებულია და სიაშია). */
  function overseerOf(group, members) {
    const m = group && group.overseerId ? (members || []).find((x) => x.id === group.overseerId) : null;
    return m ? m.name : '';
  }

  /** ჯგუფის ზედამხედველისთვის გასაგზავნი ტექსტი. */
  function textFor(p, group, congregationName) {
    const list = datesOf(p, group.id);
    const days = list.map((d) => `${shortDate(d.date)}${d.deep ? ` (${_t('საფუძვლიანი')})` : ''}`).join(', ');
    const head = congregationName ? `${_t('დარბაზის დალაგება')} · ${congregationName}` : _t('დარბაზის დალაგება');
    return list.length ? `${head}\n${_t('„{name}“ ალაგებს: {days}.', { name: group.name, days })}` : `${head}\n${_t('„{name}“ ამ გრაფიკში არ არის.', { name: group.name })}`;
  }

  /** შემდეგი პერიოდის დასაწყისი: ბოლო დღის მომდევნო დღე (რიგი იგივე რჩება — ციკლი სრულად დამთავრდა). */
  const nextStart = (p) => (p.end ? addDays(p.end, 1) : null);

  /** ძველი პერიოდის ხელით შეტანილი ცვლილებების მოშორება (დაწყების დღემდე). */
  function prune(cfg) {
    const from = cfg.start || '';
    const swaps = {};
    for (const [d, g] of Object.entries(cfg.swaps || {})) if (d >= from) swaps[d] = g;
    return { ...cfg, swaps, deepFlip: (cfg.deepFlip || []).filter((d) => d >= from), off: (cfg.off || []).filter((o) => (o.to || o.from) >= from) };
  }

  /** Excel-ის ფურცელი: სათაური, კრება, ცხრილი (№, ჯგუფი / ზედამხედველი, თარიღები), მითითებები. */
  function sheet(p, o) {
    const parts = blocks(p.dates.length);
    const span = Math.max(1, ...parts.map(([a, b]) => b - a));
    const NAME = 27;
    const DAY = 3.7;
    const widthCols = 2 + span;
    const last = (r) => `${colName(widthCols - 1)}${r}`;
    // შერწყმული უჯრა Excel-ში სიმაღლეს თვითონ არ ზრდის — სტრიქონებს ტექსტის სიგრძით ვითვლით
    const perLine = Math.max(30, Math.floor((5 + NAME + span * DAY) * 0.8));
    const tall = (text) => 19 * Math.max(1, Math.ceil(String(text).length / perLine)) + 6;
    const rows = [];
    const merges = [];
    const heights = {};
    const wide = (cell, height) => {
      rows.push([cell]);
      merges.push(`A${rows.length}:${last(rows.length)}`);
      if (height) heights[rows.length - 1] = height;
    };
    const gap = (h) => {
      rows.push([]);
      heights[rows.length - 1] = h;
    };
    const notes = String(o.notes == null ? DEFAULT_NOTES() : o.notes).split('\n').map((x) => x.trim()).filter(Boolean);

    wide({ v: o.title || DEFAULT_TITLE(), s: 'ctitle' }, 26);
    wide({ v: o.congregationName ? `${_t('კრება')}: ${o.congregationName}` : '', s: 'center' }, 20);
    if (notes.length) wide({ v: notes[0], s: 'intro' }, tall(notes[0]));
    gap(10);
    for (const [a, b] of parts) {
      const days = p.dates.slice(a, b);
      const top = rows.length + 1;
      rows.push([{ v: _t('ჯგუფის №'), s: 'vhead' }, { v: _t('ჯგუფის ზედამხედველი'), s: 'head' }, { v: _t('თარიღი'), s: 'head' }, ...days.slice(1).map(() => ({ v: '', s: 'head' }))]);
      rows.push([{ v: '', s: 'vhead' }, { v: '', s: 'head' }, ...days.map((d) => ({ v: longDate(d.date), s: 'vhead' }))]);
      heights[top - 1] = 20;
      heights[top] = Math.round(8.6 * Math.max(6, ...days.map((d) => longDate(d.date).length)) + 8); // ვერტიკალური თარიღი სრულად უნდა ჩანდეს
      merges.push(`A${top}:A${top + 1}`, `B${top}:B${top + 1}`);
      if (days.length > 1) merges.push(`C${top}:${colName(1 + days.length)}${top}`);
      p.order.forEach((g, i) => {
        rows.push([{ v: String(i + 1), s: 'num' }, { v: o.label ? o.label(g) : g.name, s: 'time' }, ...days.map((d) => (d.groupId === g.id ? { v: d.deep ? _t('ს') : ' ', s: 'dark' } : { v: '', s: 'plain' }))]);
        heights[rows.length - 1] = 25;
      });
      gap(16);
    }
    if (p.skipped.length) wide({ v: `${_t('გამოტოვებული დღეები')}: ${p.skipped.map((x) => `${shortDate(x.date)}${x.note ? ` (${x.note})` : ''}`).join(', ')}`, s: 'note' }, 22);
    for (const line of notes.slice(1)) {
      const text = `☐ ${line}`;
      wide({ v: text, s: 'note' }, tall(text));
      gap(7);
    }
    return { name: _t('დალაგება'), cols: [5, NAME, ...Array.from({ length: span }, () => DAY)], rows, merges, heights, landscape: false, onePage: true };
  }
  function colName(i) {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  }

  return { plan, missing, perCycle, fillCycles, blocks, MAX_CYCLES, BLOCK, SHEET_DAYS, orderOf, split, pin, offOn, datesOf, overseerOf, textFor, nextStart, prune, sheet, shortDate, longDate, weekdayOf: (iso) => weekdayOf(toMs(iso)), addDays, DEFAULT_TITLE, DEFAULT_NOTES };
});
