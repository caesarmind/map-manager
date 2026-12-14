'use strict';

/* კრებების აღრიცხვა: public/registry.js (რას და როდის აგზავნის) და docs/registry/Code.gs (ცხრილში ჩაწერა). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

/* ---------- კლიენტი ---------- */
function client({ url = 'https://script.google.com/macros/s/X/exec', host = 'ubnebi.vercel.app', folder, settings, mode = 'local' } = {}) {
  const sent = [];
  const store = new Map();
  const window = {
    UBNEBI_MODE: mode,
    UBNEBI_VERSION: '20261214',
    Drive: { state: { folder: folder === undefined ? { id: 'folderA', name: 'უბნები — ზუგდიდი' } : folder } },
    LocalStore: { data: { settings: settings || {} } },
  };
  // ბრაუზერში window = გლობალური ობიექტი (Drive, LocalStore პირდაპირ ჩანს)
  const ctx = vm.createContext(Object.assign(window, {
    location: { hostname: host },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    fetch: async (u, init) => sent.push({ url: u, init, body: JSON.parse(init.body) }),
    crypto: globalThis.crypto,
    TextEncoder,
  }));
  window.window = window;
  let src = fs.readFileSync(path.join(ROOT, 'public', 'registry.js'), 'utf8');
  src = src.replace("const REGISTRY_URL = '';", `const REGISTRY_URL = ${JSON.stringify(url)};`);
  vm.runInContext(src, ctx);
  return { Registry: window.Registry, window, sent, store };
}

test('აგზავნის მხოლოდ კოდს, სახელს და ვერსიას — no-cors, text/plain', async () => {
  const c = client({ settings: { congregationName: 'ზუგდიდი სამხრეთი' } });
  assert.equal(await c.Registry.ping(), true);
  assert.equal(c.sent.length, 1);
  const { url, init, body } = c.sent[0];
  assert.equal(url, 'https://script.google.com/macros/s/X/exec');
  assert.equal(init.mode, 'no-cors');
  assert.match(init.headers['Content-Type'], /^text\/plain/);
  assert.deepEqual(Object.keys(body).sort(), ['id', 'name', 'version']);
  assert.equal(body.name, 'ზუგდიდი სამხრეთი');
  assert.match(body.id, /^[0-9a-f]{16}$/);
  assert.ok(!JSON.stringify(body).includes('folderA'), 'საქაღალდის id არ იგზავნება');
});

test('კოდი ერთი კრებისთვის ყველა მოწყობილობაზე ერთნაირია, სხვა კრებისთვის — სხვა', async () => {
  const a = await client().Registry.idOf('folderA');
  const a2 = await client().Registry.idOf('folderA');
  const b = await client().Registry.idOf('folderB');
  assert.equal(a, a2);
  assert.notEqual(a, b);
});

test('სახელი პარამეტრებიდან, თუ არა — საქაღალდის სახელიდან („უბნები — “ მოშორებით)', async () => {
  const c = client();
  await c.Registry.ping();
  assert.equal(c.sent[0].body.name, 'ზუგდიდი');
});

test('დღეში ერთხელ; სახელის შეცვლისას — მაშინვე', async () => {
  const c = client({ settings: { congregationName: 'ა' } });
  assert.equal(await c.Registry.ping(), true);
  assert.equal(await c.Registry.ping(), false);
  c.window.LocalStore.data.settings.congregationName = 'ბ';
  assert.equal(await c.Registry.ping(), true);
  // დღე გავიდა
  const log = JSON.parse(c.store.get('ubnebi.registry'));
  for (const k of Object.keys(log)) log[k].at -= 86400000 + 1000;
  c.store.set('ubnebi.registry', JSON.stringify(log));
  assert.equal(await c.Registry.ping(), true);
  assert.equal(c.sent.length, 3);
});

test('არაფერი იგზავნება: URL-ის გარეშე, localhost-ზე, სერვერულ რეჟიმში, კრების გარეშე', async () => {
  for (const opts of [{ url: '' }, { host: 'localhost' }, { host: '127.0.0.1' }, { mode: 'server' }, { folder: null }]) {
    const c = client(opts);
    assert.equal(await c.Registry.ping(), false, JSON.stringify(opts));
    assert.equal(c.sent.length, 0);
  }
});

