/* კრების მენეჯერი — დაშიფრული db.json Drive-ზე (window.Secure). გეგმა — docs/device-storage-plan.md, ასლის ფორმატი — src/secure.js.
 *
 * sync.js-ის remote-ის გარსი (Secure.wrap): ჩვეულებრივ კრებაში არაფერს ცვლის, დაშიფრულში კი db.json ასეთია:
 *   { schemaVersion: 3, rev, wid, secure: { stamp, devices, until, by, lock?: { eph, iv, keys, body } } }
 *   lock არ არის — ასლი წაშლილია: ყველამ მიიღო ან ვადა გავიდა. stamp და devices ღიაა, მაგრამ ხელმოწერილი.
 *
 * ფაილის თვისებები: rev, wid (ბოლო ასლის ნიშანი), sec = '1', a_<მოწყობილობა> = wid („მივიღე“) ან '?wid' („ითხოვს“).
 * თვისების ჩაწერა ფაილის შიგთავსს არ ეხება და ახალ ვერსიას არ ქმნის, ამიტომ ახალ ასლს ვერ გადაფარავს.
 *
 * თუ მფლობელმა აირჩია, რომ ასლი Drive-ზე დარჩეს (Devices.keep), lock არ იშლება და აღდგენის ფურცლის გასაღებისთვისაც იკეტება.
 *
 * მთავარი ასლი მოწყობილობებშია. ყველა, ვინც ბოლო ასლი მიიღო, მას ინახავს ავტორის ხელმოწერით და საჭიროებისას თავიდან დებს. */
