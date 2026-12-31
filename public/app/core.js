'use strict';
/* უბნების მენეჯერი — საერთო: სტატუსები, მდგომარეობა (state), დამხმარე ფუნქციები, API. */

const STATUS = {
  available: { label: _t('გასაცემი') },
  assigned: { label: _t('გაცემული') },
  dueSoon: { label: _t('ვადა ახლოვდება') },
  overdue: { label: _t('ვადაგადაცილებული') },
};
/** ფერები tokens.css/style.css-ის ცვლადებიდან — თემის მიხედვით იცვლება (ბრენდ-ბუქი: სტატუსი = სიტყვა + ფერი). */
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
const statusColor = (status) => cssVar(`--st-${status}`);
const DEFAULT_CENTER = [42.5088, 41.8709]; // ზუგდიდი
const DEFAULT_ZOOM = 14;
const congLine = () => cssVar('--cong-line'); // იგივე საზღვარი რუკაზე: ფონი მუქ თემაშიც ღიაა, ამიტომ თემას არ მიჰყვება
const congColor = () => cssVar('--cong'); // კრების ტერიტორიის საზღვარი — ნეიტრალური ტონი
const NOTE_KINDS = {
  info: { label: _t('შენიშვნა'), icon: 'info' },
  issue: { label: _t('ხარვეზი საზღვარში'), icon: 'alert' },
};
const DRAW_OPTS = { allowSelfIntersection: false, snappable: true };
// ჯერ შეუნახავი, დახაზული ნაწილი
const partStyle = () => ({ color: cssVar('--draft'), weight: 3, dashArray: '6 4', fillColor: cssVar('--draft'), fillOpacity: 0.15 });

let state = null;
let view = 'dashboard';

/** ადამიანის სახელი ჩვენებისთვის: მფლობელის მითითებული (settings.names), თორემ ელფოსტა. იერსახეც იყენებს. */
function personName(email) {
  return Ubnebi.domain.displayName(state && state.settings, email);
}
let terrTab = 'available';
let terrSearch = '';
let memberSearch = '';
let detailCtx = null; // { type: 'territory' | 'member', id }
let modalOnClose = null;

/* map state */
let map = null;
let layerGroup = null;
let layerById = {};
let highlightId = null; // მონიშნული უბანი — დანარჩენები იფერმკრთალდება
let lastLayerClick = 0; // უბანზე დაწკაპუნებას რუკის დაწკაპუნებაც შეიძლება მოჰყვეს
let editing = null; // { kind: 'terr' | 'cong', id, mode: 'draw' | 'edit', layer }
let noteGroup = null; // რუკის შენიშვნები (პინები)
let notesVisible = true;
let noteMode = null; // { kind: 'place' | 'move', type, id } — რუკაზე დაწკაპუნების მოლოდინი
let congGroup = null; // კრების ტერიტორიის ნაწილები
let congLayerById = {};
let congVisible = true;
let congFitPending = false;

/* ---------------- utils ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const byId = (list, id) => list.find((x) => x.id === id);
const isAssigned = (t) => t.status !== 'available';

function addMonths(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(y, m - 1 + Number(months), 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(d, lastDay));
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(first.getDate())}`;
}


/* ---------------- api ---------------- */
// პროგრამის ვერსია — public/version.js
const APP = window.UBNEBI_APP || {};
// სერვერული რეჟიმი — Node-სერვერი (config.js); სხვაგვარად მონაცემები ბრაუზერშია (store.js)
const SERVER_MODE = window.UBNEBI_MODE === 'server';

async function api(method, url, body, isForm = false) {
  if (!SERVER_MODE) {
    const out = await LocalStore.request(method, url, body);
    if (method !== 'GET') scheduleAutoPush();
    return out;
  }
  const opts = { method, headers: {} };
  if (body !== undefined) {
    if (isForm) opts.body = body;
    else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }
  const res = await fetch(url, opts);
  let json = null;
  try {
    json = await res.json();
  } catch (e) {
    /* no body */
  }
  if (!res.ok) throw new Error((json && json.error) || _t('შეცდომა ({status})', { status: res.status }));
  return json;
}

async function refresh() {
  state = await api('GET', '/api/data');
  render();
  if (!SERVER_MODE) await updatePending();
  renderSync();
  renderHandoverBar();
  if (!SERVER_MODE) pushTick();
}

/* დღე შეიცვალა, პროგრამა კი ღია დარჩა (ტელეფონში რამდენიმე დღე): state.today და ვადების სტატუსები ძველია.
   refresh() მხოლოდ ცვლილებაზე ეშვება, ამიტომ დაბრუნებისას და წუთში ერთხელ თარიღს ვამოწმებთ. */
const todayNow = () => (SERVER_MODE || !window.Ubnebi || !Ubnebi.dates ? state.today : Ubnebi.dates.localDate());
function refreshIfNewDay() {
  if (!state || !state.today || state.today === todayNow()) return;
  if (typeof userIsBusy === 'function' && userIsBusy()) return; // ღია ფორმას არ ვშლით — შემდეგ შემოწმებაზე
  refresh().catch(() => {});
}
if (typeof document !== 'undefined' && !SERVER_MODE) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshIfNewDay();
  });
  window.addEventListener('focus', refreshIfNewDay);
  setInterval(refreshIfNewDay, 60 * 1000);
}
