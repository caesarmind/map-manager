'use strict';

// სინქრონიზაციისა და ანგარიშების შემთხვევები, რომლებიც ადრე მონაცემებს ჩუმად აზიანებდა. გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');

const domain = require('../src/domain');
const stand = require('../src/stand');
const R = require('../src/reports');

const clone = (x) => JSON.parse(JSON.stringify(x));
const at = (iso, user = 'a@x') => domain.makeCtx({ user, now: () => iso, today: () => iso.slice(0, 10) });
const T = (n) => `2026-09-${String(n).padStart(2, '0')}T10:00:00.000Z`;

/* ---------------- ასლიდან აღდგენა ---------------- */

test('ასლიდან აღდგენილ ჩანაწერს სხვა მოწყობილობის წაშლის ნიშანი აღარ შლის', () => {
  const backup = domain.empty();
  const m = domain.members.create(backup, { name: 'ნინო' }, at(T(1)));
  const t = domain.territories.create(backup, { number: '1' }, at(T(1)));

  // შეცდომით წაიშალა და გამოქვეყნდა: საერთო ასლშიც და Drive-ზეც აღარ არის, წაშლის ნიშანი ასლზე ახალია
  const remote = clone(backup);
  domain.territories.remove(remote, t.id, at(T(5)));
  domain.members.remove(remote, m.id, at(T(5)));
  const base = clone(remote);

  // მფლობელი აღადგენს გუშინდელ ასლს და სინქრონიზდება
  const local = domain.importData(clone(backup), at(T(6)), clone(remote));
  assert.equal(local.territories[0].updatedAt, T(6), 'აღდგენილს ახალი დრო ეწერება');
  assert.equal(local.tombstones.length, 0, 'აღდგენილის წაშლის ნიშანი აღარ რჩება');
  const mine = domain.merge(base, local, remote, at(T(7), 'sync'));
  assert.equal(mine.data.territories.length, 1);
  assert.equal(mine.data.members.length, 1);
  assert.equal(mine.report.dropped.length, 0);

  // სხვა მოწყობილობა, რომელსაც წაშლის ნიშანი აქვს და თავისი ცვლილებაც: აღდგენილს არ შლის
  const other = clone(remote);
  domain.members.create(other, { name: 'გელა' }, at(T(6), 'b@x'));
  const theirs = domain.merge(base, other, mine.data, at(T(8), 'sync'));
  assert.equal(theirs.data.territories.length, 1);
  assert.deepEqual(theirs.data.members.map((x) => x.name).sort(), ['გელა', 'ნინო']);
});

test('ასლში არმყოფი ჩანაწერი აღდგენისას წაშლის ნიშნით იშლება', () => {
  const backup = domain.empty();
  domain.territories.create(backup, { number: '1' }, at(T(1)));
  const now = clone(backup);
  const extra = domain.territories.create(now, { number: '2' }, at(T(3)));
  const restored = domain.importData(clone(backup), at(T(6)), now);
  assert.deepEqual(restored.territories.map((t) => t.number), ['1']);
  assert.equal(restored.territories[0].updatedAt, T(1), 'უცვლელ ჩანაწერს დრო არ ეცვლება');
  assert.ok(restored.tombstones.some((s) => s.collection === 'territories' && s.id === extra.id));
});

/* ---------------- შერწყმა remote-ს არ ცვლის ---------------- */

test('შერწყმა შემოსულ (remote) ასლს ადგილზე არ ცვლის', () => {
  const base = domain.empty();
  const m = domain.members.create(base, { name: 'ნინო' }, at(T(1)));
  const t = domain.territories.create(base, { number: '1' }, at(T(1)));
  const local = clone(base);
  const remote = clone(base);
  // ორივემ ერთი უბანი გასცა და ორივემ №7 შექმნა
  domain.assignments.create(local, { territoryId: t.id, memberId: m.id, assignedAt: '2026-09-02' }, at(T(2)));
  domain.assignments.create(remote, { territoryId: t.id, memberId: m.id, assignedAt: '2026-09-03' }, at(T(3), 'b@x'));
  domain.territories.create(local, { number: '7' }, at(T(4)));
  domain.territories.create(remote, { number: '7' }, at(T(2), 'b@x'));
  domain.notes.create(remote, { text: 'შენიშვნა', lat: 1, lng: 1, territoryId: 'gone' }, at(T(2), 'b@x'));

  const incoming = domain.normalize(remote);
  const before = JSON.stringify(incoming);
  const localBefore = JSON.stringify(local);
  const { data, report } = domain.merge(base, local, incoming, at(T(20), 'sync'));
  assert.equal(report.autoReturned.length, 1);
  assert.equal(report.renamed.length, 1);
  assert.equal(data.notes[0].territoryId, null);
  assert.equal(JSON.stringify(incoming), before, 'remote უცვლელია — ის მერე საერთო ასლად ინახება');
  assert.equal(JSON.stringify(local), localBefore);
});

/* ---------------- პარამეტრები: განრიგები და ჯგუფები შიგნით ერწყმის ---------------- */

const week = (v) => ({ chairman: '', song: '', speaker: '', talk: '', conductor: '', reader: '', mic1: '', mic2: '', prayer: '', ...v });

test('სხვადასხვა კვირის, ჯგუფისა და „ჩემი საქმის“ პარალელური ცვლილება ორივე რჩება', () => {
  const base = domain.empty();
  domain.settings.update(
    base,
    {
      meetings: { periods: [{ start: '2026-09-06', weeks: [week(), week(), week()] }] },
      groups: [
        { id: 'g1', name: 'ჯგუფი 1', meetings: [] },
        { id: 'g2', name: 'ჯგუფი 2', meetings: [] },
      ],
      focus: { 'a@x.ge': ['stand'] },
    },
    at(T(1))
  );
  const local = clone(base);
  const remote = clone(base);
  const put = (d, i, v, groupName, focus, when, who) => {
    const s = clone(d.settings);
    s.meetings.periods[0].weeks[i] = week(v);
    const groups = s.groups.map((g) => (groupName[g.id] ? { ...g, name: groupName[g.id] } : g));
    domain.settings.update(d, { meetings: s.meetings, groups, focus: { ...s.focus, ...focus } }, at(when, who));
  };
  put(local, 0, { speaker: 'გელა' }, { g1: 'პირველი' }, { 'b@x.ge': ['cleaning'] }, T(2), 'a@x');
  put(remote, 2, { speaker: 'დათო' }, { g2: 'მეორე' }, { 'c@x.ge': ['meetings'] }, T(3), 'b@x');

  const { data, report } = domain.merge(base, local, remote, at(T(20), 'sync'));
  const weeks = data.settings.meetings.periods[0].weeks;
  assert.equal(weeks[0].speaker, 'გელა');
  assert.equal(weeks[2].speaker, 'დათო');
  assert.deepEqual(data.settings.groups.map((g) => g.name), ['პირველი', 'მეორე']);
  assert.deepEqual(Object.keys(data.settings.focus).sort(), ['a@x.ge', 'b@x.ge', 'c@x.ge']);
  assert.equal(report.conflicts.length, 0);
});

