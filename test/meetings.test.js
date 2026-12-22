'use strict';
/* საჯარო შეხვედრის განრიგი: წმინდა ფუნქციები (src/meetings.js) და შენახვის წესები (domain). */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/meetings');
const domain = require('../src/domain');

const week = (o) => ({ ...M.emptyWeek(), ...o });

test('თარიღები: კვირა კვირაზე, პერიოდის წარწერა და 26/07 ფორმატი', () => {
  const p = { start: '2026-07-26', weeks: Array.from({ length: 5 }, M.emptyWeek) };
  assert.deepEqual(p.weeks.map((w, i) => M.slashDate(M.dateOf(p, i))), ['26/07', '02/08', '09/08', '16/08', '23/08']);
  assert.equal(M.endOf(p), '2026-08-23');
  assert.equal(M.rangeLabel(p), '26 ივლისი – 23 აგვისტო');
  assert.equal(M.rangeLabel({ start: '2026-12-27', weeks: [M.emptyWeek(), M.emptyWeek()] }), '27 დეკემბერი 2026 – 3 იანვარი 2027');
});

test('ახალი პერიოდი წინას ბოლოდან ერთი კვირის შემდეგ იწყება, იმდენივე კვირით', () => {
  assert.deepEqual(M.nextPeriod({ periods: [] }, '2026-07-26').start, '2026-07-26');
  assert.equal(M.nextPeriod({ periods: [] }, '2026-07-26').weeks.length, 5);
  const cfg = { periods: [{ start: '2026-07-26', weeks: Array.from({ length: 4 }, M.emptyWeek) }] };
  const n = M.nextPeriod(cfg, '2026-01-01');
  assert.equal(n.start, '2026-08-23');
  assert.equal(n.weeks.length, 4);
});

test('ისტორია: პერიოდები თარიღით ლაგდება, იმავე თარიღით ჩანაცვლება, თარიღის შეცვლა ძველს არ ტოვებს', () => {
  let cfg = M.put({ periods: [] }, { start: '2026-08-30', weeks: [week({ chairman: 'ბ' })] });
  cfg = M.put(cfg, { start: '2026-07-26', weeks: [week({ chairman: 'ა' })] });
  assert.deepEqual(cfg.periods.map((p) => p.start), ['2026-07-26', '2026-08-30']);
  cfg = M.put(cfg, { start: '2026-07-26', weeks: [week({ chairman: 'ახალი' })] });
  assert.equal(cfg.periods.length, 2);
  assert.equal(cfg.periods[0].weeks[0].chairman, 'ახალი');
  cfg = M.put(cfg, { start: '2026-07-19', weeks: cfg.periods[0].weeks }, '2026-07-26');
  assert.deepEqual(cfg.periods.map((p) => p.start), ['2026-07-19', '2026-08-30']);
  assert.deepEqual(M.remove(cfg, '2026-07-19').periods.map((p) => p.start), ['2026-08-30']);
});

test('რომელი პერიოდი იხსნება: მიმდინარე, თორემ უახლოესი მომავალი, თორემ ბოლო', () => {
  const cfg = { periods: [{ start: '2026-06-07', weeks: [M.emptyWeek(), M.emptyWeek()] }, { start: '2026-07-26', weeks: [M.emptyWeek(), M.emptyWeek()] }] };
  assert.equal(M.current(cfg, '2026-06-10'), '2026-06-07');
  assert.equal(M.current(cfg, '2026-07-01'), '2026-07-26');
  assert.equal(M.current(cfg, '2026-12-01'), '2026-07-26');
  assert.equal(M.current({ periods: [] }, '2026-12-01'), null);
});

test('კვირების რაოდენობა: შემცირება ბოლოდან ჭრის, გაზრდა ცარიელს ამატებს, ზღვარი 1–8', () => {
  const p = { start: '2026-07-26', weeks: [week({ chairman: 'ა' }), week({ chairman: 'ბ' })] };
  assert.deepEqual(M.resize(p, 1).weeks.map((w) => w.chairman), ['ა']);
  assert.deepEqual(M.resize(p, 3).weeks.map((w) => w.chairman), ['ა', 'ბ', '']);
  assert.equal(M.resize(p, 99).weeks.length, 8);
  assert.equal(M.resize(p, 0).weeks.length, 5); // არასწორი რიცხვი — ნაგულისხმევი
});

