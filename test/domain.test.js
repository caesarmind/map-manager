'use strict';

// გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');

const domain = require('../src/domain');

const ctx = (user = 'a@example.com') =>
  domain.makeCtx({ user, now: () => '2026-09-16T10:00:00.000Z', today: () => '2026-09-16' });

function seed() {
  const data = domain.empty();
  const m = domain.members.create(data, { name: 'ნინო' }, ctx());
  const t = domain.territories.create(data, { number: '1', name: 'ცენტრი' }, ctx());
  return { data, m, t };
}

test('normalize ავსებს ახალ ველებს და პარამეტრებს', () => {
  const d = domain.normalize({ members: [{ id: 'x', name: 'a' }] });
  assert.equal(d.schemaVersion, 2);
  assert.equal(d.rev, 0);
  assert.deepEqual(d.tombstones, []);
  assert.equal(d.settings.defaultMonths, 4);
  assert.equal(d.members.length, 1);
});

test('შექმნა აწერს updatedAt/updatedBy-ს ჩანაწერსაც და მთლიან data-საც', () => {
  const { data, m } = seed();
  assert.equal(m.updatedAt, '2026-09-16T10:00:00.000Z');
  assert.equal(m.updatedBy, 'a@example.com');
  assert.equal(data.updatedBy, 'a@example.com');
});

test('უბნის ნომერი უნიკალურია (რეგისტრის მიუხედავად)', () => {
  const { data } = seed();
  domain.territories.create(data, { number: 'A1' }, ctx());
  assert.throws(() => domain.territories.create(data, { number: 'a1' }, ctx()), /უკვე არსებობს/);
});

test('გაცემა → ვადა ნაგულისხმევად 4 თვე; მეორედ გაცემა იბლოკება; დაბრუნება', () => {
  const { data, m, t } = seed();
  const a = domain.assignments.create(data, { territoryId: t.id, memberId: m.id }, ctx());
  assert.equal(a.assignedAt, '2026-09-16');
  assert.equal(a.dueAt, '2027-01-16');
  assert.throws(() => domain.assignments.create(data, { territoryId: t.id, memberId: m.id }, ctx()), /უკვე გაცემულია/);
  assert.equal(domain.snapshot(data, { today: '2026-09-16' }).territories[0].status, 'assigned');

  domain.assignments.returnTerritory(data, a.id, { notes: 'კარგად' }, ctx());
  assert.equal(a.returnedAt, '2026-09-16');
  assert.equal(a.notes, 'კარგად');
  assert.equal(domain.snapshot(data).territories[0].status, 'available');
});

test('ვადაგადაცილებული და მოახლოებული სტატუსები', () => {
  const { data, m, t } = seed();
  domain.assignments.create(data, { territoryId: t.id, memberId: m.id, assignedAt: '2026-01-01', dueAt: '2026-05-01' }, ctx());
  const t2 = domain.territories.create(data, { number: '2' }, ctx());
  domain.assignments.create(data, { territoryId: t2.id, memberId: m.id, assignedAt: '2026-06-01', dueAt: '2026-09-20' }, ctx());
  const s = domain.snapshot(data, { today: '2026-09-16' });
  assert.equal(s.territories.find((x) => x.number === '1').status, 'overdue');
  assert.equal(s.territories.find((x) => x.number === '2').status, 'dueSoon');
  const r = domain.reminders(data, { today: '2026-09-16' });
  assert.equal(r.overdue.length, 1);
  assert.equal(r.dueSoon.length, 1);
});

test('წევრის წაშლა გაცემული უბნით იბლოკება; წაშლისას ისტორიაში სახელი რჩება და საფლავის ქვა ჩნდება', () => {
  const { data, m, t } = seed();
  const a = domain.assignments.create(data, { territoryId: t.id, memberId: m.id }, ctx());
  assert.throws(() => domain.members.remove(data, m.id, ctx()), /გაცემული უბანი/);
  domain.assignments.returnTerritory(data, a.id, {}, ctx());
  domain.members.remove(data, m.id, ctx('b@example.com'));
  assert.equal(data.members.length, 0);
  assert.deepEqual(data.tombstones, [
    { collection: 'members', id: m.id, deletedAt: '2026-09-16T10:00:00.000Z', deletedBy: 'b@example.com' },
  ]);
  assert.equal(domain.snapshot(data).assignments[0].memberName, 'ნინო');
});

