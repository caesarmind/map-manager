const fs = require('fs');
const jpeg = require('jpeg-js');
const jsQR = require('jsqr');
const DIR = process.env.CARDS || 'cards822';
const FULL = process.env.FULL || 'cards';
const NUMS = fs.readdirSync(DIR).filter((f) => /^\d+\.jpg$/.test(f)).map((f) => Number(f.slice(0, -4))).sort((a, b) => a - b);
const out = {};
const bad = [];
function decodeFrom(file, cropFrac) {
  const img = jpeg.decode(fs.readFileSync(file), { useTArray: true, maxMemoryUsageInMB: 512 });
  let code = jsQR(img.data, img.width, img.height);
  if (code) return code.data;
  const x0 = Math.floor(img.width * cropFrac[0]), y0 = Math.floor(img.height * cropFrac[1]);
  const w = img.width - x0, h = img.height - y0;
  const sub = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const si = ((y0 + y) * img.width + x0 + x) * 4, di = (y * w + x) * 4; sub[di] = img.data[si]; sub[di + 1] = img.data[si + 1]; sub[di + 2] = img.data[si + 2]; sub[di + 3] = 255; }
  code = jsQR(sub, w, h);
  return code ? code.data : null;
}
for (const n of NUMS) {
  let data = decodeFrom(`${DIR}/${n}.jpg`, [0.75, 0.75]);
  if (!data && fs.existsSync(`${FULL}/${n}.jpg`)) data = decodeFrom(`${FULL}/${n}.jpg`, [0.75, 0.75]);
  const m = data && /q=(-?\d+\.\d+),(-?\d+\.\d+)/.exec(data);
  if (m) out[n] = [Number(m[1]), Number(m[2])];
  else bad.push(`${n}: ${data || 'NO QR'}`);
}
fs.writeFileSync(process.env.OUT || 'qr.json', JSON.stringify(out));
console.log(`QR decoded: ${Object.keys(out).length}/${NUMS.length}`);
if (bad.length) console.log('failed:\n' + bad.join('\n'));
const lats = Object.values(out).map((p) => p[0]), lngs = Object.values(out).map((p) => p[1]);
console.log(`bbox lat ${Math.min(...lats).toFixed(4)}..${Math.max(...lats).toFixed(4)} lng ${Math.min(...lngs).toFixed(4)}..${Math.max(...lngs).toFixed(4)}`);
