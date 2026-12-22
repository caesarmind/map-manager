'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Readable } = require('stream');
const S = require('../public/share-core.js');
const api = require('../api/share.js');

const DATA = {
  schemaVersion: 1,
  rev: 5,
  updatedAt: '2026-12-01T10:00:00Z',
  updatedBy: 'owner@gmail.com',
  settings: { congregationName: 'ზუგდიდი', warnDays: 14, defaultMonths: 4, roleOf: { 'a@gmail.com': 'editor' }, strictRoles: true },
  members: [{ id: 'm1', name: 'ნიკა', phone: '555 12 34 56', email: 'nika@gmail.com', notes: 'პირადი', active: true }],
  territories: [{ id: 't1', number: '1', name: 'ცენტრი', image: 'img1', geometry: { type: 'Polygon', coordinates: [] } }],
  assignments: [{ id: 'a1', territoryId: 't1', memberId: 'm1', memberName: 'ნიკა', assignedAt: '2026-11-01', dueAt: '2027-03-01', notes: 'შენიშვნა', updatedBy: 'x@gmail.com' }],
  notes: [{ id: 'n1', text: 'ძაღლი', resolvedAt: null, updatedBy: 'elder@gmail.com' }, { id: 'n2', text: 'ძველი', resolvedAt: '2026-01-01' }],
  congregation: [{ id: 'c1', name: 'ზუგდიდი', notes: 'შიდა შენიშვნა', geometry: { type: 'Polygon', coordinates: [] }, updatedBy: 'elder2@gmail.com' }],
  cards: [{ id: 't1', frame: {} }],
  images: [{ id: 'img1' }],
  tombstones: {},
};

test('ასლში არ მიდის ტელეფონი, ელფოსტა, როლები, სურათები, „ვინ შეცვალა“', () => {
  const p = S.buildPayload(DATA, { expiresAt: '2027-01-01T00:00:00Z', now: '2026-12-15T00:00:00Z' });
  const text = JSON.stringify(p);
  for (const bad of ['555 12 34', '@gmail.com', 'roleOf', 'strictRoles', 'img1', 'პირადი', 'შენიშვნა', 'ძველი', 'frame', 'elder', 'შიდა შენიშვნა', 'updatedBy']) assert.ok(!text.includes(bad), bad);
  assert.equal(p.data.members[0].name, 'ნიკა');
  assert.equal(p.data.territories[0].number, '1');
  assert.equal(p.data.assignments[0].dueAt, '2027-03-01');
  assert.equal(p.data.settings.congregationName, 'ზუგდიდი');
});

test('დაშიფვრა/გაშიფვრა; სხვა გასაღებით — შეცდომა; ბაიტებში ღია ტექსტი არ ჩანს', async () => {
  const p = S.buildPayload(DATA, { expiresAt: '2027-01-01T00:00:00Z' });
  const { bytes, key } = await S.encrypt(p);
  assert.ok(!Buffer.from(bytes).toString('utf8').includes('ნიკა'));
  const plain = JSON.parse(JSON.stringify(p));
  assert.deepEqual(await S.decrypt(bytes, key), plain);
  const other = S.b64url(new Uint8Array(32));
  await assert.rejects(S.decrypt(bytes, other), /დაზიანებულია/);
  assert.deepEqual(await S.decrypt(S.fromB64url(S.b64url(bytes)), key), plain);
});

test('ბმულის # ნაწილი და ვადა', () => {
  const l = { store: 'w', id: 'abc_DEF-123456789012', key: 'k-ey_', expiresAt: '2027-01-01T00:00:00.000Z' };
  assert.deepEqual(S.parseHash(`#${S.makeHash(l)}`), l);
  assert.equal(S.parseHash('#s=x&i=1&k=2&e=3'), null);
  assert.equal(S.parseHash(''), null);
  assert.ok(S.expired('2020-01-01T00:00:00Z'));
  assert.ok(!S.expired('2999-01-01T00:00:00Z'));
  const now = Date.parse('2026-12-15T00:00:00Z');
  assert.equal(S.expiryFor(7, now), '2026-12-22T00:00:00.000Z');
  assert.equal(S.expiryFor(999, now), new Date(now + 30 * 86400000).toISOString());
});

/** api/share.js ჰენდლერის გამოძახება Node-ის http-ის გარეშე. */
function call(handler, { method, url, body, headers }) {
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  Object.assign(req, { method, url, headers: headers || {}, socket: { remoteAddress: '1.2.3.4' } });
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v;
      },
      end(s) {
        resolve({ status: this.statusCode, body: s ? JSON.parse(s) : null });
      },
    };
    handler(req, res);
  });
}

