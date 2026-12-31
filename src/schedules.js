/**
 * უბნების მენეჯერი — დამტკიცებული ცხრილები (წმინდა ფუნქციები; Node-შიც და ბრაუზერშიც: window.Ubnebi.schedules).
 *
 * პასუხისმგებელი განრიგს თავის გვერდზე ადგენს; „დამტკიცებისას“ პერიოდის ასლი ცალკე ინახება და დანარჩენები მხოლოდ
 * ამ ასლს ხედავენ. მერე შეცვლილი განრიგი სხვებთან მანამ არ ჩანს, სანამ პასუხისმგებელი დამტკიცებულს არ განაახლებს.
 *
 *   settings.approvedMidweek / approvedMeetings = { items: [{ start, end, at, by, weeks }] }
 *   settings.approvedCleaning = { items: [{ start, end, at, by, title, notes, order: [{ id, name }],
 *                                           dates: [{ date, groupId, deep }], skipped: [{ date, note }] }] }
 *   settings.approvedFinance = { items: [{ start, end (თვე), at, by, income, expense, balance }] }   იხ. src/finance.js
 *
 * დალაგების გრაფიკი წესებიდან ითვლება, ამიტომ ასლში მზა თარიღები და სახელები იწერება. გასაღებები ცალ-ცალკეა, რომ
 * თითოეულს თავისი უფლება ჰქონდეს (domain.SETTINGS_KEY_CAP). სტენდის დამტკიცებული ცხრილი stand.json-შია (src/stand.js).
 * ასლის შემოწმება შენახვისას — domain.cleanApproved.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).schedules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY = { midweek: 'approvedMidweek', meetings: 'approvedMeetings', cleaning: 'approvedCleaning', finance: 'approvedFinance' };
  const MAX_ITEMS = 12;

  /** თარიღის რიგით: ორი მოწყობილობის შერწყმის შემდეგ რიგი შეიძლება არეული იყოს. */
  const itemsOf = (cfg) => (cfg && Array.isArray(cfg.items) ? [...cfg.items].sort((a, b) => a.start.localeCompare(b.start)) : []);
  const overlap = (a, b) => a.start <= b.end && b.start <= a.end;

  /** შუა კვირის ან კვირის შეხვედრის პერიოდი → ასლი. M — Ubnebi.midweek ან Ubnebi.meetings. */
  const ofPeriod = (M, p) => ({ start: p.start, end: M.endOf(p), weeks: p.weeks });

  /** დალაგების გრაფიკი (cleaning.plan) → ასლი. label(ჯგუფი) — სტრიქონის სახელი. ცარიელ გრაფიკზე null. */
  function ofCleaning(plan, cfg, label) {
    if (!plan || !plan.dates.length) return null;
    return {
      start: plan.dates[0].date,
      end: plan.end,
      title: (cfg && cfg.title) || '',
      notes: cfg && cfg.notes != null ? cfg.notes : null,
      order: plan.order.map((g) => ({ id: g.id, name: label(g) })),
      dates: plan.dates.map((d) => ({ date: d.date, groupId: d.groupId, deep: !!d.deep })),
      skipped: plan.skipped.map((s) => ({ date: s.date, note: s.note || '' })),
    };
  }

  /** ფინანსების თვე (finance.get) → ასლი; როდის გამოცხადდა, აქ არ წერია. */
  const ofFinance = (m) => (m ? { start: m.start, end: new Date(Date.UTC(+m.start.slice(0, 4), +m.start.slice(5, 7), 0)).toISOString().slice(0, 10), income: m.income, expense: m.expense, balance: m.balance } : null);

  /** დამტკიცება: იმავე დღეების ძველი ასლი ახლით იცვლება; ძალიან ძველები ქრება. */
  function put(cfg, item) {
    const items = [...itemsOf(cfg).filter((x) => !overlap(x, item)), item].sort((a, b) => a.start.localeCompare(b.start));
    return { items: items.slice(-MAX_ITEMS) };
  }
  const remove = (cfg, start) => ({ items: itemsOf(cfg).filter((x) => x.start !== start) });

  /** რომელი გაიხსნას: დღევანდელი, თორემ უახლოესი მომავალი, თორემ ბოლო. */
  function current(items, today) {
    return items.find((x) => x.start <= today && x.end >= today) || items.find((x) => x.start > today) || items[items.length - 1] || null;
  }

  const stable = (v) =>
    Array.isArray(v)
      ? `[${v.map(stable).join(',')}]`
      : v && typeof v === 'object'
        ? `{${Object.keys(v)
            .filter((k) => v[k] !== undefined)
            .sort()
            .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
            .join(',')}}`
        : JSON.stringify(v === undefined ? null : v);
  const content = ({ at, by, ...rest }) => stable(rest);

  /** ახლანდელი განრიგი დამტკიცებულთან შედარებით: { state: 'none' | 'changed' | 'ok', item }. draft — იმავე ფორმის ასლი. */
  function status(items, draft) {
    const item = items.find((x) => overlap(x, draft)) || null;
    return { state: !item ? 'none' : content(item) === content(draft) ? 'ok' : 'changed', item };
  }

  return { KEY, MAX_ITEMS, itemsOf, ofPeriod, ofCleaning, ofFinance, put, remove, current, status, stable };
});
