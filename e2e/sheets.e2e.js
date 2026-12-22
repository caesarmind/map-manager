'use strict';

/* =========================================================
   სიის ჩასმა და ცხრილად შევსება. ტელეფონზე: ერთი ველი ცხრილის ნაცვლად, ცხრილის რეჟიმები დამალულია.
   კომპიუტერზე: მოკლე ახსნა, ჩასმა პირველ უჯრაში.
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
const shown = (sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.checkVisibility(); })()`);
const text = (sel) => page.eval(`document.querySelector(${JSON.stringify(sel)}).textContent`);
const has = (sel, message) => page.waitFor(`document.querySelector(${JSON.stringify(sel)})`, { message });
const gone = (sel, message) => page.waitFor(`!document.querySelector(${JSON.stringify(sel)})`, { message });
const people = () => page.eval(`state.members.map((m) => m.name + '|' + (m.phone || '')).sort()`);

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('sheets@e2e.test');
  await size(375);
  await page.eval(`(async () => {
    await LocalStore.request('POST', '/api/members', { name: 'ნინო ბერიძე', phone: '555 11 22 33' });
    await LocalStore.request('PUT', '/api/settings', { groups: [{ id: 'g1', name: 'ჯგუფი 1', meetings: [] }] });
    await refresh();
    switchView('members');
  })()`);
});
after(async () => {
  if (env) await env.stop();
});

describe('სიის ჩასმა და ცხრილები', { concurrency: false }, () => {
  it('ტელეფონი: ცხრილის რეჟიმები არ ჩანს, სიის ჩასმა კი ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await has('[data-action="member-menu"]', 'გვერდი');
    await click('[data-action="member-menu"]');
    assert.equal(await shown('.modal [data-action="member-import"]'), true);
    assert.equal(await shown('.modal [data-action="member-sheet"]'), false);
    await page.eval(`(closeModal(true), true)`);
    await click('#memberTabs [data-tab="groups"]');
    await has('[data-action="group-show"]', 'ჯგუფები');
    assert.equal(await shown('[data-action="group-sheet"]'), false);
    await click('#memberTabs [data-tab="list"]');
  });

  it('ტელეფონი: ჩასმული ტექსტიდან ჩანს, ვინ დაემატება, და მხოლოდ ისინი ემატება', async (t) => {
    if (skip) return t.skip(skip);
    await click('[data-action="member-menu"]');
    await click('.modal [data-action="member-import"]');
    await has('#pasteForm', 'ველი');
    assert.equal(await page.eval(`!!document.querySelector('.sheet')`), false);
    assert.doesNotMatch(await text('#pasteForm'), /Ctrl|Shift/);
    assert.equal(await page.eval(`document.querySelector('#pasteSubmit').disabled`), true);
    await type('#pasteForm textarea', '1. გელა ლომიძე 599 12 34 56\n2. ნინო ბერიძე 599 00 00 00\nმაკა დოლიძე');
    assert.match(await text('.paste-list--skip'), /ნინო ბერიძე.*უკვე არსებობს/);
    assert.match(await text('#pasteSubmit'), /\(2\)/);
    const fit = await page.eval(`(() => { const r = document.querySelector('.modal').getBoundingClientRect(); return [r.left, r.right, innerWidth]; })()`);
    assert.ok(fit[0] >= 0 && fit[1] <= 375, `ფანჯარა ეკრანზე ეტევა: ${fit}`);
    await click('#pasteSubmit');
    await gone('#pasteForm', 'დაემატა');
    assert.deepEqual(await people(), ['გელა ლომიძე|599 12 34 56', 'მაკა დოლიძე|', 'ნინო ბერიძე|555 11 22 33']);
  });

  it('ტელეფონი: „ჩასმა“ ბუფერს კითხულობს; თუ ბრაუზერი არ აძლევს, ველში ხელით ჩაისმება', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(window.__clip = 'ეკა კაპანაძე\\t577001122', Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => { if (__clip === null) throw new Error('no'); return __clip; } } }), true)`);
    await click('[data-action="member-menu"]');
    await click('.modal [data-action="member-import"]');
    await has('#pasteBtn', 'ღილაკი');
    await click('#pasteBtn');
    await page.waitFor(`/ეკა კაპანაძე/.test(document.querySelector('#pasteList').textContent)`, { message: 'ჩაისვა' });
    await page.eval(`(__clip = null, true)`);
    await click('#pasteBtn');
    await page.waitFor(`document.activeElement.name === 'list'`, { message: 'ველი აქტიურია' });
    await page.eval(`(closeModal(false), true)`);
  });

  it('კომპიუტერი: მოკლე ახსნა, კლავიშები დაკეცილი; პირველ უჯრაში ჩასმული სია ემატება', async (t) => {
    if (skip) return t.skip(skip);
    await size(1280);
    await page.waitFor(`innerWidth === 1280`, { message: 'ფართო ეკრანი' });
    await click('#view-members .send-menu summary');
    assert.equal(await shown('#view-members [data-action="member-sheet"]'), true);
    await click('[data-action="member-import"]');
    await has('#importForm .sheet', 'ცხრილი');
    assert.equal(await page.eval(`document.querySelector('.sheet-help details').open`), false);
    assert.equal(await page.eval(`document.activeElement === document.querySelector('#importForm td[data-c="0"] input')`), true, 'პირველი უჯრა აქტიურია');
    await page.eval(`(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'სახელი\\tტელეფონი\\nზაზა ხარაძე\\t599000001\\nნინო ბერიძე\\t599000002');
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      return true;
    })()`);
    await page.waitFor(`/\\(1\\)/.test(document.querySelector('#importSubmit').textContent)`, { message: 'ერთი ახალია' });
    const status = await page.eval(`(() => { const a = document.querySelector('td.sheet__status').getBoundingClientRect(), b = document.querySelector('.sheet-wrap').getBoundingClientRect(); return a.right <= b.right + 1; })()`);
    assert.equal(status, true, 'სტატუსი ჩანს');
    await click('#importSubmit');
    await gone('#importForm', 'დაემატა');
    assert.ok((await people()).includes('ზაზა ხარაძე|599 00 00 01'));
  });

  it('კონსოლში შეცდომა არ არის', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(page.consoleErrors, []);
  });
});
