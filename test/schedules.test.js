'use strict';
/* დამტკიცებული ცხრილები: ასლი (src/schedules.js), შენახვა და უფლებები (domain), სტენდი (src/stand.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/schedules');
const M = require('../src/meetings');
const W = require('../src/midweek');
const C = require('../src/cleaning');
const stand = require('../src/stand');
const domain = require('../src/domain');

const clone = (x) => JSON.parse(JSON.stringify(x));
const ctx = (now = '2026-12-20T10:00:00.000Z', user = null) => domain.makeCtx({ now: () => now, today: () => now.slice(0, 10), user });
const week = (chairman) => M.cleanWeek({ chairman });
const period = (start, ...names) => ({ start, weeks: names.map(week) });
const approve = (cfg, p, at = '2026-12-20T10:00:00.000Z') => S.put(cfg, { ...S.ofPeriod(M, p), at, by: 'a@x' });

test('დამტკიცება პერიოდის ასლს ინახავს; განრიგის შეცვლა ასლს არ ცვლის, მდგომარეობა — „შეცვლილია“', () => {
  const p = period('2026-12-20', 'გელა', 'დათო');
  const cfg = approve(null, p);
  assert.equal(cfg.items[0].end, '2026-12-27');
  assert.equal(S.status(cfg.items, S.ofPeriod(M, p)).state, 'ok');
  const edited = clone(p);
  edited.weeks[1].chairman = 'შოთა';
  assert.equal(S.status(cfg.items, S.ofPeriod(M, edited)).state, 'changed');
  assert.equal(cfg.items[0].weeks[1].chairman, 'დათო');
  assert.equal(S.status(cfg.items, S.ofPeriod(M, period('2027-01-03', 'გელა'))).state, 'none');
});

test('იმავე დღეების ახალი დამტკიცება ძველს ცვლის; სხვა პერიოდი რჩება; გაუქმება; ბოლო 12 ინახება', () => {
  let cfg = approve(null, period('2026-11-22', 'ა'));
  cfg = approve(cfg, period('2026-12-20', 'ბ', 'გ'));
  cfg = approve(cfg, period('2026-12-27', 'დ'));
  assert.deepEqual(cfg.items.map((x) => x.start), ['2026-11-22', '2026-12-27']);
  assert.deepEqual(S.remove(cfg, '2026-11-22').items.map((x) => x.start), ['2026-12-27']);
  for (let i = 0; i < 20; i++) cfg = approve(cfg, period(M.addDays('2027-01-03', 7 * i), 'ე'));
  assert.equal(cfg.items.length, S.MAX_ITEMS);
});

test('რომელი ცხრილი იხსნება: დღევანდელი, თორემ უახლოესი მომავალი, თორემ ბოლო', () => {
  const items = [{ start: '2026-10-01', end: '2026-10-31' }, { start: '2026-12-01', end: '2026-12-31' }, { start: '2027-02-01', end: '2027-02-28' }];
  assert.equal(S.current(items, '2026-12-15').start, '2026-12-01');
  assert.equal(S.current(items, '2026-11-10').start, '2026-12-01');
  assert.equal(S.current(items, '2027-05-01').start, '2027-02-01');
  assert.equal(S.current([], '2026-12-15'), null);
});

test('დალაგების ასლი: სახელები და თარიღები ჯგუფის წაშლის შემდეგაც რჩება, Excel ასლიდანაც იწყობა', () => {
  const groups = [{ id: 'ga', name: 'ჯგუფი ა' }, { id: 'gb', name: 'ჯგუფი ბ' }];
  const cfg = { weekdays: [3], start: '2026-12-16', cycles: 1, mode: 'week', title: 'სათაური' };
  const snap = S.ofCleaning(C.plan(cfg, groups), cfg, (g) => g.name);
  const d = domain.empty();
  domain.settings.update(d, { approvedCleaning: S.put(null, { ...snap, at: '2026-12-20T10:00:00.000Z', by: 'c@x' }) }, ctx());
  const [saved] = d.settings.approvedCleaning.items;
  assert.equal(S.status([saved], snap).state, 'ok', 'შენახვა ასლს არ ცვლის');
  assert.deepEqual(saved.order.map((g) => g.name), ['ჯგუფი ა', 'ჯგუფი ბ']);
  assert.deepEqual(saved.dates.map((x) => x.date), ['2026-12-16', '2026-12-23']);
  assert.match(JSON.stringify(C.sheet(saved, { title: saved.title, notes: saved.notes, label: (g) => g.name })), /ჯგუფი ბ/);
  assert.equal(S.ofCleaning(C.plan({}, groups), {}, (g) => g.name), null);
});

test('შენახვა: შუა კვირის და კვირის ასლი უცვლელად იკითხება; დაზიანებული ამოვარდება; ახალ კრებაში გადადის', () => {
  const d = domain.empty();
  const mid = { start: '2026-12-23', weeks: [W.cleanWeek({ chairman: 'გელა', ministry: [{ min: 4, a: 'ნინო', b: 'მაია' }] })] };
  domain.settings.update(d, { approvedMidweek: S.put(null, { ...S.ofPeriod(W, mid), at: 'x', by: '' }), approvedMeetings: { items: [{ start: 'ცუდი' }, { ...S.ofPeriod(M, period('2026-12-27', 'დათო')), at: '2026-12-20T10:00:00.000Z', by: 'a@x' }] } }, ctx());
  assert.equal(S.status(d.settings.approvedMidweek.items, S.ofPeriod(W, mid)).state, 'ok');
  assert.equal(d.settings.approvedMidweek.items[0].at, '');
  assert.deepEqual(d.settings.approvedMeetings.items.map((x) => x.start), ['2026-12-27']);
  assert.throws(() => domain.settings.update(d, { approvedMeetings: 'x' }, ctx()));
  assert.deepEqual(clone(domain.normalize(clone(d)).settings.approvedMeetings), clone(d.settings.approvedMeetings));
});

test('უფლება: თითო ცხრილს მხოლოდ მისი პასუხისმგებელი ამტკიცებს', () => {
  const d = domain.empty();
  domain.settings.update(d, { roles: [{ id: 'mid', name: 'შუა კვირა', caps: ['midweek'] }], roleOf: { 'mid@x': 'mid' } }, ctx('2026-12-01T10:00:00.000Z'));
  const cur = clone(d);
  const c2 = ctx('2026-12-20T10:00:00.000Z', 'mid@x');
  domain.settings.update(cur, { approvedMidweek: S.put(null, { ...S.ofPeriod(W, { start: '2026-12-23', weeks: [W.cleanWeek({ chairman: 'გელა' })] }), at: c2.now(), by: 'mid@x' }), approvedMeetings: approve(null, period('2026-12-27', 'დათო')) }, c2);
  const { data, rejected } = domain.verifyStep(d, cur, { owner: false, email: 'mid@x' });
  assert.deepEqual(rejected.map((r) => r.id), ['approvedMeetings']);
  assert.equal(data.settings.approvedMidweek.items.length, 1);
  assert.equal(data.settings.approvedMeetings, undefined);
});

test('ორმა სხვადასხვა ცხრილი დაამტკიცა: შერწყმისას ორივე რჩება', () => {
  const base = domain.empty();
  domain.settings.update(base, { approvedMeetings: approve(null, period('2026-11-22', 'ა')) }, ctx('2026-12-01T10:00:00.000Z'));
  const a = clone(base);
  const b = clone(base);
  domain.settings.update(a, { approvedMeetings: approve(a.settings.approvedMeetings, period('2026-12-20', 'ბ')) }, ctx('2026-12-02T10:00:00.000Z'));
  domain.settings.update(b, { approvedMeetings: approve(b.settings.approvedMeetings, period('2027-01-17', 'გ')) }, ctx('2026-12-03T10:00:00.000Z'));
  const merged = domain.merge(base, a, b);
  assert.deepEqual(S.itemsOf((merged.data || merged).settings.approvedMeetings).map((x) => x.start), ['2026-11-22', '2026-12-20', '2027-01-17']);
});

/* ---------- სტენდი ---------- */
let n = 0;
const sctx = (now) => ({ now: () => now, uuid: () => `s-${++n}` });
function standDoc() {
  const doc = stand.empty();
  stand.mirrorMembers(doc, [{ id: 'm1', name: 'ნინო', phone: '555', active: true, gender: 'f' }, { id: 'm2', name: 'გელა', active: true, gender: 'm' }], 'ცენტრი', []);
  const slot = stand.slots.create(doc, { date: '2026-12-24', from: '10:00', to: '11:00', count: 2, who: 'all' }, sctx('2026-12-01T10:00:00.000Z'));
  stand.slots.update(doc, slot.id, { memberIds: ['m1'] }, sctx('2026-12-01T10:01:00.000Z'));
  return { doc, id: slot.id };
}
const DEC = { from: '2026-12-01', to: '2026-12-31' };

