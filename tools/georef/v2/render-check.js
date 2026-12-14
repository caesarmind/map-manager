// Render uploaded territory polygons over OSM tiles (fallback verification when the browser pane can't screenshot)
const fs = require('fs');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');
const BASE = 'http://localhost:3001';
const Z = Number(process.argv[2] || 17);
const ONLY = process.argv.slice(3);
const COLORS = { available: [22, 163, 74], assigned: [37, 99, 235], dueSoon: [217, 119, 6], overdue: [220, 38, 38] };
const lng2x = (lng, z) => ((lng + 180) / 360) * 256 * 2 ** z;
const lat2y = (lat, z) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 256 * 2 ** z;
(async () => {
  const data = await (await fetch(`${BASE}/api/data`)).json();
  let terrs = data.territories.filter((t) => t.geometry);
  if (ONLY.length) terrs = terrs.filter((t) => ONLY.includes(String(t.number)));
  const rings = (g) => (g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]));
  let minx = 1e12, miny = 1e12, maxx = -1e12, maxy = -1e12;
  for (const t of terrs) for (const r of rings(t.geometry)) for (const [lng, lat] of r) { const x = lng2x(lng, Z), y = lat2y(lat, Z); minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
  const tx0 = Math.floor((minx - 40) / 256), tx1 = Math.floor((maxx + 40) / 256), ty0 = Math.floor((miny - 40) / 256), ty1 = Math.floor((maxy + 40) / 256);
  const W = (tx1 - tx0 + 1) * 256, H = (ty1 - ty0 + 1) * 256;
  const out = Buffer.alloc(W * H * 4, 255);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const r = await fetch(`https://tile.openstreetmap.org/${Z}/${tx}/${ty}.png`, { headers: { 'User-Agent': 'ubnebi-territory-check/1.0 (local verification)' } });
    if (!r.ok) { console.log('tile failed', tx, ty, r.status); continue; }
    const png = PNG.sync.read(Buffer.from(await r.arrayBuffer()));
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const si = (y * 256 + x) * 4, di = (((ty - ty0) * 256 + y) * W + (tx - tx0) * 256 + x) * 4; out[di] = png.data[si]; out[di + 1] = png.data[si + 1]; out[di + 2] = png.data[si + 2]; out[di + 3] = 255; }
  }
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; };
  const line = (x1, y1, x2, y2, c) => { const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1); for (let s = 0; s <= n; s++) { const x = Math.round(x1 + ((x2 - x1) * s) / n), y = Math.round(y1 + ((y2 - y1) * s) / n); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) put(x + dx, y + dy, c); } };
  for (const t of terrs) {
    const c = COLORS[t.status] || [0, 0, 0];
    for (const r of rings(t.geometry)) {
      const pts = r.map(([lng, lat]) => [lng2x(lng, Z) - tx0 * 256, lat2y(lat, Z) - ty0 * 256]);
      for (let i = 0; i < pts.length - 1; i++) line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], c);
      // light fill via hatch: mark the centroid with a small square
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) put(Math.round(cx) + dx, Math.round(cy) + dy, c);
    }
  }
  const crop = { x0: Math.max(0, Math.floor(minx - tx0 * 256 - 40)), y0: Math.max(0, Math.floor(miny - ty0 * 256 - 40)), x1: Math.min(W, Math.ceil(maxx - tx0 * 256 + 40)), y1: Math.min(H, Math.ceil(maxy - ty0 * 256 + 40)) };
  const cw = crop.x1 - crop.x0, ch = crop.y1 - crop.y0;
  const cropped = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) out.copy(cropped, y * cw * 4, ((crop.y0 + y) * W + crop.x0) * 4, ((crop.y0 + y) * W + crop.x1) * 4);
  const name = `check-z${Z}${ONLY.length ? '-' + ONLY.join('_') : ''}.jpg`;
  fs.writeFileSync(name, jpeg.encode({ data: cropped, width: cw, height: ch }, 88).data);
  console.log(`wrote ${name} ${cw}x${ch}, territories drawn: ${terrs.map((t) => t.number).join(',')}`);
})().catch((e) => { console.error(e); process.exit(1); });