test('ქსელის შეცდომა აპს არ აფერხებს და გაგზავნილად არ ითვლება', async () => {
  const c = client();
  const w = { Drive: c.window.Drive, LocalStore: c.window.LocalStore };
  w.window = w;
  const ctx = vm.createContext(Object.assign(w, {
    location: { hostname: 'ubnebi.vercel.app' },
    localStorage: { getItem: () => null, setItem: () => assert.fail('ჩავარდნილი გაგზავნა არ უნდა ჩაიწეროს') },
    fetch: async () => {
      throw new Error('offline');
    },
    crypto: globalThis.crypto,
    TextEncoder,
  }));
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public', 'registry.js'), 'utf8').replace("const REGISTRY_URL = '';", "const REGISTRY_URL = 'https://x/exec';"), ctx);
  assert.equal(await w.Registry.ping(), false);
});

/* ---------- Apps Script (Code.gs) ფეიკ ცხრილზე ---------- */
function sheetsEnv() {
  const sheets = new Map();
  const makeSheet = (name) => {
    const cells = []; // [row][col], 1-based → 0-based
    const sheet = {
      name,
      cells,
      getLastRow: () => cells.length,
      appendRow: (row) => cells.push([...row]),
      setFrozenRows() {},
      getRange(r, c, nr = 1, nc = 1) {
        if (typeof r === 'string') return { setValues() { return this; }, setFontWeight() { return this; } };
        return {
          getValue: () => (cells[r - 1] || [])[c - 1],
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (cells[r - 1 + i] || [])[c - 1 + j])),
          setValues(vals) {
            vals.forEach((row, i) => row.forEach((v, j) => {
              cells[r - 1 + i] = cells[r - 1 + i] || [];
              cells[r - 1 + i][c - 1 + j] = v;
            }));
            return this;
          },
          setFontWeight() {
            return this;
          },
        };
      },
    };
    sheets.set(name, sheet);
    return sheet;
  };
  const book = {
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => makeSheet(n),
    getSpreadsheetTimeZone: () => 'Asia/Tbilisi',
  };
  const ctx = vm.createContext({
    SpreadsheetApp: { getActive: () => book },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { createTextOutput: (t) => t },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
    Date,
    JSON,
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'registry', 'Code.gs'), 'utf8'), ctx);
  const post = (body) => ctx.doPost({ postData: { contents: JSON.stringify(body) } });
  return { ctx, sheets, post };
}

test('Code.gs: ახალი კრება — ახალი სტრიქონი; იგივე კოდი — სტრიქონი ახლდება, დუბლიკატი არ ჩნდება', () => {
  const env = sheetsEnv();
  assert.equal(env.post({ id: 'a'.repeat(16), name: 'x' }), 'run setup()');
  env.ctx.setup();
  assert.equal(env.post({ id: 'a'.repeat(16), name: 'ზუგდიდი', version: 'v1' }), 'ok');
  assert.equal(env.post({ id: 'b'.repeat(16), name: 'ფოთი' }), 'ok');
  assert.equal(env.post({ id: 'a'.repeat(16), name: 'ზუგდიდი სამხრეთი', version: 'v2' }), 'ok');
  const rows = env.sheets.get('კრებები').cells.slice(1);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][1], 'ზუგდიდი სამხრეთი');
  assert.equal(rows[0][5], 'v2');
  assert.equal(rows[0][4], 1, 'იმავე დღეს აქტიური დღეები არ იზრდება');
});

test('Code.gs: ცუდი შემავალი უარყოფილია; ფორმულა ტექსტად ინახება', () => {
  const env = sheetsEnv();
  env.ctx.setup();
  assert.equal(env.post({ id: 'not-hex', name: 'x' }), 'bad id');
  assert.equal(env.post({ id: 'c'.repeat(16), name: '  ' }), 'no name');
  assert.equal(env.ctx.doPost({ postData: { contents: '{bad' } }), 'bad json');
  assert.equal(env.post({ id: 'c'.repeat(16), name: '=IMPORTXML("http://evil","//a")' }), 'ok');
  const row = env.sheets.get('კრებები').cells[1];
  assert.ok(row[1].startsWith("'="), 'ფორმულა არ სრულდება');
});
