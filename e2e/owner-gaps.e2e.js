'use strict';

/* =========================================================
   რაც მხოლოდ მფლობელის პროგრამას შეუძლია და სხვებთან ამის გამო ჩუმად ჩერდებოდა:
     G1 სტენდის ფაილი Drive-ზეა, მისი id კი კრების პარამეტრებში არ წერია — მფლობელთან თავისით აღდგება;
     G2 ახალი ჯგუფის ანგარიშების ფაილს მფლობელი ქმნის — მდივანს ეკრანი ეუბნება, რომ ანგარიშები ჯერ მხოლოდ მასთანაა.
   გაშვება: npm run test:e2e. ტესტები თანმიმდევრულია.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');
const { openInvite } = require('./access-page');

const SEC = 'p-secretary@e2e.test';

let env = null;
let skip = false;
let owner;
let sec;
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

const quiet = (p) => p.consoleErrors.filter((e) => !/Failed to load resource|ERR_|net::|BlockedByClient|status of (4|5)\d\d/.test(e));
const repSync = (p) => p.eval(`reportsSync(true).then((r) => r && JSON.parse(JSON.stringify(r)))`);
const model = (p) => p.eval(`(() => { const m = reportsModel(); return { kind: m.status.kind, status: m.status.text, notice: m.notice ? m.notice.text : '' }; })()`);

describe('მფლობელის გარეშე გაჩერებული საქმე', { concurrency: false }, () => {
  it('კრება იქმნება', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person('owner@e2e.test');
    await owner.eval(`(async () => {
      await api('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'ჯგუფი 1' }] });
      await api('POST', '/api/members', { name: 'ნინო ბერიძე', groupId: 'g1' });
      await refresh();
      openSettingsAt('drive');
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.clickEl('#drvLogin');
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'მფლობელის კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy && LocalStore.data.settings.standFileId`, { message: 'კრება შეიქმნა' });
  });

  it('G1 სტენდის ფაილის id პარამეტრებიდან გაქრა (გაწყვეტილი შექმნა, ძველი ასლი): მფლობელთან თავისით ბრუნდება', async (t) => {
    if (skip) return t.skip(skip);
    const id = await owner.eval(`LocalStore.data.settings.standFileId`);
    assert.equal(id, env.byName('stand.json')[0].id);
    // წაშლისთანავე ვკითხულობთ: ფონური სინქრონიზაცია id-ს თვითონაც აბრუნებს და შეიძლება დაგვასწროს
    assert.equal(await owner.eval(`api('PUT', '/api/settings', { standFileId: '' }).then(() => LocalStore.standHint())`), null);
    await owner.eval(`refresh().then(() => true)`);
    assert.equal(await owner.eval(`StandStore.info.fileId`), id, 'ამ მოწყობილობამ ფაილი ისევ იცის');
    await owner.eval(`standAfterMainSync().then(() => true)`);
    assert.equal(await owner.eval(`LocalStore.data.settings.standFileId`), id, 'id პარამეტრებში დაბრუნდა');
    await owner.eval(`runSync('push').then(() => true)`); // ტესტებში თავისით გამოქვეყნება გამორთულია
    assert.equal((await env.readJson(env.byName('db.json')[0])).settings.standFileId, id);
    assert.equal(env.byName('stand.json').length, 1, 'მეორე ფაილი არ შექმნილა');
  });

  it('G2 მდივანი ახალ ჯგუფს ავსებს, მფლობელს კი პროგრამა არ გაუხსნია: ეკრანი ამბობს, რომ ანგარიშები ჯერ მხოლოდ აქაა', async (t) => {
    if (skip) return t.skip(skip);
    // ანგარიშები Drive-ზე (სარჩევი და პირველი ჯგუფის ფაილი), მერე მდივნის მოწვევა
    await owner.eval(`(switchView('reports'), true)`);
    await owner.waitFor(`reportsView.loaded`);
    await owner.eval(`ReportsStore.mutate('g1', (d) => Ubnebi.reports.setEntry(d, reportsView.month, LocalStore.data.members[0].id, { shared: true, studies: 1 })).then(() => true)`);
    await repSync(owner);
    await owner.waitFor(`!ReportsStore.info.dirty && ReportsStore.index.fileId && state.settings.reportsFileId === ReportsStore.index.fileId`, { message: 'ანგარიშები Drive-ზეა' });
    await owner.eval(`runSync('push').then(() => true)`);
    await openInvite(owner, 'p-secretary');
    await owner.eval(`(() => {
      const f = document.querySelector('#drvInvite');
      f.name.value = 'ძმა მდივანი';
      f.email.value = ${JSON.stringify(SEC)};
      f.role.value = 'writer:p-secretary';
      f.querySelector('button[type=submit]').click();
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#inviteDoneLink')`, { message: 'მოწვევა გაიგზავნა' });
    const link = await owner.eval(`document.querySelector('#inviteDoneLink').value`);
    await owner.waitFor(`!Sync.state.busy`);
    await owner.eval(`runSync('push').then(() => true)`);

    sec = await env.person(SEC);
    await sec.goto(link);
    await sec.waitFor(`window.LocalStore && document.querySelector('#wcLogin')`);
    const picks = [env.folder(), ...['db.json', 'images.pack', 'stand.json'].map((n) => env.byName(n)[0])].map(env.doc);
    await sec.eval(`(window.__picks = ${JSON.stringify([picks])}, true)`);
    await sec.clickEl('#wcLogin');
    await sec.waitFor(`document.querySelector('#wcAccept')`);
    await sec.clickEl('#wcAccept');
    await sec.waitFor(`Drive.state.folder && LocalStore.meta.lastPullAt && !Sync.state.busy && document.querySelector('#welcome').hidden`, { message: 'მდივანი შეუერთდა' });
    await sec.eval(`(switchView('reports'), true)`);
    await sec.waitFor(`!ReportsStore.state.busy && ReportsStore.info.syncedAt && ReportsStore.info.fileIds.length && !ReportsStore.info.dirty`, { message: 'მდივანს ანგარიშები გაეხსნა' });
    assert.equal((await model(sec)).notice, '', 'სანამ ყველა ჯგუფს ფაილი აქვს, შეტყობინება არ არის');

    // მდივანი ქმნის მეორე ჯგუფს, გადაჰყავს იქ მაუწყებელი და მის ანგარიშს წერს
    await sec.eval(`(async () => {
      await api('PUT', '/api/settings', { groups: [...LocalStore.data.settings.groups, { id: 'g2', name: 'ჯგუფი 2' }] });
      const m = await api('POST', '/api/members', { name: 'ლევან ცერცვაძე', groupId: 'g2' });
      await refresh();
      await ReportsStore.refresh();
      await ReportsStore.mutate('g2', (d) => Ubnebi.reports.setEntry(d, reportsView.month, m.id, { shared: true, studies: 2 }));
      return true;
    })()`);
    await sec.eval(`runSync('push').then(() => true)`);
    assert.equal(await sec.eval(`LocalStore.meta.dirty`), false, 'მდივნის ცვლილება გამოქვეყნდა');
    await repSync(sec);
    await sec.waitFor(`!ReportsStore.state.busy`);
    assert.equal(env.byName('reports-g2.json').length, 0, 'ფაილს მდივანი ვერ ქმნის');
    const m = await model(sec);
    assert.deepEqual([m.kind, m.status], ['warn', 'მფლობელს ელოდება'], '„იგზავნება…“ აქ ტყუილი იქნებოდა');
    assert.match(m.notice, /ჯგუფი 2/);
    assert.match(m.notice, /მხოლოდ ამ მოწყობილობაზე/);
    assert.match(await sec.eval(`document.querySelector('#view-reports').textContent`), /მხოლოდ ამ მოწყობილობაზე/, 'შეტყობინება გვერდზე ჩანს');
    await repSync(sec);
    assert.match(await sec.eval(`document.querySelector('#toast').textContent`), /მფლობელის პროგრამა/, '„უკვე უახლესი ანგარიშები გაქვთ“ აღარ წერია');

    // მფლობელი ხსნის პროგრამას: ფაილი იქმნება, მდივნის ჩაწერილი ანგარიში კი მომდევნო სინქრონიზაციაზე მიდის
    await owner.eval(`runSync('pull').then(() => true)`);
    await owner.eval(`reportsAfterMainSync().then(() => true)`);
    await owner.waitFor(`!ReportsStore.state.busy && ReportsStore.groups().some((g) => g.id === 'g2' && g.fileId) && !ReportsStore.info.dirty`, { message: 'მფლობელთან ახალი ჯგუფის ფაილი შეიქმნა' });
    assert.equal(env.byName('reports-g2.json').length, 1);
    await repSync(sec);
    await sec.waitFor(`!ReportsStore.state.busy && !ReportsStore.info.dirty && !reportsModel().notice`, { message: 'მდივანთან შეტყობინება გაქრა და ყველაფერი გაიგზავნა' });
    const g2 = await env.readJson(env.byName('reports-g2.json')[0]);
    assert.deepEqual(g2.entries.map((e) => e.studies), [2], 'მდივნის ჩაწერილი ანგარიში Drive-ზეა');
    assert.equal((await model(sec)).kind, 'ok');
  });

  it('G3 არცერთ გვერდზე JS შეცდომა არ არის', async (t) => {
    if (skip) return t.skip(skip);
    for (const p of [owner, sec]) assert.deepEqual(quiet(p), []);
  });
});
