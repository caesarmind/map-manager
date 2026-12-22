'use strict';
/* დარბაზის დალაგების გრაფიკი: წესებიდან დათვლა (ციკლები, ორი რეჟიმი, უქმე დღეები, „ს“, ხელით გადატანა). */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/cleaning');
const domain = require('../src/domain');

const groups = [1, 2, 3, 4, 5].map((n) => ({ id: `g${n}`, name: `ჯგუფი ${n}`, meetings: [] }));
// 2026-12-12 შაბათია; შეხვედრები: ოთხშაბათი (3) და შაბათი (6)
const base = { weekdays: [3, 6], start: '2026-12-12', mode: 'week', cycles: 1 };
const short = (p) => p.dates.map((d) => `${d.date.slice(5)}:${d.groupId.slice(1)}`).join(' ');

test('კვირეული რეჟიმი: ერთი ჯგუფი კვირის ორივე შეხვედრაზე; არასრული პირველი კვირა ერთ დღეს იღებს', () => {
  const p = C.plan(base, groups);
  assert.equal(short(p), '12-12:1 12-16:2 12-19:2 12-23:3 12-26:3 12-30:4 01-02:4 01-06:5 01-09:5');
  assert.equal(p.end, '2027-01-09');
  // ორშაბათიდან დაწყებული — ყველა ჯგუფს ორ-ორი
  const q = C.plan({ ...base, start: '2026-12-14' }, groups);
  assert.equal(q.dates.length, 10);
  assert.deepEqual(C.datesOf(q, 'g1').map((d) => d.date), ['2026-12-16', '2026-12-19']);
});

test('ორი ციკლი ფურცელზე: რიგი თავიდან იწყება', () => {
  const p = C.plan({ ...base, start: '2026-12-14', cycles: 2 }, groups);
  assert.equal(p.dates.length, 20);
  assert.deepEqual(C.datesOf(p, 'g1').map((d) => d.date), ['2026-12-16', '2026-12-19', '2027-01-20', '2027-01-23']);
});

test('ყოველ შეხვედრაზე ახალი ჯგუფი', () => {
  const p = C.plan({ ...base, mode: 'meeting' }, groups);
  assert.equal(short(p), '12-12:1 12-16:2 12-19:3 12-23:4 12-26:5');
});

test('უქმე დღე: ერთი დღე — ჯგუფი იმ კვირას ერთხელ ალაგებს; მთელი კვირა — ჯგუფი მომდევნო კვირაზე გადადის', () => {
  const one = C.plan({ ...base, start: '2026-12-14', off: [{ from: '2026-12-19', to: '2026-12-19', note: 'კონგრესი' }] }, groups);
  assert.deepEqual(C.datesOf(one, 'g1').map((d) => d.date), ['2026-12-16']);
  assert.deepEqual(C.datesOf(one, 'g2').map((d) => d.date), ['2026-12-23', '2026-12-26']);
  assert.deepEqual(one.skipped, [{ date: '2026-12-19', note: 'კონგრესი' }]);

  const week = C.plan({ ...base, start: '2026-12-14', off: [{ from: '2026-12-14', to: '2026-12-20', note: '' }] }, groups);
  assert.deepEqual(C.datesOf(week, 'g1').map((d) => d.date), ['2026-12-23', '2026-12-26']);
  assert.equal(week.dates.length, 10);
  assert.equal(week.skipped.length, 2);

  // „ყოველ შეხვედრაზე“ რეჟიმში უქმე დღე უბრალოდ გამოიტოვება და რიგი გრძელდება
  const m = C.plan({ ...base, mode: 'meeting', off: [{ from: '2026-12-16' }] }, groups);
  assert.equal(short(m), '12-12:1 12-19:2 12-23:3 12-26:4 12-30:5');
  // გრაფიკის შემდეგ მოხვედრილი უქმე დღე სიაში არ ჩანს
  assert.deepEqual(C.plan({ ...base, off: [{ from: '2027-06-01', to: '2027-06-30' }] }, groups).skipped, []);
});

