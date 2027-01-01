'use strict';

/* რამდენიმე მოწყობილობა ერთ კრებაში: სინქრონიზაცია, როლები, გადაცემა, აღდგენა (tools/test-devices.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, form } = require('../tools/test-devices');

const OWNER = 'owner@x.ge';
const names = (w, col) => w.LocalStore.data[col].map((x) => x.name);
const rename = (w, name) => w.api('PUT', '/api/territories/' + w.LocalStore.data.territories[0].id, form({ number: '1', name }));
const access = (file) => file.permissions.map((p) => p.emailAddress);

async function congregation() {
  const W = world();
  const o = await W.device(OWNER);
  const folder = await W.create(o, 'K');
  await o.api('POST', '/api/territories', form({ number: '1', name: 'A' }));
  await o.Sync.push();
  return { W, o, folder };
}

/** პირდაპირ Drive-ზე ჩაწერა ამ ანგარიშით, პროგრამის წესების გვერდის ავლით (გატეხილი ან გადაკეთებული კლიენტი). */
async function forge(w, fn) {
  const r = await w.Drive.remote.fetch(await w.Drive.remote.head());
  const d = r.data;
  fn(d);
  d.rev = r.rev + 1;
  d.wid = 'forged-' + d.rev;
  d.wids = [d.wid, ...(d.wids || [])];
  await w.Drive.remote.store(d, r.rev);
}
/** Drive ძველ ვერსიებს თვითონ შლის (დაახლოებით 100 ვერსიის ან 30 დღის შემდეგ): ისტორიაში მხოლოდ ბოლო keep რჩება. */
const forget = (W, keep) => {
  const f = W.file('db.json');
  f.revisions = f.revisions.slice(-keep);
};
const roleOn = (file, email) => (file.permissions.find((p) => p.emailAddress === email) || {}).role || null;

/** ერთი ჯგუფი ერთი მაუწყებლით და ანგარიშების ფაილი Drive-ზე. */
async function withReports(o) {
  const m = await o.api('POST', '/api/members', { name: 'მაია' });
  await o.api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'G1', meetings: [] }] });
  await o.api('PUT', '/api/members/' + m.id, { groupId: 'g1' });
  await o.ReportsStore.refresh();
  await o.ReportsStore.sync(true);
  await o.api('PUT', '/api/settings', { reportsFileId: o.ReportsStore.index.fileId });
  await o.Sync.push();
  return m;
}

test('უარყოფილ ცვლილებას მხოლოდ სრული უფლების მქონე ასწორებს Drive-ზე: მოწყობილობები ერთმანეთს უსასრულოდ არ აუქმებენ', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'terr@x.ge', 'p-territory');
  await W.invite(o, 'clean@x.ge', 'p-cleaning');
  const e = await W.device('terr@x.ge');
  const u = await W.device('clean@x.ge');
  await e.join(folder.id);
  await u.join(folder.id);
  // ოფლაინ სახელს ცვლის; მფლობელი ამასობაში უბნების უფლებას ართმევს
  await rename(e, 'შეცვლილი');
  await o.api('PUT', '/api/settings', { roleOf: { ...o.LocalStore.data.settings.roleOf, 'terr@x.ge': 'dispatcher' } });
  await o.Sync.push();
  await u.Sync.pull();
  await e.Sync.push();
  const revs = [];
  for (let i = 0; i < 3; i++) {
    for (const w of [u, e]) {
      await w.Sync.pull();
      if (w.LocalStore.meta.dirty) await w.Sync.push();
    }
    revs.push(e.LocalStore.data.rev);
  }
  assert.equal(new Set(revs).size, 1, 'ვერსია აღარ იზრდება');
  await o.Sync.pull();
  if (o.LocalStore.meta.dirty) await o.Sync.push();
  await e.Sync.pull();
  assert.deepEqual([...names(e, 'territories')], ['A']);
});

test('გადაცემა: მესამე მოწყობილობა ძველი მფლობელის ბოლო ცვლილებებს არ აუქმებს', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'new@x.ge', 'editor');
  await W.invite(o, 'third@x.ge', 'editor');
  const n = await W.device('new@x.ge');
  const t = await W.device('third@x.ge');
  await n.join(folder.id);
  await t.join(folder.id);
  await o.api('POST', '/api/members', { name: 'დაამატა ძველმა' });
  await rename(o, 'ძველის სახელი');
  await o.Drive.offerOwnership('new@x.ge', true);
  await o.api('PUT', '/api/settings', { handover: { from: OWNER, to: 'new@x.ge', keep: true, at: new Date().toISOString() } });
  await o.Sync.push();
  await n.Sync.pull();
  await n.Drive.acceptOwnership();
  assert.equal(W.file('db.json').ownerEmail, 'new@x.ge');
  // ახალ მფლობელს settings ჯერ არ გამოუქვეყნებია
  const r = await t.Sync.pull();
  assert.equal(r.report, undefined, 'არაფერი უარყოფილა');
  assert.deepEqual([...names(t, 'members')], ['დაამატა ძველმა']);
  assert.deepEqual([...names(t, 'territories')], ['ძველის სახელი']);
  assert.equal(t.LocalStore.meta.dirty, false);
});

test('გადაცემა არ ჩერდება ანგარიშების ფაილზე, რომელიც შეთავაზების შემდეგ გაჩნდა', async () => {
  const { W, o, folder } = await congregation();
  await withReports(o);
  await W.invite(o, 'new@x.ge', 'editor');
  await o.Drive.offerOwnership('new@x.ge', true);
  await o.api('PUT', '/api/settings', { handover: { from: OWNER, to: 'new@x.ge', keep: true, at: new Date().toISOString() } });
  await o.api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'G1', meetings: [] }, { id: 'g2', name: 'G2', meetings: [] }] });
  await o.Sync.push();
  await o.ReportsStore.refresh();
  await o.ReportsStore.sync(false);
  const n = await W.device('new@x.ge');
  await n.join(folder.id);
  assert.deepEqual([...(await n.Drive.acceptOwnership()).left], []);
  for (const f of ['db.json', 'images.pack', 'reports.json', 'reports-g1.json', 'reports-g2.json']) assert.equal(W.file(f).ownerEmail, 'new@x.ge', f);
});

