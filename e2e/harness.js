'use strict';

/* =========================================================
   use-case ტესტების გარემო: headless Chrome (CDP, დამოკიდებულებების გარეშე), დროებითი მონაცემები.
   ინტერნეტი არ სჭირდება — რუკის ფილებს ნაცრისფერი PNG ცვლის, Overpass-ს — გზების ფიქსტურა,
   Google Drive-ს — tools/fake-drive.js (Node-ში, ყველა „ადამიანისთვის“ საერთო).
   ბრაუზერი: CHROME_PATH, თორემ Chrome / Edge / Playwright-ის Chromium.
   ========================================================= */
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const domain = require('../src/domain');

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- ბრაუზერის პოვნა ---------- */
function findBrowser() {
  const cands = [process.env.CHROME_PATH];
  const pf = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  for (const base of pf) {
    cands.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    cands.push(path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  }
  cands.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  const pw = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'ms-playwright');
  if (pw && fs.existsSync(pw)) {
    for (const d of fs.readdirSync(pw).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()) {
      cands.push(path.join(pw, d, 'chrome-win', 'chrome.exe'), path.join(pw, d, 'chrome-win64', 'chrome.exe'));
    }
  }
  return cands.find((p) => p && fs.existsSync(p)) || null;
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });

async function waitHttp(url, log) {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch (e) {
      /* ჯერ არ უსმენს */
    }
    if (i > 100) throw new Error(`${url} არ ჩაირთო:\n${log ? log() : ''}`);
    await sleep(100);
  }
}

/* ---------- საწყისი მონაცემები (ბარათის ტესტები) ---------- */
// ზუგდიდი: მართკუთხა უბნები (~250×170 მ); №2-ს ბარათი ჩარჩოთი უკვე აქვს
const rect = (lng0, lat0, lng1, lat1) => ({
  type: 'Polygon',
  coordinates: [[[lng0, lat0], [lng1, lat0], [lng1, lat1], [lng0, lat1], [lng0, lat0]]],
});
const FRAME = { lat: 42.5098, lng: 41.8705, zoom: 18.6, bearing: 0 };

function seedData(dir) {
  const ctx = domain.makeCtx({ user: 'e2e@example.com' });
  const data = domain.normalize(null);
  const t1 = domain.territories.create(data, { number: '1', name: 'ცენტრი', geometry: rect(41.869, 42.509, 41.872, 42.5105) }, ctx);
  const t2 = domain.territories.create(data, { number: '2', name: 'რუსთაველი', geometry: rect(41.869, 42.509, 41.872, 42.5105) }, ctx);
  const t3 = domain.territories.create(data, { number: '3', name: 'საზღვრის გარეშე' }, ctx);
  domain.cards.put(data, t2.id, { frame: FRAME, locality: 'ზუგდიდი', overlays: [] }, ctx);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(data, null, 2));
  return { t1: t1.id, t2: t2.id, t3: t3.id };
}

/** ბარათის პიქსელი (რუკის არე, 1748×1012, bearing 0) → [lng, lat] — Web Mercator, იგივე, რაც CardModel.fromCard. */
function cardToLngLat(frame, x, y) {
  const MAP_W = 1748;
  const MAP_H = 1012;
  const size = 256 * Math.pow(2, frame.zoom);
  const s = Math.sin((frame.lat * Math.PI) / 180);
  const cx = ((frame.lng + 180) / 360) * size;
  const cy = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size;
  const px = cx + (x - MAP_W / 2);
  const py = cy + (y - MAP_H / 2);
  const lng = (px / size) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * py) / size;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [lng, lat];
}

/* ---------- ქსელის შემცვლელები ---------- */
const GRAY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mPY/v8/AAXsAvZx1fz6AAAAAElFTkSuQmCC';

