// Replace the outlines of the apartment-building territories (101-144) with OSM building footprints split into 4 parts.
const fs = require('fs');
const QR = JSON.parse(fs.readFileSync('qr.json', 'utf8'));
const parse = JSON.parse(fs.readFileSync('bldg-parse.json', 'utf8'));
const BASE = 'http://localhost:3001';
const R = 6371008.8, K = Math.PI / 180;
const lat0 = 42.4855, lng0 = 41.862;
const toXY = (lat, lng) => [(lng - lng0) * K * R * Math.cos(lat0 * K), (lat - lat0) * K * R]; // x east, y north (metres)
const toLL = ([x, y]) => [lng0 + x / (K * R * Math.cos(lat0 * K)), lat0 + y / (K * R)]; // [lng, lat]
const inside = (poly, [x, y]) => { let ins = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins; } return ins; };
const centroid = (poly) => { let a = 0, cx = 0, cy = 0; for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length]; const f = x1 * y2 - x2 * y1; a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f; } a /= 2; return a ? [cx / (6 * a), cy / (6 * a)] : [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length]; };
const area = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
function clipHalf(poly, a, b, c) { // keep a*x + b*y + c >= 0
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const fp = a * P[0] + b * P[1] + c, fq = a * Q[0] + b * Q[1] + c;
    if (fp >= 0) out.push(P);
    if (fp >= 0 !== fq >= 0) { const t = fp / (fp - fq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
  }
  return out;
}
(async () => {
  const q = `[out:json][timeout:60];way["building"](42.4825,41.8570,42.4890,41.8670);out geom;`;
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'ubnebi-territory-check/1.0' } });
  const j = JSON.parse(await r.text());
  const bldgs = j.elements.filter((w) => w.geometry && w.geometry.length > 3).map((w) => ({ id: w.id, tags: w.tags, poly: w.geometry.slice(0, -1).map((p) => toXY(p.lat, p.lon)) }));
  console.log('OSM buildings in area:', bldgs.length);
  const data = await (await fetch(`${BASE}/api/data`)).json();
  const byNumber = new Map(data.territories.map((t) => [String(t.number), t]));
  const log = [];
  for (let b = 0; b < 11; b++) {
    const nums = [101 + b * 4, 102 + b * 4, 103 + b * 4, 104 + b * 4];
    const pts = nums.map((n) => toXY(QR[n][0], QR[n][1]));
    // building containing most of the 4 QR points; else nearest centroid within 30 m
    let best = null, bestHits = 0;
    for (const bl of bldgs) { const hits = pts.filter((p) => inside(bl.poly, p)).length; if (hits > bestHits) { bestHits = hits; best = bl; } }
    if (!best) { let bd = 1e9; for (const bl of bldgs) { const c = centroid(bl.poly); const d = Math.min(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))); if (d < bd) { bd = d; best = bl; } } if (bd > 30) best = null; }
    if (!best) { log.push(`building ${b + 1} (${nums.join(',')}): no OSM footprint found -> kept as is`); continue; }
    const poly = best.poly;
    // principal axis via covariance of the vertices
    const c = centroid(poly);
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of poly) { sxx += (x - c[0]) ** 2; syy += (y - c[1]) ** 2; sxy += (x - c[0]) * (y - c[1]); }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    let u = [Math.cos(ang), Math.sin(ang)]; if (u[0] < 0) u = [-u[0], -u[1]]; // long axis, pointing east-ish
    let v = [-u[1], u[0]]; if (v[1] < 0) v = [-v[0], -v[1]]; // across axis, pointing north-ish
    const parts = {};
    for (const n of nums) {
      const p = parse[n]; if (!p || !p.entrance || !p.floors.length) continue;
      const sideU = p.entrance === 1 ? -1 : 1; // entrance 1 = west-ish half, entrance 2 = east-ish half
      const sideV = p.floors[0] <= 6 ? -1 : 1; // floors 1-6 = south-ish half, 7-12 = north-ish half
      let part = clipHalf(poly, sideU * u[0], sideU * u[1], -sideU * (u[0] * c[0] + u[1] * c[1]));
      part = clipHalf(part, sideV * v[0], sideV * v[1], -sideV * (v[0] * c[0] + v[1] * c[1]));
      if (part.length < 3 || area(part) < 5) { log.push(`${n}: empty part -> skipped`); continue; }
      const ring = part.map(toLL).map(([lng, lat]) => [+lng.toFixed(7), +lat.toFixed(7)]); ring.push(ring[0]);
      const t = byNumber.get(String(n));
      const res = await fetch(`${BASE}/api/territories/${t.id}/geometry`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ geometry: { type: 'Polygon', coordinates: [ring] } }) });
      parts[n] = res.ok ? Math.round(area(part)) : 'ERROR';
    }
    log.push(`building ${b + 1} (${nums.join(',')}): OSM way ${best.id} "${best.tags['addr:housenumber'] || best.tags.name || ''}" ${bestHits}/4 QR inside, area ${Math.round(area(poly))} m² -> parts ${JSON.stringify(parts)}`);
  }
  console.log(log.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