test('ერთი და იგივე ველი ორივემ შეცვალა: remote რჩება და ანგარიშში ჩანს, დანარჩენი ერწყმის', () => {
  const base = domain.empty();
  domain.settings.update(base, { meetings: { periods: [{ start: '2026-09-06', weeks: [week(), week()] }] } }, at(T(1)));
  const local = clone(base);
  const remote = clone(base);
  const set = (d, i, v, when) => {
    const m = clone(d.settings.meetings);
    m.periods[0].weeks[i] = week({ ...m.periods[0].weeks[i], ...v });
    domain.settings.update(d, { meetings: m }, at(when));
  };
  set(local, 0, { speaker: 'გელა' }, T(2));
  set(local, 1, { reader: 'ლევანი' }, T(2));
  set(remote, 0, { speaker: 'დათო' }, T(3));
  const { data, report } = domain.merge(base, local, remote, at(T(20), 'sync'));
  const weeks = data.settings.meetings.periods[0].weeks;
  assert.equal(weeks[0].speaker, 'დათო');
  assert.equal(weeks[1].reader, 'ლევანი');
  assert.deepEqual(report.conflicts.map((c) => c.id), ['meetings']);
});

test('კვირების რაოდენობა ერთმა შეცვალა, მეორემ ამასობაში სხვა კვირა შეავსო: ორივეს ნამუშევარი რჩება', () => {
  const base = domain.empty();
  domain.settings.update(base, { meetings: { periods: [{ start: '2026-09-06', weeks: [week(), week(), week(), week()] }] } }, at(T(1)));
  const edit = (d, fn, when) => {
    const m = clone(d.settings.meetings);
    fn(m.periods[0].weeks);
    domain.settings.update(d, { meetings: m }, at(when));
    return d;
  };
  const speakers = (d) => d.settings.meetings.periods[0].weeks.map((w) => w.speaker);
  const fill4 = (w) => (w[3] = week({ ...w[3], speaker: 'დათო' }));

  // ერთი მეოთხე კვირას ავსებს; მეორე მეხუთეს ამატებს და პირველსაც ავსებს
  const grown = edit(clone(base), (w) => ((w[0] = week({ ...w[0], speaker: 'გელა' })), w.push(week({ speaker: 'ლევანი' }))), T(5));
  for (const [local, remote] of [[grown, edit(clone(base), fill4, T(2))], [edit(clone(base), fill4, T(2)), grown]]) {
    const { data, report } = domain.merge(base, local, remote, at(T(20), 'sync'));
    assert.deepEqual(speakers(data), ['გელა', '', '', 'დათო', 'ლევანი']);
    assert.deepEqual(report.conflicts, []);
  }

  // ერთმა ბოლო კვირა მოჭრა, მეორემ ზუსტად ის შეავსო: კვირა იჭრება, მაგრამ ანგარიშში ჩანს
  const cut = domain.merge(base, edit(clone(base), (w) => w.pop(), T(3)), edit(clone(base), fill4, T(2)), at(T(20), 'sync'));
  assert.deepEqual(speakers(cut.data), ['', '', '']);
  assert.deepEqual(cut.report.conflicts.map((c) => c.id), ['meetings']);
  // მოჭრილ კვირას მეორე არ შეხებია — კონფლიქტი არ არის, მისი სხვა ცვლილება კი რჩება
  const quiet = domain.merge(base, edit(clone(base), (w) => w.pop(), T(3)), edit(clone(base), (w) => (w[1] = week({ ...w[1], speaker: 'ნიკა' })), T(2)), at(T(20), 'sync'));
  assert.deepEqual(speakers(quiet.data), ['', 'ნიკა', '']);
  assert.deepEqual(quiet.report.conflicts, []);
  // ორივემ სხვადასხვა რაოდენობა დააყენა: remote-ის რაოდენობა რჩება და ანგარიშში ჩანს
  const both = domain.merge(base, edit(clone(base), (w) => w.push(week(), week()), T(3)), edit(clone(base), (w) => w.push(week({ speaker: 'ზურა' })), T(2)), at(T(20), 'sync'));
  assert.deepEqual(speakers(both.data), ['', '', '', '', 'ზურა']);
  assert.deepEqual(both.report.conflicts.map((c) => c.id), ['meetings']);
});

/* ---------------- როლის შემოწმება: უფლებაში შემავალი ქმედებები ---------------- */

function congregation() {
  const d = domain.empty();
  const m = domain.members.create(d, { name: 'ნინო' }, at(T(1), 'owner@x'));
  const t = domain.territories.create(d, { number: '1' }, at(T(1), 'owner@x'));
  domain.settings.update(
    d,
    { roles: domain.PRESET_ROLES.filter((r) => ['p-territory', 'p-secretary'].includes(r.id)).map((r) => ({ id: r.id, name: r.name, caps: r.caps })) },
    at(T(1), 'owner@x')
  );
  domain.settings.update(d, { roleOf: { 'terr@x': 'p-territory', 'sec@x': 'p-secretary', 'disp@x': 'dispatcher' } }, at(T(1), 'owner@x'));
  return { d, m, t };
}

test('უბნების მომსახურის ქაღალდიდან შემოტანილი არააქტიური წევრები მიიღება', () => {
  const { d, t } = congregation();
  const cur = clone(d);
  domain.assignments.importHistory(cur, { rows: [{ territoryId: t.id, newName: 'ძველი მაუწყებელი', assignedAt: '2026-03-01', returnedAt: '2026-06-01' }] }, at(T(3), 'terr@x'));
  const res = domain.verifyStep(d, cur, { owner: false, email: 'terr@x' }, d);
  assert.equal(res.rejected.length, 0);
  assert.equal(res.data.members.length, 2);

  // ჩვეულებრივ (აქტიურ) წევრს ეს როლი მაინც ვერ ამატებს
  const bad = clone(d);
  domain.members.create(bad, { name: 'უცხო' }, at(T(3), 'terr@x'));
  assert.equal(domain.verifyStep(d, bad, { owner: false, email: 'terr@x' }, d).rejected.length, 1);
});

