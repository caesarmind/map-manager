const fs = require('fs');
const jpeg = require('jpeg-js');
const jsQR = require('jsqr');
const DIR = 'G:/Users/iblac/Documents/kreba/ubnebi-axali/დასრულებული/JPEG';
for (let n = 1; n <= 20; n++) {
  const img = jpeg.decode(fs.readFileSync(`${DIR}/${n}.jpg`), { useTArray: true });
  let code = jsQR(img.data, img.width, img.height);
  if (!code) {
    // try the bottom-right corner only, upscaled 2x for small codes
    const x0 = Math.floor(img.width * 0.8), y0 = Math.floor(img.height * 0.78);
    const w = img.width - x0, h = img.height - y0;
    const out = new Uint8ClampedArray(w * 2 * h * 2 * 4);
    for (let y = 0; y < h * 2; y++) for (let x = 0; x < w * 2; x++) {
      const si = ((y0 + (y >> 1)) * img.width + (x0 + (x >> 1))) * 4, di = (y * w * 2 + x) * 4;
      out[di] = img.data[si]; out[di + 1] = img.data[si + 1]; out[di + 2] = img.data[si + 2]; out[di + 3] = 255;
    }
    code = jsQR(out, w * 2, h * 2);
  }
  console.log(`${n} [${img.width}x${img.height}]: ${code ? code.data : 'NO QR FOUND'}`);
}
