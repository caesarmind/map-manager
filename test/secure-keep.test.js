'use strict';

/* დაშიფრული ასლი, რომელიც Drive-ზე რჩება, აღდგენის კოდი და მოკლე რიცხვის შედარება (public/compare.js), ყალბი Drive-ით. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, create, invite, form } = require('../tools/test-devices');

const MONTH = '2026-11';
const JPG = (text) => new File([text], 'x.jpg', { type: 'image/jpeg' });

/** კრება სტენდით, ანგარიშებით (ერთი ჯგუფი) და ერთი სურათით; on — დაშიფვრა უკვე ჩართულია. */
async function congregation({ on = true, people = [], readers = [] } = {}) {
  const W = world();
  const o = await W.device('owner@x.ge');
  o.localStorage.setItem('ubnebi.secure', '1');
  const folder = await create(o, 'ვაკე');
  await o.api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'პირველი' }] });
  const m = await o.api('POST', '/api/members', { name: 'ნინო ბერიძე', groupId: 'g1' });
  const t = await o.api('POST', '/api/territories', form({ number: '1', name: 'ვაჟა', image: JPG('სურათი-ერთი') }));
  await o.ReportsStore.refresh();
  await o.ReportsStore.mutate('g1', (d) => o.Ubnebi.reports.setEntry(d, MONTH, m.id, { shared: true, studies: 3 }));
  await o.ReportsStore.sync(true);
  const standId = await o.StandStore.createFile();
  await setNote(o, 'წესი');
  await o.StandStore.sync();
  await o.api('PUT', '/api/settings', { standFileId: standId, reportsFileId: o.ReportsStore.index.fileId });
  await o.Devices.refresh();
  const code = await o.Devices.prepare();
  await o.Devices.finish(code.slice(-4));
  await o.Sync.push();
  await o.Sync.imagesReady();
  await o.Drive.dailyBackup(o.LocalStore.data, '2027-01-01', { stand: await o.StandStore.copy(), reports: await o.ReportsStore.copy() });
  for (const [email, role] of people) await invite(o, email, role);
  for (const email of readers) await o.Drive.invite(email, 'reader', '');
  const s = { W, o, folder, m, t, standId, code };
  s.file = (id) => W.drive.files.get(id);
  s.byName = (name) => W.file(name);
  s.groupId = () => o.ReportsStore.groups().find((g) => g.id === 'g1').fileId;
  /** რასაც გატეხილი ანგარიში Drive-ზე წაიკითხავს: ყველა ფაილი და ყველა ვერსია. */
  s.leaks = async (what) => {
    const out = [];
    for (const f of W.files()) for (const b of [f.content, ...(f.revisions || []).map((r) => r.blob)]) if (b && b.text && (await b.text()).includes(what)) out.push(f.name);
    return [...new Set(out)];
  };
  s.env = async (id) => JSON.parse(await s.file(id).content.text()).secure;
  s.turnOn = async (opts = { keep: true }) => {
    const r = await o.Secure.turnOn(opts);
    assert.deepEqual([r.status, r.unfinished], ['pushed', undefined]);
  };
  s.all = (...list) => rounds(2, ...list);
  s.member = async (email) => {
    const w = await W.device(email);
    await w.join(folder.id);
    await everything(o);
    await o.Devices.approve(w.Devices.view.me);
    await everything(o);
    await everything(w);
    return w;
  };
  /** ბმულით მოწვეული: კრება არ აქვს. */
  s.byLink = async (email, what) => {
    const w = await W.device(email);
    if (what === 'stand') await w.LocalStore.sync.setStand({ fileId: standId, name: '' });
    else await w.LocalStore.sync.setReports({ fileId: o.ReportsStore.index.fileId, name: '', only: [s.groupId()] });
    return w;
  };
  if (on) await s.turnOn();
  return s;
}
/** როგორც აპში: კრება, სურათები, მერე სტენდი და ანგარიშები. */
async function everything(w) {
  if (!w.Devices.solo()) {
    const r = await w.Sync.pull();
    if (w.LocalStore.meta.dirty && !['locked', 'missed'].includes(r.status)) await w.Sync.push();
    await w.Sync.imagesReady();
  }
  const stand = w.LocalStore.meta.stand || (!w.Devices.solo() && w.LocalStore.standHint());
  if (stand) {
    await w.StandStore.refresh();
    await w.StandStore.sync();
  }
  if (w.LocalStore.meta.reports || w.LocalStore.can('reports') || w.LocalStore.reportsScope()) {
    await w.ReportsStore.refresh();
    await w.ReportsStore.sync(false);
  }
  if (!w.Devices.solo() && w.LocalStore.meta.dirty && w.Devices.view.state === 'ok') await w.Sync.push();
}
async function rounds(n, ...list) {
  for (let i = 0; i < n; i++) for (const w of list) await everything(w);
}
/** სტენდის ერთი ცვლა; შენიშვნა ის ტექსტია, რომლის გზასაც ვუყურებთ. */
const note = (w) => (w.StandStore.doc.slots.find((x) => x.id === 'n1') || {}).notes;
const setNote = (w, v) =>
  w.StandStore.mutate((d) => {
    d.slots = [...d.slots.filter((x) => x.id !== 'n1'), { id: 'n1', date: '2030-01-05', from: '10:00', to: '12:00', who: 'any', count: 2, memberIds: [], notes: v, updatedAt: new Date().toISOString() }];
  });
