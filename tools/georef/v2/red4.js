'use strict';
// Red-area outline extraction, resolution aware (constants scale with image width relative to 822 px).
const fs = require('fs');
const jpeg = require('jpeg-js');
const DIR = process.env.CARDS || 'cards';
const OUT = process.env.OUTPOLY || 'red-polys-full.json';
const DBG = process.env.DBGDIR || 'dbgsF';
fs.mkdirSync(DBG, { recursive: true });

function extract(n) {
  const img = jpeg.decode(fs.readFileSync(`${DIR}/${n}.jpg`), { useTArray: true, maxMemoryUsageInMB: 512 });
  const { width: W, height: H, data } = img;
  const k = W / 822;
  const Y0 = Math.round(50 * k), Y1 = Math.round(470 * k);
  const MIN_AREA = 150 * k * k, MIN_POLY_AREA = 900 * k * k, MIN_DIM = 15 * k, EPS = 2.5 * k;
  const raw = new Uint8Array(W * H);
  for (let y = Y0; y < Y1; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    if ((r > 170 && r - g > 55 && r - b > 45 && g < 200) || (r >= 244 && g <= 242 && r - g >= 8 && r - b >= 8 && Math.abs(g - b) <= 10)) raw[y * W + x] = 1;
  }
  const mask = new Uint8Array(W * H);
  const rad = Math.max(1, Math.round(k));
  for (let y = rad; y < H - rad; y++) for (let x = rad; x < W - rad; x++) {
    let on = 0;
    for (let d = -rad; d <= rad && !on; d++) if (raw[y * W + x + d] || raw[(y + d) * W + x]) on = 1;
    if (on) mask[y * W + x] = 1;
  }
  // fill enclosed holes (pale fills that failed the red test inside a red border)
  {
    const reach = new Uint8Array(W * H); const st = [];
    for (let x = 0; x < W; x++) { st.push(Y0 * W + x, (Y1 - 1) * W + x); }
    for (let y = Y0; y < Y1; y++) { st.push(y * W, y * W + W - 1); }
    while (st.length) { const i = st.pop(); if (reach[i] || mask[i]) continue; reach[i] = 1; const x = i % W, y = (i / W) | 0; if (x > 0) st.push(i - 1); if (x < W - 1) st.push(i + 1); if (y > Y0) st.push(i - W); if (y < Y1 - 1) st.push(i + W); }
    let filled = 0; for (let y = Y0; y < Y1; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!mask[i] && !reach[i]) { mask[i] = 1; filled++; } }
  }
  const label = new Int32Array(W * H);
  const comps = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!mask[y * W + x] || label[y * W + x]) continue;
    const id = comps.length + 1;
    const stack = [[x, y]]; label[y * W + x] = id;
    let area = 0, minx = x, maxx = x, miny = y, maxy = y;
    while (stack.length) {
      const [cx, cy] = stack.pop(); area++;
      if (cx < minx) minx = cx; if (cx > maxx) maxx = cx; if (cy < miny) miny = cy; if (cy > maxy) maxy = cy;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        if (mask[ny * W + nx] && !label[ny * W + nx]) { label[ny * W + nx] = id; stack.push([nx, ny]); }
      }
    }
    comps.push({ id, area, bbox: [minx, miny, maxx, maxy], start: [x, y] });
  }
  const cand = comps.filter((c) => c.area >= MIN_AREA && c.bbox[2] - c.bbox[0] >= MIN_DIM && c.bbox[3] - c.bbox[1] >= MIN_DIM);
  const kept = [], polys = [];
  for (const c of cand) {
    const poly = simplify(trace(label, W, H, c.id, c.start), EPS);
    let a = 0; for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length]; a += x1 * y2 - x2 * y1; }
    a = Math.abs(a) / 2;
    if (a >= MIN_POLY_AREA) { kept.push({ ...c, polyArea: Math.round(a) }); polys.push(poly); }
  }
  {
    const dots = comps.filter((c) => c.area >= 20 * k * k && c.area <= 900 * k * k && (c.bbox[2] - c.bbox[0]) <= 30 * k && (c.bbox[3] - c.bbox[1]) <= 30 * k).map((c) => [(c.bbox[0] + c.bbox[2]) / 2, (c.bbox[1] + c.bbox[3]) / 2]);
    if (dots.length >= 5) {
      const hull = convexHull(dots);
      // expand the hull by ~25 px (822 units) around its centroid
      const cx = hull.reduce((a, p) => a + p[0], 0) / hull.length, cy = hull.reduce((a, p) => a + p[1], 0) / hull.length;
      const grown = hull.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; const g = 25 * k; return [x + ((x - cx) / d) * g, y + ((y - cy) / d) * g]; });
      const hullOnly = !polys.length; polys.push(grown); kept.push({ area: dots.length, polyArea: Math.round(polyArea(grown)), hullOnly, bbox: [Math.min(...grown.map((p) => p[0])), Math.min(...grown.map((p) => p[1])), Math.max(...grown.map((p) => p[0])), Math.max(...grown.map((p) => p[1]))], dots: dots.length });
    }
  }
  return { W, H, k, comps: kept, polys, img };
}

