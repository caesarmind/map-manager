'use strict';

/* =========================================================
   ჩაშენებული ბრაუზერი (Viber, Messenger… — Android WebView): მისი ავტომატური მუქი რეჟიმი
   ნათელ გვერდს თვითონ „აბნელებდა“ და დიზაინი ირეოდა. ყველა გვერდს უნდა ჰქონდეს
   color-scheme: „only light“ ნათელ თემაზე (ავტო-დაბნელება იკრძალება) და „dark“ მუქზე.
   ========================================================= */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDrive } = require('./drive-env');

const VIBER =
  'Mozilla/5.0 (Linux; Android 13; SM-A525F Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36 Viber/22.4.0.3';
const PAGES = ['/', '/about.html', '/features.html', '/how.html', '/card.html?new=1', '/print.html', '/view.html'];

let env = null;
let skip = false;
let page;

before(async () => {
  env = await startDrive();
  if (env.skip) {
    skip = env.skip;
    env = null;
    return;
  }
  page = await env.person('webview@e2e.test');
  await page.send('Emulation.setUserAgentOverride', { userAgent: VIBER, platform: 'Linux armv8l' });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.send('Emulation.setAutoDarkModeOverride', { enabled: true });
});
after(async () => {
  if (env) await env.stop();
});

async function schemeOf(path, systemTheme) {
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: systemTheme }] });
  await page.goto(env.base + path);
  await page.waitFor(`document.readyState === 'complete'`, { message: path });
  return page.eval(`getComputedStyle(document.documentElement).colorScheme`);
}

describe('ჩაშენებული ბრაუზერი (WebView)', { concurrency: false }, () => {
  it('ნათელ თემაზე ყველა გვერდი კრძალავს ავტომატურ დაბნელებას (color-scheme: only light)', async (t) => {
    if (skip) return t.skip(skip);
    for (const p of PAGES) assert.equal(await schemeOf(p, 'light'), 'light only', p);
  });

  it('მუქ თემაზე ჩვენი მუქი თემა ირთვება (color-scheme: dark)', async (t) => {
    if (skip) return t.skip(skip);
    for (const p of PAGES) assert.equal(await schemeOf(p, 'dark'), 'dark', p);
  });

  it('ხელით არჩეული თემა (data-theme) პრიორიტეტულია', async (t) => {
    if (skip) return t.skip(skip);
    await schemeOf('/', 'light');
    assert.equal(await page.eval(`(document.documentElement.dataset.theme = 'dark', getComputedStyle(document.documentElement).colorScheme)`), 'dark');
    await schemeOf('/', 'dark');
    assert.equal(await page.eval(`(document.documentElement.dataset.theme = 'light', getComputedStyle(document.documentElement).colorScheme)`), 'light only');
  });
});
