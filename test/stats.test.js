'use strict';

/* სტატისტიკის გამოთვლები (public/stats-calc.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../public/stats-calc');

const T = (id, number, extra) => ({ id, number, name: '', createdAt: '2024-01-01T00:00:00Z', ...extra });
const A = (id, territoryId, memberId, assignedAt, returnedAt, dueAt) => ({ id, territoryId, memberId, memberName: memberId.toUpperCase(), assignedAt, returnedAt: returnedAt || null, dueAt: dueAt || S.addMonths(assignedAt, 4) });

const input = {
  territories: [T('t1', '1', { geometry: {}, hasCard: true }), T('t2', '2'), T('t3', '3'), T('t4', '4')],
  members: [
    { id: 'a', name: 'A', active: true },
    { id: 'b', name: 'B', active: true },
    { id: 'c', name: 'C', active: true },
    { id: 'd', name: 'D', active: false },
  ],
  assignments: [
    // წინა ფანჯარა (2025-12-01 … 2026-06-01]
    A('x1', 't1', 'a', '2026-01-10', '2026-03-10'),
    A('x2', 't2', 'b', '2026-02-01', '2026-08-01'), // ბოლოს — მიმდინარე ფანჯარაში, 181 დღე
    // მიმდინარე ფანჯარა (2026-06-01 … 2026-12-01]
    A('x3', 't1', 'a', '2026-07-01', '2026-08-15'),
    A('x4', 't3', 'c', '2026-09-01', null, '2026-11-01'), // ვადაგადაცილებული
  ],
  notes: [{ type: 'issue', createdAt: '2026-10-01', resolvedAt: '2026-10-11' }, { type: 'issue' }, { type: 'info' }],
};

test('addMonths — თვის ბოლოზე ჭრით', () => {
  assert.equal(S.addMonths('2026-08-31', -6), '2026-02-28');
  assert.equal(S.addMonths('2026-01-15', 12), '2027-01-15');
});

test('მიმდინარე და წინა 6 თვე: დაფარვა, ხანგრძლივობა, ვადაში დაბრუნება', () => {
  const s = S.compute(input, { today: '2026-12-01' });
  assert.deepEqual(s.windows.cur, { from: '2026-06-01', to: '2026-12-01' });
  assert.deepEqual(s.windows.prev, { from: '2025-12-01', to: '2026-06-01' });
  // მიმდინარე: t2 (08-01) და t1 (08-15) დასრულდა — 2 უბანი 4-დან
  assert.equal(s.cur.completed, 2);
  assert.equal(s.cur.coverage, 50);
  assert.equal(s.cur.medianDays, (181 + 45) / 2);
  assert.equal(s.cur.onTimePct, 50); // x2 ვადას გადააცილა
  assert.equal(s.cur.withinNormPct, 50);
  assert.equal(s.cur.assigned, 2);
  assert.equal(s.cur.participants, 3); // b-ს უბანი წინა პერიოდიდან ჰქონდა და ამ პერიოდში დააბრუნა
  assert.ok(Math.abs(s.cur.participationPct - 75) < 1e-9); // სიაში მყოფი ყველა წევრი ითვლება
  assert.equal(s.cur.fullCoverMonths, 12);
  // ლოდინი: t1 დაბრუნდა 03-10, ხელახლა გაიცა 07-01
  assert.equal(s.cur.avgIdleDays, 113);
  // წინა: მხოლოდ x1
  assert.equal(s.prev.completed, 1);
  assert.equal(s.prev.coverage, 25);
});

test('დაუმუშავებელი 12+ თვე, სიახლის ჯგუფები და ახლანდელი მდგომარეობა', () => {
  const s = S.compute(input, { today: '2026-12-01' });
  // t3, t4 — არასდროს დასრულებულა
  assert.equal(s.cur.stale, 2);
  const by = Object.fromEntries(s.freshness.map((b) => [b.key, b.count]));
  assert.deepEqual(by, { b4: 1, b6: 1, b12: 0, old: 0, never: 2 }); // t1 — 3.5 თვე, t2 — ზუსტად 4
  assert.deepEqual(s.now, { total: 4, assigned: 1, overdue: 1, available: 3 });
  assert.equal(s.territories.find((t) => t.id === 't3').overdue, true);
});

test('თვიური სერია, ხანგრძლივობის განაწილება, წევრები, ჩანაწერების სისრულე', () => {
  const s = S.compute(input, { today: '2026-12-01' });
  assert.equal(s.series.length, 12);
  const aug = s.series.find((m) => m.key === '2026-08');
  assert.deepEqual([aug.assigned, aug.completed], [0, 2]);
  const bins = Object.fromEntries(s.durationBins.map((b) => [b.label, b.count]));
  assert.equal(bins['1–2 თვე'], 2); // x1 (59 დღე), x3 (45)
  assert.equal(bins['5–6 თვე'], 1); // x2 (181)
  assert.deepEqual(s.durationBins.filter((b) => b.overNorm).map((b) => b.short), ['4–5', '5–6', '6+']);
  assert.equal(s.people[0].name, 'A');
  assert.equal(s.people.find((p) => p.memberId === 'c').overdue, 1);
  assert.deepEqual(s.idleMembers.map((m) => m.name || m), ['D']);
  assert.equal(s.quality.noGeometry, 3);
  assert.equal(s.quality.noCard, 3);
  // ატვირთული სურათიც ბარათია
  const pic = S.compute({ ...input, territories: input.territories.map((t) => (t.id === 't2' ? { ...t, image: 'img1' } : t)) }, { today: '2026-12-01' });
  assert.equal(pic.quality.noCard, 2);
  assert.equal(s.quality.openIssues, 1);
  assert.equal(s.quality.avgIssueDays, 10);
});

test('ცარიელი მონაცემები — შეცდომის გარეშე, null მაჩვენებლები', () => {
  const s = S.compute({}, { today: '2026-12-01' });
  assert.equal(s.cur.coverage, null);
  assert.equal(s.cur.avgDays, null);
  assert.equal(s.now.total, 0);
});

test('„ახლა აქვს“ და „ვადაგადაც.“ ითვლის ძველ, დაუბრუნებელ უბნებსაც; id-ის გარეშე ჩანაწერები სახელით ჯგუფდება', () => {
  const data = {
    territories: [T('t1', '1'), T('t2', '2'), T('t3', '3')],
    members: [{ id: 'a', name: 'A', active: true }],
    assignments: [
      A('o1', 't1', 'a', '2026-01-10', null, '2026-05-10'), // 11 თვის წინ გაცემული, ჯერ არ დაბრუნებულა
      { id: 'h1', territoryId: 't2', memberId: null, memberName: 'ძველი ერთი', assignedAt: '2026-10-01', returnedAt: '2026-11-01', dueAt: '2027-02-01' },
      { id: 'h2', territoryId: 't3', memberId: null, memberName: 'ძველი ორი', assignedAt: '2026-10-01', returnedAt: '2026-11-02', dueAt: '2027-02-01' },
    ],
    notes: [],
  };
  const s = S.compute(data, { today: '2026-12-01', months: 3 });
  const a = s.people.find((p) => p.memberId === 'a');
  assert.deepEqual([a.open, a.overdue], [1, 1]);
  assert.deepEqual(s.people.filter((p) => !p.memberId).map((p) => p.name).sort(), ['ძველი ერთი', 'ძველი ორი']);
});

test('ლოდინი: იმავე დღეს გაცემა-დაბრუნება თავისივე დაბრუნებას არ ითვლის (0 დღე)', () => {
  const s = S.compute(
    {
      ...input,
      assignments: [A('y1', 't1', 'a', '2026-03-10', '2026-03-10'), A('y2', 't1', 'b', '2026-07-01', '2026-07-01')],
    },
    { today: '2026-12-01' }
  );
  // y2 07-01-ს გაიცა და დაბრუნდა; წინა დაბრუნება 03-10-ია — 113 დღე, არა 0
  assert.equal(s.cur.avgIdleDays, 113);
});

test('სინქრონიზაციამ დახურული ორმაგი გაცემა უბნის დამუშავებად არ ითვლება', () => {
  const extra = { ...A('dup', 't4', 'b', '2026-10-01', '2026-10-02'), autoReturned: true };
  const run = (assignments) => JSON.stringify(S.compute({ ...input, assignments }, { today: '2026-12-01' }));
  assert.equal(run([...input.assignments, extra]), run(input.assignments));
  assert.notEqual(run([...input.assignments, { ...extra, autoReturned: false }]), run(input.assignments));
});

/* ---------- ახალი უბნები, გადმოსული უბნები, მონახულებიდან ---------- */
const old100 = Array.from({ length: 10 }, (_, i) => T(`o${i}`, String(i + 1)));
const people = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];

