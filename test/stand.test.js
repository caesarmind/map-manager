'use strict';

// სტენდის ცხრილი (src/stand.js): კვირის განრიგი, თვის შევსება, ავტომატური განაწილება, შერწყმა, სარკე, ტექსტები.
const test = require('node:test');
const assert = require('node:assert/strict');

const stand = require('../src/stand');

let n = 0;
const ctx = (now = '2026-12-01T10:00:00.000Z') => ({ now: () => now, uuid: () => `id-${++n}` });
/** განმეორებადი „შემთხვევითი“ რიცხვები */
const rngOf = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const GROUPS = [
  { id: 'g1', name: 'ჯგუფი 1', meetings: [{ weekday: 4, time: '10:00' }] },
  { id: 'g2', name: 'ჯგუფი 2', meetings: [{ weekday: 7, time: '18:00' }] },
];
const PEOPLE = [
  { id: 'm1', name: 'ნინო ბერიძე', phone: '+995 555 00 00 01', active: true, gender: 'f', pioneer: true, groupId: 'g1', email: 'x@example.com', notes: 'საიდუმლო' },
  { id: 'm2', name: 'გელა კაპანაძე', phone: '', active: true, gender: 'm', groupId: 'g2' },
  { id: 'm3', name: 'მაია ლომიძე', phone: '555000003', active: false, gender: 'f', groupId: 'g1' },
  { id: 'm4', name: 'ლანა ჭოლარია', phone: '', active: true, gender: 'f', pioneer: true, groupId: 'g2' },
  { id: 'm5', name: 'დათო ცხაკაია', phone: '', active: true, gender: 'm', groupId: 'g2' },
  { id: 'm6', name: 'თამარ ლომაია', phone: '', active: true, gender: 'f', groupId: 'g2' },
  { id: 'm7', name: 'შოთა გოგია', phone: '', active: true, gender: 'm', pioneer: true, groupId: 'g1' },
];

function seed(people = PEOPLE, groups = GROUPS) {
  const doc = stand.empty();
  stand.mirrorMembers(doc, people, 'ცენტრი', groups);
  return doc;
}

test('სარკეში გადადის მხოლოდ ის, რაც ცხრილს სჭირდება; ელფოსტა და შენიშვნა — არა', () => {
  const doc = seed();
  assert.deepEqual(Object.keys(doc.members[0]).sort(), ['active', 'gender', 'groupId', 'id', 'name', 'phone', 'pioneer']);
  assert.equal(doc.congregationName, 'ცენტრი');
  assert.equal(doc.groups.length, 2);
  assert.equal(JSON.stringify(doc).includes('საიდუმლო'), false);
  assert.equal(JSON.stringify(doc).includes('x@example.com'), false);
});

test('სარკე: უცვლელ სიაზე false; ტელეფონის, ჯგუფის დროის ან კრების სახელის შეცვლაზე true', () => {
  const doc = seed();
  const list = doc.members.map((m) => ({ ...m }));
  assert.equal(stand.mirrorMembers(doc, [...list].reverse(), 'ცენტრი', GROUPS), false, 'რიგი არ ითვლება');
  list[1].phone = '+995 555 11 22 33';
  assert.equal(stand.mirrorMembers(doc, list, 'ცენტრი', GROUPS), true);
  assert.equal(doc.members.find((m) => m.id === 'm2').phone, '+995 555 11 22 33');
  assert.equal(stand.mirrorMembers(doc, list, 'სხვა სახელი', GROUPS), true);
  const moved = [{ ...GROUPS[0], meetings: [{ weekday: 4, time: '11:00' }] }, GROUPS[1]];
  assert.equal(stand.mirrorMembers(doc, list, 'სხვა სახელი', moved), true);
  assert.equal(doc.groups.find((g) => g.id === 'g1').meetings[0].time, '11:00');
});

test('კვირის განრიგი: დროის შემოწმება, ცვლის ხანგრძლივობა და გადაფარვის აკრძალვა', () => {
  const doc = seed();
  assert.throws(() => stand.pattern.create(doc, { weekday: 1, from: '12:00', to: '10:00' }, ctx()), /გვიან/);
  assert.throws(() => stand.pattern.create(doc, { weekday: 1, from: '25:00', to: '26:00' }, ctx()), /10:00/);
  assert.throws(() => stand.pattern.create(doc, { weekday: 8, from: '10:00', to: '12:00' }, ctx()), /კვირის დღე/);
  assert.throws(() => stand.pattern.create(doc, { weekday: 1, from: '10:00', to: '11:00', len: 90 }, ctx()), /გრძელი/);
  const p = stand.pattern.create(doc, { weekday: 4, from: '11:00', to: '17:00', len: 60, who: 'pioneers', count: 3 }, ctx());
  assert.deepEqual([p.len, p.who, p.count], [60, 'pioneers', 3]);
  assert.deepEqual(stand.pattern.parts(p).map((x) => x.from), ['11:00', '12:00', '13:00', '14:00', '15:00', '16:00']);
  assert.throws(() => stand.pattern.create(doc, { weekday: 4, from: '16:30', to: '18:00' }, ctx()), /უკვე არის/);
  const whole = stand.pattern.create(doc, { weekday: 1, from: '9:30', to: '11:30' }, ctx());
  assert.deepEqual([whole.from, whole.len, whole.who, whole.count], ['09:30', 120, 'all', 2], 'ხანგრძლივობის გარეშე — ერთი ცვლა');
  const odd = stand.pattern.create(doc, { weekday: 2, from: '10:00', to: '12:30', len: 60 }, ctx());
  assert.equal(stand.pattern.parts(odd).length, 2, 'ნარჩენი ნახევარი საათი ცვლად არ იქცევა');
});

test('თვის შევსება: 2026 წლის დეკემბერში 5 ხუთშაბათია, თითოზე 6 საათიანი ცვლა; ხელახლა შევსება არაფერს აორმაგებს', () => {
  const doc = seed();
  stand.pattern.create(doc, { weekday: 4, from: '11:00', to: '17:00', len: 60, who: 'pioneers' }, ctx());
  assert.equal(stand.fillMonth(doc, 2026, 12, ctx()), 30);
  assert.equal(stand.fillMonth(doc, 2026, 12, ctx()), 0);
  const list = stand.monthSlots(doc, 2026, 12);
  assert.deepEqual([list[0].date, list[0].from, list[0].to, list[0].who, list[0].count], ['2026-12-03', '11:00', '12:00', 'pioneers', 2]);
  assert.equal(list[29].date, '2026-12-31');
  assert.throws(() => stand.fillMonth(stand.empty(), 2026, 12, ctx()), /განრიგი/);
});

