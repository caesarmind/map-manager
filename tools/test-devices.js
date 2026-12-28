'use strict';

/*
 * რამდენიმე „მოწყობილობა“ ერთ Node-ში: ნამდვილი store.js + drive.js + sync.js + stand-store.js + reports-store.js,
 * ბრაუზერის ნაცვლად კი მეხსიერებაში აწყობილი IndexedDB და tools/fake-drive.js. იყენებს test/devices.test.js.
 */
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'src/dates.js',
  'src/kml-parse.js',
  'src/roles.js',
  'src/keys.js',
  'src/domain.js',
  'src/secure.js',
  'src/imagepack.js',
  'src/offers.js',
  'src/board.js',
  'src/stand.js',
  'src/reports.js',
  'public/store.js',
  'public/drive.js',
  'public/sync.js',
  'public/stand-store.js',
  'public/reports-store.js',
  'public/devices.js',
  'public/secure.js',
  'public/secure-files.js',
  'public/secure-pack.js',
  'public/compare.js',
];

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** მხოლოდ ის, რასაც store.js იყენებს: get / put / delete / getAll / getAllKeys / clear. */
function fakeIndexedDb() {
  const stores = {};
  const later = (value) => {
    const req = { result: value };
    setImmediate(() => req.onsuccess && req.onsuccess());
    return req;
  };
  const objectStore = (name) => {
    const s = stores[name];
    return {
      get: (k) => later(s.has(k) ? structuredClone(s.get(k)) : undefined),
      put: (v, k) => later((s.set(k, structuredClone(v)), k)),
      delete: (k) => later((s.delete(k), undefined)),
      getAllKeys: () => later([...s.keys()]),
      getAll: () => later([...s.values()]),
      clear: () => later((s.clear(), undefined)),
    };
  };
  const db = {
    objectStoreNames: { contains: (n) => !!stores[n] },
    createObjectStore: (n) => (stores[n] = new Map()),
    close() {},
    transaction() {
      const t = { objectStore };
      // როგორც ბრაუზერში: ჯერ მოთხოვნის onsuccess, მერე ტრანზაქციის oncomplete
      setImmediate(() => setImmediate(() => t.oncomplete && t.oncomplete()));
      return t;
    },
  };
  return {
    open() {
      const req = {};
      setImmediate(() => {
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        req.onsuccess();
      });
      return req;
    },
    deleteDatabase: () => ({}),
  };
}

function browser() {
  const w = {
    console, setTimeout, clearTimeout, setImmediate, setInterval: () => 0, clearInterval() {},
    URL: Object.assign(class extends URL {}, { createObjectURL: () => 'blob:x', revokeObjectURL() {} }),
    URLSearchParams, Request, Response, Blob, File, FormData, Headers, TextEncoder, TextDecoder, atob, btoa, structuredClone, crypto, performance, AbortController,
  };
  w.window = w.self = w;
  w.localStorage = fakeStorage();
  w.sessionStorage = fakeStorage();
  w.location = { hostname: 'app.example', search: '', href: 'https://app.example/', origin: 'https://app.example', pathname: '/' };
  w.addEventListener = () => {};
  w.document = { addEventListener() {}, createElement: () => ({}), head: { appendChild() {} }, visibilityState: 'visible' };
  w.navigator = {};
  w._t = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
  return w;
}

const run = (w, file) => vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), w, { filename: file });

/** ერთი მოწყობილობა. net = { fetch, initTokenClient, picker } — ყალბი Drive (world) ან ნამდვილი Google (tools/real-drive). */
async function makeDevice(net) {
  const w = browser();
  w.UBNEBI_GOOGLE = { clientId: '1-x', apiKey: 'k', appId: '1' };
  w.UBNEBI_MODE = 'local';
  w.indexedDB = fakeIndexedDb();
  w.fetch = net.fetch;
  w.google = { accounts: { oauth2: { initTokenClient: net.initTokenClient } }, picker: net.picker };
  w.Diag = { log() {} };
  vm.createContext(w);
  for (const f of FILES) run(w, f);
  await w.LocalStore.ready;
  await w.StandStore.ready;
  await w.ReportsStore.ready;
  await w.Drive.signIn('');
  w.api = (method, url, body) => w.LocalStore.request(method, url, body);
  w.join = async (id) => {
    await w.Drive.connect(id);
    w.Sync.configure(w.Drive.remote);
    return w.Sync.pull();
  };
  return w;
}

/** როგორც welcome.js → createOnDrive. */
async function create(w, name) {
  const snap = await w.LocalStore.sync.atomic(() => w.LocalStore.sync.snapshot());
  const data = w.Ubnebi.domain.forNewCongregation(snap.data, name);
  const stand = await w.StandStore.copy();
  const reports = await w.ReportsStore.copy();
  data.rev = 0;
  data.wid = w.Ubnebi.domain.makeCtx().uuid();
  data.wids = [data.wid];
  const folder = await w.Drive.createCongregation(name, data);
  await w.LocalStore.sync.atomic(() => w.LocalStore.sync.adoptCreated(data, folder.id));
  if (stand) await w.StandStore.adopt(stand);
  if (reports) await w.ReportsStore.adopt(reports);
  w.Sync.configure(w.Drive.remote);
  await w.Sync.push();
  return folder;
}

/** როლის მინიჭება და Drive-ზე წვდომა. preset — ჩაშენებული ნიმუშის id (მაგ. p-territory) ან editor / dispatcher. */
async function invite(owner, email, role) {
  const s = owner.LocalStore.data.settings;
  const p = owner.Ubnebi.domain.PRESET_ROLES.find((x) => x.id === role);
  const body = { roleOf: { ...s.roleOf, [email]: role } };
  if (p && !(s.roles || []).some((r) => r.id === role)) body.roles = [...(s.roles || []), { id: p.id, name: p.name, caps: p.caps }];
  await owner.api('PUT', '/api/settings', body);
  await owner.Sync.push();
  await owner.Drive.invite(email, 'writer', '');
}

/** ახალი ცარიელი Drive და მასზე მიბმული მოწყობილობები. */
function world() {
  const dw = browser();
  dw.fetch = () => Promise.reject(new Error('net'));
  vm.createContext(dw);
  run(dw, 'tools/fake-drive.js');
  const drive = dw.FakeDrive;

  // „ვინ არის შემოსული“ ყალბ Drive-ს ერთი აქვს: ერთდროული მოთხოვნები რიგრიგობით სრულდება, ავტორი რომ არ აირიოს
  let turn = Promise.resolve();
  const device = (email) =>
    makeDevice({
      fetch: (u, i) => {
        const res = turn.then(() => {
          drive.me = email;
          return dw.fetch(u, i);
        });
        turn = res.catch(() => {});
        return res;
      },
      initTokenClient: (o) => ({
        requestAccessToken: () => setTimeout(() => o.callback({ access_token: `fake-${email}`, expires_in: 3600, scope: o.scope }), 0),
      }),
      picker: dw.google.picker,
    });

  const files = () => [...drive.files.values()];
  return { drive, device, create, invite, files, file: (name) => files().find((f) => f.name === name) };
}

function form(fields) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

module.exports = { world, form, makeDevice, create, invite };
