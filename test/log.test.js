'use strict';

/* ქმედებების ჟურნალი (domain.log): ვინ, როდის, რა — და მისი ქცევა სინქრონიზაციისას. */
const test = require('node:test');
const assert = require('node:assert/strict');
const domain = require('../src/domain');

function clock(start = '2026-12-01T10:00:00.000Z', user = 'a@x') {
  let t = Date.parse(start);
  let n = 0;
  return {
    ctx: domain.makeCtx({ user, now: () => new Date(t).toISOString(), today: () => new Date(t).toISOString().slice(0, 10), uuid: () => `id${++n}-${user}` }),
    advance(min) {
      t += min * 60000;
    },
  };
}

test('შექმნა, რედაქტირება, წაშლა — თითო ჩანაწერი, ვინ და რა შეიცვალა', () => {
  const c = clock();
  const data = domain.empty();
  const m = domain.members.create(data, { name: 'გიორგი' }, c.ctx);
  c.advance(1);
  domain.members.update(data, m.id, { name: 'გიორგი ბ.', phone: '555' }, c.ctx);
  c.advance(30);
  domain.members.remove(data, m.id, c.ctx);
  assert.deepEqual(
    data.log.map((e) => e.action),
    ['create', 'update', 'delete']
  );
  for (const e of data.log) {
    assert.equal(e.by, 'a@x');
    assert.equal(e.collection, 'members');
    assert.equal(e.ref, m.id);
  }
  const upd = data.log[1];
  assert.deepEqual(upd.changes, [
    { field: 'name', from: 'გიორგი', to: 'გიორგი ბ.' },
    { field: 'phone', from: '', to: '555' },
  ]);
  assert.match(data.log[2].label, /გიორგი ბ\./);
});

test('ერთი ჩანაწერის თანმიმდევრული რედაქტირება 10 წუთში ერთიანდება; მერე — ახალი ჩანაწერი', () => {
  const c = clock();
  const data = domain.empty();
  const t = domain.territories.create(data, { number: '5', name: 'ა' }, c.ctx);
  c.advance(1);
  domain.territories.update(data, t.id, { name: 'ბ' }, c.ctx);
  c.advance(2);
  domain.territories.update(data, t.id, { name: 'გ' }, c.ctx);
  assert.equal(data.log.length, 2);
  assert.deepEqual(data.log[1].changes, [{ field: 'name', from: 'ა', to: 'გ' }]);
  // დაბრუნება საწყისზე — ცვლილება აღარ არის, ჩანაწერიც ქრება
  c.advance(1);
  domain.territories.update(data, t.id, { name: 'ა' }, c.ctx);
  assert.equal(data.log.length, 1);
  c.advance(15);
  domain.territories.update(data, t.id, { name: 'დ' }, c.ctx);
  assert.equal(data.log.length, 2);
  // სხვა ადამიანის რედაქტირება ცალკეა
  const other = clock('2026-12-01T10:20:00.000Z', 'b@x');
  domain.territories.update(data, t.id, { name: 'ე' }, other.ctx);
  assert.equal(data.log.length, 3);
  assert.equal(data.log[2].by, 'b@x');
});

test('გაცემა და დაბრუნება — ცალკე ქმედებები; დაბრუნების ჩაწერის დრო ინახება', () => {
  const c = clock();
  const data = domain.empty();
  const t = domain.territories.create(data, { number: '7' }, c.ctx);
  const m = domain.members.create(data, { name: 'ნინო' }, c.ctx);
  const a = domain.assignments.create(data, { territoryId: t.id, memberId: m.id, assignedAt: '2026-11-01' }, c.ctx);
  c.advance(60);
  domain.assignments.returnTerritory(data, a.id, { returnedAt: '2026-11-28' }, c.ctx);
  const [assign, ret] = data.log.filter((e) => e.collection === 'assignments');
  assert.equal(assign.action, 'assign');
  assert.match(assign.label, /№7 → ნინო/);
  assert.deepEqual(assign.changes[0], { field: 'assignedAt', from: '', to: '2026-11-01' });
  assert.equal(ret.action, 'return');
  assert.deepEqual(ret.changes, [{ field: 'returnedAt', from: '', to: '2026-11-28' }]);
  assert.equal(a.returnRecordedAt, '2026-12-01T11:00:00.000Z');
});

