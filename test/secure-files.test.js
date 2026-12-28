'use strict';

/* დაშიფრული სტენდი, ანგარიშები და სურათები (public/secure-files.js, public/secure-pack.js), მნახველი და მეთოდის შეცვლა, ყალბი Drive-ით. */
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
  s.turnOn = async () => {
    const r = await o.Secure.turnOn();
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

test('ჩართვის მერე Drive-ზე ღია აღარაფერია: არც სტენდი, არც ანგარიშები, არც სურათები, არც დღიური ასლები', async () => {
  const s = await congregation({ on: false });
  assert.ok((await s.leaks('ბერიძე')).length >= 4);
  assert.deepEqual(await s.leaks('სურათი-ერთი'), ['images.pack']);
  await s.turnOn();
  for (const what of ['ბერიძე', 'სურათი-ერთი', 'წესი', '"studies":3']) assert.deepEqual(await s.leaks(what), [], what);
  assert.equal(s.W.files().filter((f) => /^(db|stand|reports)-\d/.test(f.name)).length, 0);
  assert.equal(await s.o.Drive.dailyBackup(s.o.LocalStore.data, '2027-01-02', null), false);
  await rounds(2, s.o);
  assert.deepEqual([note(s.o), studies(s.o, s.m.id)], ['წესი', 3]);
});

test('სტენდი და სურათები დადასტურებულ მოწყობილობასთან მიდის, ცვლილება ორივე მხარეს მოძრაობს, ასლი მერე იშლება', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  assert.equal(note(g), 'წესი');
  assert.equal(await images(g), 1);
  await setNote(g, 'ახალი წესი');
  await everything(g);
  assert.deepEqual(await s.leaks('ახალი წესი'), []);
  await rounds(2, s.o, g);
  assert.equal(note(s.o), 'ახალი წესი');
  assert.equal((await s.env(s.standId)).lock, undefined, 'ორივემ მიიღო');
  assert.equal(s.file(s.standId).revisions.length, 1);
  const pack = await s.byName('images.pack').content.text();
  assert.ok(pack.includes('"ids"') && !pack.includes('"lock"'), 'სურათებიც წაიშალა');
});

test('ანგარიშებს მხოლოდ ის იღებს, ვისაც ეკუთვნის: მდივანი კი, სხვა რედაქტორი არა', async () => {
  const s = await congregation({ people: [['sec@x.ge', 'p-secretary'], ['t@x.ge', 'p-territory']] });
  const sec = await s.member('sec@x.ge');
  const t = await s.member('t@x.ge');
  await rounds(2, s.o, sec, t);
  assert.equal(studies(sec, s.m.id), 3);
  const keys = async () => Object.keys(((await s.env(s.groupId())).lock || {}).keys || {});
  await setStudies(sec, s.m.id, 5);
  await everything(sec);
  assert.ok(!(await keys()).includes(t.Devices.view.me));
  await rounds(1, s.o);
  assert.equal(studies(s.o, s.m.id), 5);
  await setStudies(s.o, s.m.id, 6);
  await everything(s.o);
  assert.ok((await keys()).includes(sec.Devices.view.me));
  assert.ok(!(await keys()).includes(t.Devices.view.me));
  await rounds(1, sec);
  assert.equal(studies(sec, s.m.id), 6);
});

test('ბმულით მოწვეული: მოთხოვნა ფაილის თავით მოდის, დადასტურების მერე მხოლოდ თავის ფაილს კითხულობს', async () => {
  const s = await congregation();
  await s.o.Drive.stand.invite(s.standId, 'st@x.ge', '');
  const w = await s.byLink('st@x.ge', 'stand');
  await everything(w);
  assert.equal(w.Devices.view.state, 'wait');
  assert.equal(w.StandStore.state.wait, 'wait');
  assert.notEqual(note(w), 'წესი');
  await everything(s.o);
  const req = s.o.Devices.view.items.find((x) => x.email === 'st@x.ge');
  assert.deepEqual([req.state, req.solo], ['wait', true]);
  assert.equal(await s.o.Devices.number(req.id), await w.Devices.number());
  await s.o.Devices.approve(req.id);
  await rounds(1, s.o);
  assert.ok(!Object.keys((JSON.parse(await s.byName('db.json').content.text()).secure.lock || {}).keys || {}).includes(req.id), 'კრების ასლი მას არ ეგზავნება');
  await rounds(2, w, s.o);
  assert.equal(w.Devices.view.state, 'ok');
  assert.equal(note(w), 'წესი');
  await setNote(w, 'სტენდიდან');
  await everything(w);
  await rounds(1, s.o);
  assert.equal(note(s.o), 'სტენდიდან');
  // გათიშულს ახალი ასლი აღარ მიუვა
  await s.o.Devices.revoke(req.id);
  await setNote(s.o, 'მის მერე');
  await everything(s.o);
  await everything(w);
  assert.equal(w.Devices.view.state, 'revoked');
  assert.equal(note(w), 'სტენდიდან');
  assert.deepEqual(await s.leaks('მის მერე'), []);
});

