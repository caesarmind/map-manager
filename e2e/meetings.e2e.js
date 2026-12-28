'use strict';

/* =========================================================
   საგუშაგო განრიგი (საჯარო შეხვედრა და „საგუშაგო კოშკის“ შესწავლა): პერიოდი იქმნება, სახელი სიიდან ირჩევა და შემდეგ
   ცარიელზე გადადის, ლოცვა მომხსენებელს მიჰყვება, დამთხვევა ჩანს, მთლიანი ცხრილი ყველა კვირას აჩვენებს.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;

const V = '#view-meetings';
const field = (i, f) => page.eval(`mtPeriod().weeks[${i}].${f}`);
/** ველის ჩაწერა ისე, როგორც არჩევისას იწერება. */
const set = (key, value) => page.eval(`mtPage.put(mtPage.sel, ${key.split('|')[0]}, '${key.split('|')[1]}', ${JSON.stringify(value)})`);
const pick = async (row) => {
  await page.clickEl(`${V} .mt-r[data-id="${row}"]`);
  await page.waitFor(`document.querySelector('#wkSheet') && mtPage.pick.row === '${row}'`, { message: `არჩევანი: ${row}` });
};
const type = (id, value) => page.eval(`(() => { const i = document.querySelector('#${id}'); i.focus(); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const enter = (id) => page.eval(`(document.querySelector('#${id}').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })), true)`);
const ready = () => page.waitFor(`Date.now() > mtPage.readyAt && !mtPage.busy`);
const weeksOf = (sel) => page.eval(`[...document.querySelectorAll('${V} ${sel}')].map((x) => x.textContent)`);
const newPeriod = async (start, weeks) => {
  await page.eval(`(document.querySelector('#view-meetings [data-action="mt-new"]').click(), true)`);
  await page.waitFor(`document.querySelector('#wkForm')`, { message: 'პერიოდის ფორმა' });
  await page.eval(`(() => { const f = document.querySelector('#wkForm'); ${start ? `f.elements.start.value = '${start}';` : ''} ${weeks ? `f.elements.weeks.value = '${weeks}';` : ''} f.requestSubmit(); return true; })()`);
  await page.waitFor(`!document.querySelector('#wkForm')`, { message: 'ფორმა დაიხურა' });
};

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('meetings@e2e.test');
});
after(async () => {
  if (env) await env.stop();
});

describe('საგუშაგო განრიგი', { concurrency: false }, () => {
  it('ცარიელ გვერდზე მინიშნებაა; ახალი პერიოდი ხუთ კვირას ქმნის სწორი თარიღებით', async (t) => {
    if (skip) return t.skip(skip);
    // ცარიელ მოწყობილობაზე საწყისი ეკრანია — ჯერ მაუწყებლები ემატება (ძმა, და და უნიშნო)
    await page.eval(`(async () => {
      await LocalStore.request('POST', '/api/members', { name: 'ძმა გიორგი', gender: 'm' });
      await LocalStore.request('POST', '/api/members', { name: 'და ნინო', gender: 'f' });
      await LocalStore.request('POST', '/api/members', { name: 'უნიშნო ლევანი' });
      await refresh();
      return true;
    })()`);
    await page.waitFor(`(view !== 'meetings' && switchView('meetings'), (document.querySelector('#view-meetings [data-action="mt-new"]') || {}).offsetWidth > 0)`, { message: 'გვერდი' });
    assert.equal(await page.eval(`document.querySelectorAll('#view-meetings .mt-strip').length`), 0);
    assert.equal(await page.eval(`document.querySelector('#view-meetings h1').textContent`), 'საგუშაგო განრიგი');
    await newPeriod('2026-07-26');
    await page.waitFor(`document.querySelectorAll('#view-meetings .mt-strip button').length === 5`, { message: 'ხუთი კვირა' });
    assert.deepEqual(await weeksOf('.mt-short'), ['26.07', '02.08', '09.08', '16.08', '23.08']);
  });

  it('სიაში მხოლოდ ძმებია; არჩევის შემდეგ შემდეგ ცარიელ ადგილზე გადადის; სტუმარი ხელით იწერება', async (t) => {
    if (skip) return t.skip(skip);
    await pick('chairman');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#wkPeople .sp-row')].map((x) => x.dataset.id)`), ['ძმა გიორგი']);
    await page.clickEl('#wkPeople .sp-row');
    await page.waitFor(`mtPage.pick && mtPage.pick.row === 'speaker'`, { message: 'მომხსენებელზე გადავიდა' });
    assert.equal(await field(0, 'chairman'), 'ძმა გიორგი');
    assert.match(await page.eval(`document.querySelector('#wkPeople').textContent`), /ამ კვირაში უკვე: თავმჯდომარე/);
    await ready();
    await type('wkQ', 'სტუმარი ძმა');
    await enter('wkQ');
    await page.waitFor(`mtPage.pick && mtPage.pick.row === 'talk'`, { message: 'თემაზე გადავიდა' });
    assert.equal(await field(0, 'speaker'), 'სტუმარი ძმა');
    assert.equal(await field(0, 'prayer'), 'სტუმარი ძმა');
    await type('wkVal', 'რა გვაძლევს იმედს');
    await enter('wkVal');
    await page.waitFor(`mtPage.pick && mtPage.pick.row === 'song'`, { message: 'სიმღერაზე გადავიდა' });
    assert.equal(await field(0, 'talk'), 'რა გვაძლევს იმედს');
    // აკრეფილი დახურვისასაც ინახება
    await type('wkVal', '111');
    await page.clickEl('#modal-root [data-close]');
    await page.waitFor(`mtPeriod().weeks[0].song === '111' && !mtPage.pick`, { message: 'სიმღერა შეინახა' });
    assert.equal(await page.eval(`document.querySelector('${V} .mt-r[data-id="talk"] b').textContent`), 'რა გვაძლევს იმედს');
  });

  it('წყვილი: ორივე აქვე ირჩევა, მოხსნა ადგილს ათავისუფლებს; შევსებული ადგილის შეცვლა ფანჯარას ხურავს', async (t) => {
    if (skip) return t.skip(skip);
    await pick('mics');
    await type('wkQ', 'პირველი ძმა');
    await enter('wkQ');
    await page.waitFor(`mtPeriod().weeks[0].mic1 === 'პირველი ძმა'`);
    await ready();
    assert.equal(await page.eval('mtPage.pick.row'), 'mics');
    await type('wkQ', 'მეორე ძმა');
    await enter('wkQ');
    await page.waitFor(`mtPage.pick && mtPage.pick.row === 'conductor'`, { message: 'შემდეგი ცარიელი' });
    await pick('mics');
    await page.clickEl('#wkSheet [data-action="mt-off"][data-id="mic1"]');
    await page.waitFor(`!mtPeriod().weeks[0].mic1 && document.querySelector('#wkQ')`, { message: 'მოიხსნა' });
    assert.equal(await field(0, 'mic2'), 'მეორე ძმა');
    await ready();
    await pick('chairman');
    await type('wkQ', 'ახალი თავმჯდომარე');
    await enter('wkQ');
    await page.waitFor(`!mtPage.pick && !document.querySelector('#wkSheet')`, { message: 'დაიხურა' });
    assert.equal(await field(0, 'chairman'), 'ახალი თავმჯდომარე');
  });

  it('ლოცვა მომხსენებელს მიჰყვება, სანამ სხვას არ ჩაწერენ; დამთხვევა ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await set('0|chairman', 'მიხო სვანიძე');
    await set('0|speaker', 'იაკობი ქუთელია');
    assert.equal(await field(0, 'prayer'), 'იაკობი ქუთელია');
    await set('0|prayer', 'სხვა ძმა');
    await set('0|speaker', 'ლუკა აბულაძე');
    assert.equal(await field(0, 'prayer'), 'სხვა ძმა');
    assert.equal(await page.eval(`document.querySelectorAll('${V} .mt-warn').length`), 0);
    await set('0|reader', 'შოთა გოგია');
    await set('0|mic2', 'შოთა გოგია');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('${V} .mt-warn')].map((x) => x.closest('.mt-r').dataset.id)`), ['reader', 'mics']);
  });

  it('მთლიანი ცხრილი ყველა კვირას ერთად აჩვენებს; უჯრიდან იმავე კვირის არჩევანი იხსნება', async (t) => {
    if (skip) return t.skip(skip);
    await set('3|reader', 'მეოთხე კვირა');
    await page.clickEl(`${V} [data-action="mt-tab"][data-id="all"]`);
    await page.waitFor(`document.querySelector('${V} .mt-all')`, { message: 'ცხრილი' });
    assert.equal(await page.eval(`document.querySelectorAll('${V} .mt-all thead th').length`), 5);
    const text = await page.eval(`document.querySelector('${V} .mt-all').textContent`);
    for (const n of ['ლუკა აბულაძე', 'რა გვაძლევს იმედს', 'მეოთხე კვირა']) assert.ok(text.includes(n), n);
    await page.clickEl(`${V} .mt-all [data-id="3|conductor"]`);
    await page.waitFor(`mtPage.pick && mtPage.pick.row === 'conductor' && mtPage.week === 3 && document.querySelector('#wkSheet')`, { message: 'არჩევანი ცხრილიდან' });
    await page.clickEl('#modal-root [data-close]');
    // ტელეფონზე იგივე კვირები ერთმანეთის ქვემოთ
    const cards = await page.eval(`(() => { const d = document.createElement('div'); d.innerHTML = Views.week.cards(mtPage.model()); return [d.querySelectorAll('.mt-card').length, d.textContent.includes('მეოთხე კვირა')]; })()`);
    assert.deepEqual(cards, [5, true]);
  });

  it('ნახვა დამტკიცებამდე: იგივე ფურცელი კომპიუტერზეც და ტელეფონზეც; გადიდება, Excel და ბეჭდვა იქვეა', async (t) => {
    if (skip) return t.skip(skip);
    for (const w of [1280, 375]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: 812, deviceScaleFactor: 1, mobile: w < 700 });
      await page.eval(`(document.querySelector('#toast').click(), true)`); // წინა შენახვის შეტყობინება ტელეფონზე ღილაკს ეფარება
      await page.waitFor(`!!document.querySelector('#view-meetings .sp') === ${w < 700} && document.querySelector('#view-meetings .page-head [data-action="mt-view"]')`, { message: 'ღილაკი „ნახვა“' });
      await page.clickEl('#view-meetings .page-head [data-action="mt-view"]');
      await page.waitFor(`document.querySelector('#paperView .paper-sheet')`, { message: 'ფურცელი' });
      assert.equal(await page.eval(`(() => { const d = document.createElement('div'); d.innerHTML = Views.meetings.paper(mtPaperModel(mtPeriod())); return document.querySelector('#paperView .paper-sheet').textContent === d.textContent; })()`), true, 'ზუსტად ის, რაც დაიბეჭდება');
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

  it('ფურცელი და Excel იმავე მონაცემს აჩვენებს', async (t) => {
    if (skip) return t.skip(skip);
    const paper = await page.eval(`Views.meetings.paper(mtPaperModel(mtPeriod()))`);
    assert.match(paper, /26\/07/);
    assert.match(paper, /ლუკა აბულაძე/);
    assert.equal(await page.eval(`fitPaper(Views.meetings.paper(mtPaperModel(mtPeriod()))).fits`), true);
    assert.ok((await page.eval(`Ubnebi.xlsx.build([Ubnebi.meetings.sheet(mtPeriod(), {})]).length`)) > 1000);
  });

  it('ახალი პერიოდი წინას აგრძელებს; წინა გრაფიკი ისრით იხსნება და ჩანაწერები ადგილზეა', async (t) => {
    if (skip) return t.skip(skip);
    await newPeriod();
    await page.waitFor(`document.querySelector('#view-meetings .mt-short').textContent === '30.08'`, { message: 'ახალი პერიოდი' });
    assert.equal(await field(0, 'chairman'), '');
    await page.clickEl(`${V} [data-action="mt-open"][data-id="2026-07-26"]`);
    await page.waitFor(`document.querySelector('${V} .mt-short').textContent === '26.07'`, { message: 'წინა პერიოდი' });
    assert.equal(await field(0, 'chairman'), 'მიხო სვანიძე');
  });

  it('პერიოდის ფორმა: კვირების შემცირება ეკითხება, თუ ჩანაწერი იკარგება; წაშლა პერიოდს აქრობს', async (t) => {
    if (skip) return t.skip(skip);
    await set('4|chairman', 'ბოლო კვირა');
    await page.eval(`(meetingActions['mt-period'](), true)`);
    await page.waitFor(`document.querySelector('#wkForm')`, { message: 'ფორმა' });
    await page.eval(`(() => { const f = document.querySelector('#wkForm'); f.elements.weeks.value = '4'; f.requestSubmit(); return true; })()`);
    await page.waitFor(`document.querySelector('#cfYes')`, { message: 'დადასტურება' });
    await page.clickEl('#cfYes');
    await page.waitFor(`document.querySelectorAll('#view-meetings .mt-strip button').length === 4`, { message: 'ოთხი კვირა' });
    await page.eval(`(meetingActions['mt-period'](), true)`);
    await page.waitFor(`document.querySelector('#wkForm [data-wkf="delete"]')`, { message: 'წაშლის ღილაკი' });
    await page.clickEl('#wkForm [data-wkf="delete"]');
    await page.waitFor(`document.querySelector('#cfYes')`, { message: 'დადასტურება' });
    await page.clickEl('#cfYes');
    await page.waitFor(`state.settings.meetings.periods.length === 1`, { message: 'ერთი პერიოდი' });
    assert.equal(await page.eval(`state.settings.meetings.periods[0].start`), '2026-08-30');
  });
});
