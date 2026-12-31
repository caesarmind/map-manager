'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/reports');

const members = [
  { id: 'm1', name: 'ნინო', active: true, pioneer: true, groupId: 'g1', phone: '555', email: 'x@y' },
  { id: 'm2', name: 'გელა', active: true, pioneer: false, groupId: 'g1' },
  { id: 'm3', name: 'ლია', active: false, pioneer: false, groupId: 'g1' },
  { id: 'm4', name: 'დათო', active: true, groupId: '' },
  { id: 'm5', name: 'ზურა', active: true, groupId: 'gone' },
];
const groups = [{ id: 'g1', name: 'ჯგუფი 1' }];
const NOW = (s) => ({ now: `2026-12-${s}T10:00:00.000Z` });

function groupDoc(id) {
  const all = R.groupsFor(members, groups);
  const g = all.find((x) => x.id === id);
  const d = R.emptyGroup(g.id, g.name);
  R.mirrorGroup(d, members, g, 'კრება', all);
  return d;
}

test('groupMonth: ზედამხედველი, მერე ძმები, დები და ვისაც სქესი არ უწერია; სურვილისამებრ ანბანით', () => {
  const g = { id: 'g1', name: 'ჯგუფი 1', overseerId: 'c' };
  const list = [['a', 'ანა', 'f'], ['b', 'ბექა', 'm'], ['c', 'ჯაბა', 'm'], ['d', 'აკო', ''], ['e', 'ავთო', 'm']].map(([id, name, gender]) => ({ id, name, gender, active: true, groupId: 'g1' }));
  const all = R.groupsFor(list, [g]);
  const d = R.emptyGroup('g1', 'ჯგუფი 1');
  assert.equal(R.mirrorGroup(d, list, all[0], 'კრება', all), true);
  assert.equal(R.mirrorGroup(d, list, all[0], 'კრება', all), false, 'მეორედ აღარაფერი იცვლება');
  const back = R.mergeGroup(R.emptyGroup('g1', ''), JSON.parse(JSON.stringify(d)), { membersFrom: 'remote' }); // ზედამხედველის მოწყობილობა ფაილიდან იგებს
  assert.deepEqual(R.groupMonth(back, '2026-12').map((r) => r.member.id), ['c', 'e', 'b', 'a', 'd']);
  assert.deepEqual(R.groupMonth(back, '2026-12', null, true).map((r) => r.member.name), ['ავთო', 'აკო', 'ანა', 'ბექა', 'ჯაბა']);
  assert.equal(R.mirrorGroup(d, list, R.groupsFor(list, [{ ...g, overseerId: 'b' }])[0], 'კრება', all), true, 'ზედამხედველი შეიცვალა');
});

test('groupsFor: ჯგუფის გარეშე მაუწყებლებს (და არარსებული ჯგუფის წევრებს) ცალკე ფაილი აქვთ', () => {
  const all = R.groupsFor(members, groups);
  assert.deepEqual(all.map((g) => g.id), ['g1', R.NO_GROUP]);
  assert.deepEqual(R.groupsFor(members.slice(0, 3), groups).map((g) => g.id), ['g1']);
  const none = groupDoc(R.NO_GROUP);
  assert.deepEqual(none.members.map((m) => m.id).sort(), ['m4', 'm5']);
});

test('mirrorGroup: სარკეში მხოლოდ ამ ჯგუფის სახელი, აქტიურობა და პიონერობა — ტელეფონი და ელფოსტა არა', () => {
  const d = groupDoc('g1');
  assert.deepEqual(d.members.map((m) => m.id), ['m1', 'm2', 'm3']);
  assert.deepEqual(d.members[0], { id: 'm1', name: 'ნინო', active: true, pioneer: true });
  assert.equal(JSON.stringify(d).includes('555'), false);
  assert.equal(R.mirrorGroup(d, members, groups[0], 'კრება', R.groupsFor(members, groups)), false, 'უცვლელზე false');
});

