'use strict';
const fs = require('fs');
const jpeg = require('jpeg-js');
const polys = require('./red-polys.json');
const osm = require('./osm-all.json');

const DIR = 'G:/Users/iblac/Documents/kreba/ubnebi-axali/დასრულებული/JPEG';
const Y0 = 50, Y1 = 476;
const QR = {
  1: [42.50545499785579, 41.873083093423915], 2: [42.50545499785579, 41.873083093423915],
  3: [42.50575951045974, 41.87317428853042], 4: [42.505191368348484, 41.87520411694122],
  5: [42.50275599034023, 41.883846292758875], 6: [42.50446358717684, 41.887338598886195],
  7: [42.50369974024016, 41.87370732921669], 8: [42.503992396961074, 41.877819360695575],
  9: [42.50294133829327, 41.87490012962034], 10: [42.50292144743059, 41.875854996029645],
  11: [42.50323355163473, 41.879495220670485], 12: [42.50301998886784, 41.87493998165674],
  13: [42.50271841529329, 41.877737090790006], 14: [42.50146929719267, 41.88131951257111],
  15: [42.50192898039732, 41.87987583729734], 16: [42.502560778161396, 41.88174243724415],
  17: [42.50171193716919, 41.884531938113284], 18: [42.50136390011203, 41.884231530703616],
  19: [42.50106201568393, 41.88285286810953], 20: [42.50041819018544, 41.88450565156771],
};
const R = 6371008.8, K = Math.PI / 180;
const toLocal = (lat, lng, lat0, lng0) => [(lng - lng0) * K * R * Math.cos(lat0 * K), -(lat - lat0) * K * R];
const fromLocal = (x, y, lat0, lng0) => [lat0 - y / (K * R), lng0 + x / (K * R * Math.cos(lat0 * K))];
const KEEP = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'trunk', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);
const ONLY = process.argv.slice(2).map(Number).filter(Boolean);

function roadSegments(lat0, lng0, radius) {
  const segs = [];
  for (const w of osm.elements) {
    if (w.type !== 'way' || !KEEP.has(w.tags.highway) || !w.geometry) continue;
    const g = w.geometry;
    for (let i = 0; i < g.length - 1; i++) {
      const a = toLocal(g[i].lat, g[i].lon, lat0, lng0), b = toLocal(g[i + 1].lat, g[i + 1].lon, lat0, lng0);
      if (Math.hypot(a[0], a[1]) > radius && Math.hypot(b[0], b[1]) > radius) continue;
      segs.push([a, b]);
    }
  }
  return segs;
}
function samplePoints(segs, spacing) {
  const pts = [];
  for (const [a, b] of segs) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / spacing));
    for (let s = 0; s < n; s++) pts.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n]);
  }
  return pts;
}

function filterSmall(M, W, H, minArea) {
  const label = new Int32Array(W * H); let id = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!M[y * W + x] || label[y * W + x]) continue;
    id++; const stack = [y * W + x]; label[y * W + x] = id; const members = [];
    while (stack.length) {
      const i = stack.pop(); members.push(i); const cx = i % W, cy = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (M[j] && !label[j]) { label[j] = id; stack.push(j); } }
    }
    if (members.length < minArea) for (const i of members) M[i] = 0;
  }
}