test('მდივნის მიერ წევრის წაშლისას ძველ გაცემაში სახელის ჩაწერა დარღვევა არ არის', () => {
  const { d, m, t } = congregation();
  const a = domain.assignments.create(d, { territoryId: t.id, memberId: m.id, assignedAt: '2026-05-01' }, at(T(1), 'owner@x'));
  domain.assignments.returnTerritory(d, a.id, { returnedAt: '2026-08-01' }, at(T(1), 'owner@x'));
  domain.members.update(d, m.id, { name: 'ნინო ბერიძე' }, at(T(2), 'owner@x'));
  const cur = clone(d);
  domain.members.remove(cur, m.id, at(T(3), 'sec@x'));
  assert.equal(cur.assignments[0].memberName, 'ნინო ბერიძე');
  const res = domain.verifyStep(d, cur, { owner: false, email: 'sec@x' }, d);
  assert.equal(res.rejected.length, 0);
  assert.equal(res.data.members.length, 0);
  assert.equal(res.data.assignments[0].memberName, 'ნინო ბერიძე');

  // გაცემის სხვა ველს მდივანი მაინც ვერ ცვლის
  const bad = clone(d);
  bad.assignments[0].dueAt = '2027-01-01';
  assert.equal(domain.verifyStep(d, bad, { owner: false, email: 'sec@x' }, d).rejected.length, 1);
});

test('გამცემის გაცემით აღდგენილი (პარალელურად წაშლილი) წევრი მიიღება', () => {
  const { d, m, t } = congregation();
  const remote = clone(d);
  domain.members.remove(remote, m.id, at(T(3), 'owner@x'));
  const local = clone(d);
  domain.assignments.create(local, { territoryId: t.id, memberId: m.id, assignedAt: '2026-09-04' }, at(T(4), 'disp@x'));
  const merged = domain.merge(d, local, remote, at(T(5), 'disp@x'));
  assert.equal(merged.report.restored.length, 1);
  const res = domain.verifyStep(remote, merged.data, { owner: false, email: 'disp@x' }, remote);
  assert.equal(res.rejected.length, 0);
  assert.equal(res.data.members.length, 1);
});

/* ---------------- სტენდი: ორჯერ შექმნილი ცვლები ---------------- */

test('ორ მოწყობილობაზე შექმნილი ერთი და იგივე ცვლები შერწყმისას ერთიანდება', () => {
  let n = 0;
  const ctx = (now) => ({ now: () => now, uuid: () => `s-${++n}` });
  const base = stand.empty();
  stand.mirrorMembers(base, [{ id: 'm1', name: 'ნინო', active: true, gender: 'f' }, { id: 'm2', name: 'ლია', active: true, gender: 'f' }], 'კრება', []);
  stand.pattern.create(base, { weekday: 3, from: '10:00', to: '12:00', len: 60 }, ctx('2026-12-01T10:00:00.000Z'));
  const a = clone(base);
  const b = clone(base);
  const added = stand.fillMonth(a, 2026, 12, ctx('2026-12-01T11:00:00.000Z'));
  stand.fillMonth(b, 2026, 12, ctx('2026-12-01T11:05:00.000Z'));
  // ერთმა უკვე ჩაწერა ადამიანი თავის ცვლაში
  const mine = stand.monthSlots(b, 2026, 12)[0];
  stand.slots.update(b, mine.id, { memberIds: ['m1'] }, ctx('2026-12-01T11:06:00.000Z'));

  const merged = stand.merge(a, b, { membersFrom: 'local', now: '2026-12-01T12:00:00.000Z' });
  const live = stand.monthSlots(merged, 2026, 12);
  assert.equal(live.length, added, 'ცვლები აღარ არის გაორმაგებული');
  assert.equal(new Set(live.map((s) => `${s.date}|${s.from}`)).size, added);
  assert.deepEqual(live[0].memberIds, ['m1'], 'ჩაწერილი ადამიანი რჩება');
  // მეორე მხარე იმავე შედეგს იღებს და ცვლის რედაქტირება აღარ იბლოკება
  const again = stand.merge(b, merged, { membersFrom: 'local', now: '2026-12-01T12:10:00.000Z' });
  assert.ok(stand.same(again, merged));
  stand.slots.update(again, stand.monthSlots(again, 2026, 12)[1].id, { memberIds: ['m2'] }, ctx('2026-12-01T12:20:00.000Z'));
});

test('ძველი ორმაგი ცვლა ადამიანის ჩაწერას აღარ ბლოკავს, დროის დამთხვევას კი — ისევ', () => {
  const doc = stand.normalize({
    members: [{ id: 'm1', name: 'ნინო' }],
    slots: [
      { id: 'x1', date: '2026-12-02', from: '10:00', to: '11:00', updatedAt: 'a' },
      { id: 'x2', date: '2026-12-02', from: '10:00', to: '11:00', updatedAt: 'a' },
      { id: 'x3', date: '2026-12-02', from: '11:00', to: '12:00', updatedAt: 'a' },
    ],
  });
  stand.slots.update(doc, 'x1', { memberIds: ['m1'] });
  assert.deepEqual(stand.byId(doc.slots, 'x1').memberIds, ['m1']);
  assert.throws(() => stand.slots.update(doc, 'x3', { from: '10:00', to: '11:00' }), /უკვე არის/);
});

/* ---------------- ანგარიშები: ჯგუფის შეცვლა ---------------- */

