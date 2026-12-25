/* „დაცული შენახვის“ ასლი (docs/device-storage-plan.md, ეტაპი 2): რა დევს db.json-ში, როცა კრება დაშიფრულია. სუფთა ლოგიკა;
 * Drive და მოწყობილობა — public/secure.js, კრიპტოგრაფია — src/keys.js.
 *
 * ასლი: { stamp: { wid, rev, by, at, h, sig }, body }. body — JSON ტექსტი { data, trail }, h — მისი ანაბეჭდი, by — ავტორი
 * მოწყობილობა. ასლს ავტორი ერთხელ აწერს ხელს; Drive-ზე თავიდან ვინც უნდა დადოს, ის ვერაფერს შეცვლის.
 *
 * trail — ბოლო ცვლილებები ჯაჭვად: { wid, parent, by, at, p, sig }, p — JSON ტექსტი: რა შეცვალა ავტორმა parent-თან შედარებით.
 * ვერსიების ისტორია Drive-ზე იშლება, ამიტომ ვის რა შეუცვლია, მიმღები აქედან იგებს და უფლებას თავისი ასლიდან დაწყებული ნაბიჯ-ნაბიჯ
 * ამოწმებს (domain.verifyStep). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./keys'), require('./domain'));
  else (root.Ubnebi = root.Ubnebi || {}).secure = factory(root.Ubnebi.keys, root.Ubnebi.domain);
})(typeof self !== 'undefined' ? self : this, function (K, domain) {
  'use strict';

  const SCHEMA = 3; // ძველი ვერსიები (domain.tooNew) ასეთ ფაილს არ გადაწერენ და განახლებას ითხოვენ
  const TRAIL_STEPS = 100;
  const TRAIL_BYTES = 512 * 1024;
  const LISTS = [...domain.COLLECTIONS, 'log', 'tombstones'];
  const MAPS = ['settings', 'images'];
  const J = JSON.stringify;

  const keyOf = (area, x) => (area === 'tombstones' ? `${x.collection}:${x.id}` : x.id);
  const entries = (d, area) => new Map(MAPS.includes(area) ? Object.entries(d[area] || {}) : (d[area] || []).map((x) => [keyOf(area, x), x]));

  /** რა განსხვავდება: { set: { ნაწილი: [[გასაღები, მნიშვნელობა]] }, del: { ნაწილი: [გასაღები] } } */
  function diff(a, b) {
    const set = {};
    const del = {};
    for (const area of [...LISTS, ...MAPS]) {
      const x = entries(a, area);
      const y = entries(b, area);
      const s = [...y].filter(([k, v]) => v !== undefined && (!x.has(k) || J(x.get(k)) !== J(v)));
      const d = [...x.keys()].filter((k) => !y.has(k));
      if (s.length) set[area] = s;
      if (d.length) del[area] = d;
    }
    return { set, del };
  }
  function apply(a, p) {
    const out = { ...a };
    for (const area of [...LISTS, ...MAPS]) {
      const s = (p.set && p.set[area]) || [];
      const d = (p.del && p.del[area]) || [];
      if (!s.length && !d.length) continue;
      const m = entries(a, area);
      for (const k of d) m.delete(k);
      for (const [k, v] of s) m.set(k, v);
      out[area] = MAPS.includes(area) ? Object.fromEntries(m) : [...m.values()];
    }
    return domain.normalize(out);
  }

  /** ახალი ასლი. base — რაზეც ავტორმა ააშენა (base.wid — წინა ასლი), trail — წინა ასლის ჯაჭვი. */
  async function make({ dev, root, data, base, trail, at }) {
    const parent = (base && base.wid) || null;
    const p = J(diff(base || domain.normalize(null), data));
    const step = { wid: data.wid, parent, by: dev.id, at, p, sig: await K.signText(dev.signKey, 'step', root, data.wid, parent, at, await K.hash(p)) };
    let kept = [...(trail || []), step].slice(-TRAIL_STEPS);
    while (kept.length && kept.reduce((n, s) => n + s.p.length, 0) > TRAIL_BYTES) kept = kept.slice(1);
    const body = J({ data, trail: kept });
    const h = await K.hash(body);
    return { stamp: { wid: data.wid, rev: data.rev, by: dev.id, at, h, sig: await K.signText(dev.signKey, 'copy', root, data.wid, data.rev, at, h) }, body };
  }

  /** who = { root, reg, trust }: მფლობელის გასაღები, მოწყობილობების სია და K.trust-ის შედეგი. */
  const deviceOf = (who, id) => (who.trust.get(id) && who.trust.get(id).ok && who.reg.list[id]) || null;
  /** კრების ასლს მხოლოდ კრების მოწყობილობა აწერს ხელს: ცალკე ფაილით მოწვეულს (solo) კრება არ აქვს. */
  const signerOf = (who, id) => (deviceOf(who, id) && !who.reg.list[id].solo ? who.reg.list[id] : null);
  async function stampOk(s, who) {
    if (!s || typeof s.wid !== 'string' || !Number.isInteger(s.rev) || typeof s.h !== 'string') return false;
    const d = signerOf(who, s.by);
    return !!d && K.verifyText(d.sign, s.sig, 'copy', who.root, s.wid, s.rev, s.at, s.h);
  }
  /** ასლის შიგთავსი { data, trail } ან null, თუ ხელმოწერილს არ ემთხვევა. */
  async function read(copy) {
    if ((await K.hash(copy.body)) !== copy.stamp.h) return null;
    try {
      const r = JSON.parse(copy.body);
      return r.data && r.data.wid === copy.stamp.wid && r.data.rev === copy.stamp.rev && !domain.tooNew(r.data) ? { data: r.data, trail: Array.isArray(r.trail) ? r.trail : [] } : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------- გაყოფილი ისტორია ----------
     ორმა ერთი და იგივე ასლიდან ააშენა და ერთმა მეორე გადაფარა (ან Drive-ზე ვიღაცამ ძველი ასლი დააბრუნა). საერთო ასლი აღარავის აქვს, მაგრამ
     ორივე ჯაჭვში წერია, რა შეიცვალა მის მერე: რასაც ერთი მხარე არ შეხებია, მასთან საერთო მნიშვნელობა დარჩა. */
  function chainOf(c) {
    const out = new Map([[c.data.wid, c.trail.length]]);
    for (let i = c.trail.length - 1, want = c.data.wid; i >= 0; i--) {
      const s = c.trail[i];
      if (!s || s.wid !== want || typeof s.p !== 'string' || !s.parent) break;
      out.set(s.parent, i);
      want = s.parent;
    }
    return out;
  }
  function touched(steps) {
    const out = new Set();
    for (const s of steps) {
      const p = JSON.parse(s.p);
      for (const [area, list] of Object.entries(p.set || {})) for (const [k] of list) out.add(`${area}|${k}`);
      for (const [area, list] of Object.entries(p.del || {})) for (const k of list) out.add(`${area}|${k}`);
    }
    return out;
  }
  /** ბოლო საერთო ასლი ან null. რასაც ორივე შეეხო, აკლია: შერწყმა მას ორივე მხარეს დამატებულად თვლის. */
  function common(mine, theirs) {
    try {
      const a = chainOf(mine);
      const b = chainOf(theirs);
      const wid = [...a.keys()].find((w) => b.has(w));
      if (!wid) return null;
      const byMe = touched(mine.trail.slice(a.get(wid)));
      const byThem = touched(theirs.trail.slice(b.get(wid)));
      const out = { ...theirs.data, wid, wids: [wid] };
      for (const area of [...LISTS, ...MAPS]) {
        const x = entries(mine.data, area);
        const y = entries(theirs.data, area);
        const m = new Map();
        for (const k of new Set([...y.keys(), ...x.keys()])) {
          const from = !byMe.has(`${area}|${k}`) ? x : !byThem.has(`${area}|${k}`) ? y : null;
          if (from && from.has(k)) m.set(k, from.get(k));
        }
        out[area] = MAPS.includes(area) ? Object.fromEntries(m) : [...m.values()];
      }
      return domain.normalize(out);
    } catch (e) {
      return null; // დაზიანებული ჯაჭვი
    }
  }

  /**
   * ჰქონდათ თუ არა ავტორებს ამის უფლება. bases — ამ მოწყობილობის სანდო ასლები (ბოლო და მისი წინა), ახლიდან ძველისკენ.
   * აბრუნებს { data, rejected, unverified } — როგორც sync.js-ის verifyRemote.
   */
  async function verify({ data, trail, stamp }, bases, who) {
    const owner = (id, at) => K.ownerDevice(who.reg, who.trust, id, at);
    const head = domain.normalize(data);
    if (owner(stamp.by, stamp.at)) return { data: head, rejected: [] };
    const local = bases.find(Boolean);
    if (!local) return { data: head, rejected: [], unverified: 'join' };
    const chain = await steps(trail, bases, stamp.wid, who);
    if (!chain) {
      // ჯაჭვი ჩვენამდე ვერ მოდის (დიდი ხნის წინ ვნახეთ ან შუაში გათიშული მოწყობილობაა): როლებს არ ვიღებთ, სანამ მფლობელი არ გამოაქვეყნებს
      // ყველაფრის შეცვლა მხოლოდ სრულ რედაქტორს შეუძლია; სხვის ასეთ ასლს საერთოდ არ ვიღებთ
      const caps = domain.capsOf(local.settings, who.reg.list[stamp.by].email);
      if (!domain.EDITOR_CAPS.every((c) => caps.includes(c))) return { data: local, rejected: [], unverified: 'signer' };
      const differ = domain.ROLE_KEYS.filter((k) => J(local.settings[k]) !== J(head.settings[k]));
      if (!differ.length) return { data: head, rejected: [], unverified: 'same' };
      const settings = { ...head.settings };
      for (const k of differ) {
        if (local.settings[k] === undefined) delete settings[k];
        else settings[k] = local.settings[k];
      }
      return { data: { ...head, settings }, rejected: [], unverified: 'held' };
    }
    let trusted = chain.base;
    let prev = chain.base;
    const rejected = [];
    for (const s of chain.list) {
      const by = who.reg.list[s.by].email;
      const cur = apply(prev, JSON.parse(s.p));
      const res = domain.verifyStep(trusted, cur, { owner: owner(s.by, s.at), email: by }, prev);
      for (const x of res.rejected) if (!rejected.some((y) => y.collection === x.collection && y.id === x.id && y.by === by)) rejected.push({ ...x, by });
      trusted = res.data;
      prev = cur;
    }
    return { data: { ...inOrder(trusted, head), rev: head.rev, wid: head.wid, wids: head.wids, updatedAt: head.updatedAt, updatedBy: head.updatedBy }, rejected };
  }
  /** ჯაჭვის ის ნაწილი, რომელიც ჩვენი ერთ-ერთი ასლიდან ახლანდელამდე უწყვეტია და ყველა ხელმოწერა მოქმედებს. */
  async function steps(trail, bases, wid, who) {
    for (const base of bases) {
      const from = base && base.wid ? trail.findIndex((s) => s && s.parent === base.wid) : -1;
      if (from < 0) continue;
      const list = trail.slice(from);
      if (list[list.length - 1].wid !== wid || list.some((s, i) => i && s.parent !== list[i - 1].wid)) continue;
      let good = true;
      for (const s of list) {
        const d = signerOf(who, s.by);
        if (!d || typeof s.p !== 'string' || !(await K.verifyText(d.sign, s.sig, 'step', who.root, s.wid, s.parent, s.at, await K.hash(s.p)))) good = false;
      }
      if (good) return { base, list };
    }
    return null;
  }
  function inOrder(d, like) {
    const out = { ...d };
    for (const area of LISTS) {
      const at = new Map((like[area] || []).map((x, i) => [keyOf(area, x), i]));
      const pos = (x) => (at.has(keyOf(area, x)) ? at.get(keyOf(area, x)) : Infinity);
      out[area] = [...d[area]].sort((x, y) => (pos(x) === pos(y) ? 0 : pos(x) - pos(y)));
    }
    return out;
  }

  /* ---------- სტენდისა და ანგარიშების ფაილები (public/secure-files.js) ----------
   * ასლი: { stamp: { wid, rev, by, at, was, h, sig }, body } — body დოკუმენტის JSON-ია, was — წინა ასლების ნიშნები. ხელმოწერაში ფაილის
   * id-იც შედის: ერთი ჯგუფის ასლი მეორისაში არ გამოდგება. უფლებას აქ Drive ამოწმებს: ვისაც ფაილი აქვს, ის წერს. */
  const WAS = 20;
  const fileParts = (root, file, s) => ['file', root, file, s.wid, s.rev, s.at, s.was, s.h];
  async function makeFile({ dev, root, file, doc, wid, last, at }) {
    const body = J(doc);
    const s = { wid, rev: Number(doc.rev) || 0, by: dev.id, at, was: last ? [last.wid, ...last.was].slice(0, WAS) : [], h: await K.hash(body) };
    return { stamp: { ...s, sig: await K.signText(dev.signKey, ...fileParts(root, file, s)) }, body };
  }
  async function fileOk(s, file, who) {
    if (!s || typeof s.wid !== 'string' || !Number.isInteger(s.rev) || typeof s.h !== 'string' || !Array.isArray(s.was)) return false;
    const d = deviceOf(who, s.by);
    return !!d && K.verifyText(d.sign, s.sig, ...fileParts(who.root, file, s));
  }
  async function readFile(copy) {
    if (typeof copy.body !== 'string' || (await K.hash(copy.body)) !== copy.stamp.h) return null;
    try {
      return JSON.parse(copy.body);
    } catch (e) {
      return null;
    }
  }

  /* ---------- სურათები (public/secure-pack.js) ----------
   * ნიშანი { wid, by, at, ids, h, sig }: ids — რომელი სურათები დაიდო, h — პაკეტის გასაღების ანაბეჭდი. */
  const packParts = (root, folder, s) => ['pack', root, folder, s.wid, s.at, s.ids, s.h];
  async function makePack({ dev, root, folder, ids, secret, wid, at }) {
    const s = { wid, by: dev.id, at, ids, h: await K.hash(secret) };
    return { ...s, sig: await K.signText(dev.signKey, ...packParts(root, folder, s)) };
  }
  async function packOk(s, folder, who) {
    if (!s || typeof s.wid !== 'string' || typeof s.h !== 'string' || !Array.isArray(s.ids)) return false;
    const d = signerOf(who, s.by);
    return !!d && K.verifyText(d.sign, s.sig, ...packParts(who.root, folder, s));
  }

  return { SCHEMA, diff, apply, common, make, stampOk, read, verify, makeFile, fileOk, readFile, makePack, packOk };
});
