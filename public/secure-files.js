/* კრების მენეჯერი — დაშიფრული სტენდი და ანგარიშები Drive-ზე (window.SecureFiles). გეგმა — docs/device-storage-plan.md.
 *
 * Drive.stand-ისა და Drive.reports-ის head / fetch / store / create / share აქ იცვლება: ჩვეულებრივ კრებაში ყველაფერი ძველებურადაა,
 * დაშიფრულში კი ფაილს იგივე გარსი აქვს, რაც db.json-ს (public/secure.js): { schemaVersion, rev, wid, secure: { stamp, devices, until, by, lock? } }.
 * განსხვავება: აქ ავტორების ჯაჭვი არ არის. ვის რა ფაილი აქვს, Drive წყვეტს, ხელმოწერა კი ამტკიცებს, რომ ფაილი დადასტურებულმა მოწყობილობამ შექმნა.
 *
 * ვინ იღებს: სტენდს — კრების ყველა დადასტურებული მოწყობილობა და ისინიც, ვინც ფაილში „მივიღე“ ან „ვითხოვ“ დატოვა (ბმულით მოწვეული);
 * ანგარიშებს — მხოლოდ ისინი, ვინც ნიშანი დატოვა, მფლობელის მოწყობილობიდან კი ყველა, ვისაც ეს ფაილი Drive-ზე აქვს გაზიარებული.
 *
 * head() დამატებით აბრუნებს: wait — ახალი ასლი ჯერ ვერ მივიღეთ (მაღაზიამ არაფერი უნდა დაწეროს); push — ფაილი თავიდან უნდა
 * ჩაიწეროს, თუნდაც არაფერი შეცვლილიყო (მეთოდი შეიცვალა); force — დაშორებულს ნუ ელოდები, ამ მოწყობილობის ასლი დადე. */