test('სხვა ჯგუფში გადაყვანილი მაუწყებელი კრების ჯამში ერთხელ ითვლება', () => {
  const groups = [{ id: 'g1', name: 'ჯგუფი 1' }, { id: 'g2', name: 'ჯგუფი 2' }];
  const before = [{ id: 'm1', name: 'ნინო', active: true, pioneer: true, groupId: 'g1' }];
  const after = [{ ...before[0], groupId: 'g2' }];
  const all = R.groupsFor(before, groups);
  const d1 = R.emptyGroup('g1', 'ჯგუფი 1');
  const d2 = R.emptyGroup('g2', 'ჯგუფი 2');
  R.mirrorGroup(d1, before, all[0], 'კრება', all);
  R.mirrorGroup(d2, before, all[1], 'კრება', all);
  R.setEntry(d1, '2026-11', 'm1', { shared: true, hours: 50, studies: 2 }, { now: '2026-12-01T10:00:00.000Z' });
  // გადაყვანა: ძველ ფაილში ჩანაწერი რჩება, ახალში ცარიელი სტრიქონი ჩნდება
  R.mirrorGroup(d1, after, all[0], 'კრება', all);
  R.mirrorGroup(d2, after, all[1], 'კრება', all);

  let s = R.summary([d1, d2], '2026-11');
  assert.deepEqual([s.total, s.missing, s.pioneers.count, s.pioneers.hours], [1, 0, 1, 50]);

  // ახალი ჯგუფის ზედამხედველმაც შეიყვანა: ითვლება ახლანდელი ჯგუფის ჩანაწერი, ერთხელ
  R.setEntry(d2, '2026-11', 'm1', { shared: true, hours: 52, studies: 2 }, { now: '2026-12-02T10:00:00.000Z' });
  s = R.summary([d1, d2], '2026-11');
  assert.deepEqual([s.total, s.missing, s.pioneers.count, s.pioneers.hours, s.pioneers.studies], [1, 0, 1, 52, 2]);

  // ზედამხედველის ხედი: მხოლოდ თავისი ჯგუფი, გადაყვანილი კი ახლანდელ ჯგუფში ითვლება
  assert.deepEqual([R.summary([d1, d2], '2026-11', [d2]).total, R.summary([d1, d2], '2026-11', [d2]).pioneers.hours, R.summary([d1, d2], '2026-11', [d1]).total], [1, 52, 0]);

  // ძველი ჯგუფის სიაში სახელით ჩანს, თუ სხვა ჯგუფების სიები გადაეცა
  const names = new Map([...d1.members, ...d2.members].map((m) => [m.id, m.name]));
  assert.equal(R.groupMonth(d1, '2026-11', names)[0].member.name, 'ნინო');
  assert.equal(R.groupMonth(d1, '2026-11')[0].member.gone, true);
});

/* ---------------- ანგარიშები: ჩასმა Excel-იდან ---------------- */

test('ჩასმა: „იმსახურა“-ს სვეტში 0 და 1 „არა“ / „დიახ“ არის, სხვა რიცხვი — საათები', () => {
  const fields = ['name', 'shared', 'studies'];
  assert.equal(R.parseShared('1'), 'yes');
  assert.equal(R.parseShared('0'), 'no');
  assert.equal(R.parseShared('დიახ'), 'yes');
  assert.equal(R.parseShared('12'), undefined);
  // „იმსახურა“ და „საათები“ ერთ უჯრად იყრება (done); სახე 0 / 1-ზე არ იცვლება
  assert.deepEqual(R.pasteRow(fields, ['ნინო', '1', ''], 'p'), { done: 'დიახ' });
  assert.deepEqual(R.pasteRow(fields, ['ნინო', '0', '2'], 'p'), { studies: '2', done: 'არა' });
  // სხვა რიცხვი საათებია: მაუწყებელი ამ თვეში დამხმარე პიონერია, პიონერის სახე არ იცვლება
  assert.deepEqual(R.pasteRow(fields, ['ნინო', '12', ''], 'p'), { done: '12', kind: 'ap' });
  assert.deepEqual(R.pasteRow(fields, ['ნინო', '50', ''], 'rp'), { done: '50' });
  // ცარიელი უჯრა შეყვანილს არ შლის; „დამხმარე“ სვეტი მხოლოდ „დიახ“-ზე მოქმედებს
  assert.deepEqual(R.pasteRow(fields, ['ნინო', '', ''], 'p'), {});
  assert.deepEqual(R.pasteRow(['name', 'aux'], ['ნინო', '+'], 'p'), { kind: 'ap' });
  assert.deepEqual(R.pasteRow(['name', 'aux'], ['ნინო', '-'], 'p'), {});
  const two = ['name', 'shared', 'hours'];
  assert.deepEqual(R.pasteRow(two, ['ნინო', 'დიახ', '30'], 'rp'), { done: '30' });
  assert.deepEqual(R.pasteRow(two, ['ნინო', 'დიახ', '0'], 'p'), { done: 'დიახ' });
  assert.deepEqual(R.pasteRow(two, ['ნინო', '', '0'], 'p'), {}, 'საათების 0 ჯერ არაფერს ნიშნავს');
  assert.deepEqual(R.pasteRow(two, ['ნინო', 'არა', ''], 'p'), { done: 'არა' });
});

test('ცხრილის შენახვა: მხოლოდ შეცვლილი უჯრა იწერება, დამთხვევა კი ბრუნდება', () => {
  const doc = R.emptyGroup('g1', 'ჯგუფი 1');
  doc.members = [{ id: 'm1', name: 'ნინო', pioneer: true }];
  const M = '2026-11';
  const row = (x) => ({ shared: true, hours: 50, kind: 'rp', studies: '2', note: '', ...x });
  const now = () => (({ shared, hours, studies, note }) => [shared, hours, studies, note])(R.entryOf(doc, M, 'm1'));
  R.setEntry(doc, M, 'm1', { hours: 60, studies: 2 }); // სხვამ 50 → 60
  assert.deepEqual(R.saveRow(doc, M, 'm1', row(), row({ note: 'ა' })), { saved: true });
  assert.deepEqual(now(), [true, 60, 2, 'ა']);
  assert.deepEqual(R.saveRow(doc, M, 'm1', row(), row({ hours: 55 })), { clash: ['done'] });
  assert.equal(now()[1], 60);
  assert.deepEqual(R.saveRow(doc, M, 'm1', row(), row({ hours: 60 })), { saved: true }, 'ორივემ ერთი და იგივე ჩაწერა');
  // სხვამ გაასუფთავა, მე კი შევცვალე
  R.clearEntry(doc, M, 'm1');
  assert.deepEqual(R.saveRow(doc, M, 'm1', row({ hours: 60 }), row({ hours: 61 })), { clash: ['done'] });
  // ცარიელიდან ჩაწერა და ისევ გასუფთავება
  const none = { shared: null, hours: null, kind: 'rp', studies: '', note: '' };
  R.saveRow(doc, M, 'm1', none, row());
  assert.deepEqual(now(), [true, 50, 2, '']);
  R.saveRow(doc, M, 'm1', row(), none);
  assert.deepEqual(now(), [null, null, null, '']);
});