test('სტენდი: დამტკიცებული ასლი ცალკეა, ტელეფონის გარეშე; ცვლილება ჩანს; მოხსნა; შერწყმა', () => {
  const { doc, id } = standDoc();
  assert.equal(stand.approvedStatus(doc, DEC).state, 'none');
  stand.approve(doc, DEC, 'st@x', sctx('2026-12-02T10:00:00.000Z'));
  assert.equal(stand.approvedStatus(doc, DEC).state, 'ok');
  assert.ok(!JSON.stringify(doc.approved).includes('555'), 'ტელეფონი ასლში არ ხვდება');
  const back = stand.normalize(clone(doc));
  assert.equal(stand.approvedStatus(back, DEC).state, 'ok', 'წაკითხვა ასლს არ ცვლის');
  stand.slots.update(doc, id, { memberIds: ['m1', 'm2'] }, sctx('2026-12-03T10:00:00.000Z'));
  assert.equal(stand.approvedStatus(doc, DEC).state, 'changed');
  assert.deepEqual(stand.approvedList(doc)[0].slots[0].memberIds, ['m1']);
  assert.match(stand.monthText(stand.approvedList(doc)[0], DEC), /ნინო/);
  assert.match(JSON.stringify(stand.monthSheet(stand.approvedList(doc)[0], DEC)), /ნინო/);
  // სხვა მოწყობილობაზე (ძველი ასლით) შერწყმისას დამტკიცება რჩება, მოხსნა კი იგებს
  const other = stand.empty();
  assert.equal(stand.approvedList(stand.merge(other, doc, { membersFrom: 'remote' })).length, 1);
  const withdrawn = stand.normalize(clone(doc));
  stand.unapprove(withdrawn, 'ap-2026-12-01', sctx('2026-12-04T10:00:00.000Z'));
  assert.equal(stand.approvedList(stand.merge(doc, withdrawn, { membersFrom: 'remote' })).length, 0);
  assert.throws(() => stand.unapprove(withdrawn, 'ap-2026-12-01', sctx('2026-12-04T10:00:00.000Z')));
});

test('სტენდი: გადამკვეთი პერიოდის დამტკიცება ძველს ცვლის; ცარიელი პერიოდი არ მტკიცდება', () => {
  const { doc } = standDoc();
  stand.approve(doc, DEC, 'st@x', sctx('2026-12-02T10:00:00.000Z'));
  stand.approve(doc, { from: '2026-12-21', to: '2027-01-17' }, 'st@x', sctx('2026-12-03T10:00:00.000Z'));
  assert.deepEqual(stand.approvedList(doc).map((x) => x.from), ['2026-12-21']);
  assert.throws(() => stand.approve(doc, { from: '2027-03-01', to: '2027-03-31' }, 'st@x', sctx('2026-12-03T10:00:00.000Z')));
});
