'use strict';

/* =========================================================
   გაყინული გვერდი: ტელეფონში „უკან“ ღილაკით გასვლისას ბრაუზერი გვერდს ყინავს. თუ ის ამ დროს რამეს წერდა,
   ახლად გახსნილი პროგრამა მის ბლოკს ელოდებოდა და „იტვირთება…“-ზე რჩებოდა, სანამ ბრაუზერს სულ არ დახურავდნენ.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

const LOADED = `typeof state !== 'undefined' && !!state`;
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

/** ადამიანი, რომლის გვერდი ბლოკს იკავებს და __go()-მდე არ უშვებს. */
async function holder(name) {
  const page = await env.person(`${name}@e2e.test`);
  await page.waitFor(LOADED);
  await page.eval(`(window.__out = '', LocalStore.sync.atomic(() => { window.__in = true; return new Promise((r) => (window.__go = r)).then(() => LocalStore.sync.save()); }).then(() => (window.__out = 'saved'), (e) => (window.__out = 'error: ' + e.message)), true)`);
  await page.waitFor('window.__in');
  return page;
}
/** JS მთლიანად ჩერდება, როგორც ტელეფონში (Page.setWebLifecycleState საკმარისი არ არის: გვერდი ხანდახან მაინც პასუხობს). */
async function freeze(page) {
  await page.send('Debugger.enable');
  const paused = new Promise((r) => page.on('Debugger.paused', r));
  await page.send('Debugger.pause');
  page.send('Runtime.evaluate', { expression: '1' }).catch(() => {});
  await paused;
}
async function thaw(page) {
  await page.send('Debugger.resume');
  await page.send('Debugger.disable');
}
async function reopen(of) {
  const page = await env.browser.newPage({ sameProfileAs: of, route: env.driveRoute });
  await page.goto(`${env.base}/`);
  return page;
}
const names = (page) => page.eval(`api('GET', '/api/data').then((s) => s.members.map((m) => m.name))`);

describe('გაყინული გვერდი', { concurrency: 3 }, () => {
  it('ახალი გვერდი იხსნება, გაღვიძებული ძველი კი ახალ მონაცემებს ვერ გადაფარავს', async (t) => {
    if (skip) return t.skip(skip);
    const old = await holder('frozen');
    await freeze(old);
    const page = await reopen(old);
    await page.waitFor(LOADED, { message: 'გვერდი გაიხსნა, მიუხედავად გაყინულისა' });
    await page.eval(`api('POST', '/api/members', { name: 'ახალი ძმა' })`);

    await thaw(old);
    await old.eval(`(window.__go(), true)`);
    await old.waitFor('window.__out');
    assert.match(await old.eval('window.__out'), /^error: /, 'დაწყებული ჩაწერა უარყოფილია');
    assert.deepEqual(await names(page), ['ახალი ძმა']);
    assert.deepEqual(await names(old), ['ახალი ძმა'], 'ძველი გვერდი ახალ მონაცემებს კითხულობს');
    await old.eval(`api('POST', '/api/members', { name: 'მეორე ძმა' })`);
    assert.equal((await names(page)).length, 2, 'ძველი გვერდიდან ჩაწერა ისევ მუშაობს');
  });

  it('ცოცხალ გვერდს, რომელიც დიდხანს წერს, ბლოკი არ ერთმევა', async (t) => {
    if (skip) return t.skip(skip);
    const busy = await holder('alive');
    const page = await reopen(busy);
    await new Promise((r) => setTimeout(r, 4500));
    assert.equal(await page.eval(LOADED), false, 'ახალი გვერდი ელოდება');
    await busy.eval(`(window.__go(), true)`);
    await busy.waitFor('window.__out');
    assert.equal(await busy.eval('window.__out'), 'saved');
    await page.waitFor(LOADED);
  });

  it('თუ მონაცემები მაინც არ იხსნება, „იტვირთება…“-ს ნაცვლად ახსნა და ღილაკია', async (t) => {
    if (skip) return t.skip(skip);
    const busy = await holder('slow');
    const page = await reopen(busy);
    await page.waitFor(`document.querySelector('#slowRetry')`, { message: 'ღილაკი „თავიდან ცდა“' });
    await busy.eval(`(window.__go(), true)`);
    await page.waitFor(LOADED);
    assert.equal(await page.eval(`!!document.querySelector('#slowRetry')`), false, 'ჩატვირთვის მერე ახსნა ქრება');
  });
});