test('ერთი უჯრა „იმსახურა / საათები“: მაუწყებელს დიახ/არა, პიონერს საათები', () => {
  const d = (t, k) => R.parseDone(t, k);
  assert.deepEqual(d('დიახ', 'p'), { shared: true, hours: null, kind: 'p' });
  assert.deepEqual(d('ა', 'p'), { shared: false, hours: null, kind: 'p' });
  assert.deepEqual(d('', 'rp'), { shared: null, hours: null, kind: 'rp' });
  assert.deepEqual(d('30', 'p'), { shared: true, hours: 30, kind: 'ap' });
  assert.deepEqual(d('1', 'p'), { shared: true, hours: null, kind: 'p' });
  assert.deepEqual(d('1', 'rp'), { shared: true, hours: 1, kind: 'rp' });
  assert.deepEqual(d('0', 'rp'), { shared: false, hours: null, kind: 'rp' });
  assert.equal(d('აბრაკადაბრა', 'p'), undefined);
  // რაც ჩანს, იმავედ იკითხება
  for (const [t, k] of [['დიახ', 'p'], ['არა', 'ap'], ['52', 'rp'], ['', 'p'], ['დიახ', 'rp']]) assert.equal(R.doneText(d(t, k)), t);
  const doc = R.emptyGroup('g1', 'ჯგუფი 1');
  doc.members = [{ id: 'm1', name: 'ნინო' }];
  assert.equal(R.setEntry(doc, '2026-11', 'm1', { done: '30' }).kind, 'ap');
  const e = R.setEntry(doc, '2026-11', 'm1', { kind: 'p' });
  assert.deepEqual([e.kind, e.shared, e.hours], ['p', true, null]);
  assert.throws(() => R.setEntry(doc, '2026-11', 'm1', { done: 'xyz' }), /საათები/);
});

/* ---------------- რამდენიმე პასუხისმგებლობა ერთ ადამიანზე ---------------- */

test('მზა როლების კომბინაცია ჩვეულებრივ როლად ინახება: id დეტერმინისტულია, უფლებები ერთიანდება', () => {
  const D = domain;
  const id = D.comboId(['p-territory', 'p-cleaning']);
  assert.equal(id, 'c-cle-ter');
  assert.equal(D.comboId(['p-cleaning', 'p-territory', 'p-cleaning']), id, 'რიგი და გამეორება id-ს არ ცვლის');
  assert.deepEqual(D.comboParts(id), ['p-cleaning', 'p-territory'], 'მონიშვნები id-იდან აღდგება');
  assert.equal(D.comboId(['p-stand']), 'p-stand', 'ერთი — თვითონ მზა როლი');
  assert.equal(D.comboId([]), null);
  assert.equal(D.comboId(['p-stand', 'უცნობი']), 'p-stand');
  for (const bad of ['editor', 'c-zzz-ter', 'c-ter-cle', 'c-ter', 'r1', '']) assert.equal(D.comboRole(bad), null, bad);
  // კოდები ერთმანეთს არ ემთხვევა და ყველაზე გრძელი id და სახელი შენახვის ზღვრებში ეტევა
  const codes = D.PRESET_ROLES.map((p) => p.id.slice(2, 5));
  assert.equal(new Set(codes).size, codes.length);
  const all = D.comboId(D.pickablePresets().map((p) => p.id));
  assert.equal(D.comboParts(all).length, D.pickablePresets().length);
  assert.ok(all.length <= 40 && D.comboRole(all).name.length <= 60);

  // შენახვა და მინიჭება ჩვეულებრივი გზით: roleOf-ში ერთი id წერია
  const d = D.empty();
  const role = D.comboRole(id);
  D.settings.update(d, { roles: [role] }, at(T(1)));
  D.settings.update(d, { roleOf: { 'a@x.ge': id } }, at(T(1)));
  assert.equal(d.settings.roleOf['a@x.ge'], id);
  const caps = D.capsOf(d.settings, 'a@x.ge');
  for (const c of ['assign', 'territories', 'cleaning']) assert.ok(caps.includes(c), c);
  assert.ok(!caps.includes('members') && !caps.includes('reports'));
  assert.deepEqual(D.viewCapsOf(d.settings, 'a@x.ge'), role.caps);
});

test('კომბინაცია, რომელიც აღარავის აქვს, სიიდან ქრება; ხელით შექმნილი და მზა როლები რჩება', () => {
  const roles = [{ id: 'c-cle-ter' }, { id: 'c-cle-sta' }, { id: 'p-stand' }, { id: 'r-own' }, { id: 'c-my-own-role' }];
  assert.deepEqual(domain.pruneCombos(roles, { 'a@x.ge': 'c-cle-ter' }).map((r) => r.id), ['c-cle-ter', 'p-stand', 'r-own', 'c-my-own-role']);
  assert.deepEqual(domain.pruneCombos(roles, {}).map((r) => r.id), ['p-stand', 'r-own', 'c-my-own-role']);
});

test('შუა კვირისა და კვირის განრიგი ცალ-ცალკე მზა როლია; ძველი გაერთიანებული რჩება, მაგრამ ახალ არჩევანში არ ჩანს', () => {
  const D = domain;
  const preset = (id) => D.PRESET_ROLES.find((p) => p.id === id);
  assert.deepEqual(preset('p-midweek').caps, ['midweek']);
  assert.deepEqual(preset('p-weekend').caps, ['meetings']);
  assert.deepEqual(preset('p-meetings').caps, ['meetings', 'midweek'], 'ძველი id და უფლებები უცვლელია');
  const pick = D.pickablePresets().map((p) => p.id);
  assert.ok(pick.includes('p-midweek') && pick.includes('p-weekend') && !pick.includes('p-meetings'));
  // ვისაც ძველი როლი (ან მისი კომბინაცია) აქვს: ფანჯარაში ორი ახალი ნაწილია მონიშნული
  assert.deepEqual(D.comboChecked('p-meetings'), ['p-midweek', 'p-weekend']);
  assert.deepEqual(D.comboChecked('c-mee-sta').sort(), ['p-midweek', 'p-stand', 'p-weekend']);
  assert.deepEqual(D.comboChecked('editor'), []);
  // ორივე ერთად — კომბინაცია იმავე უფლებებით, რაც ძველ როლს ჰქონდა
  const both = D.comboRole(D.comboId(['p-weekend', 'p-midweek']));
  assert.deepEqual([...both.caps].sort(), ['meetings', 'midweek']);
  // მხოლოდ შუა კვირის პასუხისმგებელი კვირის განრიგს ვერ ცვლის
  const d = D.empty();
  D.settings.update(d, { roles: [{ id: 'p-midweek', name: 'შუა კვირა', caps: ['midweek'] }] }, at(T(1)));
  D.settings.update(d, { roleOf: { 'a@x.ge': 'p-midweek' } }, at(T(1)));
  assert.deepEqual(D.capsOf(d.settings, 'a@x.ge'), ['midweek']);
});

