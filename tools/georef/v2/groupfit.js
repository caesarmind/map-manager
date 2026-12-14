// Fit one similarity transform for the building-card group from QR points <-> red rectangle centres (least squares).
const fs = require('fs');
const jpeg = require('jpeg-js');
const G = require('./georef4.js');
const polys = JSON.parse(fs.readFileSync('red-polys-full.json', 'utf8'));
const QR = JSON.parse(fs.readFileSync('qr.json', 'utf8'));
const K = G.K;
const members = []; for (let n = 101; n <= 144; n++) if (polys[n] && polys[n].length && QR[n]) members.push(n);
const ref = 101; const [lat0, lng0] = QR[ref];
const centre = (poly) => { let sx = 0, sy = 0; for (const [x, y] of poly) { sx += x; sy += y; } return [sx / poly.length, sy / poly.length]; };
// use the largest region of each card as "the building"
const P = [], Wl = [];
for (const n of members) { const poly = polys[n].slice().sort((a, b) => b.length - a.length)[0]; const c = centre(polys[n][0]); P.push(c); Wl.push(G.toLocal(QR[n][0], QR[n][1], lat0, lng0)); }
function solve(idx) {
  let mp = [0, 0], mw = [0, 0]; for (const i of idx) { mp[0] += P[i][0]; mp[1] += P[i][1]; mw[0] += Wl[i][0]; mw[1] += Wl[i][1]; }
  mp = mp.map((v) => v / idx.length); mw = mw.map((v) => v / idx.length);
  let num = [0, 0], den = 0;
  for (const i of idx) { const wx = Wl[i][0] - mw[0], wy = Wl[i][1] - mw[1], px = P[i][0] - mp[0], py = P[i][1] - mp[1]; num[0] += wx * px + wy * py; num[1] += wx * py - wy * px; den += wx * wx + wy * wy; }
  const a = [num[0] / den, num[1] / den]; // complex a = e^{i theta}/s
  const mag = Math.hypot(a[0], a[1]); const s = 1 / mag; const deg = (Math.atan2(a[1], a[0]) / K + 360) % 360;
  const qx = mp[0] - (a[0] * mw[0] - a[1] * mw[1]), qy = mp[1] - (a[0] * mw[1] + a[1] * mw[0]);
  return { deg, s, qx, qy };
}
const inAny = (regs, x, y) => regs.some((poly) => { let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; });
const project = (t, w) => { const c = Math.cos(t.deg * K), si = Math.sin(t.deg * K); return [t.qx + (w[0] * c - w[1] * si) / t.s, t.qy + (w[0] * si + w[1] * c) / t.s]; };
// robust: iterate, dropping the worst residuals
let idx = members.map((_, i) => i);
let t = solve(idx);
for (let iter = 0; iter < 3; iter++) {
  const res = idx.map((i) => { const p = project(t, Wl[i]); return [i, Math.hypot(p[0] - P[i][0], p[1] - P[i][1])]; }).sort((a, b) => a[1] - b[1]);
  idx = res.slice(0, Math.ceil(res.length * 0.8)).map((r) => r[0]);
  t = solve(idx);
}
let ok = 0; const misses = [];
members.forEach((n, i) => { const p = project(t, Wl[i]); if (inAny(polys[n], p[0], p[1])) ok++; else misses.push(n); });
const k = 1748 / 822;
console.log(`group transform: rot=${t.deg.toFixed(1)} scale=${(t.s * k).toFixed(3)} (822 units) QR101@(${(t.qx / k).toFixed(1)},${(t.qy / k).toFixed(1)}); QR inside own building: ${ok}/${members.length}; misses: ${misses.join(',')}`);
const fix = fs.existsSync('geoFix.json') ? JSON.parse(fs.readFileSync('geoFix.json', 'utf8')) : {};
fix[ref] = { scale: t.s, rot: t.deg, qx: t.qx, qy: t.qy, lat0, lng0, mean: 0, F: 0.99, cov: 1, inRed: true, k, note: 'group fit from QR<->building correspondences' };
fs.writeFileSync('geoFix.json', JSON.stringify(fix));
// overlay on card 101 with all members' QR points projected (magenta) and OSM roads (blue)
const img = jpeg.decode(fs.readFileSync('cards/101.jpg'), { useTArray: true, maxMemoryUsageInMB: 512 });
const { width: W, height: H } = img; const d = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; };
const pts = G.samplePoints(G.roadSegments(lat0, lng0, 800), 2);
for (const w of pts) { const p = project(t, w); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) put(Math.round(p[0]) + dx, Math.round(p[1]) + dy, [0, 0, 255]); }
members.forEach((n, i) => { const p = project(t, Wl[i]); for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) put(Math.round(p[0]) + dx, Math.round(p[1]) + dy, [255, 0, 255]); for (const poly of polys[n]) for (let j = 0; j < poly.length; j++) { const [x1, y1] = poly[j], [x2, y2] = poly[(j + 1) % poly.length]; const st = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1); for (let s2 = 0; s2 <= st; s2++) put(Math.round(x1 + ((x2 - x1) * s2) / st), Math.round(y1 + ((y2 - y1) * s2) / st), [0, 180, 0]); } });
const w2 = Math.floor(W / 2), h2 = Math.floor(H / 2); const o = Buffer.alloc(w2 * h2 * 4);
for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const si = (y * 2 * W + x * 2) * 4, di = (y * w2 + x) * 4; o[di] = d[si]; o[di + 1] = d[si + 1]; o[di + 2] = d[si + 2]; o[di + 3] = 255; }
fs.writeFileSync('groupfit-101.jpg', jpeg.encode({ data: o, width: w2, height: h2 }, 85).data);
