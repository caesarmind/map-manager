'use strict';

/* =========================================================
   Google Drive-ის სინქრონიზაციის ტესტების გარემო:
   - აპი ბრაუზერულ რეჟიმში (public/ + src/ + vendor/, service worker-ის გარეშე);
   - „ყალბი Drive“ (tools/fake-drive.js) Node-ში — ერთი საცავი ყველა „ადამიანისთვის“;
   - თითო ადამიანი = ცალკე ბრაუზერის პროფილი (საკუთარი IndexedDB), Google-ის შესვლა და Picker — იმიტაცია.
   ========================================================= */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const vm = require('vm');
const { launchBrowser, freePort, waitHttp, rmTmp, ROOT } = require('./harness');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const VENDOR = {
  leaflet: 'leaflet/dist',
  'leaflet-rotate': 'leaflet-rotate/dist',
  geoman: '@geoman-io/leaflet-geoman-free/dist',
  qrcode: 'qrcode-generator/dist',
  fonts: '@fontsource/noto-sans-georgian/files',
};

/** აპის სტატიკური სერვერი ბრაუზერულ რეჟიმში (config.js — local, SW გამორთული). */
function serveApp(port, shareApi, pushApi) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/api/share' && shareApi) return shareApi(req, res);
    if (url === '/api/push' && pushApi) return pushApi(req, res);
    if (url === '/config.js') {
      res.writeHead(200, { 'Content-Type': TYPES['.js'] });
      return res.end("window.UBNEBI_MODE = 'local';\n");
    }
    let file;
    const v = /^\/vendor\/([^/]+)\/(.+)$/.exec(url);
    if (v && VENDOR[v[1]]) file = path.join(ROOT, 'node_modules', VENDOR[v[1]], v[2]);
    else if (url.startsWith('/src/')) file = path.join(ROOT, url);
    else file = path.join(ROOT, 'public', url === '/' ? 'index.html' : url);
    fs.readFile(file, (err, buf) => {
      if (err) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)));
}

