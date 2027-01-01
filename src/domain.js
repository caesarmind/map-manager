/**
 * უბნების მენეჯერი — ბიზნეს-ლოგიკა (წმინდა ფუნქციები, ფაილებისა და HTTP-ის გარეშე).
 *
 * ერთი და იგივე კოდი მუშაობს Node-ის სერვერშიც (server.js) და ბრაუზერშიც (window.Ubnebi.domain),
 * სადაც მონაცემები IndexedDB-ში ინახება და Google Drive-თან სინქრონდება.
 *
 * ყველა მუტაცია `data`-ს ადგილზე ცვლის, ჩანაწერს `updatedAt`/`updatedBy`-ს აწერს, წაშლას კი
 * `tombstones`-ში ინიშნავს — ეს სჭირდება ორი ასლის შერწყმას სინქრონიზაციისას.
 *
 * ctx: { now(): ISO, today(): 'YYYY-MM-DD', user: string|null, uuid(): string }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates'), require('./roles'), require('./keys'));
  else (root.Ubnebi = root.Ubnebi || {}).domain = factory(root.Ubnebi.dates, root.Ubnebi.roles, root.Ubnebi.keys);
})(typeof self !== 'undefined' ? self : this, function (dates, roles, deviceKeys) {
  'use strict';

  // თარგმანი (public/i18n.js): ბრაუზერში self._t, Node-ში — ქართული ცვლადებით
  const _t = (s, v) => (typeof self !== 'undefined' && self._t ? self._t(s, v) : v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);

  const { localDate, addMonths, daysBetween, validDate } = dates;

  // გაზარდეთ, როცა db.json-ში ახალი ველი ჩნდება, რომელსაც ძველი ვერსია წაშლიდა (normalize / clean*): ძველი ვერსიის
  // მოწყობილობა ასეთ მონაცემს აღარ გადაწერს და განახლებას ითხოვს (tooNew → sync.js)
  const SCHEMA_VERSION = 2;

  const DEFAULT_SETTINGS = {
    congregationName: '',
    defaultMonths: 4,
    warnDays: 14,
    // რამდენი დღე ჩანს მონაცემები მოწყობილობაზე Google-თან შემოწმების გარეშე (0 — ყოველთვის); მფლობელს არ ეხება
    signInDays: 7,
    reminderOverdue: _t(
      'გამარჯობა, {name}! შეგახსენებთ, რომ №{number} უბნის დაბრუნების ვადა იყო {dueAt} ({days} დღის გადაცილება). გთხოვთ, დააბრუნოთ უბანი პირველივე შესაძლებლობისთანავე. მადლობა!'),
    reminderSoon: _t(
      'გამარჯობა, {name}! შეგახსენებთ, რომ №{number} უბნის დაბრუნების ვადა არის {dueAt} (დარჩა {days} დღე). მადლობა!'),
    // უბნის ბარათები: კომპასის ისარი ამ წერტილისკენ იყურება (ქალაქის ცენტრი); სათაურის ნაგულისხმევი დასახლება
    cardCenter: { lat: 42.5088, lng: 41.8709 },
    cardLocality: '',
    paperMarkAt: null,
    // რა იყო უკვე მიღებული ბოლო მონიშვნისას: { at: paperMarkAt, ids: ['<გაცემის id>:out|in'] } — იხ. paperPending
    paperMarkSeen: null,
    // როლები (რედაქტორებისთვის): მფლობელის შექმნილი [{ id, name, caps }] და ვის რომელი: { email: roleId }
    roles: [],
    roleOf: {},
    // მკაცრი რეჟიმი: რედაქტორი, რომელსაც როლი არ აქვს მინიჭებული, ვერაფერს ცვლის (თორემ — სრული რედაქტორია)
    strictRoles: false,
    // მფლობელობის გადაცემა: მიმდინარე შეთავაზება { from, to, keep, at } (keep — ძველი მფლობელი რედაქტორად რჩება)
    // და ყოფილი მფლობელები [{ email, until }] — მათი ძველი ვერსიები ავტორის შემოწმებისას მფლობელისად ითვლება
    handover: null,
    formerOwners: [],
    // ადამიანების სახელები, როგორც კრებაში იციან ({ email: 'სახელი გვარი' }) — მფლობელი უთითებს მოწვევისას
    names: {},
    // „ჩემი საქმე“: ვინც ყველაფერს ხედავს (მფლობელი, სრული რედაქტორი), თავის პასუხისმგებლობებს ირჩევს — { ელფოსტა: [id] }.
    // მხოლოდ ხედს ცვლის (მენიუ, დაფა, შეხსენებები), უფლებებს არა.
    focus: {},
  };

  /* ---------------- როლები ----------------
     როლები, უფლებები, „ჩემი საქმე“ და ელფოსტის შედარება — src/roles.js. აქ მხოლოდ შენახვისას შემოწმება (cleanRoles)
     და ვერსიების ისტორიით დაცვა (verifyStep) რჩება. */
  const { CAPS, ALL_CAPS, EDITOR_CAPS, CAP_IMPLIES, withImplied, BUILTIN_ROLES, allRoles, NO_ROLE, VIEW_ROLE, FIXED_ROLES, viewOnly, roleFor, PRESET_ROLES, comboId, comboParts, comboRole, comboChecked, pickablePresets, pruneCombos, FOCUS, focusKey, cleanFocus, focusOf, FOCUS_GROUP, focusItems, focusGroups, focusCaps, viewCapsOf, canonEmail, roleIdOf, nameOf, displayName, firstName, capsOf } = roles;

  function cleanRoles(list) {
    if (!Array.isArray(list)) fail(400, _t('არასწორი როლები'));
    const seen = new Set([...BUILTIN_ROLES.map((r) => r.id), ...FIXED_ROLES]);
    return list.slice(0, 30).map((r) => {
      const name = str(r && r.name).slice(0, 60);
      if (!name) fail(400, _t('როლს სახელი სჭირდება'));
      let id = str(r.id).slice(0, 40) || `r${Math.random().toString(36).slice(2, 9)}`;
      if (seen.has(id)) fail(400, _t('როლის id „{id}“ უკვე გამოყენებულია', { id }));
      seen.add(id);
      const caps = Array.isArray(r.caps) ? [...new Set(r.caps.filter((c) => CAPS[c]))] : [];
      return { id, name, caps };
    });
  }

  const NOTE_TYPES = ['info', 'issue'];
  const COLLECTIONS = ['members', 'territories', 'assignments', 'congregation', 'notes', 'cards'];
  // ბარათის ნახაზების სახეობები (card/ რედაქტორი) და დასაშვები გეომეტრიები
  const CARD_KINDS = ['house', 'building', 'area', 'road', 'path', 'river', 'label', 'arrow'];
  const CARD_GEOMETRIES = ['Point', 'LineString', 'Polygon', 'MultiPolygon'];
  const CARD_MAX_OVERLAYS = 3000;
  const WID_MAX = 100;

  class DomainError extends Error {
    constructor(status, message) {
      super(message);
      this.name = 'DomainError';
      this.status = status;
    }
  }
  const fail = (status, message) => {
    throw new DomainError(status, message);
  };

  const str = (v, fallback = '') => (v === undefined || v === null ? fallback : String(v).trim());
  const bool = (v, fallback) =>
    v === undefined || v === null ? fallback : v === true || v === 'true' || v === '1' || v === 'on';
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

  /* ---------------- ctx ---------------- */
  function defaultUuid() {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (c && c.randomUUID) return c.randomUUID();
    // ძველი/არადაცული კონტექსტი — RFC 4122 v4 getRandomValues-ით
    const b = new Uint8Array(16);
    if (c && c.getRandomValues) c.getRandomValues(b);
    else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  function makeCtx(ctx) {
    const c = ctx || {};
    return {
      now: c.now || (() => new Date().toISOString()),
      today: c.today || (() => localDate()),
      user: c.user || null,
      uuid: c.uuid || defaultUuid,
    };
  }

  /* ---------------- data shape ----------------
     მონაცემები სხვა მოწყობილობიდანაც მოდის (Drive-ის db.json, იმპორტი), ანუ შეიძლება ხელით იყოს შეცვლილი.
     ის ველები, რომლებიც HTML-ში ატრიბუტად ან კლასად ისმება (id-ები, ბმულები, ტიპები, თარიღები, რიცხვითი
     პარამეტრები), აქ მოწმდება; არასწორი ჩანაწერი არ იტვირთება, არასწორი არასავალდებულო ველი ცარიელდება. */
  const SAFE_ID = /^[\w.:-]{1,100}$/;
  const safeId = (v) => typeof v === 'string' && SAFE_ID.test(v);
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const dateOrNull = (v) => (typeof v === 'string' && DATE_RE.test(v) ? v : null);
  const LOG_COLLECTIONS = new Set([...COLLECTIONS, 'settings']);

  /** ერთი ჩანაწერის შემოწმება კოლექციის მიხედვით: null — არ იტვირთება; სხვაგვარად ის ან გასწორებული ასლი. */
  function cleanRecord(col, x) {
    if (!isObj(x) || !safeId(x.id)) return null;
    let out = x;
    const fix = (k, v) => {
      if (out[k] === v) return;
      if (out === x) out = { ...x };
      out[k] = v;
    };
    if (col === 'territories') {
      if (x.image != null && !safeId(x.image)) fix('image', null);
      if (x.issue != null && !(isObj(x.issue) && typeof x.issue.text === 'string' && x.issue.text && dateOrNull(x.issue.at))) fix('issue', null);
      if (x.cardPrintAt != null) fix('cardPrintAt', dateOrNull(x.cardPrintAt));
    } else if (col === 'assignments') {
      if (!safeId(x.territoryId) || !safeId(x.memberId)) return null;
      if (!dateOrNull(x.assignedAt) || !dateOrNull(x.dueAt)) return null;
      fix('returnedAt', dateOrNull(x.returnedAt));
      fix('remindedAt', dateOrNull(x.remindedAt));
    } else if (col === 'notes') {
      if (!NOTE_TYPES.includes(x.type)) fix('type', 'info');
      if (x.territoryId != null && !safeId(x.territoryId)) fix('territoryId', null);
    }
    return out;
  }

  /** სამქადაგებლო ჯგუფები: [{ id, name, meetings: [{ weekday (1 = ორშ … 7 = კვ), time 'HH:MM' }] }] */
  function cleanGroups(list) {
    const seen = new Set();
    const out = [];
    for (const g of Array.isArray(list) ? list : []) {
      if (!isObj(g) || !STAND_ID.test(String(g.id)) || seen.has(g.id)) continue;
      const name = str(g.name).slice(0, 60);
      if (!name) continue;
      const times = new Set();
      const meetings = [];
      for (const m of Array.isArray(g.meetings) ? g.meetings : []) {
        const t = isObj(m) && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(m.time)) ? String(m.time) : null;
        const wd = isObj(m) ? Number(m.weekday) : 0;
        if (!t || !(wd >= 1 && wd <= 7) || times.has(`${wd}|${t}`)) continue;
        times.add(`${wd}|${t}`);
        meetings.push({ weekday: wd, time: t });
      }
      meetings.sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time));
      seen.add(g.id);
      const group = { id: String(g.id), name, meetings: meetings.slice(0, 14) };
      if (safeId(g.overseerId)) group.overseerId = g.overseerId; // ჯგუფის ზედამხედველი (წევრის id)
      out.push(group);
    }
    return out.slice(0, 40);
  }

  /** საჯარო შეხვედრის განრიგი (იხ. src/meetings.js — იქაც იგივე წესებია; domain ცალკეც იტვირთება, ამიტომ აქ მეორდება). */
  const MEETING_FIELDS = ['chairman', 'song', 'speaker', 'talk', 'conductor', 'reader', 'mic1', 'mic2', 'prayer'];
  function cleanMeetings(raw) {
    if (!isObj(raw)) return undefined;
    const byStart = new Map();
    for (const p of Array.isArray(raw.periods) ? raw.periods : []) {
      const start = isObj(p) ? dateOrNull(p.start) : null;
      if (!start) continue;
      const weeks = (Array.isArray(p.weeks) ? p.weeks : []).slice(0, 8).map((w) =>
        Object.fromEntries(MEETING_FIELDS.map((f) => [f, (isObj(w) && w[f] != null ? String(w[f]) : '').replace(/\s+/g, ' ').trim().slice(0, f === 'song' ? 10 : f === 'talk' ? 160 : 80)]))
      );
      if (weeks.length) byStart.set(start, { start, weeks });
    }
    return { periods: [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start)).slice(-40) };
  }

  const MIDWEEK_FIXED = ['chairman', 'openPrayer', 'closePrayer', 'mic1', 'mic2', 'talk', 'digging', 'reading', 'conductor', 'reader'];
  function cleanMidweekWeek(w) {
    if (!isObj(w)) return null;
    const fixed = Object.fromEntries(MIDWEEK_FIXED.map((f) => [f, str(w[f]).slice(0, 80)]));
    const ministry = (Array.isArray(w.ministry) ? w.ministry : []).slice(0, 6).map((m) => {
      if (!isObj(m)) return { min: 3, a: '', b: '' };
      const mn = Number(m.min);
      return { min: Number.isInteger(mn) && mn >= 1 && mn <= 30 ? mn : 3, a: str(m.a).slice(0, 80), b: str(m.b).slice(0, 80) };
    });
    const living = (Array.isArray(w.living) ? w.living : []).slice(0, 4).map((l) => {
      if (!isObj(l)) return { min: 15, assignee: '' };
      const mn = Number(l.min);
      return { min: Number.isInteger(mn) && mn >= 1 && mn <= 60 ? mn : 15, assignee: str(l.assignee).slice(0, 80) };
    });
    return { ...fixed, ministry: ministry.length ? ministry : [{ min: 3, a: '', b: '' }], living: living.length ? living : [{ min: 15, assignee: '' }] };
  }
  function cleanMidweek(raw) {
    if (!isObj(raw)) return undefined;
    const byStart = new Map();
    for (const p of Array.isArray(raw.periods) ? raw.periods : []) {
      const start = isObj(p) ? dateOrNull(p.start) : null;
      if (!start) continue;
      const weeks = (Array.isArray(p.weeks) ? p.weeks : []).slice(0, 8).map(cleanMidweekWeek).filter(Boolean);
      if (weeks.length) byStart.set(start, { start, weeks });
    }
    return { periods: [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start)).slice(-40) };
  }

  /** დარბაზის დალაგების გრაფიკის წესები (იხ. src/cleaning.js). არასწორი ველი ნაგულისხმევით იცვლება. */
  function cleanCleaning(raw) {
    if (!isObj(raw)) return undefined;
    const ids = (v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && STAND_ID.test(x)))].slice(0, 40);
    const weekdays = [...new Set((Array.isArray(raw.weekdays) ? raw.weekdays : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7))].sort((a, b) => a - b);
    const off = [];
    for (const o of Array.isArray(raw.off) ? raw.off : []) {
      const from = isObj(o) ? dateOrNull(o.from) : null;
      if (!from) continue;
      const to = dateOrNull(o.to);
      off.push({ from, to: to && to >= from ? to : from, note: str(o.note).slice(0, 60) });
    }
    const swaps = {};
    for (const [d, g] of Object.entries(isObj(raw.swaps) ? raw.swaps : {}).slice(0, 400)) if (dateOrNull(d) && typeof g === 'string' && STAND_ID.test(g)) swaps[d] = g;
    const deep = isObj(raw.deep) ? raw.deep : {};
    const n = Number(deep.n);
    const cycles = Number(raw.cycles);
    return {
      weekdays,
      start: dateOrNull(raw.start) || '',
      mode: raw.mode === 'meeting' ? 'meeting' : 'week',
      cycles: Number.isInteger(cycles) ? Math.min(40, Math.max(1, cycles)) : 2,
      order: ids(raw.order),
      skip: ids(raw.skip),
      off: off.slice(0, 60),
      deep: { auto: ['nth', 'month'].includes(deep.auto) ? deep.auto : 'off', n: Number.isInteger(n) ? Math.min(30, Math.max(2, n)) : 4 },
      deepFlip: [...new Set((Array.isArray(raw.deepFlip) ? raw.deepFlip : []).filter(dateOrNull))].sort().slice(0, 400),
      swaps,
      title: str(raw.title).slice(0, 120),
      notes: raw.notes == null ? null : String(raw.notes).slice(0, 4000),
      ...(raw.pinned === true ? { pinned: true } : {}),
    };
  }

  /** ფინანსების ყოველთვიური განცხადება (იხ. src/finance.js): თვე და სამი ჯამი თეთრებში. არასწორი თვე ამოვარდება. */
  function cleanFinance(raw) {
    if (!isObj(raw)) return undefined;
    const MAX = 1e11;
    const sum = (v, min) => (Number.isSafeInteger(v) && v >= min && v <= MAX ? v : null);
    const byStart = new Map();
    for (const x of Array.isArray(raw.months) ? raw.months : []) {
      const start = isObj(x) ? dateOrNull(x.start) : null;
      if (!start || start.slice(8) !== '01') continue;
      const m = { start, income: sum(x.income, 0), expense: sum(x.expense, 0), balance: sum(x.balance, -MAX), announced: dateOrNull(x.announced) || '' };
      if (m.income !== null && m.expense !== null && m.balance !== null) byStart.set(start, m);
    }
    return { months: [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start)).slice(-60) };
  }

  /** დამტკიცებული ცხრილების ასლები (იხ. src/schedules.js). kind — 'midweek' | 'meetings' | 'cleaning' | 'finance'. */
  const APPROVED = { approvedMidweek: 'midweek', approvedMeetings: 'meetings', approvedCleaning: 'cleaning', approvedFinance: 'finance' };
  function cleanApprovedItem(kind, x) {
    const start = isObj(x) ? dateOrNull(x.start) : null;
    const end = start ? dateOrNull(x.end) : null;
    if (!end || end < start) return null;
    const base = { start, end, at: Number.isNaN(Date.parse(x.at)) ? '' : String(x.at), by: str(x.by).slice(0, 120) };
    if (kind === 'finance') {
      const m = cleanFinance({ months: [x] }).months[0];
      return m ? { ...base, income: m.income, expense: m.expense, balance: m.balance } : null;
    }
    if (kind !== 'cleaning') {
      const c = (kind === 'midweek' ? cleanMidweek : cleanMeetings)({ periods: [x] }).periods[0];
      return c ? { ...base, weeks: c.weeks } : null;
    }
    const list = (v) => (Array.isArray(v) ? v : []).filter(isObj);
    const order = list(x.order).filter((g) => STAND_ID.test(String(g.id))).slice(0, 40).map((g) => ({ id: String(g.id), name: str(g.name).slice(0, 120) }));
    const dates = list(x.dates).filter((d) => dateOrNull(d.date) && STAND_ID.test(String(d.groupId))).slice(0, 1200).map((d) => ({ date: d.date, groupId: String(d.groupId), deep: d.deep === true }));
    if (!order.length || !dates.length) return null;
    return {
      ...base,
      title: str(x.title).slice(0, 120),
      notes: x.notes == null ? null : String(x.notes).slice(0, 4000),
      order,
      dates,
      skipped: list(x.skipped).filter((d) => dateOrNull(d.date)).slice(0, 200).map((d) => ({ date: d.date, note: str(d.note).slice(0, 60) })),
    };
  }
  function cleanApproved(kind, raw) {
    if (!isObj(raw)) return undefined;
    const byStart = new Map();
    for (const x of Array.isArray(raw.items) ? raw.items : []) {
      const item = cleanApprovedItem(kind, x);
      if (item) byStart.set(item.start, item);
    }
    return { items: [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start)).slice(-12) };
  }

  /** კრების კოდი პუშ-შეტყობინებებისთვის (public/app/push.js): 32 შემთხვევითი ბაიტი. */
  const PUSH_CODE = /^[\w-]{43}$/;

  function cleanSettings(raw) {
    const s = { ...DEFAULT_SETTINGS, ...(isObj(raw) ? raw : {}) };
    const int = (v, lo, hi) => Number.isInteger(Number(v)) && Number(v) >= lo && Number(v) <= hi;
    if (!int(s.defaultMonths, 1, 24)) s.defaultMonths = DEFAULT_SETTINGS.defaultMonths;
    else s.defaultMonths = Number(s.defaultMonths);
    if (!int(s.warnDays, 0, 120)) s.warnDays = DEFAULT_SETTINGS.warnDays;
    else s.warnDays = Number(s.warnDays);
    s.signInDays = int(s.signInDays, 0, 90) ? Number(s.signInDays) : DEFAULT_SETTINGS.signInDays;
    const c = s.cardCenter;
    if (!isObj(c) || !Number.isFinite(c.lat) || !Number.isFinite(c.lng)) s.cardCenter = DEFAULT_SETTINGS.cardCenter;
    // სტენდის ცხრილის ფაილი Drive-ზე (stand.json) — ბმულებსა და მოთხოვნებში ისმება
    if (s.standFileId !== undefined && !STAND_ID.test(String(s.standFileId))) delete s.standFileId;
    // ანგარიშების სარჩევი Drive-ზე (reports.json)
    if (s.reportsFileId !== undefined && !STAND_ID.test(String(s.reportsFileId))) delete s.reportsFileId;
    if (s.groups !== undefined) s.groups = cleanGroups(s.groups);
    if (s.cleaning !== undefined) {
      s.cleaning = cleanCleaning(s.cleaning);
      if (!s.cleaning) delete s.cleaning;
    }
    if (s.meetings !== undefined) {
      s.meetings = cleanMeetings(s.meetings);
      if (!s.meetings) delete s.meetings;
    }
    if (s.midweek !== undefined) {
      s.midweek = cleanMidweek(s.midweek);
      if (!s.midweek) delete s.midweek;
    }
    if (s.finance !== undefined) {
      s.finance = cleanFinance(s.finance);
      if (!s.finance) delete s.finance;
    }
    for (const [k, kind] of Object.entries(APPROVED)) {
      if (s[k] === undefined) continue;
      s[k] = cleanApproved(kind, s[k]);
      if (!s[k]) delete s[k];
    }
    if (s.push !== undefined && !PUSH_CODE.test(String(s.push))) delete s.push;
    s.focus = cleanFocus(s.focus);
    // დადასტურებული მოწყობილობების სია (src/keys.js); ხელმოწერებს მოწყობილობები თვითონ ამოწმებენ
    if (s.devices !== undefined) {
      s.devices = deviceKeys.clean(s.devices);
      if (!s.devices) delete s.devices;
    }
    return s;
  }

  /** მონაცემები პროგრამის უფრო ახალი ვერსიითაა ჩაწერილი? ძველი ვერსია მათ ვეღარ გაიგებს და ვერ უნდა გადაწეროს. */
  const tooNew = (raw) => !!raw && Number(raw.schemaVersion) > SCHEMA_VERSION;

  function normalize(raw) {
    const src = isObj(raw) ? raw : {};
    const list = (v) => (Array.isArray(v) ? v : []);
    const records = (col) => {
      const arr = list(src[col]);
      const out = [];
      for (const x of arr) {
        const r = cleanRecord(col, x);
        if (r) out.push(r);
      }
      // არაფერი შეცვლილა — იგივე მასივი (გამოძახებები ზოგჯერ იგივე ობიექტს ელიან)
      return out.length === arr.length && out.every((r, i) => r === arr[i]) ? arr : out;
    };
    return {
      schemaVersion: SCHEMA_VERSION,
      rev: Number.isInteger(src.rev) && src.rev >= 0 ? src.rev : 0,
      updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : null,
      updatedBy: typeof src.updatedBy === 'string' ? src.updatedBy : null,
      settings: cleanSettings(src.settings),
      members: records('members'),
      territories: records('territories'),
      assignments: records('assignments'),
      congregation: records('congregation'),
      notes: records('notes'),
      // უბნის ბარათები (რუკის ჩარჩო, ნახაზები, QR) — id = უბნის id
      cards: records('cards'),
      tombstones: list(src.tombstones),
      // სურათების ინდექსი: image id → { ref, size, uploadedAt, uploadedBy } — სად დევს remote-ზე
      images: isObj(src.images) ? src.images : {},
      // ქმედებების ჟურნალი — ვინ, როდის, რა შეცვალა (ძველიდან ახლისკენ)
      log: list(src.log)
        .filter((e) => isObj(e) && e.id && e.at)
        .map((e) => (e.collection == null || LOG_COLLECTIONS.has(e.collection) ? e : { ...e, collection: null })),
      // ბოლო გამოქვეყნების უნიკალური ნიშანი და ბოლო WID_MAX გამოქვეყნების ისტორია (sync.js) —
      // გადაფარული გამოქვეყნების ამოსაცნობად მაშინაც, როცა მას შემდეგ სხვებმა კიდევ გამოაქვეყნეს
      wid: typeof src.wid === 'string' ? src.wid : null,
      wids: (() => {
        const w = typeof src.wid === 'string' ? src.wid : null;
        const arr = list(src.wids).filter((x) => typeof x === 'string');
        return (w && !arr.includes(w) ? [w, ...arr] : arr).slice(0, WID_MAX);
      })(),
    };
  }

  /** არსებული მონაცემებით ახალი კრების შექმნა (მაგ. მფლობელი აღარ არის და სხვა იწყებს თავიდან): წინა კრების Drive-ზე
      მიბმული რჩება იქ — ვინ რომელ როლშია, გადაცემა, ყოფილი მფლობელები, სტენდისა და ანგარიშების ფაილების id-ები.
      როლების აღწერა და ადამიანების სახელები გადმოდის. მკაცრი რეჟიმი თავიდანვე ჩართულია. */
  function forNewCongregation(data, name, me) {
    const settings = { ...data.settings, strictRoles: true, roleOf: {}, handover: null, formerOwners: [] };
    // ჯგუფის ზედამხედველობა წინა კრებაში მიცემული წვდომაა: ახალში სხვებს თავიდან ეძლევათ (me — ვინც კრებას ქმნის)
    if (settings.focus) {
      const kept = Object.entries(settings.focus).map(([k, ids]) => [k, me && canonEmail(k) === canonEmail(me) ? ids : ids.filter((id) => !id.startsWith('group:'))]);
      settings.focus = Object.fromEntries(kept.filter(([, ids]) => ids.length));
    }
    delete settings.standFileId;
    delete settings.reportsFileId;
    delete settings.push;
    delete settings.devices; // დადასტურებები წინა კრებისაა
    if (name) settings.congregationName = str(name);
    return { ...data, settings };
  }

  /** ახალი, ცარიელი მონაცემები. */
  const empty = () => normalize(null);

  function touch(data, entity, ctx) {
    const now = ctx.now();
    if (entity) {
      entity.updatedAt = now;
      entity.updatedBy = ctx.user;
    }
    data.updatedAt = now;
    data.updatedBy = ctx.user;
    return entity;
  }

  /** ჩანაწერის წაშლა + საფლავის ქვა, რომ სინქრონიზაციისას სხვის ასლშიც წაიშალოს. */
  function bury(data, collection, id, ctx) {
    data[collection] = data[collection].filter((x) => x.id !== id);
    data.tombstones.push({ collection, id, deletedAt: ctx.now(), deletedBy: ctx.user });
    touch(data, null, ctx);
  }

  /* ---------------- ქმედებების ჟურნალი ----------------
     ყოველი მუტაცია ერთ ჩანაწერს ამატებს: { id, at, by, action, collection, ref, label, changes }.
     changes — [{ field, from, to }] (მოკლე ტექსტად; რთული მნიშვნელობისთვის from/to = null).
     ერთი და იგივე ჩანაწერის რედაქტირება ერთი ადამიანის მიერ 10 წუთში ერთ ჩანაწერად ერთიანდება. */
  const LOG_MAX = 5000;
  const LOG_COALESCE_MS = 10 * 60000;
  const LOG_SKIP = new Set(['id', 'createdAt', 'updatedAt', 'updatedBy', 'memberName', 'territoryNumber', 'lat', 'lng', 'source']);

  function logValue(v) {
    if (v === undefined || v === null || v === '') return '';
    if (Array.isArray(v)) return String(v.length);
    if (typeof v === 'boolean') return v ? _t('კი') : _t('არა');
    if (typeof v === 'object') return null;
    const t = String(v);
    return t.length > 80 ? `${t.slice(0, 77)}…` : t;
  }

  /** ორი ასლის სხვაობა ველების დონეზე. */
  function diffFields(before, after) {
    const out = [];
    const b = before || {};
    const a = after || {};
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (LOG_SKIP.has(k)) continue;
      if (JSON.stringify(b[k] === undefined ? null : b[k]) === JSON.stringify(a[k] === undefined ? null : a[k])) continue;
      const from = logValue(b[k]);
      const to = logValue(a[k]);
      if (from === null || to === null) out.push({ field: k, from: null, to: null });
      else out.push({ field: k, from, to });
    }
    return out;
  }

  function log(data, ctx, e) {
    const entry = {
      id: ctx.uuid(),
      at: ctx.now(),
      by: ctx.user || null,
      action: e.action,
      collection: e.collection || null,
      ref: e.ref || null,
      label: e.label || '',
      changes: e.changes || [],
    };
    if (e.coalesce) {
      // იგივე ჩანაწერის თანმიმდევრული რედაქტირება — ერთ ჩანაწერად (ველის პირველი „იყო“ და ბოლო „გახდა“)
      for (let i = data.log.length - 1; i >= 0 && i >= data.log.length - 20; i--) {
        const last = data.log[i];
        if (Date.parse(entry.at) - Date.parse(last.at) > LOG_COALESCE_MS) break;
        if (last.action !== entry.action || last.ref !== entry.ref || last.by !== entry.by) continue;
        const merged = (last.changes || []).map((c) => ({ ...c }));
        for (const c of entry.changes) {
          const prev = merged.find((x) => x.field === c.field);
          if (prev) prev.to = c.to;
          else merged.push(c);
        }
        data.log.splice(i, 1);
        entry.changes = merged.filter((c) => c.from === null || c.from !== c.to);
        break;
      }
      if (!entry.changes.length) return null;
    }
    data.log.push(entry);
    if (data.log.length > LOG_MAX) data.log.splice(0, data.log.length - LOG_MAX);
    return entry;
  }

  /** ორი ჟურნალის გაერთიანება (სინქრონიზაცია, იმპორტი) — id-ით, დროის მიხედვით. */
  function unionLog(a, b) {
    const byId = new Map();
    for (const e of [...(a || []), ...(b || [])]) {
      const prev = byId.get(e.id);
      if (!prev || (e.at || '') > (prev.at || '')) byId.set(e.id, e);
    }
    const out = [...byId.values()].sort((x, y) => (x.at || '').localeCompare(y.at || '') || String(x.id).localeCompare(String(y.id)));
    return out.length > LOG_MAX ? out.slice(out.length - LOG_MAX) : out;
  }

  const snap = (e) => JSON.parse(JSON.stringify(e));

  function findOr404(list, id, what) {
    const item = list.find((x) => x.id === id);
    if (!item) fail(404, what);
    return item;
  }

  /* ---------------- derived ---------------- */
  /** წევრი, რომელიც მხოლოდ ქაღალდის ისტორიის შემოტანით შეიქმნა და მას შემდეგ არავის შეუვსია. */
  const PAPER_NOTES = new Set(['ქაღალდის ჩანაწერებიდან', 'Из бумажных записей', 'From paper records']);
  const paperOnly = (m) => !!m && m.active === false && (m.source === 'paper' || PAPER_NOTES.has(String(m.notes || '')) || m.notes === _t('ქაღალდის ჩანაწერებიდან')) && !m.phone && !m.email && !m.gender && !m.pioneer;

  const memberById = (data, id) => data.members.find((m) => m.id === id);
  const territoryById = (data, id) => data.territories.find((t) => t.id === id);
  const activeAssignment = (data, territoryId) =>
    data.assignments.find((a) => a.territoryId === territoryId && !a.returnedAt);

  function memberNameOf(data, a) {
    const m = memberById(data, a.memberId);
    return m ? m.name : a.memberName || '—';
  }

  /** ორმაგი გაცემა, რომელიც სინქრონიზაციამ დახურა: ამ ადამიანს უბანი არ დაუმუშავებია. (ძველ ჩანაწერებს ნიშანი არ აქვთ — შენიშვნით იცნობა.) */
  const AUTO_NOTE = 'ავტომატურად დაბრუნებულია სინქრონიზაციისას — უბანი პარალელურად სხვაზეც გაიცა';
  const AUTO_NOTES = [
    AUTO_NOTE,
    'Автоматически сдан при синхронизации — участок одновременно выдали и другому возвещателю',
    'Returned automatically during sync — the territory was also assigned to someone else at the same time',
  ];
  const isAutoReturned = (a) => !!a && !!a.returnedAt && a.autoReturned !== false && (a.autoReturned === true || AUTO_NOTES.some((n) => String(a.notes || '').includes(n)));

  function lastReturn(data, territoryId) {
    let best = null;
    for (const a of data.assignments) {
      if (a.territoryId === territoryId && a.returnedAt && !isAutoReturned(a) && (!best || a.returnedAt > best.returnedAt)) best = a;
    }
    return best;
  }

  function decorateTerritory(data, t, today, imageUrl) {
    const a = activeAssignment(data, t.id);
    const card = data.cards.find((c) => c.id === t.id);
    const last = lastReturn(data, t.id);
    const out = {
      ...t,
      imageUrl: t.image ? imageUrl(t.image) : null,
      hasCard: !!card,
      cardFrame: !!(card && card.frame), // ბარათს ჩარჩო აქვს დაფიქსირებული — დასახატად მზადაა
      cardQr: card && card.qr ? { lat: card.qr.lat, lng: card.qr.lng } : null, // ბარათის QR-ის წერტილი (გაზიარების ბმულისთვის)
      lastReturnedAt: last ? last.returnedAt : null,
      lastMemberName: last ? memberNameOf(data, last) : null,
      status: 'available',
      current: null,
    };
    if (!a) return out;
    const daysLeft = daysBetween(today, a.dueAt);
    out.status = daysLeft < 0 ? 'overdue' : daysLeft <= Number(data.settings.warnDays) ? 'dueSoon' : 'assigned';
    const m = memberById(data, a.memberId);
    out.current = { ...a, memberName: memberNameOf(data, a), memberPhone: m ? m.phone || '' : '', daysLeft };
    return out;
  }

  const numCmp = (a, b) =>
    String(a.number).localeCompare(String(b.number), undefined, { numeric: true, sensitivity: 'base' });

  /**
   * კლიენტისთვის მომზადებული სურათი: სტატუსები, მიმდინარე გაცემა, სახელები.
   * imageUrl(imageId) → URL — სერვერზე /uploads/…, ბრაუზერში ლოკალური blob.
   */
  function snapshot(data, opts) {
    const o = opts || {};
    const today = o.today || localDate();
    const imageUrl = o.imageUrl || (() => null);
    return {
      today,
      rev: data.rev,
      updatedAt: data.updatedAt,
      settings: data.settings,
      congregation: data.congregation,
      notes: data.notes,
      territories: data.territories.map((t) => decorateTerritory(data, t, today, imageUrl)).sort(numCmp),
      members: data.members
        .map((m) => {
          const active = data.assignments.filter((a) => a.memberId === m.id && !a.returnedAt);
          return {
            ...m,
            activeCount: active.length,
            overdueCount: active.filter((a) => daysBetween(today, a.dueAt) < 0).length,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'ka')),
      assignments: data.assignments.map((a) => {
        const t = territoryById(data, a.territoryId);
        return { ...a, memberName: memberNameOf(data, a), territoryNumber: t ? t.number : a.territoryNumber };
      }),
    };
  }

  function reminders(data, opts) {
    const s = snapshot(data, opts);
    return {
      today: s.today,
      overdue: s.territories.filter((t) => t.status === 'overdue'),
      dueSoon: s.territories.filter((t) => t.status === 'dueSoon'),
    };
  }

  /** კრების ტერიტორია GeoJSON-ად (ექსპორტისთვის ან სხვა პროგრამებისთვის). */
  function congregationGeoJson(data) {
    return {
      type: 'FeatureCollection',
      features: data.congregation.map((c) => ({
        type: 'Feature',
        properties: { name: c.name, notes: c.notes || '' },
        geometry: c.geometry,
      })),
    };
  }

  /* ---------------- validation ---------------- */
  function validGeometry(g) {
    if (g === null || g === undefined || g === '') return null;
    if (typeof g === 'string') {
      try {
        g = JSON.parse(g);
      } catch (e) {
        fail(400, _t('არასწორი გეომეტრია'));
      }
      if (g === null) return null;
    }
    if (
      typeof g !== 'object' ||
      !['Polygon', 'MultiPolygon'].includes(g.type) ||
      !Array.isArray(g.coordinates) ||
      !g.coordinates.length
    ) {
      fail(400, _t('არასწორი გეომეტრია'));
    }
    // ყოველ ნაწილს რგოლები სულ მცირე 3 წერტილით უნდა ჰქონდეს (ცარიელი [[]] რუკას ამტვრევს)
    const pos = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
    const ring = (r) => Array.isArray(r) && r.length >= 3 && r.every(pos);
    const poly = (p) => Array.isArray(p) && p.length >= 1 && p.every(ring);
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    if (!polys.every(poly)) fail(400, _t('საზღვარს სულ მცირე 3 წერტილი სჭირდება'));
    return { type: g.type, coordinates: g.coordinates };
  }

  const STAND_ID = /^[\w-]{1,200}$/;
  function cleanMember(body, existing) {
    const e = existing || {};
    const name = str(body.name, e.name);
    if (!name) fail(400, _t('სახელი აუცილებელია'));
    return {
      name,
      phone: str(body.phone, e.phone || ''),
      email: str(body.email, e.email || ''),
      notes: str(body.notes, e.notes || ''),
      active: bool(body.active, e.active === undefined ? true : e.active),
      // სტენდის ცხრილისთვის: ძმა / და, პიონერი, სამქადაგებლო ჯგუფი (settings.groups)
      // (ცარიელი მნიშვნელობა არ ინახება — undefined, რომ ძველ ჩანაწერებში ტყუილი ცვლილება არ ჩაიწეროს)
      gender: (body.gender === undefined ? e.gender : body.gender === 'm' || body.gender === 'f' ? body.gender : '') || undefined,
      pioneer: bool(body.pioneer, e.pioneer === true) || undefined,
      groupId: (body.groupId === undefined ? e.groupId : STAND_ID.test(String(body.groupId)) ? String(body.groupId) : '') || undefined,
    };
  }

  function cleanTerritory(body, existing) {
    const e = existing || {};
    const number = str(body.number, e.number);
    if (!number) fail(400, _t('უბნის ნომერი აუცილებელია'));
    return {
      number,
      name: str(body.name, e.name || ''),
      description: str(body.description, e.description || ''),
      notes: str(body.notes, e.notes || ''),
      // ძველ უბნებს ველი არ აქვთ — ცარიელს არ ვწერთ, რომ ჟურნალში ცვლილებად არ ჩანდეს
      ...(e.mapLink !== undefined || str(body.mapLink) ? { mapLink: mapLinkOf(body.mapLink, e.mapLink || '') } : {}),
    };
  }

  /* ---------------- რუკის ბმული (უბნის ბარათის QR-იდან ან ხელით) ---------------- */
  const coordOk = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

  /** QR-ის ან ხელით ჩაწერილი ტექსტი → ბმული. მხოლოდ http/https; geo:lat,lng → Google Maps. სხვა რამ → null. */
  function normalizeMapLink(text) {
    const s = String(text == null ? '' : text).trim();
    const geo = /^geo:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i.exec(s);
    if (geo) return coordOk(+geo[1], +geo[2]) ? `https://maps.google.com/?q=${geo[1]},${geo[2]}` : null;
    if (!s || s.length > 1000 || !/^https?:\/\/\S+$/i.test(s)) return null;
    try {
      const u = new URL(s);
      return /^https?:$/.test(u.protocol) && u.hostname ? s : null;
    } catch (e) {
      return null;
    }
  }

  /** ბმულიდან წერტილი, თუ ჩანს (Google Maps-ის ?q= / query= / ll= / @lat,lng / !3d…!4d…). მოკლე ბმულს (maps.app.goo.gl) არ აქვს. */
  function mapLinkPoint(link) {
    const s = String(link || '');
    let dec = s;
    try {
      dec = decodeURIComponent(s);
    } catch (e) {
      /* რაც არის */
    }
    const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
    // Yandex Maps-ში ll= და pt= გრძედით იწყება (lon,lat). საქართველოში ორივე რიცხვი 90-ზე ნაკლებია,
    // ამიტომ არევისას წერტილი ასობით კმ-ით ცდებოდა და ყველა Yandex-ის QR „უბნის გარეთ“ ჩანდა
    if (/yandex\.|\/\/ya\.ru/i.test(dec)) {
      // ჯერ მონიშნული წერტილი; ll მხოლოდ რუკის ცენტრია და ბმულში ხშირად წერტილზე წინ წერია
      for (const key of ['pt', 'whatshere\\[point\\]', 'poi\\[point\\]', 'll']) {
        const y = new RegExp(`[?&]${key}=\\s*${num}\\s*,\\s*${num}`).exec(dec);
        if (y && coordOk(+y[2], +y[1])) return { lat: +y[2], lng: +y[1] };
      }
    }
    const pats = [
      new RegExp(`!3d${num}!4d${num}`),
      new RegExp(`[?&](?:q|query|ll|daddr|destination|center)=(?:loc:)?\\s*${num}\\s*,\\s*${num}`),
      new RegExp(`/@${num},${num}`),
    ];
    for (const re of pats) {
      const m = re.exec(dec);
      if (m && coordOk(+m[1], +m[2])) return { lat: +m[1], lng: +m[2] };
    }
    return null;
  }

  function mapLinkOf(v, fallback) {
    const s = str(v, fallback);
    if (!s) return '';
    const link = normalizeMapLink(s);
    if (!link) fail(400, _t('რუკის ბმული უნდა იწყებოდეს http:// ან https://-ით'));
    return link;
  }

  function numberTaken(data, number, exceptId) {
    const n = number.toLowerCase();
    return data.territories.some((t) => t.id !== exceptId && String(t.number).toLowerCase() === n);
  }

  function cleanCongPart(body, existing) {
    const e = existing || {};
    const name = str(body.name, e.name);
    if (!name) fail(400, _t('დასახელება აუცილებელია'));
    return { name: name.slice(0, 120), notes: str(body.notes, e.notes || '').slice(0, 500) };
  }

  function cleanNote(body, existing) {
    const e = existing || {};
    const text = str(body.text, e.text || '');
    if (!text) fail(400, _t('ტექსტი აუცილებელია'));
    const type = NOTE_TYPES.includes(body.type) ? body.type : e.type || 'info';
    const lat = Number(body.lat !== undefined ? body.lat : e.lat);
    const lng = Number(body.lng !== undefined ? body.lng : e.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) fail(400, _t('არასწორი კოორდინატები'));
    // null — უბნიდან მოხსნა („— არცერთს —“ ან წერტილი ყველა უბნის გარეთ); undefined — უცვლელი
    const territoryId = body.territoryId === null ? null : str(body.territoryId, e.territoryId || '') || null;
    return { type, text: text.slice(0, 1000), lat, lng, territoryId };
  }

  /* ---------------- members ---------------- */
  const members = {
    get: (data, id) => findOr404(data.members, id, _t('წევრი ვერ მოიძებნა')),

    create(data, body, ctx) {
      ctx = makeCtx(ctx);
      const member = { id: ctx.uuid(), ...cleanMember(body || {}), createdAt: ctx.now() };
      data.members.push(member);
      log(data, ctx, { action: 'create', collection: 'members', ref: member.id, label: describe('members', member) });
      return touch(data, member, ctx);
    },

    update(data, id, body, ctx) {
      ctx = makeCtx(ctx);
      const member = members.get(data, id);
      const before = snap(member);
      Object.assign(member, cleanMember(body || {}, member));
      log(data, ctx, { action: 'update', collection: 'members', ref: member.id, label: describe('members', member), changes: diffFields(before, member), coalesce: true });
      return touch(data, member, ctx);
    },

    remove(data, id, ctx) {
      ctx = makeCtx(ctx);
      const member = members.get(data, id);
      if (data.assignments.some((a) => a.memberId === member.id && !a.returnedAt)) {
        fail(409, _t('წევრს გაცემული უბანი აქვს — ჯერ დააბრუნეთ უბანი'));
      }
      // ისტორიაში სახელი რჩება
      for (const a of data.assignments) if (a.memberId === member.id) a.memberName = member.name;
      bury(data, 'members', member.id, ctx);
      log(data, ctx, { action: 'delete', collection: 'members', ref: member.id, label: describe('members', member) });
      return member;
    },
  };

  /** ნიშანი „ბარათი დაკარგულია“ თარიღით (როდის მოინიშნა). უკვე მონიშნულის თარიღი არ იცვლება; ძველ უბნებს ველი არ აქვთ. */
  function applyCardLost(territory, lost, ctx) {
    if (lost) {
      if (!territory.cardLostAt) territory.cardLostAt = ctx.today();
      if (territory.cardPrintAt) territory.cardPrintAt = null;
    } else if (territory.cardLostAt) territory.cardLostAt = null;
  }

  /** ნიშანი „დასაბეჭდია“ თარიღით: ბარათი არასდროს გვქონია ან ძველი აღარ ვარგა. „დაკარგულია“ და „დასაბეჭდია“ ერთად არ დგას. */
  function applyCardPrint(territory, print, ctx) {
    if (print) {
      if (!territory.cardPrintAt) territory.cardPrintAt = ctx.today();
      if (territory.cardLostAt) territory.cardLostAt = null;
    } else if (territory.cardPrintAt) territory.cardPrintAt = null;
  }

  /** ნიშნის შეცვლა ჟურნალში ჩაწერით: თარიღი ან „მოიხსნა“. უცვლელზე არაფერი იწერება. */
  function markCard(data, territory, apply, ctx) {
    const was = { cardLostAt: territory.cardLostAt || '', cardPrintAt: territory.cardPrintAt || '' };
    apply();
    const changes = Object.keys(was)
      .filter((field) => was[field] !== (territory[field] || ''))
      .map((field) => (territory[field] ? { field, from: '', to: territory[field] } : { field, from: null, to: '' }));
    if (!changes.length) return territory;
    log(data, ctx, { action: 'update', collection: 'territories', ref: territory.id, label: describe('territories', territory), changes });
    return touch(data, territory, ctx);
  }

  /* ---------------- territories ---------------- */
  const territories = {
    get: (data, id) => findOr404(data.territories, id, _t('უბანი ვერ მოიძებნა')),

    /** body.image — ადაპტერის მიერ უკვე შენახული სურათის id (ან null). */
    create(data, body, ctx) {
      ctx = makeCtx(ctx);
      body = body || {};
      const fields = cleanTerritory(body);
      if (numberTaken(data, fields.number)) fail(409, _t('უბანი №{number} უკვე არსებობს', { number: fields.number }));
      const territory = {
        id: ctx.uuid(),
        ...fields,
        image: body.image || null,
        geometry: validGeometry(body.geometry),
        createdAt: ctx.now(),
      };
      if (bool(body.cardLost, false)) applyCardLost(territory, true, ctx);
      else if (bool(body.cardPrint, false)) applyCardPrint(territory, true, ctx);
      data.territories.push(territory);
      log(data, ctx, { action: 'create', collection: 'territories', ref: territory.id, label: describe('territories', territory) });
      return touch(data, territory, ctx);
    },

    /** body.image — ახალი სურათის id; body.removeImage — არსებულის მოხსნა. ძველი ფაილის წაშლა ადაპტერის საქმეა. */
    update(data, id, body, ctx) {
      ctx = makeCtx(ctx);
      body = body || {};
      const territory = territories.get(data, id);
      const fields = cleanTerritory(body, territory);
      if (numberTaken(data, fields.number, territory.id)) fail(409, _t('უბანი №{number} უკვე არსებობს', { number: fields.number }));
      const before = snap(territory);
      Object.assign(territory, fields);
      if (body.image) territory.image = body.image;
      else if (bool(body.removeImage, false)) territory.image = null;
      if (body.cardLost !== undefined) applyCardLost(territory, bool(body.cardLost, false), ctx);
      if (body.cardPrint !== undefined) applyCardPrint(territory, bool(body.cardPrint, false), ctx);
      log(data, ctx, { action: 'update', collection: 'territories', ref: territory.id, label: describe('territories', territory), changes: diffFields(before, territory), coalesce: true });
      return touch(data, territory, ctx);
    },

    setGeometry(data, id, geometry, ctx) {
      ctx = makeCtx(ctx);
      const territory = territories.get(data, id);
      const had = !!territory.geometry;
      territory.geometry = validGeometry(geometry);
      log(data, ctx, {
        action: 'update',
        collection: 'territories',
        ref: territory.id,
        label: describe('territories', territory),
        changes: [{ field: 'geometry', from: had ? null : '', to: territory.geometry ? null : '' }],
        coalesce: true,
      });
      return touch(data, territory, ctx);
    },

    /** „ბარათი დაკარგულია“: ბარათი იყო და აღარ ჩანს. lost=false — ნიშნის მოხსნა. */
    setCardLost(data, id, lost, ctx) {
      ctx = makeCtx(ctx);
      const territory = territories.get(data, id);
      return markCard(data, territory, () => applyCardLost(territory, !!lost, ctx), ctx);
    },

    /** „დასაბეჭდია“: ახალი ბარათია საჭირო. print=false — დაიბეჭდა, ნიშანი იხსნება. */
    setCardPrint(data, id, print, ctx) {
      ctx = makeCtx(ctx);
      const territory = territories.get(data, id);
      return markCard(data, territory, () => applyCardPrint(territory, !!print, ctx), ctx);
    },

    /**
     * „ხარვეზი აქვს“: რა სჭირს უბანს ან მის ბარათს (issue = { text, at }). ცარიელი ტექსტი — მოგვარდა, ნიშანი იხსნება.
     * გაცემასა და დაბრუნებაზე გავლენა არ აქვს. შესწორებისას ჩაწერის თარიღი რჩება.
     * print — მოგვარების შემდეგ ბარათი ხელახლა დასაბეჭდია.
     */
    setIssue(data, id, text, ctx, print = false) {
      ctx = makeCtx(ctx);
      const territory = territories.get(data, id);
      const before = territory.issue ? territory.issue.text : '';
      const after = str(text).slice(0, 500);
      if (print && !after) markCard(data, territory, () => applyCardPrint(territory, true, ctx), ctx);
      if (before === after) return territory;
      territory.issue = after ? { text: after, at: territory.issue ? territory.issue.at : ctx.today() } : null;
      log(data, ctx, {
        action: 'update',
        collection: 'territories',
        ref: territory.id,
        label: describe('territories', territory),
        changes: [{ field: 'issue', from: before, to: after }],
      });
      return touch(data, territory, ctx);
    },

    /** აბრუნებს წაშლილ უბანს (სურათის მოსაშორებლად). ისტორიაც იშლება, შენიშვნები უბნის გარეშე რჩება. */
    remove(data, id, ctx) {
      ctx = makeCtx(ctx);
      const territory = territories.get(data, id);
      if (activeAssignment(data, territory.id)) fail(409, _t('უბანი გაცემულია — ჯერ დააბრუნეთ'));
      for (const a of data.assignments.filter((x) => x.territoryId === territory.id)) bury(data, 'assignments', a.id, ctx);
      for (const n of data.notes) {
        if (n.territoryId === territory.id) {
          n.territoryId = null;
          touch(data, n, ctx);
        }
      }
      if (data.cards.some((c) => c.id === territory.id)) bury(data, 'cards', territory.id, ctx);
      bury(data, 'territories', territory.id, ctx);
      log(data, ctx, { action: 'delete', collection: 'territories', ref: territory.id, label: describe('territories', territory) });
      return territory;
    },
  };

  /* ---------------- assignments ---------------- */
  const assignments = {
    get: (data, id) => findOr404(data.assignments, id, _t('ჩანაწერი ვერ მოიძებნა')),

    create(data, body, ctx) {
      ctx = makeCtx(ctx);
      body = body || {};
      const territory = territories.get(data, body.territoryId);
      const member = members.get(data, body.memberId);
      if (activeAssignment(data, territory.id)) fail(409, _t('ეს უბანი უკვე გაცემულია'));
      const assignedAt = validDate(body.assignedAt) || ctx.today();
      const dueAt = validDate(body.dueAt) || addMonths(assignedAt, data.settings.defaultMonths);
      if (dueAt < assignedAt) fail(400, _t('დაბრუნების ვადა გაცემის თარიღზე ადრე ვერ იქნება'));
      const assignment = {
        id: ctx.uuid(),
        territoryId: territory.id,
        memberId: member.id,
        memberName: member.name,
        territoryNumber: territory.number,
        assignedAt,
        dueAt,
        returnedAt: null,
        remindedAt: null,
        notes: str(body.notes),
        createdAt: ctx.now(),
      };
      data.assignments.push(assignment);
      log(data, ctx, {
        action: 'assign',
        collection: 'assignments',
        ref: assignment.id,
        label: describe('assignments', assignment),
        changes: [
          { field: 'assignedAt', from: '', to: assignedAt },
          { field: 'dueAt', from: '', to: dueAt },
        ],
      });
      return touch(data, assignment, ctx);
    },

    returnTerritory(data, id, body, ctx) {
      ctx = makeCtx(ctx);
      body = body || {};
      const a = assignments.get(data, id);
      if (a.returnedAt) fail(409, _t('უბანი უკვე დაბრუნებულია'));
      const returnedAt = validDate(body.returnedAt) || ctx.today();
      if (returnedAt < a.assignedAt) fail(400, _t('დაბრუნების თარიღი გაცემის თარიღზე ადრე ვერ იქნება'));
      a.returnedAt = returnedAt;
      a.returnRecordedAt = ctx.now();
      const notes = str(body.notes);
      if (notes) a.notes = a.notes ? `${a.notes}; ${notes}` : notes;
      log(data, ctx, { action: 'return', collection: 'assignments', ref: a.id, label: describe('assignments', { ...a, memberName: memberNameOf(data, a) }), changes: [{ field: 'returnedAt', from: '', to: returnedAt }] });
      return touch(data, a, ctx);
    },

    markReminded(data, id, ctx) {
      ctx = makeCtx(ctx);
      const a = assignments.get(data, id);
      a.remindedAt = ctx.today();
      log(data, ctx, { action: 'remind', collection: 'assignments', ref: a.id, label: describe('assignments', { ...a, memberName: memberNameOf(data, a) }) });
      return touch(data, a, ctx);
    },

    update(data, id, body, ctx) {
      ctx = makeCtx(ctx);
      body = body || {};
      const a = assignments.get(data, id);
      const assignedAt = validDate(body.assignedAt) || a.assignedAt;
      const dueAt = validDate(body.dueAt) || a.dueAt;
      let returnedAt = a.returnedAt;
      if (body.returnedAt === null || body.returnedAt === '') returnedAt = null;
      else if (body.returnedAt !== undefined) {
        returnedAt = validDate(body.returnedAt);
        if (!returnedAt) fail(400, _t('არასწორი დაბრუნების თარიღი'));
      }
      if (dueAt < assignedAt) fail(400, _t('ვადა გაცემის თარიღზე ადრე ვერ იქნება'));
      if (returnedAt && returnedAt < assignedAt) fail(400, _t('დაბრუნება გაცემის თარიღზე ადრე ვერ იქნება'));
      if (!returnedAt) {
        const other = activeAssignment(data, a.territoryId);
        if (other && other.id !== a.id) fail(409, _t('ეს უბანი ამჟამად სხვაზეა გაცემული'));
      }
      const before = { ...snap(a), member: memberNameOf(data, a) };
      if (body.memberId && body.memberId !== 'null' && body.memberId !== a.memberId) {
        const m = members.get(data, body.memberId);
        a.memberId = m.id;
        a.memberName = m.name;
      }
      if (returnedAt && returnedAt !== a.returnedAt) a.returnRecordedAt = ctx.now();
      if (returnedAt !== a.returnedAt && isAutoReturned(a)) a.autoReturned = false; // თარიღი ხელით ჩაიწერა — ჩვეულებრივი დაბრუნებაა
      Object.assign(a, { assignedAt, dueAt, returnedAt, notes: str(body.notes, a.notes) });
      const after = { ...snap(a), member: memberNameOf(data, a) };
      delete before.memberId;
      delete after.memberId;
      delete before.returnRecordedAt;
      delete after.returnRecordedAt;
      log(data, ctx, { action: 'update', collection: 'assignments', ref: a.id, label: describe('assignments', { ...a, memberName: memberNameOf(data, a) }), changes: diffFields(before, after), coalesce: true });
      return touch(data, a, ctx);
    },

    /**
     * ძველი ისტორიის შემოტანა (ქაღალდის ფურცლიდან) ერთი ნაბიჯით.
     * body = { rows: [{ territoryId, memberId | newName, assignedAt, returnedAt|null, notes }], source }
     * newName — კრების სიაში არ არის: იქმნება ახალი მაუწყებელი („სტენდზე დგას“ მოუნიშნავი) (ერთი სახელი — ერთი წევრი).
     * იგივე უბანი + იგივე გაცემის თარიღი + იგივე ადამიანი უკვე არსებობს — გამოტოვდება.
     */
    importHistory(data, body, ctx) {
      ctx = makeCtx(ctx);
      const rows = Array.isArray(body && body.rows) ? body.rows : [];
      if (!rows.length) fail(400, _t('შემოსატანი ჩანაწერი არ არის'));
      if (rows.length > 2000) fail(400, _t('ერთ ჯერზე მაქსიმუმ 2000 ჩანაწერი'));
      // ჯერ ყველაფრის შემოწმება — შეცდომისას არაფერი იცვლება
      const plan = rows.map((r, i) => {
        const where = _t('სტრიქონი {n}', { n: i + 1 });
        const territory = data.territories.find((t) => t.id === r.territoryId);
        if (!territory) fail(400, `${where}: ${_t('უბანი ვერ მოიძებნა')}`);
        const member = r.memberId ? data.members.find((m) => m.id === r.memberId) : null;
        const newName = member ? '' : str(r.newName);
        if (!member && !newName) fail(400, `${where}: ${_t('მაუწყებელი არ არის მითითებული')}`);
        const assignedAt = validDate(r.assignedAt);
        if (!assignedAt) fail(400, `${where}: ${_t('არასწორი გაცემის თარიღი')}`);
        const returnedAt = r.returnedAt ? validDate(r.returnedAt) : null;
        if (r.returnedAt && !returnedAt) fail(400, `${where}: ${_t('არასწორი დაბრუნების თარიღი')}`);
        if (returnedAt && returnedAt < assignedAt) fail(400, `${where}: ${_t('დაბრუნება გაცემის თარიღზე ადრე ვერ იქნება')}`);
        if (assignedAt > ctx.today() || (returnedAt && returnedAt > ctx.today())) fail(400, `${where}: ${_t('თარიღი მომავალშია')}`);
        return { territory, member, newName, assignedAt, returnedAt, notes: str(r.notes) };
      });
      const nameKey = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ');
      /** ეს გაცემა უკვე ჩაწერილია? (იგივე უბანი, ადამიანი და გაცემის თარიღი) */
      const recorded = (p) => {
        const member = p.member || data.members.find((m) => nameKey(m.name) === nameKey(p.newName));
        return member && data.assignments.find((a) => a.territoryId === p.territory.id && a.memberId === member.id && a.assignedAt === p.assignedAt);
      };
      // ადრე დაუბრუნებლად ჩაწერილი, რომელსაც ქაღალდზე ახლა დაბრუნებაც უწერია
      const closing = new Set(plan.filter((p) => p.returnedAt).map(recorded).filter((a) => a && !a.returnedAt));
      const open = plan.filter((p) => !p.returnedAt && !recorded(p));
      for (const p of open) {
        const later = plan.some((q) => q.territory === p.territory && q.assignedAt > p.assignedAt) || data.assignments.some((a) => a.territoryId === p.territory.id && a.assignedAt > p.assignedAt);
        if (later) fail(400, _t('უბანი №{n}: {date}-ის ჩანაწერს დაბრუნება აკლია — შემდეგ სხვა გაცემაა', { n: p.territory.number, date: p.assignedAt }));
        if (data.assignments.some((a) => a.territoryId === p.territory.id && !a.returnedAt && !closing.has(a)) || open.filter((q) => q.territory === p.territory).length > 1)
          fail(409, _t('უბანი №{n} უკვე გაცემულია — დაუბრუნებელი ჩანაწერი მასზე ვერ შემოვა', { n: p.territory.number }));
      }
      const created = new Map(); // ნორმალიზებული სახელი → წევრი
      const key = nameKey;
      let added = 0;
      let updated = 0;
      let skipped = 0;
      let newMembers = 0;
      for (const p of plan) {
        let member = p.member;
        if (!member) {
          const k = key(p.newName);
          member = created.get(k) || data.members.find((m) => key(m.name) === k);
          if (!member) {
            member = { id: ctx.uuid(), name: p.newName, phone: '', email: '', notes: _t('ქაღალდის ჩანაწერებიდან'), active: false, source: 'paper', createdAt: ctx.now() };
            data.members.push(member);
            touch(data, member, ctx);
            newMembers++;
          }
          created.set(k, member);
        }
        const known = data.assignments.find((a) => a.territoryId === p.territory.id && a.memberId === member.id && a.assignedAt === p.assignedAt);
        if (known) {
          if (p.returnedAt && !known.returnedAt) {
            known.returnedAt = p.returnedAt;
            known.returnRecordedAt = ctx.now();
            touch(data, known, ctx);
            updated++;
          } else skipped++;
          continue;
        }
        const dueAt = addMonths(p.assignedAt, data.settings.defaultMonths);
        const a = {
          id: ctx.uuid(),
          territoryId: p.territory.id,
          memberId: member.id,
          memberName: member.name,
          territoryNumber: p.territory.number,
          assignedAt: p.assignedAt,
          dueAt: p.returnedAt && dueAt < p.assignedAt ? p.assignedAt : dueAt,
          returnedAt: p.returnedAt,
          remindedAt: null,
          notes: p.notes,
          source: 'paper',
          createdAt: ctx.now(),
        };
        if (p.returnedAt) a.returnRecordedAt = ctx.now();
        data.assignments.push(a);
        touch(data, a, ctx);
        added++;
      }
      log(data, ctx, {
        action: 'import',
        collection: 'assignments',
        label: _t('ქაღალდიდან: {added} ჩანაწერი, {members} ახალი მაუწყებელი', { added: added + updated, members: newMembers }),
      });
      return { added, skipped, newMembers, ...(updated ? { updated } : {}) };
    },

    remove(data, id, ctx) {
      ctx = makeCtx(ctx);
      const a = assignments.get(data, id);
      bury(data, 'assignments', a.id, ctx);
      log(data, ctx, {
        action: 'delete',
        collection: 'assignments',
        ref: a.id,
        label: describe('assignments', { ...a, memberName: memberNameOf(data, a) }),
        changes: [
          { field: 'assignedAt', from: a.assignedAt, to: '' },
          { field: 'returnedAt', from: a.returnedAt || '', to: '' },
        ],
      });
      return a;
    },
  };

  /* ---------------- კრების ტერიტორია ---------------- */
  const congregation = {
    get: (data, id) => findOr404(data.congregation, id, _t('ტერიტორიის ნაწილი ვერ მოიძებნა')),

    create(data, body, ctx) {
      ctx = makeCtx(ctx);
      body = body || {};
      const part = {
        id: ctx.uuid(),
        ...cleanCongPart(body),
        geometry: validGeometry(body.geometry),
        source: str(body.source, ''),
        createdAt: ctx.now(),
      };
      data.congregation.push(part);
      log(data, ctx, { action: 'create', collection: 'congregation', ref: part.id, label: describe('congregation', part) });
      return touch(data, part, ctx);
    },

    update(data, id, body, ctx) {
      ctx = makeCtx(ctx);
      body = body || {};
      const part = congregation.get(data, id);
      const before = snap(part);
      if (body.name !== undefined || body.notes !== undefined) Object.assign(part, cleanCongPart(body, part));
      if (body.geometry !== undefined) part.geometry = validGeometry(body.geometry);
      log(data, ctx, { action: 'update', collection: 'congregation', ref: part.id, label: describe('congregation', part), changes: diffFields(before, part), coalesce: true });
      return touch(data, part, ctx);
    },

    remove(data, id, ctx) {
      ctx = makeCtx(ctx);
      const part = congregation.get(data, id);
      bury(data, 'congregation', part.id, ctx);
      log(data, ctx, { action: 'delete', collection: 'congregation', ref: part.id, label: describe('congregation', part) });
      return part;
    },

    /**
     * KML-იდან წაკითხული საზღვრების დამატება. `features` — მხოლოდ Polygon/MultiPolygon,
     * იმავე რიგით, რომლითაც კლიენტმა აირჩია; `indexes` — არჩეულების ინდექსები (null = ყველა).
     */
    importFeatures(data, features, source, indexes, ctx) {
      ctx = makeCtx(ctx);
      if (!features || !features.length) fail(400, _t('ფაილში საზღვარი (Polygon) ვერ მოიძებნა'));
      const picked = Array.isArray(indexes) ? features.filter((f, i) => indexes.includes(i)) : features;
      if (!picked.length) fail(400, _t('აირჩიეთ მაინც ერთი საზღვარი'));
      const fallbackName = String(source || '').replace(/\.kml$/i, '');
      log(data, ctx, { action: 'import', collection: 'congregation', label: _t('KML „{source}“ — {n} საზღვარი', { source: String(source || ''), n: picked.length }) });
      return picked.map((f) => {
        const part = {
          id: ctx.uuid(),
          name: str(f.properties && f.properties.name, '') || fallbackName,
          notes: '',
          geometry: { type: f.geometry.type, coordinates: f.geometry.coordinates },
          source: String(source || ''),
          createdAt: ctx.now(),
        };
        data.congregation.push(part);
        return touch(data, part, ctx);
      });
    },
  };

  /* ---------------- რუკის შენიშვნები ---------------- */
  const notes = {
    get: (data, id) => findOr404(data.notes, id, _t('შენიშვნა ვერ მოიძებნა')),

    create(data, body, ctx) {
      ctx = makeCtx(ctx);
      const note = { id: ctx.uuid(), ...cleanNote(body || {}), resolvedAt: null, createdAt: ctx.now() };
      data.notes.push(note);
      log(data, ctx, { action: 'create', collection: 'notes', ref: note.id, label: describe('notes', note) });
      return touch(data, note, ctx);
    },

    update(data, id, body, ctx) {
      ctx = makeCtx(ctx);
      body = body || {};
      const note = notes.get(data, id);
      const before = snap(note);
      Object.assign(note, cleanNote(body, note));
      if (body.resolved !== undefined) note.resolvedAt = body.resolved ? note.resolvedAt || ctx.now() : null;
      log(data, ctx, { action: 'update', collection: 'notes', ref: note.id, label: describe('notes', note), changes: diffFields(before, note), coalesce: true });
      return touch(data, note, ctx);
    },

    remove(data, id, ctx) {
      ctx = makeCtx(ctx);
      const note = notes.get(data, id);
      bury(data, 'notes', note.id, ctx);
      log(data, ctx, { action: 'delete', collection: 'notes', ref: note.id, label: describe('notes', note) });
      return note;
    },
  };

  /* ---------------- უბნის ბარათები ---------------- */
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  const latLng = (o, what) => {
    if (o === null || o === undefined) return null;
    if (!isObj(o) || !finite(o.lat) || !finite(o.lng) || Math.abs(o.lat) > 90 || Math.abs(o.lng) > 180) {
      fail(400, _t('არასწორი კოორდინატი: {what}', { what }));
    }
    return { lat: o.lat, lng: o.lng };
  };
  const coordsOk = (c, depth) => {
    if (!Array.isArray(c)) return false;
    if (depth === 0) return c.length >= 2 && finite(c[0]) && finite(c[1]);
    return c.length > 0 && c.every((x) => coordsOk(x, depth - 1));
  };
  const GEOM_DEPTH = { Point: 0, LineString: 1, Polygon: 2, MultiPolygon: 3 };

  /** ერთი ნახაზი — GeoJSON Feature; properties-ში მხოლოდ მარტივი მნიშვნელობები რჩება. */
  function cleanOverlay(f, i) {
    const where = _t('ნახაზი #{n}', { n: i + 1 });
    if (!isObj(f) || f.type !== 'Feature' || !isObj(f.geometry)) fail(400, `${where}: ${_t('არასწორი ფორმატი')}`);
    const g = f.geometry;
    if (!CARD_GEOMETRIES.includes(g.type) || !coordsOk(g.coordinates, GEOM_DEPTH[g.type])) {
      fail(400, `${where}: ${_t('არასწორი გეომეტრია')}`);
    }
    const p = isObj(f.properties) ? f.properties : {};
    if (!CARD_KINDS.includes(p.kind)) fail(400, `${where}: ${_t('უცნობი სახეობა')}`);
    const props = {};
    for (const [k, v] of Object.entries(p)) {
      if (typeof v === 'string') props[k] = v.slice(0, 500);
      else if (finite(v) || typeof v === 'boolean') props[k] = v;
    }
    return { type: 'Feature', geometry: { type: g.type, coordinates: g.coordinates }, properties: props };
  }

  function cleanCard(body, existing) {
    const e = existing || {};
    const has = (k) => body[k] !== undefined;
    const out = {
      locality: has('locality') ? str(body.locality).slice(0, 60) : e.locality || '',
      frame: has('frame') ? body.frame : e.frame || null,
      base: has('base') ? body.base : e.base || null,
      baseOpacity: has('baseOpacity') ? body.baseOpacity : e.baseOpacity === undefined ? 1 : e.baseOpacity,
      xray: has('xray') ? body.xray : e.xray || null,
      overlays: has('overlays') ? body.overlays : e.overlays || [],
      qr: has('qr') ? latLng(body.qr, 'QR') : e.qr || null,
      compass: has('compass') ? latLng(body.compass, _t('კომპასი')) : e.compass || null,
      building: has('building') ? body.building : e.building || null,
    };
    if (out.frame !== null) {
      const fr = out.frame;
      const ll = latLng(fr, _t('ჩარჩო'));
      if (!ll || !finite(fr.zoom) || fr.zoom < 0 || fr.zoom > 24) fail(400, _t('არასწორი ჩარჩო'));
      const bearing = finite(fr.bearing) ? ((fr.bearing % 360) + 360) % 360 : 0;
      out.frame = { ...ll, zoom: fr.zoom, bearing };
    }
    if (out.base !== null) {
      if (!isObj(out.base)) fail(400, _t('არასწორი ფონი'));
      out.base = { provider: str(out.base.provider).slice(0, 20), style: str(out.base.style).slice(0, 20) };
    }
    if (!finite(out.baseOpacity) || out.baseOpacity < 0 || out.baseOpacity > 1) fail(400, _t('ფონის გამჭვირვალობა 0–1 უნდა იყოს'));
    if (out.xray !== null && !isObj(out.xray)) fail(400, _t('არასწორი რენტგენის პარამეტრები'));
    if (out.building !== null && !isObj(out.building)) fail(400, _t('არასწორი კორპუსის პარამეტრები'));
    if (out.qr) {
      const mode = body.qr && typeof body.qr.mode === 'string' ? body.qr.mode : e.qr && e.qr.mode;
      out.qr.mode = (mode || 'gmaps').slice(0, 20);
    }
    if (!Array.isArray(out.overlays)) fail(400, _t('ნახაზები სიაში უნდა იყოს'));
    if (out.overlays.length > CARD_MAX_OVERLAYS) fail(400, _t('ძალიან ბევრი ნახაზი (მაქს. {max})', { max: CARD_MAX_OVERLAYS }));
    out.overlays = out.overlays.map(cleanOverlay);
    return out;
  }

  /** ბარათი უბანთან 1:1-ია (id = უბნის id); put ქმნის ან ანახლებს. */
  const cards = {
    get: (data, id) => findOr404(data.cards, id, _t('ბარათი ვერ მოიძებნა')),
    find: (data, id) => data.cards.find((c) => c.id === id) || null,

    put(data, territoryId, body, ctx) {
      ctx = makeCtx(ctx);
      const t = territories.get(data, territoryId);
      let card = cards.find(data, t.id);
      const clean = cleanCard(body || {}, card);
      const before = card ? snap(card) : null;
      if (card) Object.assign(card, clean);
      else {
        card = { id: t.id, ...clean, createdAt: ctx.now() };
        data.cards.push(card);
      }
      const label = _t('უბნის ბარათი — {name}', { name: describe('territories', t) });
      if (before) log(data, ctx, { action: 'update', collection: 'cards', ref: card.id, label, changes: diffFields(before, card), coalesce: true });
      else log(data, ctx, { action: 'create', collection: 'cards', ref: card.id, label });
      return touch(data, card, ctx);
    },

    remove(data, id, ctx) {
      ctx = makeCtx(ctx);
      const card = cards.get(data, id);
      bury(data, 'cards', card.id, ctx);
      const t = territoryById(data, card.id);
      log(data, ctx, { action: 'delete', collection: 'cards', ref: card.id, label: t ? _t('უბნის ბარათი — {name}', { name: describe('territories', t) }) : _t('უბნის ბარათი') });
      return card;
    },
  };

  /* ---------------- ქაღალდზე გადატანა ---------------- */
  // ოფლაინ ჩაწერილი გაცემა/დაბრუნება მონიშვნის შემდეგაც შეიძლება მოვიდეს, ძველი დროით. ამიტომ მონიშვნა დროსთან ერთად
  // იმასაც იმახსოვრებს, რა იყო უკვე მიღებული (ბოლო 90 დღე — მეტი ფაილს ზედმეტად გაზრდიდა).
  const PAPER_LOOKBACK_MS = 90 * 86400000;
  const paperCut = (mark) => new Date(Date.parse(mark) - PAPER_LOOKBACK_MS).toISOString();
  const paperId = (e) => `${e.a.id}:${e.kind}`;

  /** ყველა გაცემა/დაბრუნება მოვლენად: date — რა დღით, rec — როდის ჩაიწერა პროგრამაში. */
  function paperMoves(assignments) {
    const out = [];
    for (const a of assignments) {
      out.push({ a, kind: 'out', date: a.assignedAt, rec: a.createdAt || '' });
      if (a.returnedAt) out.push({ a, kind: 'in', date: a.returnedAt, rec: a.returnRecordedAt || a.updatedAt || '' });
    }
    return out;
  }

  /**
   * ისტორია ქაღალდის (S-13) ფურცლებად: ფურცელზე 5 უბანი სვეტებად (1–5, 6–10…), სვეტში ჩანაწერები ძველიდან ახლისკენ.
   * სვეტში rows ჩანაწერი ეტევა; მეტი იმავე უბნების შემდეგ ფურცელზე გადადის (part). ნომერი, რომელიც პროგრამაში არ არის, ცარიელ
   * სვეტად რჩება (missing), რომ დანარჩენი ფურცლები არ აცდეს. ციფრის გარდა სხვა ნომრები („12ა“) ბოლო ფურცლებზეა.
   * → [{ cols: [{ number, name, missing, list: [გაცემა] }], from, to, part, parts }]
   */
  function paperSheets(territories, assignments, rows = 25) {
    const PER = 5;
    const byNo = new Map();
    const col = (number, name) => {
      const k = String(number || '').trim();
      if (!byNo.has(k)) byNo.set(k, { number: k, name: name || '', missing: false, list: [] });
      return byNo.get(k);
    };
    const terr = new Map(territories.map((t) => [t.id, t]));
    for (const t of territories) col(t.number, t.name);
    for (const a of assignments) col((terr.get(a.territoryId) || { number: a.territoryNumber }).number).list.push(a);
    const all = [...byNo.values()];
    for (const c of all) c.list.sort((x, y) => (x.assignedAt + (x.createdAt || '')).localeCompare(y.assignedAt + (y.createdAt || '')));
    const plain = (c) => /^[1-9]\d{0,5}$/.test(c.number);
    const blank = (number) => ({ number, name: '', missing: true, list: [] });

    const groups = [];
    const nums = new Map(all.filter(plain).map((c) => [Number(c.number), c]));
    const max = Math.max(0, ...nums.keys());
    for (const g of [...new Set([...nums.keys()].map((n) => Math.floor((n - 1) / PER)))].sort((x, y) => x - y))
      groups.push(Array.from({ length: PER }, (_, i) => g * PER + i + 1).map((n) => nums.get(n) || blank(n < max ? String(n) : '')));
    const other = all.filter((c) => !plain(c)).sort((x, y) => x.number.localeCompare(y.number, 'ka', { numeric: true }));
    for (let i = 0; i < other.length; i += PER) groups.push(Array.from({ length: PER }, (_, k) => other[i + k] || blank('')));

    return groups.flatMap((cols) => {
      const named = cols.filter((c) => c.number);
      const parts = Math.max(1, ...cols.map((c) => Math.ceil(c.list.length / rows)));
      return Array.from({ length: parts }, (_, p) => ({
        cols: cols.map((c) => ({ ...c, list: c.list.slice(p * rows, (p + 1) * rows) })),
        from: named.length ? named[0].number : '',
        to: named.length ? named[named.length - 1].number : '',
        part: p + 1,
        parts,
      }));
    });
  }

  const paperSeen = (assignments, mark) => ({ at: mark, ids: paperMoves(assignments).filter((e) => e.rec > paperCut(mark)).map(paperId) });

  /** (მოძრაობა) → ბოლო მონიშვნის შემდეგ ჩაიწერა ან მოვიდა? სია მხოლოდ თავის მონიშვნას ეხება (ძველი ვერსია მარტო დროს ცვლის). */
  function paperPending(s) {
    const mark = s.paperMarkAt;
    if (!mark) return () => true;
    const seen = isObj(s.paperMarkSeen) && s.paperMarkSeen.at === mark && Array.isArray(s.paperMarkSeen.ids) ? new Set(s.paperMarkSeen.ids) : null;
    const cut = paperCut(mark);
    return (e) => e.rec > mark || (!!seen && e.rec > cut && !seen.has(paperId(e)));
  }

  /* ---------------- settings ---------------- */
  /** დადასტურებული მოწყობილობების სია — მხოლოდ public/devices.js წერს. */
  const devices = {
    put(data, reg, ctx) {
      const next = deviceKeys.clean(reg);
      if (!next) fail(400, _t('არასწორი ფაილის ფორმატი'));
      data.settings = { ...data.settings, devices: next };
      touch(data, null, makeCtx(ctx));
      return next;
    },
  };

  const settings = {
    update(data, body, ctx) {
      ctx = makeCtx(ctx);
      const b = body || {};
      const s = { ...data.settings };
      if (b.congregationName !== undefined) s.congregationName = str(b.congregationName).slice(0, 100);
      if (b.defaultMonths !== undefined) {
        const n = Number(b.defaultMonths);
        if (!Number.isInteger(n) || n < 1 || n > 24) fail(400, _t('უბნის ვადა უნდა იყოს 1–24 თვე'));
        s.defaultMonths = n;
      }
      if (b.warnDays !== undefined) {
        const n = Number(b.warnDays);
        if (!Number.isInteger(n) || n < 0 || n > 120) fail(400, _t('გაფრთხილების დღეები უნდა იყოს 0–120'));
        s.warnDays = n;
      }
      if (b.signInDays !== undefined) {
        const n = Number(b.signInDays);
        if (!Number.isInteger(n) || n < 0 || n > 90) fail(400, _t('შესვლის გარეშე დღეები უნდა იყოს 0–90'));
        s.signInDays = n;
      }
      if (b.reminderOverdue !== undefined) s.reminderOverdue = str(b.reminderOverdue).slice(0, 1000);
      if (b.reminderSoon !== undefined) s.reminderSoon = str(b.reminderSoon).slice(0, 1000);
      if (b.cardCenter !== undefined) s.cardCenter = latLng(b.cardCenter, _t('ცენტრი')) || DEFAULT_SETTINGS.cardCenter;
      if (b.cardLocality !== undefined) s.cardLocality = str(b.cardLocality).slice(0, 60);
      if (b.groups !== undefined) s.groups = cleanGroups(b.groups);
      if (b.cleaning !== undefined) {
        const c = cleanCleaning(b.cleaning);
        if (!c) fail(400, _t('არასწორი დალაგების გრაფიკი'));
        s.cleaning = c;
      }
      if (b.meetings !== undefined) {
        const c = cleanMeetings(b.meetings);
        if (!c) fail(400, _t('არასწორი შეხვედრების განრიგი'));
        s.meetings = c;
      }
      if (b.midweek !== undefined) {
        const c = cleanMidweek(b.midweek);
        if (!c) fail(400, _t('არასწორი შუა კვირის განრიგი'));
        s.midweek = c;
      }
      if (b.finance !== undefined) {
        const c = cleanFinance(b.finance);
        if (!c) fail(400, _t('არასწორი ფინანსების მონაცემები'));
        s.finance = c;
      }
      for (const [k, kind] of Object.entries(APPROVED)) {
        if (b[k] === undefined) continue;
        const c = cleanApproved(kind, b[k]);
        if (!c) fail(400, _t('არასწორი დამტკიცებული ცხრილი'));
        s[k] = c;
      }
      if (b.standFileId !== undefined) {
        if (b.standFileId && STAND_ID.test(String(b.standFileId))) s.standFileId = String(b.standFileId);
        else delete s.standFileId;
      }
      if (b.push !== undefined) {
        if (PUSH_CODE.test(String(b.push))) s.push = String(b.push);
        else delete s.push;
      }
      if (b.reportsFileId !== undefined) {
        if (b.reportsFileId && STAND_ID.test(String(b.reportsFileId))) s.reportsFileId = String(b.reportsFileId);
        else delete s.reportsFileId;
      }
      const hadRoles = new Set(allRoles(s).map((r) => r.id));
      if (b.roles !== undefined) s.roles = cleanRoles(b.roles);
      if (b.strictRoles !== undefined) s.strictRoles = bool(b.strictRoles, false);
      if (b.roleOf !== undefined) {
        if (!isObj(b.roleOf)) fail(400, _t('არასწორი როლების მინიჭება'));
        const ids = new Set(allRoles(s).map((r) => r.id));
        const out = {};
        for (const [email, id] of Object.entries(b.roleOf)) {
          const e = str(email).toLowerCase();
          // ამავე მოთხოვნით წაშლილ როლზე მიბმული ჩანაწერი ქვემოთ წყდება — აქ უბრალოდ არ უნდა გაქრეს
          if (e && id && (ids.has(id) || FIXED_ROLES.includes(id) || hadRoles.has(id))) out[e] = id;
        }
        s.roleOf = out;
      }
      // წაშლილ როლზე მიბმული ადამიანი სრული რედაქტორი არ ხდება: მფლობელი წაშლისას სხვა როლს ირჩევს (roleOf იმავე
      // მოთხოვნაში); ვისაც არ მიენიჭა, ვერაფერს ცვლის — მკაცრ რეჟიმში ჩანაწერის გარეშე, არამკაცრში NO_ROLE-ით
      if ((b.roles !== undefined || b.roleOf !== undefined) && s.roleOf) {
        const ids = new Set(allRoles(s).map((r) => r.id));
        s.roleOf = Object.fromEntries(
          Object.entries(s.roleOf)
            .map(([e, id]) => [e, ids.has(id) || FIXED_ROLES.includes(id) ? id : s.strictRoles ? null : NO_ROLE])
            .filter(([, id]) => id)
        );
      }
      if (b.handover !== undefined) {
        const h = b.handover;
        if (h === null) s.handover = null;
        else {
          if (!isObj(h) || !str(h.to).includes('@') || !str(h.from).includes('@')) fail(400, _t('არასწორი შეთავაზება'));
          s.handover = { from: str(h.from).toLowerCase(), to: str(h.to).toLowerCase(), keep: h.keep !== false, at: str(h.at) || new Date().toISOString() };
          // ანგარიშების ფაილები, რომლებიც ცალკე მოწვევით უკვე ჰქონდა — გაუქმებისას მხოლოდ ეს რჩება
          // დაშიფრულ კრებაში: მფლობელის გასაღები, მხოლოდ ახალი მფლობელის მოწყობილობებისთვის ჩაკეტილი (public/devices.js)
          if (isObj(h.key) && JSON.stringify(h.key).length < 20000) s.handover.key = h.key;
          if (Array.isArray(h.had) && h.had.length) s.handover.had = h.had.filter(safeId).slice(0, 60);
        }
      }
      if (b.names !== undefined) {
        if (!isObj(b.names)) fail(400, _t('არასწორი სახელები'));
        const out = {};
        for (const [email, name] of Object.entries(b.names).slice(0, 500)) {
          const e = str(email).toLowerCase();
          const n = str(name).replace(/\s+/g, ' ').trim().slice(0, 80);
          if (e.includes('@') && n) out[e] = n;
        }
        s.names = out;
      }
      if (b.formerOwners !== undefined) {
        if (!Array.isArray(b.formerOwners)) fail(400, _t('არასწორი შეთავაზება'));
        s.formerOwners = b.formerOwners
          .filter((o) => isObj(o) && str(o.email).includes('@') && !Number.isNaN(Date.parse(o.until)))
          .slice(-20)
          .map((o) => ({ email: str(o.email).toLowerCase(), until: new Date(o.until).toISOString() }));
      }
      // „ქაღალდზე გადატანილია“ — ამ მომენტამდე უბნების მოძრაობა ქაღალდის ჩანაწერში უკვე გადატანილია
      if (b.focus !== undefined) s.focus = cleanFocus(b.focus);
      if (b.paperMarkAt !== undefined) {
        const v = b.paperMarkAt === null || b.paperMarkAt === '' ? null : String(b.paperMarkAt);
        if (v && Number.isNaN(Date.parse(v))) fail(400, _t('არასწორი თარიღი'));
        s.paperMarkAt = v;
        s.paperMarkSeen = v ? paperSeen(data.assignments, v) : null;
      }
      // „ჩემი საქმე“ პირადი ხედია, push კი საიდუმლო კოდი — ჟურნალში არ იწერება
      const changes = diffFields(data.settings, s).filter((c) => c.field !== 'focus' && c.field !== 'push' && c.field !== 'paperMarkSeen');
      data.settings = s;
      if (changes.length === 1 && changes[0].field === 'paperMarkAt') {
        log(data, ctx, { action: 'paper', collection: 'settings', label: _t('უბნების მოძრაობა ქაღალდზე გადატანილად მოინიშნა'), changes });
      } else if (changes.length) {
        log(data, ctx, { action: 'update', collection: 'settings', ref: 'settings', label: _t('პარამეტრები'), changes, coalesce: true });
      }
      touch(data, null, ctx);
      return s;
    },
  };

  /* ---------------- import ---------------- */
  /** სარეზერვო ასლიდან აღდგენა — აბრუნებს ახალ, ნორმალიზებულ ობიექტს (ძველი იცვლება მთლიანად). */
  /** prev — ახლანდელი მონაცემები: მათი ჟურნალი არ იკარგება, იმპორტიც ჩაიწერება. */
  function importData(raw, ctx, prev) {
    ctx = makeCtx(ctx);
    if (!raw || !Array.isArray(raw.members) || !Array.isArray(raw.territories) || !Array.isArray(raw.assignments)) {
      fail(400, _t('არასწორი ფაილის ფორმატი'));
    }
    const data = normalize(raw);
    if (prev) {
      const p = normalize(prev);
      data.log = unionLog(p.log, data.log);
      data.wids = [...new Set([...p.wids, ...data.wids])].slice(0, WID_MAX);
      // აღდგენილ ჩანაწერს ახალი დრო ეწერება: ძველი updatedAt-ით მას სხვა მოწყობილობის (ან Drive-ის) უფრო ახალი
      // საფლავის ქვა სინქრონიზაციისას ისევ წაშლიდა, ხოლო ორმხრივი ცვლილებისას ძველი ასლი წააგებდა
      const now = ctx.now();
      const alive = new Set();
      for (const col of COLLECTIONS) {
        const before = toMap(p[col]);
        data[col] = data[col].map((e) => (same(before.get(e.id), e) ? e : { ...e, updatedAt: now, updatedBy: ctx.user }));
        for (const e of data[col]) alive.add(`${col}:${e.id}`);
      }
      // საფლავის ქვები: ორივე ასლის (ცოცხალი ჩანაწერების გარეშე) + რაც ახლა იყო და ასლში არ არის
      const stones = new Map();
      for (const t of [...p.tombstones, ...data.tombstones]) {
        if (!isObj(t) || alive.has(tombKey(t))) continue;
        const had = stones.get(tombKey(t));
        if (!had || (t.deletedAt || '') > (had.deletedAt || '')) stones.set(tombKey(t), t);
      }
      for (const col of COLLECTIONS) {
        for (const e of p[col]) {
          const key = `${col}:${e.id}`;
          if (!alive.has(key)) stones.set(key, { collection: col, id: e.id, deletedAt: now, deletedBy: ctx.user });
        }
      }
      data.tombstones = [...stones.values()];
    }
    log(data, ctx, {
      action: 'import',
      label: _t('მონაცემების იმპორტი: {territories} უბანი, {members} წევრი, {assignments} გაცემა', { territories: data.territories.length, members: data.members.length, assignments: data.assignments.length }),
    });
    touch(data, null, ctx);
    return data;
  }

  /* ---------------- შერწყმა (სინქრონიზაცია) ----------------
     სამმხრივი შერწყმა: base — ბოლოს სინქრონიზებული ასლი, local — ჩემი ცვლილებებით, remote — რაც
     ახლა Drive-ზეა. ერთ მხარეს შეცვლილი ჩანაწერი უბრალოდ აიღება; ორივე მხარეს შეცვლილი ველებით
     ერწყმის (mergeFields): სხვადასხვა ველის ცვლილება ორივე რჩება, ერთსა და იმავე ველში უფრო ახალი
     `updatedAt` იგებს (თანაბრობისას remote) და ეს ანგარიშში ჩაიწერება. წაშლა `tombstones`-ით ვლინდება. */

  const TOMBSTONE_TTL_MS = 400 * 86400000;

  // პარამეტრების სახელები ანგარიშებისთვის (როლების უარყოფა, კონფლიქტები) — იგივე, რაც ჟურნალში
  const SETTING_LABEL = {
    congregationName: _t('კრების სახელი'),
    defaultMonths: _t('ვადა (თვე)'),
    warnDays: _t('გაფრთხილება (დღე)'),
    signInDays: _t('შესვლის გარეშე (დღე)'),
    reminderOverdue: _t('შეხსენების ტექსტი (ვადაგადაცილებული)'),
    reminderSoon: _t('შეხსენების ტექსტი (ახლოვდება)'),
    cardCenter: _t('ბარათის ცენტრი'),
    cardLocality: _t('ბარათის დასახლება'),
    paperMarkAt: _t('ქაღალდზე გადატანა'),
    groups: _t('სამქადაგებლო ჯგუფები'),
    cleaning: _t('დალაგების გრაფიკი'),
    meetings: _t('შეხვედრების განრიგი'),
    midweek: _t('შუა კვირის შეხვედრის განრიგი'),
    finance: _t('ფინანსების განცხადება'),
    approvedMidweek: _t('დამტკიცებული ცხრილი: {name}', { name: _t('შუა კვირის შეხვედრა') }),
    approvedMeetings: _t('დამტკიცებული ცხრილი: {name}', { name: _t('საგუშაგო განრიგი') }),
    approvedCleaning: _t('დამტკიცებული ცხრილი: {name}', { name: _t('დარბაზის დალაგება') }),
    approvedFinance: _t('დამტკიცებული ცხრილი: {name}', { name: _t('ფინანსები') }),
    roles: _t('როლები'),
    roleOf: _t('როლების მინიჭება'),
    focus: _t('„ჩემი საქმის“ არჩევანი'),
    strictRoles: _t('მკაცრი რეჟიმი'),
    devices: _t('დადასტურებული მოწყობილობები'),
    names: _t('სახელები'),
    push: _t('შეტყობინებები'),
  };

  function describe(collection, e) {
    if (!e) return collection;
    switch (collection) {
      case 'territories':
        return _t('უბანი №{number}', { number: e.number }) + (e.name ? ' · ' + e.name : '');
      case 'members':
        return _t('წევრი {name}', { name: e.name });
      case 'assignments':
        return _t('გაცემა №{number} → {member}', { number: e.territoryNumber, member: e.memberName });
      case 'congregation':
        return _t('კრების ტერიტორია „{name}“', { name: e.name });
      case 'notes':
        return _t('შენიშვნა „{text}“', { text: String(e.text || '').slice(0, 30) });
      case 'cards':
        return _t('უბნის ბარათი [{id}]', { id: String(e.id).slice(0, 8) });
      case 'settings':
        return _t('პარამეტრი „{key}“', { key: SETTING_LABEL[e] || e });
      default:
        return collection;
    }
  }

  const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const toMap = (list) => new Map(list.map((x) => [x.id, x]));
  const tombKey = (t) => `${t.collection}:${t.id}`;
  const stampOf = (e) => (e && (e.updatedAt || e.createdAt)) || '';

  /** როლების შერწყმა id-ით, რომ სხვადასხვა მოწყობილობაზე შექმნილი როლები ერთმანეთს არ გადაეფაროს. */
  function mergeRoles(baseList, localList, remoteList, report) {
    const B = toMap(baseList || []);
    const L = toMap(localList || []);
    const R = toMap(remoteList || []);
    const out = [];
    for (const id of new Set([...B.keys(), ...L.keys(), ...R.keys()])) {
      const b = B.get(id);
      const l = L.get(id);
      const r = R.get(id);
      const cl = !same(b, l);
      const cr = !same(b, r);
      if (!cl && !cr) {
        if (b) out.push(b);
      } else if (cl && !cr) {
        if (l) out.push(l);
        report.fromLocal++;
      } else if (!cl && cr) {
        if (r) out.push(r);
        report.fromRemote++;
      } else if (same(l, r)) {
        if (r) out.push(r);
        report.fromRemote++;
      } else {
        if (r) out.push(r);
        report.fromRemote++;
        report.conflicts.push({
          collection: 'settings',
          id: `roles:${id}`,
          label: `${describe('settings', 'roles')} (${(r || l || b).name})`,
          resolution: 'remote',
          local: l ? _t('შეცვლილი') : _t('წაშლილი'),
          remote: r ? _t('შეცვლილი') : _t('წაშლილი'),
        });
      }
    }
    return out;
  }

  /** roleOf-ის შერწყმა თითოეული ელფოსტის (canonEmail) დონეზე, რომ შეზღუდული როლი არ დაიკარგოს. */
  function mergeRoleOf(baseMap, localMap, remoteMap, validRoleIds, report, strict, need) {
    const byCanon = (obj) => {
      const m = new Map();
      for (const [email, roleId] of Object.entries(obj || {})) {
        const raw = String(email || '').trim().toLowerCase();
        if (raw && roleId) m.set(canonEmail(raw), { email: raw, roleId });
      }
      return m;
    };
    const B = byCanon(baseMap);
    const L = byCanon(localMap);
    const R = byCanon(remoteMap);
    const out = {};
    for (const key of new Set([...B.keys(), ...L.keys(), ...R.keys()])) {
      const b = B.get(key) || null;
      const l = L.get(key) || null;
      const r = R.get(key) || null;
      const bId = b ? b.roleId : null;
      const lId = l ? l.roleId : null;
      const rId = r ? r.roleId : null;
      const cl = bId !== lId;
      const cr = bId !== rId;
      let pick = null;
      if (!cl && !cr) pick = r || l || b;
      else if (cl && !cr) {
        pick = l;
        report.fromLocal++;
      } else if (!cl && cr) {
        pick = r;
        report.fromRemote++;
      } else if (lId === rId) {
        pick = r || l;
        report.fromRemote++;
      } else {
        pick = r;
        report.fromRemote++;
        const who = (r || l || b).email;
        report.conflicts.push({
          collection: 'settings',
          id: `roleOf:${who}`,
          label: `${describe('settings', 'roleOf')} (${who})`,
          resolution: 'remote',
          local: l ? _t('შეცვლილი') : _t('წაშლილი'),
          remote: r ? _t('შეცვლილი') : _t('წაშლილი'),
        });
      }
      // როლი ერთ მხარეს წაიშალა (ან გამოუყენებელი კომბინაცია სიიდან გაქრა), მეორეზე კი ამასობაში მიენიჭა: ადამიანს
      // ზუსტად ის როლი რჩება, რაც მიენიჭა, და როლი სიაში ბრუნდება (need.revive). სრული რედაქტორი არასოდეს ხდება;
      // თუ როლის აღწერა ვერსად მოიძებნა — ვერაფერს ცვლის, როგორც settings.update-ში
      if (pick && pick.roleId) {
        if (validRoleIds.has(pick.roleId) || FIXED_ROLES.includes(pick.roleId)) out[pick.email] = pick.roleId;
        else if (need && need.known(pick.roleId)) {
          out[pick.email] = pick.roleId;
          need.revive.add(pick.roleId);
        } else {
          if (need) need.lost.push(pick.email);
          if (!strict) out[pick.email] = NO_ROLE;
        }
      }
    }
    return out;
  }

  const META_FIELDS = new Set(['id', 'updatedAt', 'updatedBy']);

  /**
   * ერთი ჩანაწერის ორი ვერსიის შერწყმა ველებით. winner (უფრო ახალი) საფუძველია; მეორე მხარის ის ველები,
   * რომლებიც მხოლოდ მან შეცვალა base-თან შედარებით, ზედ ედება. fields — ველები, რომლებიც ორივემ
   * სხვადასხვანაირად შეცვალა (იქ უფრო ახალი იგებს) — ანგარიშისთვის.
   */
  function mergeFields(b, l, r, useLocal) {
    const winner = useLocal ? l : r;
    const loser = useLocal ? r : l;
    const entity = { ...winner };
    const fields = [];
    const base = b || {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(l), ...Object.keys(r)])) {
      if (META_FIELDS.has(k)) continue;
      const cw = !same(base[k], winner[k]);
      const cl = !same(base[k], loser[k]);
      if (cl && !cw) {
        if (loser[k] === undefined) delete entity[k];
        else entity[k] = loser[k];
      } else if (cl && cw && !same(winner[k], loser[k])) fields.push(k);
    }
    return { entity, fields };
  }

  /* პარამეტრები, რომლებიც შიგნით ერწყმის (სხვაგვარად ორმხრივი ცვლილებისას remote მთლიანად ფარავდა local-ს) */
  const DEEP_SETTINGS = new Set(['meetings', 'midweek', 'cleaning', 'finance', 'groups', 'focus', ...Object.keys(APPROVED)]);
  /** სიის ელემენტების გასაღები ('id' — ჯგუფები, 'start' — პერიოდები), თუ სამივე სიაში ყველას აქვს და უნიკალურია. */
  function listKey(lists) {
    for (const k of ['id', 'start']) {
      if (lists.every((list) => list.every((x) => isObj(x) && typeof x[k] === 'string') && new Set(list.map((x) => x[k])).size === list.length)) return k;
    }
    return null;
  }
  /**
   * სამმხრივი შერწყმა სიღრმეში: ობიექტი — გასაღებებით, სია — ელემენტის id/start-ით, ან (ერთნაირი სიგრძის
   * ობიექტების სია, მაგ. პერიოდის კვირები) ინდექსით. ერთი და იგივე ადგილი ორივემ სხვადასხვანაირად შეცვალა —
   * remote რჩება და st.conflict ინიშნება. name — გასაღები, რომლის ქვეშაც ეს მნიშვნელობა დევს.
   */
  /* სიები, სადაც ელემენტის ადგილი თვითონ არის მისი ვინაობა (პერიოდის i-ური კვირა) და სიგრძე მხოლოდ ბოლოდან იცვლება
     (midweek/meetings → resize). მხოლოდ ასეთი სია ერწყმის ინდექსით სხვადასხვა სიგრძისას: სხვა სიაში შუაში ჩამატება
     ელემენტებს გადაანაცვლებდა და ორი სხვადასხვა ჩანაწერი ერთმანეთში აირეოდა. */
  const POSITIONAL = new Set(['weeks']);
  function merge3(b, l, r, st, name) {
    if (same(l, r) || same(b, l)) return r;
    if (same(b, r)) return l;
    if (isObj(l) && isObj(r)) {
      const bb = isObj(b) ? b : {};
      const out = {};
      for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
        const v = merge3(bb[k], l[k], r[k], st, k);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (Array.isArray(l) && Array.isArray(r)) {
      const ba = Array.isArray(b) ? b : [];
      const key = listKey([ba, l, r]);
      if (key) {
        const B = new Map(ba.map((x) => [x[key], x]));
        const L = new Map(l.map((x) => [x[key], x]));
        const R = new Map(r.map((x) => [x[key], x]));
        const out = [];
        for (const id of new Set([...R.keys(), ...L.keys()])) {
          const v = merge3(B.get(id), L.get(id), R.get(id), st);
          if (v !== undefined && v !== null) out.push(v);
        }
        return out;
      }
      const objs = [...ba, ...l, ...r].every(isObj);
      if (objs && l.length === r.length && (!ba.length || ba.length === l.length)) return l.map((x, i) => merge3(ba[i], x, r[i], st));
      if (objs && POSITIONAL.has(name)) {
        // კვირების რაოდენობა ერთმა შეცვალა — მისია; ორივემ სხვადასხვანაირად — remote-ის, და ეს კონფლიქტია.
        // საერთო კვირები ჩვეულებრივად ერწყმის, დამატებული კვირა რჩება
        const lenL = l.length !== ba.length;
        const lenR = r.length !== ba.length;
        const len = lenL && !lenR ? l.length : r.length;
        if (lenL && lenR && l.length !== r.length) st.conflict = true;
        const out = [];
        for (let i = 0; i < len; i++) out.push(i < l.length && i < r.length ? merge3(ba[i], l[i], r[i], st) : i < l.length ? l[i] : r[i]);
        // მოჭრილ კვირაში მეორე მხარეს რამე ეწერა — ის იკარგება და ანგარიშში უნდა ჩანდეს
        const cut = l.length > len ? l : r.length > len ? r : null;
        if (cut && cut.slice(len).some((x, i) => !same(ba[len + i], x))) st.conflict = true;
        return out;
      }
    }
    st.conflict = true;
    return r;
  }

  function merge(base, local, remote, ctx) {
    ctx = makeCtx(ctx);
    base = normalize(base);
    local = normalize(local);
    remote = normalize(remote);
    const report = { conflicts: [], autoReturned: [], dropped: [], renamed: [], restored: [], fromLocal: 0, fromRemote: 0 };
    const out = empty();
    const tl = new Map(local.tombstones.map((t) => [tombKey(t), t]));
    const tr = new Map(remote.tombstones.map((t) => [tombKey(t), t]));

    for (const col of COLLECTIONS) {
      const B = toMap(base[col]);
      const L = toMap(local[col]);
      const R = toMap(remote[col]);
      const result = [];
      for (const id of new Set([...B.keys(), ...L.keys(), ...R.keys()])) {
        const b = B.get(id);
        const l = L.get(id);
        const r = R.get(id);
        const changedL = !same(b, l);
        const changedR = !same(b, r);
        let pick;
        // საერთო ასლში არ არის, ერთ მხარეს არის, მეორე მხარეს კი მასზე ახალი საფლავის ქვა დევს: base ძველია
        // (მაგ. prevBase-ით აღდგენისას) და ჩანაწერი მეორე მხარემ უკვე წაშალა — არ უნდა გაცოცხლდეს
        const buried = (e, stones) => {
          const t = stones.get(`${col}:${id}`);
          return !!(t && t.deletedAt && t.deletedAt >= stampOf(e));
        };
        if (!changedL && !changedR) pick = b;
        else if (!b && l && !r && buried(l, tr)) {
          pick = null;
          report.fromRemote++;
          report.dropped.push({ collection: col, id, label: describe(col, l), reason: _t('წაშლილია სხვა მოწყობილობაზე') });
        } else if (!b && r && !l && buried(r, tl)) {
          pick = null;
          report.fromLocal++;
        } else if (changedL && !changedR) {
          pick = l;
          report.fromLocal++;
        } else if (!changedL && changedR) {
          pick = r;
          report.fromRemote++;
        } else if (!l && !r) pick = null; // ორივემ წაშალა
        else if (same(l, r)) pick = r; // ორივემ ერთი და იგივე შეცვალა (ან საერთო ასლი არ გვაქვს) — კონფლიქტი არ არის
        else if (l && r) {
          // ორივემ შეცვალა ერთი ჩანაწერი — ველების დონეზე: სხვადასხვა ველის ცვლილება ორივე რჩება
          // (მაგ. ერთმა უბანი დააბრუნა, მეორემ შეხსენება მონიშნა); ერთი და იგივე ველი — უფრო ახალი იგებს
          const lAt = stampOf(l);
          const rAt = stampOf(r);
          const useLocal = lAt > rAt;
          const { entity, fields } = mergeFields(b, l, r, useLocal);
          pick = entity;
          // ერთი გაცემა ორ მოწყობილობაზე დაბრუნდა: რჩება უკვე გამოქვეყნებული თარიღი. გამოქვეყნებულის შეცვლა
          // „ისტორიის“ უფლებაა, ამიტომ „გაცემის“ უფლების მქონეს ეს უნებართვო ცვლილებად ჩაეთვლებოდა
          if (col === 'assignments' && !(b && b.returnedAt) && l.returnedAt && r.returnedAt) {
            entity.returnedAt = r.returnedAt;
            if (r.returnRecordedAt) entity.returnRecordedAt = r.returnRecordedAt;
            else delete entity.returnRecordedAt;
            // ნიშანიც და შენიშვნაც იმ დაბრუნებისაა, რომელიც დარჩა: ნამდვილი დაბრუნება ავტომატურად არ უნდა ჩაითვალოს
            const auto = isAutoReturned(r);
            if (!auto && isAutoReturned(l)) entity.notes = AUTO_NOTES.reduce((s, n) => s.replace(`; ${n}`, '').replace(n, ''), String(entity.notes || ''));
            if (isAutoReturned(entity) !== auto) entity.autoReturned = auto;
            for (const f of ['returnedAt', 'returnRecordedAt', 'autoReturned']) if (fields.includes(f)) fields.splice(fields.indexOf(f), 1);
          }
          report.fromLocal++;
          report.fromRemote++;
          if (fields.length) {
            report.conflicts.push({
              collection: col,
              id,
              label: describe(col, pick),
              resolution: useLocal ? 'local' : 'remote',
              local: _t('შეცვლილი'),
              remote: _t('შეცვლილი'),
              localAt: lAt,
              remoteAt: rAt,
              fields,
            });
          }
        } else {
          const key = `${col}:${id}`;
          const lAt = l ? stampOf(l) : (tl.get(key) || {}).deletedAt || '';
          const rAt = r ? stampOf(r) : (tr.get(key) || {}).deletedAt || '';
          let useLocal;
          if (!l) useLocal = !!(lAt && rAt && lAt > rAt); // ჩემი წაშლა მხოლოდ მაშინ იგებს, თუ სხვის რედაქტირებაზე ახალია
          else if (!r) useLocal = !(lAt && rAt) || lAt >= rAt; // სხვისი წაშლა vs ჩემი რედაქტირება — თარიღების გარეშე რედაქტირება რჩება
          else useLocal = lAt > rAt;
          pick = useLocal ? l : r;
          report[useLocal ? 'fromLocal' : 'fromRemote']++;
          report.conflicts.push({
            collection: col,
            id,
            label: describe(col, pick || l || r),
            resolution: useLocal ? 'local' : 'remote',
            local: l ? _t('შეცვლილი') : _t('წაშლილი'),
            remote: r ? _t('შეცვლილი') : _t('წაშლილი'),
            localAt: lAt,
            remoteAt: rAt,
          });
        }
        if (pick) result.push(pick);
      }
      out[col] = result;
    }

    // პარამეტრები — ველის დონეზე, ხოლო roles და roleOf — ცალკეული როლის/ელფოსტის დონეზე
    const s = {};
    for (const k of new Set([...Object.keys(base.settings), ...Object.keys(local.settings), ...Object.keys(remote.settings)])) {
      if (k === 'roles' || k === 'roleOf') continue;
      const b = base.settings[k];
      const l = local.settings[k];
      const r = remote.settings[k];
      const cl = !same(b, l);
      const cr = !same(b, r);
      if (k === 'devices' && l && r && l.root === r.root) {
        // ორი ტელეფონის ერთდროული მოთხოვნა ან დადასტურება: ორივე რჩება, კონფლიქტი არ არის
        s[k] = deviceKeys.union(l, r);
      } else if (cl && cr && !same(l, r) && DEEP_SETTINGS.has(k)) {
        // განრიგები, ჯგუფები, „ჩემი საქმე“: ორივემ შეცვალა — შიგნით ერწყმის (სხვადასხვა კვირა, ჯგუფი, ადამიანი ორივე რჩება)
        const st = { conflict: false };
        s[k] = merge3(b, l, r, st);
        report.fromLocal++;
        report.fromRemote++;
        if (st.conflict) report.conflicts.push({ collection: 'settings', id: k, label: describe('settings', k), resolution: 'remote', local: _t('შეცვლილი'), remote: _t('შეცვლილი') });
      } else if (cl && cr && !same(l, r)) {
        s[k] = r;
        report.fromRemote++;
        if (k !== 'paperMarkSeen') report.conflicts.push({ collection: 'settings', id: k, label: describe('settings', k), resolution: 'remote', local: _t('შეცვლილი'), remote: _t('შეცვლილი') });
      } else {
        s[k] = cl ? l : r;
        if (cl) report.fromLocal++;
        else if (cr) report.fromRemote++;
      }
    }
    s.roles = mergeRoles(base.settings.roles, local.settings.roles, remote.settings.roles, report);
    const validRoleIds = new Set(allRoles(s).map((r) => r.id));
    // წაშლილი როლის აღწერა: რომელიმე მხარის სიიდან (მფლობელის მორგებული), თორემ id-დან (მზა როლი, კომბინაცია)
    const lostRole = (id) => [remote, local, base].map((d) => (d.settings.roles || []).find((r) => r.id === id)).find(Boolean) || roleFor(null, id);
    const need = { known: (id) => !!lostRole(id), revive: new Set(), lost: [] };
    s.roleOf = mergeRoleOf(base.settings.roleOf, local.settings.roleOf, remote.settings.roleOf, validRoleIds, report, !!s.strictRoles, need);
    for (const id of need.revive) {
      const role = lostRole(id);
      s.roles = [...s.roles, { id: role.id, name: role.name, caps: [...role.caps] }];
      // კომბინაცია და მზა როლი თავისით იქმნება და ქრება — მფლობელს მხოლოდ ხელით შექმნილი როლის დაბრუნებას ვეუბნებით
      if (!comboParts(id)) report.dropped.push({ collection: 'settings', id: `roles:${id}`, label: `${describe('settings', 'roles')} (${role.name})`, reason: _t('ერთ მოწყობილობაზე წაიშალა, მეორეზე კი ამასობაში ვიღაცას მიენიჭა — როლი დარჩა') });
    }
    for (const email of need.lost) report.dropped.push({ collection: 'settings', id: `roleOf:${email}`, label: `${describe('settings', 'roleOf')} (${email})`, reason: _t('მინიჭებული როლი აღარ არსებობს — ვერაფერს ცვლის, სანამ სხვა როლს არ მიანიჭებთ') });
    out.settings = { ...DEFAULT_SETTINGS, ...s };

    // საფლავის ქვები: ორივე მხარის გაერთიანება; აღდგენილი ჩანაწერის ქვა იშლება; ძველი — იწმინდება
    const alive = new Set();
    for (const col of COLLECTIONS) for (const e of out[col]) alive.add(`${col}:${e.id}`);
    const stones = new Map();
    for (const t of [...local.tombstones, ...remote.tombstones]) {
      const key = tombKey(t);
      if (alive.has(key)) continue;
      const prev = stones.get(key);
      if (!prev || (t.deletedAt || '') > (prev.deletedAt || '')) stones.set(key, t);
    }
    const cutoff = new Date(Date.parse(ctx.now()) - TOMBSTONE_TTL_MS).toISOString();
    out.tombstones = [...stones.values()].filter((t) => !t.deletedAt || t.deletedAt > cutoff);

    // სურათების ინდექსი — გაერთიანება (id უნიკალურია, კონფლიქტი არ არსებობს)
    out.images = { ...local.images, ...remote.images };
    // ჟურნალი — ორივე მხრის ჩანაწერები ერთად
    out.log = unionLog(local.log, remote.log);
    out.wid = remote.wid;
    out.wids = [...new Set([...(remote.wids || []), ...(local.wids || [])])].slice(0, WID_MAX);

    // ინვარიანტები
    const terrIds = new Set(out.territories.map((t) => t.id));
    out.assignments = out.assignments.filter((a) => {
      if (terrIds.has(a.territoryId)) return true;
      const label = describe('assignments', a);
      report.dropped.push({ collection: 'assignments', id: a.id, label, reason: _t('უბანი წაშლილია') });
      log(out, ctx, { action: 'delete', collection: 'assignments', ref: a.id, label, changes: [{ field: 'notes', from: '', to: _t('უბანი წაშლილია') }] });
      return false;
    });
    // ქვემოთ ჩანაწერი ადგილზე არ იცვლება: out-ში local/remote/base-ის ობიექტებია, remote კი მერე საერთო ასლად (base)
    // ინახება — ადგილზე შეცვლა მას გააფუჭებდა. own() ჩანაწერს ასლით ცვლის და ასლს აბრუნებს
    const own = (col, e) => {
      const copy = { ...e };
      out[col][out[col].indexOf(e)] = copy;
      return copy;
    };
    out.notes = out.notes.map((n) => (n.territoryId && !terrIds.has(n.territoryId) ? { ...n, territoryId: null } : n));
    out.cards = out.cards.filter((c) => {
      if (terrIds.has(c.id)) return true;
      report.dropped.push({ collection: 'cards', id: c.id, label: describe('cards', c), reason: _t('უბანი წაშლილია') });
      return false;
    });

    // ერთ უბანზე ორი აქტიური გაცემა — რჩება უახლესი, დანარჩენი ავტომატურად ბრუნდება
    const activeByTerr = new Map();
    for (const a of out.assignments) {
      if (a.returnedAt) continue;
      if (!activeByTerr.has(a.territoryId)) activeByTerr.set(a.territoryId, []);
      activeByTerr.get(a.territoryId).push(a);
    }
    for (const list of activeByTerr.values()) {
      if (list.length < 2) continue;
      list.sort((x, y) => (y.assignedAt + y.createdAt).localeCompare(x.assignedAt + x.createdAt));
      for (const orig of list.slice(1)) {
        const a = own('assignments', orig);
        a.returnedAt = a.assignedAt > ctx.today() ? a.assignedAt : ctx.today();
        a.returnRecordedAt = ctx.now();
        a.autoReturned = true;
        const note = _t(AUTO_NOTE);
        a.notes = a.notes ? `${a.notes}; ${note}` : note;
        touch(out, a, ctx);
        log(out, ctx, { action: 'return', collection: 'assignments', ref: a.id, label: describe('assignments', a), changes: [{ field: 'returnedAt', from: '', to: a.returnedAt }, { field: 'notes', from: '', to: note }] });
        report.autoReturned.push({ collection: 'assignments', id: a.id, label: describe('assignments', a) });
      }
    }

    // ერთ მხარეს წევრი წაიშალა, მეორეზე იმავე დროს მას უბანი გაეცა — წევრი ბრუნდება (ტელეფონი შეხსენებისთვის).
    // ინვარიანტების შემდეგ: წაშლილი უბნის ან ავტომატურად დაბრუნებული გაცემის გამო წევრი ტყუილად არ აღდგება
    const memberIds = new Set(out.members.map((m) => m.id));
    for (const a of out.assignments) {
      if (a.returnedAt || !a.memberId || memberIds.has(a.memberId)) continue;
      const m = [local, remote, base].map((d) => d && (d.members || []).find((x) => x.id === a.memberId)).find(Boolean);
      if (!m) continue;
      out.members.push(JSON.parse(JSON.stringify(m)));
      memberIds.add(m.id);
      const restoredM = out.members[out.members.length - 1];
      touch(out, restoredM, ctx);
      out.tombstones = out.tombstones.filter((t) => tombKey(t) !== `members:${m.id}`);
      report.restored.push({ collection: 'members', id: m.id, label: describe('members', m) });
      log(out, ctx, { action: 'create', collection: 'members', ref: m.id, label: describe('members', m) });
    }

    // უბნის ნომერი ორჯერ (ორივემ ერთი და იგივე ნომრით შექმნა) — უფრო ახალს ერქმევა „№ (2)“
    const byNumber = new Map();
    for (const orig of [...out.territories].sort((x, y) => stampOf(x).localeCompare(stampOf(y)))) {
      const n = String(orig.number).toLowerCase();
      if (!byNumber.has(n)) {
        byNumber.set(n, orig);
        continue;
      }
      let i = 2;
      while (byNumber.has(`${n} (${i})`)) i++;
      const t = own('territories', orig);
      const before = t.number;
      t.number = `${t.number} (${i})`;
      byNumber.set(t.number.toLowerCase(), t);
      touch(out, t, ctx);
      log(out, ctx, { action: 'update', collection: 'territories', ref: t.id, label: describe('territories', t), changes: [{ field: 'number', from: before, to: t.number }] });
      report.renamed.push({ collection: 'territories', id: t.id, label: _t('უბანი №{before} → №{number}', { before, number: t.number }) });
    }

    out.rev = remote.rev;
    const newerLocal = (local.updatedAt || '') > (remote.updatedAt || '');
    out.updatedAt = newerLocal ? local.updatedAt : remote.updatedAt;
    out.updatedBy = newerLocal ? local.updatedBy : remote.updatedBy;
    report.changed = report.fromLocal + report.fromRemote;
    report.notable = report.conflicts.length + report.autoReturned.length + report.dropped.length + report.renamed.length + report.restored.length;
    return { data: out, report };
  }

  /* ---------------- ვერსიის შემოწმება ავტორის მიხედვით ----------------
     db.json-ში ყველა რედაქტორი წერს, ამიტომ ფაილში ჩაწერილ როლს ვერ ვენდობით. Drive კი ყოველ ვერსიაზე
     ინახავს, ვინ ატვირთა (revisions → lastModifyingUser), და ამას ვერავინ გააყალბებს. sync.js ყოველ ახალ
     ვერსიას წინა სანდო მდგომარეობას ადარებს და ავტორს უტოვებს მხოლოდ იმას, რისი უფლებაც ჰქონდა:
     როლებს — მხოლოდ მფლობელი, დანარჩენს — როლის უფლებების მიხედვით (როლები წინა სანდო ვერსიიდან). */
  const ROLE_KEYS = ['roles', 'roleOf', 'strictRoles', 'handover', 'formerOwners', 'names', 'standFileId', 'reportsFileId', 'push'];
  const COLLECTION_CAP = { members: 'members', territories: 'territories', cards: 'cards', notes: 'map', congregation: 'map', assignments: 'history' };
  // „გაცემის“ უფლებით არსებულ გაცემაში იცვლება მხოლოდ ეს ველები (დაბრუნება, შეხსენება, შენიშვნა)
  const ASSIGN_FIELDS = new Set(['returnedAt', 'returnRecordedAt', 'autoReturned', 'remindedAt', 'notes', 'updatedAt', 'updatedBy']);

  // „გაცემის“ უფლებით უბანზე იცვლება მხოლოდ ნიშნები „ბარათი დაკარგულია“, „დასაბეჭდია“ და „ხარვეზი აქვს“
  const TERR_MARK_FIELDS = new Set(['cardLostAt', 'cardPrintAt', 'issue', 'updatedAt', 'updatedBy']);
  function terrMarkChangeOk(p, c) {
    if (!p || !c) return false;
    const keys = new Set([...Object.keys(p), ...Object.keys(c)]);
    for (const k of keys) if (!same(p[k], c[k]) && !TERR_MARK_FIELDS.has(k)) return false;
    return true;
  }

  // „ჯგუფების“ უფლებით მაუწყებელზე იცვლება მხოლოდ ის, რომელ ჯგუფშია
  const GROUP_FIELDS = new Set(['groupId', 'updatedAt', 'updatedBy']);
  const groupChangeOk = (p, c) => !!p && !!c && [...new Set([...Object.keys(p), ...Object.keys(c)])].every((k) => same(p[k], c[k]) || GROUP_FIELDS.has(k));
  // უბნის წაშლა რუკის შენიშვნას მხოლოდ უბნიდან ხსნის
  const UNLINK_FIELDS = new Set(['territoryId', 'updatedAt', 'updatedBy']);
  const unlinkChangeOk = (p, c) => !!p && !!c && !c.territoryId && [...new Set([...Object.keys(p), ...Object.keys(c)])].every((k) => same(p[k], c[k]) || UNLINK_FIELDS.has(k));
  // „წევრების“ უფლებით გაცემაში იცვლება მხოლოდ ჩაწერილი სახელი (წევრის წაშლისას)
  const NAME_FIELDS = new Set(['memberName', 'updatedAt', 'updatedBy']);
  const memberNameChangeOk = (p, c) => !!p && !!c && [...new Set([...Object.keys(p), ...Object.keys(c)])].every((k) => same(p[k], c[k]) || NAME_FIELDS.has(k));
  // პარამეტრის გასაღები → უფლება, რომლითაც ის „პარამეტრების“ უფლების გარეშეც იცვლება
  const SETTINGS_KEY_CAP = { paperMarkAt: 'assign', paperMarkSeen: 'assign', groups: 'groups', cleaning: 'cleaning', meetings: 'meetings', midweek: 'midweek', finance: 'finance', ...APPROVED };

  /** ავტორს ამ ჩანაწერის ასე შეცვლა „გაცემის“ უფლებით შეეძლო? (ახალი გაცემა, დაბრუნება, შეხსენება) */
  function assignChangeOk(p, c) {
    if (!c) return false; // წაშლა — ისტორიის შესწორებაა
    if (!p) return true; // ახალი გაცემა
    const keys = new Set([...Object.keys(p), ...Object.keys(c)]);
    for (const k of keys) {
      if (same(p[k], c[k])) continue;
      if (!ASSIGN_FIELDS.has(k)) return false;
      if (k === 'returnedAt' && p.returnedAt) return false; // უკვე დაბრუნებულის თარიღი — ისტორიაა
    }
    return true;
  }

  /**
   * ერთი ვერსიის შემოწმება. prev — წინა სანდო მდგომარეობა, cur — ავტორის ატვირთული ვერსია,
   * who = { owner: bool, email }, base — წინა ვერსია Drive-ზე, რაზეც ავტორმა ააშენა (არასავალდებულო).
   * აბრუნებს { data, rejected: [{ collection, id, label }] }: data = cur, ოღონდ ის, რისი უფლებაც
   * ავტორს არ ჰქონდა, prev-ის მდგომარეობაშია. base-ით: რაც ავტორს არ შეუცვლია (cur = base), prev-ისაა —
   * სხვისი უარყოფილი ცვლილება, რომელიც მას უბრალოდ მოჰყვა, მის სახელით არ „ლეგალურდება“.
   */
  function verifyStep(prev, cur, who, base) {
    const owner = !!(who && who.owner);
    const caps = new Set(owner ? ALL_CAPS : capsOf(prev.settings, who && who.email));
    const out = { ...cur, settings: { ...cur.settings }, tombstones: [...cur.tombstones] };
    const rejected = [];

    // პარამეტრები: როლები — მხოლოდ მფლობელი; დანარჩენი — „პარამეტრების“ უფლებით (ქაღალდის ნიშანი — „გაცემით“)
    const keys = new Set([...Object.keys(prev.settings), ...Object.keys(cur.settings)]);
    for (const k of keys) {
      if (same(prev.settings[k], cur.settings[k])) continue;
      if (k === 'devices') {
        // მოთხოვნას ნებისმიერი როლი წერს, წაშლა კი არავის შეუძლია; ახალი სია (სხვა root) მხოლოდ მფლობელისაა
        const a = prev.settings[k];
        const b = cur.settings[k];
        const next = a && b && a.root === b.root ? deviceKeys.union(a, b) : owner ? b || a : a;
        if (next) out.settings[k] = next;
        else delete out.settings[k];
        // სია გააქრო ან სხვა root-ით ჩაანაცვლა ის, ვინც მფლობელი არ არის: ანგარიშშიც უნდა მოხვდეს. უხმოდ დაბრუნება არ კმარა —
        // sync.js გასწორებულ ასლს მხოლოდ მაშინ იღებს, როცა უარყოფილი რამე არის, თორემ ავტორის ვერსია უცვლელად გადის.
        // სიის გაჩენა (წინა ვერსიაში არ იყო) აქ არ ითვლება: ძველი ვერსიის მიერ ამოჭრილ სიას ნებისმიერი მოწყობილობა აბრუნებს
        if (!owner && a && !(b && a.root === b.root) && (!base || !same(base.settings[k], b))) rejected.push({ collection: 'settings', id: k, label: describe('settings', k) });
        continue;
      }
      const touched = !base || !same(base.settings[k], cur.settings[k]);
      const ok = touched && (owner || (!ROLE_KEYS.includes(k) && (caps.has('settings') || caps.has(SETTINGS_KEY_CAP[k]))));
      if (ok) continue;
      if (prev.settings[k] === undefined) delete out.settings[k];
      else out.settings[k] = prev.settings[k];
      if (touched && k !== 'paperMarkSeen') rejected.push({ collection: 'settings', id: k, label: describe('settings', k) });
    }

    // უბანი, რომელიც ავტორმა თავისი უფლებით წაშალა: მასთან ერთად მისი ისტორია და ბარათიც იშლება
    const curTerr = new Set(cur.territories.map((t) => t.id));
    const removed = new Set(caps.has('territories') ? (base || prev).territories.map((t) => t.id).filter((id) => !curTerr.has(id)) : []);

    for (const col of COLLECTIONS) {
      const allowed = caps.has(COLLECTION_CAP[col]);
      if (allowed && !base) continue;
      const assignOnly = col === 'assignments' && caps.has('assign');
      const marksOnly = col === 'territories' && caps.has('assign');
      const groupOnly = col === 'members' && caps.has('groups');
      const p = toMap(prev[col]);
      const c = toMap(cur[col]);
      const b = base ? toMap(base[col]) : null;
      const back = new Map(); // id → წინა ჩანაწერი (ან null — ახალი ჩანაწერი არ უნდა დარჩეს)
      for (const id of new Set([...p.keys(), ...c.keys()])) {
        const pe = p.get(id) || null;
        const ce = c.get(id) || null;
        if (same(pe, ce)) continue;
        if (b && same(b.get(id) || null, ce)) {
          back.set(id, pe); // ავტორს არ შეუცვლია — სანდო მდგომარეობა რჩება
          continue;
        }
        if (allowed || (assignOnly && assignChangeOk(pe, ce)) || (marksOnly && terrMarkChangeOk(pe, ce)) || (groupOnly && groupChangeOk(pe, ce))) continue;
        // ქმედებები, რომლებიც სხვა კოლექციასაც ეხება, მაგრამ ავტორის უფლებაში შედის:
        //  - ქაღალდიდან ისტორიის შემოტანა („ისტორიის“ უფლება) სიაში არმყოფ ადამიანს არააქტიურ წევრად ამატებს;
        //  - წევრის წაშლა („წევრების“ უფლება) მის ძველ გაცემებში სახელს აფიქსირებს;
        //  - წაშლილ წევრზე პარალელურად გაცემული უბანი („გაცემის“ უფლება) შერწყმისას წევრს აბრუნებს
        if (col === 'members' && !pe && ce) {
          if (caps.has('history') && ce.active === false && cur.assignments.some((a) => a.memberId === ce.id && a.source === 'paper')) continue;
          if (caps.has('assign') && prev.tombstones.some((t) => t && t.collection === 'members' && t.id === ce.id) && cur.assignments.some((a) => a.memberId === ce.id && !a.returnedAt)) continue;
        }
        if (col === 'assignments' && caps.has('members') && memberNameChangeOk(pe, ce)) continue;
        //  - უბნის წაშლა („უბნების“ უფლება) მის ისტორიასა და ბარათსაც შლის, რუკის შენიშვნას კი უბნიდან ხსნის
        if (pe && !ce && ((col === 'assignments' && removed.has(pe.territoryId)) || (col === 'cards' && removed.has(pe.id)))) continue;
        if (col === 'notes' && pe && removed.has(pe.territoryId) && unlinkChangeOk(pe, ce)) continue;
        back.set(id, pe);
        rejected.push({ collection: col, id, label: describe(col, ce || pe) });
      }
      if (!back.size) continue;
      const list = out[col].filter((x) => !back.has(x.id) || back.get(x.id)).map((x) => (back.has(x.id) ? back.get(x.id) : x));
      for (const [id, pe] of back) if (pe && !c.has(id)) list.push(pe); // წაშლილი ბრუნდება
      out[col] = list;
      // საფლავის ქვები: ამ ჩანაწერებზე — ისე, როგორც prev-ში იყო
      const prevStones = new Map(prev.tombstones.filter((t) => t.collection === col && back.has(t.id)).map((t) => [t.id, t]));
      out.tombstones = out.tombstones.filter((t) => !(t.collection === col && back.has(t.id)));
      for (const t of prevStones.values()) out.tombstones.push(t);
    }
    return { data: out, rejected };
  }

  return {
    describe,
    merge,
    SCHEMA_VERSION,
    WID_MAX,
    DEFAULT_SETTINGS,
    NOTE_TYPES,
    CARD_KINDS,
    COLLECTIONS,
    DomainError,
    makeCtx,
    normalize,
    tooNew,
    isAutoReturned,
    forNewCongregation,
    cleanApproved,
    empty,
    snapshot,
    reminders,
    congregationGeoJson,
    activeAssignment,
    validGeometry,
    members,
    territories,
    assignments,
    congregation,
    notes,
    cards,
    settings,
    importData,
    unionLog,
    diffFields,
    CAPS,
    ALL_CAPS,
    EDITOR_CAPS,
    BUILTIN_ROLES,
    PRESET_ROLES,
    comboId,
    comboParts,
    comboRole,
    withImplied,
    comboChecked,
    pickablePresets,
    pruneCombos,
    FOCUS,
    focusKey,
    focusOf,
    focusCaps,
    focusItems,
    focusGroups,
    viewCapsOf,
    allRoles,
    NO_ROLE,
    VIEW_ROLE,
    viewOnly,
    roleFor,
    canonEmail,
    roleIdOf,
    nameOf,
    displayName,
    firstName,
    capsOf,
    ROLE_KEYS,
    devices,
    CAP_IMPLIES,
    SETTINGS_KEY_CAP,
    cleanSettings,
    verifyStep,
    normalizeMapLink,
    mapLinkPoint,
    paperOnly,
    paperMoves,
    paperSheets,
    paperPending,
  };
});