test('რიგი, ამოღებული ჯგუფი და ახალი ჯგუფი', () => {
  const p = C.plan({ ...base, mode: 'meeting', order: ['g3', 'g1'], skip: ['g2'], pinned: true }, groups);
  // წესების შენახვის შემდეგ შექმნილი ჯგუფები (g4, g5) უკვე დარიგებულ დღეებს არ ცვლის — შემდეგ პერიოდს ელოდება
  assert.deepEqual(p.order.map((g) => g.id), ['g3', 'g1']);
  assert.deepEqual(p.waiting.map((g) => g.id), ['g4', 'g5']);
  assert.equal(short(p), '12-12:3 12-16:1');
  const saved = { ...base, order: ['g1', 'g2', 'g3', 'g4'], pinned: true };
  assert.equal(short(C.plan(saved, groups)), short(C.plan(saved, groups.slice(0, 4))));
  // შემდეგ პერიოდში (რიგს ემატება) ახალი ჯგუფი ბოლოშია; წესები თუ არასოდეს შენახულა — ყველა ჯგუფი შედის
  assert.deepEqual(C.plan({ ...base, order: ['g3', 'g1', 'g4', 'g5'], skip: ['g2'], pinned: true }, groups).order.map((g) => g.id), ['g3', 'g1', 'g4', 'g5']);
  assert.deepEqual(C.plan(base, groups).waiting, []);
  // წაშლილი ჯგუფის id რიგში — იგნორირდება
  assert.deepEqual(C.orderOf({ order: ['x', 'g2'] }, groups.slice(0, 2)).map((g) => g.id), ['g2', 'g1']);
});

test('„ს“: ყოველ მე-N-ზე, თვის პირველ დალაგებაზე, და ხელით შეცვლა', () => {
  const nth = C.plan({ ...base, mode: 'meeting', deep: { auto: 'nth', n: 2 } }, groups);
  assert.deepEqual(nth.dates.map((d) => d.deep), [false, true, false, true, false]);
  const month = C.plan({ ...base, start: '2026-12-14', cycles: 2, deep: { auto: 'month' } }, groups);
  assert.deepEqual(month.dates.filter((d) => d.deep).map((d) => d.date), ['2027-01-02', '2027-02-03']);
  // თვის დასაწყისში დაწყებული გრაფიკის პირველი დღეც „ს“-ია
  assert.equal(C.plan({ ...base, start: '2027-01-02', deep: { auto: 'month' } }, groups).dates[0].deep, true);
  const flip = C.plan({ ...base, mode: 'meeting', deep: { auto: 'nth', n: 2 }, deepFlip: ['2026-12-12', '2026-12-16'] }, groups);
  assert.deepEqual(flip.dates.map((d) => d.deep), [true, false, false, true, false]);
});

test('ხელით გადატანა: დღე სხვა ჯგუფზე; უცნობი ჯგუფი იგნორირდება', () => {
  const p = C.plan({ ...base, mode: 'meeting', swaps: { '2026-12-12': 'g4', '2026-12-16': 'zzz', '2026-12-19': 'g3' } }, groups);
  assert.equal(short(p), '12-12:4 12-16:2 12-19:3 12-23:4 12-26:5');
  assert.deepEqual(p.dates.map((d) => d.moved), [true, false, false, false, false]);
});

test('რა აკლია; შემდეგი პერიოდი; ძველი ცვლილებების მოშორება', () => {
  assert.equal(C.missing(base, []), 'groups');
  assert.equal(C.missing({ ...base, weekdays: [] }, groups), 'days');
  assert.equal(C.missing({ ...base, start: '' }, groups), 'start');
  assert.equal(C.missing(base, groups), null);
  assert.deepEqual(C.plan({ ...base, start: '' }, groups).dates, []);
  const p = C.plan(base, groups);
  assert.equal(C.nextStart(p), '2027-01-10');
  const pr = C.prune({ start: '2027-01-10', swaps: { '2026-12-12': 'g1', '2027-01-13': 'g2' }, deepFlip: ['2026-12-12', '2027-02-01'], off: [{ from: '2026-12-19', to: '2026-12-19' }, { from: '2027-01-05', to: '2027-01-12' }] });
  assert.deepEqual(pr.swaps, { '2027-01-13': 'g2' });
  assert.deepEqual(pr.deepFlip, ['2027-02-01']);
  assert.equal(pr.off.length, 1);
});

