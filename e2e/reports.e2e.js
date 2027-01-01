'use strict';

/* =========================================================
   მსახურების ანგარიშები — use-case ტესტები „ყალბ“ Drive-ზე: მფლობელი ქმნის ანგარიშებს (სარჩევი + თითო ჯგუფის
   ფაილი) და იწვევს პასუხისმგებელს მხოლოდ ამ ფაილებზე; პასუხისმგებელი ავსებს, მფლობელთან ჩანს.
   გაშვება: npm run test:e2e. ტესტები თანმიმდევრულია.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');
const { sleep } = require('./harness');
const { openPerson } = require('./access-page');

const OWNER = 'owner@e2e.test';
const REP = 'reports@e2e.test';
const OVERSEER = 'overseer@e2e.test';

let env = null;
let skip = false;
let owner;
let resp;
let link = '';
let month = '';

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

const apiCall = (p, method, url, body) => p.eval(`(async () => { const r = await api(${JSON.stringify(method)}, ${JSON.stringify(url)}, ${JSON.stringify(body)}); await refresh(); return r; })()`);
const repDir = () => env.files().find((f) => f.appProperties && f.appProperties.ubnebi === 'reports-dir' && !f.trashed);
const repSync = (p) => p.eval(`reportsSync(true).then((r) => r && JSON.parse(JSON.stringify(r)))`);
const groupDocs = (p) => p.eval(`JSON.parse(JSON.stringify(ReportsStore.groups().map((g) => g.doc)))`);
const indexFile = () => env.byName('reports.json')[0];
const groupFile = (id) => env.byName(`reports-${id}.json`)[0];
const until = async (fn, message) => {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await sleep(100);
  }
  assert.fail(message);
};
/** ველის შევსება ცხრილში, როგორც ხელით: ჯგუფი იხსნება სიიდან, დიახ/არა ღილაკია, დანარჩენი — ველი (change მოვლენით) */
const setField = (p, name, field, value) =>
  p.eval(`(() => {
    const g = reportsModel().groups.find((x) => x.canEdit && x.rows.some((r) => r.name.includes(${JSON.stringify(name)})));
    reportsView.gid = g.id;
    renderReports();
    const row = [...document.querySelectorAll('#view-reports .rep-table tr')].find((tr) => tr.querySelector('.rep-name') && tr.querySelector('.rep-name').textContent.includes(${JSON.stringify(name)}));
    const el = row.querySelector(${JSON.stringify(`[data-f=${field === 'done' && value === 'no' ? 'done-no' : field}]`)});
    if (el.tagName === 'BUTTON') return el.getAttribute('aria-checked') === 'true' || el.click(), true; // არჩეულზე მეორე დაჭერა ხსნის
    el.value = ${JSON.stringify(String(value))};
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);

/** ეს ადამიანი ჯგუფებს თვითონ ავსებს (ღილაკი „მე შევავსებ“) */
let overseer = null; // R9-ში შესული ზედამხედველი
const fillsAll = (p) => p.eval(`(() => { const R = Ubnebi.reports; for (let i = -14; i < 3; i++) repFillSet(R.shiftMonth(R.defaultMonth(), i), ['g1', 'g2', 'g3', 'g4']); renderReports(); return true; })()`);

describe('მსახურების ანგარიშები Google Drive-ზე', { concurrency: false }, () => {
  it('R1 მფლობელი ავსებს ანგარიშს: Drive-ზე სარჩევი და თითო ჯგუფის ფაილი, შიგნით მხოლოდ სახელები', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person(OWNER);
    await apiCall(owner, 'PUT', '/api/settings', { groups: [{ id: 'g1', name: 'ჯგუფი 1', meetings: [] }, { id: 'g2', name: 'ჯგუფი 2', meetings: [] }] });
    await apiCall(owner, 'POST', '/api/members', { name: 'ნინო ბერიძე', phone: '555 11 22 33', email: 'nino@example.com', notes: 'პირადი შენიშვნა', pioneer: true, groupId: 'g1' });
    await apiCall(owner, 'POST', '/api/members', { name: 'გელა კაპანაძე', groupId: 'g1' });
    await apiCall(owner, 'POST', '/api/members', { name: 'ლევან ცერცვაძე', groupId: 'g2' });
    await apiCall(owner, 'POST', '/api/members', { name: 'მაკა ჯგუფისგარეშე' });
    await owner.clickEl('#wcLogin').catch(() => {});
    if (!(await owner.eval(`Drive.signedIn()`))) {
      await owner.eval(`(openSettingsAt('drive'), true)`);
      await owner.waitFor(`document.querySelector('#drvLogin')`);
      await owner.clickEl('#drvLogin');
    }
    await owner.waitFor(`Drive.signedIn()`, { message: 'მფლობელი შევიდა' });
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'ანგარიშების კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'კრება შეიქმნა' });

    assert.equal(await owner.eval(`document.querySelector('#sideNav .nav-reports').hidden`), false, 'მფლობელს მენიუში „ანგარიშები“ უჩანს');
    await owner.eval(`(switchView('reports'), true)`);
    await owner.waitFor(`reportsView.loaded && document.querySelectorAll('#view-reports .rep-item').length === 3`, { message: 'სამი სია: ორი ჯგუფი და „ჯგუფის გარეშე“' });
    month = await owner.eval(`reportsView.month`);
    await fillsAll(owner);
    assert.equal(env.byName('reports.json').length, 0, 'ცარიელი ანგარიშები Drive-ზე ფაილს არ ქმნის');

    // ერთი უჯრა: ნინო პიონერია — საათები; გელა მაუწყებელია — დიახ/არა
    assert.deepEqual(await owner.eval(`['ნინო', 'გელა'].map((n) => [...document.querySelectorAll('#view-reports .rep-table tr')].find((tr) => tr.textContent.includes(n)).querySelector('[data-f=done]').tagName)`), ['INPUT', 'BUTTON']);
    await setField(owner, 'ნინო ბერიძე', 'done', 52);
    await owner.waitFor(`ReportsStore.groups().find((g) => g.id === 'g1').doc.entries.length === 1`, { message: 'ნინოს ჩანაწერი' });
    await setField(owner, 'გელა კაპანაძე', 'done', 'yes');
    await owner.waitFor(`ReportsStore.groups().find((g) => g.id === 'g1').doc.entries.length === 2`, { message: 'გელას ჩანაწერი' });
    const sum = await owner.eval(`JSON.parse(JSON.stringify(Ubnebi.reports.summary(ReportsStore.groups().map((g) => g.doc), reportsView.month)))`);
    assert.deepEqual(sum.pioneers, { count: 1, hours: 52, studies: 0 });
    assert.equal(sum.publishers.count, 1);
    assert.equal(sum.missing, 2);

    await repSync(owner);
    await owner.waitFor(`!ReportsStore.info.dirty && ReportsStore.index.fileId && state.settings.reportsFileId === ReportsStore.index.fileId`, { message: 'ანგარიშები Drive-ზეა და id პარამეტრებშია' });
    const idx = await env.readJson(indexFile());
    assert.deepEqual(idx.groups.map((g) => g.id).sort(), ['_none', 'g1', 'g2']);
    for (const g of idx.groups) {
      const f = groupFile(g.id);
      assert.equal(g.fileId, f.id);
      assert.deepEqual([...f.parents], [repDir().id], 'ფაილი ანგარიშების ცალკე საქაღალდეშია, არა კრებისაში');
      assert.equal(f.appProperties.ubnebi, 'reports');
    }
    const g1 = await env.readJson(groupFile('g1'));
    assert.deepEqual(g1.members.map((m) => m.name).sort(), ['გელა კაპანაძე', 'ნინო ბერიძე'], 'ჯგუფის ფაილში მხოლოდ ამ ჯგუფის წევრები');
    assert.deepEqual(Object.keys(g1.members[0]).sort(), ['active', 'id', 'name', 'pioneer']);
    const text = JSON.stringify(g1);
    assert.ok(!text.includes('555') && !text.includes('nino@example.com') && !text.includes('პირადი შენიშვნა'), 'ტელეფონი, ელფოსტა და შენიშვნა ფაილში არ ხვდება');
    assert.equal(g1.entries.find((e) => e.hours === 52).kind, 'rp');
    assert.deepEqual((await env.readJson(groupFile('_none'))).members.map((m) => m.name), ['მაკა ჯგუფისგარეშე']);

    await owner.eval(`runSync('push').then(() => true)`);
    const db = await env.readJson(env.byName('db.json')[0]);
    assert.equal(db.settings.reportsFileId, indexFile().id);
  });

  it('R1b ანგარიშები კრების საქაღალდის გარეთაა: კრების მოწვეულს არ უჩანს; ძველი ადგილიდან გადმოდის; მდივანს ცალკე ეზიარება', async (t) => {
    if (skip) return t.skip(skip);
    const dir = repDir();
    assert.ok(!dir.parents.includes(env.folder().id), 'საქაღალდე კრების საქაღალდეში არ არის');
    assert.equal(dir.permissions.length, 0, 'საქაღალდე არავის ეზიარება');
    assert.equal(dir.appProperties.ubnebiReportsOf, env.folder().id);
    assert.deepEqual([...indexFile().parents], [dir.id]);
    // ძველი ვერსიით კრების საქაღალდეში შექმნილი ფაილი — გადმოდის
    const f = groupFile('g1');
    f.parents = [env.folder().id];
    assert.equal(await owner.eval(`Drive.reports.relocate([${JSON.stringify(f.id)}])`), 1);
    assert.deepEqual([...groupFile('g1').parents], [dir.id]);
    assert.equal(await owner.eval(`Drive.reports.relocate([${JSON.stringify(f.id)}])`), 0, 'მეორედ აღარაფერი გადადის');
    // ვისაც როლით ანგარიშები ეკუთვნის (მდივანი), ფაილები ცალკე ეზიარება
    const SEC = 'sec@e2e.test';
    const before = await owner.eval(`({ roles: LocalStore.data.settings.roles || [], roleOf: LocalStore.data.settings.roleOf || {} })`);
    await owner.eval(`api('PUT', '/api/settings', { roles: [...(LocalStore.data.settings.roles || []), { id: 'p-secretary', name: 'მდივანი', caps: ['members', 'reports'] }] })
      .then(() => api('PUT', '/api/settings', { roleOf: { ...(LocalStore.data.settings.roleOf || {}), ${JSON.stringify(SEC)}: 'p-secretary' } })).then(() => refresh()).then(() => true)`);
    // როლი სიაშია, მაგრამ ადამიანი კრებაში (ჯერ ან უკვე) არ არის: ფაილები არ ეზიარება
    await repSync(owner);
    for (const x of [indexFile(), groupFile('g1'), groupFile('g2'), groupFile('_none')]) {
      assert.ok(![...x.permissions].some((p) => p.emailAddress === SEC), `კრების გარეთ მყოფს არ ეზიარება: ${x.name}`);
    }
    // კრებაში რედაქტორად დაემატა: შემდეგ სინქრონიზაციაზე ეზიარება
    env.folder().permissions.push({ id: 'p-sec', type: 'user', role: 'writer', emailAddress: SEC, displayName: 'sec' });
    await repSync(owner);
    for (const x of [indexFile(), groupFile('g1'), groupFile('g2'), groupFile('_none')]) {
      assert.ok([...x.permissions].some((p) => p.emailAddress === SEC && p.role === 'writer'), `მდივანს ეზიარება: ${x.name}`);
    }
    env.folder().permissions = [...env.folder().permissions].filter((p) => p.emailAddress !== SEC);
    assert.equal(env.folder().permissions.length, 0);
    // უკან: როლი და უფლებები იხსნება, რომ მომდევნო ტესტებს არ შეეშალოს
    for (const x of [indexFile(), groupFile('g1'), groupFile('g2'), groupFile('_none')]) x.permissions = [...x.permissions].filter((p) => p.emailAddress !== SEC);
    await owner.eval(`api('PUT', '/api/settings', ${JSON.stringify(before)}).then(() => refresh()).then(() => true)`);
  });

  it('R2 მოწვევა: სარჩევზე წაკითხვა, ჯგუფებზე ჩაწერა; საქაღალდეზე უფლება არ ემატება', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(switchView('reports'), renderReports(), true)`);
    await owner.eval(`(reportsActions['rep-access'](), true)`);
    await owner.waitFor(`document.querySelector('#repInviteForm')`, { message: 'მოწვევის ფორმა' });
    await owner.fill('#repInviteForm input[name=email]', REP);
    await owner.clickEl('#repInviteForm button[type=submit]');
    await until(() => indexFile().permissions.length === 1, 'უფლება სარჩევზე');
    assert.deepEqual(Array.from(indexFile().permissions, (p) => `${p.emailAddress}:${p.role}`), [`${REP}:reader`]);
    for (const id of ['g1', 'g2', '_none']) assert.deepEqual(Array.from(groupFile(id).permissions, (p) => `${p.emailAddress}:${p.role}`), [`${REP}:writer`]);
    assert.equal(env.folder().permissions.length, 0);
    assert.equal(env.FD.log.filter((l) => l.includes('email → ' + REP) && l.includes('reports=')).length, 1, 'ერთი წერილი, ბმულით');
    await owner.waitFor(`[...document.querySelectorAll('#repAccess .link-block__item')].some((li) => li.textContent.includes(${JSON.stringify(REP)}))`, { message: 'მოწვეული სიაშია' });
    link = await owner.eval(`document.querySelector('#repLink').value`);
    await owner.eval(`(closeModal(true), true)`);
    assert.match(link, new RegExp(`[?&]reports=${indexFile().id}(&|$)`));
  });

  it('R3 პასუხისმგებელი ბმულით შედის: ჩანს მხოლოდ ანგარიშები, Drive უბნებს არ აძლევს', async (t) => {
    if (skip) return t.skip(skip);
    resp = await env.person(REP);
    await resp.goto(link);
    await resp.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`, { message: 'საწყისი ეკრანი მოწვევით' });
    assert.match(await resp.eval(`document.querySelector('#welcome .welcome__lead').textContent`), /ანგარიშების შესავსებად/);
    assert.equal(await resp.eval(`location.search`), '');
    await resp.clickEl('#wcLogin');
    await resp.waitFor(`document.querySelector('#wcAccept')`, { message: 'გახსნის ღილაკი' });
    await resp.clickEl('#wcAccept');
    await resp.waitFor(`LocalStore.meta.reports && reportsView.loaded && view === 'reports' && document.querySelector('#welcome').hidden && document.querySelectorAll('#view-reports .rep-item').length === 3`, { message: 'ანგარიშები გაიხსნა' });
    assert.ok((await resp.eval(`__pickerOpened`)) <= 1, 'Google-ის ფანჯარა მაქსიმუმ ერთხელ');

    assert.deepEqual(await resp.eval(`LocalStore.capabilities()`), ['reports']);
    const tabs = await resp.eval(`[...document.querySelectorAll('#sideNav .tab')].filter((b) => b.offsetParent !== null).map((b) => b.dataset.view)`);
    assert.deepEqual(tabs.sort(), ['dashboard', 'reports', 'schedules', 'settings'], 'მენიუში დაფა, ცხრილები, ანგარიშები და პარამეტრებია');
    assert.equal(await resp.eval(`document.querySelector('#congName').textContent`), 'ანგარიშების კრება — ანგარიშები');
    await resp.eval(`(reportsView.month = ${JSON.stringify(month)}, renderReports(), true)`);
    const docs = await groupDocs(resp);
    assert.equal(docs.find((d) => d.groupId === 'g1').entries.length, 2, 'მფლობელის ჩანაწერები ჩამოვიდა');

    const status = (id, q = '') => resp.eval(`Drive.ensureToken().then(() => fetch('https://www.googleapis.com/drive/v3/files/${id}${q}', { headers: { Authorization: 'Bearer ' + Drive.state.token } })).then((r) => r.status)`);
    assert.equal(await status(env.byName('db.json')[0].id, '?alt=media'), 404);
    assert.equal(await status(env.folder().id), 404);
    assert.equal(await status(groupFile('g2').id), 200);
    // გადატვირთვის შემდეგაც ანგარიშების რეჟიმია
    await resp.goto(env.base + '/');
    await resp.waitFor(`window.LocalStore && LocalStore.meta.reports && reportsView.loaded && view === 'dashboard' && document.querySelector('.dash-mine .focus-block')`, { message: 'გადატვირთვის შემდეგ დაფაა, ანგარიშების ბლოკით' });
    await resp.eval(`(switchView('reports'), true)`);
    await resp.waitFor(`document.querySelector('.rep-group')`);
  });

  it('R4 პასუხისმგებელი ავსებს — მფლობელთან ჩანს; მფლობელის ცვლილება სიაში — პასუხისმგებელთან', async (t) => {
    if (skip) return t.skip(skip);
    const idxRev = (await env.readJson(indexFile())).rev;
    await resp.eval(`(reportsView.month = ${JSON.stringify(month)}, renderReports(), true)`);
    await fillsAll(resp);
    await resp.eval(`((g) => (reportsActions['rep-kind'](g.id + '|' + g.doc.members.find((m) => m.name === 'ლევან ცერცვაძე').id + '|ap'), true))(ReportsStore.groups().find((g) => g.id === 'g2'))`);
    await resp.waitFor(`ReportsStore.groups().find((g) => g.id === 'g2').doc.entries.length === 1`, { message: 'ლევანის ჩანაწერი' });
    await setField(resp, 'ლევან ცერცვაძე', 'done', 31);
    await setField(resp, 'ლევან ცერცვაძე', 'studies', 2);
    await resp.waitFor(`(ReportsStore.groups().find((g) => g.id === 'g2').doc.entries[0] || {}).studies === 2`, { message: 'შესწავლები' });
    // ჩანაწერი შეიძლება ავტომატურმა გაგზავნამ წაიღოს და არა ამ გამოძახებამ — მოწმდება, რა დევს Drive-ზე
    await repSync(resp);
    const g2 = await env.readJson(groupFile('g2'));
    assert.deepEqual(
      (({ kind, hours, studies, shared }) => ({ kind, hours, studies, shared }))(g2.entries[0]),
      { kind: 'ap', hours: 31, studies: 2, shared: true }
    );
    // სარჩევი პასუხისმგებელმა ვერ შეცვალა (მხოლოდ კითხულობს)
    assert.equal((await env.readJson(indexFile())).rev, idxRev);

    const o = await repSync(owner);
    assert.equal(o.pulled, true);
    const sum = await owner.eval(`JSON.parse(JSON.stringify(Ubnebi.reports.summary(ReportsStore.groups().map((g) => g.doc), ${JSON.stringify(month)})))`);
    assert.deepEqual(sum.aux, { count: 1, hours: 31, studies: 2 });

    // მფლობელი გელას g2-ში გადაიყვანს: g1-დან ქრება, g2-ში ჩნდება; გელას ძველი ჩანაწერი g1-ის ისტორიაში რჩება
    const gela = await owner.eval(`state.members.find((m) => m.name === 'გელა კაპანაძე').id`);
    await apiCall(owner, 'PUT', `/api/members/${gela}`, { groupId: 'g2' });
    await owner.eval(`runSync('push').then(() => reportsAfterMainSync()).then(() => true)`);
    await owner.waitFor(`!ReportsStore.info.dirty`, { message: 'სარკე აიტვირთა' });
    const remote = await env.readJson(groupFile('g2'));
    assert.ok(remote.members.some((m) => m.id === gela));
    assert.ok(!(await env.readJson(groupFile('g1'))).members.some((m) => m.id === gela));
    await repSync(resp);
    const docs = await groupDocs(resp);
    assert.ok(docs.find((d) => d.groupId === 'g2').members.some((m) => m.name === 'გელა კაპანაძე'), 'პასუხისმგებელთან განახლდა');
  });

  it('R5 ახალი ჯგუფი: მფლობელთან ფაილი იქმნება და პასუხისმგებელს უფლებაც ავტომატურად ეძლევა', async (t) => {
    if (skip) return t.skip(skip);
    await apiCall(owner, 'PUT', '/api/settings', { groups: [{ id: 'g1', name: 'ჯგუფი 1', meetings: [] }, { id: 'g2', name: 'ჯგუფი 2', meetings: [] }, { id: 'g3', name: 'ჯგუფი 3', meetings: [] }] });
    const maka = await owner.eval(`state.members.find((m) => m.name === 'მაკა ჯგუფისგარეშე').id`);
    await apiCall(owner, 'PUT', `/api/members/${maka}`, { groupId: 'g3' });
    await owner.eval(`runSync('push').then(() => reportsSync(false)).then(() => true)`);
    await until(() => groupFile('g3') && groupFile('g3').permissions.length === 1, 'g3 შეიქმნა და გაზიარდა');
    assert.deepEqual(Array.from(groupFile('g3').permissions, (p) => `${p.emailAddress}:${p.role}`), [`${REP}:writer`]);
    assert.ok((await env.readJson(indexFile())).groups.some((g) => g.id === 'g3'));

    // პასუხისმგებელთან ახალი ჯგუფი სარჩევიდან ჩნდება (ყალბი Drive id-ით გახსნას უშვებს; ნამდვილზე — „ფაილების მონიშვნა“)
    await repSync(resp);
    await resp.waitFor(`!ReportsStore.state.needPick.length && ReportsStore.groups().some((g) => g.id === 'g3' && g.doc.members.length === 1)`, { message: 'g3 გამოჩნდა' });
  });

  it('R5b „ჩემი საქმე“: ჯგუფის ზედამხედველს ანგარიშებში მხოლოდ თავისი ჯგუფი უჩანს; მდივანს და მთელ კრებაზე — ყველა', async (t) => {
    if (skip) return t.skip(skip);
    const page = () => owner.eval(`(() => { switchView('reports'); renderReports(); const el = document.querySelector('#view-reports'); return { groups: el.querySelectorAll('.rep-item').length || 1, first: el.querySelector('.rep-group h2').textContent, scoped: !!el.querySelector('#repScoped'), access: !!el.querySelector('[data-action="rep-access"]'), total: reportsModel().sum.total, rows: el.querySelectorAll('.rep-table tbody tr').length }; })()`);
    await owner.eval(`(switchView('reports'), true)`);
    await owner.waitFor(`reportsView.loaded && document.querySelector('#view-reports .rep-group')`);
    const all = await page();
    assert.ok(all.groups >= 3 && !all.scoped && all.access);
    const focus = (ids) => owner.eval(`(async () => { await api('PUT', '/api/settings', { focus: { [Ubnebi.domain.focusKey(focusEmail())]: ${JSON.stringify(ids)} } }); await refresh(); localStorage.setItem(FOCUS_MODE_KEY, 'mine'); render(); return true; })()`);
    await focus(['group:g2']);
    const mine = await page();
    assert.equal(mine.groups, 1);
    assert.match(mine.first, /ჯგუფი 2/);
    assert.ok(mine.scoped && !mine.access);
    assert.equal(mine.total, mine.rows, 'ჯამიც მხოლოდ ჩემი ჯგუფისაა');
    await owner.eval(`(reportsSheetForm(), true)`);
    await owner.waitFor(`document.querySelector('#repSheetTabs .subtab')`);
    assert.deepEqual(await owner.eval(`[...document.querySelectorAll('#repSheetTabs .subtab')].map((o) => o.dataset.group)`), ['g2']);
    await owner.eval(`(closeModal(true), true)`);
    await focus(['group:g2', 'secretary']);
    assert.equal((await page()).groups, all.groups, 'მდივანს ყველა');
    // დაფაზე ორი ბლოკია: „ჩემი ჯგუფი“ პირდაპირ ამ ჯგუფს ხსნის, „ანგარიშები“ — სიას
    const links = () => owner.eval(`(switchView('dashboard'), [...document.querySelectorAll('#view-dashboard [data-action="goto-view"][data-id^="reports"]')].map((a) => a.dataset.id))`);
    const go = (id) => owner.eval(`(() => { switchView('dashboard'); reportsView.gid = 'g3'; document.querySelector('#view-dashboard [data-action="goto-view"][data-id="${id}"]').click(); const m = reportsModel(); return { view, gid: reportsView.gid, sel: m.sel && m.sel.id, groups: m.groups.length }; })()`);
    const both = await links();
    assert.ok(both.includes('reports:g2') && both.includes('reports:'), both.join());
    assert.deepEqual(await go('reports:g2'), { view: 'reports', gid: 'g2', sel: 'g2', groups: all.groups });
    assert.equal((await go('reports:')).gid, '');
    await focus(['secretary']);
    assert.deepEqual([...new Set(await links())], ['reports:'], 'მდივანს, რომელიც ზედამხედველი არ არის, მხოლოდ „ანგარიშები“');
    await focus(['group:g2']);
    assert.deepEqual([...new Set(await links())], ['reports:g2'], 'ზედამხედველს მხოლოდ თავისი ჯგუფი');
    // მენიუ: ზედამხედველს „ჩემი ჯგუფი“, მდივანს „ანგარიშები“, ორივეს ორივე; მონიშნულია ის, რაც გახსნილია
    const nav = () => owner.eval(`[...document.querySelectorAll('#sideNav .nav-mygroup, #sideNav .nav-reports')].filter((li) => !li.hidden).map((li) => li.innerText.trim() + (li.querySelector('.active') ? ' *' : ''))`);
    const press = (sel) => owner.eval(`(document.querySelector('#sideNav ${sel} button').click(), true)`);
    await owner.eval(`(switchView('dashboard'), true)`);
    assert.deepEqual(await nav(), ['ჩემი ჯგუფი']);
    await press('.nav-mygroup');
    assert.equal(await owner.eval(`view`), 'reports');
    assert.deepEqual(await nav(), ['ჩემი ჯგუფი *']);
    await focus(['secretary']);
    assert.deepEqual(await nav(), ['ანგარიშები *']);
    await focus(['group:g1', 'secretary']);
    await press('.nav-mygroup');
    assert.deepEqual(await nav(), ['ჩემი ჯგუფი *', 'ანგარიშები']);
    assert.equal(await owner.eval(`reportsModel().sel.id`), 'g1');
    await owner.eval(`(reportsView.month = Ubnebi.reports.shiftMonth(reportsView.month, -1), true)`);
    const shown = await owner.eval(`reportsView.month`);
    await press('.nav-reports');
    assert.deepEqual(await nav(), ['ჩემი ჯგუფი', 'ანგარიშები *']);
    assert.notEqual(await owner.eval(`reportsModel().sel.id`), 'g1', '„ანგარიშები“ სხვისი ჯგუფით იწყება');
    assert.equal(await owner.eval(`reportsView.month`), shown, 'მენიუ თვეს არ ცვლის');
    await owner.eval(`(document.querySelector('#view-reports .rep-open[data-id=g1]').click(), true)`);
    assert.deepEqual(await nav(), ['ჩემი ჯგუფი *', 'ანგარიშები'], 'სიიდან გახსნილიც');
    assert.equal(await owner.eval(`AppShell.read().mine`), 1, 'სხვა გვერდების მენიუსთვის');
    await owner.eval(`(reportsView.month = Ubnebi.reports.defaultMonth(), true)`);
    await focus(['group:g1', 'group:g2']);
    assert.deepEqual(await nav(), ['ჩემი ჯგუფები *']);
    await focus(['group:g2']);
    await owner.eval(`(setFocusMode('all'), true)`);
    assert.deepEqual(await nav(), ['ანგარიშები *'], 'მთელ კრებაზე ერთი პუნქტი');
    assert.equal((await page()).groups, all.groups, 'მთელი კრება');
    await focus([]);
    await owner.eval(`(setFocusMode('all'), runSync('push').then(() => true))`);
  });

  it('R6 Excel-ის რეჟიმი: ზედამხედველის ცხრილი სახელებით ნაწილდება (სხვა რიგით, „გვარი სახელი“), უცნობი სახელი ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await resp.eval(`(reportsView.month = Ubnebi.reports.shiftMonth(${JSON.stringify(month)}, -1), renderReports(), true)`);
    await resp.eval(`(document.querySelector('.sd-menu').open = true)`);
    await resp.clickEl('[data-action="rep-sheet"]');
    await resp.waitFor(`document.querySelector('#repSheetForm .sheet tbody tr')`, { message: 'ცხრილი გაიხსნა' });
    const tsv = ['სახელი\tიმსახურა\tდამხმარე პიონერი\tშესწავლები\tსაათები\tშენიშვნა', 'ცერცვაძე ლევან\tდიახ\t✓\t1\t30\t', 'უცნობი კაცი\tდიახ\t\t\t\t', 'ბერიძე ნინო\t\t\t3\t70\tკარგი თვე', 'გელა კაპანაძე\tარა\t\t\t\t'].join('\n');
    await resp.eval(`(() => {
      const sel = document.querySelector('#repSheetForm td[data-c="3"] select');
      sel.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', ${JSON.stringify(tsv)});
      sel.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      return true;
    })()`);
    await resp.waitFor(`/3/.test(document.querySelector('#repSheetSummary').textContent)`, { message: 'სამი სტრიქონი შეიცვლება' });
    assert.match(await resp.eval(`document.querySelector('#repSheetSummary').textContent`), /უცნობი კაცი/);
    await resp.clickEl('#repSheetSubmit');
    await resp.waitFor(`!document.querySelector('#repSheetForm')`, { message: 'შეინახა' });
    const m = await resp.eval(`reportsView.month`);
    const docs = await groupDocs(resp);
    const all = docs.flatMap((d) => d.entries.filter((x) => x.month === m).map((x) => ({ ...x, name: d.members.find((mm) => mm.id === x.memberId).name })));
    const of = (n) => (({ shared, kind, studies, hours, note }) => ({ shared, kind, studies, hours, note }))(all.find((x) => x.name === n));
    assert.deepEqual(of('ლევან ცერცვაძე'), { shared: true, kind: 'ap', studies: 1, hours: 30, note: '' });
    assert.deepEqual(of('ნინო ბერიძე'), { shared: true, kind: 'rp', studies: 3, hours: 70, note: 'კარგი თვე' });
    assert.deepEqual(of('გელა კაპანაძე'), { shared: false, kind: 'p', studies: null, hours: null, note: '' });
    assert.equal(all.length, 3);
  });

  it('R6b ღია ცხრილი: სხვისი ცვლილება არ იკარგება, ერთსა და იმავე უჯრაზე გვეკითხება; ტაბის გადართვა ცვლილებას ინახავს', async (t) => {
    if (skip) return t.skip(skip);
    const m = await resp.eval(`reportsView.month`);
    await repSync(resp);
    await repSync(owner);
    const byOwner = (name, body) =>
      owner.eval(`(async () => { const g = ReportsStore.groups().find((x) => x.doc.members.some((y) => y.name === ${JSON.stringify(name)})); const id = g.doc.members.find((y) => y.name === ${JSON.stringify(name)}).id; await ReportsStore.mutate(g.id, (d) => { Ubnebi.reports.setEntry(d, ${JSON.stringify(m)}, id, ${JSON.stringify(body)}); }); return true; })()`);
    const cell = (name, col, v) =>
      resp.eval(`(() => { const tr = [...document.querySelectorAll('#repSheetForm tbody tr')].find((x) => x.querySelector('[data-col=name]').value === ${JSON.stringify(name)}); const i = tr.querySelector('[data-col=${col}]'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const tab = (g) => resp.clickEl(`#repSheetTabs [data-group="${g}"]`);
    const entry = async (name) => {
      const d = (await groupDocs(resp)).find((x) => x.members.some((y) => y.name === name));
      const e = d.entries.find((x) => x.month === m && x.memberId === d.members.find((y) => y.name === name).id);
      return [e.hours, e.studies, e.note];
    };
    await resp.eval(`(reportsSheetForm(), true)`);
    await resp.waitFor(`document.querySelectorAll('#repSheetTabs .subtab').length > 2`, { message: 'ტაბები' });
    await tab('g1');
    await cell('ნინო ბერიძე', 'note', 'ჩემი');
    await tab('g2');
    assert.equal(await resp.eval(`[...document.querySelectorAll('#repSheetForm [data-col=name]')].some((x) => x.value === 'ნინო ბერიძე')`), false);
    await cell('ლევან ცერცვაძე', 'done', '33');
    await resp.waitFor(`/2/.test(document.querySelector('#repSheetSummary').textContent)`, { message: 'ორივე ტაბის ცვლილება ითვლება' });
    // ამასობაში მფლობელი: ნინოს სხვა უჯრა, ლევანის იგივე უჯრა
    await byOwner('ნინო ბერიძე', { hours: 71 });
    await byOwner('ლევან ცერცვაძე', { hours: 40 });
    await repSync(owner);
    await repSync(resp);
    await resp.clickEl('#repSheetSubmit');
    await resp.waitFor(`/სხვამ ჩაწერა: 40/.test(document.querySelector('#repSheetForm').textContent)`, { message: 'დამთხვევა ჩანს' });
    assert.deepEqual(await entry('ნინო ბერიძე'), [71, 3, 'ჩემი'], 'ორივეს ცვლილება დარჩა');
    assert.equal((await entry('ლევან ცერცვაძე'))[0], 40, 'სხვისი ჯერ არ გადაიფარა');
    await resp.clickEl('#repSheetSubmit');
    await resp.waitFor(`!document.querySelector('#repSheetForm')`, { message: 'მეორედ შეინახა' });
    assert.equal((await entry('ლევან ცერცვაძე'))[0], 33);
  });

  it('R7 მაუწყებლები ცხრილად: ჩასმული ტელეფონების სვეტი ინახება მხოლოდ შეცვლილ სტრიქონებში', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(switchView('members'), true)`);
    await owner.clickEl('#view-members .send-menu summary');
    await owner.clickEl('[data-action="member-sheet"]');
    await owner.waitFor(`document.querySelector('#memberSheetForm .sheet tbody tr')`, { message: 'ცხრილი გაიხსნა' });
    const before = await owner.eval(`state.members.map((m) => m.name).sort((a, b) => a.localeCompare(b))`);
    await owner.eval(`(() => {
      const inp = document.querySelector('#memberSheetForm tbody tr td[data-c="1"] input');
      inp.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', ${JSON.stringify('599 00 00 01\n599000002')});
      inp.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      return true;
    })()`);
    await owner.waitFor(`!document.querySelector('#memberSheetSubmit').disabled`, { message: 'შენახვა ჩაირთო' });
    assert.match(await owner.eval(`document.querySelector('#importSummary').textContent`), /2/);
    await owner.clickEl('#memberSheetSubmit');
    await owner.waitFor(`!document.querySelector('#memberSheetForm')`, { message: 'შეინახა' });
    const phones = await owner.eval(`Object.fromEntries(state.members.map((m) => [m.name, m.phone || '']))`);
    assert.equal(phones[before[0]], '599 00 00 01');
    assert.equal(phones[before[1]], '599 00 00 02');
  });

  it('R8 ჯგუფის ზედამხედველი: მოწვევა მხოლოდ ერთ ჯგუფზე — უფლება მხოლოდ იმ ჯგუფის ფაილზე, ბმულში მხოლოდ ის', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(switchView('reports'), reportsView.people = null, reportsActions['rep-access'](), true)`);
    await owner.waitFor(`document.querySelector('#repInviteGroup') && reportsView.people`, { message: 'მოწვევის ფორმა ჯგუფის არჩევით' });
    assert.ok((await env.readJson(indexFile())).full.includes('u-' + REP), 'ყველა ჯგუფზე მოწვეული სარჩევშია აღნიშნული');
    await owner.eval(`(() => { const s = document.querySelector('#repInviteGroup'); s.value = 'g1'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const one = await owner.eval(`document.querySelector('#repLink').value`);
    assert.match(one, /[?&]g=1(&|$)/);
    assert.equal(new URL(one).searchParams.get('f'), groupFile('g1').id, 'ბმულში მხოლოდ g1-ის ფაილია');
    await owner.fill('#repInviteForm input[name=email]', OVERSEER);
    await owner.clickEl('#repInviteForm button[type=submit]');
    await until(() => indexFile().permissions.some((p) => p.emailAddress === OVERSEER), 'უფლება სარჩევზე');
    const who = (f) => Array.from(f.permissions, (p) => `${p.emailAddress}:${p.role}`).sort();
    assert.deepEqual(who(indexFile()), [`${OVERSEER}:reader`, `${REP}:reader`]);
    assert.deepEqual(who(groupFile('g1')), [`${OVERSEER}:writer`, `${REP}:writer`]);
    for (const id of ['g2', 'g3', '_none']) assert.deepEqual(who(groupFile(id)), [`${REP}:writer`], id + ' ზედამხედველს არ ეძლევა');
    assert.equal(env.FD.log.filter((l) => l.includes('email → ' + OVERSEER) && l.includes('g=1')).length, 1, 'ერთი წერილი, ერთი ჯგუფის ბმულით');
    await owner.waitFor(`[...document.querySelectorAll('#repAccess .link-block__item')].some((li) => li.textContent.includes(${JSON.stringify(OVERSEER)}) && li.textContent.includes('ჯგუფი 1') && !li.textContent.includes('ჯგუფი 2'))`, { message: 'სიაში ჩანს, რომელ ჯგუფზეა' });
    await until(async () => JSON.stringify((await env.readJson(indexFile())).full) === JSON.stringify(['u-' + REP]), 'სარჩევში ყველა ჯგუფზე მხოლოდ პასუხისმგებელია');
    await owner.eval(`(closeModal(true), true)`);
    link = one;
  });

  it('R9 ზედამხედველი ბმულით შედის: ხედავს და ავსებს მხოლოდ თავის ჯგუფს, სხვა ჯგუფის ფაილს Drive არ აძლევს', async (t) => {
    if (skip) return t.skip(skip);
    const ov = (overseer = await env.person(OVERSEER));
    await ov.goto(link);
    await ov.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`, { message: 'საწყისი ეკრანი მოწვევით' });
    assert.equal(await ov.eval(`location.search`), '');
    await ov.clickEl('#wcLogin');
    await ov.waitFor(`document.querySelector('#wcAccept')`, { message: 'გახსნის ღილაკი' });
    await ov.clickEl('#wcAccept');
    await ov.waitFor(`LocalStore.meta.reports && reportsView.loaded && view === 'reports' && document.querySelector('#welcome').hidden && document.querySelectorAll('#view-reports .rep-group').length === 1`, { message: 'ერთი ჯგუფი გაიხსნა' });
    assert.deepEqual(await ov.eval(`ReportsStore.groups().map((g) => g.id)`), ['g1']);
    assert.deepEqual(await ov.eval(`ReportsStore.state.needPick`), [], 'სხვა ჯგუფების ფაილებს არ ითხოვს');
    assert.equal(await ov.eval(`!!document.querySelector('#view-reports .notification--warning')`), false, 'გაფრთხილება არ ჩანს');
    const status = (id) => ov.eval(`Drive.ensureToken().then(() => fetch('https://www.googleapis.com/drive/v3/files/${id}?alt=media', { headers: { Authorization: 'Bearer ' + Drive.state.token } })).then((r) => r.status)`);
    assert.equal(await status(groupFile('g1').id), 200);
    assert.equal(await status(groupFile('g2').id), 404);
    assert.equal(await status(env.byName('db.json')[0].id), 404);

    await ov.eval(`(reportsView.month = ${JSON.stringify(month)}, renderReports(), true)`);
    await setField(ov, 'ნინო ბერიძე', 'note', 'ზედამხედველისგან');
    await ov.waitFor(`ReportsStore.groups()[0].doc.entries.some((e) => e.note === 'ზედამხედველისგან')`, { message: 'ჩანაწერი' });
    await repSync(ov); // ჩანაწერი შეიძლება ავტომატურმა გაგზავნამ უკვე წაიღო: მოწმდება, რა დევს Drive-ზე
    assert.ok((await env.readJson(groupFile('g1'))).entries.some((e) => e.note === 'ზედამხედველისგან'));
    // გადატვირთვის შემდეგაც მხოლოდ თავისი ჯგუფი
    await ov.goto(env.base + '/');
    await ov.waitFor(`window.LocalStore && LocalStore.meta.reports && reportsView.loaded && view === 'dashboard' && document.querySelectorAll('.dash-mine .focus-block').length === 1`, { message: 'გადატვირთვის შემდეგ დაფაზე თავისი ჯგუფია' });
    await ov.eval(`(switchView('reports'), true)`);
    await ov.waitFor(`document.querySelector('.rep-group')`);
    await repSync(ov);
    assert.deepEqual(await ov.eval(`ReportsStore.groups().map((g) => g.id)`), ['g1']);
  });

  it('R9-2 ახალი მოწყობილობა ბმულის გარეშე: თავისი ფაილი საქაღალდის გარეშე იხსნება, არჩევას არ ითხოვს', async (t) => {
    if (skip) return t.skip(skip);
    for (const [who, groups] of [[OVERSEER, ['g1']], [REP, null]]) {
      const p = await env.person(who);
      await p.clickEl('#wcLogin');
      await p.waitFor(`LocalStore.meta.reports && reportsView.loaded && document.querySelector('#welcome').hidden`, { message: `${who}: ანგარიშები გაიხსნა` });
      assert.equal(await p.eval(`__pickerOpened`), 0);
      if (groups) assert.deepEqual(await p.eval(`ReportsStore.groups().map((g) => g.id)`), groups);
      else assert.ok((await p.eval(`ReportsStore.groups().length`)) > 1, 'ყველა ჯგუფზე მოწვეულს ყველა უჩანს');
      assert.equal(await p.eval(`Array.isArray(LocalStore.meta.reports.only)`), !!groups);
    }
  });

  it('R9-3 ბმული დაკარგა და არსად გაუხსნია: ირჩევს reports.json-ს, მერე თავის ჯგუფს', async (t) => {
    if (skip) return t.skip(skip);
    for (const [who, turn] of [['first-file@e2e.test', false], ['first-group@e2e.test', true]]) {
    const idx = indexFile();
    const mine = groupFile('g1');
    const perm = { id: 'p-first', type: 'user', emailAddress: who };
    const before = [idx, mine].map((f) => [...f.permissions]);
    idx.permissions.push({ ...perm, role: 'reader' });
    mine.permissions.push({ ...perm, role: 'writer' });
    // ორივე რიგი: ჯერ სარჩევი ან ჯერ ჯგუფის ფაილი (ტელეფონზე თითო ირჩევა)
    const p = await env.person(who);
    await p.clickEl('#wcLogin');
    await p.waitFor(`document.querySelector('#wcFile')`, { message: 'ფაილის არჩევის ღილაკი' });
    await p.eval(`(window.__picks = ${JSON.stringify(turn ? [[env.doc(mine)], [env.doc(idx)]] : [[env.doc(idx)], [env.doc(mine)]])}, true)`);
    await p.clickEl('#wcFile');
    await p.waitFor(`LocalStore.meta.reports && reportsView.loaded && view === 'reports' && document.querySelector('#welcome').hidden`, { message: 'ანგარიშები გაიხსნა' });
    assert.equal(await p.eval(`__pickerOpened`), 2);
    assert.deepEqual(await p.eval(`ReportsStore.groups().map((g) => g.id)`), ['g1']);
    assert.deepEqual(p.consoleErrors.filter((x) => !/Failed to load|net::/.test(x)), []);
    [idx, mine].forEach((f, i) => f.permissions.splice(0, f.permissions.length, ...before[i]));
    }
  });

  it('R9-4 მხოლოდ სარჩევი აქვს არჩეული: თავისით არაფერი იხსნება, ჯგუფის ფაილის არჩევის მერე კი იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    const who = 'half@e2e.test';
    const idx = indexFile();
    const mine = groupFile('g1');
    const perm = { id: 'p-half', type: 'user', emailAddress: who };
    const before = [idx, mine].map((f) => [...f.permissions]);
    idx.permissions.push({ ...perm, role: 'reader' });
    mine.permissions.push({ ...perm, role: 'writer' });
    const p = await env.person(who);
    await p.clickEl('#wcLogin');
    await p.waitFor(`document.querySelector('#wcFile')`, { message: 'ფაილის არჩევის ღილაკი' });
    // სარჩევი აირჩია, ჯგუფის ფაილზე ფანჯარა დახურა
    await p.eval(`(window.__picks = ${JSON.stringify([[env.doc(idx)]])}, true)`);
    await p.clickEl('#wcFile');
    await p.waitFor(`__pickerOpened === 2 && !welcome.busy`, { message: 'მეორე ფანჯარა დაიხურა' });
    assert.equal(await p.eval(`!!LocalStore.meta.reports`), false);
    // თავიდან გახსნა: სარჩევი ჩანს, ჯგუფი არა — თავისით არ იხსნება
    await p.eval(`((welcome.list = null), loadWelcomeList()).then(() => true)`);
    assert.equal(await p.eval(`welcome.side.partial === true && !document.querySelector('#welcome').hidden && !LocalStore.meta.reports`), true);
    await p.eval(`(window.__picks = ${JSON.stringify([[env.doc(mine)]])}, true)`);
    await p.clickEl('#wcFile');
    await p.waitFor(`LocalStore.meta.reports && reportsView.loaded && view === 'reports' && document.querySelector('#welcome').hidden`, { message: 'ანგარიშები გაიხსნა' });
    assert.deepEqual(await p.eval(`ReportsStore.groups().map((g) => g.id)`), ['g1']);
    // პარამეტრებში სხვა მოწვევის გახსნა აქვს, მენიუში „პროექტი“ არ უჩანს
    await p.eval(`(switchView('settings'), true)`);
    await p.waitFor(`document.querySelector('#btnAddSide')`, { message: 'სხვა მოწვევის ღილაკი' });
    assert.equal(await p.eval(`getComputedStyle(document.querySelector('.side-nav__group[data-group="project"]')).display`), 'none');
    [idx, mine].forEach((f, i) => f.permissions.splice(0, f.permissions.length, ...before[i]));
  });

  it('R9-5 iPhone: ფაილები Google-ის სრულ გვერდზე ირჩევა და დაბრუნების მერე ანგარიშები თავისით იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    const who = 'full-page@e2e.test';
    const idx = indexFile();
    const mine = groupFile('g1');
    const perm = { id: 'p-full', type: 'user', emailAddress: who };
    const before = [idx, mine].map((f) => [...f.permissions]);
    idx.permissions.push({ ...perm, role: 'reader' });
    mine.permissions.push({ ...perm, role: 'writer' });
    const p = await env.person(who);
    await p.clickEl('#wcLogin');
    await p.waitFor(`document.querySelector('#wcFile')`, { message: 'ფაილის არჩევის ღილაკი' });
    // წასვლა: ჩაშენებული ფანჯარა არ იხსნება, მისამართი Google-ის გვერდისაა
    await p.eval(`(localStorage.setItem('ubnebi.pickFull', '1'), (window.__pickGoTo = (u) => (window.__went = u)), true)`);
    await p.clickEl('#wcFile');
    await p.waitFor(`window.__went`, { message: 'Google-ის გვერდზე გადასვლა' });
    const went = new URL(await p.eval(`__went`));
    assert.equal(went.origin + went.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(went.searchParams.get('response_type'), 'token');
    assert.equal(went.searchParams.get('trigger_onepick'), 'true');
    assert.equal(went.searchParams.get('redirect_uri'), env.base + '/');
    assert.equal(went.searchParams.get('login_hint'), who);
    assert.equal(await p.eval(`__pickerOpened`), 0);
    const go = await p.eval(`JSON.parse(localStorage.getItem('ubnebi.pickGo'))`);
    assert.equal(go.state, went.searchParams.get('state'));
    assert.equal(go.resume, '#wcFile');
    // დაბრუნება: ორივე ფაილი არჩეულია
    const token = `fake-${who}-1`;
    await p.eval(`fetch('https://www.googleapis.com/__picked?ids=${idx.id},${mine.id}', { headers: { Authorization: 'Bearer ${token}' } }).then(() => true)`);
    const hash = new URLSearchParams({ state: go.state, access_token: token, expires_in: '3599', scope: 'https://www.googleapis.com/auth/drive.file', picked_file_ids: `${idx.id},${mine.id}` });
    await p.goto(`${env.base}/?x=1#${hash}`);
    await p.waitFor(`window.LocalStore && LocalStore.meta.reports && reportsView.loaded && document.querySelector('#welcome').hidden`, { message: 'ანგარიშები თავისით გაიხსნა' });
    assert.equal(await p.eval(`location.hash`), '', 'ტოკენი მისამართში არ რჩება');
    assert.equal(await p.eval(`localStorage.getItem('ubnebi.pickGo')`), null);
    assert.deepEqual(await p.eval(`ReportsStore.groups().map((g) => g.id)`), ['g1']);
    // „ცხრილებში“ სტენდი ანგარიშების ფაილიდან ჩანს მაშინაც, როცა მოწყობილობაზე ცარიელი ან მიუწვდომელი stand.json-იც გახსნილია
    const shown = await p.eval(`(() => {
      const index = ReportsStore.index.doc;
      const keep = [index.board, LocalStore.meta.stand];
      const ids = () => schedItems('stand').map((x) => x.key);
      index.board = Ubnebi.board.fromStand([{ id: 'ap-2027-01-01', from: '2027-01-01', to: '2027-01-31', at: '2027-01-01T10:00:00.000Z', updatedAt: '2027-01-01T10:00:00.000Z', by: '', members: [], slots: [{ id: 's1', date: '2027-01-05', from: '10:00', to: '12:00', who: 'any', count: 2, memberIds: [] }] }], 5, () => '');
      const out = { alone: ids() };
      LocalStore.meta.stand = { fileId: 'own-empty', name: '', only: true };
      out.empty = ids();
      StandStore.state.noAccess = true;
      out.lost = ids();
      StandStore.state.noAccess = false;
      index.board = keep[0];
      LocalStore.meta.stand = keep[1];
      return out;
    })()`);
    assert.deepEqual(shown, { alone: ['ap-2027-01-01'], empty: ['ap-2027-01-01'], lost: ['ap-2027-01-01'] });
    // სხვისი პასუხი (state არ ემთხვევა) არ მიიღება
    const q = await env.person('stranger@e2e.test');
    await q.eval(`(localStorage.setItem('ubnebi.pickGo', JSON.stringify({ state: 'aaaa', at: Date.now(), resume: '' })), true)`);
    await q.goto(`${env.base}/?x=2#${new URLSearchParams({ state: 'bbbb', access_token: 'fake-stranger@e2e.test-1', expires_in: '3599', scope: 'https://www.googleapis.com/auth/drive.file', picked_file_ids: idx.id })}`);
    await q.waitFor(`window.Drive && document.querySelector('#wcLogin')`, { message: 'შესვლა ისევ საჭიროა' });
    assert.equal(await q.eval(`Drive.signedIn()`), false);
    assert.equal(await q.eval(`location.hash`), '');
    [idx, mine].forEach((f, i) => f.permissions.splice(0, f.permissions.length, ...before[i]));
  });

  it('R9a რიგი: ზედამხედველი თავში, მერე ძმები და დები; ანბანი მენიუდან', async (t) => {
    if (skip) return t.skip(skip);
    const names = (p) => p.eval(`reportsModel().groups.find((g) => g.id === 'g1').rows.map((r) => r.name)`);
    assert.deepEqual(await names(overseer), ['გელა კაპანაძე', 'ნინო ბერიძე']);
    await owner.eval(`(async () => {
      const id = (n) => state.members.find((m) => m.name === n).id;
      await api('PUT', '/api/members/' + id('ნინო ბერიძე'), { gender: 'f' });
      await api('POST', '/api/members', { name: 'ჰამლეტ ძმაძე', gender: 'm', groupId: 'g1' });
      await api('POST', '/api/members', { name: 'შალვა ზედამხედველი', gender: 'm', groupId: 'g1' });
      await refresh();
      await api('PUT', '/api/settings', { groups: state.settings.groups.map((g) => (g.id === 'g1' ? { ...g, overseerId: id('შალვა ზედამხედველი') } : g)) });
      await refresh();
      await ReportsStore.refresh();
      return true;
    })()`);
    await repSync(owner);
    await repSync(overseer);
    const want = ['შალვა ზედამხედველი', 'ჰამლეტ ძმაძე', 'ნინო ბერიძე', 'გელა კაპანაძე']; // გელა სხვა ჯგუფშია გადასული: ბოლოშია
    assert.deepEqual(await names(owner), want);
    assert.deepEqual(await names(overseer), want, 'ზედამხედველის მოწყობილობაზეც');
    assert.match(await overseer.eval(`document.querySelector('.rep-table tbody tr').textContent`), /შალვა.*ზედამხედველი/);
    await overseer.eval(`(actions['rep-order'](), true)`);
    assert.deepEqual(await names(overseer), ['გელა კაპანაძე', 'ნინო ბერიძე', 'შალვა ზედამხედველი', 'ჰამლეტ ძმაძე']);
    await overseer.eval(`(actions['rep-order'](), true)`);
    // დანარჩენი ტესტებისთვის ჯგუფი ისევ ორკაციანია
    await owner.eval(`(async () => { await api('PUT', '/api/settings', { groups: state.settings.groups.map(({ overseerId, ...g }) => g) }); for (const n of ['შალვა ზედამხედველი', 'ჰამლეტ ძმაძე']) await api('DELETE', '/api/members/' + state.members.find((m) => m.name === n).id); await refresh(); await ReportsStore.refresh(); return true; })()`);
    await repSync(owner);
    await repSync(overseer);
  });

  it('R9b გაგზავნა: მდივანს მანამდე არაფერი უჩანს; გაგზავნილი იკეტება; შესწორება თავიდან გაგზავნის შემდეგ ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    const o = overseer;
    await owner.eval(`(setFocusMode('all'), localStorage.removeItem('ubnebi.repFill'), reportsView.month = ${JSON.stringify(month)}, switchView('reports'), renderReports(), true)`);
    const card = () => owner.eval(`(() => { reportsView.gid = 'g1'; renderReports(); return document.querySelector('#view-reports .rep-item[data-id=g1]').innerText + document.querySelector('#view-reports .rep-group').innerText; })()`);
    const total = () => owner.eval(`reportsModel().sum.pioneers.hours`);
    await repSync(o);
    await repSync(owner);
    await owner.eval(`(renderReports(), true)`);
    assert.match(await card(), /ჯერ არ გაუგზავნია/);
    assert.doesNotMatch(await card(), /ნინო/);
    assert.equal(await total(), 0);
    // Excel: ყველა ჯგუფი გვერდიგვერდ; გაუგზავნელის სახელები წერია, საათები — არა
    const sheet = (p) =>
      p.eval(`(async () => {
        const build = Ubnebi.xlsx.build, click = HTMLAnchorElement.prototype.click;
        let got = null, file = '';
        Ubnebi.xlsx.build = (sheets) => ((got = sheets[0]), build(sheets));
        HTMLAnchorElement.prototype.click = function () { file = this.download; };
        try { await actions['rep-xlsx'](); } finally { Ubnebi.xlsx.build = build; HTMLAnchorElement.prototype.click = click; }
        return { file, heads: got.rows[1].map((c) => c.v).filter(Boolean), cells: got.rows.slice(3).map((r) => r.map((c) => (c ? c.v : ''))) };
      })()`);
    const before = await sheet(owner);
    assert.match(before.file, /\.xlsx$/);
    assert.ok(before.heads.length > 1 && /ჯერ არ გაუგზავნია/.test(before.heads[0]), before.heads.join(' | '));
    assert.equal(before.cells.find((r) => r[0] === 'ნინო ბერიძე')[1], '');

    await o.eval(`(reportsView.month = ${JSON.stringify(month)}, switchView('reports'), renderReports(), true)`);
    await setField(o, 'ნინო ბერიძე', 'done', 52);
    await setField(o, 'გელა კაპანაძე', 'done', 'yes');
    await o.waitFor(`reportsModel().groups[0].rows.every((r) => r.done)`, { message: 'ორივემ ჩააბარა' });
    await o.clickEl('[data-action="rep-send"]');
    await o.waitFor(`document.querySelector('.rep-send--sent')`, { message: 'გაიგზავნა' });
    assert.equal(await o.eval(`document.querySelectorAll('#view-reports .rep-table [data-f]').length`), 0, 'ჩაკეტილია');
    await repSync(o);
    await repSync(owner);
    await owner.waitFor(`reportsModel().sum.pioneers.hours === 52`, { message: 'მდივანთან გამოჩნდა' });
    assert.match(await card(), /გაგზავნილია/);
    const after = await sheet(owner);
    assert.doesNotMatch(after.heads[0], /ჯერ არ გაუგზავნია/);
    assert.equal(after.cells.find((r) => r[0] === 'ნინო ბერიძე')[1], 52);
    assert.equal(after.cells.find((r) => r[0] === 'ჯამი')[1], 52);
    assert.equal(after.cells.find((r) => r[0] === 'პიონერები')[2], 52);
    assert.equal(before.cells.find((r) => r[0] === 'ჯამი')[1], '');

    await o.clickEl('[data-action="rep-edit"]');
    await o.waitFor(`document.querySelector('.rep-send--edit')`, { message: 'სწორდება' });
    await setField(o, 'ნინო ბერიძე', 'done', 55);
    await o.waitFor(`reportsModel().sum.pioneers.hours === 55`, { message: 'თავისთან შეიცვალა' });
    await repSync(o);
    await repSync(owner);
    assert.equal(await total(), 52, 'მდივანს წინა უჩანს');
    await o.clickEl('[data-action="rep-send"]');
    await o.waitFor(`document.querySelector('.rep-send--sent')`, { message: 'თავიდან გაიგზავნა' });
    await repSync(o);
    await repSync(owner);
    await owner.waitFor(`document.querySelector('.rep-changes')`, { message: 'შესწორება ჩანს' });
    assert.match(await owner.eval(`document.querySelector('.rep-changes').innerText`), /ნინო ბერიძე: 52 სთ → 55 სთ/);
    assert.equal(await total(), 55);
    await owner.clickEl('[data-action="rep-seen"]');
    await owner.waitFor(`!document.querySelector('.rep-changes')`, { message: 'ნანახია' });

    // მდივანი სხვა ჯგუფს თვითონ ავსებს და გაგზავნილად ნიშნავს
    await owner.clickEl('.rep-item[data-id="g2"] .rep-open');
    await owner.waitFor(`document.querySelector('[data-action="rep-fill"][data-id="g2"]')`, { message: 'g2 გაიხსნა' });
    await owner.clickEl('[data-action="rep-fill"][data-id="g2"]');
    await owner.waitFor(`document.querySelector('#cfYes')`, { message: 'უკვე დაწყებულია — გაფრთხილება' });
    await owner.clickEl('#cfYes');
    await owner.waitFor(`document.querySelector('[data-action="rep-send"][data-id="g2"]')`, { message: 'მდივანი ავსებს' });
    await owner.clickEl('[data-action="rep-send"][data-id="g2"]');
    await owner.waitFor(`reportsModel().sum.aux.hours === 31`, { message: 'g2 ჯამში ჩაითვალა' });
    assert.equal(await owner.eval(`Ubnebi.reports.sentOf(ReportsStore.groups().find((g) => g.id === 'g2').doc, reportsView.month).by`), 'sec');
    // გაგზავნილი ჯგუფი, სადაც ვიღაცას არ ჩაუბარებია, დაფაზე „რიგზეა“ არ არის
    const tone = (p, call) => p.eval(`(() => { const R = Ubnebi.reports, was = R.defaultMonth; R.defaultMonth = () => reportsView.month; try { const b = ${call}; return { tone: b.tone, text: [b.lead, ...b.tasks.flatMap((x) => [x.lead, ...x.rows.map((r) => r.title + ' ' + r.meta)])].join(' | ') }; } finally { R.defaultMonth = was; } })()`);
    const full = await tone(owner, 'focusReportsBlock()');
    assert.doesNotMatch(full.text, /მაუწყებელს ჯერ არ ჩაუბარებია/);
    await owner.eval(`ReportsStore.mutate('g2', (d) => { const R = Ubnebi.reports, m = reportsView.month; R.startEdit(d, m); R.clearEntry(d, m, d.entries.find((e) => e.month === m && e.shared !== null).memberId); R.send(d, m, { by: 'sec' }); }).then(() => true)`);
    const part = await tone(owner, 'focusReportsBlock()');
    assert.notEqual(part.tone, 'ok');
    assert.match(part.text, /· 1 მაუწყებელს ჯერ არ ჩაუბარებია/);
    const mine = await tone(owner, `focusMyGroupBlock({ id: 'g2', name: 'ჯგუფი 2' })`);
    assert.notEqual(mine.tone, 'ok');
    assert.match(mine.text, /გაგზავნილია, 1 მაუწყებელს ჯერ არ ჩაუბარებია/);
    // გასწორების შუალედი მდივანთან არც „ჩაბარებულებში“ ჩანს
    await owner.eval(`(localStorage.removeItem('ubnebi.repFill'), ReportsStore.mutate('g2', (d) => { const R = Ubnebi.reports, m = reportsView.month; R.startEdit(d, m); R.setEntry(d, m, R.progress(d, m).missing[0].id, { shared: true }); }).then(() => true))`);
    assert.match((await tone(owner, 'focusReportsBlock()')).text, /· 1 მაუწყებელს ჯერ არ ჩაუბარებია/);
    assert.ok(await owner.eval(`(() => { const g = reportsModel().groups.find((x) => x.id === 'g2'); return g.total - g.done === 1 && !g.rows.some((r) => r.done); })()`), 'რაოდენობა სიას ემთხვევა');
    // „მე შევავსებ“ მხოლოდ იმ თვეზე მოქმედებს
    assert.deepEqual(await owner.eval(`(() => { const m = reportsView.month, n = Ubnebi.reports.shiftMonth(m, 1); repFillSet(m, ['g2']); return [repFills('g2', m), repFills('g2', n)]; })()`), [true, false]);
    // ღილაკზე დაჭერის შუაში გვერდი თავიდან არ იხატება, აშვების მერე — ხატავს
    await owner.eval(`(reportsView.gid = 'g2', renderReports(), true)`);
    assert.deepEqual(
      await owner.eval(`(async () => { const b = document.querySelector('.rep-yn [aria-checked=false][data-g="g2"]'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); reportsRepaint(true); const held = b.isConnected; b.click(); for (let i = 0; i < 30 && b.isConnected; i++) await new Promise((r) => setTimeout(r, 100)); return [held, b.isConnected]; })()`),
      [true, false]
    );
    await owner.eval(`ReportsStore.mutate('g2', (d) => Ubnebi.reports.cancelEdit(d, reportsView.month)).then(() => true)`);
    await repSync(owner);
    // მდივანი თვითონაც ზედამხედველია: თავისი შესწორება დაფაზე სიახლედ არ რჩება
    await owner.eval(`ReportsStore.mutate('g1', (d) => { const R = Ubnebi.reports, m = reportsView.month; R.startEdit(d, m); R.setEntry(d, m, d.entries.find((e) => e.month === m && e.hours).memberId, { hours: 56 }); R.send(d, m, { by: 'ov' }); }).then(() => true)`);
    assert.match((await tone(owner, 'focusReportsBlock()')).text, /გასწორდა/);
    assert.doesNotMatch((await tone(owner, '((was) => { focusMyGroups = () => [{ id: "g1" }]; try { return focusReportsBlock(); } finally { focusMyGroups = was; } })(focusMyGroups)')).text, /გასწორდა/);
    await owner.eval(`ReportsStore.mutate('g1', (d) => Ubnebi.reports.markSeen(d, reportsView.month)).then(() => true)`);
    await repSync(owner);
  });

  it('R9c მდივანი გაგზავნილს ასწორებს: ზედამხედველი ხედავს, რომ სწორდება და მერე — რა შეიცვალა', async (t) => {
    if (skip) return t.skip(skip);
    const o = overseer;
    const hours = (p) => p.eval(`reportsModel().groups.find((g) => g.id === 'g1').rows.find((r) => r.name === 'ნინო ბერიძე').doneText`);
    await owner.eval(`(localStorage.removeItem('ubnebi.repFill'), reportsView.gid = 'g1', reportsView.month = ${JSON.stringify(month)}, switchView('reports'), renderReports(), true)`);
    await repSync(o);
    await repSync(owner);
    const was = await hours(o);
    await owner.clickEl('[data-action="rep-edit"][data-id="g1"]');
    await owner.waitFor(`document.querySelector('[data-action="rep-send"][data-id="g1"]')`, { message: 'მდივანი ასწორებს' });
    await setField(owner, 'ნინო ბერიძე', 'done', 60);
    await owner.waitFor(`reportsModel().groups.find((g) => g.id === 'g1').rows.some((r) => r.doneText === '60')`, { message: 'ჩაიწერა' });
    await repSync(owner);
    await repSync(o);
    await o.eval(`(renderReports(), true)`);
    assert.equal(await hours(o), was, 'ზედამხედველს ჯერ წინა უჩანს');
    assert.match(await o.eval(`document.querySelector('.rep-send').innerText`), /მდივანი ახლა ასწორებს/);
    assert.equal(await o.eval(`document.querySelectorAll('#view-reports .rep-table [data-f]').length`), 0, 'ორივე ერთად არ ასწორებს');
    await o.clickEl('[data-action="rep-edit"]');
    await o.waitFor(`document.querySelector('#cfYes')`, { message: 'გაფრთხილება: მდივანი ასწორებს' });
    await o.clickEl('#cfNo');

    await owner.clickEl('[data-action="rep-send"][data-id="g1"]');
    await owner.waitFor(`!document.querySelector('[data-action="rep-send"][data-id="g1"]')`, { message: 'თავიდან გაიგზავნა' });
    assert.equal(await owner.eval(`document.querySelectorAll('.rep-changes').length`), 0, 'თავისი შესწორება მდივანს სიახლედ არ უჩანს');
    await repSync(owner);
    await repSync(o);
    await o.eval(`(renderReports(), true)`);
    const text = await o.eval(`document.querySelector('.rep-changes').innerText`);
    assert.match(text, /მდივანმა ანგარიში გაასწორა/);
    assert.ok(text.includes(`ნინო ბერიძე: ${was} სთ → 60 სთ`), text);
    assert.match(await o.eval(`document.querySelector('.rep-send').innerText`), /გაგზავნა მდივანმა/);
    assert.equal(await hours(o), '60');
    await o.clickEl('[data-action="rep-seen"]');
    await o.waitFor(`!document.querySelector('.rep-changes')`, { message: 'ზედამხედველმა ნახა' });
    await repSync(o);
    await repSync(owner);
  });

  it('R9e გაუხსნელი ჯგუფი ჯამში და დაფაზე აკლია — „ყველაფერი გაგზავნილია“ არ წერია', async (t) => {
    if (skip) return t.skip(skip);
    const r = await owner.eval(`(() => {
      reportsView.month = Ubnebi.reports.SEND_FROM;
      const g = ReportsStore.groups().find((x) => x.id === 'g2');
      const read = () => ({ total: (reportsModel().sending || {}).total, block: focusReportsBlock([]) });
      const before = read();
      const old = ReportsStore.state.needPick;
      ReportsStore.state.needPick = [g.fileId];
      const members = g.doc.members.length;
      const after = read();
      ReportsStore.state.needPick = old;
      return JSON.parse(JSON.stringify({ before, after, members }));
    })()`);
    assert.ok(r.members > 0);
    assert.equal(r.after.total, r.before.total, 'ჯგუფი ჯამიდან არ ქრება');
    const text = JSON.stringify(r.after.block);
    assert.match(text, /1 ჯგუფის ანგარიში ამ მოწყობილობაზე ჯერ არ გახსნილა/);
    assert.equal(r.after.block.tone, 'warn');
  });

  it('R10 ახალი ჯგუფი ეძლევა მხოლოდ ყველა ჯგუფზე მოწვეულს, ზედამხედველს — არა', async (t) => {
    if (skip) return t.skip(skip);
    const groups = await owner.eval(`JSON.parse(JSON.stringify(state.settings.groups))`);
    await apiCall(owner, 'PUT', '/api/settings', { groups: [...groups, { id: 'g4', name: 'ჯგუფი 4', meetings: [] }] });
    const gela = await owner.eval(`state.members.find((m) => m.name === 'გელა კაპანაძე').id`);
    await apiCall(owner, 'PUT', `/api/members/${gela}`, { groupId: 'g4' });
    await owner.eval(`runSync('push').then(() => reportsSync(false)).then(() => true)`);
    await until(() => groupFile('g4') && groupFile('g4').permissions.length >= 1, 'g4 შეიქმნა და გაზიარდა');
    assert.deepEqual(Array.from(groupFile('g4').permissions, (p) => `${p.emailAddress}:${p.role}`), [`${REP}:writer`]);
  });
  it('R11 მფლობელობის გადაცემა: ანგარიშების ფაილებიც გადადის და ახალი მფლობელის ცალკე საქაღალდეში ხვდება', async (t) => {
    if (skip) return t.skip(skip);
    const NEW = 'next@e2e.test';
    const repFiles = () => env.files().filter((f) => f.appProperties && f.appProperties.ubnebi === 'reports' && !f.trashed);
    await owner.eval(`Drive.invite(${JSON.stringify(NEW)}, 'writer', '').then(() => true)`);
    const next = await env.person(NEW);
    const doc = (f) => env.doc(f);
    await next.eval(`(window.__picks = ${JSON.stringify([[doc(env.byName('db.json')[0]), doc(env.byName('images.pack')[0])]])}, true)`);
    await next.clickEl('#wcLogin');
    await next.waitFor(`document.querySelector('#wcJoin') || Drive.state.folder`, { message: 'საწყისი ეკრანი' });
    if (await next.eval(`!!document.querySelector('#wcJoin')`)) {
      await next.eval(`(window.__picks = ${JSON.stringify([doc(env.folder()), [doc(env.byName('db.json')[0]), doc(env.byName('images.pack')[0])]])}, true)`);
      await next.clickEl('#wcJoin');
    }
    await next.waitFor(`Drive.state.folder && Drive.state.folder.dbId && Drive.state.folder.packId && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message: 'რედაქტორი შეუერთდა' });
    // კრების რედაქტორს ანგარიშების ფაილები Drive-ზე არ უჩანს (საქაღალდიდან აღარ მოდის)
    const status = (id) => next.eval(`Drive.ensureToken().then(() => fetch('https://www.googleapis.com/drive/v3/files/${id}?alt=media', { headers: { Authorization: 'Bearer ' + Drive.state.token } })).then((r) => r.status)`);
    assert.equal(await status(indexFile().id), 404, 'კრების რედაქტორს სარჩევი არ უჩანს');
    assert.equal(await status(groupFile('g1').id), 404, 'არც ჯგუფის ფაილი');

    await owner.eval(`runSync('pull').then(() => true)`);
    await openPerson(owner, NEW);
    await owner.clickEl(`button[data-handover="${NEW}"]`);
    await owner.waitFor(`document.querySelector('#handoverForm')`);
    await owner.clickEl('#handoverForm button[type=submit]');
    await owner.waitFor(`LocalStore.data.settings.handover && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'შეთავაზება გამოქვეყნდა' });
    assert.ok(repFiles().length >= 4 && repFiles().every((f) => [...f.permissions].some((p) => p.emailAddress === NEW && p.pendingOwner)), 'pendingOwner ანგარიშების ყველა ფაილზე');

    await next.eval(`runSync('pull').then(() => true)`);
    await next.waitFor(`document.querySelector('#handoverBar:not([hidden]) #handoverAccept')`, { message: 'შეთავაზების ზოლი' });
    await next.clickEl('#handoverAccept');
    await next.waitFor(`document.querySelector('#cfYes')`);
    await next.clickEl('#cfYes');
    await next.waitFor(`Drive.state.folder.role === 'owner' && !LocalStore.data.settings.handover && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'მფლობელობა მიღებულია' });
    assert.ok(repFiles().every((f) => f.ownerEmail === NEW), 'ანგარიშების ფაილების მფლობელი ახალია');
    // ახალი მფლობელის პირველ სინქრონიზაციაზე ფაილები მის საკუთარ საქაღალდეში გადადის
    await next.eval(`(switchView('reports'), true)`);
    await next.waitFor(`reportsView.loaded`, { message: 'ანგარიშები ახალ მფლობელთან' });
    const myDir = () => env.files().find((f) => f.appProperties && f.appProperties.ubnebi === 'reports-dir' && !f.trashed && f.ownerEmail === NEW);
    let last = null;
    for (let i = 0; i < 20; i++) {
      last = await repSync(next); // ფონური სინქრონიზაცია შეიძლება ჯერ მიმდინარეობდეს
      if (myDir() && repFiles().every((f) => f.parents.length === 1 && f.parents[0] === myDir().id)) break;
      await sleep(200);
    }
    const mine = myDir();
    assert.ok(mine, `ახალ მფლობელს თავისი საქაღალდე აქვს (${JSON.stringify(last)}; ${await next.eval(`JSON.stringify([Drive.state.folder.role, ReportsStore.state.error, ReportsStore.state.needPick])`)})`);
    assert.equal(mine.permissions.length, 0);
    assert.equal(repFiles().length, 6, 'ფაილები მეორედ არ შექმნილა (სარჩევი და ხუთი ჯგუფი)');
    assert.ok(repFiles().every((f) => f.parents.length === 1 && f.parents[0] === mine.id), 'ყველა ფაილი ახალ საქაღალდეშია');
  });
});

describe('ანგარიშების გვერდი: ტელეფონი და ფართო ეკრანი (დემო)', { concurrency: false }, () => {
  let p;
  const model = (js) => p.eval(`((m) => ${js})(reportsModel())`);
  const size = (width, mobile) => p.send('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile });
  /** ზედამხედველის ხედი („ჩემი საქმე“) პირველ ჯგუფზე; false — მდივნის */
  const asOverseer = (on) => p.eval(`(() => { const g = state.settings.groups[0]; window.focusMyGroups = () => (${on} ? [g] : []); window.focusReportGroups = () => (${on} ? [g.id] : null); reportsView.gid = ''; reportsView.left = null; renderReports(); return true; })()`);

  it('R12 კლავიატურა ცხრილში: „დ“/„ა“ პასუხობს და ქვემოთ გადადის, Enter მომდევნო მაუწყებელზე', async (t) => {
    if (skip) return t.skip(skip);
    p = await env.person('reports-demo@e2e.test');
    await size(1280, false);
    await p.eval(`LocalStore.enterDemo()`).catch(() => {});
    await p.waitFor(`window.LocalStore && LocalStore.demo && window.reportsView !== undefined || (typeof reportsView !== 'undefined' && LocalStore.demo && state.members.length > 5)`, { message: 'დემო' });
    await p.eval(`(switchView('reports'), true)`);
    await p.waitFor(`reportsView.loaded && document.querySelector('#view-reports .rep-group')`, { message: 'გვერდი' });
    await asOverseer(true);
    const key = (k) => p.eval(`(document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true })), true)`);
    const focused = () => p.eval(`[document.activeElement.dataset.m, document.activeElement.dataset.f]`);
    // პირველი ორი მაუწყებელი (დიახ/არა), რომლებიც ერთმანეთის ქვემოთაა
    const [a, b, c] = await model(`(() => { const r = m.sel.rows; const i = r.findIndex((x, n) => x.kind === 'p' && r[n + 1] && r[n + 1].kind === 'p' && r[n + 2]); return [r[i].id, r[i + 1].id, r[i + 2].id]; })()`);
    await p.eval(`(document.querySelector('.rep-table [data-m="${a}"][data-f=done]').focus(), true)`);
    await key('ა');
    assert.deepEqual(await focused(), [b, 'done']);
    await key('დ');
    assert.equal((await focused())[0], c);
    const said = () => model(`['${a}', '${b}'].map((id) => m.sel.rows.find((r) => r.id === id).shared)`);
    await p.waitFor(`((m) => m.sel.rows.find((r) => r.id === '${a}').shared === false && m.sel.rows.find((r) => r.id === '${b}').shared === true)(reportsModel())`, { message: 'ორივე შეინახა' });
    assert.deepEqual(await said(), [false, true]);
    await p.waitFor(`document.activeElement.dataset.m === '${c}'`, { message: 'თავიდან დახატვის შემდეგ ფოკუსი ადგილზეა' });
    await key('ArrowUp');
    await key('ArrowRight');
    assert.deepEqual(await focused(), [b, 'done-no']);
    await key('Enter');
    assert.deepEqual(await focused(), [c, 'done']);
    assert.deepEqual(await said(), [false, true], 'Enter და ისრები არაფერს ცვლის');
    await key('ArrowUp');
    await key('Delete');
    await p.waitFor(`reportsModel().sel.rows.find((r) => r.id === '${b}').shared === null`, { message: 'Delete პასუხს ხსნის' });
    assert.deepEqual(await said(), [false, null]);
    await key('დ'); // უკან: ქვემოთ ტესტებს ჩაუბარებელი შესწავლების გარეშე სჭირდება
    await p.waitFor(`reportsModel().sel.rows.find((r) => r.id === '${b}').shared === true`, { message: 'ისევ მოინიშნა' });
  });

  it('R13 შენახვისას სხვა ველში უკვე აკრეფილი არ იკარგება', async (t) => {
    if (skip) return t.skip(skip);
    const id = await model(`m.sel.rows.find((r) => r.kind === 'rp').id`);
    const at = (f) => `document.querySelector('.rep-table [data-m="${id}"][data-f=${f}]')`;
    await p.eval(`(async () => { const h = ${at('done')}; h.focus(); h.value = '41'; h.dispatchEvent(new Event('change', { bubbles: true })); const n = ${at('note')}; n.focus(); n.value = 'ავად'; return true; })()`);
    await p.waitFor(`reportsModel().sel.rows.find((r) => r.id === '${id}').hours === 41`, { message: 'საათები' });
    await sleep(300);
    assert.deepEqual(await p.eval(`[document.activeElement === ${at('note')}, ${at('note')}.value, ${at('done')}.value]`), [true, 'ავად', '41']);
    await p.eval(`(${at('note')}.dispatchEvent(new Event('change', { bubbles: true })), true)`);
    await p.waitFor(`reportsModel().sel.rows.find((r) => r.id === '${id}').note === 'ავად'`, { message: 'შენიშვნაც' });
  });

  it('R14 ტელეფონი: ფანჯარა, შესწავლები, „შემდეგი“, აკრეფილი შენიშვნა დახურვისას ინახება', async (t) => {
    if (skip) return t.skip(skip);
    await size(375, true);
    await p.waitFor(`document.querySelector('#view-reports .rep.sp')`, { message: 'ტელეფონის გვერდი' });
    assert.equal(await p.eval(`document.querySelectorAll('#view-reports .rep-table').length`), 0);
    const left = await model(`m.sel.rows.filter((r) => !r.done).map((r) => r.id)`);
    assert.ok(left.length > 1);
    await p.clickEl('[data-action="rep-left"]:last-child');
    await p.waitFor(`document.querySelectorAll('.rep-row').length === ${left.length}`, { message: 'მხოლოდ ვისაც არ ჩაუბარებია' });
    const row = `.rep-row [data-action="rep-person"][data-id$="|${left[0]}"]`;
    await p.clickEl(row);
    await p.waitFor(`document.querySelector('.rep-sheet')`, { message: 'ფანჯარა' });
    for (let i = 0; i < 3; i++) await p.eval(`(document.querySelector('.rep-step button:last-child').click(), true)`);
    await p.waitFor(`document.querySelector('.rep-step b').textContent === '3'`, { message: 'სწრაფი დაჭერები არ იკარგება' });
    await p.waitFor(`document.querySelector('.rep-sheet .form-actions .primary').dataset.id.endsWith('|${left[1]}')`, { message: '„შემდეგი“ მომდევნო ჩაუბარებელია' });
    await p.fill('.rep-sheet [data-f=note]', 'ტელეფონით');
    await p.eval(`(softCloseModal(), true)`);
    assert.equal(await p.eval(`!!document.querySelector('.rep-sheet')`), false, 'გაფრთხილების გარეშე იხურება');
    await p.waitFor(`((r) => r.note === 'ტელეფონით' && r.studies === 3 && r.shared === true)(reportsModel().sel.rows.find((r) => r.id === '${left[0]}'))`, { message: 'ყველაფერი შეინახა' });
    assert.equal(await p.eval(`document.querySelectorAll('.rep-row').length`), left.length, 'ნაპასუხები სტრიქონი ფილტრიდან მაშინვე არ ქრება');
    assert.equal(await p.eval(`document.documentElement.scrollWidth <= innerWidth`), true);
    // შემთხვევით დაჭერილი: იმავე ღილაკზე მეორე დაჭერა ხსნის, თუნდაც შესწავლა ეწეროს
    const yn = (on) => `.rep-row [data-m="${left[0]}"][data-f=done][aria-checked=${on}]`;
    await p.waitFor(`document.querySelector('${yn(true)}')`, { message: '„დიახ“ მონიშნულია' });
    await p.clickEl(yn(true));
    await p.waitFor(`document.querySelector('${yn(false)}') && ((r) => r.shared === null && r.studies === 3)(reportsModel().sel.rows.find((r) => r.id === '${left[0]}'))`, { message: '„დიახ“ მოიხსნა, შესწავლა დარჩა' });
    await p.clickEl(yn(false));
    await p.waitFor(`document.querySelector('${yn(true)}')`, { message: 'ისევ მოინიშნა' });
  });

  it('R15 მდივანი ტელეფონზე: ჯგუფების სია, გახსნა და უკან; ჩაკეტილში მხოლოდ ტექსტია', async (t) => {
    if (skip) return t.skip(skip);
    await asOverseer(false);
    assert.equal(await p.eval(`document.querySelectorAll('.rep-group').length`), 0);
    const g = await model(`m.groups.find((x) => x.send && x.send.state === 'sent').id`);
    await p.clickEl(`.rep-item[data-id="${g}"] .rep-open`);
    await p.waitFor(`document.querySelector('.rep-group .rep-row')`, { message: 'ჯგუფი გაიხსნა' });
    assert.equal(await p.eval(`document.querySelectorAll('.rep-group [data-f]').length`), 0);
    await p.clickEl('[data-action="rep-back"]');
    await p.waitFor(`document.querySelector('.rep-item') && !document.querySelector('.rep-group')`, { message: 'სიაში დაბრუნდა' });
    await p.clickEl('.rep-open[data-action="rep-wait"]');
    await p.clickEl('.sp-menu [data-action="rep-fill"]');
    await p.waitFor(`document.querySelector('#cfYes') || reportsModel().groups.some((x) => x.send && x.send.canClose)`, { message: 'მდივანი ავსებს ან გვეკითხება' });
    assert.deepEqual(p.consoleErrors, []);
  });
});