test('/api/share: შენახვა, წაკითხვა, ვადა, გაუქმება მხოლოდ მფლობელის გასაღებით', async () => {
  let now = Date.parse('2026-12-15T00:00:00Z');
  const clock = () => now;
  const h = api.createHandler(api.memoryKv(clock), { now: clock });
  const expiresAt = new Date(now + 7 * 86400000).toISOString();
  const ownerKey = 'o'.repeat(32);

  let r = await call(h, { method: 'POST', url: '/api/share', body: { data: 'QUJD', expiresAt, ownerKey } });
  assert.equal(r.status, 200);
  const id = r.body.id;
  r = await call(h, { method: 'GET', url: `/api/share?id=${id}` });
  assert.deepEqual(r.body, { data: 'QUJD', expiresAt });

  r = await call(h, { method: 'DELETE', url: `/api/share?id=${id}`, headers: { 'x-owner-key': 'wrong-key-wrong-key' } });
  assert.equal(r.status, 403);

  now += 7 * 86400000 + 1000; // ვადა გავიდა — საცავიდანაც ქრება
  r = await call(h, { method: 'GET', url: `/api/share?id=${id}` });
  assert.equal(r.status, 404);

  now = Date.parse('2026-12-15T00:00:00Z');
  r = await call(h, { method: 'POST', url: '/api/share', body: { data: 'QUJD', expiresAt, ownerKey } });
  r = await call(h, { method: 'DELETE', url: `/api/share?id=${r.body.id}`, headers: { 'x-owner-key': ownerKey } });
  assert.equal(r.status, 204);
});

test('/api/share: ცუდი მოთხოვნები', async () => {
  const now = Date.parse('2026-12-15T00:00:00Z');
  const h = api.createHandler(api.memoryKv(() => now), { now: () => now });
  const ownerKey = 'o'.repeat(32);
  const far = new Date(now + 40 * 86400000).toISOString();
  const ok = new Date(now + 86400000).toISOString();
  assert.equal((await call(h, { method: 'POST', url: '/api/share', body: { data: 'QUJD', expiresAt: far, ownerKey } })).status, 400);
  assert.equal((await call(h, { method: 'POST', url: '/api/share', body: { data: 'not base64!', expiresAt: ok, ownerKey } })).status, 400);
  assert.equal((await call(h, { method: 'POST', url: '/api/share', body: { data: 'QUJD', expiresAt: ok } })).status, 400);
  assert.equal((await call(h, { method: 'GET', url: '/api/share?id=../x' })).status, 404);
  assert.equal((await call(h, { method: 'PUT', url: '/api/share' })).status, 405);
  assert.equal((await call(api.createHandler(() => null), { method: 'GET', url: '/api/share?id=x' })).status, 503);
});

test('/api/share: ზომის ზღვარი და დღიური ბაიტების ზღვარი ყველა IP-ზე ერთად', async () => {
  let now = Date.parse('2026-12-15T10:00:00Z');
  const h = api.createHandler(api.memoryKv(() => now), { now: () => now, dailyBytes: 10 });
  const ownerKey = 'o'.repeat(32);
  const ok = () => new Date(now + 86400000).toISOString();
  const post = (data, ip) => call(h, { method: 'POST', url: '/api/share', body: { data, expiresAt: ok(), ownerKey }, headers: { 'x-real-ip': ip } });
  assert.equal((await post('A'.repeat(api.MAX_BYTES + 1), '9.9.9.9')).status, 413);
  assert.equal((await post('QUJDQUJD', '1.1.1.1')).status, 200);
  assert.equal((await post('QUJD', '2.2.2.2')).status, 429, 'სხვა IP-დანაც: დღის ბიუჯეტი ამოიწურა');
  now += 86400000; // ახალი დღე
  assert.equal((await post('QUJD', '3.3.3.3')).status, 200);
});

test('ბმულის ასლში უბნის აღწერა, შენიშვნები და უბნის გარეშე მაუწყებლები არ შედის', () => {
  const p = S.buildPayload(
    {
      ...DATA,
      members: [...DATA.members, { id: 'm9', name: 'არასდროს', active: false }],
      territories: [{ ...DATA.territories[0], description: 'კორპუსი 4', notes: 'ბინა 12 არ მივიდეთ' }],
    },
    { expiresAt: '2027-01-01T00:00:00Z' }
  );
  const text = JSON.stringify(p);
  for (const bad of ['კორპუსი 4', 'ბინა 12', 'ძაღლი', 'არასდროს']) assert.ok(!text.includes(bad), bad);
  assert.deepEqual(p.data.members.map((m) => m.id), ['m1']);
});
