/* უბნების მენეჯერი — მსახურების ანგარიშების ლოკალური ასლი და სინქრონიზაცია (window.ReportsStore).
 *
 * ასლი იმავე IndexedDB-შია, სადაც დანარჩენი (kv: "reports") — დემოში დემო-ბაზაშია, მოწყობილობის
 * გასუფთავებისას კი დანარჩენთან ერთად იშლება. Drive-ზე: reports.json (სარჩევი) და reports-<ჯგუფი>.json.
 *
 * ორი რეჟიმი:
 *   main — მთავარი პროგრამა (მხოლოდ კრების მფლობელი): სარკესა და სარჩევს ის წერს, ფაილებსაც ის ქმნის;
 *   solo — ანგარიშების პასუხისმგებელი (LocalStore.meta.reports): ხედავს მხოლოდ ამ ფაილებს, სარჩევს მხოლოდ კითხულობს.
 *          ასევე კრების წევრი, რომელიც ჯგუფის ზედამხედველია (LocalStore.reportsScope): კრება გახსნილი აქვს, ანგარიშებიდან კი
 *          მხოლოდ თავისი ჯგუფი უჩანს. */
(function () {
  'use strict';

  const R = window.Ubnebi.reports;
  const KEY = 'reports';
  const FILE0 = { doc: null, fileId: null, sig: null, dirty: false };
  const fresh = () => ({ index: { ...FILE0, doc: R.emptyIndex() }, groups: {}, syncedAt: null, of: null, holders: [], unshared: [], offered: null });
  let rec = fresh();
  // needPick — ფაილები, რომლებიც Drive-ზეა, მაგრამ ამ აპს ჯერ არ უჩანს (Picker-ით უნდა მოინიშნოს)
  // wait — დაშიფრული ფაილების ახალი ასლი ჯერ ვერ მივიღეთ (public/secure-files.js)
  const state = { busy: false, error: null, needPick: [], noAccess: false, wait: null };
  const settled = (id, sig) => (window.SecureFiles ? SecureFiles.after(id, sig) : null);
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => { try { fn(); } catch (e) { /* */ } });
  const locked = LocalStore.lock('ubnebi-reports');
  const clone = (x) => JSON.parse(JSON.stringify(x));

  const byLink = () => !!LocalStore.meta.reports;
  const scope = () => LocalStore.reportsScope();
  const solo = () => byLink() || !!scope();
  const folderId = () => (window.Drive && Drive.state.folder ? Drive.state.folder.id : null);
  /** ამ მოწყობილობის ასლი რომელ ფაილს/კრებას ეკუთვნის */
  const owner = () => (byLink() ? `file:${LocalStore.meta.reports.fileId}` : LocalStore.meta.dataOf || folderId() || null);
  const indexId = () => (byLink() ? LocalStore.meta.reports.fileId : rec.index.fileId || LocalStore.reportsHint());

  function cleanRec(saved) {
    const r = fresh();
    if (!saved || typeof saved !== 'object') return r;
    r.index = { ...FILE0, ...(saved.index || {}), doc: R.normalizeIndex(saved.index && saved.index.doc) };
    for (const [gid, g] of Object.entries(saved.groups || {})) r.groups[gid] = { ...FILE0, ...g, doc: R.normalizeGroup(g && g.doc) };
    if (saved.demoSeed) r.demoSeed = saved.demoSeed;
    r.syncedAt = saved.syncedAt || null;
    r.of = saved.of || null;
    r.scope = saved.scope || '';
    r.dirOf = saved.dirOf || null;
    r.capSig = saved.capSig || null;
    // ვის მიეცა ფაილები როლით (ელფოსტები). ძველ ასლში ცალკე არ ეწერა — capSig-ის პირველი ნაწილია
    r.holders = Array.isArray(saved.holders) ? saved.holders : String(saved.capSig || '').split('|')[0].split(',').filter(Boolean);
    r.unshared = Array.isArray(saved.unshared) ? saved.unshared : []; // ახალი ჯგუფების ფაილები, რომლებიც ჯერ არ გაზიარებულა
    r.offered = saved.offered || null; // მფლობელობის გადაცემისას უკვე შეთავაზებული ფაილები
    return r;
  }

  async function load() {
    const saved = await LocalStore.kv.get(KEY);
    rec = cleanRec(saved);
    // სხვა კრების (ან სხვა ფაილის) ასლი — აქ არ გამოგვადგება
    const of = owner();
    if (rec.of && of && rec.of !== of) rec = fresh();
    // სხვა ჯგუფები მიეცა (ან მდივანი გახდა): სარჩევი თავიდან იკითხება, თორემ ახალი ჯგუფი არ გამოჩნდებოდა
    const key = (scope() || []).join(',');
    if ((rec.scope || '') !== key) {
      rec.scope = key;
      rec.index.sig = null;
    }
    // დემო: პირველად, ან დემოს ახალი ვერსია (სხვა მაუწყებლები) — ანგარიშები თავიდან
    if (LocalStore.demo && window.UbnebiDemo && UbnebiDemo.reports && (!saved || saved.demoSeed !== UbnebiDemo.VERSION)) {
      rec = fresh();
      rec.demoSeed = UbnebiDemo.VERSION;
      mirror();
      UbnebiDemo.reports(R, rec.groups);
      await save();
    }
  }
  const save = () => LocalStore.kv.put(KEY, { ...rec, of: rec.of || owner() }, 'ubnebi-reports');
  /** ჩაწერა ბლოკში, უახლეს ასლზე. Drive-ის პასუხის ლოდინისას rec შეიძლება მთლიანად შეიცვალოს (ცვლილება ამ ან სხვა
      ჩანართში), ამიტომ სინქრონიზაცია ლოდინის შემდეგ ჩანაწერს ყოველთვის აქედან იღებს და ძველ ობიექტში არ წერს. */
  const commit = (fn) =>
    locked(async () => {
      await load();
      mirror();
      const out = fn();
      await save();
      return out;
    });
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

  /** საერთო ცხრილები (src/board.js) ჯგუფის ზედამხედველებისთვის: კრების მონაცემებიდან, სტენდისა — stand.json-იდან. */
  function boardNow() {
    const B = window.Ubnebi.board;
    let out = B.later(rec.index.doc.board || null, LocalStore.boardSource());
    const st = window.StandStore;
    if (st && LocalStore.data && !LocalStore.demo && !st.info.dirty && st.doc.rev) {
      const s = LocalStore.data.settings;
      out = B.later(out, B.fromStand(window.Ubnebi.stand.approvedList(st.doc), st.doc.rev, (e) => window.Ubnebi.domain.nameOf(s, e)));
    }
    return out;
  }

  /** სარჩევი ჯგუფების ფაილებიდან (მთავარი პროგრამა). */
  function indexBuild() {
    const src = LocalStore.reportsSource();
    const next = R.normalizeIndex({
      congregationName: src.name,
      full: rec.index.doc.full,
      offers: rec.index.doc.offers,
      board: boardNow(),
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
        await save();
        notify();
        return out;
      })
    );
  }

  const online = () => !LocalStore.demo && !!window.Drive && Drive.available() && Drive.signedIn() && (solo() || !!Drive.state.folder);
  const isOwner = () => !solo() && !!Drive.state.folder && Drive.state.folder.role === 'owner';
  const anyEntries = () => Object.values(rec.groups).some((g) => g.doc.entries.some((e) => !R.blank(e)));

  /** მფლობელი: სარჩევი და ჯგუფების ფაილები Drive-ზე იქმნება (პირველი ჩანაწერისას ან ხელით). გაზიარება — shareNew. */
  async function ensureFiles(manual) {
    if (!isOwner()) return;
    if (!indexId() && !manual && !anyEntries()) return;
    // სარჩევი Drive-ზე უკვე არის, მაგრამ აქ ჯერ არ წაკითხულა (ახალი მოწყობილობა ან ახლახან მიღებული მფლობელობა):
    // ჯგუფების ფაილების id-ები იქ წერია — ჯერ ის იკითხება, თორემ ფაილები მეორედ შეიქმნებოდა
    if (!rec.index.sig && LocalStore.reportsHint()) {
      await commit(() => (rec.index.fileId = rec.index.fileId || LocalStore.reportsHint()));
      return;
    }
    for (const gid of Object.keys(rec.groups)) {
      if (!rec.groups[gid] || rec.groups[gid].fileId) continue;
      const id = await Drive.reports.create(Drive.reports.groupName(gid), rec.groups[gid].doc);
      await commit(() => {
        const g = rec.groups[gid];
        if (!g || g.fileId) return;
        Object.assign(g, { fileId: id, sig: null, dirty: true });
        if (!rec.unshared.includes(gid)) rec.unshared.push(gid);
      });
    }
    if (!rec.index.fileId) {
      const hint = LocalStore.reportsHint();
      const id = hint || (await Drive.reports.create(Drive.reports.INDEX, { ...rec.index.doc, full: rec.index.doc.full || [] }));
      await commit(() => {
        rec.index.fileId = id;
        if (!hint) Object.assign(rec.index, { sig: null, dirty: true });
      });
    }
    await isolate();
    await commit(() => indexBuild());
  }

  /** ახალი ჯგუფის ფაილი ეძლევა მხოლოდ მას, ვინც ყველა ჯგუფზეა მოწვეული (full). სარჩევის წაკითხვის შემდეგ ეშვება:
      ახალ მოწყობილობაზე ეს სია ჯერ ცნობილი არ არის. უკვე არსებული ფაილების უფლებებს არ ეხება. */
  async function shareNew() {
    const gids = rec.unshared.filter((gid) => rec.groups[gid] && rec.groups[gid].fileId);
    if (!isOwner() || !rec.index.fileId || !rec.index.sig || !gids.length) return;
    try {
      const full = rec.index.doc.full;
      let people = (await Drive.reports.people(rec.index.fileId)).filter((p) => p.emailAddress);
      if (full) people = people.filter((p) => full.includes(p.id));
      else {
        // ძველი სარჩევი, სადაც სია არ წერია: „ყველაზე მოწვეული“ ისაა, ვისაც ყველა ადრინდელი ფაილი აქვს (ერთი ფაილით ამას ვერ გავიგებთ)
        const old = Object.entries(rec.groups).filter(([gid, g]) => g.fileId && !gids.includes(gid));
        const lists = old.length > 1 ? await Promise.all(old.map(async ([, g]) => new Set((await Drive.reports.people(g.fileId)).map((p) => p.id)))) : [];
        people = lists.length ? people.filter((p) => lists.every((have) => have.has(p.id))) : [];
      }
      for (const gid of gids) {
        const fid = rec.groups[gid].fileId;
        const have = new Set((await Drive.reports.people(fid)).map((p) => p.id));
        for (const p of people) if (!have.has(p.id)) await Drive.reports.share(fid, p.emailAddress, 'writer', false);
      }
      await commit(() => (rec.unshared = rec.unshared.filter((gid) => !gids.includes(gid))));
    } catch (e) {
      /* შემდეგ სინქრონიზაციაზე */
    }
  }

  /** ვის აქვს როლით ანგარიშების უფლება (მაგ. მდივანი) — კრების პარამეტრებიდან. */
  function capHolders() {
    const s = (LocalStore.data && LocalStore.data.settings) || {};
    const D = window.Ubnebi.domain;
    return Object.keys(s.roleOf || {})
      .filter((e) => D.capsOf(s, e).includes('reports'))
      .sort();
  }

  /** როლს ანგარიშების უფლება მოეხსნა: ფაილებზე წვდომაც იხსნება. ცალკე, ყველა ჯგუფზე მოწვეულს (full) და ახალ მფლობელს
      (გადაცემა მიდის) წვდომა რჩება. */
  async function dropAccess(emails) {
    const c = window.Ubnebi.domain.canonEmail;
    const h = ((LocalStore.data && LocalStore.data.settings) || {}).handover;
    const lost = emails.filter((e) => !(h && c(h.to) === c(e)));
    if (!lost.length || !rec.index.fileId) return;
    await Drive.reports.dropEmails(lost, rec.index.doc.full || [], [rec.index.fileId, ...Object.values(rec.groups).map((g) => g.fileId)].filter(Boolean));
    // ჯგუფის ზედამხედველობა როლისგან დამოუკიდებელია: ვისაც ჯგუფი აბარია, სარჩევი წაკითხვით და თავისი ფაილი რჩება
    const D = window.Ubnebi.domain;
    const s = (LocalStore.data && LocalStore.data.settings) || {};
    for (const e of lost) {
      const files = D.focusGroups(D.focusOf(s, e)).map((gid) => rec.groups[gid] && rec.groups[gid].fileId).filter(Boolean);
      if (!files.length) continue;
      for (const [id, role] of [[rec.index.fileId, 'reader'], ...files.map((f) => [f, 'writer'])]) {
        if (!(await Drive.reports.people(id)).some((p) => c(p.emailAddress || '') === c(e))) await Drive.reports.share(id, e, role, false);
      }
    }
  }

  /** მფლობელი: ფაილები კრების საქაღალდის გარეთ, ცალკე საქაღალდეშია — კრების ყველა მოწვეულს რომ არ უჩანდეს.
      ძველი ვერსიით შექმნილი ფაილები ერთხელ გადადის; ვისაც როლით ანგარიშები ეკუთვნის, ცალკე ეზიარება. */
  async function isolate() {
    if (!rec.index.fileId) return;
    const ids = [rec.index.fileId, ...Object.values(rec.groups).map((g) => g.fileId)].filter(Boolean);
    const me = Drive.state.email || '';
    const c = window.Ubnebi.domain.canonEmail;
    const handover = ((LocalStore.data && LocalStore.data.settings) || {}).handover || null;
    try {
      // ხელმოწერაში ფაილებიც შედის: სარჩევიდან მოგვიანებით გაგებული ჯგუფის ფაილიც გადადის
      const where = `${me}|${ids.join(',')}`;
      if (rec.dirOf !== where) {
        await Drive.reports.relocate(ids);
        await commit(() => Object.assign(rec, { dirOf: where, capSig: null }));
      }
      const emails = capHolders();
      const sig = `${emails.join(',')}|${ids.join(',')}`;
      if (sig !== rec.capSig) {
        await dropAccess(rec.holders.filter((e) => !emails.some((x) => c(x) === c(e))));
        // როლების სიაში დარჩენილი, მაგრამ კრებიდან უკვე ამოღებული (ან მნახველად გადაყვანილი) ადამიანი ფაილებს აღარ იღებს
        const editors = new Set((emails.length ? await Drive.members() : []).filter((p) => p.role === 'writer' || p.role === 'owner').map((p) => c(p.emailAddress || '')));
        const allowed = emails.filter((e) => editors.has(c(e)));
        await Drive.reports.grant(ids, allowed);
        // ვინც ჯერ კრებაში არ არის (მოწვევა ახლა იგზავნება), შემდეგ სინქრონიზაციაზე ისევ მოწმდება
        await commit(() => Object.assign(rec, { capSig: allowed.length === emails.length ? sig : null, holders: emails }));
      }
      // მფლობელობის შეთავაზების შემდეგ შექმნილი ფაილიც ახალ მფლობელს უნდა შესთავაზდეს, თორემ მიღება ამ ფაილზე ჩერდება
      const offer = handover && c(handover.from) === c(me) ? `${handover.to}|${ids.join(',')}` : null;
      if (offer !== rec.offered) {
        if (offer) await Drive.offerFiles(ids, handover.to);
        await commit(() => (rec.offered = offer));
      }
    } catch (e) {
      /* შემდეგ სინქრონიზაციაზე */
    }
  }

  /** ერთი ჯგუფის ფაილი: ჩამოტვირთვა → შერწყმა → (თუ რამე შეიცვალა) ატვირთვა. 'hidden' — ფაილი ამ აპს არ უჩანს. */
  async function syncGroup(gid) {
    const from = { membersFrom: solo() ? 'remote' : 'local' };
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!rec.groups[gid]) return 'same';
      const id = rec.groups[gid].fileId;
      const head = await Drive.reports.head(id);
      if (!head) return 'hidden';
      if (head.wait) return `wait:${head.wait}`;
      const known = rec.groups[gid];
      const remote = head.force ? null : !known || !known.sig || head.sig !== known.sig ? R.normalizeGroup(await Drive.reports.fetch(id)) : null;
      // აქედან ატვირთვამდე ლოდინი არ არის: g უახლესი ასლია, start კი აჩვენებს, რა ვერსიიდან აიგო merged
      const g = rec.groups[gid];
      if (!g) return 'same';
      const start = JSON.stringify(g.doc);
      let merged = R.normalizeGroup(clone(g.doc));
      if (remote) merged = R.mergeGroup(merged, remote, from);
      const pulled = !!remote && !R.sameGroup(merged, g.doc);
      const push = g.dirty || head.push || (remote && !R.sameGroup(merged, remote));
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
      await commit(() => {
        const cur = rec.groups[gid];
        if (!cur) return;
        // ლოდინისას (ამ ან სხვა ჩანართში) გაკეთებული ცვლილება რჩება და შემდეგ ჯერზე აიტვირთება
        const during = JSON.stringify(cur.doc) !== start;
        cur.doc = during ? R.mergeGroup(cur.doc, merged, from) : merged;
        cur.dirty = during && !R.sameGroup(cur.doc, merged);
        cur.sig = sig;
      });
      await settled(id, sig);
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
      if (head.wait) return `wait:${head.wait}`;
      const remote = head.force ? null : !rec.index.sig || head.sig !== rec.index.sig ? R.normalizeIndex(await Drive.reports.fetch(id)) : null;
      let carried = false; // ამ ატვირთვას სიის (full) ცვლილება მიაქვს
      const doc = await commit(() => {
        // ერთ ჯგუფზე მოწვეულს სხვა ჯგუფების ფაილები არ ეძლევა: სარჩევიდან მხოლოდ მისი ჯგუფები რჩება
        const only = byLink() && Array.isArray(LocalStore.meta.reports.only) ? new Set(LocalStore.meta.reports.only) : null;
        const whole = remote || rec.index.doc;
        const mine = scope();
        const known = only || mine ? { ...whole, groups: whole.groups.filter((x) => (only ? only.has(x.fileId) : mine.includes(x.id))) } : whole;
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
          return null;
        }
        rec.index.fileId = id;
        // ვინ არის ყველა ჯგუფზე მოწვეული — Drive-იდან, თუ სია ამ მოწყობილობაზე არ შეცვლილა (setFull). dirty აქ არ გამოდგება:
        // ახალ მოწყობილობაზე სარჩევი წაკითხვამდეც „შეცვლილია“ და ცარიელი სია საერთოს გადაფარავდა
        // ატვირთვა ორი მოთხოვნაა, ამიტომ ორმა მოწყობილობამ შეიძლება ერთი ვერსიიდან ერთდროულად ატვირთოს და მეორემ პირველი
        // დაფაროს (იხ. stand-store.js → lost). ნიშანი: Drive-ზე იგივე ნომერია, რაც ჩვენ დავწერეთ, შიგთავსი კი სხვისია.
        // fullEdit ატვირთვისთანავე ითიშება, ამიტომ სია აქ ძველით გადაიწერებოდა — ჩვენი ცვლილება ისევ გასაგზავნია
        const sent = rec.index.fullPush;
        if (remote && sent && rec.index.sig && head.rev === sent.rev && !rec.index.fullEdit) {
          rec.index.doc.full = sent.full;
          rec.index.fullEdit = true;
        }
        if (remote) rec.index.fullPush = null;
        if (remote && !rec.index.fullEdit) rec.index.doc.full = remote.full;
        if (remote) rec.index.doc.offers = window.Ubnebi.offers.later(rec.index.doc.offers, remote.offers) || undefined;
        if (remote) rec.index.doc.board = window.Ubnebi.board.later(remote.board || null, rec.index.doc.board || null) || undefined;
        mirror();
        if (head.push || (remote ? !R.sameIndex(rec.index.doc, remote) : rec.index.dirty)) {
          carried = !!rec.index.fullEdit;
          return { ...clone(rec.index.doc), rev: head.rev + 1 };
        }
        Object.assign(rec.index, { sig: head.sig, dirty: false, fullEdit: false });
        rec.index.doc.rev = head.rev;
        return null;
      });
      if (!doc) {
        await settled(id, head.sig);
        return solo() && remote ? 'pulled' : 'same';
      }
      try {
        const saved = await Drive.reports.store(id, doc, head.rev);
        await commit(() => {
          const now = rec.index.doc;
          const fullSame = JSON.stringify(now.full) === JSON.stringify(doc.full);
          rec.index = { ...rec.index, doc: { ...now, rev: doc.rev }, sig: saved.sig, dirty: !R.sameIndex(now, doc), fullEdit: !fullSame, fullPush: carried ? { rev: doc.rev, full: doc.full } : null };
        });
        await settled(id, saved.sig);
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
      await commit(() => {});
      await ensureFiles(manual);
      if (!indexId()) return { skipped: true, noFile: true };
      const idx = await syncIndex();
      if (idx === 'hidden') {
        state.noAccess = byLink();
        state.needPick = byLink() ? [] : [indexId()];
        return byLink() ? { noAccess: true } : { needPick: state.needPick };
      }
      state.noAccess = false;
      state.wait = idx.startsWith('wait:') ? idx.slice(5) : null;
      if (state.wait) return { wait: state.wait };
      await ensureFiles(false); // სარჩევიდან გაიგო ფაილები — დანარჩენი (ახალი ჯგუფი) იქმნება
      await shareNew();
      let pulled = idx === 'pulled' && solo();
      let pushed = idx === 'pushed';
      const hidden = [];
      for (const gid of Object.keys(rec.groups)) {
        const fid = rec.groups[gid] && rec.groups[gid].fileId;
        if (!fid) continue;
        const r = await syncGroup(gid);
        if (r === 'hidden') hidden.push(fid);
        if (r.startsWith('wait:')) state.wait = r.slice(5);
        if (r === 'pulled') pulled = true;
        if (r === 'pushed') pushed = true;
      }
      state.needPick = hidden;
      if (!solo() && rec.index.dirty) {
        if ((await syncIndex()) === 'pushed') pushed = true;
      }
      await commit(() => Object.assign(rec, { syncedAt: new Date().toISOString(), of: owner() }));
      const res = { pulled, pushed, ...(state.wait ? { wait: state.wait } : {}) };
      return hidden.length ? { needPick: hidden, ...res } : res;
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
    // როლი შეიცვალა (მაგ. მდივანი ახლა მხოლოდ ერთი ჯგუფის ზედამხედველია): სხვა ჯგუფების ძველი ასლი მაშინვე აღარ ჩანს,
    // სინქრონიზაციის გარეშეც
    const mine = byLink() ? null : scope();
    if (solo()) order = rec.index.doc.groups.map((g) => g.id).filter((gid) => !mine || mine.includes(gid));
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
      const dirtyGroups = Object.keys(rec.groups).filter((gid) => rec.groups[gid].dirty);
      return { dirty, dirtyGroups, fileId: indexId(), syncedAt: rec.syncedAt, solo: solo(), online: online(), fileIds: Object.values(rec.groups).map((g) => g.fileId).filter(Boolean) };
    },
    /** სხვა ჩანართის ან სინქრონიზაციის შემდეგ — ასლის თავიდან წაკითხვა და სარკის განახლება. */
    async refresh() {
      await ready;
      await locked(async () => {
        await load();
        if (mirror()) await save();
      });
    },
    /** ამ მოწყობილობის ანგარიშები (ახალ კრებაში გადასატანად) ან null, თუ არაფერი წერია. */
    copy: () => ready.then(() => locked(load)).then(() => (anyEntries() ? Object.fromEntries(Object.entries(rec.groups).map(([gid, g]) => [gid, clone(g.doc)])) : null)),
    /** ანგარიშები ახალ კრებას ეკუთვნის: Drive-ის ფაილები ჯერ არ აქვს. */
    adopt: (docs) =>
      ready.then(() =>
        locked(async () => {
          rec = fresh();
          rec.of = owner();
          for (const [gid, doc] of Object.entries(docs)) rec.groups[gid] = { ...FILE0, doc: R.normalizeGroup({ ...doc, rev: 0 }), dirty: true };
          mirror();
          await save();
          notify();
        })
      ),
    /** დღის ასლის აღდგენა: { ჯგუფის id: დოკუმენტი } (src/reports.js → restore). */
    restore: (docs) =>
      ready.then(() =>
        locked(async () => {
          await load();
          mirror();
          const now = new Date().toISOString();
          for (const [gid, doc] of Object.entries(docs)) {
            const clean = R.normalizeGroup(doc);
            if (!rec.groups[gid]) rec.groups[gid] = { ...FILE0, doc: R.emptyGroup(gid, clean.groupName) };
            const g = rec.groups[gid];
            const draft = R.normalizeGroup(clone(g.doc));
            R.restore(draft, clean, now);
            g.doc = draft;
            g.dirty = true;
          }
          await save();
          notify();
        })
      ),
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
          rec.index.fullEdit = true;
          await save();
          notify();
        })
      );
    },
    /** ახალი წვდომის სია სარჩევში (src/offers.js): change(ძველი) → ახალი. */
    setOffers(change) {
      return ready.then(() =>
        locked(async () => {
          await load();
          mirror();
          rec.index.doc.offers = change(rec.index.doc.offers) || undefined;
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
    dropAccess,
    sync,
    solo,
    onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
  };
})();
