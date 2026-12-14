'use strict';
// Road-network alignment of a territory card screenshot to OSM (scale, rotation, offset), resolution aware.
const fs = require('fs');
const jpeg = require('jpeg-js');
const polys = require(process.env.POLYS || './red-polys-full.json');
const osm = require(process.env.OSM || './osm-all2.json');
const QR = require(process.env.QRFILE || './qr.json');

const DIR = process.env.CARDS || 'cards';
const GEODIR = process.env.GEODIR || 'geosF';
fs.mkdirSync(GEODIR, { recursive: true });
const R = 6371008.8, K = Math.PI / 180;
const toLocal = (lat, lng, lat0, lng0) => [(lng - lng0) * K * R * Math.cos(lat0 * K), -(lat - lat0) * K * R];
const fromLocal = (x, y, lat0, lng0) => [lat0 - y / (K * R), lng0 + x / (K * R * Math.cos(lat0 * K))];
const KEEP = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'trunk', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', ...(process.env.EXTRA_TYPES || '').split(',').filter(Boolean)]);
const ONLY = process.argv.slice(2).map(Number).filter(Boolean);
const DOTS = new Set((process.env.DOTS || '').split(',').filter(Boolean).flatMap((r) => { const [a, b] = r.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; }));
const DIAGRAM = new Set((process.env.DIAGRAM || '').split(',').filter(Boolean).flatMap((r) => { const [a, b] = r.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; }));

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
  const img = jpeg.decode(fs.readFileSync(`${DIR}/${n}.jpg`), { useTArray: true, maxMemoryUsageInMB: 512 });
  const { width: W, height: H, data } = img;
  const k = W / 822;
  const Y0 = Math.round(50 * k), Y1 = Math.round(470 * k);
  const M = new Uint8Array(W * H);
  const MB = new Uint8Array(W * H);
  const MG = new Uint8Array(W * H);
  for (let y = Y0; y < Y1; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    const white = r >= 254 && g >= 254 && b >= 248;
    const yellow = r >= 235 && g >= 200 && b <= 205 && r - b >= 40;
    if (white || yellow) M[y * W + x] = 1;
    if (r >= 150 && b <= 235 && b - r >= 8 && Math.abs(g - (r + b) / 2) <= 12) MB[y * W + x] = 1; // bluish-grey road lines (outskirts card style)
    if (r >= 236 && r <= 247 && Math.max(r, g, b) - Math.min(r, g, b) <= 4) MG[y * W + x] = 1; // neutral light-grey road fill (silver card style)
  }
  // style detection: if white road pixels are rare, this card draws roads as bluish-grey lines
  let nw = 0, nb = 0, ng = 0; for (let i = 0; i < W * H; i++) { nw += M[i]; nb += MB[i]; ng += MG[i]; }
  const area = W * (Y1 - Y0);
  if (nw < 0.03 * area && nb + ng > nw) { for (let i = 0; i < W * H; i++) M[i] = MB[i] || MG[i]; } // grey-road card styles
  filterSmall(M, W, H, Math.round(250 * k * k));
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
  return { M, D, W, H, img, k, Y0, Y1 };
}

