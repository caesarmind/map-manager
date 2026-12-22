'use strict';
/* საერთო ძებნა (src/search.js): ნომრით, სახელით, გვერდით. */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/search');

const SRC = {
  territories: [
    { id: 't1', number: '1', name: 'ცენტრი' },
    { id: 't12', number: '12', name: 'ბაზარი', holder: 'ნინო ჭელიძე' },
    { id: 't120', number: '120', name: 'ორსანტია' },
    { id: 't2', number: '2', name: 'რუსთაველის ქ.', holder: 'ლევან ბერიძე' },
    { id: 't12a', number: '12ა', name: 'ბაზრის უკან' },
  ],
  members: [
    { id: 'm1', name: 'ქეთევან ბერიძე' },
    { id: 'm2', name: 'ლევან ბერიძე' },
    { id: 'm3', name: 'ბერდია ლომიძე' },
    { id: 'm4', name: 'ნინო ჭელიძე' },
  ],
  pages: [
    { id: 'invite', label: 'მოწვევა', keys: 'წვდომა' },
    { id: 'roles', label: 'როლები და მკაცრი რეჟიმი' },
    { id: 'print', label: 'ბარათების ბეჭდვა' },
  ],
};
const ids = (list) => list.map((x) => x.id);

test('ნომრით: ზუსტი პირველია, შემდეგ ამ ციფრებით დაწყებული; მაუწყებლები და გვერდები არ ერევა', () => {
  const r = S.search('12', SRC);
  assert.deepEqual(ids(r.territories), ['t12', 't12a', 't120']);
  assert.deepEqual(r.members, []);
  assert.deepEqual(r.pages, []);
  assert.deepEqual(ids(S.search('№12', SRC).territories), ['t12', 't12a', 't120'], '„№12“ იგივეა');
  assert.deepEqual(ids(S.search(' #1 ', SRC).territories), ['t1', 't12', 't12a', 't120']);
  assert.deepEqual(ids(S.search('12ა', SRC).territories), ['t12a']);
  assert.deepEqual(ids(S.search('9', SRC).territories), []);
});

test('სახელით: მაუწყებელი და უბანი, რომელიც მას აქვს; სიტყვის დასაწყისი პირველია', () => {
  const r = S.search('ბერ', SRC);
  assert.deepEqual(ids(r.members), ['m3', 'm2', 'm1'], '„ბერდია“ (სახელი იწყება) პირველია, დანარჩენი ანბანით');
  assert.deepEqual(ids(r.territories), ['t2'], 'უბანი მფლობელის სახელით');
  assert.deepEqual(ids(S.search('ბერიძე ლევ', SRC).members), ['m2'], 'ყველა სიტყვა უნდა ემთხვეოდეს, რიგი არ ითვლება');
  assert.deepEqual(ids(S.search('ბაზ', SRC).territories), ['t12', 't12a']);
});

test('გვერდები: სახელით და საკვანძო სიტყვით', () => {
  assert.deepEqual(ids(S.search('მკაც', SRC).pages), ['roles']);
  assert.deepEqual(ids(S.search('წვდომა', SRC).pages), ['invite']);
  assert.deepEqual(ids(S.search('რეჟიმი როლ', SRC).pages), ['roles']);
});

test('ცარიელი მოთხოვნა, ზღვარი და მონიშვნა', () => {
  assert.deepEqual(S.search('  ', SRC), { territories: [], members: [], pages: [] });
  assert.deepEqual(S.search('ბერ', null), { territories: [], members: [], pages: [] });
  assert.equal(S.search('ე', SRC, 2).members.length, 2);
  assert.deepEqual(S.highlight('ლევან ბერიძე', 'ბერ'), [
    { text: 'ლევან ', hit: false },
    { text: 'ბერ', hit: true },
    { text: 'იძე', hit: false },
  ]);
  assert.deepEqual(S.highlight('12', '№12'), [{ text: '12', hit: true }]);
  assert.deepEqual(S.highlight('ცენტრი', 'ზ'), [{ text: 'ცენტრი', hit: false }]);
});
