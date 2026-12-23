'use strict';

// გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');

const domain = require('../src/domain');

const clone = (x) => JSON.parse(JSON.stringify(x));
const at = (iso, user = 'a@x') => domain.makeCtx({ user, now: () => iso, today: () => iso.slice(0, 10) });
const T = (n) => `2026-09-${String(n).padStart(2, '0')}T10:00:00.000Z`;
const mergeCtx = at(T(20), 'sync');

/** საბაზისო მდგომარეობა: ერთი წევრი, ორი უბანი, ერთი დახურული გაცემა. */
function scenario() {
  const base = domain.empty();
  const m = domain.members.create(base, { name: 'ნინო' }, at(T(1)));
  const t1 = domain.territories.create(base, { number: '1' }, at(T(1)));
  const t2 = domain.territories.create(base, { number: '2' }, at(T(1)));
  const a = domain.assignments.create(base, { territoryId: t1.id, memberId: m.id, assignedAt: '2026-05-01' }, at(T(1)));
  domain.assignments.returnTerritory(base, a.id, { returnedAt: '2026-08-01' }, at(T(1)));
  base.rev = 5;
  return { base, local: clone(base), remote: clone(base), m, t1, t2, a };
}

const byNumber = (data, n) => data.territories.find((t) => t.number === n);

test('ცვლილებების გარეშე შედეგი base-ის იდენტურია', () => {
  const { base, local, remote } = scenario();
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(report.changed, 0);
  assert.equal(report.notable, 0);
  assert.deepEqual(data.territories, base.territories);
  assert.equal(data.rev, 5);
});

test('ორივე მხარეს დამატებული ჩანაწერები ერთიანდება', () => {
  const { base, local, remote } = scenario();
  domain.territories.create(local, { number: '10' }, at(T(2), 'a@x'));
  domain.territories.create(remote, { number: '11' }, at(T(3), 'b@x'));
  domain.members.create(remote, { name: 'გიო' }, at(T(3), 'b@x'));
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(data.territories.length, 4);
  assert.equal(data.members.length, 2);
  assert.equal(report.fromLocal, 1);
  assert.equal(report.fromRemote, 2);
  assert.equal(report.conflicts.length, 0);
});

test('მხოლოდ ერთ მხარეს შეცვლილი ჩანაწერი აიღება, კონფლიქტის გარეშე', () => {
  const { base, local, remote, t1, t2 } = scenario();
  domain.territories.update(local, t1.id, { name: 'ჩემი' }, at(T(2)));
  domain.territories.update(remote, t2.id, { name: 'სხვისი' }, at(T(2)));
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(byNumber(data, '1').name, 'ჩემი');
  assert.equal(byNumber(data, '2').name, 'სხვისი');
  assert.equal(report.conflicts.length, 0);
});

test('ორივემ ერთი ჩანაწერი შეცვალა — უახლესი იგებს და კონფლიქტი აღინიშნება', () => {
  const { base, local, remote, t1 } = scenario();
  domain.territories.update(local, t1.id, { name: 'ჩემი' }, at(T(5), 'a@x'));
  domain.territories.update(remote, t1.id, { name: 'სხვისი' }, at(T(3), 'b@x'));
  const r1 = domain.merge(base, local, remote, mergeCtx);
  assert.equal(byNumber(r1.data, '1').name, 'ჩემი');
  assert.equal(r1.report.conflicts.length, 1);
  assert.equal(r1.report.conflicts[0].resolution, 'local');
  assert.match(r1.report.conflicts[0].label, /უბანი №1/);

  domain.territories.update(remote, t1.id, { name: 'სხვისი 2' }, at(T(7), 'b@x'));
  const r2 = domain.merge(base, local, remote, mergeCtx);
  assert.equal(byNumber(r2.data, '1').name, 'სხვისი 2');
  assert.equal(r2.report.conflicts[0].resolution, 'remote');
});