test('გადაცემა: შეუთავაზებელი ანგარიშების ფაილი სიაში რჩება და მიღებას არ აჩერებს', async () => {
  const { W, o, folder } = await congregation();
  await withReports(o);
  await W.invite(o, 'new@x.ge', 'editor');
  await o.Drive.offerOwnership('new@x.ge', true);
  await o.api('PUT', '/api/settings', { handover: { from: OWNER, to: 'new@x.ge', keep: true, at: new Date().toISOString() } });
  await o.Sync.push();
  for (const p of W.file('reports-g1.json').permissions) p.pendingOwner = false;
  const n = await W.device('new@x.ge');
  await n.join(folder.id);
  assert.deepEqual([...(await n.Drive.acceptOwnership()).left], ['reports-g1.json']);
  assert.equal(W.file('db.json').ownerEmail, 'new@x.ge');
});

test('ანგარიშების უფლება მოეხსნა — ფაილებზე წვდომაც ეხსნება', async () => {
  const { W, o } = await congregation();
  await withReports(o);
  await W.invite(o, 'sec@x.ge', 'p-secretary');
  await o.ReportsStore.refresh();
  await o.ReportsStore.sync(false);
  assert.deepEqual([...access(W.file('reports-g1.json'))].includes('sec@x.ge'), true);
  await o.api('PUT', '/api/settings', { roles: o.LocalStore.data.settings.roles.map((r) => ({ ...r, caps: ['members'] })) });
  await o.Sync.push();
  await o.ReportsStore.refresh();
  await o.ReportsStore.sync(false);
  for (const f of ['reports.json', 'reports-g1.json']) assert.equal(access(W.file(f)).includes('sec@x.ge'), false, f);
});

test('მფლობელი აღარ არის: რედაქტორი ახალ კრებას ქმნის, სტენდი და ანგარიშებიც გადაჰყავს', async () => {
  const { W, o, folder } = await congregation();
  const m = await withReports(o);
  await o.ReportsStore.mutate('g1', (d) => o.Ubnebi.reports.setEntry(d, '2026-11', m.id, { shared: true }));
  await o.ReportsStore.sync(true);
  const standId = await o.StandStore.createFile();
  await o.api('PUT', '/api/settings', { standFileId: standId });
  await o.Sync.push();
  await W.invite(o, 'ed@x.ge', 'p-secretary');
  await o.ReportsStore.refresh();
  await o.ReportsStore.sync(false);
  const e = await W.device('ed@x.ge');
  await e.join(folder.id);
  // ამ მოწყობილობაზე ანგარიშები უკვე ჩანდა
  await e.ReportsStore.adopt(await o.ReportsStore.copy());
  for (const f of W.files()) if (f.ownerEmail === OWNER) W.drive.files.delete(f.id);

  await W.create(e, 'K ახალი');
  assert.equal(e.LocalStore.meta.role, 'owner');
  const s = e.LocalStore.data.settings;
  assert.equal(s.congregationName, 'K ახალი');
  assert.deepEqual({ ...s.roleOf }, {}, 'როლები თავიდან ინიშნება');
  assert.notEqual(s.standFileId, standId);
  assert.deepEqual([...names(e, 'territories')], ['A']);
  await e.ReportsStore.refresh();
  await e.ReportsStore.sync(true);
  const f = W.file('reports-g1.json');
  assert.equal(f.ownerEmail, 'ed@x.ge');
  const doc = e.ReportsStore.groups().find((g) => g.doc.groupId === 'g1').doc;
  assert.equal(e.Ubnebi.reports.entryOf(doc, '2026-11', m.id).shared, true);
});

test('უფრო ახალი ვერსიის მონაცემს ძველი პროგრამა არ იღებს და არ გადააწერს', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'ed@x.ge', 'editor');
  const e = await W.device('ed@x.ge');
  await e.join(folder.id);
  const db = W.file('db.json');
  const raw = JSON.parse(await db.content.text());
  assert.equal(e.Ubnebi.domain.tooNew(raw), false);
  assert.equal(e.Ubnebi.domain.tooNew({ ...raw, schemaVersion: raw.schemaVersion + 1 }), true);
  e.Ubnebi.domain.tooNew = () => true;
  await o.api('POST', '/api/members', { name: 'ახალი' });
  await o.Sync.push();
  await rename(e, 'ჩემი');
  await assert.rejects(e.Sync.pull(), /უფრო ახალი ვერსიითაა/);
  await assert.rejects(e.Sync.push(), /უფრო ახალი ვერსიითაა/);
  assert.equal(e.LocalStore.meta.dirty, true, 'ცვლილება მოწყობილობაზე რჩება');
});