test('setEntry: შემთხვევით მონიშნული „დიახ“ ან „არა“ იხსნება მაშინაც, როცა შესწავლა უწერია', () => {
  const d = groupDoc('g1');
  R.setEntry(d, '2026-11', 'm2', { done: 'yes', studies: 2 }, NOW('01'));
  const e = R.setEntry(d, '2026-11', 'm2', { done: '' }, NOW('02'));
  assert.equal(e.shared, null);
  assert.equal(e.studies, 2, 'შესწავლა რჩება');
  assert.equal(R.setEntry(d, '2026-11', 'm2', { note: 'x' }, NOW('03')).shared, null, 'შენიშვნა „დიახს“ არ აბრუნებს');
  assert.equal(R.setEntry(d, '2026-11', 'm2', { studies: 1 }, NOW('04')).shared, null, 'შემცირებაც არა');
  R.setEntry(d, '2026-11', 'm2', { done: 'no' }, NOW('05'));
  assert.equal(R.setEntry(d, '2026-11', 'm2', { done: '' }, NOW('06')).shared, null, '„არა“ „დიახად“ არ იქცევა');
  assert.equal(R.setEntry(d, '2026-11', 'm2', { studies: 3 }, NOW('07')).shared, true, 'ახალი შესწავლა ისევ ნიშნავს');
});

test('setEntry: პიონერს ნაგულისხმევად „პიონერი“, საათები ან შესწავლა „იმსახურა“-ს ნიშნავს, მაუწყებელს საათები არ ეწერება', () => {
  const d = groupDoc('g1');
  const e1 = R.setEntry(d, '2026-11', 'm1', { hours: '52' }, NOW('01'));
  assert.equal(e1.kind, 'rp');
  assert.equal(e1.shared, true);
  assert.equal(e1.hours, 52);
  const e2 = R.setEntry(d, '2026-11', 'm2', { shared: 'yes', studies: 2, hours: 10 }, NOW('01'));
  assert.equal(e2.kind, 'p');
  assert.equal(e2.hours, null, 'მაუწყებელს საათები არ აქვს');
  const e3 = R.setEntry(d, '2026-11', 'm2', { kind: 'ap', hours: '30' }, NOW('02'));
  assert.equal(e3.kind, 'ap');
  assert.equal(e3.hours, 30);
  assert.equal(d.entries.length, 2, 'ერთ თვეზე ერთი ჩანაწერი');
  assert.throws(() => R.setEntry(d, '2026-13', 'm2', {}), R.ReportsError);
  assert.throws(() => R.setEntry(d, '2026-11', 'm9', {}), R.ReportsError);
  assert.equal(R.setEntry(d, '2026-11', 'm2', { hours: 9999 }, NOW('03')).hours, R.MAX_HOURS);
});

test('summary: კრების ჯამი ჯგუფებიდან; ყველა მაუწყებელი ითვლება (სტატუსი აღარ არის)', () => {
  const g1 = groupDoc('g1');
  const g0 = groupDoc(R.NO_GROUP);
  R.setEntry(g1, '2026-11', 'm1', { hours: 50, studies: 1 }, NOW('01'));
  R.setEntry(g1, '2026-11', 'm2', { shared: true, kind: 'ap', hours: 30, studies: 2 }, NOW('01'));
  R.setEntry(g0, '2026-11', 'm4', { shared: true, studies: 1 }, NOW('01'));
  R.setEntry(g0, '2026-11', 'm5', { shared: false }, NOW('01'));
  const s = R.summary([g1, g0], '2026-11');
  assert.deepEqual(s.publishers, { count: 1, studies: 1 });
  assert.deepEqual(s.aux, { count: 1, hours: 30, studies: 2 });
  assert.deepEqual(s.pioneers, { count: 1, hours: 50, studies: 1 });
  assert.equal(s.notShared, 1);
  assert.equal(s.total, 5, 'm3-იც ითვლება');
  assert.equal(s.missing, 1, 'm3-ს ჯერ არ ჩაუბარებია');
  assert.equal(R.summary([g1, g0], '2026-10').missing, 5);
  const pr = R.progress(g1, '2026-11');
  assert.deepEqual([pr.total, pr.done, pr.missing.length], [3, 2, 1]);
  assert.match(R.summaryText([g1, g0], '2026-11', 'კრება'), /პიონერები: 1, საათები: 50/);
});

