'use strict';

/**
 * ეკრანების შემოწმება სხვადასხვა ტელეფონსა და პლანშეტზე.
 *   npm run check:screens                      — ყველა ეკრანი × ყველა მოწყობილობა × ka/ru/en, ნათელი და მუქი თემა
 *   npm run check:screens -- --quick           — სწრაფად: ქართული, ნათელი თემა, 3 ზომა (320 / 393 / 768)
 *   npm run check:screens -- --lang=ru --theme=dark --device=phone-320,tablet-768 --screen=assign,map
 *   სხვა პარამეტრები: --out=<საქაღალდე> (ნაგულისხმევად screen-check-report/), --no-build, --jobs=4
 *
 * რას აკეთებს: აწყობს dist/-ს, უშვებს ლოკალურ სერვერს და headless Chrome/Edge-ს (როგორც e2e ტესტები), ხსნის
 * ყველა ეკრანს სადემონსტრაციო კრებით და თითოეულზე ამოწმებს: გვერდი ხომ არ იწევა გვერდზე, ტექსტი ხომ არ არის
 * მოჭრილი/ეკრანს გარეთ/გადაფარული, ღილაკები ხომ არ ადევს ერთმანეთზე, ზომა თითისთვის, შრიფტის ზომა,
 * კონტრასტი, სურათები, თარგმანი, JS შეცდომები. შედეგი: <out>/report.html (სურათები ხარვეზების ჩარჩოებით).
 * გამოსვლის კოდი 1 — თუ შეცდომა (error) იპოვა.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { launchBrowser, freePort, waitHttp, rmTmp, sleep, ROOT } = require('../../e2e/harness');
const DEVICES = require('./devices');
const SCREENS = require('./screens');
const { auditPage } = require('./audit');
const { writeReport } = require('./report');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
  }),
);
const list = (v, all) => (v && v !== true ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : all);
const quick = !!args.quick;
const LANGS = list(args.lang, quick ? ['ka'] : ['ka', 'ru', 'en']);
const THEMES = list(args.theme, quick ? ['light'] : ['light', 'dark']);
const devIds = list(args.device, quick ? DEVICES.QUICK : DEVICES.map((d) => d.id));
const devices = DEVICES.filter((d) => devIds.includes(d.id));
const scrIds = list(args.screen, null);
const screens = SCREENS.filter((s) => !scrIds || scrIds.some((x) => s.id === x || s.id.startsWith(`${x}-`)));
const OUT = path.resolve(ROOT, args.out && args.out !== true ? args.out : 'screen-check-report');
const JOBS = Math.max(1, Number(args.jobs) || 4);
const MAX_SHOT = 3200; // გრძელი გვერდის სურათი ამ სიმაღლეზე იჭრება (CSS px)
const IGNORE_CONSOLE = /Failed to load resource|net::ERR|BlockedByClient|accounts\.google|gsi\/client/;

if (!devices.length || !screens.length) {
  console.error('არც ერთი მოწყობილობა/ეკრანი არ შეირჩა. მოწყობილობები:', DEVICES.map((d) => d.id).join(', '), '\nეკრანები:', SCREENS.map((s) => s.id).join(', '));
  process.exit(2);
}

const LOCALE = { ka: 'ka-GE', ru: 'ru-RU', en: 'en-GB' };

async function preparePage(browser, { lang, theme, device }) {
  const page = await browser.newPage({ isolated: true });
  await page.send('Emulation.setDeviceMetricsOverride', { width: device.width, height: device.height, deviceScaleFactor: 1, mobile: !!device.touch, screenWidth: device.width, screenHeight: device.height });
  if (device.touch) await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await page.send('Emulation.setLocaleOverride', { locale: LOCALE[lang] }).catch(() => {});
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
  await page.addInitScript(`try { localStorage.setItem('ubnebi.lang', ${JSON.stringify(lang)}); localStorage.setItem('theme', 'auto'); } catch (e) {}`);
  return page;
}

async function capture(page, { device, full, file }) {
  const docH = await page.eval(`Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)`);
  const height = full ? Math.min(Math.max(docH, device.height), MAX_SHOT) : device.height;
  const { data } = await page.send('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 72,
    captureBeyondViewport: height > device.height,
    clip: { x: 0, y: 0, width: device.width, height, scale: 1 },
  });
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  return height;
}

/** ერთი ეკრანის შემოწმება და სურათი (გვერდი უკვე გახსნილია) */
async function checkScreen(page, ctx, screen) {
  const { lang, theme, device } = ctx;
  await page.eval(`(window.scrollTo(0, 0), document.querySelectorAll('.layout__main, .modal-body, .modal .modal-content').forEach((e) => (e.scrollTop = 0)), true)`);
  await sleep(150);
  const res = await page.eval(`(${auditPage.toString()})(${JSON.stringify({ lang, touch: !!device.touch })})`);
  const modal = await page.eval(`!!document.querySelector('.modal') && [...document.querySelectorAll('.modal')].some((m) => m.checkVisibility())`);
  const name = `${screen.id}__${lang}-${theme}__${device.id}.jpg`;
  const full = !modal && screen.id !== 'map' && screen.id !== 'menu';
  const h = await capture(page, { device, full, file: path.join(OUT, 'shots', name) });
  const errs = page.consoleErrors.splice(0).filter((e) => !IGNORE_CONSOLE.test(e));
  const issues = res.issues.map((i) => (i.box && i.box.y > h ? { ...i, box: null, below: true } : i));
  for (const e of errs) issues.push({ sev: 'error', type: 'js-error', msg: `JS შეცდომა: ${String(e).split('\n')[0].slice(0, 200)}`, where: '', text: '', box: null });
  return { screen: screen.id, lang, theme, device: device.id, img: `shots/${name}`, w: device.width, h, docHeight: res.docHeight, issues };
}

