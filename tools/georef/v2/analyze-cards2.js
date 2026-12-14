const fs = require('fs');
const jpeg = require('jpeg-js');
const DIR = process.env.CARDS || 'cards822';
const NUMS = fs.readdirSync(DIR).filter((f) => /^\d+\.jpg$/.test(f)).map((f) => Number(f.slice(0, -4))).sort((a, b) => a - b);
const fps = {}, diagram = [], mapRight = {};
for (const n of NUMS) {
  const img = jpeg.decode(fs.readFileSync(`${DIR}/${n}.jpg`), { useTArray: true });
  const { width: W, height: H, data } = img;
  // pure white share in the right part of the map area
  let white = 0, tot = 0;
  for (let y = 60; y < 460; y += 2) for (let x = 460; x < W; x += 2) { const i = (y * W + x) * 4; tot++; if (data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255) white++; }
  if (white / tot > 0.25) diagram.push(n);
  // rightmost column that still looks like map background (251,251,247-ish) in a meaningful share of rows
  let right = 0;
  for (let x = W - 1; x > 200; x--) { let c = 0, t = 0; for (let y = 60; y < 460; y += 3) { const i = (y * W + x) * 4; t++; const r = data[i], g = data[i + 1], b = data[i + 2]; if (r >= 246 && r <= 253 && g >= 246 && g <= 253 && b >= 240 && b <= 250) c++; } if (c / t > 0.15) { right = x; break; } }
  mapRight[n] = right;
  // fingerprint: 41x26 grid mean luminance ignoring reddish pixels
  const fp = [];
  for (let gy = 0; gy < 26; gy++) for (let gx = 0; gx < 41; gx++) {
    let s = 0, c = 0;
    for (let y = 50 + gy * 16; y < 50 + gy * 16 + 16; y += 2) for (let x = gx * 20; x < gx * 20 + 20; x += 2) { const i = (y * W + x) * 4; const r = data[i], g = data[i + 1], b = data[i + 2]; if (r - g > 40 && r - b > 40) continue; s += (r + g + b) / 3; c++; }
    fp.push(c ? s / c : 0);
  }
  fps[n] = fp;
}
// group identical backgrounds
const groups = [];
const assigned = new Set();
for (const a of NUMS) {
  if (assigned.has(a)) continue;
  const g = [a]; assigned.add(a);
  for (const b of NUMS) {
    if (assigned.has(b)) continue;
    let d = 0, c = 0; for (let i = 0; i < fps[a].length; i++) { if (fps[a][i] && fps[b][i]) { d += Math.abs(fps[a][i] - fps[b][i]); c++; } }
    if (c && d / c < 2.5) { g.push(b); assigned.add(b); }
  }
  if (g.length > 1) groups.push(g);
}
fs.writeFileSync(process.env.OUT || 'card-analysis.json', JSON.stringify({ diagram, groups, mapRight }));
console.log('diagram-type cards (' + diagram.length + '):', diagram.join(','));
console.log('same-background groups:', JSON.stringify(groups));
console.log('map right edge < 700 for:', NUMS.filter((n) => mapRight[n] < 700).map((n) => `${n}:${mapRight[n]}`).join(' '));
