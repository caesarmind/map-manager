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
    state.images = { done: 0, total: missing.length, failed: 0, direction: direction || 'down' };
    notify();
    try {
      await parallel(missing, async (id) => {
        try {
          const blob = await remote.readImage(id);
          await LocalStore.sync.images.put(id, blob);
          state.images.done++;
        } catch (e) {
          state.images.failed++;
        }
        notify();
      });
      return state.images.failed;
    } finally {
      state.images = null;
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
    if (!needed.some((id) => !idx[id])) return;
    const info = remote.packInfo ? remote.packInfo() : null;
    const expectedSig = info && info.sig;
    const base = await LocalStore.sync.getBase();
    const knownInBase = new Set([...(base ? usedImages(base) : []), ...Object.keys((base && base.images) || {})]);
    const recentPack = !info || !info.modifiedTime || Date.now() - Date.parse(info.modifiedTime) < RECENT_PACK_MS;
    const foreignIds = recentPack ? Object.keys(idx).filter((id) => !knownInBase.has(id) && !needed.includes(id)) : [];
    const allIds = [...needed, ...foreignIds];
    const have = new Set(await LocalStore.sync.images.keys());
    await downloadMissing(allIds.filter((id) => !have.has(id) && idx[id]), 'down');
    const entries = [];
    const lost = [];
    for (const id of allIds) {
      const blob = await LocalStore.sync.images.get(id);
      if (blob) entries.push({ id, blob });
      else if (idx[id]) lost.push(id); // Drive-ზეა, ჩვენთან ვერ ჩამოვიდა — პაკეტიდან არ უნდა ამოვარდეს
    }
    if (lost.length) {
      throw new Error(_t('{n} სურათი Drive-იდან ვერ ჩამოვიდა. პაკეტი რომ არ დაზიანდეს, გამოქვეყნება შეჩერდა — ცვლილებები ამ მოწყობილობაზე შენახულია, სცადეთ ცოტა ხანში', { n: lost.length }));
    }
    state.images = { done: 0, total: entries.length, failed: 0, direction: 'up' };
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
      state.images = null;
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
      const idx = await remote.imageIndex();
      if (!idx) return;
      const missing = wanted.filter((id) => idx[id]);
      if (!missing.length) return;
      await downloadMissing(missing, 'down');
      notify('images');
    } catch (e) {
      state.error = e.message;
      notify();
    } finally {
      pullingImages = false;
    }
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

  async function takeRemote(r) {
    const incoming = incomingOf(r);
    await LocalStore.sync.replace(incoming, { base: incoming, dirty: false, sig: r.sig });
  }

  const widOf = (x) => (x && typeof x.wid === 'string' ? x.wid : null);

  /**
   * remote-ის ვერსიის მიღება ლოკალურ ასლში. „უახლესია“ მხოლოდ მაშინ, როცა rev-იც და ჩაწერის
   * ნიშანიც (wid) ემთხვევა — ერთი rev ნომრით აღარ ვენდობით:
   *  - Drive-ში ძველი ვერსიის აღდგენა (Manage versions) შიგთავსს ცვლის, rev-ს (appProperties) კი არა;
   *  - ორი თითქმის ერთდროული გამოქვეყნებისას ორივე ერთსა და იმავე rev-ს წერს — მეორე პირველს ფარავს.
   * მეორე შემთხვევაში დაფარული მხარე თავის ცვლილებას ბოლოს წინა საერთო ასლთან (prevBase) ადარებს
   * და ხელახლა ერწყმის, რომ არაფერი დაიკარგოს.
   */
  function integrate(r, opts) {
    // ბლოკში: სანამ ვერწყმით, ამ მოწყობილობის სხვა გვერდმა ლოკალური ასლი არ უნდა შეცვალოს
    return LocalStore.sync.atomic(() => integrateNow(r, opts || {}));
  }

  async function integrateNow(r, opts) {
    const meta = LocalStore.meta;
    // სხვა კრების (ან კრების გარეშე შეტანილი) მონაცემები ამ კრებას არ ერწყმის: ან ცარიელია და უბრალოდ
    // ვიღებთ, ან ჯერ მომხმარებელი წყვეტს (opts.replace — თანხმობის შემდეგ)
    const where = remote.id || null;
    if (where && meta.dataOf !== where) {
      if (!opts.replace && !LocalStore.sync.isEmpty()) return { status: 'foreign', counts: LocalStore.sync.counts() };
      await LocalStore.sync.takeAs(incomingOf(r), where, r.sig);
      return { status: 'updated', rev: r.rev };
    }
    // მნახველი ვერ აქვეყნებს — მისი გამოუქვეყნებელი ცვლილებები (მაგ. როლის შეცვლამდე) საერთოს არ უნდა ფარავდეს
    if (meta.role === 'viewer' && meta.dirty) {
      await takeRemote(r);
      return { status: 'updated', rev: r.rev, discarded: true };
    }
    const base = await LocalStore.sync.getBase();
    const remoteWid = widOf(r.data);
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
      r.rev >= base.rev &&
      remoteWid !== mine &&
      (hasWids ? !r.data.wids.includes(mine) : base.rev === r.rev);
    if (overwritten) {
      // ჩვენი გამოქვეყნება სხვამ გადაფარა (მაშინაც, თუ მას შემდეგ კიდევ გამოაქვეყნეს) — სამმხრივი შერწყმა prevBase-თან
      const prev = await LocalStore.sync.getPrevBase();
      const report = await mergeIn(prev, r);
      report.recovered = true;
      report.notable = (report.notable || 0) + 1;
      return { status: 'merged', rev: r.rev, report };
    }
    if (!LocalStore.meta.dirty) {
      await takeRemote(r);
      return { status: 'updated', rev: r.rev, restored };
    }
    const report = await mergeIn(base, r);
    return { status: 'merged', rev: r.rev, report, restored };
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
      return m.remoteSig === head.sig && !!(await LocalStore.sync.getBase());
    });
    return { head, unchanged };
  }

  /** opts.replace — ამ მოწყობილობის სხვა კრების მონაცემები ჩანაცვლდეს (მომხმარებლის თანხმობით). */
  function pull(opts) {
    if (!remote) return Promise.resolve({ status: 'no-remote' });
    return run(_t('განახლება…'), async () => {
      const { head, unchanged } = await peek();
      if (unchanged) {
        state.lastPullAt = new Date().toISOString();
        pullImages();
        return { status: 'current', rev: head.rev };
      }
      const r = await remote.fetch(head);
      state.lastPullAt = new Date().toISOString();
      if (!r) return { status: 'empty' };
      const res = await integrate(r, opts);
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
      let report = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        // remote არ შეცვლილა ბოლო ნახვის შემდეგ → db.json-ს აღარ ვტვირთავთ
        const { head, unchanged } = await peek();
        const r = unchanged ? null : await remote.fetch(head);
        const exists = unchanged || !!r;
        const remoteRev = unchanged ? head.rev : r ? r.rev : 0;
        let behind = false;
        if (r) {
          const res = await integrate(r);
          if (res.status === 'foreign') return res;
          behind = res.status !== 'current';
          if (res.status === 'updated') {
            // ჩვენი არაფერი გვაქვს გამოსაქვეყნებელი — უბრალოდ ავიღეთ ახალი
            state.lastPullAt = new Date().toISOString();
            pullImages();
            return { status: 'updated', rev: remoteRev, report };
          }
          if (res.report) report = report ? mergeReports(report, res.report) : res.report;
        }
        try {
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
    });
  }

  function mergeReports(a, b) {
    const out = {};
    for (const k of Object.keys(b)) {
      if (Array.isArray(b[k])) out[k] = [...(a[k] || []), ...b[k]];
      else if (typeof b[k] === 'boolean') out[k] = !!(a[k] || b[k]);
      else out[k] = (a[k] || 0) + b[k];
    }
    return out;
  }

  function configure(r) {
    remote = r || null;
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

  const params = new URLSearchParams(location.search);
  if (params.get('remote') === 'fake') localStorage.setItem('ubnebi.remote', 'fake');
  if (params.get('remote') === 'none') localStorage.removeItem('ubnebi.remote');
  if (params.get('user')) LocalStore.sync.setUser(params.get('user'));
  if (params.get('role')) LocalStore.sync.setRole(params.get('role'));
  if (localStorage.getItem('ubnebi.remote') === 'fake') remote = FakeRemote;

  window.Sync = {
    Conflict,
    state,
    configure,
    pull,
    push,
    pullImages,
    onChange: (fn) => listeners.add(fn),
  };
})();
