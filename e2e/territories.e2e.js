'use strict';

/* =========================================================
   უბნები. ტელეფონზე: ორი სია, გაცემა სახელის ძებნით, დაბრუნება, შეხსენება, მენიუ.
   კომპიუტერზე: ცხრილი და გვერდითი პანელი. ორივეგან: ნიშანი „ხარვეზი აქვს“.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;

const size = (width) => page.send('Emulation.setDeviceMetricsOverride', { width, height: 812, deviceScaleFactor: 1, mobile: width < 700 });
const click = (sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('არ არის: ' + ${JSON.stringify(sel)}); e.click(); return true; })()`);
const type = (sel, text) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const rows = () => page.eval(`[...document.querySelectorAll('.tp-num')].map((x) => x.textContent)`);
const terr = (n) => page.eval(`JSON.parse(JSON.stringify(state.territories.find((t) => t.number === '${n}')))`);
const has = (sel, message) => page.waitFor(`document.querySelector(${JSON.stringify(sel)})`, { message });

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('phone@e2e.test');
  await size(375);
  await page.eval(`(async () => {
    for (const n of ['1', '2', '3', '4']) {
      const fd = new FormData();
      fd.append('number', n);
      await LocalStore.request('POST', '/api/territories', fd);
    }
    for (const name of ['ნინო ბერიძე', 'ნინო კაპანაძე', 'გელა ლომიძე']) await LocalStore.request('POST', '/api/members', { name, phone: '555 11 22 33' });
    await refresh();
    const t = (n) => state.territories.find((x) => x.number === n).id;
    const m = (n) => state.members.find((x) => x.name === n).id;
    const today = todayNow();
    await LocalStore.request('POST', '/api/assignments', { territoryId: t('2'), memberId: m('გელა ლომიძე'), assignedAt: addMonths(today, -2), dueAt: addMonths(today, 3) });
    await LocalStore.request('POST', '/api/assignments', { territoryId: t('3'), memberId: m('ნინო ბერიძე'), assignedAt: addMonths(today, -6), dueAt: addMonths(today, -1) });
    await refresh();
    switchView('territories');
  })()`);
});
after(async () => {
  if (env) await env.stop();
});

describe('უბნები ტელეფონზე', { concurrency: false }, () => {
  it('ორი სია: გაცემულში ვადაგადაცილებული ზემოთაა, ძებნა ორივეში ეძებს', async (t) => {
    if (skip) return t.skip(skip);
    await has('.tp', 'ტელეფონის გვერდი');
    assert.deepEqual(await rows(), ['1', '4']);
    await click('[data-action="terr-tab"][data-id="given"]');
    assert.deepEqual(await rows(), ['3', '2']);
    await click('[data-action="terr-order"][data-id="num"]');
    assert.deepEqual(await rows(), ['2', '3'], 'ნომრით');
    await page.eval(`(renderTerritories(), true)`);
    assert.deepEqual(await rows(), ['2', '3'], 'გვერდის განახლება რიგს არ ცვლის');
    assert.equal(await page.eval(`localStorage.getItem('terrByNum')`), '1');
    await click('[data-action="terr-order"][data-id="own"]');
    assert.deepEqual(await rows(), ['3', '2'], 'ისევ ვადით');
    await click('[data-action="terr-filter"][data-id="overdue"]');
    assert.deepEqual(await rows(), ['3']);
    await type('#terrSearch', '4');
    assert.deepEqual(await rows(), ['4'], 'გასაცემიც მოიძებნა');
    await click('[data-action="terr-tab"][data-id="free"]');
    assert.equal(await page.eval(`document.querySelector('#terrSearch').value`), '');
  });

  it('გაცემა: სახელის ძებნა, ვის რა აქვს, დადასტურება', async (t) => {
    if (skip) return t.skip(skip);
    await click('.tp-row [data-action="assign"]');
    await has('#asgPeople [data-member]', 'ხალხის სია');
    assert.equal(await page.eval(`document.querySelector('#asgPeople [data-member]').textContent.trim()`), 'ნინო კაპანაძე', 'ჯერ ის, ვისაც უბანი არ აქვს');
    await type('#asgSearch', 'ბერი');
    assert.match(await page.eval(`document.querySelector('#asgPeople').textContent`), /უკვე აქვს №3/);
    await page.eval(`(document.querySelector('#assignForm').requestSubmit(), true)`);
    assert.equal((await terr('1')).current, null, 'სახელის გარეშე არ გაიცემა');
    await click('#asgPeople [data-member]');
    await click('#asgChange');
    await type('#asgSearch', 'კაპ');
    await click('#asgPeople [data-member]');
    assert.equal(await page.eval(`document.querySelector('#asgName').textContent`), 'ნინო კაპანაძე');
    await click('#asgDates');
    await click('#assignForm [type=submit]');
    await page.waitFor(`state.territories.find((x) => x.number === '1').current`, { message: 'გაიცა' });
    const c = (await terr('1')).current;
    assert.equal(c.memberName, 'ნინო კაპანაძე');
    assert.equal(c.dueAt, await page.eval(`addMonths(todayNow(), state.settings.defaultMonths)`));
  });

  it('უბნის ფანჯარა: შეხსენება, მენიუ, ბარათი დაკარგულია, დაბრუნება', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(closeModal(false), true)`);
    await click('[data-action="terr-tab"][data-id="given"]');
    await click('.tp-open');
    await has('.tp-who.tp-overdue a[href^="tel:"]', 'ვის აქვს და ზარი');
    await click('[data-action="terr-remind"]');
    await has('#modal-root a[href^="https://wa.me/995555112233"]', 'WhatsApp');
    await click('[data-action="reminded"]');
    await page.waitFor(`state.territories.find((x) => x.number === '3').current.remindedAt`, { message: 'შეხსენება აღინიშნა' });
    await click('.tp-open');
    await click('[data-action="terr-more"]');
    for (const a of ['asg-edit', 'terr-edit', 'terr-delete']) assert.ok(await page.eval(`!!document.querySelector('#modal-root [data-action="${a}"]')`), a);
    assert.ok(await page.eval(`!!document.querySelector('#modal-root a[href^="card.html?t="]')`), 'ბარათის რედაქტორი');
    await click('#modal-root [data-action="terr-card-lost"]');
    await page.waitFor(`state.territories.find((x) => x.number === '3').cardLostAt && document.querySelector('.tp-who')`, { message: 'ნიშანი და ისევ უბნის ფანჯარა' });
    await click('#modal-root [data-action="return"]');
    await has('#returnForm.sp-sheet .tp-who', 'დაბრუნების ფანჯარა');
    await click('#returnForm [type=submit]');
    await page.waitFor(`!state.territories.find((x) => x.number === '3').current && document.querySelector('#modal-root [data-action="assign"]')`, { message: 'დაბრუნდა' });
    assert.match(await page.eval(`document.querySelector('.tp-sheet').textContent`), /ნინო ბერიძე/, 'ისტორიაში ჩანს');
    await click('.tp-sheet [data-action="asg-edit"]');
    await has('#asgForm [data-action="asg-delete"]', 'ჩანაწერის წაშლა ფორმიდან');
    await page.eval(`(closeModal(true), true)`);
  });

  it('დაფიდან გადმოსვლა და დაცარიელებული ფილტრი', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(actions['goto-terr']('overdue'), true)`);
    assert.deepEqual(await rows(), ['2', '1'], 'ვადაგადაცილებული აღარ არის: მთელი „გაცემული“ ჩანს');
    assert.equal(await page.eval(`document.documentElement.scrollWidth <= 375`), true);
  });

  it('ხარვეზი აქვს: გაცემულ უბანზე იწერება, სიაში ჩანს, დაბრუნების შემდეგაც რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(showTerritory(state.territories.find((x) => x.number === '2').id), true)`);
    await click('#modal-root [data-action="terr-issue"]');
    await click('#terrIssueForm [data-close]');
    await has('.tp-view [data-action="terr-issue"]', '„გაუქმება“ უბანზე აბრუნებს');
    await click('.tp-view [data-action="terr-issue"]');
    await type('#terrIssueForm textarea', 'ბარათზე კორპუსი აკლია');
    await click('#terrIssueForm [type=submit]');
    await page.waitFor(`(document.querySelector('.tp-view .tp-issue') || {}).textContent?.includes('კორპუსი აკლია')`, { message: 'უბნის ფანჯარაში ჩანს' });
    await click('#modal-root [data-action="return"]');
    await click('#returnForm [type=submit]');
    await page.waitFor(`!state.territories.find((x) => x.number === '2').current && document.querySelector('.tp-view .tp-issue')`, { message: 'დაბრუნდა და ნიშანი რჩება' });
    await page.eval(`(closeModal(true), true)`);
    await click('[data-action="terr-tab"][data-id="free"]');
    await click('[data-action="terr-filter"][data-id="issue"]');
    assert.deepEqual(await rows(), ['2']);
    assert.equal(await page.eval(`document.querySelectorAll('#terrList .tp-tag').length`), 1);
  });
});

describe('უბნები კომპიუტერზე', { concurrency: false }, () => {
  const nums = () => page.eval(`[...document.querySelectorAll('.tw-terr b')].map((x) => x.textContent)`);
  const key = (sel, k) => page.eval(`(document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true, cancelable: true })), true)`);

  it('ცხრილი, სვეტით დალაგება და პანელი; გვერდი პანელის გვერდით მუშაობს', async (t) => {
    if (skip) return t.skip(skip);
    await size(1280);
    await has('.tw-table', 'ცხრილი');
    await click('[data-action="terr-tab"][data-id="free"]');
    await click('[data-action="terr-sort"][data-id="num"]');
    assert.deepEqual(await nums(), ['2', '3', '4']);
    await click('[data-action="terr-sort"][data-id="num"]');
    assert.deepEqual(await nums(), ['4', '3', '2']);
    await click('.tw-table tbody tr td:nth-child(2)');
    await has('.overlay--side .tp-view', 'პანელი');
    assert.equal(await page.eval(`document.querySelector('.tw-table tr.on b').textContent`), '4');
    await click('.tw-table tbody tr:nth-child(3)');
    assert.equal(await page.eval(`document.querySelector('.tw-table tr.on b').textContent`), '2');
    // პანელი ცხრილს არ ფარავს და გვერდი არ იჭრება
    assert.equal(await page.eval(`document.querySelector('.tw-table').getBoundingClientRect().right <= document.querySelector('.overlay--side').getBoundingClientRect().left && document.documentElement.scrollWidth <= 1280`), true);
    assert.equal(await page.eval(`userIsBusy()`), false, 'საყურებელი პანელი განახლებას არ აჩერებს');
  });

  it('გაცემა კლავიატურით: Enter სახელს ირჩევს, მეორე გასცემს; ხარვეზი გაფრთხილებად ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await click('.overlay--side [data-action="assign"]');
    assert.match(await page.eval(`document.querySelector('#assignForm .notification--warning').textContent`), /კორპუსი აკლია/);
    assert.equal(await page.eval(`document.activeElement.id`), 'asgSearch');
    await type('#asgSearch', 'ნინო');
    await key('#asgSearch', 'Enter');
    assert.equal(await page.eval(`document.querySelector('#asgName').textContent && document.activeElement.type`), 'submit');
    assert.equal(await page.eval(`document.querySelector('#asgDateBox').hidden`), false);
    await click('#assignForm [type=submit]');
    await page.waitFor(`state.territories.find((x) => x.number === '2').current && document.querySelector('.overlay--side .tp-view .tp-issue')`, { message: 'გაიცა და პანელი უბანს აჩვენებს' });
  });

  it('შეუნახავი ტექსტი სხვა უბანზე დაჭერისას არ იკარგება; მოგვარდა; სხვა გვერდზე პანელი იხურება', async (t) => {
    if (skip) return t.skip(skip);
    await click('.overlay--side [data-action="terr-issue"]');
    await type('#terrIssueForm textarea', 'დაუმთავრებელი');
    await click('.tw-table tbody tr');
    assert.equal(await page.eval(`document.querySelector('#terrIssueForm textarea').value`), 'დაუმთავრებელი');
    await click('#terrIssueForm [data-close]');
    await click('.overlay--side [data-action="terr-issue-done"]');
    await click('#terrIssueDone [name=print]'); // ბარათი სწორია, დასაბეჭდი არ არის
    await click('#terrIssueDone button[type=submit]');
    await page.waitFor(`!state.territories.find((x) => x.number === '2').issue && !state.territories.find((x) => x.number === '2').cardPrintAt && document.querySelector('.tp-view .tp-issue-add')`, { message: 'ნიშანი მოიხსნა' });
    await page.eval(`(switchView('dashboard'), true)`);
    assert.equal(await page.eval(`document.querySelector('#modal-root').children.length`), 0);
    await page.eval(`(showTerritory(state.territories[0].id), true)`);
    await has('.modal.wide .detail', 'სხვა გვერდზე ჩვეულებრივი ფანჯარა');
    await page.eval(`(closeModal(true), true)`);
    assert.deepEqual(page.consoleErrors, []);
  });
});
