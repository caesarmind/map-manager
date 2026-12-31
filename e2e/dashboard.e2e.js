'use strict';

/* =========================================================
   დაფა: მოსაგვარებელი ზემოთ, ერთი „ჩემი საქმე / მთელი კრება“ ეკრანზე (ტელეფონი, კომპიუტერი, ჩაკეცილი მენიუ).
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;
const run = (name, fn) => it(name, async (t) => (skip ? t.skip(skip) : fn()));

const size = (width, height = 812) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
/** ხილული გადამრთველები: 'menu' | 'page' */
const switches = () => page.eval(`[...document.querySelectorAll('.focus-switch')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > 0 && !(e.closest('.side-nav') && e.closest('.side-nav').getBoundingClientRect().width < 1)).map((e) => (e.closest('.side-nav') ? 'menu' : 'page'))`);
const todo = () => page.eval(`[...document.querySelectorAll('#view-dashboard .todo > .todo__list .todo__row')].map((e) => e.querySelector('b').textContent + ': ' + e.querySelector('.todo__lead').textContent)`);
const put = (settings) => page.eval(`api('PUT', '/api/settings', ${JSON.stringify(settings)}).then(refresh).then(() => true)`);
const home = () => page.eval(`(document.body.classList.remove('nav-open'), view === 'dashboard' ? render() : switchView('dashboard'), true)`);

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('dash@e2e.test');
  await size(375);
  await page.eval(`(async () => {
    for (const n of ['1', '2', '3', '4', '5', '6']) {
      const fd = new FormData();
      fd.append('number', n);
      await LocalStore.request('POST', '/api/territories', fd);
    }
    await LocalStore.request('POST', '/api/members', { name: 'ნინო ბერიძე' });
    await refresh();
    return true;
  })()`);
});
after(async () => {
  if (env) await env.stop();
});

/** n დღის წინ გაცემული (ვადა 120 დღეა) */
const assign = (number, daysAgo) =>
  page.eval(`(async () => {
    await api('POST', '/api/assignments', { territoryId: state.territories.find((t) => t.number === '${number}').id, memberId: state.members[0].id, assignedAt: Ubnebi.meetings.addDays(Ubnebi.dates.localDate(), -${daysAgo}) });
    await refresh();
    return state.territories.find((t) => t.number === '${number}').status;
  })()`);