test('ავტომატური განაწილება: მხოლოდ პიონერები, ჯგუფის დრო, ძმები და დები ცალ-ცალკე, ერთ დროს ერთგან', () => {
  const doc = seed();
  stand.pattern.create(doc, { weekday: 4, from: '11:00', to: '13:00', len: 60 }, ctx()); // ხუთშაბათი: g1-ის შეხვედრა 10:00
  stand.pattern.create(doc, { weekday: 6, from: '10:00', to: '11:00', len: 60, who: 'pioneers' }, ctx());
  stand.fillMonth(doc, 2026, 12, ctx());
  const r = stand.autoAssign(doc, 2026, 12, { rng: rngOf(7), ctx: ctx() });
  assert.equal(r.short, 0);
  const by = new Map(doc.members.map((m) => [m.id, m]));
  for (const s of stand.monthSlots(doc, 2026, 12)) {
    const who = s.memberIds.map((id) => by.get(id));
    assert.equal(who.length, 2);
    assert.ok(who.every((m) => m.active), 'არააქტიური არ ინიშნება');
    assert.equal(new Set(who.map((m) => m.gender)).size, 1, `${s.date} ${s.from}: ძმა და და ერთად`);
    if (s.who === 'pioneers') assert.ok(who.every((m) => m.pioneer), 'პიონერების ცვლაში მხოლოდ პიონერებია');
    // 11:00–12:00 ცვლა g1-ის შეხვედრიდან (10:00) ერთ საათშია; 12:00–13:00 უკვე არა
    if (stand.weekdayOf(s.date) === 4 && s.from === '11:00') assert.ok(who.every((m) => m.groupId !== 'g1'), 'ჯგუფის შეხვედრას ემთხვევა');
  }
  assert.equal(stand.clashes(doc, 2026, 12).length, 0);
});

test('ავტომატური განაწილება: ხელით ჩაწერილი რჩება, დატვირთვა თანაბარია, წყვილები იცვლება', () => {
  const women = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: `და ${id}`, active: true, gender: 'f' }));
  const doc = seed(women, []);
  stand.pattern.create(doc, { weekday: 6, from: '10:00', to: '12:00', len: 60 }, ctx());
  stand.fillMonth(doc, 2026, 11, ctx());
  stand.fillMonth(doc, 2026, 12, ctx());
  const first = stand.monthSlots(doc, 2026, 12)[0];
  stand.slots.update(doc, first.id, { memberIds: ['a'] }, ctx());
  stand.autoAssign(doc, 2026, 11, { rng: rngOf(3), ctx: ctx() });
  stand.autoAssign(doc, 2026, 12, { rng: rngOf(5), ctx: ctx() });
  assert.equal(stand.monthSlots(doc, 2026, 12)[0].memberIds[0], 'a', 'ხელით ჩაწერილი ადგილზეა');
  const counts = [...stand.memberCounts(doc, 2026, 12).values()];
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `თანაბრად: ${counts}`);
  const pairs = new Map();
  for (const s of stand.live(doc.slots)) {
    const k = [...s.memberIds].sort().join('+');
    pairs.set(k, (pairs.get(k) || 0) + 1);
  }
  // 4 ადამიანი → 6 შესაძლო წყვილი, 16–18 ცვლა: არცერთი წყვილი არ უნდა ჭარბობდეს
  assert.equal(pairs.size, 6, 'ყველა წყვილი გამოყენებულია');
  assert.ok(Math.max(...pairs.values()) - Math.min(...pairs.values()) <= 2, `წყვილები: ${[...pairs.values()]}`);
  assert.equal(stand.autoAssign(doc, 2026, 12, { ctx: ctx() }).filled, 0, 'სავსე თვეს არ ეხება');
});

test('ავტომატური განაწილება: ვინც არ ერგება, ცვლა ცარიელი რჩება და ეს ითვლება', () => {
  const doc = seed([{ id: 'a', name: 'ძმა', active: true, gender: 'm' }, { id: 'b', name: 'და', active: true, gender: 'f' }], []);
  stand.pattern.create(doc, { weekday: 6, from: '10:00', to: '11:00' }, ctx());
  stand.fillMonth(doc, 2026, 12, ctx());
  const r = stand.autoAssign(doc, 2026, 12, { rng: rngOf(), ctx: ctx() });
  assert.equal(r.short, 4, 'ძმა და და ერთად არ ჯდება — ყველა ცვლა ნაკლულია');
  stand.setRules(doc, { sameGender: false }, ctx());
  assert.equal(stand.autoAssign(doc, 2026, 12, { rng: rngOf(), ctx: ctx() }).short, 0, 'წესის გამორთვის შემდეგ ივსება');
  assert.throws(() => stand.autoAssign(doc, 2027, 1), /შექმენით/);
});

test('whyNot: მიზეზი, რატომ არ ერგება მაუწყებელი ცვლას; წესი 1,5 საათზე უფრო მეტს გამორიცხავს', () => {
  const doc = seed();
  const s = stand.slots.create(doc, { date: '2026-12-03', from: '11:30', to: '12:30', who: 'pioneers' }, ctx());
  const m = (id) => doc.members.find((x) => x.id === id);
  assert.equal(stand.whyNot(doc, s, m('m3')), 'inactive');
  assert.equal(stand.whyNot(doc, s, m('m2')), 'pioneer');
  assert.equal(stand.whyNot(doc, s, m('m4')), '');
  assert.equal(stand.whyNot(doc, s, m('m1')), '', '10:00-ის შეხვედრა 11:30-ის ცვლამდე საათნახევრით ადრეა');
  stand.setRules(doc, { gap: 90 }, ctx());
  assert.equal(stand.whyNot(doc, s, m('m1')), 'group');
  stand.setRules(doc, { gap: 0 }, ctx());
  assert.equal(stand.whyNot(doc, s, m('m1')), '', 'გამორთული წესი');
  const other = stand.slots.create(doc, { date: '2026-12-03', from: '12:00', to: '13:00', memberIds: ['m4'] }, ctx());
  assert.equal(stand.whyNot(doc, s, m('m4')), 'busy');
  assert.equal(stand.clashes(doc, 2026, 12).length, 0);
  stand.slots.update(doc, s.id, { memberIds: ['m4'] }, ctx());
  assert.deepEqual(stand.clashes(doc, 2026, 12).map((c) => [c.memberId, c.b]), [['m4', other.id]]);
});

test('დათვლა, ცარიელების წაშლა და თვის გასუფთავება', () => {
  const doc = seed();
  const a = stand.slots.create(doc, { date: '2026-12-05', from: '10:00', to: '12:00', memberIds: ['m1', 'm2', 'zzz'] }, ctx());
  stand.slots.create(doc, { date: '2026-12-05', from: '12:00', to: '14:00', memberIds: ['m1'] }, ctx());
  stand.slots.create(doc, { date: '2026-12-06', from: '10:00', to: '12:00' }, ctx());
  assert.deepEqual(a.memberIds, ['m1', 'm2'], 'უცნობი id იფილტრება');
  assert.throws(() => stand.slots.create(doc, { date: '2026-12-05', from: '10:00', to: '11:00' }, ctx()), /უკვე არის/);
  assert.equal(stand.memberCounts(doc, 2026, 12).get('m1'), 2);
  assert.equal(stand.clearEmpty(doc, 2026, 12, ctx()), 1);
  assert.equal(stand.monthSlots(doc, 2026, 12).length, 2);
  assert.equal(stand.clearAssigned(doc, 2026, 12, ctx()), 2);
  assert.equal(stand.memberCounts(doc, 2026, 12).size, 0);
});

