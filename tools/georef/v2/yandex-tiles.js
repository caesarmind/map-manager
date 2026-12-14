// Fetch Yandex raster map tiles around a point (EPSG:3395 tile scheme), stitch, save preview. Usage: node yandex-tiles.js <n> <z> [radius_m]
const fs = require('fs');
const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');
const QR = { ...JSON.parse(fs.readFileSync('qr.json', 'utf8')), ...JSON.parse(fs.readFileSync('qrN.json', 'utf8')) };
const n = process.argv[2], Z = Number(process.argv[3] || 17), RADIUS = Number(process.argv[4] || 500);
const [lat0, lng0] = QR[n];
const E = 0.0818191908426, K = Math.PI / 180;
const lng2x = (lng) => ((lng + 180) / 360) * 256 * 2 ** Z;
const lat2y = (lat) => { const f = lat * K, s = Math.sin(f); const m = Math.log(Math.tan(Math.PI / 4 + f / 2) * Math.pow((1 - E * s) / (1 + E * s), E / 2)); return ((1 - m / Math.PI) / 2) * 256 * 2 ** Z; };
const mpp = (2 * Math.PI * 6378137 * Math.cos(lat0 * K)) / (256 * 2 ** Z);
(async () => {
  const cx = lng2x(lng0), cy = lat2y(lat0), rpx = RADIUS / mpp;
  const tx0 = Math.floor((cx - rpx) / 256), tx1 = Math.floor((cx + rpx) / 256), ty0 = Math.floor((cy - rpx) / 256), ty1 = Math.floor((cy + rpx) / 256);
  const W = (tx1 - tx0 + 1) * 256, H = (ty1 - ty0 + 1) * 256; const img = Buffer.alloc(W * H * 4, 255);
  let ok = 0, fail = 0, firstErr = '';
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const url = `https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x=${tx}&y=${ty}&z=${Z}&scale=1&lang=ka_GE`;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://yandex.com/maps/' } });
      if (!r.ok) { fail++; if (!firstErr) firstErr = `HTTP ${r.status}`; continue; }
      const buf = Buffer.from(await r.arrayBuffer());
      let px; try { px = buf[0] === 0x89 ? PNG.sync.read(buf) : jpeg.decode(buf, { useTArray: true }); } catch (e) { fail++; if (!firstErr) firstErr = 'decode: ' + e.message + ' ct=' + r.headers.get('content-type'); continue; }
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const si = (y * 256 + x) * 4, di = (((ty - ty0) * 256 + y) * W + (tx - tx0) * 256 + x) * 4; img[di] = px.data[si]; img[di + 1] = px.data[si + 1]; img[di + 2] = px.data[si + 2]; }
      ok++;
    } catch (e) { fail++; if (!firstErr) firstErr = e.message; }
  }
  fs.writeFileSync(`yx-${n}-z${Z}.json`, JSON.stringify({ W, H, tx0, ty0, cx, cy, mpp, Z }));
  fs.writeFileSync(`yx-${n}-z${Z}.raw`, img);
  const s = Math.max(1, Math.round(W / 1400)); const w2 = Math.floor(W / s), h2 = Math.floor(H / s); const o = Buffer.alloc(w2 * h2 * 4);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const si = (y * s * W + x * s) * 4, di = (y * w2 + x) * 4; o[di] = img[si]; o[di + 1] = img[si + 1]; o[di + 2] = img[si + 2]; o[di + 3] = 255; }
  // mark the QR point
  const qx = Math.round((cx - tx0 * 256) / s), qy = Math.round((cy - ty0 * 256) / s); for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) { const i = ((qy + dy) * w2 + qx + dx) * 4; if (i >= 0 && i < o.length) { o[i] = 255; o[i + 1] = 0; o[i + 2] = 255; } }
  fs.writeFileSync(`yx-${n}-z${Z}.jpg`, jpeg.encode({ data: o, width: w2, height: h2 }, 85).data);
  console.log(`${n} z${Z}: tiles ok ${ok}, failed ${fail} ${firstErr}; image ${W}x${H} @ ${mpp.toFixed(2)} m/px`);
})();
