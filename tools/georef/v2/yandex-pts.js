// Road points from Yandex tiles around a card's QR point (local metres, x east / y south). Usage: node yandex-pts.js <n> <z> <radius>
const fs = require('fs');
const n = process.argv[2], Z = Number(process.argv[3] || 17), RADIUS = Number(process.argv[4] || 700);
const { execSync } = require('child_process');
if (!fs.existsSync(`yx-${n}-z${Z}.raw`)) execSync(`node --no-warnings yandex-tiles.js ${n} ${Z} ${RADIUS}`, { stdio: 'inherit' });
const meta = JSON.parse(fs.readFileSync(`yx-${n}-z${Z}.json`, 'utf8'));
const img = fs.readFileSync(`yx-${n}-z${Z}.raw`);
const { W, H, tx0, ty0, cx, cy, mpp } = meta;
// road mask: white fill, yellow main roads, bluish-grey and neutral light-grey lines (Yandex map style)
const M = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 4, r = img[i], g = img[i + 1], b = img[i + 2];
  const white = r >= 254 && g >= 254 && b >= 248;
  const yellow = r >= 235 && g >= 200 && b <= 205 && r - b >= 40;
  if (white || yellow) M[y * W + x] = 1;
}
// drop tiny blobs (labels) by removing components < 40 px
const label = new Int32Array(W * H); let kept = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (!M[y * W + x] || label[y * W + x]) continue;
  const st = [y * W + x]; label[y * W + x] = 1; const mem = [];
  while (st.length) { const i = st.pop(); mem.push(i); const px = i % W, py = (i / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = px + dx, ny = py + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (M[j] && !label[j]) { label[j] = 1; st.push(j); } } }
  if (mem.length < 40) for (const i of mem) M[i] = 0; else kept += mem.length;
}
// sample every 2nd pixel in both directions
const pts = [];
for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!M[y * W + x]) continue; const gx = (x + tx0 * 256 - cx) * mpp, gy = (y + ty0 * 256 - cy) * mpp; if (Math.hypot(gx, gy) <= RADIUS) pts.push([+gx.toFixed(1), +gy.toFixed(1)]); }
fs.writeFileSync(`yxpts-${n}.json`, JSON.stringify({ spacing: 2 * mpp, pts }));
console.log(`${n}: yandex road mask ${kept} px, sampled points ${pts.length} (spacing ${(2 * mpp).toFixed(2)} m)`);
