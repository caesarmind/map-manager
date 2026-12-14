// Render OSM tiles around a point, mark the point. Usage: node render-at.js <n> [zoom]
const fs = require('fs');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');
const qr = require(process.env.QRFILE || './qr.json');
const n = process.argv[2], Z = Number(process.argv[3] || 17);
const [lat, lng] = qr[n];
const lng2x = (lng, z) => ((lng + 180) / 360) * 256 * 2 ** z;
const lat2y = (lat, z) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 256 * 2 ** z;
(async () => {
  const cx = lng2x(lng, Z), cy = lat2y(lat, Z);
  const tx0 = Math.floor(cx / 256) - 1, ty0 = Math.floor(cy / 256) - 1;
  const W = 768, H = 768; const out = Buffer.alloc(W * H * 4, 255);
  for (let ty = ty0; ty < ty0 + 3; ty++) for (let tx = tx0; tx < tx0 + 3; tx++) {
    const r = await fetch(`https://tile.openstreetmap.org/${Z}/${tx}/${ty}.png`, { headers: { 'User-Agent': 'ubnebi-territory-check/1.0' } });
    if (!r.ok) continue;
    const png = PNG.sync.read(Buffer.from(await r.arrayBuffer()));
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const si = (y * 256 + x) * 4, di = (((ty - ty0) * 256 + y) * W + (tx - tx0) * 256 + x) * 4; out[di] = png.data[si]; out[di + 1] = png.data[si + 1]; out[di + 2] = png.data[si + 2]; }
  }
  const px = Math.round(cx - tx0 * 256), py = Math.round(cy - ty0 * 256);
  for (let dx = -6; dx <= 6; dx++) for (let dy = -6; dy <= 6; dy++) { const i = ((py + dy) * W + px + dx) * 4; out[i] = 255; out[i + 1] = 0; out[i + 2] = 255; }
  fs.writeFileSync(`osm-at-${n}.jpg`, jpeg.encode({ data: out, width: W, height: H }, 85).data);
  console.log(`osm-at-${n}.jpg written (z${Z}, centre ${lat},${lng})`);
})();