test('ტექსტი ზედამხედველისთვის და Excel-ის ფურცელი', () => {
  const p = C.plan({ ...base, start: '2026-12-14', deepFlip: ['2026-12-19'] }, groups);
  const text = C.textFor(p, groups[0], 'ზუგდიდი');
  assert.match(text, /ზუგდიდი/);
  assert.match(text, /16 დეკ, 19 დეკ \(საფუძვლიანი\)/);
  assert.equal(C.overseerOf({ overseerId: 'm1' }, [{ id: 'm1', name: 'გელა' }]), 'გელა');
  assert.equal(C.overseerOf({ overseerId: 'gone' }, []), '');
  const s = C.sheet(p, { congregationName: 'ზუგდიდი', label: (g) => g.name });
  // სათაური, კრება, შესავალი, შუალედი → ბლოკის ორი სათაურის სტრიქონი → ჯგუფები
  assert.equal(s.rows[2][0].s, 'intro');
  const dates = s.rows[5];
  assert.equal(dates.length, 12);
  assert.deepEqual([dates[2].v, dates[2].s], ['16 დეკემბერი', 'vhead']);
  assert.equal(C.longDate('2027-01-02'), '2 იანვარი');
  const g1 = s.rows[6];
  assert.deepEqual([g1[2].s, g1[3].v, g1[4].s], ['dark', 'ს', 'plain']);
  // მითითებები ცხრილის ქვემოთ, თითო შერწყმულ სტრიქონში, სიმაღლე ტექსტის სიგრძით
  const notes = s.rows.map((r, i) => [r[0], i]).filter(([c]) => c && c.s === 'note' && c.v.startsWith('☐'));
  assert.equal(notes.length, 5);
  assert.ok(notes.every(([, i]) => s.heights[i + 1] > 0), 'აბზაცებს შორის დაშორებაა');
  assert.ok(notes.every(([, i]) => s.heights[i] >= 18 && s.merges.includes(`A${i + 1}:L${i + 1}`)));
  assert.ok(Math.max(...notes.map(([, i]) => s.heights[i])) > 60, 'გრძელი აბზაცი რამდენიმე ხაზს იკავებს');
  // 40 დღე — ორი ბლოკი ერთმანეთის ქვემოთ, ფურცელი 20 დღის სიგანისაა
  const five = [1, 2, 3, 4, 5].map((i) => ({ id: 'g' + i, name: 'ჯ' + i }));
  const big = C.sheet(C.plan({ weekdays: [3, 6], start: '2026-12-14', mode: 'week', cycles: 4 }, five), {});
  assert.equal(big.cols.length, 22);
  assert.equal(big.rows.filter((r) => r[1] && r[1].v === 'ჯგუფის ზედამხედველი').length, 2);
  assert.equal(big.onePage, true);
  assert.ok(require('../src/xlsx-lite').build([s]).length > 500);
});

