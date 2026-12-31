'use strict';

/* =========================================================
   „უკან“ ღილაკი (public/app/back.js): ჯერ გახსნილ ფანჯარას ხურავს, მერე წინა გვერდზე ბრუნდება,
   მთავარი გვერდიდან კი აპიდან მხოლოდ მეორე დაჭერაზე გადის.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

const HINT = 'კიდევ ერთხელ დააჭირეთ';
let env = null;
let skip = false;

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function phone(name) {
  const page = await env.person(`${name}@e2e.test`);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.waitFor(`history.state && history.state.i === 1`, { message: 'ისტორია მზადაა' });
  await page.eval(`api('POST', '/api/members', { name: 'ძმა' }).then(() => refresh()).then(() => true)`); // მისალმების ეკრანზე მენიუ არ ჩანს
  await page.waitFor(`document.querySelector('#welcome').hidden`);
  return page;
}
/** მდგომარეობა, როცა ყველაფერი დალაგდა: გვერდი, ღიაა თუ არა ფანჯარა, ჩანაწერის ნომერი. */
async function now(page) {
  await sleep(250);
  return page.eval(`[view, !!document.querySelector('#modal-root').firstElementChild, history.state.i]`);
}
/** დაჭერა: გვერდი შეიძლება დაიხუროს, ამიტომ პასუხს არ ველოდებით. */
const back = (page) => page.eval(`(setTimeout(() => history.back(), 0), true)`);
const inApp = (page) => page.eval(`location.origin === ${JSON.stringify(env.base)}`);
const hint = (page) => page.waitFor(`document.querySelector('#toast').className && document.querySelector('#toast').textContent.includes('${HINT}')`, { message: 'გაფრთხილება' });
/** მენიუდან გვერდზე გადასვლა ნამდვილი დაჭერით. */
async function menu(page, v) {
  await page.clickEl('#navToggle');
  await page.waitFor(`document.body.classList.contains('nav-open')`);
  await sleep(400);
  await page.eval(`(document.querySelector('#sideNav .tab[data-view="${v}"]').closest('details, li').open = true, document.querySelector('#sideNav .tab[data-view="${v}"]').click(), true)`);
}

describe('„უკან“ ღილაკი', { concurrency: 3 }, () => {
  it('ფანჯარა → წინა გვერდი → დაფა → გაფრთხილება → გასვლა', async (t) => {
    if (skip) return t.skip(skip);
    const p = await phone('back');
    await menu(p, 'territories');
    assert.deepEqual(await now(p), ['territories', false, 2]);
    await menu(p, 'members');
    assert.deepEqual(await now(p), ['members', false, 3]);
    await p.eval(`(openModal({ title: 'ფანჯარა', body: '<p>ტექსტი</p>' }), true)`);
    assert.deepEqual(await now(p), ['members', true, 4]);
    await back(p);
    assert.deepEqual(await now(p), ['members', false, 3], 'ფანჯარა დაიხურა, გვერდი იგივეა');
    await back(p);
    assert.deepEqual(await now(p), ['territories', false, 2]);
    await back(p);
    assert.deepEqual(await now(p), ['dashboard', false, 1]);
    await back(p);
    await hint(p);
    assert.equal(await inApp(p), true);
    await back(p);
    await sleep(500);
    assert.equal(await inApp(p), false, 'მეორე დაჭერაზე გადის');
  });

  it('მენიუ და „დახურვა“ ზედმეტ ჩანაწერს არ ტოვებს; დაფაზე დაბრუნება ისტორიას ასუფთავებს', async (t) => {
    if (skip) return t.skip(skip);
    const p = await phone('clean');
    await p.clickEl('#navToggle');
    await p.waitFor(`document.body.classList.contains('nav-open') && history.state.layer`);
    await back(p);
    assert.deepEqual(await now(p), ['dashboard', false, 1]);
    assert.equal(await p.eval(`document.body.classList.contains('nav-open')`), false, 'მენიუ დაიხურა');
    await menu(p, 'territories');
    await now(p);
    for (let i = 0; i < 3; i++) {
      await p.eval(`(openModal({ title: 'ფანჯარა', body: '<p>ტექსტი</p>' }), true)`);
      assert.deepEqual(await now(p), ['territories', true, 3]);
      await p.clickEl('#modal-root [data-close]');
      assert.deepEqual(await now(p), ['territories', false, 2]);
    }
    await menu(p, 'members');
    await now(p);
    await menu(p, 'dashboard');
    assert.deepEqual(await now(p), ['dashboard', false, 1]);
    // ფანჯრიდან პირდაპირ სხვა გვერდზე
    await p.eval(`(openModal({ title: 'ფანჯარა', body: '<p>ტექსტი</p>' }), true)`);
    await now(p);
    await p.eval(`(closeModal(true), switchView('members'), true)`);
    assert.deepEqual(await now(p), ['members', false, 2]);
    await back(p);
    assert.deepEqual(await now(p), ['dashboard', false, 1]);
  });

  it('შეუნახავი ტექსტი პირველ დაჭერაზე არ იკარგება', async (t) => {
    if (skip) return t.skip(skip);
    const p = await phone('typed');
    await p.eval(`(openModal({ title: 'ფორმა', body: '<input id="tt">' }), markModalDirty(), true)`);
    await now(p);
    await back(p);
    assert.deepEqual(await now(p), ['dashboard', true, 2], 'ფანჯარა ღიაა');
    await back(p);
    assert.deepEqual(await now(p), ['dashboard', false, 1]);
  });

  it('გაფრთხილების მერე მუშაობა გრძელდება: შემდეგი დაჭერა ისევ აფრთხილებს', async (t) => {
    if (skip) return t.skip(skip);
    const p = await phone('stay');
    await back(p);
    await hint(p);
    await p.clickEl('#view-dashboard .page-title');
    assert.deepEqual(await now(p), ['dashboard', false, 1]);
    await p.eval(`(document.querySelector('#toast').click(), true)`);
    await back(p);
    await hint(p);
    assert.equal(await inApp(p), true);
    await p.waitFor(`history.state.i === 1`, { message: '6 წამში გაფრთხილება უქმდება' });
  });

  for (const [mode, field] of [['stand', 'setStand'], ['reports', 'setReports']]) {
    it(`მარტო „${mode}“-ის პასუხისმგებელი: მთავარი გვერდი დაფაა, აპიდან პირველივე დაჭერაზე არ გადის`, async (t) => {
      if (skip) return t.skip(skip);
      const p = await phone(`solo-${mode}`);
      await p.eval(`LocalStore.sync.${field}({ fileId: 'f1', name: 'კრება' }).then(() => { refresh(); return true; })`);
      await p.waitFor(`document.body.classList.contains('stand-mode')`);
      assert.deepEqual(await now(p), ['dashboard', false, 1]);
      await p.eval(`(switchView('${mode}'), true)`);
      await p.waitFor(`view === '${mode}'`);
      await back(p);
      assert.deepEqual(await now(p), ['dashboard', false, 1]);
      await p.eval(`(openModal({ title: 'ცვლა', body: '<p>ტექსტი</p>' }), true)`);
      assert.deepEqual(await now(p), ['dashboard', true, 2]);
      await back(p);
      assert.deepEqual(await now(p), ['dashboard', false, 1]);
      await back(p);
      await hint(p);
      assert.equal(await inApp(p), true);
      await back(p);
      await sleep(500);
      assert.equal(await inApp(p), false);
    });
  }
});
