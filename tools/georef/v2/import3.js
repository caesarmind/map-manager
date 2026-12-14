const fs = require('fs');
const BASE = 'http://localhost:3001';
const DIR = process.env.DIR || 'cards';
(async () => {
  const data = await (await fetch(`${BASE}/api/data`)).json();
  const byNumber = new Map(data.territories.map((t) => [String(t.number), t]));
  const nums = fs.readdirSync(DIR).filter((f) => /^\d+\.jpg$/.test(f)).map((f) => Number(f.slice(0, -4))).sort((a, b) => a - b);
  let created = 0, updated = 0; const errors = [];
  for (const n of nums) {
    const existing = byNumber.get(String(n));
    const fd = new FormData();
    fd.append('number', String(n));
    fd.append('image', new Blob([fs.readFileSync(`${DIR}/${n}.jpg`)], { type: 'image/jpeg' }), `${n}.jpg`);
    const res = await fetch(existing ? `${BASE}/api/territories/${existing.id}` : `${BASE}/api/territories`, { method: existing ? 'PUT' : 'POST', body: fd });
    if (!res.ok) errors.push(`${n}: ${(await res.json()).error}`);
    else if (existing) updated++; else created++;
  }
  const after = await (await fetch(`${BASE}/api/data`)).json();
  console.log(`created ${created}, updated images ${updated}, errors ${errors.length}${errors.length ? '\n' + errors.join('\n') : ''}`);
  console.log(`app now has ${after.territories.length} territories, ${after.territories.filter((t) => t.imageUrl).length} with image, ${after.territories.filter((t) => t.geometry).length} with boundary`);
})().catch((e) => { console.error(e); process.exit(1); });