/** tools/fake-drive.js Node-ში: { FD, handle(url, init) → Response }. */
function loadFakeDrive() {
  const store = new Map();
  const win = {
    fetch: () => Promise.reject(new Error('fake-drive: გარე ქსელი არ არის')),
  };
  const ctx = vm.createContext({
    window: win,
    sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    Blob,
    Response,
    Request,
    Headers,
    URL,
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    setTimeout,
    console,
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tools', 'fake-drive.js'), 'utf8'), ctx, { filename: 'fake-drive.js' });
  return { FD: win.FakeDrive, fetch: win.fetch };
}

/** GIS + Picker-ის იმიტაცია გვერდზე: ტოკენი „fake-<email>-…“, Picker იღებს window.__picks რიგიდან. */
function personScript(email) {
  return `(() => {
  localStorage.setItem('ubnebi.google', JSON.stringify({ clientId: '123456-e2e.apps.googleusercontent.com', apiKey: 'e2e-key' }));
  window.__picks = [];
  window.__pickerOpened = 0;
  window.__revoked = 0;
  window.__persistCalled = 0;
  window.__loginAs = null;
  window.__autoPushOff = window.__autoPullOff = true;
  window.__tokenRequests = [];
  if (navigator.storage) {
    navigator.storage.persisted = () => Promise.resolve(false);
    navigator.storage.persist = () => { window.__persistCalled++; return Promise.resolve(true); };
  }
  const chain = (o, names) => { for (const n of names) o[n] = function () { return this; }; return o; };
  window.google = {
    accounts: { oauth2: {
      initTokenClient: (o) => ({
        requestAccessToken: (req) => {
          const who = window.__loginAs || '${email}';
          window.__tokenRequests.push({ initHint: o.hint || '', reqHint: (req && req.hint) || '', prompt: (req && req.prompt) || '' });
          // დაწკაპუნების გარეშე (ფონური მოთხოვნა) ბრაუზერი Google-ის ფანჯარას ბლოკავს — ტესტი ამას __popupBlocked-ით რთავს
          if (window.__popupBlocked) return setTimeout(() => o.error_callback && o.error_callback({ type: 'popup_failed_to_open' }), 0);
          // Google არც პასუხს აბრუნებს, არც შეცდომას (ფანჯარა სადღაც გაიხსნა და ასე დარჩა)
          if (window.__tokenMute) return;
          setTimeout(() => o.callback({ access_token: 'fake-' + who + '-' + Date.now(), expires_in: 3600, scope: o.scope }), 0);
        },
      }),
      revoke: () => { window.__revoked++; },
    } },
    picker: {
      ViewId: { FOLDERS: 'folders', DOCS: 'docs' },
      Action: { PICKED: 'picked', CANCEL: 'cancel' },
      Feature: { MULTISELECT_ENABLED: 'multiselect' },
      DocsView: class { constructor() { chain(this, ['setOwnedByMe', 'setIncludeFolders', 'setSelectFolderEnabled', 'setParent', 'setFileIds', 'setMimeTypes']); } },
      PickerBuilder: class {
        constructor() { chain(this, ['setDeveloperKey', 'setAppId', 'enableFeature', 'addView']); }
        setTitle(t) { (window.__pickerTitles = window.__pickerTitles || []).push(t); return this; }
        setOAuthToken(t) { this.token = t; return this; }
        setCallback(cb) { this.cb = cb; return this; }
        build() {
          return { setVisible: () => setTimeout(async () => {
            window.__pickerOpened++;
            const next = window.__picks.shift();
            // არჩევა ანგარიშს აძლევს წვდომას (drive.file) — იმავე ადამიანის სხვა მოწყობილობაზეც
            if (next) await fetch('https://www.googleapis.com/__picked?ids=' + [].concat(next).map((d) => d.id).join(','), { headers: { Authorization: 'Bearer ' + this.token } }).catch(() => {});
            this.cb(next ? { action: 'picked', docs: Array.isArray(next) ? next : [next] } : { action: 'cancel' });
          }, 0) };
        }
      },
    },
  };
})();`;
}

const header = (h, name) => {
  const k = Object.keys(h || {}).find((x) => x.toLowerCase() === name.toLowerCase());
  return k ? h[k] : undefined;
};

async function startDrive() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ubnebi-drive-e2e-'));
  const browser = await launchBrowser(tmp);
  if (!browser) {
    rmTmp(tmp);
    return { skip: 'Chrome/Edge ვერ მოიძებნა (CHROME_PATH)' };
  }
  const port = await freePort();
  const shareMod = require(path.join(ROOT, 'api', 'share.js'));
  const shareClock = { offset: 0 };
  const shareApi = shareMod.createHandler(shareMod.memoryKv(() => Date.now() + shareClock.offset), { now: () => Date.now() + shareClock.offset });
  // პუში ნამდვილ სერვისს არ ეგზავნება: pushed-ში იწერება, ვის რა მივიდოდა
  const pushed = [];
  const pushApi = require(path.join(ROOT, 'api', 'push.js')).createHandler(shareMod.memoryKv(), { deliver: async (sub, body) => void pushed.push({ to: sub.endpoint.split('/').pop(), ...JSON.parse(body) }) });
  const server = await serveApp(port, shareApi, pushApi);
  const base = `http://127.0.0.1:${port}`;
  await waitHttp(`${base}/config.js`);

  const drive = loadFakeDrive();
  const { FD } = drive;
  FD.listAccessible = false; // როგორც ნამდვილ Drive-ზე drive.file-ით: მოწვეულს საქაღალდის შიგთავსი არ უჩანს
  const hooks = { gate: null, fail: null }; // ტესტებისთვის: მოთხოვნის შეჩერება / ჩაგდება
  let queue = Promise.resolve();
  const granted = new Set(); // „ელფოსტა ფაილი“: რა აირჩია ან ჰქონდა თავისი
  /** drive.file: მოწვეულს db.json და images.pack id-ითაც არ უჩანს, სანამ Picker-ით არ აირჩევს. */
  function unpicked(who, url, method) {
    const m = /\/drive\/v3\/files\/([^/?]+)\?/.exec(url);
    const f = m && method === 'GET' && FD.files.get(m[1]);
    if (!f || !who || !['db.json', 'images.pack'].includes(f.name)) return false;
    if (f.ownerEmail === who) granted.add(`${who} ${f.id}`);
    return !granted.has(`${who} ${f.id}`);
  }

  async function driveRoute(url, req) {
    if (!/^https:\/\/www\.googleapis\.com\//.test(url)) return null;
    const cors = { 'Access-Control-Expose-Headers': 'Location, Content-Range', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE', 'Access-Control-Allow-Headers': '*' };
    if (req.method === 'OPTIONS') return { status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': header(req.headers, 'Access-Control-Request-Headers') || '*' } };
    const auth = header(req.headers, 'Authorization') || '';
    const who = (/^Bearer fake-(.+)-\d+$/.exec(auth) || [])[1] || null;
    const info = { url, method: req.method, who, range: header(req.headers, 'Range') };
    if (url.includes('/__picked?')) {
      for (const id of new URL(url).searchParams.get('ids').split(',')) {
        granted.add(`${who} ${id}`);
        // არჩეული ფაილი აპის ძებნაშიც ჩნდება
        queue = queue.then(() => ((FD.me = who || ''), drive.fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=id`, { method: 'GET', headers: { Authorization: auth } }))).catch(() => {});
      }
      await queue;
      return { status: 204, headers: cors };
    }
    const failed = (hooks.fail && hooks.fail(info)) || (unpicked(who, url, req.method) && 404); // true → 500, რიცხვი → ეს სტატუსი
    if (failed) return { status: typeof failed === 'number' ? failed : 500, headers: { 'Content-Type': 'application/json' }, body: Buffer.from('{"error":{"message":"e2e: ხელოვნური შეცდომა"}}').toString('base64') };
    if (hooks.gate) await hooks.gate(info);

    let body;
    if (req.postDataEntries && req.postDataEntries.length) body = Buffer.concat(req.postDataEntries.map((e) => Buffer.from(e.bytes || '', 'base64')));
    else if (req.postData !== undefined) body = Buffer.from(req.postData, 'utf8');
    const headers = { ...req.headers };
    // მომხმარებელი ერთ საცავში იცვლება — მოთხოვნები სათითაოდ
    const run = queue.then(async () => {
      FD.me = who || ''; // შესვლის გარეშე (view.html, API გასაღებით) — ანონიმური
      const init = { method: req.method, headers };
      if (body && !['GET', 'HEAD'].includes(req.method)) init.body = body;
      const res = await drive.fetch(url, init);
      const buf = Buffer.from(await res.arrayBuffer());
      const out = {};
      res.headers.forEach((v, k) => (out[k] = v));
      return { status: res.status, headers: { ...out, ...cors }, body: buf.toString('base64') };
    });
    queue = run.catch(() => {});
    return run;
  }

  const pages = [];
  /** ახალი „ადამიანი“ — ცალკე პროფილი; გვერდი იხსნება აპის მთავარზე. */
  async function person(email) {
    const page = await browser.newPage({ isolated: true, route: driveRoute });
    page.email = email;
    await page.addInitScript(personScript(email));
    await page.goto(`${base}/`);
    await page.waitFor(`window.LocalStore && window.Drive && document.querySelector('#syncBar') && !document.querySelector('#syncBar').hidden`, { message: `${email}: აპი ჩაიტვირთა` });
    pages.push(page);
    return page;
  }

  /** იმავე ადამიანის მეორე ჩანართი — იგივე პროფილი (IndexedDB, localStorage), ცალკე გვერდი. */
  async function tab(of) {
    const page = await browser.newPage({ sameProfileAs: of, route: driveRoute });
    page.email = of.email;
    await page.addInitScript(personScript(of.email));
    await page.goto(`${base}/`);
    await page.waitFor(`window.LocalStore && window.Drive && document.querySelector('#syncBar') && !document.querySelector('#syncBar').hidden`, { message: `${of.email}: მეორე ჩანართი ჩაიტვირთა` });
    pages.push(page);
    return page;
  }

  // Drive-ის შიგთავსი Node-იდან (შემოწმებისთვის)
  const files = () => [...FD.files.values()];
  const byName = (name) => files().filter((f) => f.name === name && !f.trashed);
  const folder = () => files().find((f) => f.mimeType === 'application/vnd.google-apps.folder' && !(f.appProperties && f.appProperties.ubnebi === 'backups'));
  const readJson = async (f) => JSON.parse(await f.content.text());
  const doc = (f) => ({ id: f.id, name: f.name, mimeType: f.mimeType });

  async function stop() {
    await browser.close();
    server.close();
    rmTmp(tmp);
  }

  return { base, FD, hooks, person, tab, files, byName, folder, readJson, doc, stop, shareClock, pushed, browser, driveRoute };
}

module.exports = { startDrive, personScript };
