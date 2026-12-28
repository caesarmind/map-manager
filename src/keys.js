/* „დაცული შენახვის“ გასაღებები (docs/device-storage-plan.md, ეტაპი 1): მოწყობილობის გასაღებები, დადასტურება, სარეზერვო ფაილი.
 * სუფთა ლოგიკა WebCrypto-ზე, ბრაუზერშიც და Node-შიც. შენახვა — public/devices.js.
 *
 * სია კრების მონაცემებშია (settings.devices):
 *   { root, mode?: { on, owner, at, was?, sig }, list: { [id]: { id, name, email, solo?, box, sign, root, at, sig, ok: { [ვინ]: { at, approver, sig } }, off: { [ვინ]: { at, sig } } } } }
 *   root — მფლობელის ხელმოწერის საჯარო გასაღები; box / sign — მოწყობილობის საჯარო გასაღებები; id — მათი ანაბეჭდი;
 *   ვინ — 'root' ან დამდასტურებელი მოწყობილობის id;
 *   mode — რომელი მეთოდით ინახება კრება (on: დაშიფრული) და ვისია ის (owner — ელფოსტა; was — ყოფილი მფლობელები); ხელს root აწერს.
 *     keep — დაშიფრული ასლი Drive-ზე რჩება; paper: { box, seal } — აღდგენის ფურცლის გასაღები: ასლი box-ისთვისაც იკეტება, seal კი
 *     (მფლობელისა და box-ის საიდუმლო) მხოლოდ ფურცლის კოდით იხსნება.
 *   code: { n, at, sig } — დადასტურების რიცხვის სიგრძე (6, 8 ან 12), ხელს root აწერს.
 *   solo — ამ მოწყობილობას კრება არ აქვს, მხოლოდ სტენდის ან ანგარიშების ფაილი (ბმულით მოწვეული).
 * ფაილში ჩაწერილს არავინ ენდობა: ყოველ ჩანაწერს ხელმოწერა აქვს და მოწმდება იმ root-ით, რომელიც ამ მოწყობილობამ
 * დადასტურებისას დაიმახსოვრა. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(globalThis);
  else (root.Ubnebi = root.Ubnebi || {}).keys = factory(root);
})(typeof self !== 'undefined' ? self : this, function (env) {
  'use strict';

  const subtle = () => {
    const c = env.crypto && env.crypto.subtle;
    if (!c) throw new Error('WebCrypto is not available');
    return c;
  };
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const EC = { name: 'ECDSA', namedCurve: 'P-256' };
  const SIGN = { name: 'ECDSA', hash: 'SHA-256' };
  const DH = { name: 'ECDH', namedCurve: 'P-256' };
  const NUMBER_ROUNDS = 600000;
  const MAX = 300; // ამდენზე მეტი ჩანაწერი სიაში არ ემატება

  function toB64(buf) {
    const b = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64(s) {
    const t = atob(String(s).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i);
    return out;
  }
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  /** ხელმოწერის ტექსტი: დანიშნულება პირველია, რომ ერთი სახის ხელმოწერა მეორედ არ გამოდგეს. */
  const text = (...parts) => enc.encode(JSON.stringify(['ubnebi-1', ...parts]));

  /* ---------- გასაღებები ---------- */
  const sign = async (key, bytes) => toB64(await subtle().sign(SIGN, key, bytes));
  async function verify(pub, bytes, sig) {
    try {
      const key = await subtle().importKey('raw', fromB64(pub), EC, false, ['verify']);
      return await subtle().verify(SIGN, key, fromB64(sig), bytes);
    } catch (e) {
      return false; // დაზიანებული გასაღები ან ხელმოწერა
    }
  }
  const idOf = async (box, signPub) => toB64(await subtle().digest('SHA-256', text('id', box, signPub))).slice(0, 22);

  /** ახალი მოწყობილობა. საიდუმლო გასაღებების ამოღება შეუძლებელია (extractable: false) — მხოლოდ გამოყენება. */
  async function device() {
    const box = await subtle().generateKey(DH, false, ['deriveBits']);
    const sg = await subtle().generateKey(EC, false, ['sign', 'verify']);
    const boxPub = toB64(await subtle().exportKey('raw', box.publicKey));
    const signPub = toB64(await subtle().exportKey('raw', sg.publicKey));
    return { id: await idOf(boxPub, signPub), box: boxPub, sign: signPub, boxKey: box.privateKey, signKey: sg.privateKey };
  }

  const PKCS = (raw, extractable) => subtle().importKey('pkcs8', raw, EC, extractable, ['sign']);
  /** მფლობელის ხელმოწერის გასაღები: secret მხოლოდ სარეზერვო ფაილში ჩასაწერად, key — ამოუღებელი. */
  async function ownerKey() {
    const p = await subtle().generateKey(EC, true, ['sign', 'verify']);
    const secret = new Uint8Array(await subtle().exportKey('pkcs8', p.privateKey));
    return { pub: toB64(await subtle().exportKey('raw', p.publicKey)), secret, key: await PKCS(secret, false) };
  }
  async function openOwnerKey(pub, secret) {
    const key = await PKCS(secret, false);
    const probe = text('probe');
    if (!(await verify(pub, probe, await sign(key, probe)))) throw new Error('owner key mismatch');
    return key;
  }

  /* ---------- სია ---------- */
  const reqText = (d) => text('request', d.id, d.box, d.sign, d.root, d.email, d.name, d.at, ...(d.solo ? ['solo'] : []));
  const okText = (rootPub, id, o) => text('ok', rootPub, id, !!o.approver, o.at);
  const offText = (rootPub, id, o) => text('off', rootPub, id, o.at);

  async function request(dev, { root: rootPub, email, name, at, solo }) {
    const d = { id: dev.id, box: dev.box, sign: dev.sign, root: rootPub, email: String(email || '').toLowerCase(), name: String(name || '').slice(0, 80), at, ...(solo ? { solo: true } : {}) };
    return { ...d, sig: await sign(dev.signKey, reqText(d)), ok: {}, off: {} };
  }
  const approve = async (key, rootPub, id, { approver = false, at }) => ({ at, approver: !!approver, sig: await sign(key, okText(rootPub, id, { approver, at })) });
  const revoke = async (key, rootPub, id, { at }) => ({ at, sig: await sign(key, offText(rootPub, id, { at })) });

  const hash = async (s) => toB64(await subtle().digest('SHA-256', enc.encode(s)));
  /** ყოფილი მფლობელების სიის ანაბეჭდი: wh — როცა თვითონ სია ადგილზე არ არის (ფაილის თვისებებში, public/secure-files.js). */
  const wasHash = async (m) => (m.was && m.was.length ? hash(JSON.stringify(m.was)) : m.wh || '');
  const modeText = async (rootPub, m) => text('mode', rootPub, m.on, m.owner, m.at, await wasHash(m), ...(m.keep ? ['keep', m.paper.box, m.paper.seal] : []));
  async function mode(key, rootPub, { on, owner, at, was, paper }) {
    const m = { on: !!on, owner: String(owner || '').toLowerCase(), at, ...(was && was.length ? { was: cleanWas(was) } : {}), ...(on && paper ? { keep: true, paper } : {}) };
    return { ...m, sig: await sign(key, await modeText(rootPub, m)) };
  }
  const cleanWas = (l) => (Array.isArray(l) ? l : []).filter((x) => isObj(x) && typeof x.email === 'string' && x.email.length <= 320 && typeof x.until === 'string' && x.until.length <= 40).slice(-20).map((x) => ({ email: x.email.toLowerCase(), until: x.until }));
  function cleanMode(m) {
    if (!isObj(m) || typeof m.on !== 'boolean' || !['owner', 'at', 'sig'].every((k) => typeof m[k] === 'string' && m[k].length <= 320)) return null;
    const was = cleanWas(m.was);
    const p = m.paper;
    const paper = m.keep === true && isObj(p) && typeof p.box === 'string' && p.box.length <= 120 && typeof p.seal === 'string' && p.seal.length <= 4000 ? { box: p.box, seal: p.seal } : null;
    return { on: m.on, owner: m.owner, at: m.at, ...(was.length ? { was } : typeof m.wh === 'string' && m.wh.length <= 60 ? { wh: m.wh } : {}), ...(paper ? { keep: true, paper } : {}), sig: m.sig };
  }

  /* ---------- აღდგენის ფურცლის გასაღები ---------- */
  const paperId = (box) => `p_${box.slice(-16)}`;
  /** codeKey — ფურცლის კოდის გასაღები, secret — მფლობელის საიდუმლო. */
  async function newPaper(codeKey, secret) {
    const p = await subtle().generateKey(DH, true, ['deriveBits']);
    const boxSecret = toB64(await subtle().exportKey('pkcs8', p.privateKey));
    return { box: toB64(await subtle().exportKey('raw', p.publicKey)), seal: toB64(await seal(codeKey, { secret, boxSecret })) };
  }
  /** { secret, dev } ან null, თუ კოდი სხვა ფურცლისაა. dev-ით unlock ფურცლისთვის ჩაკეტილ ასლს ხსნის. */
  async function openPaper(codeKey, paper) {
    const r = await open(codeKey, fromB64(paper.seal));
    if (!r || !r.meta.secret || !r.meta.boxSecret) return null;
    const boxKey = await subtle().importKey('pkcs8', fromB64(r.meta.boxSecret), DH, false, ['deriveBits']);
    return { secret: r.meta.secret, dev: { id: paperId(paper.box), box: paper.box, boxKey } };
  }

  /* ---------- რიცხვის სიგრძე ---------- */
  const DIGITS = [6, 8, 12];
  const codeText = (rootPub, c) => text('digits', rootPub, c.n, c.at);
  const digits = async (key, rootPub, { n, at }) => ({ n, at, sig: await sign(key, codeText(rootPub, { n, at })) });
  const cleanCode = (c) => (isObj(c) && DIGITS.includes(c.n) && typeof c.at === 'string' && c.at.length <= 40 && typeof c.sig === 'string' && c.sig.length <= 200 ? { n: c.n, at: c.at, sig: c.sig } : null);
  const head = (md, cd) => ({ ...(md ? { mode: md } : {}), ...(cd ? { code: cd } : {}) });

  const cleanMark = (m, extra) => (isObj(m) && typeof m.at === 'string' && typeof m.sig === 'string' ? { at: m.at.slice(0, 40), ...extra(m), sig: m.sig.slice(0, 200) } : null);
  function cleanMarks(raw, extra) {
    const out = {};
    for (const [k, v] of Object.entries(isObj(raw) ? raw : {}).slice(0, 40)) {
      const m = /^[\w-]{4,22}$/.test(k) && cleanMark(v, extra);
      if (m) out[k] = m;
    }
    return out;
  }
  /** ფაილიდან მოსული სია: მხოლოდ მოსალოდნელი ველები. ხელმოწერებს trust ამოწმებს. */
  function clean(raw) {
    if (!isObj(raw) || typeof raw.root !== 'string' || raw.root.length > 120) return null;
    const list = {};
    for (const [id, d] of Object.entries(isObj(raw.list) ? raw.list : {}).slice(0, MAX)) {
      if (!/^[\w-]{22}$/.test(id) || !isObj(d) || d.id !== id) continue;
      if (!['box', 'sign', 'root', 'email', 'name', 'at', 'sig'].every((k) => typeof d[k] === 'string' && d[k].length <= 320)) continue;
      list[id] = { id, box: d.box, sign: d.sign, root: d.root, email: d.email, name: d.name, at: d.at, ...(d.solo === true ? { solo: true } : {}), sig: d.sig, ok: cleanMarks(d.ok, (m) => ({ approver: m.approver === true })), off: cleanMarks(d.off, () => ({})) };
    }
    const md = cleanMode(raw.mode);
    return { root: raw.root, ...head(md, cleanCode(raw.code)), list };
  }

  const laterMarks = (a, b) => {
    const out = { ...a };
    for (const [k, m] of Object.entries(b)) if (!out[k] || m.at >= out[k].at) out[k] = m;
    return out;
  };
  /** ორი ასლის გაერთიანება: არაფერი იშლება, ერთი დამდასტურებლის ორი ნიშნიდან უფრო გვიანდელი რჩება. სხვადასხვა root-ისას რჩება a. */
  function union(a, b) {
    a = clean(a);
    b = clean(b);
    if (!a || !b) return a || b;
    if (a.root !== b.root) return a;
    const list = { ...a.list };
    for (const [id, d] of Object.entries(b.list)) {
      const had = list[id];
      if (had) list[id] = { ...had, ok: laterMarks(had.ok, d.ok), off: laterMarks(had.off, d.off) };
      else if (Object.keys(list).length < MAX) list[id] = d;
    }
    const md = a.mode && b.mode ? (b.mode.at > a.mode.at || (b.mode.at === a.mode.at && !a.mode.was) ? b.mode : a.mode) : a.mode || b.mode;
    const cd = a.code && b.code ? (b.code.at > a.code.at ? b.code : a.code) : a.code || b.code;
    return { root: a.root, ...head(md, cd), list };
  }

  /** ყალბი ჩანაწერებისა და ნიშნების გარეშე: გაერთიანებამდე, თორემ ყალბი „უფრო გვიანდელი“ ნიშანი ნამდვილს ჩაანაცვლებდა. */
  async function genuine(raw, rootPub) {
    const reg = clean(raw);
    if (!reg || reg.root !== rootPub) return null;
    const list = {};
    for (const d of Object.values(reg.list)) {
      if (d.root !== rootPub || d.id !== (await idOf(d.box, d.sign)) || !(await verify(d.sign, reqText(d), d.sig))) continue;
      const keep = async (map, textOf) => {
        const out = {};
        for (const [by, m] of Object.entries(map)) {
          const signer = by === 'root' ? rootPub : by !== d.id && reg.list[by] && reg.list[by].sign;
          if (signer && (await verify(signer, textOf(rootPub, d.id, m), m.sig))) out[by] = m;
        }
        return out;
      };
      list[d.id] = { ...d, ok: await keep(d.ok, okText), off: await keep(d.off, offText) };
    }
    const md = reg.mode && (await verify(rootPub, await modeText(rootPub, reg.mode), reg.mode.sig)) ? reg.mode : null;
    const cd = reg.code && (await verify(rootPub, codeText(rootPub, reg.code), reg.code.sig)) ? reg.code : null;
    return { root: rootPub, ...head(md, cd), list };
  }

  /**
   * ვინ არის დადასტურებული, თუ მფლობელის გასაღები rootPub-ია.
   * მფლობელის ხელმოწერა ყოველთვის მოქმედებს; დამდასტურებელი მოწყობილობისა — სანამ თვითონ ძალაშია; ჩვეულებრივი
   * მოწყობილობისა — მხოლოდ იმავე ელფოსტის მოწყობილობებზე. დამდასტურებელს მხოლოდ მფლობელი ნიშნავს.
   * გაუქმებულის მიცემული დადასტურებაც აღარ მოქმედებს.
   * აბრუნებს Map: id → { ok, approver, by, off, oks }; oks — ვისი დადასტურება მოქმედებს.
   */
  async function trust(raw, rootPub) {
    const reg = await genuine(raw, rootPub);
    if (!reg) return new Map();
    const items = Object.values(reg.list).map((d) => ({
      d,
      marks: [
        ...Object.entries(d.ok).map(([by, m]) => ({ kind: 'ok', by, at: m.at, approver: by === 'root' && m.approver })),
        ...Object.entries(d.off).map(([by, m]) => ({ kind: 'off', by, at: m.at, approver: false })),
      ],
    }));
    // თაობებად, მფლობელიდან დაწყებული: ყოველ მოწყობილობას თავისი უფლება უკვე დადგენილ ხელმომწერთა მიხედვით ეძლევა
    const byId = new Map(items.map((x) => [x.d.id, x]));
    const judge = (x, known) => {
      const valid = x.marks.filter((m) => {
        if (m.by === 'root') return true;
        const s = known.get(m.by);
        const by = byId.get(m.by).d;
        // ვისაც კრება არ აქვს, კრების მოწყობილობას ვერ ადასტურებს, თუნდაც ელფოსტა ერთი იყოს
        return !!(s && s.ok && !(by.solo && !x.d.solo) && (s.approver || by.email === x.d.email));
      });
      // გაუქმება იმავე დროის დადასტურებას სჯობს; მფლობელის სიტყვას სხვა ვერ აუქმებს
      const last = (l) => l.reduce((a, m) => (!a || m.at > a.at || (m.at === a.at && m.kind === 'off') ? m : a), null);
      const own = last(valid.filter((m) => m.by === 'root'));
      const best = own && own.kind === 'off' ? own : last(valid);
      const oks = best && best.kind === 'ok' ? valid.filter((m) => m.kind === 'ok').map((m) => m.by) : [];
      return best ? { ok: best.kind === 'ok', approver: !!(best.kind === 'ok' && own && own.approver), by: best.by, off: best.kind === 'off', oks } : { ok: false, approver: false, by: null, off: false, oks };
    };
    let known = new Map();
    for (let i = 0; i <= items.length; i++) {
      const next = new Map(items.map((x) => [x.d.id, judge(x, known)]));
      const same = JSON.stringify([...next]) === JSON.stringify([...known]);
      known = next;
      if (same) return known;
    }
    // წრე (ორი მოწყობილობა ერთმანეთს აუქმებს): ეჭვის შემთხვევაში მხოლოდ მფლობელის ნიშნები
    return new Map(items.map((x) => [x.d.id, judge({ d: x.d, marks: x.marks.filter((m) => m.by === 'root') }, new Map())]));
  }

  /** 12 ციფრი, რომელსაც ორი ადამიანი ზარით ადარებს. მოწყობილობის ორივე გასაღებსაც ფარავს და მფლობელისასაც, ამიტომ
   *  ვერც ერთს შეცვლი შეუმჩნევლად. გამოთვლა განზრახ ნელია: შესატყვისის შერჩევას 10^12 ასეთი გამოთვლა სჭირდება. */
  async function number(d, rootPub) {
    const key = await subtle().importKey('raw', text('number', rootPub, d.box, d.sign, d.email), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('ubnebi-number-1'), iterations: NUMBER_ROUNDS }, key, 128));
    return shown(bits, 12);
  }
  function shown(bits, len) {
    let n = 0n;
    for (const b of bits.subarray(0, 16)) n = (n << 8n) | BigInt(b);
    return String(n % 10n ** BigInt(len)).padStart(len, '0').replace(len === 8 ? /(\d{4})(?=\d)/g : /(\d{3})(?=\d)/g, '$1 ');
  }

  /* ---------- მოკლე რიცხვი (6 ან 8 ციფრი) ----------
     მოკლეს შესატყვისი გასაღების წინასწარ შერჩევა ადვილია, ამიტომ რიცხვში ორივე მხარის შემთხვევითი ნაწილიც შედის და რიგი მკაცრია:
     დამდასტურებელი ჯერ თავის ნაწილს „ლუქავს“ (sasCommit), მერე მოწყობილობა აგზავნის თავისას, ბოლოს დამდასტურებელი ხსნის ლუქს.
     ვერცერთი მხარე და ვერც შუაში მჯდომი თავის ნაწილს სხვისის ნახვის მერე ვეღარ ირჩევს: გამოცნობის ერთი ცდა აქვს მილიონში. */
  const nonce = () => toB64(env.crypto.getRandomValues(new Uint8Array(16)));
  const sasCommit = async (d, rootPub, len, mine) => toB64(await subtle().digest('SHA-256', text('sas-commit', rootPub, d.id, len, mine)));
  async function sas(d, rootPub, len, mine, theirs) {
    const h = await subtle().digest('SHA-256', text('sas', rootPub, d.box, d.sign, d.email, len, mine, theirs));
    return shown(new Uint8Array(h), len);
  }

  /**
   * მფლობელის მოწყობილობა: მისი ელფოსტითაა და მფლობელის გასაღებმა ან მფლობელის სხვა მოწყობილობამ დაადასტურა.
   * დანიშნული დამდასტურებლის სიტყვა აქ არ კმარა, თორემ ის თავის მოწყობილობას მფლობელად აქცევდა.
   * at — როდის გაკეთდა საქმე: ყოფილი მფლობელის ცვლილება გადაცემამდე მფლობელისაა.
   */
  function ownerDevice(reg, trusted, id, at, seen = new Set()) {
    const d = reg && reg.list[id];
    const t = trusted.get(id);
    if (!d || !t || !t.ok || d.solo || !reg.mode || seen.has(id)) return false;
    const mine = d.email === reg.mode.owner || (!!at && (reg.mode.was || []).some((w) => w.email === d.email && at <= w.until));
    if (!mine) return false;
    seen.add(id);
    return t.oks.some((by) => by === 'root' || (reg.list[by] && reg.list[by].email === d.email && ownerDevice(reg, trusted, by, at, seen)));
  }

  /* ---------- დაშიფრული ასლი ---------- */
  const signText = (key, ...parts) => sign(key, text(...parts));
  const verifyText = (pub, sig, ...parts) => verify(pub, text(...parts), sig);

  async function wrapKey(boxPriv, boxPub, info) {
    const pub = await subtle().importKey('raw', fromB64(boxPub), DH, false, []);
    const shared = await subtle().deriveBits({ name: 'ECDH', public: pub }, boxPriv, 256);
    const raw = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ubnebi-wrap-1'), info }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const ZERO = new Uint8Array(12); // გასაღების ჩამკეტი გასაღები ერთჯერადია (ახალი ephemeral), ამიტომ iv მუდმივია
  /** ტექსტის ჩაკეტვა რამდენიმე მოწყობილობისთვის: ყოველ ჯერზე ახალი გასაღები, თითოეულისთვის ცალკე ჩაკეტილი. */
  async function lock(str, to, ctx) {
    const eph = await subtle().generateKey(DH, false, ['deriveBits']);
    const ephPub = toB64(await subtle().exportKey('raw', eph.publicKey));
    const secret = env.crypto.getRandomValues(new Uint8Array(32));
    const key = await subtle().importKey('raw', secret, 'AES-GCM', false, ['encrypt']);
    const iv = env.crypto.getRandomValues(new Uint8Array(12));
    const body = toB64(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: text('body', ctx) }, key, enc.encode(str)));
    const keys = {};
    for (const d of to) {
      const w = await wrapKey(eph.privateKey, d.box, text('wrap', ephPub, d.box, ctx));
      keys[d.id] = toB64(await subtle().encrypt({ name: 'AES-GCM', iv: ZERO }, w, secret));
    }
    return { eph: ephPub, iv: toB64(iv), keys, body };
  }
  /** null — ამ მოწყობილობისთვის არ არის ან დაზიანებულია. */
  async function unlock(l, dev, ctx) {
    try {
      const w = await wrapKey(dev.boxKey, l.eph, text('wrap', l.eph, dev.box, ctx));
      const secret = await subtle().decrypt({ name: 'AES-GCM', iv: ZERO }, w, fromB64(l.keys[dev.id]));
      const key = await subtle().importKey('raw', secret, 'AES-GCM', false, ['decrypt']);
      return dec.decode(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(l.iv), additionalData: text('body', ctx) }, key, fromB64(l.body)));
    } catch (e) {
      return null;
    }
  }

  /* სურათები (public/secure-pack.js): პაკეტს ერთი შემთხვევითი გასაღები აქვს, თითო სურათი კი ცალკეა დაშიფრული, რომ ცალკე იკითხებოდეს. */
  const newSecret = () => toB64(env.crypto.getRandomValues(new Uint8Array(32)));
  const aesOf = (secret) => subtle().importKey('raw', fromB64(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function lockBytes(secret, bytes, ctx) {
    const iv = env.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: text('bytes', ctx) }, await aesOf(secret), bytes));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    return out;
  }
  async function openBytes(secret, bytes, ctx) {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: text('bytes', ctx) }, await aesOf(secret), bytes.slice(12)));
  }

  /* ---------- აღდგენის ფურცელი და სარეზერვო ფაილი ---------- */
  const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford: I, L, O, U არ არის, რომ ხელით გადაწერისას არ აირიოს
  const checkOf = async (body) => {
    const h = new Uint8Array(await subtle().digest('SHA-256', text('code', body)));
    return ABC[h[0] & 31] + ABC[h[1] & 31];
  };
  const pretty = (s) => s.replace(/(.{4})(?=.)/g, '$1-');
  /** 130 შემთხვევითი ბიტი + 2 საკონტროლო ნიშანი: XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX */
  async function newCode() {
    const body = [...env.crypto.getRandomValues(new Uint8Array(26))].map((b) => ABC[b & 31]).join('');
    return pretty(body + (await checkOf(body)));
  }
  /** აკრეფილი კოდი → სწორი სახით; null — აკლია ან შეცდომაა. */
  async function readCode(typed) {
    const s = String(typed || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (s.length !== 28 || [...s].some((c) => !ABC.includes(c))) return null;
    return (await checkOf(s.slice(0, 26))) === s.slice(26) ? pretty(s) : null;
  }
  async function codeKey(code) {
    const raw = await subtle().importKey('raw', enc.encode(code.replace(/-/g, '')), 'HKDF', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ubnebi-backup-1'), info: new Uint8Array() }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  const MAGIC = enc.encode('UBNEBI1\n');
  /** meta — JSON, files — [{ id, type, bytes }] (სურათები). აბრუნებს Uint8Array-ს: MAGIC + iv + AES-GCM(სიგრძე + JSON + ფაილები). */
  async function seal(key, meta, files = []) {
    const head = enc.encode(JSON.stringify({ meta, files: files.map((f) => ({ id: f.id, type: f.type, size: f.bytes.length })) }));
    const plain = new Uint8Array(4 + head.length + files.reduce((n, f) => n + f.bytes.length, 0));
    new DataView(plain.buffer).setUint32(0, head.length);
    plain.set(head, 4);
    let at = 4 + head.length;
    for (const f of files) {
      plain.set(f.bytes, at);
      at += f.bytes.length;
    }
    const iv = env.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: MAGIC }, key, plain));
    const out = new Uint8Array(MAGIC.length + 12 + ct.length);
    out.set(MAGIC);
    out.set(iv, MAGIC.length);
    out.set(ct, MAGIC.length + 12);
    return out;
  }
  const isSealed = (bytes) => bytes.length > MAGIC.length + 28 && MAGIC.every((b, i) => bytes[i] === b);
  /** null — კოდი სხვა ფაილისაა ან ფაილი დაზიანებულია (AES-GCM ამ ორს არ არჩევს). */
  async function open(key, bytes) {
    if (!isSealed(bytes)) return null;
    let plain;
    try {
      const n = MAGIC.length;
      plain = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: bytes.slice(n, n + 12), additionalData: MAGIC }, key, bytes.slice(n + 12)));
    } catch (e) {
      return null;
    }
    const len = new DataView(plain.buffer).getUint32(0);
    const head = JSON.parse(dec.decode(plain.subarray(4, 4 + len)));
    let at = 4 + len;
    const files = head.files.map((f) => ({ id: f.id, type: f.type, bytes: plain.slice(at, (at += f.size)) }));
    return { meta: head.meta, files };
  }

  return { toB64, fromB64, device, ownerKey, openOwnerKey, request, approve, revoke, mode, clean, union, genuine, trust, ownerDevice, hash, signText, verifyText, lock, unlock, newSecret, lockBytes, openBytes, number, DIGITS, digits, nonce, sasCommit, sas, newPaper, openPaper, paperId, newCode, readCode, codeKey, seal, open, isSealed };
});
