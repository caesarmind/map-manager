'use strict';

/**
 * აწყობს dist/ საქაღალდეს სტატიკური ჰოსტინგისთვის (GitHub Pages, Cloudflare Pages …):
 * public/ + src/ (ბრაუზერული მოდულები) + vendor/ (მხოლოდ საჭირო ფაილები) + config.js + sw.js (ვერსიით).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const NM = path.join(ROOT, 'node_modules');

const VENDOR = {
  'leaflet/dist': ['leaflet.css', 'leaflet.js', 'images/'],
  'leaflet-rotate/dist': ['leaflet-rotate.js'],
  '@geoman-io/leaflet-geoman-free/dist': ['leaflet-geoman.css', 'leaflet-geoman.min.js'],
  'qrcode-generator/dist': ['qrcode.js'],
  // QR-ის წამკითხველი („QR-ების წაკითხვა“) — იტვირთება მხოლოდ ხელსაწყოს გაშვებისას
  'jsqr/dist': ['jsQR.js'],
  // ინტერფეისისა და ბარათის შრიფტი — მხოლოდ ქართული და ლათინური ქვესიმრავლეები, 400/500/700 (public/fonts.css)
  '@fontsource/noto-sans-georgian/files': [
    'noto-sans-georgian-georgian-400-normal.woff2',
    'noto-sans-georgian-georgian-500-normal.woff2',
    'noto-sans-georgian-georgian-700-normal.woff2',
    'noto-sans-georgian-latin-400-normal.woff2',
    'noto-sans-georgian-latin-500-normal.woff2',
    'noto-sans-georgian-latin-700-normal.woff2',
  ],
};
const VENDOR_OUT = {
  'leaflet/dist': 'leaflet',
  'leaflet-rotate/dist': 'leaflet-rotate',
  '@geoman-io/leaflet-geoman-free/dist': 'geoman',
  'qrcode-generator/dist': 'qrcode',
  'jsqr/dist': 'jsqr',
  '@fontsource/noto-sans-georgian/files': 'fonts',
};

const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
};

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

copy(path.join(ROOT, 'public'), DIST);
for (const f of ['dates.js', 'kml-parse.js', 'roles.js', 'keys.js', 'domain.js', 'secure.js', 'imagepack.js', 'table-parse.js', 'offers.js', 'board.js', 'stand.js', 'cleaning.js', 'finance.js', 'meetings.js', 'midweek.js', 'schedules.js', 'search.js', 'xlsx-lite.js', 'reports.js', 'paper-import.js']) copy(path.join(ROOT, 'src', f), path.join(DIST, 'src', f));
for (const [pkg, files] of Object.entries(VENDOR)) {
  for (const f of files) copy(path.join(NM, pkg, f), path.join(DIST, 'vendor', VENDOR_OUT[pkg], f));
}

// ვერსია — ყოველი აწყობა ახალია, service worker ძველ ქეშს შლის
const version = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
// Google Cloud-ის იდენტიფიკატორები (საიდუმლო არ არის — origin-ით არის შეზღუდული): google.config.json
let google = '';
const gcfg = path.join(ROOT, 'google.config.json');
if (fs.existsSync(gcfg)) {
  const g = JSON.parse(fs.readFileSync(gcfg, 'utf8'));
  google = `window.UBNEBI_GOOGLE = ${JSON.stringify({ clientId: g.clientId || '', apiKey: g.apiKey || '', appId: g.appId || '' })};\n`;
}
fs.writeFileSync(
  path.join(DIST, 'config.js'),
  `window.UBNEBI_MODE = 'local';\nwindow.UBNEBI_SW = true;\nwindow.UBNEBI_VERSION = '${version}';\n${google}`
);
const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8').replace('__BUILD__', version);
fs.writeFileSync(path.join(DIST, 'sw.js'), sw);
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');

const size = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => {
    const p = path.join(dir, e.name);
    return n + (e.isDirectory() ? size(p) : fs.statSync(p).size);
  }, 0);
console.log(`dist/ მზადაა — ${(size(DIST) / 1024).toFixed(0)} KB, ვერსია ${version}`);
