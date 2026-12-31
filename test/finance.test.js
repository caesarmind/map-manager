'use strict';
/* ფინანსების ყოველთვიური განცხადება (S-30): ტექსტი, თანხები, გამოცხადების დღე, შენახვა და უფლება. */
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../src/finance');
const domain = require('../src/domain');

const NOV = { start: '2026-11-01', income: 25200, expense: 35000, balance: 43120, announced: '' };
const OCT = { start: '2026-10-01', income: 40320, expense: 35000, balance: 52920, announced: '2026-11-11' };

test('განცხადების ტექსტი S-30-ს სიტყვასიტყვით ემთხვევა', () => {
  assert.equal(
    F.text(NOV),
    'ნოემბერი, 2026-ის „კრების ფინანსების ყოველთვიური ანგარიშის“ ასლი გამოკრული იქნება საინფორმაციო დაფაზე. კრებაში ჯამში შემოვიდა ₾ 252.00. ამ თვეში კრების გასავალმა შეადგინა ₾ 350.00. კრებაში თვის ბოლოს დარჩენილია ₾ 431.20.'
  );
  assert.deepEqual(F.parts(NOV).filter((p) => p.b).map((p) => p.t), ['ნოემბერი, 2026', '₾ 252.00', '₾ 350.00', '₾ 431.20']);
});

test('თანხა: მძიმეც და წერტილიც, ათასეულებიც; გაუგებარი — null', () => {
  const ok = { '252': 25200, '252.00': 25200, '431,2': 43120, '₾ 1,252.05': 125205, '1 252,50': 125250, '1.252': 125200, '-5.10': -510, '0': 0, '-0': 0 };
  for (const [s, v] of Object.entries(ok)) assert.equal(F.parse(s), v, s);
  for (const s of ['', 'abc', '12.345.6x', '1,2,3', '5.', '1.2345', null]) assert.equal(F.parse(s), null, String(s));
  for (const v of [0, 5, 43120, 123456789, -510]) assert.equal(F.parse(F.money(v)), v);
  assert.equal(F.money(123456789), '₾ 1,234,567.89');
});

test('ნაშთი წინა თვიდან ითვლება; წინა თვე თუ არ წერია — null', () => {
  assert.equal(F.expected({ months: [OCT] }, NOV.start, NOV.income, NOV.expense), NOV.balance);
  assert.equal(F.expected({ months: [] }, NOV.start, 1, 1), null);
  assert.equal(F.expected({ months: [OCT] }, '2026-12-01', 1, 1), null);
});

test('მეორე შუაკვირის შეხვედრა: განრიგის დღით, უგანრიგოდ 8–14 რიცხვი; იანვარში წინა წლის დეკემბერი', () => {
  assert.deepEqual(F.when('2026-11-01', null), { from: '2026-12-08', to: '2026-12-14', late: '2026-12-21' });
  // ოთხშაბათი: 2 და 9 დეკემბერი
  assert.deepEqual(F.when('2026-11-01', { periods: [{ start: '2026-11-04', weeks: [] }] }), { from: '2026-12-09', to: '2026-12-09', late: '2026-12-16' });
  // სამშაბათი: 1 და 8 დეკემბერი
  assert.equal(F.when('2026-11-01', { periods: [{ start: '2026-12-01', weeks: [] }] }).from, '2026-12-08');
  assert.equal(F.dueMonth('2027-01-05'), '2026-12-01');
  assert.equal(F.shift('2026-01-31', 1), '2026-02-01');
});

test('domain: ინახება მხოლოდ სწორი თვეები, რიგით; არასწორი ფორმა უარყოფილია', () => {
  const d = domain.normalize(null);
  domain.settings.update(d, { finance: { months: [NOV, OCT, { ...NOV, start: '2026-11-15' }, { ...NOV, start: '2026-09-01', income: -1 }, { ...NOV, start: '2026-08-01', income: 1.5 }, null] } });
  assert.deepEqual(d.settings.finance, { months: [OCT, NOV] });
  assert.throws(() => domain.settings.update(d, { finance: 'x' }));
  assert.equal(domain.cleanSettings({ finance: 'x' }).finance, undefined);
});

test('შერწყმა: ორმა სხვადასხვა თვე შეცვალა — ორივე რჩება', () => {
  const make = (months) => {
    const d = domain.normalize(null);
    d.settings.finance = { months };
    return d;
  };
  const DEC = { ...NOV, start: '2026-12-01' };
  const { data } = domain.merge(make([OCT, NOV]), make([OCT, { ...NOV, announced: '2026-12-09' }]), make([OCT, NOV, DEC]), { user: 'a@x' });
  assert.deepEqual(data.settings.finance.months, [OCT, { ...NOV, announced: '2026-12-09' }, DEC]);
});

test('უფლება: ფინანსების პასუხისმგებელი მხოლოდ ფინანსებს ცვლის, დალაგების — ვერა', () => {
  const s = { strictRoles: true, roleOf: { 'f@x.ge': 'p-finance', 'c@x.ge': 'p-cleaning', 'm@x.ge': 'c-cle-fin' } };
  assert.deepEqual(domain.capsOf(s, 'f@x.ge'), ['finance']);
  assert.deepEqual(domain.capsOf(s, 'c@x.ge'), ['cleaning']);
  assert.deepEqual(domain.capsOf(s, 'm@x.ge').sort(), ['cleaning', 'finance']);
  assert.equal(domain.SETTINGS_KEY_CAP.finance, 'finance');
});

test('დამტკიცება: ასლი თვისაა, „გამოცხადდა“ მას არ ცვლის, რიცხვი — კი; საერთო დაფაშიც გადადის', () => {
  const S = require('../src/schedules');
  const B = require('../src/board');
  const d = domain.normalize(null);
  domain.settings.update(d, { approvedFinance: S.put(S.put(null, { ...S.ofFinance(OCT), at: '2026-11-05T10:00:00.000Z', by: 'f@x.ge' }), { ...S.ofFinance(NOV), at: '2026-12-05T10:00:00.000Z', by: 'f@x.ge' }) });
  const { items } = d.settings.approvedFinance;
  assert.deepEqual(items.map((x) => [x.start, x.end, x.balance]), [['2026-10-01', '2026-10-31', 52920], ['2026-11-01', '2026-11-30', 43120]]);
  assert.equal(S.status(items, S.ofFinance({ ...NOV, announced: '2026-12-09' })).state, 'ok');
  assert.equal(S.status(items, S.ofFinance({ ...NOV, income: 1 })).state, 'changed');
  assert.equal(domain.SETTINGS_KEY_CAP.approvedFinance, 'finance');
  const b = B.from({ rev: 3, members: [], settings: d.settings }, () => []);
  assert.equal(b.finance.items.length, 2);
  assert.doesNotMatch(JSON.stringify(b), /@/);
  assert.equal(B.later(b, B.clean({ rev: 2 })).finance.items.length, 2);
});
