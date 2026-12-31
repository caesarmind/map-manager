/* სადემონსტრაციო კრება — გამოგონილი ხალხი, ნომრები და უბნები („სცადეთ ანგარიშის გარეშე“).
   store.js იძახებს მხოლოდ დემო-ბაზაში (ნამდვილ მონაცემებს არ ეხება). ყველაფერი domain.js-ის
   ჩვეულებრივი ფუნქციებით იქმნება, ამიტომ ჟურნალიც და სტატისტიკაც ნამდვილივით გამოიყურება.
   ზომა ნამდვილ კრებას ჰგავს: 100 უბანი, 80 მაუწყებელი, ორი წლის ისტორია. შემთხვევითობა
   ფიქსირებულია (ერთი და იგივე „თესლი“), ამიტომ დემო ყოველთვის ერთნაირია. */
(function (root) {
  'use strict';

  // პირველი სამი — ხელით აწყობილი სცენარისთვის (№1–№6)
  const PEOPLE = [
    { name: 'ქალი ქალაძე', phone: '+995 555 00 00 01', gender: 'f', pioneer: true, groupId: 'demo-g1' },
    { name: 'ბიჭი გვარაძე', phone: '+995 555 00 00 02', gender: 'm', groupId: 'demo-g1' },
    { name: 'კაცი კაცაძე', phone: '+995 555 00 00 03', gender: 'm', pioneer: true, groupId: 'demo-g2' },
  ];
  const FIRST = ['ნინო', 'გიორგი', 'მარიამ', 'დავით', 'თამარ', 'ლევან', 'ნათია', 'ზურაბ', 'ეკა', 'ირაკლი', 'მაკა', 'გოჩა', 'ლია', 'ბესიკ', 'ქეთევან', 'ვახტანგ', 'ნანა', 'ლაშა', 'სოფო', 'თემურ', 'ხათუნა', 'ნიკა', 'ინგა', 'მამუკა', 'ელენე', 'გელა', 'ციცინო', 'რევაზ'];
  // ქალის სახელები FIRST-იდან — სტენდის ცხრილისთვის (ძმა / და)
  const FEMALE = new Set(['ნინო', 'მარიამ', 'თამარ', 'ნათია', 'ეკა', 'მაკა', 'ლია', 'ქეთევან', 'ნანა', 'სოფო', 'ხათუნა', 'ინგა', 'ელენე', 'ციცინო']);
  const LAST = ['ბერიძე', 'მაისურაძე', 'კაპანაძე', 'გელაშვილი', 'ლომიძე', 'ჯავახიშვილი', 'ხარაზიშვილი', 'ნოზაძე', 'ცერცვაძე', 'ქავთარაძე', 'ჩიქოვანი', 'შენგელია', 'ტყეშელაშვილი', 'გოგიტიძე', 'მესხი', 'დოლიძე', 'კვარაცხელია', 'სიხარულიძე', 'ფანცულაია', 'ჭელიძე'];
  const MEMBERS = 80;
  const INACTIVE = 6; // ბოლო რამდენიმე — არააქტიური (გადავიდნენ, ავად არიან…)

  // უბნებს ჩვეულებრივ მხოლოდ ნომერი აქვს; დასახელება ზოგს თუ ჩაუწერეს — დემოშიც ასეა (სამი სახელით, დანარჩენი ნომრით)
  const NAMED = { 1: 'ცენტრი', 3: 'ბაზრის ქუჩა', 12: 'სადგურის მიდამოები' };
  const TERRITORIES = 100;
  const OVERDUE = 10; // ვადაგადაცილებული (№3-ის ჩათვლით)
  const DUE_SOON = 20; // ვადა ახლოვდება (№2-ის ჩათვლით)

  /** განმეორებადი შემთხვევითი რიცხვები (mulberry32). */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const maxDay = (a, b) => (a > b ? a : b);
  const addDays = (day, n) => {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };

  function seed(domain, dates) {
    const t = typeof root._t === 'function' ? root._t : (s) => s;
    // ჟურნალში ჩანაწერი იმ დღით ჩნდება, როცა „მოხდა“ (და არა დემოს გახსნის წამით)
    const at = (day) => domain.makeCtx({ user: 'demo', now: () => `${day}T09:00:00.000Z` });
    const data = domain.normalize({});
    const today = dates.localDate();
    const ago = (months) => dates.addMonths(today, -months);
    const start = ago(25);
    const ctx0 = at(start);
    const random = rng(20261218);
    const pick = (list) => list[Math.floor(random() * list.length)];

    domain.settings.update(
      data,
      {
        congregationName: t('სადემონსტრაციო კრება'),
        groups: [
          { id: 'demo-g1', name: t('ჯგუფი 1'), meetings: [{ weekday: 6, time: '10:00' }] },
          { id: 'demo-g2', name: t('ჯგუფი 2'), meetings: [{ weekday: 7, time: '11:00' }] },
          { id: 'demo-g3', name: t('ჯგუფი 3'), meetings: [{ weekday: 3, time: '18:30' }] },
          { id: 'demo-g4', name: t('ჯგუფი 4'), meetings: [{ weekday: 5, time: '18:30' }] },
        ],
      },
      ctx0
    );

    // მაუწყებლები: 3 ხელით + დანარჩენი სახელი × გვარი (გამეორების გარეშე)
    const people = PEOPLE.slice();
    const used = new Set(people.map((p) => p.name));
    for (let i = people.length; i < MEMBERS; i++) {
      let name;
      do name = `${pick(FIRST)} ${pick(LAST)}`;
      while (used.has(name));
      used.add(name);
      people.push({
        name,
        phone: `+995 555 00 ${String(Math.floor((i + 1) / 100)).padStart(2, '0')} ${String((i + 1) % 100).padStart(2, '0')}`,
        // სტენდის ცხრილისთვის: ძმა / და სახელით, ყოველი მეექვსე პიონერია, ჯგუფები რიგრიგობით (რამდენიმე — ჯგუფის გარეშე)
        gender: FEMALE.has(name.split(' ')[0]) ? 'f' : 'm',
        pioneer: i % 6 === 0,
        groupId: i % 17 === 0 ? '' : `demo-g${(i % 4) + 1}`,
      });
    }
    const members = people.map((p, i) => domain.members.create(data, { ...p, active: i < MEMBERS - INACTIVE }, ctx0));
    const active = members.filter((m) => m.active);
    // ჯგუფის ზედამხედველი — ჯგუფის პირველი აქტიური ძმა (ჩანს ჯგუფების დაფაზე და დალაგების გრაფიკში)
    domain.settings.update(
      data,
      {
        groups: data.settings.groups.map((g) => {
          const overseer = active.find((m) => m.groupId === g.id && m.gender === 'm');
          return overseer ? { ...g, overseerId: overseer.id } : g;
        }),
      },
      ctx0
    );

    // ტერიტორია და უბნები ქუჩებს მიჰყვება — demo-map.js (tools/demo-territories.js)
    domain.congregation.create(data, { name: t('კრების ტერიტორია'), geometry: { type: 'Polygon', coordinates: root.UbnebiDemoMap.congregation } }, ctx0);
    const terr = [];
    for (let i = 0; i < TERRITORIES; i++) {
      const name = NAMED[i + 1] ? t(NAMED[i + 1]) : '';
      terr.push(domain.territories.create(data, { number: String(i + 1), name, geometry: { type: 'Polygon', coordinates: root.UbnebiDemoMap.territories[i] } }, ctx0));
    }

    const give = (ti, member, assignedAt, dueAt) => domain.assignments.create(data, { territoryId: terr[ti].id, memberId: member.id, assignedAt, dueAt }, at(assignedAt));
    const back = (a, returnedAt) => domain.assignments.returnTerritory(data, a.id, { returnedAt }, at(returnedAt));

    // №1–№9: ხელით აწყობილი სცენარი (№3 — ვადაგადაცილებული და ბარათის სურათით, №2 — ვადა ახლოვდება, №7–№9 — ჯერ არ გაცემულა)
    back(give(3, members[0], ago(10), ago(6)), ago(7));
    back(give(4, members[1], ago(9), ago(5)), ago(5));
    back(give(0, members[2], ago(8), ago(4)), ago(4));
    give(0, members[0], ago(2), dates.addMonths(today, 2));
    give(1, members[1], ago(4), addDays(today, 7));
    give(2, members[2], ago(6), ago(1));
    give(5, members[0], ago(1), dates.addMonths(today, 3));

    // №10–№100: ორი წლის ისტორია. უბნების უმეტესობა რეგულარულად მუშავდება, ზოგი იშვიათად, რამდენიმე — არასდროს.
    const busy = new Set(); // ვისაც ახლა უბანი აქვს — მეორეს არ ვაძლევთ
    const events = [];
    for (let i = 9; i < TERRITORIES; i++) {
      const r = random();
      if (r < 0.05) continue; // არასდროს გაცემული
      const gapRange = r < 0.75 ? [15, 110] : r < 0.93 ? [100, 260] : [300, 520];
      let day = addDays(ago(24), Math.floor(random() * 150));
      while (day <= today) {
        const long = random() < 0.2; // ზოგი უბანი დიდხანს რჩება — ვადაგადაცილებულიც ასე ჩნდება
        const dur = 25 + Math.floor(random() * 95) + (long ? 90 : 0);
        const end = addDays(day, dur);
        events.push({ ti: i, from: day, to: end > today ? null : end });
        if (end > today) break;
        day = addDays(end, gapRange[0] + Math.floor(random() * (gapRange[1] - gapRange[0])));
      }
    }
    // თარიღის მიხედვით, რომ „ვის აქვს ახლა უბანი“ სწორად ითვლებოდეს
    events.sort((a, b) => a.from.localeCompare(b.from));
    // ახლა გაცემულების ვადები: 10 ვადაგადაცილებული და 20 ვადამოახლოებული სულ (№3 და №2 უკვე ითვლება) —
    // ვადაგადაცილებული ყველაზე დიდი ხნის წინ გაცემულებიდან, დანარჩენს ვადა ჩვეულებრივ 4 თვეა (საჭიროებისას გაგრძელებული)
    const warn = Number(data.settings.warnDays) || 14;
    const current = events.filter((e) => !e.to);
    current.forEach((e, k) => {
      if (k < OVERDUE - 1) e.due = maxDay(addDays(today, -(2 + Math.floor(random() * 45))), addDays(e.from, 1));
      else if (k < OVERDUE - 1 + DUE_SOON - 1) e.due = maxDay(addDays(today, Math.floor(random() * (warn + 1))), e.from);
      else {
        e.due = dates.addMonths(e.from, 4);
        if (e.due <= addDays(today, warn)) e.due = addDays(today, warn + 5 + Math.floor(random() * 60)); // ვადა გაუგრძელეს
      }
    });
    const open = []; // { a, member, to }
    for (const e of events) {
      // ვინც ამ დღისთვის უკვე დააბრუნა — თავისუფალია
      for (let k = open.length - 1; k >= 0; k--) {
        if (open[k].to && open[k].to <= e.from) {
          busy.delete(open[k].member.id);
          open.splice(k, 1);
        }
      }
      const free = active.filter((m) => !busy.has(m.id) && m !== members[0] && m !== members[1] && m !== members[2]);
      const member = free.length ? free[Math.floor(random() * free.length)] : pick(active);
      const a = give(e.ti, member, e.from, e.due || dates.addMonths(e.from, 4));
      if (e.to) back(a, e.to);
      busy.add(member.id);
      open.push({ member, to: e.to });
    }
    // ქაღალდის ჩანაწერში ბოლოს 12 დღის წინ გადაიტანეს — მას შემდეგ ჩაწერილი „გადასატანია“
    const marked = addDays(today, -12);
    domain.settings.update(data, { paperMarkAt: `${marked}T18:00:00.000Z` }, at(marked));

    // შუა კვირის შეხვედრის დემო განრიგი: 5 კვირა, ძმების სახელებით ნაწილობრივ შევსებული
    const brothers = active.filter((m) => m.gender === 'm');
    const sisters = active.filter((m) => m.gender === 'f');
    const br = (i) => brothers[i % brothers.length].name;
    const sr = (i) => sisters[i % sisters.length].name;
    const mwStart = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 5) % 7));
    const mwWeeks = [];
    for (let w = 0; w < 5; w++) {
      const filled = w < 3;
      mwWeeks.push({
        chairman: filled ? br(w) : '', openPrayer: filled ? br(w + 5) : '', closePrayer: filled ? br(w + 10) : '',
        mic1: filled ? br(w + 15) : '', mic2: filled ? br(w + 20) : '',
        talk: filled ? br(w + 25) : '', digging: filled ? br(w + 30) : '', reading: filled ? br(w + 35) : '',
        ministry: [
          { min: 3, a: filled ? sr(w) : '', b: filled ? sr(w + 5) : '' },
          { min: 4, a: filled ? sr(w + 10) : '', b: filled ? sr(w + 15) : '' },
          { min: 5, a: filled ? br(w + 40) : '', b: '' },
        ],
        living: [{ min: 15, assignee: filled ? br(w + 45) : '' }],
        conductor: filled ? br(w + 50) : '', reader: filled ? br(w + 55) : '',
      });
    }
    domain.settings.update(data, { midweek: { periods: [{ start: mwStart, weeks: mwWeeks }] } }, at(mwStart));

    // დემოს მომხმარებელი მფლობელიცაა და თავისი საქმეც აქვს (უბნები, პირველი ჯგუფი) — „ჩემი საქმე / მთელი კრება“ მაშინვე მუშაობს
    domain.settings.update(data, { focus: { demo: ['service', 'group:demo-g1'] } }, at(mwStart));

    // საგუშაგო განრიგი (კვირა) და დარბაზის დალაგება — შევსებული და დამტკიცებული, რომ „ცხრილების“ გვერდიც ჩანდეს
    const weStart = addDays(mwStart, 5);
    const talks = ['როგორ დავამყაროთ მშვიდობა ოჯახში', 'რას გვასწავლის ქმნილება', 'ნამდვილი მეგობრობა', 'რატომ შეგვიძლია ვენდოთ ბიბლიას', 'იმედი რთულ დროს'];
    const weekend = {
      start: weStart,
      weeks: talks.map((talk, w) => ({
        chairman: br(w + 3), song: String(21 + w * 17), speaker: br(w + 18), talk: t(talk), conductor: br(1),
        reader: br(w + 24), mic1: br(w + 31), mic2: br(w + 37), prayer: br(w + 12),
      })),
    };
    const cleaning = {
      weekdays: [2, 7], start: mwStart, mode: 'week', cycles: 3, order: data.settings.groups.map((g) => g.id), skip: [],
      off: [], deep: { auto: 'month', n: 4 }, deepFlip: [], swaps: {}, title: '', notes: null,
    };
    domain.settings.update(data, { meetings: { periods: [weekend] }, cleaning }, at(mwStart));
    const U = root.Ubnebi || {};
    // ფინანსები: სამი თვე, ბოლო ჯერ გამოსაცხადებელია
    if (U.finance) {
      const now = U.dates.localDate();
      const sums = [[31000, 28500, 47600], [40320, 35000, 52920], [25200, 35000, 43120]];
      const months = sums.map(([income, expense, balance], i) => {
        const start = U.finance.shift(now, i - 3);
        return { start, income, expense, balance, announced: i < 2 ? U.finance.when(start, data.settings.midweek).from : '' };
      });
      domain.settings.update(data, { finance: { months } }, at(mwStart));
      const approvedFinance = U.schedules ? months.reduce((a, m) => U.schedules.put(a, { ...U.schedules.ofFinance(m), at: `${mwStart}T09:00:00.000Z`, by: 'demo' }), null) : undefined;
      domain.settings.update(data, { approvedFinance }, at(mwStart));
    }
    if (U.schedules && U.meetings && U.cleaning) {
      const ok = { at: `${mwStart}T09:00:00.000Z`, by: 'demo' };
      const plan = U.cleaning.plan(data.settings.cleaning, data.settings.groups);
      domain.settings.update(
        data,
        {
          approvedMeetings: U.schedules.put(null, { ...U.schedules.ofPeriod(U.meetings, data.settings.meetings.periods[0]), ...ok }),
          approvedCleaning: U.schedules.put(null, { ...U.schedules.ofCleaning(plan, data.settings.cleaning, (g) => U.cleaning.overseerOf(g, data.members) || g.name), ...ok }),
        },
        at(mwStart)
      );
    }

    return data;
  }

  /** დემოს სტენდის ცხრილი: კვირის განრიგი; მიმდინარე თვე განაწილებული და დამტკიცებულია („ცხრილებში“ ჩანს), შემდეგს ბოლო ცვლები თავისუფალი აქვს. */
  function stand(S, source) {
    const doc = S.empty();
    S.mirrorMembers(doc, source.members, source.name, source.groups);
    S.pattern.create(doc, { weekday: 4, from: '11:00', to: '14:00', len: 60 });
    S.pattern.create(doc, { weekday: 2, from: '10:00', to: '12:00', len: 60, who: 'pioneers' });
    S.pattern.create(doc, { weekday: 7, from: '12:00', to: '15:00', len: 60 });
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1];
    for (const [yy, mm] of [[y, m], [ny, nm]]) {
      S.fillMonth(doc, yy, mm);
      S.autoAssign(doc, yy, mm);
    }
    const iso = `${y}-${String(m).padStart(2, '0')}`;
    S.approve(doc, { from: `${iso}-01`, to: `${iso}-${new Date(y, m, 0).getDate()}` }, 'demo');
    S.monthSlots(doc, ny, nm)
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
    // ორ ჯგუფს უკვე გაუგზავნია, მეორემ მერე გაასწორა — ჩანს, რას ხედავს მდივანი
    if (month < R.SEND_FROM) return;
    const list = Object.values(groups).filter((g) => g.doc.groupId !== R.NO_GROUP);
    for (const g of list.slice(2, 4)) R.send(g.doc, month, { by: 'ov' });
    const last = list[3];
    const e = last && last.doc.entries.find((x) => x.month === month && x.hours);
    if (!e) return;
    R.setEntry(last.doc, month, e.memberId, { hours: e.hours + 5 });
    R.send(last.doc, month, { by: 'ov' });
  }

  // VERSION: შეცვლისას ადრე გახსნილი დემოც თავიდან იქმნება (store.js)
  root.UbnebiDemo = { seed, PEOPLE, VERSION: 12, stand, reports };
})(typeof self !== 'undefined' ? self : this);