test('თანაბარი დროის კონფლიქტში remote იგებს (დეტერმინიზმი)', () => {
  const { base, local, remote, t1 } = scenario();
  domain.territories.update(local, t1.id, { name: 'ჩემი' }, at(T(5)));
  domain.territories.update(remote, t1.id, { name: 'სხვისი' }, at(T(5)));
  const { data } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(byNumber(data, '1').name, 'სხვისი');
});

test('სხვისი წაშლა ჩემს უცვლელ ასლში მოქმედებს; ჩემი წაშლა სხვის ასლში', () => {
  const { base, local, remote, t2, m } = scenario();
  domain.territories.remove(remote, t2.id, at(T(2), 'b@x'));
  domain.members.remove(local, m.id, at(T(2), 'a@x'));
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(data.territories.length, 1);
  assert.equal(data.members.length, 0);
  assert.equal(report.conflicts.length, 0);
  assert.deepEqual(data.tombstones.map((t) => t.collection).sort(), ['members', 'territories']);
});

test('წაშლა vs რედაქტირება — უფრო ახალი იგებს; აღდგენილი ჩანაწერის საფლავის ქვა ქრება', () => {
  const { base, local, remote, t2 } = scenario();
  domain.territories.remove(remote, t2.id, at(T(2), 'b@x'));
  domain.territories.update(local, t2.id, { name: 'ჯერ კიდევ მჭირდება' }, at(T(4), 'a@x'));
  const r1 = domain.merge(base, local, remote, mergeCtx);
  assert.equal(byNumber(r1.data, '2').name, 'ჯერ კიდევ მჭირდება');
  assert.equal(r1.data.tombstones.length, 0);
  assert.equal(r1.report.conflicts[0].resolution, 'local');

  const { base: b2, local: l2, remote: r2s, t2: tt } = scenario();
  domain.territories.update(l2, tt.id, { name: 'ძველი რედაქტირება' }, at(T(2)));
  domain.territories.remove(r2s, tt.id, at(T(6)));
  const r2 = domain.merge(b2, l2, r2s, mergeCtx);
  assert.equal(byNumber(r2.data, '2'), undefined);
  assert.equal(r2.data.tombstones.length, 1);
});