/** Overpass-ის პასუხი: მოთხოვნილ bbox-ში ორი ჰორიზონტალური და ერთი ვერტიკალური ქუჩა + ბილიკი. */
function overpassFixture(postData) {
  const q = decodeURIComponent(String(postData || '').replace(/^data=/, '').replace(/\+/g, ' '));
  const m = q.match(/\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)/);
  if (!m || !/highway/.test(q)) return { elements: [] };
  const [s, w, n, e] = m.slice(1).map(Number);
  const lat = (f) => s + (n - s) * f;
  const lng = (f) => w + (e - w) * f;
  const way = (id, highway, name, pts) => ({
    type: 'way',
    id,
    tags: name ? { highway, name } : { highway },
    geometry: pts.map(([fx, fy]) => ({ lat: lat(fy), lon: lng(fx) })),
  });
  return {
    elements: [
      way(101, 'residential', 'რუსთაველის ქუჩა', [[-0.1, 0.35], [0.5, 0.35], [1.1, 0.35]]),
      way(102, 'residential', 'ჭავჭავაძის ქუჩა', [[-0.1, 0.65], [1.1, 0.65]]),
      way(103, 'tertiary', 'გამსახურდიას გამზირი', [[0.5, -0.1], [0.5, 1.1]]),
      way(104, 'track', '', [[0.2, 0.1], [0.3, 0.9]]),
    ],
  };
}

