const fs = require('fs');
const jpeg = require('jpeg-js');
const DIR = 'G:/Users/iblac/Documents/kreba/ubnebi-axali/დასრულებული/JPEG';
const Y0 = 50, Y1 = 476, MIN_AREA = 150, MIN_POLY_AREA = 900;

function extract(n) {
  const img = jpeg.decode(fs.readFileSync(`${DIR}/${n}.jpg`), { useTArray: true });
  const { width: W, height: H, data } = img;
  const raw = new Uint8Array(W * H);
  for (let y = Y0; y < Y1; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    if (r > 170 && r - g > 55 && r - b > 45 && g < 200) raw[y * W + x] = 1;
  }
  // dilate 3x3 to heal JPEG gaps in the thin stroke
  const mask = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (raw[y * W + x] || raw[y * W + x - 1] || raw[y * W + x + 1] || raw[(y - 1) * W + x] || raw[(y + 1) * W + x]) mask[y * W + x] = 1;
  }
  // components
  const label = new Int32Array(W * H);
  const comps = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!mask[y * W + x] || label[y * W + x]) continue;
    const id = comps.length + 1;
    const stack = [[x, y]]; label[y * W + x] = id;
    let area = 0, sx = 0, sy = 0, minx = x, maxx = x, miny = y, maxy = y, start = [x, y];
    while (stack.length) {
      const [cx, cy] = stack.pop(); area++; sx += cx; sy += cy;
      if (cx < minx) minx = cx; if (cx > maxx) maxx = cx; if (cy < miny) miny = cy; if (cy > maxy) maxy = cy;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        if (mask[ny * W + nx] && !label[ny * W + nx]) { label[ny * W + nx] = id; stack.push([nx, ny]); }
      }
    }
    comps.push({ id, area, cx: sx / area, cy: sy / area, bbox: [minx, miny, maxx, maxy], start });
  }
  const cand = comps.filter((c) => c.area >= MIN_AREA && c.bbox[2] - c.bbox[0] >= 15 && c.bbox[3] - c.bbox[1] >= 15);
  const kept = [], polys = [];
  for (const c of cand) {
    const poly = simplify(trace(label, W, H, c.id, c.start), 2.5);
    let a = 0; for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length]; a += x1 * y2 - x2 * y1; }
    a = Math.abs(a) / 2;
    if (a >= MIN_POLY_AREA) { kept.push({ ...c, polyArea: Math.round(a) }); polys.push(poly); }
  }
  return { W, H, comps: kept, polys, img };
}

// Moore-neighbour boundary tracing (8-connectivity), clockwise
function trace(label, W, H, id, start) {
  const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && label[y * W + x] === id;
  const pts = [];
  let [x, y] = start, dir = 7; // start pixel is top-left of component -> came from west
  let guard = 0;
  do {
    pts.push([x, y]);
    let found = false;
    for (let k = 0; k < 8; k++) {
      const d = (dir + 5 + k) % 8; // start searching from back-left of previous direction
      const nx = x + D[d][0], ny = y + D[d][1];
      if (on(nx, ny)) { x = nx; y = ny; dir = d; found = true; break; }
    }
    if (!found) break;
    guard++;
  } while ((x !== start[0] || y !== start[1]) && guard < 100000);
  return pts;
}

function simplify(pts, eps) {
  if (pts.length < 4) return pts;
  // rotate so the farthest point from pts[0] is the split; run DP on closed ring
  let far = 0, fd = 0;
  for (let i = 1; i < pts.length; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const a = dp(pts.slice(0, far + 1), eps), b = dp(pts.slice(far).concat([pts[0]]), eps);
  const out = a.concat(b.slice(1, -1));
  return out;
}
function dp(p, eps) {
  if (p.length < 3) return p;
  const [x1, y1] = p[0], [x2, y2] = p[p.length - 1];
  let idx = 0, dmax = 0;
  const L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
  for (let i = 1; i < p.length - 1; i++) {
    const d = Math.abs((y2 - y1) * p[i][0] - (x2 - x1) * p[i][1] + x2 * y1 - y2 * x1) / L;
    if (d > dmax) { dmax = d; idx = i; }
  }
  if (dmax > eps) { const l = dp(p.slice(0, idx + 1), eps), r = dp(p.slice(idx), eps); return l.slice(0, -1).concat(r); }
  return [p[0], p[p.length - 1]];
}

function debugImage(res, n) {
  const { W, H, img } = res;
  const d = Buffer.from(img.data);
  const put = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; d[i] = 0; d[i + 1] = 255; d[i + 2] = 0; };
  for (const poly of res.polys) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
      for (let s = 0; s <= steps; s++) { const x = Math.round(x1 + ((x2 - x1) * s) / steps), y = Math.round(y1 + ((y2 - y1) * s) / steps); put(x, y); put(x + 1, y); put(x, y + 1); }
      for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) put(x1 + dx, y1 + dy);
    }
  }
  fs.writeFileSync(`dbg-${n}.jpg`, jpeg.encode({ data: d, width: W, height: H }, 85).data);
}

const out = {};
for (let n = 1; n <= 20; n++) {
  const res = extract(n);
  out[n] = res.polys;
  console.log(`${n}: ${res.comps.length} region(s) ` + res.comps.map((c, i) => `mask=${c.area} poly=${c.polyArea} bbox=[${c.bbox}] verts=${res.polys[i].length}`).join(' | '));
  debugImage(res, n);
}
fs.writeFileSync('red-polys.json', JSON.stringify(out));