test('ჯგუფის ანგარიშებზე ბმულით მოწვეული თავის ჯგუფს ავსებს', async () => {
  const s = await congregation();
  await s.o.Drive.reports.share(s.o.ReportsStore.index.fileId, 'ov@x.ge', 'reader', false);
  await s.o.Drive.reports.share(s.groupId(), 'ov@x.ge', 'writer', false);
  const w = await s.byLink('ov@x.ge', 'reports');
  await everything(w);
  await everything(s.o);
  const req = s.o.Devices.view.items.find((x) => x.email === 'ov@x.ge');
  await s.o.Devices.approve(req.id);
  s.o.SecureFiles.welcome([req.id]);
  await rounds(2, s.o, w);
  assert.equal(studies(w, s.m.id), 3);
  await setStudies(w, s.m.id, 8);
  await rounds(1, w, s.o);
  assert.equal(studies(s.o, s.m.id), 8);
});

test('ვადაგასული ასლი: ვინც ვერ მოასწრო, ითხოვს და იღებს; მისი ცვლილება არ იკარგება', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  await setNote(s.o, 'მეორე');
  await everything(s.o);
  const f = s.file(s.standId);
  const cur = JSON.parse(await f.content.text());
  await s.o.Drive.files.write(s.standId, { ...cur, secure: { ...cur.secure, until: new Date(0).toISOString() } }, {}, 'stand');
  await everything(s.o);
  assert.equal((await s.env(s.standId)).lock, undefined);
  await everything(g);
  assert.equal(g.StandStore.state.wait, 'missed');
  assert.equal(note(g), 'წესი');
  await rounds(1, s.o, g);
  assert.equal(note(g), 'მეორე');
  assert.equal(g.StandStore.state.wait, null);
});

test('აპის გვერდის ავლით შეცვლილი ფაილი: ღია, ძველი და ყალბი ასლი არავის უფუჭებს მონაცემს', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  const old = JSON.parse(await s.file(s.standId).content.text());
  const oldProps = { rev: String(old.rev), wid: old.wid, sec: '1' };
  await setNote(s.o, 'ნამდვილი');
  await rounds(2, s.o, g);
  const put = (obj, props) => s.o.Drive.files.write(s.standId, obj, props, 'stand');
  const fine = async (why) => {
    await rounds(1, g, s.o);
    for (const w of [g, s.o]) assert.equal(note(w), 'ნამდვილი', why);
    assert.equal((await s.env(s.standId)).stamp.wid !== old.wid, true, why);
  };
  const plain = JSON.parse(JSON.stringify(g.StandStore.doc));
  plain.slots[0].notes = 'ყალბი';
  plain.slots[0].updatedAt = '2099-01-01T00:00:00.000Z';
  plain.rev = 90;
  await put(plain, { rev: '90', wid: null, sec: null });
  await fine('ღია ფაილი');
  await put(plain, {});
  await fine('ღია ფაილი ძველი ნიშნით');
  await put(old, oldProps);
  await fine('ძველი ასლი');
  const evil = await g.Ubnebi.keys.device();
  const env = await s.env(s.standId);
  const copy = await g.Ubnebi.secure.makeFile({ dev: evil, root: env.devices.root, file: s.standId, doc: plain, wid: 'w-evil', last: null, at: new Date().toISOString() });
  await put({ schemaVersion: 3, rev: 90, wid: 'w-evil', secure: { ...env, stamp: copy.stamp, lock: await g.Ubnebi.keys.lock(copy.body, g.Devices.recipients(), `${s.standId}:w-evil`) } }, { rev: '90', wid: 'w-evil', sec: '1' });
  await fine('ყალბი ავტორი');
});

test('ერთი ფაილის ნამდვილი ასლი მეორის ადგილას არ მიიღება', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  const rep = JSON.parse(await s.file(s.groupId()).content.text());
  await s.o.Drive.files.write(s.standId, rep, { rev: '99', wid: rep.wid, sec: '1' }, 'stand');
  await rounds(1, g, s.o);
  assert.equal(note(g), 'წესი');
  assert.equal(note(s.o), 'წესი');
});