test('ორივემ ერთი და იგივე უბანი გასცა — რჩება უახლესი, მეორე ავტომატურად ბრუნდება', () => {
  const { base, local, remote, t2, m } = scenario();
  const m2 = domain.members.create(remote, { name: 'გიო' }, at(T(2), 'b@x'));
  domain.assignments.create(local, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-09-03' }, at(T(3), 'a@x'));
  domain.assignments.create(remote, { territoryId: t2.id, memberId: m2.id, assignedAt: '2026-09-05' }, at(T(5), 'b@x'));
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  const active = data.assignments.filter((a) => a.territoryId === t2.id && !a.returnedAt);
  assert.equal(active.length, 1);
  assert.equal(active[0].memberName, 'გიო');
  assert.equal(report.autoReturned.length, 1);
  const returned = data.assignments.find((a) => a.territoryId === t2.id && a.returnedAt);
  assert.equal(returned.returnedAt, '2026-09-20');
  assert.match(returned.notes, /ავტომატურად/);
});

test('წაშლილი უბნის გაცემა იკარგება და აღინიშნება', () => {
  const { base, local, remote, t2, m } = scenario();
  domain.assignments.create(local, { territoryId: t2.id, memberId: m.id }, at(T(3)));
  domain.territories.remove(remote, t2.id, at(T(4)));
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(data.assignments.length, 1); // მხოლოდ ძველი, დახურული
  assert.equal(report.dropped.length, 1);
});

test('ერთი და იგივე ნომრით ორი ახალი უბანი — უფრო ახალს ერქმევა „(2)“', () => {
  const { base, local, remote } = scenario();
  domain.territories.create(local, { number: '7' }, at(T(2)));
  domain.territories.create(remote, { number: '7' }, at(T(3)));
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  assert.deepEqual(data.territories.map((t) => t.number).sort(), ['1', '2', '7', '7 (2)']);
  assert.equal(report.renamed.length, 1);
  assert.equal(byNumber(data, '7 (2)').updatedBy, 'sync');
});

test('პარამეტრები ველის დონეზე ერწყმის', () => {
  const { base, local, remote } = scenario();
  domain.settings.update(local, { warnDays: 7 }, at(T(2)));
  domain.settings.update(remote, { congregationName: 'ზუგდიდი' }, at(T(2)));
  domain.settings.update(local, { defaultMonths: 3 }, at(T(2)));
  domain.settings.update(remote, { defaultMonths: 6 }, at(T(2)));
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(data.settings.warnDays, 7);
  assert.equal(data.settings.congregationName, 'ზუგდიდი');
  assert.equal(data.settings.defaultMonths, 6);
  assert.equal(report.conflicts.filter((c) => c.collection === 'settings').length, 1);
});

test('roles და roleOf ერწყმის ცალკეული როლისა და ელფოსტის დონეზე — შეზღუდული როლი არ იკარგება', () => {
  const { base, local, remote } = scenario();
  domain.settings.update(base, { roles: [{ id: 'r1', name: 'რუკა', caps: ['map'] }], roleOf: { 'keep@x': 'dispatcher' } }, at(T(1)));
  const l = clone(base);
  const r = clone(base);
  domain.settings.update(l, { roles: [...l.settings.roles, { id: 'r2', name: 'წევრები', caps: ['members'] }], roleOf: { ...l.settings.roleOf, 'a.one@gmail.com': 'dispatcher' } }, at(T(2)));
  domain.settings.update(r, { roles: [...r.settings.roles, { id: 'r3', name: 'ბარათები', caps: ['cards'] }], roleOf: { ...r.settings.roleOf, 'two@x': 'r3' } }, at(T(3)));
  const { data, report } = domain.merge(base, l, r, mergeCtx);
  assert.deepEqual(data.settings.roles.map((x) => x.id).sort(), ['r1', 'r2', 'r3']);
  assert.equal(domain.roleIdOf(data.settings, 'keep@x'), 'dispatcher');
  assert.equal(domain.roleIdOf(data.settings, 'aone@gmail.com'), 'dispatcher');
  assert.equal(domain.roleIdOf(data.settings, 'two@x'), 'r3');
  assert.equal(report.conflicts.length, 0);
});

test('ცარიელი base (პირველი შეერთება) — ორივე მხარის ყველაფერი ერთიანდება', () => {
  const { remote, t1 } = scenario();
  const local = domain.empty();
  domain.territories.create(local, { number: '99' }, at(T(2)));
  const { data, report } = domain.merge(null, local, remote, mergeCtx);
  assert.equal(data.territories.length, 3);
  assert.ok(byNumber(data, '99'));
  assert.ok(data.territories.find((t) => t.id === t1.id));
  assert.equal(report.conflicts.length, 0);
});

test('ძველი საფლავის ქვები იწმინდება, ახლები რჩება', () => {
  const { base, local, remote, t2 } = scenario();
  domain.territories.remove(remote, t2.id, at(T(2)));
  remote.tombstones.push({ collection: 'notes', id: 'old', deletedAt: '2020-01-01T00:00:00.000Z' });
  const { data } = domain.merge(base, local, remote, mergeCtx);
  assert.deepEqual(data.tombstones.map((t) => t.id), [t2.id]);
});

test('ძველი ჩანაწერები updatedAt-ის გარეშე: შეცვლილი vs წაშლილი — რედაქტირება რჩება', () => {
  const base = domain.normalize({ territories: [{ id: 'x', number: '1', createdAt: '' }], members: [], assignments: [] });
  const local = clone(base);
  local.territories[0].name = 'რედაქტირება ძველ კლიენტში';
  const remote = clone(base);
  remote.territories = [];
  remote.tombstones = [{ collection: 'territories', id: 'x', deletedAt: T(3) }];
  const { data } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(data.territories.length, 1);
});

test('ერთ მოწყობილობაზე წაშლილი როლი, რომელიც მეორეზე ამასობაში მიენიჭა, შერწყმისას ბრუნდება', () => {
  const { base } = scenario();
  domain.settings.update(base, { roles: [{ id: 'r1', name: 'რუკა', caps: ['map'] }], strictRoles: true }, at(T(1)));
  const l = clone(base);
  const r = clone(base);
  // ერთ მოწყობილობაზე როლი იშლება, მეორეზე იმავე დროს ვიღაცას სწორედ ეს როლი ენიჭება
  domain.settings.update(l, { roles: [] }, at(T(2)));
  domain.settings.update(r, { roleOf: { 'new@x': 'r1' } }, at(T(3)));
  // როლი ბრუნდება და ადამიანს ზუსტად ის რჩება, რაც მიენიჭა — სრული რედაქტორი არ ხდება; მფლობელი ამას ანგარიშში ხედავს
  for (const [mine, theirs] of [[l, r], [r, l]]) {
    const { data, report } = domain.merge(base, mine, theirs, mergeCtx);
    assert.deepEqual(data.settings.roles.map((x) => x.id), ['r1']);
    assert.equal(domain.roleIdOf(data.settings, 'new@x'), 'r1');
    assert.deepEqual(domain.capsOf(data.settings, 'new@x'), ['map']);
    assert.equal(report.dropped.length, 1);
  }
});

test('გამოუყენებელი კომბინაცია ერთ მოწყობილობაზე სიიდან ქრება, მეორეზე კი ენიჭება: როლი აღდგება, არამკაცრ რეჟიმშიც', () => {
  for (const strict of [true, false]) {
    const { base } = scenario();
    const combo = domain.comboRole('c-cle-mid');
    domain.settings.update(base, { roles: [combo], roleOf: { 'alice@x': combo.id }, strictRoles: strict }, at(T(1)));
    const l = clone(base);
    const r = clone(base);
    // აქ ალისას როლი ეხსნება და კომბინაცია სიიდან ქრება; იქ იგივე კომბინაცია ბობს ენიჭება
    domain.settings.update(l, { roles: domain.pruneCombos(l.settings.roles, {}), roleOf: {} }, at(T(2)));
    domain.settings.update(r, { roleOf: { 'alice@x': combo.id, 'bob@x': combo.id } }, at(T(3)));
    for (const [mine, theirs] of [[l, r], [r, l]]) {
      const { data, report } = domain.merge(base, mine, theirs, mergeCtx);
      assert.equal(domain.roleIdOf(data.settings, 'bob@x'), combo.id);
      assert.deepEqual(domain.capsOf(data.settings, 'bob@x'), ['midweek', 'cleaning']);
      assert.ok(data.settings.roles.some((x) => x.id === combo.id), 'ძველი ვერსიის მოწყობილობაც სიიდან კითხულობს');
      assert.equal(report.notable, 0);
    }
  }
});

test('ერთ მხარეს წაშლილ წევრს მეორეზე იმავე დროს უბანი გაეცა — წევრი აღდგება', () => {
  const { base, t2 } = scenario();
  const k = domain.members.create(base, { name: 'კახა', phone: '599 11 22 33' }, at(T(1)));
  const l = clone(base);
  const r = clone(base);
  domain.members.remove(l, k.id, at(T(2)));
  domain.assignments.create(r, { territoryId: t2.id, memberId: k.id, assignedAt: '2026-09-03' }, at(T(3)));
  const { data, report } = domain.merge(base, l, r, mergeCtx);
  const m = data.members.find((x) => x.id === k.id);
  assert.ok(m, 'წევრი აღდგა');
  assert.equal(m.phone, '599 11 22 33');
  assert.ok(!data.tombstones.some((x) => x.id === k.id));
  assert.equal(report.restored.length, 1);
  assert.ok(report.notable > 0);
});

test('წაშლილი წევრი არ აღდგება, თუ მისი გაცემის უბანიც წაიშალა; აღდგენილს ახალი updatedAt აქვს', () => {
  const { base, t2 } = scenario();
  const k = domain.members.create(base, { name: 'კახა' }, at(T(1)));
  const l = clone(base);
  const r = clone(base);
  domain.members.remove(l, k.id, at(T(2)));
  domain.territories.remove(l, t2.id, at(T(2)));
  domain.assignments.create(r, { territoryId: t2.id, memberId: k.id, assignedAt: '2026-09-03' }, at(T(3)));
  const { data, report } = domain.merge(base, l, r, mergeCtx);
  assert.ok(!data.members.some((x) => x.id === k.id), 'უბანი წაშლილია — წევრი არ ბრუნდება');
  assert.equal(report.restored.length, 0);
  assert.ok(data.tombstones.some((x) => x.collection === 'members' && x.id === k.id));

  // იგივე, უბნის წაშლის გარეშე — აღდგება, updatedAt შერწყმის დროისაა
  const l2 = clone(base);
  domain.members.remove(l2, k.id, at(T(2)));
  const out = domain.merge(base, l2, r, mergeCtx).data;
  assert.equal(out.members.find((x) => x.id === k.id).updatedAt, T(20));
});

test('ორივემ ერთი ჩანაწერის სხვადასხვა ველი შეცვალა — ორივე ცვლილება რჩება, კონფლიქტის გარეშე', () => {
  const { base, m, t2 } = scenario();
  const a = domain.assignments.create(base, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-08-20' }, at(T(1)));
  const l = clone(base);
  const r = clone(base);
  // გაცემა: ერთმა დააბრუნა, მეორემ (უფრო გვიან) შეხსენება მონიშნა
  domain.assignments.returnTerritory(l, a.id, { returnedAt: '2026-09-02' }, at(T(2)));
  domain.assignments.markReminded(r, a.id, at(T(3)));
  // უბანი: ერთმა საზღვარი დახაზა, მეორემ სახელი შეცვალა
  const geometry = { type: 'Polygon', coordinates: [[[44, 41], [44.1, 41], [44.1, 41.1], [44, 41]]] };
  domain.territories.setGeometry(l, t2.id, geometry, at(T(4)));
  domain.territories.update(r, t2.id, { number: '2', name: 'ახალი სახელი' }, at(T(3)));
  // წევრი: ტელეფონი და შენიშვნა
  domain.members.update(l, m.id, { name: 'ნინო', phone: '555 00 00 00' }, at(T(2)));
  domain.members.update(r, m.id, { name: 'ნინო', notes: 'შენიშვნა' }, at(T(3)));

  const { data, report } = domain.merge(base, l, r, mergeCtx);
  const ma = data.assignments.find((x) => x.id === a.id);
  assert.equal(ma.returnedAt, '2026-09-02');
  assert.ok(ma.lastRemindedAt || ma.remindedAt, 'შეხსენებაც დარჩა');
  const mt = byNumber(data, '2');
  assert.deepEqual(mt.geometry, geometry);
  assert.equal(mt.name, 'ახალი სახელი');
  assert.equal(mt.updatedAt, T(4)); // უფრო ახალი მხარის დრო
  const mm = data.members.find((x) => x.id === m.id);
  assert.deepEqual([mm.phone, mm.notes], ['555 00 00 00', 'შენიშვნა']);
  assert.equal(report.conflicts.length, 0);
});

test('ორივემ ერთი და იგივე ველი შეცვალა — უფრო ახალი იგებს და ანგარიშში ველი ჩანს; სხვა ველი მაინც რჩება', () => {
  const { base, m } = scenario();
  const l = clone(base);
  const r = clone(base);
  domain.members.update(l, m.id, { name: 'ნინო ა.', phone: '111' }, at(T(2)));
  domain.members.update(r, m.id, { name: 'ნინო ბ.' }, at(T(3)));
  const { data, report } = domain.merge(base, l, r, mergeCtx);
  const mm = data.members.find((x) => x.id === m.id);
  assert.deepEqual([mm.name, mm.phone], ['ნინო ბ.', '111']);
  assert.equal(report.conflicts.length, 1);
  assert.deepEqual(report.conflicts[0].fields, ['name']);
  assert.equal(report.conflicts[0].resolution, 'remote');
});

test('იდენტური ცვლილება ორივე მხარეს (ან საერთო ასლის გარეშე) კონფლიქტად არ ითვლება', () => {
  const { base } = scenario();
  const { data, report } = domain.merge(null, clone(base), clone(base), mergeCtx);
  assert.equal(report.conflicts.length, 0);
  assert.equal(report.notable, 0);
  assert.equal(data.territories.length, base.territories.length);
});

test('ძველი საერთო ასლით შერწყმა სხვის მიერ წაშლილ ჩანაწერს არ აცოცხლებს', () => {
  // prevBase-ით აღდგენის სცენარი: base-ში ჩანაწერი ჯერ არ იყო, ლოკალურად არის, remote-მა ის მერე წაშალა
  const { base } = scenario();
  const local = clone(base);
  const ghost = domain.members.create(local, { name: 'მოჩვენება' }, at(T(2)));
  const remote = clone(local);
  domain.members.remove(remote, ghost.id, at(T(3), 'b@x'));
  const { data, report } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(data.members.some((x) => x.id === ghost.id), false);
  assert.ok(data.tombstones.some((t) => t.id === ghost.id), 'საფლავის ქვა რჩება');
  assert.equal(report.dropped.length, 1);
  // სიმეტრიულად: ლოკალური წაშლა, remote-ს კი ძველი ასლი აქვს
  const r2 = domain.merge(base, remote, local, mergeCtx);
  assert.equal(r2.data.members.some((x) => x.id === ghost.id), false);
});

test('ახლად შექმნილი ჩანაწერი რჩება, თუ მასზე ახალი წაშლა არ არის', () => {
  const { base } = scenario();
  const local = clone(base);
  const fresh = domain.members.create(local, { name: 'ახალი' }, at(T(4)));
  const remote = clone(base);
  remote.tombstones.push({ collection: 'members', id: fresh.id, deletedAt: T(3), deletedBy: 'b@x' });
  const { data } = domain.merge(base, local, remote, mergeCtx);
  assert.ok(data.members.some((x) => x.id === fresh.id), 'წაშლაზე ახალი ჩანაწერი იგებს');
});

test('ორმაგი გაცემა: ჟურნალში იწერება, სტატისტიკასა და „ბოლო დაბრუნებაში“ არ ითვლება', () => {
  const { base, local, remote, t2, m } = scenario();
  const m2 = domain.members.create(remote, { name: 'გიო' }, at(T(2), 'b@x'));
  domain.assignments.create(local, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-09-03' }, at(T(3), 'a@x'));
  domain.assignments.create(remote, { territoryId: t2.id, memberId: m2.id, assignedAt: '2026-09-05' }, at(T(5), 'b@x'));
  const { data } = domain.merge(base, local, remote, mergeCtx);
  const closed = data.assignments.find((a) => a.territoryId === t2.id && a.returnedAt);
  assert.equal(closed.autoReturned, true);
  assert.equal(domain.isAutoReturned(closed), true);
  assert.ok(data.log.length > remote.log.length, 'ჟურნალში ჩანაწერი დაემატა');
  assert.ok(data.log.some((l) => l.at === T(20)), 'შერწყმის დროით');
  // თარიღი ხელით გაასწორეს — ეს უკვე ნამდვილი დაბრუნებაა
  assert.equal(domain.isAutoReturned({ ...closed, autoReturned: false }), false);
  // ძველ ჩანაწერებში ნიშანი არ არის, მხოლოდ შენიშვნა
  const { autoReturned, ...old } = closed;
  assert.equal(domain.isAutoReturned(old), true);
  assert.equal(domain.isAutoReturned({ ...old, notes: 'თვითონ მოიტანა' }), false);
});

test('აქ შერწყმამ დახურა, იქ კი ნამდვილად დააბრუნეს: ეს ნამდვილი დაბრუნებაა', () => {
  const { base, t2, m } = scenario();
  domain.assignments.create(base, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-09-03', notes: 'ჩემი' }, at(T(1), 'a@x'));
  const l = clone(base);
  const r = clone(base);
  const la = l.assignments.find((a) => a.territoryId === t2.id && !a.returnedAt);
  Object.assign(la, { returnedAt: '2026-09-20', autoReturned: true, notes: 'ჩემი; ' + 'ავტომატურად დაბრუნებულია სინქრონიზაციისას — უბანი პარალელურად სხვაზეც გაიცა', updatedAt: T(9) });
  assert.equal(domain.isAutoReturned(la), true, 'ტესტის პირობა');
  domain.assignments.returnTerritory(r, la.id, { returnedAt: '2026-09-10' }, at(T(5), 'd@x'));
  const { data } = domain.merge(base, l, r, mergeCtx);
  const a = data.assignments.find((x) => x.id === la.id);
  assert.equal(a.returnedAt, '2026-09-10');
  assert.equal(domain.isAutoReturned(a), false);
  assert.equal(a.notes, 'ჩემი');
});

test('ერთი გაცემა ორივემ დააბრუნა: უკვე გამოქვეყნებული თარიღი რჩება', () => {
  const { base, t2, m } = scenario();
  const a = domain.assignments.create(base, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-08-10' }, at(T(1)));
  const local = clone(base);
  const remote = clone(base);
  domain.assignments.returnTerritory(remote, a.id, { returnedAt: '2026-09-02' }, at(T(2), 'b@x'));
  domain.assignments.returnTerritory(local, a.id, { returnedAt: '2026-09-09' }, at(T(9), 'a@x'));
  const { data } = domain.merge(base, local, remote, mergeCtx);
  assert.equal(data.assignments.find((x) => x.id === a.id).returnedAt, '2026-09-02');
});

test('ახალი კრება ძველი კრების მონაცემებით: როლები, გადაცემა და ფაილების მისამართები არ გადადის', () => {
  const { base } = scenario();
  Object.assign(base.settings, { congregationName: 'ძველი', roleOf: { 'a@x': 'viewer' }, handover: { from: 'o@x', to: 'n@x' }, standFileId: 's1', reportsFileId: 'r1', strictRoles: false });
  const next = domain.forNewCongregation(base, 'ახალი');
  assert.deepEqual([next.settings.congregationName, next.settings.strictRoles, next.settings.handover, next.settings.roleOf], ['ახალი', true, null, {}]);
  assert.equal('standFileId' in next.settings || 'reportsFileId' in next.settings, false);
  assert.equal(next.territories.length, base.territories.length);
  assert.equal(base.settings.standFileId, 's1', 'წყარო არ იცვლება');
  assert.equal(domain.forNewCongregation(base, '').settings.congregationName, 'ძველი');
});

test('ახალი კრება: ჯგუფის ზედამხედველობა მხოლოდ შემქმნელს რჩება', () => {
  const { base } = scenario();
  base.settings.focus = { 'o@x': ['group:g1', 'p-stand'], 'ov@x': ['group:g2'], 'mix@x': ['group:g1', 'p-cleaning'] };
  assert.deepEqual(domain.forNewCongregation(base, 'ახალი', 'O@x').settings.focus, { 'o@x': ['group:g1', 'p-stand'], 'mix@x': ['p-cleaning'] });
  assert.deepEqual(Object.keys(base.settings.focus), ['o@x', 'ov@x', 'mix@x'], 'წყარო არ იცვლება');
});
