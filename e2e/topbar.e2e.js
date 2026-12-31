'use strict';

/* =========================================================
   ზედა ზოლი ვიწრო ეკრანზე: ღილაკები ლოგოსა და ერთმანეთს არ ედება, როცა სინქრონიზაციის ორივე
   ღილაკი და ზარის მთვლელი ჩანს. ენა და თემა ტელეფონზე მენიუშია. ბეჭდვის გვერდი ეკრანს ეტევა.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');
const { sleep } = require('./harness');

const WIDTHS = [320, 344, 360, 375, 393, 412, 430, 480, 540, 600, 700, 767, 768, 820, 899, 900, 1024];

let env = null;
let skip = false;
let page;

const size = (width, height = 800) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
const shown = (sel) => page.eval(`[...document.querySelectorAll(${JSON.stringify(sel)})].some((e) => e.checkVisibility())`);

/** ზოლის რომელი ნაწილები ადევს ერთმანეთს ან სცდება ეკრანს. */
const clashes = () => page.eval(`(() => {
  const els = [...document.querySelectorAll('.top-nav button, .top-nav a, .top-nav select, .top-nav .sync-status')].filter((e) => e.checkVisibility());
  const r = els.map((e) => e.getBoundingClientRect());
  const name = (e) => e.id || e.className;
  const out = [];
  els.forEach((a, i) => {
    if (r[i].left < -1 || r[i].right > innerWidth + 1) out.push(name(a) + ' ეკრანს სცდება');
    for (let j = i + 1; j < els.length; j++)
      if (Math.min(r[i].right, r[j].right) - Math.max(r[i].left, r[j].left) > 1 && Math.min(r[i].bottom, r[j].bottom) - Math.max(r[i].top, r[j].top) > 1) out.push(name(a) + ' × ' + name(els[j]));
  });
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('გვერდი განზე იწევა');
  return out;
})()`);

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('topbar@e2e.test');
  await page.goto(`${env.base}/`);
  await page.eval(`(sessionStorage.setItem('ubnebi.demo', '1'), true)`);
  await page.goto(`${env.base}/`);
  await page.waitFor(`window.LocalStore && LocalStore.demo && state && state.members.length > 0 && document.querySelector('#demoBar')`, { timeout: 20000, message: 'დემო' });
});
after(async () => {
  if (env) await env.stop();
});

describe('ზედა ზოლი ვიწრო ეკრანზე', { concurrency: false }, () => {
  it('სინქრონიზაციის ღილაკებით არაფერი ედება ერთმანეთს', async (t) => {
    if (skip) return t.skip(skip);
    for (const w of WIDTHS) {
      await size(w);
      await page.eval(`(() => {
        const bar = document.querySelector('#syncBar');
        bar.innerHTML = Views.syncBar({ mode: 'sync', dirty: true, pending: 12, images: null, base: null });
        bar.hidden = false;
        const n = document.querySelector('#bellCount');
        n.textContent = '99+';
        n.hidden = false;
        return true;
      })()`);
      assert.deepEqual(await clashes(), [], `${w}px`);
      assert.equal(await shown('#congName'), w > 767, `${w}px: კრების სახელი`);
      assert.equal(await shown('#langBtn'), w > 767, `${w}px: ენის ღილაკი`);
      assert.equal(await shown('.top-nav [data-theme-toggle]'), w > 767, `${w}px: თემის ღილაკი`);
    }
  });

  it('ტელეფონზე ენა და თემა მენიუდან იცვლება', async (t) => {
    if (skip) return t.skip(skip);
    await size(360);
    await page.eval(`(document.querySelector('#navToggle').click(), true)`);
    await sleep(400);
    assert.ok(await shown('.side-nav__prefs .side-nav__lang'));
    assert.equal(await page.eval(`document.querySelector('#navCong').checkVisibility() && document.querySelector('#navCong').textContent`), 'სადემონსტრაციო კრება');
    const theme = () => page.eval(`localStorage.getItem('theme')`);
    await page.eval(`(applyTheme('light'), localStorage.setItem('theme', 'light'), document.querySelector('.side-nav [data-theme-toggle]').click(), true)`);
    assert.equal(await theme(), 'dark');
    assert.equal(await page.eval(`document.querySelector('.side-nav [data-theme-toggle]').textContent.trim()`), 'ნათელი თემა');
    await page.eval(`(document.querySelector('.side-nav [data-theme-toggle]').click(), true)`);
    assert.equal(await theme(), 'light');
    await page.eval(`(document.querySelector('.side-nav__lang').click(), true)`);
    await page.waitFor(`document.querySelector('.lang-card')`, { message: 'ენების ფანჯარა' });
    assert.equal(await page.eval(`document.body.classList.contains('nav-open')`), false);
    await page.eval(`(closeModal(), true)`);
  });

  it('სხვა გვერდებზე ენა იმავე ადგილასაა და ზოლი სუფთაა', async (t) => {
    if (skip) return t.skip(skip);
    for (const p of ['about.html', 'card.html?new=1', 'print.html']) {
      await size(360);
      await page.goto(`${env.base}/${p}`);
      await page.waitFor(`document.querySelector('#sideNav .side-nav__lang select') && document.querySelector('#navCong').textContent`, { message: p });
      for (const w of [320, 360, 412, 600, 768, 900]) {
        await size(w);
        assert.deepEqual(await clashes(), [], `${p} ${w}px`);
      }
    }
  });

  it('ბეჭდვის გვერდზე A4 ფურცელი ეკრანს ეტევა', async (t) => {
    if (skip) return t.skip(skip);
    await page.goto(`${env.base}/print.html`);
    await page.eval(`(document.querySelector('#sheets').insertAdjacentHTML('beforeend', '<div class="sheet"></div>'), document.querySelector('#printState').textContent = 'იხატება 12/100…', true)`);
    for (const w of [320, 360, 393, 430, 767, 768, 820, 900, 1024, 1180]) {
      await size(w);
      assert.deepEqual(await clashes(), [], `${w}px`);
      const r = await page.eval(`(() => { const s = document.querySelector('.sheet').getBoundingClientRect(); const p = document.querySelector('#sheets').getBoundingClientRect(); return [s.left - p.left, p.right - s.right]; })()`);
      assert.ok(r[0] >= 0 && r[1] >= 0, `${w}px: ${r}`);
    }
  });

  it('ენის შეცვლა მენიუდან საიტის გვერდზე', async (t) => {
    if (skip) return t.skip(skip);
    await size(360);
    await page.goto(`${env.base}/about.html`);
    await page.eval(`(() => { const s = document.querySelector('#navLang'); s.value = 'en'; s.dispatchEvent(new Event('change')); return true; })()`);
    await page.waitFor(`document.documentElement.lang === 'en' && document.querySelector('.side-nav__lang > span')?.textContent === 'Language'`, { message: 'ინგლისური' });
  });
});