test('ახალი სურათი მარტო ადის; ახალი მოწყობილობა ძველებსაც ითხოვს და იღებს', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  await s.o.api('POST', '/api/territories', form({ number: '2', name: 'ბერი', image: JPG('სურათი-ორი') }));
  await everything(s.o);
  const count = Number(s.byName('images.pack').appProperties.count);
  assert.equal(count, 2, 'გასაღები და ერთი სურათი');
  assert.deepEqual(await s.leaks('სურათი-ორი'), []);
  await rounds(2, g, s.o);
  assert.equal(await images(g), 2);
  const b = await s.member('b@x.ge');
  await rounds(3, s.o, g, b);
  assert.equal(await images(b), 2);
  assert.equal(await (await b.LocalStore.sync.images.get(b.LocalStore.data.territories.find((x) => x.number === '1').image)).text(), 'სურათი-ერთი');
  const settled = s.byName('images.pack').headRevisionId || s.byName('images.pack').revisions.length;
  await rounds(2, s.o, g, b);
  assert.equal(s.byName('images.pack').headRevisionId || s.byName('images.pack').revisions.length, settled, 'დასრულების მერე პაკეტი აღარ იწერება');
});

test('მნახველი: დაშიფვრის მერეც ხედავს და ვერაფერს ცვლის; გამორთვაზე ისევ მკითხველია', async () => {
  const s = await congregation({ on: false, readers: ['v@x.ge'] });
  const role = async () => (await s.o.Drive.members()).find((p) => p.emailAddress === 'v@x.ge').role;
  assert.equal(await role(), 'reader');
  await s.turnOn();
  assert.equal(await role(), 'writer');
  const v = await s.member('v@x.ge');
  await rounds(2, s.o, v);
  assert.deepEqual(Array.from(v.LocalStore.data.members, (x) => x.name), ['ნინო ბერიძე']);
  assert.equal(await images(v), 1);
  assert.deepEqual([...v.LocalStore.capabilities()], []);
  await assert.rejects(v.api('POST', '/api/members', { name: 'ვინმე' }));
  // აპის გვერდის ავლით შეცვლილს სხვები არ იღებენ
  await v.LocalStore.sync.atomic(async () => {
    const x = structuredClone(v.LocalStore.data);
    x.settings.roleOf['v@x.ge'] = 'editor';
    x.settings.congregationName = 'სხვა';
    await v.LocalStore.sync.replace(x, { dirty: true });
  });
  await v.Sync.push();
  await everything(s.o);
  assert.equal(s.o.LocalStore.data.settings.roleOf['v@x.ge'], 'view');
  assert.equal(s.o.LocalStore.data.settings.congregationName, 'ვაკე');
  await rounds(1, v, s.o);
  const r = await s.o.Secure.turnOff();
  assert.equal(r.unfinished, undefined);
  assert.equal(await role(), 'reader');
  assert.equal(s.o.LocalStore.data.settings.roleOf['v@x.ge'], undefined);
  await v.Sync.pull();
  assert.equal(v.LocalStore.meta.role, 'viewer');
});

test('გამორთვა: ყველა ფაილი ისევ ღიაა და ძველებურად მუშაობს, ბმულით მოწვეულთანაც; მერე თავიდან ჩართვაც გამოდის', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await s.o.Drive.stand.invite(s.standId, 'st@x.ge', '');
  const w = await s.byLink('st@x.ge', 'stand');
  await rounds(1, w, s.o);
  await s.o.Devices.approve(s.o.Devices.view.items.find((x) => x.email === 'st@x.ge').id);
  await rounds(2, s.o, w, g);
  assert.equal(note(w), 'წესი');
  const r = await s.o.Secure.turnOff();
  assert.deepEqual([r.status, r.unfinished], ['pushed', undefined]);
  for (const f of ['stand.json', 'reports.json', 'reports-g1.json', 'db.json']) {
    assert.equal(s.byName(f).appProperties.sec, undefined, f);
    assert.equal(JSON.parse(await s.byName(f).content.text()).secure, undefined, f);
  }
  assert.deepEqual(await s.leaks('სურათი-ერთი'), ['images.pack']);
  await setNote(w, 'ღიად');
  await rounds(2, w, g, s.o);
  for (const x of [w, g, s.o]) assert.equal(note(x), 'ღიად');
  assert.equal(JSON.parse(await s.file(s.standId).content.text()).secure, undefined);
  await s.turnOn();
  await rounds(2, w, g, s.o);
  assert.deepEqual(await s.leaks('ღიად'), []);
  for (const x of [w, g, s.o]) assert.equal(note(x), 'ღიად');
  assert.equal(w.Devices.secureOn(), true);
});