/* ---------- CDP: ბრაუზერი და გვერდები (sessionId-ით, ერთ WebSocket-ზე) ---------- */
class Browser {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.sessions = new Map(); // sessionId → Page
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} ${msg.error.data || ''}`));
        else resolve(msg.result);
      } else if (msg.method && msg.sessionId && this.sessions.has(msg.sessionId)) {
        this.sessions.get(msg.sessionId).dispatch(msg.method, msg.params);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  /**
   * ახალი გვერდი. isolated — ცალკე ბრაუზერის პროფილი (საკუთარი IndexedDB/localStorage: სხვა „ადამიანი“).
   * route(url, request) → { status, headers, body(base64) } ან null (null — ფილა, Overpass ან უარი).
   */
  async newPage({ isolated = false, route = null, sameProfileAs = null } = {}) {
    let browserContextId = sameProfileAs ? sameProfileAs.browserContextId : undefined;
    if (isolated && !sameProfileAs) ({ browserContextId } = await this.send('Target.createBrowserContext', { disposeOnDetach: true }));
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', ...(browserContextId ? { browserContextId } : {}) });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, sessionId);
    page.browserContextId = browserContextId;
    page.targetId = targetId;
    this.sessions.set(sessionId, page);
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Network.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    page.on('Runtime.exceptionThrown', (p) => page.consoleErrors.push(p.exceptionDetails.exception ? p.exceptionDetails.exception.description : p.exceptionDetails.text));
    page.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') page.consoleErrors.push(p.args.map((a) => a.value || a.description).join(' '));
    });
    page.on('Page.javascriptDialogOpening', () => page.send('Page.handleJavaScriptDialog', { accept: true }));

    // გარე ქსელი: ფილები → ნაცრისფერი PNG, Overpass → ფიქსტურა, route → სხვა (Drive), დანარჩენი — უარი
    await page.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
    page.on('Fetch.requestPaused', async (p) => {
      const url = p.request.url;
      page.requests.push(`${p.request.method} ${url}`);
      const cors = [{ name: 'Access-Control-Allow-Origin', value: '*' }];
      try {
        let res = null;
        if (route) res = await route(url, p.request, page, p);
        if (!res && /overpass/.test(url)) res = { status: 200, headers: { 'Content-Type': 'application/json' }, body: Buffer.from(JSON.stringify(overpassFixture(p.request.postData))).toString('base64') };
        if (!res && /tile|\/vt\/|tiles\?|arcgisonline|\.png/.test(url)) res = { status: 200, headers: { 'Content-Type': 'image/png' }, body: GRAY_PNG };
        if (!res) return await page.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' });
        const headers = [...cors, ...Object.entries(res.headers || {}).map(([name, value]) => ({ name, value: String(value) }))];
        await page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: res.status, responseHeaders: headers, body: res.body || '' });
      } catch (e) {
        page.routeErrors.push(`${url}: ${e.message}`);
        try {
          await page.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Failed' });
        } catch (e2) {
          /* გვერდი უკვე წავიდა */
        }
      }
    });
    return page;
  }
}

class Page {
  constructor(browser, sessionId) {
    this.browser = browser;
    this.sessionId = sessionId;
    this.handlers = new Map();
    this.consoleErrors = [];
    this.routeErrors = [];
    this.requests = [];
  }
  send(method, params = {}) {
    return this.browser.send(method, params, this.sessionId);
  }
  dispatch(method, params) {
    for (const h of this.handlers.get(method) || []) h(params);
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  off(method, fn) {
    this.handlers.set(method, (this.handlers.get(method) || []).filter((h) => h !== fn));
  }

  /** გამოსახულება გვერდზე (await-ით); შედეგი — JSON-ად. */
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error(`page: ${(d.exception && d.exception.description) || d.text}`);
    }
    return r.result.value;
  }
  async waitFor(expr, { timeout = 10000, message } = {}) {
    const t0 = Date.now();
    let last;
    while (Date.now() - t0 < timeout) {
      try {
        last = await this.eval(expr);
        if (last) return last;
      } catch (e) {
        last = e.message;
      }
      await sleep(100);
    }
    throw new Error(`დრო ამოიწურა: ${message || expr} (ბოლო: ${JSON.stringify(last)})`);
  }
  async goto(url) {
    const loaded = new Promise((r) => {
      const fn = () => {
        this.off('Page.loadEventFired', fn);
        r();
      };
      this.on('Page.loadEventFired', fn);
    });
    await this.send('Page.navigate', { url });
    await loaded;
  }
  /** სკრიპტი, რომელიც ყოველი ჩატვირთვისას გვერდის სკრიპტებზე ადრე სრულდება. */
  addInitScript(source) {
    return this.send('Page.addScriptToEvaluateOnNewDocument', { source });
  }

  /* --- თაგვი და კლავიატურა: ნამდვილი (trusted) მოვლენები --- */
  static mods(m = {}) {
    return (m.alt ? 1 : 0) | (m.ctrl ? 2 : 0) | (m.meta ? 4 : 0) | (m.shift ? 8 : 0);
  }
  mouse(type, x, y, m = {}, extra = {}) {
    return this.send('Input.dispatchMouseEvent', { type, x, y, modifiers: Page.mods(m), button: 'left', ...extra });
  }
  async click(x, y, m = {}) {
    await this.mouse('mouseMoved', x, y, m, { button: 'none' });
    await this.mouse('mousePressed', x, y, m, { clickCount: 1, buttons: 1 });
    await this.mouse('mouseReleased', x, y, m, { clickCount: 1, buttons: 0 });
    await sleep(60);
  }
  async rightClick(x, y) {
    await this.mouse('mousePressed', x, y, {}, { button: 'right', clickCount: 1, buttons: 2 });
    await this.mouse('mouseReleased', x, y, {}, { button: 'right', clickCount: 1, buttons: 0 });
    await sleep(60);
  }
  async drag(x0, y0, x1, y1, m = {}, steps = 8) {
    await this.mouse('mouseMoved', x0, y0, m, { button: 'none' });
    await this.mouse('mousePressed', x0, y0, m, { clickCount: 1, buttons: 1 });
    for (let i = 1; i <= steps; i++) {
      await this.mouse('mouseMoved', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, m, { buttons: 1 });
      await sleep(16);
    }
    await this.mouse('mouseReleased', x1, y1, m, { clickCount: 1, buttons: 0 });
    await sleep(120);
  }
  /** მრუდი ხაზით გადათრევა (ფანქარი): pts — [[x,y]…]. */
  async stroke(pts, m = {}) {
    const [x0, y0] = pts[0];
    await this.mouse('mouseMoved', x0, y0, m, { button: 'none' });
    await this.mouse('mousePressed', x0, y0, m, { clickCount: 1, buttons: 1 });
    for (const [x, y] of pts.slice(1)) {
      await this.mouse('mouseMoved', x, y, m, { buttons: 1 });
      await sleep(8);
    }
    const [xn, yn] = pts[pts.length - 1];
    await this.mouse('mouseReleased', xn, yn, m, { clickCount: 1, buttons: 0 });
    await sleep(150);
  }
  wheel(x, y, deltaY, m = {}) {
    return this.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers: Page.mods(m) });
  }
  async key(key, m = {}) {
    const KEYS = {
      Enter: { code: 'Enter', keyCode: 13, text: '\r' },
      Escape: { code: 'Escape', keyCode: 27 },
      Delete: { code: 'Delete', keyCode: 46 },
      ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
      ArrowUp: { code: 'ArrowUp', keyCode: 38 },
      ArrowRight: { code: 'ArrowRight', keyCode: 39 },
      ArrowDown: { code: 'ArrowDown', keyCode: 40 },
      '[': { code: 'BracketLeft', keyCode: 219 },
      ']': { code: 'BracketRight', keyCode: 221 },
    };
    const k = KEYS[key] || { code: `Key${key.toUpperCase()}`, keyCode: key.toUpperCase().charCodeAt(0) };
    const modifiers = Page.mods(m);
    const text = !m.ctrl && !m.meta && !m.alt ? k.text || (key.length === 1 ? key : undefined) : undefined;
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code: k.code, windowsVirtualKeyCode: k.keyCode, modifiers, text });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: k.code, windowsVirtualKeyCode: k.keyCode, modifiers });
    await sleep(60);
  }
  type(text) {
    return this.send('Input.insertText', { text });
  }
  /** ელემენტზე ნამდვილი დაწკაპუნება (ჯერ ხილვად არეში გადმოიტანს). */
  async clickEl(selector, m = {}) {
    const at = `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width };
    })()`;
    // გვერდი შეიძლება ჯერ კიდევ იწყობოდეს (სურათები, შრიფტი): ვაჭერთ, როცა ელემენტი აღარ მოძრაობს
    let r = await this.eval(at);
    for (let i = 0; r && i < 40; i++) {
      await new Promise((ok) => setTimeout(ok, 50));
      const next = await this.eval(at);
      const still = next && Math.abs(next.x - r.x) < 1 && Math.abs(next.y - r.y) < 1;
      r = next;
      if (still) break;
    }
    if (!r || !r.w) throw new Error(`ელემენტი არ ჩანს: ${selector}`);
    await this.click(r.x, r.y, m);
  }
  /** ველის შევსება: დაწკაპუნება, ძველის წაშლა, ახლის აკრეფა. */
  async fill(selector, text) {
    await this.clickEl(selector);
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.select && el.select(); return true; })()`);
    await this.type(text);
  }
}

