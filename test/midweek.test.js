const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/midweek');

test('emptyWeek has the right shape', () => {
  const w = M.emptyWeek();
  assert.equal(w.chairman, '');
  assert.equal(w.openPrayer, '');
  assert.equal(w.closePrayer, '');
  assert.equal(w.mic1, '');
  assert.equal(w.mic2, '');
  assert.equal(w.talk, '');
  assert.equal(w.digging, '');
  assert.equal(w.reading, '');
  assert.equal(w.conductor, '');
  assert.equal(w.reader, '');
  assert.equal(w.ministry.length, 3);
  assert.equal(w.living.length, 1);
  assert.equal(w.ministry[0].min, 3);
  assert.equal(w.ministry[0].a, '');
  assert.equal(w.ministry[0].b, '');
  assert.equal(w.living[0].min, 15);
  assert.equal(w.living[0].assignee, '');
});

test('clean rejects garbage', () => {
  assert.equal(M.clean(null), undefined);
  assert.equal(M.clean('string'), undefined);
  assert.equal(M.clean(42), undefined);
});

test('clean normalises a valid period', () => {
  const cfg = M.clean({ periods: [{ start: '2026-01-05', weeks: [M.emptyWeek()] }] });
  assert.equal(cfg.periods.length, 1);
  assert.equal(cfg.periods[0].start, '2026-01-05');
  assert.equal(cfg.periods[0].weeks.length, 1);
});

test('cleanWeek trims and limits text', () => {
  const w = M.cleanWeek({ chairman: '  იონა  ', talk: 'x'.repeat(200), ministry: [{ min: 100, a: 'ა', b: 'ბ' }], living: [{ min: 200, assignee: 'ც' }] });
  assert.equal(w.chairman, 'იონა');
  assert.equal(w.talk.length, 80);
  assert.equal(w.ministry[0].min, 30);
  assert.equal(w.living[0].min, 60);
});

test('put adds a period', () => {
  const cfg = M.put({ periods: [] }, { start: '2026-01-05', weeks: [M.emptyWeek()] });
  assert.equal(cfg.periods.length, 1);
});

test('put replaces a period by start', () => {
  const w1 = { ...M.emptyWeek(), chairman: 'ა' };
  const w2 = { ...M.emptyWeek(), chairman: 'ბ' };
  let cfg = M.put({ periods: [] }, { start: '2026-01-05', weeks: [w1] });
  cfg = M.put(cfg, { start: '2026-01-05', weeks: [w2] });
  assert.equal(cfg.periods.length, 1);
  assert.equal(cfg.periods[0].weeks[0].chairman, 'ბ');
});

test('remove deletes a period', () => {
  let cfg = M.put({ periods: [] }, { start: '2026-01-05', weeks: [M.emptyWeek()] });
  cfg = M.remove(cfg, '2026-01-05');
  assert.equal(cfg.periods.length, 0);
});

test('resize adds and trims weeks', () => {
  const p = { start: '2026-01-05', weeks: [M.emptyWeek(), M.emptyWeek()] };
  assert.equal(M.resize(p, 4).weeks.length, 4);
  assert.equal(M.resize(p, 1).weeks.length, 1);
});

test('addMinistry / removeMinistry', () => {
  const w = M.emptyWeek();
  assert.equal(w.ministry.length, 3);
  const w2 = M.addMinistry(w);
  assert.equal(w2.ministry.length, 4);
  const w3 = M.removeMinistry(w2, 1);
  assert.equal(w3.ministry.length, 3);
});

test('addLiving / removeLiving', () => {
  const w = M.emptyWeek();
  assert.equal(w.living.length, 1);
  const w2 = M.addLiving(w);
  assert.equal(w2.living.length, 2);
  const w3 = M.removeLiving(w2, 0);
  assert.equal(w3.living.length, 1);
});

test('addMinistry respects max', () => {
  let w = M.emptyWeek();
  for (let i = 0; i < 10; i++) w = M.addMinistry(w);
  assert.equal(w.ministry.length, M.MAX_MINISTRY);
});

test('removeLiving stops at 1', () => {
  const w = M.emptyWeek();
  const w2 = M.removeLiving(w, 0);
  assert.equal(w2.living.length, 1);
});

test('clashes detects duplicate names across fields', () => {
  const w = { ...M.emptyWeek(), chairman: 'იონა', openPrayer: 'იონა' };
  const c = M.clashes(w);
  assert(c.has('chairman'));
  assert(c.has('openPrayer'));
});

test('clashes detects duplicates in ministry', () => {
  const w = { ...M.emptyWeek(), reading: 'იონა', ministry: [{ min: 3, a: 'იონა', b: '' }] };
  const c = M.clashes(w);
  assert(c.has('reading'));
  assert(c.has('ministry.0.a'));
});