test('სავსე Drive „უფლება არ არის“-ად აღარ ჩანს', async () => {
  const { o } = await congregation();
  const real = o.fetch;
  const full = { error: { code: 403, message: 'The user’s Drive storage quota has been exceeded.', errors: [{ reason: 'storageQuotaExceeded' }] } };
  o.fetch = (u, i) => (/\/upload\//.test(String(u.url || u)) ? Promise.resolve(new Response(JSON.stringify(full), { status: 403 })) : real(u, i));
  await rename(o, 'x');
  await assert.rejects(o.Sync.push(), /Google Drive სავსეა/);
  o.fetch = real;
  await o.Sync.push();
  assert.equal(o.LocalStore.meta.dirty, false);
});

test('სურათი, რომელიც არსად არის, პაკეტს ყოველ გამოქვეყნებაზე თავიდან აღარ ატვირთავს', async () => {
  const { W, o } = await congregation();
  await o.LocalStore.sync.atomic(async () => {
    o.LocalStore.data.territories[0].image = 'gone.jpg';
    await o.LocalStore.sync.save();
  });
  const pack = W.file('images.pack').id;
  await o.api('POST', '/api/members', { name: 'm' });
  W.drive.log.length = 0;
  await o.Sync.push();
  assert.equal(W.drive.log.filter((l) => l.startsWith('PATCH /upload') && l.includes(pack)).length, 0);
});

test('დღის ასლი: სტენდი კრების საქაღალდეში, ანგარიშები — პირადში; ერთი სახის გაწმენდა მეორეს არ ეხება', async () => {
  const { W, o } = await congregation();
  await withReports(o);
  const json = JSON.parse(JSON.stringify(o.LocalStore.data));
  assert.equal(await o.Drive.dailyBackup(json, '2026-12-22', { stand: o.Ubnebi.stand.empty(), reports: [{ groupId: 'g1' }] }), true);
  const [db, st, rep] = ['db', 'stand', 'reports'].map((p) => W.file(`backup-jw-${p}-2026-12-22.json`));
  assert.ok(db && st && rep);
  assert.ok(!W.file('reports-2026-12-22.json'), 'ასლი ჯგუფის ფაილს არ ჰგავს');
  assert.deepEqual([...st.parents], [...db.parents]);
  assert.notDeepEqual([...rep.parents], [...db.parents], 'ანგარიშების ასლი სხვა საქაღალდეშია');
  const days = Array.from({ length: 20 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
  const list = [...days.map((d) => `db-${d}.json`), ...days.map((d) => `stand-${d}.json`)];
  const drop = [...o.Drive.backupsToDrop(list, 'stand')];
  assert.ok(drop.length > 0 && drop.every((n) => n.startsWith('stand-')));
  // ძველი სახელით შენახული ასლი შემდეგ შენახვაზე გადაერქმევა, მეორე ცალი არ ჩნდება
  db.name = 'db-2026-12-22.json';
  rep.name = 'reports-2026-12-22.json';
  assert.equal(await o.Drive.dailyBackup(json, '2026-12-23', { stand: o.Ubnebi.stand.empty(), reports: [{ groupId: 'g1' }] }), true);
  assert.equal(db.name, 'backup-jw-db-2026-12-22.json');
  assert.equal(rep.name, 'backup-jw-reports-2026-12-22.json');
  assert.ok(W.file('backup-jw-db-2026-12-23.json') && W.file('backup-jw-reports-2026-12-23.json'));
  assert.equal(W.files().filter((f) => /db-2026-12-22\.json$/.test(f.name)).length, 1);
});

test('ანგარიში, რომელიც სინქრონიზაციის შუაში შეიცვალა, არც მოწყობილობაზე იკარგება და არც Drive-ზე', async () => {
  const { W, o } = await congregation();
  const m = await withReports(o);
  const R = o.Ubnebi.reports;
  const m2 = await o.api('POST', '/api/members', { name: 'ლია' });
  await o.api('PUT', '/api/members/' + m2.id, { groupId: 'g1' });
  await o.ReportsStore.refresh();
  for (let i = 1; i <= 12; i++) {
    await o.ReportsStore.mutate('g1', (d) => R.setEntry(d, '2026-11', m.id, { studies: i }));
    const running = o.ReportsStore.sync(false);
    await new Promise((r) => setTimeout(r, i * 2)); // სინქრონიზაციის სხვადასხვა მომენტში
    await o.ReportsStore.mutate('g1', (d) => R.setEntry(d, '2026-11', m2.id, { studies: i }));
    await running;
    await o.ReportsStore.sync(false);
    const onDrive = JSON.parse(await W.file('reports-g1.json').content.text());
    const local = o.ReportsStore.groups().find((g) => g.doc.groupId === 'g1').doc;
    for (const d of [onDrive, local]) assert.deepEqual([m.id, m2.id].map((id) => R.entryOf(d, '2026-11', id).studies), [i, i]);
  }
});

test('ახალი ჯგუფის ფაილი მფლობელის მეორე მოწყობილობიდანაც არ უზიარდება ერთი ჯგუფის ზედამხედველს', async () => {
  const { W, o, folder } = await congregation();
  await withReports(o);
  await W.invite(o, 'over@x.ge', 'dispatcher');
  // ზედამხედველს მხოლოდ თავისი ჯგუფი აქვს (როგორც „მოწვევა ანგარიშებზე“)
  const perm = W.file('db.json').permissions.find((p) => p.emailAddress === 'over@x.ge');
  W.file('reports.json').permissions.push({ ...perm, role: 'reader' });
  W.file('reports-g1.json').permissions.push({ ...perm, role: 'writer' });
  await o.ReportsStore.setFull([]);
  await o.ReportsStore.sync(false);
  const o2 = await W.device(OWNER);
  await o2.join(folder.id);
  await o2.ReportsStore.refresh();
  await o2.ReportsStore.sync(true);
  await o2.api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'G1', meetings: [] }, { id: 'g2', name: 'G2', meetings: [] }] });
  await o2.Sync.push();
  await o2.ReportsStore.refresh();
  await o2.ReportsStore.sync(true);
  assert.ok(W.file('reports-g2.json'), 'ფაილი შეიქმნა');
  assert.equal(access(W.file('reports-g2.json')).includes('over@x.ge'), false);
});

test('საქაღალდეში ორი db.json აღმოჩნდა — ყველა მოწყობილობა ერთსა და იმავეს ირჩევს (უფრო ახალს)', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'ed@x.ge', 'editor');
  const db = W.file('db.json');
  const copy = { ...db, id: 'zz-old', appProperties: { ...db.appProperties, rev: '0' }, permissions: db.permissions.map((p) => ({ ...p })) };
  const rest = W.files();
  W.drive.files.clear();
  for (const f of [copy, ...rest]) W.drive.files.set(f.id, f);
  const e = await W.device('ed@x.ge');
  await e.join(folder.id);
  assert.equal(e.Drive.state.folder.dbId, db.id);
});