test('უბნის წაშლა ისტორიასაც შლის (საფლავის ქვებით) და შენიშვნებს უბნის გარეშე ტოვებს', () => {
  const { data, m, t } = seed();
  const a = domain.assignments.create(data, { territoryId: t.id, memberId: m.id }, ctx());
  domain.assignments.returnTerritory(data, a.id, {}, ctx());
  const n = domain.notes.create(data, { text: 'x', lat: 42.5, lng: 41.8, territoryId: t.id }, ctx());
  const removed = domain.territories.remove(data, t.id, ctx());
  assert.equal(removed.id, t.id);
  assert.equal(data.territories.length, 0);
  assert.equal(data.assignments.length, 0);
  assert.equal(n.territoryId, null);
  assert.deepEqual(
    data.tombstones.map((x) => x.collection),
    ['assignments', 'territories']
  );
});

test('სურათი: create იღებს image-ს, update — image-ს ან removeImage-ს', () => {
  const { data, t } = seed();
  domain.territories.update(data, t.id, { image: 'img-1.jpg' }, ctx());
  assert.equal(t.image, 'img-1.jpg');
  domain.territories.update(data, t.id, { name: 'x' }, ctx());
  assert.equal(t.image, 'img-1.jpg');
  domain.territories.update(data, t.id, { removeImage: '1' }, ctx());
  assert.equal(t.image, null);
});

test('გეომეტრია: JSON-სტრიქონიც მიიღება, არასწორი — შეცდომაა', () => {
  const { data, t } = seed();
  const poly = { type: 'Polygon', coordinates: [[[41.8, 42.5], [41.9, 42.5], [41.9, 42.6], [41.8, 42.5]]] };
  domain.territories.setGeometry(data, t.id, JSON.stringify(poly), ctx());
  assert.deepEqual(t.geometry, poly);
  domain.territories.setGeometry(data, t.id, null, ctx());
  assert.equal(t.geometry, null);
  assert.throws(() => domain.territories.setGeometry(data, t.id, { type: 'Point' }, ctx()), /არასწორი გეომეტრია/);
});

test('KML-ის საზღვრების იმპორტი არჩეული ინდექსებით', () => {
  const { data } = seed();
  const poly = { type: 'Polygon', coordinates: [[[41.8, 42.5], [41.9, 42.5], [41.9, 42.6], [41.8, 42.5]]] };
  const features = [
    { type: 'Feature', properties: { name: 'ოფაჩხაფუ' }, geometry: poly },
    { type: 'Feature', properties: {}, geometry: poly },
  ];
  const added = domain.congregation.importFeatures(data, features, 'ruka.kml', [1], ctx());
  assert.equal(added.length, 1);
  assert.equal(added[0].name, 'ruka');
  assert.equal(added[0].source, 'ruka.kml');
  assert.throws(() => domain.congregation.importFeatures(data, features, 'ruka.kml', [], ctx()), /მაინც ერთი/);
});

test('პარამეტრების ვალიდაცია', () => {
  const { data } = seed();
  assert.throws(() => domain.settings.update(data, { defaultMonths: 0 }, ctx()), /1–24/);
  const s = domain.settings.update(data, { congregationName: 'ზუგდიდი', warnDays: 7 }, ctx());
  assert.equal(s.warnDays, 7);
  assert.equal(s.signInDays, 7);
  assert.throws(() => domain.settings.update(data, { signInDays: 91 }, ctx()), /0–90/);
  assert.equal(domain.settings.update(data, { signInDays: 0 }, ctx()).signInDays, 0);
  assert.equal(data.settings.congregationName, 'ზუგდიდი');
});

test('იმპორტი აბრუნებს ახალ ნორმალიზებულ ობიექტს', () => {
  assert.throws(() => domain.importData({ members: [] }, ctx()), /ფორმატი/);
  const d = domain.importData({ members: [], territories: [], assignments: [] }, ctx());
  assert.equal(d.updatedBy, 'a@example.com');
  assert.deepEqual(d.tombstones, []);
});

test('რეალური ბაზის snapshot (თუ data/db.json არსებობს)', (t) => {
  let raw;
  try {
    raw = require('../data/db.json');
  } catch (e) {
    return t.skip('data/db.json არ არის');
  }
  const data = domain.normalize(raw);
  const s = domain.snapshot(data, { imageUrl: (id) => `/uploads/${id}` });
  assert.equal(s.territories.length, raw.territories.length);
  assert.ok(s.territories.every((x) => ['available', 'assigned', 'dueSoon', 'overdue'].includes(x.status)));
});

/* ---------------- უბნის ბარათები ---------------- */
const house = (lng, lat, label) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lng, lat] },
  properties: { kind: 'house', label },
});

