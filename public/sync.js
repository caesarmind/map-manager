/* =========================================================
   უბნების მენეჯერი — სინქრონიზაცია (pull / push / შერწყმა)

   მუშაობს ნებისმიერ „remote“-ზე, რომელსაც აქვს:
     name                          — ჩვენებისთვის
     id?                           — რომელი კრებაა (Drive-ის საქაღალდე); ამ მოწყობილობის მონაცემები სხვა
                                     კრებისა თუ არის, არ ერწყმის (status: 'foreign' → app.js ეკითხება)
     fetch(head?)                  → { rev, data, sig } ან null (ჯერ არაფერია)
     head?()                       → { rev, sig } ან null — მხოლოდ ვერსია, ფაილის ჩამოტვირთვის გარეშე.
                                     sig იცვლება ყოველ ჩაწერაზე (Drive-ში ვერსიის აღდგენაზეც);
                                     თუ ბოლოს ნანახს ემთხვევა, fetch აღარ სჭირდება
     store(data, expectedRev)      → { rev }; თუ remote-ის rev ≠ expectedRev, აგდებს
                                     Sync.Conflict-ს (ვინმემ ჩვენზე ადრე გამოაქვეყნა)
     uploadImage?(id, blob)        → ref (სტრიქონი, რომლითაც სურათი მერე ჩამოიტვირთება)
     downloadImage?(ref)           → Blob

   სურათების ინდექსი db.json-შია (`data.images[id] = { ref, … }`): push-ისას ჯერ ახალი სურათები
   იტვირთება, მერე db.json; pull-ის შემდეგ ნაკლული სურათები ფონურად ჩამოდის.

   Google Drive-ის remote ცალკე ფაილშია; აქ არის FakeRemote დეველოპმენტისთვის
   (tools/static.js-ის /__remote/…) — ჩართვა: ?remote=fake, გამორთვა: ?remote=none.
   ========================================================= */