const studies = (w, id) => {
  const g = w.ReportsStore.groups().find((x) => x.id === 'g1');
  const e = g && g.doc.entries.find((x) => x.memberId === id && x.month === MONTH);
  return e ? e.studies : null;
};
const setStudies = (w, id, n) => w.ReportsStore.mutate('g1', (d) => w.Ubnebi.reports.setEntry(d, MONTH, id, { shared: true, studies: n }));
const images = async (w) => [...(await w.LocalStore.sync.images.keys())].length;

const names = (w) => Array.from(w.LocalStore.data.members, (m) => m.name).sort();
const add = (w, name) => w.api('POST', '/api/members', { name });

test('ასლი რჩება: ყველამ მიიღო, Drive-ზე კი დაშიფრული კრება, სტენდი, ანგარიშები და სურათები მაინც დევს', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  assert.ok((await s.env(s.byName('db.json').id)).lock, 'ერთადერთ მოწყობილობაზეც დევს');
  const g = await s.member('g@x.ge');
  await rounds(3, s.o, g);
  assert.deepEqual([note(g), await images(g)], ['წესი', 1]);
  const ids = [s.byName('db.json').id, s.standId, s.o.ReportsStore.index.fileId, s.groupId()];
  const paper = s.o.Devices.paper().id;
  for (const id of ids) {
    const { lock } = await s.env(id);
    assert.ok(lock && lock.keys[paper], s.file(id).name);
    assert.equal(s.file(id).revisions.length, 1, 'ძველი ვერსიები იშლება');
  }
  for (const what of ['ბერიძე', 'სურათი-ერთი', 'წესი', '"studies":3']) assert.deepEqual(await s.leaks(what), [], what);
  // ერთმანეთის შემდეგ აღარაფერს გადაწერენ
  const rev = () => ids.concat(s.byName('images.pack').id).map((id) => s.file(id).revisions.map((r) => r.id).join());
  const before = rev();
  await rounds(2, s.o, g);
  assert.deepEqual(rev(), before);
});

