'use strict';
// Post-hoc quality measures for fits: mean distance (m) and coverage = share of the card's road pixels
// that lie within 6 m of a projected OSM road. Usage: node coverage.js fitfile1.json [fitfile2.json ...]
const fs = require('fs');
const G = require('./georef4.js');
const K = G.K;
const DIAGRAM = new Set((process.env.DIAGRAM || '101-144').split(',').flatMap((r) => { const [a, b] = r.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; }));

function measure(n, t) {
  const { M, D, W, H, k, Y0, Y1 } = G.roadMask(n);
  const [lat0, lng0] = G.QR[n];
  const pts = G.samplePoints(G.roadSegments(lat0, lng0, 800), 2);
  const c = Math.cos(t.rot * K), s = Math.sin(t.rot * K);
  const XMAX = DIAGRAM.has(n) ? 415 * k : W;
  // projected OSM points -> hash grid (cell = 6 m)
  const cell = 6 / t.scale;
  const grid = new Map();
  let sum = 0, cnt = 0;
  for (const [x, y] of pts) {
    const px = t.qx + (x * c - y * s) / t.scale, py = t.qy + (x * s + y * c) / t.scale;
    if (px < 0 || px >= XMAX || py < Y0 || py >= Y1) continue;
    const dm = (D[(py | 0) * W + (px | 0)] / 3) * t.scale;
    sum += Math.min(dm, 12); cnt++;
    const key = `${Math.floor(px / cell)},${Math.floor(py / cell)}`;
    let arr = grid.get(key); if (!arr) { arr = []; grid.set(key, arr); } arr.push(px, py);
  }
  // sample mask pixels
  let covered = 0, total = 0;
  const stride = Math.max(2, Math.round(3 * k));
  const r2 = cell * cell;
  for (let y = Y0; y < Y1; y += stride) for (let x = 0; x < XMAX; x += stride) {
    if (!M[y * W + x]) continue;
    total++;
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    let hit = false;
    for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) {
      const arr = grid.get(`${gx + dx},${gy + dy}`); if (!arr) continue;
      for (let i = 0; i < arr.length; i += 2) { const ddx = arr[i] - x, ddy = arr[i + 1] - y; if (ddx * ddx + ddy * ddy <= r2) { hit = true; break; } }
    }
    if (hit) covered++;
  }
  return { mean: cnt ? sum / cnt : 99, inside: cnt, coverage: total ? covered / total : 0, maskSamples: total };
}

if (require.main === module) {
  let fits = {};
  for (const f of process.argv.slice(2)) if (fs.existsSync(f)) fits = { ...fits, ...JSON.parse(fs.readFileSync(f, 'utf8')) };
  const out = {};
  const rows = [];
  for (const n of Object.keys(fits).map(Number).sort((a, b) => a - b)) {
    const m = measure(n, fits[n]);
    out[n] = { ...fits[n], ...m };
    const cls = m.coverage >= 0.5 && m.mean <= 4.5 ? 'GOOD' : m.coverage >= 0.35 && m.mean <= 5.5 ? 'OK' : 'WEAK';
    rows.push(`${n}: mean=${m.mean.toFixed(2)}m coverage=${(m.coverage * 100).toFixed(0)}% inside=${m.inside} inRed=${fits[n].inRed} -> ${cls}`);
  }
  fs.writeFileSync(process.env.OUT || 'fits-measured.json', JSON.stringify(out));
  console.log(rows.join('\n'));
}
module.exports = { measure };