const roleOf = (file, email) => (file.permissions.find((p) => p.emailAddress === email) || {}).role || null;
/** ერთი ჯგუფის ზედამხედველი: სარჩევი წაკითხვით, თავისი ჯგუფის ფაილი ჩაწერით (როგორც „მოწვევა ანგარიშებზე“). */
async function inviteOverseer(o, email) {
  await o.Drive.reports.share(o.ReportsStore.index.fileId, email, 'reader', false);
  await o.Drive.reports.share(o.ReportsStore.groups().find((g) => g.id === 'g1').fileId, email, 'writer', false);
  await o.ReportsStore.setFull([]);
  await o.ReportsStore.sync(false);
}
const offer = async (o, email) => {
  const had = await o.Drive.offerOwnership(email, true);
  await o.api('PUT', '/api/settings', { handover: { from: OWNER, to: email, keep: true, at: new Date().toISOString(), had } });
  await o.Sync.push();
};
/** როგორც handover.js → cancelHandover. */
const cancel = async (o) => {
  const s = o.LocalStore.data.settings;
  await o.Drive.offerOwnership(s.handover.to, false, { had: s.handover.had, role: o.Ubnebi.domain.capsOf(s, s.handover.to).includes('reports') });
  await o.api('PUT', '/api/settings', { handover: null });
  await o.Sync.push();
};

test('მფლობელის მეორე მოწყობილობის ძველი სია ახლად მოწვეულ ზედამხედველს წვდომას არ უხსნის', async () => {
  const { W, o, folder } = await congregation();
  await withReports(o);
  await W.invite(o, 'x@x.ge', 'p-secretary');
  await o.ReportsStore.refresh();
  await o.ReportsStore.sync(false);
  const phone = await W.device(OWNER);
  await phone.join(folder.id);
  await phone.ReportsStore.refresh();
  await phone.ReportsStore.sync(false); // ამ მოწყობილობამ x მდივნად დაიმახსოვრა
  await o.api('PUT', '/api/settings', { roleOf: { 'x@x.ge': 'dispatcher' } });
  await o.Sync.push();
  await o.ReportsStore.sync(false);
  assert.equal(roleOf(W.file('reports-g1.json'), 'x@x.ge'), null, 'როლით მიცემული წვდომა მოიხსნა');
  await inviteOverseer(o, 'x@x.ge');
  await phone.Sync.pull();
  await phone.ReportsStore.refresh();
  await phone.ReportsStore.sync(false);
  assert.equal(roleOf(W.file('reports.json'), 'x@x.ge'), 'reader');
  assert.equal(roleOf(W.file('reports-g1.json'), 'x@x.ge'), 'writer');
});

test('მფლობელობის შეთავაზება გაუქმდა — ანგარიშების ფაილებზე ისევ ის წვდომაა, რაც მანამდე იყო', async () => {
  const { W, o } = await congregation();
  await withReports(o);
  await W.invite(o, 'plain@x.ge', 'editor');
  await W.invite(o, 'over@x.ge', 'dispatcher');
  await W.invite(o, 'sec@x.ge', 'p-secretary');
  await o.ReportsStore.refresh();
  await o.ReportsStore.sync(false);
  await o.api('PUT', '/api/settings', { strictRoles: true, roleOf: { ...o.LocalStore.data.settings.roleOf, 'plain@x.ge': 'dispatcher' } });
  await o.ReportsStore.sync(false);
  await inviteOverseer(o, 'over@x.ge');
  const see = (email) => ['reports.json', 'reports-g1.json'].map((f) => roleOf(W.file(f), email));
  for (const [email, before] of [['plain@x.ge', [null, null]], ['over@x.ge', ['reader', 'writer']], ['sec@x.ge', ['writer', 'writer']]]) {
    assert.deepEqual(see(email), before, email + ' — მანამდე');
    await offer(o, email);
    assert.deepEqual(see(email), ['writer', 'writer'], email + ' — შეთავაზებისას');
    // შეთავაზების დროს ახალი ჯგუფის ფაილიც ჩნდება
    const gs = [...o.LocalStore.data.settings.groups];
    const id = 'n' + gs.length;
    await o.api('PUT', '/api/settings', { groups: [...gs, { id, name: id, meetings: [] }] });
    await o.ReportsStore.refresh();
    await o.ReportsStore.sync(false);
    assert.equal(roleOf(W.file('reports-' + id + '.json'), email), 'writer');
    await cancel(o);
    assert.deepEqual(see(email), before, email + ' — გაუქმების შემდეგ');
    assert.equal(roleOf(W.file('reports-' + id + '.json'), email), email === 'sec@x.ge' ? 'writer' : null);
  }
});

test('შეთავაზება შუაში ჩავარდა — ანგარიშების წვდომაც უკან ბრუნდება', async () => {
  const { W, o } = await congregation();
  await withReports(o);
  await W.invite(o, 'plain@x.ge', 'dispatcher');
  const real = o.fetch;
  o.fetch = (u, i) => (i && i.method === 'PATCH' && /pendingOwner":true/.test(String(i.body)) ? Promise.resolve(new Response('{}', { status: 400 })) : real(u, i));
  await assert.rejects(o.Drive.offerOwnership('plain@x.ge', true));
  o.fetch = real;
  for (const f of ['reports.json', 'reports-g1.json']) assert.equal(roleOf(W.file(f), 'plain@x.ge'), null, f);
});

test('როლს ანგარიშები მოეხსნა გადაცემის დროს — ახალ მფლობელს ფაილები რჩება', async () => {
  const { W, o } = await congregation();
  await withReports(o);
  await W.invite(o, 'sec@x.ge', 'p-secretary');
  await W.invite(o, 'sec2@x.ge', 'p-secretary');
  await o.ReportsStore.refresh();
  await o.ReportsStore.sync(false);
  await offer(o, 'sec@x.ge');
  await o.api('PUT', '/api/settings', { roles: o.LocalStore.data.settings.roles.map((r) => ({ ...r, caps: ['members'] })) });
  await o.ReportsStore.dropAccess(['sec@x.ge', 'sec2@x.ge']); // settings.js → როლების შენახვა
  for (const f of ['reports.json', 'reports-g1.json']) {
    assert.equal(W.file(f).permissions.find((p) => p.emailAddress === 'sec@x.ge').pendingOwner, true, f);
    assert.equal(roleOf(W.file(f), 'sec2@x.ge'), null, f);
  }
});

test('მფლობელობა პირდაპირ Drive-ში გადავიდა: ძველი მფლობელი როლებს მხოლოდ გადაცემამდე ცვლის', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'new@x.ge', 'editor');
  await W.invite(o, 'third@x.ge', 'editor');
  const t = await W.device('third@x.ge');
  await t.join(folder.id);
  const roles = (w) => w.LocalStore.data.settings.roleOf;
  await o.api('PUT', '/api/settings', { roleOf: { ...roles(o), 'before@x.ge': 'editor' } });
  await o.Sync.push();
  for (const f of W.files()) {
    if (f.ownerEmail !== OWNER) continue;
    f.ownerEmail = 'new@x.ge';
    f.permissions = f.permissions.filter((p) => p.emailAddress !== 'new@x.ge').concat({ id: 'u-' + OWNER, type: 'user', role: 'writer', emailAddress: OWNER });
  }
  await t.Sync.pull();
  assert.equal(roles(t)['before@x.ge'], 'editor', 'გადაცემამდე გამოქვეყნებული ძალაშია');
  // ძველი მფლობელის მოწყობილობა თვითონვე ხვდება, რომ მფლობელი აღარ არის: ცვლილებას არ აქვეყნებს და ამას ეუბნება
  await o.api('PUT', '/api/settings', { roleOf: { ...roles(o), 'after@x.ge': 'editor' } });
  const mine = await o.Sync.push();
  assert.deepEqual([...mine.report.own].map((x) => x.id), ['roleOf']);
  assert.equal(roles(o)['after@x.ge'], undefined);
  // პროგრამის გვერდის ავლით, პირდაპირ Drive-ზე ჩაწერილს კი მესამე მოწყობილობა უარყოფს
  await forge(o, (d) => { d.settings.roleOf['after@x.ge'] = 'editor'; });
  const r = await t.Sync.pull();
  assert.equal(roles(t)['after@x.ge'], undefined, 'გადაცემის შემდეგ — აღარ');
  assert.ok(r.report && r.report.rejected.length);
});

