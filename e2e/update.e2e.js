'use strict';

/* =========================================================
   პროგრამის განახლება: ღია გვერდი ახალ ვერსიას დაბრუნებისას თვითონ პოულობს, აჩვენებს ზოლს
   „პროგრამა განახლდა“ და „განახლებაზე“ დაჭერით იმავე გვერდზე იხსნება. ნამდვილი service worker-ით.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { startDrive } = require('./drive-env');

let env = null;
let skip = false;
let site = null;
let page;
let build = '1'; // საიტზე გამოქვეყნებული ვერსია

/** გამოქვეყნებული საიტის მსგავსად: config.js და sw.js ვერსიით, დანარჩენი ჩვეულებრივი სერვერიდან. */
async function startSite() {
  const srv = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, env.base);
      if (url.pathname === '/elders/') url.pathname += 'index.html'; // ჰოსტინგი საქაღალდეს თვითონ ხსნის
      const got = await fetch(url);
      let body = Buffer.from(await got.arrayBuffer());
      if (url.pathname === '/config.js') body = `window.UBNEBI_MODE = 'local';\nwindow.UBNEBI_SW = true;\nwindow.UBNEBI_VERSION = '${build}';\n`;
      if (url.pathname === '/sw.js') body = body.toString('utf8').replace('__BUILD__', build);
      res.writeHead(got.status, { 'Content-Type': got.headers.get('content-type') || 'text/plain', 'Cache-Control': 'no-cache' });
      res.end(body);
    } catch (e) {
      res.writeHead(502).end();
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${srv.address().port}`, stop: () => (srv.closeAllConnections(), new Promise((r) => srv.close(r))) };
}
const READY = `typeof state !== 'undefined' && !!state && LocalStore.demo && state.members.length > 0`;
const comeBack = () => page.eval(`(document.dispatchEvent(new Event('visibilitychange')), true)`);
const bar = `!!document.querySelector('#updateBar')`;
const press = (sel) => page.eval(`(document.querySelector('${sel}').click(), true)`);
/** საიტზე ახალი ვერსია გამოდის, ადამიანი კი დიდი ხნის მერე პროგრამაში ბრუნდება. */
async function release(v) {
  build = v;
  await page.eval(`(performance.now = () => 60000, update.checked = 0, true)`);
  await comeBack();
  await page.waitFor(bar, { timeout: 20000, message: 'განახლების ზოლი' });
}
const opened = (v) => page.waitFor(`window.UBNEBI_VERSION === '${v}' && ${READY} && document.querySelector('#toast').textContent.includes('ახალი ვერსია გაიხსნა')`, { timeout: 20000, message: `გაიხსნა ვერსია ${v}` });

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  site = await startSite();
  page = await env.browser.newPage({ isolated: true, route: env.driveRoute });
  await page.goto(`${site.base}/`);
  await page.eval(`(sessionStorage.setItem('ubnebi.demo', '1'), true)`);
  await page.goto(`${site.base}/`);
  await page.waitFor(READY, { timeout: 20000, message: 'დემო' });
  await page.waitFor(`!!navigator.serviceWorker.controller`, { timeout: 20000, message: 'service worker' });
});
after(async () => {
  if (site) await site.stop();
  if (env) await env.stop();
});

describe('პროგრამის განახლება', { concurrency: false }, () => {
  it('ახალი ვერსია ზოლით ჩანს; „მერე“ მალავს დაბრუნებამდე, რუკაზე არ ჩანს', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(performance.now = () => 60000, true)`);
    await comeBack();
    assert.equal(await page.eval(bar), false, 'ახალი ვერსია არ არის — ზოლიც არ არის');
    await page.eval(`(switchView('members'), true)`);
    await release('2');
    assert.match(await page.eval(`document.querySelector('#updateBar').textContent`), /პროგრამა განახლდა/);
    assert.equal(await page.eval('window.UBNEBI_VERSION'), '1', 'თვითონ არ გადაიტვირთა');
    await press('#updateLater');
    assert.equal(await page.eval(bar), false);
    await page.eval(`(render(), true)`);
    assert.equal(await page.eval(bar), false, 'დახატვა უკან არ აბრუნებს');
    await comeBack();
    assert.equal(await page.eval(bar), true);
    await page.eval(`(switchView('map'), true)`);
    assert.equal(await page.eval(bar), false);
    await page.eval(`(switchView('members'), true)`);
    assert.equal(await page.eval(bar), true);
  });

  it('„განახლება“ ახალ ვერსიას იმავე გვერდზე ხსნის', async (t) => {
    if (skip) return t.skip(skip);
    await press('#updateGo');
    assert.match(await page.eval(`document.querySelector('#updateGo').textContent`), /ახლდება/);
    await opened('2');
    assert.equal(await page.eval('view'), 'members');
    assert.equal(await page.eval(bar), false);
    await page.goto(`${site.base}/`);
    await page.waitFor(READY);
    assert.equal(await page.eval('view'), 'dashboard', 'ჩვეულებრივ გახსნაზე მთავარი გვერდია');
  });

  it('შეუნახავ ტექსტზე ჯერ კითხულობს', async (t) => {
    if (skip) return t.skip(skip);
    await page.eval(`(openSettingsAt('cong'), true)`);
    await page.waitFor(`!!document.querySelector('.view:not([hidden]) #settingsForm')`, { message: 'პარამეტრების ფორმა' });
    await release('3');
    assert.equal(await page.eval('pageUnsaved()'), false, 'ხელუხლებელი ფორმა შეუნახავი არ არის');
    await page.eval(`(document.querySelector('#settingsForm input[type=text], #settingsForm input:not([type])').value = 'სხვა სახელი', true)`);
    await press('#updateGo');
    await page.waitFor(`!!document.querySelector('#cfNo')`, { message: 'კითხვა' });
    await press('#cfNo');
    assert.equal(await page.eval(`document.querySelector('#settingsForm input[type=text], #settingsForm input:not([type])').value`), 'სხვა სახელი', 'ტექსტი ადგილზეა');
    assert.equal(await page.eval('window.UBNEBI_VERSION'), '2');
    await press('#updateGo');
    await page.waitFor(`!!document.querySelector('#cfYes')`, { message: 'კითხვა' });
    await press('#cfYes');
    await opened('3');
    assert.deepEqual(page.consoleErrors, []);
  });
});
