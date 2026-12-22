'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../src/offers');
const S = require('../src/stand');
const R = require('../src/reports');

const T = (d) => `2026-12-${d}T10:00:00.000Z`;
const rep = (to, more) => ({ to, kind: 'reports', ids: ['idx', 'f1'], only: true, label: 'ჯგუფი 1', name: 'კრება', ...more });

test('offers: ერთ ადამიანს თითო სახეზე ერთი შეთავაზება, უცხო და ცარიელი იშლება', () => {
  let o = O.put(null, rep('u1'), T(10));
  o = O.put(o, { to: 'u1', kind: 'stand', ids: ['st'] }, T(11));
  o = O.put(o, rep('u1', { ids: ['idx', 'f1', 'f2'] }), T(12));
  o = O.put(o, rep('u2'), T(12));
  assert.deepEqual(O.forMe([o], 'u1').map((x) => [x.kind, x.ids.length]).sort(), [['reports', 3], ['stand', 1]]);
  assert.ok(o.at > T(12), 'იმავე წამს ჩაწერილიც უფრო გვიანია');
  assert.deepEqual(O.forMe([O.drop(o, 'u1', T(13))], 'u1'), []);
  assert.equal(O.drop(o, 'u9', T(13)), o, 'ვისზეც არაფერი წერია — სია უცვლელია');
  assert.deepEqual(O.clean({ at: T(10), list: [{ to: 'u', kind: 'x', ids: ['a'] }, { to: 'u', kind: 'stand', ids: ['../a'] }, null] }), { at: T(10), list: [] });
  assert.equal(O.clean({}), null);
});

test('offers: სტენდის შერწყმა უფრო ახალ სიას ტოვებს და ძველი ფაილი უცვლელია', () => {
  const plain = S.empty();
  assert.equal('offers' in S.normalize(plain), false);
  const a = { ...S.empty(), offers: O.put(null, rep('u1'), T(10)) };
  const b = { ...S.empty(), offers: O.drop(a.offers, 'u1', T(11)) };
  for (const [x, y] of [[a, b], [b, a]]) assert.deepEqual(S.merge(x, y, { membersFrom: 'local' }).offers.list, []);
  assert.equal(S.merge(plain, a, { membersFrom: 'local' }).offers.list.length, 1, 'მფლობელის მეორე მოწყობილობა სიას არ შლის');
  assert.equal(S.same(plain, a), false);
  assert.equal(R.normalizeIndex({ ...R.emptyIndex(), offers: a.offers }).offers.list.length, 1);
});
