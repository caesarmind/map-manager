'use strict';

/* დაცული შენახვის გასაღებები: src/keys.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../src/keys');

const at = (n) => new Date(Date.UTC(2027, 0, 1, 0, n)).toISOString();
async function setup() {
  const owner = await K.ownerKey();
  const reg = { root: owner.pub, list: {} };
  const add = async (email, n = 0) => {
    const dev = await K.device();
    reg.list[dev.id] = await K.request(dev, { root: owner.pub, email, name: email, at: at(n) });
    return dev;
  };
  const ok = async (id, by, n, approver) => (reg.list[id].ok[by ? by.id : 'root'] = await K.approve(by ? by.signKey : owner.key, owner.pub, id, { at: at(n), approver }));
  const off = async (id, by, n) => (reg.list[id].off[by ? by.id : 'root'] = await K.revoke(by ? by.signKey : owner.key, owner.pub, id, { at: at(n) }));
  const see = async (d) => (await K.trust(reg, owner.pub)).get(d.id);
  return { owner, reg, add, ok, off, see };
}

test('მფლობელი ადასტურებს; დაუდასტურებელს ნდობა არ აქვს', async () => {
  const s = await setup();
  const a = await s.add('a@x.ge');
  const b = await s.add('b@x.ge');
  await s.ok(a.id, null, 1);
  assert.deepEqual([(await s.see(a)).ok, (await s.see(b)).ok], [true, false]);
});

test('დამდასტურებელი სხვასაც ადასტურებს, ჩვეულებრივი მოწყობილობა — მხოლოდ თავისი ელფოსტისას', async () => {
  const s = await setup();
  const elder = await s.add('elder@x.ge');
  const a = await s.add('a@x.ge');
  const a2 = await s.add('a@x.ge');
  const b = await s.add('b@x.ge');
  await s.ok(elder.id, null, 1, true);
  await s.ok(a.id, elder, 2, true);
  await s.ok(a2.id, a, 3);
  await s.ok(b.id, a, 3);
  assert.equal((await s.see(a)).ok, true);
  assert.equal((await s.see(a)).approver, false, 'დამდასტურებელს მხოლოდ მფლობელი ნიშნავს');
  assert.equal((await s.see(a2)).ok, true);
  assert.equal((await s.see(b)).ok, false);
});

test('გაუქმება: მოწყობილობაც და მისი მიცემული დადასტურებაც ძალას კარგავს; მფლობელი თავიდან ადასტურებს', async () => {
  const s = await setup();
  const elder = await s.add('elder@x.ge');
  const a = await s.add('a@x.ge');
  await s.ok(elder.id, null, 1, true);
  await s.ok(a.id, elder, 2);
  await s.off(elder.id, null, 3);
  assert.deepEqual([(await s.see(elder)).off, (await s.see(a)).ok], [true, false]);
  await s.ok(a.id, null, 4);
  assert.equal((await s.see(a)).ok, true);
  await s.ok(elder.id, a, 9);
  assert.equal((await s.see(elder)).ok, false, 'მფლობელის გაუქმებას სხვა ვერ აბრუნებს');
});

test('გაყალბება არ გადის: სხვისი ხელმოწერა, შეცვლილი ელფოსტა, გასაღები, დამდასტურებლის ნიშანი', async () => {
  const s = await setup();
  const evil = await K.ownerKey();
  const a = await s.add('a@x.ge');
  s.reg.list[a.id].ok.root = await K.approve(evil.key, s.owner.pub, a.id, { at: at(1) });
  assert.equal((await s.see(a)).ok, false);
  await s.ok(a.id, null, 1);
  s.reg.list[a.id].ok.root.approver = true;
  assert.equal((await s.see(a)).ok, false);
  await s.ok(a.id, null, 1);
  s.reg.list[a.id].email = 'evil@x.ge';
  assert.equal(await s.see(a), undefined);
  s.reg.list[a.id].email = 'a@x.ge';
  const other = await K.device();
  s.reg.list[a.id].box = other.box;
  assert.equal(await s.see(a), undefined);
  assert.equal((await K.trust(s.reg, evil.pub)).size, 0, 'სხვა მფლობელის გასაღებით არავინაა სანდო');
});

test('ორი დამდასტურებელი ერთმანეთს აუქმებს: შედეგი ყოველთვის ერთნაირია, მფლობელის სიტყვა რჩება', async () => {
  const s = await setup();
  const x = await s.add('x@x.ge');
  const y = await s.add('y@x.ge');
  await s.ok(x.id, null, 1, true);
  await s.ok(y.id, null, 1, true);
  await s.off(x.id, y, 5);
  await s.off(y.id, x, 5);
  assert.deepEqual([(await s.see(x)).ok, (await s.see(y)).ok], [true, true]);
});

test('გაერთიანება არაფერს შლის და სხვა მფლობელის სიას არ იღებს', async () => {
  const s = await setup();
  const a = await s.add('a@x.ge');
  const before = structuredClone(s.reg);
  const b = await s.add('b@x.ge');
  await s.ok(a.id, null, 1);
  const only = { root: s.reg.root, list: { [b.id]: s.reg.list[b.id] } };
  const u = K.union(K.union(before, only), s.reg);
  assert.deepEqual(Object.keys(u.list).sort(), [a.id, b.id].sort());
  assert.ok(u.list[a.id].ok.root);
  assert.ok(K.union(u, before).list[a.id].ok.root, 'ძველი ასლი დადასტურებას არ აქრობს');
  assert.deepEqual(K.union(u, { root: 'x', list: {} }), u);
  assert.equal(K.clean({ root: 'x', list: { bad: { id: 'bad' } } }).list.bad, undefined);
});

test('ძველი ასლი ხელახალ დადასტურებას არ აუქმებს; ყალბი გვიანდელი ნიშანი ნამდვილს არ ცვლის', async () => {
  const s = await setup();
  const a = await s.add('a@x.ge');
  await s.ok(a.id, null, 1);
  const old = structuredClone(s.reg);
  await s.off(a.id, null, 2);
  await s.ok(a.id, null, 3);
  const seen = async (reg) => (await K.trust(reg, s.owner.pub)).get(a.id).ok;
  assert.equal(await seen(K.union(s.reg, old)), true);
  const fake = structuredClone(s.reg);
  fake.list[a.id].ok.root = { at: at(999), approver: true, sig: 'xxxx' };
  assert.equal(await seen(K.union(s.reg, await K.genuine(fake, s.owner.pub))), true);
});

test('რიცხვი: 12 ციფრი, ორივე მხარეს ერთნაირი; სხვა გასაღებზე ან სხვა მფლობელზე სხვა', async () => {
  const s = await setup();
  const a = await s.add('a@x.ge');
  const d = s.reg.list[a.id];
  const n = await K.number(d, s.owner.pub);
  assert.match(n, /^\d{3} \d{3} \d{3} \d{3}$/);
  assert.equal(await K.number(structuredClone(d), s.owner.pub), n);
  assert.notEqual(await K.number({ ...d, sign: (await K.device()).sign }, s.owner.pub), n);
  assert.notEqual(await K.number(d, (await K.ownerKey()).pub), n);
});

test('აღდგენის კოდი: მცირე ასოები, გამოტოვებული ტირე და O/0 გამოდის; ერთი შეცდომა ჩანს', async () => {
  const code = await K.newCode();
  assert.match(code, /^([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/);
  assert.equal(await K.readCode(` ${code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l')} `), code);
  const bad = (code[0] === 'A' ? 'B' : 'A') + code.slice(1);
  let missed = 0;
  for (let i = 0; i < 200; i++) {
    const c = await K.newCode();
    if (await K.readCode((c[0] === 'A' ? 'B' : 'A') + c.slice(1))) missed++;
  }
  assert.ok(missed < 5, `საკონტროლო ნიშნები: ${missed}`);
  assert.equal(await K.readCode(bad.slice(1)), null);
});

test('სარეზერვო ფაილი: მონაცემი, სურათები და მფლობელის გასაღები ბრუნდება; სხვა კოდით ან დაზიანებული — არა', async () => {
  const owner = await K.ownerKey();
  const code = await K.newCode();
  const img = new Uint8Array(100000).map((_, i) => i * 7);
  const file = await K.seal(await K.codeKey(code), { name: 'ვაკე', secret: K.toB64(owner.secret) }, [{ id: 'i1', type: 'image/png', bytes: img }]);
  assert.ok(!Buffer.from(file).includes('ვაკე'));
  const r = await K.open(await K.codeKey(code), file);
  assert.equal(r.meta.name, 'ვაკე');
  assert.deepEqual(r.files[0].bytes, img);
  const key = await K.openOwnerKey(owner.pub, K.fromB64(r.meta.secret));
  assert.ok(key);
  await assert.rejects(K.openOwnerKey((await K.ownerKey()).pub, K.fromB64(r.meta.secret)));
  assert.equal(await K.open(await K.codeKey(await K.newCode()), file), null);
  file[file.length - 1] ^= 1;
  assert.equal(await K.open(await K.codeKey(code), file), null);
});
