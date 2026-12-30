'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../src/board');
const S = require('../src/stand');
const R = require('../src/reports');

const G = (name, people = []) => ({ id: name, name, times: [], overseer: '', people });

test('board.clean: ცარიელი — null; ზედმეტი ველები (ტელეფონი) არ გადმოდის', () => {
  assert.equal(B.clean(null), null);
  assert.equal(B.clean({ groups: [G('ა')] }), null, 'ვერსიის გარეშე');
  const c = B.clean({ rev: 3, groups: [{ ...G('ა', ['გელა', { phone: '555' }]), phone: '555' }] });
  assert.deepEqual(c.groups, [G('ა', ['გელა'])]);
  assert.doesNotMatch(JSON.stringify(c), /555/);
});

test('board.later: თითო ნაწილი უფრო ახალი ვერსიიდან; იგივე შიგთავსი ვერსიას არ ცვლის', () => {
  const a = B.clean({ rev: 5, groups: [G('ახალი')], standRev: 1, stand: [{ id: 's1' }] });
  const b = B.clean({ rev: 4, groups: [G('ძველი')], standRev: 2, stand: [{ id: 's2' }] });
  for (const m of [B.later(a, b), B.later(b, a)]) {
    assert.deepEqual([m.rev, m.groups[0].name, m.standRev, m.stand[0].id], [5, 'ახალი', 2, 's2']);
  }
  assert.deepEqual(B.later(a, B.clean({ ...a, rev: 9 })), a);
  assert.deepEqual(B.later(null, a), a);
  assert.equal(B.later(null, null), null);
});

test('board stand.json-სა და reports.json-ში რჩება; ძველი ფაილი უმისოდაც იკითხება', () => {
  const board = { rev: 2, groups: [G('ა')] };
  assert.equal(S.normalize({ board }).board.groups[0].name, 'ა');
  assert.equal(R.normalizeIndex({ board }).board.rev, 2);
  assert.equal('board' in S.normalize({}), false);
  assert.equal('board' in R.normalizeIndex({}), false);
});

test('board.from: დამტკიცებული და ჯგუფები, დამმტკიცებლის ელფოსტის ნაცვლად სახელი', () => {
  const data = {
    rev: 7,
    members: [{ id: 'm1', name: 'ნინო', gender: 'f', active: true, groupId: 'g', phone: '555' }, { id: 'm2', name: 'გელა', gender: 'm', active: true, groupId: 'g', phone: '555' }],
    settings: { names: { 'a@x.ge': 'შოთა' }, groups: [{ id: 'g', name: 'ა', meetings: [{ weekday: 6, time: '10:00' }], overseerId: 'm2' }] },
  };
  const b = B.from(data, S.groupBoard);
  assert.deepEqual(b.groups, [{ id: 'g', name: 'გელა', times: [{ weekday: 6, time: '10:00' }], overseer: 'გელა', people: ['გელა', 'ნინო'] }]);
  assert.doesNotMatch(JSON.stringify(b), /555|@/);
});

test('board.push: კოდი უფრო ახალი ვერსიიდან; არასწორი იშლება', () => {
  const [x, y] = ['a'.repeat(43), 'b'.repeat(43)];
  const a = B.clean({ rev: 5, push: x });
  assert.equal(a.push, x);
  assert.equal(B.clean({ rev: 5, push: 'მოკლე' }).push, undefined);
  assert.equal(B.later(a, B.clean({ rev: 6, push: y })).push, y);
  assert.equal(B.later(a, B.clean({ rev: 4 })).push, x);
});
