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
/** ველის შევსება ცხრილში (change მოვლენით, როგორც ხელით) */
const setField = (p, name, field, value) =>
  p.eval(`(() => {
    const row = [...document.querySelectorAll('#view-reports .rep-table tr')].find((tr) => tr.querySelector('.rep-name') && tr.querySelector('.rep-name').textContent.includes(${JSON.stringify(name)}));
    const el = row.querySelector('[data-f=${field}]');
    el.value = ${JSON.stringify(String(value))};
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);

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
    await owner.waitFor(`reportsView.loaded && document.querySelectorAll('#view-reports .rep-group').length === 3`, { message: 'სამი სია: ორი ჯგუფი და „ჯგუფის გარეშე“' });
    month = await owner.eval(`reportsView.month`);
    assert.equal(env.byName('reports.json').length, 0, 'ცარიელი ანგარიშები Drive-ზე ფაილს არ ქმნის');

    // ნინო პიონერია: საათები ჩაწერისას „იმსახურა“ თავისით ინიშნება; გელა მაუწყებელია — საათების ველი გამორთულია
    assert.equal(await owner.eval(`[...document.querySelectorAll('#view-reports .rep-table tr')].find((tr) => tr.textContent.includes('გელა')).querySelector('[data-f=hours]').disabled`), true);
    await setField(owner, 'ნინო ბერიძე', 'hours', 52);
    await owner.waitFor(`ReportsStore.groups().find((g) => g.id === 'g1').doc.entries.length === 1`, { message: 'ნინოს ჩანაწერი' });
    await setField(owner, 'გელა კაპანაძე', 'shared', 'yes');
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
    await resp.waitFor(`LocalStore.meta.reports && reportsView.loaded && view === 'reports' && document.querySelector('#welcome').hidden && document.querySelectorAll('#view-reports .rep-group').length === 3`, { message: 'ანგარიშები გაიხსნა' });
    assert.ok((await resp.eval(`__pickerOpened`)) <= 1, 'Google-ის ფანჯარა მაქსიმუმ ერთხელ');

    assert.deepEqual(await resp.eval(`LocalStore.capabilities()`), ['reports']);
    const tabs = await resp.eval(`[...document.querySelectorAll('#sideNav .tab')].filter((b) => b.offsetParent !== null).map((b) => b.dataset.view)`);
    assert.deepEqual(tabs, ['reports'], 'მენიუში მხოლოდ ანგარიშებია');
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
    await resp.waitFor(`window.LocalStore && LocalStore.meta.reports && reportsView.loaded && view === 'reports' && document.querySelector('.rep-group')`, { message: 'გადატვირთვის შემდეგ ისევ ანგარიშებია' });
  });

  it('R4 პასუხისმგებელი ავსებს — მფლობელთან ჩანს; მფლობელის ცვლილება სიაში — პასუხისმგებელთან', async (t) => {
    if (skip) return t.skip(skip);
    const idxRev = (await env.readJson(indexFile())).rev;
    await resp.eval(`(reportsView.month = ${JSON.stringify(month)}, renderReports(), true)`);
    await setField(resp, 'ლევან ცერცვაძე', 'kind', 'ap');
    await resp.waitFor(`ReportsStore.groups().find((g) => g.id === 'g2').doc.entries.length === 1`, { message: 'ლევანის ჩანაწერი' });
    await setField(resp, 'ლევან ცერცვაძე', 'hours', 31);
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
    const page = () => owner.eval(`(() => { switchView('reports'); renderReports(); const el = document.querySelector('#view-reports'); return { groups: el.querySelectorAll('.rep-group').length, first: (el.querySelector('.rep-group__head') || {}).textContent, scoped: !!el.querySelector('#repScoped'), access: !!el.querySelector('#repAccess'), total: reportsModel().sum.total, rows: el.querySelectorAll('.rep-table tbody tr').length }; })()`);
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
    await owner.waitFor(`document.querySelector('#repSheetGroup')`);
    assert.deepEqual(await owner.eval(`[...document.querySelectorAll('#repSheetGroup option')].map((o) => o.value)`), ['g2']);
    await owner.eval(`(closeModal(true), true)`);
    await focus(['group:g2', 'secretary']);
    assert.equal((await page()).groups, all.groups, 'მდივანს ყველა');
    await focus(['group:g2']);
    await owner.eval(`(setFocusMode('all'), true)`);
    assert.equal((await page()).groups, all.groups, 'მთელი კრება');
    await focus([]);
    await owner.eval(`(setFocusMode('all'), runSync('push').then(() => true))`);
  });

  it('R6 Excel-ის რეჟიმი: ზედამხედველის ცხრილი სახელებით ნაწილდება (სხვა რიგით, „გვარი სახელი“), უცნობი სახელი ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await resp.eval(`(reportsView.month = Ubnebi.reports.shiftMonth(${JSON.stringify(month)}, -1), renderReports(), true)`);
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

  it('R7 მაუწყებლები ცხრილად: ჩასმული ტელეფონების სვეტი ინახება მხოლოდ შეცვლილ სტრიქონებში', async (t) => {
    if (skip) return t.skip(skip);
    await owner.eval(`(switchView('members'), true)`);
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
    await owner.eval(`(switchView('reports'), reportsView.people = null, renderReports(), true)`);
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
    link = one;
  });

  it('R9 ზედამხედველი ბმულით შედის: ხედავს და ავსებს მხოლოდ თავის ჯგუფს, სხვა ჯგუფის ფაილს Drive არ აძლევს', async (t) => {
    if (skip) return t.skip(skip);
    const ov = await env.person(OVERSEER);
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
    assert.equal((await repSync(ov)).pushed, true);
    assert.ok((await env.readJson(groupFile('g1'))).entries.some((e) => e.note === 'ზედამხედველისგან'));
    // გადატვირთვის შემდეგაც მხოლოდ თავისი ჯგუფი
    await ov.goto(env.base + '/');
    await ov.waitFor(`window.LocalStore && LocalStore.meta.reports && reportsView.loaded && view === 'reports' && document.querySelector('.rep-group')`, { message: 'გადატვირთვის შემდეგ' });
    await repSync(ov);
    assert.deepEqual(await ov.eval(`ReportsStore.groups().map((g) => g.id)`), ['g1']);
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
    await owner.eval(`(openSettingsAt('access'), true)`);
    await owner.waitFor(`document.querySelector('button[data-handover="${NEW}"]')`, { message: 'გადაცემის ღილაკი' });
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