const BINS = 90;
function maskOrientation(M, W, H, k, Y0, Y1) {
  const h = new Float64Array(BINS);
  const RMIN = 7 * k, RMAX = 11 * k, STEP = Math.max(2, Math.round(2 * k));
  const R2MIN = RMIN * RMIN, R2MAX = RMAX * RMAX, RI = Math.ceil(RMAX);
  for (let y = Y0; y < Y1; y += STEP) for (let x = 0; x < W; x += STEP) {
    if (!M[y * W + x]) continue;
    for (let dy = -RI; dy <= RI; dy++) for (let dx = -RI; dx <= RI; dx++) {
      const r2 = dx * dx + dy * dy;
      if (r2 < R2MIN || r2 > R2MAX) continue;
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
  for (let kk = 0; kk < BINS; kk++) { let s = 0; for (let i = 0; i < BINS; i++) s += b[i] * a[(i + kk) % BINS]; corr[kk] = s; }
  const peaks = [];
  for (let kk = 0; kk < BINS; kk++) if (corr[kk] >= corr[(kk + BINS - 1) % BINS] && corr[kk] >= corr[(kk + 1) % BINS]) peaks.push({ k: kk, v: corr[kk] });
  peaks.sort((p, q) => q.v - p.v);
  const out = [];
  for (const p of peaks) { const deg = p.k * (180 / BINS); if (out.every((d) => Math.min(Math.abs(d - deg), 180 - Math.abs(d - deg)) > 8)) out.push(deg); if (out.length >= top) break; }
  return out;
}

function solve(n) {
  const [lat0, lng0] = QR[n];
  const segs = process.env.YXFILE ? [] : roadSegments(lat0, lng0, 800);
  const pts = process.env.YXFILE ? JSON.parse(fs.readFileSync(process.env.YXFILE, 'utf8')).pts : samplePoints(segs, 2);
  const { M, D, W, H, img, k, Y0, Y1 } = roadMask(n);
  const rotC = process.env.ROTS ? process.env.ROTS.split(',').map(Number) : null;
  const regs = polys[n];
  let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
  for (const p of regs) for (const [x, y] of p) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y); }
  const EXP = 25 * k;
  const qx0 = Math.max(0, bx0 - EXP), qx1 = Math.min(W - 1, bx1 + EXP), qy0 = Math.max(Y0, by0 - EXP), qy1 = Math.min(Y1 - 1, by1 + EXP);
  const CAPM = 12; // metres
  const XMAX = DIAGRAM.has(n) ? 415 * k : W; // building-diagram cards: right part is not map
  const RPX = 5 * k; // match radius in pixels (5 px at 822-px scale)
  const SPACING = process.env.YXFILE ? JSON.parse(fs.readFileSync(process.env.YXFILE, 'utf8')).spacing : 2;
  let maskPixels = 0; for (let y = Y0; y < Y1; y++) for (let x = 0; x < XMAX; x++) if (M[y * W + x]) maskPixels++;
  const maskLen = maskPixels / (5 * k); // rough total road length in the card, in pixels
  // pixels whose road content is unknown: interior of red areas (tinted roads fail the white test) and the diagram part
  const unknown = new Uint8Array(W * H);
  for (const poly of DOTS.has(n) ? [] : regs) {
    let py0 = 1e9, py1 = -1e9; for (const [, y] of poly) { py0 = Math.min(py0, y); py1 = Math.max(py1, y); }
    for (let y = Math.max(Y0, Math.floor(py0)); y <= Math.min(Y1 - 1, Math.ceil(py1)); y++) {
      const xs = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi); }
      xs.sort((a, b) => a - b);
      for (let m = 0; m + 1 < xs.length; m += 2) for (let x = Math.max(0, Math.floor(xs[m] - 2 * k)); x <= Math.min(W - 1, Math.ceil(xs[m + 1] + 2 * k)); x++) unknown[y * W + x] = 1;
    }
  }
  // local OSM road density around the QR point -> expected number of sample points inside the window at scale s
  let n300 = 0; for (const [x, y] of pts) if (x * x + y * y < 300 * 300) n300++;
  const density = n300 / (Math.PI * 300 * 300); // points per m^2
  const windowArea = XMAX * (Y1 - Y0); // px^2
  const qrPrior = (qx, qy) => (pointInAny(regs, qx, qy) ? 0 : 7.5); // strong prior: the QR point was clicked inside the territory
  const rotCache = new Map();
  const rotated = (deg) => {
    const key = Math.round(deg * 100);
    if (rotCache.has(key)) return rotCache.get(key);
    const c = Math.cos(deg * K), s = Math.sin(deg * K);
    const out = new Float64Array(pts.length * 2);
    for (let i = 0; i < pts.length; i++) { const [x, y] = pts[i]; out[2 * i] = x * c - y * s; out[2 * i + 1] = x * s + y * c; }
    if (rotCache.size > 400) rotCache.clear();
    rotCache.set(key, out);
    return out;
  };
  const evalRaw = (deg, s, qx, qy, step) => {
    const rp = rotated(deg);
    let sum = 0, cnt = 0, matched = 0; const inv = 1 / s;
    for (let i = 0; i < pts.length; i += step) {
      const px = qx + rp[2 * i] * inv, py = qy + rp[2 * i + 1] * inv;
      if (px < 0 || px >= XMAX || py < Y0 || py >= Y1) continue;
      const idx = (py | 0) * W + (px | 0);
      if (unknown[idx]) continue;
      const dpx = D[idx] / 3;
      const d = dpx * s;
      sum += d < CAPM ? d : CAPM; cnt++;
      if (dpx <= RPX) matched++;
    }
    return [cnt ? sum / cnt : 99, cnt * step, matched * step];
  };
  const SMIN = (Number(process.env.SMIN) || 0.35) / k, SMAX = (Number(process.env.SMAX) || 1.0001) / k;
  const S1 = []; for (let s = SMIN; s <= SMAX * 1.001; s *= 1.15) S1.push(s);
  const G1 = 16 * k;
  const rots1 = rotC ? rotC.flatMap((d) => [d, d + 180]) : Array.from({ length: 120 }, (_, i) => i * 3);
  // reference point count per scale: 75th percentile over all coarse hypotheses (data-driven density prior)
  const refTable = S1.map(() => 1);
  for (let si = 0; si < S1.length; si++) {
    const cs = [];
    for (const deg of rots1) for (let qx = qx0; qx <= qx1; qx += G1) for (let qy = qy0; qy <= qy1; qy += G1) { const c = evalRaw(deg, S1[si], qx, qy, 6)[1]; if (c >= 200) cs.push(c); }
    cs.sort((x, y) => x - y);
    refTable[si] = cs.length ? cs[Math.floor(cs.length * 0.75)] : 1;
  }
  const refCount = (s) => { let bi = 0, bd = 1e9; for (let i = 0; i < S1.length; i++) { const d = Math.abs(Math.log(s / S1[i])); if (d < bd) { bd = d; bi = i; } } return refTable[bi] * (s / S1[bi]) ** 2; };
  const COMPASS = process.env.COMPASS ? process.env.COMPASS.split(',').map(Number) : null;
  const compassPen = (deg) => { if (!COMPASS) return 0; const d = Math.min(...COMPASS.map((a) => Math.abs(((deg - a + 540) % 360) - 180))); return d <= 35 ? 0 : Math.min(3, (d - 35) / 30); };
  const evalH = (deg, s, qx, qy, step) => {
    const [m, c, mt] = evalRaw(deg, s, qx, qy, step);
    if (c < 200) return 1e9;
    const P = mt / c, Rr = Math.min(1, (mt * SPACING) / s / maskLen);
    const F = (2 * P * Rr) / (P + Rr + 1e-9);
    return (1 - F) * 10 + 0.2 * qrPrior(qx, qy) + compassPen(deg);
  };
  const meanOf = (h) => { const [m, c, mt] = evalRaw(h.deg, h.s, h.qx, h.qy, 1); return { mean: m, inside: c, matched: mt }; };
  const st1 = [];
  for (const deg of rots1) for (const s of S1) for (let qx = qx0; qx <= qx1; qx += G1) for (let qy = qy0; qy <= qy1; qy += G1) {
    const v = evalH(deg, s, qx, qy, 6);
    if (v < 1e8) st1.push({ v, deg, s, qx, qy });
  }
  st1.sort((a, b) => a.v - b.v);
  const seeds1 = [];
  for (const c of st1) {
    if (seeds1.every((t) => Math.abs(((t.deg - c.deg + 540) % 360) - 180) > 8 || Math.abs(t.qx - c.qx) > 40 * k || Math.abs(t.qy - c.qy) > 40 * k || Math.abs(Math.log(t.s / c.s)) > 0.2)) seeds1.push(c);
    if (seeds1.length >= 24) break;
  }
  // stage 2: around each seed: rotation +-4, scale x0.82..1.22, grid 4 px
  // exact coverage (hash grid) for re-ranking
  const stride = Math.max(2, Math.round(3 * k));
  const maskSamples = [];
  for (let y = Y0; y < Y1; y += stride) for (let x = 0; x < XMAX; x += stride) if (M[y * W + x]) maskSamples.push(x, y);
  const coverageOf = (h) => {
    const c2 = Math.cos(h.deg * K), s2 = Math.sin(h.deg * K), cell = RPX, r2 = cell * cell, grid = new Map();
    for (const [x, y] of pts) { const px = h.qx + (x * c2 - y * s2) / h.s, py = h.qy + (x * s2 + y * c2) / h.s; if (px < 0 || px >= XMAX || py < Y0 || py >= Y1) continue; const key = Math.floor(px / cell) * 100000 + Math.floor(py / cell); let arr = grid.get(key); if (!arr) { arr = []; grid.set(key, arr); } arr.push(px, py); }
    let hit = 0;
    for (let i = 0; i < maskSamples.length; i += 2) { const x = maskSamples[i], y = maskSamples[i + 1]; const gx = Math.floor(x / cell), gy = Math.floor(y / cell); let ok = false;
      for (let dy = -1; dy <= 1 && !ok; dy++) for (let dx = -1; dx <= 1 && !ok; dx++) { const arr = grid.get((gx + dx) * 100000 + gy + dy); if (!arr) continue; for (let j = 0; j < arr.length; j += 2) { const ddx = arr[j] - x, ddy = arr[j + 1] - y; if (ddx * ddx + ddy * ddy <= r2) { ok = true; break; } } }
      if (ok) hit++; }
    return maskSamples.length ? hit / (maskSamples.length / 2) : 0;
  };
  const exactScore = (h) => { const m = meanOf(h); const P = m.inside ? m.matched / m.inside : 0; const cov = coverageOf(h); const F = (2 * P * cov) / (P + cov + 1e-9); return { F, P, cov, mean: m.mean, inside: m.inside, score: -F + compassPen(h.deg) / 10 + (pointInAny(regs, h.qx, h.qy) ? 0 : 0.15) }; };
  const st2 = [];
  for (const sd of seeds1) {
    const cands = [];
    for (let deg = sd.deg - 4; deg <= sd.deg + 4; deg += 1) for (let s = sd.s * 0.82; s <= sd.s * 1.22; s *= 1.02) for (let qx = sd.qx - 16 * k; qx <= sd.qx + 16 * k; qx += 4 * k) for (let qy = sd.qy - 16 * k; qy <= sd.qy + 16 * k; qy += 4 * k) {
      const v = evalH(deg, s, qx, qy, 2); if (v < 1e8) cands.push({ v, deg, s, qx, qy });
    }
    cands.sort((a, b) => a.v - b.v);
    let bestSeed = null;
    for (const c of cands.slice(0, 12)) { const e = exactScore(c); const h = { ...c, ...e }; if (!bestSeed || h.score < bestSeed.score) bestSeed = h; }
    if (bestSeed) st2.push(bestSeed);
  }
  st2.sort((a, b) => a.score - b.score);
  const seeds = st2.slice(0, 8);
  let best = { v: 1e9 };
  const refined = [];
  for (const seed of seeds) {
    let b = { ...seed, v: evalH(seed.deg, seed.s, seed.qx, seed.qy, 1) };
    for (const [dd, ds, dq, dstep, sstep, qstep] of [[2, 0.03, 6 * k, 0.5, 0.005, 2 * k], [0.75, 0.006, 2 * k, 0.25, 0.001, 0.5 * k]]) {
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
  for (const h of refined) { const e = exactScore(h); Object.assign(h, e); }
  refined.sort((a, b) => a.score - b.score);
  best = refined[0];
  // overlay (half size)
  const w = Math.floor(W / 2), h = Math.floor(H / 2);
  const d = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const si = (y * 2 * W + x * 2) * 4, di = (y * w + x) * 4; d[di] = img.data[si]; d[di + 1] = img.data[si + 1]; d[di + 2] = img.data[si + 2]; d[di + 3] = 255; }
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; };
  const rp = rotated(best.deg);
  for (let i = 0; i < pts.length; i++) { const px = Math.round((best.qx + rp[2 * i] / best.s) / 2), py = Math.round((best.qy + rp[2 * i + 1] / best.s) / 2); put(px, py, [0, 0, 255]); put(px + 1, py, [0, 0, 255]); }
  for (const poly of regs) for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i].map((v) => v / 2), [x2, y2] = poly[(i + 1) % poly.length].map((v) => v / 2);
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    for (let s = 0; s <= steps; s++) put(Math.round(x1 + ((x2 - x1) * s) / steps), Math.round(y1 + ((y2 - y1) * s) / steps), [0, 200, 0]);
  }
  for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) put(Math.round(best.qx / 2) + dx, Math.round(best.qy / 2) + dy, [255, 0, 255]);
  fs.writeFileSync(`${GEODIR}/geo-${n}.jpg`, jpeg.encode({ data: d, width: w, height: h }, 82).data);
  const c = Math.cos(best.deg * K), s = Math.sin(best.deg * K);
  const pixToLatLng = (px, py) => { const xr = (px - best.qx) * best.s, yr = (py - best.qy) * best.s; return fromLocal(xr * c + yr * s, -xr * s + yr * c, lat0, lng0); };
  return { best, refined, rotC: [], k, pixToLatLng, insideQR: pointInAny(regs, best.qx, best.qy) };
}
function pointInAny(regs, x, y) {
  return regs.some((poly) => { let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; });
}

