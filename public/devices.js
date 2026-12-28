/* კრების მენეჯერი — ეს მოწყობილობა „დაცულ შენახვაში“ (window.Devices): თავისი გასაღებები, დადასტურება, სარეზერვო ფაილი.
 * კრიპტოგრაფია — src/keys.js, გეგმა — docs/device-storage-plan.md.
 *
 * ეტაპი 1: მხოლოდ დადასტურება და სარეზერვო ფაილი. კრების მონაცემები ჯერ ჩვეულებრივად ინახება, ამიტომ ეს ყველაფერი
 * დამალულია, სანამ მოწყობილობაზე ცალკე არ ჩაირთვება: ?secure=1 მისამართში (?secure=2 — დაშიფვრის საცდელი ღილაკიც, ?secure=0 — გამორთვა).
 *
 * ვისაც კრება არ აქვს და მხოლოდ სტენდის ან ანგარიშების ფაილი გაუზიარეს (solo), სიას იმ ფაილის ღია თავიდან იღებს და მოთხოვნასაც
 * იქ წერს (public/secure-files.js); კრების მოწყობილობები მას იქიდან კრების სიაში გადმოიტანენ.
 *
 * IndexedDB, kv "device:<კრების საქაღალდე ან solo>":
 *   dev — ამ მოწყობილობის გასაღებები; root — მფლობელის გასაღები, რომელსაც ეს მოწყობილობა ენდობა (სიის ცვლილება მას ვერ ცვლის);
 *   known — ბოლოს ნანახი ნამდვილი სია; owner — მხოლოდ მფლობელთან: { pub, key, codeKey, box (საიდუმლო, კოდით დაშიფრული) };
 *   paper — მფლობელთან: აღდგენის ფურცლის გასაღები, ასლი რომ Drive-ზე რჩება, მას ხსნის; backupAt — ბოლო სარეზერვო ფაილი. */