test('პერიოდში დამატებული უბნები დაფარვის პროცენტს არ ცვლის და „დაუმუშავებელი“ მაშინვე არ ხდება', () => {
  const assignments = Array.from({ length: 5 }, (_, i) => A(`r${i}`, `o${i}`, 'a', '2026-07-01', '2026-09-01'));
  const before = S.compute({ territories: old100, assignments, members: people }, { today: '2026-12-01' });
  const added = ['n1', 'n2', 'n3'].map((id, i) => T(id, String(20 + i), { createdAt: '2026-11-01T08:00:00Z' }));
  const s = S.compute({ territories: [...old100, ...added], assignments: [...assignments, A('n', 'n1', 'b', '2026-11-05', '2026-11-20')], members: people }, { today: '2026-12-01' });
  assert.equal(before.cur.coverage, 50);
  assert.equal(s.cur.coverage, 50);
  assert.deepEqual([s.cur.territories, s.cur.added, s.cur.addedDone, s.cur.completed], [10, 3, 1, 6]);
  assert.equal(s.cur.stale, before.cur.stale);
  assert.equal(s.now.total, 13);
  assert.equal(s.territories.find((t) => t.id === 'n2').isNew, true);
  assert.equal(s.territories.find((t) => t.id === 'n2').waiting, false);
  assert.equal(s.territories.find((t) => t.id === 'o9').waiting, true);
  // წლის მერე ისევ დაუმუშავებელი უკვე ჩვეულებრივ ითვლება
  const later = S.compute({ territories: [...old100, ...added], assignments, members: people }, { today: '2027-12-01' });
  assert.deepEqual([later.cur.territories, later.cur.added, later.cur.stale], [13, 0, 13]);
});