test('გასული დღეები: გასუფთავება, წაშლა და ავტომატური განაწილება მათ არ ცვლის', () => {
  const doc = seed();
  const mk = (date, memberIds) => stand.slots.create(doc, { date, from: '10:00', to: '11:00', memberIds }, ctx());
  mk('2026-12-03', ['m1', 'm2']);
  mk('2026-12-04', []);
  mk('2026-12-10', ['m1']); // დღეს
  mk('2026-12-11', ['m2']);
  mk('2026-12-12', []);
  const at = (date) => stand.monthSlots(doc, 2026, 12).find((s) => s.date === date);
  const opts = { ...ctx(), today: '2026-12-10' };
  assert.deepEqual(stand.aheadSlots(doc, 2026, 12, opts).map((s) => s.date), ['2026-12-10', '2026-12-11', '2026-12-12']);

  stand.autoAssign(doc, 2026, 12, { ctx: ctx(), today: '2026-12-10', rng: () => 0 });
  assert.deepEqual(at('2026-12-04').memberIds, [], 'გასულ ცარიელ ცვლაში ხალხი აღარ იწერება');

  stand.clearAssigned(doc, 2026, 12, opts);
  assert.deepEqual(at('2026-12-03').memberIds, ['m1', 'm2'], 'ვინ იდგა, რჩება');
  assert.deepEqual(at('2026-12-10').memberIds, []);

  stand.slots.update(doc, at('2026-12-11').id, { memberIds: ['m2'] }, ctx());
  assert.equal(stand.clearEmpty(doc, 2026, 12, opts), 2);
  assert.deepEqual(stand.monthSlots(doc, 2026, 12).map((s) => s.date), ['2026-12-03', '2026-12-04', '2026-12-11']);
  assert.equal(stand.clearAll(doc, 2026, 12, opts), 1);
  assert.deepEqual(stand.monthSlots(doc, 2026, 12).map((s) => s.date), ['2026-12-03', '2026-12-04']);
  assert.equal(stand.clearAll(doc, 2026, 12, ctx()), 2, 'today-ს გარეშე მთელი პერიოდი');
});

test('gaps: ვინ არ არის ჯგუფში და ვის არ აქვს მითითებული ძმა / და', () => {
  const doc = seed([...PEOPLE, { id: 'm8', name: 'ახალი', active: true }, { id: 'm9', name: 'წაშლილ ჯგუფში', active: true, gender: 'm', groupId: 'gone' }]);
  const g = stand.gaps(doc);
  assert.deepEqual(g.noGroup.map((m) => m.id).sort(), ['m8', 'm9']);
  assert.deepEqual(g.noGender.map((m) => m.id), ['m8']);
});

test('groupNames: ჯგუფი ზედამხედველის გვარით; ერთნაირი გვარი სახელით განირჩევა, ზედამხედველის გარეშე ჯგუფის სახელი რჩება', () => {
  const m = [
    { id: 'a', name: 'გელა  ლომიძე ' },
    { id: 'b', name: 'დათო ლომიძე' },
    { id: 'c', name: 'ნიკა ბერიძე' },
  ];
  const names = (over) => [...stand.groupNames(over.map((o, i) => ({ id: `g${i}`, name: `ჯგუფი ${i + 1}`, ...(o ? { overseerId: o } : {}) })), m).values()];
  assert.deepEqual(names(['a', 'c', '', 'gone']), ['ლომიძე', 'ბერიძე', 'ჯგუფი 3', 'ჯგუფი 4']);
  assert.deepEqual(names(['a', 'b', 'c']), ['გელა  ლომიძე', 'დათო ლომიძე', 'ბერიძე']);
  assert.deepEqual(names(['c', 'c']), ['ბერიძე · ჯგუფი 1', 'ბერიძე · ჯგუფი 2']);
  // ფაილში ჩაწერილ სახელს (ზედამხედველის id-ის გარეშე) მეორედ აღარ ეხება
  const saved = stand.namedGroups([{ id: 'g1', name: 'ჯგუფი 1', overseerId: 'a' }], m);
  assert.equal(saved[0].name, 'ლომიძე');
  assert.equal(stand.groupNames([{ id: 'g1', name: saved[0].name }], m).get('g1'), 'ლომიძე');
});

test('twice: ერთი ადამიანი სიაში ორჯერ — სიტყვების რიგი და ასოები არ ითვლება, ჩანს ორივე ჯგუფი', () => {
  const groups = [{ id: 'g1', name: 'ჯგუფი 1' }, { id: 'g2', name: 'ჯგუფი 2' }];
  const members = [
    { id: 'a', name: 'ნინო ბერიძე', active: true, groupId: 'g1' },
    { id: 'b', name: 'ბერიძე  ნინო', active: true, groupId: 'g2' },
    { id: 'c', name: 'გიორგი კაპანაძე', active: true, groupId: 'g1' },
    { id: 'd', name: 'Giorgi Kapanadze', active: true, groupId: 'g1' },
    { id: 'e', name: 'გიორგი კაპანაძე', active: false, groupId: 'g2' },
    { id: 'f', name: 'ლევანი', active: true, groupId: 'g1' },
    { id: 'g', name: 'ლევანი', active: true, groupId: 'g1' },
  ];
  const t = stand.twice(members, groups);
  assert.deepEqual(t.map((x) => [x.members.map((m) => m.id).sort(), x.groups]), [
    [['c', 'e'], ['ჯგუფი 1', 'ჯგუფი 2']],
    [['f', 'g'], ['ჯგუფი 1']],
    [['a', 'b'], ['ჯგუფი 1', 'ჯგუფი 2']],
  ]);
  const doc = seed([...PEOPLE, { id: 'x1', name: PEOPLE[0].name.toUpperCase(), active: true }]);
  assert.equal(stand.gaps(doc).twice.length, 1);
});

test('similar: ვერ ნაპოვნი სახელის მსგავსი მაუწყებლები — ასოს შეცდომა, ორმაგი გვარი, მხოლოდ სახელი', () => {
  const members = [
    { id: 'a', name: 'ნინო ბერიძე' },
    { id: 'b', name: 'ნინო ბერიძე-კაპანაძე' },
    { id: 'c', name: 'გიორგი კაპანაძე' },
    { id: 'd', name: 'ლევან ჩიქოვანი' },
  ];
  const ids = (name, skip) => stand.similar(name, members, 3, skip).map((m) => m.id);
  assert.deepEqual(ids('ნინა ბერიძე'), ['a']);
  assert.deepEqual(ids('კაპანაძე ნინო ბერიძე'), ['a']);
  assert.deepEqual(ids('გიორგი კაპანაძ'), ['c']);
  assert.deepEqual(ids('ლევან'), ['d']);
  assert.deepEqual(ids('ნინა ბერიძე', new Set([stand.nameKey('ნინო ბერიძე')])), []);
  assert.deepEqual(ids('სულ სხვა ადამიანი'), []);
  assert.equal(stand.nameKey(' ბერიძე,  ნინო '), stand.nameKey('ნინო ბერიძე'));
});

