// Extract red house dots (pixel centres, full-res) from village-style cards. Usage: node dots.js 145 146 ...
const fs = require('fs');
const jpeg = require('jpeg-js');
const DIR = process.env.CARDS || 'cardsN';
const out = fs.existsSync('dots.json') ? JSON.parse(fs.readFileSync('dots.json', 'utf8')) : {};
for (const n of process.argv.slice(2).map(Number)) {
  const img = jpeg.decode(fs.readFileSync(`${DIR}/${n}.jpg`), { useTArray: true, maxMemoryUsageInMB: 512 });
  const { width: W, height: H, data } = img; const k = W / 822;
  const Y0 = Math.round(50 * k), Y1 = Math.round(470 * k);
  const mask = new Uint8Array(W * H);
  for (let y = Y0; y < Y1; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]; if (r > 170 && r - g > 55 && r - b > 45 && g < 200) mask[y * W + x] = 1; }
  const label = new Int32Array(W * H); const dots = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!mask[y * W + x] || label[y * W + x]) continue;
    const id = dots.length + 1; const st = [y * W + x]; label[y * W + x] = id; let area = 0, sx = 0, sy = 0, minx = x, maxx = x, miny = y, maxy = y;
    while (st.length) { const i = st.pop(); area++; const cx = i % W, cy = (i / W) | 0; sx += cx; sy += cy; if (cx < minx) minx = cx; if (cx > maxx) maxx = cx; if (cy < miny) miny = cy; if (cy > maxy) maxy = cy; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (mask[j] && !label[j]) { label[j] = id; st.push(j); } } }
    dots.push({ area, cx: sx / area, cy: sy / area, w: maxx - minx + 1, h: maxy - miny + 1 });
  }
  const good = dots.filter((d) => d.area >= 20 * k * k && d.area <= 900 * k * k && d.w <= 30 * k && d.h <= 30 * k && d.w / d.h > 0.5 && d.w / d.h < 2).map((d) => [+d.cx.toFixed(1), +d.cy.toFixed(1)]);
  out[n] = { k, dots: good };
  console.log(`${n}: ${good.length} dots`);
}
fs.writeFileSync('dots.json', JSON.stringify(out));
