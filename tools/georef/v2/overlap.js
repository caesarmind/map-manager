// Flag territory pairs whose polygons overlap substantially (raster test, 1 m cells).
const fs = require('fs');
const geoms = JSON.parse(fs.readFileSync(process.argv[2] || 'geoms-out.json', 'utf8'));
const R = 6371008.8, K = Math.PI / 180;
const lat0 = 42.495, lng0 = 41.87;
const toXY = ([lng, lat]) => [(lng - lng0) * K * R * Math.cos(lat0 * K), -(lat - lat0) * K * R];
const rings = (g) => (g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]));
const cells = {};
const areas = {};
for (const [n, e] of Object.entries(geoms)) {
  const set = new Set();
  for (const ring of rings(e.geometry)) {
    const pts = ring.map(toXY);
    let y0 = 1e9, y1 = -1e9; for (const [, y] of pts) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y += 2) {
      const xs = [];
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi); }
      xs.sort((a, b) => a - b);
      for (let m = 0; m + 1 < xs.length; m += 2) for (let x = Math.floor(xs[m]); x <= Math.ceil(xs[m + 1]); x += 2) set.add(`${x},${y}`);
    }
  }
  cells[n] = set; areas[n] = set.size * 4;
}
const nums = Object.keys(geoms).map(Number).sort((a, b) => a - b);
const flagged = [];
for (let i = 0; i < nums.length; i++) for (let j = i + 1; j < nums.length; j++) {
  const a = cells[nums[i]], b = cells[nums[j]];
  if (!a.size || !b.size) continue;
  let inter = 0; const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const c of small) if (big.has(c)) inter++;
  const frac = inter / small.size;
  if (frac > 0.25) flagged.push(`${nums[i]}~${nums[j]}: ${(frac * 100).toFixed(0)}% of the smaller one (${Math.min(areas[nums[i]], areas[nums[j]])} m²)`);
}
console.log(`territories: ${nums.length}; areas m² min/median/max: ${Math.min(...Object.values(areas))}/${Object.values(areas).sort((a, b) => a - b)[Math.floor(nums.length / 2)]}/${Math.max(...Object.values(areas))}`);
console.log(flagged.length ? 'heavy overlaps:\n' + flagged.join('\n') : 'no heavy overlaps');
