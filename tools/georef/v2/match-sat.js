// Register a village card's house dots to building centroids (similarity transform search). Usage: node match.js 145 146 ...
const fs = require('fs');
const dotsAll = JSON.parse(fs.readFileSync('dots.json', 'utf8'));
const QR = { ...JSON.parse(fs.readFileSync('qr.json', 'utf8')), ...JSON.parse(fs.readFileSync('qrN.json', 'utf8')) };
const bld = null;
const polysN = JSON.parse(fs.readFileSync('red-polys-N.json', 'utf8'));
const R = 6371008.8, K = Math.PI / 180;
const OUT = process.env.OUT || 'match-out.json';
const results = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
for (const n of process.argv.slice(2).map(Number)) {
  const { k, dots } = dotsAll[n]; const [lat0, lng0] = QR[n];
  const toLocal = (lat, lng) => [(lng - lng0) * K * R * Math.cos(lat0 * K), -(lat - lat0) * K * R];
  const fromLocal = (x, y) => [lat0 - y / (K * R), lng0 + x / (K * R * Math.cos(lat0 * K))];
  // building centroids within 1.2 km, in local metres; hash grid with 10 m cells
  const CELL = 10; const grid = new Map(); let nb = 0;
  const sat = JSON.parse(fs.readFileSync(`sat-blobs-${n}.json`, 'utf8')); for (const [x, y] of sat.pts) { nb++; const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`; (grid.get(key) || grid.set(key, []).get(key)).push([x, y]); }
  const nearBuilding = (x, y, r) => { const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL); const rr = r * r; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const arr = grid.get(`${gx + dx},${gy + dy}`); if (!arr) continue; for (const [bx, by] of arr) { const ddx = bx - x, ddy = by - y; if (ddx * ddx + ddy * ddy <= rr) return true; } } return false; };
  // hypothesis: dot pixel p -> world local = rot(s * (p - q)) where q = pixel of the QR point; search q inside the hull bbox
  const hull = polysN[n] ? polysN[n][polysN[n].length - 1] : null;
  let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9; for (const [x, y] of hull || dots) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y); }
  const cxs = [], cys = []; // dot coords relative
  const score = (deg, s, qx, qy, r) => { const c = Math.cos(deg * K), si = Math.sin(deg * K); let m = 0; for (const [px, py] of dots) { const dx = (px - qx) * s, dy = (py - qy) * s; const x = dx * c + dy * si, y = -dx * si + dy * c; if (nearBuilding(x, y, r)) m++; } return m; };
  let best = { m: -1 };
  const G = 8 * k;
  const ROTS = process.env.ROTS ? process.env.ROTS.split(",").map(Number) : Array.from({ length: 120 }, (_, i) => i * 3);
  for (const deg of ROTS) for (let s = 0.25 / k; s <= 1.3 / k; s *= 1.06) for (let qx = bx0; qx <= bx1; qx += G) for (let qy = by0; qy <= by1; qy += G) { const m = score(deg, s, qx, qy, 12); if (m > best.m) best = { m, deg, s, qx, qy }; }
  // refine
  for (const [dd, ds, dq, dstep, sstep, qstep] of [[process.env.ROTS ? 1.5 : 3, 0.06, G, 0.5, 0.01, 2 * k], [0.75, 0.012, 2 * k, 0.25, 0.003, 0.5 * k]]) {
    let b2 = best;
    for (let deg = best.deg - dd; deg <= best.deg + dd + 1e-9; deg += dstep) for (let s = best.s * (1 - ds); s <= best.s * (1 + ds) + 1e-9; s += best.s * sstep) for (let qx = best.qx - dq; qx <= best.qx + dq + 1e-9; qx += qstep) for (let qy = best.qy - dq; qy <= best.qy + dq + 1e-9; qy += qstep) { const m = score(deg, s, qx, qy, 8); if (m > b2.m) b2 = { m, deg, s, qx, qy }; }
    best = b2;
  }
  const frac = best.m / dots.length;
  const c = Math.cos(best.deg * K), si = Math.sin(best.deg * K);
  const pixToLL = (px, py) => { const dx = (px - best.qx) * best.s, dy = (py - best.qy) * best.s; return fromLocal(dx * c + dy * si, -dx * si + dy * c); };
  // geometry: transformed hull (+ any filled regions)
  const rings = (polysN[n] || [hull]).map((poly) => { const ring = poly.map(([px, py]) => { const [lat, lng] = pixToLL(px, py); return [+lng.toFixed(7), +lat.toFixed(7)]; }); ring.push(ring[0]); return ring; });
  const geometry = rings.length === 1 ? { type: 'Polygon', coordinates: [rings[0]] } : { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
  const houses = dots.map(([px, py]) => pixToLL(px, py));
  results[n] = { matched: best.m, dots: dots.length, frac, deg: best.deg, scale822: best.s * k, qx: best.qx / k, qy: best.qy / k, buildingsNearby: nb, geometry, houses };
  console.log(`${n}: matched ${best.m}/${dots.length} dots (${(frac * 100).toFixed(0)}%) rot=${best.deg.toFixed(1)} scale=${(best.s * k).toFixed(3)} QR@(${(best.qx / k).toFixed(0)},${(best.qy / k).toFixed(0)}) buildings nearby=${nb}`);
}
fs.writeFileSync(OUT, JSON.stringify(results));