test('დღის ასლი, რომელსაც სტენდი ან ანგარიშები აკლია, დასრულებულად არ ითვლება და შემდეგ ივსება', async () => {
  const { W, o } = await congregation();
  await withReports(o);
  const json = JSON.parse(JSON.stringify(o.LocalStore.data));
  await o.Drive.dailyBackup(json, '2026-12-22', { missing: 'სტენდი' });
  assert.ok(W.file('backup-jw-db-2026-12-22.json'));
  assert.equal(o.Drive.backupState().error, 'სტენდი');
  assert.equal(await o.Drive.dailyBackup(json, '2026-12-22', { stand: o.Ubnebi.stand.empty() }), true);
  assert.ok(W.file('backup-jw-stand-2026-12-22.json'));
  assert.equal(W.files().filter((f) => f.name === 'backup-jw-db-2026-12-22.json').length, 1);
  assert.equal(o.Drive.backupState().error, null);
  assert.equal(await o.Drive.dailyBackup(json, '2026-12-22', {}), false);
});

test('უბნების შემქმნელი უბანს ამატებს და საზღვარს ხაზავს, გაცემა კი არ შეუძლია; მომსახურე — პირიქით', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'maker@x.ge', 'p-create');
  await W.invite(o, 'serv@x.ge', 'p-service');
  const m = await o.api('POST', '/api/members', { name: 'მაია' });
  await o.Sync.push();
  const c = await W.device('maker@x.ge');
  const s = await W.device('serv@x.ge');
  await c.join(folder.id);
  await s.join(folder.id);
  const geometry = { type: 'Polygon', coordinates: [[[44.8, 41.7], [44.81, 41.7], [44.81, 41.71], [44.8, 41.7]]] };
  const t = await c.api('POST', '/api/territories', form({ number: '77', name: 'ახალი', geometry: JSON.stringify(geometry) }));
  const issue = { territoryId: t.id, memberId: m.id, assignedAt: '2026-12-01' };
  await assert.rejects(c.api('POST', '/api/assignments', issue));
  await c.Sync.push();
  await o.Sync.pull();
  const got = o.LocalStore.data.territories.find((x) => x.number === '77');
  assert.ok(got && got.geometry, 'მფლობელმა უბანი საზღვრით მიიღო');
  await s.Sync.pull();
  await assert.rejects(s.api('POST', '/api/territories', form({ number: '78', name: 'უცხო' })));
  await s.api('POST', '/api/assignments', issue);
  await s.Sync.push();
  await o.Sync.pull();
  assert.ok(o.LocalStore.data.assignments.some((a) => a.territoryId === t.id && !a.returnedAt), 'გაცემა მიღებულია');
});

test('ვერსიების ისტორია აღარ წვდება: როლები შეუმოწმებლად არ მიიღება, დანარჩენი მონაცემები კი მიიღება', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'disp@x.ge', 'dispatcher');
  await W.invite(o, 'ed@x.ge', 'editor');
  const d = await W.device('disp@x.ge');
  const e = await W.device('ed@x.ge');
  await d.join(folder.id);
  await e.join(folder.id);
  await forge(d, (x) => {
    x.settings.roleOf['disp@x.ge'] = 'editor';
    x.settings.formerOwners = [{ email: 'disp@x.ge', until: '2099-01-01T00:00:00.000Z' }];
    x.settings.congregation = 'ახალი სახელი';
  });
  forget(W, 1);
  // რედაქტორის მოწყობილობა: ძველი როლები რჩება და ამას ამბობს
  const re = await e.Sync.pull();
  assert.deepEqual([...re.report.unverified], ['held']);
  assert.equal(e.LocalStore.data.settings.roleOf['disp@x.ge'], 'dispatcher');
  assert.deepEqual([...e.LocalStore.data.settings.formerOwners], []);
  // მფლობელის მოწყობილობა: თავის როლებს ტოვებს და ისევ აქვეყნებს
  const ro = await o.Sync.pull();
  assert.deepEqual([...ro.report.unverified], ['held-owner']);
  assert.equal(o.LocalStore.data.settings.roleOf['disp@x.ge'], 'dispatcher');
  assert.equal(o.LocalStore.meta.dirty, true);
  await o.Sync.push();
  const onDrive = (await o.Drive.remote.fetch(await o.Drive.remote.head())).data;
  assert.equal(onDrive.settings.roleOf['disp@x.ge'], 'dispatcher', 'Drive-ზე როლი გასწორდა');
  // ყალბი „ყოფილი მფლობელი“ ძალაში არ შესულა: მომდევნო გაყალბება ჩვეულებრივ უარიყოფა
  await forge(d, (x) => { x.settings.roleOf['disp@x.ge'] = 'editor'; x.territories[0].name = 'გატეხილი'; });
  const again = await o.Sync.pull();
  assert.ok(again.report.rejected.length >= 2);
  assert.equal(o.LocalStore.data.settings.roleOf['disp@x.ge'], 'dispatcher');
  assert.deepEqual([...names(o, 'territories')], ['A']);
  // რედაქტორთან მფლობელის გამოქვეყნებული როლები უკვე შემოწმებულად მოდის
  await o.Sync.push();
  const last = await e.Sync.pull();
  assert.ok(!(last.report && last.report.unverified));
  assert.equal(e.LocalStore.data.settings.roleOf['disp@x.ge'], 'dispatcher');
});

