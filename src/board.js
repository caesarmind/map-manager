/**
 * უბნების მენეჯერი — საერთო „ცხრილები“ იმათთვის, ვისაც კრების საქაღალდე არ აქვს (წმინდა ფუნქციები; window.Ubnebi.board).
 *
 * სტენდის პასუხისმგებელი მხოლოდ stand.json-ს კითხულობს, ჯგუფის ზედამხედველი — მხოლოდ reports.json-სა და თავის ჯგუფს.
 * ამიტომ დამტკიცებული ცხრილები და ჯგუფების სია ამ ორ ფაილშიც იწერება: ახალი ფაილის მონიშვნა არავის უწევს.
 *
 *   board: { rev, midweek, meetings, cleaning, finance: { items } (როგორც settings.approved*),
 *            groups: [{ id, name, times: [{ weekday, time }], overseer, people: [სახელი] }],
 *            push: კრების კოდი შეტყობინებებისთვის (settings.push),
 *            standRev, stand: [stand.json → approved] (მხოლოდ reports.json-ში) }
 *
 * rev — კრების მონაცემების ვერსია, საიდანაც ასლი აიგო; standRev — stand.json-ისა. ორი მოწყობილობის ასლიდან თითო ნაწილი
 * უფრო ახალი ვერსიიდან რჩება, ამიტომ ჩამორჩენილი მოწყობილობა ახალს ვერ გადაფარავს.
 * ტელეფონები, ელფოსტები, შენიშვნები და დაუმტკიცებელი განრიგი აქ არ ხვდება.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./domain'));
  else (root.Ubnebi = root.Ubnebi || {}).board = factory(root.Ubnebi.domain);
})(typeof self !== 'undefined' ? self : this, function (domain) {
  'use strict';
  const KINDS = ['midweek', 'meetings', 'cleaning', 'finance'];
  const KEY = { midweek: 'approvedMidweek', meetings: 'approvedMeetings', cleaning: 'approvedCleaning', finance: 'approvedFinance' };
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max) => (v == null ? '' : String(v).trim().slice(0, max));
  const rev = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
  const list = (v) => (Array.isArray(v) ? v : []).filter(isObj);

  function cleanGroup(g) {
    const name = str(g.name, 60);
    if (!name) return null;
    return {
      id: str(g.id, 200),
      name,
      times: list(g.times).filter((t) => t.weekday >= 1 && t.weekday <= 7 && /^\d\d:\d\d$/.test(t.time)).slice(0, 7).map((t) => ({ weekday: Number(t.weekday), time: t.time })),
      overseer: str(g.overseer, 120),
      people: (Array.isArray(g.people) ? g.people : []).filter((n) => typeof n === 'string').map((n) => str(n, 120)).filter(Boolean).slice(0, 300),
    };
  }

  /** ფაილიდან წაკითხული. null — ფაილში საერთო ცხრილები ჯერ არ წერია. სტენდის ნაწილს გამოყენებისას stand.normalize ამოწმებს. */
  function clean(x) {
    if (!isObj(x)) return null;
    const out = { rev: rev(x.rev) };
    for (const k of KINDS) out[k] = domain.cleanApproved(k, x[k]) || { items: [] };
    out.groups = list(x.groups).map(cleanGroup).filter(Boolean).slice(0, 60);
    if (/^[\w-]{43}$/.test(String(x.push))) out.push = x.push;
    out.standRev = rev(x.standRev);
    out.stand = list(x.stand).slice(-24);
    return out.rev || out.standRev ? out : null;
  }

  /** ჯგუფების სია: სახელი, დრო, ზედამხედველი და ვინ არის. groups — stand.groupBoard-ის შედეგი (დალაგებული). */
  const groupsOf = (board, groups, members) => {
    const over = new Map((groups || []).map((g) => [g.id, g.overseerId]));
    const name = new Map((members || []).map((m) => [m.id, m.name]));
    return (board || []).filter((g) => g.id).map((g) => ({ id: g.id, name: g.name, times: g.times || [], overseer: name.get(over.get(g.id)) || '', people: g.members.map((m) => m.name) }));
  };

  /** კრების მონაცემებიდან. groupBoard — stand.groupBoard. დამმტკიცებლის ელფოსტის ნაცვლად სახელი იწერება. */
  function from(data, groupBoard) {
    const s = data.settings;
    const out = { rev: data.rev, push: s.push, groups: groupsOf(groupBoard(s.groups, data.members), s.groups, data.members) };
    for (const k of KINDS) out[k] = { items: ((s[KEY[k]] || {}).items || []).map((x) => ({ ...x, by: domain.nameOf(s, x.by) || '' })) };
    return clean(out);
  }
  /** სტენდის დამტკიცებული ცხრილები reports.json-ისთვის. name(ელფოსტა) → სახელი */
  const fromStand = (approved, standRev, name) => clean({ standRev, stand: approved.map((x) => ({ ...x, by: name(x.by) || '' })) });

  const main = ({ midweek, meetings, cleaning, finance, groups, push }) => ({ midweek, meetings, cleaning, finance, groups, push });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** თითო ნაწილი უფრო ახალი ვერსიიდან. იგივე შიგთავსი ახალ ვერსიად არ ითვლება, თორემ ფაილი ყოველ ჯერზე თავიდან ჩაიწერებოდა. */
  function later(a, b) {
    if (!a || !b) return a || b || null;
    const top = b.rev > a.rev && !same(main(a), main(b)) ? b : a;
    const stand = b.standRev > a.standRev && !same(a.stand, b.stand) ? b : a;
    return clean({ ...main(top), rev: top.rev, standRev: stand.standRev, stand: stand.stand });
  }

  return { KINDS, KEY, clean, from, fromStand, groupsOf, later };
});
