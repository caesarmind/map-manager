// Fetch Esri satellite tiles around a QR point, detect bright compact blobs (roofs), save centroids in local metres.
const fs = require('fs');
const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');
const QR = { ...JSON.parse(fs.readFileSync('qr.json', 'utf8')), ...JSON.parse(fs.readFileSync('qrN.json', 'utf8')) };
const n = process.argv[2], RADIUS = Number(process.argv[3] || 550), Z = 18;
const [lat0, lng0] = QR[n];
const R = 6371008.8, K = Math.PI / 180;
const lng2x = (lng) => ((lng + 180) / 360) * 256 * 2 ** Z;
const lat2y = (lat) => ((1 - Math.log(Math.tan(lat * K) + 1 / Math.cos(lat * K)) / Math.PI) / 2) * 256 * 2 ** Z;
const mpp = (156543.03392 * Math.cos(lat0 * K)) / 2 ** Z; // metres per pixel at this zoom
(async () => {
  const cx = lng2x(lng0), cy = lat2y(lat0);
  const rpx = RADIUS / mpp;
  const tx0 = Math.floor((cx - rpx) / 256), tx1 = Math.floor((cx + rpx) / 256), ty0 = Math.floor((cy - rpx) / 256), ty1 = Math.floor((cy + rpx) / 256);
  const W = (tx1 - tx0 + 1) * 256, H = (ty1 - ty0 + 1) * 256;
  const img = Buffer.alloc(W * H * 4, 0);
  let fetched = 0;
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${ty}/${tx}`;
    const r = await fetch(url); if (!r.ok) continue;
    const buf = Buffer.from(await r.arrayBuffer());
    let px;
    try { px = buf[0] === 0x89 ? PNG.sync.read(buf) : jpeg.decode(buf, { useTArray: true }); } catch (e) { continue; }
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const si = (y * 256 + x) * 4, di = (((ty - ty0) * 256 + y) * W + (tx - tx0) * 256 + x) * 4; img[di] = px.data[si]; img[di + 1] = px.data[si + 1]; img[di + 2] = px.data[si + 2]; img[di + 3] = 255; }
    fetched++;
  }
  // grayscale + box-blur local mean (radius ~ 10 m)
  const gray = new Float32Array(W * H); for (let i = 0; i < W * H; i++) gray[i] = 0.299 * img[i * 4] + 0.587 * img[i * 4 + 1] + 0.114 * img[i * 4 + 2];
  const rad = Math.round(10 / mpp);
  const integral = new Float64Array((W + 1) * (H + 1));
  for (let y = 1; y <= H; y++) { let row = 0; for (let x = 1; x <= W; x++) { row += gray[(y - 1) * W + x - 1]; integral[y * (W + 1) + x] = integral[(y - 1) * (W + 1) + x] + row; } }
  const mean = (x, y) => { const x0 = Math.max(0, x - rad), y0 = Math.max(0, y - rad), x1 = Math.min(W, x + rad + 1), y1 = Math.min(H, y + rad + 1); return (integral[y1 * (W + 1) + x1] - integral[y0 * (W + 1) + x1] - integral[y1 * (W + 1) + x0] + integral[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0)); };
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (gray[i] - mean(x, y) > 28) mask[i] = 1; }
  // blobs
  const label = new Int32Array(W * H); const blobs = [];
  const minA = (4 / mpp) ** 2, maxA = (26 / mpp) ** 2, maxDim = 30 / mpp;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!mask[y * W + x] || label[y * W + x]) continue;
    const id = blobs.length + 1; const st = [y * W + x]; label[y * W + x] = id; let a = 0, sx = 0, sy = 0, minx = x, maxx = x, miny = y, maxy = y;
    while (st.length) { const i = st.pop(); a++; const px = i % W, py = (i / W) | 0; sx += px; sy += py; if (px < minx) minx = px; if (px > maxx) maxx = px; if (py < miny) miny = py; if (py > maxy) maxy = py; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = px + dx, ny = py + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (mask[j] && !label[j]) { label[j] = id; st.push(j); } } }
    if (a >= minA && a <= maxA && maxx - minx <= maxDim && maxy - miny <= maxDim) blobs.push([sx / a, sy / a]);
  }
  // to local metres (x east, y south) relative to the QR point
  const pts = blobs.map(([px, py]) => [(px + tx0 * 256 - cx) * mpp, (py + ty0 * 256 - cy) * mpp]).filter(([x, y]) => Math.hypot(x, y) <= RADIUS);
  fs.writeFileSync(`sat-blobs-${n}.json`, JSON.stringify({ mpp, W, H, tx0, ty0, cx, cy, pts }));
  // preview with blobs marked
  const d = Buffer.from(img);
  for (const [px, py] of blobs) for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) { const x = Math.round(px) + dx, y = Math.round(py) + dy; if (x >= 0 && y >= 0 && x < W && y < H) { const i = (y * W + x) * 4; d[i] = 255; d[i + 1] = 255; d[i + 2] = 0; } }
  const s = 2; const w2 = Math.floor(W / s), h2 = Math.floor(H / s); const o = Buffer.alloc(w2 * h2 * 4);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const si = (y * s * W + x * s) * 4, di = (y * w2 + x) * 4; o[di] = d[si]; o[di + 1] = d[si + 1]; o[di + 2] = d[si + 2]; o[di + 3] = 255; }
  fs.writeFileSync(`sat-${n}.jpg`, jpeg.encode({ data: o, width: w2, height: h2 }, 82).data);
  console.log(`${n}: tiles ${fetched}, image ${W}x${H} @ ${mpp.toFixed(2)} m/px, roof blobs ${pts.length}`);
})().catch((e) => { console.error(e); process.exit(1); });