test('იმპორტის დღე უბნის „გაჩენა“ არ არის: წინა პერიოდის მნიშვნელი იგივეა', () => {
  const imp = (t) => ({ ...t, createdAt: '2026-11-27T08:00:00Z' });
  const territories = [T('first', '99', { createdAt: '2026-11-20T08:00:00Z' }), ...old100.map(imp)];
  const s = S.compute({ territories, assignments: [A('p', 'o1', 'a', '2026-01-10', '2026-03-10'), A('c', 'o2', 'a', '2026-07-01', '2026-08-01')], members: people }, { today: '2026-12-01' });
  assert.deepEqual([s.cur.territories, s.prev.territories, s.cur.added], [11, 11, 0]);
  assert.equal(s.cur.coverage, s.prev.coverage);
});

test('წინა პერიოდიდან გადმოსული უბანი: დაბრუნების პერიოდში ითვლება, ერთხელ; დარჩენილი ცალკე ჩანს', () => {
  const assignments = [
    A('late', 'o1', 'a', '2026-02-01', '2026-08-01'), // წინა პერიოდში გაცემული, ახლა დაბრუნდა
    A('still', 'o2', 'a', '2025-10-01', null), // ისევ გაცემულია
    A('edge', 'o3', 'b', '2026-03-01', '2026-06-01'), // ზუსტად საზღვრის დღეს დაბრუნდა — წინა პერიოდია
    A('new1', 'o4', 'b', '2026-07-01', '2026-09-01'),
    A('new2', 'o5', 'b', '2026-10-01', null),
  ];
  const s = S.compute({ territories: old100, assignments, members: people }, { today: '2026-12-01' });
  assert.deepEqual(s.cur.flow, { carried: 2, carriedReturned: 1, carriedOut: 1, fresh: 2, freshReturned: 1, freshOut: 1 });
  assert.deepEqual([s.cur.completed, s.prev.completed], [2, 1]);
  assert.equal(s.cur.staleOut, 2); // o2 და o5: დაბრუნება არასდროს ჰქონიათ, ახლა გაცემულია
  // ვისაც უბანი დიდი ხანია აქვს, „უბნის გარეშე“ სიაში არ ხვდება
  const holder = S.compute({ territories: old100, assignments: [A('h', 'o1', 'a', '2025-06-01', null)], members: people }, { today: '2026-12-01' });
  assert.deepEqual(holder.idleMembers, ['B']);
  assert.equal(holder.cur.participationPct, 50);
});

test('მონახულებიდან: პერიოდი მითითებული დღიდან იწყება, წინა — ამდენივე დღე', () => {
  const s = S.compute({ territories: old100, assignments: [A('v', 'o1', 'a', '2026-05-01', '2026-09-10'), A('w', 'o2', 'a', '2026-05-01', '2026-09-11')], members: people }, { today: '2026-12-01', from: '2026-09-10' });
  assert.deepEqual(s.windows, { cur: { from: '2026-09-10', to: '2026-12-01' }, prev: { from: '2026-06-20', to: '2026-09-10' } });
  assert.deepEqual([s.cur.completed, s.prev.completed], [1, 1]);
});

test('არასრული ისტორია: წინა პერიოდს არ ვადარებთ; ნორმა პარამეტრებიდან; ყოფილი მაუწყებელი არ ითვლება', () => {
  const assignments = [A('q', 'o1', 'a', '2026-05-01', '2026-09-15')];
  const s = S.compute({ territories: old100, assignments, members: [...people, { id: 'p', name: 'P', active: false, source: 'paper' }] }, { today: '2026-12-01' });
  assert.deepEqual(s.history, { from: '2026-05-01', prevOk: false, stalePrevOk: false });
  assert.equal(s.cur.participationPct, 50);
  assert.deepEqual(s.idleMembers, ['B']);
  assert.equal(s.cur.withinNormPct, 0);
  assert.equal(S.compute({ territories: old100, assignments }, { today: '2026-12-01', normMonths: 5 }).cur.withinNormPct, 100);
});
