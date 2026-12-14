'use strict';
// Assemble geometries for the PDF-derived cards (numbers > 20) and push them to the app.
// Same-background groups share one transform: the member fit that keeps every member's QR point inside its red area wins.
const fs = require('fs');
const G = require('./georef4.js');
const polys = require(process.env.POLYS || './red-polys-full.json');
const QR = require(process.env.QRFILE || './qr.json');
const analysis = JSON.parse(fs.readFileSync(process.env.ANALYSIS || 'card-analysis.json', 'utf8'));
const BASE = 'http://localhost:3001';
const K = G.K;
const MIN_F = Number(process.env.MIN_F) || 0.45;
const SKIP = new Set((process.env.SKIP || '').split(',').filter(Boolean).map(Number));
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean).map(Number);
const FORCE = new Set((process.env.INCLUDE || '').split(',').filter(Boolean).map(Number));

const load = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
const FILES = (process.env.FITS || 'geoG0.json,geoG1.json,geoG2.json,geoG3.json,geoFix.json').split(',');
let fits = {};
for (const f of FILES) fits = { ...fits, ...load(f) };

function pixToLatLng(t, px, py) {
  const c = Math.cos(t.rot * K), s = Math.sin(t.rot * K);
  const xr = (px - t.qx) * t.scale, yr = (py - t.qy) * t.scale;
  return G.fromLocal(xr * c + yr * s, -xr * s + yr * c, t.lat0, t.lng0);
}
function worldToPix(t, lat, lng) {
  const [x, y] = G.toLocal(lat, lng, t.lat0, t.lng0);
  const c = Math.cos(t.rot * K), s = Math.sin(t.rot * K);
  return [t.qx + (x * c - y * s) / t.scale, t.qy + (x * s + y * c) / t.scale];
}
function inAny(regs, x, y) {
  return regs.some((poly) => { let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; });
}
function geometryFor(n, t) {
  const rings = polys[n].map((poly) => { const ring = poly.map(([px, py]) => { const [lat, lng] = pixToLatLng(t, px, py); return [+lng.toFixed(7), +lat.toFixed(7)]; }); ring.push(ring[0]); return ring; });
  return rings.length === 1 ? { type: 'Polygon', coordinates: [rings[0]] } : { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
}

// resolve the transform source for each card
const source = {};
const groupOf = {};
for (const g of analysis.groups) for (const n of g) groupOf[n] = g;
const nums = Object.keys(QR).map(Number).filter((n) => process.env.ALLNUMS || n > 20).sort((a, b) => a - b);
for (const n of nums) {
  const g = groupOf[n] || [n];
  // candidates: members with a usable fit
  const cands = g.filter((m) => fits[m] && ((fits[m].F || 0) >= MIN_F || FORCE.has(m)));
  let best = null, bestScore = -1;
  for (const m of cands) {
    const t = fits[m];
    // how many members' QR points land inside their own red area under this transform
    let ok = 0;
    for (const k of g) { if (!polys[k] || !polys[k].length) continue; const [px, py] = worldToPix(t, QR[k][0], QR[k][1]); if (inAny(polys[k], px, py)) ok++; }
    const score = ok * 100 + (t.F || 0) * 10 - t.mean * 0.1;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  source[n] = best;
}

(async () => {
  const data = await (await fetch(`${BASE}/api/data`)).json();
  const byNumber = new Map(data.territories.map((t) => [String(t.number), t]));
  const summary = [];
  const dump = {};
  let uploaded = 0, skipped = 0;
  for (const n of nums) {
    if (SKIP.has(n) || (ONLY.length && !ONLY.includes(n))) continue;
    if (!polys[n] || !polys[n].length) { summary.push(`${n}: no red area -> skipped`); skipped++; continue; }
    const src = source[n];
    if (src === null || src === undefined) { summary.push(`${n}: no acceptable fit (F ${fits[n] && fits[n].F !== undefined ? fits[n].F.toFixed(2) : 'n/a'}, mean ${fits[n] ? fits[n].mean.toFixed(1) : 'n/a'}) -> skipped`); skipped++; continue; }
    const t = fits[src];
    const geometry = geometryFor(n, t);
    const terr = byNumber.get(String(n));
    if (!terr) { summary.push(`${n}: not in app -> skipped`); skipped++; continue; }
    dump[n] = { geometry, src, mean: t.mean, F: t.F, cov: t.cov, rot: t.rot, scale: t.scale * (t.k || 1), inRed: t.inRed };
    if (process.env.DRY) { summary.push(`${n}: would upload from ${src} (F ${(t.F || 0).toFixed(2)}, mean ${t.mean.toFixed(1)}m, rot ${t.rot.toFixed(0)}, ${polys[n].length} part(s))`); uploaded++; continue; }
    const res = await fetch(`${BASE}/api/territories/${terr.id}/geometry`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ geometry }) });
    if (!res.ok) { summary.push(`${n}: ERROR ${(await res.json()).error}`); skipped++; continue; }
    uploaded++;
    summary.push(`${n}: uploaded from ${src} (F ${(t.F || 0).toFixed(2)}, mean ${t.mean.toFixed(1)}m, rot ${t.rot.toFixed(0)}, ${polys[n].length} part(s))`);
  }
  fs.writeFileSync(process.env.GEOMS || 'geoms-out.json', JSON.stringify(dump));
  console.log(summary.join('\n'));
  console.log(`\n${process.env.DRY ? 'would upload' : 'uploaded'} ${uploaded}, skipped ${skipped}`);
})().catch((e) => { console.error(e); process.exit(1); });
