'use strict';

/**
 * პროგრამის ეკრანების სურათები სადემონსტრაციო (გამოგონილი) მონაცემებით, სამ ენაზე:
 *   public/elders/img/ — უხუცესების პრეზენტაცია (ტელეფონი),
 *   public/site/       — მთავარი გვერდი და features.html (pc-* 1200×750, ph-* 480×960).
 *   npm run build && node tools/elder-shots.js [dist-ის საქაღალდე] [--only=map]   (--only: მხოლოდ ეს ხედები)
 * სჭირდება Chrome/Edge (როგორც e2e ტესტებს). რუკის ფილები ნამდვილი იტვირთება.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { launchBrowser, freePort, waitHttp, rmTmp, sleep, ROOT } = require('../e2e/harness');

const OUT = path.join(ROOT, 'public', 'elders', 'img');
const SITE = path.join(ROOT, 'public', 'site');
const ARGS = process.argv.slice(2);
const ONLY = (ARGS.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const wanted = (view) => !ONLY.length || ONLY.includes(view);
const DIST = ARGS.find((a) => !a.startsWith('--'));
const LANGS = ['ka', 'ru', 'en'];
const W = 390;
const H = 780;
const SITE_VIEWS = {
  pc: ['dashboard', 'map', 'midweek', 'stand', 'reports', 'cleaning', 'members'],
  ph: ['map', 'territories', 'midweek', 'stand', 'reports', 'cleaning', 'members'],
};

async function realTile(url) {
  if (!/tile|arcgisonline|openstreetmap|\/vt\//.test(url)) return null;
  const r = await fetch(url, { headers: { 'User-Agent': 'ubnebi-screenshots' } });
  if (!r.ok) return null;
  return { status: 200, headers: { 'Content-Type': r.headers.get('content-type') || 'image/png' }, body: Buffer.from(await r.arrayBuffer()).toString('base64') };
}

/** ტელეფონზე მთელი ტერიტორია წვრილად ჩანს: ვაახლოებთ ჩრდილო-დასავლეთ კიდეს, სადაც საზღვარიც ჩანს. */
const zoomPhoneMap = (page) => page.eval(`(map.setView([42.5165, 41.8655], 15, { animate: false }), true)`);

async function save(page, name, dir = OUT) {
  if (dir === OUT && !wanted(name.split('-')[1])) return;
  const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
  fs.writeFileSync(path.join(dir, `${name}.jpg`), Buffer.from(data, 'base64'));
  console.log('  ', name);
}

/** დემო კრება გახსნილი, დემოს ზოლის გარეშე. */
async function openDemo(browser, base, lang, width, height, scale, mobile) {
  const page = await browser.newPage({ isolated: true, route: realTile });
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
  await page.send('Emulation.setLocaleOverride', { locale: { ka: 'ka-GE', ru: 'ru-RU', en: 'en-GB' }[lang] });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await page.addInitScript(`try { localStorage.setItem('ubnebi.lang', ${JSON.stringify(lang)}); localStorage.setItem('theme', 'light'); sessionStorage.setItem('ubnebi.demo', '1'); } catch (e) {}`);
  await page.goto(base);
  await page.waitFor(`window.LocalStore && LocalStore.demo && LocalStore.data.members.length > 10 && document.querySelector('#demoBar')`, { timeout: 30000, message: 'დემო' });
  await page.eval(`(document.querySelector('#demoBar').remove(), document.body.classList.remove('demo-mode'), true)`);
  await sleep(600);
  return page;
}

async function closePage(page) {
  if (page.consoleErrors.length) console.log('  console:', page.consoleErrors.slice(0, 3));
  await page.browser.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {});
}

/** საიტის სურათები: თითო ეკრანი კომპიუტერზე და ტელეფონზე. */
async function siteShots(browser, base, lang) {
  for (const [kind, w, h, scale] of [['pc', 1280, 800, 1200 / 1280], ['ph', W, H, 480 / W]]) {
    const page = await openDemo(browser, base, lang, w, h, scale, kind === 'ph');
    for (const v of SITE_VIEWS[kind].filter(wanted)) {
      await page.eval(`(switchView('${v}'), window.scrollTo(0, 0), true)`);
      if (v === 'map' && kind === 'ph') await sleep(400).then(() => zoomPhoneMap(page));
      await sleep(v === 'map' ? 3500 : 900);
      await save(page, `${lang}-${kind}-${v}`, SITE);
    }
    await closePage(page);
  }
}

(async () => {
  const dist = DIST ? path.resolve(DIST) : path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('ჯერ: npm run build');
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(SITE, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ubnebi-shots-'));
  const browser = await launchBrowser(tmp);
  if (!browser) throw new Error('Chrome/Edge ვერ მოიძებნა');
  const port = await freePort();
  const server = spawn(process.execPath, [path.join(ROOT, 'tools', 'static.js'), dist, String(port)], { stdio: 'ignore' });
  const base = `http://localhost:${port}/`;
  try {
    await waitHttp(base, () => '');
    await Promise.all(LANGS.map(async (lang) => {
      await siteShots(browser, base, lang);
      const page = await openDemo(browser, base, lang, W, H, 2, true);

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
      await page.eval(`(() => { const b = document.querySelector('#asgPeople [data-member]'); if (b) b.click(); return true; })()`);
      // თარიღის ველს ბრაუზერი თავისი ენით აჩვენებს (headless — ამერიკულად); ტელეფონზე ის ტელეფონის ენას მიჰყვება
      await page.eval(`(document.querySelectorAll('.modal input[type=date]').forEach((i) => { const [y, m, d] = i.value.split('-'); i.type = 'text'; i.value = [d, m, y].join(${JSON.stringify(lang === 'en' ? '/' : '.')}); }), true)`);
      await sleep(300);
      await save(page, `${lang}-assign`);
      await page.eval(`(closeModal(), true)`);

      await page.eval(`(switchView('map'), true)`);
      await sleep(400);
      await zoomPhoneMap(page);
      await sleep(3500); // ფილები
      await save(page, `${lang}-map`);

      await page.eval(`(switchView('journal'), window.scrollTo(0, 0), true)`);
      await sleep(600);
      await page.eval(`(() => { const s = document.querySelector('#movesPeriod'); if (s) { s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); } window.scrollTo(0, 0); return true; })()`);
      await sleep(500);
      await save(page, `${lang}-journal`);

      await closePage(page);
    }));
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
