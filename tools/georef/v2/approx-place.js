// Approximate placement: card shape centred on the QR point, rotated by the compass reading, heuristic scale.
const fs = require('fs');
const BASE = 'http://localhost:3001';
const R = 6371008.8, K = Math.PI / 180;
const QR = { ...JSON.parse(fs.readFileSync('qr.json', 'utf8')), ...JSON.parse(fs.readFileSync('qrN.json', 'utf8')) };
const polysA = JSON.parse(fs.readFileSync('red-polys-full.json', 'utf8')), polysB = JSON.parse(fs.readFileSync('red-polys-N.json', 'utf8'));
const compass = JSON.parse(fs.readFileSync('compass-targets.json', 'utf8'));
const dots = fs.existsSync('dots.json') ? JSON.parse(fs.readFileSync('dots.json', 'utf8')) : {};
const k = 1748 / 822;
const CITY = [29, 30, 31, 42, 91, 95, 98, 156, 157], DOTCARDS = [96, 145, 146, 147, 148, 149, 150, 151, 152, 153];
const fromLocal = (x, y, lat0, lng0) => [lat0 - y / (K * R), lng0 + x / (K * R * Math.cos(lat0 * K))];
(async () => {
  const data = await (await fetch(`${BASE}/api/data`)).json();
  const rows = [];
  for (const n of (process.env.ONLY ? process.env.ONLY.split(",").map(Number) : [...CITY, ...DOTCARDS])) {
    const polys = (polysA[n] && n < 96 ? polysA : polysB)[n]; if (!polys || !polys.length) { rows.push(`${n}: no shape`); continue; }
    const shapes = DOTCARDS.includes(n) ? [polys[polys.length - 1]] : polys; // dot cards: the hull only
    // scale (m per full-res pixel)
    let s822, how;
    if (DOTCARDS.includes(n) && dots[n] && dots[n].dots.length >= 4) {
      const pts = dots[n].dots; const nn = pts.map((p, i) => Math.min(...pts.map((q, j) => (i === j ? 1e9 : Math.hypot(p[0] - q[0], p[1] - q[1]))))).sort((a, b) => a - b);
      const med = nn[Math.floor(nn.length / 2)] / k; // 822-px units
      s822 = Math.min(1.5, Math.max(0.35, 40 / med)); how = `house spacing ${med.toFixed(0)}px≈40m`;
    } else { s822 = 0.5; how = 'default city zoom'; }
    const s = s822 / k;
    // centroid of all shape vertices (pixels)
    let cx = 0, cy = 0, cnt = 0; for (const poly of shapes) for (const [x, y] of poly) { cx += x; cy += y; cnt++; } cx /= cnt; cy /= cnt;
    const rot = compass[n] ? compass[n].rotA : 0; const c = Math.cos(rot * K), si = Math.sin(rot * K);
    const [lat0, lng0] = QR[n];
    const toLL = ([px, py]) => { const xr = (px - cx) * s, yr = (py - cy) * s; const [lat, lng] = fromLocal(xr * c + yr * si, -xr * si + yr * c, lat0, lng0); return [+lng.toFixed(7), +lat.toFixed(7)]; };
    const rings = shapes.map((poly) => { const ring = poly.map(toLL); ring.push(ring[0]); return ring; });
    const geometry = rings.length === 1 ? { type: 'Polygon', coordinates: [rings[0]] } : { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
    const t = data.territories.find((t) => String(t.number) === String(n)); if (!t) { rows.push(`${n}: not in app`); continue; }
    const r1 = await fetch(`${BASE}/api/territories/${t.id}/geometry`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ geometry }) });
    const fd = new FormData(); fd.append('number', String(n)); fd.append('notes', '⚠ საზღვარი სავარაუდოა: ბარათის ფორმა QR წერტილზეა ცენტრირებული, კომპასით მობრუნებული, მასშტაბი შეფასებითი. რუკაზე ხელით დააზუსტეთ.');
    const r2 = await fetch(`${BASE}/api/territories/${t.id}`, { method: 'PUT', body: fd });
    rows.push(`${n}: ${r1.ok && r2.ok ? 'placed' : 'ERROR'} rot=${rot.toFixed(0)}° scale=${s822.toFixed(2)} m/px (${how}) parts=${shapes.length}`);
  }
  console.log(rows.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