test('ყველა მოწყობილობა დაიკარგა: Google და ფურცლის კოდი ყველაფერს აბრუნებს, ფაილის გარეშე', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await add(g, 'ბოლო ცვლილება');
  await setNote(g, 'ბოლო წესი');
  await everything(g);
  const n = await s.W.device('owner@x.ge');
  assert.equal((await n.join(s.folder.id)).status, 'locked');
  assert.deepEqual(names(n), []);
  await assert.rejects(n.Devices.recover('AAAA'), /აკრეფილი/);
  await assert.rejects(n.Devices.recover(await n.Ubnebi.keys.newCode()), /ფურცლისა არ არის/);
  assert.equal(n.Devices.view.state, 'wait');
  await n.Devices.recover(s.code.toLowerCase());
  assert.deepEqual([n.Devices.view.state, n.Devices.view.keeper], ['ok', true]);
  await rounds(2, n);
  assert.deepEqual(names(n), ['ბოლო ცვლილება', 'ნინო ბერიძე']);
  assert.deepEqual([note(n), studies(n, s.m.id), await images(n)], ['ბოლო წესი', 3, 1]);
  // აღდგენილი მოწყობილობა სრულფასოვანია: აქვეყნებს და სხვებს ადასტურებს
  await add(n, 'ახალი კომპიუტერიდან');
  await rounds(2, n, g);
  assert.ok(names(g).includes('ახალი კომპიუტერიდან'));
  for (const what of ['ბერიძე', 'ბოლო წესი', 'ახალი კომპიუტერიდან']) assert.deepEqual(await s.leaks(what), [], what);
});

test('დიდხანს გათიშული ტელეფონი ახალს არავის ლოდინის გარეშე იღებს', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await rounds(2, s.o, g, b);
  for (const n of ['ა', 'ბ', 'გ']) {
    await add(s.o, n);
    await rounds(1, s.o, b);
  }
  assert.equal((await g.Sync.pull()).status, 'updated');
  assert.deepEqual(names(g), names(s.o));
});

test('გათიშული მოწყობილობა Drive-ზე დარჩენილ ასლს ვეღარ ხსნის', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await rounds(2, s.o, g, b);
  const id = g.Devices.view.me;
  await s.o.Devices.revoke(id);
  await rounds(2, s.o, b);
  for (const f of [s.byName('db.json').id, s.standId]) assert.equal((await s.env(f)).lock.keys[id], undefined);
  assert.equal((await g.Sync.pull()).status, 'locked');
});

test('არჩევანი იცვლება ორივე მხარეს: „რჩება“ → „მხოლოდ მოწყობილობებზე“ → „რჩება“; დღიური დაშიფრული ასლიც მასზეა დამოკიდებული', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  const daily = async (day) => s.o.Drive.sealedBackup((await s.o.Devices.backup({ stand: await s.o.StandStore.copy() }, { light: true })).blob, day);
  assert.equal(await daily('2027-01-05'), true);
  assert.equal(s.W.files().filter((f) => /^backup-jw-kreba-.*ubnebi$/.test(f.name)).length, 1);
  assert.deepEqual(await s.leaks('ბერიძე'), []);
  const file = s.byName('backup-jw-kreba-2027-01-05.ubnebi');
  const opened = await s.o.Devices.openBackup(new Uint8Array(await file.content.arrayBuffer()), s.code);
  assert.equal(opened.meta.data.members[0].name, 'ნინო ბერიძე');

  await s.turnOn({ keep: false });
  await rounds(3, s.o, g);
  assert.equal(g.Devices.keep(), false);
  for (const f of [s.byName('db.json').id, s.standId]) assert.equal((await s.env(f)).lock, undefined);
  assert.equal(s.W.files().filter((f) => /kreba-/.test(f.name)).length, 0);
  assert.equal(await daily('2027-01-06'), false);

  await s.turnOn();
  await rounds(3, s.o, g);
  assert.equal(g.Devices.keep(), true);
  for (const f of [s.byName('db.json').id, s.standId, s.groupId()]) assert.ok((await s.env(f)).lock.keys[s.o.Devices.paper().id]);
  const n = await s.W.device('owner@x.ge');
  await n.join(s.folder.id);
  await n.Devices.recover(s.code);
  await rounds(2, n);
  assert.deepEqual([names(n), note(n), await images(n)], [['ნინო ბერიძე'], 'წესი', 1]);

  assert.equal((await s.o.Secure.turnOff()).status, 'pushed');
  await rounds(2, s.o, g);
  assert.equal(g.Secure.on, false);
  assert.ok((await s.leaks('ბერიძე')).includes('db.json'));
});

