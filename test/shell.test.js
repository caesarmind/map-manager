'use strict';

// ოფლაინ გარსი: გვერდების ყველა ლოკალური ფაილი service worker-ის სიაშია და აწყობაში ხვდება.
// ბანდლერი არ არის, ამიტომ ახალი <script> ხელით ემატება სამ ადგილას; დავიწყებული ფაილი ოფლაინ გახსნას ჩუმად აფუჭებს.
// გაშვება: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGES = ['index.html', 'card.html', 'print.html', 'view.html', 'about.html', 'features.html', 'how.html'];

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

/** sw.js ბრაუზერის გარეშე: ქეში მეხსიერებაში, ქსელი — net(url) → ტექსტი ან შეცდომა. */
function worker(net) {
  const store = new Map();
  const abs = (r) => new URL(typeof r === 'string' ? r : r.url, 'https://a/').href;
  const open = async (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name);
    const get = async (r) => net(abs(r));
    return {
      addAll: async (list) => {
        const all = await Promise.all(list.map(async (r) => [abs(r), await get(r)]));
        for (const [k, v] of all) m.set(k, v);
      },
      put: async (r, res) => void m.set(abs(r), await res.text()),
      match: async (r) => (m.has(abs(r).split('?')[0]) ? new Response(m.get(abs(r).split('?')[0])) : undefined),
    };
  };
  const match = async (r, o) => {
    for (const n of store.keys()) {
      const hit = await (await open(n)).match(r, o);
      if (hit) return hit;
    }
  };
  const on = {};
  const w = {
    caches: { open, match, keys: async () => [...store.keys()], delete: async (k) => store.delete(k) },
    URL, Response, Promise, Set,
    Request: class { constructor(u, o) { this.url = new URL(u, 'https://a/').href; Object.assign(this, o); } },
    location: { origin: 'https://a' },
    registration: { scope: 'https://a/' },
    addEventListener: (t, fn) => (on[t] = fn),
    skipWaiting() {},
    clients: { claim() {} },
    fetch: async (r) => new Response(await net(abs(r))),
  };
  w.self = w;
  vm.createContext(w);
  return {
    async install(build) {
      vm.runInContext('{' + read('public', 'sw.js').replace('__BUILD__', build) + '}', w);
      for (const t of ['install', 'activate']) {
        let p;
        on[t]({ waitUntil: (x) => (p = x) });
        await p;
      }
    },
    async get(url, mode = 'no-cors') {
      let p;
      on.fetch({ request: { method: 'GET', url: 'https://a/' + url, mode }, respondWith: (x) => (p = x) });
      return p ? (await p).text() : null;
    },
  };
}

test('გარსის ფაილები ერთი აწყობიდან მოდის: ახალი ვერსია ძველს ნაწილ-ნაწილ არ ერევა', async () => {
  let build = 'N';
  const sw = worker(async () => build);
  await sw.install('N');
  build = 'N+1'; // საიტზე ახალი ვერსია გამოვიდა
  const files = ['', 'index.html', 'src/domain.js', 'store.js?v=2', 'app/main.js'];
  for (const f of files) assert.equal(await sw.get(f), 'N', f || './');
  await sw.install('N+1');
  for (const f of files) assert.equal(await sw.get(f), 'N+1', f || './');
});

test('სუსტი ინტერნეტი: ნახევრად ჩამოსული ვერსია ძველს არ ცვლის; ოფლაინ გვერდი იხსნება; /api/ ქეშს სცდება', async () => {
  let net = async () => 'N';
  const sw = worker((u) => net(u));
  await sw.install('N');
  let n = 0;
  net = async () => {
    if (++n > 5) throw new Error('offline');
    return 'N+1';
  };
  await assert.rejects(sw.install('N+1'));
  net = async () => Promise.reject(new Error('offline'));
  const back = worker((u) => net(u));
  assert.equal(await sw.get('api/share?id=1'), null);
  net = async () => 'N';
  await back.install('N');
  net = async () => Promise.reject(new Error('offline'));
  assert.equal(await back.get('index.html', 'navigate'), 'N');
  assert.equal(await back.get('unknown-page', 'navigate'), 'N');
});
