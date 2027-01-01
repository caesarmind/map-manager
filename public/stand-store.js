/* უბნების მენეჯერი — სტენდის ცხრილის ლოკალური ასლი და სინქრონიზაცია (window.StandStore).
 *
 * ასლი იმავე IndexedDB-შია, სადაც დანარჩენი (kv: "stand") — ამიტომ დემოში დემო-ბაზაშია, მოწყობილობის
 * გასუფთავებისას კი დანარჩენთან ერთად იშლება. Drive-ზე ეს არის stand.json (drive.js → Drive.stand).
 *
 * ორი რეჟიმი:
 *   main — მთავარი პროგრამა (მფლობელი, რედაქტორი უფლებით „სტენდი“): მაუწყებლების სარკეს ის წერს;
 *   solo — სტენდის პასუხისმგებელი (LocalStore.meta.stand): მხოლოდ ეს ფაილი უჩანს, სარკეს მხოლოდ კითხულობს. */
(function () {
  'use strict';

  const S = window.Ubnebi.stand;
  const KEY = 'stand';
  // base — ბოლოს სინქრონიზებული ცვლები (შერწყმის საერთო ასლი); prev — ბოლო ატვირთვა: { rev, base: რაზეც აიგო }
  const REC0 = { doc: null, dirty: false, fileId: null, sig: null, syncedAt: null, of: null, base: null, prev: null };
  let rec = { ...REC0, doc: S.empty() };
  // wait — დაშიფრული ფაილის ახალი ასლი ჯერ ვერ მივიღეთ (public/secure-files.js): 'missed', 'wait', …
  const state = { busy: false, error: null, needPick: false, noAccess: false, wait: null };
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => { try { fn(); } catch (e) { /* */ } });
  const locked = LocalStore.lock('ubnebi-stand');

  const solo = () => !!LocalStore.meta.stand;
  /** ვისაც სტენდის უფლება არ აქვს (მნახველი, სხვა საქმის პასუხისმგებელი), ფაილს მხოლოდ კითხულობს — დამტკიცებული
   *  ცხრილების სანახავად. Drive-ზე მისგან მხოლოდ საერთო ცხრილები (board) იწერება: შუა კვირის პასუხისმგებელმა განრიგი
   *  დაამტკიცა და სტენდის პასუხისმგებელმა მაშინვე უნდა დაინახოს. მნახველი არაფერს წერს. */
  const readOnly = () => !solo() && !LocalStore.can('stand');
  /** ვინ ცვლის (ცვლაში ეწერება); დემოში და შესვლამდე უცნობია. */
  const author = () => (LocalStore.demo ? '' : LocalStore.meta.user || (window.Drive && Drive.state.email) || '');
  const folderId = () => (window.Drive && Drive.state.folder ? Drive.state.folder.id : null);
  /** ამ მოწყობილობის ასლი რომელ ფაილს/კრებას ეკუთვნის */
  const owner = () => (solo() ? `file:${LocalStore.meta.stand.fileId}` : LocalStore.meta.dataOf || folderId() || null);

  async function load() {
    const saved = await LocalStore.kv.get(KEY);
    rec = { ...REC0, ...(saved || {}) };
    rec.doc = S.normalize(rec.doc);
    // სხვა კრების (ან სხვა ფაილის) ასლი — აქ არ გამოგვადგება
    const of = owner();
    if (rec.of && of && rec.of !== of) rec = { ...REC0, doc: S.empty() };
    // დემო: პირველად, ან დემოს ახალი ვერსია (სხვა მაუწყებლები) — ცხრილი თავიდან
    if (LocalStore.demo && window.UbnebiDemo && UbnebiDemo.stand && (!saved || saved.demoSeed !== UbnebiDemo.VERSION)) {
      rec = { ...REC0, demoSeed: UbnebiDemo.VERSION };
      rec.doc = S.normalize(UbnebiDemo.stand(S, LocalStore.standSource()));
      await save();
    }
  }
  const save = () => LocalStore.kv.put(KEY, { ...rec, of: rec.of || owner() }, 'ubnebi-stand');
  const ready = LocalStore.ready.then(load);

  /** საერთო ცხრილები კრების მონაცემებიდან; ფაილში უკვე უფრო ახალი თუ წერია, არ იცვლება. */
  function putBoard(doc) {
    const next = solo() ? null : LocalStore.boardSource();
    if (!next) return false;
    const best = window.Ubnebi.board.later(doc.board || null, next);
    if (best === (doc.board || null) || JSON.stringify(best) === JSON.stringify(doc.board || null)) return false;
    doc.board = best;
    return true;
  }

  /** მთავარ პროგრამაში მაუწყებლების სია კრების მონაცემებიდან მოდის. აბრუნებს, შეიცვალა თუ არა. */
  function mirror() {
    if (solo() || readOnly()) return false;
    const src = LocalStore.standSource();
    const members = S.mirrorMembers(rec.doc, src.members, src.name, src.groups);
    return putBoard(rec.doc) || members;
  }

  /** ცვლილება: fn(doc) ადგილზე ცვლის; შეცდომა (StandError) ზემოთ ადის და არაფერი ინახება. */
  function mutate(fn) {
    return ready.then(() =>
      locked(async () => {
        await load();
        mirror();
        const before = S.normalize(JSON.parse(JSON.stringify(rec.doc)));
        const draft = S.normalize(JSON.parse(JSON.stringify(rec.doc)));
        const out = fn(draft);
        S.sign(before, draft, author());
        S.restamp(before, draft);
        rec.doc = draft;
        rec.dirty = true;
        await save();
        notify();
        return out;
      })
    );
  }

  const fileId = () => (solo() ? LocalStore.meta.stand.fileId : rec.fileId || LocalStore.standHint());
  const online = () => !LocalStore.demo && !!window.Drive && Drive.available() && Drive.signedIn() && (solo() || !!Drive.state.folder);

  /* სხვა სინქრონიზაცია მიდის (ფონური: მთავარი სინქრონიზაციის ან გვერდზე დაბრუნების შემდეგ) — ახალი გამოძახება
     ელოდება და მერე თვითონ ეშვება. ადრე გამოტოვებული ითვლებოდა: ახლახან გაკეთებული ცვლილება Drive-ზე არ მიდიოდა,
     სანამ სხვა რამე სინქრონიზაციას თავიდან არ გაუშვებდა. */
  const waiters = [];
  const idle = () => new Promise((r) => waiters.push(r));
  const release = () => waiters.splice(0).forEach((r) => r());

  /**
   * სინქრონიზაცია Drive-თან: ჩამოტვირთვა → შერწყმა → (თუ რამე შეიცვალა) ატვირთვა.
   * აბრუნებს { skipped } | { needPick } | { noAccess } | { wait } | { pulled, pushed }.
   */
  async function sync() {
    await ready;
    if (!online()) return { skipped: true };
    // ასლი თავიდან იკითხება: მოწყობილობა შეიძლება გასუფთავდა ან სხვა კრებაზე გადავიდა — მეხსიერებაში დარჩენილი
    // ძველი ფაილის id-ით სხვა კრების ცხრილში არ უნდა ჩაიწეროს
    await locked(load);
    const id = fileId();
    if (!id) return { skipped: true, noFile: true };
    while (state.busy) await idle();
    state.busy = true;
    state.error = null;
    notify();
    try {
      let result = null;
      const crowded = []; // ცვლები, სადაც ორმა ერთდროულად ჩაწერა და ადგილებზე მეტი ადამიანი გამოვიდა
      for (let attempt = 0; attempt < 3 && !result; attempt++) {
        const head = await Drive.stand.head(id);
        if (!head) {
          state.needPick = !solo();
          state.noAccess = solo();
          return solo() ? { noAccess: true } : { needPick: true };
        }
        state.needPick = state.noAccess = false;
        state.wait = head.wait || null;
        if (head.wait) return { wait: head.wait }; // ცვლილებები აქ რჩება და ასლის მიღების მერე იგზავნება
        const ro = readOnly();
        // უფლება მოეხსნა და გაუგზავნელი ცვლილება დარჩა — ის უკვე ვერ აიტვირთება, ფაილი თავიდან იკითხება
        const remote = !head.force && (head.sig !== rec.sig || !rec.sig || (ro && rec.dirty)) ? S.normalize(await Drive.stand.fetch(id)) : null;
        // Drive-ის ატვირთვა ორი მოთხოვნაა (ვერსიის წაკითხვა, მერე ჩაწერა), ამიტომ ორმა მოწყობილობამ შეიძლება ერთი ვერსიიდან
        // ერთდროულად ატვირთოს: ორივე ერთსა და იმავე ნომერს წერს და მეორე პირველს ფარავს. დაფარულთან rec.base მისივე ატვირთულია
        // და არა საერთო — ასე შერწყმა მის ჩაწერილ ადამიანს „უცვლელად“ თვლიდა და სხვისი ვერსიით შლიდა. ნიშანი: Drive-ზე იგივე
        // ნომერია, რაც ჩვენ დავწერეთ, შიგთავსი კი სხვისია. საერთო მაშინ ისაა, რაზეც ორივემ ააგო (rec.prev.base)
        const lost = !ro && !!remote && !!rec.sig && !!rec.prev && head.rev === rec.prev.rev;
        const base = lost ? rec.prev.base : rec.base;
        // აქედან ატვირთვამდე ლოდინი არ არის: start აჩვენებს, რა ვერსიიდან აიგო merged
        const start = JSON.stringify(rec.doc);
        let merged = S.normalize(JSON.parse(start));
        let pulled = false;
        if (ro) {
          if (remote) merged = remote;
          pulled = !!remote && !S.same(remote, rec.doc);
        } else if (remote) {
          const full = [];
          merged = S.merge(merged, remote, { membersFrom: solo() ? 'remote' : 'local', now: new Date().toISOString(), base, report: full });
          crowded.push(...full);
          pulled = !S.same(merged, rec.doc);
        }
        let changedMirror = false;
        if (!solo() && !ro) {
          const src = LocalStore.standSource();
          changedMirror = S.mirrorMembers(merged, src.members, src.name, src.groups);
        }
        const shared = putBoard(merged);
        const push = shared || head.push || !ro && (rec.dirty || changedMirror || (remote && !S.same(merged, remote)));
        let sig = head.sig;
        // რაზე აიგება ეს ატვირთვა: Drive-ის ახლანდელი ვერსია (ახლახან წაკითხული, ან ბოლოს ნანახი — მაშინ rec.base ისაა)
        const under = remote ? { slots: JSON.parse(JSON.stringify(remote.slots)) } : rec.base;
        if (push) {
          merged.rev = head.rev + 1;
          try {
            sig = (await Drive.stand.store(id, merged, head.rev)).sig;
          } catch (e) {
            if (e instanceof Drive.stand.Conflict) continue; // სხვამ დაასწრო — თავიდან
            throw e;
          }
        } else merged.rev = head.rev;
        await locked(async () => {
          // სინქრონიზაციის დროს (ამ ან სხვა ჩანართში) გაკეთებული ცვლილება რჩება და შემდეგ ჯერზე აიტვირთება
          await load();
          const during = JSON.stringify(rec.doc) !== start;
          rec.doc = during && !ro ? S.merge(rec.doc, merged, { membersFrom: 'remote', base: JSON.parse(start) }) : merged;
          rec.dirty = !ro && during && !S.same(rec.doc, merged);
          rec.base = { slots: merged.slots };
          // ატვირთვის კვალი მომდევნო სინქრონიზაციისთვის (იხ. lost). Drive-ის ვერსია უცვლელია — კვალიც რჩება
          rec.prev = push ? { rev: merged.rev, base: under } : remote ? null : rec.prev || null;
          rec.fileId = id;
          rec.sig = sig;
          rec.syncedAt = new Date().toISOString();
          rec.of = owner();
          await save();
        });
        if (window.SecureFiles) await SecureFiles.after(id, sig);
        result = { pulled, pushed: !!push, ...(crowded.length ? { crowded: [...new Set(crowded)] } : {}) };
      }
      if (!result) throw new Error(_t('ცხრილი ვერ აიტვირთა: სხვა მოწყობილობა ერთდროულად წერს. სცადეთ თავიდან.'));
      return result;
    } catch (e) {
      state.error = e.message || String(e);
      throw e;
    } finally {
      state.busy = false;
      release();
      notify();
    }
  }

  /** მფლობელი: ფაილის შექმნა Drive-ზე (id-ს კრების პარამეტრებში app/stand.js წერს). */
  async function createFile() {
    await ready;
    mirror();
    const id = await Drive.stand.create(rec.doc);
    await locked(async () => {
      await load();
      mirror();
      Object.assign(rec, { fileId: id, sig: null, dirty: true });
      await save();
    });
    // მფლობელობის გადაცემა უკვე შეთავაზებულია: ახალი ფაილიც უნდა შესთავაზდეს, თორემ მიღება მასზე ჩერდება
    const h = LocalStore.data && LocalStore.data.settings.handover;
    if (h && h.to) await Drive.offerFiles([id], h.to).catch(() => {});
    return id;
  }

  window.StandStore = {
    ready,
    state,
    get doc() {
      return rec.doc;
    },
    get info() {
      return { dirty: rec.dirty, fileId: fileId(), syncedAt: rec.syncedAt, solo: solo(), online: online() };
    },
    /** სხვა ჩანართის ან სინქრონიზაციის შემდეგ — ასლის თავიდან წაკითხვა და სარკის განახლება. */
    async refresh() {
      await ready;
      await locked(async () => {
        await load();
        if (mirror()) {
          if (fileId()) rec.dirty = true; // სია შეიცვალა — Drive-ზეც უნდა განახლდეს
          await save();
        }
      });
      return rec.doc;
    },
    /** ამ მოწყობილობის ცხრილი (ახალ კრებაში გადასატანად) ან null, თუ ცარიელია. */
    copy: () => ready.then(() => locked(load)).then(() => (S.COLLECTIONS.some((c) => rec.doc[c].length) ? JSON.parse(JSON.stringify(rec.doc)) : null)),
    /** ცხრილი ახალ კრებას ეკუთვნის: Drive-ის ფაილი ჯერ არ აქვს. */
    adopt: (doc) =>
      ready.then(() =>
        locked(async () => {
          rec = { ...REC0, doc: S.normalize({ ...doc, offers: null, board: null, rev: 0 }), dirty: true, of: owner() };
          await save();
          notify();
        })
      ),
    /** დღის ასლის აღდგენა (src/stand.js → restore). */
    restore: (backup) => mutate((doc) => S.restore(doc, backup, new Date().toISOString())),
    mutate,
    sync,
    createFile,
    solo,
    onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
  };
})();