function roadMask(n) {
  const img = jpeg.decode(fs.readFileSync(`${DIR}/${n}.jpg`), { useTArray: true });
  const { width: W, height: H, data } = img;
  const M = new Uint8Array(W * H);
  for (let y = Y0; y < Y1; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    const white = r >= 254 && g >= 254 && b >= 248;
    const yellow = r >= 235 && g >= 200 && b <= 205 && r - b >= 40;
    if (white || yellow) M[y * W + x] = 1;
  }
  filterSmall(M, W, H, 250);
  const INF = 1e6;
  const D = new Float32Array(W * H).fill(INF);
  for (let i = 0; i < W * H; i++) if (M[i]) D[i] = 0;
  for (let y = Y0; y < Y1; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let d = D[i];
    if (x > 0) d = Math.min(d, D[i - 1] + 3);
    if (y > Y0) { d = Math.min(d, D[i - W] + 3); if (x > 0) d = Math.min(d, D[i - W - 1] + 4); if (x < W - 1) d = Math.min(d, D[i - W + 1] + 4); }
    D[i] = d;
  }
  for (let y = Y1 - 1; y >= Y0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; let d = D[i];
    if (x < W - 1) d = Math.min(d, D[i + 1] + 3);
    if (y < Y1 - 1) { d = Math.min(d, D[i + W] + 3); if (x < W - 1) d = Math.min(d, D[i + W + 1] + 4); if (x > 0) d = Math.min(d, D[i + W - 1] + 4); }
    D[i] = d;
  }
  return { M, D, W, H, img };
}

// orientation histogram (2-degree bins over 180 degrees)
const BINS = 90;
function maskOrientation(M, W, H) {
  const h = new Float64Array(BINS);
  const RMIN = 7, RMAX = 11;
  for (let y = Y0; y < Y1; y += 2) for (let x = 0; x < W; x += 2) {
    if (!M[y * W + x]) continue;
    for (let dy = -RMAX; dy <= RMAX; dy++) for (let dx = -RMAX; dx <= RMAX; dx++) {
      const r2 = dx * dx + dy * dy;
      if (r2 < RMIN * RMIN || r2 > RMAX * RMAX) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < Y0 || nx >= W || ny >= Y1 || !M[ny * W + nx]) continue;
      let ang = (Math.atan2(dy, dx) * 180) / Math.PI; if (ang < 0) ang += 180; if (ang >= 180) ang -= 180;
      h[Math.floor(ang / (180 / BINS)) % BINS] += 1;
    }
  }
  return h;
}
function osmOrientation(segs) {
  const h = new Float64Array(BINS);
  for (const [a, b] of segs) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI; if (ang < 0) ang += 180; if (ang >= 180) ang -= 180;
    h[Math.floor(ang / (180 / BINS)) % BINS] += L;
  }
  return h;
}
function smooth(h) { const o = new Float64Array(BINS); for (let i = 0; i < BINS; i++) o[i] = 0.25 * h[(i + BINS - 1) % BINS] + 0.5 * h[i] + 0.25 * h[(i + 1) % BINS]; return o; }
function rotationCandidates(hm, ho, top) {
  const a = smooth(hm), b = smooth(ho);
  const corr = new Float64Array(BINS);
  for (let k = 0; k < BINS; k++) { let s = 0; for (let i = 0; i < BINS; i++) s += b[i] * a[(i + k) % BINS]; corr[k] = s; }
  const peaks = [];
  for (let k = 0; k < BINS; k++) if (corr[k] >= corr[(k + BINS - 1) % BINS] && corr[k] >= corr[(k + 1) % BINS]) peaks.push({ k, v: corr[k] });
  peaks.sort((p, q) => q.v - p.v);
  const out = [];
  for (const p of peaks) { const deg = p.k * (180 / BINS); if (out.every((d) => Math.min(Math.abs(d - deg), 180 - Math.abs(d - deg)) > 8)) out.push(deg); if (out.length >= top) break; }
  return out; // image angle = osm angle + deg (mod 180)
}