test('ბარათი: put ქმნის, მეორე put ანახლებს მხოლოდ გადმოცემულ ველებს', () => {
  const { data, t } = seed();
  const c = domain.cards.put(
    data,
    t.id,
    {
      locality: 'ზუგდიდი',
      frame: { lat: 42.5, lng: 41.88, zoom: 17.4, bearing: -30 },
      base: { provider: 'osm', style: 'streets' },
      overlays: [house(41.88, 42.5, '62')],
      qr: { lat: 42.5, lng: 41.88 },
    },
    ctx()
  );
  assert.equal(c.id, t.id);
  assert.equal(c.frame.bearing, 330);
  assert.equal(c.qr.mode, 'gmaps');
  assert.equal(c.overlays.length, 1);
  assert.equal(data.cards.length, 1);
  assert.equal(domain.snapshot(data).territories[0].hasCard, true);

  const c2 = domain.cards.put(data, t.id, { locality: 'კოლხიდა' }, ctx('b@example.com'));
  assert.equal(data.cards.length, 1);
  assert.equal(c2.locality, 'კოლხიდა');
  assert.equal(c2.frame.zoom, 17.4);
  assert.equal(c2.overlays.length, 1);
  assert.equal(c2.updatedBy, 'b@example.com');
});

test('ბარათი: ვალიდაცია — უცნობი უბანი, არასწორი ნახაზი, არასწორი ჩარჩო', () => {
  const { data, t } = seed();
  assert.throws(() => domain.cards.put(data, 'nope', {}, ctx()), /ვერ მოიძებნა/);
  assert.throws(
    () => domain.cards.put(data, t.id, { overlays: [{ type: 'Feature', geometry: { type: 'Point', coordinates: ['x', 1] }, properties: { kind: 'house' } }] }, ctx()),
    /არასწორი გეომეტრია/
  );
  assert.throws(() => domain.cards.put(data, t.id, { overlays: [{ ...house(1, 1), properties: { kind: 'tree' } }] }, ctx()), /უცნობი სახეობა/);
  assert.throws(() => domain.cards.put(data, t.id, { frame: { lat: 1, lng: 2 } }, ctx()), /ჩარჩო/);
  assert.throws(() => domain.cards.put(data, t.id, { qr: { lat: 100, lng: 2 } }, ctx()), /კოორდინატი/);
  assert.equal(data.cards.length, 0);
  // properties-ში მხოლოდ მარტივი მნიშვნელობები რჩება
  const c = domain.cards.put(data, t.id, { overlays: [{ ...house(1, 1), properties: { kind: 'label', text: 'ქუჩა', rotation: -70, nested: { a: 1 } } }] }, ctx());
  assert.deepEqual(c.overlays[0].properties, { kind: 'label', text: 'ქუჩა', rotation: -70 });
});

test('ბარათი: უბნის წაშლა ბარათსაც შლის (საფლავის ქვით), შერწყმა ბარათს უბნის გარეშე აგდებს', () => {
  const { data, t } = seed();
  domain.cards.put(data, t.id, { locality: 'x' }, ctx());
  domain.territories.remove(data, t.id, ctx());
  assert.equal(data.cards.length, 0);
  assert.ok(data.tombstones.some((s) => s.collection === 'cards' && s.id === t.id));

  const base = domain.empty();
  const local = domain.normalize({ ...JSON.parse(JSON.stringify(base)), cards: [{ id: 'orphan', locality: 'y', overlays: [], updatedAt: '2026-09-16T10:00:00.000Z' }] });
  const { data: merged, report } = domain.merge(base, local, base, ctx());
  assert.equal(merged.cards.length, 0);
  assert.equal(report.dropped[0].collection, 'cards');
});

test('პარამეტრები: ბარათის ცენტრი და დასახლება', () => {
  const { data } = seed();
  assert.deepEqual(data.settings.cardCenter, { lat: 42.5088, lng: 41.8709 });
  const s = domain.settings.update(data, { cardCenter: { lat: 42.51, lng: 41.87 }, cardLocality: 'ზუგდიდი' }, ctx());
  assert.deepEqual(s.cardCenter, { lat: 42.51, lng: 41.87 });
  assert.equal(s.cardLocality, 'ზუგდიდი');
  assert.throws(() => domain.settings.update(data, { cardCenter: { lat: 'a' } }, ctx()), /კოორდინატი/);
});