/** დემოში სინქრონიზაციის ღილაკები და შეხსენებების მთვლელი არ ჩანს, ნამდვილ კრებაში კი ზედა ზოლში ყველაზე მეტ ადგილს იკავებს — ვამატებთ. */
async function resetApp(page) {
  await page.eval(`(() => {
    const bar = document.querySelector('#syncBar');
    if (bar) {
      bar.innerHTML = Views.syncBar({ mode: 'sync', dirty: true, pending: 12, images: null, base: null });
      bar.hidden = false;
      const n = document.querySelector('#bellCount');
      n.textContent = '12';
      n.hidden = false;
    }
    try { while (document.querySelector('.modal')) { closeModal(false); if (document.querySelector('.modal')) document.querySelector('.modal').closest('.modal-backdrop, .modal-wrap, .modal').remove(); } } catch (e) {}
    document.body.classList.remove('nav-open');
    return true;
  })()`);
}

async function runJob(browser, base, ctx, shares, results) {
  const shareHash = shares[ctx.lang];
  const { lang, theme, device } = ctx;
  const tag = `${lang}/${theme}/${device.id}`;
  const page = await preparePage(browser, ctx);
  const t0 = Date.now();
  const fail = (screen, e) => results.push({ screen: screen.id, lang, theme, device: device.id, img: null, w: device.width, h: 0, issues: [{ sev: 'error', type: 'crash', msg: `ეკრანი ვერ გაიხსნა: ${e.message.split('\n')[0]}`, where: '', text: '', box: null }] });
  try {
    // 1) მისასალმებელი ეკრანი — შესვლამდე, დემოს გარეშე
    const welcome = screens.find((s) => s.welcome);
    if (welcome) {
      try {
        await page.goto(base);
        await page.waitFor(`document.querySelector('#welcome') && !document.querySelector('#welcome').hidden && document.querySelector('#welcome').innerText.length > 20`, { timeout: 15000, message: 'welcome' });
        await sleep(400);
        results.push(await checkScreen(page, ctx, welcome));
      } catch (e) {
        fail(welcome, e);
      }
    }
    // 2) აპის ეკრანები — სადემონსტრაციო კრებით
    const appScreens = screens.filter((s) => s.app);
    if (appScreens.length) {
      await page.goto(`${base}?screen-check`);
      await page.eval(`(sessionStorage.setItem('ubnebi.demo', '1'), true)`);
      await page.goto(base);
      await page.waitFor(`window.LocalStore && LocalStore.demo && typeof state !== 'undefined' && state && state.members.length > 0 && document.querySelector('#demoBar')`, { timeout: 20000, message: 'დემო' });
      // დემოს ზოლი ჩვეულებრივ გამოყენებაში არ არის — სურათზე და შემოწმებაში არ გვჭირდება
      await page.eval(`(document.querySelector('#demoBar').remove(), document.body.classList.remove('demo-mode'), true)`);
      await sleep(500);
      page.consoleErrors.splice(0);
      for (const s of appScreens) {
        try {
          await resetApp(page);
          await page.eval(`(async () => { ${s.run}; return true; })()`);
          await sleep(s.wait || 450);
          results.push(await checkScreen(page, ctx, s));
        } catch (e) {
          fail(s, e);
        }
      }
      await resetApp(page);
    }
    // 3) ცალკე გვერდები
    for (const s of screens.filter((x) => x.page)) {
      try {
        if (s.share && !shareHash) throw new Error('გაზიარების ბმული ვერ შეიქმნა');
        await page.goto(`${base}${s.page(lang)}${s.share ? `#${shareHash}` : ''}`);
        if (s.ready) await page.waitFor(s.ready, { timeout: 15000, message: s.id });
        await sleep(s.wait || 500);
        results.push(await checkScreen(page, ctx, s));
      } catch (e) {
        fail(s, e);
      }
    }
  } finally {
    await page.browser.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {});
    if (page.browserContextId) await page.browser.send('Target.disposeBrowserContext', { browserContextId: page.browserContextId }).catch(() => {});
  }
  console.log(`  ✓ ${tag} (${((Date.now() - t0) / 1000).toFixed(1)} წმ)`);
}

