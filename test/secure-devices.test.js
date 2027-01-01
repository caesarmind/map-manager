'use strict';

/* მოწყობილობების დადასტურება და სარეზერვო ფაილი (public/devices.js) რამდენიმე „მოწყობილობაზე“, ყალბი Drive-ით. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, create, invite, form } = require('../tools/test-devices');

const on = (w) => w.localStorage.setItem('ubnebi.secure', '1');
const send = async (w) => {
  await w.Devices.refresh();
  if (w.LocalStore.meta.dirty) await w.Sync.push();
};
const get = async (w) => {
  await w.Sync.pull();
  await send(w);
  return w.Devices.view;
};
async function prepared() {
  const W = world();
  const o = await W.device('owner@x.ge');
  const folder = await create(o, 'ვაკე');
  on(o);
  await o.Devices.refresh();
  assert.equal(o.Devices.view.state, 'none');
  const code = await o.Devices.prepare();
  assert.equal(await o.Devices.finish('????'), false);
  assert.equal(await o.Devices.finish(code.slice(-4).toLowerCase()), true);
  await o.Sync.push();
  const add = async (email, role = 'editor') => {
    if (role && !o.LocalStore.data.settings.roleOf[email]) await invite(o, email, role);
    const w = await W.device(email);
    on(w);
    await w.join(folder.id);
    await send(w);
    return w;
  };
  return { W, o, folder, code, add };
}

test('გამორთულზე არაფერი იწერება', async () => {
  const W = world();
  const o = await W.device('owner@x.ge');
  await create(o, 'ვაკე');
  assert.equal((await o.Devices.refresh()).state, 'off');
  assert.equal(o.LocalStore.data.settings.devices, undefined);
  assert.equal(o.LocalStore.meta.dirty, false);
  await assert.rejects(o.Devices.prepare());
});

test('ახალი ტელეფონი ითხოვს, ორივე ერთსა და იმავე რიცხვს ხედავს, მფლობელი ადასტურებს', async () => {
  const s = await prepared();
  assert.equal(s.o.Devices.view.state, 'ok');
  const g = await s.add('giorgi@x.ge', 'dispatcher'); // პარამეტრების უფლება არ აქვს
  assert.equal(g.Devices.view.state, 'wait');
  const v = await get(s.o);
  assert.equal(v.pending, 1);
  const id = v.items.find((x) => x.email === 'giorgi@x.ge').id;
  assert.equal(await s.o.Devices.number(id), await g.Devices.number());
  await s.o.Devices.approve(id);
  await s.o.Sync.push();
  assert.equal((await get(g)).state, 'ok');
  assert.equal(g.Devices.view.canApprove, false);
  await assert.rejects(g.Devices.revoke(s.o.Devices.view.me));
});

test('ორი ტელეფონი ერთდროულად ითხოვს — ორივე რჩება, კონფლიქტის გარეშე', async () => {
  const s = await prepared();
  await invite(s.o, 'a@x.ge', 'editor');
  await invite(s.o, 'b@x.ge', 'dispatcher');
  const a = await s.W.device('a@x.ge');
  const b = await s.W.device('b@x.ge');
  for (const w of [a, b]) {
    on(w);
    await w.join(s.folder.id);
    await w.Devices.refresh();
  }
  await a.Sync.push();
  const r = await b.Sync.push();
  assert.equal(((r.report && r.report.conflicts) || []).length, 0);
  assert.equal((await get(s.o)).pending, 2);
});

test('დამდასტურებელი ადასტურებს; მისი გათიშვის მერე მის მიერ დადასტურებულს მფლობელი ინარჩუნებს', async () => {
  const s = await prepared();
  const e = await s.add('elder@x.ge');
  await get(s.o);
  await s.o.Devices.approve(e.Devices.view.me, true);
  await s.o.Sync.push();
  assert.equal((await get(e)).canApprove, true);
  const g = await s.add('giorgi@x.ge');
  await get(e);
  await e.Devices.approve(g.Devices.view.me);
  await e.Sync.push();
  assert.equal((await get(g)).state, 'ok');
  await get(s.o);
  await s.o.Devices.revoke(e.Devices.view.me);
  await s.o.Sync.push();
  assert.equal((await get(e)).state, 'revoked');
  assert.equal((await get(g)).state, 'ok');
  await get(s.o);
  await s.o.Devices.approve(e.Devices.view.me);
  await s.o.Sync.push();
  assert.equal((await get(e)).state, 'ok');
});

test('იმავე ადამიანის მეორე მოწყობილობას თავისი პირველი ადასტურებს', async () => {
  const s = await prepared();
  const p = await s.add('giorgi@x.ge');
  await get(s.o);
  await s.o.Devices.approve(p.Devices.view.me);
  await s.o.Sync.push();
  await get(p);
  const c = await s.add('giorgi@x.ge');
  assert.equal((await get(p)).pending, 1);
  await p.Devices.approve(c.Devices.view.me);
  await p.Sync.push();
  assert.equal((await get(c)).state, 'ok');
});

test('სიის წაშლა ან შეცვლა ფაილში: მოწყობილობები უკან აბრუნებენ და სხვა მფლობელს არ ენდობიან', async () => {
  const s = await prepared();
  const g = await s.add('giorgi@x.ge');
  await get(s.o);
  await s.o.Devices.approve(g.Devices.view.me);
  await s.o.Sync.push();
  await get(g);
  const forge = async (fn) => {
    const r = await s.o.Drive.remote.fetch(await s.o.Drive.remote.head());
    fn(r.data.settings);
    r.data.rev = r.rev + 1;
    r.data.wid = `f${r.data.rev}`;
    r.data.wids = [r.data.wid, ...r.data.wids];
    await s.o.Drive.remote.store(r.data, r.rev); // მფლობელის ანგარიში გატეხილია
  };
  await forge((x) => delete x.devices);
  assert.equal((await get(g)).state, 'ok');
  assert.equal((await get(s.o)).items.length, 2);
  const K = s.o.Ubnebi.keys;
  const evil = await K.ownerKey();
  await forge((x) => (x.devices = { root: evil.pub, list: {} }));
  assert.equal((await get(g)).state, 'changed');
});

test('სარეზერვო ფაილი: მონაცემი, სურათი და მფლობელის უფლება ახალ მოწყობილობაზე ბრუნდება', async () => {
  const s = await prepared();
  const bytes = new Uint8Array(5000).map((_, i) => i);
  const f = form({ number: '7', name: 'დაბრუნდა' });
  f.append('image', new Blob([bytes], { type: 'image/png' }), 'x.png');
  const t = await s.o.api('POST', '/api/territories', f);
  await s.o.Sync.push();
  assert.equal(s.o.Devices.view.backup.due, true);
  const b = await s.o.Devices.backup({ stand: null });
  await s.o.Devices.backupSaved(b.at);
  assert.equal(s.o.Devices.view.backup.due, false);
  const file = new Uint8Array(await b.blob.arrayBuffer());
  assert.ok(!Buffer.from(file).includes('დაბრუნდა'));
  await s.o.api('DELETE', `/api/territories/${t.id}`);
  await s.o.Sync.push();

  const n = await s.W.device('owner@x.ge');
  on(n);
  await n.join(s.folder.id);
  await send(n);
  assert.equal(n.Devices.view.state, 'wait');
  await assert.rejects(n.Devices.openBackup(file, 'AAAA'), /აკრეფილი/);
  await assert.rejects(n.Devices.openBackup(file, await n.Ubnebi.keys.newCode()), /არ იხსნება/);
  const r = await n.Devices.restore(await n.Devices.openBackup(file, s.code));
  assert.equal(r.keeper, true);
  assert.equal(n.Devices.view.state, 'ok');
  assert.equal(n.LocalStore.data.territories.find((x) => x.number === '7').name, 'დაბრუნდა');
  const img = (await n.LocalStore.backupSource()).files[0];
  assert.deepEqual([...img.bytes], [...bytes]);
  await n.Sync.push();
  assert.equal((await get(s.o)).items.filter((x) => x.state === 'ok').length, 2);
});

test('მფლობელი თავიდან ამზადებს: სხვები ახალ გასაღებს მხოლოდ ხელახალი მოთხოვნითა და დადასტურებით ენდობიან', async () => {
  const s = await prepared();
  const g = await s.add('giorgi@x.ge');
  await get(s.o);
  await s.o.Devices.approve(g.Devices.view.me);
  await s.o.Sync.push();
  assert.equal((await get(g)).state, 'ok');
  const code = await s.o.Devices.prepare();
  await s.o.Devices.finish(code.slice(-4));
  await s.o.Sync.push();
  assert.equal((await get(g)).state, 'changed');
  await g.Devices.askAgain();
  assert.equal(g.Devices.view.state, 'wait');
  await g.Sync.push();
  await get(s.o);
  await s.o.Devices.approve(g.Devices.view.me);
  await s.o.Sync.push();
  assert.equal((await get(g)).state, 'ok');
});

test('სიას ფაილში გამცემი ან რედაქტორი შლის ან სხვა root-ით ცვლის: უარყოფილია და სია ადგილზე რჩება', async () => {
  const s = await prepared();
  const d = await s.add('disp@x.ge', 'dispatcher');
  const e = await s.add('ed@x.ge', 'editor');
  await get(s.o);
  await s.o.Devices.approve(d.Devices.view.me);
  await s.o.Devices.approve(e.Devices.view.me);
  await s.o.Sync.push();
  await get(d);
  await get(e);
  const root = s.o.LocalStore.data.settings.devices.root;
  const evil = await s.o.Ubnebi.keys.ownerKey();
  /** პირდაპირ Drive-ზე ჩაწერა ამ ანგარიშით, პროგრამის წესების გვერდის ავლით. */
  const forge = async (w, fn) => {
    const r = await w.Drive.remote.fetch(await w.Drive.remote.head());
    fn(r.data.settings);
    r.data.rev = r.rev + 1;
    r.data.wid = `f${r.data.rev}`;
    r.data.wids = [r.data.wid, ...r.data.wids];
    await w.Drive.remote.store(r.data, r.rev);
  };
  const drop = (x) => delete x.devices;
  const swap = (x) => (x.devices = { root: evil.pub, list: {} });
  for (const [who, other, fn] of [[d, e, drop], [e, d, drop], [d, e, swap], [e, d, swap]]) {
    await forge(who, fn);
    // მესამე მოწყობილობა (არც მფლობელი, არც ავტორი) ყალბ სიას არ იღებს
    const seen = await other.Sync.pull();
    assert.deepEqual(Array.from(seen.report.rejected, (x) => x.id), ['devices']);
    assert.equal(other.LocalStore.data.settings.devices.root, root);
    assert.equal(other.LocalStore.meta.dirty, false, 'Drive-ს მხოლოდ მფლობელი ასწორებს');
    // მფლობელი არ იღებს და Drive-ზეც ასწორებს
    const r = await s.o.Sync.pull();
    assert.deepEqual(Array.from(r.report.rejected, (x) => x.id), ['devices']);
    assert.equal(s.o.LocalStore.data.settings.devices.root, root);
    assert.equal(s.o.LocalStore.meta.dirty, true);
    await s.o.Sync.push();
    const file = await s.o.Drive.remote.fetch(await s.o.Drive.remote.head());
    assert.equal(file.data.settings.devices.root, root);
    for (const w of [d, e]) assert.equal((await get(w)).state, 'ok');
  }
});