test('ფურცლის შევსება: ციკლის სიგრძე, რამდენი ციკლი ეტევა, ბლოკები', () => {
  const five = [1, 2, 3, 4, 5].map((i) => ({ id: 'g' + i, name: 'ჯ' + i }));
  assert.equal(C.perCycle({ weekdays: [3, 6], mode: 'week' }, five), 10);
  assert.equal(C.perCycle({ weekdays: [3, 6], mode: 'meeting' }, five), 5);
  assert.equal(C.perCycle({ weekdays: [3, 6], mode: 'week', skip: ['g5'] }, five), 8);
  assert.equal(C.fillCycles({ weekdays: [3, 6], mode: 'week' }, five), 4); // 40 დღე — ორი ბლოკი
  assert.equal(C.fillCycles({ weekdays: [3, 6], mode: 'meeting' }, five), 8);
  assert.equal(C.fillCycles({ weekdays: [3, 6], mode: 'week' }, []), 1);
  assert.equal(C.plan({ weekdays: [3, 6], start: '2026-12-14', mode: 'week', cycles: 4 }, five).dates.length, 40);
  assert.deepEqual(C.blocks(40), [[0, 20], [20, 40]]);
  assert.deepEqual(C.blocks(12), [[0, 12]]);
  assert.deepEqual(C.blocks(39), [[0, 20], [20, 39]]);
  assert.deepEqual(C.blocks(50), [[0, 17], [17, 34], [34, 50]]);
  assert.deepEqual(C.blocks(0), []);
});

test('domain: settings.cleaning იწმინდება, ჯგუფის ზედამხედველი ინახება', () => {
  const s = domain.cleanSettings({
    groups: [{ id: 'g1', name: 'ა', meetings: [], overseerId: 'm1' }, { id: 'g2', name: 'ბ', overseerId: '<x>' }],
    cleaning: {
      weekdays: [6, 3, 3, 9, 'x'], start: '2026-12-12', mode: 'zzz', cycles: 99, order: ['g1', '<b>'], skip: 'no',
      off: [{ from: '2026-12-19', to: '2026-12-01', note: 'კონგრესი' }, { from: 'bad' }, { from: '2027-01-01' }],
      deep: { auto: 'nth', n: 500 }, deepFlip: ['2026-12-12', 'x'], swaps: { '2026-12-16': 'g2', bad: 'g1', '2026-12-19': '<i>' }, title: 5, notes: 'ა\nბ', junk: 1,
    },
  });
  assert.equal(s.groups[0].overseerId, 'm1');
  assert.equal(s.groups[1].overseerId, undefined);
  assert.deepEqual(s.cleaning, {
    weekdays: [3, 6], start: '2026-12-12', mode: 'week', cycles: 40, order: ['g1'], skip: [],
    off: [{ from: '2026-12-19', to: '2026-12-19', note: 'კონგრესი' }, { from: '2027-01-01', to: '2027-01-01', note: '' }],
    deep: { auto: 'nth', n: 30 }, deepFlip: ['2026-12-12'], swaps: { '2026-12-16': 'g2' }, title: '5', notes: 'ა\nბ',
  });
  assert.equal(domain.cleanSettings({ cleaning: 'x' }).cleaning, undefined);
});

test('ძველი ვერსიით შენახული წესები: განახლება უკვე დაბეჭდილ გრაფიკს არ ცვლის', () => {
  // ადრე მოგვიანებით შექმნილი ჯგუფი (g5) რიგის ბოლოში თვითონ ემატებოდა
  const old = { ...base, mode: 'meeting', order: ['g1', 'g2', 'g3', 'g4'] };
  assert.equal(short(C.plan(old, groups)), '12-12:1 12-16:2 12-19:3 12-23:4 12-26:5');
  assert.deepEqual(C.plan(old, groups).waiting, []);
  // პირველივე შენახვა ახლანდელ რიგს აფიქსირებს: შემდეგი ახალი ჯგუფი უკვე ელოდება
  const now = C.pin(old, groups);
  const more = [...groups, { id: 'g6', name: 'ჯ6' }];
  assert.equal(short(C.plan(now, more)), short(C.plan(old, groups)));
  assert.deepEqual(C.plan(now, more).waiting.map((g) => g.id), ['g6']);
  assert.equal(domain.cleanSettings({ cleaning: now }).cleaning.pinned, true);
  assert.equal('pinned' in domain.cleanSettings({ cleaning: old }).cleaning, false);
});