test('შერწყმა: ორივე მხარის ცვლილება რჩება, გვიანი იმარჯვებს, წაშლილი არ ცოცხლდება', () => {
  const base = seed();
  const s1 = stand.slots.create(base, { date: '2026-12-05', from: '10:00', to: '12:00' }, ctx('2026-12-01T10:00:00.000Z'));
  const s2 = stand.slots.create(base, { date: '2026-12-12', from: '10:00', to: '12:00' }, ctx('2026-12-01T10:00:00.000Z'));
  const A = stand.normalize(JSON.parse(JSON.stringify(base)));
  const B = stand.normalize(JSON.parse(JSON.stringify(base)));
  stand.slots.update(A, s1.id, { memberIds: ['m1'] }, ctx('2026-12-02T10:00:00.000Z'));
  stand.slots.update(B, s1.id, { memberIds: ['m2'] }, ctx('2026-12-02T11:00:00.000Z'));
  stand.slots.remove(A, s2.id, ctx('2026-12-02T12:00:00.000Z'));
  stand.slots.create(B, { date: '2026-12-19', from: '10:00', to: '12:00' }, ctx('2026-12-02T09:00:00.000Z'));
  stand.setRules(A, { gap: 90 }, ctx('2026-12-02T13:00:00.000Z'));
  for (const m of [stand.merge(A, B, { membersFrom: 'remote' }), stand.merge(B, A, { membersFrom: 'local' })]) {
    assert.deepEqual(stand.byId(m.slots, s1.id).memberIds, ['m2'], 'გვიანი ცვლილება');
    assert.equal(stand.byId(m.slots, s2.id), null, 'წაშლილი');
    assert.equal(stand.live(m.slots).length, 2);
    assert.equal(m.rules.gap, 90, 'წესებიც გვიანით');
  }
});

test('შერწყმა: მაუწყებლები და ჯგუფები მთავარი პროგრამიდან მოდის, ძველი წაშლილები ქრება', () => {
  const local = seed();
  const remote = stand.normalize(JSON.parse(JSON.stringify(local)));
  remote.members = [{ id: 'evil', name: 'ჩამატებული', phone: '', active: true }];
  remote.groups = [];
  remote.congregationName = 'გადარქმეული';
  const s = stand.slots.create(local, { date: '2026-01-05', from: '10:00', to: '12:00' }, ctx('2026-01-01T10:00:00.000Z'));
  stand.slots.remove(local, s.id, ctx('2026-01-02T10:00:00.000Z'));
  const fromMain = stand.merge(local, remote, { membersFrom: 'local', now: '2026-12-20T00:00:00.000Z' });
  assert.equal(fromMain.members.length, PEOPLE.length);
  assert.equal(fromMain.groups.length, 2);
  assert.equal(fromMain.congregationName, 'ცენტრი');
  assert.equal(fromMain.slots.length, 0, '90 დღეზე ძველი წაშლის ნიშანი აღარ ინახება');
  const fromResp = stand.merge(local, remote, { membersFrom: 'remote' });
  assert.deepEqual(fromResp.members.map((m) => m.id), ['evil'], 'პასუხისმგებელთან სია Drive-იდან მოდის');
});

test('normalize: გაფუჭებული ან უცხო მონაცემი პროგრამას არ აჩერებს; ადგილიანი ძველი ჩანაწერი იკითხება', () => {
  assert.deepEqual(stand.normalize(null), stand.empty());
  const d = stand.normalize({
    rev: '7',
    members: [{ id: 'm1', name: 'ა', gender: 'x', pioneer: 'yes', groupId: '<b>' }, { id: '<script>', name: 'ბ' }, null, { id: 'm2' }],
    groups: [{ id: 'g1', name: 'ჯ', meetings: [{ weekday: 9, time: '10:00' }, { weekday: 2, time: '7:5' }, { weekday: 2, time: '18:00' }] }, { id: 'g1', name: 'ორეული' }, 'x'],
    rules: { gap: 17, sameGender: 0 },
    places: [{ id: 'p1', name: 'ბაზარი' }],
    pattern: [{ id: 'x', weekday: 9, from: '10:00', to: '12:00' }, { id: 'y', weekday: 6, from: '10:00', to: '12:00', placeId: 'p1', len: 5 }],
    slots: [{ id: 's', date: '2026-13-40', from: '10:00', to: '12:00' }, { id: 's2', date: '2026-12-05', from: '10:00', to: '12:00', placeId: 'p1', memberIds: ['m1', 'm1', 5], count: 99, who: 'x' }],
  });
  assert.equal(d.rev, 7);
  assert.deepEqual(d.members, [{ id: 'm1', name: 'ა', phone: '', active: true, gender: '', pioneer: false, groupId: '' }]);
  assert.deepEqual(d.groups, [{ id: 'g1', name: 'ჯ', meetings: [{ weekday: 2, time: '18:00' }] }]);
  assert.deepEqual([d.rules.gap, d.rules.sameGender], [60, true]);
  assert.equal(d.places, undefined);
  assert.deepEqual(d.pattern.map((p) => [p.id, p.len]), [['y', 120]]);
  assert.deepEqual(d.slots.map((s) => [s.id, s.memberIds, s.count, s.who, s.placeId]), [['s2', ['m1'], 2, 'all', undefined]]);
});

test('ტექსტები: მთელი თვე და ერთი მაუწყებლის ცვლები', () => {
  const doc = seed();
  stand.slots.create(doc, { date: '2026-12-05', from: '10:00', to: '11:00', memberIds: ['m1', 'm2'] }, ctx());
  stand.slots.create(doc, { date: '2026-12-12', from: '10:00', to: '11:00' }, ctx());
  const all = stand.monthText(doc, 2026, 12);
  assert.match(all, /დეკემბერი 2026 · ცენტრი/);
  assert.match(all, /შაბ 05\.12 · 10:00–11:00: ნინო ბერიძე, გელა კაპანაძე/);
  assert.match(all, /შაბ 12\.12 · 10:00–11:00: —/);
  const mine = stand.memberText(doc, 'm1', 2026, 12);
  assert.match(mine, /გამარჯობა, ნინო ბერიძე!/);
  assert.match(mine, /შაბ 05\.12 · 10:00–11:00 \(თქვენთან ერთად: გელა კაპანაძე\)/);
  assert.doesNotMatch(mine, /12\.12/);
  assert.match(stand.memberText(doc, 'm4', 2026, 12), /ცვლები არ არის/);
});

test('same: rev და რიგი არ ითვლება, შინაარსი ითვლება', () => {
  const a = seed();
  stand.slots.create(a, { date: '2026-12-05', from: '10:00', to: '12:00' }, ctx());
  const b = stand.normalize(JSON.parse(JSON.stringify(a)));
  b.rev = 9;
  b.members.reverse();
  assert.equal(stand.same(a, b), true);
  b.slots[0].notes = 'წვიმაში არ გავდივართ';
  assert.equal(stand.same(a, b), false);
});