test('mergeGroup: გვიან შეცვლილი ჩანაწერი იგებს; სარკე მთავარი პროგრამიდან (local) ან ფაილიდან (remote)', () => {
  const a = groupDoc('g1');
  const b = JSON.parse(JSON.stringify(a));
  R.setEntry(a, '2026-11', 'm2', { shared: true, studies: 1 }, NOW('01'));
  R.setEntry(b, '2026-11', 'm2', { shared: false }, NOW('02'));
  R.setEntry(b, '2026-11', 'm1', { hours: 40 }, NOW('02'));
  b.members = b.members.filter((m) => m.id !== 'm3');
  const m = R.mergeGroup(a, b, { membersFrom: 'local' });
  assert.equal(R.entryOf(m, '2026-11', 'm2').shared, false);
  assert.equal(R.entryOf(m, '2026-11', 'm1').hours, 40);
  assert.equal(m.members.length, 3, 'local სარკე');
  assert.equal(R.mergeGroup(a, b, { membersFrom: 'remote' }).members.length, 2);
  // გასუფთავება გვიანაა — ძველი მნიშვნელობა აღარ ბრუნდება
  const c = JSON.parse(JSON.stringify(m));
  R.clearEntry(c, '2026-11', 'm1', NOW('05'));
  const back = R.mergeGroup(m, c, { membersFrom: 'local' });
  assert.equal(R.entryOf(back, '2026-11', 'm1').hours, null);
  assert.equal(R.groupMonth(back, '2026-11').find((r) => r.member.id === 'm1').entry, null);
  assert.ok(R.sameGroup(back, R.normalizeGroup(JSON.parse(JSON.stringify(back)))));
});

test('groupMonth: ჯგუფიდან წასულის ჩანაწერი ისტორიაში რჩება; სიაში მყოფი ყველა ჩანს', () => {
  const d = groupDoc('g1');
  R.setEntry(d, '2026-11', 'm2', { shared: true }, NOW('01'));
  R.setEntry(d, '2026-11', 'm3', { shared: true }, NOW('01'));
  d.members = d.members.filter((m) => m.id !== 'm2');
  const rows = R.groupMonth(d, '2026-11');
  assert.deepEqual(rows.map((r) => r.member.id).sort(), ['m1', 'm2', 'm3']);
  assert.equal(rows.find((r) => r.member.id === 'm2').member.gone, true);
  assert.deepEqual(R.groupMonth(d, '2026-10').map((r) => r.member.id).sort(), ['m1', 'm3']);
});

test('normalize: უცხო ველები და არასწორი ჩანაწერები იშლება', () => {
  const g = R.normalizeGroup({ rev: 3, groupId: 'g1', members: [{ id: 'm1', name: 'ა', phone: '1' }, { id: 'bad id', name: 'x' }], entries: [{ month: '2026-11', memberId: 'm1', hours: -5, kind: 'zz', evil: 1 }, { month: 'x', memberId: 'm1' }] });
  assert.equal(g.rev, 3);
  assert.deepEqual(g.members, [{ id: 'm1', name: 'ა', active: true, pioneer: false }]);
  assert.equal(g.entries.length, 1);
  assert.equal(g.entries[0].hours, null);
  assert.equal(g.entries[0].kind, 'p');
  assert.equal('evil' in g.entries[0], false);
  const i = R.normalizeIndex({ groups: [{ id: 'g1', name: 'ა', fileId: 'f1' }, { id: 'g1', fileId: 'f2' }, { id: 'g2', fileId: 'bad id' }] });
  assert.deepEqual(i.groups, [{ id: 'g1', name: 'ა', fileId: 'f1' }]);
});

