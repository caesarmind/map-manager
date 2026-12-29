'use strict';

/**
 * სადემონსტრაციო რეჟიმი: საიტი ლოკალურად, „ყალბი Google“-ით — შესვლა, კრების შექმნა, მოწვევა, შეერთება.
 *   node tools/demo.js        (ან npm run demo)
 *
 * სამი მისამართი = სამი „მოწყობილობა“ (თითოს თავისი ბრაუზერის მეხსიერება), Drive კი ერთი, საერთო:
 *   http://localhost:3011 — მფლობელის კომპიუტერი
 *   http://localhost:3012 — მფლობელის ახალი ტელეფონი
 *   http://localhost:3013 — მოწვეულის ტელეფონი
 * Google-ის ფანჯრები (ანგარიშის არჩევა, თანხმობა, ფაილის არჩევა) და წერილები — იმიტაციაა (tools/demo-client.js).
 * მონაცემები მხოლოდ მეხსიერებაშია: სერვერის გაჩერებით ან „თავიდან დაწყებით“ ქრება.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const PORTS = [
  { port: 3011, label: 'მფლობელის კომპიუტერი' },
  { port: 3012, label: 'მფლობელის ახალი ტელეფონი' },
  { port: 3013, label: 'მოწვეულის ტელეფონი' },
];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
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

/* ---------- ყალბი Drive (tools/fake-drive.js) Node-ში — ერთი ყველა „მოწყობილობისთვის“ ---------- */
let drive = null;
let epoch = Date.now(); // „თავიდან დაწყებისას“ იცვლება — მოწყობილობები თავის მეხსიერებას შლიან
let mail = []; // { to, from, folder, message, role, at }
function loadDrive() {
  const win = { fetch: () => Promise.reject(new Error('fake-drive: გარე ქსელი არ არის')) };
  const store = new Map();
  const ctx = vm.createContext({
    window: win,
    sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    Blob, Response, Request, Headers, URL, TextEncoder, TextDecoder, btoa, atob, setTimeout, console,
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tools', 'fake-drive.js'), 'utf8'), ctx, { filename: 'fake-drive.js' });
  win.FakeDrive.listAccessible = false; // როგორც ნამდვილ Drive-ზე drive.file-ით
  drive = { FD: win.FakeDrive, fetch: win.fetch };
}
loadDrive();

const FOLDER = 'application/vnd.google-apps.folder';
const allPerms = (f) => {
  let out = [...f.permissions];
  for (const pid of f.parents || []) {
    const p = drive.FD.files.get(pid);
    if (p) out = out.concat(allPerms(p));
  }
  return out;
};
const canSee = (f, who) => f.ownerEmail === who || allPerms(f).some((p) => p.emailAddress === who);

/** Picker-ის ფანჯრისთვის: რას ხედავს ეს ადამიანი Drive-ში. */
function pickerList(who, view, parent, ids) {
  const idList = String(ids || '').split(',').filter(Boolean);
  return [...drive.FD.files.values()]
    .filter((f) => !f.trashed && canSee(f, who))
    .filter((f) => (view === 'ids' ? idList.includes(f.id) : view === 'folders' ? f.mimeType === FOLDER : f.mimeType !== FOLDER && (!parent || (f.parents || []).includes(parent))))
    .map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, owner: f.ownerEmail, shared: f.ownerEmail !== who }));
}

let queue = Promise.resolve();
function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

async function handleGapi(req, res, rest) {
  const body = await readBody(req);
  const auth = req.headers.authorization || '';
  const who = (/^Bearer fake-(.+)-\d+$/.exec(auth) || [])[1] || null;
  const url = `https://www.googleapis.com${rest}`;
  const run = queue.then(async () => {
    if (who) drive.FD.me = who;
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!['host', 'connection', 'content-length'].includes(k)) headers[k] = v;
    const init = { method: req.method, headers };
    if (body.length && !['GET', 'HEAD'].includes(req.method)) init.body = body;
    // მოწვევის „წერილი“ — დემოს საფოსტო ყუთში
    const pm = /^\/drive\/v3\/files\/([^/?]+)\/permissions\?/.exec(rest);
    const r = await drive.fetch(url, init);
    if (pm && req.method === 'POST' && r.ok && /sendNotificationEmail=true/.test(rest)) {
      const p = JSON.parse(body.toString('utf8'));
      const f = drive.FD.files.get(pm[1]);
      const q = new URL(url).searchParams;
      mail.push({ to: p.emailAddress, from: who, folder: f ? f.name : '', message: q.get('emailMessage') || '', role: p.role, at: new Date().toISOString() });
    }
    return r;
  });
  queue = run.catch(() => {});
  try {
    const r = await run;
    const out = {};
    r.headers.forEach((v, k) => (out[k] = v));
    // ატვირთვის სესიის მისამართი — ისევ ჩვენზე
    if (out.location) out.location = out.location.replace('https://www.googleapis.com', '/__gapi');
    res.writeHead(r.status, out);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: e.message } }));
  }
}

function sendJson(res, obj) {
  res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function configJs(port) {
  const me = PORTS.find((p) => p.port === port);
  const devices = PORTS.map((p) => ({ url: `http://localhost:${p.port}/`, label: p.label, current: p.port === port }));
  return `window.UBNEBI_MODE = 'local';
window.UBNEBI_GOOGLE = { clientId: '000000000000-demo.apps.googleusercontent.com', apiKey: 'demo', appId: '000000000000' };
window.UBNEBI_DEMO = ${JSON.stringify({ epoch, device: me.label, devices })};
${fs.readFileSync(path.join(__dirname, 'demo-client.js'), 'utf8')}`;
}

function handler(port) {
  return async (req, res) => {
    const full = req.url;
    const url = decodeURIComponent(full.split('?')[0]);
    if (url.startsWith('/__gapi/')) return handleGapi(req, res, full.slice('/__gapi'.length));
    if (url === '/__demo/picker') {
      const q = new URL(full, 'http://x').searchParams;
      return sendJson(res, pickerList(q.get('who'), q.get('view'), q.get('parent'), q.get('ids')));
    }
    if (url === '/__demo/mail') {
      const who = new URL(full, 'http://x').searchParams.get('who');
      return sendJson(res, mail.filter((m) => m.to === who).reverse());
    }
    if (url === '/__demo/reset' && req.method === 'POST') {
      loadDrive();
      mail = [];
      epoch = Date.now();
      return sendJson(res, { epoch });
    }
    if (url === '/config.js') {
      res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
      return res.end(configJs(port));
    }
    if (url === '/sw.js') {
      res.writeHead(404);
      return res.end();
    }
    let file;
    const v = /^\/vendor\/([^/]+)\/(.+)$/.exec(url);
    if (v && VENDOR[v[1]]) file = path.join(ROOT, 'node_modules', VENDOR[v[1]], v[2]);
    else if (url.startsWith('/src/')) file = path.join(ROOT, url);
    else file = path.join(ROOT, 'public', url.endsWith('/') ? url + 'index.html' : url);
    if (!file.startsWith(ROOT)) {
      res.writeHead(403);
      return res.end();
    }
    fs.readFile(file, (err, buf) => {
      if (err) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  };
}

for (const { port, label } of PORTS) {
  http.createServer(handler(port)).listen(port, 'localhost', () => console.log(`${label}: http://localhost:${port}/`));
}