describe('დაფა', { concurrency: false }, () => {
  run('გადასაწყვეტი არ არის: ვადაგადაცილებული სტრიქონი არ ჩანს', async () => {
    await home();
    assert.equal((await todo()).some((t) => /^უბნები/.test(t)), false);
    assert.equal(await page.eval(`document.querySelector('#view-dashboard .stats .overdue')`), null);
  });

  run('ვადაგადაცილებული უბნები პირველია და სიას ხსნის', async () => {
    for (const n of ['1', '2', '3', '4']) assert.equal(await assign(n, 400), 'overdue');
    await home();
    assert.match((await todo())[0], /^უბნები: 4 უბანს ვადა გადასცდა$/);
    // „მთელ კრებაზე“ სახელები არ იშლება
    assert.equal(await page.eval(`document.querySelectorAll('#view-dashboard .todo__sub').length`), 0);
    assert.ok(await page.eval(`document.querySelector('.todo').getBoundingClientRect().top < document.querySelector('.stats').getBoundingClientRect().top`));
    await page.clickEl('#view-dashboard .todo__row--late');
    assert.deepEqual(await page.eval(`[view, terrTab]`), ['territories', 'overdue']);
  });

  run('ზარის რიცხვი დაფის საქმეებს უდრის და არა უბნებს', async () => {
    await home();
    const n = (await todo()).length;
    assert.ok(n >= 1);
    assert.equal(await page.eval(`document.querySelector('#bellCount').textContent`), String(n));
  });

  run('ტელეფონი: არცერთი გვერდი ეკრანს არ სცდება', async () => {
    for (const v of ['territories', 'members', 'journal', 'stand', 'cleaning', 'midweek', 'meetings', 'finance', 'stats']) {
      await page.eval(`(switchView('${v}'), true)`);
      assert.ok(await page.eval(`document.documentElement.scrollWidth <= innerWidth`), v);
    }
    await page.eval(`(switchView('journal'), document.querySelector('#view-journal [data-tab="log"], #view-journal [data-action="journal-tab"][data-id="log"]')?.click(), true)`);
    assert.ok(await page.eval(`document.documentElement.scrollWidth <= innerWidth`), 'ყველა ქმედება');
  });

  run('სტატისტიკა ტელეფონზე: რიცხვები ორ სვეტად, გრძელი სიები დაკეცილი; კომპიუტერზე გაშლილი', async () => {
    const cols = () => page.eval(`getComputedStyle(document.querySelector('.kpi-grid')).gridTemplateColumns.split(' ').length`);
    await page.eval(`(switchView('stats'), true)`);
    assert.equal(await cols(), 2);
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('.stats-fold')].map((d) => d.open)`), [false, false, false, false]);
    assert.equal(await page.eval(`(window.print = () => (window.printedOpen = [...document.querySelectorAll('.stats-fold')].every((d) => d.open)), document.querySelector('#statsPrint').click(), window.printedOpen)`), true);
    await size(1280);
    await page.eval(`(render(), true)`);
    assert.equal(await page.eval(`document.querySelectorAll('.stats-fold').length`), 0);
    await size(375);
  });

  run('ტელეფონზე ერთი გადამრთველია: დაფაზე, მენიუში არა', async () => {
    await home();
    assert.deepEqual(await switches(), ['page']);
    await page.eval(`(document.body.classList.add('nav-open'), true)`);
    await page.waitFor(`document.querySelector('.side-nav').getBoundingClientRect().left >= 0`);
    assert.deepEqual(await switches(), ['page']);
    await home();
    assert.equal(await page.eval(`document.documentElement.scrollWidth`), 375);
  });

  run('ტელეფონზე „/“ ძებნის ფანჯარას ხსნის (დაფის ველი დამალულია)', async () => {
    await home();
    await page.eval(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })), true)`);
    await page.waitFor(`document.querySelector('#modal-root .gsearch__input')`, { message: 'ძებნის ფანჯარა' });
    await page.eval(`(closeModal(true), true)`);
  });

  run('„ჩემი საქმე“: სახელები იშლება, დანარჩენი ითვლება', async () => {
    await page.eval(`api('PUT', '/api/settings', { focus: { [Ubnebi.domain.focusKey(focusEmail())]: ['service', 'midweek'] } }).then(refresh).then(() => true)`);
    await home();
    await page.clickEl('#view-dashboard .focus-switch [data-id="mine"]');
    await page.waitFor(`document.querySelector('#view-dashboard .todo__sub')`);
    const sub = await page.eval(`[...document.querySelectorAll('#view-dashboard .todo__row--late .todo__sub > span')].map((e) => e.textContent)`);
    assert.equal(sub.length, 4);
    assert.match(sub[0], /^№\d · ნინო ბერიძე \d+ დღე გადაცდა$/);
    assert.equal(sub[3], 'და კიდევ 1');
    // დაუწყებელი განრიგი მოსაგვარებელი არ არის: ქვემოთ ბლოკად დგას
    assert.equal((await todo()).length, 1);
    assert.match(await page.eval(`document.querySelector('#view-dashboard .dash-mine').textContent`), /განრიგი ჯერ არ შედგენილა/);
    await page.clickEl('#view-dashboard .focus-switch [data-id="all"]');
    await page.waitFor(`!document.querySelector('#view-dashboard .todo__sub')`);
  });

  run('შეუვსებელი განრიგი მოსაგვარებელშია, შევსებული კი დანარჩენში; გაშლილი სია განახლებისას ღია რჩება', async () => {
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    await page.eval(`(async () => {
      const week = Ubnebi.midweek.cleanWeek({ chairman: 'შოთა' });
      await api('PUT', '/api/settings', { midweek: { periods: [{ start: '${today}', weeks: [week] }] } });
      await refresh();
      return true;
    })()`);
    await home();
    assert.ok((await todo()).some((t) => /^შუა კვირის შეხვედრა: /.test(t)), JSON.stringify(await todo()));
    await page.clickEl('#view-dashboard .focus-calm > summary');
    await page.eval(`(render(), true)`);
    assert.equal(await page.eval(`document.querySelector('#view-dashboard .focus-calm').open`), true);
    await page.clickEl('#view-dashboard .todo > .todo__list [data-id="midweek"]');
    assert.equal(await page.eval(`view`), 'midweek');
  });

  run('კომპიუტერზე გადამრთველი მენიუშია, ჩაკეცილ მენიუზე დაფაზე; უბნები მარჯვნივ', async () => {
    await size(1280);
    await home();
    assert.deepEqual(await switches(), ['menu']);
    assert.ok(await page.eval(`document.querySelector('.dash__side').getBoundingClientRect().left > document.querySelector('.dash__main').getBoundingClientRect().right`));
    await page.eval(`(document.documentElement.classList.add('nav-collapsed'), true)`);
    await page.waitFor(`document.querySelector('.side-nav').getBoundingClientRect().width < 1`, { message: 'მენიუ ჩაიკეცა' });
    assert.deepEqual(await switches(), ['page']);
    await page.eval(`(document.documentElement.classList.remove('nav-collapsed'), true)`);
  });

  run('ქაღალდზე გადასატანი: ბოლო მონიშვნის შემდეგ', async () => {
    await put({ paperMarkAt: '2020-01-01T00:00:00.000Z' });
    await home();
    const last = (await todo()).pop();
    assert.equal(last, 'ქაღალდზე გადასატანი: 4 უბანი ქაღალდზე გადასატანია');
    await page.clickEl('#view-dashboard [data-action="paper-open"]');
    assert.deepEqual(await page.eval(`[view, journalTab]`), ['journal', 'moves']);
  });

  run('დემო: მფლობელს თავისი საქმეც აქვს, გადამრთველი მაშინვე მუშაობს და ნამდვილ კრებას არ ეხება', async () => {
    const saved = await page.eval(`localStorage.getItem('ubnebi.focusMode')`);
    await page.eval(`(LocalStore.enterDemo(), true)`).catch(() => {});
    await page.waitFor(`window.LocalStore && LocalStore.demo && state.members.length > 10 && document.querySelector('#focusNav .focus-switch')`, { timeout: 20000, message: 'დემო' });
    const nav = () => page.eval(`[...document.querySelectorAll('#sideNav .tab[data-view]')].filter((b) => !b.closest('[hidden]')).map((b) => b.dataset.view)`);
    const all = await nav();
    assert.ok(all.includes('stand') && all.includes('territories'));
    assert.equal(await page.eval(`focusMode()`), 'all');
    await page.clickEl('#focusNav [data-id="mine"]');
    assert.equal(await page.eval(`focusMode()`), 'mine');
    assert.equal(await page.eval(`!!document.querySelector('#focusForm')`), false, 'მოსანიშნი ფანჯარა არ იხსნება');
    const mine = await nav();
    assert.ok(mine.includes('territories') && !mine.includes('reports') && !mine.includes('stand') && !mine.includes('midweek'), mine.join());
    assert.equal(await page.eval(`document.querySelector('#sideNav .nav-mygroup').hidden`), false, 'ზედამხედველს „ანგარიშების“ ნაცვლად „ჩემი ჯგუფი“');
    assert.deepEqual(await page.eval(`focusReportGroups()`), ['demo-g1']);
    await page.clickEl('#focusNav [data-id="all"]');
    assert.deepEqual(await nav(), all);
    await page.clickEl('#focusNav [data-id="mine"]');
    assert.equal(await page.eval(`localStorage.getItem('ubnebi.focusMode')`), saved);
  });

  run('კონსოლში შეცდომა არ არის', async () => {
    assert.deepEqual(page.consoleErrors.filter((x) => !/Failed to load|net::/.test(x)), []);
  });
});
