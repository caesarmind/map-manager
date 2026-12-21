/* უბნების მენეჯერი — მსახურების ანგარიშების ლოკალური ასლი და სინქრონიზაცია (window.ReportsStore).
 *
 * ასლი იმავე IndexedDB-შია, სადაც დანარჩენი (kv: "reports") — დემოში დემო-ბაზაშია, მოწყობილობის
 * გასუფთავებისას კი დანარჩენთან ერთად იშლება. Drive-ზე: reports.json (სარჩევი) და reports-<ჯგუფი>.json.
 *
 * ორი რეჟიმი:
 *   main — მთავარი პროგრამა (მხოლოდ კრების მფლობელი): სარკესა და სარჩევს ის წერს, ფაილებსაც ის ქმნის;
 *   solo — ანგარიშების პასუხისმგებელი (LocalStore.meta.reports): ხედავს მხოლოდ ამ ფაილებს, სარჩევს მხოლოდ კითხულობს. */
(function () {
  'use strict';

  const R = window.Ubnebi.reports;
  const KEY = 'reports';
  const FILE0 = { doc: null, fileId: null, sig: null, dirty: false };
  const fresh = () => ({ index: { ...FILE0, doc: R.emptyIndex() }, groups: {}, syncedAt: null, of: null });
  let rec = fresh();
  let ver = 0; // ლოკალური ცვლილებების მთვლელი — სინქრონიზაციის დროს გაკეთებული ცვლილება რომ არ დაიკარგოს
  // needPick — ფაილები, რომლებიც Drive-ზეა, მაგრამ ამ აპს ჯერ არ უჩანს (Picker-ით უნდა მოინიშნოს)
  const state = { busy: false, error: null, needPick: [], noAccess: false };
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => { try { fn(); } catch (e) { /* */ } });
  const locked = (fn) => (navigator.locks ? navigator.locks.request('ubnebi-reports', () => fn()) : fn());
  const clone = (x) => JSON.parse(JSON.stringify(x));

  const solo = () => !!LocalStore.meta.reports;
  const folderId = () => (window.Drive && Drive.state.folder ? Drive.state.folder.id : null);
  /** ამ მოწყობილობის ასლი რომელ ფაილს/კრებას ეკუთვნის */
  const owner = () => (solo() ? `file:${LocalStore.meta.reports.fileId}` : LocalStore.meta.dataOf || folderId() || null);
  const indexId = () => (solo() ? LocalStore.meta.reports.fileId : rec.index.fileId || LocalStore.reportsHint());

  function cleanRec(saved) {
    const r = fresh();
    if (!saved || typeof saved !== 'object') return r;
    r.index = { ...FILE0, ...(saved.index || {}), doc: R.normalizeIndex(saved.index && saved.index.doc) };
    for (const [gid, g] of Object.entries(saved.groups || {})) r.groups[gid] = { ...FILE0, ...g, doc: R.normalizeGroup(g && g.doc) };
    if (saved.demoSeed) r.demoSeed = saved.demoSeed;
    r.syncedAt = saved.syncedAt || null;
    r.of = saved.of || null;
    r.dirOf = saved.dirOf || null;
    r.capSig = saved.capSig || null;
    return r;
  }

  async function load() {
    const saved = await LocalStore.kv.get(KEY);
    rec = cleanRec(saved);
    // სხვა კრების (ან სხვა ფაილის) ასლი — აქ არ გამოგვადგება
    const of = owner();
    if (rec.of && of && rec.of !== of) rec = fresh();
    // დემო: პირველად, ან დემოს ახალი ვერსია (სხვა მაუწყებლები) — ანგარიშები თავიდან
    if (LocalStore.demo && window.UbnebiDemo && UbnebiDemo.reports && (!saved || saved.demoSeed !== UbnebiDemo.VERSION)) {
      rec = fresh();
      rec.demoSeed = UbnebiDemo.VERSION;
      mirror();
      UbnebiDemo.reports(R, rec.groups);
      await save();
    }
  }
  const save = () => LocalStore.kv.put(KEY, { ...rec, of: rec.of || owner() });
  const ready = LocalStore.ready.then(load);

  /** მთავარ პროგრამაში: ჯგუფები და მაუწყებლები კრების მონაცემებიდან → ფაილების სარკე და სარჩევი. აბრუნებს, შეიცვალა თუ არა. */
  function mirror() {
    if (solo()) return false;
    const src = LocalStore.reportsSource();
    const all = R.groupsFor(src.members, src.groups);
    let changed = false;
    for (const g of all) {
      if (!rec.groups[g.id]) {
        rec.groups[g.id] = { ...FILE0, doc: R.emptyGroup(g.id, g.name) };
        changed = true;
      }
      if (R.mirrorGroup(rec.groups[g.id].doc, src.members, g, src.name, all)) {
        rec.groups[g.id].dirty = true;
        changed = true;
      }
    }
    // წაშლილი ჯგუფის ფაილი რჩება (ისტორია), მაგრამ მაუწყებლები მასში აღარ არიან
    const live = new Set(all.map((g) => g.id));
    for (const [gid, g] of Object.entries(rec.groups)) {
      if (!live.has(gid) && R.mirrorGroup(g.doc, [], { id: gid, name: g.doc.groupName }, src.name, all)) {
        g.dirty = true;
        changed = true;
      }
    }
    if (indexBuild()) changed = true;
    return changed;
  }

  /** სარჩევი ჯგუფების ფაილებიდან (მთავარი პროგრამა). */
  function indexBuild() {
    const src = LocalStore.reportsSource();
    const next = R.normalizeIndex({
      congregationName: src.name,
      full: rec.index.doc.full,
      groups: Object.entries(rec.groups)
        .filter(([, g]) => g.fileId)
        .map(([gid, g]) => ({ id: gid, name: g.doc.groupName, fileId: g.fileId })),
    });
    if (R.sameIndex(next, rec.index.doc)) return false;
    next.rev = rec.index.doc.rev;
    rec.index.doc = next;
    rec.index.dirty = true;
    return true;
  }

  /** ცვლილება ჯგუფის ფაილში: fn(doc) ადგილზე ცვლის; შეცდომა ზემოთ ადის და არაფერი ინახება. */
  function mutate(groupId, fn) {
    return ready.then(() =>
      locked(async () => {
        await load();
        mirror();
        const g = rec.groups[groupId];
        if (!g) throw new R.ReportsError(_t('ჯგუფი ვერ მოიძებნა'));
        const draft = R.normalizeGroup(clone(g.doc));
        const out = fn(draft);
        g.doc = draft;
        g.dirty = true;
        ver++;
        await save();
        notify();
        return out;
      })
    );
  }

  const online = () => !LocalStore.demo && !!window.Drive && Drive.available() && Drive.signedIn() && (solo() || !!Drive.state.folder);
  const isOwner = () => !solo() && !!Drive.state.folder && Drive.state.folder.role === 'owner';
  const anyEntries = () => Object.values(rec.groups).some((g) => g.doc.entries.some((e) => !R.blank(e)));

  /** მფლობელი: სარჩევი და ჯგუფების ფაილები Drive-ზე იქმნება (პირველი ჩანაწერისას ან ხელით). ახალ ფაილს იგივე ხალხი ხედავს, ვინც სარჩევს. */
  async function ensureFiles(manual) {
    if (!isOwner()) return;
    if (!indexId() && !manual && !anyEntries()) return;
    // სარჩევი Drive-ზე უკვე არის, მაგრამ აქ ჯერ არ წაკითხულა (ახალი მოწყობილობა ან ახლახან მიღებული მფლობელობა):
    // ჯგუფების ფაილების id-ები იქ წერია — ჯერ ის იკითხება, თორემ ფაილები მეორედ შეიქმნებოდა
    if (!rec.index.sig && LocalStore.reportsHint()) {
      rec.index.fileId = rec.index.fileId || LocalStore.reportsHint();
      return;
    }
    let created = false;
    for (const [gid, g] of Object.entries(rec.groups)) {
      if (g.fileId) continue;
      g.fileId = await Drive.reports.create(Drive.reports.groupName(gid), g.doc);
      g.sig = null;
      g.dirty = true;
      created = true;
    }
    if (!rec.index.fileId) {
      const hint = LocalStore.reportsHint();
      if (hint) rec.index.fileId = hint;
      else {
        indexBuild();
        rec.index.fileId = await Drive.reports.create(Drive.reports.INDEX, rec.index.doc);
        rec.index.sig = null;
        rec.index.dirty = true;
      }
    }
    if (created && rec.index.fileId) {
      // ყველა ჯგუფზე მოწვეულებს ახალი ჯგუფის ფაილზეც ეძლევათ უფლება; ერთ ჯგუფზე მოწვეულს — არა
      try {
        const full = rec.index.doc.full;
        const people = (await Drive.reports.people(rec.index.fileId)).filter((p) => !full || full.includes(p.id));
        for (const [, g] of Object.entries(rec.groups)) {
          const have = new Set((await Drive.reports.people(g.fileId)).map((p) => p.id));
          for (const p of people) if (p.emailAddress && !have.has(p.id)) await Drive.reports.share(g.fileId, p.emailAddress, 'writer', false);
        }
      } catch (e) {
        /* შემდეგ სინქრონიზაციაზე */
      }
    }
    await isolate();
    indexBuild();
    await save();
  }

  /** ვის აქვს როლით ანგარიშების უფლება (მაგ. მდივანი) — კრების პარამეტრებიდან. */
  function capHolders() {
    const s = (LocalStore.data && LocalStore.data.settings) || {};
    const D = window.Ubnebi.domain;
    return Object.keys(s.roleOf || {})
      .filter((e) => D.capsOf(s, e).includes('reports'))
      .sort();
  }

  /** მფლობელი: ფაილები კრების საქაღალდის გარეთ, ცალკე საქაღალდეშია — კრების ყველა მოწვეულს რომ არ უჩანდეს.
      ძველი ვერსიით შექმნილი ფაილები ერთხელ გადადის; ვისაც როლით ანგარიშები ეკუთვნის, ცალკე ეზიარება. */
  async function isolate() {
    if (!rec.index.fileId) return;
    const ids = [rec.index.fileId, ...Object.values(rec.groups).map((g) => g.fileId)].filter(Boolean);
    const me = Drive.state.email || '';
    try {
      // ხელმოწერაში ფაილებიც შედის: სარჩევიდან მოგვიანებით გაგებული ჯგუფის ფაილიც გადადის
      const where = `${me}|${ids.join(',')}`;
      if (rec.dirOf !== where) {
        await Drive.reports.relocate(ids);
        rec.dirOf = where;
        rec.capSig = null;
      }
      const emails = capHolders();
      const sig = `${emails.join(',')}|${ids.join(',')}`;
      if (sig !== rec.capSig) {
        // როლების სიაში დარჩენილი, მაგრამ კრებიდან უკვე ამოღებული (ან მნახველად გადაყვანილი) ადამიანი ფაილებს აღარ იღებს
        const c = window.Ubnebi.domain.canonEmail;
        const editors = new Set((emails.length ? await Drive.members() : []).filter((p) => p.role === 'writer' || p.role === 'owner').map((p) => c(p.emailAddress || '')));
        const allowed = emails.filter((e) => editors.has(c(e)));
        await Drive.reports.grant(ids, allowed);
        // ვინც ჯერ კრებაში არ არის (მოწვევა ახლა იგზავნება), შემდეგ სინქრონიზაციაზე ისევ მოწმდება
        rec.capSig = allowed.length === emails.length ? sig : null;
      }
    } catch (e) {
      /* შემდეგ სინქრონიზაციაზე */
    }
  }

  /** ერთი ჯგუფის ფაილი: ჩამოტვირთვა → შერწყმა → (თუ რამე შეიცვალა) ატვირთვა. 'hidden' — ფაილი ამ აპს არ უჩანს. */
  async function syncGroup(gid) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const g = rec.groups[gid];
      const id = g.fileId;
      const head = await Drive.reports.head(id);
      if (!head) return 'hidden';
      const startVer = ver;
      let merged = R.normalizeGroup(clone(g.doc));
      let remote = null;
      if (head.sig !== g.sig || !g.sig) {
        remote = R.normalizeGroup(await Drive.reports.fetch(id));
        merged = R.mergeGroup(merged, remote, { membersFrom: solo() ? 'remote' : 'local' });
      }
      const pulled = !!remote && !R.sameGroup(merged, g.doc);
      const push = g.dirty || (remote && !R.sameGroup(merged, remote));
      let sig = head.sig;
      if (push) {
        merged.rev = head.rev + 1;
        try {
          sig = (await Drive.reports.store(id, merged, head.rev)).sig;
        } catch (e) {
          if (e instanceof Drive.reports.Conflict) continue; // სხვამ დაასწრო — თავიდან
          throw e;
        }
      } else merged.rev = head.rev;
      await locked(async () => {
        const cur = rec.groups[gid];
        const during = ver !== startVer;
        cur.doc = during ? R.mergeGroup(cur.doc, merged, { membersFrom: solo() ? 'remote' : 'local' }) : merged;
        cur.dirty = during;
        cur.sig = sig;
        await save();
      });
      return pulled ? 'pulled' : push ? 'pushed' : 'same';
    }
    throw new Error(_t('ანგარიშები ვერ აიტვირთა: სხვა მოწყობილობა ერთდროულად წერს. სცადეთ თავიდან.'));
  }

  /** სარჩევი: მთავარი პროგრამა წერს (და იქიდან იღებს სხვა მოწყობილობაზე შექმნილი ფაილების id-ებს), პასუხისმგებელი კითხულობს. */
  async function syncIndex() {
    const id = indexId();
    for (let attempt = 0; attempt < 3; attempt++) {
      const head = await Drive.reports.head(id);
      if (!head) return 'hidden';
      let remote = null;
      if (head.sig !== rec.index.sig || !rec.index.sig) remote = R.normalizeIndex(await Drive.reports.fetch(id));
      // ერთ ჯგუფზე მოწვეულს სხვა ჯგუფების ფაილები არ ეძლევა: სარჩევიდან მხოლოდ მისი ჯგუფები რჩება
      const only = solo() && Array.isArray(LocalStore.meta.reports.only) ? new Set(LocalStore.meta.reports.only) : null;
      const whole = remote || rec.index.doc;
      const known = only ? { ...whole, groups: whole.groups.filter((x) => only.has(x.fileId)) } : whole;
      // სხვა მოწყობილობაზე შექმნილი ჯგუფის ფაილი — აქაც ის გამოიყენება (ორჯერ რომ არ შეიქმნას)
      for (const x of known.groups) {
        const g = rec.groups[x.id];
        if (!g) rec.groups[x.id] = { ...FILE0, doc: R.emptyGroup(x.id, x.name), fileId: x.fileId };
        else if (!g.fileId) g.fileId = x.fileId;
        else if (solo() && g.fileId !== x.fileId) Object.assign(g, { ...FILE0, doc: R.emptyGroup(x.id, x.name), fileId: x.fileId });
      }
      if (solo()) {
        // სარჩევიდან ამოღებული ჯგუფი (პასუხისმგებლის მოწყობილობაზე) — აღარ ჩანს
        const live = new Set(known.groups.map((x) => x.id));
        for (const gid of Object.keys(rec.groups)) if (!live.has(gid)) delete rec.groups[gid];
        rec.index = { ...rec.index, doc: known, fileId: id, sig: head.sig, dirty: false };
        await save();
        return remote ? 'pulled' : 'same';
      }
      rec.index.fileId = id;
      if (remote && !rec.index.dirty) rec.index.doc.full = remote.full; // სხვა მოწყობილობიდან მოწვეულები
      mirror();
      const differs = remote ? !R.sameIndex(rec.index.doc, remote) : rec.index.dirty;
      if (!differs) {
        rec.index.sig = head.sig;
        rec.index.dirty = false;
        rec.index.doc.rev = head.rev;
        await save();
        return 'same';
      }
      const doc = { ...rec.index.doc, rev: head.rev + 1 };
      try {
        const saved = await Drive.reports.store(id, doc, head.rev);
        rec.index = { ...rec.index, doc, sig: saved.sig, dirty: false };
        await save();
        return 'pushed';
      } catch (e) {
        if (e instanceof Drive.reports.Conflict) continue;
        throw e;
      }
    }
    throw new Error(_t('ანგარიშები ვერ აიტვირთა: სხვა მოწყობილობა ერთდროულად წერს. სცადეთ თავიდან.'));
  }

  /* სხვა სინქრონიზაცია მიდის (ფონური: მთავარი სინქრონიზაციის ან გვერდზე დაბრუნების შემდეგ) — ახალი გამოძახება
     ელოდება და მერე თვითონ ეშვება. ადრე გამოტოვებული ითვლებოდა: ახლახან გაკეთებული ცვლილება Drive-ზე არ მიდიოდა,
     სანამ სხვა რამე სინქრონიზაციას თავიდან არ გაუშვებდა. */
  const waiters = [];
  const idle = () => new Promise((r) => waiters.push(r));
  const release = () => waiters.splice(0).forEach((r) => r());

  /**
   * სინქრონიზაცია Drive-თან. manual — მფლობელი ფაილებს ახლავე ქმნის (თუ ჯერ არ არის).
   * აბრუნებს { skipped } | { needPick: [ids] } | { noAccess } | { pulled, pushed }.
   */
  async function sync(manual) {
    await ready;
    if (!online()) return { skipped: true };
    while (state.busy) await idle();
    state.busy = true;
    state.error = null;
    notify();
    try {
      await locked(async () => {
        await load();
        mirror();
      });
      await ensureFiles(manual);
      if (!indexId()) return { skipped: true, noFile: true };
      const idx = await syncIndex();
      if (idx === 'hidden') {
        state.noAccess = solo();
        state.needPick = solo() ? [] : [indexId()];
        return solo() ? { noAccess: true } : { needPick: state.needPick };
      }
      state.noAccess = false;
      await ensureFiles(false); // სარჩევიდან გაიგო ფაილები — დანარჩენი (ახალი ჯგუფი) იქმნება
      let pulled = idx === 'pulled' && solo();
      let pushed = idx === 'pushed';
      const hidden = [];
      for (const gid of Object.keys(rec.groups)) {
        if (!rec.groups[gid].fileId) continue;
        const r = await syncGroup(gid);
        if (r === 'hidden') hidden.push(rec.groups[gid].fileId);
        if (r === 'pulled') pulled = true;
        if (r === 'pushed') pushed = true;
      }
      state.needPick = hidden;
      if (!solo() && rec.index.dirty) {
        if ((await syncIndex()) === 'pushed') pushed = true;
      }
      rec.syncedAt = new Date().toISOString();
      rec.of = owner();
      await save();
      return hidden.length ? { needPick: hidden, pulled, pushed } : { pulled, pushed };
    } catch (e) {
      state.error = e.message || String(e);
      throw e;
    } finally {
      state.busy = false;
      release();
      notify();
    }
  }

  /** ჯგუფები ეკრანისთვის: სარჩევის რიგით (პასუხისმგებელი) ან კრების ჯგუფების რიგით (მთავარი), „ჯგუფის გარეშე“ ბოლოს. */
  function groupList() {
    let order;
    if (solo()) order = rec.index.doc.groups.map((g) => g.id);
    else {
      const src = LocalStore.reportsSource();
      order = R.groupsFor(src.members, src.groups).map((g) => g.id);
      for (const gid of Object.keys(rec.groups)) if (!order.includes(gid)) order.push(gid);
    }
    return order.filter((gid) => rec.groups[gid]).map((gid) => ({ id: gid, doc: rec.groups[gid].doc, fileId: rec.groups[gid].fileId }));
  }

  window.ReportsStore = {
    ready,
    state,
    groups: groupList,
    get index() {
      return rec.index;
    },
    get info() {
      const dirty = rec.index.dirty && !solo() ? true : Object.values(rec.groups).some((g) => g.dirty);
      return { dirty, fileId: indexId(), syncedAt: rec.syncedAt, solo: solo(), online: online(), fileIds: Object.values(rec.groups).map((g) => g.fileId).filter(Boolean) };
    },
    /** სხვა ჩანართის ან სინქრონიზაციის შემდეგ — ასლის თავიდან წაკითხვა და სარკის განახლება. */
    async refresh() {
      await ready;
      await locked(async () => {
        await load();
        if (mirror()) await save();
      });
    },
    mutate,
    /** ვინ არის მოწვეული ყველა ჯგუფზე (permission id-ები): მხოლოდ მათ ეძლევათ ახალი ჯგუფის ფაილი. */
    setFull(ids) {
      return ready.then(() =>
        locked(async () => {
          await load();
          mirror();
          const next = [...new Set(ids)].sort();
          if (JSON.stringify(next) === JSON.stringify(rec.index.doc.full)) return;
          rec.index.doc.full = next;
          rec.index.dirty = true;
          await save();
          notify();
        })
      );
    },
    /** სარჩევი შემდეგ სინქრონიზაციაზე თავიდან ჩამოიტვირთება (ბმულით სხვა ჯგუფები გაიხსნა). */
    resetIndex() {
      return ready.then(() =>
        locked(async () => {
          await load();
          rec.index.sig = null;
          await save();
        })
      );
    },
    sync,
    solo,
    onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
  };
})();
