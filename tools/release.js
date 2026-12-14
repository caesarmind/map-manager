/* ვერსიის აწევა: node tools/release.js patch|minor|major
 * ცვლის package.json-ს და public/version.js-ს, CHANGELOG.md-ში ამატებს ახალ სათაურს დღევანდელი თარიღით. */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const kind = process.argv[2];
if (!['patch', 'minor', 'major'].includes(kind)) {
  console.error('გამოყენება: npm run release -- patch|minor|major');
  process.exit(1);
}

const pkgPath = path.join(ROOT, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
let [ma, mi, pa] = pkg.version.split('.').map(Number);
if (kind === 'major') { ma++; mi = 0; pa = 0; } else if (kind === 'minor') { mi++; pa = 0; } else pa++;
const next = `${ma}.${mi}.${pa}`;
const d = new Date();
const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const pkgText = fs.readFileSync(pkgPath, 'utf8').replace(/("version":\s*")[^"]+(")/, `$1${next}$2`);
fs.writeFileSync(pkgPath, pkgText);

const lockPath = path.join(ROOT, 'package-lock.json');
if (fs.existsSync(lockPath)) {
  // მხოლოდ პროექტის საკუთარი ვერსია (ფაილის თავი და packages[""]), დამოკიდებულებებს არ ეხება
  fs.writeFileSync(lockPath, fs.readFileSync(lockPath, 'utf8')
    .replace(/^(  "version": ")[^"]+"/m, `$1${next}"`)
    .replace(/^(      "version": ")[^"]+"/m, `$1${next}"`));
}

const verPath = path.join(ROOT, 'public', 'version.js');
fs.writeFileSync(verPath, fs.readFileSync(verPath, 'utf8')
  .replace(/version: '[^']+'/, `version: '${next}'`)
  .replace(/year: \d+/, `year: ${d.getFullYear()}`));

const clPath = path.join(ROOT, 'CHANGELOG.md');
const cl = fs.readFileSync(clPath, 'utf8');
const i = cl.indexOf('\n## ');
fs.writeFileSync(clPath, `${cl.slice(0, i)}\n## ${next} — ${today}\n- \n${cl.slice(i)}`);

console.log(`${pkg.version} → ${next}. ჩაწერეთ ცვლილებები CHANGELOG.md-ში.`);
