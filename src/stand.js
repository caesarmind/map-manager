/**
 * უბნების მენეჯერი — სტენდის ცხრილი (წმინდა ფუნქციები; Node-შიც და ბრაუზერშიც: window.Ubnebi.stand).
 *
 * სტენდის მონაცემები კრების მთავარი ფაილისგან (db.json) ცალკეა — stand.json. სტენდის პასუხისმგებელს
 * Drive-ზე მხოლოდ ამ ფაილზე აქვს უფლება, ამიტომ უბნებს ვერ ხედავს.
 *
 *   { v, rev, congregationName,
 *     members: [{ id, name, phone, active, gender ('m' | 'f' | ''), pioneer, groupId }]   ← სარკე db.json-იდან
 *     groups:  [{ id, name, meetings: [{ weekday, time }] }]                               ← სარკე (სამქადაგებლო ჯგუფები)
 *     rules:   { gap (წუთი ჯგუფის შეხვედრამდე/შემდეგ), mixed (შერეული წყვილების წილი: 0 — არ შედგეს, 10…100 — ცვლების %, -1 — როგორც მოხვდება),
 *                sameGender (= mixed === 0; ძველი ვერსიებისთვის), updatedAt }
 *     pattern: [{ id, weekday (1 = ორშ … 7 = კვ), from, to, len (ერთი ცვლა, წუთი), who ('all' | 'pioneers'), count, updatedAt, deletedAt? }]
 *     slots:   [{ id, date, from, to, who, count, memberIds, notes, by? (ვინ შეცვალა ბოლოს — ელფოსტა), updatedAt, deletedAt? }]
 *     approved: [{ id, from, to, at, by, members: [{ id, name, gender }], slots, updatedAt, deletedAt? }] }   ← დამტკიცებული ცხრილები
 *     offers — ახალი წვდომა იმათთვის, ვისაც ეს ფაილი უკვე აქვს (src/offers.js)
 *     board — კრების დამტკიცებული ცხრილები და ჯგუფების სია სტენდის პასუხისმგებლისთვის (src/board.js)
 *
 * სარკეს წერს მხოლოდ მთავარი პროგრამა; stand.json-იდან db.json-ში არაფერი ბრუნდება.
 * წაშლილი ჩანაწერი რჩება deletedAt-ით (შერწყმისას რომ არ გაცოცხლდეს) და TOMB_DAYS დღის შემდეგ ქრება.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'), require('./offers'), require('./board'));
  else (root.Ubnebi = root.Ubnebi || {}).stand = factory(root.Ubnebi.dates, root.Ubnebi.offers, root.Ubnebi.board);
})(typeof self !== 'undefined' ? self : this, function (dates, offers, board) {
  'use strict';

  const _t = (s, v) => (typeof self !== 'undefined' && self._t ? self._t(s, v) : v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
  const { validDate } = dates;

  const VERSION = 2;
  const COLLECTIONS = ['pattern', 'slots', 'approved'];
  const MAX_APPROVED = 12;
  const TOMB_DAYS = 90;
  const SAFE_ID = /^[\w.:-]{1,100}$/;
  const MAX_PER_SLOT = 6;
  const GAPS = [0, 60, 90, 120];
  const LENS = [30, 45, 60, 90, 120, 180];
  /** ცხრილის პერიოდი: 0 — კალენდარული თვე, სხვა — კვირების რაოდენობა */
  const PERIODS = [0, 4, 5, 6, 8];
  /** კვირებიანი პერიოდების ათვლის წერტილი, თუ დაწყების თარიღი არ არის არჩეული (ორშაბათი) */
  const EPOCH = '2024-01-01';
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  /** შერეული წყვილების (ძმა დასთან) წილი ცვლებში: 0 — არ შედგეს, 10…100 — პროცენტი, -1 — როგორც მოხვდება */
  const MIXED = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, -1];
  const DEFAULT_RULES = { gap: 60, mixed: 0, sameGender: true, period: 0, anchor: '', updatedAt: '' };

  class StandError extends Error {
    constructor(message) {
      super(message);
      this.name = 'StandError';
    }
  }
  const fail = (m) => {
    throw new StandError(m);
  };

  const pad = (n) => String(n).padStart(2, '0');
  const str = (v, max = 200) => (v == null ? '' : String(v).trim().slice(0, max));
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const safeId = (v) => typeof v === 'string' && SAFE_ID.test(v);

  function validTime(v) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
    if (!m) return null;
    const h = Number(m[1]);
    const mi = Number(m[2]);
    return h <= 23 && mi <= 59 ? `${pad(h)}:${pad(mi)}` : null;
  }
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const fromMin = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
  const cleanWho = (v) => (v === 'pioneers' ? 'pioneers' : 'all');
  const cleanCount = (v, dflt = 2) => {
    const n = Math.floor(Number(v));
    return n >= 1 && n <= MAX_PER_SLOT ? n : dflt;
  };

  function defaultUuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 3) | 8).toString(16);
    });
  }
  function makeCtx(ctx) {
    const c = ctx || {};
    return { now: c.now || (() => new Date().toISOString()), uuid: c.uuid || defaultUuid };
  }

  /* ---------------- ფორმა ---------------- */
  const empty = () => ({ v: VERSION, rev: 0, congregationName: '', members: [], groups: [], rules: { ...DEFAULT_RULES }, pattern: [], slots: [], approved: [] });

  function cleanRecord(col, x) {
    if (!isObj(x) || !safeId(x.id)) return null;
    const base = { id: x.id, updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : '' };
    if (x.deletedAt) return { ...base, deletedAt: String(x.deletedAt) };
    if (col === 'approved') {
      const from = validDate(x.from);
      const to = validDate(x.to);
      if (!from || !to || to < from) return null;
      const slots = (Array.isArray(x.slots) ? x.slots : []).map((s) => cleanRecord('slots', s)).filter((s) => s && !s.deletedAt).map(({ updatedAt, by, ...s }) => s);
      const members = (Array.isArray(x.members) ? x.members : []).map(cleanMember).filter(Boolean).map((m) => ({ id: m.id, name: m.name, gender: m.gender }));
      return slots.length ? { ...base, from, to, at: str(x.at, 40), by: str(x.by, 120), members, slots } : null;
    }
    const from = validTime(x.from);
    const to = validTime(x.to);
    if (!from || !to || to <= from) return null;
    const who = cleanWho(x.who);
    const count = cleanCount(x.count);
    if (col === 'pattern') {
      const weekday = Number(x.weekday);
      const span = toMin(to) - toMin(from);
      const len = Math.floor(Number(x.len));
      return weekday >= 1 && weekday <= 7 ? { ...base, weekday, from, to, len: len >= 15 && len <= span ? len : span, who, count } : null;
    }
    const date = validDate(x.date);
    if (!date) return null;
    const memberIds = [...new Set((Array.isArray(x.memberIds) ? x.memberIds : []).filter(safeId))].slice(0, MAX_PER_SLOT);
    const by = str(x.by, 120);
    return { ...base, date, from, to, who, count, memberIds, notes: str(x.notes, 200), ...(by ? { by } : {}) };
  }

  function cleanMember(m) {
    if (!isObj(m) || !safeId(m.id)) return null;
    const name = str(m.name, 120);
    if (!name) return null;
    return {
      id: m.id,
      name,
      phone: str(m.phone, 40),
      active: m.active !== false,
      gender: m.gender === 'm' || m.gender === 'f' ? m.gender : '',
      pioneer: m.pioneer === true,
      groupId: safeId(m.groupId) ? m.groupId : '',
    };
  }

  function cleanGroup(g) {
    if (!isObj(g) || !safeId(g.id)) return null;
    const name = str(g.name, 60);
    if (!name) return null;
    const seen = new Set();
    const meetings = (Array.isArray(g.meetings) ? g.meetings : [])
      .map((x) => (isObj(x) ? { weekday: Number(x.weekday), time: validTime(x.time) } : null))
      .filter((x) => x && x.weekday >= 1 && x.weekday <= 7 && x.time && !seen.has(`${x.weekday}|${x.time}`) && seen.add(`${x.weekday}|${x.time}`))
      .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time))
      .slice(0, 14);
    return { id: g.id, name, meetings };
  }
  const cleanGroups = (list) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map(cleanGroup).filter((g) => g && !seen.has(g.id) && seen.add(g.id));
  };

  function cleanRules(r) {
    const x = isObj(r) ? r : {};
    // ძველი ვერსიის ფაილში მხოლოდ sameGender წერია: ჩართული — 0, გამორთული — როგორც მოხვდება
    const mixed = typeof x.mixed === 'number' && MIXED.includes(x.mixed) ? x.mixed : x.sameGender !== false ? 0 : -1;
    return {
      gap: GAPS.includes(Number(x.gap)) ? Number(x.gap) : DEFAULT_RULES.gap,
      mixed,
      sameGender: mixed === 0,
      period: PERIODS.includes(Number(x.period)) ? Number(x.period) : 0,
      anchor: typeof x.anchor === 'string' && ISO_DATE.test(x.anchor) ? x.anchor : '',
      updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : '',
    };
  }

  /** უცხო მოწყობილობიდან ან Drive-იდან მოსული დოკუმენტი — მხოლოდ სწორი ჩანაწერები რჩება. */
  function normalize(x) {
    const d = empty();
    if (!isObj(x)) return d;
    d.rev = Number(x.rev) > 0 ? Math.floor(Number(x.rev)) : 0;
    d.congregationName = str(x.congregationName, 120);
    d.members = (Array.isArray(x.members) ? x.members : []).map(cleanMember).filter(Boolean);
    d.groups = cleanGroups(x.groups);
    d.rules = cleanRules(x.rules);
    for (const col of COLLECTIONS) {
      const seen = new Set();
      d[col] = (Array.isArray(x[col]) ? x[col] : [])
        .map((r) => cleanRecord(col, r))
        .filter((r) => r && !seen.has(r.id) && seen.add(r.id));
    }
    const o = offers.clean(x.offers);
    if (o) d.offers = o;
    const b = board.clean(x.board);
    if (b) d.board = b;
    return d;
  }

  const live = (list) => (list || []).filter((x) => !x.deletedAt);
  const byId = (list, id) => (list || []).find((x) => x.id === id && !x.deletedAt) || null;
  const need = (list, id, msg) => byId(list, id) || fail(msg);

  /* ---------------- წესები ---------------- */
  function setRules(doc, body, ctx) {
    ctx = makeCtx(ctx);
    const b = body || {};
    const cur = cleanRules(doc.rules);
    doc.rules = cleanRules({
      gap: b.gap !== undefined ? b.gap : cur.gap,
      mixed: b.mixed !== undefined ? Number(b.mixed) : b.sameGender === undefined ? cur.mixed : b.sameGender ? 0 : cur.mixed || -1,
      period: b.period !== undefined ? b.period : cur.period,
      anchor: b.anchor !== undefined ? b.anchor : cur.anchor,
      updatedAt: ctx.now(),
    });
    return doc.rules;
  }

  /* ---------------- ცვლები (კვირის განრიგი და თარიღიანი) ---------------- */
  function cleanTimes(body, existing) {
    const e = existing || {};
    const from = validTime(body.from !== undefined ? body.from : e.from);
    const to = validTime(body.to !== undefined ? body.to : e.to);
    if (!from || !to) fail(_t('დრო მიუთითეთ ასე: 10:00'));
    if (to <= from) fail(_t('დასრულების დრო დაწყებაზე გვიან უნდა იყოს'));
    return { from, to, who: cleanWho(body.who !== undefined ? body.who : e.who), count: cleanCount(body.count !== undefined ? body.count : e.count) };
  }
  const overlap = (a, b) => a.from < b.to && b.from < a.to;

  const pattern = {
    /** body = { weekday, from, to, len (ერთი ცვლის ხანგრძლივობა წუთებში), who, count } */
    create(doc, body, ctx) {
      ctx = makeCtx(ctx);
      const weekday = Number(body && body.weekday);
      if (!(weekday >= 1 && weekday <= 7)) fail(_t('აირჩიეთ კვირის დღე'));
      const t = cleanTimes(body);
      const span = toMin(t.to) - toMin(t.from);
      const len = Math.floor(Number(body.len)) || span;
      if (len < 15) fail(_t('ერთი ცვლა მინიმუმ 15 წუთია'));
      if (len > span) fail(_t('ერთი ცვლა მთელ დროზე გრძელი ვერ იქნება'));
      const p = { id: ctx.uuid(), weekday, ...t, len, updatedAt: ctx.now() };
      if (live(doc.pattern).some((x) => x.weekday === p.weekday && overlap(x, p))) fail(_t('ამ დღეს ამ დროს განრიგი უკვე არის'));
      doc.pattern.push(p);
      return p;
    },
    /** განრიგის სტრიქონის შეცვლა. უკვე შექმნილ თარიღიან ცვლებს არ ეხება. */
    update(doc, id, body, ctx) {
      ctx = makeCtx(ctx);
      const p = need(doc.pattern, id, _t('ცვლა ვერ მოიძებნა'));
      const b = body || {};
      const weekday = b.weekday !== undefined ? Number(b.weekday) : p.weekday;
      if (!(weekday >= 1 && weekday <= 7)) fail(_t('აირჩიეთ კვირის დღე'));
      const t = cleanTimes(b, p);
      const span = toMin(t.to) - toMin(t.from);
      const len = b.len !== undefined ? Math.floor(Number(b.len)) || span : Math.min(p.len, span);
      if (len < 15) fail(_t('ერთი ცვლა მინიმუმ 15 წუთია'));
      if (len > span) fail(_t('ერთი ცვლა მთელ დროზე გრძელი ვერ იქნება'));
      const next = { weekday, ...t, len };
      if (live(doc.pattern).some((x) => x.id !== id && x.weekday === weekday && overlap(x, next))) fail(_t('ამ დღეს ამ დროს განრიგი უკვე არის'));
      Object.assign(p, next, { updatedAt: ctx.now() });
      return p;
    },
    remove(doc, id, ctx) {
      ctx = makeCtx(ctx);
      const i = doc.pattern.findIndex((x) => x.id === id && !x.deletedAt);
      if (i < 0) fail(_t('ცვლა ვერ მოიძებნა'));
      const now = ctx.now();
      doc.pattern[i] = { id, updatedAt: now, deletedAt: now };
    },
    /** განრიგის ერთი სტრიქონის ცვლები: [{ from, to }] */
    parts(p) {
      const out = [];
      for (let t = toMin(p.from); t + p.len <= toMin(p.to); t += p.len) out.push({ from: fromMin(t), to: fromMin(t + p.len) });
      return out;
    },
  };

  const cleanIds = (doc, ids) => {
    const known = new Set(doc.members.map((m) => m.id));
    const out = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => known.has(id)))];
    if (out.length > MAX_PER_SLOT) fail(_t('ერთ ცვლაში მაქსიმუმ {n} ადამიანია', { n: MAX_PER_SLOT }));
    return out;
  };

  const slots = {
    create(doc, body, ctx) {
      ctx = makeCtx(ctx);
      const date = validDate(body && body.date);
      if (!date) fail(_t('თარიღი არასწორია'));
      const s = { id: ctx.uuid(), date, ...cleanTimes(body), memberIds: cleanIds(doc, body.memberIds), notes: str(body.notes, 200), updatedAt: ctx.now() };
      if (live(doc.slots).some((x) => x.date === s.date && x.from === s.from)) fail(_t('ასეთი ცვლა ამ დღეს უკვე არის'));
      doc.slots.push(s);
      return s;
    },
    update(doc, id, body, ctx) {
      ctx = makeCtx(ctx);
      const s = need(doc.slots, id, _t('ცვლა ვერ მოიძებნა'));
      const b = body || {};
      const date = b.date !== undefined ? validDate(b.date) : s.date;
      if (!date) fail(_t('თარიღი არასწორია'));
      const next = { date, ...cleanTimes(b, s) };
      // მოწმდება მხოლოდ დღის ან დროის შეცვლისას: ადამიანების ჩაწერას ძველი ორმაგი ცვლა არ უნდა ბლოკავდეს
      const moved = next.date !== s.date || next.from !== s.from;
      if (moved && live(doc.slots).some((x) => x.id !== id && x.date === next.date && x.from === next.from)) fail(_t('ასეთი ცვლა ამ დღეს უკვე არის'));
      Object.assign(s, next, {
        memberIds: b.memberIds !== undefined ? cleanIds(doc, b.memberIds) : s.memberIds,
        notes: b.notes !== undefined ? str(b.notes, 200) : s.notes,
        updatedAt: ctx.now(),
      });
      return s;
    },
    remove(doc, id, ctx) {
      ctx = makeCtx(ctx);
      const i = doc.slots.findIndex((x) => x.id === id && !x.deletedAt);
      if (i < 0) fail(_t('ცვლა ვერ მოიძებნა'));
      const now = ctx.now();
      doc.slots[i] = { id, updatedAt: now, deletedAt: now };
    },
  };

  /* ---------------- თვე ---------------- */
  const monthKey = (year, month) => `${year}-${pad(month)}`;
  const daysIn = (year, month) => new Date(year, month, 0).getDate();
  /** 1 = ორშაბათი … 7 = კვირა */
  const weekdayOf = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).getDay() || 7;
  };

  /* ---------------- პერიოდი: { from, to } (ორივე თარიღი შედის) ----------------
   * ქვემოთ ყველა ფუნქცია, რომელსაც (doc, year, month) აქვს, year-ის ადგილას პერიოდსაც იღებს: f(doc, { from, to }). */
  const dayNum = (iso) => Math.round(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000);
  const addDays = (iso, n) => {
    const d = new Date((dayNum(iso) + n) * 86400000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  };
  const monthRange = (year, month) => ({ from: `${monthKey(year, month)}-01`, to: `${monthKey(year, month)}-${pad(daysIn(year, month))}` });
  const rangeOf = (a, b) => (isObj(a) ? a : monthRange(a, b));
  const isMonthRange = (r) => r.from.endsWith('-01') && r.to === monthRange(Number(r.from.slice(0, 4)), Number(r.from.slice(5, 7))).to;

  /** პერიოდი, რომელშიც ეს თარიღი ხვდება: კალენდარული თვე ან rules.period კვირა, ათვლით rules.anchor-იდან. */
  function periodRange(rules, date) {
    const r = cleanRules(rules);
    if (!r.period) return monthRange(Number(date.slice(0, 4)), Number(date.slice(5, 7)));
    const len = r.period * 7;
    const anchor = r.anchor || EPOCH;
    const from = addDays(anchor, Math.floor((dayNum(date) - dayNum(anchor)) / len) * len);
    return { from, to: addDays(from, len - 1) };
  }

  /** წინა (dir = -1) ან შემდეგი (dir = 1) პერიოდი. */
  function shiftRange(rules, range, dir) {
    const r = cleanRules(rules);
    if (r.period) return periodRange(r, addDays(periodRange(r, range.from).from, dir * r.period * 7));
    const d = new Date(Date.UTC(Number(range.from.slice(0, 4)), Number(range.from.slice(5, 7)) - 1 + dir, 1));
    return monthRange(d.getUTCFullYear(), d.getUTCMonth() + 1);
  }

  /** „დეკემბერი 2026“ ან „30 ნოემბერი – 10 იანვარი 2027“ */
  function rangeTitle(a, b) {
    const r = rangeOf(a, b);
    const part = (iso) => ({ d: Number(iso.slice(8, 10)), mm: iso.slice(5, 7), m: monthName(Number(iso.slice(5, 7))) });
    if (isMonthRange(r)) return `${part(r.from).m} ${r.from.slice(0, 4)}`;
    const x = part(r.from);
    const y = part(r.to);
    return _t('{d1} {m1} – {d2} {m2} {y}', { d1: x.d, mm1: x.mm, m1: x.m, d2: y.d, mm2: y.mm, m2: y.m, y: r.to.slice(0, 4) });
  }
  /** ფაილის სახელისთვის: „2026-12“ ან „2026-11-30_2027-01-10“ */
  const rangeKey = (a, b) => {
    const r = rangeOf(a, b);
    return isMonthRange(r) ? r.from.slice(0, 7) : `${r.from}_${r.to}`;
  };

  function monthSlots(doc, year, month) {
    const r = rangeOf(year, month);
    return live(doc.slots)
      .filter((s) => s.date >= r.from && s.date <= r.to)
      .sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from));
  }

  /** პერიოდის შევსება კვირის განრიგით: ემატება მხოლოდ ის, რაც ჯერ არ არის. აბრუნებს დამატებული ცვლების რაოდენობას.
   *  ctx.today: გასულ დღეებში აღარაფერი ემატება. */
  function fillMonth(doc, year, month, ctx) {
    const today = (ctx && ctx.today) || '';
    ctx = makeCtx(ctx);
    const r = rangeOf(year, month);
    const pats = live(doc.pattern);
    if (!pats.length) fail(_t('ჯერ კვირის განრიგი დაამატეთ'));
    const have = new Set(live(doc.slots).map((s) => `${s.date}|${s.from}`));
    let added = 0;
    for (let date = r.from; date <= r.to; date = addDays(date, 1)) {
      if (date < today) continue;
      const wd = weekdayOf(date);
      for (const p of pats) {
        if (p.weekday !== wd) continue;
        for (const part of pattern.parts(p)) {
          if (have.has(`${date}|${part.from}`)) continue;
          doc.slots.push({ id: ctx.uuid(), date, from: part.from, to: part.to, who: p.who, count: p.count, memberIds: [], notes: '', updatedAt: ctx.now() });
          added++;
        }
      }
    }
    return added;
  }

  /* ---------------- დამტკიცებული ცხრილი ----------------
   * ასლი, რომელსაც დანარჩენები ხედავენ: ცვლები და ჩაწერილების სახელები (სიიდან წაშლილის სახელიც რჩება).
   * ასლს თავად აქვს members და slots, ამიტომ columns / monthSheet / monthText მასზეც მუშაობს. */
  function approvedDraft(doc, range) {
    const slots = monthSlots(doc, range).map(({ updatedAt, deletedAt, by, ...s }) => s);
    const used = new Set(slots.flatMap((s) => s.memberIds));
    const members = doc.members.filter((m) => used.has(m.id)).map((m) => ({ id: m.id, name: m.name, gender: m.gender }));
    return { from: range.from, to: range.to, members, slots };
  }
  const approvedList = (doc) => live(doc.approved).sort((a, b) => a.from.localeCompare(b.from));
  const crosses = (a, b) => a.from <= b.to && b.from <= a.to;
  const drop = (doc, id, now) => {
    const i = doc.approved.findIndex((x) => x.id === id && !x.deletedAt);
    if (i >= 0) doc.approved[i] = { id, updatedAt: now, deletedAt: now };
    return i >= 0;
  };
  /** პერიოდის დამტკიცება: იმავე დღეების წინა ასლი ახლით იცვლება. */
  function approve(doc, range, by, ctx) {
    ctx = makeCtx(ctx);
    const now = ctx.now();
    const draft = approvedDraft(doc, range);
    if (!draft.slots.length) fail(_t('ამ პერიოდში ცვლები არ არის.'));
    const id = `ap-${range.from}`;
    for (const x of approvedList(doc)) if (x.id !== id && crosses(x, range)) drop(doc, x.id, now);
    const item = { id, updatedAt: now, ...draft, at: now, by: str(by, 120) };
    const i = doc.approved.findIndex((x) => x.id === id);
    if (i >= 0) doc.approved[i] = item;
    else doc.approved.push(item);
    for (const x of approvedList(doc).slice(0, -MAX_APPROVED)) drop(doc, x.id, now);
    return item;
  }
  function unapprove(doc, id, ctx) {
    if (!drop(doc, id, makeCtx(ctx).now())) fail(_t('დამტკიცებული ცხრილი ვერ მოიძებნა'));
  }
  /** { state: 'none' | 'changed' | 'ok', item } — ახლანდელი პერიოდი დამტკიცებულთან შედარებით. */
  function approvedStatus(doc, range) {
    const item = approvedList(doc).find((x) => crosses(x, range)) || null;
    const key = (x) => {
      const slots = x.slots.map((s) => [s.date, s.from, s.to, s.who, s.count, s.notes || '', s.memberIds]).sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
      const people = x.members.map((m) => [m.id, m.name, m.gender]).sort((a, b) => a[0].localeCompare(b[0]));
      return JSON.stringify([x.from, x.to, slots, people]);
    };
    return { state: !item ? 'none' : key(item) === key(approvedDraft(doc, range)) ? 'ok' : 'changed', item };
  }

  /** პერიოდის ცვლები, რომლებსაც გასუფთავება ან წაშლა ეხება. ctx.today: გასული დღეები არ იცვლება — ვინ იდგა, ისტორიაა. */
  const aheadSlots = (doc, year, month, ctx) => monthSlots(doc, year, month).filter((s) => !(ctx && ctx.today) || s.date >= ctx.today);

  /** თვის ცარიელი ცვლების წაშლა (სადაც არავინ წერია). აბრუნებს წაშლილების რაოდენობას. */
  function clearEmpty(doc, year, month, ctx) {
    return dropSlots(doc, aheadSlots(doc, year, month, ctx).filter((s) => !s.memberIds.length), ctx);
  }

  /** პერიოდის ყველა ცვლის წაშლა, ჩაწერილ ხალხთან ერთად (კვირის განრიგი რჩება). აბრუნებს წაშლილების რაოდენობას. */
  function clearAll(doc, year, month, ctx) {
    return dropSlots(doc, aheadSlots(doc, year, month, ctx), ctx);
  }

  function dropSlots(doc, list, ctx) {
    const now = makeCtx(ctx).now();
    for (const s of list) doc.slots[doc.slots.indexOf(s)] = { id: s.id, updatedAt: now, deletedAt: now };
    return list.length;
  }

  /** თვის ყველა ცვლიდან ადამიანების ამოშლა (ცვლები რჩება). აბრუნებს გასუფთავებულების რაოდენობას. */
  function clearAssigned(doc, year, month, ctx) {
    const list = aheadSlots(doc, year, month, ctx);
    ctx = makeCtx(ctx);
    let n = 0;
    for (const s of list) {
      if (!s.memberIds.length) continue;
      s.memberIds = [];
      s.updatedAt = ctx.now();
      n++;
    }
    return n;
  }

  /** რამდენჯერ არის თითოეული მაუწყებელი ჩაწერილი ამ პერიოდში: Map(id → n). */
  function memberCounts(doc, year, month) {
    const out = new Map();
    for (const s of monthSlots(doc, year, month)) for (const id of s.memberIds) out.set(id, (out.get(id) || 0) + 1);
    return out;
  }

  /** ერთ დღეს, გადაფარულ დროს ორ ცვლაში ჩაწერილი ადამიანები: [{ memberId, date, a: slotId, b: slotId }]. */
  function clashes(doc, year, month) {
    const out = [];
    const list = monthSlots(doc, year, month);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.date !== b.date) break;
        if (!overlap(a, b)) continue;
        for (const id of a.memberIds) if (b.memberIds.includes(id)) out.push({ memberId: id, date: a.date, a: a.id, b: b.id });
      }
    }
    return out;
  }

  /* ---------------- სვეტები: ერთი კვირის დღე — ერთი სვეტი (ეკრანი, ბეჭდვა, Excel) ---------------- */
  const partKey = (s) => `${weekdayOf(s.date)}|${s.who}`;

  /** თვის ნაწილები ასარჩევად ბეჭდვამდე: [{ key, weekday, who, slots }] — კვირის დღე × ვინ მონაწილეობს. */
  function parts(doc, year, month) {
    const map = new Map();
    for (const s of monthSlots(doc, year, month)) {
      const key = partKey(s);
      if (!map.has(key)) map.set(key, { key, weekday: weekdayOf(s.date), who: s.who, slots: 0 });
      map.get(key).slots++;
    }
    return [...map.values()].sort((a, b) => a.weekday - b.weekday || a.who.localeCompare(b.who));
  }

  /** [{ weekday, days: [{ date, slots }] }]; keys (არჩევითი) — მხოლოდ ეს ნაწილები (parts().key). */
  function columns(doc, year, month, keys) {
    const only = keys ? new Set(keys) : null;
    const cols = new Map();
    for (const s of monthSlots(doc, year, month)) {
      if (only && !only.has(partKey(s))) continue;
      const wd = weekdayOf(s.date);
      if (!cols.has(wd)) cols.set(wd, { weekday: wd, days: [] });
      const col = cols.get(wd);
      let day = col.days[col.days.length - 1];
      if (!day || day.date !== s.date) col.days.push((day = { date: s.date, slots: [] }));
      day.slots.push(s);
    }
    return [...cols.values()].sort((a, b) => a.weekday - b.weekday);
  }

  const dayTitle = (iso) => _t('{d} {month} ({weekday})', { d: Number(iso.slice(8, 10)), mm: iso.slice(5, 7), month: monthName(Number(iso.slice(5, 7))), weekday: dayName(weekdayOf(iso)) });

  /** Excel-ის ფურცელი (Ubnebi.xlsx.build-ისთვის): სვეტებად კვირის დღეები; სახელის წინ წერტილია: ძმა ლურჯი, და წითელი. */
  function monthSheet(doc, year, month, keys) {
    const cols = columns(doc, year, month, keys);
    const by = new Map(doc.members.map((m) => [m.id, m]));
    const rows = [];
    const merges = [];
    const widths = [];
    const put = (r, c, cell) => {
      while (rows.length <= r) rows.push([]);
      rows[r][c] = cell;
    };
    put(0, 0, { v: `${_t('სტენდის განრიგი')} — ${rangeTitle(year, month)}${doc.congregationName ? ` · ${doc.congregationName}` : ''}`, s: 'title' });
    let c0 = 0;
    for (const col of cols) {
      const people = Math.max(2, ...col.days.flatMap((d) => d.slots.map((s) => Math.max(s.count, s.memberIds.length))));
      const width = 1 + people;
      widths[c0] = 14;
      for (let i = 1; i < width; i++) widths[c0 + i] = 24;
      widths[c0 + width] = 3;
      let r = 2;
      for (const d of col.days) {
        for (let i = 0; i < width; i++) put(r, c0 + i, { v: i ? '' : dayTitle(d.date), s: 'head' });
        merges.push(`${colLetter(c0)}${r + 1}:${colLetter(c0 + width - 1)}${r + 1}`);
        r++;
        for (const s of d.slots) {
          const who = s.memberIds.map((id) => by.get(id));
          put(r, c0, { v: `${s.from} - ${s.to}`, s: 'time' });
          // ფერი მხოლოდ სახელის წერტილზეა; ცვლაზე მეტი ადგილი — ნაცრისფერი
          for (let i = 0; i < people; i++) {
            const m = who[i];
            const name = i < s.memberIds.length ? (m ? m.name : _t('(სიაში აღარ არის)')) : '';
            put(r, c0 + 1 + i, { v: name, s: name ? (m && m.gender) || 'x' : i < s.count ? 'plain' : 'na' });
          }
          r++;
        }
        r++;
      }
      c0 += width + 1;
    }
    // სათაური მთელ სიგანეზე: ერთ ვიწრო უჯრაში იჭრება
    if (c0) merges.push(`A1:${colLetter(c0 - 2)}1`);
    return { name: rangeTitle(year, month), cols: widths.map((w) => w || 10), rows, merges, landscape: cols.length > 2 };
  }

  /** გვარით დალაგება (ოჯახები ერთად): ბოლო სიტყვა, მერე მთელი სახელი. */
  const bySurname = (a, b) => {
    const last = (n) => n.trim().split(/\s+/).pop();
    return last(a.name).localeCompare(last(b.name)) || a.name.localeCompare(b.name);
  };

  /**
   * ჯგუფის სახელი ისე, როგორც ხალხი იცნობს: ზედამხედველის გვარი. ორ ჯგუფს ერთი გვარი თუ შეხვდა — სახელიც და გვარიც;
   * ზედამხედველი თუ მითითებული არ არის — ჯგუფის საკუთარი სახელი. → Map(id → სახელი)
   */
  function groupNames(groups, members) {
    const by = new Map((members || []).map((m) => [m.id, String(m.name || '').trim()]));
    const rows = (groups || []).map((g) => ({ id: g.id, own: g.name, full: by.get(g.overseerId) || '' }));
    const last = (n) => n.split(/\s+/).pop();
    const lone = (n, of) => rows.filter((r) => (r.full ? of(r.full) : r.own) === n).length === 1;
    return new Map(
      rows.map((r) => {
        if (!r.full) return [r.id, r.own];
        const s = last(r.full);
        return [r.id, lone(s, last) ? s : lone(r.full, (n) => n) ? r.full : `${s} · ${r.own}`];
      })
    );
  }
  /** იგივე ჯგუფები ხალხისთვის ნაცნობი სახელით (ფაილებისთვის, სადაც ზედამხედველის ვინაობა არ წერია). */
  const namedGroups = (groups, members) => {
    const names = groupNames(groups, members);
    return (groups || []).map((g) => ({ ...g, name: names.get(g.id) }));
  };

  /** სამქადაგებლო ჯგუფების დაფა: [{ id, name (ზედამხედველის გვარი), overseer (სახელი და გვარი), times: [{ weekday, time }], members: [member] }] + ბოლოს ჯგუფის გარეშე დარჩენილები (id ''). მხოლოდ აქტიურები. */
  function groupBoard(groups, members) {
    const act = members || [];
    const ids = new Set((groups || []).map((g) => g.id));
    // ჯერ ზედამხედველი, მერე ძმები, დები და ბოლოს ვისაც არ უწერია (როგორც ანგარიშებში); შიგნით — გვარით
    const order = (overseerId) => {
      const rank = (m) => (overseerId && m.id === overseerId ? 0 : m.gender === 'm' ? 1 : m.gender === 'f' ? 2 : 3);
      return (a, b) => rank(a) - rank(b) || bySurname(a, b);
    };
    const names = groupNames(groups, members);
    const full = new Map(act.map((m) => [m.id, m.name]));
    const out = (groups || []).map((g) => ({ id: g.id, name: names.get(g.id), overseer: full.get(g.overseerId) || '', times: g.meetings || [], members: act.filter((m) => m.groupId === g.id).sort(order(g.overseerId)) }));
    const loose = act.filter((m) => !ids.has(m.groupId)).sort(order(''));
    if (loose.length) out.push({ id: '', name: _t('ჯგუფის გარეშე'), times: [], members: loose });
    return out;
  }
  const headTimes = (g) => g.times.map((t) => `${dayName(t.weekday)} ${t.time}`);
  /** ფურცელზე მხოლოდ დრო წერია: ზედამხედველი ისედაც პირველია სიაში. დროის გარეშე — ჯგუფის სახელი, რომ სათაური ცარიელი არ დარჩეს */
  const headParts = (g) => (g.times.length ? headTimes(g) : [g.overseer || g.name]);
  /** სვეტის სათაური დასაბეჭდ ფურცელზე */
  const groupHead = (g) => headParts(g).join(' · ');
  /** სვეტის სათაური რედაქტირებისას: ვისი ჯგუფია და დრო */
  const groupHeadFull = (g) => [g.overseer || g.name, ...headTimes(g)].join(' · ');

  /** 0 → A, 26 → AA */
  const colLetter = (i) => {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };

  /** A4-ის დასაბეჭდი სიგანე სვეტის სიმბოლოებში და სიმაღლე pt-ში (ველებს გარეთ, 100%-ზე) */
  const A4 = { portrait: { w: 100, h: 765 }, landscape: { w: 145, h: 520 } };

  /** სვეტის სიგანე, რომ ყველაზე გრძელი ტექსტი ერთ სტრიქონში ჩაეტიოს (ქართული ასო ციფრზე განიერია) */
  const fitCol = (texts, min, max) => Math.max(min, Math.min(max, Math.ceil(Math.max(0, ...texts.map((t) => String(t || '').length)) * 1.2 + 2)));

  /**
   * ჯგუფების Excel-ის ფურცელი, ერთი A4: თითო ჯგუფი — სვეტი; ზემოთ შეხვედრის დრო, პირველი სახელი ზედამხედველია.
   * ფურცლის მობრუნება და ჯგუფების რიგები (ბევრი ჯგუფი ორ-სამ რიგად) ისე ირჩევა, რომ სახელები რაც შეიძლება მსხვილად დაიბეჭდოს.
   */
  function groupsSheet(groups, members, title) {
    return boardSheet(groupBoard(groups, members), title);
  }
  /** იგივე უკვე დალაგებული დაფიდან — სახელების რიგი აღარ იცვლება */
  function boardSheet(board, title) {
    const heads = board.map(headParts);
    const n = board.length || 1;
    const colW = fitCol(board.flatMap((g) => g.members.map((m) => m.name)), 20, 44);
    // სათაური ვიწრო სვეტში ორ სტრიქონად იკეცება — ერთი სტრიქონი მარაგად
    const headH = 15.5 * (Math.max(1, ...heads.map((h) => h.length)) + 1);
    const [TITLE, GAP, ROW] = [28, 10, 16];
    const plans = [];
    for (let bands = 1; bands <= Math.min(3, n); bands++) {
      const per = Math.ceil(n / bands);
      const parts = [];
      for (let i = 0; i < n; i += per) parts.push({ from: i, max: Math.max(0, ...board.slice(i, i + per).map((g) => g.members.length)) });
      const fixed = TITLE + parts.length * headH + (parts.length - 1) * GAP;
      const names = parts.reduce((sum, p) => sum + p.max, 0);
      for (const side of ['portrait', 'landscape']) plans.push({ per, parts, fixed, names, side, scale: Math.min(1, A4[side].w / (per * colW), A4[side].h / (fixed + names * ROW)) });
    }
    const plan = plans.reduce((best, p) => (p.scale > best.scale + 0.01 ? p : best));
    const page = A4[plan.side];
    const rowH = Math.max(ROW, Math.min(24, Math.floor((page.h - plan.fixed) / Math.max(1, plan.names))));
    const rows = [[{ v: title || _t('სამქადაგებლო ჯგუფები'), s: 'ctitle' }]];
    const heights = { 0: TITLE };
    const put = (row, h) => {
      heights[rows.length] = h;
      rows.push(row);
    };
    plan.parts.forEach((p, i) => {
      const band = board.slice(p.from, p.from + plan.per);
      if (i) put([], GAP);
      put(band.map((g, k) => ({ v: heads[p.from + k].join('\n'), s: g.id ? 'green' : 'head' })), headH);
      for (let r = 0; r < p.max; r++) put(band.map((g) => ({ v: g.members[r] ? g.members[r].name : '', s: 'plain' })), rowH);
    });
    return {
      name: _t('სამქადაგებლო ჯგუფები'),
      cols: Array.from({ length: plan.per }, () => Math.max(colW, Math.min(48, Math.floor(page.w / plan.per)))),
      rows,
      merges: plan.per > 1 ? [`A1:${colLetter(plan.per - 1)}1`] : [],
      heights,
      landscape: plan.side === 'landscape',
      onePage: true,
    };
  }

  /**
   * მაუწყებლების სიის Excel-ის ფურცელი: სიგანე A4-ზე ეტევა, სათაური ყოველ გვერდზე მეორდება.
   * list = [{ name, gender, group, phone, email, pioneer, active, terrs: [{ number }] }]
   */
  function membersSheet(list, title) {
    const mail = list.some((x) => x.email);
    const cols = [
      [_t('სახელი'), fitCol(list.map((x) => x.name), 24, 44), (x) => x.name],
      [_t('ჯგუფი'), fitCol(list.map((x) => x.group), 14, 36), (x) => x.group],
      [_t('ტელეფონი'), fitCol(list.map((x) => x.phone), 16, 34), (x) => x.phone],
      ...(mail ? [[_t('ელფოსტა'), fitCol(list.map((x) => x.email), 20, 40), (x) => x.email]] : []),
      [_t('ძმა / და'), 9, (x) => (x.gender === 'm' ? _t('ძმა') : x.gender === 'f' ? _t('და') : ''), 'time'],
      [_t('პიონერი'), 10, (x) => (x.pioneer ? _t('დიახ') : ''), 'time'],
      [_t('სტენდი'), 9, (x) => (x.active ? _t('დგას') : ''), 'time'],
      [_t('უბანი'), 12, (x) => (x.terrs || []).map((t) => `№${t.number}`).join(', '), 'time'],
    ];
    return {
      name: _t('მაუწყებლები'),
      cols: cols.map((c) => c[1]),
      rows: [[{ v: title || _t('მაუწყებლები'), s: 'ctitle' }], cols.map((c) => ({ v: c[0], s: 'head' })), ...list.map((x) => cols.map((c) => ({ v: c[2](x) || '', s: c[3] || 'plain' })))],
      merges: [`A1:${colLetter(cols.length - 1)}1`],
      heights: { 0: 26, 1: 20 },
      landscape: mail,
      titleRows: 2,
    };
  }

  /* ---------------- ვინ რომელ ცვლას ერგება ---------------- */
  /** მაუწყებლის ჯგუფის შეხვედრა ამ ცვლას ემთხვევა? (ცვლამდე ან ცვლის შემდეგ rules.gap წუთში იწყება) */
  function groupClash(doc, slot, member) {
    const gap = cleanRules(doc.rules).gap;
    if (!gap || !member.groupId) return false;
    const g = (doc.groups || []).find((x) => x.id === member.groupId);
    if (!g) return false;
    const wd = weekdayOf(slot.date);
    const lo = toMin(slot.from) - gap;
    const hi = toMin(slot.to) + gap;
    return g.meetings.some((mt) => mt.weekday === wd && toMin(mt.time) >= lo && toMin(mt.time) <= hi);
  }

  /** რატომ არ ერგება მაუწყებელი ცვლას: '' (ერგება) | 'inactive' | 'pioneer' | 'group' | 'busy'. */
  function whyNot(doc, slot, member) {
    if (!member.active) return 'inactive';
    if (slot.who === 'pioneers' && !member.pioneer) return 'pioneer';
    if (groupClash(doc, slot, member)) return 'group';
    if (live(doc.slots).some((o) => o.id !== slot.id && o.date === slot.date && overlap(o, slot) && o.memberIds.includes(member.id))) return 'busy';
    return '';
  }

  /** ვინც ცვლაში წერია და ნამდვილად გამოვა: წაშლილი ან „სტენდზე არ დგას“ ადამიანი ადგილს აღარ იკავებს.
      უკვე გასულ დღეს (today-მდე) ისტორია რჩება — ყველა ჩაწერილი ითვლება. */
  function serving(doc, slot, today) {
    if (today && slot.date < today) return slot.memberIds;
    const ok = new Set(doc.members.filter((m) => m.active).map((m) => m.id));
    return slot.memberIds.filter((id) => ok.has(id));
  }
  const isShort = (doc, slot, today) => serving(doc, slot, today).length < (slot.count || 1);
  /** მაუწყებლის მომავალი ცვლები (დღეიდან), თარიღით დალაგებული. */
  const upcoming = (doc, memberId, today) =>
    live(doc.slots)
      .filter((s) => s.date >= today && s.memberIds.includes(memberId))
      .sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from));

  const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  /**
   * თვის ავტომატური განაწილება. ავსებს მხოლოდ იმ ცვლებს, სადაც ადგილია — ხელით ჩაწერილი არ იცვლება.
   * წესები: ცვლის „ვინ“ (ყველა / მხოლოდ პიონერები), ჯგუფის შეხვედრის დრო, ერთ დროს ორ ცვლაში არა,
   * თანაბარი რაოდენობა, იმავე დღეს მეორედ მხოლოდ უკიდურეს შემთხვევაში, შერეული წყვილების წილი (rules.mixed: 0 — მკაცრად
   * ცალ-ცალკე; პროცენტი — პერიოდის ცვლების დაახლოებით ამდენი ნაწილი შერეულია, ხელით ჩაწერილის ჩათვლით, და თუ შესაფერისი
   * ადამიანი არ არის, ცვლა მაინც ივსება),
   * ადრე ერთად ნამსახურები წყვილი — ბოლოს. o.today: ამ დღიდან წაშლილის ან აღარ მდგომის ადგილი თავისუფალია და
   * სხვით ივსება, გასული დღეები კი არ იცვლება. აბრუნებს { filled, short }.
   */
  function autoAssign(doc, year, month, opts) {
    const o = opts || {};
    const ctx = makeCtx(o.ctx);
    const rng = o.rng || Math.random;
    const rules = cleanRules(doc.rules);
    const list = monthSlots(doc, year, month);
    if (!list.length) fail(_t('ჯერ ცვლები შექმენით'));
    const byMember = new Map(doc.members.map((m) => [m.id, m]));
    const pairs = new Map();
    const hist = new Map();
    for (const s of live(doc.slots)) {
      s.memberIds.forEach((a, i) => {
        hist.set(a, (hist.get(a) || 0) + 1);
        for (const b of s.memberIds.slice(i + 1)) pairs.set(pairKey(a, b), (pairs.get(pairKey(a, b)) || 0) + 1);
      });
    }
    const load = memberCounts(doc, year, month);
    const onDay = new Map();
    for (const s of list) for (const id of s.memberIds) onDay.set(`${s.date}|${id}`, true);
    const differ = (a, b) => !!a.gender && !!b.gender && a.gender !== b.gender;
    const mixes = (a, b) => rules.mixed === 0 && differ(a, b);
    const share = rules.mixed > 0 ? rules.mixed / 100 : 0;
    const isMixed = (ids) => {
      const g = new Set(ids.map((id) => (byMember.get(id) || {}).gender));
      return g.has('m') && g.has('f');
    };
    const peopleOf = (s) => (o.today ? serving(doc, s, o.today) : s.memberIds);
    const untouched = (s) => (o.today && s.date < o.today) || peopleOf(s).length >= (s.count || 2);
    // წილი მთელ პერიოდზე ითვლება: უკვე შევსებული ცვლებიც შედის
    let paired = 0;
    let mixedN = 0;
    const tally = (ids) => {
      if (ids.length < 2) return;
      paired++;
      if (isMixed(ids)) mixedN++;
    };
    if (share) for (const s of list) if (untouched(s)) tally(s.memberIds);
    let filled = 0;
    let short = 0;
    // ჯერ პიონერების ცვლები: იქ არჩევანი ვიწროა, დანარჩენი ცვლები კი მერე დატვირთვას ათანაბრებს
    const order = [...list.filter((s) => s.who === 'pioneers'), ...list.filter((s) => s.who !== 'pioneers')];
    for (const s of order) {
      if (o.today && s.date < o.today) continue; // გასულ დღეს ხალხი აღარ ემატება
      const want = s.count || 2;
      const here = o.today ? serving(doc, s, o.today) : s.memberIds;
      if (here.length >= want) continue;
      const ids = [...here];
      const fits = doc.members.filter((m) => !ids.includes(m.id) && !whyNot(doc, s, m));
      const wantMixed = share > 0 && Math.round(share * (paired + 1)) > mixedN;
      while (ids.length < want) {
        const cur = ids.map((id) => byMember.get(id)).filter(Boolean);
        let best = null;
        let bestScore = Infinity;
        for (const m of fits) {
          if (ids.includes(m.id) || cur.some((c) => mixes(c, m))) continue;
          let score = (load.get(m.id) || 0) * 10 + (onDay.has(`${s.date}|${m.id}`) ? 25 : 0) + (hist.get(m.id) || 0) * 0.05 + rng();
          for (const c of cur) score += (pairs.get(pairKey(c.id, m.id)) || 0) * 8;
          // წილი რბილი წესია: შეუფერებელი სქესი ბოლოს აირჩევა, მაგრამ ცვლა ცარიელი არ რჩება
          if (share && cur.length && m.gender) {
            const makes = cur.some((c) => differ(c, m));
            if (wantMixed ? !makes && ids.length === want - 1 && !isMixed(ids) : makes) score += 500;
          }
          // პირველი ადამიანი: მისი სქესის საკმარისი მეწყვილე უნდა არსებობდეს, თორემ ცვლა ნახევრად ცარიელი დარჩება
          if (!cur.length && fits.filter((x) => x.id !== m.id && !mixes(m, x)).length < want - 1) score += 1000;
          if (score < bestScore) {
            best = m;
            bestScore = score;
          }
        }
        if (!best) break;
        for (const c of cur) pairs.set(pairKey(c.id, best.id), (pairs.get(pairKey(c.id, best.id)) || 0) + 1);
        ids.push(best.id);
        load.set(best.id, (load.get(best.id) || 0) + 1);
        hist.set(best.id, (hist.get(best.id) || 0) + 1);
        onDay.set(`${s.date}|${best.id}`, true);
      }
      if (ids.length > here.length) {
        s.memberIds = ids;
        s.updatedAt = ctx.now();
        filled++;
      }
      if (ids.length < want) short++;
      if (share) tally(ids);
    }
    return { filled, short };
  }

  /** სახელი შესადარებლად: პატარა ასოებით, სასვენი ნიშნების გარეშე, სიტყვები დალაგებული („ბერიძე გიორგი“ = „გიორგი ბერიძე“). */
  const nameKey = (n) =>
    String(n || '')
      .toLowerCase()
      .replace(/[.,;:'"()«»„“”-]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .sort()
      .join(' ');

  /** ორი სტრიქონის განსხვავება ასოებში (Levenshtein), lim-ზე მეტს აღარ ითვლის. */
  function editDist(a, b, lim) {
    if (Math.abs(a.length - b.length) > lim) return lim + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > lim) return lim + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  /**
   * სიაში ვერ ნაპოვნი სახელის მსგავსი მაუწყებლები (ჩასასწორებლად): ერთი-ორი ასოს სხვაობა, ან ერთის სიტყვები
   * მეორეში მთლიანად შედის („ნინო ბერიძე“ — „ნინო ბერიძე-კაპანაძე“). ყველაზე ახლო — პირველი; skip — გამოსატოვებელი გასაღებები.
   */
  function similar(name, members, limit, skip) {
    const key = nameKey(name);
    if (!key) return [];
    const words = key.split(' ');
    const lim = Math.max(1, Math.min(3, Math.floor(key.replace(/ /g, '').length / 5)));
    const out = [];
    for (const m of members || []) {
      const k = nameKey(m.name);
      if (!k || k === key || (skip && skip.has(k))) continue;
      const w = k.split(' ');
      const [small, big] = words.length <= w.length ? [words, w] : [w, words];
      let score = -1;
      if (small.length > 1 && small.every((x) => big.includes(x))) score = 0.5;
      else {
        const d = editDist(key, k, lim);
        if (d <= lim) score = d;
        else if (words.length === 1 && w.includes(words[0])) score = lim + 1; // მხოლოდ სახელი ან მხოლოდ გვარი
      }
      if (score >= 0) out.push({ m, score });
    }
    return out
      .sort((x, y) => x.score - y.score || x.m.name.localeCompare(y.m.name))
      .slice(0, limit || 3)
      .map((x) => x.m);
  }

  /**
   * ერთი ადამიანი სიაში ორჯერ (მხოლოდ აქტიურები, ერთნაირი სახელით):
   * [{ name, members: [member], groups: [ჯგუფის სახელი] }] — groups-ში ორი და მეტია, თუ ჩანაწერები სხვადასხვა ჯგუფშია.
   */
  function twice(members, groups) {
    const gname = groupNames(groups, members);
    const by = new Map();
    for (const m of members || []) {
      const k = nameKey(m.name);
      if (!k) continue;
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(m);
    }
    return [...by.values()]
      .filter((list) => list.length > 1)
      .map((list) => ({
        name: list[0].name,
        members: list,
        groups: [...new Set(list.map((m) => gname.get(m.groupId)).filter(Boolean))],
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** რა აკლია მაუწყებლების სიას განაწილებისთვის: { noGroup: [member], noGender: [member], twice: [ორჯერ ჩაწერილი] } (მხოლოდ აქტიურები). */
  function gaps(doc) {
    const groupIds = new Set((doc.groups || []).map((g) => g.id));
    const act = doc.members.filter((m) => m.active);
    return { noGroup: act.filter((m) => !groupIds.has(m.groupId)), noGender: act.filter((m) => !m.gender), twice: twice(doc.members, doc.groups) };
  }

  /* ---------------- მაუწყებლების სარკე ---------------- */
  /** მთავარი პროგრამის წევრები და ჯგუფები → სარკე. აბრუნებს true-ს, თუ რამე შეიცვალა. */
  function mirrorMembers(doc, members, congregationName, groups) {
    const next = (members || [])
      .map(cleanMember)
      .filter(Boolean)
      .sort((a, b) => a.id.localeCompare(b.id));
    const name = str(congregationName, 120);
    const prev = [...doc.members].sort((a, b) => a.id.localeCompare(b.id));
    const nextGroups = groups === undefined ? null : cleanGroups(groups).sort((a, b) => a.id.localeCompare(b.id));
    const prevGroups = [...(doc.groups || [])].sort((a, b) => a.id.localeCompare(b.id));
    if (
      JSON.stringify(prev) === JSON.stringify(next) &&
      (congregationName === undefined || doc.congregationName === name) &&
      (!nextGroups || JSON.stringify(prevGroups) === JSON.stringify(nextGroups))
    )
      return false;
    doc.members = next;
    if (congregationName !== undefined) doc.congregationName = name;
    if (nextGroups) doc.groups = nextGroups;
    return true;
  }

  /** ცვლილების დრო: წინაზე ყოველთვის გვიანი (სხვა მოწყობილობის წინ წასული საათი შესწორებას არ უნდა ფარავდეს). */
  function stampAfter(prev, now) {
    const t = now || new Date().toISOString();
    const p = prev && prev >= t ? Date.parse(prev) : NaN;
    return Number.isFinite(p) ? new Date(p + 1).toISOString() : t;
  }
  /** ცვლილების შემდეგ: შეცვლილი ჩანაწერების დრო წინა ვერსიისაზე გვიანია. */
  function restamp(before, doc) {
    for (const col of COLLECTIONS) {
      const old = new Map(before[col].map((x) => [x.id, x]));
      for (const x of doc[col]) {
        const o = old.get(x.id);
        if (o && (o.updatedAt || '') >= (x.updatedAt || '') && JSON.stringify(o) !== JSON.stringify(x)) x.updatedAt = stampAfter(o.updatedAt, x.updatedAt);
      }
    }
    if (JSON.stringify(before.rules) !== JSON.stringify(doc.rules)) doc.rules.updatedAt = stampAfter(before.rules.updatedAt, doc.rules.updatedAt);
  }

  /** ვინ შეცვალა: ახალ და შეცვლილ ცვლებს ავტორი ეწერება, დანარჩენს ძველი რჩება. by — ელფოსტა ან '' (უცნობია).
   *  კვირის განრიგიდან შექმნილი ცარიელი ცვლა არავისია — ის ჯერ არავის შეუვსია. */
  function sign(before, doc, by) {
    const old = new Map(before.slots.map((x) => [x.id, x]));
    const key = (s) => JSON.stringify([s.date, s.from, s.to, s.who, s.count, s.memberIds, s.notes || '']);
    for (const s of live(doc.slots)) {
      const o = old.get(s.id);
      const same = o && !o.deletedAt && key(o) === key(s);
      const blank = !o && !s.memberIds.length && !s.notes;
      const who = same ? o.by : blank ? '' : str(by, 120);
      if (who) s.by = who;
      else delete s.by;
    }
  }

  /**
   * ვის ნამუშევარია ეს პერიოდი. isMe(ელფოსტა) → მე ვარ თუ არა.
   * ითვლება შევსებული ცვლები (თუ არცერთია — ყველა).
   * other — სხვა ადამიანი, ვისაც ყველაზე მეტი აქვს და ჩემზე ნაკლები არა (ავტორი თუ არსად წერია — ვინც დაამტკიცა), ან '';
   * last — ბოლო ცნობილი ცვლილება { by, at } ან null; single — ყველა ერთი ადამიანისაა: მისი ელფოსტა, თორემ ''.
   */
  function authors(doc, range, isMe) {
    const slots = monthSlots(doc, range);
    const filled = slots.filter((s) => s.memberIds.length);
    const pool = filled.length ? filled : slots;
    const count = new Map();
    let mine = 0;
    let last = null;
    for (const s of slots) if (s.by && (!last || s.updatedAt > last.at)) last = { by: s.by, at: s.updatedAt };
    for (const s of pool) {
      if (s.by && isMe(s.by)) mine++;
      else if (s.by) count.set(s.by, (count.get(s.by) || 0) + 1);
    }
    const top = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    const appr = approvedList(doc).find((x) => crosses(x, range));
    const other = top ? (top[1] >= mine ? top[0] : '') : !mine && slots.length && appr && appr.by && !isMe(appr.by) ? appr.by : '';
    return { other, last, single: pool.length && pool.every((s) => s.by === pool[0].by) ? pool[0].by || '' : '' };
  }

  /** დღის ასლიდან აღდგენა: ასლის ჩანაწერები ბრუნდება (ახალი დროით, რომ შერწყმისას მოიგოს), ასლის შემდეგ შექმნილი რჩება. */
  function restore(doc, backup, now) {
    const b = normalize(backup);
    for (const col of COLLECTIONS) {
      for (const x of b[col]) {
        if (x.deletedAt) continue;
        const i = doc[col].findIndex((y) => y.id === x.id);
        const cur = i < 0 ? null : doc[col][i];
        if (cur && JSON.stringify({ ...cur, updatedAt: '' }) === JSON.stringify({ ...x, updatedAt: '' })) continue;
        const next = { ...x, updatedAt: stampAfter(cur && cur.updatedAt, now) };
        if (cur) doc[col][i] = next;
        else doc[col].push(next);
      }
    }
    doc.rules = { ...b.rules, updatedAt: stampAfter(doc.rules.updatedAt, now) };
  }

  /* ---------------- შერწყმა ----------------
     ჩანაწერების დონეზე: იგივე id-დან რჩება გვიან შეცვლილი (ტოლობისას — remote). წაშლილიც ჩანაწერია.
     o.base — ბოლოს სინქრონიზებული ასლი: ორმა ერთ ცვლაში სხვადასხვა ადამიანი თუ ჩაწერა (ან ამოშალა), ორივე ცვლილება რჩება.
     მაუწყებლებისა და ჯგუფების სარკე: membersFrom = 'local' (მთავარი პროგრამა — მისი სია სწორია) ან 'remote' (პასუხისმგებელი). */
  function merge(local, remote, opts) {
    const o = opts || {};
    const L = normalize(local);
    const R = normalize(remote);
    const out = empty();
    out.rev = Math.max(L.rev, R.rev);
    const fromLocal = o.membersFrom === 'local';
    out.members = fromLocal ? L.members : R.members;
    out.groups = fromLocal ? L.groups : R.groups;
    out.congregationName = fromLocal ? L.congregationName : R.congregationName || L.congregationName;
    // ძველი ვერსიის მოწყობილობა ფაილს mixed-ის გარეშე ინახავს და წილი „როგორც მოხვდება“-დ (-1) იკითხება. წესები თუ არ შეცვლილა
    // (დრო იგივეა), პროცენტი რჩება. remote აქ უკვე normalize-ით გავლილი მოდის, ამიტომ მოწმდება მნიშვნელობა და არა ველის არსებობა
    const lost = L.rules.updatedAt === R.rules.updatedAt && L.rules.mixed > 0 && R.rules.mixed === -1;
    out.rules = L.rules.updatedAt > R.rules.updatedAt || lost ? L.rules : R.rules;
    const news = offers.later(L.offers, R.offers);
    if (news) out.offers = news;
    const shared = board.later(R.board, L.board);
    if (shared) out.board = shared;
    const B = new Map(o.base ? normalize(o.base).slots.map((x) => [x.id, x]) : []);
    const sameIds = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
    const bothIds = (x, r) => {
      const b = B.get(x.id);
      if (!b || b.deletedAt || x.deletedAt || r.deletedAt) return null;
      if (sameIds(b.memberIds, x.memberIds) || sameIds(b.memberIds, r.memberIds) || sameIds(x.memberIds, r.memberIds)) return null;
      const drop = new Set(b.memberIds.filter((id) => !x.memberIds.includes(id) || !r.memberIds.includes(id)));
      return [...new Set([...r.memberIds, ...x.memberIds])].filter((id) => !drop.has(id)).slice(0, MAX_PER_SLOT);
    };
    const cutoff = o.now ? new Date(new Date(o.now).getTime() - TOMB_DAYS * 86400000).toISOString() : null;
    for (const col of COLLECTIONS) {
      const map = new Map(R[col].map((x) => [x.id, x]));
      for (const x of L[col]) {
        const r = map.get(x.id);
        const newer = !r || (x.updatedAt || '') > (r.updatedAt || '');
        const ids = r && col === 'slots' ? bothIds(x, r) : null;
        if (ids) {
          const top = newer ? x : r;
          const at = o.now && o.now > (top.updatedAt || '') ? o.now : stampAfter(top.updatedAt, top.updatedAt);
          map.set(x.id, { ...top, memberIds: ids, updatedAt: at });
          if (o.report && ids.length > top.count) o.report.push(x.id);
        } else if (newer) map.set(x.id, x);
      }
      out[col] = [...map.values()].filter((x) => !(x.deletedAt && cutoff && x.deletedAt < cutoff));
    }
    dedupeSlots(out, o.now);
    return out;
  }

  /**
   * ერთი დღისა და დროის ორი ცვლა (ორმა ადამიანმა სინქრონიზაციამდე ცალ-ცალკე შეავსო პერიოდი, თითო ცვლა სხვადასხვა id-ით):
   * რჩება ერთი — სადაც მეტი ადამიანი წერია, თანაბრობისას გვიან შეცვლილი, მერე id-ით (ყველა მოწყობილობაზე ერთი და იგივე);
   * მეორეში ჩაწერილები მასში გადადის, თვითონ კი წაშლილად ინიშნება. აბრუნებს გაერთიანებულების რაოდენობას.
   */
  function dedupeSlots(doc, now) {
    const groups = new Map();
    for (const s of live(doc.slots)) {
      const k = `${s.date}|${s.from}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    }
    let n = 0;
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      list.sort((a, b) => b.memberIds.length - a.memberIds.length || (b.updatedAt || '').localeCompare(a.updatedAt || '') || a.id.localeCompare(b.id));
      const keep = list[0];
      const at = now || new Date().toISOString();
      const ids = [...new Set(list.flatMap((s) => s.memberIds))].slice(0, MAX_PER_SLOT);
      if (ids.length !== keep.memberIds.length) doc.slots[doc.slots.indexOf(keep)] = { ...keep, memberIds: ids, updatedAt: at };
      for (const s of list.slice(1)) {
        doc.slots[doc.slots.indexOf(s)] = { id: s.id, updatedAt: at, deletedAt: at };
        n++;
      }
    }
    return n;
  }

  /** ორი დოკუმენტი შინაარსით ერთნაირია? (rev-ის გარეშე) */
  function same(a, b) {
    const strip = (d) => {
      const n = normalize(d);
      delete n.rev;
      for (const col of [...COLLECTIONS, 'members', 'groups']) n[col].sort((x, y) => x.id.localeCompare(y.id));
      return JSON.stringify(n);
    };
    return strip(a) === strip(b);
  }

  /* ---------------- ტექსტი (გასაგზავნად) ---------------- */
  const MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
  const DAYS = ['ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი', 'კვირა'];
  const DAYS_SHORT = ['ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ', 'კვ'];
  const monthName = (month) => _t(MONTHS[month - 1]);
  const dayName = (wd, short) => _t((short ? DAYS_SHORT : DAYS)[wd - 1]);
  const dm = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

  function names(doc, ids) {
    const m = new Map(doc.members.map((x) => [x.id, x.name]));
    return ids.map((id) => m.get(id) || _t('(სიაში აღარ არის)'));
  }
  function slotLine(doc, s, withNames) {
    const base = `${dayName(weekdayOf(s.date), true)} ${dm(s.date)} · ${s.from}–${s.to}`;
    if (!withNames) return base;
    return `${base}: ${s.memberIds.length ? names(doc, s.memberIds).join(', ') : '—'}`;
  }

  function monthText(doc, year, month, keys) {
    const head = _t('სტენდის ცხრილი — {period}', { period: rangeTitle(year, month) });
    const only = keys ? new Set(keys) : null;
    const list = monthSlots(doc, year, month).filter((s) => !only || only.has(partKey(s)));
    if (!list.length) return `${head}\n${_t('ამ პერიოდში ცვლები არ არის.')}`;
    return [doc.congregationName ? `${head} · ${doc.congregationName}` : head, '', ...list.map((s) => slotLine(doc, s, true))].join('\n');
  }

  /** ერთი მაუწყებლის ცვლები ამ პერიოდში (ვისთან ერთად არის — ფრჩხილებში). */
  function memberText(doc, memberId, year, month) {
    const me = doc.members.find((m) => m.id === memberId);
    const mine = monthSlots(doc, year, month).filter((s) => s.memberIds.includes(memberId));
    const head = _t('გამარჯობა, {name}! თქვენი სტენდის ცვლები — {period}:', { name: me ? me.name : '', period: rangeTitle(year, month) });
    if (!mine.length) return `${head}\n${_t('ამ პერიოდში ცვლები არ არის.')}`;
    const lines = mine.map((s) => {
      const others = names(doc, s.memberIds.filter((id) => id !== memberId));
      return slotLine(doc, s, false) + (others.length ? ` (${_t('თქვენთან ერთად: {names}', { names: others.join(', ') })})` : '');
    });
    return [head, '', ...lines].join('\n');
  }

  return {
    groupNames,
    namedGroups,
    VERSION,
    COLLECTIONS,
    MAX_PER_SLOT,
    StandError,
    makeCtx,
    empty,
    normalize,
    live,
    byId,
    validTime,
    GAPS,
    MIXED,
    LENS,
    toMin,
    setRules,
    pattern,
    slots,
    monthKey,
    daysIn,
    weekdayOf,
    PERIODS,
    addDays,
    monthRange,
    isMonthRange,
    periodRange,
    shiftRange,
    rangeTitle,
    rangeKey,
    monthSlots,
    fillMonth,
    clearEmpty,
    clearAssigned,
    clearAll,
    aheadSlots,
    approve,
    unapprove,
    approvedList,
    approvedStatus,
    parts,
    columns,
    dayTitle,
    monthSheet,
    groupBoard,
    groupHead,
    groupHeadFull,
    groupsSheet,
    boardSheet,
    membersSheet,
    whyNot,
    autoAssign,
    serving,
    isShort,
    upcoming,
    restamp,
    sign,
    authors,
    restore,
    gaps,
    twice,
    nameKey,
    similar,
    memberCounts,
    clashes,
    mirrorMembers,
    merge,
    same,
    monthName,
    dayName,
    names,
    monthText,
    memberText,
  };
});