test('როლები: Gmail-ის წერტილები, +ნიშანი და googlemail.com ერთსა და იმავე როლს პოულობს', () => {
  const { data } = seed();
  domain.settings.update(data, { roleOf: { 'g.i.o.r.g.i@gmail.com': 'dispatcher', 'user.one@org.ge': 'dispatcher' } }, ctx());
  assert.deepEqual(domain.capsOf(data.settings, 'giorgi@gmail.com'), ['assign']);
  assert.deepEqual(domain.capsOf(data.settings, 'Giorgi+work@googlemail.com'), ['assign']);
  assert.equal(domain.roleIdOf(data.settings, 'giorgi@gmail.com'), 'dispatcher');
  // არა-Gmail დომენზე წერტილი სხვა მისამართია
  assert.deepEqual(domain.capsOf(data.settings, 'user.one@org.ge'), ['assign']);
  assert.deepEqual(domain.capsOf(data.settings, 'userone@org.ge'), domain.EDITOR_CAPS);
});

test('როლები: მკაცრ რეჟიმში როლის გარეშე — არაფერი; წაშლილი როლის მქონე სრული რედაქტორი არ ხდება', () => {
  const { data } = seed();
  domain.settings.update(data, { roles: [{ id: 'r1', name: 'შენიშვნები', caps: ['map'] }], roleOf: { 'a@gmail.com': 'r1', 'b@gmail.com': 'editor' } }, ctx());
  // ჩვეულებრივ რეჟიმში როლის გარეშე — ყველაფერი
  assert.deepEqual(domain.capsOf(data.settings, 'stranger@gmail.com'), domain.EDITOR_CAPS);
  assert.equal(domain.settings.update(data, { strictRoles: true }, ctx()).strictRoles, true);
  assert.deepEqual(domain.capsOf(data.settings, 'stranger@gmail.com'), []);
  assert.deepEqual(domain.capsOf(data.settings, null), []);
  assert.deepEqual(domain.capsOf(data.settings, 'a@gmail.com'), ['map']);
  assert.deepEqual(domain.capsOf(data.settings, 'B@gmail.com'), domain.EDITOR_CAPS);
  // როლის წაშლა მის მფლობელს სრულ რედაქტორად არ აქცევს: მკაცრ რეჟიმში როლის გარეშე რჩება
  domain.settings.update(data, { roles: [] }, ctx());
  assert.equal(domain.roleIdOf(data.settings, 'a@gmail.com'), null);
  assert.deepEqual(domain.capsOf(data.settings, 'a@gmail.com'), []);
  assert.deepEqual(domain.capsOf(data.settings, 'b@gmail.com'), domain.EDITOR_CAPS);
  // არამკაცრ რეჟიმში ჩანაწერის გარეშე სრული რედაქტორი იქნებოდა — ამიტომ ცალსახად იწერება, რომ ვერაფერს ცვლის
  domain.settings.update(data, { strictRoles: false, roles: [{ id: 'r2', name: 'ბარათები', caps: ['cards'] }], roleOf: { 'a@gmail.com': 'r2' } }, ctx());
  domain.settings.update(data, { roles: [] }, ctx());
  assert.equal(domain.roleIdOf(data.settings, 'a@gmail.com'), domain.NO_ROLE);
  assert.deepEqual(domain.capsOf(data.settings, 'a@gmail.com'), []);
  assert.deepEqual(domain.viewCapsOf(data.settings, 'a@gmail.com'), []);
  // სხვის როლის შეცვლა ამ ნიშანს არ შლის
  domain.settings.update(data, { roleOf: { ...data.settings.roleOf, 'c@gmail.com': 'dispatcher' } }, ctx());
  assert.equal(domain.roleIdOf(data.settings, 'a@gmail.com'), domain.NO_ROLE);
  // მფლობელი წაშლისას სხვა როლს ირჩევს: იმავე მოთხოვნაში მოდის და მოქმედებს
  domain.settings.update(data, { roles: [{ id: 'r3', name: 'რუკა', caps: ['map'] }], roleOf: { 'a@gmail.com': 'r3' } }, ctx());
  domain.settings.update(data, { roles: [], roleOf: { 'a@gmail.com': 'dispatcher' } }, ctx());
  assert.deepEqual(domain.capsOf(data.settings, 'a@gmail.com'), ['assign']);
  // ძველი ფანჯარა როლის წაშლასთან ერთად მასზე მიბმულ ჩანაწერსაც აგზავნის: ჩანაწერი არ ქრება (თორემ სრული რედაქტორი გახდებოდა)
  domain.settings.update(data, { roles: [{ id: 'r4', name: 'რუკა', caps: ['map'] }], roleOf: { 'a@gmail.com': 'r4' } }, ctx());
  domain.settings.update(data, { roles: [], roleOf: { 'a@gmail.com': 'r4', 'c@gmail.com': 'dispatcher' } }, ctx());
  assert.equal(domain.roleIdOf(data.settings, 'a@gmail.com'), domain.NO_ROLE);
  assert.deepEqual(domain.capsOf(data.settings, 'a@gmail.com'), []);
  // როლის id „none“ დაკავებულია
  assert.throws(() => domain.settings.update(data, { roles: [{ id: 'none', name: 'x', caps: ['map'] }] }, ctx()));
  // უცნობი id (დაზიანებული მონაცემი) — არაფერი, არც არამკაცრ რეჟიმში
  assert.deepEqual(domain.capsOf({ roleOf: { 'z@x.ge': 'gone' } }, 'z@x.ge'), []);
  // მზა როლი და კომბინაცია id-დანვე იკითხება, თუნდაც სიაში არ ეწეროს
  assert.deepEqual(domain.capsOf({ roleOf: { 'z@x.ge': 'p-stand' }, strictRoles: true }, 'z@x.ge'), ['stand']);
  assert.deepEqual(domain.capsOf({ roleOf: { 'z@x.ge': 'c-cle-sta' }, strictRoles: true }, 'z@x.ge'), ['stand', 'cleaning']);
  // ძველი მონაცემები (strictRoles-ის გარეშე) — ჩვეულებრივი რეჟიმი
  assert.equal(domain.normalize({}).settings.strictRoles, false);
});