module.exports = { QR, roadSegments, samplePoints, roadMask, rotationCandidates, solve, toLocal, fromLocal, K };
if (require.main === module) main();
function main() {
  const OUT = process.env.OUT || 'geoF.json';
  const t0 = Date.now();
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  for (const n of Object.keys(QR).map(Number).sort((a, b) => a - b)) {
    if (ONLY.length && !ONLY.includes(n)) continue;
    if (!polys[n] || !polys[n].length) { console.log(`${n}: no red area, skipped`); continue; }
    const r = solve(n);
    const alts = r.refined.slice(1, 3).map((a) => `F${a.F.toFixed(2)}/${a.mean.toFixed(1)}m@${a.deg.toFixed(0)}°s${(a.s * r.k).toFixed(3)}(${(a.qx / r.k).toFixed(0)},${(a.qy / r.k).toFixed(0)})`).join(' ');
    console.log(`${n}: mean=${r.best.mean.toFixed(2)}m F=${r.best.F.toFixed(2)} P=${(r.best.P * 100).toFixed(0)}% in=${r.best.inside} cov=${((r.best.cov || 0) * 100).toFixed(0)}% rot=${r.best.deg.toFixed(1)}° scale=${(r.best.s * r.k).toFixed(4)} QR@(${(r.best.qx / r.k).toFixed(1)},${(r.best.qy / r.k).toFixed(1)}) inRed=${r.insideQR} rotCands=[${r.rotC.map((x) => x.toFixed(0)).join(',')}] | alts: ${alts}`);
    prev[n] = { scale: r.best.s, rot: r.best.deg, qx: r.best.qx, qy: r.best.qy, lat0: QR[n][0], lng0: QR[n][1], mean: r.best.mean, F: r.best.F, P: r.best.P, inside: r.best.inside, cov: r.best.cov, inRed: r.insideQR, k: r.k };
    fs.writeFileSync(OUT, JSON.stringify(prev));
  }
  console.log(`time ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
