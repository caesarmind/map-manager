/**
 * უბნების მენეჯერი — მსახურების ანგარიშები (წმინდა ფუნქციები; Node-შიც და ბრაუზერშიც: window.Ubnebi.reports).
 *
 * ანგარიშები კრების მთავარი ფაილისგან (db.json) ცალკეა. Drive-ზე, კრების საქაღალდეში:
 *   reports.json         — სარჩევი: { v, rev, kind: 'index', congregationName, groups: [{ id, name, fileId }] }
 *   reports-<ჯგუფი>.json — თითო სამქადაგებლო ჯგუფს თავისი ფაილი:
 *     { v, rev, kind: 'group', groupId, groupName, congregationName,
 *       members: [{ id, name, active, pioneer }]                                   ← სარკე db.json-იდან (მხოლოდ ამ ჯგუფის)
 *       gone: [{ id, name }]                                                       ← ვინც ჯგუფში აღარ არის, მაგრამ ანგარიში აქვს (სახელისთვის)
 *       entries: [{ id: '<თვე>|<მაუწყებელი>', month: 'YYYY-MM', memberId,
 *                   shared (true | false | null — ჯერ არ ჩაუბარებია), kind ('p' მაუწყებელი | 'ap' დამხმარე პიონერი | 'rp' პიონერი),
 *                   kindSet (true — სახეობა ხელით აირჩიეს, მაუწყებლის ნიშნისგან განსხვავებული),
 *                   studies (ბიბლიის შესწავლები | null), hours (საათები | null), note, updatedAt }] }
 *
 * ჯგუფი ცალკე ფაილშია, რომ შემდგომ ჯგუფის ზედამხედველს მხოლოდ თავისი ჯგუფის ფაილზე მიეცეს წვდომა.
 * ანგარიშების პასუხისმგებელს ყველა ფაილზე აქვს წვდომა (სარჩევზე — მხოლოდ წაკითხვის).
 * სარკეს და სარჩევს წერს მხოლოდ მთავარი პროგრამა (მფლობელი); ფაილებიდან db.json-ში არაფერი ბრუნდება.
 * ჩანაწერი არ იშლება: გასუფთავებული ჩანაწერი ველებით null რჩება (შერწყმისას რომ ძველი არ დაბრუნდეს).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).reports = factory();
})(typeof self !== 'undefined' ? self : this, function () {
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
  const emptyGroup = (groupId, groupName) => ({ v: VERSION, rev: 0, kind: 'group', groupId: groupId || NO_GROUP, groupName: groupName || '', congregationName: '', members: [], gone: [], entries: [] });

  function cleanMember(m) {
    if (!isObj(m) || !safeId(m.id)) return null;
    const name = str(m.name, 120);
    if (!name) return null;
    return { id: m.id, name, active: m.active !== false, pioneer: m.pioneer === true };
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
    return d;
  }

  /** წასულების სახელები: მხოლოდ ისინი, ვინც ჯგუფში აღარ არის და შევსებული ანგარიში აქვს. */
  function goneFor(doc, list) {
    const here = new Set(doc.members.map((m) => m.id));
    const filled = new Set(doc.entries.filter((e) => !blank(e)).map((e) => e.memberId));
    return uniq(list.map(cleanGone), (m) => m.id)
      .filter((m) => !here.has(m.id) && filled.has(m.id))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  function normalizeGroup(x) {
    if (!isObj(x)) return emptyGroup();
    const d = emptyGroup(safeId(x.groupId) ? x.groupId : NO_GROUP, str(x.groupName, 60));
    d.rev = Number(x.rev) > 0 ? Math.floor(Number(x.rev)) : 0;
    d.congregationName = str(x.congregationName, 120);
    d.members = uniq((Array.isArray(x.members) ? x.members : []).map(cleanMember), (m) => m.id);
    // ერთ თვეზე ერთ მაუწყებელს ერთი ჩანაწერი: დუბლიკატიდან ბოლოს შეცვლილი რჩება
    const map = new Map();
    for (const e of (Array.isArray(x.entries) ? x.entries : []).map(cleanEntry)) {
      if (!e) continue;
      const had = map.get(e.id);
      if (!had || e.updatedAt > had.updatedAt) map.set(e.id, e);
    }
    d.entries = [...map.values()];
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
    if ('note' in b) next.note = str(b.note, 200);
    if (next.kind === 'p') next.hours = null;
    // საათები ან შესწავლა ჩაწერა — ესე იგი იმსახურა
    if (next.shared === null && ((next.hours || 0) > 0 || (next.studies || 0) > 0)) next.shared = true;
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
    doc.gone = goneFor(doc, [...doc.gone, ...b.gone, ...b.members]);
  }

  /* ---------------- სარკე (მთავარი პროგრამა) ---------------- */
  /** ჯგუფების სია ფაილებისთვის: კრების ჯგუფები + „ჯგუფის გარეშე“, თუ ასეთი მაუწყებელი არის. */
  function groupsFor(members, groups) {
    const list = (Array.isArray(groups) ? groups : []).filter((g) => isObj(g) && safeId(g.id) && g.id !== NO_GROUP).map((g) => ({ id: g.id, name: str(g.name, 60) || g.id }));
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
    // ჯგუფიდან წასულის (წაშლილი ან სხვა ჯგუფში გადაყვანილი) სახელი მის ანგარიშებთან რჩება
    const gone = goneFor({ members: next, entries: doc.entries }, [...prev, ...(doc.gone || [])]);
    if (JSON.stringify(prev) === JSON.stringify(next) && JSON.stringify(gone) === JSON.stringify(doc.gone || []) && doc.congregationName === name && doc.groupName === gname && doc.groupId === group.id) return false;
    doc.members = next;
    doc.gone = gone;
    doc.congregationName = name;
    doc.groupName = gname;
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
    out.congregationName = fromLocal ? L.congregationName : R.congregationName || L.congregationName;
    const map = new Map(R.entries.map((e) => [e.id, e]));
    for (const e of L.entries) {
      const r = map.get(e.id);
      if (!r || e.updatedAt > r.updatedAt) map.set(e.id, e);
    }
    out.entries = [...map.values()];
    // წასულების სახელები ორივე მხრიდან; ვინც ერთ მხარეს ჯერ კიდევ სიაშია, მისი სახელიც გამოდგება
    out.gone = goneFor(out, [...R.gone, ...L.gone, ...R.members, ...L.members]);
    return out;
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
   * ერთი ჯგუფის თვე: აქტიური მაუწყებლები (და არააქტიურები, თუ ამ თვეს ჩანაწერი აქვთ), სახელით დალაგებული.
   * [{ member, entry (ან null), kind }]
   */
  function groupMonth(doc, month, names) {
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
    return rows.sort((a, b) => a.member.name.localeCompare(b.member.name));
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

  /* ---------------- ჩასმა Excel-იდან / ჯგუფის სიიდან ----------------
     უჯრის ტექსტი → ველის მნიშვნელობა. გვერდი (public/app/reports.js) მხოლოდ სვეტებს ადგენს და სტრიქონს პოულობს. */
  const PASTE_NUM = /^\d+([.,]\d+)?$/;
  const PASTE_YES = ['დიახ', 'კი', 'ki', 'diax', 'yes', 'y', 'да', 'д', '1', '+', '✓', '✔', 'x', 'х', 'v'];
  const PASTE_NO = ['არა', 'ara', 'no', 'n', 'нет', 'н', '0', '-', '—', '–'];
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
   * „იმსახურა“-ს ადგილას რიცხვი საათებია (0 და 1-ის გარდა); მაუწყებელს საათები არ ეწერება, ესე იგი ამ თვეში დამხმარე პიონერია.
   */
  function pasteRow(fields, cells, kind) {
    const values = {};
    fields.forEach((f, j) => {
      if (!f || f === 'name') return;
      const cell = cells[j] == null ? '' : String(cells[j]);
      if (!cell.trim()) return;
      if (f === 'aux') {
        if (parseShared(cell) === 'yes') values.kind = 'ap';
      } else if (f === 'shared' && parseShared(cell) === undefined && PASTE_NUM.test(cell.trim())) {
        values.shared = 'yes';
        values.hours = cell.trim();
        if (kind === 'p') values.kind = 'ap';
      } else values[f] = cell;
    });
    return values;
  }

  return {
    VERSION,
    NO_GROUP,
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
    pasteNorm,
    parseShared,
    parseKind,
    pasteRow,
  };
});
