'use strict';

// ვერსიის შემოწმება ავტორის მიხედვით (domain.verifyStep). გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');

const domain = require('../src/domain');

const clone = (x) => JSON.parse(JSON.stringify(x));
const at = (iso, user = 'owner@x') => domain.makeCtx({ user, now: () => iso, today: () => iso.slice(0, 10) });
const T = (n) => `2026-09-${String(n).padStart(2, '0')}T10:00:00.000Z`;
const OWNER = { owner: true, email: 'owner@x' };
const DISP = { owner: false, email: 'disp@x' };
const EDITOR = { owner: false, email: 'ed@x' };

/** სანდო მდგომარეობა: ერთი წევრი, ორი უბანი, ერთი ღია გაცემა; disp@x — გამცემი. */
function trusted() {
  const d = domain.empty();
  const m = domain.members.create(d, { name: 'ნინო' }, at(T(1)));
  domain.members.create(d, { name: 'გელა' }, at(T(1)));
  const t1 = domain.territories.create(d, { number: '1' }, at(T(1)));
  domain.territories.create(d, { number: '2' }, at(T(1)));
  const a = domain.assignments.create(d, { territoryId: t1.id, memberId: m.id, assignedAt: '2026-08-01' }, at(T(1)));
  domain.settings.update(d, { roleOf: { 'disp@x': 'dispatcher' } }, at(T(1)));
  return { d, m, t1, a };
}

test('მფლობელის ვერსია მთლიანად მიიღება, როლების ჩათვლით', () => {
  const { d } = trusted();
  const cur = clone(d);
  cur.settings.roleOf = { 'disp@x': 'editor' };
  const { data, rejected } = domain.verifyStep(d, cur, OWNER);
  assert.deepEqual(rejected, []);
  assert.equal(data.settings.roleOf['disp@x'], 'editor');
});

test('რედაქტორი როლებს ვერ ცვლის (არც თავისას), დანარჩენს — კი', () => {
  const { d, t1 } = trusted();
  const cur = clone(d);
  cur.settings.roleOf = { 'disp@x': 'editor', 'ed@x': 'editor' };
  cur.settings.strictRoles = true;
  domain.territories.update(cur, t1.id, { name: 'ცენტრი' }, at(T(2), 'ed@x'));
  const { data, rejected } = domain.verifyStep(d, cur, EDITOR);
  assert.deepEqual(data.settings.roleOf, { 'disp@x': 'dispatcher' });
  assert.equal(data.settings.strictRoles, false);
  assert.equal(data.territories.find((x) => x.id === t1.id).name, 'ცენტრი');
  assert.deepEqual(rejected.map((r) => r.id).sort(), ['roleOf', 'strictRoles']);
  assert.deepEqual(rejected.map((r) => r.label).sort(), ['პარამეტრი „მკაცრი რეჟიმი“', 'პარამეტრი „როლების მინიჭება“'], 'ანგარიშში გასაგები სახელი, არა roleOf');
});