test('დამთხვევა: ერთი ძმა ორ დავალებაზე ინიშნება; მომხსენებელი + ლოცვა დამთხვევა არ არის', () => {
  const ok = week({ chairman: 'მიხო სვანიძე', speaker: 'გიორგი ქარჩავა', prayer: 'გიორგი ქარჩავა', reader: 'შოთა გოგია', mic1: 'კობა სვანიძე', mic2: 'გოჩა ესებუა' });
  assert.equal(M.clashes(ok).size, 0);
  const bad = week({ ...ok, mic2: ' შოთა  გოგია ' });
  assert.deepEqual([...M.clashes(bad)].sort(), ['mic2', 'reader']);
  const three = week({ speaker: 'ა', prayer: 'ა', chairman: 'ა' });
  assert.deepEqual([...M.clashes(three)].sort(), ['chairman', 'prayer', 'speaker']);
});

test('გაწმენდა: ზედმეტი ველი და არასწორი პერიოდი ამოვარდება, ტექსტი იჭრება', () => {
  const c = M.clean({ periods: [{ start: 'x', weeks: [{}] }, { start: '2026-07-26', weeks: [{ chairman: '  ა   ბ ', song: '1'.repeat(30), extra: 1 }] }, { start: '2026-08-02', weeks: [] }] });
  assert.equal(c.periods.length, 1);
  assert.equal(c.periods[0].weeks[0].chairman, 'ა ბ');
  assert.equal(c.periods[0].weeks[0].song.length, 10);
  assert.equal('extra' in c.periods[0].weeks[0], false);
  assert.equal(M.clean('x'), undefined);
});

test('Excel-ის ფურცელი: სათაური, კვირის ბლოკები, თარიღი შერწყმულ უჯრაში', () => {
  const p = { start: '2026-07-26', weeks: [week({ chairman: 'მიხო', song: '111', mic1: 'ა', mic2: 'ბ' }), M.emptyWeek()] };
  const s = M.sheet(p, { congregationName: 'სამხრეთი' });
  const flat = s.rows.flat().map((c) => c.v);
  assert.ok(flat.includes('26/07') && flat.includes('02/08'));
  assert.ok(flat.includes('ა / ბ') && flat.includes('111'));
  assert.ok(flat.some((v) => String(v).includes('სამხრეთი')));
  assert.ok(s.merges.includes('A4:A9'));
});

test('domain: settings.meetings ინახება გაწმენდილი; არასწორი — შეცდომა', () => {
  const data = domain.normalize({});
  const ctx = domain.makeCtx({ user: 't' });
  domain.settings.update(data, { meetings: { periods: [{ start: '2026-07-26', weeks: [{ chairman: ' მიხო ', bogus: 1 }] }] } }, ctx);
  assert.deepEqual(Object.keys(data.settings.meetings.periods[0].weeks[0]), M.FIELDS);
  assert.equal(data.settings.meetings.periods[0].weeks[0].chairman, 'მიხო');
  assert.throws(() => domain.settings.update(data, { meetings: 'x' }, ctx));
  // ხელახლა ჩატვირთვისას (normalize) იგივე რჩება
  assert.deepEqual(domain.normalize(JSON.parse(JSON.stringify(data))).settings.meetings, data.settings.meetings);
});

test('ორი პერიოდი ერთსა და იმავე კვირას ვერ დაიკავებს', () => {
  for (const X of [require('../src/meetings'), require('../src/midweek')]) {
    const four = (start) => X.resize({ start, weeks: [] }, 4);
    const cfg = X.put({}, four('2026-12-05')); // 5, 12, 19, 26 დეკემბერი
    assert.equal(X.overlaps(cfg, four('2026-12-26')).start, '2026-12-05');
    assert.equal(X.overlaps(cfg, four('2026-12-27')).start, '2026-12-05', 'სხვა დღე, მაგრამ იგივე კვირა');
    assert.equal(X.overlaps(cfg, four('2026-11-15')).start, '2026-12-05', 'ახალი ძველის დასაწყისს ეხება');
    assert.equal(X.overlaps(cfg, four('2027-01-02')), null);
    assert.equal(X.overlaps(cfg, four('2026-12-12'), '2026-12-05'), null, 'თავის თავს არ ეჯახება');
  }
});

test('ამ კვირაში კიდევ სად არის ეს ძმა', () => {
  const w = M.cleanWeek({ chairman: 'ა', speaker: 'ბ', prayer: 'ბ', reader: 'ა', mic1: 'ბ' });
  assert.deepEqual(M.othersOf(w, ' ა ', ['chairman']), ['reader']);
  assert.deepEqual(M.othersOf(w, 'ბ', ['speaker']), ['mic1'], 'მომხსენებლის ლოცვა დამთხვევა არ არის');
  assert.deepEqual(M.othersOf(w, '', ['speaker']), []);
});
