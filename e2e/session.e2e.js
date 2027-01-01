'use strict';

/* =========================================================
   Google-ის სესია შუა სინქრონიზაციაში წყდება (401) და ახალ ტოკენზე Google არც პასუხს აბრუნებს, არც შეცდომას:
     T1 ფონურ სინქრონიზაციას ვადა აქვს — საკეტი თავისუფლდება, მკვდარი ტოკენი აღარ ბრუნდება, შესვლის მერე ყველაფერი ქვეყნდება;
     T2 დაწკაპუნებით დაწყებულ შესვლას ვადა არ აქვს (ადამიანი შეიძლება პაროლს კრეფდეს).
   გაშვება: npm run test:e2e. ტესტები თანმიმდევრულია.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

const OWNER = 'owner@e2e.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let env = null;
let skip = false;
let owner;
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

const remoteHas = async (name) => (await env.readJson(env.byName('db.json')[0])).members.some((m) => m.name === name);
const stored = () => owner.eval(`JSON.parse(localStorage.getItem('ubnebi.gtoken') || 'null')`);

describe('სესია წყდება შუა სინქრონიზაციაში', { concurrency: false }, () => {
  it('კრება იქმნება', async (t) => {
    if (skip) return t.skip(skip);
    owner = await env.person(OWNER);
    await owner.eval(`(async () => {
      await api('POST', '/api/members', { name: 'ნინო ბერიძე' });
      await refresh();
      openSettingsAt('drive');
      return true;
    })()`);
    await owner.waitFor(`document.querySelector('#drvLogin')`);
    await owner.clickEl('#drvLogin');
    await owner.waitFor(`document.querySelector('#drvCreate')`);
    await owner.fill('#drvCreate input[name=name]', 'სესიის კრება');
    await owner.clickEl('#drvCreate button[type=submit]');
    await owner.waitFor(`Drive.state.folder && LocalStore.meta.lastPushAt && !LocalStore.meta.dirty && !Sync.state.busy`, { message: 'კრება შეიქმნა' });
  });

  it('T1 ფონზე: Drive ტოკენს არ იღებს, Google ახალს არ აბრუნებს — სინქრონიზაცია ვადის მერე ჩერდება და საკეტს ათავისუფლებს', async (t) => {
    if (skip) return t.skip(skip);
    t.after(() => (env.hooks.fail = null));
    // ბოლო დაწკაპუნებიდან რამდენიმე წამი ბრაუზერი მოთხოვნას „მომხმარებლისად“ თვლის
    await owner.waitFor(`!navigator.userActivation.isActive && !Sync.state.busy && !StandStore.state.busy && !ReportsStore.state.busy`, { message: 'დაწკაპუნების კვალი გაქრა და ფონური სამუშაო დასრულდა' });
    await owner.eval(`api('POST', '/api/members', { name: 'ვადის წევრი' }).then(() => true)`);
    assert.ok((await stored()).token, 'ტოკენი შენახულია');
    await owner.eval(`(window.__tokenMute = true, window.__tokenWaitMs = 400, true)`);
    let n = 0;
    env.hooks.fail = (i) => i.who === OWNER && ++n === 1 && 401;
    const asked = await owner.eval(`window.__tokenRequests.length`);
    const out = await owner.eval(`Sync.push().then(() => 'გამოქვეყნდა', (e) => e.message)`);
    env.hooks.fail = null;
    assert.match(out, /Google-მა შესვლას არ უპასუხა/);
    assert.ok((await owner.eval(`window.__tokenRequests.length`)) > asked, 'ახალი ტოკენი ითხოვა');
    assert.deepEqual(await owner.eval(`[Sync.state.busy, Drive.signedIn(), LocalStore.meta.dirty]`), [false, false, true], 'საკეტი თავისუფალია, ცვლილება ადგილზეა');
    // მკვდარი ტოკენი შენახულიც აღარ არის: არც სხვა ჩანართის ჩაწერაზე ბრუნდება, არც გვერდის გახსნაზე
    const kept = await stored();
    assert.deepEqual([kept.token, kept.email], [null, OWNER]);
    assert.equal(await owner.eval(`(Drive.adoptStored(), Drive.signedIn())`), false);
    assert.equal(await remoteHas('ვადის წევრი'), false);

    // Google ისევ პასუხობს: შესვლა და გამოქვეყნება ჩვეულებრივ მუშაობს
    await owner.eval(`(window.__tokenMute = false, true)`);
    await owner.eval(`runSync('push').then(() => true)`);
    assert.deepEqual(await owner.eval(`[Sync.state.busy, Drive.signedIn(), LocalStore.meta.dirty]`), [false, true, false]);
    assert.ok(await remoteHas('ვადის წევრი'));
  });

  it('T2 დაწკაპუნებით: შესვლის ფანჯარას ვადა არ აქვს', async (t) => {
    if (skip) return t.skip(skip);
    // წინა გამოქვეყნების ფონური სამუშაო (სტენდი, ანგარიშები, დღის ასლი) შეიძლება ჯერ მიდიოდეს: დაწკაპუნების გარეშე
    // ტოკენს ვერ იღებს (__popupBlocked), თორემ სესიას ჩუმად აღადგენდა და ბანერი არ გამოჩნდებოდა
    await owner.eval(`(async () => {
      window.__popupBlocked = true;
      const t = JSON.parse(localStorage.getItem('ubnebi.gtoken'));
      localStorage.setItem('ubnebi.gtoken', JSON.stringify({ ...t, exp: Date.now() - 1000 }));
      Drive.state.tokenExp = Date.now() - 1000;
      await api('POST', '/api/members', { name: 'მეორე წევრი' });
      await refresh();
      renderSync();
      return true;
    })()`);
    await owner.waitFor(`!!document.querySelector('#bannerLogin') && !Sync.state.busy && !StandStore.state.busy && !ReportsStore.state.busy`, { message: 'ბანერი შესვლას ითხოვს' });
    const asked = await owner.eval(`(window.__popupBlocked = false, window.__tokenMute = true, window.__tokenWaitMs = 300, window.__tokenRequests.length)`);
    await owner.clickEl('#bannerLogin');
    await sleep(1200); // ვადაზე ოთხჯერ მეტი
    assert.ok((await owner.eval(`window.__tokenRequests.length`)) > asked, 'Google-ის ფანჯარა გაიხსნა');
    const seen = await owner.eval(`[document.querySelector('#toast').textContent, Sync.state.error || '', Drive.state.error || ''].join(' | ')`);
    assert.doesNotMatch(seen, /არ უპასუხა/, 'ფანჯარა ისევ ელოდება, შეცდომა არ ამოსულა');
    assert.equal(await owner.eval(`Sync.state.busy`), false, 'შესვლის ლოდინი სინქრონიზაციას არ კეტავს');
  });
});