test('წევრის გარეშე (ძველი/იმპორტირებული) ჩანაწერის რედაქტირება წევრს არ ეძებს', () => {
  const { data, t } = seed();
  data.assignments.push({ id: 'old', territoryId: t.id, memberId: null, memberName: 'ძველი', assignedAt: '2025-01-01', dueAt: '2025-05-01', returnedAt: '2025-03-01', notes: '' });
  for (const memberId of ['', 'null']) {
    const a = domain.assignments.update(data, 'old', { memberId, assignedAt: '2025-01-02', dueAt: '2025-05-01', returnedAt: '2025-03-01' }, ctx());
    assert.equal(a.memberId, null);
    assert.equal(a.memberName, 'ძველი');
    assert.equal(a.assignedAt, '2025-01-02');
  }
});

test('normalize: HTML-ში ჩასასმელი ველები მოწმდება (id, ბმულები, ტიპი, თარიღები, რიცხვები)', () => {
  const evil = {
    members: [{ id: '"><img src=x>', name: 'x' }, { id: 'm1', name: 'y' }],
    territories: [{ id: 't1', number: '1', image: 'a"b.jpg' }],
    assignments: [
      { id: 'a1', territoryId: 't1', memberId: 'm1', assignedAt: '1-1-<img>', dueAt: '2026-01-01' },
      { id: 'a2', territoryId: 't1', memberId: 'm1', assignedAt: '2026-01-01', dueAt: '2026-02-01', returnedAt: '<img>' },
    ],
    notes: [{ id: 'n1', type: '"><img>', text: 't', lat: 1, lng: 1, territoryId: '<x>' }],
    settings: { warnDays: '"><img>', defaultMonths: '6', cardCenter: { lat: '<x>', lng: 1 } },
    log: [{ id: 'l1', at: '2026-01-01T00:00:00Z', collection: '<img>' }],
  };
  const d = domain.normalize(evil);
  assert.deepEqual(d.members.map((m) => m.id), ['m1']);
  assert.equal(d.territories[0].image, null);
  assert.deepEqual(d.assignments.map((a) => [a.id, a.returnedAt]), [['a2', null]]);
  assert.deepEqual([d.notes[0].type, d.notes[0].territoryId], ['info', null]);
  assert.deepEqual([d.settings.warnDays, d.settings.defaultMonths], [14, 6]);
  assert.deepEqual(d.settings.cardCenter, domain.DEFAULT_SETTINGS.cardCenter);
  assert.equal(d.log[0].collection, null);
  assert.equal(evil.notes[0].type, '"><img>', 'შემავალი ობიექტი არ იცვლება');
});