test('ბარათი და საზღვარი: რთული ველები „შეიცვალა“-დ, ნახაზები — რაოდენობით', () => {
  const c = clock();
  const data = domain.empty();
  const t = domain.territories.create(data, { number: '1' }, c.ctx);
  domain.territories.setGeometry(data, t.id, { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, c.ctx);
  const geo = data.log[data.log.length - 1];
  assert.deepEqual(geo.changes, [{ field: 'geometry', from: '', to: null }]);
  domain.cards.put(data, t.id, { overlays: [] }, c.ctx);
  c.advance(20);
  const pt = { type: 'Feature', properties: { kind: 'house' }, geometry: { type: 'Point', coordinates: [0.5, 0.5] } };
  domain.cards.put(data, t.id, { overlays: [pt, pt] }, c.ctx);
  const card = data.log[data.log.length - 1];
  assert.equal(card.collection, 'cards');
  assert.deepEqual(card.changes, [{ field: 'overlays', from: '0', to: '2' }]);
});

test('სინქრონიზაცია: ორივე მხრის ჟურნალი ერთიანდება, დროის მიხედვით', () => {
  const base = domain.empty();
  const local = domain.normalize(JSON.parse(JSON.stringify(base)));
  const remote = domain.normalize(JSON.parse(JSON.stringify(base)));
  const a = clock('2026-12-01T10:00:00.000Z', 'a@x');
  const b = clock('2026-12-01T10:05:00.000Z', 'b@x');
  domain.members.create(local, { name: 'ა' }, a.ctx);
  domain.members.create(remote, { name: 'ბ' }, b.ctx);
  const { data } = domain.merge(base, local, remote);
  assert.deepEqual(
    data.log.map((e) => e.by),
    ['a@x', 'b@x']
  );
  // იგივე შერწყმა მეორედ — დუბლიკატები არ ჩნდება
  const again = domain.merge(data, data, data).data;
  assert.equal(again.log.length, 2);
});

test('იმპორტი არსებულ ჟურნალს არ შლის და თვითონაც ჩაიწერება', () => {
  const c = clock();
  const data = domain.empty();
  domain.members.create(data, { name: 'ა' }, c.ctx);
  const backup = { ...domain.empty(), members: [], territories: [], assignments: [] };
  const next = domain.importData(backup, c.ctx, data);
  assert.deepEqual(
    next.log.map((e) => e.action),
    ['create', 'import']
  );
});

test('„ქაღალდზე გადატანილია“ — ცალკე ქმედება; სხვა პარამეტრები — პარამეტრების ცვლილება', () => {
  const c = clock();
  const data = domain.empty();
  domain.settings.update(data, { paperMarkAt: '2026-12-01T10:00:00.000Z' }, c.ctx);
  assert.equal(data.settings.paperMarkAt, '2026-12-01T10:00:00.000Z');
  domain.settings.update(data, { defaultMonths: 3 }, c.ctx);
  assert.deepEqual(
    data.log.map((e) => e.action),
    ['paper', 'update']
  );
  assert.deepEqual(data.log[1].changes, [{ field: 'defaultMonths', from: '4', to: '3' }]);
  assert.throws(() => domain.settings.update(data, { paperMarkAt: 'xx' }, c.ctx), /არასწორი/);
});

test('ჟურნალი 5000 ჩანაწერზე იჭრება (უძველესი იშლება)', () => {
  const c = clock();
  const data = domain.empty();
  for (let i = 0; i < 5005; i++) domain.notes.create(data, { text: `n${i}`, lat: 1, lng: 1 }, c.ctx);
  assert.equal(data.log.length, 5000);
  assert.match(data.log[0].label, /n5/);
});
