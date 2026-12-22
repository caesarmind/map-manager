/**
 * უბნების მენეჯერი — ახალი წვდომა ბმულის გარეშე (წმინდა ფუნქციები; Node-შიც და ბრაუზერშიც: window.Ubnebi.offers).
 *
 * ვინც პროგრამაში მხოლოდ სტენდის ცხრილით ან ანგარიშებით არის, კრების პარამეტრებს ვერ ხედავს. ამიტომ მფლობელი მოწვევისას
 * ახალ წვდომას იმ ფაილშიც წერს, რომელიც ამ ადამიანს უკვე აქვს (stand.json ან reports.json), და პროგრამა თვითონ სთავაზობს გახსნას.
 *
 *   offers: { at, list: [{ to, kind ('stand' | 'reports' | 'folder'), ids: [ფაილები, პირველი მთავარია], only, name (კრება), label, at }] }
 *
 * to — Drive-ის permission id და არა ელფოსტა: ფაილს სხვებიც კითხულობენ. უფლებას Drive იძლევა, აქ მხოლოდ შეტყობინებაა.
 * წერს მხოლოდ მფლობელი; შერწყმისას მთლიანად უფრო ახალი სია რჩება.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).offers = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const KINDS = ['stand', 'reports', 'folder'];
  const FILE_ID = /^[\w-]{1,200}$/;
  const MAX = 60;
  const DAYS = 90;
  const str = (v, max) => (v == null ? '' : String(v).trim().slice(0, max));

  function cleanOne(x) {
    if (!x || typeof x !== 'object' || !KINDS.includes(x.kind) || typeof x.to !== 'string' || !/^\S{1,200}$/.test(x.to)) return null;
    const ids = (Array.isArray(x.ids) ? x.ids : []).filter((id) => typeof id === 'string' && FILE_ID.test(id)).slice(0, 100);
    if (!ids.length) return null;
    return { to: x.to, kind: x.kind, ids, only: x.only === true, name: str(x.name, 120), label: str(x.label, 200), at: str(x.at, 40) };
  }
  /** null — სია არ არის (ძველი ფაილი ან არავინ მოუწვევიათ ასე). */
  function clean(o) {
    if (!o || typeof o !== 'object' || typeof o.at !== 'string' || !o.at) return null;
    return { at: str(o.at, 40), list: (Array.isArray(o.list) ? o.list : []).map(cleanOne).filter(Boolean).slice(-MAX) };
  }
  const later = (a, b) => (!a ? b || null : !b || a.at > b.at ? a : b);
  /** სიის ახალი დრო წინაზე ყოველთვის გვიანია, თუნდაც ამ მოწყობილობის საათი ჩამორჩებოდეს. */
  const stamp = (o, now) => (o && o.at >= now ? new Date(Date.parse(o.at) + 1).toISOString() : now);
  /** ერთ ადამიანს თითო სახის წვდომაზე ერთი ჩანაწერი აქვს: ახალი ძველს ცვლის. */
  function put(o, offer, now) {
    const old = clean(o);
    const cutoff = new Date(Date.parse(now) - DAYS * 86400000).toISOString();
    const rest = old ? old.list.filter((x) => x.at > cutoff && !(x.to === offer.to && x.kind === offer.kind)) : [];
    const at = stamp(old, now);
    return clean({ at, list: [...rest, { ...offer, at }] });
  }
  /** წვდომა მოიხსნა: შეთავაზებაც ქრება. იგივე ობიექტი ბრუნდება, თუ ამ ადამიანზე არაფერი ეწერა. */
  function drop(o, to, now) {
    const old = clean(o);
    if (!old || !old.list.some((x) => x.to === to)) return o || null;
    return { at: stamp(old, now), list: old.list.filter((x) => x.to !== to) };
  }
  /** ამ ადამიანის შეთავაზებები რამდენიმე ფაილიდან: თითო სახეზე უახლესი. */
  function forMe(all, to) {
    const out = new Map();
    for (const x of all.flatMap((o) => (o && o.list) || [])) {
      if (x.to !== to) continue;
      const had = out.get(x.kind);
      if (!had || x.at > had.at) out.set(x.kind, x);
    }
    return [...out.values()];
  }
  return { clean, later, put, drop, forMe };
});