test('clashes detects duplicates in living', () => {
  const w = { ...M.emptyWeek(), conductor: 'იონა', living: [{ min: 15, assignee: 'იონა' }] };
  const c = M.clashes(w);
  assert(c.has('conductor'));
  assert(c.has('living.0'));
});

test('filled returns false for empty week', () => {
  assert.equal(M.filled(M.emptyWeek()), false);
});

test('filled returns true when fixed field set', () => {
  assert.equal(M.filled({ ...M.emptyWeek(), chairman: 'იონა' }), true);
});

test('filled returns true when ministry has names', () => {
  const w = M.emptyWeek();
  w.ministry[0].a = 'იონა';
  assert.equal(M.filled(w), true);
});

test('dateOf computes correct dates', () => {
  const p = { start: '2026-01-05', weeks: [M.emptyWeek(), M.emptyWeek()] };
  assert.equal(M.dateOf(p, 0), '2026-01-05');
  assert.equal(M.dateOf(p, 1), '2026-01-12');
});

test('current picks the right period', () => {
  const cfg = { periods: [
    { start: '2026-01-05', weeks: Array.from({ length: 5 }, M.emptyWeek) },
    { start: '2026-02-09', weeks: Array.from({ length: 5 }, M.emptyWeek) },
  ] };
  assert.equal(M.current(cfg, '2026-01-20'), '2026-01-05');
  assert.equal(M.current(cfg, '2026-02-15'), '2026-02-09');
});

test('nextPeriod starts after the last period', () => {
  const cfg = { periods: [{ start: '2026-01-05', weeks: Array.from({ length: 5 }, M.emptyWeek) }] };
  const np = M.nextPeriod(cfg, '2026-01-05');
  assert.equal(np.start, '2026-02-09');
  assert.equal(np.weeks.length, 5);
});

test('rangeLabel formats correctly', () => {
  const p = { start: '2026-01-05', weeks: Array.from({ length: 5 }, M.emptyWeek) };
  const label = M.rangeLabel(p, true);
  assert(label.includes('2026'));
});

test('sheet returns valid structure', () => {
  const p = { start: '2026-01-05', weeks: [{ ...M.emptyWeek(), chairman: 'იონა', ministry: [{ min: 3, a: 'ა', b: 'ბ' }], living: [{ min: 15, assignee: 'ც' }] }] };
  const s = M.sheet(p, { congregationName: 'ტესტი' });
  assert.equal(typeof s.name, 'string');
  assert(Array.isArray(s.rows));
  assert(Array.isArray(s.cols));
  assert(Array.isArray(s.merges));
  assert(s.rows.length > 0);
});

test('micsOf joins two names', () => {
  assert.equal(M.micsOf({ mic1: 'ა', mic2: 'ბ' }), 'ა / ბ');
  assert.equal(M.micsOf({ mic1: 'ა', mic2: '' }), 'ა');
});

test('ministryOf joins pair', () => {
  assert.equal(M.ministryOf({ min: 3, a: 'ა', b: 'ბ' }), 'ა / ბ');
  assert.equal(M.ministryOf({ min: 5, a: 'ა', b: '' }), 'ა');
});

test('weekSpan: ორშაბათიდან კვირამდე, თვის გადასვლით', () => {
  assert.deepEqual(M.weekSpan('2026-12-16'), { from: '2026-12-14', to: '2026-12-20', label: '14–20.12' });
  assert.deepEqual(M.weekSpan('2026-12-28'), { from: '2026-12-28', to: '2027-01-03', label: '28.12–03.01' });
  assert.equal(M.weekSpan('2027-01-17').label, '11–17.01');
});

test('ველის წაკითხვა და შეცვლა, და ამ კვირაში კიდევ სად არის ეს ადამიანი', () => {
  const w = M.cleanWeek({ chairman: 'ა', ministry: [{ min: 3, a: 'ბ', b: 'ა' }, { min: 4 }], living: [{ assignee: 'ა' }] });
  assert.equal(M.valOf(w, 'ministry.0.b'), 'ა');
  assert.equal(M.valOf(w, 'ministry.5.b'), '', 'წაშლილი სტრიქონი');
  const x = M.setVal(M.setVal(w, 'ministry.1.min', 9), 'living.0.assignee', 'გ');
  assert.deepEqual([x.ministry[1].min, x.living[0].assignee, w.ministry[1].min, w.living[0].assignee], [9, 'გ', 4, 'ა'], 'ძველი კვირა არ იცვლება');
  assert.deepEqual(M.othersOf(w, 'ა', ['chairman']), ['ministry.0.b', 'living.0.assignee']);
  assert.deepEqual(M.othersOf(w, 'ბ', ['ministry.0.a', 'ministry.0.b']), []);
});