test('ახალი ფურცელი: ძველი კოდი აღარ მოქმედებს, ახალი ხსნის; სიგრძის არჩევანი რჩება', async () => {
  const s = await congregation();
  await s.o.Devices.setDigits(8);
  await everything(s.o);
  const code = await s.o.Devices.prepare();
  await s.o.Devices.finish(code.slice(-4));
  assert.equal((await s.o.Secure.takeOver()).status, 'pushed'); // როგორც აპში (devActions.setup)
  await rounds(3, s.o);
  assert.deepEqual([s.o.Devices.keep(), s.o.Devices.digits()], [true, 8]);
  const n = await s.W.device('owner@x.ge');
  await n.join(s.folder.id);
  await assert.rejects(n.Devices.recover(s.code), /ფურცლისა არ არის/);
  await n.Devices.recover(code);
  await rounds(2, n);
  assert.deepEqual([names(n), note(n)], [['ნინო ბერიძე'], 'წესი']);
});

test('მეთოდის ხელმოწერა: „რჩება“ და ფურცლის გასაღები მფლობელის გარეშე ვერ შეიცვლება', async () => {
  const s = await congregation();
  const K = s.o.Ubnebi.keys;
  const reg = structuredClone(s.o.Devices.who().reg);
  const root = s.o.Devices.root();
  assert.ok((await K.genuine(reg, root)).mode.keep);
  const other = await K.newPaper(await K.codeKey(await K.newCode()), 'x');
  assert.equal((await K.genuine({ ...reg, mode: { ...reg.mode, paper: other } }, root)).mode, undefined);
  const { keep, paper, ...rest } = reg.mode;
  assert.equal((await K.genuine({ ...reg, mode: rest }, root)).mode, undefined);
  assert.equal((await K.genuine({ ...reg, code: { ...reg.code, n: 12 } }, root)).code, undefined);
});

/* ---------- მოკლე რიცხვი ---------- */
async function pair(opts = {}) {
  const s = await congregation({ people: [['g@x.ge', 'editor']], ...opts });
  const g = await s.W.device('g@x.ge');
  g.localStorage.setItem('ubnebi.secure', '1');
  await g.join(s.folder.id);
  await g.Devices.refresh();
  if (g.LocalStore.meta.dirty) await g.Sync.push(); // ღია კრებაში მოთხოვნა თვითონ მონაცემშია
  await everything(s.o);
  await s.o.Devices.refresh();
  return { ...s, g, id: g.Devices.view.me };
}
const swap = async (a, b, n = 4) => {
  let x = null;
  let y = null;
  for (let i = 0; i < n; i++) {
    x = await a.step();
    y = await b.step();
  }
  return [x, y];
};
const props = (s) => s.byName('db.json').appProperties;

test('ნაგულისხმევი რიცხვი ექვსნიშნაა; ორივე ეკრანზე ერთნაირი, ყოველ ჯერზე ახალი; კვალი არ რჩება', async () => {
  const s = await pair();
  assert.equal(s.o.Devices.digits(), 6);
  const b = s.g.Compare.answer();
  const got = [];
  for (let i = 0; i < 2; i++) {
    const a = await s.o.Compare.ask(s.id);
    const [x, y] = await swap(a, b);
    assert.match(x, /^\d{3} \d{3}$/);
    assert.equal(y.number, x);
    got.push(x);
    for (const v of Object.values(props(s))) assert.ok(v.length + 2 <= 124, 'Drive-ის ზღვარი');
    await a.close();
    assert.deepEqual([props(s).va, props(s).vd], [undefined, undefined]);
    assert.equal((await b.step()).done, true);
  }
  assert.notEqual(got[0], got[1]);
  await s.o.Devices.approve(s.id);
  await rounds(2, s.o, s.g);
  assert.deepEqual(names(s.g), ['ნინო ბერიძე']);
});

test('ღია კრებაშიც მუშაობს და არც ფაილის ვერსიას ქმნის, არც ზედმეტ ჩამოტვირთვას', async () => {
  const s = await pair({ on: false });
  await rounds(2, s.o);
  const revs = s.byName('db.json').revisions.length;
  const [x, y] = await swap(await s.o.Compare.ask(s.id), s.g.Compare.answer());
  assert.ok(x);
  assert.equal(y.number, x);
  assert.equal(s.byName('db.json').revisions.length, revs);
  assert.equal((await s.o.Sync.pull()).status, 'current');
});

