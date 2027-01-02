'use strict';

/* =========================================================
   ჟურნალი: S-13 ფურცელი — ერთ ეკრანზე ერთი ფურცელი, გადაფურცვლა, გასწორება, ბეჭდვა ერთ A4-ზე.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let page;

const size = (width) => page.send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: width < 700 });
const heads = () => page.eval(`[...document.querySelectorAll('#journalBody .s13 thead tr:first-child th')].map((x) => (x.lastChild && x.childNodes[1] ? x.childNodes[1].textContent.trim() : ''))`);
const cell = (row, col) => page.eval(`[...document.querySelectorAll('#journalBody .s13 tbody tr')[${row}].children[${col}].querySelectorAll('b, span')].map((x) => x.textContent)`);
const pdfPages = async () => {
  const { data } = await page.send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true });
  return (Buffer.from(data, 'base64').toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
};

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('journal@e2e.test');
  await size(1280);
  await page.eval(`(async () => {
    window.print = () => { window.__printed = (window.__printed || 0) + 1; };
    for (const n of ['1', '2', '3', '5', '6', '7']) {
      const fd = new FormData();
      fd.append('number', n);
      await LocalStore.request('POST', '/api/territories', fd);
    }
    for (const name of ['ნინო ბერიძე', 'კონსტანტინე გელაშვილი-ამაღლობელი']) await LocalStore.request('POST', '/api/members', { name });
    await refresh();
    const t = (n) => state.territories.find((x) => x.number === n).id;
    const m = (i) => state.members.find((x) => x.name.startsWith(i ? 'კონს' : 'ნინო')).id;
    const one = await LocalStore.request('POST', '/api/assignments', { territoryId: t('1'), memberId: m(0), assignedAt: '2026-01-05', dueAt: '2026-05-05' });
    await LocalStore.request('POST', '/api/assignments/' + one.id + '/return', { returnedAt: '2026-03-09' });
    await LocalStore.request('POST', '/api/assignments', { territoryId: t('1'), memberId: m(1), assignedAt: '2026-04-01', dueAt: '2026-08-01' });
    await LocalStore.request('POST', '/api/assignments', { territoryId: t('7'), memberId: m(0), assignedAt: '2026-06-02', dueAt: '2026-10-02' });
    await refresh();
    switchView('journal');
  })()`);
  await page.clickEl('#movesS13');
  await page.clickEl('#sheetAll');
});
after(async () => {
  if (env) await env.stop();
});

describe('ჟურნალი: S-13 ფურცელი', { concurrency: false }, () => {
  it('ერთი ფურცელი: 5 უბანი, სახელი და ქვემოთ ორი თარიღი; გამოტოვებული ნომერი ცარიელი სვეტია', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(await heads(), ['1', '2', '3', '4', '5']);
    assert.deepEqual(await cell(0, 0), ['ნინო ბერიძე', '05.01.26', '09.03.26']);
    assert.deepEqual(await cell(1, 0), ['კონსტანტინე გელაშვილი-ამაღლობელი', '01.04.26', '']);
    assert.equal(await page.eval(`document.querySelectorAll('.s13 th.is-missing').length`), 1);
  });

  it('გადაფურცვლა ღილაკით, ისრით და სიიდან', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(await page.eval(`document.querySelector('#sheetPrev').disabled`), true);
    await page.clickEl('#sheetNext');
    assert.deepEqual((await heads()).slice(0, 2), ['6', '7']);
    assert.deepEqual(await cell(0, 1), ['ნინო ბერიძე', '02.06.26', '']);
    assert.equal(await page.eval(`document.querySelector('#sheetNext').disabled`), true);
    await page.eval(`(document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })), true)`);
    assert.equal((await heads())[0], '1');
    await page.eval(`(() => { const s = document.querySelector('#sheetPick'); s.value = '1'; s.dispatchEvent(new Event('change')); return true; })()`);
    assert.equal((await heads())[0], '6');
  });

  it('ჩანაწერზე დაჭერა გასწორებას ხსნის და შენახვის შემდეგ იგივე ფურცელი რჩება', async (t) => {
    if (skip) return t.skip(skip);
    await page.clickEl('#journalBody .s13 tbody button');
    await page.waitFor(`document.querySelector('#asgForm')`, { message: 'გასწორების ფორმა' });
    await page.eval(`(() => { const f = document.querySelector('#asgForm'); f.assignedAt.value = '2026-06-03'; f.requestSubmit(); return true; })()`);
    await page.waitFor(`!document.querySelector('#asgForm') && document.querySelector('.s13 tbody').textContent.includes('03.06.26')`, { message: 'შესწორებული თარიღი' });
    assert.equal((await heads())[0], '6');
  });

  it('მონიშვნამდე: პროგრამაში ჩაწერილი წითელია, ქაღალდიდან შემოტანილი არა', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(async () => {
      await LocalStore.request('POST', '/api/assignments/import', { rows: [{ territoryId: state.territories.find((x) => x.number === '6').id, memberId: state.members[0].id, assignedAt: '2025-01-05', returnedAt: '2025-02-06' }] });
      await refresh();
    })()`);
    await page.waitFor(`document.querySelector('.s13 tbody').textContent.includes('06.02.25')`, { message: 'შემოტანილი ჩანაწერი' });
    // ახალი გაცემა: სახელიც და თარიღიც; შემოტანილი №6 ჩვეულებრივია
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('.s13 .to-paper')].map((x) => x.textContent)`), ['ნინო ბერიძე', '03.06.26']);
    await page.clickEl('#movesTime');
    await page.eval(`(() => { const s = document.querySelector('#movesPeriod'); s.value = 'all'; s.dispatchEvent(new Event('change')); return true; })()`);
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('.moves-table tbody tr')].map((r) => r.children[4].textContent)`), ['წერია', 'წერია', 'ჩასაწერია', 'ჩასაწერია', 'ჩასაწერია', 'ჩასაწერია']);
    await page.clickEl('#movesS13');
    // მარტო ჩასაწერი: სხვადასხვა ფურცლის უბნები გვერდიგვერდ, შემოტანილი №6 და ცარიელი უბნები არ ჩანს
    await page.clickEl('#sheetTodo');
    assert.deepEqual(await heads(), ['1', '7']);
    assert.deepEqual(await cell(0, 1), ['ნინო ბერიძე', '03.06.26', '']);
    assert.equal(await page.eval(`document.querySelectorAll('#journalBody .s13 tbody tr').length`), 2);
    assert.equal(await page.eval(`!!document.querySelector('#sheetPick')`), false);
  });

  it('ქაღალდზე გადატანის შემდეგ: ძველი გაცემა ჩვეულებრივად, ახალი დაბრუნება წითლად; მარტო ის უბანი ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(async () => {
      await api('PUT', '/api/settings', { paperMarkAt: new Date().toISOString() });
      await new Promise((r) => setTimeout(r, 20));
      const a = state.assignments.find((x) => x.assignedAt === '2026-06-03');
      await LocalStore.request('POST', '/api/assignments/' + a.id + '/return', { returnedAt: '2026-07-01' });
      await refresh();
    })()`);
    await page.waitFor(`document.querySelectorAll('.s13 .to-paper').length === 1`, { message: 'ახალი დაბრუნება' });
    assert.equal(await page.eval(`document.querySelector('.s13 .to-paper').textContent`), '01.07.26');
    assert.deepEqual(await heads(), ['7']);
    assert.deepEqual(await cell(0, 0), ['ნინო ბერიძე', '03.06.26', '01.07.26']);
    await page.clickEl('#journalPrint');
    assert.equal(await page.eval(`document.querySelectorAll('#printRoot .s13 tbody tr').length`), 1);
    assert.equal(await pdfPages(), 1);
    await page.eval(`(window.dispatchEvent(new Event('afterprint')), true)`);
    // ყველა ფურცელი: სრული S-13
    await page.clickEl('#sheetAll');
    assert.equal(await page.eval(`document.querySelectorAll('#sheetPick option').length`), 2);
    assert.equal((await heads())[0], '6');
  });

  it('ბეჭდვა: ერთი ფურცელი ერთ A4-ზე, ყველა სტრიქონით; „ყველა ფურცელი“ — თითო გვერდზე', async (t) => {
    if (skip) return t.skip(skip);
    for (const rows of [25, 40]) {
      await page.eval(`(() => { const s = document.querySelector('#sheetRows'); s.value = '${rows}'; s.dispatchEvent(new Event('change')); return true; })()`);
      await page.clickEl('#journalPrint');
      assert.equal(await page.eval(`document.querySelectorAll('#printRoot .s13 tbody tr').length`), rows);
      assert.equal(await pdfPages(), 1, `${rows} სტრიქონი ერთ გვერდზე`);
      await page.eval(`(window.dispatchEvent(new Event('afterprint')), true)`);
      await page.clickEl('#sheetPrintAll');
      assert.equal(await pdfPages(), 2, 'ორი ფურცელი');
      await page.eval(`(window.dispatchEvent(new Event('afterprint')), true)`);
    }
  });

  it('ტელეფონზე ფურცელი მთლიანად ეტევა, გვერდზე გადაწევის გარეშე', async (t) => {
    if (skip) return t.skip(skip);
    await size(375);
    await page.eval(`(sheetGo(0), true)`);
    assert.ok((await page.eval(`document.documentElement.scrollWidth`)) <= 375);
    assert.deepEqual(await page.eval(`(() => { const r = document.querySelector('.s13').getBoundingClientRect(); return [r.left >= 0, r.right <= 375]; })()`), [true, true]);
    assert.deepEqual(page.consoleErrors.filter((x) => !/Failed to load|net::/.test(x)), []);
  });
});