(function () {
  'use strict';

  if (window.UBNEBI_MODE === 'server') return;

  const { domain } = window.Ubnebi;
  const IMAGE_PARALLEL = 3;
  const IMAGE_CHUNK = 12; // ერთ ჯერზე ჩამოსატვირთი სურათები — მერე პაკეტის ვერსია მოწმდება

  class Conflict extends Error {
    constructor(message) {
      super(message || _t('remote შეიცვალა'));
      this.name = 'SyncConflict';
    }
  }

  let remote = null;
  const listeners = new Set();
  const state = {
    get remote() {
      return remote ? remote.name : null;
    },
    busy: false,
    busyText: '',
    error: null,
    lastPullAt: null,
    lastPushAt: null,
    images: null, // { done, total, failed } — ფონური ჩამოტვირთვისას
  };

  const notify = (event) => listeners.forEach((fn) => fn(state, event));
  const ctx = () => domain.makeCtx({ user: LocalStore.meta.user });

  async function run(text, fn) {
    if (state.busy) throw new Error(_t('სინქრონიზაცია უკვე მიმდინარეობს'));
    state.busy = true;
    state.busyText = text;
    state.error = null;
    notify();
    try {
      return await fn();
    } catch (e) {
      state.error = e.message;
      if (window.Diag) Diag.log('sync', `${text}: ${e.message}`);
      throw e;
    } finally {
      state.busy = false;
      state.busyText = '';
      notify();
    }
  }

  const incomingOf = (r) => {
    const d = domain.normalize(r.data);
    d.rev = r.rev;
    return d;
  };

  const usedImages = (data) => [...new Set(data.territories.map((t) => t.image).filter(Boolean))];

  /* ---------------- სურათები ----------------
     remote-ს აქვს: imageIndex() → { id: size } | null, readImage(id) → Blob,
     writeImages([{ id, blob }]) — remote-ზე ზუსტად ეს სურათები დარჩება (Drive-ზე ერთი images.pack). */

  /** ნაკლული სურათების ჩამოტვირთვა (missing — id-ების სია); აბრუნებს ჩავარდნების რაოდენობას. */
  async function downloadMissing(missing, direction) {
    if (!missing.length) return 0;
    // მთვლელი თითო ჩამოტვირთვას თავისი აქვს: ფონური ჩამოტვირთვა და გამოქვეყნება ერთდროულად შეიძლება მიდიოდეს და
    // რომელიც პირველი მორჩებოდა, საერთო მთვლელს წაშლიდა — მეორე კი შეცდომით ჩერდებოდა (ნამდვილ Google-ზე ნანახი)
    const progress = { done: 0, total: missing.length, failed: 0, direction: direction || 'down' };
    state.images = progress;
    notify();
    // პაკეტი ერთი ფაილია და სურათი მისგან ბაიტების დიაპაზონით იკითხება. თუ ჩამოტვირთვისას ვინმემ პაკეტი გადაწერა,
    // ძველი დიაპაზონი სხვა ბაიტებს აბრუნებს. ამიტომ სურათები ჯგუფებად ჩამოდის და ჯგუფი ინახება მხოლოდ მაშინ,
    // თუ პაკეტის ვერსია ჩამოტვირთვის შემდეგაც იგივეა; თუ შეიცვალა — სათავე თავიდან იკითხება და ჯგუფი მეორდება
    const sigNow = async () => (remote.packSig ? remote.packSig() : null);
    try {
      for (let at = 0; at < missing.length; at += IMAGE_CHUNK) {
        const chunk = missing.slice(at, at + IMAGE_CHUNK);
        let got = null;
        for (let attempt = 0; attempt < 3 && !got; attempt++) {
          if (attempt && remote.imageIndex) await remote.imageIndex();
          const before = await sigNow();
          const blobs = new Map();
          await parallel(chunk, async (id) => {
            try {
              blobs.set(id, await remote.readImage(id));
            } catch (e) {
              /* ჩავარდნად ითვლება ქვემოთ */
            }
          });
          if (!remote.packSig || (await sigNow()) === before) got = blobs;
        }
        for (const id of chunk) {
          const blob = got && got.get(id);
          if (blob) {
            await LocalStore.sync.images.put(id, blob);
            progress.done++;
          } else progress.failed++;
        }
        notify();
      }
      return progress.failed;
    } finally {
      if (state.images === progress) state.images = null;
      notify();
    }
  }

  const RECENT_PACK_MS = 15 * 60 * 1000;

  /**
   * push-ის წინ: თუ რომელიმე გამოყენებული სურათი remote-ზე არ არის, პაკეტი მთლიანად იწერება —
   * ჯერ ყველა საჭირო სურათი ლოკალურად უნდა გვქონდეს (ნაკლულს ვიღებთ remote-დან), მერე ვტვირთავთ.
   * სხვის მიერ პარალელურად ახლახან ატვირთული სურათები (რომლებიც ჩვენს base-ში ჯერ არ ყოფილა) პაკეტში რჩება.
   */
  async function pushImages(data) {
    if (!remote.imageIndex) return;
    const needed = usedImages(data);
    const idx = (await remote.imageIndex()) || {};
    const absent = needed.filter((id) => !idx[id]);
    // დაშიფრულ კრებაში „კრებას აქვს“ და „ახლა ჩამოიტვირთება“ სხვადასხვა რამეა (secure-pack.js)
    const here = absent.length && remote.imagesNow ? (await remote.imagesNow()) || {} : idx;
    if (!absent.length) return;
    const have = new Set(await LocalStore.sync.images.keys());
    // რომელიც არც Drive-ზეა და არც აქ, ამ მოწყობილობიდან ვერ აღდგება — პაკეტის თავიდან ატვირთვა ვერაფერს შეცვლის
    if (!absent.some((id) => have.has(id))) return;
    const info = remote.packInfo ? remote.packInfo() : null;
    const expectedSig = info && info.sig;
    const base = await LocalStore.sync.getBase();
    const knownInBase = new Set([...(base ? usedImages(base) : []), ...Object.keys((base && base.images) || {})]);
    const recentPack = !info || !info.modifiedTime || Date.now() - Date.parse(info.modifiedTime) < RECENT_PACK_MS;
    const foreignIds = recentPack ? Object.keys(idx).filter((id) => !knownInBase.has(id) && !needed.includes(id)) : [];
    const allIds = [...needed, ...foreignIds];
    await downloadMissing(allIds.filter((id) => !have.has(id) && here[id]), 'down');
    const entries = [];
    const lost = [];
    for (const id of allIds) {
      const blob = await LocalStore.sync.images.get(id);
      if (blob) entries.push({ id, blob });
      else if (here[id]) lost.push(id); // Drive-ზეა, ჩვენთან ვერ ჩამოვიდა — პაკეტიდან არ უნდა ამოვარდეს
    }
    if (lost.length) {
      throw new Error(_t('{n} სურათი Drive-იდან ვერ ჩამოვიდა. პაკეტი რომ არ დაზიანდეს, გამოქვეყნება შეჩერდა — ცვლილებები ამ მოწყობილობაზე შენახულია, სცადეთ ცოტა ხანში', { n: lost.length }));
    }
    const progress = { done: 0, total: entries.length, failed: 0, direction: 'up' };
    state.images = progress;
    notify();
    try {
      await remote.writeImages(entries, expectedSig);
      const usedSet = new Set(needed);
      const images = {};
      for (const e of entries) if (usedSet.has(e.id)) images[e.id] = { size: e.blob.size };
      await LocalStore.sync.atomic(async () => {
        LocalStore.data.images = images;
        await LocalStore.sync.save();
      });
    } finally {
      if (state.images === progress) state.images = null;
      notify();
    }
  }

  let pullingImages = false;

  /** ნაკლული სურათების ფონური ჩამოტვირთვა — pull-ის შემდეგ; დასრულებისას listener-ებს „images“ ეუბნება. */
  async function pullImages() {
    if (!remote || !remote.imageIndex || pullingImages) return;
    pullingImages = true;
    try {
      const data = LocalStore.data;
      const have = new Set(await LocalStore.sync.images.keys());
      const wanted = usedImages(data).filter((id) => !have.has(id));
      if (!wanted.length) return;
      const idx = await (remote.imagesNow ? remote.imagesNow(wanted) : remote.imageIndex());
      if (!idx) return;
      const missing = wanted.filter((id) => idx[id]);
      if (!missing.length) return;
      await downloadMissing(missing, 'down');
      notify('images');
    } catch (e) {
      state.error = e.message;
      if (window.Diag) Diag.log('images', e.message);
      notify();
    } finally {
      try {
        if (remote && remote.imagesAfter) await remote.imagesAfter();
      } catch (e) {
        if (window.Diag) Diag.log('images', e.message); // შემდეგ სინქრონიზაციაზე თავიდან
      }
      pullingImages = false;
      imageWaiters.splice(0).forEach((r) => r());
    }
  }
  const imageWaiters = [];
  /** ფონური ჩამოტვირთვის დასრულება. აბრუნებს, რამდენი გამოყენებული სურათი აკლია ამ მოწყობილობას. */
  async function imagesReady() {
    if (pullingImages) await new Promise((r) => imageWaiters.push(r));
    await pullImages();
    const have = new Set(await LocalStore.sync.images.keys());
    return usedImages(LocalStore.data).filter((id) => !have.has(id)).length;
  }

  async function parallel(items, fn) {
    const queue = [...items];
    const workers = Array.from({ length: Math.min(IMAGE_PARALLEL, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift());
    });
    await Promise.all(workers);
  }

  /* ---------------- pull / push ---------------- */

  /** შერწყმა ლოკალურ ასლში; აბრუნებს ანგარიშს. */
  async function mergeIn(base, r) {
    const incoming = incomingOf(r);
    const { data, report } = domain.merge(base, LocalStore.data, incoming, ctx());
    await LocalStore.sync.replace(data, { base: incoming, dirty: true, sig: r.sig });
    return report;
  }

  async function takeRemote(r, dirty) {
    const incoming = incomingOf(r);
    await LocalStore.sync.replace(incoming, { base: incoming, dirty: !!dirty, sig: r.sig });
  }

  function withRejected(report, rejected) {
    if (!rejected.length) return report;
    report.rejected = rejected;
    report.notable = (report.notable || 0) + rejected.length;
    return report;
  }

  const widOf = (x) => (x && typeof x.wid === 'string' ? x.wid : null);
  const REV_PARALLEL = 4; // ერთდროულად ჩამოსატვირთი ძველი ვერსიები

  /**
   * remote-ის ვერსიის მიღება ლოკალურ ასლში. „უახლესია“ მხოლოდ მაშინ, როცა rev-იც და ჩაწერის
   * ნიშანიც (wid) ემთხვევა — ერთი rev ნომრით აღარ ვენდობით:
   *  - Drive-ში ძველი ვერსიის აღდგენა (Manage versions) შიგთავსს ცვლის, rev-ს (appProperties) კი არა;
   *  - ორი თითქმის ერთდროული გამოქვეყნებისას ორივე ერთსა და იმავე rev-ს წერს — მეორე პირველს ფარავს.
   * მეორე შემთხვევაში დაფარული მხარე თავის ცვლილებას ბოლოს წინა საერთო ასლთან (prevBase) ადარებს
   * და ხელახლა ერწყმის, რომ არაფერი დაიკარგოს.
   */
  /**
   * ავტორის შემოწმება: db.json-ში ყველა რედაქტორი წერს, ამიტომ ფაილში ჩაწერილ როლს არ ვენდობით.
   * Drive-ის ვერსიების ისტორიით (ვინ ატვირთა — ამის გაყალბება შეუძლებელია) ყოველ ახალ ვერსიას წინა სანდო
   * მდგომარეობას ვადარებთ (domain.verifyStep): როლებს მხოლოდ მფლობელი ცვლის, დანარჩენს — როლის უფლებით.
   * აბრუნებს { r, rejected, unverified } — r.data უკვე გაწმენდილია.
   */
  const DAY_MS = 24 * 60 * 60 * 1000;
  const rolesDiffer = (a, b) => domain.ROLE_KEYS.some((k) => JSON.stringify(a.settings[k]) !== JSON.stringify(b.settings[k]));
  /** დადასტურებული მოწყობილობების სია გაქრა ან სხვა root-ზე გადავიდა. ეს მხოლოდ მფლობელის ცვლილებაა; ახალი მოთხოვნა
      (იგივე root) ნებისმიერი როლისაა და აქ არ ითვლება. ROLE_KEYS-ში ამიტომ არ შედის: იქ ნებისმიერი განსხვავება ითვლება. */
  const rootOf = (settings) => (settings && settings.devices && settings.devices.root) || null;
  const devicesSwapped = (from, to) => !!rootOf(from.settings) && rootOf(from.settings) !== rootOf(to.settings);
  /** r, ოღონდ როლების პარამეტრები (ROLE_KEYS) და შეცვლილი root-ის სია from-ისაა (from — ნორმალიზებული მონაცემი). */
  function withRolesOf(r, from) {
    const settings = { ...((r.data && r.data.settings) || {}) };
    for (const k of domain.ROLE_KEYS) {
      if (from.settings[k] === undefined) delete settings[k];
      else settings[k] = from.settings[k];
    }
    if (rootOf(from.settings) && rootOf(from.settings) !== rootOf(settings)) settings.devices = from.settings.devices;
    return { ...r, data: { ...r.data, settings } };
  }

  /**
   * base — ამ მოწყობილობის სანდო ასლი; null — კრებას პირველად ვიღებთ (შესადარებელი არაფერია).
   * unverified: 'held' — ვერ შემოწმდა და როლების პარამეტრები ამ მოწყობილობისა დარჩა; 'same' — ვერ შემოწმდა, მაგრამ
   * როლები ისედაც ემთხვევა; 'join' — პირველი მიღებაა და სანდო წერტილი ვერ მოიძებნა (ვიღებთ, რაც არის).
   */
  async function verifyRemote(r, base) {
    const signed = remote.verify ? await remote.verify(r, base) : null; // დაშიფრული კრება: ავტორს ხელმოწერა ადასტურებს
    if (signed) return signed;
    if (!remote.revisions) return { r, rejected: [] };
    const since = base ? LocalStore.meta.remoteSig : null;
    if (since && since === r.sig) return { r, rejected: [] };
    const local = base ? domain.normalize(base) : null;
    const head = domain.normalize(r.data);
    // შემოწმება ვერ ხერხდება. დანარჩენ მონაცემს ვიღებთ (თორემ მოწყობილობა ვეღარასოდეს განახლდებოდა), როლების
    // პარამეტრებს კი — არა: შეუმოწმებლად მიღებული როლი ან „ყოფილი მფლობელი“ მის ავტორს მერე ყველაფრის უფლებას მისცემდა.
    // ისინი მიიღება, როგორც კი მფლობელი შემდეგ ვერსიას გამოაქვეყნებს (მისი ვერსია მთლიანად სანდოა)
    const unverified = () => {
      if (!local) return { r, rejected: [], unverified: 'join' };
      if (!rolesDiffer(local, head) && !devicesSwapped(local, head)) return { r, rejected: [], unverified: 'same' };
      return { r: withRolesOf(r, local), rejected: [], unverified: 'held' };
    };
    let hist;
    try {
      hist = await remote.revisions();
    } catch (e) {
      hist = null;
    }
    if (!hist) return unverified();
    const canon = domain.canonEmail;
    const same = (x, o) => (!!x.pid && !!o.pid && x.pid === o.pid) || (!!x.email && !!o.email && canon(x.email) === canon(o.email));
    const isCurOwner = (x) => same(x, hist.owner);
    const to = hist.list.findIndex((x) => x.id === r.sig);
    if (to < 0) return unverified();
    let from = since ? hist.list.findIndex((x) => x.id === since) : -1;
    let trustedBase = local;
    let heldPrev = null;
    if (from < 0 || to <= from) {
      // ჩვენი ბოლო ნანახი ვერსია ისტორიაში აღარ არის (Drive ~100 ვერსიას ინახავს, აპი კი ყოველ ცვლილებაზე ახალს წერს —
      // რამდენიმე დღე საკმარისია), ან კრებას პირველად ვიღებთ. სანდო წერტილი მაშინ მფლობელის ბოლო ვერსიაა ისტორიაში:
      // ვინ ატვირთა, Drive-მა იცის, მფლობელის ვერსია კი მთლიანად სანდოა. შემოწმება იქიდან გრძელდება
      let a = to;
      while (a >= 0 && !isCurOwner(hist.list[a])) a--;
      if (a < 0) return unverified();
      if (a === to) return { r, rejected: [] };
      try {
        trustedBase = domain.normalize(await remote.revisionData(hist.list[a].id));
      } catch (e) {
        if (e && e.status === 404) return unverified();
        throw e;
      }
      from = a;
    } else if (LocalStore.meta.heldSig && LocalStore.meta.heldSig === since) {
      // ბოლო ჯერზე როლები არ მივიღეთ: ჩვენი ასლი იმ ვერსიისგან განსხვავდება. შემდეგმა ავტორმა რაზე ააშენა, ნამდვილი
      // ვერსიიდან ვიგებთ, თორემ სხვისი როლების ცვლილება მას მიეწერებოდა
      try {
        heldPrev = domain.normalize(await remote.revisionData(since));
      } catch (e) {
        heldPrev = null;
      }
    }
    const steps = hist.list.slice(from + 1, to + 1);
    // მფლობელობის გადაცემის შემდეგ ძველი მფლობელის მაშინდელი ვერსიებიც მფლობელისაა. ამ სიას მხოლოდ
    // ახლანდელი მფლობელი წერს (ROLE_KEYS), ამიტომ ვენდობით სანდო ასლისას და მფლობელის ბოლო ვერსიისას.
    const formerOf = (d) => (d && d.settings && Array.isArray(d.settings.formerOwners) ? d.settings.formerOwners : []);
    let former = formerOf(trustedBase);
    let prior = []; // ძველი მფლობელი, რომელიც „ყოფილების“ სიაში ჯერ არ ჩაწერილა (გადაცემა ახლახან მოხდა)
    // ჩანაწერი მოქმედებს მხოლოდ თავის თარიღამდე, თარიღი კი მომავალში ვერ იქნება: გადაცემისას ის ძველი მფლობელის ბოლო
    // ვერსიის დროა. უთარიღო ან შორეული თარიღის ჩანაწერი (ხელით ჩაწერილი) არავის აქცევს მფლობელად
    const headAt = Date.parse(hist.list[to].at || '');
    const validFormer = (o) => {
      const until = Date.parse(o && o.until);
      return !Number.isNaN(until) && (Number.isNaN(headAt) || until <= headAt + DAY_MS);
    };
    const wasOwner = (x) =>
      former.some((o) => validFormer(o) && same(x, { email: o.email }) && (!x.at || Date.parse(x.at) <= Date.parse(o.until))) ||
      prior.some((email) => same(x, { email }));
    const isOwner = (x) => isCurOwner(x) || wasOwner(x);
    const fullCaps = (x) => domain.EDITOR_CAPS.every((c) => domain.capsOf(trustedBase.settings, x.email).includes(c));
    const rolesSame = domain.ROLE_KEYS.every((k) => JSON.stringify(trustedBase.settings[k]) === JSON.stringify(head.settings[k]));
    // ხშირი შემთხვევა: ყველა ავტორს ყველაფრის უფლება აქვს და როლები არ შეცვლილა — ჩამოსატვირთი არაფერია.
    // მოწყობილობების სიის გაქრობა ან სხვა root სრული უფლების რედაქტორსაც არ შეუძლია: მაშინ ვერსიები სათითაოდ მოწმდება
    if (steps.every((x) => isOwner(x) || (rolesSame && !devicesSwapped(trustedBase, head) && fullCaps(x)))) return { r, rejected: [] };
    // ერთი ავტორის ზედიზედ ვერსიებიდან ვამოწმებთ მხოლოდ ბოლოს: ავტორი პასუხობს მის ჯამურ ცვლილებაზე,
    // შუალედურ მდგომარეობაზე სხვას არაფერი აუშენებია. ასე გამცემის დღის მუშაობა ერთი ჩამოტვირთვაა.
    const who = (x) => (x.pid ? 'p:' + x.pid : x.email ? 'e:' + canon(x.email) : 'r:' + x.id);
    const runs = steps.filter((x, i) => i === steps.length - 1 || who(steps[i + 1]) !== who(x));
    // დანარჩენებს რამდენიმეს ერთდროულად ვტვირთავთ — Drive-ზე ერთი ვერსია ~1–2 წამია
    const bodies = new Array(runs.length);
    let next = 0;
    const worker = async () => {
      while (next < runs.length - 1) {
        const i = next++;
        bodies[i] = await remote.revisionData(runs[i].id);
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(REV_PARALLEL, runs.length - 1) }, worker));
    } catch (e) {
      // შუალედური ვერსია სიაშია, მაგრამ აღარ იკითხება (Drive-მა წაშალა): შემოწმება ვეღარ ხერხდება — ისე, როგორც
      // ისტორიის გაქრობისას. დროებითი შეცდომა (ქსელი, 5xx) ზემოთ ადის: სინქრონიზაცია მოგვიანებით თავიდან ცდის
      if (e && e.status === 404) return unverified();
      throw e;
    }
    for (let i = runs.length - 1; i >= 0; i--) {
      if (!isCurOwner(runs[i])) continue;
      former = [...former, ...formerOf(i === runs.length - 1 ? head : domain.normalize(bodies[i]))];
      break;
    }
    // ახალი მფლობელის პირველ გამოქვეყნებამდე სია ცარიელია, ძველი მფლობელის ბოლო ცვლილებები კი უკვე „მფლობელის გარეშეა“.
    // ვენდობით მხოლოდ იმას, რაც ამ მოწყობილობამ თვითონ იცის: ვინ იყო მფლობელი ბოლოს, და შეთავაზებას სანდო ასლში
    // (გაუვლელი ვერსიის შეთავაზებას — არა: მას ნებისმიერი რედაქტორი ჩაწერდა)
    const offer = trustedBase.settings.handover;
    const curOwner = canon(hist.owner.email || '');
    // მხოლოდ პირველ ჯერზე: როცა ეს მოწყობილობა ახალ მფლობელს უკვე იცნობს (ownerMoved), შემდეგი ვერსიები გადაცემის მერეა დაწერილი
    if (local && (canon(LocalStore.meta.ownerMoved || '') !== curOwner || !curOwner)) prior = [LocalStore.meta.ownerSeen, offer && canon(offer.to) === curOwner ? offer.from : null].filter(
      (e) => e && curOwner && canon(e) !== curOwner && !former.some((o) => canon(o.email) === canon(e))
    );
    let trusted = trustedBase;
    let prevActual = heldPrev || trustedBase; // ის ვერსია, რაზეც ავტორმა ააშენა (უარყოფილიც მასშია — ეს ავტორის ცვლილება არ არის)
    const rejected = [];
    for (let i = 0; i < runs.length; i++) {
      const x = runs[i];
      const cur = i === runs.length - 1 ? head : domain.normalize(bodies[i]);
      const res = domain.verifyStep(trusted, cur, { owner: isOwner(x), email: x.email }, prevActual);
      trusted = res.data;
      prevActual = cur;
      // ავტორის მომდევნო ვერსიებს იგივე ცვლილება მოჰყვება — ანგარიშში ერთხელ
      for (const it of res.rejected) {
        const by = x.email || '?';
        if (!rejected.some((y) => y.collection === it.collection && y.id === it.id && y.by === by)) rejected.push({ ...it, by });
      }
    }
    if (!rejected.length) return { r, rejected };
    return { r: { ...r, data: trusted }, rejected };
  }

  const rejectedReport = (rejected) => ({ conflicts: [], autoReturned: [], dropped: [], renamed: [], restored: [], rejected, notable: rejected.length });
  /** ავტორის შემოწმება ვერ მოხერხდა — ანგარიშში ერთი სტრიქონი. kind: 'held' | 'held-owner' | 'join' (views/sync.js). */
  function withUnverified(res, kind) {
    if (!kind) return res;
    const report = res.report || rejectedReport([]);
    report.unverified = [kind];
    report.notable = (report.notable || 0) + 1;
    return { ...res, report };
  }

  /** ვინ ასწორებს საერთო ასლს, როცა მასში უნებართვო ცვლილებაა: მფლობელი; ყველა უფლების მქონე რედაქტორი — თუ როლებს
      არ ეხება. დანარჩენები მხოლოდ თავის ეკრანზე ასწორებენ: მათი გასწორება სხვებთან ისევ უნებართვო იქნებოდა და ორი
      მოწყობილობა ერთმანეთის გამოქვეყნებას უსასრულოდ გააუქმებდა. */
  function mayCorrect(rejected) {
    if (!rejected.length || LocalStore.meta.role === 'viewer') return false;
    const caps = LocalStore.capabilities();
    if (caps.includes('owner')) return true;
    if (rejected.some((x) => x.collection === 'settings' && (domain.ROLE_KEYS.includes(x.id) || x.id === 'devices'))) return false;
    return domain.EDITOR_CAPS.every((c) => caps.includes(c));
  }

  const noteOwner = () => (remote && remote.ownerEmail ? LocalStore.sync.noteOwner(remote.ownerEmail()) : null);

  /**
   * გამოქვეყნებამდე: ამ მოწყობილობის ცვლილებები, რომლებიც ჩემს ახლანდელ როლს აღარ შეუძლია (როლი შემიცვალეს, სანამ
   * გამოვაქვეყნებდი). სხვა მოწყობილობები მათ იმავე წესით (verifyStep) უარყოფდნენ და ჩემთან შემდეგ განახლებაზე ჩუმად
   * გაქრებოდა. აქვე ბრუნდება საერთო ასლის მდგომარეობაში; აბრუნებს სიას ანგარიშისთვის. atomic-ის შიგნით გამოიძახება.
   */
  async function dropOwnRejected() {
    const meta = LocalStore.meta;
    if (meta.stand || meta.reports || meta.role === 'viewer' || LocalStore.capabilities().includes('owner')) return [];
    const base = await LocalStore.sync.getBase();
    if (!base) return [];
    const res = domain.verifyStep(base, domain.normalize(LocalStore.data), { owner: false, email: meta.user });
    if (!res.rejected.length) return [];
    await LocalStore.sync.replace(res.data, { dirty: true });
    if (window.Diag) Diag.log('own', `${res.rejected.length} local change(s) no longer allowed by my role — not published`);
    return res.rejected;
  }

  function logChecked(checked) {
    if (!window.Diag) return;
    if (checked.unverified) Diag.log('verify', `author check not possible (${checked.unverified}) — role settings ${checked.unverified === 'held' ? 'kept from this device' : 'not affected'}`);
    const rejected = checked.rejected;
    if (rejected.length) Diag.log('rejected', `${rejected.length} change(s) not allowed by role: ${[...new Set(rejected.map((x) => `${x.by} → ${x.collection}`))].join(', ')}`);
  }

  function integrate(r, opts) {
    // უფრო ახალი ვერსიის მონაცემს ეს ვერსია ვერ გაიგებდა და გამოქვეყნებისას ახალ ველებს დაკარგავდა
    if (domain.tooNew(r.data)) throw new Error(_t('კრების მონაცემები პროგრამის უფრო ახალი ვერსიითაა შენახული. გადატვირთეთ გვერდი, რომ პროგრამა განახლდეს. თქვენი ცვლილებები ამ მოწყობილობაზე შენახულია.'));
    // ბლოკში: სანამ ვერწყმით, ამ მოწყობილობის სხვა გვერდმა ლოკალური ასლი არ უნდა შეცვალოს
    return LocalStore.sync.atomic(async () => {
      const res = await integrateNow(r, opts || {});
      if (res.status !== 'foreign') await noteOwner();
      return res;
    });
  }

  async function integrateNow(r, opts) {
    const meta = LocalStore.meta;
    // სხვა კრების (ან კრების გარეშე შეტანილი) მონაცემები ამ კრებას არ ერწყმის: ან ცარიელია და უბრალოდ
    // ვიღებთ, ან ჯერ მომხმარებელი წყვეტს (opts.replace — თანხმობის შემდეგ)
    const where = remote.id || null;
    if (where && meta.dataOf !== where) {
      if (!opts.replace && !LocalStore.sync.isEmpty()) return { status: 'foreign', counts: LocalStore.sync.counts() };
      // პირველი მიღება: შესადარებელი ასლი აქ არ არის, მაგრამ მფლობელის ბოლო ვერსია ისტორიაში — არის. მის შემდეგ სხვების
      // ატვირთულს იმავე წესით ვამოწმებთ, თორემ მფლობელის ახალი მოწყობილობა ყალბ როლს აიღებდა და თავის სახელით გაავრცელებდა
      const first = await verifyRemote(r, null);
      logChecked(first);
      await LocalStore.sync.takeAs(incomingOf(first.r), where, r.sig);
      // უარყოფილი Drive-ზეც უნდა გასწორდეს — ვისაც ამის უფლება აქვს, აქვეყნებს
      if (mayCorrect(first.rejected)) await LocalStore.sync.replace(LocalStore.data, { dirty: true });
      // არამფლობელს ეს არაფერს ეუბნება: მისი როლი მხოლოდ მის ეკრანს მართავს, გამოქვეყნებულს სხვები ამოწმებენ
      return withUnverified(
        { status: 'updated', rev: r.rev, ...(first.rejected.length ? { report: rejectedReport(first.rejected) } : {}) },
        first.unverified === 'join' && LocalStore.meta.role === 'owner' ? 'join' : null
      );
    }
    const base = await LocalStore.sync.getBase();
    const checked = await verifyRemote(r, base);
    r = checked.r;
    const rejected = checked.rejected;
    logChecked(checked);
    const held = checked.unverified === 'held';
    // მფლობელის მოწყობილობა თავის როლებს ისევ აქვეყნებს: თუ Drive-ზე ყალბია, ყველასთან გასწორდება
    const heldByOwner = held && LocalStore.capabilities().includes('owner');
    const noted = (res) => withUnverified(res, held ? (heldByOwner ? 'held-owner' : 'held') : null);
    // მნახველი ვერ აქვეყნებს — მისი გამოუქვეყნებელი ცვლილებები (მაგ. როლის შეცვლამდე) საერთოს არ უნდა ფარავდეს
    if (meta.role === 'viewer' && meta.dirty) {
      await takeRemote(r);
      if (held) await LocalStore.sync.noteHeld(r.sig);
      return noted({ status: 'updated', rev: r.rev, discarded: true, ...(rejected.length ? { report: rejectedReport(rejected) } : {}) });
    }
    const remoteWid = widOf(r.data);
    if (r.fork) {
      // დაშიფრული კრება: ისტორია გაიყო (secure.js). ყველა, ვისაც ჩვენი მხარე აქვს, თვითონ ურწყამს, თორემ ის დაიკარგებოდა
      const prev = [await LocalStore.sync.getPrevBase(), await LocalStore.sync.getOldBase()].find((b) => b && widOf(b) === widOf(r.fork)) || r.fork;
      const wrote = LocalStore.meta.dirty || LocalStore.meta.lastWid === widOf(base);
      const report = withRejected(await mergeIn(prev, r), rejected);
      const left = window.Ubnebi.secure.diff(incomingOf(r), LocalStore.data);
      const same = !Object.keys(left.set).length && !Object.keys(left.del).length && !mayCorrect(rejected);
      // ჩვენი მხარის ნიშანი ისტორიაში არ იწერება: შეზღუდულ როლს შეიძლება ყველაფრის გადატანა არ შეეძლო და დანარჩენს სხვა ურწყამს
      await LocalStore.sync.replace({ ...LocalStore.data, wids: (r.data.wids || []).slice() }, { dirty: !same });
      if (wrote) {
        report.recovered = true;
        report.notable = (report.notable || 0) + 1;
      }
      if (held) await LocalStore.sync.noteHeld(r.sig);
      return noted({ status: 'merged', rev: r.rev, report });
    }
    if (base && base.rev === r.rev && widOf(base) === remoteWid) {
      await LocalStore.sync.noteRemote(r.sig);
      return { status: 'current', rev: r.rev };
    }
    const contentRev = Number((r.data && r.data.rev) || 0);
    const restored = contentRev !== r.rev; // შიგთავსი სხვა ვერსიისაა, ვიდრე rev — აღდგენილია Drive-ის ისტორიიდან
    const mine = LocalStore.meta.lastWid;
    const hasWids = !!(r.data && Array.isArray(r.data.wids));
    const overwritten =
      base &&
      !restored &&
      mine &&
      widOf(base) === mine &&
      // ნომერი შეიძლება ჩვენსაზე ნაკლებიც იყოს: მან ერთი გამოაქვეყნა, ჩვენ კი იმავე დროს ორი
      (r.rev >= base.rev || (hasWids && !(base.wids || []).includes(remoteWid))) &&
      remoteWid !== mine &&
      // wids ბოლო WID_MAX გამოქვეყნებას ინახავს: თუ მას შემდეგ მეტი გამოქვეყნდა, ჩვენი ნიშანი სიიდან
      // უბრალოდ ამოვარდა და ეს გადაფარვას არ ნიშნავს (თორემ prevBase-თან შერწყმა წაშლილს გააცოცხლებდა)
      (hasWids ? !r.data.wids.includes(mine) && r.rev - base.rev < (domain.WID_MAX || 100) : base.rev === r.rev);
    if (overwritten) {
      // ჩვენი გამოქვეყნება სხვამ გადაფარა (მაშინაც, თუ მას შემდეგ კიდევ გამოაქვეყნეს) — სამმხრივი შერწყმა prevBase-თან
      // რომელ ასლზე ააშენა მეორე მხარემ: ჩვენი წინა გამოქვეყნება თუ არ უნახავს (Drive-მა დაგვიანებით აჩვენა), ის ასლი,
      // რომელიც ორივეს გვქონდა. თორემ ჩვენი ნაჩვენები ცვლილება „მან წაშალა“-დ ჩაითვლებოდა და დაიკარგებოდა
      let prev = await LocalStore.sync.getPrevBase();
      const old = await LocalStore.sync.getOldBase();
      if (old && !(prev && hasWids && r.data.wids.includes(widOf(prev)))) prev = old;
      const report = withRejected(await mergeIn(prev, r), rejected);
      report.recovered = true;
      report.notable = (report.notable || 0) + 1;
      if (held) await LocalStore.sync.noteHeld(r.sig);
      return noted({ status: 'merged', rev: r.rev, report });
    }
    if (!LocalStore.meta.dirty) {
      // უარყოფილი ცვლილებები Drive-ზეც უნდა გასწორდეს — გამოქვეყნება (მხოლოდ ვისაც ამის უფლება აქვს)
      await takeRemote(r, mayCorrect(rejected) || heldByOwner);
      if (held) await LocalStore.sync.noteHeld(r.sig);
      return noted({ status: 'updated', rev: r.rev, restored, ...(rejected.length ? { report: rejectedReport(rejected) } : {}) });
    }
    const report = withRejected(await mergeIn(base, r), rejected);
    if (held) await LocalStore.sync.noteHeld(r.sig);
    return noted({ status: 'merged', rev: r.rev, report, restored });
  }

  /**
   * განახლება: remote-ის ახალი ვერსია ჩამოდის. თუ ლოკალური ცვლილება არ არის — უბრალოდ იცვლება;
   * თუ არის — ერწყმის (ლოკალური ცვლილებები რჩება გამოუქვეყნებელი).
   */
  /**
   * remote-ის ვერსია ისევ ის არის, რაც ბოლოს ვნახეთ? მაშინ db.json-ის ჩამოტვირთვა არ სჭირდება.
   * აბრუნებს head-ს (fetch-ს გადაეცემა, რომ იგივე მოთხოვნები არ გაიმეოროს) და unchanged-ს.
   */
  async function peek() {
    if (!remote.head) return { head: null, unchanged: false };
    const head = await remote.head();
    if (!head || !head.sig) return { head, unchanged: false };
    const unchanged = await LocalStore.sync.atomic(async () => {
      const m = LocalStore.meta;
      if (remote.id && m.dataOf !== remote.id) return false;
      if (m.role === 'viewer' && m.dirty) return false;
      if (m.remoteSig !== head.sig || !(await LocalStore.sync.getBase())) return false;
      await noteOwner();
      return true;
    });
    return { head, unchanged };
  }

  /** დაშიფრულ კრებაში (secure.js) ფაილი შეიძლება მონაცემის გარეშე იყოს: r.state ამბობს, რატომ. */
  async function settleEmpty(r) {
    if (r.state === 'current') await LocalStore.sync.atomic(() => LocalStore.sync.noteRemote(r.sig));
    return { status: r.state, rev: r.rev };
  }
  /** „მივიღე“, მოთხოვნები და წაშლა. ჩავარდნა სინქრონიზაციას არ აჩერებს: შემდეგზე თავიდან სრულდება. */
  async function afterSync() {
    if (!remote || !remote.after) return;
    try {
      await remote.after();
    } catch (e) {
      if (window.Diag) Diag.log('secure', e.message);
    }
  }

  /** opts.replace — ამ მოწყობილობის სხვა კრების მონაცემები ჩანაცვლდეს (მომხმარებლის თანხმობით). */
  function pull(opts) {
    if (!remote) return Promise.resolve({ status: 'no-remote' });
    return run(_t('განახლება…'), async () => {
      const { head, unchanged } = await peek();
      if (unchanged) {
        state.lastPullAt = new Date().toISOString();
        await afterSync();
        pullImages();
        return { status: 'current', rev: head.rev };
      }
      const r = await remote.fetch(head);
      state.lastPullAt = new Date().toISOString();
      if (!r) return { status: 'empty' };
      const res = r.state ? await settleEmpty(r) : await integrate(r, opts);
      if (res.status !== 'foreign') await afterSync();
      if (res.status !== 'foreign') pullImages();
      return res;
    });
  }

  /**
   * გამოქვეყნება: ჯერ მოწმდება, remote ხომ არ წასულა წინ (მაშინ ჯერ ერწყმის), მერე იტვირთება
   * ახალი სურათები და იწერება db.json rev+1-ით. თუ ჩაწერისას მაინც ვინმემ დაგვასწრო — თავიდან, ერთხელ.
   */
  function push() {
    if (!remote) return Promise.resolve({ status: 'no-remote' });
    return run(_t('გამოქვეყნება…'), async () => {
      const res = await pushNow();
      if (res.status !== 'foreign') await afterSync();
      if (res.status !== 'foreign' && remote.imagesAfter) pullImages();
      return res;
    });
  }
  async function pushNow() {
    let report = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      // remote არ შეცვლილა ბოლო ნახვის შემდეგ → db.json-ს აღარ ვტვირთავთ
      const { head, unchanged } = await peek();
      const r = unchanged ? null : await remote.fetch(head);
      const exists = unchanged || !!r;
      const remoteRev = unchanged ? head.rev : r ? r.rev : 0;
      let behind = false;
      if (r && r.state) {
        const res = await settleEmpty(r);
        // ასლი ჯერ არ მიგვიღია: ჩვენი ცვლილებები აქ რჩება და მიღების მერე გაიგზავნება
        if (res.status !== 'current') return res;
      } else if (r) {
        const res = await integrate(r);
        if (res.status === 'foreign') return res;
        behind = res.status !== 'current';
        if (res.report) report = report ? mergeReports(report, res.report) : res.report;
        if (res.status === 'updated' && !LocalStore.meta.dirty) {
          // ჩვენი არაფერი გვაქვს გამოსაქვეყნებელი — უბრალოდ ავიღეთ ახალი
          // (თუ უფლების გარეშე ცვლილება გავასწორეთ, dirty-ა და გასწორება ქვეყნდება)
          state.lastPullAt = new Date().toISOString();
          pullImages();
          return { status: 'updated', rev: remoteRev, report };
        }
      }
      try {
        const own = exists ? await LocalStore.sync.atomic(dropOwnRejected) : [];
        if (own.length) {
          report = report || rejectedReport([]);
          report.own = [...(report.own || []), ...own];
          report.notable = (report.notable || 0) + own.length;
        }
        // სურათები ყოველთვის მოწმდება — თუ პაკეტს რამე აკლია, აღდგება (მონაცემები არც კი უნდა იყოს შეცვლილი)
        await pushImages(LocalStore.data);
        // ატვირთვა ასლით: ატვირთვისას შეტანილი ახალი ცვლილება არ უნდა ჩაითვალოს გამოქვეყნებულად
        const snap = await LocalStore.sync.atomic(() => LocalStore.sync.snapshot());
        if (!snap.dirty && exists) return { status: 'nothing', rev: remoteRev, report };
        const data = snap.data;
        data.rev = remoteRev + 1;
        data.wid = domain.makeCtx().uuid();
        data.wids = [data.wid, ...(data.wids || []).filter((w) => w !== data.wid)].slice(0, domain.WID_MAX || 100);
        const res = await remote.store(data, remoteRev);
        await LocalStore.sync.atomic(() => LocalStore.sync.markSynced(data, snap.stamp, res.sig));
        state.lastPushAt = new Date().toISOString();
        if (behind) pullImages();
        return { status: 'pushed', rev: res.rev, report };
      } catch (e) {
        if (!(e instanceof Conflict) || attempt === 2) throw e;
      }
    }
    return { status: 'nothing', report };
  }

  function mergeReports(a, b) {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const kind = b[k] !== undefined ? b[k] : a[k];
      if (Array.isArray(kind)) out[k] = [...(a[k] || []), ...(b[k] || [])];
      else if (typeof kind === 'boolean') out[k] = !!(a[k] || b[k]);
      else out[k] = (a[k] || 0) + (b[k] || 0);
    }
    return out;
  }

  function configure(r) {
    remote = (window.Secure ? Secure.wrap(r) : r) || null;
    notify();
  }

  /* ---------------- FakeRemote (მხოლოდ დეველოპმენტისთვის) ---------------- */
  async function check(res, what) {
    if (!res.ok) throw new Error(`remote ${what}: HTTP ${res.status}`);
    return res;
  }
  const FakeRemote = {
    name: 'fake',
    async fetch() {
      const res = await fetch('/__remote/db', { cache: 'no-store' });
      if (res.status === 404) return null;
      return (await check(res, 'fetch')).json();
    },
    async store(data, expectedRev) {
      const res = await fetch('/__remote/db', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(expectedRev) },
        body: JSON.stringify(data),
      });
      if (res.status === 409) throw new Conflict();
      return (await check(res, 'store')).json();
    },
    async imageIndex() {
      return (await check(await fetch('/__remote/images', { cache: 'no-store' }), 'index')).json();
    },
    async readImage(id) {
      return (await check(await fetch(`/__remote/images/${encodeURIComponent(id)}`, { cache: 'no-store' }), 'download')).blob();
    },
    async writeImages(entries) {
      const idx = await this.imageIndex();
      const keep = new Set(entries.map((e) => e.id));
      for (const e of entries) {
        if (idx[e.id] === e.blob.size) continue;
        await check(await fetch(`/__remote/images/${encodeURIComponent(e.id)}`, { method: 'PUT', body: e.blob }), 'upload');
      }
      for (const id of Object.keys(idx)) if (!keep.has(id)) await fetch(`/__remote/images/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
  };

  // დეველოპმენტის პარამეტრები (?remote=fake, ?user=, ?role=) მხოლოდ ამ კომპიუტერზე: გამოქვეყნებულ საიტზე
  // ?user=<სხვისი ელფოსტა> ან ?role=owner ნებისმიერს მისცემდა სხვის სახელს ან ყველა უფლებას
  const DEV_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const params = new URLSearchParams(location.search);
  if (DEV_HOST) {
    if (params.get('remote') === 'fake') localStorage.setItem('ubnebi.remote', 'fake');
    if (params.get('remote') === 'none') localStorage.removeItem('ubnebi.remote');
    if (params.get('user')) LocalStore.sync.setUser(params.get('user'));
    if (params.get('role')) LocalStore.sync.setRole(params.get('role'));
    if (localStorage.getItem('ubnebi.remote') === 'fake') remote = FakeRemote;
  } else {
    localStorage.removeItem('ubnebi.remote');
  }

  window.Sync = {
    Conflict,
    mergeReports,
    state,
    configure,
    pull,
    push,
    pullImages,
    imagesReady,
    onChange: (fn) => listeners.add(fn),
  };
})();
