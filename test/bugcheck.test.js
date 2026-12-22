'use strict';
/* 2026-12-22-ის შემოწმებაში ნაპოვნი შეცდომები: ჩასმა ცხრილში, ქაღალდის იმპორტი, ნომრები, ბარათის სქემა და გზები. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const tp = require('../src/table-parse');
const PI = require('../src/paper-import');
const domain = require('../src/domain');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const ctx = () => ({ now: () => '2026-12-22T10:00:00.000Z', today: () => '2026-12-22' });

test('ჩასმა: ცარიელი უჯრა ადგილს იკავებს, ფაილში კი გამოიტოვება', () => {
  const col = '599111111\r\n\r\n599333333\r\n';
  assert.deepEqual(tp.parse(col, { paste: true }).rows, [['599111111'], [''], ['599333333']]);
  assert.deepEqual(tp.parse(col).rows, [['599111111'], ['599333333']]);
  assert.deepEqual(tp.parse('ა\t1\r\n\t\r\nბ\t2', { paste: true }).rows, [['ა', '1'], ['', ''], ['ბ', '2']]);
  assert.deepEqual(tp.parse('\r\n\r\n', { paste: true }).rows, []);
});

test('ჩასმა: მძიმე უჯრაში სვეტს არ ყოფს, ნამდვილი ცხრილი კი იყოფა', () => {
  const p = (s) => tp.parse(s, { paste: true }).rows;
  assert.deepEqual(p('599 22 22 22, 577 33 33 33'), [['599 22 22 22, 577 33 33 33']]);
  assert.deepEqual(p('599 11 11 11\n599 22 22 22, 577 33 33 33\n599 44 44 44').map((r) => r.length), [1, 1, 1]);
  assert.deepEqual(p('ბერიძე, ნინო\nგოგია, ანა'), [['ბერიძე, ნინო'], ['გოგია, ანა']]);
  assert.deepEqual(p('ნინო კ.;591 64 25 19\nგიო ბ.;577301862'), [['ნინო კ.', '591 64 25 19'], ['გიო ბ.', '577301862']]);
  assert.deepEqual(p('სახელი,შენიშვნა\nნინო,ა'), [['სახელი', 'შენიშვნა'], ['ნინო', 'ა']]);
});

test('ჩასმა: Excel-ის უჯრა შიგნით გადატანით ერთ სტრიქონად რჩება', () => {
  assert.deepEqual(tp.parse('ნინო\t"პირველი\nმეორე"\nანა\tა', { paste: true }).rows, [['ნინო', 'პირველი მეორე'], ['ანა', 'ა']]);
  // დაუხურავი ბრჭყალი ტექსტს არ აერთებს
  assert.equal(tp.parse('"ა\tბ\nგ\tდ').rows.length, 2);
});

test('„№“ სვეტი სახელად არ ითვლება', () => {
  assert.deepEqual(tp.memberHeaderKeys(['№', 'მაუწყებელი', 'ტელეფონი']), ['skip', 'name', 'phone']);
  assert.deepEqual(tp.memberHeaderKeys(['№', 'გვარი, სახელი', 'ტელეფონი']), ['skip', 'name', 'phone']);
  assert.deepEqual(tp.memberHeaderKeys(['№', 'ტელეფონი']), ['skip', 'phone']);
  assert.deepEqual(tp.guessMapping([['#', 'ვინ', 'ტელეფონი'], ['1', 'ნინო', '599111111']]).mapping, ['skip', 'name', 'phone']);
});

test('ქაღალდი: სხვა სახელი თავისით არ დასტურდება', () => {
  const st = (a, b) => PI.matchMember(a, [{ id: 'x', name: b }]).status;
  for (const [a, b] of [['თამარ გოგია', 'თამაზ გოგია'], ['ლია გოგია', 'ლიანა გოგია'], ['მზია გოგია', 'მაია გოგია'], ['ნანა გოგია', 'ნინა გოგია'], ['ნინო ბერაძე', 'ნინო ბერიძე']])
    assert.equal(st(a, b), 'maybe', `${a} / ${b}`);
  for (const [a, b] of [['ნინო ბერიძე', 'ნინო ბერიძე'], ['ბერიძე ნინო', 'ნინო ბერიძე'], ['ლელა ქირ', 'ლელა ქირია'], ['ალექს. გოგია', 'ალექსანდრე გოგია'], ['ლ. ქირია', 'ლელა ქირია']])
    assert.equal(st(a, b), 'ok', `${a} / ${b}`);
});

test('ქაღალდი: უბნის ნომერი ზუსტად, ორაზროვანი — ცარიელი', () => {
  const T = ['1-2', '12', '3/1', '4ა'].map((number) => ({ id: number, number }));
  const f = (n) => (PI.findTerritory(n, T) || {}).id;
  assert.equal(f('12'), '12');
  assert.equal(f('1-2'), '1-2');
  assert.equal(f('№ 12'), '12');
  assert.equal(f('31'), '3/1');
  assert.equal(f('4 ა'), '4ა');
  assert.equal(f(''), undefined);
  assert.equal((PI.findTerritory('12', [{ id: 'a', number: '1-2' }, { id: 'b', number: '1/2' }]) || {}).id, undefined);
});

test('ქაღალდი ხელახლა: დაბრუნების თარიღი ემატება, უცვლელი დაუბრუნებელი კი გამოიტოვება', () => {
  const data = domain.empty();
  const m = domain.members.create(data, { name: 'ნანული აკობია' }, ctx());
  const n = domain.members.create(data, { name: 'ნინო ბერიძე' }, ctx());
  const t = domain.territories.create(data, { number: '1' }, ctx());
  const imp = (rows) => domain.assignments.importHistory(data, { rows }, ctx());
  const open = { territoryId: t.id, memberId: m.id, assignedAt: '2026-01-10', returnedAt: null };
  assert.equal(imp([open]).added, 1);
  assert.deepEqual(imp([open]), { added: 0, skipped: 1, newMembers: 0 });
  assert.throws(() => imp([{ ...open, memberId: n.id, assignedAt: '2026-06-01' }]), /უკვე გაცემულია/);
  // დაბრუნდა და სხვაზე გაიცა — ორივე ერთ ფურცელზე
  const r = imp([{ ...open, returnedAt: '2026-05-01' }, { ...open, memberId: n.id, assignedAt: '2026-06-01' }]);
  assert.deepEqual(r, { added: 1, skipped: 0, newMembers: 0, updated: 1 });
  assert.equal(data.assignments.length, 2);
  assert.equal(data.assignments.find((a) => a.memberId === m.id).returnedAt, '2026-05-01');
  assert.equal(data.assignments.find((a) => a.memberId === n.id).returnedAt, null);
});

test('დასარეკი ნომერი: ორი ნომრიდან პირველი, მინაწერის გარეშე', () => {
  const c = vm.createContext({ _t: (s) => s });
  vm.runInContext(`${read('public', 'views', 'common.js')}\n;this.f = phoneMain;`, c);
  for (const [raw, want] of [
    ['599 12 34 56', '599 12 34 56'],
    ['599 12 34 56, 577 11 22 33', '599 12 34 56'],
    ['599123456/577112233', '599123456'],
    ['599 12 34 56 (დედა 2)', '599 12 34 56'],
    ['(+995) 599 12 34 56', '(+995) 599 12 34 56'],
    ['ტელ. 599 12 34 56', '. 599 12 34 56'],
    ['599123456 577112233', '599123456'],
    ['+7 905 123 45 67', '+7 905 123 45 67'],
    ['22 33 44', '22 33 44'],
    ['', ''],
  ])
    assert.equal(c.f(raw).replace(/\D/g, ''), want.replace(/\D/g, ''), raw);
});

/** card/model.js-ს ამ ფუნქციებისთვის Leaflet არ სჭირდება */
function cardModel() {
  const window = {};
  const c = vm.createContext({ window, self: window, L: { latLng: (lat, lng) => ({ lat, lng }), CRS: { EPSG3857: {} } }, _t: (s) => s, I18N: { lang: 'ka' } });
  vm.runInContext(read('public', 'card', 'model.js'), c);
  return window.CardModel;
}