test('ყველა მოწყობილობა დაიკარგა: სარეზერვო ფაილიდან სტენდი, ანგარიშები და სურათებიც ბრუნდება', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor']] });
  const b = await s.o.Devices.backup({ stand: await s.o.StandStore.copy(), reports: await s.o.ReportsStore.copy() });
  const bytes = new Uint8Array(await b.blob.arrayBuffer());
  await setNote(s.o, 'დაკარგული');
  await everything(s.o);
  const n = await s.W.device('owner@x.ge');
  await n.join(s.folder.id);
  const opened = await n.Devices.openBackup(bytes, s.code);
  await n.Devices.restore(opened);
  await n.StandStore.restore(opened.meta.stand);
  await n.ReportsStore.restore(opened.meta.reports);
  assert.equal((await n.Secure.takeOver()).status, 'pushed');
  await rounds(2, n);
  assert.deepEqual([n.StandStore.state.wait, n.ReportsStore.state.wait], [null, null]);
  const g = await s.W.device('g@x.ge');
  await g.join(s.folder.id);
  await everything(n);
  await n.Devices.approve(g.Devices.view.me);
  await rounds(3, n, g);
  assert.equal(note(g), 'წესი');
  assert.equal(await images(g), 1);
  assert.equal(studies(n, s.m.id), 3);
  assert.equal(n.ReportsStore.groups().find((x) => x.id === 'g1').fileId, s.groupId(), 'ანგარიშების ფაილი იგივეა');
});

test('დაშიფრულ კრებაში შექმნილი სტენდი ღიად არასოდეს ჩნდება', async () => {
  const W = world();
  const o = await W.device('owner@x.ge');
  o.localStorage.setItem('ubnebi.secure', '1');
  await create(o, 'ვაკე');
  await o.api('POST', '/api/members', { name: 'ნინო ბერიძე' });
  await o.Devices.refresh();
  const code = await o.Devices.prepare();
  await o.Devices.finish(code.slice(-4));
  await o.Sync.push();
  await o.Secure.turnOn();
  const id = await o.StandStore.createFile();
  await o.api('PUT', '/api/settings', { standFileId: id });
  await everything(o);
  const f = W.drive.files.get(id);
  for (const b of [f.content, ...f.revisions.map((r) => r.blob)]) assert.ok(!(await b.text()).includes('ბერიძე'));
  assert.equal(f.appProperties.sec, '1');
  assert.equal(o.StandStore.doc.members.length, 1);
  assert.equal(o.StandStore.info.dirty, false);
});

/** public/app/handover.js-ის ნაბიჯები ფანჯრების გარეშე. */
async function handOver(s, o, n, keep) {
  const from = o.Drive.state.email;
  const to = n.Drive.state.email;
  const key = await o.Devices.offerKey(to);
  const had = await o.Drive.offerOwnership(to, true, { role: false });
  await o.api('PUT', '/api/settings', { handover: { from, to, keep, at: new Date().toISOString(), had, key } });
  await o.Sync.push();
  await n.Sync.pull();
  // ახალ მფლობელს ანგარიშები ჯერ არ მიუღია: მიღება აქ ჩერდება
  await assert.rejects(n.Drive.reports.fetch(s.groupId()), /მოთხოვნილია/);
  o.SecureFiles.welcome(o.Devices.approved().filter((d) => d.email === to).map((d) => d.id));
  await everything(o);
  assert.ok(await n.Drive.reports.fetch(o.ReportsStore.index.fileId));
  assert.equal((await n.Drive.reports.fetch(s.groupId())).entries.length, 1);
  await n.Drive.stand.fetch(s.standId);
  assert.equal(await n.Sync.imagesReady(), 0);
  const code = await n.Devices.takeKey(n.LocalStore.data.settings.handover.key);
  assert.equal(n.Devices.codeMatches('0000'), false);
  assert.equal(n.Devices.codeMatches(code.slice(-4)), true);
  const got = await n.Drive.acceptOwnership();
  assert.deepEqual([...got.left], []);
  await n.Devices.becomeOwner({ from, keep });
  if (!keep) await n.Drive.removeEverywhere(from);
  const st = n.LocalStore.data.settings;
  await n.api('PUT', '/api/settings', { handover: null, formerOwners: [...(st.formerOwners || []), { email: from, until: got.until }], roleOf: { ...st.roleOf, ...(keep ? { [from]: 'editor' } : {}) } });
  assert.equal((await n.Sync.push()).status, 'pushed');
  return code;
}