test('უბნების შემქმნელი ცალკე როლია: ხაზავს, მაგრამ ვერ გასცემს; ძველი „უბნების მომსახურე“ უცვლელია', () => {
  const D = domain;
  const preset = (id) => D.PRESET_ROLES.find((p) => p.id === id);
  const old = ['assign', 'history', 'territories', 'cards', 'map'];
  assert.deepEqual(preset('p-create').caps, ['territories', 'cards', 'map']);
  assert.deepEqual(preset('p-service').caps, ['assign', 'history'], 'ხაზვა მომსახურეს აღარ აქვს');
  assert.deepEqual(preset('p-territory').caps, old, 'ძველი id და უფლებები უცვლელია');
  const pick = D.pickablePresets().map((p) => p.id);
  assert.ok(pick.includes('p-create') && pick.includes('p-service') && !pick.includes('p-territory'));
  assert.deepEqual(D.comboChecked('p-territory'), ['p-service', 'p-create']);
  assert.deepEqual(D.comboChecked('c-cle-ter').sort(), ['p-cleaning', 'p-create', 'p-service']);
  // ორივე ერთ ადამიანზე — ზუსტად ძველი უფლებები
  const both = D.comboRole(D.comboId(['p-service', 'p-create']));
  assert.deepEqual(both.caps, old);
  assert.equal(both.name, 'უბნების შექმნა + უბნების გაცემა');
  // „ჩემი საქმე“: ძველი „უბნები“ ისევ ყველაფერს აჩვენებს და ფანჯარაში ორივე ნაწილია მონიშნული
  assert.deepEqual(D.focusCaps(['territory']), old);
  const items = D.focusItems(['territory']);
  assert.ok(!items.some((x) => x.id === 'territory'));
  assert.deepEqual(items.filter((x) => x.on).map((x) => x.id), ['service', 'create']);
  assert.deepEqual(D.focusCaps(['create']), ['territories', 'cards', 'map']);
});

/* ---------------- რუკა და შენიშვნები ---------------- */

test('ცარიელი ან 3 წერტილზე ნაკლები საზღვარი აღარ ინახება ([[]] რუკას ამტვრევდა)', () => {
  const data = domain.empty();
  const t = domain.territories.create(data, { number: '1' }, at(T(1)));
  const tri = [[41.8, 42.5], [41.81, 42.5], [41.81, 42.51], [41.8, 42.5]];
  domain.territories.setGeometry(data, t.id, { type: 'Polygon', coordinates: [tri] }, at(T(2)));
  for (const bad of [
    { type: 'Polygon', coordinates: [[]] },
    { type: 'Polygon', coordinates: [[[41.8, 42.5], [41.81, 42.5]]] },
    { type: 'MultiPolygon', coordinates: [[tri], [[]]] },
    { type: 'Polygon', coordinates: [[[41.8, 'x'], [41.81, 42.5], [41.81, 42.51]]] },
  ]) {
    assert.throws(() => domain.territories.setGeometry(data, t.id, bad, at(T(3))), /3 წერტილი/);
  }
  assert.deepEqual(data.territories[0].geometry.coordinates, [tri], 'წინა საზღვარი უცვლელია');
  domain.territories.setGeometry(data, t.id, null, at(T(4)));
  assert.equal(data.territories[0].geometry, null, 'საზღვრის წაშლა ისევ შეიძლება');
});

test('შენიშვნა უბნიდან იხსნება (territoryId: null), გამოტოვებული ველი კი უბანს ტოვებს', () => {
  const data = domain.empty();
  const t = domain.territories.create(data, { number: '1' }, at(T(1)));
  const n = domain.notes.create(data, { text: 'ძაღლი', lat: 42.5, lng: 41.8, territoryId: t.id }, at(T(1)));
  domain.notes.update(data, n.id, { resolved: true }, at(T(2)));
  assert.equal(data.notes[0].territoryId, t.id);
  domain.notes.update(data, n.id, { territoryId: null }, at(T(3)));
  assert.equal(data.notes[0].territoryId, null);
});

/* ---------------- KML და QR ბმულები ---------------- */

test('KML: „lon, lat, alt“ ჰარით მძიმის შემდეგ — წერტილები ეკვატორზე აღარ ხვდება', () => {
  const K = require('../src/kml-parse');
  const kml = `<kml><Document>
    <Placemark id="empty" />
    <Placemark><name>1</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
      41.8709, 42.5088, 0  41.8720, 42.5088, 0  41.8720, 42.5095, 0  41.8709, 42.5088, 0
    </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
  </Document></kml>`;
  const fc = K.parseKml(kml);
  const polys = fc.features.filter((f) => f.geometry && f.geometry.type === 'Polygon');
  assert.equal(polys.length, 1, 'თვითდახურული Placemark შემდეგ უბანს არ ყლაპავს');
  assert.equal(polys[0].properties.name, '1');
  assert.deepEqual(polys[0].geometry.coordinates[0][0], [41.8709, 42.5088]);
  assert.ok(polys[0].geometry.coordinates[0].every(([, lat]) => lat > 42), 'განედი 0 არ არის');
});

test('QR: Yandex-ის ll=/pt= გრძედით იწყება, Google-ის — განედით', () => {
  assert.deepEqual(domain.mapLinkPoint('https://yandex.ru/maps/?ll=41.8709%2C42.5088&z=17'), { lat: 42.5088, lng: 41.8709 });
  assert.deepEqual(domain.mapLinkPoint('https://yandex.com/maps/?pt=41.87,42.51&z=16&l=map'), { lat: 42.51, lng: 41.87 });
  assert.deepEqual(domain.mapLinkPoint('https://maps.google.com/?ll=42.508,41.861'), { lat: 42.508, lng: 41.861 });
});