/** view.html-ისთვის: დემო-კრების დროებითი ბმული ლოკალურ სერვერზე (tools/static.js-ის /api/share, მეხსიერებაში). */
async function makeShare(browser, base, lang) {
  const page = await browser.newPage({ isolated: true });
  try {
    await page.goto(`${base}?screen-check`);
    // დემო-კრების სახელები და უბნები იმ ენაზე იქმნება, რომელზეც დემო გაიხსნა — ბმულიც თითო ენაზე
    await page.eval(`(sessionStorage.setItem('ubnebi.demo', '1'), localStorage.setItem('ubnebi.lang', ${JSON.stringify(lang)}), true)`);
    await page.goto(base);
    await page.waitFor(`window.LocalStore && LocalStore.demo && typeof state !== 'undefined' && state && state.members.length > 0`, { timeout: 20000, message: 'დემო (გაზიარება)' });
    return await page.eval(`(async () => {
      const S = UbnebiShare;
      const p = S.buildPayload(LocalStore.data, { expiresAt: S.expiryFor(1) });
      const { bytes, key } = await S.encrypt(p);
      const r = await fetch('api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: S.b64url(bytes), expiresAt: p.expiresAt, ownerKey: 'screen-check-owner-key-0000' }) });
      const { id } = await r.json();
      return S.makeHash({ store: 'w', id, key, expiresAt: p.expiresAt });
    })()`);
  } catch (e) {
    console.log('  ! გაზიარების ბმული ვერ შეიქმნა:', e.message);
    return null;
  } finally {
    await page.browser.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {});
  }
}

(async () => {
  const t0 = Date.now();
  if (!args['no-build']) {
    const b = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-dist.js')], { stdio: 'ignore' });
    if (b.status !== 0) throw new Error('npm run build ვერ შესრულდა');
  }
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('dist/ არ არის — გაუშვით npm run build');
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ubnebi-screens-'));
  const browser = await launchBrowser(tmp);
  if (!browser) throw new Error('Chrome/Edge ვერ მოიძებნა');
  const port = await freePort();
  const server = spawn(process.execPath, [path.join(ROOT, 'tools', 'static.js'), dist, String(port)], { stdio: 'ignore' });
  const base = `http://localhost:${port}/`;
  const results = [];
  try {
    await waitHttp(base, () => '');
    const shares = {};
    if (screens.some((s) => s.share)) for (const lang of LANGS) shares[lang] = await makeShare(browser, base, lang);
    const jobs = [];
    for (const theme of THEMES) for (const lang of LANGS) for (const device of devices) jobs.push({ lang, theme, device });
    console.log(`ეკრანები: ${screens.length} × მოწყობილობა: ${devices.length} × ენა: ${LANGS.join('/')} × თემა: ${THEMES.join('/')} = ${jobs.length * screens.length} სურათი`);
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(JOBS, jobs.length) }, async () => {
        while (next < jobs.length) {
          const job = jobs[next++];
          try {
            await runJob(browser, base, job, shares, results);
          } catch (e) {
            console.log(`  ✗ ${job.lang}/${job.theme}/${job.device.id}: ${e.message.split('\n')[0]}`);
            results.push({ screen: '*', lang: job.lang, theme: job.theme, device: job.device.id, img: null, w: job.device.width, h: 0, issues: [{ sev: 'error', type: 'crash', msg: e.message.split('\n')[0], where: '', text: '', box: null }] });
          }
        }
      }),
    );
  } finally {
    await browser.close();
    server.kill();
    await sleep(300);
    rmTmp(tmp);
  }

  const meta = { createdAt: new Date().toISOString(), version: require(path.join(ROOT, 'package.json')).version, langs: LANGS, themes: THEMES, devices, screens: screens.map((s) => ({ id: s.id, label: s.label })), seconds: Math.round((Date.now() - t0) / 1000) };
  const file = writeReport(OUT, meta, results);

  // მოკლე შეჯამება კონსოლში: ერთნაირი ხარვეზები ერთად
  const count = (sev) => results.reduce((n, r) => n + r.issues.filter((i) => i.sev === sev).length, 0);
  const groups = new Map();
  for (const r of results)
    for (const i of r.issues) {
      if (i.sev !== 'error') continue;
      const k = `${r.screen} · ${i.type} · ${i.where} · ${i.text.slice(0, 40)}`;
      const g = groups.get(k) || { n: 0, msg: i.msg, where: new Set() };
      g.n++;
      g.where.add(`${r.device}/${r.lang}/${r.theme}`);
      groups.set(k, g);
    }
  if (groups.size) {
    console.log('\nშეცდომები (ერთნაირი გაერთიანებულია):');
    for (const [k, g] of [...groups].sort((a, b) => b[1].n - a[1].n).slice(0, 60)) console.log(`  ✗ ${k}\n      ${g.msg} — ${g.n}× (${[...g.where].slice(0, 4).join(', ')}${g.where.size > 4 ? '…' : ''})`);
  }
  console.log(`\nშეცდომა: ${count('error')}, გაფრთხილება: ${count('warn')}, ინფო: ${count('info')} — ${meta.seconds} წმ`);
  console.log(`ანგარიში: ${file}`);
  process.exitCode = count('error') ? 1 : 0;
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
