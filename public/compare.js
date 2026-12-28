/* კრების მენეჯერი — მოკლე რიცხვის (6 ან 8 ციფრი) შედარება ორ მოწყობილობას შორის (window.Compare). კრიპტოგრაფია და ახსნა — src/keys.js
 * (sasCommit, sas), გეგმა — docs/device-storage-plan.md. 12-ნიშნა რიცხვს ეს არ სჭირდება: ის გასაღებებიდან ითვლება (K.number).
 *
 * შეტყობინებები ფაილის ორ თვისებაშია; შიგთავსს არ ეხება და ახალ ვერსიას არ ქმნის:
 *   va (დამდასტურებელი): „<სიგრძე>.<მოწყობილობა>.<ლუქი>“, მერე იგივე და „.<ჩვენი ნაწილი>“;
 *   vd (ახალი მოწყობილობა): „<მოწყობილობა>.<ლუქის დასაწყისი>.<მისი ნაწილი>“.
 * წესები, რომლებზეც უსაფრთხოება დგას: დამდასტურებელი თავის ნაწილს მხოლოდ მას მერე ხსნის, რაც მოწყობილობისა მიიღო, და მიღებულს აღარ ცვლის;
 * მოწყობილობა უკვე გახსნილ ლუქს არ პასუხობს, და თავისით მხოლოდ MAX გაცვლას ასრულებს, რომ ვინმემ რიცხვი ბევრი ცდით ვერ დაამთხვიოს. */
(function () {
  'use strict';
  if (window.UBNEBI_MODE === 'server') return;

  const K = window.Ubnebi.keys;
  const MAX = 5;
  const AGAIN = 8000; // Drive ჩაწერილს ზოგჯერ დაგვიანებით აჩვენებს: მანამდე თავიდან არ ვწერთ
  const TAKEN = 25000; // სხვა დამდასტურებელი ამ დროს სხვა მოწყობილობას ადარებს
  const short = (id) => id.slice(0, 16);

  /* ფაილი: { get() → თვისებები ან null, put(თვისებები) } */
  const main = { get: async () => ((await Drive.db.meta()) || {}).appProperties || {}, put: (p) => Drive.db.props(p) };
  const side = (id) => ({ get: async () => ((await Drive.files.meta(id)) || {}).appProperties || null, put: (p) => Drive.files.props(id, p) });
  function places(d) {
    if (Devices.solo()) return SecureFiles.current ? [side(SecureFiles.current)] : [];
    if (!d.solo) return [main];
    const s = LocalStore.data.settings;
    const ids = [s.standFileId, s.reportsFileId, ...(s.reportsFileId ? ReportsStore.info.fileIds || [] : [])];
    return [...new Set(ids.filter(Boolean))].map(side);
  }

  /**
   * დამდასტურებლის მხარე. step() ერთხელ ამოწმებს ფაილს და საჭიროს წერს; აბრუნებს რიცხვს, როცა მზადაა, მანამდე null-ს.
   * close() თავის კვალს შლის.
   */
  async function ask(id) {
    const d = Devices.entry(id);
    const root = Devices.root();
    const len = Devices.digits();
    if (!d || len === 12) throw new Error(_t('თავიდან დაიწყეთ'));
    const mine = K.nonce();
    const seal = await K.sasCommit(d, root, len, mine);
    let value = `${len}.${short(id)}.${seal}`;
    let theirs = null;
    let number = null;
    let closed = false;
    let list = places(d).map((f) => ({ f, wrote: 0 }));
    const write = async (x) => {
      if (closed) return;
      x.wrote = Date.now();
      await x.f.put({ va: value });
    };
    return {
      async step() {
        for (const x of list) {
          if (closed) break;
          const p = await x.f.get();
          if (!p) continue;
          const [who, which, part] = String(p.vd || '').split('.');
          if (!theirs && x.wrote && who === short(id) && which === short(seal) && /^[\w-]{22}$/.test(part || '')) {
            theirs = part;
            number = await K.sas(d, root, len, mine, theirs);
            value = `${value}.${mine}`;
            list = [x];
            await write(x);
            break;
          }
          if (!x.wrote || (p.va !== value && Date.now() - x.wrote > (p.va ? TAKEN : AGAIN))) await write(x);
        }
        return number;
      },
      async close() {
        closed = true;
        for (const x of list) {
          const p = x.wrote && (await x.f.get().catch(() => null));
          if (p && String(p.va || '').startsWith(`${len}.${short(id)}.${seal}`)) await x.f.put({ va: null, vd: null }).catch(() => {});
        }
      },
    };
  }

  /** ახალი მოწყობილობის მხარე: დადასტურებამდე ერთი ობიექტია და რამდენიმე გაცვლას პასუხობს. */
  function answer() {
    const seen = new Map(); // ლუქი → { part, wrote, number }
    let last = null; // ბოლო რიცხვი; done — დამდასტურებელმა ფანჯარა უკვე დახურა
    return {
      /** აბრუნებს { number, done, full }: full — თავისით მეტს აღარ პასუხობს. */
      async step() {
        const d = Devices.entry();
        const root = Devices.root();
        const [f] = d ? places(d) : [];
        const p = f && (await f.get());
        if (!p) return { number: last, done: false, full: false };
        const [len, who, seal, part] = String(p.va || '').split('.');
        const n = Number(len);
        if (who !== short(d.id) || !(n === 6 || n === 8) || !/^[\w-]{43}$/.test(seal || '')) return { number: last, done: !!last && !p.va, full: false };
        let s = seen.get(seal);
        if (!s) {
          if (part) return { number: last, done: false, full: false }; // ლუქი უკვე გახსნილია: ჩვენი ნაწილი ამის მერე აღარ უნდა აირჩეს
          if (seen.size >= MAX) return { number: last, done: false, full: true };
          s = { part: K.nonce(), wrote: 0, number: null };
          seen.set(seal, s);
          last = null;
        }
        if (part && s.wrote && !s.number && (await K.sasCommit(d, root, n, part)) === seal) last = s.number = await K.sas(d, root, n, part, s.part);
        const value = `${short(d.id)}.${short(seal)}.${s.part}`;
        if (!s.number && p.vd !== value && Date.now() - s.wrote > AGAIN) {
          await f.put({ vd: value });
          s.wrote = Date.now();
        }
        return { number: last, done: false, full: false };
      },
      /** ადამიანმა თვითონ მოითხოვა კიდევ ერთი ცდა. */
      again() {
        seen.clear();
        last = null;
      },
    };
  }

  window.Compare = { ask, answer };
})();