for (const keep of [true, false])
  test(`დაშიფრული კრების მფლობელობის გადაცემა, ძველი მფლობელი ${keep ? 'რჩება' : 'მიდის'}`, async () => {
    const s = await congregation({ people: [['n@x.ge', 'editor'], ['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
    const n = await s.member('n@x.ge');
    const g = await s.member('g@x.ge');
    await rounds(2, s.o, n, g);
    await assert.rejects(s.o.Devices.offerKey('b@x.ge'), /დაადასტუროთ/);
    await assert.rejects(n.Devices.offerKey('g@x.ge'));
    const code = await handOver(s, s.o, n, keep);
    await rounds(2, n, g);
    assert.deepEqual([n.Devices.view.keeper, n.Devices.view.state, g.Devices.view.state], [true, 'ok', 'ok'], 'ხელახლა დადასტურება არავის სჭირდება');
    assert.equal(JSON.stringify(n.LocalStore.data).includes('"key"'), false);
    // ახალი მფლობელი ახალ მოწყობილობას ადასტურებს და როლს ცვლის; სხვები ამას იღებენ
    const b = await s.W.device('b@x.ge');
    await b.join(s.folder.id);
    await everything(n);
    await n.Devices.approve(b.Devices.view.me);
    await n.api('PUT', '/api/settings', { congregationName: 'ახალი', roleOf: { ...n.LocalStore.data.settings.roleOf, 'g@x.ge': 'dispatcher' } });
    await setNote(n, 'ახლისგან');
    await rounds(3, n, g, b);
    for (const w of [g, b]) {
      assert.equal(w.LocalStore.data.settings.congregationName, 'ახალი');
      assert.equal(w.LocalStore.data.settings.roleOf['g@x.ge'], 'dispatcher');
      assert.equal(note(w), 'ახლისგან');
    }
    assert.deepEqual(await s.leaks('ახლისგან'), []);
    if (keep) {
      await rounds(2, s.o, n);
      assert.deepEqual([s.o.Devices.view.keeper, s.o.Devices.view.state, note(s.o)], [false, 'ok', 'ახლისგან']);
      await assert.rejects(s.o.Devices.setMode(false));
    } else assert.ok(!n.Devices.approved().some((d) => d.email === 'owner@x.ge'));
    // ახალი მფლობელის სარეზერვო ფაილი თავისი კოდით იხსნება
    const f = await n.Devices.backup({});
    assert.ok(await n.Devices.openBackup(new Uint8Array(await f.blob.arrayBuffer()), code));
    assert.equal((await n.Secure.turnOff()).unfinished, undefined);
    assert.equal(studies(n, s.m.id), 3);
    for (const f of ['stand.json', 'reports.json', 'reports-g1.json']) assert.equal(s.byName(f).appProperties.sec, undefined, f);
    await rounds(1, g);
    assert.equal(note(g), 'ახლისგან');
  });

test('მფლობელობის გადაცემა, როცა დაშიფრული ასლი Drive-ზე რჩება: ახალი მფლობელის კოდი ხსნის, ძველისა აღარ', async () => {
  const s = await congregation({ people: [['n@x.ge', 'editor'], ['g@x.ge', 'editor']] });
  assert.equal((await s.o.Secure.turnOn({ keep: true })).status, 'pushed');
  const n = await s.member('n@x.ge');
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, n, g);
  const code = await handOver(s, s.o, n, false);
  await rounds(3, n, g);
  assert.deepEqual([n.Devices.keep(), g.Devices.keep(), g.Devices.view.state], [true, true, 'ok']);
  const pc = await s.W.device('n@x.ge');
  await pc.join(s.folder.id);
  await assert.rejects(pc.Devices.recover(s.code), /ფურცლისა არ არის/);
  await pc.Devices.recover(code);
  await rounds(2, pc);
  assert.deepEqual([pc.Devices.view.state, note(pc), studies(pc, s.m.id), await images(pc)], ['ok', 'წესი', 3, 1]);
});

test('ვინც ბოლო ცვლილება შეიტანა, გათიშეს: სტენდი სხვებთან მაინც მიდის', async () => {
  const s = await congregation({ people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await rounds(2, s.o, g, b);
  await setNote(g, 'ბოლო');
  await everything(g);
  await everything(s.o);
  await s.o.Devices.revoke(g.Devices.view.me);
  await rounds(2, s.o, b);
  assert.deepEqual([note(b), b.StandStore.state.wait], ['ბოლო', null]);
  const wid = s.file(s.standId).appProperties.wid;
  await rounds(3, s.o, b);
  assert.equal(s.file(s.standId).appProperties.wid, wid, 'თავიდან აღარ იწერება');
});
