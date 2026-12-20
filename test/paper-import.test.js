'use strict';

// გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');

const PI = require('../src/paper-import');
const domain = require('../src/domain');

const ctx = () => domain.makeCtx({ user: 'a@example.com', now: () => '2026-09-16T10:00:00.000Z', today: () => '2026-09-16' });

test('თარიღები ქაღალდიდან', () => {
  const T = '2026-09-16';
  assert.equal(PI.parseDate('15.03.17', T), '2017-03-15');
  assert.equal(PI.parseDate('5.3.17', T), '2017-03-05');
  assert.equal(PI.parseDate('04-06-23', T), '2023-06-04');
  assert.equal(PI.parseDate('06,11,22', T), '2022-11-06');
  assert.equal(PI.parseDate('150317', T), '2017-03-15');
  assert.equal(PI.parseDate('15.03.2017', T), '2017-03-15');
  assert.equal(PI.parseDate('01.01.98', T), '1998-01-01');
  assert.equal(PI.parseDate('31.02.20', T), null);
  assert.equal(PI.parseDate('28.1?.19', T), null);
  assert.equal(PI.parseDate('', T), null);
});

test('სახელის შედარება წევრების სიასთან', () => {
  const members = [
    { id: 'a', name: 'ნანული აკობია' },
    { id: 'b', name: 'ნიკოლოზ კუჭავა' },
    { id: 'c', name: 'ლელა ქირია' },
    { id: 'd', name: 'ნინო ბერაია' },
    { id: 'e', name: 'ნინო ბერიძე' },
  ];
  assert.deepEqual(PI.matchMember('ნანული აკობია', members).status, 'ok');
  const short = PI.matchMember('ნანული აკობ', members);
  assert.equal(short.status, 'ok');
  assert.equal(short.memberId, 'a');
  // AI-მ გვარი შეცდომით წაიკითხა — მსგავსია, არა დამთხვეული
  const wrong = PI.matchMember('ნიკოლოზ კუპრაძე', members);
  assert.equal(wrong.status, 'maybe');
  assert.equal(wrong.memberId, 'b');
  assert.equal(PI.matchMember('ლ. ქირია', members).memberId, 'c');
  // ორი ნინო — ავტომატურად არ ირჩევა
  assert.equal(PI.matchMember('ნინო ბერ', members).status, 'maybe');
  assert.equal(PI.matchMember('გიორგი ავალიანი', members).status, 'none');
});

test('სტრიქონის შემოწმება და გადაფარვა', () => {
  const ctxx = { today: '2026-09-16' };
  const ok = { territoryId: 't1', person: { kind: 'member', memberId: 'a' }, assigned: '15.03.17', returned: '05.07.17' };
  assert.deepEqual(PI.checkRow(ok, ctxx), []);
  const codes = (r) => PI.checkRow(r, ctxx).map((x) => x.code);
  assert.deepEqual(codes({ ...ok, returned: '05.07.16' }), ['order']);
  assert.deepEqual(codes({ ...ok, returned: '' }), ['open']);
  assert.deepEqual(codes({ ...ok, territoryId: '', person: { kind: 'new', name: '' } }), ['territory', 'person']);
  assert.deepEqual(codes({ ...ok, person: { kind: 'skip' }, assigned: 'xx' }), []);
  const hits = PI.checkOverlaps([ok, { ...ok, assigned: '01.06.17', returned: '01.08.17' }, { ...ok, assigned: '01.09.17', returned: '' }], '2026-09-16');
  assert.deepEqual([...hits].sort(), [0, 1]);
  // 2017-ის დაუბრუნებელი, შემდეგ კი სხვა გაცემა — დაბრუნება აკლია
  assert.deepEqual([...PI.staleOpen([{ ...ok, returned: '' }, { ...ok, assigned: '01.06.18' }], '2026-09-16')], [0]);
});

test('Gemini-ის პასუხის გარჩევა', () => {
  const rows = PI.parseAiJson('```json\n{"rows":[{"territory":1,"name":"ანა","assigned":"15.03.17","returned":""}]}\n```');
  assert.deepEqual(rows, [{ territory: '1', name: 'ანა', assigned: '15.03.17', returned: '', note: '', archive: false }]);
  assert.equal(PI.parseAiJson('{"rows":[{"territory":"2","name":"ბ","assigned":"1.1.18","archive":true}]}')[0].archive, true);
  assert.match(PI.aiPrompt([]), /archive/);
});

test('ისტორიის შემოტანა: ახალი არააქტიური წევრი, დუბლიკატი, დაუბრუნებელი', () => {
  const data = domain.empty();
  const m = domain.members.create(data, { name: 'ნანული აკობია' }, ctx());
  const t1 = domain.territories.create(data, { number: '1' }, ctx());
  const t2 = domain.territories.create(data, { number: '2' }, ctx());
  const rows = [
    { territoryId: t1.id, memberId: m.id, assignedAt: '2017-03-15', returnedAt: '2017-07-05' },
    { territoryId: t1.id, newName: 'მერაბი ბალავაძე', assignedAt: '2018-01-10', returnedAt: '2018-05-01' },
    { territoryId: t2.id, newName: 'მერაბი  ბალავაძე', assignedAt: '2025-08-16', returnedAt: null },
  ];
  const r = domain.assignments.importHistory(data, { rows }, ctx());
  assert.deepEqual(r, { added: 3, skipped: 0, newMembers: 1 });
  const merab = data.members.find((x) => x.name === 'მერაბი ბალავაძე');
  assert.equal(merab.active, false);
  assert.equal(data.assignments.filter((a) => a.memberId === merab.id).length, 2);
  assert.equal(data.assignments.find((a) => a.territoryId === t2.id).returnedAt, null);
  assert.equal(data.log.at(-1).action, 'import');
  // მეორედ იგივე — გამოტოვდება (დაუბრუნებელი ხელახლა ვერ შემოვა, ამიტომ მის გარეშე)
  const again = domain.assignments.importHistory(data, { rows: rows.slice(0, 2) }, ctx());
  assert.deepEqual(again, { added: 0, skipped: 2, newMembers: 0 });
  // უბანი უკვე გაცემულია — დაუბრუნებელი ჩანაწერი ვერ შემოვა, და არაფერი იცვლება
  const before = data.assignments.length;
  assert.throws(() => domain.assignments.importHistory(data, { rows: [rows[0], { ...rows[2], assignedAt: '2025-09-01' }] }, ctx()), /უკვე გაცემულია/);
  assert.equal(data.assignments.length, before);
  assert.throws(() => domain.assignments.importHistory(data, { rows: [{ ...rows[0], returnedAt: '2016-01-01' }] }, ctx()), /ადრე/);
  assert.throws(() => domain.assignments.importHistory(data, { rows: [{ territoryId: t1.id, memberId: m.id, assignedAt: '2016-01-01', returnedAt: null }] }, ctx()), /დაბრუნება აკლია/);
  assert.throws(() => domain.assignments.importHistory(data, { rows: [{ ...rows[0], assignedAt: '2027-01-01', returnedAt: null }] }, ctx()), /მომავალში/);
});
