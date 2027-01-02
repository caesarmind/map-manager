'use strict';

/* =========================================================
   კრება Google Drive-ზე — use-case ტესტები: მფლობელი, რედაქტორი და მნახველი
   სამ ცალკე ბრაუზერის პროფილში, ერთი („ყალბი“) Drive. გაშვება: npm run test:e2e
   ტესტები თანმიმდევრულია — თითო შემდეგი წინას მდგომარეობიდან აგრძელებს.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');
const { sleep } = require('./harness');
const { openInvite, openPerson, changeRole } = require('./access-page');

const OWNER = 'owner@e2e.test';
const EDITOR = 'editor@e2e.test';
const VIEWER = 'viewer@e2e.test';

let env = null;
let skip = false;
let owner;
let editor;
let viewer;
let savedVersion = null; // db.json-ის შიგთავსი UC4-ის შემდეგ — „ძველი ვერსია“ UC11-ისთვის

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
  }
});
after(async () => {
  if (env) await env.stop();
});

/* ---------- დამხმარეები (გვერდზე) ---------- */
/** E2E_SHOTS=<საქაღალდე> — ეკრანის სურათები ხელით დასათვალიერებლად. */
async function shot(p, name) {
  if (!process.env.E2E_SHOTS) return;
  const fs = require('fs');
  const { data } = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync(process.env.E2E_SHOTS, { recursive: true });
  fs.writeFileSync(require('path').join(process.env.E2E_SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
}
// პარამეტრები ქვეგვერდებადაა: 'access' — წევრები და როლები, 'drive' — Drive და ასლები, 'cong' — კრება, 'help' — დახმარება
const openSettings = (p, sub = 'access') => p.eval(`(openSettingsAt(${JSON.stringify(sub)}), true)`);
const syncRun = (p, kind) => p.eval(`runSync(${JSON.stringify(kind)}).then((r) => r && { status: r.status, report: r.report || null })`);
const dataOf = (p) => p.eval(`JSON.parse(JSON.stringify(LocalStore.data))`);
/** გადაკეთებული კლიენტი: ამ მოწყობილობის მონაცემები Drive-ზე იწერება პროგრამის საკუთარი შემოწმების (dropOwnRejected) გარეშე. */
const forgedPush = (p) =>
  p.eval(`(async () => {
    const R = Drive.remote;
    const r = await R.fetch(await R.head());
    const snap = await LocalStore.sync.atomic(() => LocalStore.sync.snapshot());
    const d = snap.data;
    d.rev = r.rev + 1;
    d.wid = 'forged-' + d.rev + '-' + Date.now();
    d.wids = [d.wid, ...(d.wids || [])];
    const res = await R.store(d, r.rev);
    await LocalStore.sync.atomic(() => LocalStore.sync.markSynced(d, snap.stamp, res.sig));
    return true;
  })()`);
const metaOf = (p) => p.eval(`JSON.parse(JSON.stringify(LocalStore.meta))`);
const terrNumbers = (d) => d.territories.map((t) => t.number).sort();
// უბნები ბრაუზერულ რეჟიმშიც FormData-თი იგზავნება (როგორც ფორმიდან)
const apiCall = (p, method, url, body) =>
  p.eval(`(async () => {
    let b = ${JSON.stringify(body)};
    if (/^\\/api\\/territories(\\/[^/]+)?$/.test(${JSON.stringify(url)}) && b) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(b)) fd.append(k, v);
      b = fd;
    }
    const r = await api(${JSON.stringify(method)}, ${JSON.stringify(url)}, b);
    await refresh();
    return r;
  })()`);

/** უბანი სურათით — სურათი გვერდზე იხატება (canvas → JPEG). */
const addTerritoryWithImage = (p, number, name, color) =>
  p.eval(`(async () => {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const g = c.getContext('2d');
    g.fillStyle = ${JSON.stringify(color)};
    g.fillRect(0, 0, 48, 48);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    const fd = new FormData();
    fd.append('number', ${JSON.stringify(number)});
    fd.append('name', ${JSON.stringify(name)});
    fd.append('image', new File([blob], 'img.jpg', { type: 'image/jpeg' }));
    const t = await api('POST', '/api/territories', fd);
    await refresh();
    return t;
  })()`);

/** images.pack-ის ინდექსი (Node-ში, src/imagepack.js-ით). */
async function packIndex() {
  const imagepack = require('../src/imagepack');
  const [pack] = env.byName('images.pack');
  const buf = new Uint8Array(await pack.content.arrayBuffer());
  return imagepack.readHeader(buf).index;
}

/** ყოველდღიური ასლების ქვესაქაღალდე („ასლები“) — კრების საქაღალდე არ არის. */
const isBackupDir = (f) => !!(f.appProperties && f.appProperties.ubnebi === 'backups');
// ანგარიშების ცალკე საქაღალდე (კრების საქაღალდის გარეთ) კრებად არ ითვლება
const isReportsDir = (f) => !!(f.appProperties && f.appProperties.ubnebi === 'reports-dir');

const welcomeShown = (p) => p.eval(`!document.querySelector('#welcome').hidden`);

/** შესვლა: ცარიელ მოწყობილობაზე — საწყისი ეკრანიდან, სხვაგვარად — პარამეტრებიდან. */
async function signIn(p) {
  if (await welcomeShown(p)) {
    await p.waitFor(`document.querySelector('#wcLogin')`, { message: 'საწყისი ეკრანის შესვლის ღილაკი' });
    await p.clickEl('#wcLogin');
  } else {
    await openSettings(p, 'drive');
    await p.waitFor(`document.querySelector('#drvLogin')`, { message: 'შესვლის ღილაკი' });
    await p.clickEl('#drvLogin');
  }
  await p.waitFor(`Drive.signedIn() && LocalStore.meta.user === ${JSON.stringify(p.email)}`, { message: `${p.email} შევიდა` });
}

const joined = `Drive.state.folder && Drive.state.folder.dbId && Drive.state.folder.packId && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`;
const filePicks = () => [env.doc(env.byName('db.json')[0]), env.doc(env.byName('images.pack')[0])];

/** მოწვეული უერთდება საწყისი ეკრანიდან: „მოწვევა მივიღე“ → Picker (საქაღალდე) → Picker (ორი ფაილი).
    თუ ეს ადამიანი საქაღალდეს უკვე ერთხელ გახსნიდა (სხვა მოწყობილობაზე), კრება „თქვენს კრებებში“ ჩანს და
    აპი ავტომატურად უერთდება — მაშინ Picker მხოლოდ ფაილებისთვის იხსნება. */
async function join(p) {
  await p.eval(`(window.__picks = ${JSON.stringify([filePicks()])}, true)`);
  await signIn(p);
  await p.waitFor(`document.querySelector('#wcJoin') || Drive.state.folder`, { message: 'საწყისი ეკრანი: არჩევანი ან ავტომატური შეერთება' });
  if (await p.eval(`!!document.querySelector('#wcJoin')`)) {
    await p.eval(`(window.__picks = ${JSON.stringify([env.doc(env.folder()), filePicks()])}, true)`);
    await p.clickEl('#wcJoin');
  }
  await p.waitFor(joined, { message: `${p.email} შეუერთდა` });
}

describe('კრება Google Drive-ზე', { concurrency: false }, () => {
  it('UC1 მფლობელი ქმნის კრებას: Drive-ზე საქაღალდე, db.json (rev) და images.pack; ლოკალური მონაცემები გამოქვეყნდება', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person(OWNER);
    // კრებამდე შეყვანილი მონაცემები (უბანი სურათით, წევრი)
    await addTerritoryWithImage(owner, '1', 'ცენტრი', '#c00');
    await apiCall(owner, 'POST', '/api/members', { name: 'გიორგი' });

    await signIn(owner);
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'ტესტის კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'კრება შეიქმნა და გამოქვეყნდა' });

    const folder = env.folder();
    assert.equal(folder.name, 'უბნები — ტესტის კრება');
    assert.equal(folder.ownerEmail, OWNER);
    assert.equal(folder.writersCanShare, false, 'რედაქტორებს საქაღალდის გაზიარება არ უნდა შეეძლოთ');
    const [db] = env.byName('db.json');
    const [pack] = env.byName('images.pack');
    assert.ok(db && pack, 'ორივე ფაილი არსებობს');
    assert.deepEqual([...db.parents], [folder.id]);
    assert.deepEqual([...pack.parents], [folder.id]);
    assert.equal(db.ownerEmail, OWNER);
    assert.equal(db.appProperties.rev, '1', 'პირველი გამოქვეყნება — rev 1');

    const remote = await env.readJson(db);
    assert.deepEqual(terrNumbers(remote), ['1']);
    assert.equal(remote.members[0].name, 'გიორგი');
    assert.equal(remote.settings.congregationName, 'ტესტის კრება');
    assert.equal(remote.rev, 1);
    const img = remote.territories[0].image;
    assert.ok(img, 'უბანს სურათი აქვს');
    assert.ok((await packIndex())[img], 'სურათი images.pack-შია');
    const meta = await metaOf(owner);
    assert.equal(meta.role, 'owner');
  });

  it('UC2 მოწვევა: რედაქტორი და მნახველი — Drive-ის გაზიარება წერილით', async (t) => {
    if (skip) return t.skip(skip);
    for (const [email, role] of [
      [EDITOR, 'writer'],
      [VIEWER, 'reader'],
    ]) {
      await openInvite(owner, role === 'writer' ? 'editor' : 'reader');
      await owner.fill('#drvInvite input[name=name]', email === EDITOR ? 'ლევან რედაქტორი' : 'გიორგი მნახველი');
      await owner.fill('#drvInvite input[name=email]', email);
      const before = env.folder().permissions.length;
      await owner.clickEl('#drvInvite button[type=submit]');
      await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: 'მოწვევა გაიგზავნა, ბმული ჩანს' });
      await owner.eval(`(closeModal(false), true)`);
      assert.equal(env.folder().permissions.length, before + 1);
    }
    const perms = Array.from(env.folder().permissions, (p) => `${p.emailAddress}:${p.role}`).sort();
    assert.deepEqual(perms, [`${EDITOR}:writer`, `${VIEWER}:reader`]);
    // მოწვევისას მითითებული სახელები კრების მონაცემებშია
    const names = await owner.eval(`state.settings.names`);
    assert.equal(names[EDITOR], 'ლევან რედაქტორი');
    assert.equal(names[VIEWER], 'გიორგი მნახველი');
    await owner.waitFor(`document.querySelector('#drvMembers').textContent.includes('გიორგი მნახველი')`, { message: 'სახელი წევრების სიაში' });
    await shot(owner, 'access-names');
    await owner.eval(`(openSettingsAt(''), true)`);
    await shot(owner, 'settings-overview');
    await openSettings(owner);
    assert.ok(env.FD.log.some((l) => /permissions\?.*sendNotificationEmail=true/.test(l)), 'წერილს Drive აგზავნის');
    // გაზიარება საქაღალდეზეა — ფაილებს ცალკე უფლება არ აქვთ (მემკვიდრეობით)
    assert.equal(env.byName('db.json')[0].permissions.length, 0);
    // წევრების სია მფლობელს უჩანს, როლის შეცვლის/მოხსნის ღილაკებით
    await openSettings(owner);
    await owner.waitFor(`['ლევან რედაქტორი', 'გიორგი მნახველი'].every((n) => document.querySelector('#drvMembers').textContent.includes(n))`, { message: 'წევრების სია' });
  });

  it('UC3 რედაქტორი უერთდება Picker-ით (საქაღალდე → ორი ფაილი) და იღებს ყველაფერს, სურათის ჩათვლით', async (t) => {
    if (skip) return t.skip(skip);
    editor = await env.person(EDITOR);
    await join(editor);
    const meta = await metaOf(editor);
    assert.equal(meta.role, 'editor');
    assert.equal(meta.dirty, false);
    const d = await dataOf(editor);
    assert.deepEqual(terrNumbers(d), ['1']);
    assert.equal(d.members[0].name, 'გიორგი');
    const img = d.territories[0].image;
    await editor.waitFor(`LocalStore.sync.images.keys().then((k) => k.includes(${JSON.stringify(img)}))`, { message: 'სურათი ჩამოვიდა' });
    // ორი Picker გაიხსნა: საქაღალდე, მერე ფაილები (შიგთავსი drive.file-ით არ ჩანს)
    assert.equal(await editor.eval('window.__pickerOpened'), 2);
    // მოწვევის ფორმა რედაქტორს არ უჩანს
    await openSettings(editor);
    await editor.waitFor(`document.querySelector('#drvMembers .acc-row')`);
    assert.equal(await editor.eval(`!!document.querySelector('#drvInvite')`), false);
    assert.equal(await editor.eval(`document.querySelectorAll('#drvMembers button').length`), 0);
    // მფლობელის მითითებული სახელით ესალმება დაფაზე
    await editor.eval(`(switchView('dashboard'), renderDashboard(), true)`);
    assert.equal(await editor.eval(`document.querySelector('#view-dashboard .page-title').textContent`), 'სალამი, ლევან!');
    await shot(editor, 'dashboard-hello');
  });

  it('UC4 რედაქტორის ცვლილება → გამოქვეყნება → მფლობელი იღებს', async (t) => {
    if (skip) return t.skip(skip);
    const revBefore = Number(env.byName('db.json')[0].appProperties.rev);
    await apiCall(editor, 'POST', '/api/territories', { number: '2', name: 'რედაქტორის უბანი' });
    assert.equal((await metaOf(editor)).dirty, true);
    const r = await syncRun(editor, 'push');
    assert.equal(r.status, 'pushed');
    assert.equal(env.byName('db.json')[0].appProperties.rev, String(revBefore + 1));
    savedVersion = await env.readJson(env.byName('db.json')[0]);
    const p = await syncRun(owner, 'pull');
    assert.equal(p.status, 'updated');
    assert.deepEqual(terrNumbers(await dataOf(owner)), ['1', '2']);
    const t2 = (await dataOf(owner)).territories.find((x) => x.number === '2');
    assert.equal(t2.updatedBy || t2.createdBy, EDITOR, 'ვინ შეცვალა — ჩანს');
  });

  it('UC5 პარალელური ცვლილებები: ორივე ცვლის, მეორე გამოქვეყნებისას ერწყმის — არაფერი იკარგება', async (t) => {
    if (skip) return t.skip(skip);
    await apiCall(owner, 'POST', '/api/territories', { number: '3', name: 'მფლობელის' });
    await apiCall(editor, 'POST', '/api/members', { name: 'ნინო' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const r = await syncRun(editor, 'push');
    assert.equal(r.status, 'pushed');
    const remote = await env.readJson(env.byName('db.json')[0]);
    assert.deepEqual(terrNumbers(remote), ['1', '2', '3']);
    assert.deepEqual(remote.members.map((m) => m.name).sort(), ['გიორგი', 'ნინო']);
    assert.equal((await syncRun(owner, 'pull')).status, 'updated');
    assert.deepEqual((await dataOf(owner)).members.map((m) => m.name).sort(), ['გიორგი', 'ნინო']);
  });

  it('UC6 ერთი ჩანაწერი ორივე მხარეს — უფრო ახალი იგებს და კონფლიქტი ანგარიშში ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    const id = (await dataOf(owner)).territories.find((x) => x.number === '1').id;
    await apiCall(owner, 'PUT', `/api/territories/${id}`, { number: '1', name: 'მფლობელის სახელი' });
    await sleep(20);
    await apiCall(editor, 'PUT', `/api/territories/${id}`, { number: '1', name: 'რედაქტორის სახელი' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const r = await syncRun(editor, 'push');
    assert.equal(r.status, 'pushed');
    assert.equal(r.report && r.report.conflicts.length, 1, 'კონფლიქტი დაფიქსირდა');
    await syncRun(owner, 'pull');
    assert.equal((await dataOf(owner)).territories.find((x) => x.id === id).name, 'რედაქტორის სახელი');
  });

  it('UC7 მნახველი: ხედავს ყველაფერს, ცვლილებას აპი არ უშვებს, Drive კი ჩაწერას უარყოფს', async (t) => {
    if (skip) return t.skip(skip);
    viewer = await env.person(VIEWER);
    await join(viewer);
    assert.equal((await metaOf(viewer)).role, 'viewer');
    assert.deepEqual(terrNumbers(await dataOf(viewer)), ['1', '2', '3']);
    const err = await viewer.eval(`api('POST', '/api/members', { name: 'x' }).then(() => null, (e) => e.message)`);
    assert.match(err || '', /მხოლოდ ნახვის/);
    await viewer.waitFor(`/მხოლოდ ნახვა/.test(document.querySelector('#syncBar').textContent)`, { message: 'ზოლში „მხოლოდ ნახვა“' });
    // აპის გვერდის ავლითაც (ხელით მონიშნული ცვლილება + push) — Drive 403-ს აბრუნებს
    const rev = env.byName('db.json')[0].appProperties.rev;
    await viewer.eval(`(async () => { LocalStore.data.members.push({ id: 'hack', name: 'hack' }); await LocalStore.sync.setDirty(true); return true; })()`);
    const res = await viewer.eval(`Sync.push().then((r) => r.status, (e) => 'error: ' + e.message)`);
    assert.equal(res, 'updated', 'მნახველის ლოკალური ცვლილება უქმდება და კრების მონაცემები ბრუნდება');
    assert.equal(env.byName('db.json')[0].appProperties.rev, rev, 'Drive-ზე არაფერი შეიცვალა');
    assert.ok(!(await dataOf(viewer)).members.some((m) => m.id === 'hack'), 'ლოკალურადაც აღარ არის');
    assert.equal((await metaOf(viewer)).dirty, false);
    // აღდგენა: მნახველის ლოკალური ასლი ისევ Drive-ის ვერსიაზე
    await viewer.eval(`(async () => { await LocalStore.sync.setDirty(false); await LocalStore.sync.replace(await LocalStore.sync.getBase(), {}); return true; })()`);
  });

  it('UC8 მფლობელი მნახველს რედაქტორად აქცევს — შემდეგ განახლებაზე როლი იცვლება', async (t) => {
    if (skip) return t.skip(skip);
    const permId = env.folder().permissions.find((p) => p.emailAddress === VIEWER).id;
    await changeRole(owner, VIEWER, 'editor');
    for (let i = 0; i < 50 && env.folder().permissions.find((p) => p.id === permId).role !== 'writer'; i++) await sleep(100);
    assert.equal(env.folder().permissions.find((p) => p.id === permId).role, 'writer');
    // Drive-ის უფლების შემდეგ აპის როლი კრების ფაილში ცალკე იწერება — მანამდე მკაცრი რეჟიმი ცვლილებას არ უშვებს
    await owner.waitFor(`(LocalStore.data.settings.roleOf || {})[${JSON.stringify(VIEWER)}] === "editor" && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'როლი გამოქვეყნდა' });
    await syncRun(viewer, 'pull');
    assert.equal((await metaOf(viewer)).role, 'editor');
    await apiCall(viewer, 'POST', '/api/members', { name: 'ლევანი' });
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
  });

  it('UC9 წვდომის მოხსნა: რედაქტორი ვეღარ კითხულობს Drive-ს, ლოკალური ასლი და გამოუქვეყნებელი ცვლილება რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await apiCall(editor, 'POST', '/api/members', { name: 'გამოუქვეყნებელი' });
    const permId = env.folder().permissions.find((p) => p.emailAddress === EDITOR).id;
    await openPerson(owner, EDITOR);
    await owner.clickEl(`#drvMembers button[data-revoke="${permId}"]`);
    await owner.waitFor(`document.querySelector('dialog[open] .btn.danger, .modal .btn.danger, [role=dialog] .btn.danger')`, { message: 'დადასტურების ფანჯარა' });
    await owner.clickEl(`dialog[open] .btn.danger, .modal .btn.danger, [role=dialog] .btn.danger`);
    for (let i = 0; i < 50 && env.folder().permissions.some((p) => p.id === permId); i++) await sleep(100);
    assert.equal(env.folder().permissions.some((p) => p.emailAddress === EDITOR), false);

    const r = await editor.eval(`Sync.pull().then((r) => r.status, (e) => 'error: ' + e.message)`);
    assert.match(r, /^error: /);
    const d = await dataOf(editor);
    assert.ok(d.members.some((m) => m.name === 'გამოუქვეყნებელი'), 'ლოკალური ცვლილება არ წაიშალა');
    assert.equal((await metaOf(editor)).dirty, true);
  });

  it('UC10 სურათი, რომლის ჩამოტვირთვაც ვერ მოხერხდა, პაკეტის გადაწერისას Drive-იდან არ უნდა გაქრეს', async (t) => {
    if (skip) return t.skip(skip);
    // ყოფილი მნახველი (ახლა რედაქტორი): ახალ პროფილში უერთდება, სურათის ჩამოტვირთვა ვარდება
    const img1 = (await dataOf(owner)).territories.find((x) => x.number === '1').image;
    assert.ok((await packIndex())[img1]);
    // სათავე (bytes=0-…) იკითხება, თვითონ სურათის ბაიტები — ვერა
    env.hooks.fail = (i) => i.who === VIEWER && /alt=media/.test(i.url) && !!i.range && !/^bytes=0-/.test(i.range);
    const fresh = await env.person(VIEWER);
    await join(fresh);
    await sleep(500);
    const have = await fresh.eval(`LocalStore.sync.images.keys()`);
    assert.equal(have.includes(img1), false, 'ტესტის პირობა: სურათი 1 ვერ ჩამოვიდა');
    // ახალი სურათი → push პაკეტს მთლიანად წერს: ნაკლული სურათით გამოქვეყნება უნდა შეჩერდეს
    await addTerritoryWithImage(fresh, '4', 'ახალი სურათით', '#06c');
    const r = await fresh.eval(`Sync.push().then((r) => r.status, (e) => 'error: ' + e.message)`);
    assert.match(r, /^error: .*სურათი/);
    assert.ok((await packIndex())[img1], 'სურათი 1 Drive-ზე დარჩა');
    assert.equal((await metaOf(fresh)).dirty, true, 'ცვლილება ლოკალურად ელოდება');
    // კავშირი აღდგა → გამოქვეყნება გადის, პაკეტში ორივე სურათია
    env.hooks.fail = null;
    assert.equal(await fresh.eval(`Sync.push().then((r) => r.status, (e) => 'error: ' + e.message)`), 'pushed');
    const img4 = (await dataOf(fresh)).territories.find((x) => x.number === '4').image;
    const idx = await packIndex();
    assert.ok(idx[img1] && idx[img4], `პაკეტში: ${Object.keys(idx).length}`);
  });

  it('UC11 db.json-ის ძველი ვერსიის აღდგენა Drive-ში (Manage versions): აპი ამჩნევს, ყველას უბრუნდება და გამოქვეყნება არ ფარავს', async (t) => {
    if (skip) return t.skip(skip);
    await syncRun(owner, 'pull');
    assert.equal((await syncRun(owner, 'pull')).status, 'current', 'ტესტის პირობა: მფლობელი უახლესზეა');
    const [db] = env.byName('db.json');
    // Drive-ის ვერსიის აღდგენა: შიგთავსი ძველია (ძველი rev/wid შიგნით), appProperties.rev — ახლანდელი
    // აღდგენა Drive-ში ახალ ვერსიად იწერება — მისი ავტორი ის არის, ვინც აღადგინა (აქ მფლობელი)
    db.content = new Blob([JSON.stringify(savedVersion)], { type: 'application/json' });
    db.revisions.push({ blob: db.content, by: db.ownerEmail, at: new Date().toISOString() });
    const pulled = await syncRun(owner, 'pull');
    assert.equal(pulled.status, 'updated');
    assert.deepEqual(terrNumbers(await dataOf(owner)), terrNumbers(savedVersion));
    assert.equal((await syncRun(owner, 'pull')).status, 'current', 'აღდგენილი ვერსია მიღებულია — მეტი განახლება არ სჭირდება');
    // მფლობელის შემდეგი ცვლილება აღდგენილ ვერსიას ემატება და არ ფარავს
    await apiCall(owner, 'POST', '/api/members', { name: 'აღდგენის შემდეგ' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const remote = await env.readJson(env.byName('db.json')[0]);
    assert.deepEqual(terrNumbers(remote), terrNumbers(savedVersion));
    assert.ok(remote.members.some((m) => m.name === 'აღდგენის შემდეგ'));
    // სხვაც იღებს აღდგენილს
    await syncRun(viewer, 'pull');
    assert.deepEqual(terrNumbers(await dataOf(viewer)), terrNumbers(savedVersion));
    // ძველ ვერსიასთან ერთად როლების ძველი სიაც დაბრუნდა: UC8-ში მინიჭებული როლი მასში არ არის. ახალ კრებაზე მკაცრი
    // რეჟიმია, ამიტომ ეს ადამიანი ვერაფერს ცვლის, სანამ მფლობელი როლს ხელახლა არ მიანიჭებს
    assert.equal((await dataOf(viewer)).settings.strictRoles, true, 'ახალ კრებაზე მკაცრი რეჟიმი თავიდანვე ჩართულია');
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), [], 'როლის გარეშე დარჩენილი რედაქტორი ვერაფერს ცვლის');
    await apiCall(owner, 'PUT', '/api/settings', { roleOf: { ...(await owner.eval(`LocalStore.data.settings.roleOf`)), [VIEWER]: 'editor' } });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    await syncRun(viewer, 'pull');
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), await viewer.eval(`Ubnebi.domain.EDITOR_CAPS`));
  });

  it('UC11b აღდგენა ძველი ასლიდან აპის „იმპორტით“: მფლობელი ტვირთავს ძველ db.json-ს და აქვეყნებს — ყველას უბრუნდება', async (t) => {
    if (skip) return t.skip(skip);
    env.hooks.gate = null;
    await syncRun(owner, 'pull');
    const current = await env.readJson(env.byName('db.json')[0]);
    const old = { ...current, territories: current.territories.filter((x) => x.number !== '3'), cards: [] };
    await apiCall(owner, 'POST', '/api/import', old);
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    assert.deepEqual(terrNumbers(await env.readJson(env.byName('db.json')[0])), terrNumbers(old));
    await syncRun(viewer, 'pull');
    assert.deepEqual(terrNumbers(await dataOf(viewer)), terrNumbers(old));
  });

  it('UC12 ორი ერთდროული გამოქვეყნება: მეორემ პირველი გადაფარა — დაფარული მხარე ამას ამჩნევს და აღადგენს', async (t) => {
    if (skip) return t.skip(skip);
    await syncRun(owner, 'pull');
    await syncRun(viewer, 'pull');
    await apiCall(owner, 'POST', '/api/members', { name: 'რბოლა-მფლობელი' });
    await apiCall(viewer, 'POST', '/api/members', { name: 'რბოლა-მეორე' });
    // მფლობელის db.json-ის ჩაწერა ჩერდება მანამ, სანამ მეორე არ ჩაწერს
    let release;
    const held = new Promise((r) => (release = r));
    let ownerWriteHeld = false;
    const dbId = env.byName('db.json')[0].id;
    env.hooks.gate = async (i) => {
      if (i.who === OWNER && i.method === 'PATCH' && i.url.includes(`/upload/drive/v3/files/${dbId}`)) {
        ownerWriteHeld = true;
        await held;
      }
    };
    const ownerPush = syncRun(owner, 'push');
    for (let i = 0; i < 100 && !ownerWriteHeld; i++) await sleep(50);
    assert.ok(ownerWriteHeld, 'ტესტის პირობა: მფლობელის ჩაწერა შეჩერდა');
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    release();
    await ownerPush;
    env.hooks.gate = null;
    // დაფარული მხარე განახლებისას ამჩნევს, აღადგენს და ხელახლა აქვეყნებს
    const r = await syncRun(viewer, 'pull');
    assert.equal(r.status, 'merged');
    assert.equal(r.report && r.report.recovered, true, 'ანგარიშში ჩანს, რომ ცვლილება აღდგა');
    await viewer.waitFor(`/დაიფარა/.test((document.querySelector('.sync-report') || {}).textContent || '')`, { message: 'შერწყმის ანგარიშის ფანჯარა' });
    await viewer.clickEl('[data-close]');
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    await syncRun(owner, 'pull');
    const names = (await env.readJson(env.byName('db.json')[0])).members.map((m) => m.name);
    const viewerNames = (await dataOf(viewer)).members.map((m) => m.name);
    assert.ok(names.includes('რბოლა-მფლობელი') && names.includes('რბოლა-მეორე'), `Drive-ზე: ${names.join(', ')}`);
    assert.ok(viewerNames.includes('რბოლა-მფლობელი'), `მეორესთან: ${viewerNames.join(', ')}`);
  });

  it('UC13 db.json ნაგავშია: მფლობელის აპი იმავე ფაილს აბრუნებს; სამუდამოდ წაშლილს ახლიდან ქმნის და რედაქტორს ხელახლა არჩევა სჭირდება', async (t) => {
    if (skip) return t.skip(skip);
    const [db] = env.byName('db.json');
    const before = await env.readJson(db);
    db.trashed = true;
    await apiCall(owner, 'POST', '/api/members', { name: 'ნაგავში ყოფნისას' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    assert.deepEqual(env.byName('db.json').map((f) => f.id), [db.id], 'იგივე ფაილი დაბრუნდა, მეორე არ შექმნილა');
    await syncRun(viewer, 'pull');
    assert.ok((await dataOf(viewer)).members.some((m) => m.name === 'ნაგავში ყოფნისას'), 'რედაქტორი ხელახლა არჩევის გარეშე აგრძელებს');
    env.FD.files.delete(db.id);
    await apiCall(owner, 'POST', '/api/members', { name: 'ნაგვის შემდეგ' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const [db2] = env.byName('db.json');
    assert.ok(db2 && db2.id !== db.id, 'ახალი db.json შეიქმნა');
    const after = await env.readJson(db2);
    assert.ok(after.territories.length >= before.territories.length, 'მონაცემები მფლობელის ასლიდან აღდგა');
    const r = await viewer.eval(`Sync.pull().then((r) => r.status, (e) => 'error: ' + e.message)`);
    assert.equal(r, 'empty', 'რედაქტორი ახალ ფაილს ვერ ხედავს, სანამ ხელახლა არ აირჩევს');
    // „ფაილების არჩევა“ — და ისევ მუშაობს
    await openSettings(viewer, 'drive');
    await viewer.waitFor(`document.querySelector('#drvPickFiles')`, { message: '„ფაილების არჩევა“ ღილაკი', timeout: 3000 }).catch(async (e) => {
      throw new Error(e.message + ' | ' + JSON.stringify(await viewer.eval(`({ missing: Drive.filesMissing(), folder: Drive.state.folder, signed: Drive.signedIn(), panel: (document.querySelector('#drivePanel') || {}).innerText })`)));
    });
    await viewer.eval(`(window.__picks = [${JSON.stringify([env.doc(db2), env.doc(env.byName('images.pack')[0])])}], true)`);
    await viewer.clickEl('#drvPickFiles');
    await viewer.waitFor(`Drive.state.folder.dbId === ${JSON.stringify(db2.id)} && !Sync.state.busy`, { timeout: 4000 }).catch(async (e) => {
      throw new Error(e.message + ' | ' + JSON.stringify(await viewer.eval(`({ folder: Drive.state.folder, sync: { busy: Sync.state.busy, error: Sync.state.error }, picks: window.__picks, opened: window.__pickerOpened, toast: [...document.querySelectorAll('.toast')].map((x) => x.textContent) })`)));
    });
    await sleep(300);
    assert.ok((await dataOf(viewer)).members.some((m) => m.name === 'ნაგვის შემდეგ'));
  });

  it('UC15 როლი „უბნების გამცემი“: მფლობელი ანიჭებს, მას მხოლოდ გაცემა/დაბრუნება შეუძლია', async (t) => {
    if (skip) return t.skip(skip);
    await syncRun(viewer, 'pull');
    await changeRole(owner, VIEWER, 'dispatcher');
    for (let i = 0; i < 60; i++) {
      const d = await env.readJson(env.byName('db.json')[0]);
      if (d.settings.roleOf && d.settings.roleOf[VIEWER] === 'dispatcher') break;
      await sleep(100);
    }
    assert.equal((await env.readJson(env.byName('db.json')[0])).settings.roleOf[VIEWER], 'dispatcher', 'როლი Drive-ზე გამოქვეყნდა');
    await syncRun(viewer, 'pull');
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['assign']);
    const err = await viewer.eval(`api('POST', '/api/members', { name: 'x' }).then(() => null, (e) => e.message)`);
    assert.match(err || '', /თქვენს როლს ეს არ შეუძლია/);
    const roleErr = await viewer.eval(`api('PUT', '/api/settings', { roleOf: {} }).then(() => null, (e) => e.message)`);
    assert.match(roleErr || '', /მხოლოდ კრების მფლობელი/);
    // „წევრის დამატება“ ღილაკი დამალულია, „გაცემა“ — არა
    await viewer.eval(`(switchView('members'), true)`);
    await viewer.waitFor(`document.querySelector('[data-action="member-add"]')`);
    assert.equal(await viewer.eval(`getComputedStyle(document.querySelector('[data-action="member-add"]')).display`), 'none');
    // გაცემა მუშაობს და ქვეყნდება
    const d = await dataOf(viewer);
    const free = d.territories.find((x) => !d.assignments.some((a) => a.territoryId === x.id && !a.returnedAt));
    await apiCall(viewer, 'POST', '/api/assignments', { territoryId: free.id, memberId: d.members[0].id });
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    await syncRun(owner, 'pull');
    const a = (await dataOf(owner)).assignments.find((x) => x.territoryId === free.id && !x.returnedAt);
    assert.equal(a.createdBy || a.updatedBy, VIEWER);
  });

  it('UC16 როლების რედაქტორი: მფლობელი ქმნის ახალ როლს უფლებების მონიშვნით და ანიჭებს', async (t) => {
    if (skip) return t.skip(skip);
    // „წევრები და წვდომაში“ რედაქტორი აღარ არის — იქიდან ბმულით იხსნება ქვეგვერდი „როლები“
    await openSettings(owner);
    await owner.waitFor(`document.querySelector('#accessPanel [data-sub="roles"]')`, { message: 'ბმული „როლები და მკაცრი რეჟიმი“' });
    assert.equal(await owner.eval(`!!document.querySelector('#roleAdd') || !!document.querySelector('#strictRoles')`), false, 'როლების რედაქტორი წვდომის გვერდზე აღარ არის');
    await owner.clickEl('#accessPanel [data-sub="roles"]');
    const settled = async () => {
      await owner.waitFor(`document.querySelector('#rolesPanel #roleAdd')`, { message: 'პანელი ჩაიტვირთა' });
      await sleep(150);
    };
    await settled();
    await owner.clickEl('#roleAdd');
    await owner.waitFor(`document.querySelector('.role-card[data-role] input[data-cap="members"]')`, { message: 'ახალი როლის ბარათი', timeout: 4000 }).catch(async (e) => {
      throw new Error(e.message + ' | ' + JSON.stringify(await owner.eval(`({ roles: LocalStore.data.settings.roles, toasts: [...document.querySelectorAll('.toast, [class*=toast]')].map((x) => x.textContent), cards: document.querySelectorAll('.role-card').length, busy: Sync.state.busy })`)));
    });
    await settled();
    await owner.clickEl('.role-card[data-role] input[data-cap="members"]');
    // მოცული უფლებები თავისით ინიშნება და იკეტება; როლში ცალკე არ ინახება
    assert.deepEqual(
      await owner.eval(`['groups', 'cleaning', 'meetings', 'midweek', 'cards'].map((k) => { const i = document.querySelector('.role-card[data-role] input[data-cap="' + k + '"]'); return [i.checked, i.disabled]; })`),
      [[true, true], [true, true], [true, true], [true, true], [false, false]]
    );
    await owner.eval(`(() => { const i = document.querySelector('.role-card[data-role] .role-name'); i.value = 'გამცემი + წევრები'; return true; })()`);
    await owner.clickEl('#roleSave');
    await owner.waitFor(`!Sync.state.busy`);
    await owner.waitFor(`(LocalStore.data.settings.roles[0] || {}).name === 'გამცემი + წევრები'`);
    const role = await owner.eval(`LocalStore.data.settings.roles[0]`);
    await owner.eval(`(document.querySelector('#drvRoles').scrollIntoView(), true)`);
    await shot(owner, 'roles');
    assert.deepEqual([...role.caps].sort(), ['assign', 'members']);
    await changeRole(owner, VIEWER, role.id);
    for (let i = 0; i < 60; i++) {
      const d = await env.readJson(env.byName('db.json')[0]);
      if (d.settings.roleOf[VIEWER] === role.id) break;
      await sleep(100);
    }
    await syncRun(viewer, 'pull');
    // „წევრების მართვა“ ჯგუფებსა და განრიგებსაც მოიცავს
    assert.deepEqual([...(await viewer.eval(`LocalStore.capabilities()`))].sort(), ['assign', 'cleaning', 'groups', 'meetings', 'members', 'midweek']);
    assert.ok(await viewer.eval(`api('POST', '/api/members', { name: 'როლით დამატებული' }).then(() => true)`));
    const err = await viewer.eval(`api('POST', '/api/territories', (() => { const f = new FormData(); f.append('number', '99'); return f; })()).then(() => null, (e) => e.message)`);
    assert.match(err || '', /თქვენს როლს/);
  });

  it('UC16b ვიწრო უფლებები: „ჯგუფებით“ იცვლება ჯგუფები და მაუწყებლის ჯგუფი, „დალაგებით“ — მხოლოდ გრაფიკი', async (t) => {
    if (skip) return t.skip(skip);
    const role = await owner.eval(`LocalStore.data.settings.roles[0]`);
    const setCaps = async (caps) => {
      await owner.eval(`api('PUT', '/api/settings', { roles: [{ id: ${JSON.stringify(role.id)}, name: ${JSON.stringify(role.name)}, caps: ${JSON.stringify(caps)} }] }).then(() => refresh()).then(() => true)`);
      await syncRun(owner, 'push');
      await syncRun(viewer, 'pull');
    };
    const tryApi = (method, url, body) => viewer.eval(`api(${JSON.stringify(method)}, ${JSON.stringify(url)}, ${JSON.stringify(body)}).then(() => null, (e) => e.message)`);
    await syncRun(viewer, 'push');
    await syncRun(owner, 'pull');

    await setCaps(['groups']);
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['groups']);
    const m = (await dataOf(viewer)).members[0];
    assert.equal(await tryApi('PUT', '/api/settings', { groups: [{ id: 'gx', name: 'ჯგუფი X', meetings: [] }] }), null, 'ჯგუფის შექმნა');
    assert.equal(await tryApi('PUT', `/api/members/${m.id}`, { groupId: 'gx' }), null, 'მაუწყებლის ჯგუფში გადაყვანა');
    assert.match((await tryApi('PUT', `/api/members/${m.id}`, { name: 'სხვა' })) || '', /თქვენს როლს/);
    assert.match((await tryApi('DELETE', `/api/members/${m.id}`)) || '', /თქვენს როლს/);
    assert.match((await tryApi('PUT', '/api/settings', { warnDays: 5 })) || '', /თქვენს როლს/);
    await viewer.eval(`(switchView('members'), true)`);
    await viewer.waitFor(`document.querySelector('[data-action="member-add"]')`);
    assert.equal(await viewer.eval(`getComputedStyle(document.querySelector('[data-action="member-add"]')).display`), 'none');
    await viewer.clickEl('#memberTabs [data-tab="groups"]');
    await viewer.waitFor(`document.querySelector('[data-action="group-add"]')`);
    assert.notEqual(await viewer.eval(`getComputedStyle(document.querySelector('[data-action="group-add"]')).display`), 'none');
    await viewer.clickEl('#memberTabs [data-tab="list"]');
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    const got = await syncRun(owner, 'pull');
    assert.ok(!got.report || !(got.report.rejected || []).length, 'მფლობელთან არაფერი უარყოფილა');
    const od = await dataOf(owner);
    assert.deepEqual(od.settings.groups.map((g) => g.id), ['gx']);
    assert.equal(od.members.find((x) => x.id === m.id).groupId, 'gx');

    // დალაგების უფლებით ჯგუფები აღარ იცვლება; გვერდზე რედაქტირება ჩართულია, შეხვედრების განრიგზე — არა
    await setCaps(['cleaning']);
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['cleaning']);
    assert.match((await tryApi('PUT', '/api/settings', { groups: [] })) || '', /თქვენს როლს/);
    assert.match((await tryApi('PUT', `/api/members/${m.id}`, { groupId: '' })) || '', /თქვენს როლს/);
    assert.deepEqual(await viewer.eval(`[cleanCanEdit(), mtCanEdit(), mwCanEdit()]`), [true, false, false]);

    // „მსახურების ანგარიშები“: რედაქტორს თავისით არ უჩანს; როლში მონიშვნის შემდეგ ავსებს და მფლობელთან ჩანს
    assert.equal(await viewer.eval(`reportsOn()`), false);
    assert.equal(await viewer.eval(`document.querySelector('#sideNav .nav-reports').hidden`), true);
    await owner.eval(`(switchView('reports'), true)`);
    await owner.waitFor(`reportsView.loaded && document.querySelector('#view-reports .rep-group')`, { message: 'მფლობელის ანგარიშები' });
    await owner.eval(`reportsSync(true).then(() => true)`);
    await owner.waitFor(`LocalStore.reportsHint() && !ReportsStore.info.dirty`, { message: 'ანგარიშების ფაილები Drive-ზეა' });
    await syncRun(owner, 'push');
    await setCaps(['reports']);
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['reports']);
    await viewer.eval(`(render(), switchView('reports'), true)`);
    await viewer.waitFor(`view === 'reports' && reportsView.loaded && document.querySelector('#view-reports .rep-group')`, { message: 'რედაქტორს ანგარიშები გაეხსნა' });
    assert.equal(await viewer.eval(`document.querySelector('#sideNav .nav-reports').hidden`), false);
    assert.equal(await viewer.eval(`!!document.querySelector('#repAccess')`), false, 'მოწვევა მხოლოდ მფლობელისაა');
    assert.match((await tryApi('PUT', `/api/members/${m.id}`, { name: 'სხვა' })) || '', /თქვენს როლს/);
    await viewer.eval(`reportsSync(true).then(() => true)`);
    const rg = await viewer.eval(`(() => { const g = ReportsStore.groups().find((x) => x.doc.members.length); return { id: g.id, member: g.doc.members[0].id }; })()`);
    await viewer.eval(`ReportsStore.mutate(${JSON.stringify(rg.id)}, (doc) => Ubnebi.reports.setEntry(doc, reportsView.month, ${JSON.stringify(rg.member)}, { note: 'რედაქტორისგან' })).then(() => true)`);
    // ფონური სინქრონიზაცია შეიძლება სწორედ ახლა მიდიოდეს — ველოდებით, სანამ ორივე მხარე დაასრულებს
    let seen = false;
    for (let i = 0; i < 50 && !seen; i++) {
      await viewer.eval(`ReportsStore.sync(true).then(() => true, () => false)`);
      await owner.eval(`ReportsStore.sync(true).then(() => true, () => false)`);
      seen = await owner.eval(`ReportsStore.groups().find((x) => x.id === ${JSON.stringify(rg.id)}).doc.entries.some((e) => e.note === 'რედაქტორისგან')`);
      if (!seen) await sleep(100);
    }
    assert.ok(seen, 'რედაქტორის ჩანაწერი მფლობელთან ჩანს');
    await owner.eval(`(switchView('dashboard'), true)`);
    await viewer.eval(`(switchView('dashboard'), true)`);

    await setCaps(role.caps);
    assert.deepEqual([...(await viewer.eval(`LocalStore.capabilities()`))].sort(), ['assign', 'cleaning', 'groups', 'meetings', 'members', 'midweek']);
  });

  it('UC16c მზა როლები პასუხისმგებლობით: „სტენდის პასუხისმგებელი“ არჩევისას კრების როლებში ინახება და მოქმედებს', async (t) => {
    if (skip) return t.skip(skip);
    const before = await owner.eval(`({ roles: LocalStore.data.settings.roles || [], roleOf: LocalStore.data.settings.roleOf || {} })`);
    const email = await viewer.eval(`Drive.state.email`);
    assert.ok(await owner.eval(`rolesToPick().some((r) => r.id === 'p-stand') && !allRoles().some((r) => r.id === 'p-stand')`), 'მზა როლი არჩევანშია, შენახული ჯერ არ არის');
    assert.equal(await owner.eval(`setAppRole(${JSON.stringify(email)}, 'p-stand')`), true);
    assert.deepEqual(await owner.eval(`LocalStore.data.settings.roles.find((r) => r.id === 'p-stand').caps`), ['stand']);
    assert.equal(await owner.eval(`rolesToPick().filter((r) => r.id === 'p-stand').length`), 1, 'სიაში ორჯერ არ ჩანს');
    await syncRun(viewer, 'pull');
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['stand']);
    await owner.eval(`api('PUT', '/api/settings', ${JSON.stringify(before)}).then(() => refresh()).then(() => true)`);
    await syncRun(owner, 'push');
    await syncRun(viewer, 'pull');
    assert.deepEqual([...(await viewer.eval(`LocalStore.capabilities()`))].sort(), ['assign', 'cleaning', 'groups', 'meetings', 'members', 'midweek']);
  });

  it('UC17 ჟურნალი: უბნების მოძრაობა (ქაღალდზე გადატანის ნიშნით) და ყველა ქმედება — ვინ რა გააკეთა', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(switchView('journal'), true)`);
    // ჩასაწერია რამე — ჯერ S-13 ფურცელი იხსნება
    await owner.waitFor(`document.querySelector('#journalBody .s13 .to-paper')`, { message: 'S-13 ფურცელი ჩასაწერით' });
    await owner.clickEl('#movesTime');
    await owner.waitFor(`document.querySelector('.journal-table')`, { message: 'მოძრაობის ცხრილი' });
    const text = await owner.eval(`document.querySelector('#journalBody').innerText`);
    assert.match(text, /გაიცა/);
    // უბნების მიხედვით — ქაღალდის ჩანაწერის სახით
    await owner.clickEl('#movesTerr');
    await owner.waitFor(`document.querySelector('.journal-terr h3')`);
    assert.match(await owner.eval(`document.querySelector('.journal-terr h3').textContent`), /უბანი №/);
    await shot(owner, 'journal-by-territory');
    // „ქაღალდზე გადატანილია“ → დადასტურება → ახალი ჩანაწერი აღარ არის
    await owner.clickEl('#paperMark');
    await owner.waitFor(`document.querySelector('[role=dialog] .btn.primary, dialog[open] .btn.primary, .modal .btn.primary')`);
    await owner.clickEl(`[role=dialog] .btn.primary, dialog[open] .btn.primary, .modal .btn.primary`);
    await owner.waitFor(`!!LocalStore.data.settings.paperMarkAt && document.querySelector('#paperMark') && document.querySelector('#paperMark').disabled`, { message: 'ნიშანი დაისვა' });
    assert.match(await owner.eval(`document.querySelector('#journalBody').innerText`), /ქაღალდზე ჩასაწერი არაფერია/);
    // ყველა ქმედება: სხვისი გაცემა მისი ელფოსტით ჩანს
    await owner.clickEl('#journalTabs [data-tab="log"]');
    await owner.waitFor(`document.querySelector('#logRows table')`, { message: 'ჟურნალის ცხრილი' });
    const rows = await owner.eval(`[...document.querySelectorAll('#logRows tbody tr')].map((r) => r.innerText)`);
    assert.ok(rows.some((r) => r.includes(VIEWER) && r.includes('გაცემა')), 'მეორე ადამიანის გაცემა ჟურნალშია');
    assert.ok(rows.some((r) => r.includes('ქაღალდზე გადატანა')));
    // ფილტრი ადამიანით
    await owner.eval(`(() => { const s = document.querySelector('#logBy'); s.value = ${JSON.stringify(VIEWER)}; s.dispatchEvent(new Event('change')); return true; })()`);
    await shot(owner, 'journal-log');
    const filtered = await owner.eval(`[...document.querySelectorAll('#logRows tbody tr')].map((r) => r.innerText)`);
    assert.ok(filtered.length && filtered.every((r) => r.includes(VIEWER)));
  });

  it('UC18 შეხსენების გაგზავნა: WhatsApp / Viber / SMS წევრის ნომრით და ტექსტით', async (t) => {
    if (skip) return t.skip(skip);
    const m = await apiCall(owner, 'POST', '/api/members', { name: 'ტელეფონიანი', phone: '555 12 34 56' });
    const d = await dataOf(owner);
    const free = d.territories.find((x) => !d.assignments.some((a) => a.territoryId === x.id && !a.returnedAt));
    await apiCall(owner, 'POST', '/api/assignments', { territoryId: free.id, memberId: m.id, assignedAt: '2026-01-05', dueAt: '2026-03-05' });
    await owner.eval(`(switchView('dashboard'), true)`);
    // შეხსენებები დაფაზე აღარ არის — ზედა ზოლის ზარშია, მთვლელით
    assert.equal(await owner.eval(`!!document.querySelector('#view-dashboard details.send-menu')`), false);
    await owner.waitFor(`!document.querySelector('#bellCount').hidden && +document.querySelector('#bellCount').textContent >= 1`, { message: 'ზარის მთვლელი' });
    await owner.clickEl('#bellBtn');
    await owner.waitFor(`document.querySelector('#remindersPanel details.send-menu')`, { message: 'გაგზავნის მენიუ' });
    await owner.clickEl('#remindersPanel details.send-menu summary');
    await owner.waitFor(`document.querySelector('#remindersPanel details.send-menu').open`);
    await shot(owner, 'send-menu');
    const links = await owner.eval(`[...document.querySelectorAll('#remindersPanel details.send-menu .send-menu__list a')].map((a) => ({ t: a.textContent.trim(), href: a.getAttribute('href'), act: a.dataset.action || '' }))`);
    const wa = links.find((l) => l.t === 'WhatsApp');
    assert.match(wa.href, /^https:\/\/wa\.me\/995555123456\?text=/);
    assert.match(decodeURIComponent(wa.href.split('text=')[1]), /ტელეფონიანი/);
    assert.match(links.find((l) => l.t === 'SMS').href, /^sms:555 12 34 56[?&]body=/);
    assert.equal(links.find((l) => l.t === 'Viber').act, 'send-viber');
    assert.equal(await owner.eval(`phoneIntl('+995 555 12-34-56')`), '995555123456');
    assert.equal(await owner.eval(`phoneIntl('00995555123456')`), '995555123456');
    // გარეთ დაწკაპუნება მენიუს ხურავს
    await owner.click(5, 400);
    assert.equal(await owner.eval(`!!document.querySelector('#remindersPanel details.send-menu[open]')`), false);
    await owner.eval(`(closeModal(false), true)`);
  });

  it('UC19 საწყისი ეკრანი: ახალ მოწყობილობაზე ნულებიანი დაფის ნაცვლად „შესვლა Google-ით“; მფლობელის ერთი კრება ავტომატურად იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    const phone = await env.person(OWNER);
    assert.equal(await welcomeShown(phone), true, 'ცარიელ მოწყობილობაზე საწყისი ეკრანი ჩანს');
    assert.equal(await phone.eval(`getComputedStyle(document.querySelector('.layout__content')).display`), 'none', 'დაფა და მენიუ დამალულია');
    await signIn(phone);
    await phone.waitFor(joined, { message: 'კრება ავტომატურად გაიხსნა' });
    assert.equal(await phone.eval('window.__pickerOpened'), 0, 'მფლობელს არჩევა არ სჭირდება');
    assert.equal(await phone.eval('view'), 'dashboard');
    const own = await dataOf(owner);
    assert.deepEqual(terrNumbers(await dataOf(phone)), terrNumbers(own));
    assert.match(await phone.eval(`document.querySelector('#view-dashboard').textContent`), new RegExp(`${own.territories.length} უბანი`));
    await shot(phone, 'welcome-auto');
  });

  it('UC20 საწყისი ეკრანი ახალი ანგარიშისთვის: „მოწვევა მივიღე“ / „ახალი კრების შექმნა“; შექმნის შემდეგ — „დაიწყეთ“ მინიშნება; „ანგარიშის გარეშე“ ეკრანს ხურავს', async (t) => {
    if (skip) return t.skip(skip);
    const NEW = 'new@e2e.test';
    const p = await env.person(NEW);
    await shot(p, 'welcome-login');
    // სხვა პროგრამის შიგნით გახსნილი გვერდი: Google-ით შესვლამდე ვეუბნებით, რომ ბრაუზერში გახსნას
    const uas = {
      chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      webviewAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
      messenger: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/470.0]',
      safariIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      iosWebview: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      viber: 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 Viber/21.0',
    };
    assert.deepEqual(
      await p.eval(`Object.fromEntries(Object.entries(${JSON.stringify(uas)}).map(([k, ua]) => [k, inAppBrowser(ua)]))`),
      { chromeAndroid: false, webviewAndroid: true, messenger: true, safariIos: false, iosWebview: true, viber: true }
    );
    assert.equal(await p.eval(`!!document.querySelector('#wcInApp')`), false, 'ჩვეულებრივ ბრაუზერში გაფრთხილება არ ჩანს');
    assert.match(await p.eval(`Views.welcome({ step: 'login', inApp: true })`), /id="wcInApp"[\s\S]*id="wcCopyLink"[\s\S]*id="wcLogin"/);
    await signIn(p);
    await p.waitFor(`document.querySelector('#wcJoin') && document.querySelector('#wcCreate')`, { message: 'ორი ბარათი' });
    assert.equal(await p.eval(`document.querySelectorAll('[data-wc-open]').length`), 0, 'სხვისი კრება სიაში არ ჩანს');
    await shot(p, 'welcome-choose');
    await p.fill('#wcCreate input[name=name]', 'ახალი კრება');
    await p.clickEl('#wcCreate button[type=submit]');
    await p.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message: 'კრება შეიქმნა' });
    assert.equal(env.files().filter((f) => f.mimeType === 'application/vnd.google-apps.folder' && f.ownerEmail === NEW && !isBackupDir(f) && !isReportsDir(f)).length, 1);
    assert.equal((await dataOf(p)).settings.congregationName, 'ახალი კრება');
    await p.waitFor(`document.querySelector('.start-hint [data-action=terr-add]')`, { message: '„დაიწყეთ“ მინიშნება ცარიელ კრებაზე' });
    await shot(p, 'welcome-created');
    // „სადემონსტრაციო ვერსია“: გამოგონილი მონაცემები ცალკე ბაზაში; გასვლის შემდეგ ნამდვილი ბაზა ცარიელია
    const local = await env.person('local@e2e.test');
    await local.clickEl('#wcLocal');
    await local.waitFor(`window.LocalStore && LocalStore.demo && document.querySelector('#demoBar') && document.querySelector('#welcome').hidden && LocalStore.data.members.length === 80`, { message: 'დემო გაიხსნა' });
    // ნამდვილი კრების ზომა: 100 უბანი, 80 მაუწყებელი (6 სტენდზე არ დგას), ორი წლის ისტორია
    const demo = await dataOf(local);
    const names = demo.members.map((m) => m.name);
    for (const n of ['ქალი ქალაძე', 'ბიჭი გვარაძე', 'კაცი კაცაძე']) assert.ok(names.includes(n), n);
    assert.equal(new Set(names).size, 80, 'სახელები არ მეორდება');
    assert.equal(demo.members.filter((m) => !m.active).length, 6);
    assert.equal(demo.territories.length, 100);
    assert.ok(demo.assignments.length > 300);
    assert.equal(await local.eval(`hasDrive()`), false, 'დემოში Drive გამორთულია');
    await apiCall(local, 'POST', '/api/members', { name: 'დემოში დამატებული' });
    await local.clickEl('#demoExit');
    await local.waitFor(`window.LocalStore && !LocalStore.demo && !document.querySelector('#welcome').hidden`, { message: 'დემოდან გასვლა → საწყისი ეკრანი' });
    assert.equal((await dataOf(local)).members.length, 0, 'ნამდვილ მონაცემებში დემოდან არაფერია');
  });

  it('UC21 მოწვევის პირადი ბმული: წერილის ბმულით შესული ერთ ფანჯარაში ნიშნავს საქაღალდეს და ორ ფაილს', async (t) => {
    if (skip) return t.skip(skip);
    const GUEST = 'guest@e2e.test';
    await openInvite(owner, 'editor');
    const msg = await owner.eval(`document.querySelector('#drvInvite textarea[name=message]').value`);
    const link = /(https?:\/\/\S+\?join=\S+)/.exec(msg);
    assert.ok(link, 'წერილის ტექსტში ბმულია');
    const url = new URL(link[1]);
    assert.equal(url.searchParams.get('join'), env.folder().id);
    assert.equal(url.searchParams.get('f'), ['db.json', 'images.pack', 'stand.json'].map((n) => env.byName(n)[0].id).join(','));
    await owner.fill('#drvInvite input[name=name]', 'სტუმარი ტესტი');
    await owner.fill('#drvInvite input[name=email]', GUEST);
    const before = env.folder().permissions.length;
    await owner.clickEl('#drvInvite button[type=submit]');
    await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: 'მოწვევა გაიგზავნა, ბმული ჩანს' });
    await owner.eval(`(closeModal(false), true)`);
    assert.equal(env.folder().permissions.length, before + 1);

    const g = await env.person(GUEST);
    await g.goto(`${env.base}/${url.search}`);
    await g.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    assert.match(await g.eval(`document.querySelector('#welcome').textContent`), /მოგიწვიეს/);
    assert.equal(await g.eval(`location.search`), '', 'ბმულის პარამეტრები მისამართიდან მოიხსნა');
    await g.eval(`(window.__picks = ${JSON.stringify([[env.doc(env.folder()), ...filePicks()]])}, true)`);
    await g.clickEl('#wcLogin');
    await g.waitFor(`document.querySelector('#wcAccept')`, { message: '„მოწვევის მიღება“' });
    await g.clickEl('#wcAccept');
    await g.waitFor(joined, { message: 'ბმულით შეუერთდა' });
    assert.equal(await g.eval('window.__pickerOpened'), 1, 'ერთი Picker');
    assert.equal(await g.eval(`localStorage.getItem('ubnebi.join')`), null);
    assert.deepEqual(terrNumbers(await dataOf(g)), terrNumbers(await dataOf(owner)));
  });

  it('UC21ბ ტელეფონი: Google-ის ფანჯარა თითოს ნიშნავს — სათითაოდ არჩევით უერთდება, დახურვის მერე კი იქიდან აგრძელებს', async (t) => {
    if (skip) return t.skip(skip);
    const PHONE = 'onebyone@e2e.test';
    const link = await owner.eval(`(async () => { await Drive.invite('${PHONE}', 'writer', ''); return inviteLink(Drive.state.folder, '/'); })()`);
    const [db, pack] = filePicks();
    const stand = env.doc(env.byName('stand.json')[0]);
    const g = await env.person(PHONE);
    await g.goto(`${env.base}${link}`);
    await g.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    // ნამდვილ Drive-ზე საქაღალდე არჩევამდე 404-ია (ყალბი მას ისედაც აჩვენებს)
    const isFolder = (i) => i.who === PHONE && i.method === 'GET' && i.url.includes(`/files/${env.folder().id}?`);
    t.after(() => (env.hooks.fail = null));
    env.hooks.fail = (i) => isFolder(i) && 404;
    // ჯერ stand.json, მერე db.json და ფანჯარა დახურა: კრება არ იხსნება
    await g.eval(`(window.__picks = ${JSON.stringify([stand, db])}, true)`);
    await g.clickEl('#wcLogin');
    await g.waitFor(`document.querySelector('#wcAccept')`);
    await g.clickEl('#wcAccept');
    await g.waitFor(`document.querySelector('#wcRetry')`, { message: 'ახსნა ეკრანზე' });
    assert.equal(await g.eval('window.__pickerOpened'), 3);
    assert.equal(await g.eval('Drive.state.folder'), null);
    // ეკრანზეც და ფანჯრის სათაურშიც სახელებით ჩანს, რა არის უკვე არჩეული
    assert.match(await g.eval(`document.querySelector('#wcPicked').textContent`), /უკვე არჩეულია: stand\.json, db\.json\./);
    const titles = await g.eval('window.__pickerTitles');
    assert.match(titles[1], /არჩეულია: stand\.json\. დარჩა 3:/);
    assert.match(titles[2], /არჩეულია: stand\.json, db\.json\. დარჩა 2:/);
    // მეორე ცდა: მხოლოდ დარჩენილი ორი; საქაღალდე პირველ შემოწმებაზე ჯერ არ ჩანს, არჩევის მერე კი ჩანს
    let checks = 0;
    env.hooks.fail = (i) => isFolder(i) && ++checks === 1 && 404;
    await g.eval(`(window.__pickerOpened = 0, window.__picks = ${JSON.stringify([env.doc(env.folder()), pack])}, true)`);
    await g.clickEl('#wcRetry');
    await g.waitFor(`document.querySelector('#wcAccept')`);
    await g.clickEl('#wcAccept');
    await g.waitFor(joined, { message: 'სათითაოდ შეუერთდა' });
    assert.equal(await g.eval('window.__pickerOpened'), 2);
    assert.match((await g.eval('window.__pickerTitles'))[3], /არჩეულია: stand\.json, db\.json\. დარჩა 2:/);
    assert.equal(await g.eval('Drive.state.picking'), null);
    assert.deepEqual(terrNumbers(await dataOf(g)), terrNumbers(await dataOf(owner)));
  });

  it('UC21გ ძველი ბმული: ჩაწერილი ფაილები Drive-ზე აღარ არის — ცარიელი ფანჯრის მერე საქაღალდის შიგნიდან ირჩევს', async (t) => {
    if (skip) return t.skip(skip);
    const OLD = 'oldlink@e2e.test';
    await owner.eval(`Drive.invite('${OLD}', 'writer', '').then(() => true)`);
    const [db, pack] = filePicks();
    const g = await env.person(OLD);
    await g.goto(`${env.base}/?join=${env.folder().id}&f=gone1,gone2`);
    await g.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    let checks = 0;
    t.after(() => (env.hooks.fail = null));
    env.hooks.fail = (i) => i.who === OLD && i.method === 'GET' && i.url.includes(`/files/${env.folder().id}?`) && ++checks === 1 && 404;
    // საქაღალდე → ცარიელი ფანჯარა (დახურა) → საქაღალდის შიგნით ჯერ db.json, შემდეგ ისევ db.json (შეცდომის გარეშე)
    await g.eval(`(window.__picks = ${JSON.stringify([env.doc(env.folder()), null, db, db])}, true)`);
    await g.clickEl('#wcLogin');
    await g.waitFor(`document.querySelector('#wcAccept')`);
    await g.clickEl('#wcAccept');
    await g.waitFor(`Drive.state.folder && Drive.state.folder.dbId && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message: 'ძველი ბმულით შეუერთდა' });
    assert.equal(await g.eval('window.__pickerOpened'), 4);
    assert.equal(await g.eval('Drive.state.folder.packId'), null);
    // სურათების ფაილი მოგვიანებით, პარამეტრებიდან
    await g.eval(`(window.__picks = ${JSON.stringify([pack])}, Drive.pickFiles()).then(() => true)`);
    assert.equal(await g.eval('Drive.filesMissing()'), false);
    assert.deepEqual(terrNumbers(await dataOf(g)), terrNumbers(await dataOf(owner)));
  });

  it('UC21ვ იმავე ადამიანის ახალი მოწყობილობა (მთავარ ეკრანზე დამატებული აპი): ფაილებს თავიდან აღარ ითხოვს', async (t) => {
    if (skip) return t.skip(skip);
    const HOME = 'homescreen@e2e.test';
    await owner.eval(`Drive.invite('${HOME}', 'writer', '').then(() => true)`);
    const [db, pack] = filePicks();
    const first = await env.person(HOME);
    await first.goto(`${env.base}/?join=${env.folder().id}&f=${db.id},${pack.id}`);
    await first.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    await first.eval(`(window.__picks = ${JSON.stringify([[env.doc(env.folder()), db, pack]])}, true)`);
    await first.clickEl('#wcLogin');
    await first.waitFor(`document.querySelector('#wcAccept')`);
    await first.clickEl('#wcAccept');
    await first.waitFor(joined, { message: 'ბრაუზერში შეუერთდა' });

    t.after(() => (env.hooks.fail = null));
    const props = env.folder().appProperties;
    assert.deepEqual([props.dbId, props.packId], [db.id, pack.id], 'საქაღალდეს ფაილების id-ები აწერია');
    const open = async (message) => {
      const p = await env.person(HOME);
      await signIn(p);
      await p.waitFor(`Drive.state.folder && Drive.state.folder.dbId && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message });
      assert.equal(await p.eval('window.__pickerOpened'), 0, message);
      assert.deepEqual(terrNumbers(await dataOf(p)), terrNumbers(await dataOf(owner)));
      return p;
    };
    const a = await open('id-ებით იპოვა');
    assert.equal(await a.eval('Drive.filesMissing()'), false);

    // მფლობელის აპი ჯერ ძველია: id-ები არ წერია, ფაილებს ძებნა პოულობს
    const f = env.folder();
    f.appProperties = { ...props };
    delete f.appProperties.dbId;
    delete f.appProperties.packId;
    const b = await open('ძებნით იპოვა');
    assert.equal(await b.eval('Drive.filesMissing()'), false);
    // images.pack არ ჩანს: კრება მაინც იხსნება, ფანჯრის გარეშე
    env.hooks.fail = (i) => i.who === HOME && /name%3D%27images\.pack%27|name='images\.pack'/.test(i.url) && 404;
    const c = await open('სურათების ფაილის გარეშე იხსნება');
    assert.equal(await c.eval('Drive.state.folder.packId'), null);
    // db.json-იც არ ჩანს და ფანჯარა ცარიელია (დახურა): კრება ნახევრად არ რჩება, ეკრანზე ახსნაა
    env.hooks.fail = (i) => i.who === HOME && /name(%3D|=)(%27|')/.test(i.url) && 404;
    const d = await env.person(HOME);
    await signIn(d);
    await d.waitFor(`document.querySelector('#wcRetry')`, { message: 'ახსნა ეკრანზე' });
    assert.equal(await d.eval('Drive.state.folder'), null);
    env.hooks.fail = null;

    // მფლობელის შემდეგი შემოწმება id-ებს ისევ ჩაწერს
    await owner.eval(`Drive.remote.head().then(() => true)`);
    assert.equal(env.folder().appProperties.dbId, db.id);
  });

  it('UC21დ წვდომა მოუხსნეს: მონაცემები იმალება (გადატვირთვის მერეც), სხვა ანგარიში და დაბრუნებული წვდომა ხსნის, წაშლა ასუფთავებს', async (t) => {
    if (skip) return t.skip(skip);
    const [GONE, OTHER] = ['gone@e2e.test', 'gone-other@e2e.test'];
    t.after(() => (env.hooks.fail = null));
    const id = env.folder().id;
    const give = (who) => owner.eval(`Drive.invite('${who}', 'writer', '').then(() => setAppRole('${who}', 'editor')).then(() => true)`);
    const take = (who) => owner.eval(`Drive.revoke('u-${who}').then(() => true)`);
    await give(GONE);
    const g = await env.person(GONE);
    await join(g);
    const shown = `!document.querySelector('#welcome').hidden && !!document.querySelector('#lostWipe')`;
    const visible = `!!document.querySelector('.layout__content').offsetParent`;

    // სხვა შეცდომა წვდომის მოხსნას არ ნიშნავს
    env.hooks.fail = (i) => i.who === GONE && i.url.includes('/files/' + id);
    await g.eval(`runSync('pull').then(() => true)`);
    assert.equal(await g.eval(shown), false, 'Drive-ის 500 მონაცემებს არ მალავს');
    env.hooks.fail = null;

    // გაუგზავნელი ცვლილება და ღია ფანჯარა მოხსნის მომენტში
    await apiCall(g, 'POST', '/api/members', { name: 'გაუგზავნელი წევრი' });
    await g.eval(`(openModal({ title: 'x', body: 'სახელი' }), true)`);
    await take(GONE);
    await g.eval(`runSync('pull', { auto: true }).then(() => true)`);
    await g.waitFor(`${shown} && !!document.querySelector('#lostPending')`, { message: 'წვდომა აღარ აქვს' });
    assert.equal(await g.eval(visible), false, 'მონაცემები არ ჩანს');
    assert.equal(await g.eval(`document.querySelector('#modal-root').children.length`), 0, 'ფანჯარა დაიხურა');
    assert.match(await g.eval(`document.querySelector('#welcome').textContent`), new RegExp(GONE));
    await shot(g, 'access-lost');

    // გადატვირთვის მერე და Google-ის სესიის გარეშეც დამალულია; ბარათის გვერდებიც უკან აბრუნებს
    await g.eval(`(localStorage.removeItem('ubnebi.token'), Drive.signOut(), true)`);
    await g.goto(`${env.base}/`);
    await g.waitFor(shown, { message: 'გადატვირთვის მერეც' });
    assert.equal(await g.eval(visible), false);
    await g.goto(`${env.base}/print.html`);
    await g.waitFor(`/index\\.html$/.test(location.pathname) && ${shown}`, { message: 'ბეჭდვის გვერდიდან უკან' });

    // თავიდან შემოწმება: ისევ არ აქვს
    await g.clickEl('#lostRetry');
    await g.waitFor(`/ისევ არ აქვს/.test(document.querySelector('#toast').textContent) && ${shown} && !Sync.state.busy`);

    // სხვა ანგარიში, რომელსაც წვდომა არ აქვს — ისევ დამალულია; მიეცა — იხსნება და ცვლილებაც ადგილზეა
    await g.eval(`(window.__loginAs = '${OTHER}', true)`);
    await g.clickEl('#lostOther');
    await g.waitFor(`${shown} && document.querySelector('#welcome').textContent.includes('${OTHER}') && !Sync.state.busy`, { message: 'სხვა ანგარიშითაც დამალულია' });
    await give(OTHER);
    await g.clickEl('#lostRetry');
    await g.waitFor(`document.querySelector('#welcome').hidden && !LocalStore.meta.lost && !Sync.state.busy`, { message: 'გაიხსნა' });
    assert.equal(await g.eval(`Drive.state.folder.accountEmail`), OTHER);
    assert.ok((await dataOf(g)).members.some((m) => m.name === 'გაუგზავნელი წევრი'));

    // ხელახლა მოწვეული ახალი ბმულით შედის: Google საქაღალდეს არჩევამდე არ აჩვენებს (404), არჩევის მერე კი ყველაფერი იხსნება
    await take(OTHER);
    await g.eval(`runSync('pull').then(() => true)`);
    await g.waitFor(shown);
    await give(OTHER);
    let opened = 0;
    env.hooks.fail = (i) => i.who === OTHER && !opened && i.url.includes('/files/' + id) && 404;
    await g.eval(`(Drive.signOut(), true)`);
    await g.goto(`${env.base}/?join=${id}`);
    await g.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`, { message: 'მოწვევის ეკრანი' });
    assert.equal(await g.eval(visible), false);
    await g.eval(`(window.__loginAs = '${OTHER}', window.__picks = ${JSON.stringify([[env.doc(env.folder()), ...filePicks()]])}, true)`);
    await g.clickEl('#wcLogin');
    await g.waitFor(`document.querySelector('#wcAccept')`, { message: 'მოწვევის მიღება' });
    opened = 1;
    await g.clickEl('#wcAccept');
    await g.waitFor(`${joined} && !LocalStore.meta.lost`, { message: 'ახალი მოწვევით დაბრუნდა' });
    assert.ok((await dataOf(g)).members.some((m) => m.name === 'გაუგზავნელი წევრი'));

    // მოხსნა და წაშლა მოწყობილობიდან
    await take(OTHER);
    await g.eval(`runSync('pull').then(() => true)`);
    await g.waitFor(shown);
    await g.clickEl('#lostWipe');
    await g.waitFor(`document.querySelector('#cfYes')`);
    assert.match(await g.eval(`document.querySelector('#modal-root').textContent`), /დაიკარგება.*არაფერი შეიცვლება/s);
    await g.clickEl('#cfYes');
    await g.waitFor(`window.LocalStore && document.querySelector('#wcLogin') && !LocalStore.meta.lost && LocalStore.data.members.length === 0`, { message: 'წაიშალა' });
    assert.ok(env.folder(), 'Drive-ზე კრება ადგილზეა');
  });

  it('UC21ე დიდი ხანია არ შესულა: მონაცემები იმალება, შესვლა ხსნის; 0 დღე თიშავს, მფლობელს არ ეხება', async (t) => {
    if (skip) return t.skip(skip);
    const WHO = 'stale@e2e.test';
    const OLD = new Date(Date.now() - 8 * 86400000).toISOString();
    await owner.eval(`Drive.invite('${WHO}', 'writer', '').then(() => setAppRole('${WHO}', 'editor')).then(() => true)`);
    const g = await env.person(WHO);
    await join(g);
    const shown = `!document.querySelector('#welcome').hidden && !!document.querySelector('#staleLogin')`;
    const visible = `!!document.querySelector('.layout__content').offsetParent`;
    const away = async (p) => {
      await p.eval(`LocalStore.sync.setSeen('${OLD}').then(() => (localStorage.removeItem('ubnebi.gtoken'), true))`);
      await p.goto(`${env.base}/`);
      await p.waitFor(`window.LocalStore && typeof state !== 'undefined' && state && state.settings && document.querySelector('#welcome')`, { message: 'გვერდი ჩაიტვირთა' });
    };
    assert.equal(await g.eval(`LocalStore.data.settings.signInDays`), 7);
    assert.equal(await g.eval(shown), false, 'ახლახან შესულს არ ემალება');

    await apiCall(g, 'POST', '/api/members', { name: 'ვადის მერე გასაგზავნი' });
    await away(g);
    await g.waitFor(`${shown} && !!document.querySelector('#lostPending')`, { message: '8 დღის მერე დამალულია' });
    assert.equal(await g.eval(visible), false);
    await shot(g, 'access-stale');
    await g.goto(`${env.base}/print.html`);
    await g.waitFor(`/index\\.html$/.test(location.pathname) && ${shown}`, { message: 'ბეჭდვის გვერდიდან უკან' });
    await g.clickEl('#staleLogin');
    await g.waitFor(`document.querySelector('#welcome').hidden && !Sync.state.busy`, { message: 'შესვლის მერე გაიხსნა' });
    assert.ok((await dataOf(g)).members.some((m) => m.name === 'ვადის მერე გასაგზავნი'), 'გაუგზავნელი ცვლილება ადგილზეა');
    if ((await metaOf(g)).dirty) assert.equal((await syncRun(g, 'push')).status, 'pushed');
    assert.equal(await g.eval(visible), true);
    assert.ok(Date.now() - Date.parse(await g.eval(`LocalStore.meta.seenAt`)) < 60000);

    // მფლობელს არ ეხება; 0 დღე ყველასთვის თიშავს
    await owner.eval(`LocalStore.sync.setSeen('${OLD}').then(() => true)`);
    assert.equal(await owner.eval(`accessStale()`), false);
    await apiCall(owner, 'PUT', '/api/settings', { signInDays: 0 });
    await syncRun(owner, 'push');
    await syncRun(g, 'pull');
    await away(g);
    assert.equal(await g.eval(`needsWelcome()`), false, '0 დღე: არ იმალება');
    await apiCall(owner, 'PUT', '/api/settings', { signInDays: 7 });
    await syncRun(owner, 'push');
  });

  it('UC22 ერთი მოწყობილობა, ორი ჩანართი: ძველი ასლი ახალს არ ფარავს, მეორე ჩანართის ეკრანი თავად ახლდება', async (t) => {
    if (skip) return t.skip(skip);
    const tab2 = await env.tab(owner);
    await tab2.eval(`(switchView('members'), true)`);
    // მეორე ჩანართი ამატებს; პირველს ეს მეხსიერებაში არ აქვს და მაინც ცვლის — მეორის ცვლილება არ უნდა დაიკარგოს
    await apiCall(tab2, 'POST', '/api/members', { name: 'მეორე ჩანართიდან' });
    await apiCall(owner, 'POST', '/api/members', { name: 'პირველი ჩანართიდან' });
    const names = (await dataOf(owner)).members.map((m) => m.name);
    assert.ok(names.includes('მეორე ჩანართიდან') && names.includes('პირველი ჩანართიდან'), `პირველ ჩანართში: ${names.join(', ')}`);
    // მეორე ჩანართი გადატვირთვის გარეშე ხედავს პირველის ცვლილებას — ეკრანზეც
    await tab2.waitFor(`document.querySelector('#view-members') && document.querySelector('#view-members').textContent.includes('პირველი ჩანართიდან')`, { message: 'მეორე ჩანართის სია განახლდა' });
    const names2 = (await dataOf(tab2)).members.map((m) => m.name);
    assert.ok(names2.includes('მეორე ჩანართიდან') && names2.includes('პირველი ჩანართიდან'), `მეორე ჩანართში: ${names2.join(', ')}`);
    // ორივე გამოქვეყნდება
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const remote = (await env.readJson(env.byName('db.json')[0])).members.map((m) => m.name);
    assert.ok(remote.includes('მეორე ჩანართიდან') && remote.includes('პირველი ჩანართიდან'), `Drive-ზე: ${remote.join(', ')}`);
  });

  it('UC23 განახლება Drive-იდან ჩამოტვირთვის გარეშე, როცა იქ არაფერი შეცვლილა', async (t) => {
    if (skip) return t.skip(skip);
    const dbId = env.byName('db.json')[0].id;
    const downloads = () => env.FD.log.filter((l) => l.startsWith(`GET /drive/v3/files/${dbId}?`) && l.includes('alt=media')).length;
    await syncRun(owner, 'pull');
    let n = downloads();
    assert.equal((await syncRun(owner, 'pull')).status, 'current');
    assert.equal(downloads(), n, 'უცვლელი db.json აღარ ჩამოიტვირთა');
    // სხვამ გამოაქვეყნა → ჩამოიტვირთება
    await syncRun(viewer, 'pull');
    await apiCall(viewer, 'POST', '/api/members', { name: 'ახალი ვერსიიდან' });
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    n = downloads();
    const r = await syncRun(owner, 'pull');
    assert.equal(r.status, 'updated');
    assert.ok(downloads() > n, 'შეცვლილი db.json ჩამოიტვირთა');
    assert.ok((await dataOf(owner)).members.some((m) => m.name === 'ახალი ვერსიიდან'));
    // გამოქვეყნება, როცა Drive-ზე არაფერი შეცვლილა — წინასწარ ჩამოტვირთვის გარეშე
    await apiCall(owner, 'POST', '/api/members', { name: 'პირდაპირ გამოქვეყნება' });
    n = downloads();
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    assert.equal(downloads(), n, 'გამოქვეყნებისას db.json არ ჩამოიტვირთა');
    assert.equal((await syncRun(owner, 'pull')).status, 'current', 'საკუთარი გამოქვეყნების შემდეგ — უახლესი');
  });

  it('UC24 ატვირთვისას შეტანილი ცვლილება არ იკარგება და შემდეგ გამოქვეყნებაზე მიდის', async (t) => {
    if (skip) return t.skip(skip);
    await syncRun(owner, 'pull');
    await apiCall(owner, 'POST', '/api/members', { name: 'ატვირთვამდე' });
    let release;
    const held = new Promise((r) => (release = r));
    let writeHeld = false;
    const dbId = env.byName('db.json')[0].id;
    env.hooks.gate = async (i) => {
      if (i.who === OWNER && i.method === 'PATCH' && i.url.includes(`/upload/drive/v3/files/${dbId}`)) {
        writeHeld = true;
        await held;
      }
    };
    const push = syncRun(owner, 'push');
    for (let i = 0; i < 100 && !writeHeld; i++) await sleep(50);
    assert.ok(writeHeld, 'ტესტის პირობა: ჩაწერა შეჩერდა');
    await apiCall(owner, 'POST', '/api/members', { name: 'ატვირთვისას' });
    release();
    assert.equal((await push).status, 'pushed');
    env.hooks.gate = null;
    let remote = (await env.readJson(env.byName('db.json')[0])).members.map((m) => m.name);
    assert.ok(remote.includes('ატვირთვამდე') && !remote.includes('ატვირთვისას'), `Drive-ზე: ${remote.join(', ')}`);
    assert.equal((await metaOf(owner)).dirty, true, 'ატვირთვისას შეტანილი ცვლილება გამოუქვეყნებლად ითვლება');
    assert.ok((await dataOf(owner)).members.some((m) => m.name === 'ატვირთვისას'), 'ლოკალურად რჩება');
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    remote = (await env.readJson(env.byName('db.json')[0])).members.map((m) => m.name);
    assert.ok(remote.includes('ატვირთვისას'), `მეორე გამოქვეყნების შემდეგ Drive-ზე: ${remote.join(', ')}`);
    assert.equal((await metaOf(owner)).dirty, false);
  });

  it('UC25 კრების მოხსნის შემდეგ ახალი კრების შექმნა: ყველა მონაცემი გადადის, არაფერი იკარგება', async (t) => {
    if (skip) return t.skip(skip);
    await syncRun(owner, 'pull');
    await apiCall(owner, 'POST', '/api/members', { name: 'გამოუქვეყნებელი' });
    const before = await dataOf(owner);
    await owner.eval(`(async () => { await Drive.disconnect(); Sync.configure(null); return true; })()`);
    await owner.eval(`createOnDrive('ახალი ანგარიშით', false).then((r) => r && r.status)`);
    const folders = env.files().filter((f) => f.mimeType === 'application/vnd.google-apps.folder' && f.ownerEmail === OWNER && !isBackupDir(f) && !isReportsDir(f));
    assert.equal(folders.length, 2, 'ახალი საქაღალდე შეიქმნა');
    const fresh = env.byName('db.json').find((f) => f.parents.includes(folders[1].id));
    const remote = await env.readJson(fresh);
    assert.deepEqual(terrNumbers(remote), terrNumbers(before), 'ყველა უბანი ახალ კრებაშია');
    assert.equal(remote.members.length, before.members.length, 'ყველა წევრი ახალ კრებაშია');
    assert.ok(remote.members.some((m) => m.name === 'გამოუქვეყნებელი'));
    assert.deepEqual(terrNumbers(await dataOf(owner)), terrNumbers(before), 'მოწყობილობაზეც უცვლელია');
    assert.equal((await metaOf(owner)).dataOf, folders[1].id);
  });

  it('UC26 სხვა კრებასთან დაკავშირება: მონაცემები არ ირევა — გაუქმება ან ჩანაცვლება', async (t) => {
    if (skip) return t.skip(skip);
    const [A] = env.files().filter((f) => f.mimeType === 'application/vnd.google-apps.folder' && f.ownerEmail === OWNER);
    await apiCall(owner, 'POST', '/api/members', { name: 'მხოლოდ მეორე კრებაში' });
    const connectA = () => owner.eval(`(async () => { await Drive.connect(${JSON.stringify(A.id)}); Sync.configure(Drive.remote); runSync('pull'); return true; })()`);
    // გაუქმება: დაკავშირება წყდება, ამ მოწყობილობის მონაცემები უცვლელია
    await connectA();
    await owner.waitFor(`document.querySelector('[data-choice="cancel"]')`, { message: 'შეკითხვა: სხვა მონაცემებია' });
    await owner.eval(`(document.querySelector('[data-choice="cancel"]').click(), true)`); // ჩანართი ფონზეა (UC22) — CDP-დაწკაპუნება ნელია
    await owner.waitFor(`!Drive.state.folder && !Sync.state.busy`, { message: 'დაკავშირება გაუქმდა' });
    assert.ok((await dataOf(owner)).members.some((m) => m.name === 'მხოლოდ მეორე კრებაში'));
    // ჩანაცვლება: მოწყობილობაზე ზუსტად A-ს მონაცემები, მეორე კრების ცვლილება A-ში არ მოხვდა
    await connectA();
    await owner.waitFor(`document.querySelector('[data-choice="replace"]')`, { message: 'შეკითხვა მეორედ' });
    await owner.eval(`(document.querySelector('[data-choice="replace"]').click(), true)`); // ჩანართი ფონზეა (UC22) — CDP-დაწკაპუნება ნელია
    await owner.waitFor(`LocalStore.meta.dataOf === ${JSON.stringify(A.id)} && !Sync.state.busy`, { message: 'A-ს მონაცემები ჩამოვიდა' });
    const local = await dataOf(owner);
    const remoteA = await env.readJson(env.byName('db.json')[0]);
    assert.ok(!local.members.some((m) => m.name === 'მხოლოდ მეორე კრებაში'), 'სხვა კრების ცვლილება არ შემოერია');
    assert.deepEqual(local.members.map((m) => m.id).sort(), remoteA.members.map((m) => m.id).sort());
    assert.equal((await metaOf(owner)).dirty, false);
    assert.equal((await syncRun(owner, 'push')).status, 'nothing', 'გამოსაქვეყნებელი არაფერია');
    assert.ok(!(await env.readJson(env.byName('db.json')[0])).members.some((m) => m.name === 'მხოლოდ მეორე კრებაში'));
  });

  it('UC27 შეზღუდული როლი: კრების მოხსნა უფლებებს არ ზრდის, ასლის აღდგენა მხოლოდ მფლობელს შეუძლია და როლებს არ ცვლის', async (t) => {
    if (skip) return t.skip(skip);
    await changeRole(owner, VIEWER, 'dispatcher');
    for (let i = 0; i < 60; i++) {
      const d = await env.readJson(env.byName('db.json')[0]);
      if (d.settings.roleOf && d.settings.roleOf[VIEWER] === 'dispatcher') break;
      await sleep(100);
    }
    await syncRun(viewer, 'pull');
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['assign']);
    await viewer.eval(`(async () => { await Drive.disconnect(); Sync.configure(null); return true; })()`);
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['assign'], 'მოხსნის შემდეგაც იგივე როლი');
    const err = await viewer.eval(`api('POST', '/api/members', { name: 'x' }).then(() => null, (e) => e.message)`);
    assert.match(err || '', /თქვენს როლს ეს არ შეუძლია/);
    const imp = await viewer.eval(`api('POST', '/api/import', JSON.parse(JSON.stringify(LocalStore.data))).then(() => null, (e) => e.message)`);
    assert.ok(imp, 'იმპორტი უარყოფილია');
    const fold = await viewer.eval(`LocalStore.importFolder([]).then(() => null, (e) => e.message)`);
    assert.match(fold || '', /მფლობელს/);
    // მფლობელის იმპორტი როლების განაწილებას არ ცვლის
    const old = await env.readJson(env.byName('db.json')[0]);
    const backup = { ...old, settings: { ...old.settings, roleOf: {} } };
    await apiCall(owner, 'POST', '/api/import', backup);
    assert.equal((await dataOf(owner)).settings.roleOf[VIEWER], 'dispatcher', 'იმპორტმა როლი არ შეცვალა');
  });

  it('UC28 უსაფრთხოება და მდგრადობა: გასვლა revoke-ის გარეშე, შეზღუდული როლით მოწვევა (ჩავარდნა + მეტსახელი) და storage.persist()', async (t) => {
    if (skip) return t.skip(skip);
    // 1. storage.persist() უკვე მოთხოვნილია მონაცემებიან პროფილზე
    assert.ok((await owner.eval(`window.__persistCalled`)) >= 1, 'storage.persist() გამოიძახა');

    // 2. გასვლა (#drvLogout და #wcSwitch) ტოკენს მხოლოდ ლოკალურად შლის — oauth2.revoke არ იძახება
    await openSettings(owner, 'drive');
    await owner.waitFor(`document.querySelector('#drvLogout')`);
    await owner.eval(`(document.querySelector('#drvLogout').click(), true)`);
    await owner.waitFor(`!Drive.signedIn()`);
    assert.equal(await owner.eval(`window.__revoked`), 0, 'პარამეტრებიდან გასვლამ revoke არ გამოიძახა');
    assert.equal(await owner.eval(`localStorage.getItem('ubnebi.gtoken')`), null);
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.eval(`(document.querySelector('#drvLogin').click(), true)`);
    await owner.waitFor(`Drive.signedIn() && LocalStore.meta.user === ${JSON.stringify(OWNER)}`);

    const switcher = await env.person('switch@e2e.test');
    assert.equal(await switcher.eval(`window.__persistCalled`), 0, 'ცარიელ საწყის ეკრანზე persist ჯერ არ ითხოვება');
    await signIn(switcher);
    await switcher.waitFor(`document.querySelector('#wcSwitch')`);
    assert.ok((await switcher.eval(`window.__persistCalled`)) >= 1, 'შესვლისას ჩაწერამ persist მოითხოვა');
    await switcher.clickEl('#wcSwitch');
    await switcher.waitFor(`!Drive.signedIn() && document.querySelector('#wcLogin')`);
    assert.equal(await switcher.eval(`window.__revoked`), 0, '„სხვა ანგარიში“ revoke-ს არ იძახებს');

    // 3. შეზღუდული როლით მოწვევა: თუ გამოქვეყნება ჩავარდა, Drive-ის მოწვევა არ იგზავნება
    await syncRun(owner, 'push');
    await openInvite(owner, 'editor');
    const TYPED = 'alias.disp@org.test';
    const REAL = 'realdisp@e2e.test';
    env.FD.aliases[TYPED] = REAL;
    const permsBefore = env.folder().permissions.length;
    env.hooks.fail = (i) => i.who === OWNER && i.url.includes('/upload/drive/v3/files/');
    await owner.eval(`(() => {
      const f = document.querySelector('#drvInvite');
      f.name.value = 'დისპეტჩერი ალიასი';
      f.email.value = ${JSON.stringify(TYPED)};
      f.role.value = 'writer:dispatcher'; // ძველი როლი: ბოქსი მხოლოდ მაშინ ჩანს, როცა ვინმეს აქვს
      accessNav.r = 'dispatcher';
      f.querySelector('button[type=submit]').click();
      return true;
    })()`);
    await owner.waitFor(`!Sync.state.busy && document.querySelector('#drvInvite') && !document.querySelector('#drvInvite button[type=submit]').disabled && LocalStore.meta.dirty`);
    assert.equal(env.folder().permissions.length, permsBefore, 'გამოქვეყნების ჩავარდნისას მოწვევა არ გაიგზავნა');
    assert.equal(await owner.eval(`document.querySelector('#drvInvite [name=role]').value`), 'writer:dispatcher', 'ჩავარდნისას არჩეული შეზღუდული როლი ფორმაში შენარჩუნდა');

    // კავშირი აღდგა: ჯერ როლი ქვეყნდება, მერე მოწვევა იგზავნება, და როლი იწერება Drive-ის დაბრუნებულ მისამართზე (REAL)
    env.hooks.fail = null;
    await owner.eval(`(document.querySelector('#drvInvite button[type=submit]').click(), true)`);
    for (let i = 0; i < 60 && env.folder().permissions.length === permsBefore; i++) await sleep(100);
    await owner.waitFor(`!Sync.state.busy && !settingsBusy`);
    await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: 'მოწვევა გაიგზავნა, ბმული ჩანს' });
    await owner.eval(`(closeModal(false), true)`);
    assert.ok(env.folder().permissions.some((p) => p.emailAddress === REAL && p.role === 'writer'), 'Drive-ზე მოწვეულია ნამდვილი მისამართით');
    // მოწვევის შემდეგ როლი ნამდვილ მისამართზე მეორე გამოქვეყნებით გადაიწერება — ველოდებით Drive-ზე
    let remote;
    for (let i = 0; i < 80; i++) {
      remote = await env.readJson(env.byName('db.json')[0]);
      if (remote.settings.roleOf[REAL] && !remote.settings.roleOf[TYPED]) break;
      await sleep(100);
    }
    assert.equal(remote.settings.roleOf[REAL], 'dispatcher', 'როლი ჩაწერილია Drive-ის დაბრუნებულ მისამართზე');
    assert.equal(remote.settings.roleOf[TYPED], undefined, 'დროებითი მეტსახელი გასუფთავდა');

    // მოწვეული შემოდის ნამდვილი მისამართით და სრული რედაქტორი არ არის — მხოლოდ გაცემა შეუძლია
    const disp = await env.person(REAL);
    await join(disp);
    assert.deepEqual(await disp.eval(`LocalStore.capabilities()`), ['assign']);
  });

  it('UC29 ტოკენის ვადა/hint/iPhone, სხვა ანგარიში, მოწყობილობიდან წაშლა, writersCanShare ფაილებზე და შეწყვეტილი შექმნა', async (t) => {
    if (skip) return t.skip(skip);
    // 1. db.json-სა და images.pack-ზეც writersCanShare === false-ია (საქაღალდის გარდა)
    for (const f of [...env.byName('db.json'), ...env.byName('images.pack')]) {
      assert.equal(f.writersCanShare, false, `${f.name} (${f.id}) writersCanShare უნდა იყოს false`);
    }

    // 2. 1-საათიანი ტოკენის ვადის გასვლა: ბანერი აფრთხილებს, შესვლა hint-ით და სინქრონულად ეშვება (ანგარიშის არჩევის გარეშე)
    await owner.eval(`(() => {
      switchView('dashboard');
      Drive.state.tokenExp = Date.now() - 1000;
      Sync.configure(null);
      renderSync();
      return true;
    })()`);
    await owner.waitFor(`!document.querySelector('#syncBanner').hidden && !!document.querySelector('#bannerLogin')`, { message: 'ვადაგასული სესიის ბანერი' });
    assert.match(await owner.eval(`document.querySelector('#syncBanner').textContent`), /სესიის ვადა გავიდა/);

    // სხვა ანგარიშით შესვლის მცდელობა: გასაგები შეცდომა, ხოლო meta.user (ჟურნალის ავტორი) არ იცვლება!
    await owner.eval(`(() => { window.__loginAs = 'wrong@e2e.test'; return true; })()`);
    const wrongErr = await owner.eval(`Drive.signIn('select_account').then(() => null, (e) => e.message)`);
    assert.match(wrongErr || '', /ეს კრება სხვა ანგარიშითაა დაკავშირებული/);
    assert.equal((await metaOf(owner)).user, OWNER, 'meta.user არ შეიცვალა სხვა ანგარიშზე');
    await owner.eval(`(() => { window.__loginAs = null; return true; })()`);

    // ბანერიდან განახლება: requestAccessToken სინქრონულად დაწკაპუნების იმავე ტიკში იძახება, hint = OWNER, prompt = ''
    const syncTick = await owner.eval(`(() => {
      const before = window.__tokenRequests.length;
      document.querySelector('#bannerLogin').click();
      const after = window.__tokenRequests.length;
      return { syncCalled: after === before + 1, last: window.__tokenRequests[after - 1] };
    })()`);
    assert.equal(syncTick.syncCalled, true, 'requestAccessToken სინქრონულად დაწკაპუნების კონტექსტში გაეშვა (iPhone popup fix)');
    assert.equal(syncTick.last.reqHint, OWNER, 'login_hint გადაეცა');
    assert.equal(syncTick.last.prompt, '', 'ანგარიშის არჩევა აღარ მოითხოვება');
    await owner.waitFor(`Drive.signedIn() && hasSync() && !Sync.state.busy`);

    // გამოქვეყნებისას ტოკენის ვადა გავიდა: #syncPush სინქრონულად ანახლებს ტოკენს იმავე დაწკაპუნებაში
    await apiCall(owner, 'POST', '/api/members', { name: 'საათის შემდეგ' });
    const pushTick = await owner.eval(`(() => {
      Drive.state.tokenExp = Date.now() - 1000;
      const before = window.__tokenRequests.length;
      document.querySelector('#syncPush').click();
      return window.__tokenRequests.length === before + 1;
    })()`);
    assert.equal(pushTick, true, 'გამოქვეყნების დაწკაპუნებამ ტოკენი სინქრონულად მოითხოვა');
    await owner.waitFor(`!LocalStore.meta.dirty && !Sync.state.busy`);

    // 3. წვდომამოხსნილი რედაქტორი (UC9) შლის მონაცემებს თავისი მოწყობილობიდან („ამ მოწყობილობიდან წაშლა“)
    assert.ok((await dataOf(editor)).territories.length > 0, 'წაშლამდე ასლი მოწყობილობაზეა');
    await openSettings(editor, 'drive');
    await editor.waitFor(`document.querySelector('#drvWipe')`);
    await editor.eval(`(document.querySelector('#drvWipe').click(), true)`);
    await editor.waitFor(`document.querySelector('.modal .btn.danger')`);
    await editor.eval(`(document.querySelector('.modal .btn.danger').click(), true)`);
    await editor.waitFor(`!LocalStore.meta.drive && LocalStore.data.territories.length === 0 && LocalStore.data.members.length === 0 && !document.querySelector('#welcome').hidden`);
    assert.deepEqual(await editor.eval(`LocalStore.sync.images.keys()`), [], 'სურათებიც წაიშალა მოწყობილობიდან');
    assert.ok((await env.readJson(env.byName('db.json')[0])).territories.length > 0, 'Drive-ზე კრების მონაცემები ხელუხლებელია');

    // 4. კრების შექმნის შუაში გაწყვეტა: ცარიელი/ორმაგი საქაღალდე არ რჩება
    const CREATOR = 'atomic@e2e.test';
    const creator = await env.person(CREATOR);
    await signIn(creator);
    await creator.waitFor(`document.querySelector('#wcCreate')`);
    // images.pack-ის ატვირთვა ვარდება (საქაღალდე და db.json უკვე შეიქმნა)
    let uploadCount = 0;
    env.hooks.fail = (i) => i.who === CREATOR && i.method === 'POST' && i.url.includes('/upload/drive/v3/files') && ++uploadCount === 2;
    await creator.fill('#wcCreate input[name=name]', 'შეწყვეტილი კრება');
    await creator.eval(`(document.querySelector('#wcCreate button[type=submit]').click(), true)`);
    await creator.waitFor(`document.querySelector('#wcCreate') && !Drive.state.folder`);
    assert.equal(
      env.files().filter((f) => f.ownerEmail === CREATOR && f.mimeType === 'application/vnd.google-apps.folder').length,
      0,
      'ჩავარდნილი შექმნის შემდეგ ცარიელი საქაღალდე წაიშალა'
    );
    // მეორე შემთხვევა: წაშლაც ჩავარდა (ოფლაინი) → საქაღალდე 'creating' ნიშნითაა (listMine-ში არ ჩანს) და ხელახლა ცდა იგივეს ასრულებს
    uploadCount = 0;
    env.hooks.fail = (i) =>
      i.who === CREATOR && ((i.method === 'POST' && i.url.includes('/upload/drive/v3/files') && ++uploadCount === 2) || i.method === 'DELETE');
    await creator.fill('#wcCreate input[name=name]', 'შეწყვეტილი კრება');
    await creator.eval(`(document.querySelector('#wcCreate button[type=submit]').click(), true)`);
    await creator.waitFor(`document.querySelector('#wcCreate') && !Drive.state.folder`);
    assert.deepEqual(await creator.eval(`Drive.listMine()`), [], 'დაუსრულებელი საქაღალდე კრებების სიაში არ ჩანს');
    env.hooks.fail = null;
    await creator.fill('#wcCreate input[name=name]', 'შეწყვეტილი კრება');
    await creator.eval(`(document.querySelector('#wcCreate button[type=submit]').click(), true)`);
    await creator.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !Sync.state.busy && document.querySelector('#welcome').hidden`);
    const creatorFolders = env.files().filter((f) => f.ownerEmail === CREATOR && f.mimeType === 'application/vnd.google-apps.folder' && !isBackupDir(f) && !isReportsDir(f));
    assert.equal(creatorFolders.length, 1, 'მხოლოდ ერთი კრების საქაღალდე შეიქმნა, დუბლიკატის გარეშე');
  });

  it('UC30 სერიოზული რბოლები: გადაფარული გამოქვეყნების აღდგენა რამდენიმე rev-ის შემდეგაც და პარალელური სურათების შენარჩუნება images.pack-ში', async (t) => {
    if (skip) return t.skip(skip);
    // ახალი სრული რედაქტორი (UC27-ში viewer შეზღუდული იყო — მფლობელი ისევ სრულ რედაქტორად აქცევს)
    await syncRun(owner, 'pull');
    await viewer.eval(`(async () => { await Drive.connect(${JSON.stringify(env.folder().id)}); if (Drive.filesMissing()) { window.__picks = [${JSON.stringify([env.doc(env.byName('db.json')[0]), env.doc(env.byName('images.pack')[0])])}]; await Drive.pickFiles(); } Sync.configure(Drive.remote); return true; })()`);
    await changeRole(owner, VIEWER, 'editor');
    // „რედაქტორი“ ცალსახად იწერება (მკაცრი რეჟიმისთვის)
    await owner.waitFor(`!Sync.state.busy && (LocalStore.data.settings.roleOf || {})[${JSON.stringify(VIEWER)}] === 'editor'`);
    // და Drive-ზეც გამოქვეყნდა (ლოკალური ჩაწერა და გამოქვეყნება ცალ-ცალკე ხდება)
    for (let i = 0; i < 80 && (await env.readJson(env.byName('db.json')[0])).settings.roleOf[VIEWER] !== 'editor'; i++) await sleep(100);
    await syncRun(viewer, 'pull');
    assert.ok((await viewer.eval(`LocalStore.capabilities()`)).includes('territories'));

    // 1. გადაფარული გამოქვეყნება + მომდევნო rev-ები: მფლობელი ფარავს viewer-ის push-ს და მერე კიდევ 2-ჯერ აქვეყნებს
    await apiCall(owner, 'POST', '/api/members', { name: 'მფლობელი-გადამფარავი-1' });
    await apiCall(viewer, 'POST', '/api/members', { name: 'დაფარული-მრავალ-rev-ზე' });
    const dbId = env.byName('db.json')[0].id;
    let releaseOwner;
    const heldOwner = new Promise((r) => (releaseOwner = r));
    let ownerHeld = false;
    env.hooks.gate = async (i) => {
      if (i.who === OWNER && i.method === 'PATCH' && i.url.includes(`/upload/drive/v3/files/${dbId}`)) {
        ownerHeld = true;
        await heldOwner;
      }
    };
    const pOwner = syncRun(owner, 'push');
    for (let i = 0; i < 100 && !ownerHeld; i++) await sleep(50);
    assert.ok(ownerHeld);
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    releaseOwner();
    await pOwner;
    env.hooks.gate = null;
    // მფლობელი კიდევ 2 ახალ ვერსიას აქვეყნებს მანამ, სანამ viewer გახსნის/განაახლებს!
    await apiCall(owner, 'POST', '/api/members', { name: 'მფლობელი-შემდეგი-2' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    await apiCall(owner, 'POST', '/api/members', { name: 'მფლობელი-შემდეგი-3' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');

    // viewer ანახლებს მაშინ, როცა Drive-ის rev უკვე base.rev + 2-ია და dirty === false-ია!
    assert.equal((await metaOf(viewer)).dirty, false);
    const rec = await syncRun(viewer, 'pull');
    assert.equal(rec.status, 'merged', 'გადაფარვა მაინც აღმოჩნდა r.rev > base.rev-ზე');
    assert.equal(rec.report && rec.report.recovered, true);
    await viewer.eval(`(document.querySelector('[data-close]') && document.querySelector('[data-close]').click(), true)`);
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    await syncRun(owner, 'pull');
    const allNames = (await dataOf(owner)).members.map((m) => m.name);
    assert.ok(allNames.includes('დაფარული-მრავალ-rev-ზე') && allNames.includes('მფლობელი-შემდეგი-3'), 'არცერთი გამოქვეყნებული წევრი არ დაიკარგა');

    // 2. პარალელური სურათების ატვირთვა: ორივე ამატებს სურათიან უბანს — images.pack-ში ორივე სურათი რჩება
    const tOwner = await addTerritoryWithImage(owner, '81', 'წითელი სურათით', '#d00');
    const tViewer = await addTerritoryWithImage(viewer, '82', 'მწვანე სურათით', '#0a0');
    const packId = env.byName('images.pack')[0].id;
    let releaseViewerPack;
    const heldViewerPack = new Promise((r) => (releaseViewerPack = r));
    let viewerAtPack = false;
    // viewer-მა უკვე გაიარა peek(), ჩერდება images.pack-ის კითხვაზე, სანამ მფლობელი სრულად ატვირთავს თავის სურათს და db.json-ს
    env.hooks.gate = async (i) => {
      if (i.who === VIEWER && i.method === 'GET' && i.url.includes(`/drive/v3/files/${packId}`) && !viewerAtPack) {
        viewerAtPack = true;
        await heldViewerPack;
      }
    };
    const viewerPush = syncRun(viewer, 'push');
    for (let i = 0; i < 100 && !viewerAtPack; i++) await sleep(50);
    assert.ok(viewerAtPack);
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    releaseViewerPack();
    const vr = await viewerPush;
    env.hooks.gate = null;
    assert.equal(vr.status, 'pushed');
    const idx = await packIndex();
    assert.ok(idx[tOwner.image], 'მფლობელის ახალი სურათი images.pack-ში შენარჩუნდა');
    assert.ok(idx[tViewer.image], 'მეორე რედაქტორის ახალი სურათიც images.pack-შია');
  });

  it('UC31 როლის გარეშე რედაქტორი: გაფრთხილება წევრების სიაში და მკაცრი რეჟიმი', async (t) => {
    if (skip) return t.skip(skip);
    // Drive-ში ხელით დამატებული რედაქტორი (აპის მოწვევის გარეშე) — როლი არ აქვს
    const MANUAL = 'manual@e2e.test';
    // ახალ კრებაზე მკაცრი რეჟიმი თავიდანვე ჩართულია. ძველ კრებებზე გამორთულია — ჯერ ეს ქცევა მოწმდება, ამიტომ ირთვება
    assert.equal((await env.readJson(env.byName('db.json')[0])).settings.strictRoles, true, 'ახალი კრება მკაცრი რეჟიმით იქმნება');
    await openSettings(owner, 'roles');
    await owner.waitFor(`document.querySelector('#strictRoles') && document.querySelector('#strictRoles').checked`);
    await owner.eval(`(document.querySelector('#strictRoles').click(), true)`);
    await owner.waitFor(`state.settings.strictRoles === false && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'მკაცრი რეჟიმი გამოირთო' });
    env.folder().permissions.push({ id: 'p-manual', type: 'user', role: 'writer', emailAddress: MANUAL, displayName: 'manual' });
    await syncRun(owner, 'pull');
    await openSettings(owner);
    await owner.waitFor(`[...document.querySelectorAll('#drvMembers .acc-row')].some((r) => r.textContent.includes(${JSON.stringify(MANUAL)}) && r.querySelector('.role-warn'))`, { message: 'გაფრთხილება როლის გარეშე რედაქტორზე' });
    assert.match(await owner.eval(`[...document.querySelectorAll('#drvMembers .acc-row')].find((r) => r.textContent.includes(${JSON.stringify(MANUAL)})).textContent`), /სრული რედაქტორია/);

    // ჩვეულებრივ რეჟიმში ის სრული რედაქტორია
    const manual = await env.person(MANUAL);
    await join(manual);
    assert.deepEqual(await manual.eval(`LocalStore.capabilities()`), await manual.eval(`Ubnebi.domain.EDITOR_CAPS`));

    // მკაცრი რეჟიმის ჩართვა: ახლანდელ რედაქტორებს „რედაქტორი“ ეწერება, წვდომა არავის ეკარგება
    // გაფრთხილებიდან ბმული პირდაპირ მკაცრ რეჟიმზე გადადის
    await owner.clickEl('#drvMembers .role-warn [data-sub="roles"]');
    await owner.waitFor(`document.querySelector('#rolesPanel #strictRoles')`);
    await owner.eval(`(document.querySelector('#strictRoles').click(), true)`);
    await owner.waitFor(`document.querySelector('#cfYes')`);
    await owner.eval(`(document.querySelector('#cfYes').click(), true)`);
    await owner.waitFor(`state.settings.strictRoles === true && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'მკაცრი რეჟიმი ჩაირთო და გამოქვეყნდა' });
    let remote = await env.readJson(env.byName('db.json')[0]);
    assert.equal(remote.settings.strictRoles, true);
    assert.equal(remote.settings.roleOf[MANUAL], 'editor', 'ახლანდელ რედაქტორს ცალსახად მიენიჭა „რედაქტორი“');
    await syncRun(manual, 'pull');
    assert.deepEqual(await manual.eval(`LocalStore.capabilities()`), await manual.eval(`Ubnebi.domain.EDITOR_CAPS`), 'ჩართვამ წვდომა არ წაართვა');

    // ჩართვის შემდეგ Drive-ში დამატებული — ვერაფერს ცვლის და ხედავს, რატომ
    const LATE = 'late@e2e.test';
    env.folder().permissions.push({ id: 'p-late', type: 'user', role: 'writer', emailAddress: LATE, displayName: 'late' });
    const late = await env.person(LATE);
    await join(late);
    assert.deepEqual(await late.eval(`LocalStore.capabilities()`), []);
    await late.eval(`(switchView('dashboard'), true)`);
    await late.waitFor(`document.querySelector('#view-dashboard .notification--warning') && document.querySelector('#view-dashboard').textContent.includes(${JSON.stringify(LATE)})`, { message: 'შეტყობინება როლის გარეშე' });

    // მფლობელი სიაში როლს ანიჭებს → გაცემა შეუძლია
    await openSettings(owner);
    await owner.waitFor(`[...document.querySelectorAll('#drvMembers .acc-row')].some((s) => s.dataset.email === ${JSON.stringify(LATE)})`);
    assert.match(await owner.eval(`[...document.querySelectorAll('#drvMembers .acc-row')].find((r) => r.textContent.includes(${JSON.stringify(LATE)})).textContent`), /ვერაფერს შეცვლის/);
    await changeRole(owner, LATE, 'dispatcher');
    for (let i = 0; i < 60; i++) {
      remote = await env.readJson(env.byName('db.json')[0]);
      if (remote.settings.roleOf[LATE]) break;
      await sleep(100);
    }
    assert.equal(remote.settings.roleOf[LATE], 'dispatcher');
    await syncRun(late, 'pull');
    assert.deepEqual(await late.eval(`LocalStore.capabilities()`), ['assign']);

    // გამორთვა — ძველი ქცევა
    await openSettings(owner, 'roles');
    await owner.waitFor(`document.querySelector('#strictRoles') && !document.querySelector('#strictRoles').disabled`);
    await owner.eval(`(document.querySelector('#strictRoles').click(), true)`);
    await owner.waitFor(`state.settings.strictRoles === false && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'მკაცრი რეჟიმი გამოირთო' });
  });

  it('UC32 მოწვევა სხვა ანგარიშით: „ფაილი ვერ მოიძებნა“-ს ნაცვლად ახსნა და სხვა ანგარიშით შესვლა', async (t) => {
    if (skip) return t.skip(skip);
    const REAL = 'twogmail@e2e.test';
    const WRONG = 'twogmail.other@e2e.test';
    await openInvite(owner, 'editor');
    const msg = await owner.eval(`document.querySelector('#drvInvite textarea[name=message]').value`);
    const url = new URL(/(https?:\/\/\S+\?join=\S+)/.exec(msg)[1]);
    const before = env.folder().permissions.length;
    await owner.fill('#drvInvite input[name=name]', 'სტუმარი ტესტი');
    await owner.fill('#drvInvite input[name=email]', REAL);
    await owner.clickEl('#drvInvite button[type=submit]');
    await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: 'მოწვევა გაიგზავნა, ბმული ჩანს' });
    await owner.eval(`(closeModal(false), true)`);
    assert.equal(env.folder().permissions.length, before + 1);

    const g = await env.person(REAL);
    await g.goto(`${env.base}/${url.search}`);
    await g.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    // არასწორი Gmail: საქაღალდე ამ ანგარიშს არ უჩანს
    await g.eval(`(window.__loginAs = ${JSON.stringify(WRONG)}, window.__picks = ${JSON.stringify([[env.doc(env.folder()), ...filePicks()]])}, true)`);
    await g.clickEl('#wcLogin');
    await g.waitFor(`document.querySelector('#wcAccept')`);
    await g.clickEl('#wcAccept');
    await g.waitFor(`document.querySelector('#wcOtherAccount')`, { message: 'ახსნის ეკრანი' });
    const text = await g.eval(`document.querySelector('#welcome').textContent`);
    assert.match(text, /ამ ანგარიშით ვერ გაიხსნა/);
    assert.ok(text.includes(WRONG), 'ჩანს, რომელი ანგარიშით არის შესული');
    assert.ok(!(await g.eval(`!!Drive.state.folder`)), 'კრება არ დაუკავშირდა');

    // სწორი ანგარიშით შესვლა → მოწვევის მიღება → შეუერთდა
    await g.eval(`(window.__loginAs = null, window.__picks = ${JSON.stringify([[env.doc(env.folder()), ...filePicks()]])}, true)`);
    await g.clickEl('#wcOtherAccount');
    await g.waitFor(`Drive.signedIn() && Drive.state.email === ${JSON.stringify(REAL)} && document.querySelector('#wcAccept')`, { message: 'სწორი ანგარიში' });
    await g.clickEl('#wcAccept');
    await g.waitFor(joined, { message: 'სწორი ანგარიშით შეუერთდა' });
    assert.equal(await g.eval(`LocalStore.meta.user`), REAL);
  });

  it('UC33 ავტომატური გამოქვეყნება, ვადაგასული სესია და iPhone-ის მინიშნება', async (t) => {
    if (skip) return t.skip(skip);
    const remoteHas = async (name) => (await env.readJson(env.byName('db.json')[0])).members.some((m) => m.name === name);
    await syncRun(owner, 'pull');
    await owner.eval(`(window.__autoPushOff = false, window.__autoPushMs = 300, switchView('dashboard'), true)`);

    // 1. ცვლილება „გამოქვეყნების“ დაჭერის გარეშე თავისით ადის Drive-ზე
    await owner.eval(`api('POST', '/api/members', { name: 'ავტო ერთი' }).then(() => true)`);
    for (let i = 0; i < 60 && !(await remoteHas('ავტო ერთი')); i++) await sleep(100);
    assert.ok(await remoteHas('ავტო ერთი'), 'ავტომატურად გამოქვეყნდა');
    await owner.waitFor(`!LocalStore.meta.dirty && !Sync.state.busy`);

    // 2. სესიის ვადა გავიდა: ცვლილება ადგილზე რჩება, ბანერი შესვლას ითხოვს; შესვლის შემდეგ თავისით ქვეყნდება
    // შენახული ტოკენიც ვადაგასულია, როგორც სინამდვილეში: თორემ სხვა გვერდის ჩაწერაზე (Drive.adoptStored) ძველი ტოკენი
    // მეხსიერებაში ბრუნდება და ბანერი ქრება. ფონური სამუშაო (დღის ასლი, სტენდი, ანგარიშები) წინა გამოქვეყნებიდან
    // შეიძლება ჯერ მიდიოდეს: დაწკაპუნების გარეშე ტოკენს ვერ იღებს (__popupBlocked), თორემ სესიას ჩუმად აღადგენდა
    await owner.eval(`(() => {
      window.__popupBlocked = true;
      const t = JSON.parse(localStorage.getItem('ubnebi.gtoken') || 'null');
      if (t) localStorage.setItem('ubnebi.gtoken', JSON.stringify({ ...t, exp: Date.now() - 1000 }));
      Drive.state.tokenExp = Date.now() - 1000;
      Sync.configure(null);
      renderSync();
      return true;
    })()`);
    await owner.eval(`api('POST', '/api/members', { name: 'ავტო ორი' }).then(() => true)`);
    await sleep(800);
    assert.equal(await remoteHas('ავტო ორი'), false, 'სესიის გარეშე ვერ გამოქვეყნდებოდა');
    await owner.waitFor(`!!document.querySelector('#bannerLogin') && document.querySelector('#syncBanner').textContent.includes('ჯერ მხოლოდ ამ მოწყობილობაზეა')`, { message: 'ბანერი: შესვლა და გამოქვეყნება' });
    await owner.eval(`(window.__popupBlocked = false, true)`);
    await owner.clickEl('#bannerLogin');
    for (let i = 0; i < 80 && !(await remoteHas('ავტო ორი')); i++) await sleep(100);
    assert.ok(await remoteHas('ავტო ორი'), 'შესვლის შემდეგ თავისით გამოქვეყნდა');
    await owner.waitFor(`!LocalStore.meta.dirty && !Sync.state.busy`);

    // 3. iPhone-ის ბრაუზერი: ერთხელ ჩანს „მთავარ ეკრანზე დამატება“, „გასაგებია“-ს მერე — აღარ
    await owner.eval(`(() => {
      Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', configurable: true });
      localStorage.removeItem('ubnebi.a2hs');
      view = 'dashboard';
      render();
      return true;
    })()`);
    assert.equal(await owner.eval(`needsA2hs()`), true);
    await owner.waitFor(`!!document.querySelector('#view-dashboard .a2hs')`, { message: 'iPhone-ის მინიშნება' });
    await owner.clickEl('#view-dashboard .a2hs [data-action="a2hs-dismiss"]');
    await owner.waitFor(`!document.querySelector('#view-dashboard .a2hs') && localStorage.getItem('ubnebi.a2hs') === '1'`);
    await owner.eval(`(window.__autoPushOff = true, true)`);
  });

  it('UC34 დროებითი ბმული სანახავად: საიტი და Drive, ვადა, გაუქმება', async (t) => {
    if (skip) return t.skip(skip);
    await syncRun(owner, 'pull');
    await owner.eval(`api('POST', '/api/members', { name: 'ბმულის წევრი', phone: '599 77 66 55' }).then(() => true)`);
    const nTer = await owner.eval(`state.territories.length`);
    await openSettings(owner);
    await owner.waitFor(`!!document.querySelector('#shareForm')`, { message: 'ბმულის ფორმა' });

    const create = async (store, days) => {
      const before = await owner.eval(`document.querySelector('#shareCreated input') ? document.querySelector('#shareCreated input').value : ''`);
      await owner.eval(`(() => { const f = document.querySelector('#shareForm'); f.store.value = '${store}'; f.days.value = '${days}'; return true; })()`);
      await owner.clickEl('#shareCreate');
      await owner.waitFor(`!!document.querySelector('#shareCreated input') && document.querySelector('#shareCreated input').value !== ${JSON.stringify(before)}`, { message: `ბმული შეიქმნა (${store})` });
      return owner.eval(`document.querySelector('#shareCreated input').value`);
    };
    const anon = await env.browser.newPage({ isolated: true, route: env.driveRoute });
    const open = async (url) => {
      await anon.goto('about:blank');
      await anon.goto(url);
      await anon.waitFor(`!!document.querySelector('#viewRows') || !!document.querySelector('.view-msg h1')`, { message: 'სანახავი გვერდი' });
      return anon.eval(`document.querySelector('.view-msg h1') ? document.querySelector('.view-msg h1').textContent : 'OK'`);
    };

    // 1. საიტზე: შესვლის გარეშე ჩანს უბნები; ტელეფონი და ელფოსტა — არა
    const siteUrl = await create('w', 7);
    assert.match(siteUrl, /\/view\.html#s=w&i=[\w-]+&k=[\w-]+&e=\d+$/);
    assert.equal(await open(siteUrl), 'OK');
    assert.equal(await anon.eval(`document.querySelectorAll('#viewRows tr.t-row').length`), nTer);
    const text = await anon.eval(`document.body.innerText`);
    assert.ok(!text.includes('599 77 66 55') && !text.includes('@'), 'ტელეფონი/ელფოსტა არ ჩანს');

    // 2. Drive-ზე: ფაილი მფლობელის ფესვში, „ყველას“ წაკითხვით; ნახვა — შესვლის გარეშე
    const driveUrl = await create('d', 3);
    assert.match(driveUrl, /#s=d&/);
    const shareFiles = () => env.files().filter((f) => f.appProperties && f.appProperties.ubnebiShare === '1');
    assert.equal(shareFiles().length, 1);
    assert.ok(shareFiles()[0].permissions.some((p) => p.type === 'anyone' && p.role === 'reader'));
    assert.ok(!(shareFiles()[0].parents || []).includes(env.folder().id), 'კრების საქაღალდის გარეთ');
    assert.equal(await open(driveUrl), 'OK');
    assert.equal(await anon.eval(`document.querySelectorAll('#viewRows tr.t-row').length`), nTer);

    // 3. სიაში ორივე ჩანს
    assert.equal(await owner.eval(`document.querySelectorAll('[data-share-revoke]').length`), 2);

    // 4. საიტი: ვადის შემდეგ საცავიდან თავისით ქრება
    env.shareClock.offset = 8 * 86400000;
    assert.equal(await open(siteUrl), 'ბმული აღარ მოქმედებს');
    env.shareClock.offset = 0;

    // 5. Drive: ვადაგასულ ფაილს მფლობელის აპი შლის
    shareFiles()[0].appProperties.expiresAt = new Date(Date.now() - 1000).toISOString();
    assert.equal(await owner.eval(`Drive.shareCleanup()`), 1);
    assert.equal(shareFiles().length, 0);
    assert.equal(await open(driveUrl), 'ბმული აღარ მოქმედებს');

    // 6. გაუქმება ღილაკით
    const url3 = await create('w', 1);
    assert.equal(await open(url3), 'OK');
    await create('w', 1); // კიდევ ერთი გადახატვა იმავე გვერდზე — ძველი მსმენელი url3-ის ინდექსს „იცნობს“
    const n3 = await owner.eval(`[...document.querySelectorAll('tr [data-copy]')].findIndex((b) => b.dataset.copy === ${JSON.stringify(url3)})`);
    assert.ok(n3 >= 0);
    // რამდენიმე გადახატვის შემდეგაც ერთი დაწკაპუნება = ერთი გაუქმება (მსმენელები არ გროვდება)
    await owner.eval(`(() => { window.__del = 0; window.__cf = 0; const cd = confirmDialog; confirmDialog = (...x) => (window.__cf++, cd(...x)); const f = window.fetch; window.fetch = (u, o) => { if (o && o.method === 'DELETE') window.__del++; return f(u, o); }; return true; })()`);
    await owner.eval(`(document.querySelectorAll('tr [data-share-revoke]')[${n3}].click(), true)`);
    await owner.waitFor(`!!document.querySelector('#cfYes')`);
    await owner.clickEl('#cfYes');
    await owner.waitFor(`![...document.querySelectorAll('tr [data-copy]')].some((b) => b.dataset.copy === ${JSON.stringify(url3)})`, { message: 'სიიდან მოიხსნა' });
    assert.equal(await open(url3), 'ბმული აღარ მოქმედებს');
    assert.deepEqual(await owner.eval(`[window.__cf, window.__del]`), [1, 1], 'ერთი დადასტურება და ერთი DELETE');

    // 7. ბმული გასაღების გარეშე / სხვა გასაღებით
    assert.equal(await open(siteUrl.replace(/&k=[\w-]+/, '')), 'ბმული არასრულია');
    const url4 = await create('w', 1);
    assert.equal(await open(url4.replace(/&k=[\w-]+/, '&k=' + 'A'.repeat(43))), 'ბმული დაზიანებულია');
    // 8. ბმულს მხოლოდ მფლობელი ქმნის: კრებასთან დაკავშირებულ არამფლობელს (მნახველს) განყოფილება არ უჩანს, shareCreate უარს ამბობს
    // (Drive-თან კავშირის გარეშე მოწყობილობა თავის ლოკალურ ასლს ფლობს და შეუძლია — ისევე, როგორც JSON-ის ექსპორტი)
    assert.ok(await viewer.eval(`!!(LocalStore.meta.drive || LocalStore.meta.dataOf)`), 'მნახველი კრებასთანაა დაკავშირებული');
    await openSettings(viewer);
    await viewer.waitFor(`!!document.querySelector('#sharePanel')`);
    assert.equal(await viewer.eval(`document.querySelector('#sharePanel').hidden`), true);
    assert.match(await viewer.eval(`shareCreate(7, 'w').then(() => 'ok', (e) => e.message)`), /მფლობელი/);
    // მნახველს ბეჭდვის გვერდზე შესანახი ღილაკები არ უჩანს (ბეჭდვა — ჩანს)
    await viewer.goto(`${env.base}/print.html`);
    await viewer.waitFor(`!!document.querySelector('#terrList label')`, { message: 'print.html ჩაიტვირთა' });
    // (ამ „მნახველს“ წინა ტესტებში აპის როლი ენიჭება — ღილაკები მისი ახლანდელი უფლებების მიხედვით უნდა ჩანდეს)
    const caps = await viewer.eval(`[LocalStore.can('cards'), LocalStore.can('territories')]`);
    assert.deepEqual(await viewer.eval(`['#btnBatch', '#btnSaveAll', '#btnPrint'].map((s) => getComputedStyle(document.querySelector(s)).display !== 'none')`), [...caps, true]);
    // უფლების გარეშე — დამალულია
    await viewer.eval(`(() => { LocalStore.can = () => false; document.dispatchEvent(new Event('DOMContentLoaded')); return true; })()`);
    await viewer.waitFor(`getComputedStyle(document.querySelector('#btnBatch')).display === 'none' && getComputedStyle(document.querySelector('#btnSaveAll')).display === 'none'`, { message: 'შესანახი ღილაკები დამალულია' });
    await viewer.goto(`${env.base}/`);
    await viewer.waitFor(`window.LocalStore && window.Drive && !!document.querySelector('#syncBar')`);
    // 9. მკაცრი რეჟიმის გამორთვა მხოლოდ მფლობელს შეუძლია (პირდაპირი მოთხოვნითაც)
    assert.equal(await owner.eval(`LocalStore.capFor('PUT', '/api/settings', { strictRoles: false })`), 'owner');
    assert.equal(await owner.eval(`LocalStore.capFor('PUT', '/api/settings', { warnDays: 10 })`), 'settings');
    // 10. ხელით სინქრონიზაცია მიმდინარეს ელოდება და არ ვარდება
    assert.equal(await owner.eval(`(() => { Sync.state.busy = true; setTimeout(() => (Sync.state.busy = false), 700); return runSync('push').then((r) => !!r); })()`), true);
    // 11. „ამ მოწყობილობიდან წაშლისას“ ბმულები უქმდება და სია გასაღებებით იშლება
    const url5 = await create('w', 1);
    await owner.eval(`shareForgetAll().then(() => true)`);
    assert.equal(await owner.eval(`localStorage.getItem('ubnebi.shares')`), null);
    assert.equal(await open(url5), 'ბმული აღარ მოქმედებს');
    const errs = anon.consoleErrors.filter((e) => !/Failed to load resource|ERR_|net::|status of (4|5)\d\d/.test(e));
    assert.deepEqual(errs, []);
  });

  it('UC35 ფონური გამოქვეყნება ღია ფორმას არ შლის; რუკის რეჟიმი სხვა გვერდზე გადასვლისას უქმდება', async (t) => {
    if (skip) return t.skip(skip);
    await syncRun(owner, 'pull');
    const remoteHas = async (name) => (await env.readJson(env.byName('db.json')[0])).members.some((m) => m.name === name);
    // 1. პარამეტრებში აკრეფილი ტექსტი (ჯერ შეუნახავი) ავტომატური გამოქვეყნების შემდეგაც რჩება
    await openSettings(owner, 'cong');
    await owner.waitFor(`!!document.querySelector('#settingsForm')`);
    await owner.eval(`(() => { const i = document.querySelector('#settingsForm [name=congregationName]'); i.value = 'აკრეფილი, შეუნახავი'; i.__mark = 1; i.focus(); return true; })()`);
    await owner.eval(`(window.__autoPushOff = false, window.__autoPushMs = 300, true)`);
    await owner.eval(`api('POST', '/api/members', { name: 'ფორმის ტესტი' }).then(() => true)`);
    for (let i = 0; i < 60 && !(await remoteHas('ფორმის ტესტი')); i++) await sleep(100);
    assert.ok(await remoteHas('ფორმის ტესტი'), 'გამოქვეყნდა');
    await owner.waitFor(`!LocalStore.meta.dirty && !Sync.state.busy`);
    assert.deepEqual(
      await owner.eval(`(() => { const i = document.querySelector('#settingsForm [name=congregationName]'); return [i.value, i.__mark === 1, document.activeElement === i]; })()`),
      ['აკრეფილი, შეუნახავი', true, true]
    );
    await owner.eval(`(window.__autoPushOff = true, true)`);

    // 2. შენიშვნის დასმის რეჟიმი სხვა გვერდზე გადასვლისას უქმდება (goto-* ქმედებითაც)
    await owner.eval(`(switchView('map'), startPlaceNote('info'), true)`);
    assert.equal(await owner.eval(`!!noteMode`), true);
    await owner.eval(`(switchView('members'), true)`);
    assert.equal(await owner.eval(`noteMode === null && !document.querySelector('#map').classList.contains('picking')`), true);
    await owner.eval(`(switchView('map'), startPlaceNote('issue'), actions['goto-terr']('all'), true)`);
    assert.equal(await owner.eval(`noteMode === null && view === 'territories'`), true);
  });

  it('UC36 გამოქვეყნებისას სხვისი ცვლილება შემოერწყა — ეკრანი და ვერსიის ნომერი ახლდება', async (t) => {
    if (skip) return t.skip(skip);
    await syncRun(owner, 'pull');
    await syncRun(viewer, 'pull');
    await viewer.eval(`api('POST', '/api/members', { name: 'სხვისი წევრი' }).then(() => true)`);
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    // ამ მოწყობილობაზეც არის ცვლილება → push ჯერ ერწყმის, მერე აქვეყნებს
    await owner.eval(`(switchView('members'), true)`);
    await owner.eval(`api('POST', '/api/members', { name: 'ჩემი წევრი' }).then(() => true)`);
    const r = await syncRun(owner, 'push');
    assert.equal(r.status, 'pushed');
    assert.ok(r.report, 'შერწყმა მოხდა');
    assert.equal(await owner.eval(`document.querySelector('#view-members').textContent.includes('სხვისი წევრი')`), true);
    const rev = (await env.readJson(env.byName('db.json')[0])).rev;
    assert.equal(await owner.eval(`baseInfo && baseInfo.rev`), rev);
    assert.equal(await owner.eval(`pendingCount`), null);
  });

  it('UC37 ავტომატური განახლება; შევსებული ფორმა და დაუსრულებელი ხატვა ჩუმად არ იკარგება', async (t) => {
    if (skip) return t.skip(skip);
    // 1. სხვამ გამოაქვეყნა — ამ მოწყობილობაზე თავისით ჩამოდის (პროგრამაზე დაბრუნებისას / პერიოდულად)
    await syncRun(owner, 'pull');
    await syncRun(viewer, 'pull');
    await viewer.eval(`api('POST', '/api/members', { name: 'თავისით ჩამოსული' }).then(() => true)`);
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    await owner.eval(`(switchView('members'), true)`);
    await owner.eval(`(window.__autoPullOff = false, window.__autoPullGap = 0, window.__autoPullHidden = true, true)`);
    // ძებნის ველში კურსორია → არ ეშვება (გვერდის გადახატვა ხელს შეუშლიდა)
    await owner.eval(`(document.querySelector('#memberSearch').focus(), true)`);
    assert.equal(await owner.eval(`canAutoPull()`), false);
    await owner.eval(`(document.activeElement.blur(), autoPull(), true)`);
    await owner.waitFor(`state.members.some((m) => m.name === 'თავისით ჩამოსული')`);
    await owner.eval(`(window.__autoPullOff = true, true)`);

    // 2. შევსებული ფორმა: ფანჯრის გარეთ დაწკაპუნება / Esc პირველ ცდაზე არ ხურავს
    await owner.waitFor(`!Sync.state.busy`);
    await owner.eval(`(memberForm(null), true)`);
    await owner.eval(`(() => { const i = document.querySelector('#modal-root form input[name=name]'); i.value = 'აკრეფილი'; i.dispatchEvent(new Event('input', { bubbles: true })); softCloseModal(); return true; })()`);
    assert.equal(await owner.eval(`document.querySelector('#modal-root form input[name=name]').value`), 'აკრეფილი');
    await owner.eval(`(softCloseModal(), true)`);
    assert.equal(await owner.eval(`!document.querySelector('#modal-root').firstChild`), true);
    // ცარიელი ფორმა ერთ ცდაზე იხურება
    await owner.eval(`(memberForm(null), softCloseModal(), true)`);
    assert.equal(await owner.eval(`!document.querySelector('#modal-root').firstChild`), true);

    // 3. დაუსრულებელი საზღვრის ხატვა: სხვა გვერდზე გადასვლა ჯერ ეკითხება
    const tid = await owner.eval(`state.territories[0].id`);
    await owner.eval(`(editTerritoryGeometry(${JSON.stringify(tid)}), true)`);
    assert.equal(await owner.eval(`!!editing && view === 'map'`), true);
    await owner.eval(`(switchView('members'), true)`);
    await owner.waitFor(`!!document.querySelector('#cfNo')`);
    await owner.eval(`(document.querySelector('#cfNo').click(), true)`);
    assert.equal(await owner.eval(`!!editing && view === 'map'`), true, 'უარზე ხატვა გრძელდება');
    await owner.eval(`(actions['goto-members'](), true)`);
    await owner.waitFor(`!!document.querySelector('#cfYes')`);
    await owner.eval(`(document.querySelector('#cfYes').click(), true)`);
    await owner.waitFor(`view === 'members' && !editing`);
  });

  it('UC38 ყოველდღიური ასლი Drive-ზე (მხოლოდ მფლობელი) და საათის აცდენის გაფრთხილება', async (t) => {
    if (skip) return t.skip(skip);
    const day = await owner.eval(`Ubnebi.dates.localDate()`);
    const name = `backup-jw-db-${day}.json`;
    // წინა ტესტების სინქრონიზაციამ დღევანდელი ასლი უკვე შექმნა — ვშლით და თავიდან ვამოწმებთ
    // მფლობელის ჩანართი ფონში თვითონაც ინახავს ასლს: ჯერ მიმდინარე დასრულდეს, რედაქტორის შემოწმებამდე კი „დღეს უკვე შენახულია“ უწერია
    await owner.waitFor('!backupRunning', { message: 'მფლობელის ასლი დასრულდა' });
    await owner.eval(`(localStorage.setItem('ubnebi.backupDay', JSON.stringify({ [Drive.state.folder.id]: Ubnebi.dates.localDate() })), true)`);
    for (const f of env.byName(name)) env.FD.files.delete(f.id);
    await viewer.eval(`(localStorage.removeItem('ubnebi.backupDay'), true)`);
    await syncRun(viewer, 'pull');
    await sleep(300);
    assert.equal(env.byName(name).length, 0, 'რედაქტორი ასლს არ ქმნის');
    await owner.eval(`(localStorage.removeItem('ubnebi.backupDay'), true)`);
    await syncRun(owner, 'pull');
    for (let i = 0; i < 50 && !env.byName(name).length; i++) await sleep(100);
    const [copy] = env.byName(name);
    assert.ok(copy, 'მფლობელის სინქრონიზაციის შემდეგ ასლი არსებობს');
    const cong = await owner.eval(`({ id: Drive.state.folder.id, dbId: Drive.state.folder.dbId })`);
    const dir = env.files().find((f) => f.id === copy.parents[0]);
    assert.equal(dir.name, 'ასლები');
    assert.deepEqual([...dir.parents], [cong.id], 'ასლები კრების საქაღალდეშია');
    const saved = await env.readJson(copy);
    assert.equal(saved.rev, (await env.readJson(env.files().find((f) => f.id === cong.dbId))).rev, 'ასლი საერთო ასლს ემთხვევა');
    // დღეში ერთხელ: მეორე სინქრონიზაცია ახალს არ ქმნის
    await owner.eval(`(localStorage.removeItem('ubnebi.backupDay'), true)`);
    await syncRun(owner, 'pull');
    await sleep(500);
    assert.equal(env.byName(name).length, 1);
    assert.equal(env.files().filter((f) => isBackupDir(f) && !f.trashed && f.parents.includes(cong.id)).length, 1);
    // რა რჩება: ბოლო 14 დღე + თითო თვეზე პირველი, 12 თვე
    const names = [];
    for (let d = new Date('2025-06-01T12:00:00Z'); d <= new Date('2026-12-16T12:00:00Z'); d = new Date(d.getTime() + 86400000)) names.push(`db-${d.toISOString().slice(0, 10)}.json`);
    const drop = new Set(await owner.eval(`Drive.backupsToDrop(${JSON.stringify(names)})`));
    const kept = names.filter((n) => !drop.has(n));
    assert.equal(kept.length, 14 + 12, 'ბოლო 14 დღე (03–16.12) და 2026 წლის 12 თვის პირველი ასლი');
    assert.ok(kept.includes('db-2026-12-16.json') && kept.includes('db-2026-12-01.json') && kept.includes('db-2026-01-01.json'));
    assert.ok(!kept.includes('db-2025-12-01.json') && !kept.includes('db-2026-12-02.json'));

    // საათი 10 წუთით წინაა → გამოქვეყნების შემდეგ ერთხელ გაფრთხილება
    await owner.eval(`(() => { window.__realNow = Date.now; const skew = 10 * 60000; Date.now = () => window.__realNow() + skew; return true; })()`);
    await owner.eval(`api('POST', '/api/members', { name: 'საათის ტესტი' }).then(() => true)`);
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    await owner.eval(`(Date.now = window.__realNow, true)`);
    assert.ok((await owner.eval(`Drive.state.clockSkewMs`)) > 9 * 60000);
    assert.match(await owner.eval(`document.querySelector('#toast').textContent`), /10 წუთით წინ/);
  });

  it('UC39 რედაქტორის ჩაწერილი HTML მფლობელთან არ ეშვება; 100 გამოქვეყნების შემდეგ წაშლილი არ ცოცხლდება', async (t) => {
    if (skip) return t.skip(skip);
    // 1. უბნის ნომერი ჩვეულებრივი ფორმით — რუკის წარწერაში ტექსტად
    await syncRun(viewer, 'pull');
    const evil = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
    await apiCall(viewer, 'POST', '/api/territories', { number: evil, geometry: JSON.stringify({ type: 'Polygon', coordinates: [[[41.86, 42.5], [41.87, 42.5], [41.87, 42.51], [41.86, 42.5]]] }) });
    // 2. თარიღი და id პირდაპირ db.json-ში (ინტერფეისის გვერდის ავლით)
    await viewer.eval(`LocalStore.sync.atomic(async () => {
      const d = LocalStore.data;
      const t = d.territories.find((x) => x.number.startsWith('<img'));
      const now = new Date().toISOString();
      d.assignments.push({ id: 'xss-a', territoryId: t.id, memberId: d.members[0].id, memberName: 'x', territoryNumber: '1', assignedAt: '2026-01-01', dueAt: ${JSON.stringify(evil)}, returnedAt: null, notes: '', createdAt: now, updatedAt: now });
      d.assignments.push({ id: 'xss-b', territoryId: t.id, memberId: d.members[0].id, memberName: 'x', territoryNumber: '1', assignedAt: '2026-01-01', dueAt: '2026-02-01', returnedAt: ${JSON.stringify('1-1-' + 'X')}.replace('X', ${JSON.stringify(evil)}), notes: '', createdAt: now, updatedAt: now });
      d.notes.push({ id: '"><img src=x onerror="window.__xss=(window.__xss||0)+1">', type: 'info', text: 'x', lat: 42.5, lng: 41.86 });
      await LocalStore.sync.save();
    }).then(() => LocalStore.sync.setDirty(true)).then(() => true)`);
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    await owner.eval(`(window.__xss = 0, true)`);
    await syncRun(owner, 'pull');
    for (const v of ['dashboard', 'territories', 'members', 'journal', 'map']) {
      await owner.eval(`(terrTab = 'all', switchView(${JSON.stringify(v)}), true)`);
      await sleep(400);
    }
    await owner.eval(`(showTerritory(state.territories.find((x) => x.number.startsWith('<img')).id), true)`);
    await sleep(400);
    assert.equal(await owner.eval(`window.__xss || 0`), 0, 'ჩაწერილი HTML არ გაეშვა');
    assert.ok(await owner.eval(`[...document.querySelectorAll('.terr-label')].some((x) => x.textContent.includes('<img'))`), 'ნომერი რუკაზე ტექსტად ჩანს');
    await owner.eval(`(closeModal(false), switchView('dashboard'), true)`);

    // 3. რედაქტორი ქმნის და აქვეყნებს, მფლობელი შლის, მერე 100-ზე მეტი გამოქვეყნება — რედაქტორი ჩანაწერს არ აცოცხლებს
    await syncRun(owner, 'push');
    await syncRun(viewer, 'pull');
    const ghost = await viewer.eval(`api('POST', '/api/members', { name: 'მოჩვენება' })`);
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    await syncRun(owner, 'pull');
    await owner.eval(`api('DELETE', '/api/members/${ghost.id}').then(() => true)`);
    const mid = await owner.eval(`state.members[0].id`);
    for (let i = 0; i < 101; i++) {
      await owner.eval(`api('PUT', '/api/members/${mid}', { notes: 'n${i}' }).then(() => true)`);
      assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    }
    const r = await syncRun(viewer, 'pull');
    assert.ok(!(r.report && r.report.recovered), 'გადაფარვად არ ითვლება');
    assert.equal(await viewer.eval(`LocalStore.data.members.some((m) => m.id === ${JSON.stringify(ghost.id)})`), false);
    const dbId = await owner.eval(`Drive.state.folder.dbId`);
    assert.equal((await env.readJson(env.files().find((f) => f.id === dbId))).members.some((m) => m.id === ghost.id), false);
  });

  it('UC40 როლს Drive-ის ისტორია იცავს: გამცემის პირდაპირ ჩაწერილი უბანი და როლი უკუიგდება, გაცემა რჩება', async (t) => {
    if (skip) return t.skip(skip);
    const dbIdOwner = await owner.eval(`Drive.state.folder.dbId`);
    const remote = async () => env.readJson(env.files().find((f) => f.id === dbIdOwner));
    const closeReport = (p) => p.eval(`(document.querySelector('#modal-root .overlay') && closeModal(false), true)`);
    // მფლობელი viewer@-ს „გამცემად“ ნიშნავს
    await syncRun(owner, 'pull');
    await apiCall(owner, 'PUT', '/api/settings', { roleOf: { ...(await owner.eval(`LocalStore.data.settings.roleOf`)), [VIEWER]: 'dispatcher' } });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    await syncRun(viewer, 'pull');
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['assign']);

    // გამცემი აპის გვერდის ავლით ფაილში წერს: უბნის სახელი, თავისი როლი; და ერთი ნამდვილი დაბრუნება
    const open = await viewer.eval(`LocalStore.data.assignments.find((a) => !a.returnedAt && /^\\d{4}-\\d{2}-\\d{2}$/.test(a.dueAt))`);
    assert.ok(open, 'ტესტის პირობა: ღია გაცემა არსებობს');
    const terr = await owner.eval(`LocalStore.data.territories.find((x) => x.id === ${JSON.stringify(open.territoryId)})`);
    await apiCall(viewer, 'POST', `/api/assignments/${open.id}/return`, { returnedAt: open.assignedAt });
    await viewer.eval(`LocalStore.sync.atomic(async () => {
      const d = LocalStore.data;
      d.territories.find((x) => x.id === ${JSON.stringify(terr.id)}).name = 'გამცემმა გადაარქვა';
      d.settings.roleOf[${JSON.stringify(VIEWER)}] = 'editor';
      await LocalStore.sync.save();
    }).then(() => LocalStore.sync.setDirty(true)).then(() => true)`);
    await forgedPush(viewer);
    assert.equal((await remote()).settings.roleOf[VIEWER], 'editor', 'ტესტის პირობა: ყალბი ვერსია Drive-ზეა');

    // მფლობელი ჩამოტვირთავს: ყალბი ნაწილი უკუიგდება, დაბრუნება რჩება, ანგარიშში ჩანს ვინ და რა
    const pulled = await syncRun(owner, 'pull');
    await closeReport(owner);
    const rej = (pulled.report && pulled.report.rejected) || [];
    assert.deepEqual(rej.map((x) => [x.collection, x.by]).sort(), [['settings', VIEWER], ['territories', VIEWER]]);
    const od = await dataOf(owner);
    assert.equal(od.settings.roleOf[VIEWER], 'dispatcher');
    assert.equal(od.territories.find((x) => x.id === terr.id).name, terr.name);
    assert.equal(od.assignments.find((a) => a.id === open.id).returnedAt, open.assignedAt, 'დაბრუნება მიღებულია');
    // გასწორება ქვეყნდება — Drive-ზეც წინა მდგომარეობაა
    if ((await metaOf(owner)).dirty) assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const fixed = await remote();
    assert.equal(fixed.settings.roleOf[VIEWER], 'dispatcher');
    assert.equal(fixed.territories.find((x) => x.id === terr.id).name, terr.name);

    // გამცემის მოწყობილობაც ბრუნდება: უფლებები ისევ მხოლოდ გაცემა
    await syncRun(viewer, 'pull');
    await closeReport(viewer);
    assert.deepEqual(await viewer.eval(`LocalStore.capabilities()`), ['assign']);
    assert.equal((await dataOf(viewer)).territories.find((x) => x.id === terr.id).name, terr.name);

    // ჩვეულებრივი გაცემა აპიდან — შემოწმებას გადის უარყოფის გარეშე
    const member = (await dataOf(viewer)).members.find((m) => m.active !== false);
    await apiCall(viewer, 'POST', '/api/assignments', { territoryId: terr.id, memberId: member.id });
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    const ok = await syncRun(owner, 'pull');
    assert.ok(!(ok.report && ok.report.rejected), 'ნამდვილი გაცემა უარყოფილი არ არის');
    assert.ok((await dataOf(owner)).assignments.some((a) => a.territoryId === terr.id && !a.returnedAt));

    // მფლობელის მიერ როლის შეცვლა კი მიიღება ყველასთან
    await apiCall(owner, 'PUT', '/api/settings', { roleOf: { ...(await owner.eval(`LocalStore.data.settings.roleOf`)), [VIEWER]: 'editor' } });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const got = await syncRun(viewer, 'pull');
    assert.ok(!(got.report && got.report.rejected));
    assert.equal((await viewer.eval(`LocalStore.capabilities()`)).length, await viewer.eval(`Ubnebi.domain.EDITOR_CAPS.length`), 'მფლობელის ვერსია — როლი შეიცვალა');
  });

  it('UC41 გრძელი ისტორია: ერთი ავტორის ზედიზედ ვერსიები ერთად მოწმდება, სხვისი შუაში — ცალკე', async (t) => {
    if (skip) return t.skip(skip);
    const closeReport = (p) => p.eval(`(document.querySelector('#modal-root .overlay') && closeModal(false), true)`);
    const setRole = async (role) => {
      await syncRun(owner, 'pull');
      await apiCall(owner, 'PUT', '/api/settings', { roleOf: { ...(await owner.eval(`LocalStore.data.settings.roleOf`)), [VIEWER]: role } });
      assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    };
    await setRole('dispatcher');
    await syncRun(viewer, 'pull');
    const vd = await dataOf(viewer);
    const terr = vd.territories.find((x) => !vd.assignments.some((a) => a.territoryId === x.id && !a.returnedAt));
    assert.ok(terr, 'ტესტის პირობა: თავისუფალი უბანი');
    const member = vd.members.find((m) => m.active !== false);
    const cycle = async () => {
      await apiCall(viewer, 'POST', '/api/assignments', { territoryId: terr.id, memberId: member.id });
      assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
      const a = (await dataOf(viewer)).assignments.find((x) => x.territoryId === terr.id && !x.returnedAt);
      await apiCall(viewer, 'POST', `/api/assignments/${a.id}/return`, {});
      assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
    };

    // გამცემი: ორი ციკლი და შუაში ყალბი სახელი; შემდეგ რედაქტორის ვერსია; შემდეგ გამცემის კიდევ ორი ციკლი
    await cycle();
    await viewer.eval(`LocalStore.sync.atomic(async () => {
      LocalStore.data.territories.find((x) => x.id === ${JSON.stringify(terr.id)}).name = 'გრძელ ისტორიაში გადარქმეული';
      await LocalStore.sync.save();
    }).then(() => LocalStore.sync.setDirty(true)).then(() => true)`);
    await forgedPush(viewer);
    await cycle();
    // შუაში სხვა ავტორის (რედაქტორის) ჩვეულებრივი გამოქვეყნება — პირდაპირ Drive-ზე, მისი სახელით
    const [db] = env.byName('db.json');
    const cur = JSON.parse(await db.content.text());
    const em = cur.members.find((m) => m.active !== false);
    em.phone = '555 41 41 41';
    em.updatedAt = new Date().toISOString();
    cur.rev += 1;
    cur.wid = 'e2e-uc41-editor';
    cur.wids = [...(cur.wids || []), cur.wid];
    db.content = new Blob([JSON.stringify(cur)], { type: 'application/json' });
    db.appProperties = { ...(db.appProperties || {}), rev: String(cur.rev) };
    db.revisions.push({ blob: db.content, by: EDITOR, at: new Date().toISOString() });
    await syncRun(viewer, 'pull');
    await cycle();
    await cycle();

    // მფლობელი: 12 ვერსია, სამი ავტორის რიგი → ჩამოიტვირთება მხოლოდ ორი (გამცემის და რედაქტორის რიგის ბოლო)
    const pulled = await owner.eval(`(async () => {
      const R = Drive.remote, orig = R.revisionData; let n = 0;
      R.revisionData = (id) => (n++, orig(id));
      try { const r = await runSync('pull'); return { r, n }; } finally { R.revisionData = orig; }
    })()`);
    await closeReport(owner);
    assert.equal(pulled.n, 2, 'ჩამოტვირთული ძველი ვერსიები');
    const rej = (pulled.r.report && pulled.r.report.rejected) || [];
    assert.deepEqual(rej.map((x) => [x.collection, x.id, x.by]), [['territories', terr.id, VIEWER]], 'ყალბი სახელი — ერთხელ');
    const od = await dataOf(owner);
    assert.equal(od.territories.find((x) => x.id === terr.id).name, terr.name);
    assert.equal(od.assignments.filter((a) => a.territoryId === terr.id).length - vd.assignments.filter((a) => a.territoryId === terr.id).length, 4, 'ოთხივე გაცემა მიღებულია');
    assert.equal(od.members.find((m) => m.id === em.id).phone, '555 41 41 41', 'რედაქტორის ცვლილება მიღებულია');
    if ((await metaOf(owner)).dirty) assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    await syncRun(viewer, 'pull');
    await closeReport(viewer);
    await setRole('editor');
    await syncRun(viewer, 'pull');
  });

  it('UC42 ორი ჩანართი: ერთში კრების მოხსნა და ხელახლა არჩევა მეორესაც გადაჰყვება — ძველზე არ რჩება', async (t) => {
    if (skip) return t.skip(skip);
    const folderId = await owner.eval(`Drive.state.folder.id`);
    const tab2 = await env.tab(owner);
    await tab2.waitFor(`window.Drive && Drive.state.folder && Drive.state.folder.id === ${JSON.stringify(folderId)}`, { message: 'მეორე ჩანართი კრებაზეა' });
    // პირველ ჩანართში კრება მოიხსნა — მეორე ჩანართიც კრების გარეშეა და ძველს აღარ მიმართავს
    await owner.eval(`Drive.disconnect().then(() => (Sync.configure(null), true))`);
    await tab2.waitFor(`!Drive.state.folder && !Sync.state.remote`, { message: 'მეორე ჩანართმა მოხსნა დაინახა' });
    // ისევ იგივე კრება — მეორე ჩანართი ხელახლა უერთდება და მისი ჩამოტვირთვა „სხვა კრებას“ არ ხედავს
    await owner.eval(`Drive.connect(${JSON.stringify(folderId)}).then(() => (Sync.configure(Drive.remote), true))`);
    await tab2.waitFor(`Drive.state.folder && Drive.state.folder.id === ${JSON.stringify(folderId)} && !!Sync.state.remote`, { message: 'მეორე ჩანართი ისევ კრებაზეა' });
    const r = await syncRun(tab2, 'pull');
    assert.notEqual(r.status, 'foreign');
    assert.equal((await metaOf(owner)).drive.id, folderId, 'საერთო კავშირი ადგილზეა');
    assert.equal((await syncRun(owner, 'pull')).status === 'foreign', false);
  });

  it('UC43 ტექნიკური ინფორმაცია: მდგომარეობა და ბოლო შეცდომები ერთ ტექსტში, ტოკენის გარეშე', async (t) => {
    if (skip) return t.skip(skip);
    // შეცდომები: დაუჭერელი promise, Drive-ის 404 და შეცდომის შეტყობინება ეკრანზე
    await owner.eval(`(Diag.clear(), setTimeout(() => Promise.reject(new Error('UC43 promise')), 0), true)`);
    await owner.eval(`Drive.connect('no-such-folder-uc43').then(() => 'ok', (e) => e.message)`);
    await owner.eval(`(toast('UC43 ეკრანზე ნაჩვენები', 'error'), true)`);
    await owner.waitFor(`Diag.list().some((e) => e.kind === 'promise')`, { message: 'promise ჩაიწერა' });
    await openSettings(owner, 'help');
    await owner.waitFor(`(document.querySelector('#diagText') || {}).textContent && document.querySelector('#diagText').textContent.includes('errors (')`, { message: 'ტექსტი შეივსო' });
    const text = await owner.eval(`document.querySelector('#diagText').textContent`);
    const version = await owner.eval(`UBNEBI_APP.version`);
    for (const s of [`version: ${version}`, `account: ${OWNER}`, 'google session: valid', 'congregation: ', 'role: owner', 'unpublished changes: ', 'storage: ', '[promise]', 'UC43 promise', '[drive]', '→ 404', '[shown]', 'UC43 ეკრანზე ნაჩვენები'])
      assert.ok(text.includes(s), `ტექსტში არ არის „${s}“:\n${text}`);
    const token = await owner.eval(`Drive.state.token`);
    assert.ok(token && !text.includes(token), 'ტოკენი ტექსტში არ ხვდება');
    // ახალი შეცდომა პირველია; გასუფთავების შემდეგ — „none“
    const errs = text.slice(text.indexOf('errors ('));
    assert.ok(errs.indexOf('UC43 ეკრანზე ნაჩვენები') < errs.indexOf('UC43 promise'), 'ბოლო შეცდომა ზემოთაა');
    await owner.eval(`(document.querySelector('#diagClear').click(), true)`);
    await owner.waitFor(`document.querySelector('#diagText').textContent.includes('errors (0)')`, { message: 'გასუფთავდა' });
    await owner.eval(`(switchView('dashboard'), true)`);
    // განზრახ გამოწვეული შეცდომა UC14-ს არ ეხება
    for (let i = owner.consoleErrors.length - 1; i >= 0; i--) if (/UC43/.test(owner.consoleErrors[i])) owner.consoleErrors.splice(i, 1);
    // საწყის ეკრანზეც ხელმისაწვდომია (შესვლამდე)
    const fresh = await env.person('diag-uc43@e2e.test');
    await fresh.waitFor(`document.querySelector('#wcDiag')`, { message: 'ბმული საწყის ეკრანზე' });
    await fresh.eval(`(document.querySelector('#wcDiag').click(), true)`);
    await fresh.waitFor(`(document.querySelector('#modal-root #diagText') || {}).textContent && document.querySelector('#modal-root #diagText').textContent.includes('google session')`, { message: 'ფანჯარაში ტექსტი' });
  });

  it('UC44 მფლობელობის გადაცემა: შეთავაზება, გაუქმება, მიღება; ძველი მფლობელი რედაქტორია, მისი ადრინდელი ცვლილებები მიიღება', async (t) => {
    if (skip) return t.skip(skip);
    const kit = () => [env.folder(), env.byName('db.json')[0], env.byName('images.pack')[0]];
    const pendingFor = (f, email) => [...f.permissions].some((p) => p.emailAddress === email && p.pendingOwner);
    // ყოველდღიური ასლების საქაღალდე (UC38-ში შეიქმნა) — ახალი მფლობელის აპს არ უჩანს, გადაცემას ხელს უშლის
    const ourBackups = new Set(env.files().filter((f) => f.appProperties && f.appProperties.ubnebi === 'backups' && f.parents.includes(env.folder().id)).map((f) => f.id));
    const backupDirs = () => env.files().filter((f) => ourBackups.has(f.id));
    assert.ok(backupDirs().some((d) => d.parents.includes(env.folder().id)), 'ტესტის პირობა: ასლების საქაღალდე კრების საქაღალდეშია');
    const NEW = VIEWER; // ამ ეტაპზე viewer@ სრული რედაქტორია (editor@-ს წვდომა წინა ტესტებში მოეხსნა)
    const fresh = viewer;
    const observer = await env.person('guest@e2e.test');
    await join(observer);
    await syncRun(owner, 'pull');
    await syncRun(fresh, 'pull');

    // მფლობელი სთავაზობს რედაქტორს (ნაგულისხმევად თვითონ რედაქტორად რჩება)
    const offer = async () => {
      // მიმოხილვაში მფლობელს „მფლობელობის გადაცემა“ ჩანს და წევრების სიაში მიჰყავს
      await owner.eval(`(openSettingsAt(''), true)`);
      await owner.waitFor(`[...document.querySelectorAll('.set-row')].some((r) => /მფლობელობის გადაცემა/.test(r.textContent))`, { message: 'გადაცემის სტრიქონი მიმოხილვაში' });
      await owner.eval(`([...document.querySelectorAll('.set-row')].find((r) => /მფლობელობის გადაცემა/.test(r.textContent)).click(), true)`);
      await owner.waitFor(`document.querySelector('#drvMembers .acc-boxes')`, { message: 'წევრების გვერდი' });
      await openPerson(owner, OWNER);
      assert.equal(await owner.eval(`!!document.querySelector('button[data-handover]')`), false, 'საკუთარ თავს — არა');
      await openPerson(owner, NEW);
      await owner.clickEl(`button[data-handover="${NEW}"]`);
      await owner.waitFor(`document.querySelector('#handoverForm')`, { message: 'გადაცემის ფანჯარა' });
      await owner.clickEl('#handoverForm button[type=submit]');
      await owner.waitFor(`LocalStore.data.settings.handover && !LocalStore.meta.dirty && !Sync.state.busy && document.querySelector('#handoverNotice')`, { message: 'შეთავაზება გამოქვეყნდა' });
    };
    await offer();
    assert.ok(kit().every((f) => pendingFor(f, NEW)), 'pendingOwner სამივე ფაილზე');
    assert.ok(backupDirs().every((d) => !d.parents.includes(env.folder().id) && d.parents.includes('root')), 'ასლები ძველი მფლობელის Drive-ის ფესვშია');
    assert.equal(await owner.eval(`document.querySelectorAll('button[data-handover]').length`), 0, 'ერთდროულად ერთი შეთავაზება');

    // გაუქმება — Drive-ზეც და მონაცემებშიც
    await owner.clickEl('#handoverCancel');
    await owner.waitFor(`!LocalStore.data.settings.handover && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'შეთავაზება გაუქმდა' });
    assert.ok(kit().every((f) => !pendingFor(f, NEW)), 'pendingOwner მოიხსნა');
    assert.ok(backupDirs().every((d) => d.parents.includes(env.folder().id) && d.appProperties.ubnebi === 'backups'), 'გაუქმებისას ასლები უკან დაბრუნდა');
    await syncRun(fresh, 'pull');
    await fresh.waitFor(`!document.querySelector('#handoverBar') || document.querySelector('#handoverBar').hidden`, { message: 'გაუქმებულ შეთავაზებას რედაქტორი აღარ ხედავს' });

    // ხელახლა; შემდეგ მფლობელი როლს ცვლის — ამ ცვლილებას guest@ მხოლოდ გადაცემის შემდეგ ჩამოტვირთავს
    await offer();
    const roles = await owner.eval(`LocalStore.data.settings.roles`);
    await apiCall(owner, 'PUT', '/api/settings', { roles: [...roles, { id: 'uc44', name: 'UC44 როლი', caps: ['assign', 'members'] }] });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    assert.equal(await observer.eval(`LocalStore.data.settings.roles.some((r) => r.id === 'uc44')`), false);

    // რედაქტორი ზოლში ხედავს შეთავაზებას და იღებს
    await syncRun(fresh, 'pull');
    await fresh.waitFor(`document.querySelector('#handoverBar:not([hidden]) #handoverAccept')`, { message: 'შეთავაზების ზოლი ახალ მფლობელთან' });
    assert.equal(await observer.eval(`!!document.querySelector('#handoverBar:not([hidden])')`), false, 'სხვა წევრი ზოლს ვერ ხედავს');
    await fresh.clickEl('#handoverAccept');
    await fresh.waitFor(`document.querySelector('#cfYes')`, { message: 'დადასტურება' });
    await fresh.clickEl('#cfYes');
    await fresh.waitFor(`Drive.state.folder.role === 'owner' && !LocalStore.data.settings.handover && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'მფლობელობა მიღებულია და გამოქვეყნდა', timeout: 20000 });
    assert.ok(kit().every((f) => f.ownerEmail === NEW), 'სამივე ფაილის მფლობელი ახალია');
    assert.ok(backupDirs().every((d) => d.ownerEmail === OWNER && !d.parents.includes(env.folder().id)), 'ძველი ასლები ძველ მფლობელთან დარჩა');
    assert.ok(kit().every((f) => f.permissions.some((p) => p.emailAddress === OWNER && p.role === 'writer')), 'ძველი მფლობელი რედაქტორია');
    const former = await fresh.eval(`LocalStore.data.settings.formerOwners`);
    assert.deepEqual(former.map((o) => o.email), [OWNER]);

    // guest@ ძველი მფლობელის ცვლილებას (როლი) ახლა იღებს: ის მაშინ მფლობელი იყო, უარყოფა არ უნდა მოხდეს
    const r = await syncRun(observer, 'pull');
    assert.ok(!(r.report && r.report.rejected), JSON.stringify(r.report && r.report.rejected));
    assert.equal(await observer.eval(`LocalStore.data.settings.roles.some((r) => r.id === 'uc44')`), true);

    // ძველი მფლობელი: ახლა რედაქტორია, მფლობელის ღილაკები აღარ აქვს, რედაქტირება კი შეუძლია
    await syncRun(owner, 'pull');
    assert.equal((await metaOf(owner)).role, 'editor');
    await apiCall(owner, 'POST', '/api/members', { name: 'UC44 წევრი' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const r2 = await syncRun(fresh, 'pull');
    assert.ok(!(r2.report && r2.report.rejected), JSON.stringify(r2.report && r2.report.rejected));
    assert.ok((await dataOf(fresh)).members.some((m) => m.name === 'UC44 წევრი'));
    // ყოფილი მფლობელის ახალი ვერსიები უკვე რედაქტორისაა: ფაილში პირდაპირ ჩაწერილი როლი უკუიგდება
    await owner.eval(`LocalStore.sync.atomic(async () => {
      LocalStore.data.settings.roleOf['forged-uc44@e2e.test'] = 'editor';
      await LocalStore.sync.save();
    }).then(() => LocalStore.sync.setDirty(true)).then(() => true)`);
    await forgedPush(owner);
    const r3 = await syncRun(fresh, 'pull');
    await fresh.eval(`(document.querySelector('#modal-root .overlay') && closeModal(false), true)`);
    assert.deepEqual(((r3.report && r3.report.rejected) || []).map((x) => [x.collection, x.by]), [['settings', OWNER]]);
    assert.equal((await dataOf(fresh)).settings.roleOf['forged-uc44@e2e.test'], undefined);
    if ((await metaOf(fresh)).dirty) assert.equal((await syncRun(fresh, 'push')).status, 'pushed');
    await syncRun(owner, 'pull');
    await owner.eval(`(document.querySelector('#modal-root .overlay') && closeModal(false), true)`);

    // მფლობელი ყოფილ მფლობელს მნახველად აქცევს: db.json-სა და images.pack-ზე დარჩენილი პირდაპირი უფლებაც იცვლება
    const pidOld = 'u-' + OWNER;
    await fresh.eval(`Drive.changeRole(${JSON.stringify(pidOld)}, 'reader').then(() => true)`);
    assert.ok(kit().every((f) => !f.permissions.some((p) => p.emailAddress === OWNER && p.role === 'writer')), 'არცერთ ფაილზე რედაქტორი აღარ არის');
    await fresh.eval(`Drive.changeRole(${JSON.stringify(pidOld)}, 'writer').then(() => true)`);
    assert.ok(kit().every((f) => f.permissions.filter((p) => p.emailAddress === OWNER).every((p) => p.role === 'writer')));
    await syncRun(owner, 'pull');

    // როლებს კი ვეღარ ცვლის — ახლა რედაქტორია
    const caught = await owner.eval(`api('PUT', '/api/settings', { roles: [] }).then(() => 'ok', (e) => e.message)`);
    assert.notEqual(caught, 'ok', 'აპი რედაქტორს როლების შეცვლას არ აძლევს');
    await shot(fresh, 'uc44-new-owner');

    // უკან გადაცემა, ამჯერად „წვდომას დავკარგავ“: მიღების შემდეგ გადამცემს სამივე ფაილზე წვდომა ეხსნება
    await syncRun(fresh, 'pull');
    await openPerson(fresh, OWNER);
    await fresh.clickEl(`button[data-handover="${OWNER}"]`);
    await fresh.waitFor(`document.querySelector('#handoverForm')`, { message: 'გადაცემის ფანჯარა (უკან)' });
    await fresh.eval(`(document.querySelector('#handoverForm input[name=keep][value="0"]').checked = true, true)`);
    await fresh.clickEl('#handoverForm button[type=submit]');
    await fresh.waitFor(`LocalStore.data.settings.handover && LocalStore.data.settings.handover.keep === false && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'შეთავაზება (წვდომის დაკარგვით)' });
    await syncRun(owner, 'pull');
    await owner.waitFor(`document.querySelector('#handoverBar:not([hidden]) #handoverAccept')`, { message: 'ზოლი ძველ მფლობელთან' });
    await owner.clickEl('#handoverAccept');
    await owner.waitFor(`document.querySelector('#cfYes')`, { message: 'დადასტურება (უკან)' });
    await owner.clickEl('#cfYes');
    await owner.waitFor(`Drive.state.folder.role === 'owner' && !LocalStore.data.settings.handover && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'უკან მიღებულია', timeout: 20000 });
    assert.ok(kit().every((f) => f.ownerEmail === OWNER), 'მფლობელი ისევ owner@');
    assert.ok(kit().every((f) => !f.permissions.some((p) => p.emailAddress === NEW)), 'გადამცემს წვდომა მოეხსნა სამივე ფაილზე');
    // დაბრუნებულ მფლობელს პირველი გადაცემისას გატანილი ასლები საქაღალდეში უბრუნდება
    if (backupDirs().length) {
      assert.ok(backupDirs().every((f) => f.parents.includes(env.folder().id) && f.appProperties.ubnebi === 'backups' && f.ownerEmail === OWNER), 'ძველი ასლები საქაღალდეში დაბრუნდა');
    }
    assert.deepEqual((await owner.eval(`LocalStore.data.settings.formerOwners`)).map((o) => o.email).sort(), [NEW, OWNER].sort());
    // წასულ გადამცემს ზოგადი „ფაილი ვერ მოიძებნა“ კი არა, ახსნა უჩანს
    await fresh.eval(`runSync('pull').then(() => true)`);
    await fresh.waitFor(`/წვდომა აღარ აქვს/.test(document.querySelector('#toast').textContent)`, { message: 'წასულ მფლობელს ახსნა უჩანს' });
  });

  it('UC14 არცერთ გვერდზე JS შეცდომა არ არის', async (t) => {
    if (skip) return t.skip(skip);
    for (const p of [owner, editor, viewer]) {
      const errs = p.consoleErrors.filter((e) => !/Failed to load resource|ERR_|net::|BlockedByClient|status of (4|5)\d\d/.test(e));
      assert.deepEqual(errs, [], p.email);
      assert.deepEqual(p.routeErrors, [], p.email);
    }
  });
});
