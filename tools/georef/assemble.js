'use strict';
// Assemble final territory geometries from the fit results and push them to the app.
const fs = require('fs');
const G = require('./georef2.js');
const polys = require('./red-polys.json');
const BASE = 'http://localhost:3001';
const K = G.K;

const load = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
const fits = { ...load('geoA.json'), ...load('geoB.json'), ...load('geoC.json'), ...load('geoD.json'), ...load('geoE.json') };
// same-background pairs: use the transform of the card whose fit satisfied both QR constraints
const USE_TRANSFORM_OF = { 4: 8, 2: 1, 12: 9, 18: 17 };
const MAX_MEAN = Number(process.env.MAX_MEAN) || 8;
// older fit files lack qx/qy: recover them from the first polygon vertex and its saved coordinate
for (const [n, t] of Object.entries(fits)) {
  if (t.qx !== undefined || !t.geometry) continue;
  t.lat0 = G.QR[n][0]; t.lng0 = G.QR[n][1];
  const [px, py] = polys[n][0][0];
  const [lng, lat] = t.geometry.type === 'Polygon' ? t.geometry.coordinates[0][0] : t.geometry.coordinates[0][0][0];
  const [x, y] = G.toLocal(lat, lng, t.lat0, t.lng0);
  const c = Math.cos(t.rot * K), si = Math.sin(t.rot * K);
  t.qx = px - (x * c - y * si) / t.scale; t.qy = py - (x * si + y * c) / t.scale;
} // px; worse fits are skipped

function pixToLatLng(t, px, py) {
  const c = Math.cos(t.rot * K), s = Math.sin(t.rot * K);
  const xr = (px - t.qx) * t.scale, yr = (py - t.qy) * t.scale;
  return G.fromLocal(xr * c + yr * s, -xr * s + yr * c, t.lat0, t.lng0);
}
function geometryFor(n, t) {
  const rings = polys[n].map((poly) => {
    const ring = poly.map(([px, py]) => { const [lat, lng] = pixToLatLng(t, px, py); return [+lng.toFixed(7), +lat.toFixed(7)]; });
    ring.push(ring[0]);
    return ring;
  });
  return rings.length === 1 ? { type: 'Polygon', coordinates: [rings[0]] } : { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
}

(async () => {
  const data = await (await fetch(`${BASE}/api/data`)).json();
  const byNumber = new Map(data.territories.map((t) => [String(t.number), t]));
  const summary = [];
  for (let n = 1; n <= 20; n++) {
    if ((process.env.SKIP || '').split(',').includes(String(n))) { summary.push(`${n}: skipped by request`); continue; }
    const src = USE_TRANSFORM_OF[n] || n;
    const t = fits[src];
    if (!t || t.qx === undefined) { summary.push(`${n}: no transform with parameters for source ${src} -> skipped`); continue; }
    if (t.mean > MAX_MEAN) { summary.push(`${n}: fit too poor (mean ${t.mean.toFixed(1)}px, source ${src}) -> skipped`); continue; }
    const geometry = geometryFor(n, t);
    const terr = byNumber.get(String(n));
    if (!terr) { summary.push(`${n}: territory not found in app -> skipped`); continue; }
    if (process.env.DRY) { summary.push(`${n}: would upload ${geometry.type} (${polys[n].length} part(s)) from source ${src}, mean ${t.mean.toFixed(1)}px`); continue; }
    const res = await fetch(`${BASE}/api/territories/${terr.id}/geometry`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ geometry }) });
    const out = await res.json();
    summary.push(`${n}: ${res.ok ? 'uploaded' : 'ERROR ' + out.error} ${geometry.type} (${polys[n].length} part(s)) source ${src} mean ${t.mean.toFixed(1)}px rot ${t.rot.toFixed(0)} scale ${t.scale.toFixed(3)}`);
  }
  console.log(summary.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