test('KML: წერტილების გამყოფი მძიმე და ტეგში ზედმეტი ჰარი უბანს არ კარგავს', () => {
  const K = require('../src/kml-parse');
  const want = [[41.87, 42.5], [41.88, 42.5], [41.88, 42.51], [41.87, 42.5]];
  const parse = (coords, tag = 'Placemark') =>
    K.parseKml(`<kml><Document><${tag}><name>1</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`).features.map((f) => f.geometry.coordinates[0]);
  const plain = '41.87,42.50,0 41.88,42.50,0 41.88,42.51,0 41.87,42.50,0';
  for (const coords of [
    plain,
    '41.87,42.50, 41.88,42.50, 41.88,42.51, 41.87,42.50',
    '41.87,42.50,0, 41.88,42.50,0, 41.88,42.51,0, 41.87,42.50,0',
    '41.87,42.50,\n41.88,42.50,\n41.88,42.51,\n41.87,42.50,',
    '41.87, 42.50, 0 41.88, 42.50, 0 41.88, 42.51, 0 41.87, 42.50, 0',
    '41.87 , 42.50 41.88 , 42.50 41.88 , 42.51 41.87 , 42.50',
  ])
    assert.deepEqual(parse(coords), [want], coords);
  for (const tag of ['Placemark ', 'Placemark\n', 'Placemark id="a"', 'Placemark id="a" ']) assert.deepEqual(parse(plain, tag), [want], JSON.stringify(tag));
});

test('QR: Yandex-ის ბმულში მონიშნულ წერტილს უპირატესობა აქვს რუკის ცენტრთან', () => {
  const want = { lat: 42.51, lng: 41.87 };
  assert.deepEqual(domain.mapLinkPoint('https://yandex.ru/maps/?ll=41.80,42.40&pt=41.87,42.51&z=16'), want);
  assert.deepEqual(domain.mapLinkPoint('https://yandex.ru/maps/?pt=41.87,42.51&ll=41.80,42.40'), want);
  assert.deepEqual(domain.mapLinkPoint('https://yandex.ru/maps/?ll=41.80%2C42.40&whatshere%5Bpoint%5D=41.87%2C42.51&z=16'), want);
});

/* ---------------- ანგარიშები: გაგზავნა მდივანთან ---------------- */

test('გაგზავნა: მდივანს გაგზავნილი უჩანს, გასწორება — მხოლოდ თავიდან გაგზავნის შემდეგ', () => {
  const M = R.SEND_FROM;
  const T = (h) => ({ now: `2027-01-02T${h}:00:00.000Z` });
  const doc = R.emptyGroup('g1', 'ჯგუფი 1');
  doc.members = [{ id: 'm1', name: 'ნინო', active: true, pioneer: true }, { id: 'm2', name: 'გელა', active: true, pioneer: false }];
  const seen = () => R.summary([R.sentDoc(doc, M)].filter(Boolean), M);
  R.setEntry(doc, M, 'm1', { hours: 48 }, T('01'));
  assert.equal(R.sendState(doc, M), 'draft');
  assert.equal(R.sentDoc(doc, M), null);
  assert.equal(seen().total, 0, 'გაუგზავნელი ჯამში არ შედის');

  R.send(doc, M, { by: 'ov', ...T('02') });
  assert.equal(R.sendState(doc, M), 'sent');
  assert.throws(() => R.checkOpen(doc, M), /გაგზავნილია/);
  assert.deepEqual([seen().pioneers.hours, seen().missing], [48, 1]);

  R.startEdit(doc, M, T('03'));
  assert.equal(R.sendState(doc, M), 'edit');
  R.setEntry(doc, M, 'm1', { hours: 50 }, T('04'));
  R.setEntry(doc, M, 'm2', { shared: true }, T('04'));
  assert.equal(seen().pioneers.hours, 48, 'მდივანს ჯერ წინა უჩანს');
  R.send(doc, M, { by: 'ov', ...T('05') });
  assert.equal(seen().pioneers.hours, 50);
  assert.deepEqual(R.sentChanges(doc, M).map((c) => [c.name, c.part, R.doneText(c.a), R.doneText(c.b)]), [['ნინო', 'done', '48', '50'], ['გელა', 'done', '', 'დიახ']]);

  // კიდევ ერთი შესწორება, სანამ მდივანმა წინა ნახა: შედარება ისევ 48-თანაა
  R.startEdit(doc, M, T('06'));
  R.setEntry(doc, M, 'm1', { hours: 51 }, T('06'));
  R.send(doc, M, { by: 'ov', ...T('07') });
  assert.equal(R.sentChanges(doc, M)[0].a.hours, 48);
  R.markSeen(doc, M);
  assert.deepEqual(R.sentChanges(doc, M), []);

  // გაუქმება აბრუნებს გაგზავნილს
  R.startEdit(doc, M, T('08'));
  R.setEntry(doc, M, 'm1', { hours: 10 }, T('08'));
  R.clearEntry(doc, M, 'm2', T('08'));
  R.cancelEdit(doc, M, T('09'));
  assert.equal(R.sendState(doc, M), 'sent');
  assert.equal(R.entryOf(doc, M, 'm1').hours, 51);

  // ძველმა ვერსიამ გაგზავნილში ჩაწერა — ჩუმად არ იკარგება
  R.setEntry(doc, M, 'm1', { hours: 60 }, T('10'));
  assert.equal(R.sendState(doc, M), 'edit');
  assert.equal(seen().pioneers.hours, 51);
  assert.equal(R.sendState(doc, '2026-11'), 'old');
  assert.equal(R.sentDoc(doc, '2026-11'), doc);
});

