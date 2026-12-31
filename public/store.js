/* =========================================================
   უბნების მენეჯერი — ბრაუზერული რეჟიმი (სერვერის გარეშე)

   მონაცემები IndexedDB-ში ინახება, ლოგიკა src/domain.js-ია.
   LocalStore.request(method, url, body) იმავე „მარშრუტებს“ ემსახურება,
   რასაც server.js — ამიტომ app.js ორივე რეჟიმში უცვლელად მუშაობს.
   ========================================================= */
(function () {
  'use strict';
  const SETTLE_MS = 2 * 60 * 1000; // ამდენ ხანში გამოქვეყნებული ყველას უჩანს (markSynced)

  const { domain, kml, dates } = window.Ubnebi;

  // სადემონსტრაციო რეჟიმი („სცადეთ ანგარიშის გარეშე“): ცალკე, გამოგონილი მონაცემებით სავსე ბაზა მხოლოდ ამ
  // ჩანართისთვის (sessionStorage). ნამდვილ ბაზას არ ეხება; გასვლისას ან ჩანართის დახურვის შემდეგ იშლება.
  // ყოველ დემოს თავისი ბაზა აქვს (ubnebi-demo-<შემთხვევითი>): ძველის წაშლას არ ველოდებით. თუ ძველი დემო-ბაზა
  // სხვა ჩანართში ან მთავარ ეკრანზე დამატებულ პროგრამაში ღიაა, მისი წაშლა ჩერდება და დემო აღარ იხსნებოდა.
  const DEMO_KEY = 'ubnebi.demo';
  // „ამ მოწყობილობიდან წაშლის“ მერეც რჩება: ენა, Google-ის კლიენტის კონფიგურაცია, დაყენების შეთავაზება, სატესტო რეჟიმი
  const WIPE_KEEP = ['ubnebi.lang', 'ubnebi.google', 'ubnebi.a2hs', 'ubnebi.remote'];
  const DEMO_PREFIX = 'ubnebi-demo';
  const DEMO_DB = (() => {
    try {
      const v = sessionStorage.getItem(DEMO_KEY);
      return v === '1' ? DEMO_PREFIX : v && v.startsWith(DEMO_PREFIX) ? v : null;
    } catch (e) {
      return null;
    }
  })();
  const DEMO = !!DEMO_DB;
  const DB_NAME = DEMO ? DEMO_DB : 'ubnebi';
  /** ბაზის წაშლა; არ ველოდებით დიდხანს — დაბლოკილი წაშლა ფონზე დასრულდება, როცა ის ჩანართი დაიხურება. */
  const deleteDb = (name, wait = 1500) =>
    new Promise((resolve) => {
      try {
        const r = indexedDB.deleteDatabase(name);
        r.onsuccess = r.onerror = r.onblocked = () => resolve();
      } catch (e) {
        resolve();
      }
      setTimeout(resolve, wait);
    });
  if (!DEMO) {
    // წინა დემოების ნარჩენები (ფონზე)
    Promise.resolve(indexedDB.databases ? indexedDB.databases().catch(() => []) : [{ name: DEMO_PREFIX }]).then((list) =>
      list.filter((d) => d.name && d.name.startsWith(DEMO_PREFIX)).forEach((d) => deleteDb(d.name, 0))
    );
  }
  const DB_VERSION = 1;
  const IMAGE_MAX_SIDE = 1600; // სურათები Drive-ზე ასატვირთად პატარავდება
  const IMAGE_QUALITY = 0.85;

  /* ---------------- IndexedDB ---------------- */
  let idb = null;

  function openDb() {
    if (idb) return Promise.resolve(idb);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('images')) d.createObjectStore('images');
        if (!d.objectStoreNames.contains('kml')) d.createObjectStore('kml', { keyPath: 'file' });
      };
      req.onsuccess = () => {
        idb = req.result;
        resolve(idb);
      };
      req.onerror = () => reject(req.error || new Error(_t('IndexedDB ვერ გაიხსნა')));
    });
  }

  /** ერთი ოპერაცია ერთ store-ზე; fn(store) აბრუნებს IDBRequest-ს ან undefined-ს. */
  async function tx(store, mode, fn) {
    const d = await openDb();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const req = fn(t.objectStore(store));
      let result;
      if (req) req.onsuccess = () => (result = req.result);
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error(_t('IndexedDB ტრანზაქცია გაუქმდა')));
    });
  }

  const kvGet = (key) => tx('kv', 'readonly', (s) => s.get(key));
  const kvPut = (key, value) => tx('kv', 'readwrite', (s) => s.put(value, key));
  /** ჩაწერა name ბლოკის შიგნიდან. თუ ბლოკი ამასობაში სხვა გვერდმა ჩამოგვართვა (იხ. lock), არაფერი იწერება. */
  async function putLocked(name, parts) {
    const d = await openDb();
    return new Promise((resolve, reject) => {
      const t = d.transaction('kv', 'readwrite');
      const st = t.objectStore('kv');
      const put = () => Object.entries(parts).forEach(([k, v]) => st.put(v, k));
      let lost = false;
      if (fences[name] === undefined) put();
      else {
        st.get(`fence:${name}`).onsuccess = (e) => {
          lost = (e.target.result || null) !== fences[name];
          if (lost) t.abort();
          else put();
        };
      }
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(lost ? new Error(_t('მონაცემები სხვა ფანჯარაში შეიცვალა. სცადეთ კიდევ ერთხელ.')) : t.error || new Error(_t('IndexedDB ტრანზაქცია გაუქმდა')));
    });
  }
  const imgGet = (id) => tx('images', 'readonly', (s) => s.get(id));
  // სურათი მხოლოდ რასტრული ტიპით ინახება და იხსნება: სხვა ტიპის (მაგ. SVG) ფაილი blob-მისამართით ახალ ჩანართში
  // გახსნისას პროგრამის სახელით სკრიპტს გაუშვებდა. იგივე სია — src/imagepack.js-ში.
  const RASTER = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'];
  const rasterBlob = (blob) => (!blob || RASTER.includes(String(blob.type || '').toLowerCase()) ? blob : new Blob([blob], { type: 'image/jpeg' }));
  const imgPut = (id, blob) => tx('images', 'readwrite', (s) => s.put(rasterBlob(blob), id));
  const imgDel = (id) => tx('images', 'readwrite', (s) => s.delete(id));
  const imgKeys = () => tx('images', 'readonly', (s) => s.getAllKeys());
  const kmlGet = (file) => tx('kml', 'readonly', (s) => s.get(file));
  const kmlPut = (rec) => tx('kml', 'readwrite', (s) => s.put(rec));
  const kmlAll = () => tx('kml', 'readonly', (s) => s.getAll());

  /* ---------------- მდგომარეობა ---------------- */
  let data = null;
  // dirty — გამოუქვეყნებელი ცვლილებები; user — ვინ ცვლის (Drive-ის ანგარიში); role — owner | editor | viewer
  // drive — არჩეული კრების საქაღალდე Google Drive-ზე { id, name, dbId, imagesId }
  // lastPullAt / lastPushAt — ბოლო სინქრონიზაცია ამ მოწყობილობაზე (ჩვენებისთვის)
  // remoteSig — Drive-ის db.json-ის ვერსია (headRevisionId), რომელიც ბოლოს ვნახეთ: თუ არ შეცვლილა, ფაილს აღარ ვტვირთავთ
  // dataOf — რომელი კრების (Drive-ის საქაღალდის) მონაცემებია ამ მოწყობილობაზე; null — არცერთის (ახალი ან ლოკალური).
  // ownerSeen — კრების მფლობელი, რომელიც ამ მოწყობილობამ ბოლოს ნახა: მფლობელობის გადაცემისას ამით იცნობს ძველ მფლობელს
  // heldSig — Drive-ის ვერსია, რომლის როლების პარამეტრებიც არ მიგვიღია (ავტორი ვერ შემოწმდა; sync.js → verifyRemote)
  //   სხვა კრებასთან დაკავშირებისას მონაცემები არ ერწყმის — იცვლება (მომხმარებლის თანხმობით, sync.js / app.js)
  // seenAt — როდის უპასუხა Google-მა ბოლოს ამ კრებაზე: დიდი ხნის უნახავ ასლს ვმალავთ (stale)
  // lost — Google-მა თქვა, რომ ამ ანგარიშს კრება აღარ უჩანს ({ email, at }): მონაცემები დამალულია, სანამ წვდომა არ დადასტურდება
  const META0 = { dirty: false, user: null, role: 'editor', drive: null, lastPullAt: null, lastPushAt: null, remoteSig: null, dataOf: null, stand: null, reports: null, ownerSeen: null, ownerMoved: null, heldSig: null, lost: null, seenAt: null };
  let meta = { ...META0 };
  const urls = new Map(); // image id → blob URL

  /* ---------------- ერთი ასლი, რამდენიმე გვერდი ----------------
     მონაცემები მეხსიერებაში ერთხელ იტვირთება, ინახება კი IndexedDB-ში. ერთსა და იმავე მოწყობილობაზე
     შეიძლება ორი გვერდი იყოს ღია (ორი ჩანართი, ან ბარათის რედაქტორიდან „უკან“ დაბრუნებისას ბრაუზერის
     მეხსიერებიდან აღდგენილი ძველი გვერდი). ძველმა ასლმა ახალი რომ არ გადაფაროს:
       - ყოველი ჩაწერა ახალ შემთხვევით ნიშანს (stamp) წერს იმავე ტრანზაქციაში;
       - ყოველი წაკითხვის/ჩაწერის წინ ნიშანი მოწმდება — თუ სხვამ შეცვალა, ჯერ თავიდან ვტვირთავთ (fresh);
       - ჩაწერა ერთ ჯერზე მხოლოდ ერთ გვერდს შეუძლია (navigator.locks). ძველ ბრაუზერში ის არ არის და
         ჩაწერები მხოლოდ ამ გვერდის შიგნით დგება რიგში. */
  let stamp = null;
  const changeListeners = new Set();
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ubnebi-store') : null;
  const newStamp = () => (self.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  const queues = {};
  /* ტელეფონი აპიდან გასვლისას გვერდს ყინავს. თუ ის ამ დროს რამეს წერდა, ბლოკი მას რჩება და ახლად გახსნილი გვერდი
     სამუდამოდ „იტვირთება“. ამიტომ მოლოდინისას მფლობელს ვეკითხებით, ცოცხალია თუ არა; თუ ორჯერ ზედიზედ არ პასუხობს,
     ბლოკს ვართმევთ. fence — ნიშანი, რომელიც მხოლოდ ჩამორთმევისას იცვლება: გაყინული გვერდი რომ გაიღვიძებს და
     დაწყებულ ჩაწერას გააგრძელებს, putLocked მას აღარ გაატარებს. */
  const LOCK_WAIT = 1200;
  const LOCK_ASK = 1500;
  const holding = new Set();
  const stealing = new Set();
  const fences = {};
  const answers = new Set();
  const lockChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ubnebi-lock') : null;
  if (lockChannel) {
    lockChannel.onmessage = ({ data: m }) => {
      if (m.ask && holding.has(m.ask)) lockChannel.postMessage({ alive: m.ask });
      if (m.alive) answers.forEach((fn) => fn(m.alive));
    };
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  /** ბლოკის მფლობელი პასუხობს? (ამ გვერდისა — ყოველთვის) ორჯერ ვეკითხებით; დატვირთული გვერდის დაგვიანებული პასუხიც ითვლება. */
  async function holderAlive(name) {
    const mine = () => !lockChannel || holding.has(name) || stealing.has(name);
    let alive = false;
    const heard = (n) => { if (n === name) alive = true; };
    answers.add(heard);
    for (let i = 0; i < 2 && !alive && !mine(); i++) {
      lockChannel.postMessage({ ask: name });
      await pause(LOCK_ASK);
    }
    answers.delete(heard);
    return alive || mine();
  }
  function requestLock(name, fn) {
    const wait = new AbortController();
    let got = false;
    const run = async (stolen) => {
      got = true;
      holding.add(name);
      try {
        if (stolen) await kvPut(`fence:${name}`, newStamp());
        fences[name] = (await kvGet(`fence:${name}`)) || null;
        return await fn();
      } finally {
        holding.delete(name);
        if (stolen) stealing.delete(name);
      }
    };
    (async () => {
      await pause(LOCK_WAIT);
      while (!got) {
        if (!(await holderAlive(name)) && !got) {
          stealing.add(name);
          wait.abort();
          return;
        }
        await pause(LOCK_WAIT);
      }
    })();
    return navigator.locks.request(name, { signal: wait.signal }, () => run(false)).catch((e) => {
      if (got || !wait.signal.aborted) throw e;
      if (window.Diag) Diag.log('lock', `${name}: the page holding it does not answer — taken over`);
      return navigator.locks.request(name, { steal: true }, () => run(true));
    });
  }
  /** lock(name)(fn): ერთი სახელით ერთ ჯერზე ერთი fn სრულდება. */
  const lock = (name) => (fn) => {
    if (navigator.locks) return requestLock(name, fn);
    const run = (queues[name] || Promise.resolve()).then(() => fn());
    queues[name] = run.catch(() => {});
    return run;
  };
  const locked = lock('ubnebi-store');

  let persistAsked = false;
  /** ბრაუზერმა მოწყობილობის მონაცემები (განსაკუთრებით გამოუქვეყნებელი) ადგილის ნაკლებობისას თავად არ წაშალოს. */
  function ensurePersisted() {
    if (persistAsked || DEMO || window.UBNEBI_MODE === 'server') return;
    persistAsked = true;
    try {
      const st = typeof navigator !== 'undefined' && navigator.storage;
      if (!st || typeof st.persist !== 'function') return;
      Promise.resolve(typeof st.persisted === 'function' ? st.persisted() : false)
        .then((already) => (already ? true : st.persist()))
        .catch(() => {});
    } catch (e) {
      /* ignore */
    }
  }

  /** ჩაწერა: მითითებული გასაღებები + ახალი ნიშანი — ერთ ტრანზაქციაში. */
  async function commit(parts) {
    if (!DEMO) ensurePersisted();
    stamp = newStamp();
    await putLocked('ubnebi-store', { ...parts, stamp });
    if (channel) channel.postMessage(stamp);
  }

  async function load() {
    data = domain.normalize(await kvGet('data'));
    const saved = (await kvGet('meta')) || {};
    meta = { ...META0, ...saved };
    // ძველი ჩანაწერები: dataOf ჯერ არ იყო — თუ კრებასთანაა დაკავშირებული და სინქრონიზებულია, მისია
    if (!('dataOf' in saved)) meta.dataOf = meta.drive && (await kvGet('base')) ? meta.drive.id : null;
    if (meta.drive && !meta.drive.accountEmail && meta.user) meta.drive = { ...meta.drive, accountEmail: meta.user };
    stamp = (await kvGet('stamp')) || null;
  }

  /** თუ IndexedDB-ში სხვა გვერდის ჩაწერილია — თავიდან ჩატვირთვა; აბრუნებს, შეიცვალა თუ არა. */
  async function fresh() {
    if (((await kvGet('stamp')) || null) === stamp) return false;
    await load();
    await refreshUrls();
    // გამომწერები ბლოკის გარეთ — ისინი თავად აკეთებენ მოთხოვნებს
    setTimeout(() => changeListeners.forEach((fn) => { try { fn(); } catch (e) { /* */ } }), 0);
    return true;
  }

  const ready = (async () => {
    await load();
    // დემო: ცარიელი, ან ძველი ვერსიის (მაგ. 9 უბნიანი) — თავიდან იქმნება
    if (DEMO && window.UbnebiDemo && (isEmpty() || meta.demoSeed !== window.UbnebiDemo.VERSION)) {
      data = domain.normalize(window.UbnebiDemo.seed(domain, window.Ubnebi.dates));
      meta = { ...META0, user: 'demo', demoSeed: window.UbnebiDemo.VERSION };
      await commit({ data, meta });
    }
    if (DEMO) await demoImage();
    if (!DEMO && (!isEmpty() || meta.drive || meta.dataOf)) ensurePersisted();
    await refreshUrls();
  })();

  /** დემოში უბან №3-ს ნამდვილი ბარათის სურათი აქვს (features/card-zugdidi.jpg) — რუკის გაზიარების საცდელად.
      უკვე შექმნილ დემოსაც ემატება; ქსელი თუ არ არის, უბანი სურათის გარეშე რჩება. */
  async function demoImage() {
    const t = data.territories.find((x) => String(x.number) === '3' && !x.image);
    if (!t) return;
    try {
      const res = await fetch('features/card-zugdidi.jpg');
      if (!res.ok) return;
      t.image = await storeImage(await res.blob());
      await commit({ data, meta });
    } catch (e) {
      /* სურათის გარეშე */
    }
  }

  function isEmpty() {
    return domain.COLLECTIONS.every((c) => !(data[c] || []).length);
  }

  /** ბლოკში, უახლეს მონაცემებზე. */
  const atomic = (fn) => ready.then(() => locked(async () => { await fresh(); return fn(); }));

  /** სხვა გვერდმა ჩაწერა, ან ეს გვერდი ხელახლა გამოჩნდა — შემოწმება (ცვლილებისას გამომწერებს ეუბნება). */
  const check = () => atomic(() => {}).catch(() => {});
  if (channel) channel.onmessage = check;
  if (typeof window !== 'undefined') {
    window.addEventListener('pageshow', (e) => { if (e.persisted) check(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }

  const ctx = () => domain.makeCtx({ user: meta.user });

  async function save() {
    await commit({ data });
  }

  async function markDirty() {
    if (!meta.dirty) {
      meta.dirty = true;
      await commit({ meta });
    }
  }

  /** მუტაცია + შენახვა; domain-ის შეცდომას app.js-ის api()-ს გასაგებ Error-ად აქცევს. */
  async function mutate(fn) {
    let result;
    try {
      result = fn();
    } catch (e) {
      throw new Error(e.message || _t('შეცდომა'));
    }
    meta.dirty = true;
    await commit({ data, meta });
    return result;
  }

  /* ---------------- სინქრონიზაციის ფენისთვის (sync.js) ----------------
     base — ბოლოს სინქრონიზებული ასლი (შერწყმის საყრდენი); dirty — ლოკალური ცვლილებები,
     რომლებიც base-ში არ არის.
     replace / markSynced / noteRemote / save მხოლოდ sync.atomic(...)-ის შიგნით გამოიძახება. */
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const metaSetter = (fn) => (v) => atomic(async () => { fn(v); await commit({ meta }); });

  const sync = {
    atomic,

    async getBase() {
      await ready;
      const b = await kvGet('base');
      return b ? domain.normalize(b) : null;
    },

    async getPrevBase() {
      await ready;
      const b = await kvGet('prevBase');
      return b ? domain.normalize(b) : null;
    },
    /** ბოლო ასლი, რომელიც სხვებისგან მივიღეთ, სანამ ზედიზედ რამდენჯერმე გამოვაქვეყნებდით (იხ. markSynced); სხვა დროს null. */
    async getOldBase() {
      await ready;
      const b = meta.lastWid ? await kvGet('oldBase') : null;
      return b ? domain.normalize(b) : null;
    },

    /** მონაცემების სრული ჩანაცვლება (pull/merge-ის შემდეგ); sig — Drive-ის ვერსია, რომელიც ახლა ავიღეთ. */
    async replace(next, { base, dirty, sig }) {
      data = domain.normalize(next);
      const parts = { data };
      if (base !== undefined) {
        parts.base = base ? clone(base) : null;
        meta.lastWid = null;
        if (base) meta.lastPullAt = new Date().toISOString();
      }
      if (dirty !== undefined) meta.dirty = dirty;
      if (sig !== undefined) meta.remoteSig = sig || null;
      parts.meta = meta;
      await commit(parts);
      await refreshUrls();
    },

    /**
     * წარმატებული push-ის შემდეგ. pushed — ის ასლი, რაც Drive-ზე ჩაიწერა; atStamp — ლოკალური ნიშანი
     * იმ მომენტში, როცა ასლი ავიღეთ. თუ ატვირთვისას ამ მოწყობილობაზე კიდევ რამე შეიცვალა, ის
     * გამოუქვეყნებლად რჩება (base = pushed, dirty = true) და შემდეგ გამოქვეყნებაზე წავა.
     */
    async markSynced(pushed, atStamp, sig) {
      const last = (await kvGet('base')) || null;
      const older = (await kvGet('prevBase')) || null;
      // Drive სხვის ჩაწერას დაგვიანებით აჩვენებს: ჩვენი წინა გამოქვეყნებაც შეიძლება უკვე გადაფარულია და ეს ჯერ არ ვიცით.
      // ამიტომ მოკლე შუალედში, წინა საერთო ასლთან (prevBase) ერთად, ის ასლიც რჩება, რომელიც ბოლოს სხვებისგან მივიღეთ (oldBase).
      // რომელთან შევადაროთ, გადაფარვისას ირკვევა: იმასთან, რომელიც მეორე მხარემ ნამდვილად ნახა (sync.js)
      const unsure = !!(last && older && meta.lastWid && last.wid === meta.lastWid && Date.now() - Date.parse(meta.lastPushAt) < SETTLE_MS);
      const oldBase = unsure ? (await kvGet('oldBase')) || older : null;
      const prevBase = last;
      const changedMeanwhile = stamp !== atStamp;
      if (changedMeanwhile) {
        data.rev = pushed.rev;
        data.wid = pushed.wid;
        data.wids = [...(pushed.wids || [])];
      } else data = domain.normalize(clone(pushed));
      meta.lastWid = pushed.wid || null;
      meta.dirty = changedMeanwhile;
      meta.remoteSig = sig || null;
      meta.lastPushAt = new Date().toISOString();
      meta.lastPullAt = meta.lastPushAt;
      // წინა საერთო ასლი რჩება: თუ ჩვენს გამოქვეყნებას ვინმე გადაფარავს, ამით აღვადგენთ (sync.js)
      await commit({ data, meta, base: clone(pushed), prevBase, oldBase });
    },

    /**
     * კრების მონაცემების აღება სხვა (ან არცერთი) კრების მონაცემების ნაცვლად: შერწყმის გარეშე,
     * სინქრონიზაციის ისტორია თავიდან იწყება. folderId — ახალი კრება.
     */
    async takeAs(next, folderId, sig) {
      data = domain.normalize(next);
      meta.dirty = false;
      meta.dataOf = folderId || null;
      meta.ownerSeen = meta.ownerMoved = null;
      meta.heldSig = null;
      meta.lastWid = null;
      meta.remoteSig = sig || null;
      meta.lastPullAt = new Date().toISOString();
      await commit({ data, meta, base: clone(next), prevBase: null, oldBase: null });
      await refreshUrls();
    },

    /**
     * ახალი კრება შეიქმნა ამ მოწყობილობის მონაცემებით (pushed — ზუსტად ის, რაც ატვირთა):
     * ძველი კრების ისტორია აღარ მოქმედებს, მონაცემები ამ კრებისაა და გამოსაქვეყნებელია.
     */
    async adoptCreated(pushed, folderId) {
      data.rev = pushed.rev;
      data.wid = pushed.wid;
      data.wids = [...(pushed.wids || [])];
      // წინა კრების როლები, გადაცემა და ფაილების id-ები აქ აღარ მოქმედებს (domain.forNewCongregation)
      const settings = { ...data.settings, congregationName: pushed.settings.congregationName };
      for (const k of [...domain.ROLE_KEYS, 'focus']) {
        if (pushed.settings[k] === undefined) delete settings[k];
        else settings[k] = clone(pushed.settings[k]);
      }
      data.settings = settings;
      meta.dataOf = folderId;
      meta.ownerSeen = meta.ownerMoved = null;
      meta.heldSig = null;
      meta.lastWid = pushed.wid || null;
      meta.remoteSig = null;
      meta.dirty = true;
      await commit({ data, meta, base: clone(pushed), prevBase: null, oldBase: null });
    },

    /** დაშიფრული კრება ამ მოწყობილობის მონაცემით გრძელდება (secure.js): ბოლო ასლი თითქოს აქედან იყო, ეს კი გამოსაქვეყნებელია. */
    async continueFrom(folderId, { rev, wid, sig }) {
      data.rev = rev;
      data.wid = wid;
      data.wids = [wid, ...(data.wids || []).filter((w) => w !== wid)].slice(0, domain.WID_MAX || 100);
      if (meta.dataOf !== folderId) meta.ownerSeen = meta.ownerMoved = null;
      meta.dataOf = folderId;
      meta.heldSig = null;
      meta.lastWid = null;
      meta.remoteSig = sig;
      meta.dirty = true;
      await commit({ data, meta, base: clone(data), prevBase: null, oldBase: null });
    },

    isEmpty,
    counts() {
      return { territories: data.territories.length, members: data.members.length };
    },

    /** Drive-ის ვერსია ვნახეთ და ჩვენი ასლი მას შეესაბამება. */
    async noteRemote(sig) {
      if ((meta.remoteSig || null) === (sig || null)) return;
      meta.remoteSig = sig || null;
      await commit({ meta });
    },

    /** ამ ვერსიიდან როლების პარამეტრები არ მიგვიღია (ავტორის შემოწმება ვერ მოხერხდა): ჩვენი ასლი მისგან განსხვავდება. */
    async noteHeld(sig) {
      if ((meta.heldSig || null) === (sig || null)) return;
      meta.heldSig = sig || null;
      await commit({ meta });
    },

    /** ვინ არის ახლა კრების მფლობელი (Drive-ით). ახალი მფლობელი იწერება მაშინ, როცა ძველი უკვე „ყოფილებშია“:
        მანამდე ძველის ვერსიებიც მფლობელისად ითვლება (sync.js → verifyRemote). */
    async noteOwner(email) {
      const c = domain.canonEmail;
      if (!email || (meta.ownerSeen === email && !meta.ownerMoved)) return;
      const former = (data.settings.formerOwners || []).map((o) => c(o.email));
      if (meta.ownerSeen && c(meta.ownerSeen) !== c(email) && !former.includes(c(meta.ownerSeen))) {
        // „ყოფილებში“ შეიძლება არასოდეს ჩაიწეროს (გადაცემა პირდაპირ Drive-ში): ამის შემდეგ ძველს აღარ ვენდობით
        if (meta.ownerMoved === email) return;
        meta.ownerMoved = email;
      } else {
        meta.ownerSeen = email;
        meta.ownerMoved = null;
      }
      await commit({ meta });
    },

    /** ასლი ატვირთვისთვის: მონაცემები, ნიშანი და dirty — ერთ მომენტში. */
    snapshot() {
      return { data: clone(data), stamp, dirty: meta.dirty };
    },

    /** გამოუქვეყნებელი ცვლილებების რაოდენობა (ჩანაწერები, რომლებიც base-ისგან განსხვავდება). */
    async pendingCount() {
      await ready;
      const base = await kvGet('base');
      if (!base) return null;
      const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
      let n = 0;
      for (const col of domain.COLLECTIONS) {
        const B = new Map((base[col] || []).map((x) => [x.id, x]));
        const L = new Map((data[col] || []).map((x) => [x.id, x]));
        for (const id of new Set([...B.keys(), ...L.keys()])) if (!same(B.get(id), L.get(id))) n++;
      }
      if (!same(base.settings, data.settings)) n++;
      return n;
    },

    setDirty: metaSetter((v) => { meta.dirty = !!v; }),
    setRole: metaSetter((role) => { meta.role = ['owner', 'editor', 'viewer'].includes(role) ? role : 'editor'; }),
    // კრების მოხსნისას როლი რჩება — მოხსნა უფლებებს არ ზრდის (capabilities)
    // სხვა კრება → Drive-ის ძველი ვერსია აღარ გამოგვადგება
    setDrive: metaSetter((drive) => {
      if (!drive || !meta.drive || drive.id !== meta.drive.id) meta.remoteSig = null;
      meta.drive = drive || null;
      meta.lost = null; // საქაღალდე ახლა გაიხსნა (ან მოიხსნა)
      meta.seenAt = drive ? new Date().toISOString() : null;
    }),
    setLost: metaSetter((email) => { meta.lost = email ? { email, at: new Date().toISOString() } : null; }),
    setSeen: metaSetter((at) => { meta.seenAt = at || new Date().toISOString(); }),
    setUser: metaSetter((email) => { meta.user = email || null; }),
    // სტენდის რეჟიმი: ამ მოწყობილობაზე მხოლოდ სტენდის ცხრილია (stand.json), კრების მონაცემები — არა
    setStand: metaSetter((s) => { meta.stand = s && s.fileId ? { fileId: String(s.fileId), name: String(s.name || '') } : null; }),
    // ანგარიშების რეჟიმი: ამ მოწყობილობაზე მხოლოდ მსახურების ანგარიშებია (reports*.json)
    setReports: metaSetter((s) => { meta.reports = s && s.fileId ? { fileId: String(s.fileId), name: String(s.name || ''), ...(Array.isArray(s.only) ? { only: s.only.map(String) } : {}) } : null; }),

    /** ადგილზე შეცვლილი data-ს შენახვა (მაგ. სურათების ინდექსი ატვირთვის შემდეგ). */
    async save() {
      await save();
    },

    images: {
      keys: () => imgKeys(),
      get: (id) => imgGet(id),
      put: (id, blob) => imgPut(id, blob).then(() => refreshUrls()),
    },
  };

  /* ---------------- სურათები ---------------- */
  async function refreshUrls() {
    const wanted = new Set(data.territories.map((t) => t.image).filter(Boolean));
    for (const id of wanted) {
      if (urls.has(id)) continue;
      const blob = await imgGet(id);
      if (blob) urls.set(id, URL.createObjectURL(rasterBlob(blob))); // ადრე შენახულიც მოწმდება
    }
    for (const [id, url] of urls) {
      if (!wanted.has(id)) {
        URL.revokeObjectURL(url);
        urls.delete(id);
      }
    }
  }

  const imageUrl = (id) => urls.get(id) || null;

  /** დიდი სურათი პატარავდება (JPEG, გრძელი მხარე ≤ 1600px); თუ ვერ მოხერხდა — ორიგინალი რჩება. */
  async function shrinkImage(file) {
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bmp.width, bmp.height));
      if (scale === 1 && file.size < 600 * 1024) return file;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', IMAGE_QUALITY));
      return blob || file;
    } catch (e) {
      return file;
    }
  }

  async function storeImage(file) {
    const id = `${crypto.randomUUID ? crypto.randomUUID() : domain.makeCtx().uuid()}.jpg`;
    await imgPut(id, await shrinkImage(file));
    return id;
  }

  async function removeImage(id) {
    if (!id) return;
    await imgDel(id).catch(() => {});
    const url = urls.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      urls.delete(id);
    }
  }

  /** უბნების მიერ აღარ გამოყენებული სურათების წაშლა (იმპორტის შემდეგ). */
  async function collectGarbage() {
    const used = new Set(data.territories.map((t) => t.image).filter(Boolean));
    for (const id of await imgKeys()) if (!used.has(id)) await removeImage(id);
  }

  const fileOf = (fd, name) => {
    const f = fd.get(name);
    return f instanceof File && f.size > 0 ? f : null;
  };

  function fieldsOf(fd) {
    const out = {};
    for (const [k, v] of fd.entries()) if (!(v instanceof File)) out[k] = v;
    return out;
  }

  /* ---------------- KML ---------------- */
  function freeKmlName(original, taken) {
    let name = kml.safeName(original) || 'territory.kml';
    if (!/\.kml$/i.test(name)) name += '.kml';
    const stem = name.replace(/\.kml$/i, '');
    let candidate = name;
    for (let i = 2; taken.has(candidate); i++) candidate = `${stem}-${i}.kml`;
    return candidate;
  }

  async function kmlList() {
    const all = await kmlAll();
    return all
      .sort((a, b) => a.file.localeCompare(b.file))
      .map((r) => ({ file: r.file, size: r.size, modifiedAt: r.modifiedAt, names: r.names || [] }));
  }

  async function putKml(name, text) {
    const names = kml.polygonFeatures(text).map((f) => f.properties.name || '—');
    await kmlPut({ file: name, text, size: text.length, modifiedAt: new Date().toISOString(), names });
    return names.length;
  }

  async function uploadKml(fd) {
    const file = fileOf(fd, 'kml');
    if (!file) throw new Error(_t('ფაილი არ აირჩა'));
    if (!/\.kml$/i.test(file.name)) throw new Error(_t('მხოლოდ KML ფაილის ატვირთვაა შესაძლებელი'));
    const text = await file.text();
    if (!kml.polygonFeatures(text).length) throw new Error(_t('ფაილში საზღვარი (Polygon) ვერ მოიძებნა'));
    const taken = new Set((await kmlAll()).map((r) => r.file));
    const name = freeKmlName(file.name, taken);
    const shapes = await putKml(name, text);
    return { file: name, shapes };
  }

  async function importKml(body) {
    const rec = await kmlGet(kml.safeName(body && body.file));
    if (!rec) throw new Error(_t('ფაილი ვერ მოიძებნა'));
    const indexes = Array.isArray(body.indexes) ? body.indexes.map(Number).filter(Number.isInteger) : null;
    const features = kml.polygonFeatures(rec.text);
    const added = await mutate(() => domain.congregation.importFeatures(data, features, rec.file, indexes, ctx()));
    return { added };
  }

  async function downloadKml(file) {
    const rec = await kmlGet(file);
    if (!rec) throw new Error(_t('ფაილი ვერ მოიძებნა'));
    downloadBlob(new Blob([rec.text], { type: 'application/vnd.google-earth.kml+xml' }), rec.file);
  }

  /* ---------------- ექსპორტი / იმპორტი ---------------- */
  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  async function exportFile() {
    await atomic(() => {});
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `ubnebi-backup-${dates.localDate()}.json`);
  }

  async function importJson(raw) {
    let next;
    try {
      next = keepRoles(domain.importData(raw, ctx(), data));
    } catch (e) {
      throw new Error(e.message);
    }
    data = next;
    await save();
    await markDirty();
    await collectGarbage();
    await refreshUrls();
    return { ok: true };
  }

  /**
   * მიგრაცია ძველი (სერვერული) ვერსიიდან: მომხმარებელი ირჩევს მთელ `data` საქაღალდეს
   * (db.json + uploads/ + congregation/). აბრუნებს სტატისტიკას.
   */
  function importFolder(fileList) {
    return atomic(() => {
      if (viewing() || !can(importCap())) throw new Error(_t('ასლის აღდგენა კრების მფლობელს შეუძლია'));
      return importFolderNow(fileList);
    });
  }

  async function importFolderNow(fileList) {
    const files = Array.from(fileList || []);
    const dbFile = files
      .filter((f) => f.name === 'db.json')
      .sort((a, b) => (a.webkitRelativePath || '').length - (b.webkitRelativePath || '').length)[0];
    if (!dbFile) throw new Error(_t('საქაღალდეში db.json ვერ მოიძებნა'));
    let raw;
    try {
      raw = JSON.parse(await dbFile.text());
    } catch (e) {
      throw new Error(_t('db.json ვერ წაიკითხა — არასწორი JSON'));
    }
    let next;
    try {
      next = keepRoles(domain.importData(raw, ctx(), data));
    } catch (e) {
      throw new Error(e.message);
    }
    const byName = new Map(files.map((f) => [f.name, f]));
    let images = 0;
    let missing = 0;
    for (const t of next.territories) {
      if (!t.image) continue;
      const f = byName.get(t.image);
      if (f) {
        await imgPut(t.image, await shrinkImage(f));
        images++;
      } else missing++;
    }
    let kmls = 0;
    for (const f of files) {
      if (!/\.kml$/i.test(f.name)) continue;
      await putKml(kml.safeName(f.name), await f.text());
      kmls++;
    }
    data = next;
    await save();
    await markDirty();
    await collectGarbage();
    await refreshUrls();
    return {
      territories: data.territories.length,
      members: data.members.length,
      assignments: data.assignments.length,
      images,
      missing,
      kmls,
    };
  }

  /* ---------------- უბნები (FormData) ---------------- */
  async function createTerritory(fd) {
    const file = fileOf(fd, 'image');
    const image = file ? await storeImage(file) : null;
    try {
      return await mutate(() => domain.territories.create(data, { ...fieldsOf(fd), image }, ctx()));
    } catch (e) {
      await removeImage(image);
      throw e;
    } finally {
      await refreshUrls();
    }
  }

  async function updateTerritory(id, fd) {
    const file = fileOf(fd, 'image');
    const image = file ? await storeImage(file) : undefined;
    let before = null;
    try {
      before = domain.territories.get(data, id).image;
      const t = await mutate(() => domain.territories.update(data, id, { ...fieldsOf(fd), image }, ctx()));
      // სურათი შეიძლება რამდენიმე უბანს ჰქონდეს (მაგ. ერთი სკანი ორ უბანზე) — ვშლით მხოლოდ თუ სხვა აღარავის აქვს
      if (before && before !== t.image && !data.territories.some((x) => x.image === before)) await removeImage(before);
      return t;
    } catch (e) {
      await removeImage(image);
      throw e;
    } finally {
      await refreshUrls();
    }
  }

  async function deleteTerritory(id) {
    const t = await mutate(() => domain.territories.remove(data, id, ctx()));
    if (t.image && !data.territories.some((x) => x.image === t.image)) await removeImage(t.image);
    return { ok: true };
  }

  /* ---------------- მარშრუტები ---------------- */
  const ok = () => ({ ok: true });
  const routes = [
    ['GET', /^\/api\/data$/, () => domain.snapshot(data, { imageUrl })],
    ['GET', /^\/api\/log$/, () => ({ entries: [...data.log].reverse() })],
    ['GET', /^\/api\/reminders$/, () => domain.reminders(data, { imageUrl })],
    ['GET', /^\/api\/congregation$/, () => domain.congregationGeoJson(data)],
    ['GET', /^\/api\/congregation\/files$/, async () => ({ files: await kmlList() })],
    ['POST', /^\/api\/congregation\/upload$/, (m, b) => uploadKml(b)],
    ['POST', /^\/api\/congregation\/import$/, (m, b) => importKml(b)],
    ['POST', /^\/api\/congregation$/, (m, b) => mutate(() => domain.congregation.create(data, b, ctx()))],
    ['PUT', /^\/api\/congregation\/([^/]+)$/, (m, b) => mutate(() => domain.congregation.update(data, m[1], b, ctx()))],
    ['DELETE', /^\/api\/congregation\/([^/]+)$/, (m) => mutate(() => domain.congregation.remove(data, m[1], ctx())).then(ok)],

    ['POST', /^\/api\/notes$/, (m, b) => mutate(() => domain.notes.create(data, b, ctx()))],
    ['PUT', /^\/api\/notes\/([^/]+)$/, (m, b) => mutate(() => domain.notes.update(data, m[1], b, ctx()))],
    ['DELETE', /^\/api\/notes\/([^/]+)$/, (m) => mutate(() => domain.notes.remove(data, m[1], ctx())).then(ok)],

    ['POST', /^\/api\/members$/, (m, b) => mutate(() => domain.members.create(data, b, ctx()))],
    ['PUT', /^\/api\/members\/([^/]+)$/, (m, b) => mutate(() => domain.members.update(data, m[1], b, ctx()))],
    ['DELETE', /^\/api\/members\/([^/]+)$/, (m) => mutate(() => domain.members.remove(data, m[1], ctx())).then(ok)],

    ['POST', /^\/api\/territories$/, (m, b) => createTerritory(b)],
    ['PUT', /^\/api\/territories\/([^/]+)\/card-lost$/, (m, b) => mutate(() => domain.territories.setCardLost(data, m[1], !!(b && b.lost), ctx()))],
    ['PUT', /^\/api\/territories\/([^/]+)\/card-print$/, (m, b) => mutate(() => domain.territories.setCardPrint(data, m[1], !!(b && b.print), ctx()))],
    ['PUT', /^\/api\/territories\/([^/]+)\/issue$/, (m, b) => mutate(() => domain.territories.setIssue(data, m[1], b && b.text, ctx(), !!(b && b.print)))],
    ['PUT', /^\/api\/territories\/([^/]+)\/geometry$/, (m, b) => mutate(() => domain.territories.setGeometry(data, m[1], b ? b.geometry : null, ctx()))],
    ['PUT', /^\/api\/territories\/([^/]+)$/, (m, b) => updateTerritory(m[1], b)],
    ['DELETE', /^\/api\/territories\/([^/]+)$/, (m) => deleteTerritory(m[1])],

    ['POST', /^\/api\/assignments$/, (m, b) => mutate(() => domain.assignments.create(data, b, ctx()))],
    ['POST', /^\/api\/assignments\/import$/, (m, b) => mutate(() => domain.assignments.importHistory(data, b, ctx()))],
    ['POST', /^\/api\/assignments\/([^/]+)\/return$/, (m, b) => mutate(() => domain.assignments.returnTerritory(data, m[1], b, ctx()))],
    ['POST', /^\/api\/assignments\/([^/]+)\/reminded$/, (m) => mutate(() => domain.assignments.markReminded(data, m[1], ctx()))],
    ['PUT', /^\/api\/assignments\/([^/]+)$/, (m, b) => mutate(() => domain.assignments.update(data, m[1], b, ctx()))],
    ['DELETE', /^\/api\/assignments\/([^/]+)$/, (m) => mutate(() => domain.assignments.remove(data, m[1], ctx())).then(ok)],

    ['GET', /^\/api\/cards\/([^/]+)$/, (m) => domain.cards.get(data, m[1])],
    ['PUT', /^\/api\/cards\/([^/]+)$/, (m, b) => mutate(() => domain.cards.put(data, m[1], b, ctx()))],
    ['DELETE', /^\/api\/cards\/([^/]+)$/, (m) => mutate(() => domain.cards.remove(data, m[1], ctx())).then(ok)],

    ['PUT', /^\/api\/settings$/, (m, b) => mutate(() => domain.settings.update(data, b, ctx()))],
    ['POST', /^\/api\/import$/, (m, b) => importJson(b)],
  ];

  /* ---------------- უფლებები (როლები) ---------------- */
  /** რომელი უფლება სჭირდება ცვლილებას; 'owner' — მხოლოდ მფლობელს. */
  function capFor(method, path, body) {
    if (/^\/api\/assignments$/.test(path) || /^\/api\/assignments\/[^/]+\/(return|reminded)$/.test(path)) return 'assign';
    if (/^\/api\/assignments\//.test(path)) return 'history';
    // მაუწყებლის ჯგუფში გადაყვანა — ვინც ჯგუფებს მართავს
    if (method === 'PUT' && /^\/api\/members\/[^/]+$/.test(path) && body && Object.keys(body).length && Object.keys(body).every((k) => k === 'groupId')) return can('members') ? 'members' : 'groups';
    if (/^\/api\/members/.test(path)) return 'members';
    // „ბარათი დაკარგულია“, „დასაბეჭდია“ და „ხარვეზი აქვს“ — უბნების რედაქტორს და მასაც, ვინც უბნებს გასცემს
    if (/^\/api\/territories\/[^/]+\/(card-lost|card-print|issue)$/.test(path)) return can('assign') ? 'assign' : 'territories';
    if (/^\/api\/territories/.test(path)) return 'territories';
    if (/^\/api\/cards/.test(path)) return 'cards';
    if (/^\/api\/(notes|congregation)/.test(path)) return 'map';
    if (/^\/api\/settings$/.test(path)) {
      const keys = Object.keys(body || {});
      if (keys.some((k) => window.Ubnebi.domain.ROLE_KEYS.includes(k))) return 'owner';
      // ჯგუფები, განრიგები და ქაღალდის ნიშნული — თავისი უფლებით; დანარჩენი — „პარამეტრებით“
      const need = [...new Set(keys.map((k) => window.Ubnebi.domain.SETTINGS_KEY_CAP[k] || 'settings'))];
      if (need.length && !need.includes('settings')) return need.find((c) => !can(c)) || need[0];
      return 'settings';
    }
    if (/^\/api\/import$/.test(path)) return importCap();
    return 'settings';
  }

  /** სრული იმპორტი ყველაფერს ცვლის: კრებასთან დაკავშირებულ მოწყობილობაზე — მხოლოდ მფლობელს. */
  const connected = () => !!(meta.drive || meta.dataOf);
  const importCap = () => (connected() ? 'owner' : 'settings');
  /** იმპორტი როლებს არ ცვლის: ძველი ასლის აღდგენა მფლობელის ახლანდელ განაწილებას არ აბრუნებს. */
  function keepRoles(next) {
    if (!connected()) return next;
    for (const k of [...window.Ubnebi.domain.ROLE_KEYS, 'devices']) next.settings = { ...next.settings, [k]: data.settings[k] };
    if (!data.settings.devices) delete next.settings.devices;
    return next;
  }

  /** მხოლოდ ნახვა: Drive-ის მკითხველი, ან დაშიფრულ კრებაში მფლობელის ჩანაწერით (roles.js, VIEW_ROLE). */
  const viewing = () => meta.role === 'viewer' || (meta.role !== 'owner' && !meta.stand && !meta.reports && !!(meta.drive || meta.dataOf) && !!data && domain.viewOnly(data.settings, meta.user));
  /** ამ მომხმარებლის უფლებები: მფლობელს და Drive-ის გარეშე — ყველა; მნახველს — არცერთი. */
  function capabilities() {
    // სტენდის ან ანგარიშების პასუხისმგებელი: მხოლოდ თავისი გვერდები (ერთ ადამიანს ორივე შეიძლება ჰქონდეს)
    if (meta.stand || meta.reports) return [meta.stand && 'stand', meta.reports && 'reports'].filter(Boolean);
    if (viewing()) return [];
    // ყველა უფლება: მფლობელს, ან მოწყობილობას, რომელიც კრებასთან არასოდეს ყოფილა (ლოკალური/დემო).
    // კრების მოხსნის შემდეგ ბოლო როლი მოქმედებს (dataOf რჩება), თორემ მოხსნა შეზღუდვის გვერდის ავლა იქნებოდა.
    if (meta.role === 'owner' || (!meta.drive && !meta.dataOf)) return [...domain.ALL_CAPS, 'owner'];
    return domain.capsOf(data.settings, meta.user);
  }
  const can = (cap) => capabilities().includes(cap);

  function request(method, url, body) {
    return atomic(() => route(method, url, body));
  }

  async function route(method, url, body) {
    if (method !== 'GET' && viewing()) {
      throw new Error(_t('მხოლოდ ნახვის უფლება გაქვთ — ცვლილება მფლობელმა ან რედაქტორმა უნდა შეიტანოს'));
    }
    if (method !== 'GET') {
      const cap = capFor(method, url.split('?')[0], body instanceof FormData ? null : body);
      if (!can(cap)) {
        throw new Error(cap === 'owner' ? _t('როლებს მხოლოდ კრების მფლობელი ცვლის') : _t('თქვენს როლს ეს არ შეუძლია (საჭიროა: {cap})', { cap: domain.CAPS[cap] || cap }));
      }
    }
    const path = url.split('?')[0];
    for (const [m, re, fn] of routes) {
      if (m !== method) continue;
      const match = re.exec(path);
      if (match) return fn(match, body);
    }
    throw new Error(_t('გვერდი ვერ მოიძებნა'));
  }

  /** ამ მოწყობილობიდან ყველა ლოკალური მონაცემის (ბაზა, სურათები, KML, კრების მიბმა) სრულად წაშლა. */
  function wipe() {
    return atomic(async () => {
      const d = await openDb();
      stamp = newStamp();
      await new Promise((resolve, reject) => {
        const t = d.transaction(['kv', 'images', 'kml'], 'readwrite');
        t.objectStore('kv').clear();
        t.objectStore('images').clear();
        t.objectStore('kml').clear();
        t.objectStore('kv').put(stamp, 'stamp');
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error(_t('IndexedDB ტრანზაქცია გაუქმდა')));
      });
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
      data = domain.empty();
      meta = { ...META0 };
      try {
        // ყველაფერი, რაც პროგრამამ ამ მოწყობილობაზე შეინახა: Google-ის სესია, Gemini-ს გასაღები, სახელები,
        // ტექნიკური ჟურნალი, ბმულების გასაღებები. რჩება მხოლოდ მოწყობილობის პარამეტრები.
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
        for (const k of keys) if (k && k.startsWith('ubnebi.') && !WIPE_KEEP.includes(k)) localStorage.removeItem(k);
      } catch (e) {
        /* ignore */
      }
      if (channel) channel.postMessage(stamp);
    });
  }

  window.LocalStore = {
    ready,
    lock,
    request,
    exportFile,
    /** მონაცემების ასლი (დროებითი ბმულისთვის — share-core.js ფილტრავს). */
    copyData: () => atomic(() => JSON.parse(JSON.stringify(data))),
    importFolder,
    /** სარეზერვო ფაილისთვის (devices.js): { data, files: [{ id, type, bytes }], missing } — უბნების სურათებით. */
    backupSource: () =>
      atomic(async () => {
        const files = [];
        let missing = 0;
        for (const id of new Set(data.territories.map((t) => t.image).filter(Boolean))) {
          const b = await imgGet(id);
          if (b) files.push({ id, type: b.type || 'image/jpeg', bytes: new Uint8Array(await b.arrayBuffer()) });
          else missing++;
        }
        return { data: clone(data), files, missing };
      }),
    /** სარეზერვო ფაილის აღდგენა: როგორც JSON-ის იმპორტი, ოღონდ სურათებითაც.
     *  folderId — ამავე კრების ფაილი ცარიელ მოწყობილობაზე: ის ბოლო საერთო ასლად ითვლება და უფრო ახალი მას ჩვეულებრივ ერწყმის. */
    restoreBackup: (raw, files, folderId) =>
      atomic(async () => {
        if (viewing() || !can(importCap())) throw new Error(_t('ასლის აღდგენა კრების მფლობელს შეუძლია'));
        const imported = domain.importData(raw, ctx(), data);
        // ცარიელ მოწყობილობაზე შესანარჩუნებელი როლები არ არის: ფაილისა მოქმედებს
        const as = folderId && meta.dataOf !== folderId && isEmpty() ? folderId : null;
        const next = as ? domain.normalize(clone(raw)) : !meta.dataOf && isEmpty() ? imported : keepRoles(imported);
        const used = new Set(next.territories.map((t) => t.image).filter(Boolean));
        for (const f of files) if (used.has(f.id)) await imgPut(f.id, new Blob([f.bytes], { type: f.type }));
        if (as) await window.LocalStore.sync.takeAs(next, as, null);
        else {
          data = next;
          await save();
          await markDirty();
        }
        await collectGarbage();
        await refreshUrls();
      }),
    /** დადასტურებული მოწყობილობების სიის ჩაწერა — როლზე არ არის დამოკიდებული: ვინც შემოვიდა, მოთხოვნას თვითონ დებს. */
    putDevices: (reg) =>
      atomic(() => {
        if (meta.role === 'viewer') throw new Error(_t('მხოლოდ ნახვის უფლება გაქვთ — ცვლილება მფლობელმა ან რედაქტორმა უნდა შეიტანოს'));
        return mutate(() => domain.devices.put(data, reg, ctx()));
      }),
    wipe,
    capabilities,
    can,
    get viewing() {
      return viewing();
    },
    /** სტენდის ცხრილისთვის (stand-store.js): იგივე ბაზის kv, ფაილის id პარამეტრებიდან, წევრების სარკის წყარო. */
    kv: { get: (k) => ready.then(() => kvGet(k)), put: (k, v, lockName) => ready.then(() => putLocked(lockName, { [k]: v })) },
    standHint: () => (data && data.settings.standFileId) || null,
    /** ანგარიშებისთვის (reports-store.js): სარჩევის id და მაუწყებლების სარკის წყარო. */
    reportsHint: () => (data && data.settings.reportsFileId) || null,
    /** კრების წევრი, რომელსაც როლით ანგარიშები არ აქვს, მაგრამ ჯგუფის ზედამხედველია (settings.focus): [ჯგუფის id]; სხვაგვარად null.
     *  ფაილებზე უფლებას Drive იძლევა — აქ მხოლოდ ირკვევა, რომელი ჯგუფები უნდა გაიხსნას. */
    reportsScope() {
      if (!data || meta.reports || viewing() || !(meta.drive || meta.dataOf) || !data.settings.reportsFileId || can('reports')) return null;
      const ids = domain.focusGroups(domain.focusOf(data.settings, meta.user));
      return ids.length ? ids : null;
    },
    // ქაღალდის ისტორიიდან შემოტანილი სახელი (ვინც ოდესღაც უბანი წაიღო) ანგარიშებში მაუწყებლად არ ითვლება, სანამ ჯგუფს არ მიეკუთვნება
    reportsSource: () => ({
      members: (data ? data.members : []).filter((m) => m.groupId || !domain.paperOnly(m)).map((m) => ({ id: m.id, name: m.name, active: m.active, pioneer: m.pioneer, gender: m.gender, groupId: m.groupId })),
      groups: data ? window.Ubnebi.stand.namedGroups(data.settings.groups, data.members) : [],
      name: data ? data.settings.congregationName : '',
    }),
    /** საერთო ცხრილები (src/board.js) იმათთვის, ვისაც კრება არ აქვს. null — გაუგზავნელი ცვლილებაა (ვერსია ჯერ არ არსებობს) ან მნახველია. */
    boardSource: () => (!data || DEMO || meta.dirty || !meta.drive || meta.stand || meta.reports || viewing() ? null : window.Ubnebi.board.from(data, window.Ubnebi.stand.groupBoard)),
    standSource: () => ({
      members: (data ? data.members : []).map((m) => ({ id: m.id, name: m.name, phone: m.phone, active: m.active, gender: m.gender, pioneer: m.pioneer, groupId: m.groupId })),
      groups: data ? window.Ubnebi.stand.namedGroups(data.settings.groups, data.members) : [],
      name: data ? data.settings.congregationName : '',
    }),
    capFor, // რომელი უფლება სჭირდება მოთხოვნას (ტესტებისთვისაც)
    downloadKml,
    sync,
    demo: DEMO,
    /** დემოში შესვლა: ცარიელი დემო-ბაზა, გამოგონილი მონაცემები (ჩატვირთვისას). */
    async enterDemo() {
      const rnd = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);
      sessionStorage.setItem(DEMO_KEY, `${DEMO_PREFIX}-${rnd}`);
      location.reload();
    },
    /** დემოდან გასვლა: დემო-ბაზა იშლება, ნამდვილი მონაცემები უცვლელია. */
    async exitDemo() {
      sessionStorage.removeItem(DEMO_KEY);
      if (idb) idb.close();
      if (DEMO_DB) await deleteDb(DEMO_DB);
      location.reload();
    },
    /** სხვა გვერდმა (ჩანართმა) მონაცემები შეცვალა და ეს ასლი თავიდან ჩაიტვირთა. */
    onExternalChange(fn) {
      changeListeners.add(fn);
      return () => changeListeners.delete(fn);
    },
    check,
    get stamp() {
      return stamp;
    },
    get meta() {
      return meta;
    },
    /** კრების ასლს days დღეზე მეტია Google-თან არ შეუმოწმებია წვდომა (მოხსნილი ადამიანის ასლი ასე იმალება). მფლობელს არ ეხება. */
    stale(days) {
      const last = meta.seenAt || [meta.lastPullAt, meta.lastPushAt].filter(Boolean).sort().pop();
      return !!(Number(days) > 0 && meta.drive && meta.role !== 'owner' && last && Date.now() - Date.parse(last) > Number(days) * 86400000);
    },
    /** მხოლოდ სინქრონიზაციის ფენისთვის — ნედლი მონაცემები. */
    get data() {
      return data;
    },
  };
})();