(function () {
  'use strict';

  const K = window.Ubnebi.keys;
  const FLAG = 'ubnebi.secure';
  const BACKUP_DAYS = 30;
  const WRITE_TRIES = 3; // ძველი ვერსია სიას შეკვეცს და ჩვენ უკან ვაბრუნებთ — უსასრულოდ არა
  const locked = LocalStore.lock('ubnebi-device');
  const listeners = new Set();
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const now = () => new Date().toISOString();
  const canon = (e) => window.Ubnebi.domain.canonEmail(e || '');

  try {
    const q = new URLSearchParams(location.search).get('secure');
    if (q === '1' || q === '2') localStorage.setItem(FLAG, q);
    if (q === '0') localStorage.removeItem(FLAG);
  } catch (e) {
    /* საცავი დაკეტილია — გამორთული რჩება */
  }

  let rec = null;
  let of = null;
  let trusted = null; // { of, root, reg, trust } — ბოლო შემოწმებული სია
  let view = { state: 'off' };
  const numbers = new Map();
  const tries = new Map();

  const folder = () => (window.Drive && Drive.state.folder) || null;
  const solo = () => !!(LocalStore.meta.stand || LocalStore.meta.reports);
  const room = () => (solo() ? 'solo' : folder() ? folder().id : null);
  const flagged = () => {
    try {
      return /^[12]$/.test(localStorage.getItem(FLAG) || ''); // 2 — საცდელი დაშიფვრის ჩამრთველიც
    } catch (e) {
      return false;
    }
  };
  const possible = () => window.UBNEBI_MODE !== 'server' && !LocalStore.demo && !!room() && !!(window.crypto && crypto.subtle);
  const hasData = () => !solo() && !!folder() && LocalStore.meta.dataOf === folder().id;
  // დაშიფრულ კრებაში ყველას სჭირდება, ჩართვის გარეშეც: უმისოდ ვერაფერს წაიკითხავს
  const enabled = () => possible() && (secureOn() || (flagged() && hasData()));
  const ready = () => !!room() && of === room() && !!rec;
  /** კრება დაშიფრულია? მფლობელის ხელმოწერით; სანამ ეს მოწყობილობა მას არ იცნობს — როგორც ფაილში წერია. */
  const secureOn = () => ready() && (rec.known && rec.known.mode ? rec.known.mode.on : !!rec.secure);
  /** დაშიფრული ასლი Drive-ზე რჩება (და არა მხოლოდ გადაცემამდე). */
  const keeps = () => secureOn() && !!(rec.known && rec.known.mode && rec.known.mode.keep);
  /** ფურცლის გასაღები, რომლისთვისაც ყოველი ასლი უნდა ჩაიკეტოს: { id, box } ან null. */
  const paper = () => (keeps() ? { id: K.paperId(rec.known.mode.paper.box), box: rec.known.mode.paper.box } : null);
  /** დადასტურების რიცხვის სიგრძე. */
  const digits = () => (ready() && rec.known && rec.known.code ? rec.known.code.n : K.DIGITS[0]);
  const isOwner = () => !solo() && !!folder() && folder().role === 'owner';
  const isViewer = () => !solo() && (LocalStore.meta.role === 'viewer' || (!!folder() && folder().role === 'viewer'));
  const email = () => String((window.Drive && Drive.state.email) || LocalStore.meta.user || '').toLowerCase();

  async function load() {
    const id = room();
    if (of !== id || !rec) {
      rec = (await LocalStore.kv.get(`device:${id}`)) || {};
      of = id;
    }
  }
  const save = () => LocalStore.kv.put(`device:${of}`, rec, 'ubnebi-device');
  /** მფლობელის გასაღები კრების მონაცემებიდან, რომლებიც ამ მოწყობილობას უკვე აქვს: იქ მას მხოლოდ მფლობელი წერს (verifyStep). */
  const heldRoot = () => ((hasData() && LocalStore.data && K.clean(LocalStore.data.settings.devices)) || {}).root || null;
  let header = null; // { of, reg } — სია db.json-ის ღია თავიდან (დაშიფრულ კრებაში)
  /** სია ყველა წყაროდან. თუ მფლობელს უკვე ვიცნობთ, ყალბი ნიშნები გაერთიანებამდე იფილტრება. */
  async function registry() {
    const own = K.clean(hasData() && LocalStore.data && LocalStore.data.settings.devices);
    const top = header && header.of === of ? K.clean(header.reg) : null;
    if (!rec.root) return top || own;
    if (top && top.root !== rec.root) return top;
    const a = top && (await K.genuine(top, rec.root));
    const b = own && (await K.genuine(own, rec.root));
    return K.union(a, b) || own;
  }

  /** მოწყობილობის სახელი სიისთვის: „Android · Chrome“. ადამიანი მოწყობილობას ამით და თარიღით ცნობს. */
  function deviceName() {
    const ua = String((window.navigator && navigator.userAgent) || '');
    const os = /iPhone|iPad|iPod/.test(ua) ? 'iPhone / iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    const br = /Edg\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
    return [os, br].filter(Boolean).join(' · ') || '?';
  }

  /** სიის ჩაწერა კრების მონაცემებში (გამოქვეყნება ჩვეულებრივად მიდის). */
  async function write(reg) {
    // დაშიფრულ კრებაში დაუდასტურებელი მხოლოდ ფაილის ღია თავში წერს: მონაცემი მას არ აქვს
    const ok = !secureOn() || ((await K.trust(reg, reg.root)).get(rec.dev.id) || {}).ok;
    // მხოლოდ მნახველი კრების მონაცემებს ვერ აქვეყნებს, ამიტომ თავისი მეორე მოწყობილობის დადასტურებასაც ფაილის თავში წერს
    if (ok && hasData() && !(secureOn() && LocalStore.viewing)) await LocalStore.putDevices(reg);
    else if (solo()) await SecureFiles.putHeader(reg);
    else await Secure.putHeader(reg);
    if (header) header = { of, reg: K.union(header.reg, reg) };
    rec.known = clone(reg);
    await save();
  }

  /** მოთხოვნა ამ მოწყობილობიდან. root იმახსოვრება: დადასტურებისას რიცხვი მასაც ამოწმებს. */
  async function ask(reg) {
    if (!rec.dev) rec.dev = await K.device();
    rec.root = reg.root;
    rec.known = null;
    reg = (await K.genuine(reg, reg.root)) || { root: reg.root, list: {} }; // ყალბი ნიშანი აქედან ფაილში აღარ უნდა დაბრუნდეს
    const next = { ...reg, list: { ...reg.list, [rec.dev.id]: await K.request(rec.dev, { root: reg.root, email: email(), name: deviceName(), at: now(), solo: solo() }) } };
    await save();
    await write(next);
  }

  /**
   * სიის შემოწმება სინქრონიზაციის მერე. view.state:
   *   off (გამორთულია) | none (მფლობელს ჯერ არ მოუმზადებია) | viewer (მნახველი ჯერ ვერ ითხოვს) | wait | ok | revoked |
   *   changed (სიაში სხვა მფლობელის გასაღებია, ვიდრე ეს მოწყობილობა ენდობოდა)
   */
  const refresh = () => locked(refreshNow);
  async function refreshNow() {
    if (!possible()) return set({ state: 'off' });
    await load();
    if (!enabled()) return set({ state: 'off' });
    let reg = await registry();
    if (!reg && rec.known) reg = await restoreList({ root: rec.known.root, list: {} });
    if (!reg) return set({ state: 'none', owner: isOwner() });
    if (!rec.root || !rec.dev) {
      if (isViewer()) return set({ state: 'viewer' });
      // კრება უკვე აქვს, სია კი უცხო გასაღებითაა: ფაილში ჩაწერა ყველა რედაქტორს შეუძლია, ამიტომ თავისით არ ვენდობით
      if (hasData() && secureOn() && heldRoot() !== reg.root) return set({ state: 'changed', owner: isOwner(), first: !heldRoot() });
      await ask(reg);
      reg = await registry();
      if (!reg) return set({ state: 'none', owner: isOwner() });
    }
    if (reg.root !== rec.root) return set({ state: 'changed', owner: isOwner(), keeper: !!rec.owner });
    reg = await restoreList(reg);
    // კრება სხვას გადაეცა: ამ მოწყობილობას მფლობელის გასაღები აღარ უნდა ჰქონდეს
    if (rec.owner && reg.mode && canon(reg.mode.owner) !== canon(email()) && !isOwner()) {
      delete rec.owner;
      delete rec.paper;
      await save();
    }
    const t = await K.trust(reg, rec.root);
    trusted = { of, root: rec.root, reg, trust: t };
    const mine = t.get(rec.dev.id) || { ok: false, off: false };
    const canApprove = !!rec.owner || (mine.ok && mine.approver);
    const items = Object.values(reg.list)
      .filter((d) => t.has(d.id))
      .map((d) => {
        const s = t.get(d.id);
        const own = d.email === email();
        return {
          id: d.id,
          name: d.name,
          email: d.email,
          at: d.at,
          mine: d.id === rec.dev.id,
          state: s.ok ? 'ok' : s.off ? 'off' : 'wait',
          approver: s.approver,
          solo: !!d.solo,
          by: s.by === 'root' ? 'root' : s.by && reg.list[s.by] ? reg.list[s.by].email : null,
          // ჩვეულებრივი მოწყობილობა მხოლოდ თავისი ადამიანის სხვა მოწყობილობას ადასტურებს ან თიშავს
          manage: d.id !== rec.dev.id && (canApprove || (mine.ok && own && !(reg.list[rec.dev.id].solo && !d.solo))) && !(s.approver && !rec.owner),
        };
      })
      .sort((a, b) => a.email.localeCompare(b.email) || b.at.localeCompare(a.at));
    const days = rec.backupAt ? Math.floor((Date.now() - Date.parse(rec.backupAt)) / 86400000) : null;
    return set({
      state: mine.ok ? 'ok' : mine.off ? 'revoked' : 'wait',
      secure: secureOn(),
      keep: keeps(),
      digits: digits(),
      me: rec.dev.id,
      owner: isOwner(),
      keeper: !!rec.owner,
      canApprove,
      items,
      pending: items.filter((x) => x.state === 'wait' && x.manage).length,
      approvers: items.filter((x) => x.state === 'ok' && x.approver).map((x) => x.email),
      backup: rec.owner ? { at: rec.backupAt || null, due: days === null || days >= BACKUP_DAYS } : null,
    });
  }
  function set(v) {
    const changed = JSON.stringify(v) !== JSON.stringify(view);
    view = v;
    if (changed) listeners.forEach((fn) => { try { fn(); } catch (e) { /* */ } });
    return v;
  }

  /** ფაილის სია + რაც ამ მოწყობილობამ უკვე იცის. ძველმა ვერსიამ ან გადაფარვამ რამე დაკარგა — უკან იწერება. */
  const listKey = (r) => (r ? JSON.stringify([r.mode && r.mode.sig, r.code && r.code.sig, Object.entries(r.list).sort().map(([id, d]) => [id, Object.entries(d.ok).sort(), Object.entries(d.off).sort()])]) : '');
  async function restoreList(reg) {
    const real = await K.genuine(reg, rec.root);
    const all = K.union(rec.known, real) || real;
    const key = listKey(all);
    if (key !== listKey(real) && !isViewer() && (tries.get(key) || 0) < WRITE_TRIES) {
      tries.set(key, (tries.get(key) || 0) + 1);
      await write(all);
    } else if (listKey(rec.known) !== key) {
      rec.known = clone(all);
      await save();
    }
    return all;
  }

  /* ---------- მფლობელი: მომზადება ---------- */
  let draft = null;
  /** მეთოდის ხელმოწერა. თუ ასლი Drive-ზე რჩება, აღდგენის ფურცლის ახალი გასაღებიც იქმნება. */
  async function signMode(key, root, secret, codeKey, m) {
    const p = m.on && m.keep ? await K.newPaper(codeKey, secret) : null;
    if (p) rec.paper = (await K.openPaper(codeKey, p)).dev;
    else delete rec.paper;
    return K.mode(key, root, { ...m, paper: p });
  }
  /** ახალი აღდგენის კოდი. არაფერი იწერება, სანამ finish არ დაადასტურებს, რომ კოდი ფურცელზეა. */
  async function prepare() {
    if (!enabled() || !isOwner()) throw new Error(_t('ეს მხოლოდ კრების მფლობელს შეუძლია'));
    draft = { code: await K.newCode(), key: await K.ownerKey() };
    return draft.code;
  }
  /** typed — კოდის ბოლო ოთხი ნიშანი ფურცლიდან. */
  const finish = (typed) =>
    locked(async () => {
      if (!draft) throw new Error(_t('თავიდან დაიწყეთ'));
      if (String(typed || '').trim().toUpperCase() !== draft.code.slice(-4)) return false;
      await load();
      const on = secureOn();
      const stay = keeps();
      const n = digits();
      if (on && !hasData()) throw new Error(_t('ამ მოწყობილობაზე კრების მონაცემები არ არის. ჯერ სარეზერვო ფაილი გახსენით'));
      const { key, code } = draft;
      const codeKey = await K.codeKey(code);
      const box = await K.seal(codeKey, { secret: K.toB64(key.secret) });
      rec = { dev: rec.dev || (await K.device()), root: key.pub, known: null, owner: { pub: key.pub, key: key.key, codeKey, box }, backupAt: null };
      const md = on ? await signMode(key.key, key.pub, K.toB64(key.secret), codeKey, { on, keep: stay, owner: email(), at: now() }) : null;
      const me = await K.request(rec.dev, { root: key.pub, email: email(), name: deviceName(), at: now() });
      me.ok.root = await K.approve(key.key, key.pub, rec.dev.id, { approver: true, at: now() });
      // ჯერ გასაღები, მერე სია: შეწყვეტილი მომზადება სიას უპატრონოდ არ ტოვებს
      await save();
      if (!on) header = null; // დაშიფვრა ადრე გამოირთო: ფაილის ძველი თავი აღარაფერს ნიშნავს
      await write({ root: key.pub, ...(md ? { mode: md } : {}), code: await K.digits(key.key, key.pub, { n, at: now() }), list: { [rec.dev.id]: me } });
      if (on) await Secure.putHeader({ root: key.pub, list: {} }).catch(() => {});
      draft = null;
      await refreshNow();
      return true;
    });

  /* ---------- დადასტურება ---------- */
  async function number(id) {
    const d = rec && rec.known && rec.known.list[id || (rec.dev && rec.dev.id)];
    if (!d) return null;
    const key = `${rec.root}:${d.id}`;
    if (!numbers.has(key)) numbers.set(key, K.number(d, rec.root));
    return numbers.get(key);
  }
  const signer = () => (rec.owner ? ['root', rec.owner.key] : [rec.dev.id, rec.dev.signKey]);
  /** ნიშანი წინაზე გვიანდელი უნდა იყოს, თუნდაც საათი უკან იყოს გადაწეული. */
  function after(d) {
    const last = [...Object.values(d.ok), ...Object.values(d.off)].reduce((a, m) => (m.at > a ? m.at : a), '');
    const t = now();
    return t > last ? t : new Date(Date.parse(last) + 1).toISOString();
  }
  async function mark(id, kind, approver) {
    const item = (view.items || []).find((x) => x.id === id);
    if (!item || !item.manage) throw new Error(_t('ამ მოწყობილობის დადასტურება ან გათიშვა თქვენ არ შეგიძლიათ'));
    const reg = clone(rec.known);
    const [by, key] = signer();
    const at = after(reg.list[id]);
    if (kind === 'ok') reg.list[id].ok[by] = await K.approve(key, rec.root, id, { approver: approver && !!rec.owner && !reg.list[id].solo, at });
    else {
      const before = await K.trust(reg, rec.root);
      reg.list[id].off[by] = await K.revoke(key, rec.root, id, { at });
      // ვინც გათიშულმა დაადასტურა, ისინიც ჩამოვარდებოდნენ: მფლობელი მათ თავისი ხელმოწერით ტოვებს
      if (rec.owner) {
        const left = await K.trust(reg, rec.root);
        for (const [other, s] of before) if (other !== id && s.ok && !left.get(other).ok) reg.list[other].ok.root = await K.approve(key, rec.root, other, { at: after(reg.list[other]) });
      }
    }
    await write(reg);
    return refreshNow();
  }
  const approve = (id, approver) => locked(() => mark(id, 'ok', approver));
  const revoke = (id) => locked(() => mark(id, 'off'));
  /** მფლობელმა სია თავიდან მოამზადა: ახალ გასაღებს მხოლოდ ახალი დადასტურებით ვენდობით. */
  const askAgain = () =>
    locked(async () => {
      await load();
      if (rec.owner) throw new Error(_t('მფლობელის გასაღები ამ მოწყობილობაზეა, დადასტურება მას არ სჭირდება'));
      const reg = await registry();
      if (!reg) return refreshNow();
      rec = { backupAt: null, secure: rec.secure };
      await ask(reg);
      return refreshNow();
    });

  /** ფაილში სხვისი სია დევს, მფლობელის გასაღები კი აქ არის: ჩვენი სია რჩება. */
  const keepList = () =>
    locked(async () => {
      await load();
      if (!rec.owner) throw KEEPER();
      header = null;
      return refreshNow();
    });

  /* ---------- სარეზერვო ფაილი ---------- */
  /** extra — { stand, reports } (ასლები); light — სურათების გარეშე (დღიური ასლი Drive-ზე). აბრუნებს { name, blob, missing }. */
  const backup = (extra, { light } = {}) =>
    locked(async () => {
      await load();
      if (!rec.owner) throw new Error(_t('სარეზერვო ფაილს ის მოწყობილობა ქმნის, რომელზეც აღდგენის ფურცელი მომზადდა'));
      const src = await LocalStore.backupSource();
      const { meta } = await K.open(rec.owner.codeKey, rec.owner.box);
      const at = now();
      const bytes = await K.seal(rec.owner.codeKey, { v: 1, at, of, root: rec.owner.pub, secret: meta.secret, data: src.data, ...(extra || {}) }, light ? [] : src.files);
      return { name: `kreba-${window.Ubnebi.dates.localDate()}.ubnebi`, blob: new Blob([bytes], { type: 'application/octet-stream' }), missing: src.missing, at };
    });
  /** ფაილი ბრაუზერს გადაეცა. */
  const backupSaved = (at) =>
    locked(async () => {
      rec.backupAt = at;
      await save();
      return refreshNow();
    });

  /** ფაილის გახსნა აკრეფილი კოდით → შიგთავსი (ჯერ არაფერი იცვლება). */
  async function openBackup(bytes, typed) {
    if (!K.isSealed(bytes)) throw new Error(_t('ეს სარეზერვო ფაილი არ არის'));
    const code = await K.readCode(typed);
    if (!code) throw new Error(_t('კოდი არასწორად არის აკრეფილი. შეამოწმეთ ფურცელზე: 28 ნიშანი, შვიდი ოთხეული'));
    const codeKey = await K.codeKey(code);
    const r = await K.open(codeKey, bytes);
    if (!r || !r.meta || !r.meta.data) throw new Error(_t('ფაილი ამ კოდით არ იხსნება. შეიძლება კოდი სხვა ფურცლისაა ან ფაილი დაზიანებულია'));
    return { ...r, codeKey };
  }
  /** მონაცემები, სურათები და, თუ სია იმავე მფლობელისაა, მფლობელის გასაღებიც ამ მოწყობილობაზე ბრუნდება. აბრუნებს { keeper }. */
  const restore = (r) =>
    locked(async () => {
      const fresh = possible() && !hasData();
      // იგივე კრება და იგივე გასაღები ახალ მოწყობილობაზე: ფაილი ძველი საერთო ასლია და არა „სხვა მონაცემები“
      let as = null;
      if (fresh && secureOn() && isOwner() && r.meta.secret && r.meta.of === room()) {
        await load();
        const now0 = await registry();
        if (now0 && now0.root === r.meta.root) as = folder().id;
      }
      await LocalStore.restoreBackup(r.meta.data, r.files, as);
      if (possible()) await load();
      const reg = enabled() && isOwner() ? (await registry()) || K.clean(r.meta.data.settings && r.meta.data.settings.devices) : null;
      if (!reg || !r.meta.secret || reg.root !== r.meta.root) {
        if (enabled()) await refreshNow();
        return { keeper: false };
      }
      const secret = K.fromB64(r.meta.secret);
      const key = await K.openOwnerKey(reg.root, secret);
      const box = await K.seal(r.codeKey, { secret: r.meta.secret });
      const known = rec.root === reg.root ? rec.known : null;
      rec = { dev: (rec.root === reg.root && rec.dev) || (await K.device()), root: reg.root, known, owner: { pub: reg.root, key, codeKey: r.codeKey, box }, backupAt: r.meta.at, secure: rec.secure };
      const stays = reg.mode && reg.mode.keep && (await K.openPaper(r.codeKey, reg.mode.paper));
      if (stays) rec.paper = stays.dev;
      const next = clone(K.union(reg, known) || reg);
      const id = rec.dev.id;
      if (!next.list[id]) next.list[id] = await K.request(rec.dev, { root: reg.root, email: email(), name: deviceName(), at: now() });
      next.list[id].ok.root = await K.approve(key, reg.root, id, { approver: true, at: after(next.list[id]) });
      await save();
      if (as) {
        // ეს მოწყობილობა ჯერ ვერ აქვეყნებს (უფრო ახალს ელოდება), სხვებმა კი დადასტურება უნდა დაინახონ, რომ ასლი მისცენ
        await Secure.putHeader(next);
        if (header) header = { of, reg: K.union(header.reg, next) };
        rec.known = clone(next);
        await save();
      } else await write(next);
      await refreshNow();
      return { keeper: true, takeOver: secureOn() && fresh };
    });

  /** ასლი Drive-ზეა და ყველა მოწყობილობა დაიკარგა: მფლობელს მხოლოდ ფურცლის კოდი სჭირდება. თვითონ მონაცემს მერე ჩვეულებრივი სინქრონიზაცია იღებს. */
  const recover = (typed) =>
    locked(async () => {
      await load();
      const code = await K.readCode(typed);
      if (!code) throw new Error(_t('კოდი არასწორად არის აკრეფილი. შეამოწმეთ ფურცელზე: 28 ნიშანი, შვიდი ოთხეული'));
      const reg = await registry();
      if (!isOwner() || !secureOn() || !reg || !reg.mode || !reg.mode.keep) throw new Error(_t('Drive-ზე დაშიფრული ასლი არ ინახება. გახსენით სარეზერვო ფაილი'));
      const codeKey = await K.codeKey(code);
      const got = await K.openPaper(codeKey, reg.mode.paper);
      if (!got) throw new Error(_t('ეს კოდი ამ კრების ფურცლისა არ არის. შეიძლება ფურცელი მერე თავიდან მომზადდა'));
      const key = await K.openOwnerKey(reg.root, K.fromB64(got.secret));
      const real = await K.genuine(reg, reg.root);
      const same = rec.root === reg.root;
      rec = { dev: (same && rec.dev) || (await K.device()), root: reg.root, known: same ? rec.known : null, owner: { pub: reg.root, key, codeKey, box: await K.seal(codeKey, { secret: got.secret }) }, paper: got.dev, backupAt: null, secure: true };
      const next = clone(K.union(real, rec.known) || real);
      const id = rec.dev.id;
      if (!next.list[id]) next.list[id] = await K.request(rec.dev, { root: reg.root, email: email(), name: deviceName(), at: now() });
      next.list[id].ok.root = await K.approve(key, reg.root, id, { approver: true, at: after(next.list[id]) });
      await save();
      await Secure.putHeader(next);
      if (header) header = { of, reg: K.union(header.reg, next) };
      rec.known = clone(next);
      await save();
      return refreshNow();
    });

  /* ---------- დაშიფრული კრებისთვის (public/secure.js) ---------- */
  /** ასლის გახსნა ამ მოწყობილობის ან ფურცლის გასაღებით. undefined — ჩვენთვის არ არის, null — დაზიანებულია. */
  async function unlock(l, ctx) {
    const d = [rec.dev, rec.paper].find((x) => x && l && l.keys && l.keys[x.id]);
    return d ? K.unlock(l, d, ctx) : undefined;
  }
  const pinned = async () => {
    if (possible()) await locked(load);
  };
  /** სია ფაილიდან; secure — ფაილი დაშიფრულია. */
  const noteList = (reg, secure) =>
    locked(async () => {
      await load();
      header = { of, reg: reg || null };
      if (secure) {
        // მფლობელმა დაშიფვრა თავიდან ჩართო: მისი გვიანდელი ხელმოწერა ძველ „გამორთულს“ ცვლის
        const real = rec.root && (await K.genuine(reg, rec.root));
        const next = real && rec.known ? K.union(rec.known, real) : rec.known;
        const newer = next && next.mode && (!rec.known.mode || next.mode.sig !== rec.known.mode.sig);
        if (newer) rec.known = clone(next);
        if (newer || !rec.secure) {
          rec.secure = true;
          await save();
        }
      }
      if (!secure && rec.root) {
        // ღია ფაილი: დაშიფვრა მხოლოდ მაშინაა გამორთული, თუ მფლობელმა მოაწერა ხელი
        const real = await K.genuine(reg, rec.root);
        if (real && real.mode && !real.mode.on && K.union(rec.known, real).mode.sig === real.mode.sig) {
          rec.known = clone(K.union(rec.known, real));
          rec.secure = false;
          await save();
        }
      }
      const own = rec.dev && rec.known && rec.known.list[rec.dev.id];
      const stranger = hasData() && !rec.owner && rec.root !== heldRoot() && !(own && Object.keys(own.ok).length);
      if (!secure && rec.secure && (stranger || !(rec.known && rec.known.mode && rec.known.mode.on))) {
        // „დაშიფრულია“ მხოლოდ ფაილმა თქვა, მფლობელის ხელმოწერა არ გვინახავს: ეს ყალბი გარსი იყო. ნამდვილი ფაილი დაბრუნდა და
        // ამ მოწყობილობას დასაცავი მაინც არაფერი აქვს, ამიტომ სამუდამოდ არ იკეტება
        const mine = rec.dev && rec.known && rec.known.list[rec.dev.id];
        rec = mine && Object.keys(mine.ok).length ? { ...rec, secure: false } : rec.dev ? { dev: rec.dev } : {};
        header = null;
        await save();
      }
      return refreshNow();
    });
  /** სია სტენდის ან ანგარიშების ფაილის თავიდან: ვისაც კრება აქვს, ახალ მოთხოვნებსა და ნიშნებს კრების სიაში ამატებს. */
  const noteSide = (reg) =>
    solo()
      ? noteList(reg, true)
      : locked(async () => {
          await load();
          const real = rec.root && (await K.genuine(reg, rec.root));
          if (!real) return view;
          const next = K.union(rec.known, real);
          if (listKey(next) === listKey(rec.known)) return view;
          rec.known = clone(next);
          if (next.mode) rec.secure = next.mode.on;
          await save();
          return refreshNow();
        });
  /** ღია ფაილის თვისებებში მფლობელის ხელმოწერაა, რომელი მეთოდი მოქმედებს (სიის გარეშე). */
  const noteMode = (md) =>
    locked(async () => {
      await load();
      const cur = rec.known && rec.known.mode;
      if (!rec.root || (cur && !(md.at > cur.at))) return view;
      const real = await K.genuine({ root: rec.root, mode: md, list: {} }, rec.root);
      if (!real || !real.mode) return view;
      rec.known = { ...(rec.known || { root: rec.root, list: {} }), mode: real.mode };
      rec.secure = real.mode.on;
      await save();
      return refreshNow();
    });
  /** ეს მოწყობილობა დადასტურებულია? მეთოდის მიუხედავად: დაშიფვრის გამორთვის მერეც შეიძლება დაშიფრული ფაილი დარჩეს. */
  const trustNow = () =>
    locked(async () => {
      await load();
      if (!rec.root || !rec.dev || !rec.known) return false;
      const trust = await K.trust(rec.known, rec.root);
      trusted = { of, root: rec.root, reg: rec.known, trust };
      return !!(trust.get(rec.dev.id) || {}).ok;
    });

  const KEEPER = () => new Error(_t('ეს მხოლოდ იმ მოწყობილობას შეუძლია, რომელზეც აღდგენის ფურცელი მომზადდა'));
  const later = (last) => {
    const t = now();
    return !last || t > last ? t : new Date(Date.parse(last) + 1).toISOString();
  };

  /* ---------- მფლობელობის გადაცემა ----------
     ახალ მფლობელს მფლობელის გასაღები ეძლევა, მხოლოდ მისი დადასტურებული მოწყობილობებისთვის ჩაკეტილი (settings.handover.key). სია და
     ყველა დადასტურება ძალაში რჩება; ახალი მფლობელი თავის აღდგენის ფურცელს ამზადებს, ძველი მოწყობილობა კი გასაღებს შლის. */
  const handCtx = (to) => `handover:${rec.root}:${canon(to)}`;
  const offerKey = (to) =>
    locked(async () => {
      await load();
      if (!rec.owner) throw KEEPER();
      const mine = recipients().filter((d) => canon(d.email) === canon(to));
      if (!mine.length) throw new Error(_t('{email}: ჯერ ამ ადამიანის მოწყობილობა უნდა დაადასტუროთ', { email: to }));
      const { meta } = await K.open(rec.owner.codeKey, rec.owner.box);
      return K.lock(meta.secret, mine, handCtx(to));
    });
  /** ახალი მფლობელი: გასაღები იხსნება და თავისი აღდგენის კოდი მზადდება (ჯერ არაფერი იწერება). აბრუნებს კოდს. */
  const takeKey = (lock) =>
    locked(async () => {
      await load();
      const secret = lock && rec.dev && (await K.unlock(lock, rec.dev, handCtx(email())));
      if (!secret) throw new Error(_t('მფლობელის გასაღები ამ მოწყობილობისთვის არ არის. მიიღეთ იმ მოწყობილობიდან, რომელიც შეთავაზებამდე დადასტურდა, ან სთხოვეთ მფლობელს, თავიდან შემოგთავაზოთ'));
      const raw = K.fromB64(secret);
      draft = { code: await K.newCode(), hand: true, key: { pub: rec.root, secret: raw, key: await K.openOwnerKey(rec.root, raw) } };
      return draft.code;
    });
  const codeMatches = (typed) => !!draft && String(typed || '').trim().toUpperCase() === draft.code.slice(-4);
  /** Drive-მა მფლობელობა უკვე გადმოსცა. from — ძველი მფლობელი; keep — რჩება თუ არა კრებაში. */
  const becomeOwner = ({ from, keep }) =>
    locked(async () => {
      await load();
      if (!draft || !draft.hand) throw new Error(_t('თავიდან დაიწყეთ'));
      const { key, code } = draft;
      const codeKey = await K.codeKey(code);
      rec.owner = { pub: key.pub, key: key.key, codeKey, box: await K.seal(codeKey, { secret: K.toB64(key.secret) }) };
      rec.backupAt = null;
      const reg = clone(rec.known);
      const mine = reg.list[rec.dev.id];
      mine.ok.root = await K.approve(key.key, rec.root, rec.dev.id, { approver: true, at: after(mine) });
      const at = later(reg.mode && reg.mode.at);
      reg.mode = await signMode(key.key, rec.root, K.toB64(key.secret), codeKey, { on: secureOn(), keep: keeps(), owner: email(), at, was: [...((reg.mode && reg.mode.was) || []), { email: String(from).toLowerCase(), until: at }] });
      if (!keep) {
        const before = await K.trust(reg, rec.root);
        const gone = Object.values(reg.list).filter((d) => canon(d.email) === canon(from));
        for (const d of gone) d.off.root = await K.revoke(key.key, rec.root, d.id, { at: after(d) });
        const left = await K.trust(reg, rec.root);
        for (const [id, s] of before) if (s.ok && !left.get(id).ok && !gone.some((d) => d.id === id)) reg.list[id].ok.root = await K.approve(key.key, rec.root, id, { at: after(reg.list[id]) });
      }
      rec.known = clone(reg);
      await save();
      await LocalStore.putDevices(reg);
      draft = null;
      return refreshNow();
    });

  /** რიცხვის სიგრძე: 6, 8 ან 12. */
  const setDigits = (n) =>
    locked(async () => {
      await load();
      if (!rec.owner) throw KEEPER();
      const reg = clone(rec.known);
      reg.code = await K.digits(rec.owner.key, rec.root, { n, at: later(reg.code && reg.code.at) });
      await write(reg);
      return refreshNow();
    });

  const setMode = (on, stay) =>
    locked(async () => {
      await load();
      if (!rec.owner) throw KEEPER();
      const reg = clone(rec.known);
      const { meta } = await K.open(rec.owner.codeKey, rec.owner.box);
      reg.mode = await signMode(rec.owner.key, rec.root, meta.secret, rec.owner.codeKey, { on, keep: stay, owner: email(), at: later(reg.mode && reg.mode.at), was: reg.mode && reg.mode.was });
      rec.secure = on;
      rec.known = clone(reg);
      await save();
      await LocalStore.putDevices(reg);
      return refreshNow();
    });
  const okNow = () => (trusted && trusted.of === of ? trusted : { root: null, reg: { list: {} }, trust: new Map() });

  /** ვინ არის დადასტურებული: { id, box, email, solo }. */
  const approved = () => Object.values(okNow().reg.list).filter((d) => (okNow().trust.get(d.id) || {}).ok).map((d) => ({ id: d.id, box: d.box, email: d.email, solo: !!d.solo }));
  /** კრების ასლის მიმღებები: ვისაც კრება არ აქვს, მათ არ ეგზავნება. */
  const recipients = () => approved().filter((d) => !d.solo);

  window.Devices = {
    pinned, keepList, noteList, noteSide, noteMode, trustNow, setMode, setDigits, digits, keep: keeps, paper, unlock, recover, secureOn, solo, approved, recipients, offerKey, takeKey, codeMatches, becomeOwner,
    keeper: () => ready() && !!rec.owner,
    mode: () => (rec && rec.known && rec.known.mode) || null,
    who: okNow,
    me: () => ({ id: rec.dev.id, box: rec.dev.box }),
    keys: () => rec.dev,
    /** რიცხვის შედარებისთვის (public/compare.js): ჩანაწერი სიიდან და მფლობელის გასაღები, რომელსაც ვენდობით. */
    entry: (id) => (rec && rec.known && rec.known.list[id || (rec.dev && rec.dev.id)]) || null,
    root: () => rec && rec.root,
    publicList: async (top) => K.union(top && (await K.genuine(top, rec.root)), rec.known) || rec.known,
    enabled, refresh, prepare, finish, number, approve, revoke, askAgain, backup, backupSaved, openBackup, restore,
    get view() {
      return view;
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
})();
