const fs = require('fs');
const jpeg = require('jpeg-js');
const K = Math.PI / 180, R = 6371008.8;
const norm = (a) => ((a % 360) + 540) % 360 - 180;
const CENTER = [42.5072, 41.8717];
function arrow(file) {
  const img = jpeg.decode(fs.readFileSync(file), { useTArray: true, maxMemoryUsageInMB: 512 });
  const { width: W, data } = img; const k = W / 822;
  const tx = 70 * k, ty = 130 * k;
  // disc: mid-grey, low-saturation pixels near the template position
  let sx = 0, sy = 0, n = 0; const disc = [];
  for (let y = Math.round(ty - 48 * k); y < ty + 48 * k; y++) for (let x = Math.round(tx - 48 * k); x < tx + 48 * k; x++) {
    const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]; const v = (r + g + b) / 3;
    if (v >= 150 && v <= 222 && Math.max(r, g, b) - Math.min(r, g, b) <= 12 && Math.hypot(x - tx, y - ty) < 30 * k) { sx += x; sy += y; n++; disc.push([x, y]); }
  }
  if (n < 200) return null;
  const cx = sx / n, cy = sy / n;
  const Rr = 31 * k;
  // arrow = black or white pixels inside 0.9 R; direction from the principal axis, pointing to the narrow (apex) end
  const pts = [];
  for (let y = Math.round(cy - Rr); y < cy + Rr; y++) for (let x = Math.round(cx - Rr); x < cx + Rr; x++) {
    const d = Math.hypot(x - cx, y - cy); if (d > 0.9 * Rr) continue;
    const i = (y * W + x) * 4; const v = (data[i] + data[i + 1] + data[i + 2]) / 3;
    if (v < 80 || v > 238) pts.push([x, y]);
  }
  if (pts.length < 100) return null;
  let mx = 0, my = 0; for (const [x, y] of pts) { mx += x; my += y; } mx /= pts.length; my /= pts.length;
  let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of pts) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy); const ux = Math.cos(ang), uy = Math.sin(ang); // principal axis
  const proj = pts.map(([x, y]) => (x - mx) * ux + (y - my) * uy);
  const perp = pts.map(([x, y]) => -(x - mx) * uy + (y - my) * ux);
  const order = proj.map((p, i) => i).sort((i, j) => proj[i] - proj[j]);
  const q = Math.max(5, Math.floor(pts.length * 0.15));
  const spread = (idx) => { let s2 = 0; for (const i of idx) s2 += perp[i] * perp[i]; return Math.sqrt(s2 / idx.length); };
  const lowEnd = spread(order.slice(0, q)), highEnd = spread(order.slice(-q));
  const sign = lowEnd < highEnd ? -1 : 1; // apex = narrower end
  const tip = [mx + sign * ux * 0.7 * Rr, my + sign * uy * 0.7 * Rr];
  const cnt = pts.length, td = 0.7 * Rr;
  if (process.env.DEBUGDIR) { // crop with centre (blue) and apex (red)
    const x0 = Math.round(cx - 40 * k), y0 = Math.round(cy - 40 * k), w = Math.round(80 * k), h = Math.round(80 * k); const d2 = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const si = ((y0 + y) * W + x0 + x) * 4, di = (y * w + x) * 4; d2[di] = data[si]; d2[di + 1] = data[si + 1]; d2[di + 2] = data[si + 2]; d2[di + 3] = 255; }
    const mark = (px, py, c) => { for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { const x = Math.round(px - x0) + dx, y = Math.round(py - y0) + dy; if (x >= 0 && y >= 0 && x < w && y < h) { const i = (y * w + x) * 4; d2[i] = c[0]; d2[i + 1] = c[1]; d2[i + 2] = c[2]; } } };
    mark(cx, cy, [0, 0, 255]); mark(tip[0], tip[1], [255, 0, 0]);
    fs.writeFileSync(process.env.DEBUGDIR + '/icon-' + file.replace(/[^0-9]/g, '') + '.jpg', jpeg.encode({ data: d2, width: w, height: h }, 90).data);
  }
  return { deg: Math.atan2(sign * uy, sign * ux) / K, cnt, R: Rr / k, tipDist: Math.abs(lowEnd - highEnd) / Rr };
}
function expectedArrow(n, rotDeg, QR) {
  const [lat0, lng0] = QR[n]; const x = (CENTER[1] - lng0) * K * R * Math.cos(lat0 * K), y = -(CENTER[0] - lat0) * K * R;
  const th = rotDeg * K; return Math.atan2(x * Math.sin(th) + y * Math.cos(th), x * Math.cos(th) - y * Math.sin(th)) / K;
}
// rotation implied by an arrow angle: solve rot such that expectedArrow(rot) == arrowDeg  -> rot = arrowDeg - bearingImageAt0
function rotationFromArrow(n, arrowDeg, QR) { return norm(arrowDeg - expectedArrow(n, 0, QR)); }
module.exports = { arrow, expectedArrow, rotationFromArrow };
if (require.main === module) {
  const QR = { ...JSON.parse(fs.readFileSync('qr.json', 'utf8')), ...JSON.parse(fs.readFileSync('qrN.json', 'utf8')) };
  let fits = {}; for (const f of ['geoG0.json', 'geoG1.json', 'geoG2.json', 'geoG3.json']) fits = { ...fits, ...JSON.parse(fs.readFileSync(f, 'utf8')) };
  let fitsN = {}; for (const f of ['geoN_0.json', 'geoN_1.json', 'geoN_2.json']) fitsN = { ...fitsN, ...JSON.parse(fs.readFileSync(f, 'utf8')) };
  const tests = [[21, 'cards', fits], [22, 'cards', fits], [27, 'cards', fits], [33, 'cards', fits], [34, 'cards', fits], [35, 'cards', fits], [40, 'cards', fits], [45, 'cards', fits], [57, 'cards', fits], [61, 'cards', fits], [63, 'cards', fits], [86, 'cards', fits], [64, 'cards', fits], [53, 'cardsN', fitsN], [54, 'cardsN', fitsN], [94, 'cardsN', fitsN], [97, 'cardsN', fitsN], [100, 'cardsN', fitsN], [154, 'cardsN', fitsN], [155, 'cardsN', fitsN]];
  const offs = []; const rows = [];
  for (const [n, dir, F] of tests) { const t = F[n]; if (!t) continue; const a = arrow(`${dir}/${n}.jpg`); if (!a) { rows.push(`${n}: no arrow`); continue; }
    const off = norm(a.deg - expectedArrow(n, t.rot, QR)); offs.push(off);
    rows.push(`${n}: rot=${t.rot.toFixed(0)} arrow=${a.deg.toFixed(0)} expected=${norm(expectedArrow(n, t.rot, QR)).toFixed(0)} off=${off.toFixed(0)} impliedRot=${((rotationFromArrow(n, a.deg, QR) + 360) % 360).toFixed(0)} R=${a.R.toFixed(0)} tip=${a.tipDist.toFixed(2)} n=${a.cnt}`); }
  console.log(rows.join('\n'));
  const abs = offs.map(Math.abs).sort((a, b) => a - b); console.log('median |offset| =', abs[Math.floor(abs.length / 2)].toFixed(1), ' within 12°:', abs.filter((v) => v <= 12).length, '/', abs.length);
}