(function () {
  'use strict';
  if (window.UBNEBI_MODE === 'server') return;

  const S = window.Ubnebi.secure;
  const K = window.Ubnebi.keys;
  const TTL = 24 * 60 * 60 * 1000;
  const REPAIRS = 3; // დაზიანებულის თავიდან დადება ერთ გახსნაზე: ორი მოწყობილობა ერთმანეთს უსასრულოდ არ უნდა ასწორებდეს
  const STALE = 10; // ერთდროულ გამოქვეყნებაზე ნომერი ოდნავ ჩამორჩება; ამაზე ძველი ნამდვილი ასლი უკან ჩადებულია
  const ACKS = 24; // ფაილს 30 თვისება ეტევა: ოთხი ჩვენია, ორი რიცხვის შედარებას სჭირდება (compare.js); დანარჩენი მოწყობილობები აღნიშვნას არ წერენ და ასლი ვადით იშლება
  const listeners = new Set();
  const now = () => new Date().toISOString();
  const log = (m) => window.Diag && Diag.log('secure', m);

  let inner = null;
  let seen = null; // ბოლოს წაკითხული შიგთავსი: { rid, env }
  let fetched = null; // fetch-ის ასლი, სანამ sync.js მას მიიღებს
  let headRid = null;
  let repairs = 0;
  let status = { on: false };

  const folderId = () => (Drive.state.folder ? Drive.state.folder.id : null);
  const isOn = () => Devices.secureOn();
  const sigFor = (wid) => `w:${wid}`;
  const ackKey = (id) => `a_${id.slice(0, 16)}`;
  const ridOf = (m) => m.headRevisionId || m.md5Checksum || null;

  function setStatus(v) {
    const next = { on: isOn(), ...v };
    const changed = JSON.stringify(next) !== JSON.stringify(status);
    status = next;
    if (changed) listeners.forEach((fn) => { try { fn(); } catch (e) { /* */ } });
  }

  /* ---------- ბოლო ასლი ამ მოწყობილობაზე ---------- */
  const store = () => `secure:${folderId()}`;
  async function copyFor(wid) {
    if (!wid) return null;
    if (fetched && fetched.stamp.wid === wid) return fetched;
    const c = await LocalStore.kv.get(store());
    if (c && c.stamp.wid === wid) return c;
    return c && c.next && c.next.stamp.wid === wid ? c.next : null;
  }
  const keep = (copy) => LocalStore.kv.put(store(), { stamp: copy.stamp, body: copy.body }, 'ubnebi-secure');
  /** ატვირთვის წინ: აპი რომ ატვირთვის მერე მაშინვე დაიხუროს, გამოქვეყნებული ასლი ამ მოწყობილობას მაინც უნდა ჰქონდეს. */
  const keepNext = (last, copy) => LocalStore.kv.put(store(), { ...(last ? { stamp: last.stamp, body: last.body } : { stamp: { wid: null } }), next: copy }, 'ubnebi-secure');
  const baseHere = async () => (LocalStore.meta.dataOf === folderId() ? LocalStore.sync.getBase() : null);

  /* ---------- ფაილი ---------- */
  async function readFile(meta) {
    const raw = await Drive.db.read(meta.id);
    seen = { rid: ridOf(meta), env: (raw && raw.secure) || null };
    return raw;
  }
  /** შიგთავსის ჩაწერა, თუ წაკითხვის მერე არავის შეუცვლია. */
  async function writeFile(env, props) {
    const meta = await Drive.db.meta();
    if (!meta || ridOf(meta) !== seen.rid) throw new Sync.Conflict();
    const { rev, wid } = env.stamp;
    const saved = await Drive.db.write({ schemaVersion: S.SCHEMA, rev, wid, secure: env }, { rev: String(rev), wid, sec: '1', ...(props || {}) });
    seen = { rid: ridOf(saved), env };
    headRid = seen.rid;
    return saved;
  }

  /** ასლის დადება ყველა დადასტურებული მოწყობილობისთვის. თუ სხვა არავინაა, მონაცემი Drive-ზე არ ადის. */
  async function deposit(copy, props) {
    const me = Devices.me();
    const to = Devices.recipients();
    const others = to.filter((d) => d.id !== me.id);
    const env = { stamp: copy.stamp, devices: await Devices.publicList(seen && seen.env && seen.env.devices), by: me.id, until: new Date(Date.now() + TTL).toISOString() };
    const paper = Devices.paper();
    if (others.length || paper) env.lock = await K.lock(copy.body, paper ? [...to, paper] : to, copy.stamp.wid);
    // გათიშული მოწყობილობის აღნიშვნა ადგილს აღარ იკავებს
    const alive = new Set(to.map((d) => ackKey(d.id)));
    const stale = Object.fromEntries(Object.keys(props || {}).filter((k) => k.startsWith('a_') && !alive.has(k)).map((k) => [k, null]));
    await writeFile(env, { ...stale, [ackKey(me.id)]: copy.stamp.wid });
  }

  /** მოწყობილობის მოთხოვნა ან დადასტურება სიის თავში: ვისაც ასლი არ აქვს, მხოლოდ ამას წერს. */
  async function putHeader(reg) {
    for (let i = 0; i < 3; i++) {
      const meta = await Drive.db.meta();
      const raw = meta && (await readFile(meta));
      if (!raw || !raw.secure) throw new Error(_t('კრების ფაილი ვერ წაიკითხა'));
      try {
        await writeFile({ ...raw.secure, devices: K.union(raw.secure.devices, reg) });
        return;
      } catch (e) {
        if (!(e instanceof Sync.Conflict)) throw e;
      }
    }
    throw new Error(_t('ფაილი ამ დროს სხვამ შეცვალა. სცადეთ ცოტა ხანში'));
  }

  /** ფაილში ღია, ძველი ან ყალბი რამ დევს, ჩვენ კი ნამდვილი ასლი გვაქვს: თავიდან ვდებთ. */
  async function repair(base, why, meta) {
    const copy = base && (await copyFor(base.wid));
    if (!copy || repairs >= REPAIRS || LocalStore.meta.role === 'viewer') return false;
    repairs++;
    if (!(await S.stampOk(copy.stamp, Devices.who()))) {
      // ასლის ავტორი უკვე გათიშულია და მის ხელმოწერას აღარავინ მიიღებს: იგივე მონაცემი ჩვენი ხელმოწერით ქვეყნდება
      if (LocalStore.viewing) return false;
      log(`${why}: the last good copy is published again under this device's signature`);
      await publishMine();
      return true;
    }
    log(`${why}: the copy on Drive is replaced with the last good one`);
    await deposit(copy, meta.appProperties);
    return true;
  }

  const publishMine = () => LocalStore.sync.atomic(() => LocalStore.sync.replace(LocalStore.data, { dirty: true }));
  const bases = async (base) => (base ? [base, await LocalStore.sync.getPrevBase(), await LocalStore.sync.getOldBase()].filter(Boolean) : []);

  /* ---------- remote sync.js-ისთვის ---------- */
  async function head() {
    const h = await inner.head();
    await Devices.pinned();
    if (!h) return h;
    headRid = ridOf(h.db);
    const p = h.db.appProperties || {};
    if (p.sec === '1' && p.wid) return { ...h, sig: sigFor(p.wid) };
    return isOn() ? { ...h, sig: null } : h; // დაშიფრული კრება ღიად გამოჩნდა: უნდა წაიკითხოს
  }

  async function fetchCopy(hd) {
    const h = hd && hd.db ? hd : await head();
    if (!h) return null;
    fetched = null;
    const raw = await readFile(h.db);
    const env = seen.env;
    const base = await baseHere();
    const same = (x) => ({ rev: base.rev, data: null, sig: sigFor(base.wid), state: 'current', ...x });
    if (!env) {
      const rev = Number((h.db.appProperties && h.db.appProperties.rev) || (raw && raw.rev) || 0);
      const plain = { rev, data: raw, sig: ridOf(h.db) };
      if (!isOn()) return plain;
      await Devices.noteList(raw && raw.settings && raw.settings.devices);
      // მფლობელმა დაშიფვრა გამორთო (ხელმოწერით), ან ახლა რთავს და ფაილი ჯერ ძველია
      const switching = base && Devices.view.keeper && !String(LocalStore.meta.remoteSig || '').startsWith('w:');
      if (!isOn() || switching) return plain;
      if (await repair(base, 'plain file', h.db)) return same();
      setStatus({ state: 'plain' });
      return { rev, data: null, state: 'plain' };
    }
    await Devices.noteList(env.devices, true);
    if (!isOn()) return { rev: h.rev, data: null, state: 'damaged' }; // დაშიფვრა მფლობელმა გამორთო, ფაილი კი ვიღაცამ ძველით შეცვალა
    const v = Devices.view.state;
    if (v !== 'ok') {
      const state = (v === 'changed' && !Devices.view.first) || v === 'viewer' ? v : 'locked';
      setStatus({ state });
      return { rev: h.rev, data: null, state };
    }
    const who = Devices.who();
    const st = env.stamp;
    if (!(await S.stampOk(st, who))) return damaged(base, h, same);
    if (base && base.wid === st.wid) return same();
    if (base && ((base.wids || []).includes(st.wid) || st.rev < base.rev - STALE)) {
      // ძველი ასლი: ვიღაცამ ერთდროულად ჩაწერა და ახალი გადაფარა, ან განზრახ დააბრუნა (ხელმოწერა ნამდვილია, ამიტომ ნომერსაც ვუყურებთ)
      if (await repair(base, 'older copy', h.db)) return same();
      if (await copyFor(base.wid)) return { rev: st.rev, data: null, state: 'damaged' };
      await publishMine();
      return same();
    }
    const opened = await Devices.unlock(env.lock, st.wid);
    const body = opened === undefined ? ((await copyFor(st.wid)) || {}).body : opened;
    if (body === undefined) {
      await mark(h.db, `?${st.wid}`);
      setStatus({ state: 'missed' });
      return { rev: st.rev, data: null, state: 'missed' };
    }
    const got = body !== null && (await S.read({ stamp: st, body }));
    if (!got) return damaged(base, h, same);
    const r = { rev: st.rev, data: got.data, sig: sigFor(st.wid), trail: got.trail, stamp: st };
    if (base) {
      // ჩვენი ბოლო ასლი ამის ისტორიაში არ არის: ვიღაცამ ძველზე ააშენა. მთლიანად არ ვიღებთ, ჩვენსას ვურწყამთ
      const gap = st.rev - base.rev;
      const apart = !(got.data.wids || []).includes(base.wid) && gap < (window.Ubnebi.domain.WID_MAX || 100);
      if (apart && !LocalStore.viewing) {
        const copy = await copyFor(base.wid);
        const mine = copy && (await S.read(copy));
        r.fork = (mine && S.common(mine, got)) || null;
        if (!r.fork && gap <= 0 && !(await bases(base)).slice(1).some((b) => (got.data.wids || []).includes(b.wid))) {
          log('a copy built on an unknown older one: ours is published again');
          await publishMine();
          return same();
        }
      }
      if ((await S.verify(r, [...(await bases(base)), r.fork].filter(Boolean), who)).unverified === 'signer') {
        log('a copy with no known history, and its author may not change everything');
        if (gap <= 5) return damaged(base, h, same);
        setStatus({ state: 'missed' });
        return { rev: st.rev, data: null, state: 'missed' };
      }
    }
    fetched = { stamp: st, body };
    return r;
  }
  async function damaged(base, h, same) {
    if (await repair(base, 'damaged copy', h.db)) return same();
    setStatus({ state: 'damaged' });
    return { rev: h.rev, data: null, state: 'damaged' };
  }

  /** ავტორების უფლება: Drive-ის ისტორიის ნაცვლად ხელმოწერილი ჯაჭვით. null — ღია ფაილია, sync.js თვითონ ამოწმებს. */
  async function verify(r, base) {
    if (!r.stamp) return null;
    const res = await S.verify(r, [...(await bases(base)), base && r.fork].filter(Boolean), Devices.who());
    return { r: { ...r, data: res.data }, rejected: res.rejected, unverified: res.unverified };
  }

  async function storeCopy(data, expectedRev) {
    await Devices.pinned();
    if (!isOn()) {
      const m = await Drive.db.meta();
      const p = (m && m.appProperties) || {};
      if (p.sec !== '1') return inner.store(data, expectedRev);
      // დაშიფვრა გამოირთო: ღია ფაილი და ნიშნების წაშლა ერთი ჩაწერაა, თორემ სხვები ძველ ნიშანს დაიჯერებდნენ
      if (ridOf(m) !== headRid) throw new Sync.Conflict();
      const saved = await Drive.db.write(data, { ...Object.fromEntries(Object.keys(p).filter((k) => k === 'sec' || k === 'wid' || k.startsWith('a_')).map((k) => [k, null])), rev: String(data.rev) });
      return { rev: data.rev, sig: ridOf(saved) };
    }
    if (Devices.view.state !== 'ok') throw new Error(_t('ამ მოწყობილობას დადასტურება სჭირდება'));
    if (Drive.state.folder.role === 'viewer') throw new Error(_t('მხოლოდ ნახვის უფლება გაქვთ — ცვლილება მფლობელმა ან რედაქტორმა უნდა შეიტანოს'));
    const meta = await Drive.db.meta();
    if (!meta || ridOf(meta) !== headRid) throw new Sync.Conflict();
    // სხვა მოწყობილობის მოთხოვნა ასლის ნიშანს არ ცვლის, ჩვენმა ჩაწერამ კი არ უნდა წაშალოს
    if (!seen || seen.rid !== headRid) {
      await readFile(meta);
      if (seen.env) await Devices.noteList(seen.env.devices, true);
    }
    const base = await baseHere();
    const last = base && (await copyFor(base.wid));
    const copy = await S.make({ dev: Devices.keys(), root: Devices.who().root, data, base, trail: last ? ((await S.read(last)) || {}).trail : [], at: now() });
    await keepNext(last, copy);
    const before = fetched;
    fetched = copy;
    try {
      await deposit(copy, meta.appProperties);
    } catch (e) {
      fetched = before;
      throw e;
    }
    await keep(copy);
    return { rev: data.rev, sig: sigFor(data.wid) };
  }

  /* ---------- სინქრონიზაციის მერე: „მივიღე“, თავიდან დადება, წაშლა ---------- */
  async function mark(meta, value) {
    const key = ackKey(Devices.me().id);
    const p = meta.appProperties || {};
    if (p[key] === value) return;
    if (p[key] === undefined && Object.keys(p).filter((k) => k.startsWith('a_')).length >= ACKS) return;
    await Drive.db.props({ [key]: value });
    meta.appProperties = { ...p, [key]: value };
  }

  /** Drive-ზე დარჩენილი ასლი თავიდან დასადებია: არ დევს, ფურცლის ახლანდელი გასაღებით არ იხსნება, ვიღაცას აკლია ან გათიშული კითხულობს. */
  function keepStale(lock, to) {
    const keys = (lock && lock.keys) || {};
    const want = [...to, Devices.paper()].map((d) => d.id);
    return !want.every((id) => keys[id]) || Object.keys(keys).some((id) => !want.includes(id));
  }

  async function after() {
    await Devices.pinned();
    if (!isOn()) {
      if (status.on) setStatus({});
      return; // ჩვეულებრივ კრებაში ზედმეტი მოთხოვნა არ იგზავნება
    }
    const meta = await Drive.db.meta();
    if (!meta) return;
    const p = meta.appProperties || {};
    if (Devices.view.state !== 'ok' && Devices.view.state !== 'wait') return;
    if (!seen || seen.rid !== ridOf(meta)) {
      await readFile(meta);
      if (seen.env) await Devices.noteList(seen.env.devices, true);
    }
    const env = seen.env;
    const base = await baseHere();
    if (Devices.view.state !== 'ok' || !base) return;
    const wid = base.wid;
    if (!env || env.stamp.wid !== wid) {
      // ნიშანი ჩვენს ასლს ასახელებს, შიგთავსი კი სხვაა: ფაილი აპის გვერდის ავლით შეცვალეს
      if (p.wid === wid) await repair(base, 'content does not match its mark', meta);
      return;
    }
    const copy = await copyFor(wid);
    if (copy && copy === fetched) await keep(copy);
    if (LocalStore.meta.role === 'viewer') return setStatus({ state: 'current' });
    await mark(meta, wid);

    const me = Devices.me();
    const others = Devices.recipients().filter((d) => d.id !== me.id);
    const ackOf = (d) => (meta.appProperties || {})[ackKey(d.id)];
    const has = (d) => ackOf(d) === wid;
    const inFile = (d) => !!(env.lock && env.lock.keys && env.lock.keys[d.id]);
    let list = await Devices.publicList(env.devices);
    const lacking = JSON.stringify(list) !== JSON.stringify(K.clean(env.devices));
    let left = others.filter((d) => !has(d));
    const expired = !(Date.parse(env.until) > Date.now()) || Date.parse(env.until) > Date.now() + 2 * TTL;

    const stays = Devices.keep();
    if (copy && (left.some((d) => !inFile(d) && (ackOf(d) === `?${wid}` || env.lock)) || (stays && keepStale(env.lock, Devices.recipients())))) {
      // ვიღაცამ ვერ მოასწრო ან მას მერე დადასტურდა
      await deposit(copy, meta.appProperties);
    } else if (!stays && env.lock && copy && (!left.length || (expired && !left.some((d) => ackOf(d) === `?${wid}`))) && (env.by === me.id || Drive.state.folder.role === 'owner' || expired)) {
      const { lock, ...rest } = env;
      await writeFile({ ...rest, devices: list });
    } else if (lacking) await writeFile({ ...env, devices: list });

    // ძველი ვერსიები მხოლოდ მფლობელის ანგარიშს ემორჩილება
    let old = null;
    if (Drive.state.folder.role === 'owner') old = await Drive.db.dropOld();
    const nowEnv = seen.env;
    left = others.filter((d) => !has(d));
    setStatus({ state: 'current', copy: !!nowEnv.lock, keep: stays, until: nowEnv.lock && !stays ? nowEnv.until : null, waiting: left.map((d) => d.id), old });
  }

  /* ---------- ჩართვა, გამორთვა, მფლობელის ასლით გაგრძელება ---------- */
  const D = () => window.Ubnebi.domain;
  const settings = () => LocalStore.data.settings;
  const sideIds = () => [settings().standFileId, settings().reportsFileId, ...(settings().reportsFileId ? ReportsStore.info.fileIds : [])].filter(Boolean);
  /** სტენდისა და ანგარიშების ფაილები; აბრუნებს, რა ვერ მოხერხდა (null — ყველაფერი რიგზეა). */
  async function syncSides() {
    const bad = (r, S2) => (S2.state.error ? S2.state.error : r.needPick ? _t('სტენდის ან ანგარიშების ფაილი ამ მოწყობილობაზე ჯერ არ გახსნილა') : r.wait ? SecureFiles.waitText(r.wait) : null);
    if (settings().standFileId) {
      await StandStore.refresh();
      const why = bad(await StandStore.sync(), StandStore);
      if (why) return why;
    }
    if (settings().reportsFileId) {
      await ReportsStore.refresh();
      const why = bad(await ReportsStore.sync(false), ReportsStore);
      if (why) return why;
    }
    return null;
  }
  const setRoles = async (change) => {
    const roleOf = { ...(settings().roleOf || {}) };
    const before = JSON.stringify(roleOf);
    change(roleOf);
    if (JSON.stringify(roleOf) !== before) await LocalStore.request('PUT', '/api/settings', { roleOf });
  };
  const dropRole = (roleOf, email) => {
    for (const k of Object.keys(roleOf)) if (D().canonEmail(k) === D().canonEmail(email)) delete roleOf[k];
  };

  /* მეთოდის შეცვლა ბევრი ნაბიჯია. ხელმოწერილი ნიშანი და კრების ფაილი პირველია, დანარჩენი კი თავიდან სრულდება, სანამ ბოლომდე არ მივა
     (switchKey): შუაში გაწყვეტილი გადასვლა შემდეგ სინქრონიზაციაზე გრძელდება. */
  const switchKey = () => `secure-switch:${folderId()}`;
  let finishing = false;
  async function finishSwitch() {
    if (finishing || !Drive.state.folder || Drive.state.folder.role !== 'owner') return false;
    if (!(await LocalStore.kv.get(switchKey()))) return false;
    await Devices.pinned();
    if (!Devices.keeper()) return false; // გამორთვის მერე მოწყობილობების ხედი შეიძლება საერთოდ დამალულია, გასაღები კი აქ არის
    finishing = true;
    try {
      const on = isOn();
      const why = await syncSides();
      if (why) throw new Error(why);
      const people = (await Drive.members()).filter((p) => p.role !== 'owner' && p.emailAddress);
      const s = settings();
      if (on) {
        // მნახველმა „მივიღე“ უნდა დაწეროს, ამიტომ Drive-ზე რედაქტორი ხდება. აპში ის ისევ მხოლოდ ხედავს: როლი უკვე გამოქვეყნებულია
        for (const p of people) if (p.role === 'reader' && D().viewOnly(s, p.emailAddress)) await Drive.changeRole(p.id, 'writer');
        if (s.reportsFileId) await SecureFiles.indexRoles(s.reportsFileId, true);
        await Drive.db.openBackups(true);
        if (!Devices.keep()) await Drive.db.sealedBackups(true);
      } else {
        for (const p of people) if (p.role === 'writer' && D().viewOnly(s, p.emailAddress)) await Drive.changeRole(p.id, 'reader');
        if (s.reportsFileId) await SecureFiles.indexRoles(s.reportsFileId, false, (e) => D().capsOf(s, e).includes('reports'));
        await setRoles((roleOf) => Object.keys(roleOf).forEach((k) => roleOf[k] === D().VIEW_ROLE && delete roleOf[k]));
      }
      await LocalStore.kv.put(switchKey(), null, 'ubnebi-secure');
      if (LocalStore.meta.dirty) await Sync.push();
      return true;
    } finally {
      finishing = false;
    }
  }

  /** keep — დაშიფრული ასლი Drive-ზე რჩება. anyway — ზოგი სურათი არსად მოიძებნა, მაინც გავაგრძელოთ. აბრუნებს push-ის პასუხს; missing — რამდენი სურათი აკლია. */
  async function change(on, { anyway, keep: stay = false } = {}) {
    if (!Devices.view.keeper) throw new Error(_t('ეს მხოლოდ იმ მოწყობილობას შეუძლია, რომელზეც აღდგენის ფურცელი მომზადდა'));
    if (settings().handover) throw new Error(_t('ჯერ დაასრულეთ ან გააუქმეთ მფლობელობის გადაცემა'));
    const r = await Sync.pull();
    if (!['current', 'updated', 'merged'].includes(r.status)) throw new Error(_t('ჯერ უახლესი მონაცემები უნდა ჩამოვიდეს. სცადეთ ცოტა ხანში'));
    const why = await syncSides();
    if (why) throw new Error(why);
    // სურათების პაკეტი ამ მოწყობილობის სურათებიდან თავიდან იწერება
    const missing = await Sync.imagesReady();
    if (missing && !anyway) return { status: 'images', missing };
    // უკვე დაშიფრულია და მხოლოდ ის იცვლება, რჩება თუ არა ასლი: ფაილებს შემდეგი სინქრონიზაცია თვითონ ასწორებს
    if (on && !isOn()) {
      const readers = (await Drive.members()).filter((p) => p.role === 'reader' && p.emailAddress);
      await setRoles((roleOf) => {
        for (const p of readers) {
          dropRole(roleOf, p.emailAddress);
          roleOf[p.emailAddress.toLowerCase()] = D().VIEW_ROLE;
        }
      });
      await SecureFiles.plan(sideIds(), 'convert');
    }
    await LocalStore.kv.put(switchKey(), { on }, 'ubnebi-secure');
    await Devices.setMode(on, stay);
    const res = await Sync.push();
    if (res.status !== 'pushed') return res;
    try {
      if (!(await finishSwitch()) && (await LocalStore.kv.get(switchKey()))) throw new Error(_t('სცადეთ ცოტა ხანში'));
    } catch (e) {
      log(`switch is not finished yet: ${e.message}`);
      return { ...res, unfinished: e.message };
    }
    return res;
  }
  /** ბოლო ასლი აღარავის აქვს (ან მფლობელმა სარეზერვო ფაილი აღადგინა): კრება ამ მოწყობილობის მონაცემით გრძელდება. */
  async function takeOver() {
    if (!Devices.view.keeper || !['ok', 'changed'].includes(Devices.view.state)) throw new Error(_t('ეს მხოლოდ იმ მოწყობილობას შეუძლია, რომელზეც აღდგენის ფურცელი მომზადდა'));
    const meta = await Drive.db.meta();
    if (!meta) throw new Error(_t('კრების ფაილი ვერ წაიკითხა'));
    await readFile(meta);
    if (Devices.view.state === 'changed') await Devices.keepList(); // ფაილში სხვისი სიაა: ჩვენი რჩება
    const p = meta.appProperties || {};
    const st = (seen.env && seen.env.stamp) || {};
    const wid = st.wid || p.wid || window.Ubnebi.domain.makeCtx().uuid();
    const base = await baseHere();
    await LocalStore.sync.atomic(async () => {
      // რაზეც ეს მოწყობილობა რეალურად დგას, ის წერია ისტორიაში: ვისაც უფრო ახალი აქვს, ამით ხვდება და თავისას ურწყამს (fork)
      if (base && base.wid) {
        await LocalStore.sync.replace(LocalStore.data, { dirty: true });
        await LocalStore.sync.noteRemote(sigFor(wid));
      } else await LocalStore.sync.continueFrom(folderId(), { rev: Number(p.rev || st.rev || 0), wid, sig: sigFor(wid) });
    });
    if (!seen.env || p.wid !== wid) headRid = null;
    const res = await Sync.push();
    // სტენდი და ანგარიშებიც ამ მოწყობილობის ასლით გრძელდება, ოღონდ მხოლოდ ის ფაილები, რომელთა ახალი ასლი ვერ მოვიდა
    for (let i = 0; res.status === 'pushed' && i < 2; i++) {
      await SecureFiles.plan(sideIds(), 'force');
      const why = await syncSides();
      await SecureFiles.plan(sideIds(), null);
      if (!why) break;
    }
    return res;
  }

  function wrap(r) {
    if (!r || r !== Drive.remote) return r;
    inner = r;
    seen = fetched = null;
    repairs = 0;
    status = { on: false };
    // გახსნისთანავე ვიცით, დაშიფრულია თუ არა კრება, ინტერნეტის გარეშეც
    Devices.pinned().then(() => isOn() && setStatus({}), () => {});
    const pack = SecurePack.wrap(r);
    return new Proxy(r, {
      get(t, k) {
        if (k in pack) return pack[k];
        if (k === 'head') return head;
        if (k === 'fetch') return fetchCopy;
        if (k === 'store') return storeCopy;
        if (k === 'verify') return verify;
        if (k === 'after') return after;
        return t[k];
      },
    });
  }

  window.Secure = {
    keepStale,
    wrap, putHeader, takeOver, finishSwitch,
    turnOn: (o) => change(true, o),
    turnOff: (o) => change(false, o),
    get on() {
      return isOn();
    },
    get status() {
      return status;
    },
    onChange: (fn) => listeners.add(fn),
  };
})();