test('8 ციფრი; 12-ზე გაცვლა საჭირო არ არის', async () => {
  const s = await pair();
  await s.o.Devices.setDigits(8);
  const [x, y] = await swap(await s.o.Compare.ask(s.id), s.g.Compare.answer());
  assert.match(x, /^\d{4} \d{4}$/);
  assert.equal(y.number, x);
  await s.o.Devices.setDigits(12);
  await assert.rejects(s.o.Compare.ask(s.id));
  await everything(s.o);
  await s.g.Sync.pull();
  assert.equal(s.g.Devices.digits(), 12);
  assert.equal(await s.o.Devices.number(s.id), await s.g.Devices.number());
});

test('შუაში ჩამდგარი: თავის გასაღებს შეაპარებს, მაგრამ რიცხვები სხვადასხვაა; გახსნილ ლუქს მოწყობილობა არ პასუხობს', async () => {
  const s = await pair();
  const K = s.o.Ubnebi.keys;
  const thief = await s.W.device('g@x.ge');
  await thief.join(s.folder.id);
  await everything(s.o);
  const evil = thief.Devices.view.me;
  // მფლობელი ქურდის მოწყობილობას ამოწმებს, ქურდი კი ნამდვილ ტელეფონს თავის ლუქს უგზავნის
  const a = await s.o.Compare.ask(evil);
  const [atOwner] = await swap(a, thief.Compare.answer());
  const phone = s.g.Compare.answer();
  const d = s.g.Devices.entry();
  const root = s.g.Devices.root();
  const mine = K.nonce();
  const seal = await K.sasCommit(d, root, 6, mine);
  const put = (va) => s.o.Drive.db.props({ va, vd: null });
  await put(`6.${s.id.slice(0, 16)}.${seal}.${mine}`);
  assert.equal((await phone.step()).number, null, 'ლუქი უკვე გახსნილია');
  assert.equal(props(s).vd, undefined);
  await put(`6.${s.id.slice(0, 16)}.${seal}`);
  await phone.step();
  await s.o.Drive.db.props({ va: `6.${s.id.slice(0, 16)}.${seal}.${K.nonce()}` });
  assert.equal((await phone.step()).number, null, 'სხვა ნაწილი ლუქს არ ემთხვევა');
  await s.o.Drive.db.props({ va: `6.${s.id.slice(0, 16)}.${seal}.${mine}` });
  const { number } = await phone.step();
  assert.match(number, /^\d{3} \d{3}$/);
  assert.notEqual(number, atOwner);
});

test('მოწყობილობა თავისით მხოლოდ ხუთ გაცვლას პასუხობს, მერე ადამიანმა უნდა მოითხოვოს', async () => {
  const s = await pair();
  const b = s.g.Compare.answer();
  for (let i = 0; i < 5; i++) {
    const a = await s.o.Compare.ask(s.id);
    assert.ok((await swap(a, b, 3))[1].number);
    await a.close();
  }
  const a = await s.o.Compare.ask(s.id);
  assert.equal((await swap(a, b, 3))[1].full, true);
  assert.equal(await a.step(), null);
  b.again();
  const [x, y] = await swap(a, b, 3);
  assert.equal(y.number, x);
  assert.ok(x);
});

test('მხოლოდ სტენდზე მოწვეული: რიცხვი სტენდის ფაილით იცვლება', async () => {
  const s = await congregation();
  await s.o.Drive.stand.invite(s.standId, 'st@x.ge', '');
  const w = await s.byLink('st@x.ge', 'stand');
  await everything(w);
  await everything(s.o);
  const x = s.o.Devices.view.items.find((d) => d.solo);
  assert.ok(x);
  const [a, b] = await swap(await s.o.Compare.ask(x.id), w.Compare.answer(), 5);
  assert.match(a, /^\d{3} \d{3}$/);
  assert.equal(b.number, a);
});
