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
const openSettings = (p) => p.eval(`(view === 'settings' ? renderSettings() : switchView('settings'), true)`);
const syncRun = (p, kind) => p.eval(`runSync(${JSON.stringify(kind)}).then((r) => r && { status: r.status, report: r.report || null })`);
const dataOf = (p) => p.eval(`JSON.parse(JSON.stringify(LocalStore.data))`);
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

const welcomeShown = (p) => p.eval(`!document.querySelector('#welcome').hidden`);

/** შესვლა: ცარიელ მოწყობილობაზე — საწყისი ეკრანიდან, სხვაგვარად — პარამეტრებიდან. */
async function signIn(p) {
  if (await welcomeShown(p)) {
    await p.waitFor(`document.querySelector('#wcLogin')`, { message: 'საწყისი ეკრანის შესვლის ღილაკი' });
    await p.clickEl('#wcLogin');
  } else {
    await openSettings(p);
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
    await openSettings(owner);
    await owner.waitFor(`document.querySelector('#drvInvite')`, { message: 'მოწვევის ფორმა (მხოლოდ მფლობელს)' });
    for (const [email, role] of [
      [EDITOR, 'writer'],
      [VIEWER, 'reader'],
    ]) {
      await owner.fill('#drvInvite input[name=email]', email);
      await owner.eval(`(document.querySelector('#drvInvite select[name=role]').value = ${JSON.stringify(role)}, true)`);
      const before = env.folder().permissions.length;
      await owner.clickEl('#drvInvite button[type=submit]');
      await owner.waitFor(`true`);
      for (let i = 0; i < 50 && env.folder().permissions.length === before; i++) await sleep(100);
    }
    const perms = Array.from(env.folder().permissions, (p) => `${p.emailAddress}:${p.role}`).sort();
    assert.deepEqual(perms, [`${EDITOR}:writer`, `${VIEWER}:reader`]);
    assert.ok(env.FD.log.some((l) => /permissions\?.*sendNotificationEmail=true/.test(l)), 'წერილს Drive აგზავნის');
    // გაზიარება საქაღალდეზეა — ფაილებს ცალკე უფლება არ აქვთ (მემკვიდრეობით)
    assert.equal(env.byName('db.json')[0].permissions.length, 0);
    // წევრების სია მფლობელს უჩანს, როლის შეცვლის/მოხსნის ღილაკებით
    await openSettings(owner);
    await owner.waitFor(`document.querySelectorAll('#drvMembers select[data-perm]').length === 2`, { message: 'წევრების სია' });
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
    await editor.waitFor(`document.querySelector('#drvMembers table') || document.querySelector('#drvMembers').textContent === ''`);
    assert.equal(await editor.eval(`!!document.querySelector('#drvInvite')`), false);
    assert.equal(await editor.eval(`document.querySelectorAll('#drvMembers select[data-perm]').length`), 0);
  });

  it('UC4 რედაქტორის ცვლილება → გამოქვეყნება → მფლობელი იღებს', async (t) => {
    if (skip) return t.skip(skip);
    await apiCall(editor, 'POST', '/api/territories', { number: '2', name: 'რედაქტორის უბანი' });
    assert.equal((await metaOf(editor)).dirty, true);
    const r = await syncRun(editor, 'push');
    assert.equal(r.status, 'pushed');
    assert.equal(env.byName('db.json')[0].appProperties.rev, '2');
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
    await openSettings(owner);
    await owner.waitFor(`document.querySelectorAll('#drvMembers select[data-perm]').length === 2`);
    const permId = env.folder().permissions.find((p) => p.emailAddress === VIEWER).id;
    await owner.eval(`(() => { const s = document.querySelector('#drvMembers select[data-perm="${permId}"]'); s.value = 'writer:editor'; s.dispatchEvent(new Event('change')); return true; })()`);
    for (let i = 0; i < 50 && env.folder().permissions.find((p) => p.id === permId).role !== 'writer'; i++) await sleep(100);
    assert.equal(env.folder().permissions.find((p) => p.id === permId).role, 'writer');
    await syncRun(viewer, 'pull');
    assert.equal((await metaOf(viewer)).role, 'editor');
    await apiCall(viewer, 'POST', '/api/members', { name: 'ლევანი' });
    assert.equal((await syncRun(viewer, 'push')).status, 'pushed');
  });

  it('UC9 წვდომის მოხსნა: რედაქტორი ვეღარ კითხულობს Drive-ს, ლოკალური ასლი და გამოუქვეყნებელი ცვლილება რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await apiCall(editor, 'POST', '/api/members', { name: 'გამოუქვეყნებელი' });
    const permId = env.folder().permissions.find((p) => p.emailAddress === EDITOR).id;
    await openSettings(owner);
    await owner.waitFor(`document.querySelector('#drvMembers button[data-revoke="${permId}"]')`);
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
    db.content = new Blob([JSON.stringify(savedVersion)], { type: 'application/json' });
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

  it('UC13 db.json ნაგავშია: მფლობელი ახლიდან ქმნის ლოკალური ასლიდან; რედაქტორს ფაილის ხელახლა არჩევა სჭირდება', async (t) => {
    if (skip) return t.skip(skip);
    const [db] = env.byName('db.json');
    const before = await env.readJson(db);
    db.trashed = true;
    await apiCall(owner, 'POST', '/api/members', { name: 'ნაგვის შემდეგ' });
    assert.equal((await syncRun(owner, 'push')).status, 'pushed');
    const [db2] = env.byName('db.json');
    assert.ok(db2 && db2.id !== db.id, 'ახალი db.json შეიქმნა');
    const after = await env.readJson(db2);
    assert.ok(after.territories.length >= before.territories.length, 'მონაცემები მფლობელის ასლიდან აღდგა');
    const r = await viewer.eval(`Sync.pull().then((r) => r.status, (e) => 'error: ' + e.message)`);
    assert.equal(r, 'empty', 'რედაქტორი ახალ ფაილს ვერ ხედავს, სანამ ხელახლა არ აირჩევს');
    // „ფაილების არჩევა“ — და ისევ მუშაობს
    await openSettings(viewer);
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
    await openSettings(owner);
    const sel = `#drvMembers select[data-email="${VIEWER}"]`;
    await owner.waitFor(`document.querySelector('${sel}')`, { message: 'წევრის როლის არჩევა' });
    await owner.eval(`(() => { const s = document.querySelector('${sel}'); s.value = 'writer:dispatcher'; s.dispatchEvent(new Event('change')); return true; })()`);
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
    await openSettings(owner);
    // წევრების სია ასინქრონულად იტვირთება და განლაგებას წევს — ჯერ ის
    const settled = async () => {
      await owner.waitFor(`document.querySelector('#drvMembers table') && document.querySelector('#roleAdd')`, { message: 'პანელი ჩაიტვირთა' });
      await sleep(150);
    };
    await settled();
    await owner.clickEl('#roleAdd');
    await owner.waitFor(`document.querySelector('.role-card[data-role] input[data-cap="members"]')`, { message: 'ახალი როლის ბარათი', timeout: 4000 }).catch(async (e) => {
      throw new Error(e.message + ' | ' + JSON.stringify(await owner.eval(`({ roles: LocalStore.data.settings.roles, toasts: [...document.querySelectorAll('.toast, [class*=toast]')].map((x) => x.textContent), cards: document.querySelectorAll('.role-card').length, busy: Sync.state.busy })`)));
    });
    await settled();
    await owner.clickEl('.role-card[data-role] input[data-cap="members"]');
    await owner.eval(`(() => { const i = document.querySelector('.role-card[data-role] .role-name'); i.value = 'გამცემი + წევრები'; return true; })()`);
    await owner.clickEl('#roleSave');
    await owner.waitFor(`!Sync.state.busy`);
    await owner.waitFor(`(LocalStore.data.settings.roles[0] || {}).name === 'გამცემი + წევრები'`);
    const role = await owner.eval(`LocalStore.data.settings.roles[0]`);
    await owner.eval(`(document.querySelector('#drvRoles').scrollIntoView(), true)`);
    await shot(owner, 'roles');
    assert.deepEqual([...role.caps].sort(), ['assign', 'members']);
    await openSettings(owner);
    const sel = `#drvMembers select[data-email="${VIEWER}"]`;
    await owner.waitFor(`document.querySelector('${sel} option[value="writer:${role.id}"]')`);
    await owner.eval(`(() => { const s = document.querySelector('${sel}'); s.value = 'writer:${role.id}'; s.dispatchEvent(new Event('change')); return true; })()`);
    for (let i = 0; i < 60; i++) {
      const d = await env.readJson(env.byName('db.json')[0]);
      if (d.settings.roleOf[VIEWER] === role.id) break;
      await sleep(100);
    }
    await syncRun(viewer, 'pull');
    assert.deepEqual([...(await viewer.eval(`LocalStore.capabilities()`))].sort(), ['assign', 'members']);
    assert.ok(await viewer.eval(`api('POST', '/api/members', { name: 'როლით დამატებული' }).then(() => true)`));
    const err = await viewer.eval(`api('POST', '/api/territories', (() => { const f = new FormData(); f.append('number', '99'); return f; })()).then(() => null, (e) => e.message)`);
    assert.match(err || '', /თქვენს როლს/);
  });

  it('UC17 ჟურნალი: უბნების მოძრაობა (ქაღალდზე გადატანის ნიშნით) და ყველა ქმედება — ვინ რა გააკეთა', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(switchView('journal'), true)`);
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
    assert.match(await owner.eval(`document.querySelector('#journalBody').innerText`), /ამ პერიოდში გაცემა\/დაბრუნება არ არის/);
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
    await owner.waitFor(`document.querySelector('details.send-menu')`, { message: 'გაგზავნის მენიუ' });
    await owner.clickEl('details.send-menu summary');
    await owner.waitFor(`document.querySelector('details.send-menu').open`);
    await shot(owner, 'send-menu');
    const links = await owner.eval(`[...document.querySelectorAll('details.send-menu .send-menu__list a')].map((a) => ({ t: a.textContent.trim(), href: a.getAttribute('href'), act: a.dataset.action || '' }))`);
    const wa = links.find((l) => l.t === 'WhatsApp');
    assert.match(wa.href, /^https:\/\/wa\.me\/995555123456\?text=/);
    assert.match(decodeURIComponent(wa.href.split('text=')[1]), /ტელეფონიანი/);
    assert.match(links.find((l) => l.t === 'SMS').href, /^sms:555 12 34 56[?&]body=/);
    assert.equal(links.find((l) => l.t === 'Viber').act, 'send-viber');
    assert.equal(await owner.eval(`phoneIntl('+995 555 12-34-56')`), '995555123456');
    assert.equal(await owner.eval(`phoneIntl('00995555123456')`), '995555123456');
    // გარეთ დაწკაპუნება მენიუს ხურავს
    await owner.click(5, 400);
    assert.equal(await owner.eval(`document.querySelector('details.send-menu').open`), false);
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
    await signIn(p);
    await p.waitFor(`document.querySelector('#wcJoin') && document.querySelector('#wcCreate')`, { message: 'ორი ბარათი' });
    assert.equal(await p.eval(`document.querySelectorAll('[data-wc-open]').length`), 0, 'სხვისი კრება სიაში არ ჩანს');
    await shot(p, 'welcome-choose');
    await p.fill('#wcCreate input[name=name]', 'ახალი კრება');
    await p.clickEl('#wcCreate button[type=submit]');
    await p.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message: 'კრება შეიქმნა' });
    assert.equal(env.files().filter((f) => f.mimeType === 'application/vnd.google-apps.folder' && f.ownerEmail === NEW).length, 1);
    assert.equal((await dataOf(p)).settings.congregationName, 'ახალი კრება');
    await p.waitFor(`document.querySelector('.start-hint [data-action=terr-add]')`, { message: '„დაიწყეთ“ მინიშნება ცარიელ კრებაზე' });
    await shot(p, 'welcome-created');
    // „სადემონსტრაციო ვერსია“: გამოგონილი მონაცემები ცალკე ბაზაში; გასვლის შემდეგ ნამდვილი ბაზა ცარიელია
    const local = await env.person('local@e2e.test');
    await local.clickEl('#wcLocal');
    await local.waitFor(`window.LocalStore && LocalStore.demo && document.querySelector('#demoBar') && document.querySelector('#welcome').hidden && LocalStore.data.members.length === 3`, { message: 'დემო გაიხსნა' });
    const names = (await dataOf(local)).members.map((m) => m.name).sort();
    assert.deepEqual(names, ['ბიჭი გვარაძე', 'კაცი კაცაძე', 'ქალი ქალაძე']);
    assert.ok((await dataOf(local)).territories.length >= 6);
    assert.equal(await local.eval(`hasDrive()`), false, 'დემოში Drive გამორთულია');
    await apiCall(local, 'POST', '/api/members', { name: 'დემოში დამატებული' });
    await local.clickEl('#demoExit');
    await local.waitFor(`window.LocalStore && !LocalStore.demo && !document.querySelector('#welcome').hidden`, { message: 'დემოდან გასვლა → საწყისი ეკრანი' });
    assert.equal((await dataOf(local)).members.length, 0, 'ნამდვილ მონაცემებში დემოდან არაფერია');
  });

  it('UC21 მოწვევის პირადი ბმული: წერილის ბმულით შესული ერთ ფანჯარაში ნიშნავს საქაღალდეს და ორ ფაილს', async (t) => {
    if (skip) return t.skip(skip);
    const GUEST = 'guest@e2e.test';
    await openSettings(owner);
    await owner.waitFor(`document.querySelector('#drvInvite')`);
    const msg = await owner.eval(`document.querySelector('#drvInvite textarea[name=message]').value`);
    const link = /(https?:\/\/\S+\?join=\S+)/.exec(msg);
    assert.ok(link, 'წერილის ტექსტში ბმულია');
    const url = new URL(link[1]);
    assert.equal(url.searchParams.get('join'), env.folder().id);
    assert.equal(url.searchParams.get('f'), `${env.byName('db.json')[0].id},${env.byName('images.pack')[0].id}`);
    await owner.fill('#drvInvite input[name=email]', GUEST);
    const before = env.folder().permissions.length;
    await owner.clickEl('#drvInvite button[type=submit]');
    for (let i = 0; i < 50 && env.folder().permissions.length === before; i++) await sleep(100);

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
    const folders = env.files().filter((f) => f.mimeType === 'application/vnd.google-apps.folder' && f.ownerEmail === OWNER);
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
    await openSettings(owner);
    const sel = `#drvMembers select[data-email="${VIEWER}"]`;
    await owner.waitFor(`document.querySelector('${sel}')`, { message: 'წევრის როლის არჩევა' });
    await owner.eval(`(() => { const s = document.querySelector('${sel}'); s.value = 'writer:dispatcher'; s.dispatchEvent(new Event('change')); return true; })()`);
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
    await openSettings(owner);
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
    await openSettings(owner);
    await owner.waitFor(`document.querySelector('#drvInvite')`);
    const TYPED = 'alias.disp@org.test';
    const REAL = 'realdisp@e2e.test';
    env.FD.aliases[TYPED] = REAL;
    const permsBefore = env.folder().permissions.length;
    env.hooks.fail = (i) => i.who === OWNER && i.url.includes('/upload/drive/v3/files/');
    await owner.eval(`(() => {
      const f = document.querySelector('#drvInvite');
      f.email.value = ${JSON.stringify(TYPED)};
      f.role.value = 'writer:dispatcher';
      f.querySelector('button[type=submit]').click();
      return true;
    })()`);
    await owner.waitFor(`!Sync.state.busy && document.querySelector('#drvInvite') && !document.querySelector('#drvInvite button[type=submit]').disabled && LocalStore.meta.dirty`);
    assert.equal(env.folder().permissions.length, permsBefore, 'გამოქვეყნების ჩავარდნისას მოწვევა არ გაიგზავნა');
    assert.equal(await owner.eval(`document.querySelector('#drvInvite select[name=role]').value`), 'writer:dispatcher', 'ჩავარდნისას არჩეული შეზღუდული როლი ფორმაში შენარჩუნდა');

    // კავშირი აღდგა: ჯერ როლი ქვეყნდება, მერე მოწვევა იგზავნება, და როლი იწერება Drive-ის დაბრუნებულ მისამართზე (REAL)
    env.hooks.fail = null;
    await owner.eval(`(document.querySelector('#drvInvite button[type=submit]').click(), true)`);
    for (let i = 0; i < 60 && env.folder().permissions.length === permsBefore; i++) await sleep(100);
    await owner.waitFor(`!Sync.state.busy && !document.querySelector('#drvInvite button[type=submit]').disabled`);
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
    await openSettings(editor);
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
    const creatorFolders = env.files().filter((f) => f.ownerEmail === CREATOR && f.mimeType === 'application/vnd.google-apps.folder');
    assert.equal(creatorFolders.length, 1, 'მხოლოდ ერთი კრების საქაღალდე შეიქმნა, დუბლიკატის გარეშე');
  });

  it('UC30 სერიოზული რბოლები: გადაფარული გამოქვეყნების აღდგენა რამდენიმე rev-ის შემდეგაც და პარალელური სურათების შენარჩუნება images.pack-ში', async (t) => {
    if (skip) return t.skip(skip);
    // ახალი სრული რედაქტორი (UC27-ში viewer შეზღუდული იყო — მფლობელი ისევ სრულ რედაქტორად აქცევს)
    await syncRun(owner, 'pull');
    await viewer.eval(`(async () => { await Drive.connect(${JSON.stringify(env.folder().id)}); if (Drive.filesMissing()) { window.__picks = [${JSON.stringify([env.doc(env.byName('db.json')[0]), env.doc(env.byName('images.pack')[0])])}]; await Drive.pickFiles(); } Sync.configure(Drive.remote); return true; })()`);
    await openSettings(owner);
    const sel = `#drvMembers select[data-email="${VIEWER}"]`;
    await owner.waitFor(`document.querySelector('${sel}')`);
    await owner.eval(`(() => { const s = document.querySelector('${sel}'); s.value = 'writer:editor'; s.dispatchEvent(new Event('change')); return true; })()`);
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
    env.folder().permissions.push({ id: 'p-manual', type: 'user', role: 'writer', emailAddress: MANUAL, displayName: 'manual' });
    await syncRun(owner, 'pull');
    await openSettings(owner);
    await owner.waitFor(`[...document.querySelectorAll('#drvMembers tr')].some((r) => r.textContent.includes(${JSON.stringify(MANUAL)}) && r.querySelector('.role-warn'))`, { message: 'გაფრთხილება როლის გარეშე რედაქტორზე' });
    assert.match(await owner.eval(`[...document.querySelectorAll('#drvMembers tr')].find((r) => r.textContent.includes(${JSON.stringify(MANUAL)})).textContent`), /სრული რედაქტორია/);

    // ჩვეულებრივ რეჟიმში ის სრული რედაქტორია
    const manual = await env.person(MANUAL);
    await join(manual);
    assert.deepEqual(await manual.eval(`LocalStore.capabilities()`), await manual.eval(`Ubnebi.domain.ALL_CAPS`));

    // მკაცრი რეჟიმის ჩართვა: ახლანდელ რედაქტორებს „რედაქტორი“ ეწერება, წვდომა არავის ეკარგება
    await owner.waitFor(`document.querySelector('#strictRoles')`);
    await owner.eval(`(document.querySelector('#strictRoles').click(), true)`);
    await owner.waitFor(`document.querySelector('#cfYes')`);
    await owner.eval(`(document.querySelector('#cfYes').click(), true)`);
    await owner.waitFor(`state.settings.strictRoles === true && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'მკაცრი რეჟიმი ჩაირთო და გამოქვეყნდა' });
    let remote = await env.readJson(env.byName('db.json')[0]);
    assert.equal(remote.settings.strictRoles, true);
    assert.equal(remote.settings.roleOf[MANUAL], 'editor', 'ახლანდელ რედაქტორს ცალსახად მიენიჭა „რედაქტორი“');
    await syncRun(manual, 'pull');
    assert.deepEqual(await manual.eval(`LocalStore.capabilities()`), await manual.eval(`Ubnebi.domain.ALL_CAPS`), 'ჩართვამ წვდომა არ წაართვა');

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
    await owner.waitFor(`[...document.querySelectorAll('#drvMembers select[data-email]')].some((s) => s.dataset.email === ${JSON.stringify(LATE)})`);
    assert.match(await owner.eval(`[...document.querySelectorAll('#drvMembers tr')].find((r) => r.textContent.includes(${JSON.stringify(LATE)})).textContent`), /ვერაფერს შეცვლის/);
    await owner.eval(`(() => {
      const s = [...document.querySelectorAll('#drvMembers select[data-email]')].find((x) => x.dataset.email === ${JSON.stringify(LATE)});
      s.value = 'writer:dispatcher';
      s.dispatchEvent(new Event('change'));
      return true;
    })()`);
    for (let i = 0; i < 60; i++) {
      remote = await env.readJson(env.byName('db.json')[0]);
      if (remote.settings.roleOf[LATE]) break;
      await sleep(100);
    }
    assert.equal(remote.settings.roleOf[LATE], 'dispatcher');
    await syncRun(late, 'pull');
    assert.deepEqual(await late.eval(`LocalStore.capabilities()`), ['assign']);

    // გამორთვა — ძველი ქცევა
    await openSettings(owner);
    await owner.waitFor(`document.querySelector('#strictRoles') && !document.querySelector('#strictRoles').disabled`);
    await owner.eval(`(document.querySelector('#strictRoles').click(), true)`);
    await owner.waitFor(`state.settings.strictRoles === false && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'მკაცრი რეჟიმი გამოირთო' });
  });

  it('UC32 მოწვევა სხვა ანგარიშით: „ფაილი ვერ მოიძებნა“-ს ნაცვლად ახსნა და სხვა ანგარიშით შესვლა', async (t) => {
    if (skip) return t.skip(skip);
    const REAL = 'twogmail@e2e.test';
    const WRONG = 'twogmail.other@e2e.test';
    await openSettings(owner);
    await owner.waitFor(`document.querySelector('#drvInvite')`);
    const msg = await owner.eval(`document.querySelector('#drvInvite textarea[name=message]').value`);
    const url = new URL(/(https?:\/\/\S+\?join=\S+)/.exec(msg)[1]);
    const before = env.folder().permissions.length;
    await owner.fill('#drvInvite input[name=email]', REAL);
    await owner.clickEl('#drvInvite button[type=submit]');
    for (let i = 0; i < 50 && env.folder().permissions.length === before; i++) await sleep(100);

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
    await owner.eval(`(() => { Drive.state.tokenExp = Date.now() - 1000; Sync.configure(null); renderSync(); return true; })()`);
    await owner.eval(`api('POST', '/api/members', { name: 'ავტო ორი' }).then(() => true)`);
    await sleep(800);
    assert.equal(await remoteHas('ავტო ორი'), false, 'სესიის გარეშე ვერ გამოქვეყნდებოდა');
    await owner.waitFor(`!!document.querySelector('#bannerLogin') && document.querySelector('#syncBanner').textContent.includes('ჯერ მხოლოდ ამ მოწყობილობაზეა')`, { message: 'ბანერი: შესვლა და გამოქვეყნება' });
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
    await owner.eval(`(switchView('settings'), true)`);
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
    assert.ok(!(shareFiles()[0].parents || []).length, 'კრების საქაღალდის გარეთ');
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
    await viewer.eval(`(switchView('settings'), true)`);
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
    await owner.eval(`(switchView('settings'), true)`);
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

  it('UC14 არცერთ გვერდზე JS შეცდომა არ არის', async (t) => {
    if (skip) return t.skip(skip);
    for (const p of [owner, editor, viewer]) {
      const errs = p.consoleErrors.filter((e) => !/Failed to load resource|ERR_|net::|BlockedByClient|status of (4|5)\d\d/.test(e));
      assert.deepEqual(errs, [], p.email);
      assert.deepEqual(p.routeErrors, [], p.email);
    }
  });
});