function solve(n) {
  const [lat0, lng0] = QR[n];
  const segs = roadSegments(lat0, lng0, 800);
  const pts = samplePoints(segs, 2);
  const { M, D, W, H, img } = roadMask(n);
  const rotC = process.env.ROTS ? process.env.ROTS.split(",").map(Number) : process.env.ROTALL ? Array.from({ length: 60 }, (_, i) => i * 3) : rotationCandidates(maskOrientation(M, W, H), osmOrientation(segs), Number(process.env.NROT) || 3);
  const regs = polys[n];
  let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
  for (const p of regs) for (const [x, y] of p) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y); }
  const EXP = 60;
  const qx0 = Math.max(0, bx0 - EXP), qx1 = Math.min(W - 1, bx1 + EXP), qy0 = Math.max(Y0, by0 - EXP), qy1 = Math.min(Y1 - 1, by1 + EXP);
  const CAP = 20;
  const rotCache = new Map();
  const rotated = (deg) => {
    const key = Math.round(deg * 100);
    if (rotCache.has(key)) return rotCache.get(key);
    const c = Math.cos(deg * K), s = Math.sin(deg * K);
    const out = new Float64Array(pts.length * 2);
    for (let i = 0; i < pts.length; i++) { const [x, y] = pts[i]; out[2 * i] = x * c - y * s; out[2 * i + 1] = x * s + y * c; }
    if (rotCache.size > 300) rotCache.clear();
    rotCache.set(key, out);
    return out;
  };
  const evalH = (deg, s, qx, qy, step) => {
    const rp = rotated(deg);
    let sum = 0, cnt = 0; const inv = 1 / s;
    for (let i = 0; i < pts.length; i += step) {
      const px = qx + rp[2 * i] * inv, py = qy + rp[2 * i + 1] * inv;
      if (px < 0 || px >= W || py < Y0 || py >= Y1) continue;
      const d = D[(py | 0) * W + (px | 0)] / 3;
      sum += d < CAP ? d : CAP; cnt++;
    }
    return cnt * step < 280 ? 1e9 : sum / cnt;
  };
  const cands = [];
  for (const base of rotC) for (const deg of [base, base + 180]) {
    for (let s = 0.35; s <= (Number(process.env.SMAX) || 1.0001); s *= 1.02) for (let qx = qx0; qx <= qx1; qx += 8) for (let qy = qy0; qy <= qy1; qy += 8) {
      const v = evalH(deg, s, qx, qy, 3);
      if (v < 1e8) cands.push({ v, deg, s, qx, qy });
    }
  }
  cands.sort((a, b) => a.v - b.v);
  const seeds = [];
  for (const c of cands) {
    if (seeds.every((t) => Math.abs(t.qx - c.qx) > 30 || Math.abs(t.qy - c.qy) > 30 || Math.abs(t.s - c.s) > 0.08 || Math.abs(t.deg - c.deg) > 10)) seeds.push(c);
    if (seeds.length >= 8) break;
  }
  let best = { v: 1e9 };
  const refined = [];
  for (const seed of seeds) {
    let b = { ...seed, v: evalH(seed.deg, seed.s, seed.qx, seed.qy, 1) };
    for (const [dd, ds, dq, dstep, sstep, qstep] of [[3, 0.03, 8, 1, 0.005, 2], [1, 0.006, 2, 0.25, 0.001, 0.5]]) {
      let b2 = b;
      for (let deg = b.deg - dd; deg <= b.deg + dd + 1e-9; deg += dstep) for (let s = b.s * (1 - ds); s <= b.s * (1 + ds) + 1e-9; s += b.s * sstep) for (let qx = b.qx - dq; qx <= b.qx + dq + 1e-9; qx += qstep) for (let qy = b.qy - dq; qy <= b.qy + dq + 1e-9; qy += qstep) {
        const v = evalH(deg, s, qx, qy, 1);
        if (v < b2.v) b2 = { v, deg, s, qx, qy };
      }
      b = b2;
    }
    refined.push(b);
    if (b.v < best.v) best = b;
  }
  refined.sort((a, b) => a.v - b.v);
  // overlay
  const d = Buffer.from(img.data);
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; };
  const rp = rotated(best.deg);
  for (let i = 0; i < pts.length; i++) { const px = Math.round(best.qx + rp[2 * i] / best.s), py = Math.round(best.qy + rp[2 * i + 1] / best.s); put(px, py, [0, 0, 255]); put(px + 1, py, [0, 0, 255]); }
  for (const poly of regs) for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    for (let s = 0; s <= steps; s++) put(Math.round(x1 + ((x2 - x1) * s) / steps), Math.round(y1 + ((y2 - y1) * s) / steps), [0, 200, 0]);
  }
  for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) put(Math.round(best.qx) + dx, Math.round(best.qy) + dy, [255, 0, 255]);
  fs.writeFileSync(`geo-${n}.jpg`, jpeg.encode({ data: d, width: W, height: H }, 85).data);
  const c = Math.cos(best.deg * K), s = Math.sin(best.deg * K);
  const pixToLatLng = (px, py) => { const xr = (px - best.qx) * best.s, yr = (py - best.qy) * best.s; return fromLocal(xr * c + yr * s, -xr * s + yr * c, lat0, lng0); };
  const rings = regs.map((poly) => { const ring = poly.map(([px, py]) => { const [lat, lng] = pixToLatLng(px, py); return [+lng.toFixed(7), +lat.toFixed(7)]; }); ring.push(ring[0]); return ring; });
  const geometry = rings.length === 1 ? { type: 'Polygon', coordinates: [rings[0]] } : { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
  return { best, refined, rotC, geometry, pixToLatLng, insideQR: pointInAny(regs, best.qx, best.qy) };
}
function pointInAny(regs, x, y) {
  return regs.some((poly) => { let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; });
}