test('მფლობელის ახალი მოწყობილობა პირველ ჩამოტვირთვაზევე ამოწმებს ავტორებს: ყალბ როლს არ იღებს', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'disp@x.ge', 'dispatcher');
  const d = await W.device('disp@x.ge');
  await d.join(folder.id);
  await forge(d, (x) => { x.settings.roleOf['disp@x.ge'] = 'editor'; });
  const o2 = await W.device(OWNER);
  await o2.join(folder.id);
  assert.equal(o2.LocalStore.data.settings.roleOf['disp@x.ge'], 'dispatcher');
  // ახალი მოწყობილობა რომ პირველი გამოაქვეყნებს, ყალბი როლი მისი ხელმოწერით აღარ „თეთრდება“
  await o2.api('POST', '/api/members', { name: 'ახალი' });
  await o2.Sync.push();
  await o.Sync.pull();
  assert.equal(o.LocalStore.data.settings.roleOf['disp@x.ge'], 'dispatcher');
});

test('როლი შემიცვალეს, სანამ გამოვაქვეყნებდი: რაც აღარ შემიძლია, არ ქვეყნდება და ამას ვიგებ', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'terr@x.ge', 'p-territory');
  const b = await W.device('terr@x.ge');
  await b.join(folder.id);
  await rename(b, 'ჩემი');
  await o.api('PUT', '/api/settings', { roleOf: { ...o.LocalStore.data.settings.roleOf, 'terr@x.ge': 'dispatcher' } });
  await o.Sync.push();
  const r = await b.Sync.push();
  assert.equal(r.report.own.length, 1);
  assert.equal(r.report.own[0].collection, 'territories');
  assert.deepEqual([...names(b, 'territories')], ['A']);
  // მფლობელთან უარსაყოფი აღარაფერი მიდის
  const seen = await o.Sync.pull();
  assert.ok(!(seen.report && seen.report.rejected && seen.report.rejected.length));
  assert.deepEqual([...names(o, 'territories')], ['A']);
});

test('წვდომის მოხსნა: ანგარიშების ფაილები პირველი იხსნება; თუ რომელიმეზე ვერ მოიხსნა, ადამიანი სიაში რჩება', async () => {
  const { W, o } = await congregation();
  await withReports(o);
  const e = 'u@x.ge';
  await o.Drive.invite(e, 'writer', '');
  const index = o.ReportsStore.index.fileId;
  await o.Drive.reports.share(index, e, 'reader', false);
  const group = W.file('reports-g1.json');
  await o.Drive.reports.share(group.id, e, 'writer', false);
  const real = o.fetch;
  o.fetch = (u, i) => (i && i.method === 'DELETE' && String(u.url || u).includes(group.id) ? Promise.resolve(new Response('{"error":{"code":400}}', { status: 400 })) : real(u, i));
  await assert.rejects(o.Drive.revoke('u-' + e));
  o.fetch = real;
  assert.ok((await o.Drive.members()).some((p) => p.id === 'u-' + e), 'წევრების სიაში ისევ ჩანს');
  assert.ok((await o.Drive.reports.people(index)).some((p) => p.id === 'u-' + e), 'სარჩევზეც');
  await o.Drive.revoke('u-' + e);
  for (const f of W.files()) assert.equal(roleOn(f, e), null, f.name);
});

test('Drive ფაილზე ძველ უფლებას დაგვიანებით ცვლის: მნახველად გადაყვანა და მოხსნა მაინც ბოლომდე სრულდება', async () => {
  const { W, o } = await congregation();
  const e = 'late@x.ge';
  await W.invite(o, e, 'editor');
  W.drive.permissionLag = 2;
  await o.Drive.changeRole('u-' + e, 'reader');
  assert.equal(roleOn(W.file('უბნები — K'), e), 'reader');
  assert.equal(roleOn(W.file('db.json'), e), null, 'ფაილზე ცალკე უფლება არ გაჩნდა');
  // ფაილს საკუთარი უფლებაც აქვს (ყოფილი მფლობელი): უარის შემდეგ თავიდან ცდის
  W.file('db.json').permissions.push({ id: 'u-' + e, type: 'user', role: 'writer', emailAddress: e });
  await o.Drive.changeRole('u-' + e, 'reader');
  assert.equal(roleOn(W.file('db.json'), e), 'reader');
  await o.Drive.revoke('u-' + e);
  for (const f of W.files()) assert.equal(roleOn(f, e), null, f.name);
});

test('db.json ნაგავში: მფლობელის აპი იმავე ფაილს აბრუნებს, მეორე არ იქმნება', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'ed@x.ge', 'editor');
  const e = await W.device('ed@x.ge');
  await e.join(folder.id);
  const all = (n) => W.files().filter((f) => f.name === n);
  const db = W.file('db.json');
  // მოწვეული ვერ აღადგენს და მეორე ფაილს არ ქმნის
  db.trashed = true;
  await e.api('POST', '/api/members', { name: 'ed' });
  await assert.rejects(e.Sync.push());
  assert.equal(db.trashed, true);
  // მფლობელის მოწყობილობა, რომელმაც id იცის, და ახალი, რომელმაც არ იცის
  await o.api('POST', '/api/members', { name: 'own' });
  await o.Sync.push();
  assert.equal(db.trashed, false);
  db.trashed = W.file('images.pack').trashed = true;
  const o2 = await W.device(OWNER);
  await o2.join(folder.id);
  assert.equal(db.trashed, false);
  await e.Sync.push();
  await o.Sync.pull();
  assert.deepEqual([...o.LocalStore.data.members.map((m) => m.name)].sort(), ['ed', 'own']);
  assert.equal(all('db.json').length, 1);
  assert.equal(all('images.pack').length, 1);
  // სამუდამოდ წაშლილი: მფლობელის ასლიდან ახალი იქმნება
  W.drive.files.delete(db.id);
  await o.Sync.push();
  assert.equal(all('db.json').length, 1);
});

