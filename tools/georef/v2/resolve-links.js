// Resolve maps.app.goo.gl short links from the QR codes to coordinates.
const fs = require('fs');
const jpeg = require('jpeg-js');
const jsQR = require('jsqr');
const DIR = process.env.CARDS || 'cardsN822';
const OUT = process.env.OUT || 'qrN.json';
const nums = fs.readdirSync(DIR).filter((f) => /^\d+\.jpg$/.test(f)).map((f) => Number(f.slice(0, -4))).sort((a, b) => a - b);
const qr = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
function decode(file) {
  const img = jpeg.decode(fs.readFileSync(file), { useTArray: true, maxMemoryUsageInMB: 512 });
  const code = jsQR(img.data, img.width, img.height);
  return code ? code.data : null;
}
function coordsFrom(url) {
  let m = /[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url); if (m) return [Number(m[1]), Number(m[2])];
  m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(url); if (m) return [Number(m[1]), Number(m[2])];
  m = /\/search\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/.exec(url); if (m) return [Number(m[1]), Number(m[2])];
  m = /\/place\/(-?\d+\.\d+),\+?(-?\d+\.\d+)/.exec(url); if (m) return [Number(m[1]), Number(m[2])];
  m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url); if (m) return [Number(m[1]), Number(m[2])];
  return null;
}
(async () => {
  for (const n of nums) {
    if (qr[n]) continue;
    let data = decode(`${DIR}/${n}.jpg`) || decode(`cardsN/${n}.jpg`);
    if (!data) { console.log(n, 'NO QR'); continue; }
    let final = data, c = coordsFrom(data);
    if (!c && /goo\.gl|maps\.app/.test(data)) {
      try {
        const r = await fetch(data, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0' } });
        final = r.url; c = coordsFrom(decodeURIComponent(final));
        if (!c) { const html = await r.text(); const m = /(-?\d{2}\.\d{5,}),(-?\d{2}\.\d{5,})/.exec(html); if (m) c = [Number(m[1]), Number(m[2])]; }
      } catch (e) { console.log(n, 'fetch error', e.message); }
    }
    if (c) { qr[n] = c; console.log(n, '->', c.join(','), '  from', final.slice(0, 110)); } else console.log(n, 'UNRESOLVED', final.slice(0, 160));
  }
  fs.writeFileSync(OUT, JSON.stringify(qr));
  console.log('total with coordinates:', Object.keys(qr).length, '/', nums.length);
})();
