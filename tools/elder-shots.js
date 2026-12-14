'use strict';

/**
 * უხუცესების პრეზენტაციის სურათები (public/elders/img/): პროგრამის ეკრანები ტელეფონზე,
 * სადემონსტრაციო (გამოგონილი) მონაცემებით, სამ ენაზე.
 *   npm run build && node tools/elder-shots.js
 * სჭირდება Chrome/Edge (როგორც e2e ტესტებს). რუკის ფილები ნამდვილი იტვირთება.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { launchBrowser, freePort, waitHttp, rmTmp, sleep, ROOT } = require('../e2e/harness');

const OUT = path.join(ROOT, 'public', 'elders', 'img');
const LANGS = ['ka', 'ru', 'en'];
const W = 390;
const H = 780;

async function realTile(url) {
  if (!/tile|arcgisonline|openstreetmap|\/vt\//.test(url)) return null;
  const r = await fetch(url, { headers: { 'User-Agent': 'ubnebi-screenshots' } });
  if (!r.ok) return null;
  return { status: 200, headers: { 'Content-Type': r.headers.get('content-type') || 'image/png' }, body: Buffer.from(await r.arrayBuffer()).toString('base64') };
}

async function save(page, name) {
  const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
  fs.writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(data, 'base64'));
  console.log('  ', name);
}

(async () => {
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('ჯერ: npm run build');
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ubnebi-shots-'));
  const browser = await launchBrowser(tmp);
  if (!browser) throw new Error('Chrome/Edge ვერ მოიძებნა');
  const port = await freePort();
  const server = spawn(process.execPath, [path.join(ROOT, 'tools', 'static.js'), dist, String(port)], { stdio: 'ignore' });
  const base = `http://localhost:${port}/`;
  try {
    await waitHttp(base, () => '');
    for (const lang of LANGS) {
      console.log(lang);
      const page = await browser.newPage({ isolated: true, route: realTile });
      await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
      await page.send('Emulation.setLocaleOverride', { locale: { ka: 'ka-GE', ru: 'ru-RU', en: 'en-GB' }[lang] });
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
      await page.addInitScript(`try { localStorage.setItem('ubnebi.lang', ${JSON.stringify(lang)}); localStorage.setItem('theme', 'light'); sessionStorage.setItem('ubnebi.demo', '1'); } catch (e) {}`);
      await page.goto(base);
      await page.waitFor(`window.LocalStore && LocalStore.demo && LocalStore.data.members.length === 3 && document.querySelector('#demoBar')`, { timeout: 20000, message: 'დემო' });
      // დემოს ზოლი სურათზე არ გვჭირდება
      await page.eval(`(document.querySelector('#demoBar').remove(), document.body.classList.remove('demo-mode'), true)`);
      await sleep(600);

      await page.eval(`(switchView('dashboard'), window.scrollTo(0, 0), true)`);
      await sleep(500);
      await save(page, `${lang}-dashboard`);

      await page.eval(`(() => {
        const d = LocalStore.data;
        const free = d.territories.find((t) => !d.assignments.some((a) => a.territoryId === t.id && !a.returnedAt));
        assignForm(free.id);
        return true;
      })()`);
      await sleep(500);
      await page.eval(`(() => { const s = document.querySelector('.modal select[name=memberId]'); if (s && s.options.length > 1) { s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true })); } return true; })()`);
      // თარიღის ველს ბრაუზერი თავისი ენით აჩვენებს (headless — ამერიკულად); ტელეფონზე ის ტელეფონის ენას მიჰყვება
      await page.eval(`(document.querySelectorAll('.modal input[type=date]').forEach((i) => { const [y, m, d] = i.value.split('-'); i.type = 'text'; i.value = [d, m, y].join(${JSON.stringify(lang === 'en' ? '/' : '.')}); }), true)`);
      await sleep(300);
      await save(page, `${lang}-assign`);
      await page.eval(`(closeModal(), true)`);

      await page.eval(`(switchView('map'), true)`);
      await sleep(3500); // ფილები
      await save(page, `${lang}-map`);

      await page.eval(`(switchView('journal'), window.scrollTo(0, 0), true)`);
      await sleep(600);
      await page.eval(`(() => { const s = document.querySelector('#movesPeriod'); if (s) { s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); } window.scrollTo(0, 0); return true; })()`);
      await sleep(500);
      await save(page, `${lang}-journal`);

      if (page.consoleErrors.length) console.log('  console:', page.consoleErrors.slice(0, 3));
      await page.browser.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {});
    }
  } finally {
    await browser.close();
    server.kill();
    await sleep(300);
    rmTmp(tmp);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