test('რუკის ბმული: მხოლოდ http/https, geo: → Google Maps, ძველ უბანზე ცარიელი ველი არ ჩნდება', () => {
  const { data, t } = seed();
  domain.territories.update(data, t.id, { name: 'x' }, ctx());
  assert.equal('mapLink' in t, false);
  assert.throws(() => domain.territories.update(data, t.id, { mapLink: 'javascript:alert(1)' }, ctx()), /http/);
  domain.territories.update(data, t.id, { mapLink: ' https://maps.app.goo.gl/abc ' }, ctx());
  assert.equal(t.mapLink, 'https://maps.app.goo.gl/abc');
  domain.territories.update(data, t.id, { name: 'y' }, ctx());
  assert.equal(t.mapLink, 'https://maps.app.goo.gl/abc');
  domain.territories.update(data, t.id, { mapLink: '' }, ctx());
  assert.equal(t.mapLink, '');
  assert.equal(domain.normalizeMapLink('geo:42.5,41.8'), 'https://maps.google.com/?q=42.5,41.8');
  assert.equal(domain.normalizeMapLink('just text'), null);
  assert.deepEqual(domain.mapLinkPoint('https://maps.google.com/?q=42.508,41.861'), { lat: 42.508, lng: 41.861 });
  assert.deepEqual(domain.mapLinkPoint('https://www.google.com/maps/place/X/@42.51,41.87,17z'), { lat: 42.51, lng: 41.87 });
  assert.equal(domain.mapLinkPoint('https://maps.app.goo.gl/abc'), null);
});

test('snapshot: უბანს ბარათის QR-ის წერტილი მიჰყვება (cardQr)', () => {
  const { data, t } = seed();
  domain.cards.put(data, t.id, { qr: { lat: 42.5, lng: 41.8 } }, ctx());
  const snap = domain.snapshot(data, { imageUrl: () => null });
  assert.deepEqual(snap.territories.find((x) => x.id === t.id).cardQr, { lat: 42.5, lng: 41.8 });
});

test('ბარათი დაკარგულია: ნიშანი თარიღით, მოხსნა, ფორმიდან, ჟურნალი', () => {
  const d = domain.empty();
  const c = ctx();
  const t = domain.territories.create(d, { number: '1' }, c);
  assert.equal(t.cardLostAt, undefined, 'ახალ უბანს ველი არ აქვს');
  domain.territories.setCardLost(d, t.id, true, c);
  assert.match(t.cardLostAt, /^\d{4}-\d{2}-\d{2}$/);
  const first = t.cardLostAt;
  const logs = d.log.length;
  domain.territories.setCardLost(d, t.id, true, c);
  assert.equal(t.cardLostAt, first, 'უკვე მონიშნულის თარიღი არ იცვლება');
  assert.equal(d.log.length, logs, 'უცვლელზე ჟურნალში არაფერი იწერება');
  assert.equal(domain.snapshot(d).territories[0].cardLostAt, first);
  domain.territories.setCardLost(d, t.id, false, c);
  assert.equal(t.cardLostAt, null);
  // ფორმიდან: cardLost '1' / '0'; ველის გარეშე არ იცვლება
  domain.territories.update(d, t.id, { number: '1', cardLost: '1' }, c);
  assert.ok(t.cardLostAt);
  domain.territories.update(d, t.id, { number: '1', name: 'ახალი' }, c);
  assert.ok(t.cardLostAt, 'ველის გარეშე ნიშანი რჩება');
  domain.territories.update(d, t.id, { number: '1', cardLost: '0' }, c);
  assert.equal(t.cardLostAt, null);
  assert.ok(domain.territories.create(d, { number: '2', cardLost: '1' }, c).cardLostAt);
});