test('გამოქვეყნება სურათების ფონური ჩამოტვირთვის დროს არ ჩერდება', async () => {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'ed@x.ge', 'editor');
  const add = (w, number) => {
    const f = new FormData();
    f.append('number', number);
    f.append('image', new Blob([new Uint8Array(500).fill(Number(number))], { type: 'image/png' }), 'x.png');
    return w.api('POST', '/api/territories', f);
  };
  for (const n of ['2', '3', '4']) await add(o, n);
  await o.Sync.push();
  const e = await W.device('ed@x.ge');
  const read = e.Drive.remote.readImage;
  let calls = 0;
  // ჯერ ფონური ჩამოტვირთვა მთავრდება, მერე — გამოქვეყნებისა
  e.Drive.remote.readImage = async (id) => {
    await new Promise((r) => setTimeout(r, ++calls <= 3 ? 40 : 150));
    return read(id);
  };
  await e.join(folder.id);
  await add(e, '5');
  const r = await e.Sync.push();
  assert.equal(r.status, 'pushed');
  assert.ok(calls >= 6, 'ორივე ჩამოტვირთვა ერთდროულად მიდიოდა');
  assert.equal(e.Sync.state.images, null);
  await o.Sync.pull();
  assert.equal(o.LocalStore.data.territories.filter((t) => t.image).length, 4);
});

test('მნახველად გადაყვანა ანგარიშების ფაილებს ართმევს; გაუქმებული შეთავაზება რედაქტორობას არ უბრუნებს', async () => {
  const { W, o } = await congregation();
  await withReports(o);
  const e = 'sec@x.ge';
  await W.invite(o, e, 'p-secretary');
  const had = await o.Drive.offerOwnership(e, true, { role: true });
  assert.equal(roleOn(W.file('reports.json'), e), 'writer');
  await o.Drive.changeRole('u-' + e, 'reader');
  assert.equal(roleOn(W.file('reports.json'), e), null);
  assert.equal(roleOn(W.file('reports-g1.json'), e), null);
  assert.equal(roleOn(W.file('db.json'), e), 'reader');
  await o.Drive.offerOwnership(e, false, { had, role: false });
  assert.equal(roleOn(W.file('db.json'), e), 'reader', 'მნახველი რჩება');
  assert.ok(!W.files().some((f) => f.permissions.some((p) => p.emailAddress === e && p.pendingOwner)));
});

/* Drive სხვის ჩაწერას რამდენიმე წამის დაგვიანებით აჩვენებს: ერთდროულ გამოქვეყნებაზე ერთი მეორეს ფარავს (ნამდვილ Google-ზე ნანახი). */
async function pair() {
  const { W, o, folder } = await congregation();
  await W.invite(o, 'g@x.ge', 'editor');
  const g = await W.device('g@x.ge');
  await g.join(folder.id);
  await g.Sync.pull();
  return { o, g };
}
/** g-ს ატვირთვის წინ სხვა მოწყობილობა ასწრებს: g მის ჩაწერას ვერ ხედავს და ფარავს. */
const raceBefore = (g, fn) => {
  const f = g.fetch;
  let raced = false;
  g.fetch = async (u, i) => {
    if (!raced && i && i.method === 'PATCH' && String(u).includes('/upload/')) {
      raced = true;
      await fn();
    }
    return f(u, i);
  };
  return () => raced;
};
const settle = async (...ws) => {
  for (let i = 0; i < 3; i++)
    for (const w of ws) {
      await w.Sync.pull();
      if (w.LocalStore.meta.dirty) await w.Sync.push();
    }
};
const people = (w) => Array.from(w.LocalStore.data.members.filter((m) => !m.deletedAt).map((m) => m.name)).sort();

test('ზედიზედ ორი გამოქვეყნება გადაიფარა: არცერთი არ იკარგება', async () => {
  const { o, g } = await pair();
  await g.api('POST', '/api/members', { name: 'გიორგი' });
  const raced = raceBefore(g, async () => {
    await o.api('POST', '/api/members', { name: 'პირველი' });
    await o.Sync.push();
    await o.api('POST', '/api/members', { name: 'მეორე' });
    await o.Sync.push();
  });
  await g.Sync.push();
  assert.equal(raced(), true);
  await settle(o, g);
  for (const w of [o, g]) assert.deepEqual(people(w), ['გიორგი', 'მეორე', 'პირველი']);
});

test('გადაფარვის მერე ახალი ველი ძველით არ იცვლება: შერწყმა იმ ასლიდან ითვლება, რომელიც მეორე მხარემ ნახა', async () => {
  const { o, g } = await pair();
  await rename(o, 'N1');
  await o.Sync.push();
  await g.Sync.pull(); // g-მ N1 ნახა
  await rename(o, 'N2');
  await new Promise((r) => setTimeout(r, 5));
  await g.api('PUT', '/api/territories/' + g.LocalStore.data.territories[0].id, form({ number: '1', notes: 'შენიშვნა' }));
  const raced = raceBefore(g, () => o.Sync.push());
  await g.Sync.push();
  assert.equal(raced(), true);
  await settle(o, g);
  for (const w of [o, g]) assert.deepEqual([w.LocalStore.data.territories[0].name, w.LocalStore.data.territories[0].notes], ['N2', 'შენიშვნა']);
});

/* ---------------- სტენდი და ანგარიშები: ორი ერთდროული ატვირთვა ერთი ვერსიიდან ----------------
   Drive-ზე ატვირთვა ორი მოთხოვნაა (ვერსიის წაკითხვა, მერე ჩაწერა). ორივე მოწყობილობა შემოწმებას გადის, სანამ მეორე ჩაწერს:
   ორივე ერთსა და იმავე ნომერს წერს და მეორე პირველს ფარავს. db.json-ს ამისგან wid იცავს, ამ ფაილებს — ატვირთვის კვალი. */

