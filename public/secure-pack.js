/* კრების მენეჯერი — დაშიფრული images.pack (window.SecurePack). გეგმა — docs/device-storage-plan.md.
 *
 * პაკეტი ჩვეულებრივია (src/imagepack.js), ოღონდ ყოველი სურათი დაშიფრულია ერთი შემთხვევითი გასაღებით და მათ გვერდით დევს "~keys":
 *   { stamp: { wid, by, at, ids, h, sig }, by, until, lock? } — lock-ში გასაღებია, მიმღები მოწყობილობებისთვის ჩაკეტილი.
 * ids — რომელი სურათები აქვს უკვე კრებას. ყველამ რომ მიიღო, სურათები და გასაღები იშლება, ids კი რჩება: ამიტომ თავიდან აღარ ადის.
 * თუ დაშიფრული ასლი Drive-ზე რჩება (Devices.keep), არც სურათები იშლება და გასაღები აღდგენის ფურცლითაც იხსნება.
 * ფაილის თვისებები, როგორც db.json-ზე: a_<მოწყობილობა> = wid („ყველა სურათი მაქვს“) ან '?wid' („მაკლია“). */
(function () {
  'use strict';
  if (window.UBNEBI_MODE === 'server') return;

  const S = window.Ubnebi.secure;
  const K = window.Ubnebi.keys;
  const KEYS = '~keys';
  const TTL = 24 * 60 * 60 * 1000;
  const ACKS = 25;
  const REPAIRS = 3;
  const ackKey = (id) => `a_${id.slice(0, 16)}`;
  const ctx = (id, wid) => `${id}:${wid}`;
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const folderId = () => (Drive.state.folder ? Drive.state.folder.id : null);

  let inner = null;
  let pack = null; // { sig, none | plain | bad | (keys, idx, secret) }
  let repairs = 0;

  const on = () => Devices.secureOn();
  const usable = () => on() && Devices.view.state === 'ok';
  const used = () => [...new Set(((LocalStore.data && LocalStore.data.territories) || []).map((t) => t.image).filter(Boolean))];

  /** პაკეტის სათავე და გასაღები თავიდან. */
  async function load() {
    const idx = await inner.imageIndex();
    const info = inner.packInfo();
    const sig = info && info.sig;
    if (!idx) return (pack = { sig: null, none: true });
    if (!idx[KEYS]) return (pack = { sig, plain: true, idx });
    let keys = null;
    try {
      keys = JSON.parse(await (await inner.readImage(KEYS)).text());
    } catch (e) {
      if (e && e.status) throw e; // ქსელი: დაზიანებულად არ ვთვლით
    }
    const ok = isObj(keys) && (!usable() || (await S.packOk(keys.stamp, folderId(), Devices.who())));
    if (!ok) return (pack = { sig, bad: true, idx });
    pack = { sig, keys, idx, secret: null };
    if (usable()) {
      const secret = await Devices.unlock(keys.lock, ctx(KEYS, keys.stamp.wid));
      if (secret && (await K.hash(secret)) === keys.stamp.h) pack.secret = secret;
    }
    return pack;
  }
  const known = (p) => new Set(p.keys ? p.keys.stamp.ids : []);

  /** გამოქვეყნებისთვის: რომელი სურათები აქვს კრებას უკვე. */
  async function imageIndex() {
    const p = await load();
    if (p.none) return null;
    if (!on()) return p.plain ? p.idx : {}; // დაშიფვრა გამოირთო: პაკეტი თავიდან, ღიად იწერება
    return Object.fromEntries([...known(p)].map((id) => [id, 1]));
  }
  /** ჩამოტვირთვისთვის: რომელი სურათები იკითხება ახლა. თუ აკლია და არ იკითხება — ითხოვს. */
  async function imagesNow(wanted) {
    const p = await load();
    if (p.none) return null;
    if (!on()) return p.plain ? p.idx : {};
    const here = p.secret ? Object.fromEntries(Object.entries(p.idx).filter(([id]) => id !== KEYS && known(p).has(id))) : {};
    if (p.keys && usable() && (wanted || []).some((id) => known(p).has(id) && !here[id])) await mark(`?${p.keys.stamp.wid}`);
    return here;
  }
  async function readImage(id) {
    if (!pack) await load();
    const blob = await inner.readImage(id);
    if (!pack.keys) return blob;
    const bytes = await K.openBytes(pack.secret, new Uint8Array(await blob.arrayBuffer()), ctx(id, pack.keys.stamp.wid));
    return new Blob([bytes], { type: blob.type });
  }

  const json = (x) => new Blob([JSON.stringify(x)], { type: 'image/jpeg' }); // პაკეტის ტიპი მხოლოდ სურათის შეიძლება იყოს
  /** entries — სურათები ამ მოწყობილობიდან. full — ყველა ადის, თუნდაც კრებას უკვე ჰქონდეს (ვიღაცამ მოითხოვა). */
  async function writeImages(entries, expectedSig, full) {
    const p = pack || (await load());
    if (!on()) {
      await inner.writeImages(entries, expectedSig);
      if (!p.plain && !p.none) await clearMarks(() => true);
      pack = null;
      return;
    }
    if (!usable()) throw new Error(_t('ამ მოწყობილობას დადასტურება სჭირდება'));
    const me = Devices.me();
    const to = Devices.recipients();
    const has = known(p);
    // სანამ წინა ასლი ყველამ არ მიიღო, მისი სურათებიც უნდა დარჩეს
    const paper = Devices.paper();
    const send = full || paper || (p.keys && p.keys.lock) ? entries : entries.filter((e) => !has.has(e.id));
    const need = new Set(used());
    const ids = [...new Set([...entries.map((e) => e.id), ...[...has].filter((id) => need.has(id))])].sort();
    const secret = K.newSecret();
    const wid = window.Ubnebi.domain.makeCtx().uuid();
    const stamp = await S.makePack({ dev: Devices.keys(), root: Devices.who().root, folder: folderId(), ids, secret, wid, at: new Date().toISOString() });
    const keys = { stamp, by: me.id, until: new Date(Date.now() + TTL).toISOString() };
    const items = [];
    if (paper || to.some((d) => d.id !== me.id)) {
      keys.lock = await K.lock(secret, paper ? [...to, paper] : to, ctx(KEYS, wid));
      for (const e of send) items.push({ id: e.id, blob: new Blob([await K.lockBytes(secret, new Uint8Array(await e.blob.arrayBuffer()), ctx(e.id, wid))], { type: e.blob.type }) });
    }
    await inner.writeImages([{ id: KEYS, blob: json(keys) }, ...items], expectedSig);
    pack = null;
    const alive = new Set(to.map((d) => ackKey(d.id)));
    await clearMarks((k) => !alive.has(k));
  }

  /* ---------- „მაქვს“, „მაკლია“, წაშლა ---------- */
  const marks = async () => {
    const m = await Drive.db.packMeta();
    return { m, p: (m && m.appProperties) || {} };
  };
  async function clearMarks(which) {
    const { m, p } = await marks();
    const gone = Object.keys(p).filter((k) => k.startsWith('a_') && which(k));
    if (gone.length) await Drive.files.props(m.id, Object.fromEntries(gone.map((k) => [k, null])));
  }
  async function mark(value, got) {
    const { m, p } = got || (await marks());
    const key = ackKey(Devices.me().id);
    if (!m || p[key] === value) return;
    // „მაქვს“ უკან არ ბრუნდება: თორემ მოთხოვნა და პასუხი ერთმანეთს უსასრულოდ გამოიწვევდა
    if (value.startsWith('?') && p[key] === value.slice(1)) return;
    if (p[key] === undefined && Object.keys(p).filter((k) => k.startsWith('a_')).length >= ACKS) return;
    await Drive.files.props(m.id, { [key]: value });
    p[key] = value;
  }
  async function mine() {
    const out = [];
    for (const id of used()) {
      const blob = await LocalStore.sync.images.get(id);
      if (blob) out.push({ id, blob });
    }
    return out;
  }

  /** სინქრონიზაციის მერე. */
  async function after() {
    if (!usable() || LocalStore.meta.role === 'viewer') return;
    const got = await marks();
    if (!got.m) return;
    const sig = got.m.headRevisionId || got.m.md5Checksum || null;
    const p = pack && pack.sig === sig ? pack : await load();
    if (p.none) return;
    if (p.plain || p.bad) {
      // ღია ან დაზიანებული პაკეტი დაშიფრულ კრებაში: ვისაც სურათები აქვს, თავიდან დებს
      const list = await mine();
      if (repairs++ < REPAIRS && (list.length || p.plain)) await writeImages(list, p.sig, true);
      return;
    }
    const { stamp, lock } = p.keys;
    const have = new Set(await LocalStore.sync.images.keys());
    const has = known(p);
    const lacking = used().filter((id) => has.has(id) && !have.has(id));
    if (!lacking.length) await mark(stamp.wid, got);
    else if (!p.secret || lacking.some((id) => !p.idx[id])) await mark(`?${stamp.wid}`, got);

    const me = Devices.me();
    const others = Devices.recipients().filter((d) => d.id !== me.id);
    const ackOf = (d) => got.p[ackKey(d.id)];
    const asks = others.filter((d) => ackOf(d) === `?${stamp.wid}`);
    const extra = used().some((id) => !has.has(id) && have.has(id));
    const full = [...has].every((id) => p.idx[id]);
    if (extra || asks.some((d) => !(lock && lock.keys && lock.keys[d.id] && full))) {
      const list = await mine();
      if (list.length) await writeImages(list, p.sig, asks.length > 0);
      return;
    }
    if (Devices.keep()) {
      // პაკეტი სრული უნდა დარჩეს; თავიდან მხოლოდ ის დებს, ვისაც ყველა სურათი აქვს
      const whole = used().every((id) => !has.has(id) || p.idx[id]);
      if (!lacking.length && (!whole || Secure.keepStale(lock, Devices.recipients()))) {
        const list = await mine();
        if (list.length || lock) await writeImages(list, p.sig, true);
        return;
      }
      if (Drive.state.folder.role === 'owner') await Drive.files.dropOld(got.m.id);
      return;
    }
    const until = Date.parse(p.keys.until);
    const expired = !(until > Date.now()) || until > Date.now() + 2 * TTL;
    const done = others.every((d) => ackOf(d) === stamp.wid);
    if (lock && (done || (expired && !asks.length)) && (p.keys.by === me.id || Drive.state.folder.role === 'owner' || expired)) {
      await inner.writeImages([{ id: KEYS, blob: json({ stamp, by: p.keys.by, until: p.keys.until }) }], p.sig);
      pack = null;
    }
    if (Drive.state.folder.role === 'owner') await Drive.files.dropOld(got.m.id);
  }

  window.SecurePack = {
    wrap(r) {
      inner = r;
      pack = null;
      repairs = 0;
      return { imageIndex, imagesNow, readImage, writeImages, imagesAfter: after };
    },
  };
})();