test('დასაბეჭდია: ნიშანი თარიღით, დაკარგულთან ერთად არ დგას, ხარვეზის მოგვარებიდან, ჟურნალი', () => {
  const d = domain.empty();
  const c = ctx();
  const t = domain.territories.create(d, { number: '1', cardPrint: '1' }, c);
  assert.match(t.cardPrintAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(domain.territories.create(d, { number: '2' }, c).cardPrintAt, undefined, 'იმპორტით შექმნილს ველი არ აქვს');
  const logs = d.log.length;
  domain.territories.setCardPrint(d, t.id, true, c);
  assert.equal(d.log.length, logs, 'უცვლელზე ჟურნალში არაფერი იწერება');
  // დასაბეჭდია → დაკარგულია → ვერ მოიძებნა → დაიბეჭდა
  domain.territories.setCardLost(d, t.id, true, c);
  assert.ok(t.cardLostAt && !t.cardPrintAt);
  domain.territories.setCardPrint(d, t.id, true, c);
  assert.ok(t.cardPrintAt && !t.cardLostAt);
  assert.deepEqual(d.log.at(-1).changes.map((x) => x.field), ['cardLostAt', 'cardPrintAt']);
  domain.territories.setCardPrint(d, t.id, false, c);
  assert.equal(t.cardPrintAt, null);
  // ხარვეზი მოგვარდა: ბარათი დასაბეჭდია მხოლოდ მაშინ, როცა ასე მიუთითეს
  domain.territories.setIssue(d, t.id, 'აკლია სახლი', c, true);
  assert.equal(t.cardPrintAt, null, 'ხარვეზის ჩაწერა ბარათს არ ცვლის');
  domain.territories.setIssue(d, t.id, '', c);
  assert.equal(t.cardPrintAt, null);
  domain.territories.setIssue(d, t.id, 'აკლია სახლი', c);
  domain.territories.setIssue(d, t.id, '', c, true);
  assert.ok(t.cardPrintAt && !t.issue);
  // ფორმიდან, და არასწორი თარიღი ჩატვირთვისას
  domain.territories.update(d, t.id, { number: '1', cardLost: '0', cardPrint: '0' }, c);
  assert.equal(t.cardPrintAt, null);
  assert.equal(domain.normalize({ ...d, territories: [{ ...t, cardPrintAt: '<img>' }] }).territories[0].cardPrintAt, null);
});

test('მზა როლები პასუხისმგებლობით: ნამდვილი უფლებები, id-ები არ ემთხვევა ჩაშენებულს და ჩვეულებრივ როლად ინახება', () => {
  const data = domain.emptyData ? domain.emptyData() : { settings: {}, members: [], territories: [], assignments: [], journal: [] };
  const ids = new Set(domain.BUILTIN_ROLES.map((r) => r.id));
  for (const p of domain.PRESET_ROLES) {
    assert.ok(!ids.has(p.id), p.id);
    ids.add(p.id);
    assert.ok(p.name && p.caps.length && p.caps.every((c) => domain.CAPS[c]), p.id);
  }
  assert.deepEqual(domain.PRESET_ROLES.find((p) => p.id === 'p-stand').caps, ['stand']);
});

test('„ჩემი საქმე“: არჩევანი ინახება ელფოსტით, უცნობი id-ები იყრება, უფლებებს არ ცვლის და ჟურნალში არ იწერება', () => {
  const data = domain.normalize({ settings: {}, members: [], territories: [], assignments: [] });
  domain.settings.update(data, { focus: { 'Ana.Beridze@gmail.com': ['secretary', 'midweek', 'nope'], bad: ['stand'], 'x@y.z': [] } }, { by: 'ana' });
  assert.deepEqual(data.settings.focus, { 'ana.beridze@gmail.com': ['secretary', 'midweek'], _: ['stand'] }, 'ელფოსტის გარეშე (ლოკალური კრება, დემო) — ერთი საერთო გასაღები');
  assert.deepEqual(domain.focusOf(data.settings, 'demo'), ['stand']);
  assert.deepEqual(domain.focusOf(data.settings, 'anaberidze@gmail.com'), ['secretary', 'midweek'], 'Gmail-ის წერტილები');
  assert.deepEqual(domain.focusOf(data.settings, 'sxva@gmail.com'), []);
  assert.deepEqual(domain.focusCaps(['secretary', 'midweek']).sort(), ['members', 'midweek', 'reports']);
  assert.equal(data.log.filter((l) => l.collection === 'settings').length, 0);
  assert.ok(!domain.ROLE_KEYS.includes('focus'), 'სრული რედაქტორიც თვითონ ირჩევს');
  // ჯგუფის ზედამხედველი: ჯგუფი id-ით, ანგარიშების გვერდი უჩანს
  assert.deepEqual(domain.cleanSettings({ focus: { _: ['group:g2', 'group:', 'group:a b'] } }).focus, { _: ['group:g2'] });
  assert.deepEqual(domain.focusGroups(['midweek', 'group:g2']), ['g2']);
  assert.deepEqual(domain.focusCaps(['group:g2']), ['reports']);
  for (const f of domain.FOCUS) assert.ok(f.caps.every((c) => domain.CAPS[c]), f.id);
});

test('რა უჩანს რედაქტორს: როლის უფლებები ზუსტად; სრული რედაქტორი და როლის გარეშე — ყველაფერი; მკაცრ რეჟიმში — არაფერი', () => {
  const s = { roles: [{ id: 'p-secretary', name: 'მდივანი', caps: ['members', 'reports'] }], roleOf: { 'a@x.ge': 'p-secretary', 'b@x.ge': 'editor', 'c@x.ge': 'dispatcher' } };
  assert.deepEqual(domain.viewCapsOf(s, 'a@x.ge'), ['members', 'reports'], 'განრიგები მენიუში არ უჩანს, თუმცა უფლება აქვს');
  assert.equal(domain.viewCapsOf(s, 'b@x.ge'), null);
  assert.deepEqual(domain.viewCapsOf(s, 'c@x.ge'), ['assign']);
  assert.equal(domain.viewCapsOf(s, 'd@x.ge'), null);
  assert.deepEqual(domain.viewCapsOf({ ...s, strictRoles: true }, 'd@x.ge'), []);
});

test('ხარვეზი აქვს: ტექსტი და თარიღი, შესწორება, მოგვარება, ჟურნალი; გაცემასა და დაბრუნებას არ უშლის', () => {
  const d = domain.empty();
  const c = ctx();
  const t = domain.territories.create(d, { number: '1' }, c);
  const m = domain.members.create(d, { name: 'ნინო' }, c);
  domain.territories.setIssue(d, t.id, '  კორპუსი აკლია ', c);
  assert.equal(t.issue.text, 'კორპუსი აკლია');
  assert.match(t.issue.at, /^\d{4}-\d{2}-\d{2}$/);
  t.issue.at = '2026-01-02';
  const logs = d.log.length;
  domain.territories.setIssue(d, t.id, 'კორპუსი აკლია', c);
  assert.equal(d.log.length, logs, 'უცვლელზე ჟურნალში არაფერი იწერება');
  const a = domain.assignments.create(d, { territoryId: t.id, memberId: m.id }, c);
  assert.equal(domain.snapshot(d).territories[0].issue.text, 'კორპუსი აკლია', 'გაცემულზეც რჩება');
  domain.territories.setIssue(d, t.id, 'ორი კორპუსი აკლია', c);
  assert.deepEqual(t.issue, { text: 'ორი კორპუსი აკლია', at: '2026-01-02' }, 'შესწორებისას თარიღი რჩება');
  domain.assignments.returnTerritory(d, a.id, {}, c);
  assert.ok(t.issue, 'დაბრუნება ნიშანს არ ხსნის');
  domain.territories.update(d, t.id, { number: '1', name: 'ახალი' }, c);
  assert.ok(t.issue, 'უბნის რედაქტირება ნიშანს არ ხსნის');
  domain.territories.setIssue(d, t.id, '', c);
  assert.equal(t.issue, null);
  assert.deepEqual(d.log[d.log.length - 1].changes, [{ field: 'issue', from: 'ორი კორპუსი აკლია', to: '' }]);
  assert.equal(domain.normalize({ territories: [{ ...t, issue: 'ტექსტი' }] }).territories[0].issue, null, 'გაფუჭებული ველი');
});

test('S-13 ფურცლები: ხუთი უბანი სვეტებად, გამოტოვებული ნომერი ადგილს ინარჩუნებს, გრძელი სვეტი გრძელდება', () => {
  const terr = (n) => ({ id: `t${n}`, number: String(n), name: '' });
  const asg = (tid, at, extra = {}) => ({ id: `${tid}-${at}`, territoryId: tid, memberName: 'ა', assignedAt: at, returnedAt: null, createdAt: '', ...extra });
  const territories = [terr(7), terr(1), terr(2), terr('12ა'), terr(5)];
  const list = [asg('t1', '2026-05-01'), asg('t1', '2025-01-01'), asg('t1', '2025-09-01'), asg('gone', '2024-02-02', { territoryNumber: '3' })];
  const p = domain.paperSheets(territories, list, 2);
  assert.deepEqual(p.map((x) => [x.from, x.to, x.part, x.parts]), [['1', '5', 1, 2], ['1', '5', 2, 2], ['6', '7', 1, 1], ['12ა', '12ა', 1, 1]]);
  assert.ok(p.every((x) => x.cols.length === 5));
  assert.deepEqual(p[0].cols.map((c) => c.number), ['1', '2', '3', '4', '5']);
  assert.deepEqual(p[0].cols.map((c) => c.missing), [false, false, false, true, false], 'წაშლილი უბნის ისტორია თავის ნომერზე რჩება');
  assert.deepEqual(p[0].cols[0].list.map((a) => a.assignedAt), ['2025-01-01', '2025-09-01']);
  assert.deepEqual(p[1].cols[0].list.map((a) => a.assignedAt), ['2026-05-01']);
  assert.deepEqual(p[2].cols.map((c) => c.number), ['6', '7', '', '', '']);
  assert.deepEqual(domain.paperSheets([], []), []);
});