/** ამ ფაილში ჩაწერა (PATCH) ჩერდება, სანამ go() არ გამოიძახება; reached — ჩაწერამდე მივიდა (შემოწმება უკვე გავლილია). */
function holdWrites(w, fileId) {
  const real = w.fetch;
  let open;
  let arrived;
  const gate = new Promise((r) => (open = r));
  const reached = new Promise((r) => (arrived = r));
  w.fetch = (u, i) => {
    if (!i || i.method !== 'PATCH' || !String(u).includes(fileId)) return real(u, i);
    arrived();
    return gate.then(() => real(u, i));
  };
  return {
    reached,
    go() {
      w.fetch = real;
      open();
    },
  };
}
/** a და b ერთდროულად ტვირთავენ ფაილს: ჯერ a-ს ჩაწერა სრულდება, მერე b-ს (b ფარავს a-ს). */
async function collide(fileId, a, runA, b, runB) {
  const ha = holdWrites(a, fileId);
  const hb = holdWrites(b, fileId);
  const pa = runA();
  const pb = runB();
  await Promise.all([ha.reached, hb.reached]);
  ha.go();
  const ra = await pa;
  hb.go();
  return [ra, await pb];
}

test('სტენდი: ორმა ერთ ცვლაში ერთდროულად ჩაწერა და Drive-ზე ერთმა მეორე დაფარა — ორივე ადამიანი რჩება', async () => {
  const { W, o, folder } = await congregation();
  const standId = await o.StandStore.createFile();
  await o.api('PUT', '/api/settings', { standFileId: standId });
  await o.StandStore.mutate((d) => {
    d.slots = [{ id: 's1', date: '2030-01-05', from: '10:00', to: '12:00', who: 'any', count: 2, memberIds: [], notes: '', updatedAt: new Date().toISOString() }];
  });
  await o.StandStore.sync();
  await o.Sync.push();
  await W.invite(o, 'ed@x.ge', 'editor');
  const e = await W.device('ed@x.ge');
  await e.join(folder.id);
  await e.StandStore.refresh();
  await e.StandStore.sync();
  const ids = (w) => Array.from(w.StandStore.doc.slots.find((x) => x.id === 's1').memberIds).sort();
  assert.deepEqual(ids(e), []);
  const put = (w, id) => w.StandStore.mutate((d) => void (d.slots.find((x) => x.id === 's1').memberIds = [id]));
  const rev = () => Number(W.file('stand.json').appProperties.rev);
  const onDrive = async () => JSON.parse(await W.file('stand.json').content.text()).slots.find((x) => x.id === 's1').memberIds;

  await put(o, 'm1');
  await put(e, 'm2');
  const before = rev();
  const [ro, re] = await collide(standId, o, () => o.StandStore.sync(), e, () => e.StandStore.sync());
  assert.deepEqual([ro.pushed, re.pushed, rev()], [true, true, before + 1], 'ორივემ ერთი და იგივე ვერსია დაწერა');
  assert.deepEqual(await onDrive(), ['m2'], 'Drive-ზე მეორის ვერსიაა');

  for (const w of [o, e, o]) await w.StandStore.sync();
  assert.deepEqual(ids(o), ['m1', 'm2']);
  assert.deepEqual(ids(e), ['m1', 'm2']);
  assert.deepEqual([...(await onDrive())].sort(), ['m1', 'm2']);

  // რიგრიგობით მუშაობაზე კვალი არ მოქმედებს: ერთმა ჩაწერილები სხვით შეცვალა — ძველები არ ბრუნდება
  await put(o, 'm3');
  await o.StandStore.sync();
  await e.StandStore.sync();
  await put(e, 'm4');
  await e.StandStore.sync();
  await o.StandStore.sync();
  assert.deepEqual([ids(o), ids(e)], [['m4'], ['m4']]);
});

test('ანგარიშები: „ყველა ჯგუფზე მოწვეულთა“ სიის ცვლილება ერთდროულმა ატვირთვამ დაფარა — სია ძველზე არ ბრუნდება', async () => {
  const { W, o, folder } = await congregation();
  await withReports(o);
  const o2 = await W.device(OWNER);
  await o2.join(folder.id);
  await o2.ReportsStore.refresh();
  await o2.ReportsStore.sync(false);
  const indexId = o.ReportsStore.index.fileId;
  const onDrive = async () => JSON.parse(await W.file('reports.json').content.text());
  const rev = () => Number(W.file('reports.json').appProperties.rev);
  const full = (w) => Array.from(w.ReportsStore.index.doc.full || []);

  // პირველ მოწყობილობაზე სია იცვლება; მეორეზე ამასობაში ახალი ჯგუფი ჩნდება — ისიც სარჩევს წერს
  await o.ReportsStore.setFull(['perm-2']);
  const m = await o2.api('POST', '/api/members', { name: 'გია' });
  await o2.api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'G1', meetings: [] }, { id: 'g2', name: 'G2', meetings: [] }] });
  await o2.api('PUT', '/api/members/' + m.id, { groupId: 'g2' });
  await o2.ReportsStore.refresh();
  const before = rev();
  await collide(indexId, o, () => o.ReportsStore.sync(false), o2, () => o2.ReportsStore.sync(false));
  assert.equal(rev(), before + 1, 'ორივემ ერთი და იგივე ვერსია დაწერა');
  assert.notDeepEqual((await onDrive()).full, ['perm-2'], 'Drive-ზე მეორის ვერსიაა, ძველი სიით');

  await o.ReportsStore.sync(false);
  assert.deepEqual(full(o), ['perm-2']);
  assert.deepEqual((await onDrive()).full, ['perm-2']);
  await o2.ReportsStore.sync(false);
  assert.deepEqual(full(o2), ['perm-2']);
  assert.deepEqual((await onDrive()).groups.map((g) => g.id).sort(), ['g1', 'g2'], 'მეორის ახალი ჯგუფიც ადგილზეა');
});
