'use strict';
// Extract the page JPEG from each PDF, find the two territory cards, crop them.
// Writes cards/<n>.jpg (full resolution) and cards822/<n>.jpg (822 px wide, for the georeferencing pipeline).
const fs = require('fs');
const path = require('path');
const jpeg = require('jpeg-js');

const DIR = 'G:/Users/iblac/Documents/kreba/ubnebi-axali/დასრულებული/ამოსაბეჭდი';
fs.mkdirSync('cards', { recursive: true });
fs.mkdirSync('cards822', { recursive: true });
fs.mkdirSync('pages', { recursive: true });

// pdf file -> [topNumber, bottomNumber]
function numbersFor(file) {
  const m = /^(\d+)-(\d+)/.exec(file);
  if (!m) return null;
  let [a, b] = [Number(m[1]), Number(m[2])];
  if (file.startsWith('77-778')) b = 78; // typo in the file name
  return [a, b];
}

function extractJpeg(buf) {
  const s = buf.toString('latin1');
  let idx = s.indexOf('/DCTDecode');
  if (idx < 0) throw new Error('no DCTDecode image');
  const streamPos = s.indexOf('stream', idx);
  let start = streamPos + 6;
  if (s[start] === '\r') start++;
  if (s[start] === '\n') start++;
  // JPEG starts at FFD8
  while (!(buf[start] === 0xff && buf[start + 1] === 0xd8)) start++;
  const end = s.indexOf('endstream', start);
  let stop = end;
  while (!(buf[stop - 2] === 0xff && buf[stop - 1] === 0xd9)) stop--;
  return buf.subarray(start, stop);
}

function findCards(img) {
  const { width: W, height: H, data } = img;
  const rowScore = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    let c = 0;
    for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4; if (Math.min(data[i], data[i + 1], data[i + 2]) < 225) c++; }
    rowScore[y] = c / (W / 2);
  }
  // bands of rows with content
  const bands = [];
  let inBand = false, bandStart = 0, gap = 0;
  for (let y = 0; y < H; y++) {
    const on = rowScore[y] > 0.04;
    if (on) { if (!inBand) { inBand = true; bandStart = y; } gap = 0; }
    else if (inBand) { gap++; if (gap > 30) { bands.push([bandStart, y - gap]); inBand = false; } }
  }
  if (inBand) bands.push([bandStart, H - 1]);
  const big = bands.filter(([a, b]) => b - a > 600);
  return big.map(([y0, y1]) => {
    const colScore = new Float32Array(W);
    for (let x = 0; x < W; x++) { let c = 0; for (let y = y0; y <= y1; y += 2) { const i = (y * W + x) * 4; if (Math.min(data[i], data[i + 1], data[i + 2]) < 225) c++; } colScore[x] = c / ((y1 - y0) / 2); }
    let x0 = 0; while (x0 < W && colScore[x0] < 0.04) x0++;
    let x1 = W - 1; while (x1 > 0 && colScore[x1] < 0.04) x1--;
    return { x0, y0, x1, y1 };
  });
}

function crop(img, box) {
  const w = box.x1 - box.x0 + 1, h = box.y1 - box.y0 + 1;
  const out = Buffer.alloc(w * h * 4);
  const src = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  for (let y = 0; y < h; y++) src.copy(out, y * w * 4, ((box.y0 + y) * img.width + box.x0) * 4, ((box.y0 + y) * img.width + box.x0 + w) * 4);
  return { data: out, width: w, height: h };
}

function resizeTo(img, targetW) {
  const scale = img.width / targetW;
  const targetH = Math.round(img.height / scale);
  const out = Buffer.alloc(targetW * targetH * 4);
  for (let y = 0; y < targetH; y++) for (let x = 0; x < targetW; x++) {
    const sx0 = Math.floor(x * scale), sx1 = Math.min(img.width, Math.floor((x + 1) * scale)) || sx0 + 1;
    const sy0 = Math.floor(y * scale), sy1 = Math.min(img.height, Math.floor((y + 1) * scale)) || sy0 + 1;
    let r = 0, g = 0, b = 0, n = 0;
    for (let sy = sy0; sy < sy1; sy++) for (let sx = sx0; sx < sx1; sx++) { const i = (sy * img.width + sx) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++; }
    const o = (y * targetW + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  return { data: out, width: targetW, height: targetH };
}

const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(DIR).filter((f) => /^\d+-\d+.*\.pdf$/i.test(f) && f !== '101-102.pdf');
const log = [];
for (const f of files) {
  const nums = numbersFor(f);
  if (!nums) { log.push(`${f}: cannot parse numbers`); continue; }
  try {
    const jpg = extractJpeg(fs.readFileSync(path.join(DIR, f)));
    const img = jpeg.decode(jpg, { useTArray: true, maxMemoryUsageInMB: 512 });
    const boxes = [{ x0: 309, y0: 373, x1: 2056, y1: 1494 }, { x0: 309, y0: 1818, x1: 2056, y1: 2939 }]; // fixed template positions
    if (process.env.PREVIEW) fs.writeFileSync(`pages/${f}.jpg`, jpeg.encode(resizeTo(img, 620), 80).data);
    if (boxes.length !== 2) { log.push(`${f}: found ${boxes.length} card(s) ${JSON.stringify(boxes)} -> SKIPPED`); continue; }
    boxes.forEach((box, i) => {
      const n = nums[i];
      const c = crop(img, box);
      fs.writeFileSync(`cards/${n}.jpg`, jpeg.encode(c, 92).data);
      fs.writeFileSync(`cards822/${n}.jpg`, jpeg.encode(resizeTo(c, 822), 92).data);
    });
    log.push(`${f}: ${img.width}x${img.height} -> ${nums.join(',')} boxes ${boxes.map((b) => `${b.x1 - b.x0 + 1}x${b.y1 - b.y0 + 1}@(${b.x0},${b.y0})`).join(' ')}`);
  } catch (e) {
    log.push(`${f}: ERROR ${e.message}`);
  }
}
console.log(log.join('\n'));