test('კვირის განრიგის რედაქტირება: დრო, ხანგრძლივობა, ვინ; გადაფარვა სხვა სტრიქონთან — უარი', () => {
  const doc = seed();
  const a = stand.pattern.create(doc, { weekday: 4, from: '11:00', to: '17:00', len: 60 }, ctx());
  const b = stand.pattern.create(doc, { weekday: 7, from: '12:00', to: '15:00', len: 60 }, ctx());
  stand.pattern.update(doc, a.id, { from: '10:00', to: '14:00', len: 120, who: 'pioneers', count: 3 }, ctx('2026-12-02T10:00:00.000Z'));
  assert.deepEqual([a.from, a.to, a.len, a.who, a.count, a.updatedAt], ['10:00', '14:00', 120, 'pioneers', 3, '2026-12-02T10:00:00.000Z']);
  assert.equal(stand.pattern.parts(a).length, 2);
  // მხოლოდ დღის შეცვლა — დანარჩენი რჩება
  stand.pattern.update(doc, a.id, { weekday: 2 }, ctx());
  assert.deepEqual([a.weekday, a.from, a.len, a.who], [2, '10:00', 120, 'pioneers']);
  assert.throws(() => stand.pattern.update(doc, a.id, { weekday: 7, from: '14:00', to: '16:00' }, ctx()), /უკვე არის/);
  assert.throws(() => stand.pattern.update(doc, a.id, { len: 600 }, ctx()), /გრძელი/);
  assert.throws(() => stand.pattern.update(doc, 'nope', {}, ctx()), /ვერ მოიძებნა/);
  // დროის შემოკლებისას ცვლის სიგრძე მთელ დროს არ აჭარბებს
  stand.pattern.update(doc, b.id, { from: '12:00', to: '12:30' }, ctx());
  assert.equal(b.len, 30);
});

