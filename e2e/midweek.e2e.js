'use strict';

/* =========================================================
   შუა კვირის შეხვედრა: სახელი სიიდან ირჩევა, მსახურებაში დებიც ჩანან და მეორე ადამიანი არჩევითია, დავალება ემატება,
   იშლება და წუთები იცვლება, მთლიანი ცხრილი სხვადასხვა რაოდენობის დავალებიან კვირებსაც ერთად აჩვენებს.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;

const V = '#view-midweek';
const week = (i) => page.eval(`mwPeriod().weeks[${i}]`);
const set = (i, f, value) => page.eval(`mwPage.put(mwPage.sel, ${i}, '${f}', ${JSON.stringify(value)})`);
const picked = (row) => page.waitFor(`document.querySelector('#wkSheet') && mwPage.pick && mwPage.pick.row === '${row}' && !mwPage.busy && Date.now() > mwPage.readyAt`, { message: `არჩევანი: ${row}` });
const pick = async (row) => {
  await page.clickEl(`${V} .mt-r[data-id="${row}"]`);
  await picked(row);
};
const people = () => page.eval(`[...document.querySelectorAll('#wkPeople .sp-row')].map((x) => x.dataset.id)`);
const choose = (name) => page.clickEl(`#wkPeople [data-id="${name}"]`);
const close = async () => {
  await page.clickEl('#modal-root [data-close]');
  await page.waitFor('!mwPage.pick', { message: 'დაიხურა' });
};

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('midweek@e2e.test');
  await page.eval(`(async () => {
    for (const [name, gender] of [['გიორგი', 'm'], ['ლევანი', 'm'], ['ნინო', 'f'], ['მარიამი', 'f']]) await LocalStore.request('POST', '/api/members', { name, gender });
    await refresh();
    switchView('midweek');
    return true;
  })()`);
});
after(async () => {
  if (env) await env.stop();
});

describe('შუა კვირის შეხვედრა', { concurrency: false }, () => {
  it('პერიოდი იქმნება; კვირა სექციებად ჩანს და აკლია 14 ადგილი', async (t) => {
    if (skip) return t.skip(skip);
    await page.clickEl(`${V} [data-action="mw-new"]`);
    await page.waitFor(`document.querySelector('#wkForm')`, { message: 'ფორმა' });
    await page.eval(`(() => { const f = document.querySelector('#wkForm'); f.elements.start.value = '2026-07-29'; f.elements.weeks.value = '3'; f.requestSubmit(); return true; })()`);
    await page.waitFor(`document.querySelectorAll('${V} .mt-strip button').length === 3`, { message: 'სამი კვირა' });
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('${V} .mt-sec h2')].map((x) => x.textContent)`), ['ღვთის სიტყვის საუნჯე', 'ქრისტიანული მსახურება', 'ქრისტიანული ცხოვრება']);
    // 9 ერთადგილიანი, ორი მიკროფონი, სამი დავალება (თითოში ერთი აუცილებელია) და ერთი მოხსენება
    assert.equal(await page.eval(`mwPage.model().weeks[0].miss`), 14);
  });

  it('ძმების დავალებაზე მხოლოდ ძმები ჩანან, მსახურებაში ყველა; მეორე ადამიანი არჩევითია', async (t) => {
    if (skip) return t.skip(skip);
    await pick('reading');
    assert.deepEqual((await people()).sort(), ['გიორგი', 'ლევანი']);
    await choose('გიორგი');
    await picked('ministry.0');
    const all = await people();
    assert.deepEqual([...all].sort(), ['გიორგი', 'ლევანი', 'მარიამი', 'ნინო']);
    assert.equal(all[3], 'გიორგი', 'ამ კვირაში დაკავებული ბოლოშია');
    await choose('ნინო');
    await page.waitFor(`mwPeriod().weeks[0].ministry[0].a === 'ნინო'`);
    await picked('ministry.0');
    assert.equal(await page.eval(`mwPage.model().weeks[0].miss`), 12, 'ერთი კაცი საკმარისია');
    await page.clickEl('#wkSheet [data-action="mw-next"]');
    await picked('ministry.1');
    assert.equal(await page.eval(`document.querySelector('#wkPeople [data-id="ნინო"] .mt-warn') !== null`), true);
    await choose('მარიამი');
    await page.waitFor(`mwPeriod().weeks[0].ministry[1].a === 'მარიამი'`);
    await picked('ministry.1');
    await choose('ლევანი');
    await picked('ministry.2');
    assert.deepEqual((await week(0)).ministry.map((m) => [m.min, m.a, m.b]), [[3, 'ნინო', ''], [4, 'მარიამი', 'ლევანი'], [5, '', '']]);
    await close();
  });

  it('ისტორია დავალების სახეობით ითვლება და არა ნომრით', async (t) => {
    if (skip) return t.skip(skip);
    await page.clickEl(`${V} [data-action="mw-week"][data-id="1"]`);
    await pick('ministry.0');
    assert.match(await page.eval(`document.querySelector('#wkPeople [data-id="მარიამი"]').textContent`), /ბოლოს: 29 ივლისი/);
    assert.match(await page.eval(`document.querySelector('#wkPeople [data-id="გიორგი"]').textContent`), /ჯერ არ ჰქონია/);
    await close();
    await page.clickEl(`${V} [data-action="mw-week"][data-id="0"]`);
  });

  it('დავალება ემატება, წუთები იცვლება, წაშლა სახელიანზე ეკითხება', async (t) => {
    if (skip) return t.skip(skip);
    await page.clickEl(`${V} [data-action="mw-add"][data-id="ministry"]`);
    await picked('ministry.3');
    await page.clickEl('#wkSheet [data-action="mw-min"][data-id="1"]');
    await page.waitFor('mwPeriod().weeks[0].ministry[3].min === 4', { message: 'წუთი' });
    await page.waitFor(`document.querySelector('#wkSheet .mt-min b').textContent.startsWith('4')`, { message: 'წუთი ჩანს' });
    await page.clickEl('#wkSheet [data-action="mw-del"]'); // ცარიელი უკითხავად იშლება
    await page.waitFor('mwPeriod().weeks[0].ministry.length === 3', { message: 'წაიშალა' });
    await pick('ministry.0');
    await page.clickEl('#wkSheet [data-action="mw-del"]');
    await page.waitFor(`document.querySelector('#cfYes')`, { message: 'დადასტურება' });
    await page.clickEl('#cfYes');
    await page.waitFor('mwPeriod().weeks[0].ministry.length === 2', { message: 'სახელიანი წაიშალა' });
    assert.equal((await week(0)).ministry[0].a, 'მარიამი');
    // ერთადერთი მოხსენება არ იშლება; მეორის დამატების შემდეგ ორივე დანომრილია
    await pick('living.0');
    assert.equal(await page.eval(`document.querySelectorAll('#wkSheet [data-action="mw-del"]').length`), 0);
    await close();
    await page.clickEl(`${V} [data-action="mw-add"][data-id="living"]`);
    await picked('living.1');
    await choose('გიორგი');
    await page.waitFor(`mwPeriod().weeks[0].living[1].assignee === 'გიორგი'`, { message: 'მოხსენება' });
    await close();
    assert.match(await page.eval(`document.querySelector('${V} .mt-r[data-id="living.1"]').textContent`), /2\. მოხსენება.*გიორგი.*ამ კვირაში კიდევ: ბიბლიის კითხვა/);
  });

  it('ერთდროული შენახვები ერთმანეთს არ შლის', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`Promise.all([mwPage.put(mwPage.sel, 2, 'chairman', 'ა'), mwPage.put(mwPage.sel, 2, 'ministry.2.b', 'ბ'), mwPage.put(mwPage.sel, 2, 'living.0.assignee', 'გ')]).then(() => true)`);
    const w = await week(2);
    assert.deepEqual([w.chairman, w.ministry[2].b, w.living[0].assignee], ['ა', 'ბ', 'გ']);
  });

  it('მთლიანი ცხრილი: ყველა კვირა ერთად, ზედმეტი დავალება სხვა კვირაში ცარიელია, უჯრა არჩევანს ხსნის', async (t) => {
    if (skip) return t.skip(skip);
    await page.clickEl(`${V} [data-action="mw-tab"][data-id="all"]`);
    await page.waitFor(`document.querySelector('${V} .mt-all')`, { message: 'ცხრილი' });
    assert.equal(await page.eval(`document.querySelectorAll('${V} .mt-all thead th').length`), 3);
    assert.equal(await page.eval(`document.querySelectorAll('${V} .mt-all .mt-group').length`), 3);
    assert.equal(await page.eval(`document.querySelectorAll('${V} .mt-all [data-id="1|living.1"]').length`), 0, 'მეორე კვირას მეორე მოხსენება არ აქვს');
    assert.match(await page.eval(`document.querySelector('${V} .mt-all [data-id="0|living.1"]').textContent`), /გიორგი/);
    // პირველ კვირაში პირველი დავალება ახლა 4-წუთიანია, სხვებში 3 — განსხვავებული დრო უჯრაში წერია
    assert.match(await page.eval(`document.querySelector('${V} .mt-all [data-id="0|ministry.0"]').textContent`), /4 წთ/);
    assert.match(await page.eval(`document.querySelector('${V} .mt-all [data-id="1|ministry.0"]').textContent`), /3 წთ/);
    assert.ok((await page.eval(`[...document.querySelectorAll('${V} .mt-all tbody th[scope=row]')].map((x) => x.textContent).join()`)).includes('1. მოხსენება'), 'ორი მოხსენება დანომრილია');
    // ნაწილების რიგი არ ირევა: ბოლო სტრიქონი დასკვნითი ლოცვაა
    assert.equal(await page.eval(`[...document.querySelectorAll('${V} .mt-all tbody th[scope=row]')].pop().textContent`), 'დასკვნითი ლოცვა');
    await page.clickEl(`${V} .mt-all [data-id="1|conductor"]`);
    await picked('conductor');
    assert.equal(await page.eval('mwPage.week'), 1);
    await close();
    const cards = await page.eval(`(() => { const d = document.createElement('div'); d.innerHTML = Views.week.cards(mwPage.model()); return [d.querySelectorAll('.mt-card').length, d.textContent.includes('მარიამი')]; })()`);
    assert.deepEqual(cards, [3, true]);
  });

  it('ნახვა დამტკიცებამდე: იგივე ფურცელი კომპიუტერზეც და ტელეფონზეც; გადიდება, Excel და ბეჭდვა იქვეა', async (t) => {
    if (skip) return t.skip(skip);
    for (const w of [1280, 375]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: 812, deviceScaleFactor: 1, mobile: w < 700 });
      await page.eval(`(document.querySelector('#toast').click(), true)`); // წინა შენახვის შეტყობინება ტელეფონზე ღილაკს ეფარება
      await page.waitFor(`!!document.querySelector('#view-midweek .sp') === ${w < 700} && document.querySelector('#view-midweek .page-head [data-action="mw-view"]')`, { message: 'ღილაკი „ნახვა“' });
      await page.clickEl('#view-midweek .page-head [data-action="mw-view"]');
      await page.waitFor(`document.querySelector('#paperView .paper-sheet')`, { message: 'ფურცელი' });
      assert.equal(await page.eval(`(() => { const d = document.createElement('div'); d.innerHTML = Views.midweek.paper(mwPaperModel(mwPeriod())); return document.querySelector('#paperView .paper-sheet').textContent === d.textContent; })()`), true, 'ზუსტად ის, რაც დაიბეჭდება');
      const fits = () => page.eval(`(() => { const b = document.querySelector('#paperView'); return b.scrollWidth <= b.clientWidth + 1; })()`);
      assert.equal(await fits(), true, 'მთელი ფურცელი ეტევა');
      if (w === 375) {
        await page.clickEl('.paper-zoom [data-zoom="in"]');
        assert.equal(await fits(), false, 'გადიდებულია');
        await page.clickEl('.paper-zoom [data-zoom="all"]');
        assert.equal(await fits(), true);
      }
      assert.deepEqual(await page.eval(`['#paperViewPrint', '#paperViewXlsx'].map((x) => !!document.querySelector(x))`), [true, true]);
      await page.eval('(closeModal(true), true)');
    }
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  });

  it('ფურცელი და Excel იმავე მონაცემს აჩვენებს; ორი გვერდის ღილაკები ერთმანეთს არ ერევა', async (t) => {
    if (skip) return t.skip(skip);
    const paper = await page.eval(`Views.midweek.paper(mwPaperModel(mwPeriod()))`);
    assert.match(paper, /მარიამი \/ ლევანი/);
    assert.ok((await page.eval(`Ubnebi.xlsx.build([Ubnebi.midweek.sheet(mwPeriod(), {})]).length`)) > 1000);
    await set(0, 'conductor', 'ლევანი');
    assert.equal(await page.eval(`(state.settings.meetings || { periods: [] }).periods.length`), 0);
  });
});
