'use strict';

// ოფლაინ გარსი: გვერდების ყველა ლოკალური ფაილი service worker-ის სიაშია და აწყობაში ხვდება.
// ბანდლერი არ არის, ამიტომ ახალი <script> ხელით ემატება სამ ადგილას; დავიწყებული ფაილი ოფლაინ გახსნას ჩუმად აფუჭებს.
// გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGES = ['index.html', 'card.html', 'print.html', 'view.html', 'about.html', 'features.html'];

function shell() {
  const sw = read('public', 'sw.js');
  const from = sw.indexOf('const SHELL = [');
  assert.ok(from >= 0, 'sw.js-ში SHELL სია არის');
  const body = sw.slice(from, sw.indexOf('];', from));
  return [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

/** გვერდის ლოკალური <script src> და <link href> (გარე მისამართებისა და data:-ის გარეშე). */
function localRefs(page) {
  const html = read('public', page);
  return [...html.matchAll(/<(?:script\b[^>]*?\ssrc|link\b[^>]*?\shref)="([^"]+)"/g)]
    .map((m) => m[1].split(/[?#]/)[0])
    .filter((u) => u && !/^(data:|[a-z]+:)?\/\//i.test(u) && !u.startsWith('data:'));
}

/** tools/build-dist.js: რომელი src/ და vendor/ ფაილები ხვდება dist-ში. */
function built() {
  const js = read('tools', 'build-dist.js');
  const obj = (name) => {
    const from = js.indexOf(`const ${name} = {`);
    assert.ok(from >= 0, `build-dist.js-ში ${name} არის`);
    return new Function(`return ${js.slice(js.indexOf('{', from), js.indexOf('};', from) + 1)}`)();
  };
  const vendor = obj('VENDOR');
  const out = obj('VENDOR_OUT');
  const srcList = js.match(/for \(const f of (\[[^\]]+\])\) copy\(path\.join\(ROOT, 'src'/);
  assert.ok(srcList, 'build-dist.js-ში src/ ფაილების სია არის');
  const files = new Set(new Function(`return ${srcList[1]}`)().map((f) => `src/${f}`));
  for (const [pkg, list] of Object.entries(vendor)) for (const f of list) files.add(`vendor/${out[pkg]}/${f}`);
  return files;
}

/** ფაილი აწყობაშია: თვითონ, ან მთლიანად გადაკოპირებული საქაღალდის შიგნით (მაგ. vendor/leaflet/images). */
const inDist = (dist, u) => dist.has(u) || [...dist].some((d) => u.startsWith(d.replace(/\/$/, '') + '/'));

test('გვერდების ყველა ლოკალური სკრიპტი და სტილი service worker-ის სიაშია', () => {
  const list = new Set(shell());
  for (const page of PAGES) {
    const refs = localRefs(page);
    assert.ok(refs.length > 0, `${page}: ფაილები მოიძებნა`);
    const missing = refs.filter((u) => !list.has(u));
    assert.deepEqual(missing, [], `${page}: sw.js-ის SHELL-ში აკლია`);
  }
});

test('service worker-ის სიის ყველა ფაილი არსებობს და აწყობაში ხვდება', () => {
  const dist = built();
  const list = shell();
  assert.equal(new Set(list).size, list.length, 'სიაში ერთი ფაილი ორჯერ არ არის');
  const lost = list.filter((u) => {
    if (u === './' || u === 'config.js') return false; // config.js-ს აწყობა წერს
    if (u.startsWith('src/')) return !dist.has(u) || !fs.existsSync(path.join(ROOT, u));
    if (u.startsWith('vendor/')) return !inDist(dist, u);
    return !fs.existsSync(path.join(ROOT, 'public', u));
  });
  assert.deepEqual(lost, [], 'ეს ფაილები dist-ში არ იქნება და service worker-ის დაყენება ჩავარდება');
});

test('გვერდებში ჩართული src/ და vendor/ ფაილები აწყობაში ხვდება', () => {
  const dist = built();
  for (const page of PAGES) {
    const missing = localRefs(page).filter((u) => (u.startsWith('src/') || u.startsWith('vendor/')) && !inDist(dist, u));
    assert.deepEqual(missing, [], `${page}: tools/build-dist.js არ აკოპირებს`);
  }
});
