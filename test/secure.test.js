'use strict';

/* დაშიფრული ასლი: src/secure.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../src/keys');
const S = require('../src/secure');
const domain = require('../src/domain');

let n = 0;
const at = () => new Date(Date.UTC(2027, 0, 1) + ++n * 1000).toISOString();
const copyOf = (x) => structuredClone(x);
const base0 = (roleOf = {}) => {
  const d = domain.normalize({ settings: { roleOf }, members: [{ id: 'm1', name: 'ნინო' }], territories: [{ id: 't1', number: '1', name: 'ძველი' }] });
  return { ...d, rev: 1, wid: 'w1', wids: ['w1'] };
};
async function setup(people) {
  const owner = await K.ownerKey();
  const reg = { root: owner.pub, mode: await K.mode(owner.key, owner.pub, { on: true, owner: 'o@x.ge', at: at() }), list: {} };
  const dev = {};
  for (const email of ['o@x.ge', ...people]) {
    const d = (dev[email] = await K.device());
    reg.list[d.id] = await K.request(d, { root: owner.pub, email, name: 'x', at: at() });
    reg.list[d.id].ok.root = await K.approve(owner.key, owner.pub, d.id, { at: at() });
  }
  const who = async () => ({ root: owner.pub, reg, trust: await K.trust(reg, owner.pub) });
  const next = async (prev, email, wid, change) => {
    const data = copyOf(prev.data);
    change(data);
    data.rev = prev.data.rev + 1;
    data.wid = wid;
    data.wids = [wid, ...prev.data.wids];
    const copy = await S.make({ dev: dev[email], root: owner.pub, data: domain.normalize(data), base: prev.data, trail: prev.trail, at: at() });
    return { copy, stamp: copy.stamp, ...(await S.read(copy)) };
  };
  return { owner, reg, dev, who, next };
}

test('განსხვავება და უკან დადება ზუსტია', () => {
  const a = base0({ 'a@x.ge': 'editor' });
  const b = domain.normalize({ ...a, members: [{ id: 'm2', name: 'გია' }], settings: { ...a.settings, warnDays: 3 }, tombstones: [{ collection: 'members', id: 'm1', deletedAt: at() }] });
  assert.deepEqual(S.apply(a, JSON.parse(JSON.stringify(S.diff(a, b)))), { ...b });
  assert.deepEqual(S.diff(a, a), { set: {}, del: {} });
});

test('ჩაკეტილს მხოლოდ მიმღები ხსნის; შეცვლილი ან სხვისი არ იხსნება', async () => {
  const [a, b, c] = [await K.device(), await K.device(), await K.device()];
  const l = await K.lock('ნინო ბერიძე', [a, b], 'w1');
  assert.equal(await K.unlock(l, a, 'w1'), 'ნინო ბერიძე');
  assert.equal(await K.unlock(l, b, 'w1'), 'ნინო ბერიძე');
  assert.equal(await K.unlock(l, c, 'w1'), null);
  assert.equal(await K.unlock({ ...l, keys: { [c.id]: l.keys[a.id] } }, c, 'w1'), null);
  assert.equal(await K.unlock(l, a, 'w2'), null);
});

test('ხელმოწერა: უცხო მოწყობილობის, გათიშულის ან შეცვლილი ასლი არ გადის', async () => {
  const s = await setup(['e@x.ge']);
  const v = await s.next({ data: base0({ 'e@x.ge': 'editor' }), trail: [] }, 'e@x.ge', 'w2', (d) => (d.members[0].name = 'ახალი'));
  assert.equal(await S.stampOk(v.stamp, await s.who()), true);
  assert.equal(await S.stampOk({ ...v.stamp, rev: 9 }, await s.who()), false);
  assert.equal(await S.read({ stamp: v.stamp, body: v.copy.body.replace('ახალი', 'ყალბი') }), null);
  const evil = await K.device();
  const d = { ...v.data, wid: 'w3' };
  const forged = await S.make({ dev: evil, root: s.owner.pub, data: d, base: v.data, trail: [], at: at() });
  assert.equal(await S.stampOk(forged.stamp, await s.who()), false);
  s.reg.list[s.dev['e@x.ge'].id].off.root = await K.revoke(s.owner.key, s.owner.pub, s.dev['e@x.ge'].id, { at: at() });
  assert.equal(await S.stampOk(v.stamp, await s.who()), false);
});

test('ჯაჭვი: ყველას მხოლოდ თავისი ცვლილება ეკითხება', async () => {
  const s = await setup(['e@x.ge', 'd@x.ge']);
  const b = base0({ 'e@x.ge': 'editor', 'd@x.ge': 'dispatcher' });
  // რედაქტორი უბანს ცვლის, მერე გამცემი აქვეყნებს: რედაქტორის ცვლილება გამცემს არ უნდა მიეწეროს
  const v2 = await s.next({ data: b, trail: [] }, 'e@x.ge', 'w2', (d) => (d.territories[0].name = 'ახალი'));
  const v3 = await s.next(v2, 'd@x.ge', 'w3', (d) => {
    d.members[0].name = 'არ შეუძლია';
    d.settings.roleOf['d@x.ge'] = 'editor';
  });
  const r = await S.verify(v3, [b], await s.who());
  assert.equal(r.data.territories[0].name, 'ახალი');
  assert.equal(r.data.members[0].name, 'ნინო');
  assert.equal(r.data.settings.roleOf['d@x.ge'], 'dispatcher');
  assert.deepEqual(r.rejected.map((x) => x.by), ['d@x.ge', 'd@x.ge']);
  assert.deepEqual([r.data.rev, r.data.wid], [3, 'w3']);
});

test('ავტორი სხვის სახელით ვერაფერს გაატარებს: ჯაჭვს გარეთ შეცვლილი მონაცემი არ მიიღება', async () => {
  const s = await setup(['e@x.ge', 'd@x.ge']);
  const b = base0({ 'e@x.ge': 'editor', 'd@x.ge': 'dispatcher' });
  const v2 = await s.next({ data: b, trail: [] }, 'e@x.ge', 'w2', () => {});
  const v3 = await s.next(v2, 'd@x.ge', 'w3', () => {});
  v3.data.members[0].name = 'ჩუმად'; // ცვლილებების სიაში არ წერია
  assert.equal((await S.verify(v3, [b], await s.who())).data.members[0].name, 'ნინო');
});

test('ჯაჭვი ჩვენამდე ვერ მოდის: მონაცემი მიიღება, როლები — არა; მფლობელის ასლი მთლიანად მიიღება', async () => {
  const s = await setup(['e@x.ge']);
  const b = base0({ 'e@x.ge': 'editor' });
  const old = { ...copyOf(b), wid: 'w0' };
  const v2 = await s.next({ data: b, trail: [] }, 'e@x.ge', 'w2', (d) => {
    d.members[0].name = 'ახალი';
    d.settings.strictRoles = true;
  });
  const r = await S.verify(v2, [old], await s.who());
  assert.deepEqual([r.unverified, r.data.members[0].name, r.data.settings.strictRoles], ['held', 'ახალი', false]);
  const v3 = await s.next(v2, 'o@x.ge', 'w3', () => {});
  const o = await S.verify(v3, [old], await s.who());
  assert.deepEqual([o.unverified, o.data.settings.strictRoles], [undefined, true]);
});

test('დამდასტურებელი თავის მოწყობილობას მფლობელად ვერ აქცევს; მფლობელი თავისას ადასტურებს', async () => {
  const s = await setup(['elder@x.ge']);
  const elder = s.dev['elder@x.ge'];
  s.reg.list[elder.id].ok.root = await K.approve(s.owner.key, s.owner.pub, elder.id, { approver: true, at: at() });
  const add = async (by) => {
    const d = await K.device();
    s.reg.list[d.id] = await K.request(d, { root: s.owner.pub, email: 'o@x.ge', name: 'x', at: at() });
    s.reg.list[d.id].ok[by.id] = await K.approve(by.signKey, s.owner.pub, d.id, { at: at() });
    const w = await s.who();
    return [w.trust.get(d.id).ok, K.ownerDevice(w.reg, w.trust, d.id)];
  };
  assert.deepEqual(await add(elder), [true, false]);
  assert.deepEqual(await add(s.dev['o@x.ge']), [true, true]);
});

test('მეთოდის ნიშანი: ყალბი არ გადის, გვიანდელი ნამდვილი იგებს', async () => {
  const s = await setup([]);
  const evil = await K.ownerKey();
  const off = await K.mode(evil.key, s.owner.pub, { on: false, owner: 'o@x.ge', at: at() });
  assert.equal((await K.genuine({ ...s.reg, mode: off }, s.owner.pub)).mode, undefined);
  const real = await K.mode(s.owner.key, s.owner.pub, { on: false, owner: 'o@x.ge', at: at() });
  assert.equal(K.union({ ...s.reg, mode: real }, s.reg).mode.on, false);
});