/* ---------- ბრაუზერის გაშვება ---------- */
async function launchBrowser(tmp) {
  const browserPath = findBrowser();
  if (!browserPath) return null;
  const chrome = spawn(
    browserPath,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${path.join(tmp, 'chrome')}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-gpu',
      '--hide-scrollbars',
      '--window-size=1280,800',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`ბრაუზერი არ ჩაირთო: ${buf}`)), 20000);
    chrome.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => {
    ws.addEventListener('open', r);
    ws.addEventListener('error', j);
  });
  const browser = new Browser(ws);
  browser.close = async () => {
    try {
      ws.close();
    } catch (e) {
      /* ignore */
    }
    chrome.kill();
  };
  return browser;
}

function rmTmp(tmp) {
  try {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (e) {
    /* Windows-ზე Chrome-ის ფაილები ზოგჯერ ჯერ დაკავებულია */
  }
}

/* ---------- ბარათის ტესტების გარემო: server.js + ერთი გვერდი ---------- */
async function start() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ubnebi-e2e-'));
  const browser = await launchBrowser(tmp);
  if (!browser) {
    rmTmp(tmp);
    return { skip: 'Chrome/Edge ვერ მოიძებნა (CHROME_PATH)' };
  }
  const dataDir = path.join(tmp, 'data');
  const ids = seedData(dataDir);

  const port = await freePort();
  const server = spawn(process.execPath, ['server.js', `--data=${dataDir}`], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (d) => (serverLog += d));
  server.stderr.on('data', (d) => (serverLog += d));
  const base = `http://localhost:${port}`;
  await waitHttp(`${base}/api/data`, () => serverLog);
  const page = await browser.newPage();

  const api = async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error((json && json.error) || res.status), { status: res.status });
    return json;
  };

  async function stop() {
    await browser.close();
    server.kill();
    await sleep(300);
    rmTmp(tmp);
  }

  return { page, base, api, ids, frame: FRAME, stop, serverLog: () => serverLog };
}

module.exports = { start, launchBrowser, freePort, waitHttp, rmTmp, cardToLngLat, sleep, FRAME, ROOT, GRAY_PNG };