module.exports = { QR, roadSegments, samplePoints, roadMask, maskOrientation, osmOrientation, rotationCandidates, solve, toLocal, fromLocal, K, Y0, Y1 };
if (require.main === module) main();
function main() {
const results = {};
const t0 = Date.now();
const prev = fs.existsSync((process.env.OUT || 'territories-geo2.json')) ? JSON.parse(fs.readFileSync((process.env.OUT || 'territories-geo2.json'), 'utf8')) : {};
for (let n = 1; n <= 20; n++) {
  if (ONLY.length && !ONLY.includes(n)) continue;
  const r = solve(n);
  results[n] = r;
  const alts = r.refined.slice(1, 3).map((a) => `${a.v.toFixed(2)}@${a.deg.toFixed(0)}°s${a.s.toFixed(3)}(${a.qx.toFixed(0)},${a.qy.toFixed(0)})`).join(' ');
  console.log(`${n}: mean=${r.best.v.toFixed(2)}px rot=${r.best.deg.toFixed(1)}° scale=${r.best.s.toFixed(4)} QR@(${r.best.qx.toFixed(1)},${r.best.qy.toFixed(1)}) inRed=${r.insideQR} rotCands=[${r.rotC.map((x) => x.toFixed(0)).join(',')}] | alts: ${alts}`);
  prev[n] = { geometry: r.geometry, scale: r.best.s, rot: r.best.deg, qx: r.best.qx, qy: r.best.qy, lat0: QR[n][0], lng0: QR[n][1], mean: r.best.v, inRed: r.insideQR };
  fs.writeFileSync((process.env.OUT || 'territories-geo2.json'), JSON.stringify(prev));
}
console.log(`time ${((Date.now() - t0) / 1000).toFixed(0)}s`);
const dist = (a, b) => Math.hypot(...toLocal(a[0], a[1], b[0], b[1]));
for (const [a, b] of [[1, 2], [4, 8], [9, 12], [17, 18]]) {
  if (!results[a] || !results[b]) continue;
  const pa = results[a].pixToLatLng(400, 300), pb = results[b].pixToLatLng(400, 300);
  console.log(`pair ${a}/${b}: rot ${results[a].best.deg.toFixed(1)} vs ${results[b].best.deg.toFixed(1)}, scale ${results[a].best.s.toFixed(4)} vs ${results[b].best.s.toFixed(4)}, pixel(400,300) differs by ${dist(pa, pb).toFixed(1)} m`);
}
}