test('კორპუსის სქემა უბნის სახელიდან', () => {
  const M = cardModel();
  const b = (s) => {
    const x = M.buildingFromName(s);
    return x && [x.number, x.entrance, x.floorFrom, x.floorTo];
  };
  assert.deepEqual(b('კორპ. 1 · სად. 1 · სართ. 1–6'), ['1', 1, 1, 6]);
  assert.deepEqual(b('კორპუსი 5'), ['5', 1, 1, 12]);
  assert.deepEqual(b('კორპ.5, სად.2'), ['5', 2, 1, 12]);
  assert.deepEqual(b('კორპ. 3 · სართ. 5'), ['3', 1, 5, 5]);
  assert.deepEqual(b('კორპ. 3ა'), ['3ა', 1, 1, 12]);
  assert.deepEqual(b('კორპ. ბ'), ['ბ', 1, 1, 12]);
  assert.equal(b('კორპუსები, რუსთაველის ქ.'), null);
  assert.equal(b('რუსთაველის ქ.'), null);
});

test('გზის გაგრძელება: იგივე გზის ნაჭერს ცნობს, ხელით შეცვლილს — არა', () => {
  const M = cardModel();
  const road = [[41.87, 42.5], [41.88, 42.505], [41.89, 42.5]];
  const cut = [[41.875, 42.5025], [41.88, 42.505], [41.885, 42.5025]];
  assert.equal(M.liesOn(cut, road), true);
  assert.equal(M.liesOn([cut[0], [41.88, 42.506], cut[2]], road), false);
  assert.ok(M.lineLength(road) > M.lineLength(cut) * 1.9);
});