test('გაგზავნა: შერწყმა — ბოლო გაგზავნა რჩება, „ვნახე“ და „გასწორება“ ერთიანდება, ძველი ვერსია ვერ შლის', () => {
  const M = R.SEND_FROM;
  const T = (h) => ({ now: `2027-01-02T${h}:00:00.000Z` });
  const clone = (x) => R.normalizeGroup(JSON.parse(JSON.stringify(x)));
  const doc = R.emptyGroup('g1', 'ჯგუფი 1');
  doc.members = [{ id: 'm1', name: 'ნინო', active: true, pioneer: true }];
  R.setEntry(doc, M, 'm1', { hours: 48 }, T('01'));
  R.send(doc, M, { by: 'ov', ...T('02') });
  R.setEntry(doc, M, 'm1', { hours: 50 }, T('03'));
  R.send(doc, M, { by: 'ov', ...T('04') });
  assert.ok(R.sameGroup(doc, clone(doc)), 'ნორმალიზება არაფერს კარგავს');
  const sec = clone(doc);
  const ov = clone(doc);
  R.markSeen(sec, M);
  R.startEdit(ov, M, T('05'));
  for (const m of [R.mergeGroup(sec, ov), R.mergeGroup(ov, sec)]) {
    assert.equal(R.sentOf(m, M).base, null);
    assert.equal(R.sentOf(m, M).editing, true);
  }
  // ზედამხედველმა ამასობაში თავიდან გაგზავნა: მდივნის ძველი „ვნახე“ ახალს არ მალავს
  R.setEntry(ov, M, 'm1', { hours: 55 }, T('06'));
  R.send(ov, M, { by: 'ov', ...T('07') });
  assert.equal(R.sentOf(R.mergeGroup(sec, ov), M).entries[0].hours, 55);
  assert.equal(R.sentChanges(R.mergeGroup(sec, ov), M).length, 1);
  // ძველი ვერსია sent-ს ფაილში არ ინახავს
  const old = clone(doc);
  delete old.sent;
  assert.equal(R.mergeGroup(ov, old).sent.length, 1);
});

test('გაგზავნა: მდივნის შესწორება ზედამხედველს ეცნობება და ორივე ერთად არ ასწორებს', () => {
  const M = R.SEND_FROM;
  const T = (h) => ({ now: `2027-01-02T${h}:00:00.000Z` });
  const clone = (x) => R.normalizeGroup(JSON.parse(JSON.stringify(x)));
  const doc = R.emptyGroup('g1', 'ჯგუფი 1');
  doc.members = [{ id: 'm1', name: 'ნინო', active: true, pioneer: true }];
  R.setEntry(doc, M, 'm1', { hours: 48 }, T('01'));
  R.send(doc, M, { by: 'ov', ...T('02') });
  R.startEdit(doc, M, { by: 'sec', ...T('03') });
  assert.equal(R.editedByOther(clone(doc), M, 'ov'), 'sec');
  assert.throws(() => R.checkOpen(doc, M, 'ov'), /მდივანი/);
  assert.ok(R.checkOpen(doc, M, 'sec'));
  R.setEntry(doc, M, 'm1', { hours: 50 }, T('04'));
  R.send(doc, M, { by: 'sec', ...T('05') });
  assert.equal(R.editedByOther(doc, M, 'ov'), '');
  assert.deepEqual(R.sentChanges(doc, M), [], 'მდივანს თავისი არ ეცნობება');
  assert.deepEqual(R.sentChanges(clone(doc), M, 'ov').map((c) => [c.a.hours, c.b.hours]), [[48, 50]]);
  const ov = clone(doc);
  R.markSeen(ov, M, 'ov');
  assert.deepEqual(R.sentChanges(R.mergeGroup(doc, ov), M, 'ov'), []);
  // ზედამხედველმა მერე თვითონ გაასწორა — სიახლე ახლა მდივანს უჩანს
  R.startEdit(doc, M, { by: 'ov', ...T('06') });
  R.setEntry(doc, M, 'm1', { hours: 52 }, T('07'));
  R.send(doc, M, { by: 'ov', ...T('08') });
  assert.deepEqual([R.sentChanges(doc, M, 'ov').length, R.sentChanges(doc, M)[0].a.hours], [0, 50]);
});

test('გაგზავნა: ორმა ერთდროულად სხვადასხვა მაუწყებელი გაასწორა და გაგზავნა — არცერთის შესწორება არ იკარგება', () => {
  const M = R.SEND_FROM;
  const T = (h) => ({ now: `2027-01-02T${h}:00:00.000Z` });
  const clone = (x) => R.normalizeGroup(JSON.parse(JSON.stringify(x)));
  const hours = (d) => Object.fromEntries(R.sentOf(d, M).entries.map((e) => [e.memberId, e.hours]));
  const doc = R.emptyGroup('g1', 'ჯგუფი 1');
  doc.members = ['m1', 'm2', 'm3'].map((id) => ({ id, name: id, active: true, pioneer: true }));
  for (const id of ['m1', 'm2', 'm3']) R.setEntry(doc, M, id, { hours: 40 }, T('01'));
  R.send(doc, M, { by: 'ov', ...T('02') });
  const ov = clone(doc);
  const sec = clone(doc);
  R.startEdit(ov, M, { by: 'ov', ...T('03') });
  R.setEntry(ov, M, 'm1', { hours: 51 }, T('04'));
  R.send(ov, M, { by: 'ov', ...T('05') });
  R.startEdit(sec, M, { by: 'sec', ...T('03') });
  R.setEntry(sec, M, 'm2', { hours: 52 }, T('06'));
  R.send(sec, M, { by: 'sec', ...T('07') });
  for (const m of [R.mergeGroup(ov, sec), R.mergeGroup(sec, ov)]) {
    assert.deepEqual(hours(m), { m1: 51, m2: 52, m3: 40 });
    assert.equal(R.sentOf(m, M).at, T('07').now, 'ბოლო გაგზავნა რჩება');
    assert.deepEqual(R.sentChanges(m, M).map((c) => c.b.memberId), ['m1'], 'მდივანს ზედამხედველის შესწორება ეცნობება');
    assert.deepEqual(R.sentChanges(m, M, 'ov').map((c) => c.b.memberId), ['m2'], 'ზედამხედველს — მდივნის');
    // ხელახლა შერწყმა აღარაფერს ცვლის
    assert.deepEqual(hours(R.mergeGroup(m, clone(ov))), hours(m));
    assert.ok(R.sameGroup(R.mergeGroup(m, clone(sec)), m) && R.sameGroup(R.mergeGroup(clone(sec), m), m));
  }
  // ჩვეულებრივი შემთხვევა: მეორემ პირველის შესწორება უკვე ნახა და შეცვალა — ძველი აღარ ბრუნდება
  const later = clone(ov);
  R.startEdit(later, M, { by: 'ov', ...T('08') });
  R.setEntry(later, M, 'm1', { hours: 60 }, T('09'));
  R.send(later, M, { by: 'ov', ...T('10') });
  for (const m of [R.mergeGroup(ov, later), R.mergeGroup(later, ov)]) assert.equal(hours(m).m1, 60);
});