test('სვეტები კვირის დღეებით და ბეჭდვის ნაწილები (დღე × ვინ მონაწილეობს)', () => {
  const doc = seed();
  stand.pattern.create(doc, { weekday: 2, from: '10:00', to: '12:00', len: 60, who: 'pioneers' }, ctx());
  stand.pattern.create(doc, { weekday: 4, from: '11:00', to: '13:00', len: 60 }, ctx());
  stand.pattern.create(doc, { weekday: 7, from: '12:00', to: '13:00', len: 60 }, ctx());
  stand.fillMonth(doc, 2026, 12, ctx());
  const cols = stand.columns(doc, 2026, 12);
  assert.deepEqual(cols.map((c) => c.weekday), [2, 4, 7]);
  // ერთი კვირის დღის ყველა თარიღი ერთ სვეტშია, თარიღის რიგით
  assert.deepEqual(cols[1].days.map((d) => d.date), ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
  assert.equal(cols[1].days[0].slots.length, 2);
  const parts = stand.parts(doc, 2026, 12);
  assert.deepEqual(parts.map((p) => p.key), ['2|pioneers', '4|all', '7|all']);
  assert.equal(parts[0].slots, 10);
  // არჩეული ნაწილები: მხოლოდ პიონერების სამშაბათი
  const only = stand.columns(doc, 2026, 12, ['2|pioneers']);
  assert.deepEqual(only.map((c) => c.weekday), [2]);
  assert.equal(stand.columns(doc, 2026, 12, []).length, 0);
  assert.match(stand.dayTitle('2026-12-03'), /^3 დეკემბერი \(ხუთშაბათი\)$/);
});

test('Excel-ის ფურცელი: სვეტებად კვირის დღეები, ძმა და და წერტილით გამოირჩევა', () => {
  const doc = seed();
  stand.pattern.create(doc, { weekday: 4, from: '11:00', to: '13:00', len: 60 }, ctx());
  stand.pattern.create(doc, { weekday: 7, from: '12:00', to: '13:00', len: 60 }, ctx());
  stand.fillMonth(doc, 2026, 12, ctx());
  const [first, second] = stand.monthSlots(doc, 2026, 12);
  stand.slots.update(doc, first.id, { memberIds: ['m2', 'm5'] }, ctx());
  stand.slots.update(doc, second.id, { memberIds: ['m4'] }, ctx());
  const sheet = stand.monthSheet(doc, 2026, 12);
  assert.match(sheet.rows[0][0].v, /სტენდის განრიგი — დეკემბერი 2026 · ცენტრი/);
  // ხუთშაბათი: A–C სვეტები, D ცარიელი, კვირა: E–G
  assert.equal(sheet.rows[2][0].v, '3 დეკემბერი (ხუთშაბათი)');
  assert.equal(sheet.rows[2][4].v, '6 დეკემბერი (კვირა)');
  assert.ok(sheet.merges.includes('A1:G1'), 'სათაური მთელ სიგანეზეა');
  assert.ok(sheet.merges.includes('A3:C3') && sheet.merges.includes('E3:G3'));
  assert.deepEqual(sheet.rows[3].slice(0, 3).map((c) => [c.v, c.s]), [['11:00 - 12:00', 'time'], ['გელა კაპანაძე', 'm'], ['დათო ცხაკაია', 'm']]);
  assert.deepEqual(sheet.rows[4].slice(0, 3).map((c) => [c.v, c.s]), [['12:00 - 13:00', 'time'], ['ლანა ჭოლარია', 'f'], ['', 'plain']]);
  assert.equal(sheet.cols.length, 8);
  assert.equal(sheet.landscape, false);
  assert.equal(stand.monthSheet(doc, 2026, 12, ['7|all']).rows[2][0].v, '6 დეკემბერი (კვირა)');
  // ტექსტიც მხოლოდ არჩეულ დღეებს შეიცავს
  assert.doesNotMatch(stand.monthText(doc, 2026, 12, ['7|all']), /ხუთშ|გელა/);
  assert.match(stand.monthText(doc, 2026, 12, ['4|all']), /გელა კაპანაძე/);
});

test('ჯგუფების დაფა: ზედამხედველი, ძმები, დები (შიგნით გვარით); ჯგუფის გარეშე დარჩენილები ბოლოს', () => {
  const people = [...PEOPLE, { id: 'm8', name: 'ზურა აბაშიძე', active: true }, { id: 'm9', name: 'ძველი ჯგუფელი', active: true, groupId: 'gone' }];
  const board = stand.groupBoard(GROUPS, people);
  assert.deepEqual(board.map((g) => g.id), ['g1', 'g2', '']);
  // სტენდზე არმდგომიც (m3) ჩანს — ჯგუფი სტენდს არ ეხება; ჯერ ძმა, მერე დები გვარით
  assert.deepEqual(board[0].members.map((m) => m.name), ['შოთა გოგია', 'ნინო ბერიძე', 'მაია ლომიძე']);
  // ზედამხედველი პირველია; ვისაც ძმა/და არ უწერია — ბოლოში
  const more = [...PEOPLE, { id: 'x1', name: 'უცნობი აბაშიძე', active: true, groupId: 'g2' }];
  assert.deepEqual(stand.groupBoard([{ ...GROUPS[1], overseerId: 'm5' }], more)[0].members.map((m) => m.id), ['m5', 'm2', 'm6', 'm4', 'x1']);
  assert.deepEqual(board[2].members.map((m) => m.id).sort(), ['m8', 'm9']);
  // ფურცლის სათაურში მხოლოდ დროა; დროის გარეშე — სახელი
  assert.equal(stand.groupHead(board[0]), 'ხუთშაბათი 10:00');
  assert.equal(stand.groupHeadFull(board[0]), 'ჯგუფი 1 · ხუთშაბათი 10:00');
  assert.equal(stand.groupHead(board[2]), 'ჯგუფის გარეშე');
  assert.equal(stand.groupBoard(GROUPS, PEOPLE).length, 2);
  const sheet = stand.groupsSheet([{ ...GROUPS[0], overseerId: 'm1' }, GROUPS[1]], people, 'ჯგუფები · ვაკე');
  assert.equal(sheet.rows[0][0].v, 'ჯგუფები · ვაკე');
  assert.deepEqual(sheet.rows[1].map((c) => c.s), ['green', 'green', 'head']);
  assert.equal(sheet.rows[1][0].v, 'ხუთშაბათი 10:00');
  assert.equal(sheet.rows.length, 2 + 4);
  assert.deepEqual(sheet.rows.slice(2, 5).map((r) => r[0].v), ['ნინო ბერიძე', 'შოთა გოგია', 'მაია ლომიძე'], 'Excel-შიც ზედამხედველი პირველია');
  assert.equal(sheet.rows[5][0].v, '');
  // მზა დაფის რიგი (ასლში ძმა/და არ წერია) უცვლელი რჩება
  const kept = stand.boardSheet([{ id: 'g', name: 'გ', times: [], members: [{ name: 'შოთა გოგია' }, { name: 'ნინო ბერიძე' }] }], 'ჯგუფები');
  assert.deepEqual(kept.rows.slice(2, 4).map((r) => r[0].v), ['შოთა გოგია', 'ნინო ბერიძე']);
});

test('ჯგუფების Excel ერთ A4-ზე ეტევა: ბევრი ჯგუფი რიგებად იყოფა, სვეტი ყველაზე გრძელ სახელს იტევს', () => {
  const groups = (n) => Array.from({ length: n }, (_, i) => ({ id: `q${i}`, name: `ჯგუფი ${i + 1}`, meetings: [] }));
  const people = (n, per) => Array.from({ length: n * per }, (_, i) => ({ id: `p${i}`, name: `მარიამ-ელისაბედ მამულაშვილი ${i}`, groupId: `q${i % n}`, active: true }));
  for (const [n, per] of [[1, 5], [3, 20], [4, 22], [8, 18], [12, 15]]) {
    const s = stand.groupsSheet(groups(n), people(n, per));
    assert.equal(s.onePage, true);
    assert.equal(s.rows.flat().filter((c) => c.s === 'green').length, n, 'ყველა ჯგუფი ერთხელ');
    assert.equal(s.rows.flat().filter((c) => c.s === 'plain' && c.v).length, n * per, 'არავინ აკლია');
    assert.ok(s.rows.every((r) => r.length <= s.cols.length));
    assert.ok(s.cols.every((w) => w >= 30), `სვეტი: ${s.cols[0]}`);
    const [w, h] = s.landscape ? [145, 520] : [100, 765];
    const scale = Math.min(1, w / s.cols.reduce((a, b) => a + b, 0), h / Object.values(s.heights).reduce((a, b) => a + b, 0));
    assert.ok(scale > 0.55, `${n} ჯგუფი: ${scale.toFixed(2)}`);
  }
});

test('მაუწყებლების Excel: სვეტები, ელფოსტა მხოლოდ თუ ვინმეს აქვს, სათაური ყოველ გვერდზე', () => {
  const list = [
    { name: 'ნინო ბერიძე', group: 'ბერიძე · ჯგუფი 1', phone: '555 11 22 33', gender: 'f', pioneer: true, active: false, terrs: [{ number: '4' }, { number: '12' }] },
    { name: 'გელა ლომიძე', group: '', phone: '', gender: '', active: true, terrs: [] },
  ];
  const s = stand.membersSheet(list, 'მაუწყებლები · ვაკე');
  assert.deepEqual(s.rows[1].map((c) => c.v), ['სახელი', 'ჯგუფი', 'ტელეფონი', 'ძმა / და', 'პიონერი', 'სტენდი', 'უბანი']);
  assert.deepEqual(s.rows[2].map((c) => c.v), ['ნინო ბერიძე', 'ბერიძე · ჯგუფი 1', '555 11 22 33', 'და', 'დიახ', '', '№4, №12']);
  assert.deepEqual(s.rows[3].map((c) => c.v), ['გელა ლომიძე', '', '', '', '', 'დგას', '']);
  assert.equal(s.titleRows, 2);
  assert.equal(s.landscape, false);
  const mail = stand.membersSheet([{ ...list[0], email: 'a@example.com' }]);
  assert.equal(mail.rows[1][3].v, 'ელფოსტა');
  assert.equal(mail.landscape, true);
});

test('პერიოდი: კალენდარული თვე ან რამდენიმე კვირა; შემდეგი პერიოდი წინას აგრძელებს', () => {
  assert.deepEqual(stand.periodRange({}, '2026-12-20'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(stand.shiftRange({}, stand.monthRange(2026, 12), 1), { from: '2027-01-01', to: '2027-01-31' });
  assert.deepEqual(stand.shiftRange({}, stand.monthRange(2027, 1), -1), { from: '2026-12-01', to: '2026-12-31' });
  const rules = { period: 6, anchor: '2026-12-03' };
  const now = stand.periodRange(rules, '2026-12-20');
  assert.deepEqual(now, { from: '2026-12-03', to: '2027-01-13' });
  assert.deepEqual(stand.periodRange(rules, '2026-12-03'), now);
  assert.deepEqual(stand.periodRange(rules, '2027-01-13'), now);
  assert.deepEqual(stand.shiftRange(rules, now, 1), { from: '2027-01-14', to: '2027-02-24' });
  assert.deepEqual(stand.shiftRange(rules, now, -1), { from: '2026-10-22', to: '2026-12-02' });
  // დაწყების თარიღის გარეშე პერიოდები ორშაბათიდან ითვლება
  const free = stand.periodRange({ period: 4 }, '2026-12-20');
  assert.equal(stand.weekdayOf(free.from), 1);
  assert.equal(stand.addDays(free.from, 27), free.to);
  assert.ok(free.from <= '2026-12-20' && free.to >= '2026-12-20');
  assert.equal(stand.rangeTitle(2026, 12), 'დეკემბერი 2026');
  assert.equal(stand.rangeTitle(now), '3 დეკემბერი – 13 იანვარი 2027');
  assert.equal(stand.rangeKey(2026, 12), '2026-12');
  assert.equal(stand.rangeKey(now), '2026-12-03_2027-01-13');
  assert.equal(stand.isMonthRange({ from: '2026-02-01', to: '2026-02-28' }), true);
  assert.equal(stand.isMonthRange(now), false);
  assert.equal(stand.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(stand.addDays('2028-03-01', -1), '2028-02-29');
});

test('კვირებიანი პერიოდი: შევსება, განაწილება და ტექსტი სხვა თვის დღეებსაც იღებს', () => {
  const doc = seed();
  stand.setRules(doc, { period: 6, anchor: '2026-12-03' }, ctx());
  assert.deepEqual([doc.rules.period, doc.rules.anchor, doc.rules.gap], [6, '2026-12-03', 60]);
  stand.setRules(doc, { period: 7, anchor: 'ხვალ' }, ctx());
  assert.deepEqual([doc.rules.period, doc.rules.anchor], [0, '']);
  stand.pattern.create(doc, { weekday: 4, from: '11:00', to: '13:00', len: 60 }, ctx());
  const range = { from: '2026-12-03', to: '2027-01-13' };
  assert.equal(stand.fillMonth(doc, range, null, ctx()), 12, '6 ხუთშაბათი × 2 ცვლა');
  assert.equal(stand.fillMonth(doc, range, null, ctx()), 0, 'მეორედ არაფერი ემატება');
  assert.equal(stand.fillMonth(doc, 2027, 1, ctx()), 6, 'გადაფარული თვე: მხოლოდ ის, რაც აკლდა (14, 21 და 28 იანვარი; 7 უკვე არის)');
  assert.deepEqual([...new Set(stand.monthSlots(doc, range).map((s) => s.date))], ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31', '2027-01-07']);
  const r = stand.autoAssign(doc, range, null, { rng: rngOf(), ctx: ctx() });
  assert.equal(r.filled, 12);
  assert.equal(stand.monthSlots(doc, 2027, 1).filter((s) => s.memberIds.length).length, 2, 'პერიოდს გარეთ ცვლები ხელუხლებელია');
  assert.deepEqual(stand.columns(doc, range).map((c) => c.days.length), [6]);
  assert.match(stand.monthText(doc, range), /^სტენდის ცხრილი — 3 დეკემბერი – 13 იანვარი 2027 · ცენტრი/);
  assert.match(stand.monthSheet(doc, range).rows[0][0].v, /3 დეკემბერი – 13 იანვარი 2027/);
  assert.equal(stand.clearAssigned(doc, range, null, ctx()), 12);
  assert.equal(stand.clearEmpty(doc, range, null, ctx()), 12);
  assert.equal(stand.monthSlots(doc, 2027, 1).length, 6);
});

test('ერთი ცვლა ორმა ერთდროულად შეავსო: საერთო ასლით ორივე რჩება, ზედმეტი ანგარიშში ხვდება', () => {
  const base = stand.empty();
  base.slots = [{ id: 's1', date: '2026-12-20', from: '10:00', to: '12:00', count: 2, memberIds: ['m1'], updatedAt: '2026-12-01T10:00:00.000Z' }];
  const doc = stand.normalize(base);
  assert.equal(doc.slots.length, 1);
  const edit = (ids, at) => ({ ...JSON.parse(JSON.stringify(doc)), slots: [{ ...doc.slots[0], memberIds: ids, updatedAt: at }] });
  const a = edit(['m1', 'm2'], '2026-12-02T10:00:00.000Z');
  const b = edit(['m1', 'm4'], '2026-12-02T11:00:00.000Z');
  const report = [];
  const both = stand.merge(a, b, { base: doc, now: '2026-12-02T12:00:00.000Z', report });
  assert.deepEqual([...both.slots[0].memberIds].sort(), ['m1', 'm2', 'm4']);
  assert.deepEqual(report, ['s1'], 'ორ ადგილზე სამი ადამიანია');
  // ერთმა ამოიღო, მეორემ დაამატა
  const swap = stand.merge(edit([], '2026-12-02T10:00:00.000Z'), b, { base: doc, now: '2026-12-02T12:00:00.000Z' });
  assert.deepEqual(swap.slots[0].memberIds, ['m4']);
  // მხოლოდ ერთმა შეცვალა — მისი ვერსია უცვლელად
  assert.deepEqual(stand.merge(doc, b, { base: doc }).slots[0].memberIds, ['m1', 'm4']);
});

test('წაშლილი ან აღარ მდგომი ადამიანი მომავალ ცვლაში ადგილს არ იკავებს, წარსულში ისტორია რჩება', () => {
  const doc = seed();
  doc.slots = [
    { id: 'old', date: '2026-12-01', from: '10:00', to: '12:00', count: 2, memberIds: ['m1', 'gone'], updatedAt: '' },
    { id: 'next', date: '2026-12-20', from: '10:00', to: '12:00', count: 2, memberIds: ['m1', 'gone'], updatedAt: '' },
  ];
  const [old, next] = doc.slots;
  const today = '2026-12-10';
  assert.deepEqual(stand.serving(doc, old, today), ['m1', 'gone']);
  assert.deepEqual(stand.serving(doc, next, today), ['m1']);
  assert.deepEqual([stand.isShort(doc, old, today), stand.isShort(doc, next, today)], [false, true]);
  assert.deepEqual(stand.upcoming(doc, 'gone', today).map((s) => s.id), ['next']);
  assert.deepEqual(stand.upcoming(doc, 'gone', '2026-12-21'), []);
});

test('სტენდის დღის ასლიდან აღდგენა: ასლის ცვლა ბრუნდება, შემდეგ დამატებული რჩება', () => {
  const slot = (id, date, ids, at) => ({ id, date, from: '10:00', to: '12:00', count: 2, memberIds: ids, updatedAt: at });
  const backup = seed();
  backup.slots = [slot('s1', '2026-12-20', ['m1', 'm2'], '2026-12-01T10:00:00.000Z')];
  const doc = JSON.parse(JSON.stringify(backup));
  doc.slots = [{ ...slot('s1', '2026-12-20', [], '2026-12-05T10:00:00.000Z'), deletedAt: '2026-12-05T10:00:00.000Z' }, slot('s2', '2026-12-21', ['m4'], '2026-12-05T10:00:00.000Z')];
  const damaged = JSON.parse(JSON.stringify(doc));
  stand.restore(doc, backup, '2026-12-06T10:00:00.000Z');
  const ok = (d) => d.slots.filter((s) => !s.deletedAt).map((s) => s.id + ':' + s.memberIds.join()).sort();
  assert.deepEqual(ok(doc), ['s1:m1,m2', 's2:m4']);
  assert.deepEqual(ok(stand.merge(damaged, doc, {})), ['s1:m1,m2', 's2:m4']);
});

test('თვის შევსება მიმდინარე დღიდან: გასულ დღეებში ცვლა არ ემატება', () => {
  const doc = seed();
  stand.pattern.create(doc, { weekday: 4, from: '11:00', to: '17:00', len: 60, who: 'pioneers' }, ctx());
  assert.equal(stand.fillMonth(doc, 2026, 12, { ...ctx(), today: '2026-12-17' }), 18, '17, 24 და 31 დეკემბერი');
  assert.equal(stand.monthSlots(doc, 2026, 12)[0].date, '2026-12-17');
  assert.equal(stand.fillMonth(doc, 2026, 11, { ...ctx(), today: '2026-12-17' }), 0);
});

test('autoAssign: შერეული წყვილების წილი (rules.mixed)', () => {
  const people = [];
  for (let i = 1; i <= 10; i++) people.push({ id: `b${i}`, name: `ძმა ${i}`, active: true, gender: 'm' }, { id: `s${i}`, name: `და ${i}`, active: true, gender: 'f' });
  const run = (mixed) => {
    const doc = seed(people);
    stand.pattern.create(doc, { weekday: 6, from: '10:00', to: '20:00', len: 60 }, ctx());
    stand.setRules(doc, { gap: 0, mixed }, ctx());
    stand.fillMonth(doc, 2026, 12, ctx());
    const r = stand.autoAssign(doc, 2026, 12, { rng: rngOf(), ctx: ctx() });
    const g = new Map(people.map((p) => [p.id, p.gender]));
    const list = stand.monthSlots(doc, 2026, 12);
    return { short: r.short, total: list.length, mixed: list.filter((s) => new Set(s.memberIds.map((id) => g.get(id))).size > 1).length };
  };
  const none = run(0);
  assert.deepEqual([none.short, none.mixed], [0, 0], '0 — შერეული არცერთი');
  const third = run(30);
  assert.equal(third.short, 0);
  assert.equal(third.mixed, Math.round(third.total * 0.3), '30% — ზუსტად ამდენი ცვლა');
  const most = run(70);
  assert.equal(most.mixed, Math.round(most.total * 0.7));
  assert.equal(run(100).mixed, run(100).total, '100 — ყველა შერეული');
});

test('rules.mixed: ძველი sameGender, ხელით ჩაწერილი ცვლები და რბილი წესი', () => {
  assert.deepEqual([stand.normalize({ rules: { sameGender: false } }).rules.mixed, stand.normalize({ rules: {} }).rules.mixed, stand.normalize({ rules: { mixed: 33 } }).rules.mixed], [-1, 0, 0]);
  const doc = seed([{ id: 'b1', name: 'ძმა 1', active: true, gender: 'm' }, { id: 'b2', name: 'ძმა 2', active: true, gender: 'm' }, { id: 's1', name: 'და 1', active: true, gender: 'f' }]);
  stand.setRules(doc, { gap: 0, mixed: 30 }, ctx());
  assert.deepEqual([doc.rules.mixed, doc.rules.sameGender], [30, false]);
  stand.setRules(doc, { sameGender: true }, ctx());
  assert.equal(doc.rules.mixed, 0, 'ძველი გადამრთველი ისევ მუშაობს');
  stand.setRules(doc, { sameGender: false }, ctx());
  assert.equal(doc.rules.mixed, -1);
  // 100% შერეული, მაგრამ და არ არის: ცვლა მაინც ივსება ორი ძმით
  stand.setRules(doc, { mixed: 100 }, ctx());
  doc.members = doc.members.filter((m) => m.gender === 'm');
  stand.slots.create(doc, { date: '2026-12-05', from: '10:00', to: '12:00' }, ctx());
  assert.equal(stand.autoAssign(doc, 2026, 12, { rng: rngOf(), ctx: ctx() }).short, 0);
  // იმავე დროის წესებიდან რჩება ის, სადაც წილი წერია (ძველი ვერსია mixed-ს ვერ ინახავს)
  const old = JSON.parse(JSON.stringify(doc));
  delete old.rules.mixed;
  assert.equal(stand.merge(doc, old).rules.mixed, 100);
  assert.equal(stand.merge(stand.normalize(doc), stand.normalize(old)).rules.mixed, 100, 'სინქრონიზაცია ორივე მხარეს normalize-ით ატარებს');
  old.rules.updatedAt = '2026-12-02T10:00:00.000Z';
  assert.equal(stand.merge(stand.normalize(doc), stand.normalize(old)).rules.mixed, -1, 'ძველ ვერსიაში წესი მართლა შეიცვალა — ახალი რჩება');
});

test('ვინ შეცვალა: ავტორი მხოლოდ შეცვლილ ცვლას ეწერება, დამტკიცებულ ასლში არ ხვდება', () => {
  const range = { from: '2026-12-01', to: '2026-12-31' };
  const slot = (id, date, x) => ({ id, date, from: '10:00', to: '12:00', who: 'all', count: 2, memberIds: [], notes: '', updatedAt: '2026-12-01T10:00:00.000Z', ...x });
  const before = stand.normalize({ members: PEOPLE, slots: [slot('s1', '2026-12-20', { by: 'resp@x.ge', memberIds: ['m2'] }), slot('s2', '2026-12-21', { by: 'resp@x.ge' }), slot('s3', '2026-12-22')] });
  const doc = stand.normalize(JSON.parse(JSON.stringify(before)));
  stand.slots.update(doc, 's2', { memberIds: ['m1'] }, ctx('2026-12-05T10:00:00.000Z'));
  stand.sign(before, doc, 'admin@x.ge');
  assert.deepEqual(doc.slots.map((s) => s.by), ['resp@x.ge', 'admin@x.ge', undefined]);
  assert.deepEqual(stand.normalize(doc).slots.map((s) => s.by), ['resp@x.ge', 'admin@x.ge', undefined], 'შენახვისას რჩება');

  const is = (me) => (e) => e === me;
  assert.deepEqual(stand.authors(doc, range, is('admin@x.ge')), { other: 'resp@x.ge', last: { by: 'admin@x.ge', at: '2026-12-05T10:00:00.000Z' }, single: '' });
  assert.equal(stand.authors(doc, range, is('resp@x.ge')).other, 'admin@x.ge');
  assert.equal(stand.authors(doc, { from: '2027-01-01', to: '2027-01-31' }, is('admin@x.ge')).other, '', 'ცარიელი პერიოდი არავისია');
  assert.equal(stand.authors(before, range, is('resp@x.ge')).other, '', 'მხოლოდ ჩემი და უცნობი ცვლები');

  stand.approve(doc, range, 'resp@x.ge', ctx());
  assert.ok(doc.approved[0].slots.every((s) => !('by' in s)));
  assert.equal(stand.approvedStatus(doc, range).state, 'ok');
  // ჩემი ნამუშევარი სხვის ერთი შესწორების გამო სხვისი არ ხდება; ახალი ცარიელი ცვლა არავისია
  const own = stand.normalize({ slots: [slot('a', '2026-12-20', { by: 'admin@x.ge', memberIds: ['m1'] }), slot('b', '2026-12-21', { by: 'admin@x.ge', memberIds: ['m1'] }), slot('c', '2026-12-22', { by: 'resp@x.ge', memberIds: ['m2'] })] });
  assert.equal(stand.authors(own, range, is('admin@x.ge')).other, '');
  const blank = stand.normalize({ slots: [slot('n', '2026-12-20')] });
  stand.sign(stand.empty(), blank, 'admin@x.ge');
  assert.equal(blank.slots[0].by, undefined);
  // უცნობი ავტორი (შესვლის გარეშე): ძველი სახელი შეცვლილ ცვლაზე არ რჩება
  const next = stand.normalize(JSON.parse(JSON.stringify(doc)));
  stand.slots.update(next, 's1', { notes: 'ა' }, ctx());
  stand.sign(doc, next, '');
  assert.equal(next.slots[0].by, undefined);
  // შერწყმა: ავტორი გვიან შეცვლილ ვერსიას მიჰყვება
  assert.equal(stand.merge(before, doc, {}).slots.find((s) => s.id === 's2').by, 'admin@x.ge');
});
