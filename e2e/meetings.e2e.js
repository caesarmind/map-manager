'use strict';

/* =========================================================
   შეხვედრის განრიგი (საჯარო შეხვედრა და „საგუშაგო კოშკის“ შესწავლა): პერიოდი იქმნება, ველები ხელით ივსება,
   ლოცვა მომხსენებელს მიჰყვება, დამთხვევა ინიშნება, წინა პერიოდი ისტორიაში რჩება.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;

const set = async (key, value) => {
  await page.eval(`(() => { const i = document.querySelector('#view-meetings [data-mt="${key}"]'); i.focus(); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const [i, f] = key.split('|');
  await page.waitFor(`(() => { const p = mtPeriod(); return p && p.weeks[${i}].${f} === ${JSON.stringify(value)}; })()`, { message: `შენახვა ${key}` });
};
const val = (key) => page.eval(`document.querySelector('#view-meetings [data-mt="${key}"]').value`);
const newPeriod = async (start, weeks) => {
  await page.clickEl('#view-meetings [data-action="mt-new"]');
  await page.waitFor(`document.querySelector('#mtForm')`, { message: 'პერიოდის ფორმა' });
  await page.eval(`(() => { const f = document.querySelector('#mtForm'); ${start ? `f.elements.start.value = '${start}';` : ''} ${weeks ? `f.elements.weeks.value = '${weeks}';` : ''} f.requestSubmit(); return true; })()`);
  await page.waitFor(`!document.querySelector('#mtForm')`, { message: 'ფორმა დაიხურა' });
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

describe('შეხვედრის განრიგი', { concurrency: false }, () => {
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
    assert.equal(await page.eval(`document.querySelectorAll('#view-meetings .mt-week').length`), 0);
    await newPeriod('2026-07-26');
    await page.waitFor(`document.querySelectorAll('#view-meetings .mt-week').length === 5`, { message: 'ხუთი კვირა' });
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#view-meetings .mt-date b')].map((x) => x.textContent)`), ['26/07', '02/08', '09/08', '16/08', '23/08']);
  });

  it('სიაში მხოლოდ აქტიური ძმებია', async (t) => {
    if (skip) return t.skip(skip);
    await page.waitFor(`document.querySelectorAll('#mtBrothers option').length === 1`, { message: 'ძმების სია' });
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#mtBrothers option')].map((o) => o.value)`), ['ძმა გიორგი']);
  });

  it('ხელით შევსება: ლოცვა მომხსენებელს მიჰყვება, სანამ სხვას არ ჩაწერენ; დამთხვევა ყვითლდება', async (t) => {
    if (skip) return t.skip(skip);
    await set('0|chairman', 'მიხო სვანიძე');
    await set('0|speaker', 'გიორგი ქარჩავა');
    assert.equal(await val('0|prayer'), 'გიორგი ქარჩავა');
    await set('0|speaker', 'იაკობი ქუთელია');
    assert.equal(await val('0|prayer'), 'იაკობი ქუთელია');
    await set('0|prayer', 'სხვა ძმა');
    await set('0|speaker', 'ლუკა აბულაძე');
    assert.equal(await val('0|prayer'), 'სხვა ძმა');
    assert.equal(await page.eval(`document.querySelectorAll('#view-meetings .mt-in--clash').length`), 0);
    await set('0|reader', 'შოთა გოგია');
    await set('0|mic2', 'შოთა გოგია');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#view-meetings .mt-in--clash')].map((x) => x.dataset.mt)`), ['0|reader', '0|mic2']);
  });

  it('ფურცელი და Excel იმავე მონაცემს აჩვენებს', async (t) => {
    if (skip) return t.skip(skip);
    const paper = await page.eval(`Views.meetings.paper(mtPaperModel(mtPeriod()))`);
    assert.match(paper, /26\/07/);
    assert.match(paper, /ლუკა აბულაძე/);
    assert.equal(await page.eval(`fitPaper(Views.meetings.paper(mtPaperModel(mtPeriod()))).fits`), true);
    assert.ok((await page.eval(`Ubnebi.xlsx.build([Ubnebi.meetings.sheet(mtPeriod(), {})]).length`)) > 1000);
  });

  it('ახალი პერიოდი წინას აგრძელებს; წინა გრაფიკი სიიდან იხსნება და ჩანაწერები ადგილზეა', async (t) => {
    if (skip) return t.skip(skip);
    await newPeriod();
    await page.waitFor(`document.querySelector('#mtPeriod') && document.querySelector('#mtPeriod').options.length === 2`, { message: 'ორი პერიოდი' });
    assert.equal(await page.eval(`document.querySelector('#view-meetings .mt-date b').textContent`), '30/08');
    assert.equal(await val('0|chairman'), '');
    await page.eval(`(() => { const s = document.querySelector('#mtPeriod'); s.value = '2026-07-26'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await page.waitFor(`document.querySelector('#view-meetings .mt-date b').textContent === '26/07'`, { message: 'წინა პერიოდი' });
    assert.equal(await val('0|chairman'), 'მიხო სვანიძე');
  });

  it('პერიოდის ფორმა: კვირების შემცირება ეკითხება, თუ ჩანაწერი იკარგება; წაშლა პერიოდს აქრობს', async (t) => {
    if (skip) return t.skip(skip);
    await set('4|chairman', 'ბოლო კვირა');
    await page.clickEl('#view-meetings [data-action="mt-period"]');
    await page.waitFor(`document.querySelector('#mtForm')`, { message: 'ფორმა' });
    await page.eval(`(() => { const f = document.querySelector('#mtForm'); f.elements.weeks.value = '4'; f.requestSubmit(); return true; })()`);
    await page.waitFor(`document.querySelector('#cfYes')`, { message: 'დადასტურება' });
    await page.clickEl('#cfYes');
    await page.waitFor(`document.querySelectorAll('#view-meetings .mt-week').length === 4`, { message: 'ოთხი კვირა' });
    await page.clickEl('#view-meetings [data-action="mt-period"]');
    await page.waitFor(`document.querySelector('#mtForm [data-mtf="delete"]')`, { message: 'წაშლის ღილაკი' });
    await page.clickEl('#mtForm [data-mtf="delete"]');
    await page.waitFor(`document.querySelector('#cfYes')`, { message: 'დადასტურება' });
    await page.clickEl('#cfYes');
    await page.waitFor(`state.settings.meetings.periods.length === 1`, { message: 'ერთი პერიოდი' });
    assert.equal(await page.eval(`state.settings.meetings.periods[0].start`), '2026-08-30');
  });
});
