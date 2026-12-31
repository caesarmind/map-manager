/**
 * უბნების მენეჯერი — მსახურების ანგარიშები (წმინდა ფუნქციები; Node-შიც და ბრაუზერშიც: window.Ubnebi.reports).
 *
 * ანგარიშები კრების მთავარი ფაილისგან (db.json) ცალკეა. Drive-ზე, კრების საქაღალდეში:
 *   reports.json         — სარჩევი: { v, rev, kind: 'index', congregationName, groups: [{ id, name, fileId }], offers (src/offers.js), board (src/board.js) }
 *   reports-<ჯგუფი>.json — თითო სამქადაგებლო ჯგუფს თავისი ფაილი:
 *     { v, rev, kind: 'group', groupId, groupName, congregationName,
 *       members: [{ id, name, active, pioneer, gender ('m' | 'f', თუ წერია) }]    ← სარკე db.json-იდან (მხოლოდ ამ ჯგუფის)
 *       overseerId — ჯგუფის ზედამხედველი (სიაში პირველია)                          ← სარკე
 *       gone: [{ id, name }]                                                       ← ვინც ჯგუფში აღარ არის, მაგრამ ანგარიში აქვს (სახელისთვის)
 *       entries: [{ id: '<თვე>|<მაუწყებელი>', month: 'YYYY-MM', memberId,
 *                   shared (true | false | null — ჯერ არ ჩაუბარებია), kind ('p' მაუწყებელი | 'ap' დამხმარე პიონერი | 'rp' პიონერი),
 *                   kindSet (true — სახეობა ხელით აირჩიეს, მაუწყებლის ნიშნისგან განსხვავებული),
 *                   studies (ბიბლიის შესწავლები | null), hours (საათები | null), note, updatedAt }]
 *       sent: [{ month, at, by ('ov' ზედამხედველი | 'sec' მდივანი), entries (რა გაიგზავნა),
 *                base (წინა გაგზავნილი, სანამ მდივანი შესწორებას ნახავს | null),
 *                ovBase (იგივე ზედამხედველისთვის: მდივანმა გაასწორა), editing, editBy ('ov' | 'sec' | ''), editAt }] }
 *
 * გაგზავნა (SEND_FROM თვიდან): ზედამხედველი entries-ს ავსებს, მდივანს კი მხოლოდ sent-ის ასლი უჩანს და ჯამშიც ის ითვლება.
 * გაგზავნილი იკეტება; „გასწორებისას“ თავიდან გაგზავნამდე მდივანთან წინა ასლი რჩება. ეს პროგრამის წესია და არა წვდომის
 * აკრძალვა: შევსებული ფაილში მაინც წერია, ჯგუფის ფაილზე ჩაწერის უფლება კი ზედამხედველსაც აქვს.
 *
 * ჯგუფი ცალკე ფაილშია, რომ შემდგომ ჯგუფის ზედამხედველს მხოლოდ თავისი ჯგუფის ფაილზე მიეცეს წვდომა.
 * ანგარიშების პასუხისმგებელს ყველა ფაილზე აქვს წვდომა (სარჩევზე — მხოლოდ წაკითხვის).
 * სარკეს და სარჩევს წერს მხოლოდ მთავარი პროგრამა (მფლობელი); ფაილებიდან db.json-ში არაფერი ბრუნდება.
 * ჩანაწერი არ იშლება: გასუფთავებული ჩანაწერი ველებით null რჩება (შერწყმისას რომ ძველი არ დაბრუნდეს).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./offers'), require('./board'));
  else (root.Ubnebi = root.Ubnebi || {}).reports = factory(root.Ubnebi.offers, root.Ubnebi.board);
})(typeof self !== 'undefined' ? self : this, function (offers, board) {
  'use strict';
  const _t = (s, v) => (typeof self !== 'undefined' && self._t ? self._t(s, v) : v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);

  const VERSION = 1;
  const SAFE_ID = /^[\w.:-]{1,100}$/;
  const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
  const KINDS = ['p', 'ap', 'rp'];
  const MAX_HOURS = 400;
  const MAX_STUDIES = 50;
  /** მაუწყებლები, რომლებსაც ჯგუფი არ აქვთ — მათაც თავისი ფაილი აქვთ */
  const NO_GROUP = '_none';
  /** პირველი თვე, რომელიც გაგზავნას საჭიროებს. უფრო ძველი თვეები ისე მუშაობს, როგორც ადრე: ყველას უჩანს და იცვლება. */
  const SEND_FROM = '2026-12';

  class ReportsError extends Error {}
  const fail = (m) => {
    throw new ReportsError(m);
  };
  const str = (v, max = 200) => (v == null ? '' : String(v).trim().slice(0, max));
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const safeId = (v) => typeof v === 'string' && SAFE_ID.test(v);
  const validMonth = (v) => (typeof v === 'string' && MONTH.test(v) ? v : null);
  const pad = (n) => String(n).padStart(2, '0');
  const monthKey = (year, month) => `${year}-${pad(month)}`;
  const entryId = (month, memberId) => `${month}|${memberId}`;
  /** მთელი რიცხვი [0, max] ან null (ცარიელი ველი) */
  function count(v, max) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.min(max, Math.round(n));
  }

  /** full — ყველა ჯგუფზე მოწვეულების Drive-ის permission id-ები (null — ძველი სარჩევი: ყველა მოწვეული ასეთად ითვლება) */
  const emptyIndex = () => ({ v: VERSION, rev: 0, kind: 'index', congregationName: '', groups: [], full: null });
  const emptyGroup = (groupId, groupName) => ({ v: VERSION, rev: 0, kind: 'group', groupId: groupId || NO_GROUP, groupName: groupName || '', overseerId: '', congregationName: '', members: [], gone: [], entries: [], sent: [] });

  function cleanMember(m) {
    if (!isObj(m) || !safeId(m.id)) return null;
    const name = str(m.name, 120);
    if (!name) return null;
    return { id: m.id, name, active: m.active !== false, pioneer: m.pioneer === true, ...(m.gender === 'm' || m.gender === 'f' ? { gender: m.gender } : {}) };
  }

  function cleanGone(m) {
    const name = isObj(m) && safeId(m.id) ? str(m.name, 120) : '';
    return name ? { id: m.id, name } : null;
  }

  function cleanEntry(x) {
    if (!isObj(x) || !safeId(x.memberId)) return null;
    const month = validMonth(x.month);
    if (!month) return null;
    return {
      id: entryId(month, x.memberId),
      month,
      memberId: x.memberId,
      shared: x.shared === true ? true : x.shared === false ? false : null,
      kind: KINDS.includes(x.kind) ? x.kind : 'p',
      ...(x.kindSet === true ? { kindSet: true } : {}),
      studies: count(x.studies, MAX_STUDIES),
      hours: count(x.hours, MAX_HOURS),
      note: str(x.note, 200),
      updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : '',
    };
  }

  function cleanSent(x) {
    const month = isObj(x) && validMonth(x.month);
    if (!month || typeof x.at !== 'string' || !x.at) return null;
    const list = (v) => uniq((Array.isArray(v) ? v : []).map((e) => cleanEntry({ ...e, month })), (e) => e.id).sort((a, b) => a.id.localeCompare(b.id));
    return { month, at: x.at, by: x.by === 'sec' ? 'sec' : 'ov', entries: list(x.entries), base: Array.isArray(x.base) ? list(x.base) : null, ovBase: Array.isArray(x.ovBase) ? list(x.ovBase) : null, editing: x.editing === true, editBy: x.editing === true && ['ov', 'sec'].includes(x.editBy) ? x.editBy : '', editAt: typeof x.editAt === 'string' ? x.editAt : '' };
  }

  function cleanIndexGroup(g) {
    if (!isObj(g) || !safeId(g.id) || !safeId(g.fileId)) return null;
    return { id: g.id, name: str(g.name, 60), fileId: g.fileId };
  }

  const uniq = (list, key) => {
    const seen = new Set();
    return list.filter((x) => x && !seen.has(key(x)) && seen.add(key(x)));
  };

  /** უცხო მოწყობილობიდან ან Drive-იდან მოსული სარჩევი — მხოლოდ სწორი ჩანაწერები რჩება. */
  function normalizeIndex(x) {
    const d = emptyIndex();
    if (!isObj(x)) return d;
    d.rev = Number(x.rev) > 0 ? Math.floor(Number(x.rev)) : 0;
    d.congregationName = str(x.congregationName, 120);
    d.groups = uniq((Array.isArray(x.groups) ? x.groups : []).map(cleanIndexGroup), (g) => g.id);
    d.full = Array.isArray(x.full) ? [...new Set(x.full.filter((v) => typeof v === 'string' && /^\S{1,200}$/.test(v)))].sort() : null;
    const o = offers.clean(x.offers);
    if (o) d.offers = o;
    const b = board.clean(x.board);
    if (b) d.board = b;
    return d;
  }

  /** წასულების სახელები: მხოლოდ ისინი, ვინც ჯგუფში აღარ არის და შევსებული ანგარიში აქვს. */
  function goneFor(doc, list) {
    const here = new Set(doc.members.map((m) => m.id));
    const filled = new Set([...doc.entries, ...(doc.sent || []).flatMap((s) => s.entries)].filter((e) => !blank(e)).map((e) => e.memberId));
    return uniq(list.map(cleanGone), (m) => m.id)
      .filter((m) => !here.has(m.id) && filled.has(m.id))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  function normalizeGroup(x) {
    if (!isObj(x)) return emptyGroup();
    const d = emptyGroup(safeId(x.groupId) ? x.groupId : NO_GROUP, str(x.groupName, 60));
    d.rev = Number(x.rev) > 0 ? Math.floor(Number(x.rev)) : 0;
    d.congregationName = str(x.congregationName, 120);
    d.overseerId = safeId(x.overseerId) ? x.overseerId : '';
    d.members = uniq((Array.isArray(x.members) ? x.members : []).map(cleanMember), (m) => m.id);
    // ერთ თვეზე ერთ მაუწყებელს ერთი ჩანაწერი: დუბლიკატიდან ბოლოს შეცვლილი რჩება
    const map = new Map();
    for (const e of (Array.isArray(x.entries) ? x.entries : []).map(cleanEntry)) {
      if (!e) continue;
      const had = map.get(e.id);
      if (!had || e.updatedAt > had.updatedAt) map.set(e.id, e);
    }
    d.entries = [...map.values()];
    d.sent = uniq((Array.isArray(x.sent) ? x.sent : []).map(cleanSent).sort((a, b) => (a && b ? b.at.localeCompare(a.at) : 0)), (s) => s.month).sort((a, b) => a.month.localeCompare(b.month));
    d.gone = goneFor(d, Array.isArray(x.gone) ? x.gone : []);
    return d;
  }

  /* ---------------- ჩანაწერები ---------------- */
  const entryOf = (doc, month, memberId) => doc.entries.find((e) => e.id === entryId(month, memberId)) || null;
  /** ჩანაწერი ცარიელია (არაფერი წერია) */
  const blank = (e) => !e || (e.shared === null && e.studies === null && e.hours === null && !e.note && e.kind !== 'ap' && !e.kindSet);
  /** ჩაბარებულია: „იმსახურა“ — დიახ ან არა მონიშნულია */
  const reported = (e) => !!e && e.shared !== null;

  /** პიონერი (მაუწყებლის ნიშნიდან) — თუ თვეს ჯერ ჩანაწერი არ აქვს */
  const defaultKind = (member) => (member && member.pioneer ? 'rp' : 'p');

  /** ცვლილების დრო: წინაზე ყოველთვის გვიანი. სხვა მოწყობილობის საათი წინ თუ მიდის, შესწორება მაინც ბოლო უნდა იყოს. */
  function stampAfter(prev, now) {
    const t = now || new Date().toISOString();
    const p = prev && prev >= t ? Date.parse(prev) : NaN;
    return Number.isFinite(p) ? new Date(p + 1).toISOString() : t;
  }

  /**
   * ჩანაწერის შეცვლა. body: { shared, kind, studies, hours, note } — მხოლოდ გადმოცემული ველები იცვლება.
   * აბრუნებს ახალ ჩანაწერს. საათები მხოლოდ პიონერსა და დამხმარე პიონერს ეწერება.
   */
  function setEntry(doc, month, memberId, body, ctx) {
    const m = validMonth(month) || fail(_t('არასწორი თვე'));
    if (!safeId(memberId)) fail(_t('მაუწყებელი ვერ მოიძებნა'));
    const member = doc.members.find((x) => x.id === memberId);
    const had = entryOf(doc, m, memberId);
    if (!member && !had) fail(_t('მაუწყებელი ამ ჯგუფში არ არის'));
    const b = isObj(body) ? body : {};
    // გასუფთავებულ ჩანაწერში ძველი სახეობა რჩება: მას შემდეგ მაუწყებელი შეიძლება პიონერი გახდა
    const next = had ? { ...had, kind: blank(had) ? defaultKind(member) : had.kind } : { id: entryId(m, memberId), month: m, memberId, shared: null, kind: defaultKind(member), studies: null, hours: null, note: '', updatedAt: '' };
    if ('shared' in b) next.shared = b.shared === true || b.shared === 'yes' || b.shared === 'true' ? true : b.shared === false || b.shared === 'no' || b.shared === 'false' ? false : null;
    if ('kind' in b && KINDS.includes(b.kind)) {
      next.kind = b.kind;
      if (b.kind !== defaultKind(member)) next.kindSet = true;
      else delete next.kindSet;
    }
    if ('studies' in b) next.studies = count(b.studies, MAX_STUDIES);
    if ('hours' in b) next.hours = count(b.hours, MAX_HOURS);
    if ('done' in b) {
      const d = parseDone(b.done, next.kind);
      if (!d) fail(_t('ჩაწერეთ „დიახ“, „არა“ ან საათები'));
      next.shared = d.shared;
      next.hours = d.hours;
      if (d.kind !== next.kind) {
        next.kind = d.kind;
        if (d.kind !== defaultKind(member)) next.kindSet = true;
        else delete next.kindSet;
      }
    }
    if ('note' in b) next.note = str(b.note, 200);
    if (next.kind === 'p') next.hours = null;
    // საათები ან შესწავლა ახლა ჩაწერა — ესე იგი იმსახურა. ადრე ჩაწერილი არ ითვლება: თორემ მოხსნილი „დიახ“ მაშინვე ბრუნდებოდა
    const added = (k) => k in b && (next[k] || 0) > ((had && had[k]) || 0);
    if (next.shared === null && (added('hours') || added('studies'))) next.shared = true;
    next.updatedAt = stampAfter(had && had.updatedAt, ctx && ctx.now);
    if (had) {
      if (!next.kindSet) delete had.kindSet;
      Object.assign(had, next);
    } else doc.entries.push(next);
    return next;
  }

  /** თვის ჩანაწერის გასუფთავება (ჩანაწერი რჩება ცარიელი ველებით — სხვა მოწყობილობაზე რომ არ დაბრუნდეს). */
  function clearEntry(doc, month, memberId, ctx) {
    const e = entryOf(doc, month, memberId);
    if (!e) return null;
    const member = doc.members.find((x) => x.id === memberId);
    delete e.kindSet;
    Object.assign(e, { shared: null, kind: defaultKind(member), studies: null, hours: null, note: '', updatedAt: stampAfter(e.updatedAt, ctx && ctx.now) });
    return e;
  }

  /**
   * ცხრილის ერთი სტრიქონის შენახვა. was — რა ეწერა ცხრილის გახსნისას, want — რა ეწერება ახლა ({ shared, hours, kind, studies, note }).
   * იწერება მხოლოდ შეცვლილი უჯრები: სხვა უჯრაში ამასობაში ჩაწერილი რჩება. თუ სწორედ ეს უჯრა სხვამაც შეცვალა, არაფერი იწერება
   * და ბრუნდება { clash: [რომელი უჯრები] }.
   */
  const ROW_PARTS = { done: ['shared', 'hours', 'kind'], studies: ['studies'], note: ['note'] };
  function saveRow(doc, month, memberId, was, want, ctx) {
    const e = entryOf(doc, month, memberId);
    const base = defaultKind(doc.members.find((x) => x.id === memberId));
    const clean = (x) => ({ shared: x.shared === undefined ? null : x.shared, hours: x.hours || null, kind: x.kind, studies: count(x.studies, MAX_STUDIES), note: str(x.note, 200) });
    const cur = clean(!e || blank(e) ? { kind: base } : e);
    const a = clean(was);
    const b = clean(want);
    const same = (x, y, part) => ROW_PARTS[part].every((k) => x[k] === y[k]);
    const edited = Object.keys(ROW_PARTS).filter((p) => !same(a, b, p));
    const clash = edited.filter((p) => !same(cur, a, p) && !same(cur, b, p));
    if (clash.length) return { clash };
    const body = {};
    for (const p of edited) for (const k of ROW_PARTS[p]) body[k] = b[k];
    const next = { ...cur, ...body };
    if (next.shared === null && !next.studies && !next.note && next.kind === base) clearEntry(doc, month, memberId, ctx);
    else if (edited.length) setEntry(doc, month, memberId, body, ctx);
    return { saved: true };
  }

  /* ---------------- გაგზავნა ---------------- */
  const sentOf = (doc, month) => (doc.sent || []).find((s) => s.month === month) || null;
  const monthEntries = (doc, month) => doc.entries.filter((e) => e.month === month && !blank(e));
  /** რა წერია უჯრებში — დროის გარეშე */
  const PARTS = { done: (e) => (e && (e.shared !== null || e.hours || e.kindSet || e.kind === 'ap') ? `${e.shared}|${e.hours}|${e.kind}` : ''), studies: (e) => (e && e.studies ? String(e.studies) : ''), note: (e) => (e ? e.note : '') };
  const differ = (a, b) => {
    const A = new Map(a.map((e) => [e.memberId, e]));
    const B = new Map(b.map((e) => [e.memberId, e]));
    return [...new Set([...A.keys(), ...B.keys()])].flatMap((id) => Object.keys(PARTS).filter((p) => PARTS[p](A.get(id)) !== PARTS[p](B.get(id))).map((part) => ({ id, part, a: A.get(id) || null, b: B.get(id) || null })));
  };

  /**
   * თვის მდგომარეობა: 'old' (გაგზავნამდელი თვე), 'draft' (ჯერ არ გაუგზავნია), 'sent' (ჩაკეტილია), 'edit' (სწორდება).
   * თუ გაგზავნილისგან რამე განსხვავდება (მაგ. ძველმა ვერსიამ ჩაწერა), ესეც გასწორებაა: ჩუმად არ იკარგება.
   */
  function sendState(doc, month) {
    if (month < SEND_FROM) return 'old';
    const s = sentOf(doc, month);
    if (!s) return 'draft';
    return s.editing || differ(s.entries, monthEntries(doc, month)).length ? 'edit' : 'sent';
  }
  /** ვინ ასწორებს ახლა გაგზავნილს, თუ ეს მე (by) არ ვარ: 'ov' | 'sec' | '' */
  function editedByOther(doc, month, by) {
    const s = sentOf(doc, month);
    return s && s.editing && s.editBy && by && s.editBy !== by ? s.editBy : '';
  }
  function checkOpen(doc, month, by) {
    if (sendState(doc, month) === 'sent') fail(_t('ეს თვე უკვე გაგზავნილია. ჯერ დააჭირეთ „გასწორებას“.'));
    const other = month < SEND_FROM ? '' : editedByOther(doc, month, by);
    if (other) fail(other === 'sec' ? _t('ამ ანგარიშს ახლა მდივანი ასწორებს') : _t('ამ ანგარიშს ახლა ზედამხედველი ასწორებს'));
    return true;
  }

  /** ფაილი ისე, როგორც მდივანს უჩანს: ამ თვის ჩანაწერების ადგილას გაგზავნილი ასლია. null — ჯერ არ გაუგზავნია. */
  function sentDoc(doc, month) {
    if (month < SEND_FROM) return doc;
    const s = sentOf(doc, month);
    return s ? { ...doc, entries: [...doc.entries.filter((e) => e.month !== month), ...s.entries] } : null;
  }

  /** გაგზავნა ან თავიდან გაგზავნა. ctx: { by, now } */
  function send(doc, month, ctx) {
    if (!validMonth(month) || month < SEND_FROM) fail(_t('არასწორი თვე'));
    const c = ctx || {};
    const had = sentOf(doc, month);
    const entries = monthEntries(doc, month).map((e) => ({ ...e }));
    // მდივანმა წინა შესწორება თუ ჯერ არ ნახა, შედარება იმასთან რჩება, რაც ბოლოს ნახა. თავისას თვითონ მდივანს არ ვაცნობებთ.
    // მდივნის შესწორება კი ზედამხედველს ეცნობება
    const from = had && c.by !== 'sec' ? had.base || had.entries : null;
    const ovFrom = had && c.by === 'sec' ? had.ovBase || had.entries : null;
    const next = cleanSent({ month, at: stampAfter(had && had.at, c.now), by: c.by, entries, base: from && differ(from, entries).length ? from : null, ovBase: ovFrom && differ(ovFrom, entries).length ? ovFrom : null });
    doc.sent = [...(doc.sent || []).filter((s) => s.month !== month), next].sort((a, b) => a.month.localeCompare(b.month));
    return next;
  }

  function startEdit(doc, month, ctx) {
    const s = sentOf(doc, month) || fail(_t('ეს თვე ჯერ არ გაგზავნილა'));
    Object.assign(s, { editing: true, editBy: (ctx && ctx.by) || '', editAt: stampAfter(s.editAt, ctx && ctx.now) });
  }

  /** გასწორების გაუქმება: ჩანაწერები ისევ ისეთია, როგორიც გაიგზავნა. */
  function cancelEdit(doc, month, ctx) {
    const s = sentOf(doc, month) || fail(_t('ეს თვე ჯერ არ გაგზავნილა'));
    const now = ctx && ctx.now;
    const changed = new Set(differ(s.entries, monthEntries(doc, month)).map((d) => d.id));
    for (const id of changed) {
      const was = s.entries.find((e) => e.memberId === id);
      const cur = entryOf(doc, month, id);
      if (!was) clearEntry(doc, month, id, ctx);
      else {
        const next = { ...was, updatedAt: stampAfter(cur && cur.updatedAt, now) };
        if (cur) doc.entries[doc.entries.indexOf(cur)] = next;
        else doc.entries.push(next);
      }
    }
    Object.assign(s, { editing: false, editBy: '', editAt: stampAfter(s.editAt, now) });
  }

  /** შესწორება ნახა მდივანმა ან (who = 'ov') ზედამხედველმა */
  function markSeen(doc, month, who) {
    const s = sentOf(doc, month);
    if (s) s[who === 'ov' ? 'ovBase' : 'base'] = null;
  }

  /** რა შეიცვალა მას შემდეგ, რაც მდივანმა (who = 'ov' — ზედამხედველმა) ბოლოს ნახა: [{ id, name, part ('done' | 'studies' | 'note'), a, b }] */
  function sentChanges(doc, month, who) {
    const s = sentOf(doc, month);
    const from = s && (who === 'ov' ? s.ovBase : s.base);
    if (!from) return [];
    const names = new Map([...(doc.gone || []), ...doc.members].map((m) => [m.id, m.name]));
    return differ(from, s.entries).map((d) => ({ ...d, name: names.get(d.id) || _t('(სიაში აღარ არის)') }));
  }

  /** დღის ასლიდან აღდგენა: ასლის ანგარიშები ბრუნდება (ახალი დროით, რომ შერწყმისას მოიგოს), ასლის შემდეგ ჩაწერილი რჩება. */
  function restore(doc, backup, now) {
    const b = normalizeGroup(backup);
    for (const e of b.entries) {
      if (blank(e)) continue;
      const cur = entryOf(doc, e.month, e.memberId);
      if (cur && JSON.stringify({ ...cur, updatedAt: '' }) === JSON.stringify({ ...e, updatedAt: '' })) continue;
      const next = { ...e, updatedAt: stampAfter(cur && cur.updatedAt, now) };
      if (cur) doc.entries[doc.entries.indexOf(cur)] = next;
      else doc.entries.push(next);
    }
    for (const s of b.sent) if (!sentOf(doc, s.month)) doc.sent.push(s);
    doc.gone = goneFor(doc, [...doc.gone, ...b.gone, ...b.members]);
  }

  /* ---------------- სარკე (მთავარი პროგრამა) ---------------- */
  /** ჯგუფების სია ფაილებისთვის: კრების ჯგუფები + „ჯგუფის გარეშე“, თუ ასეთი მაუწყებელი არის. */
  function groupsFor(members, groups) {
    const list = (Array.isArray(groups) ? groups : []).filter((g) => isObj(g) && safeId(g.id) && g.id !== NO_GROUP).map((g) => ({ id: g.id, name: str(g.name, 60) || g.id, ...(safeId(g.overseerId) ? { overseerId: g.overseerId } : {}) }));
    const known = new Set(list.map((g) => g.id));
    if ((members || []).some((m) => isObj(m) && !known.has(m.groupId))) list.push({ id: NO_GROUP, name: _t('ჯგუფის გარეშე') });
    return list;
  }

  /** ამ ჯგუფის მაუწყებლები → ფაილის სარკე. აბრუნებს true-ს, თუ რამე შეიცვალა. */
  function mirrorGroup(doc, members, group, congregationName) {
    const ids = new Set((Array.isArray(arguments[4]) ? arguments[4] : []).map((g) => g.id));
    const inGroup = (m) => (group.id === NO_GROUP ? !m.groupId || !ids.has(m.groupId) : m.groupId === group.id);
    const next = (members || [])
      .filter((m) => isObj(m) && inGroup(m))
      .map(cleanMember)
      .filter(Boolean)
      .sort((a, b) => a.id.localeCompare(b.id));
    const prev = [...doc.members].sort((a, b) => a.id.localeCompare(b.id));
    const name = str(congregationName, 120);
    const gname = str(group.name, 60);
    const overseerId = safeId(group.overseerId) ? group.overseerId : '';
    // ჯგუფიდან წასულის (წაშლილი ან სხვა ჯგუფში გადაყვანილი) სახელი მის ანგარიშებთან რჩება
    const gone = goneFor({ members: next, entries: doc.entries, sent: doc.sent }, [...prev, ...(doc.gone || [])]);
    if (JSON.stringify(prev) === JSON.stringify(next) && JSON.stringify(gone) === JSON.stringify(doc.gone || []) && doc.congregationName === name && doc.groupName === gname && doc.groupId === group.id && (doc.overseerId || '') === overseerId) return false;
    doc.members = next;
    doc.gone = gone;
    doc.congregationName = name;
    doc.groupName = gname;
    doc.overseerId = overseerId;
    doc.groupId = group.id;
    return true;
  }

  /* ---------------- შერწყმა ----------------
     ჩანაწერების დონეზე: იგივე id-დან რჩება გვიან შეცვლილი (ტოლობისას — remote).
     სარკე: membersFrom = 'local' (მთავარი პროგრამა) ან 'remote' (პასუხისმგებელი). */
  function mergeGroup(local, remote, opts) {
    const o = opts || {};
    const L = normalizeGroup(local);
    const R = normalizeGroup(remote);
    const fromLocal = o.membersFrom === 'local';
    const out = emptyGroup(fromLocal ? L.groupId : R.groupId, fromLocal ? L.groupName : R.groupName || L.groupName);
    out.rev = Math.max(L.rev, R.rev);
    out.members = fromLocal ? L.members : R.members;
    out.overseerId = fromLocal ? L.overseerId : R.overseerId;
    out.congregationName = fromLocal ? L.congregationName : R.congregationName || L.congregationName;
    const map = new Map(R.entries.map((e) => [e.id, e]));
    for (const e of L.entries) {
      const r = map.get(e.id);
      if (!r || e.updatedAt > r.updatedAt) map.set(e.id, e);
    }
    out.entries = [...map.values()];
    out.sent = mergeSent(L.sent, R.sent, L.entries, R.entries);
    // წასულების სახელები ორივე მხრიდან; ვინც ერთ მხარეს ჯერ კიდევ სიაშია, მისი სახელიც გამოდგება
    out.gone = goneFor(out, [...R.gone, ...L.gone, ...R.members, ...L.members]);
    return out;
  }

  /** გაგზავნილი თვეები: ბოლო გაგზავნა რჩება, მაგრამ თუ მეორემ იმავე დროს სხვა მაუწყებელი გაასწორა და გაგზავნა, ისიც შედის;
      ერთი და იგივე გაგზავნისას „ვნახე“ და „გასწორება“ ორივე მხრიდან ერთიანდება. aLive, bLive — მხარეების ჩანაწერები. */
  function mergeSent(a, b, aLive, bLive) {
    const map = new Map(b.map((s) => [s.month, s]));
    for (const s of a) {
      const r = map.get(s.month);
      if (!r) map.set(s.month, s);
      else if (s.at > r.at) map.set(s.month, joinSent(s, r, aLive, bLive));
      else if (s.at < r.at) map.set(s.month, joinSent(r, s, bLive, aLive));
      else {
        const e = s.editAt > r.editAt ? s : r;
        const same = JSON.stringify(s.entries) === JSON.stringify(r.entries);
        // ერთ მხარეს ამ გაგზავნას მეორის შესწორება უკვე დამატებული აქვს (joinSent) — უფრო სრული რჩება, თავისი სიახლეებით
        const full = same || !unseen(r, s, bLive, aLive).size ? r : unseen(s, r, aLive, bLive).size ? joinSent(r, s, bLive, aLive) : s;
        const seen = same ? { base: s.base && r.base ? r.base : null, ovBase: s.ovBase && r.ovBase ? r.ovBase : null } : {};
        map.set(s.month, { ...full, ...seen, editing: e.editing, editBy: e.editBy, editAt: e.editAt });
      }
    }
    return [...map.values()].sort((x, y) => x.month.localeCompare(y.month));
  }

  /** ვისი ჩანაწერია l-ში ისეთი, რომელიც w-ს გამგზავნს არ უნახავს: მის ასლში (wLive) უფრო ძველი დრო აწერია. */
  function unseen(w, l, wLive, lLive) {
    const at = (list, id) => {
      const e = list.find((x) => x.memberId === id && x.month === w.month);
      return e ? e.updatedAt : '';
    };
    const taken = new Set(l.entries.filter((e) => e.updatedAt > at(wLive, e.memberId)).map((e) => e.memberId));
    // l-ის გამგზავნმა ჩანაწერი გაასუფთავა და ისე გაგზავნა (ახლა არ ასწორებს): w-შიც აღარ რჩება
    if (!l.editing) for (const e of w.entries) if (!l.entries.some((x) => x.memberId === e.memberId) && at(lLive, e.memberId) > at(wLive, e.memberId)) taken.add(e.memberId);
    return taken;
  }

  /** ორი გაგზავნა ერთ თვეზე: w — გვიანდელი, l — წინა. ჩვეულებრივ w უკვე შეიცავს l-ს და არაფერი იცვლება;
      თუ ორივემ ერთდროულად გაასწორა, l-ის უნახავი ჩანაწერებიც ემატება. */
  function joinSent(w, l, wLive, lLive) {
    const taken = unseen(w, l, wLive, lLive);
    if (!taken.size) return w;
    const swap = (list, from, ids) => [...list.filter((e) => !ids(e.memberId)), ...from.filter((e) => ids(e.memberId))];
    const has = (id) => taken.has(id);
    const entries = swap(w.entries, l.entries, has);
    // თითოეულს მხოლოდ მეორის შესწორება ეცნობება: თავისი სიახლე არ არის
    const key = (s) => (s.by === 'sec' ? 'ovBase' : 'base');
    const out = { ...w, entries, base: null, ovBase: null };
    if (key(w) === key(l)) out[key(w)] = w[key(w)] || l[key(l)];
    else {
      if (w[key(w)]) out[key(w)] = swap(w[key(w)], entries, has);
      if (l[key(l)]) out[key(l)] = swap(l[key(l)], entries, (id) => !has(id));
    }
    for (const k of ['base', 'ovBase']) if (out[k] && !differ(out[k], entries).length) out[k] = null;
    return cleanSent(out);
  }

  function sameGroup(a, b) {
    const strip = (d) => {
      const n = normalizeGroup(d);
      delete n.rev;
      n.members.sort((x, y) => x.id.localeCompare(y.id));
      n.entries.sort((x, y) => x.id.localeCompare(y.id));
      return JSON.stringify(n);
    };
    return strip(a) === strip(b);
  }
  function sameIndex(a, b) {
    const strip = (d) => {
      const n = normalizeIndex(d);
      delete n.rev;
      n.groups.sort((x, y) => x.id.localeCompare(y.id));
      return JSON.stringify(n);
    };
    return strip(a) === strip(b);
  }

  /* ---------------- თვის სია და ჯამები ---------------- */
  /**
   * ერთი ჯგუფის თვე: აქტიური მაუწყებლები (და არააქტიურები, თუ ამ თვეს ჩანაწერი აქვთ).
   * რიგი: ზედამხედველი, ძმები, დები, მერე ვისაც სქესი არ უწერია; შიგნით ანბანით. byName — მთელი სია ანბანით.
   * [{ member, entry (ან null), kind }]
   */
  function groupMonth(doc, month, names, byName) {
    const rows = [];
    for (const m of doc.members) {
      const e = entryOf(doc, month, m.id);
      rows.push({ member: m, entry: e && !blank(e) ? e : null, kind: e && !blank(e) ? e.kind : defaultKind(m) });
    }
    // ჯგუფიდან წასული, მაგრამ ამ თვის ჩანაწერი აქვს — ისტორია რომ არ დაიკარგოს
    const known = new Set(doc.members.map((m) => m.id));
    for (const e of doc.entries) {
      if (e.month !== month || known.has(e.memberId) || blank(e)) continue;
      // names (id → სახელი, სხვა ჯგუფების სიებიდან): სხვა ჯგუფში გადაყვანილი მაუწყებელი სახელით ჩანს
      const elsewhere = names && names.get(e.memberId);
      const left = (doc.gone || []).find((m) => m.id === e.memberId);
      rows.push({ member: { id: e.memberId, name: elsewhere || (left && left.name) || _t('(სიაში აღარ არის)'), active: false, pioneer: false, gone: true, moved: !!elsewhere }, entry: e, kind: e.kind });
    }
    const rank = (m) => (byName ? 0 : m.id === doc.overseerId && !m.gone ? 0 : m.gender === 'm' ? 1 : m.gender === 'f' ? 2 : 3);
    return rows.sort((a, b) => rank(a.member) - rank(b.member) || a.member.name.localeCompare(b.member.name));
  }

  /**
   * კრების თვიური ჯამი (როგორც კრების ანგარიშში): docs — ყველა ჯგუფის ფაილი.
   * { publishers: { count, studies }, aux: { count, hours, studies }, pioneers: { count, hours, studies },
   *   notShared, missing (აქტიური, ჯერ არ ჩაუბარებია), total (აქტიური მაუწყებლები) }
   * only — მხოლოდ ამ ფაილების მაუწყებლები (ზედამხედველის ჯგუფი); docs მაინც ყველაა, რომ გადმოყვანილი სწორად ჩაითვალოს.
   */
  function summary(docs, month, only) {
    const out = { publishers: { count: 0, studies: 0 }, aux: { count: 0, hours: 0, studies: 0 }, pioneers: { count: 0, hours: 0, studies: 0 }, notShared: 0, missing: 0, total: 0 };
    // მაუწყებელი ერთხელ ითვლება. სხვა ჯგუფში გადაყვანილს ძველი ჯგუფის ფაილში ამ თვის ჩანაწერი რჩება, ახალში კი
    // ცარიელი სტრიქონი ჩნდება (ან იქაც შეავსეს): ითვლება ახლანდელი ჯგუფის ჩანაწერი, თუ ჩაბარებულია — თორემ ძველის
    const byMember = new Map();
    for (const doc of docs) {
      for (const r of groupMonth(doc, month)) {
        const had = byMember.get(r.member.id);
        if (!had) {
          byMember.set(r.member.id, { ...r, doc });
          continue;
        }
        const cur = !r.member.gone || had.member.gone ? r : had;
        const other = cur === r ? had : r;
        const entry = reported(cur.entry) ? cur.entry : reported(other.entry) ? other.entry : cur.entry || other.entry;
        byMember.set(r.member.id, { member: cur.member, entry, kind: entry ? entry.kind : cur.kind, doc: cur === r ? doc : had.doc });
      }
    }
    for (const r of byMember.values()) {
      if (only && !only.includes(r.doc)) continue;
      if (!r.member.gone) out.total++;
      const e = r.entry;
      if (!reported(e)) {
        if (!r.member.gone) out.missing++;
        continue;
      }
      if (!e.shared) {
        out.notShared++;
        continue;
      }
      const b = e.kind === 'rp' ? out.pioneers : e.kind === 'ap' ? out.aux : out.publishers;
      b.count++;
      b.studies += e.studies || 0;
      if (b.hours !== undefined) b.hours += e.hours || 0;
    }
    return out;
  }

  /** ჯგუფის მოკლე მდგომარეობა თვეში: { total, done, missing: [მაუწყებელი] }. docs — ყველა ხელმისაწვდომი ჯგუფი:
      სხვა ჯგუფიდან ამ თვეს გადმოყვანილი, რომელმაც იქ უკვე ჩააბარა, ჩაბარებულად ითვლება (როგორც summary-ში). */
  function progress(doc, month, docs) {
    const elsewhere = new Set((docs || []).filter((d) => d !== doc).flatMap((d) => d.entries.filter((e) => e.month === month && reported(e)).map((e) => e.memberId)));
    const rows = groupMonth(doc, month).filter((r) => !r.member.gone);
    const missing = rows.filter((r) => !reported(r.entry) && !elsewhere.has(r.member.id)).map((r) => r.member);
    return { total: rows.length, done: rows.length - missing.length, missing };
  }

  /* ---------------- ტექსტი ---------------- */
  const MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
  const monthName = (month) => _t(MONTHS[month - 1]);
  const monthLabel = (key) => `${monthName(Number(key.slice(5, 7)))} ${key.slice(0, 4)}`;
  /** ანგარიშები ჩვეულებრივ წინა თვისთვის ბარდება: 1-დან 20-მდე — წინა თვე, მერე — მიმდინარე. */
  function defaultMonth(today) {
    const d = today ? new Date(`${today}T12:00:00`) : new Date();
    if (d.getDate() <= 20) d.setMonth(d.getMonth() - 1, 1);
    return monthKey(d.getFullYear(), d.getMonth() + 1);
  }
  function shiftMonth(key, delta) {
    const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + delta, 1);
    return monthKey(d.getFullYear(), d.getMonth() + 1);
  }

  /** კრების ანგარიში ტექსტად (გასაგზავნად ან ჩასაწერად). */
  function summaryText(docs, month, congregationName, only) {
    const s = summary(docs, month, only);
    return [
      `${congregationName ? `${congregationName} — ` : ''}${monthLabel(month)}`,
      '',
      _t('მაუწყებლები: {n}, ბიბლიის შესწავლები: {s}', { n: s.publishers.count, s: s.publishers.studies }),
      _t('დამხმარე პიონერები: {n}, საათები: {h}, ბიბლიის შესწავლები: {s}', { n: s.aux.count, h: s.aux.hours, s: s.aux.studies }),
      _t('პიონერები: {n}, საათები: {h}, ბიბლიის შესწავლები: {s}', { n: s.pioneers.count, h: s.pioneers.hours, s: s.pioneers.studies }),
      '',
      _t('ჯერ არ ჩაუბარებია: {n}', { n: s.missing }),
    ].join('\n');
  }

  /**
   * Excel-ის ფურცელი (Ubnebi.xlsx.build-ისთვის): ყველა ჯგუფი გვერდიგვერდ, თითოს ორი სვეტი — მაუწყებელი და საათები
   * (ვისაც საათები არ ეწერება — „დიახ“ ან „არა“; ცარიელი — ჯერ არ ჩაუბარებია).
   * list = [{ name, note (მაგ. „ჯერ არ გაუგზავნია“), noTotal (საათები არ ჩანს), rows: [{ name, hours, doneText }] }]
   * ბოლოში თითო ჯგუფის საათების ჯამია, მის ქვეშ კი — sum (summary()-ის პასუხი), თუ გადმოცემულია: { title, note, sum }.
   */
  function groupsSheet(list, month, title, total) {
    const col = (i) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
    const width = (g) => Math.min(40, Math.max(20, ...g.rows.map((r) => r.name.length + 3)));
    const last = Math.max(1, list.length * 2 - 1);
    const rows = [
      [{ v: [title, monthLabel(month)].filter(Boolean).join(' — '), s: 'ctitle' }],
      list.flatMap((g) => [{ v: [g.name, g.note].filter(Boolean).join('\n'), s: 'green' }, { v: '', s: 'green' }]),
      list.flatMap(() => [{ v: _t('მაუწყებელი'), s: 'head' }, { v: _t('საათები'), s: 'head' }]),
    ];
    const max = Math.max(0, ...list.map((g) => g.rows.length));
    for (let i = 0; i < max; i++) {
      rows.push(
        list.flatMap((g) => {
          const r = g.rows[i];
          if (!r) return [{ v: '', s: 'plain' }, { v: '', s: 'time' }]; // ცარიელი უჯრა მაინც იწერება: ზოგი პროგრამა გამოტოვებულზე ჩერდება
          return [{ v: r.name, s: 'plain' }, r.hours && r.doneText === String(r.hours) ? { v: r.hours, s: 'time', num: true } : { v: r.doneText || '', s: 'time' }];
        })
      );
    }
    rows.push(
      list.flatMap((g, i) => {
        const c = col(i * 2 + 1);
        const hours = g.rows.reduce((n, r) => n + (r.hours || 0), 0);
        return [{ v: _t('ჯამი'), s: 'head' }, g.noTotal || !g.rows.length ? { v: '', s: 'head' } : { v: hours, s: 'head', num: true, f: `SUM(${c}4:${c}${3 + g.rows.length})` }];
      })
    );
    const cols = list.flatMap((g) => [width(g), 10]);
    if (total) {
      const s = total.sum;
      const n = (v) => (v === undefined ? { v: '', s: 'time' } : { v, s: 'time', num: true });
      const line = (label, b) => [{ v: label, s: 'plain' }, n(b.count), n(b.hours), n(b.studies)];
      rows.push([], [total.title, _t('რაოდ.'), _t('საათი'), _t('შესწავლა')].map((v) => ({ v, s: 'head' })));
      rows.push(line(_t('მაუწყებლები'), s.publishers), line(_t('დამხმარე პიონერები'), s.aux), line(_t('პიონერები'), s.pioneers));
      const notes = [s.notShared ? _t('არ უმსახურია: {n}', { n: s.notShared }) : '', s.missing ? _t('ჯერ არ ჩაუბარებია: {n}', { n: s.missing }) : '', total.note || ''];
      for (const v of notes) if (v) rows.push([{ v, s: 'plain' }]);
      while (cols.length < 4) cols.push(12);
      cols[0] = Math.max(cols[0], 24);
    }
    return {
      name: monthLabel(month),
      cols,
      rows,
      merges: [`A1:${col(last)}1`, ...list.map((_, i) => `${col(i * 2)}2:${col(i * 2 + 1)}2`)],
      heights: { 0: 28, 1: list.some((g) => g.note) ? 34 : 20 },
      landscape: list.length > 2,
      titleRows: 3,
      onePage: true,
    };
  }

  /* ---------------- ჩასმა Excel-იდან / ჯგუფის სიიდან ----------------
     უჯრის ტექსტი → ველის მნიშვნელობა. გვერდი (public/app/reports.js) მხოლოდ სვეტებს ადგენს და სტრიქონს პოულობს. */
  const PASTE_NUM = /^\d+([.,]\d+)?$/;
  const PASTE_YES = ['დიახ', 'დ', 'კი', 'ki', 'diax', 'yes', 'y', 'да', 'д', '1', '+', '✓', '✔', 'x', 'х', 'v'];
  const PASTE_NO = ['არა', 'ა', 'ara', 'no', 'n', 'нет', 'н', '0', '-', '—', '–'];
  const pasteNorm = (s) =>
    String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[.,;:()"'«»„“]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  /** „იმსახურა“: 'yes' | 'no' | '' (ცარიელი) | undefined (ვერ გაიგო). 0 და 1 აქ „არა“ / „დიახ“ არის. */
  function parseShared(t) {
    const s = pasteNorm(t);
    if (!s) return '';
    if (PASTE_YES.includes(s)) return 'yes';
    if (PASTE_NO.includes(s)) return 'no';
    return undefined;
  }
  /**
   * ერთი უჯრა „იმსახურა / საათები“ → { shared, hours, kind }; undefined — ვერ გაიგო. მაუწყებელს დიახ ან არა ეწერება,
   * პიონერს — საათები. მაუწყებელთან ჩაწერილი რიცხვი (0 და 1-ის გარდა) საათებია: ამ თვეში დამხმარე პიონერია.
   */
  function parseDone(t, kind) {
    const s = pasteNorm(t);
    const raw = String(t == null ? '' : t).trim();
    if (PASTE_NUM.test(raw) && !(kind === 'p' && (raw === '0' || raw === '1'))) {
      const hours = count(raw, MAX_HOURS);
      return hours ? { shared: true, hours, kind: kind === 'p' ? 'ap' : kind } : { shared: false, hours: null, kind };
    }
    if (!s && !raw) return { shared: null, hours: null, kind };
    const v = parseShared(raw);
    return v ? { shared: v === 'yes', hours: null, kind } : undefined;
  }
  /** ჩანაწერი → ამ უჯრის ტექსტი: საათები, „დიახ“, „არა“ ან ცარიელი. */
  const doneText = (e) => (!e || e.shared === null ? '' : e.shared === false ? _t('არა') : e.hours ? String(e.hours) : _t('დიახ'));

  function parseKind(t) {
    const s = pasteNorm(t);
    if (!s) return undefined;
    if (/დამხ|^დპ$|aux|^ap$|подсоб|^пп$/.test(s)) return 'ap';
    if (/პიონ|^რპ$|^პ$|pioneer|^rp$|пионер|^п$/.test(s)) return 'rp';
    if (/მაუწ|publisher|^p$|возв|^в$/.test(s)) return 'p';
    return undefined;
  }
  /**
   * ჩასმული სტრიქონი → ველების მნიშვნელობები. fields[j] — j-ური სვეტის ველი (null და 'name' გამოტოვებულია),
   * kind — მაუწყებლის ახლანდელი სახე ('p' | 'ap' | 'rp'). ცარიელი უჯრა შეყვანილს არ შლის.
   * „იმსახურა“ და „საათები“ ერთ ველში (done) იყრება. „იმსახურა“-ს ადგილას რიცხვი საათებია (0 და 1-ის გარდა); მაუწყებელს
   * საათები არ ეწერება, ესე იგი ამ თვეში დამხმარე პიონერია. საათების სვეტში 0 ჯერ არაფერს ნიშნავს.
   */
  function pasteRow(fields, cells, kind) {
    const values = {};
    let shared;
    let hours = '';
    fields.forEach((f, j) => {
      if (!f || f === 'name') return;
      const cell = cells[j] == null ? '' : String(cells[j]);
      if (!cell.trim()) return;
      if (f === 'aux') {
        if (parseShared(cell) === 'yes') values.kind = 'ap';
      } else if (f === 'shared') {
        shared = parseShared(cell);
        if (shared === undefined && PASTE_NUM.test(cell.trim())) hours = cell.trim();
        else if (shared === undefined) values.done = cell; // ვერ გაიგო — ცხრილი მონიშნავს
      } else if (f === 'hours') {
        if (!PASTE_NUM.test(cell.trim())) values.done = cell;
        else if (count(cell.trim(), MAX_HOURS)) hours = cell.trim();
      } else values[f] = cell;
    });
    if (shared === 'no') values.done = _t('არა');
    else if (hours) {
      values.done = hours;
      if (kind === 'p' && !values.kind) values.kind = 'ap';
    } else if (shared === 'yes') values.done = _t('დიახ');
    return values;
  }

  return {
    VERSION,
    NO_GROUP,
    SEND_FROM,
    KINDS,
    MAX_HOURS,
    MAX_STUDIES,
    ReportsError,
    restore,
    emptyIndex,
    emptyGroup,
    normalizeIndex,
    normalizeGroup,
    validMonth,
    monthKey,
    entryId,
    entryOf,
    blank,
    reported,
    defaultKind,
    setEntry,
    clearEntry,
    saveRow,
    sentOf,
    sendState,
    checkOpen,
    editedByOther,
    sentDoc,
    send,
    startEdit,
    cancelEdit,
    markSeen,
    sentChanges,
    parseDone,
    doneText,
    groupsFor,
    mirrorGroup,
    mergeGroup,
    sameGroup,
    sameIndex,
    groupMonth,
    summary,
    progress,
    monthName,
    monthLabel,
    defaultMonth,
    shiftMonth,
    summaryText,
    groupsSheet,
    pasteNorm,
    parseShared,
    parseKind,
    pasteRow,
  };
});