test('სტატისტიკა: წაშლილი წევრი მონაწილეობას 100%-ს არ ააცილებს', () => {
  const S = require('../public/stats-calc');
  const A = (id, m) => ({ id, territoryId: 't1', memberId: m, assignedAt: '2026-07-01', dueAt: '2026-11-01', returnedAt: '2026-08-01' });
  const s = S.compute({ territories: [{ id: 't1', number: '1' }], members: [{ id: 'a', name: 'ა', active: true }], assignments: [A('1', 'a'), A('2', 'gone')], notes: [] }, { today: '2026-12-01' });
  assert.equal(s.cur.participants, 2);
  assert.equal(s.cur.participationPct, 100);
});

test('ქაღალდზე გადასატანი: ოფლაინ ჩაწერილი დაბრუნება მონიშვნის შემდეგ მოდის და სიაში ჩანს', () => {
  const at = (h, user) => ({ now: () => `2026-12-22T${h}:00.000Z`, today: () => '2026-12-22', user });
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const base = domain.empty();
  const m = domain.members.create(base, { name: 'ნინო' }, at('08:00'));
  const [t1, t2] = ['1', '2'].map((number) => domain.territories.create(base, { number }, at('08:00')));
  const a1 = domain.assignments.create(base, { territoryId: t1.id, memberId: m.id, assignedAt: '2026-12-01' }, at('08:01'));
  const pending = (d) => domain.paperMoves(d.assignments).filter(domain.paperPending(d.settings)).map((e) => `${e.a.territoryId === t1.id ? 1 : 2}:${e.kind}`);
  assert.deepEqual(pending(base), ['1:out']);

  const phone = clone(base);
  domain.assignments.returnTerritory(phone, a1.id, { returnedAt: '2026-12-22' }, at('10:00', 'phone@x'));
  const desk = clone(base);
  domain.settings.update(desk, { paperMarkAt: '2026-12-22T12:00:00.000Z' }, at('12:00', 'desk@x'));
  assert.deepEqual(pending(desk), [], 'მონიშნული აღარ ჩანს');
  assert.equal(desk.log.at(-1).action, 'paper');

  // ტელეფონი 15:00-ზე სინქრონიზდება — ორივე მიმართულებით ერთი შედეგი
  for (const [l, r] of [[phone, desk], [desk, phone]]) assert.deepEqual(pending(domain.merge(base, l, r, at('15:00')).data), ['1:in']);
  const { data } = domain.merge(base, phone, desk, at('15:00'));

  // მომდევნო მონიშვნა ასუფთავებს, ახალი ჩანაწერი ისევ ჩანს
  domain.settings.update(data, { paperMarkAt: '2026-12-22T16:00:00.000Z' }, at('16:00'));
  assert.deepEqual(pending(data), []);
  domain.assignments.create(data, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-12-22' }, at('17:00'));
  assert.deepEqual(pending(data), ['2:out']);

  // ძველი ვერსია მარტო დროს ცვლის: მოძველებული სია აღარ მოქმედებს
  data.settings.paperMarkAt = '2026-12-22T18:00:00.000Z';
  assert.deepEqual(pending(data), []);
  // მონიშვნა მხოლოდ „გაცემის“ უფლებითაც გადის შემოწმებას
  assert.equal(domain.SETTINGS_KEY_CAP.paperMarkSeen, 'assign');
});