test('გამცემი: გაცემა, დაბრუნება და შეხსენება რჩება; უბნები, წევრები, ისტორია და პარამეტრები ბრუნდება', () => {
  const { d, m, t1, a } = trusted();
  const cur = clone(d);
  // დასაშვები
  domain.assignments.markReminded(cur, a.id, at(T(2), 'disp@x'));
  domain.assignments.returnTerritory(cur, a.id, { returnedAt: '2026-09-02' }, at(T(2), 'disp@x'));
  const t2 = cur.territories.find((x) => x.number === '2');
  const a2 = domain.assignments.create(cur, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-09-02' }, at(T(2), 'disp@x'));
  domain.settings.update(cur, { paperMarkAt: T(2) }, at(T(2), 'disp@x'));
  // დაუშვებელი
  domain.territories.update(cur, t1.id, { name: 'გადარქმეული' }, at(T(2), 'disp@x'));
  domain.members.create(cur, { name: 'ყალბი' }, at(T(2), 'disp@x'));
  const gela = cur.members.find((x) => x.name === 'გელა');
  domain.members.remove(cur, gela.id, at(T(2), 'disp@x'));
  domain.settings.update(cur, { warnDays: 3 }, at(T(2), 'disp@x'));
  cur.assignments.find((x) => x.id === a2.id).dueAt = '2030-01-01'; // ახალი გაცემა — ვადაც მისია, დასაშვებია

  const { data, rejected } = domain.verifyStep(d, cur, DISP);
  const ra = data.assignments.find((x) => x.id === a.id);
  assert.equal(ra.returnedAt, '2026-09-02');
  assert.ok(ra.remindedAt);
  assert.ok(data.assignments.some((x) => x.id === a2.id), 'ახალი გაცემა რჩება');
  assert.equal(data.settings.paperMarkAt, T(2));
  assert.equal(data.territories.find((x) => x.id === t1.id).name, '', 'უბნის სახელი დაბრუნდა');
  assert.deepEqual(data.members.map((x) => x.name).sort(), ['გელა', 'ნინო'], 'ყალბი წევრი მოიხსნა, წაშლილი დაბრუნდა');
  assert.equal(data.tombstones.some((x) => x.id === gela.id), false, 'წაშლის ნიშანიც მოიხსნა');
  assert.equal(data.settings.warnDays, d.settings.warnDays);
  assert.deepEqual(rejected.map((r) => r.collection).sort(), ['members', 'members', 'settings', 'territories']);
});

test('გამცემი გაცემის ისტორიას ვერ ასწორებს: დაბრუნებულის თარიღი, გაცემის თარიღი, წაშლა', () => {
  const { d, a } = trusted();
  domain.assignments.returnTerritory(d, a.id, { returnedAt: '2026-09-01' }, at(T(2)));
  const cur = clone(d);
  cur.assignments[0].returnedAt = '2026-08-15';
  let res = domain.verifyStep(d, cur, DISP);
  assert.equal(res.data.assignments[0].returnedAt, '2026-09-01');
  const cur2 = clone(d);
  domain.assignments.remove(cur2, a.id, at(T(3), 'disp@x'));
  res = domain.verifyStep(d, cur2, DISP);
  assert.equal(res.data.assignments.length, 1, 'წაშლილი გაცემა დაბრუნდა');
  assert.equal(res.data.tombstones.length, 0);
});

test('ჯაჭვი: გამცემის ყალბი ცვლილება შემდეგ ვერსიებშიც არ რჩება, მისივე „გასწორება“ კი მიიღება', () => {
  const { d, t1 } = trusted();
  const v1 = clone(d);
  domain.territories.update(v1, t1.id, { name: 'ყალბი' }, at(T(2), 'disp@x'));
  const s1 = domain.verifyStep(d, v1, DISP).data;
  // გამცემის მოწყობილობამ შემდეგ ვერსიაში ყალბი სახელი ისევ ატარა (სხვა ცვლილებასთან ერთად)
  const v2 = clone(v1);
  domain.settings.update(v2, { paperMarkAt: T(3) }, at(T(3), 'disp@x'));
  const s2 = domain.verifyStep(s1, v2, DISP);
  assert.equal(s2.data.territories.find((x) => x.id === t1.id).name, '');
  assert.equal(s2.data.settings.paperMarkAt, T(3));
  // ახალი ვერსიის მოწყობილობა (გაწმენდილი მონაცემით) აქვეყნებს — უარყოფილი არაფერია
  const v3 = clone(s2.data);
  assert.deepEqual(domain.verifyStep(s2.data, v3, DISP).rejected, []);
});

test('მკაცრ რეჟიმში როლის გარეშე რედაქტორი ვერაფერს ცვლის', () => {
  const { d, t1 } = trusted();
  domain.settings.update(d, { strictRoles: true }, at(T(1)));
  const cur = clone(d);
  domain.territories.update(cur, t1.id, { name: 'x' }, at(T(2), 'nobody@x'));
  const { data, rejected } = domain.verifyStep(d, cur, { owner: false, email: 'nobody@x' });
  assert.equal(data.territories.find((x) => x.id === t1.id).name, '');
  assert.equal(rejected.length, 1);
});

test('სხვისი უარყოფილი ცვლილება, რომელიც რედაქტორს უბრალოდ მოჰყვა, მის სახელით არ მიიღება', () => {
  const { d, t1, m } = trusted();
  const t2 = d.territories.find((x) => x.number === '2');
  // გამცემი: უბნის სახელი და მეორე უბნის წაშლა — უარყოფილია
  const v1 = clone(d);
  v1.territories.find((x) => x.id === t1.id).name = 'ყალბი';
  v1.territories = v1.territories.filter((x) => x.id !== t2.id);
  v1.tombstones.push({ collection: 'territories', id: t2.id, at: T(2) });
  const s1 = domain.verifyStep(d, v1, DISP, d);
  assert.equal(s1.rejected.length, 2);
  // რედაქტორი ამ ვერსიაზე აშენებს და მხოლოდ წევრის ტელეფონს ცვლის
  const v2 = clone(v1);
  v2.members.find((x) => x.id === m.id).phone = '555';
  const s2 = domain.verifyStep(s1.data, v2, EDITOR, v1);
  assert.deepEqual(s2.rejected, [], 'რედაქტორს არაფერი ეწერება');
  assert.equal(s2.data.territories.find((x) => x.id === t1.id).name, t1.name, 'ყალბი სახელი არ ლეგალურდება');
  assert.ok(s2.data.territories.some((x) => x.id === t2.id), 'წაშლილი უბანი რჩება');
  assert.ok(!s2.data.tombstones.some((x) => x.id === t2.id));
  assert.equal(s2.data.members.find((x) => x.id === m.id).phone, '555', 'რედაქტორის ცვლილება მიიღება');
  // გამცემის შემდეგი ვერსია იგივე ყალბს ატარებს — ხელახლა აღარ ეწერება, მაგრამ არც მიიღება
  const v3 = clone(v2);
  const s3 = domain.verifyStep(s2.data, v3, DISP, v2);
  assert.deepEqual(s3.rejected, []);
  assert.equal(s3.data.territories.find((x) => x.id === t1.id).name, t1.name);
});

test('გამცემი უბანზე მხოლოდ ნიშნებს „ბარათი დაკარგულია“ და „ხარვეზი აქვს“ ცვლის; სხვა ველი მასთან ერთად უარყოფილია', () => {
  const { d, t1 } = trusted();
  let cur = clone(d);
  domain.territories.setCardLost(cur, t1.id, true, at(T(2), 'disp@x'));
  let res = domain.verifyStep(d, cur, DISP);
  assert.equal(res.data.territories.find((x) => x.id === t1.id).cardLostAt, '2026-09-02');
  assert.deepEqual(res.rejected, []);
  cur = clone(d);
  domain.territories.setIssue(cur, t1.id, 'აკლია კორპუსი', at(T(2), 'disp@x'));
  res = domain.verifyStep(d, cur, DISP);
  assert.equal(res.data.territories.find((x) => x.id === t1.id).issue.text, 'აკლია კორპუსი');
  assert.deepEqual(res.rejected, []);
  // ნიშანთან ერთად სახელის შეცვლა — მთლიანად ბრუნდება
  cur = clone(d);
  domain.territories.update(cur, t1.id, { number: '1', name: 'გადარქმეული', cardLost: '1' }, at(T(2), 'disp@x'));
  res = domain.verifyStep(d, cur, DISP);
  const back = res.data.territories.find((x) => x.id === t1.id);
  assert.equal(back.name, '');
  assert.ok(!back.cardLostAt);
  assert.deepEqual(res.rejected.map((r) => r.collection), ['territories']);
  // როლის გარეშე რედაქტორს (მხოლოდ ნახვა) ნიშანიც არ შეუძლია
  cur = clone(d);
  domain.territories.setCardLost(cur, t1.id, true, at(T(2), 'nobody@x'));
  res = domain.verifyStep({ ...d, settings: { ...d.settings, strictRoles: true } }, cur, { owner: false, email: 'nobody@x' });
  assert.ok(!res.data.territories.find((x) => x.id === t1.id).cardLostAt);
});

test('ვიწრო უფლებები: დალაგება, კვირის განრიგი და ჯგუფები ცალ-ცალკე ეძლევა; „წევრების მართვა“ სამივეს მოიცავს', () => {
  const { d } = trusted();
  domain.settings.update(
    d,
    {
      groups: [{ id: 'g1', name: 'ჯგუფი 1', meetings: [] }],
      roles: [
        { id: 'clean', name: 'დალაგება', caps: ['cleaning'] },
        { id: 'grp', name: 'ჯგუფები', caps: ['groups'] },
        { id: 'mem', name: 'წევრები', caps: ['members'] },
      ],
      roleOf: { 'clean@x': 'clean', 'grp@x': 'grp', 'mem@x': 'mem' },
    },
    at(T(1))
  );
  assert.deepEqual(domain.capsOf(d.settings, 'clean@x'), ['cleaning']);
  assert.deepEqual(domain.capsOf(d.settings, 'mem@x'), ['members', 'groups', 'midweek', 'meetings', 'cleaning']);
  assert.deepEqual(domain.capsOf(d.settings, 'stranger@x'), domain.EDITOR_CAPS);
  assert.ok(!domain.EDITOR_CAPS.includes('reports') && domain.ALL_CAPS.includes('reports'), 'ანგარიშები რედაქტორს თავისით არ ეძლევა');
  const gela = d.members.find((x) => x.name === 'გელა');
  const groups2 = [{ id: 'g1', name: 'ჯგუფი 1', meetings: [] }, { id: 'g2', name: 'ჯგუფი 2', meetings: [] }];

  // დალაგების უფლებით: სხვა პარამეტრი, ჯგუფები და მაუწყებლები უკან ბრუნდება
  let cur = clone(d);
  cur.settings.cleaning = { marker: 'x' };
  cur.settings.meetings = { marker: 'y' };
  cur.settings.groups = groups2;
  cur.members.find((x) => x.id === gela.id).groupId = 'g1';
  cur.members = cur.members.filter((x) => x.name !== 'ნინო');
  let res = domain.verifyStep(d, cur, { owner: false, email: 'clean@x' });
  assert.deepEqual(res.data.settings.cleaning, { marker: 'x' });
  assert.deepEqual(res.data.settings.meetings, d.settings.meetings);
  assert.equal(res.data.settings.groups.length, 1);
  assert.equal(res.data.members.length, 2, 'წაშლილი მაუწყებელი დაბრუნდა');
  assert.ok(!res.data.members.find((x) => x.id === gela.id).groupId);
  assert.deepEqual(res.rejected.map((r) => r.id).sort(), [gela.id, d.members.find((x) => x.name === 'ნინო').id, 'groups', 'meetings'].sort());

  // ჯგუფების უფლებით: ჯგუფების სია და მაუწყებლის ჯგუფი რჩება, სახელის შეცვლა და წაშლა — არა
  cur = clone(d);
  cur.settings.groups = groups2;
  domain.members.update(cur, gela.id, { groupId: 'g2' }, at(T(2), 'grp@x'));
  const nino = cur.members.find((x) => x.name === 'ნინო');
  domain.members.update(cur, nino.id, { name: 'სხვა სახელი', groupId: 'g1' }, at(T(2), 'grp@x'));
  cur.settings.cleaning = { marker: 'x' };
  res = domain.verifyStep(d, cur, { owner: false, email: 'grp@x' });
  assert.equal(res.data.settings.groups.length, 2);
  assert.equal(res.data.members.find((x) => x.id === gela.id).groupId, 'g2');
  assert.equal(res.data.members.find((x) => x.id === nino.id).name, 'ნინო');
  assert.deepEqual(res.rejected.map((r) => r.id).sort(), [nino.id, 'cleaning'].sort());

  // „წევრების მართვით“ ყველაფერი ეს ისევ შეიძლება, როგორც აქამდე
  res = domain.verifyStep(d, cur, { owner: false, email: 'mem@x' });
  assert.deepEqual(res.rejected, []);
});

test('უბნების პასუხისმგებელმა უბანი წაშალა: მასთან ერთად წაშლილი გაცემები და ბარათი უკან არ ბრუნდება', () => {
  const { d } = trusted();
  domain.settings.update(d, { roles: [{ id: 'terr', name: 'უბნები', caps: ['territories'] }], roleOf: { 'terr@x': 'terr' } }, at(T(1)));
  const t2 = d.territories.find((x) => x.number === '2');
  const m = d.members[0];
  const old = domain.assignments.create(d, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-06-01' }, at(T(1)));
  domain.assignments.returnTerritory(d, old.id, { returnedAt: '2026-07-01' }, at(T(1)));
  const cur = clone(d);
  domain.territories.remove(cur, t2.id, at(T(2), 'terr@x'));
  const { data, rejected } = domain.verifyStep(d, cur, { owner: false, email: 'terr@x' });
  assert.deepEqual(rejected, []);
  assert.equal(data.territories.some((x) => x.id === t2.id), false);
  assert.equal(data.assignments.some((x) => x.territoryId === t2.id), false);
  // უბნის წაშლის გარეშე გაცემის წაშლა ისევ აკრძალულია
  const bad = clone(d);
  bad.assignments = bad.assignments.filter((x) => x.id !== old.id);
  assert.equal(domain.verifyStep(d, bad, { owner: false, email: 'terr@x' }).data.assignments.some((x) => x.id === old.id), true);
});

test('მოწყობილობების სია: გაქრობა ან სხვა root მხოლოდ მფლობელისაა, ახალი მოთხოვნა — ნებისმიერის', () => {
  const { d } = trusted();
  const entry = (id) => ({ id, email: `${id}@x`, name: id, at: T(1), pub: 'p', sig: 's' });
  const prev = clone(d);
  prev.settings.devices = { root: 'ROOT-A', list: { a: entry('a') } };
  const gone = clone(prev);
  delete gone.settings.devices;
  const swapped = clone(prev);
  swapped.settings.devices = { root: 'ROOT-B', list: {} };
  for (const who of [DISP, EDITOR]) {
    for (const cur of [gone, swapped]) {
      const { data, rejected } = domain.verifyStep(prev, cur, who);
      assert.equal(data.settings.devices.root, 'ROOT-A');
      assert.deepEqual(rejected.map((r) => [r.collection, r.id]), [['settings', 'devices']], `${who.email}: ანგარიშშიც უნდა ჩანდეს`);
    }
    // სხვისი უარყოფილი ცვლილება, რომელიც ავტორს უბრალოდ მოჰყვა, მას არ ეწერება
    assert.deepEqual(domain.verifyStep(prev, gone, who, gone).rejected, []);
  }
  // მფლობელი root-ს ცვლის
  const own = domain.verifyStep(prev, swapped, OWNER);
  assert.equal(own.data.settings.devices.root, 'ROOT-B');
  assert.deepEqual(own.rejected, []);
  // იგივე root: სიები ერთიანდება და უარყოფილი არაფერია (მოთხოვნას ნებისმიერი როლი წერს)
  const asked = clone(prev);
  asked.settings.devices = { root: 'ROOT-A', list: { b: entry('b') } };
  assert.deepEqual(domain.verifyStep(prev, asked, DISP).rejected, []);
  // სია ჯერ არ იყო: გაჩენა აქ არ უარყოფილა (ძველი ვერსიის ამოჭრილ სიას ნებისმიერი მოწყობილობა აბრუნებს)
  assert.deepEqual(domain.verifyStep(gone, prev, DISP).rejected, []);
});