function polyArea(poly) { let a = 0; for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a) / 2; }
function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = []; for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  const upper = []; for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  upper.pop(); lower.pop(); return lower.concat(upper);
}
function trace(label, W, H, id, start) {
  const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && label[y * W + x] === id;
  const pts = [];
  let [x, y] = start, dir = 7, guard = 0;
  do {
    pts.push([x, y]);
    let found = false;
    for (let kk = 0; kk < 8; kk++) {
      const d = (dir + 5 + kk) % 8;
      const nx = x + D[d][0], ny = y + D[d][1];
      if (on(nx, ny)) { x = nx; y = ny; dir = d; found = true; break; }
    }
    if (!found) break;
    guard++;
  } while ((x !== start[0] || y !== start[1]) && guard < 400000);
  return pts;
}
function simplify(pts, eps) {
  if (pts.length < 4) return pts;
  let far = 0, fd = 0;
  for (let i = 1; i < pts.length; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const a = dp(pts.slice(0, far + 1), eps), b = dp(pts.slice(far).concat([pts[0]]), eps);
  return a.concat(b.slice(1, -1));
}
function dp(p, eps) {
  if (p.length < 3) return p;
  const [x1, y1] = p[0], [x2, y2] = p[p.length - 1];
  let idx = 0, dmax = 0;
  const L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
  for (let i = 1; i < p.length - 1; i++) { const d = Math.abs((y2 - y1) * p[i][0] - (x2 - x1) * p[i][1] + x2 * y1 - y2 * x1) / L; if (d > dmax) { dmax = d; idx = i; } }
  if (dmax > eps) { const l = dp(p.slice(0, idx + 1), eps), r = dp(p.slice(idx), eps); return l.slice(0, -1).concat(r); }
  return [p[0], p[p.length - 1]];
}
function debugImage(res, n) {
  const { W, H, img } = res;
  // downscale by 2 for the overlay to keep files small
  const w = Math.floor(W / 2), h = Math.floor(H / 2);
  const d = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const si = (y * 2 * W + x * 2) * 4, di = (y * w + x) * 4; d[di] = img.data[si]; d[di + 1] = img.data[si + 1]; d[di + 2] = img.data[si + 2]; d[di + 3] = 255; }
  const put = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; d[i] = 0; d[i + 1] = 255; d[i + 2] = 0; };
  for (const poly of res.polys) for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i].map((v) => v / 2), [x2, y2] = poly[(i + 1) % poly.length].map((v) => v / 2);
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    for (let s = 0; s <= steps; s++) { const x = Math.round(x1 + ((x2 - x1) * s) / steps), y = Math.round(y1 + ((y2 - y1) * s) / steps); put(x, y); put(x + 1, y); put(x, y + 1); }
    for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) put(Math.round(x1) + dx, Math.round(y1) + dy);
  }
  fs.writeFileSync(`${DBG}/dbg-${n}.jpg`, jpeg.encode({ data: d, width: w, height: h }, 82).data);
}

const NUMS = (process.argv.slice(2).length ? process.argv.slice(2).map(Number) : fs.readdirSync(DIR).filter((f) => /^\d+\.jpg$/.test(f)).map((f) => Number(f.slice(0, -4)))).sort((a, b) => a - b);
const out = fs.existsSync(OUT) && process.argv.slice(2).length ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
for (const n of NUMS) {
  const res = extract(n);
  out[n] = res.polys;
  console.log(`${n}: ${res.comps.length} region(s) ` + res.comps.map((c, i) => `poly=${c.polyArea}${c.dots ? " dots=" + c.dots : ""} bbox=[${c.bbox.map(Math.round)}] verts=${res.polys[i].length}`).join(" | "));
  debugImage(res, n);
}
fs.writeFileSync(OUT, JSON.stringify(out));