(function () {
  'use strict';
  if (window.UBNEBI_MODE === 'server') return;

  const S = window.Ubnebi.secure;
  const K = window.Ubnebi.keys;
  const TTL = 24 * 60 * 60 * 1000;
  const REPAIRS = 3;
  const STALE = 10;
  const ACKS = 18; // ფაილს 30 თვისება ეტევა: აქ დანარჩენი მეთოდის ნიშნებსაც სჭირდება
  const MODE = { m_on: 'on', m_owner: 'owner', m_at: 'at', m_wh: 'wh', m_sig: 'sig' };
  const now = () => new Date().toISOString();
  const log = (m) => window.Diag && Diag.log('secure', m);
  const canon = (e) => window.Ubnebi.domain.canonEmail(e || '');
  const ackKey = (id) => `a_${id.slice(0, 16)}`;
  const ridOf = (m) => m.headRevisionId || m.md5Checksum || null;
  const sigFor = (wid) => `w:${wid}`;
  const isOwner = () => !!Drive.state.folder && Drive.state.folder.role === 'owner' && !Devices.solo();
  const raw = { stand: { ...Drive.stand }, reports: { ...Drive.reports } };

  const kinds = new Map(); // ფაილის id → 'stand' | 'reports'
  const seen = new Map(); // id → { rid, env }: ბოლოს წაკითხული გარსი
  const heads = new Map(); // id → ბოლო head: { rid, wid, enc, meta, body? }
  const repairs = new Map();
  const fresh = new Set(); // ახლახან დადასტურებული მოწყობილობები: მათ ასლი მოთხოვნის გარეშე ედებათ
  let current = null; // რომელი ფაილის სიით მოვიდა ბოლო მოთხოვნა (putHeader-ისთვის)

  /* ---------- ამ მოწყობილობის ასლი ----------
     cur — ბოლო ნამდვილი ასლი; next — ატვირთვის წინ ჩაწერილი: თუ აპი ატვირთვის მერე მაშინვე დაიხურა, ასლი მაინც აქ არის. */
  const kv = (id) => `sec:${id}`;
  const load = async (id) => (await LocalStore.kv.get(kv(id))) || {};
  const put = (id, v) => LocalStore.kv.put(kv(id), v, 'ubnebi-secure');
  async function held(id, wid) {
    const c = await load(id);
    if (c.next && c.next.stamp.wid === wid) {
      await put(id, { cur: c.next });
      return c.next;
    }
    return c.cur || null;
  }

  /* რომელ ფაილებს აქცევს ეს მოწყობილობა დაშიფრულად, ან სად აგრძელებს თავისი ასლით: { id: 'convert' | 'force' } */
  const planKey = () => `sec-plan:${Drive.state.folder ? Drive.state.folder.id : 'solo'}`;
  const plans = async () => (await LocalStore.kv.get(planKey())) || {};
  async function plan(ids, what) {
    const p = await plans();
    for (const id of ids.filter(Boolean)) {
      if (what) p[id] = what;
      else delete p[id];
    }
    await LocalStore.kv.put(planKey(), p, 'ubnebi-secure');
  }

  /* ---------- ფაილი ---------- */
  async function readEnv(m) {
    const had = seen.get(m.id);
    if (had && had.rid === ridOf(m)) return had.env;
    const file = await Drive.files.read(m.id);
    const env = (file && file.secure && file.secure.stamp && file.secure) || null;
    seen.set(m.id, { rid: ridOf(m), env });
    return env;
  }
  /** შიგთავსის ჩაწერა, თუ წაკითხვის მერე არავის შეუცვლია. */
  async function writeEnv(id, env, props) {
    const m = await Drive.files.meta(id);
    const kind = kinds.get(id);
    if (!m || ridOf(m) !== (seen.get(id) || {}).rid) throw new raw[kind].Conflict();
    const { rev, wid } = env.stamp;
    const saved = await Drive.files.write(id, { schemaVersion: S.SCHEMA, rev, wid, secure: env }, { rev: String(rev), wid, sec: '1', ...(props || {}) }, kind);
    seen.set(id, { rid: ridOf(saved), env });
    return saved;
  }
  async function mark(m, value) {
    const key = ackKey(Devices.me().id);
    const p = m.appProperties || {};
    if (p[key] === value) return;
    if (p[key] === undefined && Object.keys(p).filter((k) => k.startsWith('a_')).length >= ACKS) return;
    await Drive.files.props(m.id, { [key]: value });
    m.appProperties = { ...p, [key]: value };
  }
  const modeOf = (p) => (p.m_sig ? { on: p.m_on === '1', owner: p.m_owner || '', at: p.m_at || '', wh: p.m_wh || '', sig: p.m_sig } : null);
  async function modeProps() {
    const m = Devices.mode();
    if (!m) return {};
    return { m_on: m.on ? '1' : '0', m_owner: m.owner, m_at: m.at, m_wh: m.was ? await K.hash(JSON.stringify(m.was)) : m.wh || null, m_sig: m.sig };
  }
  const noMode = (p) => Object.fromEntries(Object.keys(MODE).filter((k) => p[k] !== undefined).map((k) => [k, null]));

  /** ვის ედება ასლი. sure — მფლობელი Drive-ის უფლებებსაც ამოწმებს (ერთი ზედმეტი მოთხოვნა). */
  async function recipients(id, p, sure) {
    const all = Devices.approved();
    const me = Devices.me().id;
    const asked = (d) => p[ackKey(d.id)] !== undefined;
    const base = (d) => d.id === me || (kinds.get(id) === 'stand' && !d.solo);
    if (sure && isOwner()) {
      const allowed = new Set((await raw[kinds.get(id)].people(id)).map((x) => canon(x.emailAddress)));
      allowed.add(canon(Drive.state.email));
      return all.filter((d) => base(d) || allowed.has(canon(d.email)));
    }
    return all.filter((d) => base(d) || asked(d));
  }
  async function deposit(id, copy, p) {
    const me = Devices.me();
    const to = await recipients(id, p, true);
    const top = (seen.get(id) || {}).env;
    const env = { stamp: copy.stamp, devices: await Devices.publicList(top && top.devices), by: me.id, until: new Date(Date.now() + TTL).toISOString() };
    const paper = Devices.paper();
    if (paper || to.some((d) => d.id !== me.id)) env.lock = await K.lock(copy.body, paper ? [...to, paper] : to, `${id}:${copy.stamp.wid}`);
    const alive = new Set(to.map((d) => ackKey(d.id)));
    const stale = Object.fromEntries(Object.keys(p).filter((k) => k.startsWith('a_') && !alive.has(k)).map((k) => [k, null]));
    return writeEnv(id, env, { ...stale, ...noMode(p), [ackKey(me.id)]: copy.stamp.wid });
  }
  /** ანგარიშების სარჩევი: ვის რა ეზიარება, იქიდან ირკვევა, ჩაწერა კი (თვისებების გამო) ყველა მოწვეულს შეუძლია. ამიტომ სარჩევს მხოლოდ
      მფლობელისა და ანგარიშების უფლების მქონის ხელმოწერით ვიღებთ. */
  const isIndex = (id) => kinds.get(id) === 'reports' && id === (LocalStore.meta.reports ? LocalStore.meta.reports.fileId : ((LocalStore.data || {}).settings || {}).reportsFileId);
  function mayIndex(dev, at) {
    const who = Devices.who();
    const d = who.reg.list[dev];
    if (!d || d.solo) return false;
    if (Devices.solo()) return true; // კრების როლები აქ არ ჩანს
    return !!K.ownerDevice(who.reg, who.trust, dev, at) || window.Ubnebi.domain.capsOf(LocalStore.data.settings, d.email).includes('reports');
  }
  const fileOk = async (s, id) => (await S.fileOk(s, id, Devices.who())) && (!isIndex(id) || mayIndex(s.by, s.at));
  async function repair(id, copy, p, why) {
    const n = repairs.get(id) || 0;
    if (!copy || n >= REPAIRS) return null;
    const good = await fileOk(copy.stamp, id);
    if (!good && isIndex(id) && !mayIndex(Devices.me().id, now())) return null;
    repairs.set(id, n + 1);
    log(`${why}: the copy of a shared file on Drive is replaced with the last good one`);
    // ავტორი შეიძლება უკვე გათიშულია (მაგ. ძველი მფლობელი წავიდა): მის ხელმოწერას სხვები აღარ მიიღებენ, ამიტომ ჩვენით ვცვლით
    if (good) await deposit(id, copy, p);
    else copy = await renew(id, JSON.parse(copy.body), copy.stamp, p);
    return copy;
  }
  /** ახალი ვერსია ამ მოწყობილობის ხელმოწერით. ჯერ აქ ინახება, მერე ადის. */
  async function renew(id, doc, last, p) {
    const cur = (await load(id)).cur;
    const copy = await S.makeFile({ dev: Devices.keys(), root: Devices.who().root, file: id, doc, wid: window.Ubnebi.domain.makeCtx().uuid(), last, at: now() });
    await put(id, { ...(cur ? { cur } : {}), next: copy });
    await deposit(id, copy, p);
    await put(id, { cur: copy });
    return copy;
  }

  /** მოწყობილობის მოთხოვნა ფაილის თავში (ვისაც კრება არ აქვს, მხოლოდ აქ წერს). */
  async function putHeader(reg) {
    const id = current;
    for (let i = 0; id && i < 3; i++) {
      const m = await Drive.files.meta(id);
      const env = m && (await readEnv(m));
      if (!env) break;
      try {
        await writeEnv(id, { ...env, devices: K.union(env.devices, reg) });
        return;
      } catch (e) {
        if (!(e instanceof raw[kinds.get(id)].Conflict)) throw e;
      }
    }
    throw new Error(_t('ფაილი ამ დროს სხვამ შეცვალა. სცადეთ ცოტა ხანში'));
  }

  /* ---------- მაღაზიებისთვის ---------- */
  async function head(kind, id) {
    let m = await Drive.files.meta(id);
    heads.delete(id);
    if (!m) return null;
    kinds.set(id, kind);
    await Devices.pinned();
    let p = m.appProperties || {};
    const out = (x) => {
      heads.set(id, { rid: ridOf(m), wid: p.wid || null, enc: p.sec === '1', meta: m, body: x.body, wait: x.wait });
      const { body, ...rest } = x;
      return { id, ...rest };
    };
    const good = (c, push) => out({ rev: Math.max(c.stamp.rev, Number(p.rev || 0)), sig: sigFor(c.stamp.wid), body: c.body, ...(push ? { push: true } : {}) });
    const plain = (x) => out({ rev: Number(p.rev || 0), sig: ridOf(m), ...x });
    const wait = async (why) => {
      const what = (await plans())[id];
      return what === 'force' ? out({ rev: Number(p.rev || 0), sig: null, push: true, force: true }) : out({ rev: Number(p.rev || 0), sig: null, wait: why });
    };
    const fixed = async (c, why) => {
      const done = await repair(id, c, p, why);
      if (!done) return null;
      m = await Drive.files.meta(id);
      p = m.appProperties || {};
      return good(done);
    };

    if (p.sec !== '1') {
      const md = modeOf(p);
      if (md) await Devices.noteMode(md);
    }
    // ყველაზე ხშირი: ფაილის ნიშანი იგივეა, რაც ჩვენი ასლისა — შიგთავსი არ იკითხება
    if (p.sec === '1' && Devices.secureOn() && Devices.view.state === 'ok') {
      const c = await held(id, p.wid);
      if (c && c.stamp.wid === p.wid) {
        if (await fileOk(c.stamp, id)) return good(c);
        await readEnv(m);
        return (await fixed(c, 'its author is no longer approved')) || good(c);
      }
    }
    if (p.sec !== '1' && !Devices.secureOn()) return plain();

    let env = p.sec === '1' ? await readEnv(m) : null;
    if (!env) {
      if (!Devices.secureOn()) return plain();
      // დაშიფრულ კრებაში ღია ფაილი: ან ჯერ არ გადასულა, ან აპის გვერდის ავლით ჩაანაცვლეს
      const c = (await load(id)).cur;
      if (p.sec !== '1') seen.set(id, { rid: ridOf(m), env: null });
      if (c && Devices.view.state === 'ok') return (await fixed(c, 'plain file')) || wait('plain');
      return (await plans())[id] === 'convert' ? plain({ push: true }) : wait('plain');
    }

    current = id;
    await Devices.noteSide(env.devices);
    if ((seen.get(id) || {}).rid !== ridOf(m)) {
      // ჩვენი მოთხოვნა ახლა ჩაიწერა: ფაილს ახალი ვერსია აქვს
      m = (await Drive.files.meta(id)) || m;
      p = m.appProperties || {};
      env = (await readEnv(m)) || env;
    }
    const on = Devices.secureOn();
    const state = on ? Devices.view.state : (await Devices.trustNow()) ? 'ok' : 'locked';
    const st = env.stamp;
    if (state !== 'ok') {
      // დადასტურებისთანავე ასლი უკვე მოთხოვნილი უნდა იყოს
      if (state === 'wait' && !(p[ackKey(Devices.me().id)] || '').startsWith('?')) await mark(m, `?${st.wid}`);
      return wait(state);
    }
    const c = await held(id, st.wid);
    if (!(await fileOk(st, id))) return (await fixed(c, 'damaged copy')) || wait('damaged');
    if (c && c.stamp.wid === st.wid) return good(c, !on);
    if (c && (c.stamp.was.includes(st.wid) || st.rev < c.stamp.rev - STALE)) return (await fixed(c, 'older copy')) || wait('damaged');
    const body = await Devices.unlock(env.lock, `${id}:${st.wid}`);
    if (body === undefined) {
      await mark(m, `?${st.wid}`);
      return wait('missed');
    }
    if (body === null || !(await S.readFile({ stamp: st, body }))) return (await fixed(c, 'damaged copy')) || wait('damaged');
    const got = { stamp: st, body };
    await put(id, { cur: got });
    return good(got, !on);
  }

  async function fetchDoc(kind, id) {
    let h = heads.get(id);
    if (!h) {
      const file = await raw[kind].fetch(id);
      if (!Devices.secureOn() && (!file || !file.secure)) return file;
      await head(kind, id);
      h = heads.get(id);
    }
    heads.set(id, { ...h, used: true });
    if (h && h.body) return JSON.parse(h.body);
    if (h && !h.wait) return raw[kind].fetch(id);
    throw new Error(waitText(h && h.wait));
  }
  /** მაღაზიის გარეშე წაკითხვა (პარამეტრები, მფლობელობის გადაცემა): ყოველთვის უახლესი. */
  async function readDoc(kind, id) {
    const h = heads.get(id);
    if (h && !h.used) return fetchDoc(kind, id);
    heads.delete(id);
    return fetchDoc(kind, id);
  }

  async function store(kind, id, doc, expectedRev) {
    const h = heads.get(id);
    await Devices.pinned();
    const on = Devices.secureOn();
    if (!on && !(h && h.enc)) return raw[kind].store(id, doc, expectedRev);
    const m = await Drive.files.meta(id);
    if (!m) throw new Error(_t('ფაილი ვერ მოიძებნა'));
    const p = m.appProperties || {};
    if (!h || (ridOf(m) !== h.rid && !(h.enc && p.sec === '1' && p.wid === h.wid))) throw new raw[kind].Conflict();
    if (!on) {
      // დაშიფვრა გამოირთო: ღია ფაილი და ნიშნების წაშლა ერთი ჩაწერაა
      const clear = Object.fromEntries(Object.keys(p).filter((k) => k === 'sec' || k === 'wid' || k.startsWith('a_')).map((k) => [k, null]));
      const saved = await Drive.files.write(id, doc, { ...clear, ...(await modeProps()), rev: String(doc.rev) }, kind);
      await put(id, null);
      heads.delete(id);
      return { rev: doc.rev, sig: ridOf(saved) };
    }
    if (Devices.view.state !== 'ok') throw new Error(_t('ამ მოწყობილობას დადასტურება სჭირდება'));
    if (p.sec === '1') await readEnv(m);
    else seen.set(id, { rid: ridOf(m), env: null });
    const { cur } = await load(id);
    const copy = await renew(id, doc, cur && cur.stamp, p);
    if ((await plans())[id]) await plan([id], null);
    heads.delete(id);
    return { rev: doc.rev, sig: sigFor(copy.stamp.wid) };
  }

  /** მფლობელი ახალ ფაილს ქმნის: ჯერ ცარიელს, მონაცემი კი პირველივე ჩაწერაზე დაშიფრული ადის. */
  async function create(kind, args) {
    await Devices.pinned();
    if (!Devices.secureOn()) return raw[kind].create(...args);
    const id = await raw[kind].create(...args.slice(0, -1), { rev: 0 });
    await plan([id], 'convert');
    return id;
  }

  /* ---------- სინქრონიზაციის მერე: „მივიღე“, თავიდან დადება, წაშლა ----------
     sig — რა შეინახა მაღაზიამ. ჩავარდნა სინქრონიზაციას არ აჩერებს. */
  async function after(id, sig) {
    try {
      await settle(id, sig);
    } catch (e) {
      log(e.message || String(e));
    }
  }
  async function settle(id, sig) {
    if (!Devices.secureOn() || Devices.view.state !== 'ok') return;
    const c = (await load(id)).cur;
    if (!c || sig !== sigFor(c.stamp.wid)) return;
    const { wid } = c.stamp;
    const h = heads.get(id);
    const m = h && h.meta ? h.meta : await Drive.files.meta(id);
    if (!m) return;
    const p = m.appProperties || {};
    let env = await readEnv(m);
    if (!env || env.stamp.wid !== wid) {
      if (p.wid === wid) await repair(id, c, p, 'content does not match its mark');
      return;
    }
    current = id;
    await Devices.noteSide(env.devices);
    env = seen.get(id).env;
    if (Devices.view.state !== 'ok') return;
    await mark(m, wid);

    const me = Devices.me();
    const ackOf = (d) => (m.appProperties || {})[ackKey(d.id)];
    const inFile = (d) => !!(env.lock && env.lock.keys && env.lock.keys[d.id]);
    const light = (await recipients(id, m.appProperties || {})).filter((d) => d.id !== me.id);
    const others = [...light, ...Devices.approved().filter((d) => d.id !== me.id && inFile(d) && !light.some((x) => x.id === d.id))];
    const left = others.filter((d) => ackOf(d) !== wid);
    const until = Date.parse(env.until);
    const expired = !(until > Date.now()) || until > Date.now() + 2 * TTL;
    const list = await Devices.publicList(env.devices);
    let need = left.some((d) => !inFile(d) && (ackOf(d) === `?${wid}` || env.lock || (ackOf(d) || '').startsWith('?')));
    if (!need && fresh.size && isOwner()) need = (await recipients(id, m.appProperties || {}, true)).some((d) => fresh.has(d.id) && d.id !== me.id && ackOf(d) !== wid && !inFile(d));
    const stays = Devices.keep();
    if (stays && !need) {
      // ასლი რჩება: უნდა იხსნებოდეს ფურცლითაც და გათიშულმა ვეღარ უნდა წაიკითხოს. ვის ეკუთვნის, აქ არ ვწყვეტთ (recipients)
      const keys = (env.lock && env.lock.keys) || {};
      const known = new Set([...Devices.approved(), Devices.paper()].map((d) => d.id));
      need = !keys[Devices.paper().id] || Object.keys(keys).some((k) => !known.has(k)) || light.some((d) => !keys[d.id]);
    }

    if (need) await deposit(id, c, m.appProperties || {});
    else if (!stays && env.lock && (!left.length || (expired && !left.some((d) => ackOf(d) === `?${wid}`))) && (env.by === me.id || isOwner() || expired)) {
      const { lock, ...rest } = env;
      await writeEnv(id, { ...rest, devices: list });
    } else if (JSON.stringify(list) !== JSON.stringify(K.clean(env.devices))) await writeEnv(id, { ...env, devices: list });
    heads.delete(id);
    if (isOwner()) await Drive.files.dropOld(id);
  }

  function waitText(s) {
    return (
      {
        missed: _t('ახალი ცვლილებები მოთხოვნილია. მოვა, როცა ვინმე, ვისაც ისინი უკვე აქვს, აპს გახსნის'),
        damaged: _t('ფაილი Drive-ზე დაზიანებულია. ის გასწორდება, როცა აპს გახსნის ვინმე, ვისაც ბოლო ასლი აქვს'),
        plain: _t('ფაილი Drive-ზე ღიად დევს და არ მივიღეთ. ის გასწორდება, როცა აპს მფლობელი გახსნის'),
        changed: _t('მოწყობილობების სია სხვა გასაღებითაა შექმნილი. ჯერ დაურეკეთ კრების მფლობელს'),
        revoked: _t('ამ მოწყობილობის დადასტურება გაუქმებულია. თუ ეს შეცდომაა, დაურეკეთ კრების მფლობელს.'),
      }[s] || _t('ამ მოწყობილობას დადასტურება სჭირდება')
    );
  }

  for (const kind of ['stand', 'reports']) {
    Object.assign(Drive[kind], {
      head: (id) => head(kind, id),
      fetch: (id) => readDoc(kind, id),
      store: (id, doc, rev) => store(kind, id, doc, rev),
      create: (...args) => create(kind, args),
    });
  }
  // „მივიღე“ ფაილის თვისებებში იწერება, ამიტომ დაშიფრულ კრებაში სარჩევსაც ჩაწერის უფლება სჭირდება
  Drive.reports.share = (id, email, role, ...rest) => raw.reports.share(id, email, Devices.secureOn() ? 'writer' : role, ...rest);

  window.SecureFiles = {
    /** ფაილი, საიდანაც ეს მოწყობილობა სიას იღებს (ვისაც კრება არ აქვს). */
    get current() {
      return current;
    },
    putHeader,
    after,
    plan,
    waitText,
    /** ახლახან დადასტურებული მოწყობილობები: ანგარიშების ასლი მათაც უნდა დაედოთ, თუ ფაილი Drive-ზე აქვთ. */
    welcome: (ids) => ids.forEach((id) => fresh.add(id)),
    /** სარჩევის უფლება მეთოდის მიხედვით: დაშიფრულში ყველას ჩაწერა, ჩვეულებრივში მხოლოდ როლით. keep(email) — ჩაწერა რჩება. */
    async indexRoles(id, on, keep) {
      for (const x of await raw.reports.people(id)) {
        const role = on || keep(x.emailAddress || '') ? 'writer' : 'reader';
        if (x.role !== role && x.role !== 'owner') await Drive.setFileRole(id, x.id, role);
      }
    },
  };
})();
