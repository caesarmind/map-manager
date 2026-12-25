'use strict';
/* დაშიფრული კრება: 2026-12-25-ის შემოწმებაში ნაპოვნი ხარვეზები (docs/device-storage-plan.md). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, create, invite, form } = require('../tools/test-devices');
const MONTH = '2026-11';
const JPG = (text) => new File([text], 'x.jpg', { type: 'image/jpeg' });
const note = (w) => (w.StandStore.doc.slots.find((x) => x.id === 'n1') || {}).notes;
const setNote = (w, v) =>
  w.StandStore.mutate((d) => {
    d.slots = [...d.slots.filter((x) => x.id !== 'n1'), { id: 'n1', date: '2030-01-05', from: '10:00', to: '12:00', who: 'any', count: 2, memberIds: [], notes: v, updatedAt: new Date().toISOString() }];
  });
const studies = (w, id, gid = 'g1') => {
  const g = w.ReportsStore.groups().find((x) => x.id === gid);
  const e = g && g.doc.entries.find((x) => x.memberId === id && x.month === MONTH);
  return e ? e.studies : null;
};
const setStudies = (w, id, n, gid = 'g1') => w.ReportsStore.mutate(gid, (d) => w.Ubnebi.reports.setEntry(d, MONTH, id, { shared: true, studies: n }));
const names = (w) => Array.from(w.LocalStore.data.members, (m) => m.name).sort();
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
async function congregation({ on = true, people = [], readers = [], sides = true, image = true } = {}) {
  const W = world();
  const o = await W.device('owner@x.ge');
  o.localStorage.setItem('ubnebi.secure', '1');
  const folder = await create(o, 'ვაკე');
  await o.api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'პირველი' }] });
  const m = await o.api('POST', '/api/members', { name: 'ნინო ბერიძე', groupId: 'g1' });
  let t = null;
  if (image) t = await o.api('POST', '/api/territories', form({ number: '1', name: 'ვაჟა', image: JPG('სურათი-ერთი') }));
  let standId = null;
  if (sides) {
    await o.ReportsStore.refresh();
    await o.ReportsStore.mutate('g1', (d) => o.Ubnebi.reports.setEntry(d, MONTH, m.id, { shared: true, studies: 3 }));
    await o.ReportsStore.sync(true);
    standId = await o.StandStore.createFile();
    await setNote(o, 'წესი');
    await o.StandStore.sync();
    await o.api('PUT', '/api/settings', { standFileId: standId, reportsFileId: o.ReportsStore.index.fileId });
  }
  await o.Devices.refresh();
  const code = await o.Devices.prepare();
  await o.Devices.finish(code.slice(-4));
  await o.Sync.push();
  await o.Sync.imagesReady();
  for (const [email, role] of people) await invite(o, email, role);
  for (const email of readers) await o.Drive.invite(email, 'reader', '');
  const s = { W, o, folder, m, t, standId, code };
  s.file = (id) => W.drive.files.get(id);
  s.byName = (name) => W.file(name);
  s.groupId = (gid = 'g1') => o.ReportsStore.groups().find((g) => g.id === gid).fileId;
  s.leaks = async (what) => {
    const out = [];
    for (const f of W.files()) for (const b of [f.content, ...(f.revisions || []).map((r) => r.blob)]) if (b && b.text && (await b.text()).includes(what)) out.push(f.name);
    return [...new Set(out)];
  };
  s.env = async (id) => JSON.parse(await s.file(id).content.text()).secure;
  s.db = async () => JSON.parse(await W.file('db.json').content.text());
  s.turnOn = async () => {
    const r = await o.Secure.turnOn();
    assert.deepEqual([r.status, r.unfinished], ['pushed', undefined]);
  };
  s.join = async (email) => {
    const w = await W.device(email);
    await w.join(folder.id);
    return w;
  };
  s.member = async (email) => {
    const w = await s.join(email);
    await everything(o);
    await o.Devices.approve(w.Devices.view.me);
    await everything(o);
    await everything(w);
    return w;
  };
  s.byLink = async (email, what) => {
    const w = await W.device(email);
    if (what === 'stand') await w.LocalStore.sync.setStand({ fileId: standId, name: '' });
    else await w.LocalStore.sync.setReports({ fileId: o.ReportsStore.index.fileId, name: '', only: [s.groupId()] });
    return w;
  };
  if (on) await s.turnOn();
  return s;
}

// Ordinary (never encrypted) congregation. A member with a restricted role (or anyone with that member's Google password)
// drops a forged "encrypted" db.json with their own root key.

async function ordinary() {
  const W = world();
  const o = await W.device('owner@x.ge');
  const folder = await create(o, 'ვაკე');
  await o.api('POST', '/api/members', { name: 'ნინო ბერიძე' });
  await o.Sync.push();
  await invite(o, 'g@x.ge', 'editor');
  await invite(o, 't@x.ge', 'p-territory');
  const g = await W.device('g@x.ge');
  await g.join(folder.id);
  const t = await W.device('t@x.ge');
  await t.join(folder.id);
  assert.deepEqual(names(g), ['ნინო ბერიძე']);
  assert.equal(o.Devices.secureOn(), false);
  return { W, o, g, t, folder };
}
async function forge(t, { withMode }) {
  const K = t.Ubnebi.keys, S = t.Ubnebi.secure;
  const at = new Date().toISOString();
  const root = await K.ownerKey();
  const dev = await K.device();
  const me = await K.request(dev, { root: root.pub, email: 'owner@x.ge', name: 'x', at });
  me.ok.root = await K.approve(root.key, root.pub, dev.id, { approver: true, at });
  const reg = { root: root.pub, list: { [dev.id]: me } };
  if (withMode) reg.mode = await K.mode(root.key, root.pub, { on: true, owner: 'owner@x.ge', at });
  const data = JSON.parse(JSON.stringify(t.LocalStore.data));
  data.members = [];
  data.settings.roleOf = { ...data.settings.roleOf, 't@x.ge': 'editor' };
  data.settings.congregationName = 'HACKED';
  data.rev = (data.rev || 0) + 5;
  data.wid = 'evil-1';
  data.wids = ['evil-1'];
  const copy = await S.make({ dev, root: root.pub, data, base: null, trail: [], at });
  const put = async (devices, to) => {
    const env = { stamp: copy.stamp, devices, by: dev.id, until: new Date(Date.now() + 864e5).toISOString() };
    if (to) env.lock = await K.lock(copy.body, to, copy.stamp.wid);
    await t.Drive.db.write({ schemaVersion: 3, rev: data.rev, wid: data.wid, secure: env }, { rev: String(data.rev), wid: data.wid, sec: '1' });
  };
  await put(reg);
  return { K, root, dev, reg, put, copy };
}

test('A: forged root + mode: other devices (owner too) adopt the attacker as owner and take his data', async () => {
  const s = await ordinary();
  const f = await forge(s.t, { withMode: true });
  const r1 = await s.g.Sync.pull();
  const r2 = await s.o.Sync.pull();
  // attacker reads the requests from the file head and approves them with his own root
  const env = JSON.parse(await s.W.file('db.json').content.text()).secure;
  const reg = JSON.parse(JSON.stringify(env.devices));
  const victims = Object.values(reg.list).filter((d) => d.id !== f.dev.id);
  for (const d of victims) d.ok.root = await f.K.approve(f.root.key, f.root.pub, d.id, { at: new Date().toISOString() });
  await f.put(reg, [{ id: f.dev.id, box: f.dev.box }, ...victims.map((d) => ({ id: d.id, box: d.box }))]);
  const r3 = await s.g.Sync.pull();
  const r4 = await s.o.Sync.pull();
  assert.deepEqual(names(s.g), ['ნინო ბერიძე'], 'g must not take forged data');
  assert.deepEqual(names(s.o), ['ნინო ბერიძე'], 'owner must not take forged data');
});

for (const withMode of [false, true])
  test(`B: forged envelope ${withMode ? 'with' : 'without'} a mode signed by the forged root, then the real file comes back`, async () => {
    const s = await ordinary();
    const real = await s.W.file('db.json').content.text();
    const realProps = { ...s.W.file('db.json').appProperties };
    await s.g.api('POST', '/api/members', { name: 'გიორგის ცვლილება' });
    await forge(s.t, { withMode });
    const r1 = await s.g.Sync.push();
    // the owner restores the real file from Drive history
    const cleared = Object.fromEntries(Object.keys(s.W.file('db.json').appProperties).filter((k) => k === 'sec' || k === 'wid' || k.startsWith('a_')).map((k) => [k, null]));
    await s.o.Drive.db.write(JSON.parse(real), { ...cleared, rev: realProps.rev });
    let last;
    for (let i = 0; i < 4; i++) last = await s.g.Sync.push().catch((e) => ({ status: 'error: ' + e.message }));
    assert.equal(s.g.Devices.secureOn(), false, 'device must return to the ordinary method');
    assert.equal(s.g.LocalStore.meta.dirty, false, 'its change must be published');
  });

// An approved device with no rights (role "view", or any restricted role) publishes a copy whose trail does not connect.

for (const [who, role, reader] of [['viewer (role view)', null, true], ['territory servant', 'p-territory', false]])
  test(`${who} wipes the members for everybody with a copy that has an empty trail`, async () => {
    const s = await congregation({ on: false, sides: false, image: false, people: role ? [['v@x.ge', role], ['g@x.ge', 'editor']] : [['g@x.ge', 'editor']], readers: reader ? ['v@x.ge'] : [] });
    await s.turnOn();
    const v = await s.member('v@x.ge');
    const g = await s.member('g@x.ge');
    await rounds(2, s.o, v, g);
    assert.deepEqual(names(g), ['ნინო ბერიძე']);
    const K = v.Ubnebi.keys, S = v.Ubnebi.secure;
    const data = JSON.parse(JSON.stringify(v.LocalStore.data));
    data.members = [];
    data.rev += 1;
    data.wid = 'evil-2';
    data.wids = ['evil-2', ...data.wids];
    const who2 = v.Devices.who();
    const copy = await S.make({ dev: v.Devices.keys(), root: who2.root, data, base: null, trail: [], at: new Date().toISOString() });
    const cur = await s.db();
    const env = { stamp: copy.stamp, devices: cur.secure.devices, by: v.Devices.me().id, until: new Date(Date.now() + 864e5).toISOString(), lock: await K.lock(copy.body, v.Devices.recipients(), copy.stamp.wid) };
    await v.Drive.db.write({ schemaVersion: 3, rev: data.rev, wid: data.wid, secure: env }, { rev: String(data.rev), wid: data.wid, sec: '1' });
    const r1 = await g.Sync.pull();
    const r2 = await s.o.Sync.pull();
    await rounds(2, s.o, g);
    assert.deepEqual(names(s.o), ['ნინო ბერიძე']);
    assert.deepEqual(names(g), ['ნინო ბერიძე']);
  });

// Someone invited by link to ONE reports group. In an encrypted congregation the index (reports.json) is shared with him as writer
// (acks live in file properties), and any approved device's signature is accepted on it.

test('one-group invitee rewrites the index ("full" list) and receives a new group\'s reports', async () => {
  const s = await congregation();
  const idx = s.o.ReportsStore.index.fileId;
  await s.o.Drive.reports.share(idx, 'ov@x.ge', 'reader', false);
  await s.o.Drive.reports.share(s.groupId(), 'ov@x.ge', 'writer', false);
  const perm = (id) => s.o.Drive.reports.people(id).then((l) => l.find((p) => p.emailAddress === 'ov@x.ge'));
  const w = await s.byLink('ov@x.ge', 'reports');
  await everything(w);
  await everything(s.o);
  const req = s.o.Devices.view.items.find((x) => x.email === 'ov@x.ge');
  await s.o.Devices.approve(req.id);
  s.o.SecureFiles.welcome([req.id]);
  await rounds(2, s.o, w);
  assert.equal(studies(w, s.m.id), 3);

  // the invitee (changed client) adds his own Drive permission to "full" and stores the index with his own device signature
  const head = await w.Drive.reports.head(idx);
  const doc = await w.Drive.reports.fetch(idx);
  doc.full = [...(doc.full || []), (await perm(idx)).id];
  doc.rev = head.rev + 1;
  await w.Drive.reports.store(idx, doc, head.rev);

  await rounds(2, s.o);
  // later the owner adds a second group
  await s.o.api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'პირველი' }, { id: 'g2', name: 'მეორე' }] });
  const m2 = await s.o.api('POST', '/api/members', { name: 'საიდუმლო მაუწყებელი', groupId: 'g2' });
  await s.o.ReportsStore.refresh();
  await setStudies(s.o, m2.id, 7, 'g2');
  await rounds(2, s.o);
  const g2 = s.groupId('g2');
  const p2 = await perm(g2);
  const env = await s.env(g2);
  const body = env.lock && (await w.Ubnebi.keys.unlock(env.lock, w.Devices.keys(), `${g2}:${env.stamp.wid}`));
  assert.equal(p2, undefined, 'the other group must not be shared with a one-group invitee');
});

test('takeOver from a device that is behind: what the others already had is lost (docs rule 7 says it merges)', async () => {
  const s = await congregation({ sides: false, image: false, people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await rounds(2, s.o, g, b);
  await g.api('POST', '/api/members', { name: 'გიორგის ცვლილება' });
  await everything(g);
  await everything(b); // b has it, the owner does not
  // the copy expires and is cleared before the owner opens the app
  const cur = await s.db();
  await b.Drive.db.write({ ...cur, secure: { ...cur.secure, until: new Date(0).toISOString() } }, { rev: String(cur.rev), wid: cur.wid, sec: '1' });
  await everything(b);
  const r = await s.o.Sync.pull();
  await s.o.Secure.takeOver();
  await rounds(3, s.o, b, g);
  assert.deepEqual(names(b), ['გიორგის ცვლილება', 'ნინო ბერიძე']);
});

test('tab dies right after the upload (before the local commit): nothing lost, no duplicate', async () => {
  const s = await congregation({ image: false, people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  await g.api('POST', '/api/members', { name: 'ერთი' });
  const real = g.LocalStore.sync.markSynced;
  g.LocalStore.sync.markSynced = async () => { throw new Error('tab closed'); };
  await assert.rejects(g.Sync.push(), /tab closed/);
  g.LocalStore.sync.markSynced = real;
  g.Sync.configure(g.Drive.remote); // new page load
  await s.o.api('POST', '/api/members', { name: 'ორი' });
  await rounds(3, s.o, g);
  assert.deepEqual(names(s.o), ['ერთი', 'ნინო ბერიძე', 'ორი']);
  assert.deepEqual(names(g), ['ერთი', 'ნინო ბერიძე', 'ორი']);
  // same for the stand: the upload went through, the store did not save
  await setNote(g, 'გიორგის');
  const kvPut = g.LocalStore.kv.put;
  let n = 0;
  g.LocalStore.kv.put = async (k, v, l) => {
    if (k === 'stand' && n++ === 0) throw new Error('tab closed');
    return kvPut(k, v, l);
  };
  // first put of "stand" after mutate is the post-upload save
  await g.StandStore.sync().catch((e) => console.log('stand sync:', e.message));
  g.LocalStore.kv.put = kvPut;
  await rounds(3, s.o, g);
  assert.deepEqual([note(s.o), note(g)], ['გიორგის', 'გიორგის']);
});

// G publishes a change, B receives it. The owner has not pulled yet and revokes G's device (phone lost).

test('db.json: revoking the author of the latest copy before receiving it loses that copy for everybody', async () => {
  const s = await congregation({ sides: false, image: false, people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await rounds(2, s.o, g, b);
  await g.api('POST', '/api/members', { name: 'გიორგის ბოლო ცვლილება' });
  await everything(g);
  await everything(b);
  assert.deepEqual(names(b), ['გიორგის ბოლო ცვლილება', 'ნინო ბერიძე']);
  // owner's app is open and has not pulled yet
  await s.o.Devices.revoke(g.Devices.view.me);
  const r = await s.o.Sync.push();
  await rounds(3, s.o, b);
  assert.deepEqual(names(s.o), ['გიორგის ბოლო ცვლილება', 'ნინო ბერიძე']);
  assert.deepEqual(names(b), ['გიორგის ბოლო ცვლილება', 'ნინო ბერიძე']);
});

test('db.json: an approver (not the owner) revokes; the owner already had the copy', async () => {
  const s = await congregation({ sides: false, image: false, people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  const b = await s.join('b@x.ge');
  await everything(s.o);
  await s.o.Devices.approve(b.Devices.view.me, true);
  await rounds(2, s.o, g, b);
  await g.api('POST', '/api/members', { name: 'გიორგის ბოლო ცვლილება' });
  await everything(g);
  await everything(s.o);
  await b.Devices.revoke(g.Devices.view.me);
  const r = await b.Sync.push();
  await rounds(3, s.o, b);
  assert.deepEqual(names(s.o), ['გიორგის ბოლო ცვლილება', 'ნინო ბერიძე']);
});

test('stand: same, owner revokes before receiving', async () => {
  const s = await congregation({ image: false, people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await rounds(2, s.o, g, b);
  await setNote(g, 'ბოლო');
  await everything(g);
  await everything(b);
  assert.equal(note(b), 'ბოლო');
  await s.o.Devices.revoke(g.Devices.view.me);
  await rounds(3, s.o, b);
  assert.deepEqual([note(s.o), note(b)], ['ბოლო', 'ბოლო']);
});

// A mark with a bad signature is slipped into the open device list (anyone with Drive write access can). A device that asks for approval
// while it is there keeps it (ask() stores the unfiltered list); from then on it and every other device rewrite db.json after each other.

test('junk mark in the header: devices keep rewriting db.json although nothing changes', async () => {
  const s = await congregation({ sides: false, image: false, people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  const cur = await s.db();
  const devices = JSON.parse(JSON.stringify(cur.secure.devices));
  const gid = g.Devices.view.me;
  devices.list[gid].ok[s.o.Devices.view.me] = { at: '2020-01-01T00:00:00.000Z', approver: false, sig: 'AAAA' };
  await g.Drive.db.write({ ...cur, secure: { ...cur.secure, devices } }, { rev: String(cur.rev), wid: cur.wid, sec: '1' });
  const b = await s.join('b@x.ge'); // asks while the junk is there
  await everything(s.o);
  await s.o.Devices.approve(b.Devices.view.me);
  await rounds(3, s.o, g, b);
  const f = s.W.file('db.json');
  const writes = [];
  const sigNow = () => `${f.headRevisionId}|${f.revisions.length}|${f.content.size}|${f.modifiedTime}`;
  let last = sigNow();
  for (let i = 0; i < 6; i++)
    for (const [n, w] of [['o', s.o], ['g', g], ['b', b]]) {
      await everything(w);
      if (sigNow() !== last) writes.push(n);
      last = sigNow();
    }
  assert.equal(writes.length, 0);
});

// Only Drive write access (a member's Google password; no approved device, no keys): an OLD genuine copy is put back at the moment
// a device that was away comes online. That device builds on it; everybody else takes the result.

test('old genuine copy replayed to a device that was away', async () => {
  const s = await congregation({ sides: false, image: false, people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  await rounds(2, s.o, g, b);
  await s.o.api('POST', '/api/members', { name: 'ცვლილება 1' });
  await everything(s.o);
  const f = s.W.file('db.json');
  const old = { text: await f.content.text(), props: { ...f.appProperties } };
  await everything(g);
  for (const n of [2, 3, 4, 5]) {
    const [w, x] = n % 2 ? [s.o, g] : [g, s.o];
    await w.api('POST', '/api/members', { name: `ცვლილება ${n}` });
    await w.api('PUT', '/api/settings', { congregationName: `სახელი ${n}` });
    await everything(w);
    await everything(x);
  }
  assert.equal(names(g).length, 6);
  const p = old.props;
  await g.Drive.db.write(JSON.parse(old.text), { rev: p.rev, wid: p.wid, sec: '1' });
  await b.api('POST', '/api/members', { name: 'ბ-ს ცვლილება' });
  const r = await b.Sync.push();
  await rounds(3, s.o, g, b);
  assert.equal(names(g).length, 7);
  assert.equal(g.LocalStore.data.settings.congregationName, 'სახელი 5');
});

test('members have unpublished changes (db, stand, reports) while the owner switches on, then off', async () => {
  const s = await congregation({ on: false, people: [['g@x.ge', 'editor'], ['sec@x.ge', 'p-secretary']] });
  const g = await s.join('g@x.ge');
  const sec = await s.join('sec@x.ge');
  await rounds(2, s.o, g, sec);
  await g.api('POST', '/api/members', { name: 'გიორგის დამატებული', groupId: 'g1' });
  await setNote(g, 'გ-ს შენიშვნა');
  await setStudies(sec, s.m.id, 9);
  await s.turnOn();
  await rounds(1, g, sec);
  await everything(s.o);
  for (const w of [g, sec]) await s.o.Devices.approve(w.Devices.view.me);
  s.o.SecureFiles.welcome([g.Devices.view.me, sec.Devices.view.me]);
  await rounds(3, s.o, g, sec);
  assert.deepEqual([names(s.o).length, note(s.o), studies(s.o, s.m.id)], [2, 'გ-ს შენიშვნა', 9]);
  for (const what of ['გიორგის დამატებული', 'გ-ს შენიშვნა', '"studies":9']) assert.deepEqual(await s.leaks(what), [], what);
  await g.api('POST', '/api/members', { name: 'მეორე', groupId: 'g1' });
  await setNote(g, 'გ-ს მეორე');
  await setStudies(sec, s.m.id, 11);
  const r = await s.o.Secure.turnOff();
  assert.equal(r.unfinished, undefined);
  await rounds(3, g, sec, s.o);
  assert.deepEqual([names(s.o).length, note(s.o), studies(s.o, s.m.id)], [3, 'გ-ს მეორე', 11]);
});

// ENCRYPTED congregation. Someone with a member's Google password replaces db.json with an envelope whose device list has another root.

test('forged list with a foreign root in an encrypted congregation: nobody repairs it, the keeper device included', async () => {
  const s = await congregation({ sides: false, image: false, people: [['g@x.ge', 'editor']] });
  const g = await s.member('g@x.ge');
  await rounds(2, s.o, g);
  await s.o.api('POST', '/api/members', { name: 'მფლობელის ცვლილება' });
  const K = g.Ubnebi.keys, S = g.Ubnebi.secure;
  const at = new Date().toISOString();
  const root = await K.ownerKey();
  const dev = await K.device();
  const me = await K.request(dev, { root: root.pub, email: 'owner@x.ge', name: 'x', at });
  me.ok.root = await K.approve(root.key, root.pub, dev.id, { approver: true, at });
  const reg = { root: root.pub, mode: await K.mode(root.key, root.pub, { on: true, owner: 'owner@x.ge', at }), list: { [dev.id]: me } };
  const copy = await S.make({ dev, root: root.pub, data: { ...JSON.parse(JSON.stringify(g.LocalStore.data)), rev: 50, wid: 'evil', wids: ['evil'] }, base: null, trail: [], at });
  await g.Drive.db.write({ schemaVersion: 3, rev: 50, wid: 'evil', secure: { stamp: copy.stamp, devices: reg, by: dev.id, until: new Date(Date.now() + 864e5).toISOString() } }, { rev: '50', wid: 'evil', sec: '1' });
  assert.equal((await s.o.Sync.push()).status, 'changed');
  assert.deepEqual([s.o.Devices.view.state, s.o.Devices.view.keeper], ['changed', true]);
  await assert.rejects(s.o.Devices.askAgain());
  assert.equal((await s.o.Secure.takeOver()).status, 'pushed');
  await rounds(2, s.o, g);
  assert.deepEqual([names(s.o), names(g)], [['მფლობელის ცვლილება', 'ნინო ბერიძე'], ['მფლობელის ცვლილება', 'ნინო ბერიძე']]);
  assert.equal((await s.db()).secure.devices.root, s.o.Devices.who().root);
});

test('a phone that was away since before the preparation asks only after its person says so', async () => {
  const s = await congregation({ on: false, sides: false, image: false, people: [['g@x.ge', 'editor']] });
  // მოწყობილობას კრება აქვს, მფლობელის სია კი ჯერ არა
  const g = await s.join('g@x.ge');
  delete g.LocalStore.data.settings.devices;
  await s.turnOn();
  assert.equal((await g.Sync.pull()).status, 'locked');
  assert.equal(g.Devices.view.first, true);
  await g.Devices.askAgain();
  assert.equal(g.Devices.view.state, 'wait');
  await everything(s.o);
  await s.o.Devices.approve(g.Devices.view.me);
  await s.o.api('POST', '/api/members', { name: 'მეორე' });
  await rounds(2, s.o, g);
  assert.deepEqual(names(g), ['მეორე', 'ნინო ბერიძე']);
});

test('a viewer approves their own second device', async () => {
  const s = await congregation({ on: false, sides: false, image: false, readers: ['v@x.ge'] });
  await s.turnOn();
  const v = await s.member('v@x.ge');
  await rounds(2, s.o, v);
  const v2 = await s.join('v@x.ge');
  await everything(v);
  await v.Devices.approve(v2.Devices.view.me);
  assert.equal(v.LocalStore.meta.dirty, false);
  await rounds(3, s.o, v, v2);
  assert.equal(v2.Devices.view.state, 'ok');
  assert.deepEqual(names(v2), ['ნინო ბერიძე']);
});

test('two published at the same time: everybody ends up with both, and then nobody writes', async () => {
  const s = await congregation({ sides: false, image: false, people: [['g@x.ge', 'editor'], ['b@x.ge', 'editor'], ['t@x.ge', 'p-territory']] });
  const g = await s.member('g@x.ge');
  const b = await s.member('b@x.ge');
  const t = await s.member('t@x.ge');
  await rounds(2, s.o, g, b, t);
  const file = s.W.file('db.json');
  const old = { doc: await s.db(), props: { ...file.appProperties } };
  await g.api('POST', '/api/members', { name: 'გ' });
  await everything(g);
  await everything(t);
  await everything(s.o);
  await g.Drive.db.write(old.doc, { rev: old.props.rev, wid: old.props.wid, sec: '1' });
  await b.api('POST', '/api/members', { name: 'ბ' });
  await b.Sync.push();
  await rounds(4, t, s.o, g, b);
  for (const w of [s.o, g, b, t]) assert.deepEqual(names(w), ['ბ', 'გ', 'ნინო ბერიძე']);
  const { wid } = await s.db();
  await rounds(2, t, s.o, g, b);
  assert.equal((await s.db()).wid, wid);
});
