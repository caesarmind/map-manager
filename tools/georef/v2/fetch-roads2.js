const fs = require('fs');
const q = `[out:json][timeout:90];
way["highway"](42.476,41.848,42.514,41.898);
out geom;`;
(async () => {
  let j = null;
  for (const ep of ['https://overpass-api.de/api/interpreter', 'https://lz4.overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
    try {
      const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'ubnebi-territory-georef/1.0' } });
      const txt = await r.text();
      if (r.ok && txt.trim().startsWith('{')) { j = JSON.parse(txt); console.log('endpoint ok:', ep); break; }
      console.log('endpoint failed:', ep, r.status);
    } catch (e) { console.log('endpoint error:', ep, e.message); }
  }
  if (!j) throw new Error('all overpass endpoints failed');
  fs.writeFileSync('osm-all2.json', JSON.stringify(j));
  const types = {};
  for (const w of j.elements) types[w.tags.highway] = (types[w.tags.highway] || 0) + 1;
  console.log('ways:', j.elements.length, JSON.stringify(types));
})().catch((e) => { console.error(e); process.exit(1); });
