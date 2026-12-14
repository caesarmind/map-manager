/* სადემონსტრაციო კრება — გამოგონილი ხალხი, ნომრები და უბნები („სცადეთ ანგარიშის გარეშე“).
   store.js იძახებს მხოლოდ დემო-ბაზაში (ნამდვილ მონაცემებს არ ეხება). ყველაფერი domain.js-ის
   ჩვეულებრივი ფუნქციებით იქმნება, ამიტომ ჟურნალიც და სტატისტიკაც ნამდვილივით გამოიყურება. */
(function (root) {
  'use strict';

  const PEOPLE = [
    { name: 'ქალი ქალაძე', phone: '+995 555 00 00 01' },
    { name: 'ბიჭი გვარაძე', phone: '+995 555 00 00 02' },
    { name: 'კაცი კაცაძე', phone: '+995 555 00 00 03' },
  ];

  // უბნები — მართკუთხედები ბარათის ცენტრის გარშემო (3 × 3 ბადე)
  const AREAS = ['ცენტრი', 'სადგურის მიდამოები', 'ბაზრის ქუჩა', 'სკოლის უბანი', 'პარკის მხარე', 'ახალი კორპუსები', 'ზემო სოფელი', 'ქვემო სოფელი', 'მდინარის პირი'];

  function square(center, col, row) {
    const w = 0.006;
    const h = 0.004;
    const x = center.lng + (col - 1) * w * 1.1;
    const y = center.lat - (row - 1) * h * 1.1;
    return {
      type: 'Polygon',
      coordinates: [[[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2], [x - w / 2, y - h / 2]]],
    };
  }

  function seed(domain, dates) {
    const t = typeof root._t === 'function' ? root._t : (s) => s;
    const ctx = domain.makeCtx({ user: 'demo' });
    const data = domain.normalize({});
    const today = dates.localDate();
    const ago = (months) => dates.addMonths(today, -months);

    domain.settings.update(data, { congregationName: t('სადემონსტრაციო კრება') }, ctx);
    const center = data.settings.cardCenter;

    const members = PEOPLE.map((p) => domain.members.create(data, p, ctx));
    const terr = AREAS.map((name, i) => domain.territories.create(data, { number: String(i + 1), name: t(name), geometry: square(center, i % 3, Math.floor(i / 3)) }, ctx));

    const give = (ti, mi, assignedAt, dueAt) => domain.assignments.create(data, { territoryId: terr[ti].id, memberId: members[mi].id, assignedAt, dueAt }, ctx);
    const back = (a, returnedAt) => domain.assignments.returnTerritory(data, a.id, { returnedAt }, ctx);

    // ისტორია: ადრე გაცემული და დაბრუნებული
    back(give(3, 0, ago(10), ago(6)), ago(7));
    back(give(4, 1, ago(9), ago(5)), ago(5));
    back(give(0, 2, ago(8), ago(4)), ago(4));
    // ახლა: ჩვეულებრივი, ვადა ახლოვდება, ვადაგადაცილებული
    give(0, 0, ago(2), dates.addMonths(today, 2));
    give(1, 1, ago(4), dates.localDate(new Date(Date.now() + 7 * 86400000)));
    give(2, 2, ago(6), ago(1));
    give(5, 0, ago(1), dates.addMonths(today, 3));
    return data;
  }

  root.UbnebiDemo = { seed, PEOPLE };
})(typeof self !== 'undefined' ? self : this);