test('defaultMonth: 20-მდე წინა თვე, მერე მიმდინარე; shiftMonth წლის საზღვარზე', () => {
  assert.equal(R.defaultMonth('2026-12-05'), '2026-11');
  assert.equal(R.defaultMonth('2026-01-05'), '2025-12');
  assert.equal(R.defaultMonth('2026-12-25'), '2026-12');
  assert.equal(R.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(R.shiftMonth('2026-01', -1), '2025-12');
});

test('ჯგუფიდან გასული მაუწყებლის სახელი მის ძველ ანგარიშთან რჩება', () => {
  const d = groupDoc('g1');
  R.setEntry(d, '2026-11', 'm2', { shared: true }, NOW('01'));
  const left = members.filter((m) => m.id !== 'm2');
  const all = R.groupsFor(left, groups);
  R.mirrorGroup(d, left, all[0], 'კრება', all);
  assert.equal(d.members.some((m) => m.id === 'm2'), false);
  assert.deepEqual(d.gone, [{ id: 'm2', name: 'გელა' }]);
  assert.deepEqual(R.normalizeGroup(JSON.parse(JSON.stringify(d))).gone, d.gone, 'შენახვის შემდეგაც');
});

test('ხელით არჩეული სახეობა ცალკე ინიშნება; ნაგულისხმევზე დაბრუნება ნიშანს შლის', () => {
  const d = groupDoc('g1');
  assert.equal(R.setEntry(d, '2026-11', 'm2', { kind: 'ap' }, NOW('01')).kindSet, true);
  assert.equal('kindSet' in R.setEntry(d, '2026-11', 'm2', { kind: 'p' }, NOW('02')), false);
  assert.equal('kindSet' in R.setEntry(d, '2026-11', 'm1', { shared: true }, NOW('02')), false);
});

test('ჩამორჩენილი საათის მქონე მოწყობილობის გასწორება წინა ჩანაწერს მაინც ჯობნის', () => {
  const d = groupDoc('g1');
  R.setEntry(d, '2026-11', 'm2', { shared: true, studies: 1 }, NOW('10'));
  const mine = JSON.parse(JSON.stringify(d));
  R.setEntry(mine, '2026-11', 'm2', { studies: 2 }, NOW('09')); // საათი ერთი დღით უკანაა
  for (const merged of [R.mergeGroup(mine, d, {}), R.mergeGroup(d, mine, {})]) assert.equal(R.entryOf(merged, '2026-11', 'm2').studies, 2);
});

test('დღის ასლიდან აღდგენა: ასლის ანგარიში ბრუნდება, შემდეგ დამატებული რჩება', () => {
  const d = groupDoc('g1');
  R.setEntry(d, '2026-10', 'm2', { shared: true, studies: 3 }, NOW('01'));
  const backup = JSON.parse(JSON.stringify(d));
  R.clearEntry(d, '2026-10', 'm2', NOW('05'));
  R.setEntry(d, '2026-11', 'm1', { shared: true, hours: 50 }, NOW('06'));
  const damaged = JSON.parse(JSON.stringify(d));
  R.restore(d, backup, '2026-12-07T10:00:00.000Z');
  assert.equal(R.entryOf(d, '2026-10', 'm2').studies, 3);
  assert.equal(R.entryOf(d, '2026-11', 'm1').hours, 50);
  assert.equal(R.entryOf(R.mergeGroup(damaged, d, {}), '2026-10', 'm2').studies, 3, 'სხვა მოწყობილობის ძველი ასლი აღარ გადაფარავს');
});

test('groupsSheet: ჯგუფები გვერდიგვერდ, საათები რიცხვად, გაუგზავნელს შენიშვნა აწერია', () => {
  const list = Array.from({ length: 14 }, (_, i) => ({ name: `ჯგუფი ${i + 1}`, rows: [] }));
  list[0].rows = [{ name: 'ნინო', hours: 55, doneText: '55' }, { name: 'გელა', hours: null, doneText: 'დიახ' }, { name: 'ლია', hours: null, doneText: '' }];
  list[1] = { name: 'ჯგუფი 2', noTotal: true, note: 'ჯერ არ გაუგზავნია', rows: [{ name: 'დათო', hours: null, doneText: '' }] };
  const s = R.groupsSheet(list, '2026-11', 'კრება', { title: 'კრების ჯამი', note: 'ნაწილი', sum: { publishers: { count: 1, studies: 2 }, aux: { count: 0, hours: 0, studies: 0 }, pioneers: { count: 1, hours: 55, studies: 3 }, notShared: 0, missing: 2, total: 4 } });
  assert.equal(s.rows[0][0].v, 'კრება — ნოემბერი 2026');
  assert.equal(s.rows[1][2].v, 'ჯგუფი 2\nჯერ არ გაუგზავნია');
  assert.deepEqual(s.rows[3].slice(0, 4).map((c) => c.v), ['ნინო', 55, 'დათო', '']);
  assert.deepEqual(s.rows[4].slice(0, 4).map((c) => c.v), ['გელა', 'დიახ', '', '']);
  assert.deepEqual(s.rows[6].slice(0, 4).map((c) => c.v), ['ჯამი', 55, 'ჯამი', '']);
  assert.deepEqual(s.rows.slice(8).map((r) => r.map((c) => c.v)), [['კრების ჯამი', 'რაოდ.', 'საათი', 'შესწავლა'], ['მაუწყებლები', 1, '', 2], ['დამხმარე პიონერები', 0, 0, 0], ['პიონერები', 1, 55, 3], ['ჯერ არ ჩაუბარებია: 2'], ['ნაწილი']]);
  assert.deepEqual([s.merges[0], s.merges[14]], ['A1:AB1', 'AA2:AB2']);
  const xml = new TextDecoder().decode(require('../src/xlsx-lite').build([s]));
  assert.match(xml, /<c r="B4" s="6"><v>55<\/v><\/c>/);
  assert.match(xml, /<c r="B7" s="2"><f>SUM\(B4:B6\)<\/f><v>55<\/v>/);
});
