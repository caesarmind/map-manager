/* სადემონსტრაციო კრება — გამოგონილი ხალხი, ნომრები და უბნები („სცადეთ ანგარიშის გარეშე“).
   store.js იძახებს მხოლოდ დემო-ბაზაში (ნამდვილ მონაცემებს არ ეხება). ყველაფერი domain.js-ის
   ჩვეულებრივი ფუნქციებით იქმნება, ამიტომ ჟურნალიც და სტატისტიკაც ნამდვილივით გამოიყურება. */
(function (root) {
  'use strict';

  const PEOPLE = [
    { name: 'ქალი ქალაძე', phone: '+995 555 00 00 01', gender: 'f', pioneer: true, groupId: 'demo-g1' },
    { name: 'ბიჭი გვარაძე', phone: '+995 555 00 00 02', gender: 'm', groupId: 'demo-g1' },
    { name: 'კაცი კაცაძე', phone: '+995 555 00 00 03', gender: 'm', pioneer: true, groupId: 'demo-g2' },
    { name: 'გოგო გოგოძე', phone: '+995 555 00 00 04', gender: 'f', pioneer: true, groupId: 'demo-g2' },
    { name: 'დეიდა დეიდაძე', phone: '', gender: 'f', groupId: 'demo-g1' },
    { name: 'ბიძია ბიძიაშვილი', phone: '+995 555 00 00 06', gender: 'm', pioneer: true, groupId: 'demo-g2' },
    { name: 'ბებო ბებიაშვილი', phone: '+995 555 00 00 07', gender: 'f', groupId: 'demo-g2' },
    { name: 'პაპა პაპაშვილი', phone: '', gender: 'm' },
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

    domain.settings.update(
      data,
      {
        congregationName: t('სადემონსტრაციო კრება'),
        groups: [
          { id: 'demo-g1', name: t('ჯგუფი 1'), meetings: [{ weekday: 6, time: '10:00' }] },
          { id: 'demo-g2', name: t('ჯგუფი 2'), meetings: [{ weekday: 7, time: '11:00' }] },
        ],
      },
      ctx
    );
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

  /** დემოს სტენდის ცხრილი: კვირის განრიგი და მიმდინარე თვე, ავტომატურად განაწილებული (ბოლო ცვლები თავისუფალია). */
  function stand(S, source) {
    const doc = S.empty();
    S.mirrorMembers(doc, source.members, source.name, source.groups);
    S.pattern.create(doc, { weekday: 4, from: '11:00', to: '14:00', len: 60 });
    S.pattern.create(doc, { weekday: 2, from: '10:00', to: '12:00', len: 60, who: 'pioneers' });
    S.pattern.create(doc, { weekday: 7, from: '12:00', to: '15:00', len: 60 });
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    S.fillMonth(doc, y, m);
    S.autoAssign(doc, y, m);
    S.monthSlots(doc, y, m)
      .slice(-4)
      .forEach((s) => S.slots.update(doc, s.id, { memberIds: [] }));
    return doc;
  }

  /** დემოს ანგარიშები: ნაგულისხმევი თვე, ყოველი მეხუთე ჯერ არ ჩაუბარებია. groups — { id: { doc } } */
  function reports(R, groups) {
    const month = R.defaultMonth();
    let i = 0;
    for (const g of Object.values(groups)) {
      for (const m of g.doc.members) {
        i++;
        if (!m.active || i % 5 === 0) continue;
        if (m.pioneer) R.setEntry(g.doc, month, m.id, { kind: 'rp', hours: 48 + (i % 4) * 7, studies: i % 3 });
        else if (i % 7 === 3) R.setEntry(g.doc, month, m.id, { kind: 'ap', hours: 30, studies: 1 });
        else R.setEntry(g.doc, month, m.id, { shared: i % 6 !== 4, studies: i % 4 === 1 ? 1 : 0 });
      }
    }
  }

  root.UbnebiDemo = { seed, PEOPLE, stand, reports };
})(typeof self !== 'undefined' ? self : this);
