'use strict';

/* =========================================================
   უბნების მენეჯერი — კლიენტის ლოგიკა
   ========================================================= */

const STATUS = {
  available: { label: 'გასაცემი' },
  assigned: { label: 'გაცემული' },
  dueSoon: { label: 'ვადა ახლოვდება' },
  overdue: { label: 'ვადაგადაცილებული' },
};
/** ფერები tokens.css/style.css-ის ცვლადებიდან — თემის მიხედვით იცვლება (ბრენდ-ბუქი: სტატუსი = სიტყვა + ფერი). */
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
const statusColor = (status) => cssVar(`--st-${status}`);
const DEFAULT_CENTER = [42.5088, 41.8709]; // ზუგდიდი
const DEFAULT_ZOOM = 14;
const congColor = () => cssVar('--cong'); // კრების ტერიტორიის საზღვარი — ნეიტრალური ტონი
const NOTE_KINDS = {
  info: { label: 'შენიშვნა', icon: 'info' },
  issue: { label: 'ხარვეზი საზღვარში', icon: 'alert' },
};
const DRAW_OPTS = { allowSelfIntersection: false, snappable: true };
// ჯერ შეუნახავი, დახაზული ნაწილი
const partStyle = () => ({ color: cssVar('--draft'), weight: 3, dashArray: '6 4', fillColor: cssVar('--draft'), fillOpacity: 0.15 });

let state = null;
let view = 'dashboard';
let terrTab = 'available';
let terrSearch = '';
let terrView = localStorage.getItem('terrView') === 'list' ? 'list' : 'grid';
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
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pad = (n) => String(n).padStart(2, '0');
const byId = (list, id) => list.find((x) => x.id === id);
const isAssigned = (t) => t.status !== 'available';

function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

function addMonths(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(y, m - 1 + Number(months), 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(d, lastDay));
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(first.getDate())}`;
}

function daysLeftText(n) {
  if (n < 0) return `${-n} დღით გადაცილებული`;
  if (n === 0) return 'ვადა დღეს იწურება';
  return `დარჩა ${n} დღე`;
}

const terrTitle = (t) => `№${t.number}${t.name ? ' · ' + t.name : ''}`;

/* ---------------- api ---------------- */
// სერვერული რეჟიმი — Node-სერვერი (config.js); სხვაგვარად მონაცემები ბრაუზერშია (store.js)
const SERVER_MODE = window.UBNEBI_MODE === 'server';

async function api(method, url, body, isForm = false) {
  if (!SERVER_MODE) return LocalStore.request(method, url, body);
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
  if (!res.ok) throw new Error((json && json.error) || `შეცდომა (${res.status})`);
  return json;
}

async function refresh() {
  state = await api('GET', '/api/data');
  render();
  if (!SERVER_MODE) await updatePending();
  renderSync();
}

/* ---------------- სინქრონიზაცია (ბრაუზერული რეჟიმი) ---------------- */
const hasSync = () => !SERVER_MODE && window.Sync && Sync.state.remote;
const hasDrive = () => !SERVER_MODE && window.Drive && Drive.available();

function renderSync() {
  const el = $('#syncBar');
  if (!el) return;
  if (!hasSync()) {
    // Drive კონფიგურირებულია, მაგრამ ჯერ არ ვართ შესული ან კრება არ არის არჩეული
    if (hasDrive()) {
      el.hidden = false;
      const st = Drive.state;
      el.innerHTML = st.folder && !Drive.signedIn()
        ? `<span class="sync-status" title="შესვლა საჭიროა"><span class="sync-dot"></span><span class="sync-text">${esc(st.folder.name)}</span></span>
           <button class="top-nav__icon-btn sync-btn primary" id="driveLogin" title="შესვლა Google-ით">${ico('cloud', '', 'შესვლა')}</button>`
        : `<span class="sync-status"><span class="sync-dot"></span><span class="sync-text">კრება არ არის არჩეული</span></span>
           <button class="top-nav__icon-btn sync-btn" id="driveSetup" title="Google Drive — პარამეტრები">${ico('cloud', '', 'Drive')}</button>`;
      const login = $('#driveLogin', el);
      if (login) login.addEventListener('click', () => driveSignInAndSync('select_account'));
      const setup = $('#driveSetup', el);
      if (setup) setup.addEventListener('click', () => switchView('settings'));
      return;
    }
    el.hidden = true;
    return;
  }
  const st = Sync.state;
  const meta = LocalStore.meta;
  const dirty = meta.dirty && !isViewer();
  const img = st.images;
  const working = st.busy || !!img;
  const kind = working ? 'busy' : st.error ? 'error' : dirty ? 'dirty' : 'ok';
  const lastSync = [meta.lastPullAt, meta.lastPushAt].filter(Boolean).sort().pop();
  const pending = pendingCount === null ? '' : `: ${pendingCount}`;
  const text = img
    ? `სურათები ${img.direction === 'up' ? 'იტვირთება' : 'ჩამოდის'} ${img.done + img.failed}/${img.total}`
    : st.busy
      ? st.busyText
      : st.error
        ? 'შეცდომა'
        : dirty
          ? `გამოუქვეყნებელი ცვლილება${pending}`
          : isViewer()
            ? `მხოლოდ ნახვა${lastSync ? ' · ' + fmtWhen(lastSync) : ''}`
            : `სინქრონიზებულია${lastSync ? ' · ' + fmtWhen(lastSync) : ''}`;
  const tip = st.error
    ? st.error
    : [
        baseInfo ? `საერთო ასლი: ვერსია ${baseInfo.rev}${baseInfo.updatedAt ? ', ბოლო ცვლილება ' + fmtWhen(baseInfo.updatedAt, true) : ''}${baseInfo.updatedBy ? ' — ' + baseInfo.updatedBy : ''}` : 'საერთო ასლი ჯერ არ ჩამოსულა',
        meta.lastPullAt ? `ბოლო განახლება ამ მოწყობილობაზე: ${fmtWhen(meta.lastPullAt, true)}` : 'ჯერ არ განახლებულა',
        meta.lastPushAt ? `ბოლო გამოქვეყნება: ${fmtWhen(meta.lastPushAt, true)}` : '',
      ]
        .filter(Boolean)
        .join('\n');
  el.hidden = false;
  el.innerHTML = `<span class="sync-status" title="${esc(tip)}"><span class="sync-dot ${kind}"></span><span class="sync-text">${esc(text)}</span></span>
    <button class="top-nav__icon-btn sync-btn" id="syncPull" ${st.busy ? 'disabled' : ''} title="განახლება — სხვების ცვლილებების მიღება">${ico('download', '', 'განახლება')}</button>
    <button class="top-nav__icon-btn sync-btn ${dirty ? 'primary' : ''}" id="syncPush" ${st.busy || !dirty ? 'disabled' : ''} title="გამოქვეყნება — ჩემი ცვლილებების გაგზავნა">${ico('upload', '', 'გამოქვეყნება')}</button>`;
  $('#syncPull', el).addEventListener('click', () => runSync('pull'));
  $('#syncPush', el).addEventListener('click', () => runSync('push'));
  renderSyncBanner(dirty && !working);
}

/** გამოუქვეყნებელი ცვლილებების რაოდენობა — refresh()-ზე ითვლება, ზოლსა და ბანერში ჩანს. */
let pendingCount = null;
let baseInfo = null; // { rev, updatedAt, updatedBy } — ბოლოს ჩამოსული საერთო ასლი
async function updatePending() {
  if (!hasSync()) {
    pendingCount = null;
    baseInfo = null;
    return;
  }
  const base = await LocalStore.sync.getBase();
  baseInfo = base ? { rev: base.rev, updatedAt: base.updatedAt, updatedBy: base.updatedBy } : null;
  pendingCount = LocalStore.meta.dirty ? await LocalStore.sync.pendingCount() : null;
}

/** ბანერი სათაურის ქვეშ: ცვლილებები ჯერ მხოლოდ ამ მოწყობილობაზეა. */
function renderSyncBanner(show) {
  const el = $('#syncBanner');
  if (!el) return;
  show = show && view !== 'map'; // რუკას მთელი სიმაღლე სჭირდება
  el.hidden = !show;
  if (!show) return;
  const n = pendingCount === null ? '' : ` (${pendingCount})`;
  el.innerHTML = `${ico('alert')}<div class="notification__body">ცვლილებები${n} ჯერ მხოლოდ ამ მოწყობილობაზეა შენახული — სხვები ვერ ხედავენ, სანამ არ გამოაქვეყნებთ.</div>
    <button class="btn sm primary" id="bannerPush">${ico('upload')}გამოქვეყნება</button>`;
  $('#bannerPush', el).addEventListener('click', () => runSync('push'));
}

/** თარიღი და დრო ჩვენებისთვის: დღეს — მხოლოდ დრო, სხვაგვარად — რიცხვიც. */
function fmtWhen(iso, full = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const date = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  if (!full && isToday) return time;
  return `${isToday ? 'დღეს' : date} ${time}`;
}

/** pull/push + შედეგის ჩვენება. */
async function runSync(kind) {
  let r;
  try {
    r = await (kind === 'pull' ? Sync.pull() : Sync.push());
  } catch (e) {
    toast(`სინქრონიზაცია ვერ მოხერხდა: ${e.message}`, 'error');
    renderSync();
    return null;
  }
  const messages = {
    empty: 'საერთო მონაცემები ჯერ არ არის — „გამოქვეყნება“ შექმნის',
    current: 'უკვე უახლესი ვერსია გაქვთ',
    updated: 'მონაცემები განახლდა',
    merged: 'სხვების ცვლილებები შეერწყა თქვენსას — გამოაქვეყნეთ, რომ სხვებმაც ნახონ',
    pushed: 'ცვლილებები გამოქვეყნდა',
    nothing: 'გამოსაქვეყნებელი ცვლილება არ არის',
  };
  await refresh();
  if (view === 'settings') renderSettings(); // თარიღები/ვერსია პანელშიც განახლდეს
  if (r.status === 'empty' && hasDrive() && Drive.state.folder && Drive.state.folder.role !== 'owner') {
    toast('კრების ფაილები ჯერ არ არის არჩეული — პარამეტრებში დააჭირეთ „ფაილების არჩევა“', 'error');
  } else if (messages[r.status]) toast(messages[r.status]);
  if (r.report && r.report.notable) showSyncReport(r.report);
  if (window.Registry) Registry.ping(); // კრებების აღრიცხვა ადმინისტრატორისთვის — დღეში ერთხელ, ფონურად
  return r;
}

/** Google-ით შესვლა (მომხმარებლის დაწკაპუნებაზე) → თუ კრება არჩეულია, სინქრონიზაცია. */
async function driveSignInAndSync(prompt) {
  try {
    await Drive.signIn(Drive.state.needConsent ? 'consent' : prompt);
  } catch (e) {
    toast(e.message, 'error');
    return false;
  }
  if (Drive.connected()) {
    Sync.configure(Drive.remote);
    await runSync('pull');
  } else {
    renderSync();
    if (view === 'settings') renderSettings();
    else switchView('settings');
  }
  return true;
}

function showSyncReport(report) {
  const rows = [];
  if (report.recovered) {
    rows.push(`<li>${ico('alert')} <b>თქვენი წინა გამოქვეყნება</b> — სხვამ იმავე წამს გამოაქვეყნა და Drive-ზე თქვენი ცვლილებები დაიფარა. ისინი აღდგა და ხელახლა შეერწყა — გამოაქვეყნეთ, რომ სხვებმაც ნახონ</li>`);
  }
  for (const c of report.conflicts) {
    const who = c.resolution === 'local' ? 'თქვენი' : 'სხვისი';
    rows.push(`<li>${ico('bolt')} <b>${esc(c.label)}</b> — ორივემ შეცვალა (თქვენ: ${esc(c.local)}, სხვამ: ${esc(c.remote)}); დარჩა ${who}, უფრო ახალი ვერსია</li>`);
  }
  for (const a of report.autoReturned) rows.push(`<li>${ico('return')} <b>${esc(a.label)}</b> — უბანი პარალელურად სხვაზეც გაიცა; ეს გაცემა ავტომატურად დაბრუნებულია</li>`);
  for (const d of report.dropped) rows.push(`<li>${ico('trash')} <b>${esc(d.label)}</b> — ${esc(d.reason)}</li>`);
  for (const r of report.renamed) rows.push(`<li>${ico('hash')} <b>${esc(r.label)}</b> — ეს ნომერი სხვამაც დაამატა</li>`);
  openModal({
    title: 'შერწყმის ანგარიში',
    body: `<p class="hint">თქვენი და სხვების ცვლილებები ერთმანეთს შეერწყა. ეს ჩანაწერები ორივე მხარეს იყო შეცვლილი — გადაამოწმეთ:</p>
      <ul class="sync-report">${rows.join('')}</ul>
      <div class="form-actions"><button class="btn primary" data-close>გასაგებია</button></div>`,
  });
}

/** Runs fn, shows toast, refreshes. Returns true on success. */
async function act(fn, successMsg) {
  try {
    await fn();
    await refresh();
    // საერთო ასლთან მიბმულ კრებაში ცვლილება ჯერ მხოლოდ აქ არის — შევახსენოთ
    if (successMsg) toast(hasSync() && LocalStore.meta.dirty ? `${successMsg} · გამოაქვეყნეთ, რომ სხვებმაც ნახონ` : successMsg);
    return true;
  } catch (e) {
    toast(e.message, 'error');
    return false;
  }
}

/* ---------------- toast & modal ---------------- */
let toastTimer;
function toast(msg, type = 'ok') {
  const el = $('#toast');
  const icon = type === 'error' ? 'error' : type === 'warning' ? 'alert' : type === 'info' ? 'info' : 'check-circle';
  el.innerHTML = `${ico(icon)}<span></span>`;
  el.lastChild.textContent = msg;
  el.className = `show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = ''), 3500);
}

function openModal({ title, body, wide = false, onMount, onClose }) {
  closeModal(false);
  if (map) map.closePopup();
  const root = $('#modal-root');
  root.innerHTML = `<div class="overlay"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="დახურვა">${ico('close')}</button></div>
      <div class="modal-body">${body}</div></div></div>`;
  modalOnClose = onClose || null;
  const overlay = $('.overlay', root);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) closeModal(true);
  });
  $$('[data-close]', root).forEach((b) => b.addEventListener('click', () => closeModal(true)));
  const modal = $('.modal', root);
  if (onMount) onMount(modal);
  const first = $('input:not([type=hidden]):not([type=file]), select, textarea', modal);
  if (first) first.focus();
  return modal;
}

function closeModal(byUser = true) {
  if (byUser) detailCtx = null;
  const cb = modalOnClose;
  modalOnClose = null;
  $('#modal-root').innerHTML = '';
  if (cb) cb();
}

function confirmDialog(text, { okLabel = 'დიახ', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const ctx = detailCtx;
    const m = openModal({
      title: 'დადასტურება',
      body: `<p>${esc(text)}</p><div class="form-actions"><button class="btn" id="cfNo">გაუქმება</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cfYes">${esc(okLabel)}</button></div>`,
      onClose: () => finish(false),
    });
    detailCtx = ctx;
    $('#cfNo', m).onclick = () => closeModal(false);
    $('#cfYes', m).onclick = () => {
      finish(true);
      closeModal(false);
    };
    $('#cfYes', m).focus();
  });
}

function reopenDetail(ctx) {
  if (!ctx) return;
  if (ctx.type === 'territory' && byId(state.territories, ctx.id)) showTerritory(ctx.id);
  else if (ctx.type === 'member' && byId(state.members, ctx.id)) showMember(ctx.id);
}

/* ---------------- სურათის ლაითბოქსი ---------------- */
let lightbox = null;
const LB_MIN = 1;
const LB_MAX = 8;

function openLightbox(src, caption = '') {
  closeLightbox();
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.innerHTML = `<div class="lb-bar">
      <span class="lb-caption">${esc(caption)}</span>
      <span class="lb-tools">
        <button class="lb-btn" data-lb="out" aria-label="დაშორება">${ico('zoom-out')}</button>
        <button class="lb-btn lb-level" data-lb="reset" title="საწყისი ზომა">100%</button>
        <button class="lb-btn" data-lb="in" aria-label="დაახლოება">${ico('zoom-in')}</button>
        <button class="lb-btn" data-lb="close" aria-label="დახურვა">${ico('close')}</button>
      </span>
    </div>
    <img class="lb-img" src="${src}" alt="${esc(caption)}" draggable="false">
    <div class="lb-hint">${touch ? 'შეეხეთ სურათს დასაახლოებლად · ორი თითით — მასშტაბი' : 'დააწკაპუნეთ სურათზე დასაახლოებლად · გადაათრიეთ გადასაადგილებლად · Esc — დახურვა'}</div>`;
  document.body.appendChild(el);

  const img = $('.lb-img', el);
  const level = $('.lb-level', el);
  const st = { s: 1, x: 0, y: 0 };

  const apply = (smooth) => {
    img.style.transition = smooth ? 'transform .18s ease-out' : 'none';
    img.style.transform = `translate(${st.x}px, ${st.y}px) scale(${st.s})`;
    img.classList.toggle('zoomed', st.s > 1.01);
    level.textContent = Math.round(st.s * 100) + '%';
  };
  const clamp = () => {
    const mx = Math.max(0, (img.offsetWidth * st.s - el.clientWidth) / 2);
    const my = Math.max(0, (img.offsetHeight * st.s - el.clientHeight) / 2);
    st.x = Math.min(mx, Math.max(-mx, st.x));
    st.y = Math.min(my, Math.max(-my, st.y));
  };
  const zoomAt = (next, qx, qy, smooth = true) => {
    const ns = Math.min(LB_MAX, Math.max(LB_MIN, next));
    const r = el.getBoundingClientRect();
    const dx = qx - (r.left + r.width / 2);
    const dy = qy - (r.top + r.height / 2);
    st.x = dx - (dx - st.x) * (ns / st.s);
    st.y = dy - (dy - st.y) * (ns / st.s);
    st.s = ns;
    if (st.s <= LB_MIN + 0.001) {
      st.x = 0;
      st.y = 0;
    }
    clamp();
    apply(smooth);
  };
  const zoomCenter = (next) => zoomAt(next, el.clientWidth / 2, el.clientHeight / 2, true);

  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoomAt(st.s * (e.deltaY < 0 ? 1.25 : 1 / 1.25), e.clientX, e.clientY, false);
    },
    { passive: false }
  );

  const pts = new Map();
  let pinch = null;
  let dragged = false;
  img.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      img.setPointerCapture(e.pointerId);
    } catch (err) {
      /* ignore */
    }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragged = false;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: st.s };
    }
  });
  img.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragged = true;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      zoomAt(pinch.s * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2, false);
      return;
    }
    if (st.s <= 1.01) return;
    img.classList.add('dragging');
    st.x += dx;
    st.y += dy;
    clamp();
    apply(false);
  });
  const endPointer = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size) {
      img.classList.remove('dragging');
      if (!dragged && e.type === 'pointerup') {
        const next = st.s >= LB_MAX - 0.01 ? LB_MIN : st.s < 2 ? 2 : st.s < 4 ? 4 : LB_MAX;
        zoomAt(next, e.clientX, e.clientY);
      }
    }
  };
  img.addEventListener('pointerup', endPointer);
  img.addEventListener('pointercancel', endPointer);

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lb]');
    if (b) {
      const a = b.dataset.lb;
      if (a === 'close') closeLightbox();
      else if (a === 'in') zoomCenter(st.s * 1.6);
      else if (a === 'out') zoomCenter(st.s / 1.6);
      else {
        st.s = 1;
        st.x = 0;
        st.y = 0;
        apply(true);
      }
      return;
    }
    if (e.target === el || e.target.classList.contains('lb-hint')) closeLightbox();
  });

  const onResize = () => {
    clamp();
    apply(false);
  };
  window.addEventListener('resize', onResize);
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  lightbox = { el, onResize, prevOverflow, zoomCenter, reset: () => zoomCenter(LB_MIN), getScale: () => st.s };
  apply(false);
}

function closeLightbox() {
  if (!lightbox) return;
  window.removeEventListener('resize', lightbox.onResize);
  document.body.style.overflow = lightbox.prevOverflow;
  lightbox.el.remove();
  lightbox = null;
}

/* ---------------- reminders text ---------------- */
function reminderText(t) {
  const c = t.current;
  if (!c) return '';
  const tpl = t.status === 'overdue' ? state.settings.reminderOverdue : state.settings.reminderSoon;
  const vars = {
    name: c.memberName,
    number: t.number,
    territory: t.name || '',
    assignedAt: fmtDate(c.assignedAt),
    dueAt: fmtDate(c.dueAt),
    days: Math.abs(c.daysLeft),
  };
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

/* ---------- შეხსენების გაგზავნა: SMS / WhatsApp / Viber ----------
   ნომერი საერთაშორისო ფორმატში: „+“ ან „00“ — როგორც არის; 9 ციფრი (5XX…) — საქართველო, +995. */
const DEFAULT_COUNTRY_CODE = '995';
function phoneIntl(phone) {
  const raw = String(phone || '').trim();
  const d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (raw.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (d.length === 9) return DEFAULT_COUNTRY_CODE + d;
  if (d.length === 10 && d.startsWith('0')) return DEFAULT_COUNTRY_CODE + d.slice(1);
  return d;
}

/** „გაგზავნა“ ღილაკი ვარიანტებით; ყველა წევრის ნომრით და შეხსენების ტექსტით იხსნება. */
function sendMenu(t, cls = 'sm') {
  const c = t.current;
  if (!c || !c.memberPhone) return '';
  const text = encodeURIComponent(reminderText(t));
  const intl = phoneIntl(c.memberPhone);
  const smsSep = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? '&' : '?'; // iOS: sms:…&body=
  return `<details class="send-menu">
      <summary class="btn ${cls}" title="შეხსენების გაგზავნა — ${esc(c.memberName)}, ${esc(c.memberPhone)}">${ico('message')}გაგზავნა</summary>
      <div class="send-menu__list" role="menu">
        <a role="menuitem" href="https://wa.me/${intl}?text=${text}" target="_blank" rel="noopener">${ico('message')}WhatsApp</a>
        <a role="menuitem" href="#" data-action="send-viber" data-id="${t.id}">${ico('message')}Viber</a>
        <a role="menuitem" href="sms:${esc(c.memberPhone)}${smsSep}body=${text}">${ico('message')}SMS</a>
        <a role="menuitem" href="#" data-action="copy-text" data-id="${t.id}">${ico('copy')}ტექსტის კოპირება</a>
      </div>
    </details>`;
}

/** Viber-ს ბმულით ტექსტის ჩასმა ყველა ვერსიაში არ შეუძლია — ჯერ ვაკოპირებთ, მერე ვხსნით ჩატს ამ ნომრით. */
async function sendViber(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t || !t.current) return;
  const text = reminderText(t);
  try {
    await navigator.clipboard.writeText(text);
    toast('ტექსტი დაკოპირდა — თუ Viber-ში თვითონ არ ჩაჯდა, ჩასვით');
  } catch (e) {
    /* კოპირება ვერ მოხერხდა — draft-ით მაინც ვცდით */
  }
  location.href = `viber://chat?number=%2B${phoneIntl(t.current.memberPhone)}&draft=${encodeURIComponent(text)}`;
}

async function copyReminder(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t || !t.current) return;
  const text = reminderText(t);
  try {
    await navigator.clipboard.writeText(text);
    toast('შეხსენების ტექსტი დაკოპირდა');
  } catch (e) {
    window.prompt('დააკოპირეთ ტექსტი:', text);
  }
}

/* ---------------- rendering ---------------- */
const isViewer = () => !SERVER_MODE && LocalStore.meta.role === 'viewer';

/* ---------------- როლები: რას შეუძლია ამ მომხმარებელს ---------------- */
const can = (cap) => SERVER_MODE || !window.LocalStore || LocalStore.can(cap);
const ACTION_CAP = {
  'terr-add': 'territories',
  'terr-edit': 'territories',
  'terr-delete': 'territories',
  'terr-geom': 'territories',
  'note-add': 'map',
  'note-edit': 'map',
  'note-move': 'map',
  'note-delete': 'map',
  'note-resolve': 'map',
  'cong-add': 'map',
  'cong-rename': 'map',
  'cong-geom': 'map',
  'cong-delete': 'map',
  'cong-import': 'map',
  assign: 'assign',
  return: 'assign',
  'quick-assign': 'assign',
  'quick-return': 'assign',
  reminded: 'assign',
  'asg-edit': 'history',
  'asg-delete': 'history',
  'member-add': 'members',
  'member-import': 'members',
  'member-edit': 'members',
  'member-delete': 'members',
};
/** როლით აკრძალული ღილაკები იმალება (ერთი გენერირებული სტილით). */
function applyCapStyle() {
  if (SERVER_MODE) return;
  const denied = Object.entries(ACTION_CAP)
    .filter(([, c]) => !can(c))
    .map(([a]) => `[data-action="${a}"]`);
  if (!can('cards')) denied.push('a[href^="card.html"]');
  let el = document.getElementById('capStyle');
  if (!el) {
    el = document.createElement('style');
    el.id = 'capStyle';
    document.head.appendChild(el);
  }
  el.textContent = denied.length ? `${denied.join(',')}{display:none!important}` : '';
}

/* ---------------- საწყისი ეკრანი: კრება ამ მოწყობილობაზე ჯერ არ არის დაკავშირებული ----------------
   ნულებიანი დაფის ნაცვლად: შესვლა Google-ით → თქვენი კრებები (ერთი — ავტომატურად) / მოწვევა / ახალი კრება. */
const LOCAL_ONLY_KEY = 'ubnebi.localOnly';
const JOIN_KEY = 'ubnebi.join';
const welcome = { list: null, busy: '', loading: false };

/** მოწვევის პირადი ბმული: ?join=<საქაღალდე>&f=<db>,<pack> — ინახება, სანამ ადამიანი შევა და დაეთანხმება. */
function captureInviteLink() {
  const q = new URLSearchParams(location.search);
  const id = q.get('join');
  if (!id) return;
  try {
    localStorage.setItem(JOIN_KEY, JSON.stringify({ id, files: (q.get('f') || '').split(',').filter(Boolean), name: q.get('n') || '' }));
    localStorage.removeItem(LOCAL_ONLY_KEY);
  } catch (e) {
    /* ignore */
  }
  ['join', 'f', 'n'].forEach((k) => q.delete(k));
  history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
}
function pendingInvite() {
  try {
    return JSON.parse(localStorage.getItem(JOIN_KEY) || 'null');
  } catch (e) {
    return null;
  }
}
const clearInvite = () => localStorage.removeItem(JOIN_KEY);
function localOnly() {
  try {
    return localStorage.getItem(LOCAL_ONLY_KEY) === '1';
  } catch (e) {
    return false;
  }
}
function needsWelcome() {
  if (SERVER_MODE || !hasDrive() || localOnly()) return false;
  if (welcome.busy) return true;
  const inv = pendingInvite();
  if (inv && Drive.state.folder && Drive.state.folder.id === inv.id) clearInvite();
  else if (inv) return true;
  if (Drive.state.folder) return false;
  return !state.territories.length && !state.members.length;
}

function renderWelcome() {
  const el = $('#welcome');
  if (!el) return;
  const show = needsWelcome();
  document.body.classList.toggle('welcome-mode', show);
  el.hidden = !show;
  if (!show) return;
  const brand = `<div class="welcome__brand">${ico('map')}</div><h1 class="welcome__title">უბნების მენეჯერი</h1>`;
  const who = () =>
    `<p class="welcome__who">შესული ხართ როგორც <b>${esc(Drive.state.email || '')}</b> · <button class="link-btn" id="wcSwitch">სხვა ანგარიში</button></p>`;
  let body;
  if (welcome.busy) {
    body = `${brand}<p class="welcome__lead"><span class="spinner"></span>${esc(welcome.busy)}</p>`;
  } else if (!Drive.signedIn()) {
    const inv = pendingInvite();
    body = `${brand}
      <p class="welcome__lead">${inv ? `თქვენ მოგიწვიეს კრებაში${inv.name ? ` <b>${esc(inv.name)}</b>` : ''}. შედით Google-ით იმ ანგარიშით, რომელზეც მოწვევა მოვიდა.` : 'კრების უბნები, წევრები და ბარათები ერთ ადგილას.'}</p>
      <button class="btn primary lg" id="wcLogin">${ico('cloud')}შესვლა Google-ით</button>
      <p class="welcome__note">კრების მონაცემები მფლობელის Google Drive-ზე ინახება. შედით იმ ანგარიშით, რომლითაც კრება შექმენით ან მოწვევა მიიღეთ.</p>
      <p class="welcome__alt"><button class="link-btn" id="wcLocal">სცადეთ ანგარიშის გარეშე</button> — მონაცემები მხოლოდ ამ მოწყობილობაზე</p>`;
  } else if (pendingInvite()) {
    const inv = pendingInvite();
    body = `${brand}
      <section class="welcome__card welcome__invite">
        <h2>${ico('mail')}მოწვევა კრებაში${inv.name ? `: ${esc(inv.name)}` : ''}</h2>
        <p>გაიხსნება Google-ის ფანჯარა კრების საქაღალდით და ორი ფაილით. <b>მონიშნეთ სამივე</b> და დააჭირეთ „Select“ — პროგრამა კრების მონაცემებს ჩამოიტანს.</p>
        <button class="btn primary lg" id="wcAccept">${ico('check')}მოწვევის მიღება</button>
        <button class="link-btn" id="wcIgnore">ეს მოწვევა არ მინდა</button>
      </section>
      ${who()}`;
  } else if (welcome.list === null) {
    body = `${brand}<p class="welcome__lead"><span class="spinner"></span>ვეძებთ თქვენს კრებებს…</p>${who()}`;
  } else {
    const list = welcome.list.length
      ? `<h2 class="welcome__h2">თქვენი კრებები</h2>
        <ul class="link-block welcome__list">${welcome.list
          .map(
            (f) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(f.name)}</b>
              <div class="link-block__meta">${esc((f.owners || []).map((o) => o.emailAddress).join(', '))}</div></div>
              <div class="link-block__side"><button class="btn primary" data-wc-open="${esc(f.id)}">გახსნა</button></div></li>`
          )
          .join('')}</ul>
        <h2 class="welcome__h2">ან</h2>`
      : `<p class="welcome__lead">ამ ანგარიშით კრება ჯერ არ მოიძებნა. რას აპირებთ?</p>`;
    body = `${brand}${list}
      <div class="welcome__cards">
        <section class="welcome__card">
          <h2>${ico('mail')}მოწვევა მივიღე</h2>
          <p>კრების მფლობელმა Google Drive-ით გაგიზიარათ საქაღალდე „უბნები — …“. აირჩიეთ ის და პროგრამა კრების მონაცემებს ჩამოიტანს.</p>
          <button class="btn primary" id="wcJoin">${ico('folder')}საქაღალდის არჩევა</button>
        </section>
        <section class="welcome__card">
          <h2>${ico('plus')}ახალი კრების შექმნა</h2>
          <p>კრებისთვის სისტემას პირველად აწყობთ. საქაღალდე თქვენს Google Drive-ში შეიქმნება, მერე სხვებს მოიწვევთ.</p>
          <form id="wcCreate" class="form">
            <label>კრების დასახელება<input name="name" required placeholder="მაგ. ზუგდიდი სამხრეთი"></label>
            <button class="btn primary" type="submit">შექმნა</button>
          </form>
        </section>
      </div>
      ${who()}`;
  }
  el.innerHTML = `<div class="welcome__inner">${body}</div>`;
  bindWelcome(el);
  if (Drive.signedIn() && welcome.list === null && !welcome.busy && !pendingInvite()) loadWelcomeList();
}

/** ერთი გრძელი მოქმედება საწყის ეკრანზე: ტექსტი მიმდინარეობისას, შეცდომაზე — უკან არჩევანზე. */
async function welcomeStep(text, fn) {
  welcome.busy = text;
  renderWelcome();
  try {
    await fn();
  } catch (e) {
    toast(e.message, 'error');
  }
  welcome.busy = '';
  render();
  renderSync();
}

async function loadWelcomeList() {
  if (welcome.loading) return;
  welcome.loading = true;
  let list = [];
  try {
    list = await Drive.listMine();
  } catch (e) {
    toast(`კრებების სია ვერ ჩამოვიდა: ${e.message}`, 'error');
  }
  welcome.loading = false;
  welcome.list = list;
  // ერთი კრება (მაგ. ახალი ტელეფონი) — პირდაპირ ვუერთდებით
  if (list.length === 1) return openWelcomeCongregation(list[0]);
  renderWelcome();
}

function openWelcomeCongregation(f) {
  return welcomeStep(`${f.name} — ჩამოდის მონაცემები…`, async () => {
    await Drive.connect(f.id);
    if (Drive.filesMissing()) await Drive.pickFiles();
    Sync.configure(Drive.remote);
    await runSync('pull');
    view = 'dashboard';
  });
}

function bindWelcome(el) {
  const on = (sel, ev, fn) => {
    const x = $(sel, el);
    if (x) x.addEventListener(ev, fn);
  };
  on('#wcLogin', 'click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      await Drive.signIn(Drive.state.needConsent ? 'consent' : 'select_account');
    } catch (err) {
      toast(err.message, 'error');
    }
    welcome.list = null;
    renderWelcome();
    renderSync();
  });
  on('#wcLocal', 'click', () => {
    try {
      localStorage.setItem(LOCAL_ONLY_KEY, '1');
    } catch (e) {
      /* ignore */
    }
    toast('მონაცემები ამ მოწყობილობაზე ინახება. Drive-ზე გადატანა: პარამეტრები → „კრება Google Drive-ზე“');
    render();
    renderSync();
  });
  on('#wcSwitch', 'click', () => {
    Drive.signOut();
    Sync.configure(null);
    welcome.list = null;
    renderWelcome();
    renderSync();
  });
  $$('[data-wc-open]', el).forEach((b) =>
    b.addEventListener('click', () => openWelcomeCongregation(welcome.list.find((f) => f.id === b.dataset.wcOpen)))
  );
  on('#wcAccept', 'click', () => {
    const inv = pendingInvite();
    welcomeStep('კრებას ვუერთდებით…', async () => {
      const folder = await Drive.joinByLink(inv.id, inv.files);
      if (!folder) return;
      clearInvite();
      Sync.configure(Drive.remote);
      welcome.busy = `${folder.name} — ჩამოდის მონაცემები…`;
      renderWelcome();
      await runSync('pull');
      view = 'dashboard';
    });
  });
  on('#wcIgnore', 'click', () => {
    clearInvite();
    welcome.list = null;
    renderWelcome();
  });
  on('#wcJoin', 'click', () =>
    welcomeStep('კრებას ვუერთდებით…', async () => {
      const folder = await Drive.joinByPicker();
      if (!folder) return;
      Sync.configure(Drive.remote);
      welcome.busy = `${folder.name} — ჩამოდის მონაცემები…`;
      renderWelcome();
      await runSync('pull');
      view = 'dashboard';
    })
  );
  on('#wcCreate', 'submit', (e) => {
    e.preventDefault();
    const name = e.target.name.value.trim();
    if (!name) return;
    welcomeStep(`„${name}“ — კრება იქმნება Drive-ზე…`, async () => {
      await Drive.createCongregation(name);
      await LocalStore.sync.setDirty(true);
      await api('PUT', '/api/settings', { congregationName: name });
      Sync.configure(Drive.remote);
      await runSync('push');
      view = 'dashboard';
    });
  });
}

function render() {
  document.body.classList.toggle('viewer', isViewer());
  applyCapStyle();
  const name = state.settings.congregationName;
  $('#congName').textContent = name ? `${name} — უბნები` : 'უბნების მენეჯერი';
  document.title = name ? `${name} — უბნების მენეჯერი` : 'უბნების მენეჯერი';
  const foot = $('#footerText');
  if (foot) foot.textContent = `უბნების მენეჯერი${name ? ' · ' + name : ''}${window.UBNEBI_VERSION ? ' · ' + window.UBNEBI_VERSION : ''}`;
  const overdue = state.territories.filter((t) => t.status === 'overdue').length;
  const badge = $('#badgeOverdue');
  badge.hidden = !overdue;
  badge.textContent = overdue;

  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $$('.view').forEach((s) => (s.hidden = s.id !== `view-${view}`));
  $('main').classList.toggle('map-mode', view === 'map');

  const renderers = {
    dashboard: renderDashboard,
    territories: renderTerritories,
    members: renderMembers,
    map: renderMap,
    journal: renderJournal,
    stats: renderStats,
    settings: renderSettings,
  };
  renderers[view]();
  if (view !== 'map' && map) refreshMapLayers();
  renderWelcome();
}

function switchView(v) {
  document.body.classList.remove('nav-open'); // მობილურზე უჯრა იხურება
  if (v === view) return;
  if (view === 'map' && editing) cancelEditing();
  view = v;
  render();
  if (!SERVER_MODE) renderSync();
  window.scrollTo(0, 0);
}

/** გვერდის სათაური ქვესათაურით და (არჩევით) მოქმედებებით მარჯვნივ — ბრენდ-ბუქის page__heading. */
const pageHead = (title, sub, actions = '') =>
  `<div class="page-head"><div><h1 class="page-title">${title}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>${
    actions ? `<div class="btn-row" style="margin:0;padding:0">${actions}</div>` : ''
  }</div>`;
const panelHead = (title, icon, prefix = '') =>
  `<div class="panel-head"><h2>${prefix ? `<span class="prefix">${prefix}</span>` : ''}${title}</h2>${ico(icon, 'panel-icon')}</div>`;

/* ---------- dashboard ---------- */
const stat = (label, value, cls, tab) =>
  `<div class="stat ${cls}" data-action="goto-terr" data-id="${tab}"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;

function renderDashboard() {
  const T = state.territories;
  const count = (s) => T.filter((t) => t.status === s).length;
  const overdue = T.filter((t) => t.status === 'overdue').sort((a, b) => a.current.daysLeft - b.current.daysLeft);
  const soon = T.filter((t) => t.status === 'dueSoon').sort((a, b) => a.current.daysLeft - b.current.daysLeft);
  const idle = T.filter((t) => !isAssigned(t))
    .sort((a, b) => (a.lastReturnedAt || '0').localeCompare(b.lastReturnedAt || '0'))
    .slice(0, 10);
  const activeMembers = state.members.filter((m) => m.active).length;

  const congName = state.settings.congregationName;
  // ცარიელი კრება — „ყველაფერი რიგზეა“-ს ნაცვლად: საიდან დავიწყოთ
  const canT = can('territories');
  const canM = can('members');
  const start =
    !T.length && !isViewer() && (canT || canM)
      ? `<section class="home-section start-hint">
      ${homeHead('დაიწყეთ კრების შევსებით', 'sparkles')}
      <ul class="link-block">
        ${canT ? `<li class="link-block__item"><div class="link-block__main"><b>უბნები</b><div class="link-block__meta">ნომერი, დასახელება, საზღვარი რუკაზე, სურათი</div></div>
          <div class="link-block__side"><button class="btn primary sm" data-action="terr-add">${ico('plus')}უბნის დამატება</button><a class="btn sm" href="card.html?new=1">${ico('card')}ბარათის შედგენა</a></div></li>` : ''}
        ${canM ? `<li class="link-block__item"><div class="link-block__main"><b>წევრები</b><div class="link-block__meta">ვისაც უბნებს გასცემთ; სია შეგიძლიათ Excel-იდან ჩასვათ</div></div>
          <div class="link-block__side"><button class="btn sm" data-action="member-import">${ico('list')}სიის ჩასმა</button><button class="btn sm" data-action="member-add">${ico('plus')}წევრის დამატება</button></div></li>` : ''}
        ${can('settings') ? `<li class="link-block__item"><div class="link-block__main"><b>ძველი ვერსიიდან</b><div class="link-block__meta">სერვერული ვერსიის <code>data</code> საქაღალდე ან JSON ასლი</div></div>
          <div class="link-block__side"><button class="btn sm" data-action="goto-view" data-id="settings">${ico('upload')}გადმოტანა</button></div></li>` : ''}
      </ul>
    </section>`
      : '';
  $('#view-dashboard').innerHTML = `
    ${pageHead(
      'დაფა',
      `${congName ? esc(congName) + ' · ' : ''}${T.length} უბანი · ${activeMembers} აქტიური წევრი`,
      `<button class="btn" data-action="quick-assign">${ico('hand-out')}გაცემა</button>
       <button class="btn primary" data-action="quick-return">${ico('return')}დაბრუნება</button>`
    )}
    <div class="stats">
      ${stat('სულ უბანი', T.length, '', 'all')}
      ${stat('გასაცემი', count('available'), 'available', 'available')}
      ${stat('გაცემული', T.filter(isAssigned).length, 'assigned', 'assigned')}
      ${stat('ვადა ახლოვდება', count('dueSoon'), 'dueSoon', 'assigned')}
      ${stat('ვადაგადაცილებული', count('overdue'), 'overdue', 'overdue')}
      <div class="stat" data-action="goto-members"><div class="stat-value">${activeMembers}</div><div class="stat-label">აქტიური წევრი</div></div>
    </div>
    ${start}
    ${start ? '' : `<section class="home-section">
      ${homeHead('შეხსენებები', 'bell')}
      ${
        overdue.length + soon.length === 0
          ? `<div class="notification notification--success">${ico('check-circle')}<div class="notification__body">ყველაფერი რიგზეა — ვადაგადაცილებული ან ვადამოახლოებული უბანი არ არის.</div></div>`
          : ''
      }
      ${overdue.length ? `${homeSub('ვადაგადაცილებული', overdue.length, 'overdue', 'უნდა დაბრუნდეს')}${reminderList(overdue)}` : ''}
      ${soon.length ? `${homeSub('ვადა ახლოვდება', soon.length, 'dueSoon', 'შეახსენე წინასწარ')}${reminderList(soon)}` : ''}
    </section>
    <section class="home-section">
      ${homeHead('ყველაზე დიდხანს გაუცემელი უბნები', 'clock')}
      ${
        idle.length
          ? `<ul class="link-block">${idle
              .map(
                (t) => `<li class="link-block__item">
                <div class="link-block__main">
                  <a class="link-block__title" href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a>
                  <div class="link-block__meta">${
                    t.lastReturnedAt ? `ბოლოს დაბრუნდა ${fmtDate(t.lastReturnedAt)}${t.lastMemberName ? ' · ' + esc(t.lastMemberName) : ''}` : 'ჯერ არასდროს გაცემულა'
                  }</div>
                </div>
                <div class="link-block__side"><button class="btn sm primary" data-action="assign" data-id="${t.id}">${ico('hand-out')}გაცემა</button></div>
              </li>`
              )
              .join('')}</ul>`
          : '<p class="empty">გასაცემი უბანი არ არის</p>'
      }
    </section>`}`;
}

/** მთავარი გვერდის სექციის სათაური (home-heading): 16px/700 იკონით. */
const homeHead = (title, icon) => `<h2 class="home-heading">${ico(icon)}${title}</h2>`;
/** ქვესათაური მთვლელით — სტატუსი სიტყვით და badge-ით, არა ფერადი სათაურით. */
const homeSub = (title, count, status, note) =>
  `<h3 class="home-subheading">${title} <span class="status-pill ${status}">${count}</span>${note ? `<span class="muted"> — ${note}</span>` : ''}</h3>`;

/** შეხსენებების სია — ბრენდ-ბუქის ბმულთა ბლოკი: სათაური, წევრი, თარიღები; მარჯვნივ ვადის badge და მოქმედებები. */
function reminderList(list) {
  return `<ul class="link-block">${list
    .map((t) => {
      const c = t.current;
      return `<li class="link-block__item">
        <div class="link-block__main">
          <a class="link-block__title" href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a>
          <div class="link-block__meta link-block__meta--strong">
            <span class="line">${ico('user')}<a href="#" data-action="member-show" data-id="${c.memberId}">${esc(c.memberName)}</a></span>
            ${c.memberPhone ? `<span class="line">${ico('phone')}<a class="nowrap" href="tel:${esc(c.memberPhone)}">${esc(c.memberPhone)}</a></span>` : ''}
          </div>
          <div class="link-block__meta">
            <span>გაცემა ${fmtDate(c.assignedAt)}</span><span>ვადა ${fmtDate(c.dueAt)}</span>
            <span>${c.remindedAt ? `შეხსენება ${fmtDate(c.remindedAt)}` : 'შეხსენება არ გაგზავნილა'}</span>
          </div>
        </div>
        <div class="link-block__side">
          <span class="status-pill ${t.status}">${daysLeftText(c.daysLeft)}</span>
          <span class="tool-group actions">
            ${c.memberPhone ? sendMenu(t) : `<button class="btn sm" data-action="copy-text" data-id="${t.id}" title="შეხსენების ტექსტის კოპირება">${ico('copy', '', 'ტექსტის კოპირება')}</button>`}
            <button class="btn sm" data-action="reminded" data-id="${c.id}" title="შეხსენება გაგზავნილად მონიშვნა">${ico('check', '', 'შეხსენებულია')}</button>
            <button class="btn sm primary" data-action="return" data-id="${c.id}" title="უბნის დაბრუნება">${ico('return')}დაბრუნება</button>
          </span>
        </div>
      </li>`;
    })
    .join('')}</ul>`;
}

/* ---------- territories ---------- */
function renderTerritories() {
  $('#view-territories').innerHTML = `
    ${pageHead(
      'უბნები',
      `${state.territories.length} უბანი`,
      `<a class="btn" href="print.html" title="ბარათების დახატვა A4-ზე ორ-ორად და ბეჭდვა/PDF; პაკეტური გენერაცია">${ico('print')}ბარათები</a>
       <a class="btn" href="card.html?new=1" title="ბარათის შედგენა უბნის გარეშე — უბანი ბარათიდან შეიქმნება">${ico('card')}ახალი ბარათი</a>
       <button class="btn primary" data-action="terr-add">${ico('plus')}უბნის დამატება</button>`
    )}
    <div class="toolbar">
      <label class="search"><span class="sr-only">ძებნა</span>${ico('search')}<input type="search" id="terrSearch" placeholder="ძებნა: ნომერი, დასახელება, წევრი…" value="${esc(terrSearch)}"></label>
      <span class="tool-group actions" role="group" aria-label="ხედის ჩვენება">
        <button class="btn sm" id="terrViewGrid" aria-pressed="${terrView === 'grid'}" title="ბარათებად ჩვენება, სურათებით">${ico('grid', '', 'ბარათები')}</button>
        <button class="btn sm" id="terrViewList" aria-pressed="${terrView === 'list'}" title="სიად ჩვენება, სურათების გარეშე">${ico('list', '', 'სია')}</button>
      </span>
    </div>
    <div class="subtabs" id="terrTabs"></div>
    <div id="terrList"></div>`;
  $('#terrSearch').addEventListener('input', (e) => {
    terrSearch = e.target.value;
    renderTerrList();
  });
  $('#terrViewGrid').addEventListener('click', () => setTerrView('grid'));
  $('#terrViewList').addEventListener('click', () => setTerrView('list'));
  renderTerrList();
}

function renderTerrList() {
  const T = state.territories;
  const counts = {
    available: T.filter((t) => !isAssigned(t)).length,
    assigned: T.filter(isAssigned).length,
    overdue: T.filter((t) => t.status === 'overdue').length,
    all: T.length,
  };
  $('#terrTabs').innerHTML = [
    ['available', 'გასაცემი'],
    ['assigned', 'გაცემული'],
    ['overdue', 'ვადაგადაცილებული'],
    ['all', 'ყველა'],
  ]
    .map(
      ([k, l]) =>
        `<button class="subtab ${terrTab === k ? 'active' : ''}" data-tab="${k}">${l} <span class="count">${counts[k]}</span></button>`
    )
    .join('');
  $$('#terrTabs .subtab').forEach((b) =>
    b.addEventListener('click', () => {
      terrTab = b.dataset.tab;
      renderTerrList();
    })
  );

  const q = terrSearch.trim().toLowerCase();
  let list = T.filter((t) => {
    if (terrTab === 'all') return true;
    if (terrTab === 'available') return !isAssigned(t);
    if (terrTab === 'assigned') return isAssigned(t);
    return t.status === 'overdue';
  });
  if (q) {
    list = list.filter((t) =>
      [t.number, t.name, t.description, t.current && t.current.memberName].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(q)
      )
    );
  }
  $('#terrList').innerHTML = list.length
    ? terrView === 'list'
      ? `<ul class="link-block">${list.map(terrRow).join('')}</ul>`
      : `<div class="grid">${list.map(terrCard).join('')}</div>`
    : `<p class="empty">${
        T.length ? 'უბნები ვერ მოიძებნა' : 'ჯერ არცერთი უბანი არ არის დამატებული. დააჭირეთ „+ უბნის დამატება“.'
      }</p>`;
}

function setTerrView(v) {
  terrView = v;
  localStorage.setItem('terrView', v);
  $('#terrViewGrid').setAttribute('aria-pressed', String(v === 'grid'));
  $('#terrViewList').setAttribute('aria-pressed', String(v === 'list'));
  renderTerrList();
}

function terrRow(t) {
  const c = t.current;
  return `<li class="link-block__item">
    <div class="link-block__main">
      <a class="link-block__title" href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a>
      <div class="link-block__meta ${c ? 'link-block__meta--strong' : ''}">
        ${
          c
            ? `<span class="line">${ico('user')}${esc(c.memberName)}</span><span>ვადა: ${fmtDate(c.dueAt)} · ${daysLeftText(c.daysLeft)}</span>`
            : `<span>${t.lastReturnedAt ? `ბოლოს დაბრუნდა: ${fmtDate(t.lastReturnedAt)}` : 'ჯერ არ გაცემულა'}</span>`
        }
        ${t.geometry ? '' : `<span class="line">${ico('alert')}რუკაზე საზღვარი არ არის</span>`}
      </div>
    </div>
    <div class="link-block__side">
      <span class="status-pill ${t.status}">${STATUS[t.status].label}</span>
      <span class="tool-group actions">
        ${
          c
            ? `<button class="btn sm primary" data-action="return" data-id="${c.id}">${ico('return')}დაბრუნება</button>`
            : `<button class="btn sm primary" data-action="assign" data-id="${t.id}">${ico('hand-out')}გაცემა</button>`
        }
        <button class="btn sm" data-action="terr-show" data-id="${t.id}">დეტალები</button>
        <button class="btn sm" data-action="terr-map" data-id="${t.id}" title="რუკაზე ნახვა">${ico('map', '', 'რუკაზე')}</button>
      </span>
    </div>
  </li>`;
}

function terrCard(t) {
  const c = t.current;
  return `<div class="card terr-card st-${t.status}">
    <div class="thumb" data-action="terr-show" data-id="${t.id}">${
      t.imageUrl ? `<img src="${t.imageUrl}" alt="" loading="lazy">` : `<span class="thumb-ph">${ico('map')}</span>`
    }</div>
    <div class="card-body">
      <div class="card-title"><a href="#" data-action="terr-show" data-id="${t.id}">${esc(terrTitle(t))}</a></div>
      <span class="status-pill ${t.status}">${STATUS[t.status].label}</span>
      ${
        c
          ? `<div class="small line">${ico('user')}${esc(c.memberName)}</div><div class="small c-${t.status}">ვადა: ${fmtDate(c.dueAt)} · ${daysLeftText(c.daysLeft)}</div>`
          : `<div class="small muted">${t.lastReturnedAt ? `ბოლოს დაბრუნდა: ${fmtDate(t.lastReturnedAt)}` : 'ჯერ არ გაცემულა'}</div>`
      }
      ${t.geometry ? '' : `<div class="small muted line">${ico('alert')}რუკაზე საზღვარი არ არის</div>`}
      <div class="btn-row">
        ${
          c
            ? `<button class="btn sm primary" data-action="return" data-id="${c.id}">${ico('return')}დაბრუნება</button>`
            : `<button class="btn sm primary" data-action="assign" data-id="${t.id}">${ico('hand-out')}გაცემა</button>`
        }
        <button class="btn sm" data-action="terr-show" data-id="${t.id}">დეტალები</button>
        <button class="btn sm" data-action="terr-map" data-id="${t.id}" title="რუკაზე ნახვა">${ico('map', '', 'რუკაზე')}</button>
      </div>
    </div></div>`;
}

function showTerritory(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  detailCtx = { type: 'territory', id };
  const history = state.assignments
    .filter((a) => a.territoryId === id)
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  const c = t.current;
  openModal({
    title: terrTitle(t),
    wide: true,
    body: `
    <div class="detail">
      <div class="detail-media">${
        t.imageUrl
          ? `<button type="button" class="media-zoom" data-action="img-zoom" data-id="${t.id}" title="დაახლოება"><img src="${t.imageUrl}" alt="უბნის სურათი"><span class="zoom-badge">${ico('zoom-in')}დაახლოება</span></button>`
          : '<div class="no-image">სურათი არ არის ატვირთული</div>'
      }</div>
      <div class="detail-info">
        <span class="status-pill ${t.status}">${STATUS[t.status].label}</span>
        ${t.description ? `<p>${esc(t.description)}</p>` : ''}
        ${t.notes ? `<p class="muted small line">${ico('note')}${esc(t.notes)}</p>` : ''}
        ${
          c
            ? `<div class="current-box ${t.status}">
                <div class="line">${ico('user')}<b><a href="#" data-action="member-show" data-id="${c.memberId}">${esc(c.memberName)}</a></b>${
                  c.memberPhone ? ` · <a href="tel:${esc(c.memberPhone)}">${esc(c.memberPhone)}</a>` : ''
                }</div>
                <div>გაცემის თარიღი: ${fmtDate(c.assignedAt)}</div>
                <div>დაბრუნების ვადა: ${fmtDate(c.dueAt)} · <b class="c-${t.status}">${daysLeftText(c.daysLeft)}</b></div>
                ${c.remindedAt ? `<div class="muted small">ბოლო შეხსენება: ${fmtDate(c.remindedAt)}</div>` : ''}
              </div>`
            : `<p class="muted">${
                t.lastReturnedAt ? `ბოლოს დაბრუნდა ${fmtDate(t.lastReturnedAt)} (${esc(t.lastMemberName)})` : 'ჯერ არასდროს გაცემულა'
              }</p>`
        }
        <div class="btn-row">
          ${
            c
              ? `<button class="btn primary" data-action="return" data-id="${c.id}">${ico('return')}დაბრუნება</button>${sendMenu(t, '')}`
              : `<button class="btn primary" data-action="assign" data-id="${t.id}">${ico('hand-out')}გაცემა</button>`
          }
          ${
            t.geometry
              ? `<button class="btn" data-action="terr-map" data-id="${t.id}">${ico('map')}რუკაზე</button>
                 <button class="btn" data-action="terr-geom" data-id="${t.id}">${ico('pen-tool')}საზღვრის რედაქტირება</button>`
              : `<button class="btn" data-action="terr-geom" data-id="${t.id}">${ico('pen-tool')}საზღვრის დახაზვა</button>`
          }
          <a class="btn" href="card.html?t=${t.id}" title="უბნის ბარათის რედაქტორი — ჩარჩო, ნახაზები, QR, ამობეჭდვა">${ico('card')}ბარათი${t.hasCard ? ico('check') : ''}</a>
          <button class="btn" data-action="terr-edit" data-id="${t.id}">${ico('edit')}რედაქტირება</button>
          <button class="btn danger" data-action="terr-delete" data-id="${t.id}">${ico('trash')}წაშლა</button>
        </div>
      </div>
    </div>
    <h3>შენიშვნები და ხარვეზები რუკაზე</h3>
    ${terrNotesHtml(id)}
    <h3>გაცემის ისტორია</h3>
    ${
      history.length
        ? `<div class="table-wrap"><table class="table"><thead><tr><th>წევრი</th><th>გაცემა</th><th>ვადა</th><th>დაბრუნება</th><th>შენიშვნა</th><th></th></tr></thead><tbody>${history
            .map(
              (a) => `<tr>
              <td>${esc(a.memberName)}</td><td>${fmtDate(a.assignedAt)}</td><td>${fmtDate(a.dueAt)}</td>
              <td>${a.returnedAt ? fmtDate(a.returnedAt) : '<span class="c-assigned">გაცემულია</span>'}</td>
              <td class="small">${esc(a.notes || '')}</td>
              <td class="nowrap"><button class="icon-btn" data-action="asg-edit" data-id="${a.id}" title="რედაქტირება">${ico('edit', '', 'რედაქტირება')}</button><button class="icon-btn" data-action="asg-delete" data-id="${a.id}" title="ჩანაწერის წაშლა">${ico('trash', '', 'წაშლა')}</button></td></tr>`
            )
            .join('')}</tbody></table></div>`
        : '<p class="empty">ისტორია ცარიელია</p>'
    }`,
  });
}

/** უბანზე მიბმული შენიშვნების სია დეტალების ფანჯარაში. */
function terrNotesHtml(id) {
  const list = notes().filter((n) => n.territoryId === id);
  const rows = list
    .map((n) => {
      const kind = NOTE_KINDS[n.type] || NOTE_KINDS.info;
      return `<li class="note-row${n.resolvedAt ? ' done' : ''}">
        <span class="note-pin ${n.type}${n.resolvedAt ? ' done' : ''}">${ico(n.resolvedAt ? 'check' : kind.icon)}</span>
        <span class="note-row-text">${esc(n.text)}<span class="muted small"> · ${fmtDate(
          String(n.createdAt).slice(0, 10)
        )}</span></span>
        <span class="nowrap">
          <button class="icon-btn" data-action="note-show" data-id="${n.id}" title="რუკაზე ჩვენება">${ico('map', '', 'რუკაზე ჩვენება')}</button>
          <button class="icon-btn" data-action="note-edit" data-id="${n.id}" title="რედაქტირება">${ico('edit', '', 'რედაქტირება')}</button>
          <button class="icon-btn" data-action="note-delete" data-id="${n.id}" title="წაშლა">${ico('trash', '', 'წაშლა')}</button>
        </span>
      </li>`;
    })
    .join('');
  return `${list.length ? `<ul class="note-list">${rows}</ul>` : '<p class="empty">ხარვეზები და შენიშვნები არ არის</p>'}
    <div class="btn-row">
      <button class="btn sm" data-action="note-add" data-id="issue">${ico('alert')}საზღვრის ხარვეზის მონიშვნა</button>
      <button class="btn sm" data-action="note-add" data-id="info">${ico('info')}შენიშვნის დამატება</button>
    </div>`;
}

function territoryForm(t) {
  const isEdit = !!t;
  const ctx = detailCtx;
  openModal({
    title: isEdit ? `უბნის რედაქტირება — ${terrTitle(t)}` : 'ახალი უბანი',
    body: `<form id="terrForm" class="form">
      <div class="row2">
        <label>ნომერი *<input name="number" required value="${esc(t ? t.number : '')}" placeholder="მაგ. 12"></label>
        <label>დასახელება<input name="name" value="${esc(t ? t.name : '')}" placeholder="მაგ. ვაკე, ჭავჭავაძის გამზ."></label>
      </div>
      <label>აღწერა<textarea name="description" rows="3" placeholder="ქუჩები, საზღვრები, კორპუსები…">${esc(t ? t.description : '')}</textarea></label>
      <label>შენიშვნა<textarea name="notes" rows="2">${esc(t ? t.notes : '')}</textarea></label>
      <label>უბნის სურათი (რუკის ფოტო / სკანი)<input type="file" name="image" accept="image/*"></label>
      <div class="img-preview" id="imgPreview">${
        t && t.imageUrl
          ? `<img src="${t.imageUrl}" alt=""><label class="check"><input type="checkbox" name="removeImage" value="1"> სურათის წაშლა</label>`
          : ''
      }</div>
      <div class="form-actions"><button type="button" class="btn" data-close>გაუქმება</button><button type="submit" class="btn primary">შენახვა</button></div>
    </form>`,
    onMount(el) {
      const form = $('#terrForm', el);
      form.image.addEventListener('change', () => {
        const f = form.image.files[0];
        if (f) $('#imgPreview', el).innerHTML = `<img src="${URL.createObjectURL(f)}" alt="">`;
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const ok = await act(async () => {
          if (isEdit) await api('PUT', `/api/territories/${t.id}`, fd, true);
          else await api('POST', '/api/territories', fd, true);
          closeModal(false);
        }, 'უბანი შენახულია');
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

async function deleteTerritory(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  if (t.current) return toast('უბანი გაცემულია — ჯერ დააბრუნეთ', 'error');
  const ok = await confirmDialog(`წავშალოთ უბანი ${terrTitle(t)}? წაიშლება მისი სურათი, საზღვარი და მთელი ისტორია.`, {
    okLabel: 'წაშლა',
    danger: true,
  });
  if (!ok) return;
  detailCtx = null;
  await act(() => api('DELETE', `/api/territories/${id}`), 'უბანი წაიშალა');
}

/* ---------- assignments ---------- */
function assignForm(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t) return;
  if (t.current) return toast('ეს უბანი უკვე გაცემულია', 'error');
  const members = state.members.filter((m) => m.active);
  if (!members.length) return toast('ჯერ დაამატეთ კრების წევრები', 'error');
  const ctx = detailCtx;
  const today = state.today;
  openModal({
    title: `უბნის გაცემა — ${terrTitle(t)}`,
    body: `<form id="assignForm" class="form">
      <label>წევრი *<select name="memberId" required><option value="">— აირჩიეთ წევრი —</option>${members
        .map(
          (m) =>
            `<option value="${m.id}">${esc(m.name)}${m.activeCount ? ` (უკვე აქვს ${m.activeCount} უბანი)` : ''}</option>`
        )
        .join('')}</select></label>
      <div class="row2">
        <label>გაცემის თარიღი *<input type="date" name="assignedAt" value="${today}" required></label>
        <label>დაბრუნების ვადა *<input type="date" name="dueAt" value="${addMonths(today, state.settings.defaultMonths)}" required></label>
      </div>
      <label>შენიშვნა<input name="notes" placeholder="არასავალდებულო"></label>
      <div class="form-actions"><button type="button" class="btn" data-close>გაუქმება</button><button type="submit" class="btn primary">${ico('hand-out')}გაცემა</button></div>
    </form>`,
    onMount(el) {
      const form = $('#assignForm', el);
      form.assignedAt.addEventListener('change', () => {
        if (form.assignedAt.value) form.dueAt.value = addMonths(form.assignedAt.value, state.settings.defaultMonths);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          territoryId,
          memberId: form.memberId.value,
          assignedAt: form.assignedAt.value,
          dueAt: form.dueAt.value,
          notes: form.notes.value,
        };
        const ok = await act(async () => {
          await api('POST', '/api/assignments', body);
          closeModal(false);
        }, `უბანი ${terrTitle(t)} გაიცა`);
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

function returnForm(assignmentId) {
  const a = byId(state.assignments, assignmentId);
  if (!a || a.returnedAt) return toast('ჩანაწერი ვერ მოიძებნა', 'error');
  const ctx = detailCtx;
  openModal({
    title: `უბნის დაბრუნება — №${a.territoryNumber}`,
    body: `<form id="returnForm" class="form">
      <p class="line">${ico('user')}<b>${esc(a.memberName)}</b> · გაცემულია ${fmtDate(a.assignedAt)}, ვადა ${fmtDate(a.dueAt)}</p>
      <label>დაბრუნების თარიღი *<input type="date" name="returnedAt" value="${state.today}" min="${a.assignedAt}" required></label>
      <label>შენიშვნა<input name="notes" placeholder="მაგ. სრულად დამუშავდა"></label>
      <div class="form-actions"><button type="button" class="btn" data-close>გაუქმება</button><button type="submit" class="btn primary">${ico('return')}დაბრუნება</button></div>
    </form>`,
    onMount(el) {
      const form = $('#returnForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ok = await act(async () => {
          await api('POST', `/api/assignments/${assignmentId}/return`, {
            returnedAt: form.returnedAt.value,
            notes: form.notes.value,
          });
          closeModal(false);
        }, `უბანი №${a.territoryNumber} დაბრუნდა`);
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

/** უბნის ძებნით არჩევის ფანჯარა (დაფის სწრაფი მოქმედებები) — ბრენდ-ბუქის ბმულთა ბლოკი + ძებნა. */
function quickPickModal({ title, items, query, meta, action, onPick, emptyText }) {
  let q = '';
  const draw = () => {
    const filtered = q ? items.filter((t) => query(t, q)) : items;
    return filtered.length
      ? `<ul class="link-block">${filtered
          .map(
            (t) => `<li class="link-block__item">
              <div class="link-block__main">
                <span class="link-block__title">${esc(terrTitle(t))}</span>
                <div class="link-block__meta">${meta(t)}</div>
              </div>
              <div class="link-block__side"><button class="btn sm primary" data-pick="${t.id}">${action}</button></div>
            </li>`
          )
          .join('')}</ul>`
      : `<p class="empty">${emptyText}</p>`;
  };
  openModal({
    title,
    wide: true,
    body: `<label class="search"><span class="sr-only">ძებნა</span>${ico('search')}<input type="search" id="qpSearch" placeholder="ძებნა: ნომერი, დასახელება, წევრი…" autocomplete="off"></label>
      <div id="qpList">${draw()}</div>`,
    onMount(el) {
      const bind = () =>
        $$('[data-pick]', el).forEach((b) =>
          b.addEventListener('click', () => {
            const t = items.find((x) => x.id === b.dataset.pick);
            if (t) onPick(t);
          })
        );
      $('#qpSearch', el).addEventListener('input', (e) => {
        q = e.target.value.trim().toLowerCase();
        $('#qpList', el).innerHTML = draw();
        bind();
      });
      bind();
    },
  });
}

function quickAssignPicker() {
  const items = state.territories.filter((t) => !isAssigned(t));
  if (!items.length) return toast('გასაცემი უბანი არ არის', 'error');
  quickPickModal({
    title: 'უბნის გაცემა — აირჩიეთ უბანი',
    items,
    query: (t, s) => [t.number, t.name].some((v) => String(v || '').toLowerCase().includes(s)),
    meta: (t) =>
      t.lastReturnedAt
        ? `ბოლოს დაბრუნდა: ${fmtDate(t.lastReturnedAt)}${t.lastMemberName ? ' · ' + esc(t.lastMemberName) : ''}`
        : 'ჯერ არ გაცემულა',
    action: `${ico('hand-out')}გაცემა`,
    onPick: (t) => assignForm(t.id),
    emptyText: 'უბანი ვერ მოიძებნა',
  });
}

function quickReturnPicker() {
  const items = state.territories.filter(isAssigned);
  if (!items.length) return toast('გაცემული უბანი არ არის', 'error');
  quickPickModal({
    title: 'უბნის დაბრუნება — აირჩიეთ უბანი',
    items,
    query: (t, s) =>
      [t.number, t.name, t.current && t.current.memberName].some((v) => String(v || '').toLowerCase().includes(s)),
    meta: (t) =>
      `<span class="line">${ico('user')}${esc(t.current.memberName)}</span><span>ვადა: ${fmtDate(t.current.dueAt)} · ${daysLeftText(t.current.daysLeft)}</span>`,
    action: `${ico('return')}დაბრუნება`,
    onPick: (t) => returnForm(t.current.id),
    emptyText: 'უბანი ვერ მოიძებნა',
  });
}

function assignmentForm(id) {
  const a = byId(state.assignments, id);
  if (!a) return;
  const ctx = detailCtx;
  const members = state.members;
  const hasMember = members.some((m) => m.id === a.memberId);
  openModal({
    title: `ჩანაწერის რედაქტირება — №${a.territoryNumber}`,
    body: `<form id="asgForm" class="form">
      <label>წევრი<select name="memberId">${
        hasMember ? '' : `<option value="${a.memberId}" selected>${esc(a.memberName)} (წაშლილი წევრი)</option>`
      }${members
        .map((m) => `<option value="${m.id}" ${m.id === a.memberId ? 'selected' : ''}>${esc(m.name)}</option>`)
        .join('')}</select></label>
      <div class="row3">
        <label>გაცემა *<input type="date" name="assignedAt" value="${a.assignedAt}" required></label>
        <label>ვადა *<input type="date" name="dueAt" value="${a.dueAt}" required></label>
        <label>დაბრუნება<input type="date" name="returnedAt" value="${a.returnedAt || ''}"></label>
      </div>
      <p class="hint">დაბრუნების თარიღი ცარიელი = უბანი ისევ გაცემულია.</p>
      <label>შენიშვნა<input name="notes" value="${esc(a.notes || '')}"></label>
      <div class="form-actions"><button type="button" class="btn" data-close>გაუქმება</button><button type="submit" class="btn primary">შენახვა</button></div>
    </form>`,
    onMount(el) {
      const form = $('#asgForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          memberId: form.memberId.value,
          assignedAt: form.assignedAt.value,
          dueAt: form.dueAt.value,
          returnedAt: form.returnedAt.value || null,
          notes: form.notes.value,
        };
        const ok = await act(async () => {
          await api('PUT', `/api/assignments/${id}`, body);
          closeModal(false);
        }, 'ჩანაწერი შენახულია');
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

async function deleteAssignment(id) {
  const a = byId(state.assignments, id);
  if (!a) return;
  const ctx = detailCtx;
  const ok = await confirmDialog(
    `წავშალოთ ჩანაწერი: №${a.territoryNumber} — ${a.memberName}, ${fmtDate(a.assignedAt)}?`,
    { okLabel: 'წაშლა', danger: true }
  );
  if (!ok) return reopenDetail(ctx);
  const done = await act(() => api('DELETE', `/api/assignments/${id}`), 'ჩანაწერი წაიშალა');
  if (done) reopenDetail(ctx);
}

/* ---------- members ---------- */
function renderMembers() {
  $('#view-members').innerHTML = `
    ${pageHead(
      'წევრები',
      `${state.members.filter((m) => m.active).length} აქტიური · ${state.members.length} სულ`,
      `<button class="btn" data-action="member-import" title="სიის ჩასმა Excel-იდან ან CSV ფაილიდან">${ico('list')}სიის ჩასმა</button>
       <button class="btn primary" data-action="member-add">${ico('plus')}წევრის დამატება</button>`
    )}
    <div class="toolbar">
      <label class="search"><span class="sr-only">ძებნა</span>${ico('search')}<input type="search" id="memberSearch" placeholder="ძებნა სახელით ან ტელეფონით…" value="${esc(memberSearch)}"></label>
    </div>
    <div id="memberList"></div>`;
  $('#memberSearch').addEventListener('input', (e) => {
    memberSearch = e.target.value;
    renderMemberList();
  });
  renderMemberList();
}

function renderMemberList() {
  const q = memberSearch.trim().toLowerCase();
  const list = state.members.filter(
    (m) => !q || m.name.toLowerCase().includes(q) || String(m.phone || '').includes(q)
  );
  $('#memberList').innerHTML = list.length
    ? `<div class="panel flush"><div class="table-wrap"><table class="table"><thead><tr><th>სახელი</th><th>ტელეფონი</th><th>უბნები</th><th>სტატუსი</th><th></th></tr></thead><tbody>${list
        .map(
          (m) => `<tr class="${m.active ? '' : 'inactive'}">
          <td><a href="#" data-action="member-show" data-id="${m.id}"><b>${esc(m.name)}</b></a></td>
          <td>${m.phone ? `<a href="tel:${esc(m.phone)}">${esc(m.phone)}</a>` : '<span class="muted">—</span>'}</td>
          <td>${m.activeCount || '<span class="muted">0</span>'}${
            m.overdueCount ? ` <span class="pill overdue">${m.overdueCount} ვადაგადაცილებული</span>` : ''
          }</td>
          <td>${m.active ? 'აქტიური' : '<span class="muted">არააქტიური</span>'}</td>
          <td class="nowrap"><button class="icon-btn" data-action="member-edit" data-id="${m.id}" title="რედაქტირება">${ico('edit', '', 'რედაქტირება')}</button><button class="icon-btn" data-action="member-delete" data-id="${m.id}" title="წაშლა">${ico('trash', '', 'წაშლა')}</button></td>
        </tr>`
        )
        .join('')}</tbody></table></div></div>`
    : `<p class="empty">${state.members.length ? 'წევრი ვერ მოიძებნა' : 'ჯერ არცერთი წევრი არ არის დამატებული. დააჭირეთ „+ წევრის დამატება“.'}</p>`;
}

function showMember(id) {
  const m = byId(state.members, id);
  if (!m) return;
  detailCtx = { type: 'member', id };
  const current = state.territories.filter((t) => t.current && t.current.memberId === id);
  const history = state.assignments
    .filter((a) => a.memberId === id)
    .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  openModal({
    title: m.name,
    wide: true,
    body: `
      <div class="member-info">
        ${m.phone ? `<div class="line">${ico('phone')}<a href="tel:${esc(m.phone)}" class="nowrap">${esc(m.phone)}</a></div>` : ''}
        ${m.email ? `<div class="line">${ico('mail')}<a href="mailto:${esc(m.email)}">${esc(m.email)}</a></div>` : ''}
        ${m.notes ? `<div class="muted line">${ico('note')}${esc(m.notes)}</div>` : ''}
        <div>${m.active ? '<span class="c-available"><span class="dot available"></span>აქტიური</span>' : '<span class="muted"><span class="dot"></span>არააქტიური</span>'}</div>
      </div>
      <div class="btn-row">
        <button class="btn" data-action="member-edit" data-id="${m.id}">${ico('edit')}რედაქტირება</button>
        <button class="btn danger" data-action="member-delete" data-id="${m.id}">${ico('trash')}წაშლა</button>
      </div>
      <h3>მიმდინარე უბნები (${current.length})</h3>
      ${
        current.length
          ? `<div class="table-wrap"><table class="table"><thead><tr><th>უბანი</th><th>სტატუსი</th><th>გაცემა</th><th>ვადა</th><th></th></tr></thead><tbody>${current
              .map(
                (t) => `<tr>
                <td><a href="#" data-action="terr-show" data-id="${t.id}"><b>${esc(terrTitle(t))}</b></a></td>
                <td><span class="status-pill ${t.status}">${STATUS[t.status].label}</span></td>
                <td>${fmtDate(t.current.assignedAt)}</td>
                <td class="c-${t.status}">${fmtDate(t.current.dueAt)}<div class="small">${daysLeftText(t.current.daysLeft)}</div></td>
                <td class="nowrap"><button class="btn sm primary" data-action="return" data-id="${t.current.id}">${ico('return')}დაბრუნება</button></td></tr>`
              )
              .join('')}</tbody></table></div>`
          : '<p class="empty">ამჟამად უბანი არ აქვს</p>'
      }
      <h3>ისტორია (${history.length})</h3>
      ${
        history.length
          ? `<div class="table-wrap"><table class="table"><thead><tr><th>უბანი</th><th>გაცემა</th><th>ვადა</th><th>დაბრუნება</th><th>შენიშვნა</th></tr></thead><tbody>${history
              .map(
                (a) => `<tr><td>№${esc(a.territoryNumber)}</td><td>${fmtDate(a.assignedAt)}</td><td>${fmtDate(a.dueAt)}</td>
                <td>${a.returnedAt ? fmtDate(a.returnedAt) : '<span class="c-assigned">გაცემულია</span>'}</td><td class="small">${esc(a.notes || '')}</td></tr>`
              )
              .join('')}</tbody></table></div>`
          : '<p class="empty">ისტორია ცარიელია</p>'
      }`,
  });
}

function memberForm(m) {
  const isEdit = !!m;
  const ctx = detailCtx;
  openModal({
    title: isEdit ? `წევრის რედაქტირება — ${m.name}` : 'ახალი წევრი',
    body: `<form id="memberForm" class="form">
      <label>სახელი, გვარი *<input name="name" required value="${esc(m ? m.name : '')}"></label>
      <div class="row2">
        <label>ტელეფონი<input name="phone" value="${esc(m ? m.phone : '')}" placeholder="5XX XX XX XX"></label>
        <label>ელფოსტა<input name="email" type="email" value="${esc(m ? m.email : '')}"></label>
      </div>
      <label>შენიშვნა<textarea name="notes" rows="2">${esc(m ? m.notes : '')}</textarea></label>
      <label class="check"><input type="checkbox" name="active" ${!m || m.active ? 'checked' : ''}> აქტიური (შეუძლია უბნის აღება)</label>
      <div class="form-actions"><button type="button" class="btn" data-close>გაუქმება</button><button type="submit" class="btn primary">შენახვა</button></div>
    </form>`,
    onMount(el) {
      const form = $('#memberForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          name: form.name.value,
          phone: form.phone.value,
          email: form.email.value,
          notes: form.notes.value,
          active: form.active.checked,
        };
        const ok = await act(async () => {
          if (isEdit) await api('PUT', `/api/members/${m.id}`, body);
          else await api('POST', '/api/members', body);
          closeModal(false);
        }, 'წევრი შენახულია');
        if (ok) reopenDetail(ctx);
      });
    },
  });
}

/* ---------- წევრების ჯგუფურად დამატება: Excel-ის მსგავსი ცხრილი (ჩასმა, აკრეფა, მონიშვნა, ფაილი) ---------- */
function memberImportForm() {
  const TP = window.Ubnebi && Ubnebi.tableParse;
  if (!TP) return toast('სიის გარჩევის მოდული ვერ ჩაიტვირთა', 'error');
  const COLS = ['name', 'phone', 'email', 'notes', 'active'];
  const COL_LABEL = { name: 'სახელი, გვარი', phone: 'ტელეფონი', email: 'ელფოსტა', notes: 'შენიშვნა', active: 'აქტიური' };
  const STATUS_LABEL = { ok: '', empty: 'სახელი ცარიელია', exists: 'უკვე არსებობს', duplicate: 'სიაში ორჯერაა' };
  const MIN_ROWS = 8;
  const LAST = COLS.length - 1;
  const existing = state.members.map((m) => m.name);
  let members = [];
  let onMouseUp = null; // გადათრევის დასასრული — დოკუმენტზე, მოდალის დახურვისას იხსნება
  let onMouseMove = null; // გადათრევა ცხრილის გარეთაც (ავტო-სქროლი)

  const cellHtml = (col, value) => {
    const c = COLS.indexOf(col);
    return col === 'active'
      ? `<td class="sheet__check" data-c="${c}"><input type="checkbox" data-col="${col}" ${value === false ? '' : 'checked'} aria-label="აქტიური"></td>`
      : `<td data-c="${c}"><input type="text" data-col="${col}" value="${esc(value || '')}" aria-label="${COL_LABEL[col]}" autocomplete="off" spellcheck="false"></td>`;
  };
  const rowHtml = (n, r = {}) =>
    `<tr><td class="sheet__n" title="სტრიქონის მონიშვნა">${n}</td>${COLS.map((c) => cellHtml(c, r[c])).join('')}<td class="sheet__status"></td><td class="sheet__del"><button type="button" class="icon-btn" data-del title="სტრიქონის წაშლა">${ico('trash', '', 'სტრიქონის წაშლა')}</button></td></tr>`;

  openModal({
    title: 'წევრების სიის ჩასმა',
    wide: true,
    onClose: () => {
      if (onMouseUp) document.removeEventListener('mouseup', onMouseUp);
      if (onMouseMove) document.removeEventListener('mousemove', onMouseMove);
    },
    body: `<form id="importForm" class="form">
      <p class="hint">ცხრილი Excel-ივით მუშაობს: დააწკაპუნეთ უჯრაზე და ჩასვით (Ctrl+V) Excel-ში დაკოპირებული სტრიქონები — ისინი სვეტებად დალაგდება; სათაურის სტრიქონი (სახელი / ტელეფონი / ელფოსტა…) თავად ამოიცნობა. მონიშვნა — გადათრევით, Shift+დაწკაპუნებით ან Shift+ისრებით; № — მთელი სტრიქონი, სვეტის სათაური — მთელი სვეტი; Ctrl+C / Ctrl+X / Ctrl+V — კოპირება, ამოჭრა, ჩასმა; Delete — გასუფთავება.</p>
      <div class="sheet-head">
        <label class="sheet-count">რამდენი წევრი დაემატება<input type="number" id="sheetCount" min="1" max="500" step="1" value="${MIN_ROWS}"></label>
        <span class="hint">ცხრილს ზუსტად ამდენი სტრიქონი ექნება; ჩასმისას ან Enter-ზე საჭიროებისამებრ ემატება.</span>
      </div>
      <div class="sheet-wrap">
        <table class="sheet" id="sheet">
          <thead><tr><th class="sheet__n" title="ყველას მონიშვნა">#</th>${COLS.map((c, i) => `<th data-c="${i}" title="სვეტის მონიშვნა">${COL_LABEL[c]}</th>`).join('')}<th>სტატუსი</th><th class="sheet__del"></th></tr></thead>
          <tbody id="sheetBody">${Array.from({ length: MIN_ROWS }, (_, i) => rowHtml(i + 1)).join('')}</tbody>
        </table>
      </div>
      <div class="btn-row sheet-tools" style="margin:0;padding:0">
        <button type="button" class="btn sm" id="sheetAddRow">${ico('plus')}სტრიქონი</button>
        <label class="btn sm">${ico('upload')}ფაილიდან (CSV, TSV)<input type="file" name="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" hidden></label>
        <button type="button" class="btn sm" id="sheetDelRows" hidden>${ico('trash')}სტრიქონების წაშლა</button>
        <button type="button" class="btn sm" id="sheetClear">${ico('close')}გასუფთავება</button>
        <span class="hint" id="sheetSel"></span>
        <span class="import-summary" id="importSummary"></span>
      </div>
      <p class="hint">Excel-ის .xlsx ფაილი პირდაპირ არ იკითხება — ან დააკოპირეთ უჯრები, ან შეინახეთ CSV-ად (ფაილი → შენახვა როგორც → CSV UTF-8).</p>
      <div class="form-actions">
        <button type="button" class="btn" data-close>გაუქმება</button>
        <button type="submit" class="btn primary" id="importSubmit" disabled>${ico('plus')}დამატება</button>
      </div>
    </form>`,
    onMount(el) {
      const form = $('#importForm', el);
      const table = $('#sheet', el);
      const body = $('#sheetBody', el);
      const summary = $('#importSummary', el);
      const submit = $('#importSubmit', el);
      const selInfo = $('#sheetSel', el);
      const delRowsBtn = $('#sheetDelRows', el);
      const rowsEl = () => $$('tr', body);
      const inputAt = (tr, col) => $(`[data-col="${col}"]`, tr);
      const cellAt = (r, c) => {
        const tr = rowsEl()[r];
        return tr ? $(`td[data-c="${c}"]`, tr) : null;
      };
      const readRow = (tr) => ({
        name: inputAt(tr, 'name').value,
        phone: inputAt(tr, 'phone').value,
        email: inputAt(tr, 'email').value,
        notes: inputAt(tr, 'notes').value,
        active: inputAt(tr, 'active').checked ? 'დიახ' : 'არა',
      });
      const isBlank = (tr) => ['name', 'phone', 'email', 'notes'].every((c) => !inputAt(tr, c).value.trim());
      const renumber = () => rowsEl().forEach((tr, i) => ($('.sheet__n', tr).textContent = i + 1));
      const countEl = $('#sheetCount', el);
      const syncCount = () => (countEl.value = rowsEl().length);
      const addRow = (values) => {
        body.insertAdjacentHTML('beforeend', rowHtml(rowsEl().length + 1, values || {}));
        syncCount();
        return body.lastElementChild;
      };
      const ensureRows = (n) => {
        while (rowsEl().length < n) addRow();
      };
      /** ცხრილს ზუსტად n სტრიქონი: ბოლოდან მხოლოდ ცარიელი სტრიქონები იშლება. */
      const setRowCount = (n) => {
        n = Math.max(1, Math.min(500, Math.round(Number(n) || 0)));
        ensureRows(n);
        let trs = rowsEl();
        while (trs.length > n && isBlank(trs[trs.length - 1])) {
          trs[trs.length - 1].remove();
          trs = rowsEl();
        }
        if (trs.length > n) toast(`ბოლო შევსებული სტრიქონი ${trs.length}-ეა — ${n}-მდე ვერ შემცირდება, ჯერ გაასუფთავეთ`, 'warning');
        syncCount();
        renumber();
        clearSel();
        recompute();
      };
      countEl.addEventListener('change', () => setRowCount(countEl.value));
      countEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          setRowCount(countEl.value);
          focusCell(0, 0);
        }
      });
      const focusCell = (r, c) => {
        const td = cellAt(r, c);
        if (td) $('input', td).focus();
      };
      const pos = (input) => {
        const td = input.closest('td[data-c]');
        return td ? { r: rowsEl().indexOf(td.closest('tr')), c: Number(td.dataset.c) } : null;
      };

      /* ---- მონიშვნა (Excel-ის დიაპაზონი): anchor — საიდან დაიწყო, focus — სად მიდის ---- */
      let sel = null; // { r1, c1, r2, c2 } ნორმალიზებული
      let anchor = null;
      let dragging = false;
      const selSize = () => (sel ? (sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1) : 0);
      const fullRows = () => sel && sel.c1 === 0 && sel.c2 === LAST;
      const renderSel = () => {
        $$('td.sel', body).forEach((td) => td.classList.remove('sel'));
        if (sel) for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) cellAt(r, c)?.classList.add('sel');
        const n = selSize();
        selInfo.textContent = n > 1 ? `მონიშნულია ${sel.r2 - sel.r1 + 1}×${sel.c2 - sel.c1 + 1} · Ctrl+C კოპირება · Delete გასუფთავება` : '';
        delRowsBtn.hidden = !(fullRows() && n);
        if (!delRowsBtn.hidden) delRowsBtn.innerHTML = `${ico('trash')}სტრიქონების წაშლა (${sel.r2 - sel.r1 + 1})`;
      };
      const setRange = (a, b) => {
        sel = { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) };
        renderSel();
      };
      const clearSel = () => {
        sel = null;
        renderSel();
      };
      const cellValue = (r, c) => {
        const input = $('input', cellAt(r, c));
        return input.type === 'checkbox' ? (input.checked ? 'დიახ' : 'არა') : input.value;
      };
      const setCellValue = (r, c, v) => {
        const input = $('input', cellAt(r, c));
        if (input.type === 'checkbox') input.checked = TP.parseActive(v);
        else input.value = COLS[c] === 'phone' ? TP.normalizePhone(v) : v;
      };
      const rangeTsv = () => {
        const lines = [];
        for (let r = sel.r1; r <= sel.r2; r++) {
          const cells = [];
          for (let c = sel.c1; c <= sel.c2; c++) cells.push(cellValue(r, c));
          lines.push(cells.join('\t'));
        }
        return lines.join('\n');
      };
      const clearRange = () => {
        for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) setCellValue(r, c, c === LAST ? 'დიახ' : '');
        recompute();
      };

      /** ყველა სტრიქონის შემოწმება: სტატუსის უჯრა, ჯამი, ღილაკი. */
      const recompute = () => {
        const trs = rowsEl();
        const rows = trs.map((tr) => {
          const r = readRow(tr);
          return [r.name, r.phone, r.email, r.notes, r.active];
        });
        const all = TP.toMembers(rows, COLS, false, existing);
        members = [];
        all.forEach((m, i) => {
          const tr = trs[i];
          const blank = isBlank(tr);
          const cell = $('.sheet__status', tr);
          tr.classList.toggle('sheet__row--skip', !blank && m.status !== 'ok');
          if (blank) cell.innerHTML = '';
          else if (m.status === 'ok') {
            cell.innerHTML = `<span class="status-pill available">${m.active ? 'დაემატება' : 'დაემატება · არააქტიური'}</span>`;
            members.push(m);
          } else cell.innerHTML = `<span class="status-pill dueSoon">${STATUS_LABEL[m.status]}</span>`;
        });
        const skipped = all.filter((m, i) => !isBlank(trs[i]) && m.status !== 'ok').length;
        summary.innerHTML = members.length || skipped ? `<span class="status-pill available">${members.length} დაემატება</span>${skipped ? `<span class="status-pill">${skipped} გამოტოვდება</span>` : ''}` : '';
        submit.disabled = !members.length;
        submit.innerHTML = `${ico('plus')}დამატება${members.length ? ` (${members.length})` : ''}`;
      };
      let timer;
      const schedule = () => {
        clearTimeout(timer);
        timer = setTimeout(recompute, 150);
      };

      /** ჩასმული ბლოკის ჩაწერა: startRow/startCol-იდან; სათაურიანი ბლოკი — სვეტების როლების მიხედვით. */
      const fillFrom = (text, startRow, startCol) => {
        const { rows } = TP.parse(text);
        if (!rows.length) return;
        const g = TP.guessMapping(rows);
        const data = g.header ? rows.slice(1) : rows;
        const target = g.header ? g.mapping : rows[0].map((_, j) => COLS[startCol + j] || 'skip');
        ensureRows(startRow + data.length);
        data.forEach((r, i) => {
          target.forEach((role, j) => {
            const c = COLS.indexOf(role);
            if (c >= 0) setCellValue(startRow + i, c, r[j] || '');
          });
        });
        recompute();
        // ჩასმული ბლოკი მონიშნული რჩება, როგორც Excel-ში
        const cols = target.map((role) => COLS.indexOf(role)).filter((c) => c >= 0);
        if (cols.length) setRange({ r: startRow, c: Math.min(...cols) }, { r: startRow + data.length - 1, c: Math.max(...cols) });
        focusCell(startRow, Math.min(...(cols.length ? cols : [0])));
      };

      /* ---- თაგვი: დაწკაპუნება/გადათრევა უჯრებზე, № — სტრიქონი, სათაური — სვეტი ---- */
      body.addEventListener('mousedown', (e) => {
        const nCell = e.target.closest('td.sheet__n');
        if (nCell) {
          e.preventDefault();
          const r = rowsEl().indexOf(nCell.closest('tr'));
          if (e.shiftKey && anchor) setRange({ r: anchor.r, c: 0 }, { r, c: LAST });
          else {
            anchor = { r, c: 0 };
            setRange({ r, c: 0 }, { r, c: LAST });
          }
          focusCell(r, 0);
          dragging = 'rows';
          return;
        }
        const td = e.target.closest('td[data-c]');
        if (!td) return;
        const p = { r: rowsEl().indexOf(td.closest('tr')), c: Number(td.dataset.c) };
        if (e.shiftKey && anchor) {
          e.preventDefault();
          setRange(anchor, p);
          return;
        }
        anchor = p;
        clearSel();
        dragging = 'cells';
      });
      const wrap = table.parentElement;
      let pointer = null;
      let raf = 0;
      /** მონიშვნის გაგრძელება იმ უჯრამდე, რომელიც ეკრანის (x, y) წერტილშია. */
      const extendTo = (x, y) => {
        const hit = document.elementFromPoint(x, y);
        const td = hit && hit.closest('td[data-c], td.sheet__n');
        if (!td || !body.contains(td)) return;
        const r = rowsEl().indexOf(td.closest('tr'));
        const c = td.dataset.c !== undefined ? Number(td.dataset.c) : 0;
        if (dragging === 'rows') setRange({ r: anchor.r, c: 0 }, { r, c: LAST });
        else if (r !== anchor.r || c !== anchor.c || sel) {
          table.classList.add('sheet--dragging');
          setRange(anchor, { r, c });
        }
      };
      /** კიდესთან (ან ცხრილის გარეთ) გაჩერებული თაგვი ცხრილს ასქროლებს და მონიშვნას აგრძელებს. */
      const EDGE = 28;
      let lastTick = 0;
      const tick = () => {
        raf = 0;
        if (!dragging || !pointer) return;
        const now = performance.now();
        const dt = Math.min(100, lastTick ? now - lastTick : 16); // კადრების სიხშირისგან დამოუკიდებლად
        lastTick = now;
        const b = wrap.getBoundingClientRect();
        // რაც უფრო შორსაა თაგვი კიდიდან, მით სწრაფად სქროლავს (0.3–1.5 px/ms)
        const step = (over) => Math.round(dt * (0.3 + Math.min(1.2, Math.max(0, over) / 50)));
        let moved = false;
        if (pointer.y < b.top + EDGE && wrap.scrollTop > 0) {
          wrap.scrollTop -= step(b.top + EDGE - pointer.y);
          moved = true;
        } else if (pointer.y > b.bottom - EDGE && wrap.scrollTop + wrap.clientHeight < wrap.scrollHeight) {
          wrap.scrollTop += step(pointer.y - (b.bottom - EDGE));
          moved = true;
        }
        if (pointer.x < b.left + EDGE && wrap.scrollLeft > 0) {
          wrap.scrollLeft -= step(b.left + EDGE - pointer.x);
          moved = true;
        } else if (pointer.x > b.right - EDGE && wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth) {
          wrap.scrollLeft += step(pointer.x - (b.right - EDGE));
          moved = true;
        }
        if (moved || pointer.x < b.left || pointer.x > b.right || pointer.y < b.top || pointer.y > b.bottom) {
          const x = Math.min(b.right - EDGE, Math.max(b.left + EDGE, pointer.x));
          const y = Math.min(b.bottom - EDGE, Math.max(b.top + EDGE + 40, pointer.y)); // 40 — მიმაგრებული სათაური
          extendTo(x, y);
        }
        raf = setTimeout(tick, 16);
      };
      onMouseMove = (e) => {
        if (!dragging || !anchor) return;
        pointer = { x: e.clientX, y: e.clientY };
        extendTo(e.clientX, e.clientY);
        if (!raf) raf = setTimeout(tick, 16);
      };
      document.addEventListener('mousemove', onMouseMove);
      onMouseUp = () => {
        dragging = false;
        pointer = null;
        lastTick = 0;
        if (raf) clearTimeout(raf);
        raf = 0;
        table.classList.remove('sheet--dragging');
      };
      document.addEventListener('mouseup', onMouseUp);
      $('thead', table).addEventListener('click', (e) => {
        const th = e.target.closest('th');
        if (!th) return;
        const last = rowsEl().length - 1;
        if (th.classList.contains('sheet__n')) {
          anchor = { r: 0, c: 0 };
          setRange({ r: 0, c: 0 }, { r: last, c: LAST });
        } else if (th.dataset.c !== undefined) {
          const c = Number(th.dataset.c);
          anchor = { r: 0, c };
          setRange({ r: 0, c }, { r: last, c });
        }
        focusCell(anchor.r, anchor.c);
      });

      /* ---- კლავიატურა ---- */
      body.addEventListener('keydown', (e) => {
        const input = e.target.closest('input');
        if (!input) return;
        const p = pos(input);
        if (!p) return;
        const lastRow = rowsEl().length - 1;
        const ctrl = e.ctrlKey || e.metaKey;
        if (ctrl && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          anchor = { r: 0, c: 0 };
          setRange({ r: 0, c: 0 }, { r: lastRow, c: LAST });
          return;
        }
        if (e.key === 'Escape' && sel) {
          e.preventDefault();
          e.stopPropagation();
          clearSel();
          return;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && selSize() > 1) {
          e.preventDefault();
          clearRange();
          return;
        }
        const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        if (e.shiftKey && arrows[e.key]) {
          e.preventDefault();
          if (!anchor) anchor = p;
          const cur = sel ? { r: sel.r1 === anchor.r ? sel.r2 : sel.r1, c: sel.c1 === anchor.c ? sel.c2 : sel.c1 } : anchor;
          const next = { r: Math.min(lastRow, Math.max(0, cur.r + arrows[e.key][0])), c: Math.min(LAST, Math.max(0, cur.c + arrows[e.key][1])) };
          setRange(anchor, next);
          return;
        }
        if (e.key === 'Enter' || e.key === 'ArrowDown') {
          e.preventDefault();
          if (e.key === 'Enter' && p.r === lastRow) addRow();
          clearSel();
          focusCell(p.r + 1, p.c);
          anchor = { r: p.r + 1, c: p.c };
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          clearSel();
          if (p.r > 0) focusCell(p.r - 1, p.c);
          anchor = { r: Math.max(0, p.r - 1), c: p.c };
        } else if (!ctrl && e.key.length === 1 && selSize() > 1) {
          clearSel(); // აკრეფა მონიშვნას ხსნის, სიმბოლო ფოკუსირებულ უჯრაში ჩაიწერება
        }
      });
      body.addEventListener('focusin', (e) => {
        const p = pos(e.target);
        if (p && !dragging && !e.shiftKey) {
          if (!sel || p.r < sel.r1 || p.r > sel.r2 || p.c < sel.c1 || p.c > sel.c2) {
            anchor = p;
            if (sel) clearSel();
          }
        }
      });

      /* ---- ბუფერი: კოპირება/ამოჭრა დიაპაზონისა, ჩასმა ბლოკისა ---- */
      const onCopy = (e, cut) => {
        const input = e.target.closest('input');
        if (!input) return;
        const p = pos(input);
        if (!p) return;
        const textSelected = input.type !== 'checkbox' && input.selectionStart !== input.selectionEnd;
        if (!sel && textSelected) return; // ჩვეულებრივი ტექსტის კოპირება უჯრის შიგნით
        if (!sel) setRange(p, p);
        e.preventDefault();
        e.clipboardData.setData('text/plain', rangeTsv());
        if (cut) clearRange();
      };
      body.addEventListener('copy', (e) => onCopy(e, false));
      body.addEventListener('cut', (e) => onCopy(e, true));
      body.addEventListener('paste', (e) => {
        const input = e.target.closest('input');
        if (!input) return;
        const text = (e.clipboardData || window.clipboardData).getData('text');
        const p = pos(input);
        if (!p) return;
        if (!/[\t\n\r]/.test(text) && input.type !== 'checkbox' && !sel) return; // ერთი უჯრა — ჩვეულებრივი ჩასმა
        e.preventDefault();
        const start = sel ? { r: sel.r1, c: sel.c1 } : p;
        fillFrom(text, start.r, start.c);
      });

      body.addEventListener('input', schedule);
      body.addEventListener('change', (e) => {
        if (e.target.dataset.col === 'phone') e.target.value = TP.normalizePhone(e.target.value);
        schedule();
      });
      body.addEventListener('click', (e) => {
        const del = e.target.closest('[data-del]');
        if (!del) return;
        const tr = del.closest('tr');
        if (rowsEl().length > 1) tr.remove();
        else ['name', 'phone', 'email', 'notes'].forEach((c) => (inputAt(tr, c).value = ''));
        syncCount();
        renumber();
        clearSel();
        recompute();
      });
      delRowsBtn.addEventListener('click', () => {
        if (!fullRows()) return;
        const first = sel.r1;
        rowsEl()
          .slice(sel.r1, sel.r2 + 1)
          .forEach((tr) => tr.remove());
        ensureRows(1);
        syncCount();
        renumber();
        clearSel();
        recompute();
        focusCell(Math.min(first, rowsEl().length - 1), 0);
      });
      $('#sheetAddRow', el).addEventListener('click', () => inputAt(addRow(), 'name').focus());
      $('#sheetClear', el).addEventListener('click', () => {
        const n = Math.max(1, Math.min(500, Number(countEl.value) || MIN_ROWS));
        body.innerHTML = Array.from({ length: n }, (_, i) => rowHtml(i + 1)).join('');
        clearSel();
        recompute();
        focusCell(0, 0);
      });
      form.file.addEventListener('change', async () => {
        const f = form.file.files[0];
        if (!f) return;
        const text = await f.text();
        form.file.value = '';
        const first = rowsEl().findIndex(isBlank);
        fillFrom(text, first < 0 ? rowsEl().length : first, 0);
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        recompute();
        const ok = members.slice();
        if (!ok.length) return;
        submit.disabled = true;
        let done = 0;
        const success = await act(async () => {
          for (const m of ok) {
            submit.innerHTML = `<span class="spinner"></span> ${done + 1} / ${ok.length}`;
            await api('POST', '/api/members', { name: m.name, phone: m.phone, email: m.email, notes: m.notes, active: m.active });
            done++;
          }
          closeModal(false);
        }, `დაემატა ${ok.length} წევრი`);
        if (!success) {
          submit.disabled = false;
          submit.innerHTML = `${ico('plus')}დამატება (${ok.length - done})`;
          if (done) toast(`დაემატა ${done}, დანარჩენი ვერა — შეასწორეთ და სცადეთ ისევ`, 'warning');
        }
      });
      recompute();
      countEl.focus();
      countEl.select();
    },
  });
}

async function deleteMember(id) {
  const m = byId(state.members, id);
  if (!m) return;
  if (m.activeCount) return toast('წევრს გაცემული უბანი აქვს — ჯერ დააბრუნეთ', 'error');
  const ok = await confirmDialog(`წავშალოთ წევრი „${m.name}“? ისტორიაში სახელი შენარჩუნდება.`, {
    okLabel: 'წაშლა',
    danger: true,
  });
  if (!ok) return;
  detailCtx = null;
  await act(() => api('DELETE', `/api/members/${id}`), 'წევრი წაიშალა');
}

/* ---------- settings ---------- */
/* ---------------- კრება Google Drive-ზე (პარამეტრები) ---------------- */
const ROLE_LABEL = { owner: 'მფლობელი', editor: 'რედაქტორი', viewer: 'მნახველი', writer: 'რედაქტორი', reader: 'მნახველი' };

function driveConfigForm() {
  const c = Drive.config() || {};
  const fromBuild = !!window.UBNEBI_GOOGLE;
  return `<details class="drive-cfg" ${c.clientId ? '' : 'open'}>
    <summary>Google Cloud-ის კონფიგურაცია ${c.clientId ? '(მითითებულია)' : '— საჭიროა ერთხელ'}</summary>
    <p class="hint">როგორ შეიქმნას — <code>spike/README.md</code>, 1-ლი პუნქტი. ${fromBuild ? 'აწყობისას ჩაწერილია; აქ შეყვანილი მას გადაფარავს.' : 'ინახება ამ ბრაუზერში.'}</p>
    <form id="drvCfg" class="form">
      <label>OAuth Client ID<input name="clientId" value="${esc(c.clientId || '')}" placeholder="….apps.googleusercontent.com"></label>
      <div class="row2">
        <label>API key (Picker)<input name="apiKey" value="${esc(c.apiKey || '')}" placeholder="AIza…"></label>
        <label>Project number<input name="appId" value="${esc(c.appId || '')}" placeholder="123456789012"></label>
      </div>
      <div class="btn-row"><button class="btn" type="submit">შენახვა</button><button class="btn" type="button" id="drvCfgClear">წაშლა</button></div>
    </form></details>`;
}

/** მოწვევის პირადი ბმული: საქაღალდე + ორი ფაილი (Picker მხოლოდ მათ აჩვენებს) + კრების სახელი. */
function inviteLink(f, appUrl) {
  const q = new URLSearchParams({ join: f.id });
  if (f.dbId && f.packId) q.set('f', `${f.dbId},${f.packId}`);
  if (state.settings.congregationName) q.set('n', state.settings.congregationName);
  return `${appUrl}?${q}`;
}

function renderDrivePanel() {
  const box = $('#drivePanel');
  if (!box || !window.Drive) return;
  const cfg = Drive.config();
  const st = Drive.state;
  const appUrl = location.origin + location.pathname;
  let body;
  if (!cfg) {
    body = `<p>კრების საერთო მონაცემები Google Drive-ზე ინახება — მფლობელის ანგარიშში; სხვები მოწვევით უერთდებიან. ჯერ Google Cloud-ის კონფიგურაცია მიუთითეთ.</p>${driveConfigForm()}`;
  } else if (!Drive.signedIn()) {
    body = `<p>კრების საერთო მონაცემები Google Drive-ზე ინახება — მფლობელის ანგარიშში. შედით Google-ით, რომ კრება შექმნათ ან მოწვევას დაეთანხმოთ.</p>
      ${st.folder ? `<p>არჩეული კრება: <b>${esc(st.folder.name)}</b></p>` : ''}
      <div class="btn-row"><button class="btn primary" id="drvLogin">${ico('cloud')}შესვლა Google-ით</button>${st.email ? `<span class="muted small">ბოლოს: ${esc(st.email)}</span>` : ''}</div>
      ${driveConfigForm()}`;
  } else if (!st.folder) {
    body = `<p>შესული ხართ როგორც <b>${esc(st.email)}</b> <button class="btn sm" id="drvLogout">გასვლა</button></p>
      <div class="row2">
        <div>
          <h3>ახალი კრება</h3>
          <p class="hint">საქაღალდე თქვენს Drive-ში შეიქმნება, ახლანდელი მონაცემები მაშინვე გამოქვეყნდება.</p>
          <form id="drvCreate" class="form">
            <label>კრების დასახელება<input name="name" value="${esc(state.settings.congregationName)}" required placeholder="მაგ. ზუგდიდი სამხრეთი"></label>
            <button class="btn primary" type="submit">შექმნა</button>
          </form>
        </div>
        <div>
          <h3>შეერთება</h3>
          <p class="hint">თუ მოწვევა მიიღეთ (წერილი Drive-იდან), აირჩიეთ გაზიარებული საქაღალდე „უბნები — …“.</p>
          <button class="btn" id="drvJoin">${ico('folder')}საქაღალდის არჩევა</button>
        </div>
      </div>
      <div id="drvMine"></div>
      ${driveConfigForm()}`;
  } else {
    const f = st.folder;
    const owner = f.role === 'owner';
    body = `<p><b>${esc(f.name)}</b>${f.webViewLink ? ` <a href="${esc(f.webViewLink)}" target="_blank" rel="noopener">Drive-ში ნახვა ${ico('external')}</a>` : ''}<br>
        <span class="muted">თქვენ: ${esc(st.email)} — ${ROLE_LABEL[f.role] || f.role}${f.ownerEmail && !owner ? ` · მფლობელი: ${esc(f.ownerEmail)}` : ''}</span></p>
      <table class="table sync-info"><tbody>
        <tr><td>საერთო ასლი (Drive)</td><td>${
          baseInfo
            ? `ვერსია ${baseInfo.rev}${baseInfo.updatedAt ? ` · ბოლო ცვლილება <b>${esc(fmtWhen(baseInfo.updatedAt, true))}</b>` : ''}${baseInfo.updatedBy ? ` — ${esc(baseInfo.updatedBy)}` : ''}`
            : 'ჯერ არ ჩამოსულა'
        }</td></tr>
        <tr><td>ბოლო განახლება ამ მოწყობილობაზე</td><td>${LocalStore.meta.lastPullAt ? esc(fmtWhen(LocalStore.meta.lastPullAt, true)) : '—'}</td></tr>
        <tr><td>ბოლო გამოქვეყნება აქედან</td><td>${LocalStore.meta.lastPushAt ? esc(fmtWhen(LocalStore.meta.lastPushAt, true)) : '—'}</td></tr>
        <tr><td>გამოუქვეყნებელი ცვლილება</td><td>${LocalStore.meta.dirty ? `<b>${pendingCount === null ? 'არის' : pendingCount}</b> — ზოლში „გამოქვეყნება“` : 'არ არის'}</td></tr>
      </tbody></table>
      <div class="btn-row">
        <button class="btn sm" id="drvLeave">ამ მოწყობილობაზე კრების მოხსნა</button>
        <button class="btn sm" id="drvLogout">Google-იდან გასვლა</button>
        ${Drive.filesMissing() ? `<button class="btn sm primary" id="drvPickFiles">${ico('file')}ფაილების არჩევა (db.json, images.pack)</button>` : ''}
      </div>
      <div id="drvMembers"><p class="hint">წევრების სია იტვირთება…</p></div>
      ${owner ? '<div id="drvRoles"></div>' : ''}
      ${
        owner
          ? `<h3>მოწვევა</h3>
        <form id="drvInvite" class="form">
          <div class="row2">
            <label>Gmail<input name="email" type="email" required placeholder="name@gmail.com"></label>
            <label>როლი<select name="role">${roleOptions('writer:editor')}<option value="reader">მნახველი — მხოლოდ ნახვა</option></select></label>
          </div>
          <label>შეტყობინება წერილში<textarea name="message" rows="3">${esc(`გიწვევთ კრების უბნების პროგრამაში. გახსენით ეს ბმული და შედით Google-ით: ${inviteLink(f, appUrl)}`)}</textarea></label>
          <button class="btn primary" type="submit">მოწვევის გაგზავნა</button>
        </form>`
          : ''
      }
      ${driveConfigForm()}`;
  }
  box.innerHTML = `${panelHead('კრება Google Drive-ზე', 'cloud')}${body}`;
  bindDrivePanel(box);
}

function bindDrivePanel(box) {
  const on = (sel, ev, fn) => {
    const el = $(sel, box);
    if (el) el.addEventListener(ev, fn);
  };
  const busy = async (btn, fn) => {
    if (btn) btn.disabled = true;
    try {
      await fn();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
      renderSettings();
      renderSync();
    }
  };
  on('#drvCfg', 'submit', (e) => {
    e.preventDefault();
    const f = e.target;
    Drive.saveConfig({ clientId: f.clientId.value.trim(), apiKey: f.apiKey.value.trim(), appId: f.appId.value.trim() });
    toast('კონფიგურაცია შენახულია');
    renderSettings();
    renderSync();
  });
  on('#drvCfgClear', 'click', () => {
    Drive.saveConfig(null);
    renderSettings();
    renderSync();
  });
  on('#drvLogin', 'click', (e) => busy(e.target, () => driveSignInAndSync('select_account')));
  on('#drvLogout', 'click', () => {
    Drive.signOut();
    Sync.configure(null);
    renderSettings();
    renderSync();
  });
  on('#drvCreate', 'submit', (e) => {
    e.preventDefault();
    const name = e.target.name.value;
    busy($('button', e.target), async () => {
      await Drive.createCongregation(name);
      await LocalStore.sync.setDirty(true); // ლოკალური მონაცემები ახლავე უნდა გამოქვეყნდეს
      if (!state.settings.congregationName) await api('PUT', '/api/settings', { congregationName: name });
      Sync.configure(Drive.remote);
      toast('კრება შეიქმნა Drive-ზე — ქვეყნდება…');
      await runSync('push');
    });
  });
  on('#drvJoin', 'click', (e) =>
    busy(e.target, async () => {
      const folder = await Drive.joinByPicker();
      if (!folder) return;
      Sync.configure(Drive.remote);
      toast(`შეუერთდით: ${folder.name}`);
      await runSync('pull');
    })
  );
  on('#drvPickFiles', 'click', (e) =>
    busy(e.target, async () => {
      if (await Drive.pickFiles()) await runSync('pull');
    })
  );
  on('#drvLeave', 'click', async (e) => {
    const ok = await confirmDialog(
      'კრება ამ მოწყობილობაზე მოიხსნება; მონაცემები ლოკალურად რჩება, Drive-ზე — ხელუხლებელი. თავიდან შეერთება ნებისმიერ დროს შეგიძლიათ.',
      { okLabel: 'მოხსნა', danger: true }
    );
    if (!ok) return;
    busy(e.target, async () => {
      Sync.configure(null);
      await Drive.disconnect();
    });
  });
  on('#drvInvite', 'submit', (e) => {
    e.preventDefault();
    const f = e.target;
    busy($('button[type=submit]', f), async () => {
      const [driveRole, appRole] = f.role.value.split(':');
      await Drive.invite(f.email.value, driveRole, f.message.value);
      if (driveRole === 'writer') await setAppRole(f.email.value, appRole);
      toast(`მოწვევა გაიგზავნა: ${f.email.value.trim()}`);
    });
  });
  if ($('#drvMine', box)) loadMyCongregations(box);
  if ($('#drvMembers', box)) loadDriveMembers(box);
  if ($('#drvRoles', box)) renderRolesEditor($('#drvRoles', box));
}

/* ---------------- როლების რედაქტორი (მხოლოდ მფლობელი) ---------------- */
const allRoles = () => Ubnebi.domain.allRoles(state.settings);
const roleOptions = (selected) =>
  allRoles()
    .map((r) => `<option value="writer:${esc(r.id)}" ${selected === `writer:${r.id}` ? 'selected' : ''}>${esc(r.name)}</option>`)
    .join('');

/** რედაქტორის აპის როლი (settings.roleOf) — გამოქვეყნდება, რომ მის მოწყობილობაზეც მოქმედებდეს. */
async function setAppRole(email, roleId) {
  const roleOf = { ...(state.settings.roleOf || {}) };
  const e = String(email || '').trim().toLowerCase();
  if (!roleId || roleId === 'editor') delete roleOf[e];
  else roleOf[e] = roleId;
  await api('PUT', '/api/settings', { roleOf });
  await refresh();
  if (hasSync()) await runSync('push');
}

function renderRolesEditor(el) {
  const caps = Ubnebi.domain.CAPS;
  const custom = state.settings.roles || [];
  const capBoxes = (role, disabled) =>
    Object.entries(caps)
      .map(
        ([k, label]) =>
          `<label class="check"><input type="checkbox" data-cap="${k}" ${role.caps.includes(k) ? 'checked' : ''} ${disabled ? 'disabled' : ''}> ${esc(label)}</label>`
      )
      .join('');
  el.innerHTML = `<h3>როლები</h3>
    <p class="hint">რედაქტორს (Drive-ზე „რედაქტირების“ უფლებით) აპში შეგიძლიათ როლით შეუზღუდოთ, რისი გაკეთება შეუძლია — მაგ. მხოლოდ უბნების გაცემა/დაბრუნება. როლი ვინმეს წევრების სიაში ან მოწვევისას მიანიჭეთ. მნახველს არაფრის შეცვლა არ შეუძლია.</p>
    <div class="roles-list">
      ${Ubnebi.domain.BUILTIN_ROLES.map((r) => `<div class="role-card"><b>${esc(r.name)}</b> <span class="muted small">ჩაშენებული</span><div class="role-caps">${capBoxes(r, true)}</div></div>`).join('')}
      ${custom
        .map(
          (r) => `<div class="role-card" data-role="${esc(r.id)}">
            <div class="role-head"><input type="text" class="role-name" value="${esc(r.name)}" aria-label="როლის სახელი">
              <button class="btn sm danger" data-role-del="${esc(r.id)}" title="როლის წაშლა">${ico('trash', '', 'წაშლა')}</button></div>
            <div class="role-caps">${capBoxes(r, false)}</div>
          </div>`
        )
        .join('')}
    </div>
    <div class="btn-row">
      <button class="btn" id="roleAdd">${ico('plus')}ახალი როლი</button>
      <button class="btn primary" id="roleSave" ${custom.length ? '' : 'hidden'}>როლების შენახვა</button>
    </div>`;
  const collect = () =>
    $$('.role-card[data-role]', el).map((c) => ({
      id: c.dataset.role,
      name: $('.role-name', c).value,
      caps: $$('input[data-cap]:checked', c).map((i) => i.dataset.cap),
    }));
  const save = async (roles, msg) => {
    try {
      await api('PUT', '/api/settings', { roles });
      await refresh();
      if (view === 'settings') renderSettings();
      toast(msg);
      if (hasSync()) runSync('push');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  $('#roleAdd', el).addEventListener('click', () => save([...collect(), { name: `ახალი როლი ${custom.length + 1}`, caps: ['assign'] }], 'როლი დაემატა — მონიშნეთ უფლებები და შეინახეთ'));
  $('#roleSave', el).addEventListener('click', () => save(collect(), 'როლები შეინახა'));
  $$('[data-role-del]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmDialog('როლი წაიშლება; ვისაც ეს როლი ჰქონდა, „რედაქტორი — ყველაფერი“ გახდება. გავაგრძელოთ?', { okLabel: 'წაშლა', danger: true });
      if (ok) save(collect().filter((r) => r.id !== b.dataset.roleDel), 'როლი წაიშალა');
    })
  );
}

async function loadMyCongregations(box) {
  const el = $('#drvMine', box);
  let mine = [];
  try {
    mine = await Drive.listMine();
  } catch (e) {
    return;
  }
  if (!el.isConnected || !mine.length) return;
  el.innerHTML = `<h3>თქვენი კრებები</h3><div class="table-wrap"><table class="table"><tbody>${mine
    .map(
      (f) => `<tr><td><b>${esc(f.name)}</b><div class="small muted">${esc((f.owners || []).map((o) => o.emailAddress).join(', '))}</div></td>
        <td class="nowrap"><button class="btn sm primary" data-folder="${esc(f.id)}">არჩევა</button></td></tr>`
    )
    .join('')}</tbody></table></div>`;
  $$('button[data-folder]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const folder = await Drive.connect(b.dataset.folder);
        Sync.configure(Drive.remote);
        toast(`არჩეულია: ${folder.name}`);
        await runSync('pull');
      } catch (e) {
        toast(e.message, 'error');
      }
      renderSettings();
      renderSync();
    })
  );
}

async function loadDriveMembers(box) {
  const el = $('#drvMembers', box);
  let list;
  try {
    list = await Drive.members();
  } catch (e) {
    if (el.isConnected) el.innerHTML = '';
    return;
  }
  if (!el.isConnected) return;
  const owner = Drive.state.folder.role === 'owner';
  const me = Drive.state.email;
  el.innerHTML = `<h3>ვის აქვს წვდომა</h3><div class="table-wrap"><table class="table"><tbody>${list
    .map((p) => {
      const isMe = p.emailAddress === me;
      const label = ROLE_LABEL[p.role] || p.role;
      const appRole = (state.settings.roleOf || {})[String(p.emailAddress || '').toLowerCase()] || 'editor';
      const roleName = (allRoles().find((r) => r.id === appRole) || {}).name || '';
      const control =
        owner && p.role !== 'owner'
          ? `<select data-perm="${esc(p.id)}" data-email="${esc(p.emailAddress || '')}" aria-label="როლი">${roleOptions(p.role === 'writer' ? `writer:${appRole}` : '')}<option value="reader" ${p.role === 'reader' ? 'selected' : ''}>მნახველი — მხოლოდ ნახვა</option></select>
             <button class="btn sm danger" data-revoke="${esc(p.id)}" title="წვდომის მოხსნა">${ico('trash', '', 'წვდომის მოხსნა')}</button>`
          : p.role === 'writer'
            ? esc(roleName)
            : label;
      return `<tr><td>${esc(p.displayName || p.emailAddress)}${isMe ? ' <span class="muted">(თქვენ)</span>' : ''}<div class="small muted">${esc(p.emailAddress || '')}</div></td><td class="nowrap">${control}</td></tr>`;
    })
    .join('')}</tbody></table></div>`;
  $$('select[data-perm]', el).forEach((s) =>
    s.addEventListener('change', async () => {
      try {
        const [driveRole, appRole] = s.value.split(':');
        await Drive.changeRole(s.dataset.perm, driveRole);
        if (driveRole === 'writer') await setAppRole(s.dataset.email, appRole);
        toast('როლი შეიცვალა');
      } catch (e) {
        toast(e.message, 'error');
      }
    })
  );
  $$('button[data-revoke]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmDialog('წვდომა მოეხსნება — ის ვეღარ ნახავს კრების მონაცემებს Drive-ზე. გავაგრძელოთ?', { okLabel: 'მოხსნა', danger: true });
      if (!ok) return;
      try {
        await Drive.revoke(b.dataset.revoke);
        toast('წვდომა მოიხსნა');
        loadDriveMembers(box);
      } catch (e) {
        toast(e.message, 'error');
      }
    })
  );
}

function renderSettings() {
  const s = state.settings;
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  $('#view-settings').innerHTML = `
    ${pageHead('პარამეტრები', 'კრება, შეხსენებები, იერსახე, სარეზერვო ასლი')}
    ${SERVER_MODE ? '' : '<section class="panel" id="drivePanel"></section>'}
    <section class="panel">
      ${panelHead('კრება და ვადები', 'settings')}
      <form id="settingsForm" class="form">
        <label>კრების დასახელება<input name="congregationName" value="${esc(s.congregationName)}" placeholder="მაგ. თბილისი-ვაკე"></label>
        <div class="row2">
          <label>უბნის სტანდარტული ვადა (თვე)<input type="number" name="defaultMonths" min="1" max="24" value="${s.defaultMonths}" required></label>
          <label>გაფრთხილება ვადის გასვლამდე (დღე)<input type="number" name="warnDays" min="0" max="120" value="${s.warnDays}" required></label>
        </div>
        <label>შეხსენების ტექსტი — ვადაგადაცილებული<textarea name="reminderOverdue" rows="3">${esc(s.reminderOverdue)}</textarea></label>
        <label>შეხსენების ტექსტი — ვადა ახლოვდება<textarea name="reminderSoon" rows="3">${esc(s.reminderSoon)}</textarea></label>
        <p class="hint">ცვლადები: {name} — წევრი, {number} — უბნის №, {territory} — დასახელება, {assignedAt} — გაცემის თარიღი, {dueAt} — ვადა, {days} — დღეები.</p>
        <h3>უბნის ბარათები</h3>
        <div class="row2">
          <label>ცენტრი — განედი (lat)<input type="number" name="cardCenterLat" step="0.000001" min="-90" max="90" value="${s.cardCenter ? s.cardCenter.lat : ''}" required></label>
          <label>ცენტრი — გრძედი (lng)<input type="number" name="cardCenterLng" step="0.000001" min="-180" max="180" value="${s.cardCenter ? s.cardCenter.lng : ''}" required></label>
        </div>
        <label>დასახლება სათაურში (ნაგულისხმევი ახალი ბარათისთვის)<input name="cardLocality" value="${esc(s.cardLocality || '')}" placeholder="მაგ. ზუგდიდი"></label>
        <p class="hint">ბარათზე კომპასის ისარი ცენტრისკენ იყურება (მაგ. ქალაქის ცენტრი ან სამეფო დარბაზი). კოორდინატები Google Maps-იდან: მარჯვენა ღილაკი წერტილზე → პირველი სტრიქონი.</p>
        <div class="form-actions"><button type="submit" class="btn primary">შენახვა</button></div>
      </form>
    </section>
    <section class="panel">
      ${panelHead('იერსახე', 'palette')}
      <div class="form"><label>თემა
        <select id="themeSel">
          <option value="auto">სისტემის მიხედვით</option>
          <option value="light">ნათელი</option>
          <option value="dark">მუქი</option>
        </select>
      </label></div>
      <p class="hint">იერსახე JW Hub-ის ბრენდ-ბუქს მიჰყვება: თბილი ნაცრისფრები, ლურჯი ღილაკები და ბმულები, Noto Sans Georgian. მუქ თემაში პალიტრა ბრუნდება. არჩევანი ამ ბრაუზერში ინახება (ბმულითაც: <code>?theme=dark</code>).</p>
    </section>
    <section class="panel">
      ${panelHead('შეხსენებები', 'bell')}
      <p>ვადაგადაცილებული უბნები ყოველთვის ჩანს „დაფაზე“ და მენიუში წითელი ნიშნით. დამატებით, ბრაუზერს შეუძლია დღეში ერთხელ შეტყობინება გაჩვენოთ, როცა პროგრამას გახსნით.</p>
      <p>ბრაუზერის შეტყობინებები: <b id="notifStatus">${
        notif === 'granted' ? 'ჩართულია' : notif === 'denied' ? 'დაბლოკილია ბრაუზერში' : notif === 'unsupported' ? 'ბრაუზერი არ უჭერს მხარს' : 'გამორთულია'
      }</b></p>
      ${notif === 'default' ? `<button class="btn" id="btnNotify">${ico('bell')}შეტყობინებების ჩართვა</button>` : ''}
    </section>
    <section class="panel">
      ${panelHead('სარეზერვო ასლი', 'save')}
      ${
        SERVER_MODE
          ? '<p class="hint">ყველა მონაცემი ინახება პროგრამის საქაღალდეში: <code>data/db.json</code> (სია, განაწილება, საზღვრები, კრების ტერიტორია), <code>data/uploads/</code> (სურათები) და <code>data/congregation/</code> (კრების ტერიტორიის KML ფაილები). ყოველდღიური ავტომატური ასლები: <code>data/backups/</code>. სრული ასლისთვის დააკოპირეთ მთელი <code>data</code> საქაღალდე.</p>'
          : '<p class="hint">მონაცემები ამ ბრაუზერშია შენახული. ექსპორტი აძლევს JSON ფაილს (სია, განაწილება, საზღვრები — სურათების გარეშე). ძველი, სერვერული ვერსიიდან გადმოსატანად აირჩიეთ მისი მთელი <code>data</code> საქაღალდე — სურათებიც და KML ფაილებიც გადმოვა.</p>'
      }
      <div class="btn-row">
        <button class="btn" id="btnExport">${ico('download')}ექსპორტი (JSON)</button>
        <label class="btn">${ico('upload')}იმპორტი (JSON) <input type="file" id="importFile" accept="application/json,.json" hidden></label>
        ${SERVER_MODE ? '' : `<label class="btn">${ico('folder')}გადმოტანა data საქაღალდიდან <input type="file" id="importDir" webkitdirectory multiple hidden></label>`}
      </div>
      ${window.UBNEBI_VERSION ? `<p class="hint small">პროგრამის ვერსია: ${esc(window.UBNEBI_VERSION)}</p>` : ''}
    </section>`;

  $('#btnExport').addEventListener('click', () => {
    if (SERVER_MODE) location.href = '/api/export';
    else LocalStore.exportFile().catch((e) => toast(e.message, 'error'));
  });
  const importDir = $('#importDir');
  if (importDir) {
    importDir.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      const ok = await confirmDialog(
        `გადმოტანა ჩაანაცვლებს ყველა არსებულ მონაცემს ამ ბრაუზერში (წევრები, უბნები, ისტორია, სურათები). არჩეულია ${files.length} ფაილი. გავაგრძელოთ?`,
        { okLabel: 'გადმოტანა', danger: true }
      );
      if (!ok) return;
      try {
        const r = await LocalStore.importFolder(files);
        toast(
          `გადმოტანილია: ${r.territories} უბანი, ${r.members} წევრი, ${r.assignments} ჩანაწერი, ${r.images} სურათი${r.missing ? ` (${r.missing} ვერ მოიძებნა)` : ''}, ${r.kmls} KML`
        );
        await refresh();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }
  if (!SERVER_MODE) renderDrivePanel();

  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    await act(
      () =>
        api('PUT', '/api/settings', {
          congregationName: f.congregationName.value,
          defaultMonths: Number(f.defaultMonths.value),
          warnDays: Number(f.warnDays.value),
          reminderOverdue: f.reminderOverdue.value,
          reminderSoon: f.reminderSoon.value,
          cardCenter: { lat: Number(f.cardCenterLat.value), lng: Number(f.cardCenterLng.value) },
          cardLocality: f.cardLocality.value,
        }),
      'პარამეტრები შენახულია'
    );
  });
  const themeSel = $('#themeSel');
  themeSel.value = localStorage.getItem('theme') || 'auto';
  if (!themeSel.value) themeSel.value = 'auto'; // უცნობი (ძველი) მნიშვნელობა → სისტემის მიხედვით
  themeSel.addEventListener('change', () => {
    localStorage.setItem('theme', themeSel.value);
    if (window.applyTheme) applyTheme(themeSel.value);
    toast('იერსახე შეიცვალა');
  });
  const btnNotify = $('#btnNotify');
  if (btnNotify) {
    btnNotify.addEventListener('click', async () => {
      const p = await Notification.requestPermission();
      renderSettings();
      if (p === 'granted') {
        toast('შეტყობინებები ჩართულია');
        checkNotifications(true);
      }
    });
  }
  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (err) {
      return toast('ფაილი ვერ წაიკითხა — არასწორი JSON', 'error');
    }
    const ok = await confirmDialog(
      SERVER_MODE
        ? 'იმპორტი ჩაანაცვლებს ყველა არსებულ მონაცემს (წევრები, უბნები, ისტორია). არსებული მონაცემების ასლი შეინახება data/backups-ში. გავაგრძელოთ?'
        : 'იმპორტი ჩაანაცვლებს ყველა არსებულ მონაცემს (წევრები, უბნები, ისტორია). გავაგრძელოთ?',
      { okLabel: 'იმპორტი', danger: true }
    );
    if (!ok) return;
    await act(() => api('POST', '/api/import', parsed), 'მონაცემები აღდგენილია');
  });
}

/* ---------- map ---------- */
function initMap() {
  if (map) return;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem('mapView') || 'null');
  } catch (e) {
    /* ignore */
  }
  map = L.map('map', {
    center: saved ? saved.center : DEFAULT_CENTER,
    zoom: saved ? saved.zoom : DEFAULT_ZOOM,
    maxZoom: MapKit.MAX_ZOOM,
    // რუკის დატრიალება: ორი თითით ჟესტი, Shift+თაგვის ბორბალი, კომპასის ღილაკები
    rotate: true,
    bearing: (saved && saved.bearing) || 0,
    touchRotate: true,
    rotateControl: false,
  });
  // კრების საზღვარი უბნების ქვეშ იხატება და მაუსს არ იჭერს
  map.createPane('congregation');
  map.getPane('congregation').style.zIndex = 350;
  map.getPane('congregation').style.pointerEvents = 'none';
  const LegendControl = L.Control.extend({
    options: { position: 'bottomleft' },
    onAdd() {
      const div = L.DomUtil.create('div', 'map-legend');
      div.innerHTML =
        Object.entries(STATUS)
          .map(([k, s]) => `<span><i class="${k}"></i>${s.label}</span>`)
          .join('') + `<span><i class="cong-swatch"></i>კრების ტერიტორია</span>`;
      return div;
    },
  });
  // ფონის გადამრთველი და კომპასი — საერთო მოდული (mapkit.js); არჩევანი localStorage-ში ინახება
  MapKit.attachBasemaps(map);
  MapKit.rotateControl(map);
  MapKit.ctrlDragRotate(map); // Ctrl + გადათრევა — დატრიალება
  map.addControl(new LegendControl());
  noteGroup = L.layerGroup();
  try {
    notesVisible = localStorage.getItem('notesVisible') !== '0';
  } catch (e) {
    /* ignore */
  }
  if (notesVisible) noteGroup.addTo(map);
  congGroup = L.featureGroup();
  try {
    congVisible = localStorage.getItem('congVisible') !== '0';
  } catch (e) {
    /* ignore */
  }
  if (congVisible) congGroup.addTo(map);
  congFitPending = !saved; // პირველ გახსნაზე კრების ტერიტორია მთლიანად ჩანს
  layerGroup = L.featureGroup().addTo(map);
  const saveView = () => {
    try {
      localStorage.setItem(
        'mapView',
        JSON.stringify({ center: map.getCenter(), zoom: map.getZoom(), bearing: mapBearing() })
      );
    } catch (e) {
      /* ignore */
    }
  };
  map.on('moveend', saveView);
  map.on('rotate', saveView);
  map.pm.setLang(
    'ka',
    {
      tooltips: {
        firstVertex: 'დააწკაპუნეთ პირველი წერტილის დასასმელად',
        continueLine: 'დააწკაპუნეთ შემდეგი წერტილის დასასმელად',
        finishPoly: 'დასასრულებლად დააწკაპუნეთ პირველ წერტილზე',
      },
    },
    'en'
  );
  map.pm.setGlobalOptions({ allowSelfIntersection: false, snappable: true, snapDistance: 15 });
  map.on('pm:create', onPolygonCreated);
  map.on('popupopen', (e) => {
    $$('[data-action]', e.popup.getElement()).forEach((b) =>
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        dispatchAction(b);
      })
    );
    const src = e.popup._source;
    setHighlight(src && src.territoryId ? src.territoryId : null);
  });
  // ცარიელ ადგილას დაწკაპუნება მონიშვნას ხსნის (უბანზე დაწკაპუნება — არა)
  map.on('click', (e) => {
    if (noteMode) return onNoteMapClick(e.latlng);
    if (editing) return;
    if (Date.now() - lastLayerClick < 80) return;
    setHighlight(null);
  });
}

/* ---------- კრების ტერიტორია ---------- */
const congParts = () => (state && Array.isArray(state.congregation) ? state.congregation : []);

/** კრების ტერიტორიის ნაწილების დახატვა (რედაქტირებადი ნაწილი გამოტოვებულია). */
function refreshCongLayers() {
  if (!map || !congGroup) return;
  congGroup.clearLayers();
  congLayerById = {};
  const skip = editing && editing.kind === 'cong' && editing.mode === 'edit' ? editing.id : null;
  for (const c of congParts()) {
    if (!c.geometry || c.id === skip) continue;
    let layer;
    try {
      layer = L.GeoJSON.geometryToLayer(
        { type: 'Feature', geometry: c.geometry },
        { pane: 'congregation', interactive: false }
      );
    } catch (e) {
      continue;
    }
    layer.setStyle({
      color: congColor(),
      weight: 3,
      opacity: 0.95,
      dashArray: '10 6',
      fillColor: congColor(),
      fillOpacity: 0.05,
    });
    if (c.name) layer.bindTooltip(String(c.name), { permanent: true, direction: 'center', className: 'cong-label' });
    congGroup.addLayer(layer);
    congLayerById[c.id] = layer;
  }
}

function setCongVisible(on) {
  congVisible = !!on;
  if (congGroup) {
    if (congVisible) congGroup.addTo(map);
    else map.removeLayer(congGroup);
  }
  try {
    localStorage.setItem('congVisible', congVisible ? '1' : '0');
  } catch (e) {
    /* ignore */
  }
  updateMapToolbar();
}

function fitCongregation() {
  if (!congGroup || !congGroup.getLayers().length) {
    return toast('კრების ტერიტორია ჯერ არ არის — გახსენით „კრების ტერიტორიის მართვა“ და დახაზეთ ან ატვირთეთ KML', 'error');
  }
  if (!congVisible) setCongVisible(true);
  map.fitBounds(congGroup.getBounds(), { padding: [24, 24] });
}

function focusCongPart(id) {
  goToMapView();
  if (!congVisible) setCongVisible(true);
  const layer = congLayerById[id];
  if (!layer) return toast('ამ ნაწილს საზღვარი ჯერ არ აქვს — დააჭირეთ „საზღვრის დახაზვას“', 'error');
  map.fitBounds(layer.getBounds(), { padding: [30, 30], maxZoom: 17 });
}

/** რუკის ხედზე გადასვლა (მოდალის დახურვით). */
function goToMapView() {
  closeModal(true);
  if (view !== 'map') {
    view = 'map';
    render();
  }
  map.invalidateSize();
  map.closePopup();
}

/** ახალი ნაწილის ან დასახელების ფორმა. */
function congForm(part) {
  const isEdit = !!part;
  openModal({
    title: isEdit ? `ნაწილის რედაქტირება — ${part.name}` : 'კრების ტერიტორიის ახალი ნაწილი',
    body: `<form id="congForm" class="form">
      <label>დასახელება *<input name="name" required maxlength="120" placeholder="მაგ. ოფაჩხაფუ" value="${esc(part ? part.name : '')}"></label>
      <label>შენიშვნა<input name="notes" maxlength="500" placeholder="არასავალდებულო" value="${esc(part ? part.notes || '' : '')}"></label>
      ${isEdit ? '' : '<p class="hint">შენახვის შემდეგ რუკაზე დახაზავთ საზღვარს: დააწკაპუნეთ წერტილების დასასმელად, დასასრულებლად კი — პირველ წერტილზე.</p>'}
      <div class="form-actions"><button type="button" class="btn" data-close>გაუქმება</button>
        <button type="submit" class="btn primary">${isEdit ? ico('save') + 'შენახვა' : ico('pen-tool') + 'დახაზვაზე გადასვლა'}</button></div>
    </form>`,
    onMount(el) {
      $('#congForm', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = { name: String(fd.get('name') || '').trim(), notes: String(fd.get('notes') || '').trim() };
        if (!body.name) return;
        if (isEdit) {
          const ok = await act(async () => {
            await api('PUT', `/api/congregation/${part.id}`, body);
            closeModal(false);
          }, 'შენახულია');
          if (ok) congregationManager();
        } else {
          closeModal(false);
          startCongDraw(body);
        }
      });
    },
  });
}

/** კრების ტერიტორიის მართვის ფანჯარა. */
function congregationManager() {
  const list = congParts();
  openModal({
    title: 'კრების ტერიტორია',
    wide: true,
    body: `<p class="hint">კრების საზღვარი ნაწილებისგან შედგება. ნაწილი შეგიძლიათ რუკაზე თავად დახაზოთ, გადაასწოროთ ან KML ფაილიდან ატვირთოთ.</p>
      ${
        list.length
          ? `<div class="table-wrap"><table class="table"><thead><tr><th>დასახელება</th><th>წყარო</th><th></th></tr></thead><tbody>${list
              .map(
                (c) => `<tr>
          <td><b>${esc(c.name)}</b>${c.notes ? `<div class="small muted">${esc(c.notes)}</div>` : ''}${
            c.geometry ? '' : `<div class="small muted line">${ico('alert')}საზღვარი არ არის დახაზული</div>`
          }</td>
          <td class="small muted">${esc(c.source || 'ხელით დახაზული')}</td>
          <td class="nowrap">
            <button class="icon-btn" data-action="cong-go" data-id="${c.id}" title="რუკაზე ნახვა">${ico('search', '', 'რუკაზე ნახვა')}</button>
            <button class="icon-btn" data-action="cong-rename" data-id="${c.id}" title="დასახელების შეცვლა">${ico('edit', '', 'დასახელების შეცვლა')}</button>
            <button class="icon-btn" data-action="cong-geom" data-id="${c.id}" title="საზღვრის დახაზვა/რედაქტირება">${ico('pen-tool', '', 'საზღვრის რედაქტირება')}</button>
            <button class="icon-btn" data-action="cong-delete" data-id="${c.id}" title="ნაწილის წაშლა">${ico('trash', '', 'წაშლა')}</button>
          </td></tr>`
              )
              .join('')}</tbody></table></div>`
          : '<p class="empty">ჯერ არცერთი ნაწილი არ არის დამატებული.</p>'
      }
      <div class="form-actions">
        <label class="btn">${ico('upload')}KML ფაილის ატვირთვა<input type="file" id="congKml" accept=".kml,application/vnd.google-earth.kml+xml" hidden></label>
        <button class="btn primary" data-action="cong-add">${ico('pen-tool')}ახალი ნაწილის დახაზვა</button>
      </div>
      <div id="congFiles" class="cong-files"></div>`,
    onMount(el) {
      $('#congKml', el).addEventListener('change', uploadCongKml);
      renderCongFiles(el);
    },
  });
}

/** data/congregation/ საქაღალდეში მდებარე KML ფაილების სია. */
async function renderCongFiles(root) {
  const box = $('#congFiles', root);
  if (!box) return;
  let files = [];
  try {
    files = (await api('GET', '/api/congregation/files')).files || [];
  } catch (e) {
    return;
  }
  if (!files.length) return;
  box.innerHTML = `<h3>${SERVER_MODE ? 'ფაილები საქაღალდეში <code>data/congregation/</code>' : 'შენახული KML ფაილები'}</h3>
    <p class="hint">${
      SERVER_MODE
        ? 'აქ ჩაგდებული ნებისმიერი KML ფაილიდან შეგიძლიათ საზღვრები რუკაზე დაამატოთ.'
        : 'ატვირთული KML ფაილები ინახება და ნებისმიერ დროს შეგიძლიათ მათგან საზღვრები რუკაზე დაამატოთ.'
    }</p>
    <div class="table-wrap"><table class="table"><tbody>${files
      .map(
        (f) => `<tr>
        <td><b>${esc(f.file)}</b><div class="small muted">${f.names.length ? esc(f.names.join(', ')) : 'საზღვარი ვერ წაიკითხა'}</div></td>
        <td class="nowrap">
          ${
            SERVER_MODE
              ? `<a class="btn sm" href="/congregation-kml/${encodeURIComponent(f.file)}" download title="ჩამოტვირთვა">${ico('download', '', 'ჩამოტვირთვა')}</a>`
              : `<button class="btn sm" data-action="kml-download" data-id="${esc(f.file)}" title="ჩამოტვირთვა">${ico('download', '', 'ჩამოტვირთვა')}</button>`
          }
          <button class="btn sm" data-action="cong-import" data-id="${esc(f.file)}"${f.names.length ? '' : ' disabled'}>არჩევა და დამატება</button>
        </td></tr>`
      )
      .join('')}</tbody></table></div>`;
}

async function uploadCongKml(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const fd = new FormData();
  fd.append('kml', file);
  let res;
  try {
    res = await api('POST', '/api/congregation/upload', fd, true);
  } catch (err) {
    return toast(err.message, 'error');
  }
  toast(`ფაილი შენახულია: ${res.file}`);
  importCongFile(res.file);
}

/**
 * ფაილიდან დამატება — ჯერ ვირჩევთ, რომელი საზღვრები გვინდა.
 * (ფაილში დარჩენილი ძველი საზღვრები თავისით აღარ ემატება.)
 */
async function importCongFile(fileName) {
  let info;
  try {
    info = ((await api('GET', '/api/congregation/files')).files || []).find((f) => f.file === fileName);
  } catch (e) {
    return toast('ფაილის წაკითხვა ვერ მოხერხდა', 'error');
  }
  if (!info || !info.names.length) return toast('ფაილში საზღვარი ვერ მოიძებნა', 'error');
  const existing = congParts().map((c) => c.name);
  openModal({
    title: `რომელი საზღვრები დავამატოთ? — ${fileName}`,
    body: `<form id="congImportForm" class="form">
      <p class="hint">მონიშნეთ მხოლოდ ის საზღვრები, რომლებიც კრების ტერიტორიაა. უკვე დამატებული სახელები თავიდან მოხსნილია, რომ არ გაორმაგდეს.</p>
      <div class="check-list">${info.names
        .map((n, i) => {
          const dup = existing.includes(n);
          return `<label class="check"><input type="checkbox" name="idx" value="${i}"${dup ? '' : ' checked'}>
            <span>${esc(n)}${dup ? ' <span class="small muted">— უკვე დამატებულია</span>' : ''}</span></label>`;
        })
        .join('')}</div>
      <div class="form-actions"><button type="button" class="btn" data-close>გაუქმება</button>
        <button type="submit" class="btn primary">რუკაზე დამატება</button></div>
    </form>`,
    onMount(el) {
      $('#congImportForm', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const indexes = $$('input[name=idx]:checked', e.target).map((i) => Number(i.value));
        if (!indexes.length) return toast('აირჩიეთ მაინც ერთი საზღვარი', 'error');
        const ok = await act(async () => {
          await api('POST', '/api/congregation/import', { file: fileName, indexes });
          closeModal(false);
        }, `დაემატა ${indexes.length} საზღვარი`);
        if (ok) congregationManager();
      });
    },
  });
}

async function deleteCongPart(id) {
  const c = byId(congParts(), id);
  if (!c) return;
  const ok = await confirmDialog(`წავშალოთ კრების ტერიტორიის ნაწილი „${c.name}“?`, {
    okLabel: 'წაშლა',
    danger: true,
  });
  if (!ok) return;
  const done = await act(() => api('DELETE', `/api/congregation/${id}`), 'ნაწილი წაიშალა');
  if (done) congregationManager();
}

/** ახალი ნაწილის დახაზვა რუკაზე. */
function startCongDraw(part) {
  goToMapView();
  if (!congVisible) setCongVisible(true);
  editing = { kind: 'cong', mode: 'draw', id: null, part };
  map.pm.enableDraw('Polygon', DRAW_OPTS);
  updateMapToolbar();
}

/** არსებული ნაწილის საზღვრის რედაქტირება. */
function startCongEditGeom(id) {
  const c = byId(congParts(), id);
  if (!c) return;
  goToMapView();
  if (!congVisible) setCongVisible(true);
  if (!c.geometry) {
    editing = { kind: 'cong', mode: 'draw', id, part: c };
    map.pm.enableDraw('Polygon', DRAW_OPTS);
    updateMapToolbar();
    return;
  }
  let layer;
  try {
    layer = L.GeoJSON.geometryToLayer({ type: 'Feature', geometry: c.geometry });
  } catch (e) {
    return toast('ამ ნაწილის საზღვარი ვერ წაიკითხა', 'error');
  }
  layer.setStyle({ color: congColor(), weight: 3, fillColor: congColor(), fillOpacity: 0.12 });
  layer.addTo(map);
  const ed = { kind: 'cong', mode: 'edit', id, layer };
  editing = ed;
  refreshCongLayers();
  map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 17 });
  beginVertexEdit(ed);
}

/* ---------- რუკის შენიშვნები: ინფო და ხარვეზი ---------- */

/** ყველა შენიშვნა. */
function notes() {
  return (state && state.notes) || [];
}

/** შენიშვნების ფენის ხელახლა აწყობა. */
function refreshNoteLayers() {
  if (!map || !noteGroup) return;
  noteGroup.clearLayers();
  for (const n of notes()) {
    const kind = NOTE_KINDS[n.type] || NOTE_KINDS.info;
    const cls = 'note-pin ' + n.type + (n.resolvedAt ? ' done' : '');
    const marker = L.marker([n.lat, n.lng], {
      icon: L.divIcon({
        className: 'note-marker',
        html: `<span class="${cls}">${ico(n.resolvedAt ? 'check' : kind.icon)}</span>`,
        iconSize: [26, 34],
        iconAnchor: [13, 33],
        popupAnchor: [0, -30],
      }),
      title: String(n.text).slice(0, 80),
      riseOnHover: true,
    });
    marker.noteId = n.id;
    marker.on('click', (e) => {
      lastLayerClick = Date.now();
      if (noteMode) onNoteMapClick(e.latlng);
    });
    marker.bindPopup(() => notePopupHtml(n.id), { maxWidth: 300 });
    noteGroup.addLayer(marker);
  }
}

function notePopupHtml(id) {
  const n = byId(notes(), id);
  if (!n) return '';
  const kind = NOTE_KINDS[n.type] || NOTE_KINDS.info;
  const t = n.territoryId && byId(state.territories, n.territoryId);
  return `<div class="popup">
    <div class="popup-head">
      <span class="note-badge ${n.type}">${ico(kind.icon)}${kind.label}</span>
      ${n.resolvedAt ? `<span class="note-badge done">${ico('check')}მოგვარებული</span>` : ''}
    </div>
    <div class="popup-line note-text">${esc(n.text)}</div>
    <div class="popup-line muted small">${fmtDate(String(n.createdAt).slice(0, 10))}${
      t ? ' · <a href="#" data-action="terr-show" data-id="' + t.id + '">' + esc(terrTitle(t)) + '</a>' : ''
    }</div>
    <div class="btn-row">
      ${
        t
          ? `<button class="btn sm" data-action="terr-geom" data-id="${t.id}" title="ამ უბნის საზღვრის შესწორება">${ico('pen-tool')}საზღვრის შესწორება</button>`
          : ''
      }
      ${
        n.type === 'issue'
          ? `<button class="btn sm ${n.resolvedAt ? '' : 'primary'}" data-action="note-resolve" data-id="${n.id}">${
              n.resolvedAt ? ico('return') + 'დაუბრუნე' : ico('check') + 'გასწორდა'
            }</button>`
          : ''
      }
      <button class="btn sm" data-action="note-edit" data-id="${n.id}" title="ტექსტის შეცვლა">${ico('edit', '', 'ტექსტის შეცვლა')}</button>
      <button class="btn sm" data-action="note-move" data-id="${n.id}" title="ადგილის შეცვლა">${ico('move', '', 'ადგილის შეცვლა')}</button>
      <button class="btn sm danger" data-action="note-delete" data-id="${n.id}" title="წაშლა">${ico('trash', '', 'წაშლა')}</button>
    </div>
  </div>`;
}

/** რუკაზე დაწკაპუნებით ახალი შენიშვნის დასმა. */
function startPlaceNote(type) {
  if (editing) return toast('ჯერ დაასრულეთ საზღვრის რედაქტირება', 'error');
  goToMapView();
  noteMode = { kind: 'place', type };
  $('#map').classList.add('picking');
  updateMapToolbar();
  toast(
    `დააწკაპუნეთ რუკაზე იმ ადგილას, სადაც ${
      type === 'issue' ? 'საზღვარია არასწორად დახაზული' : 'შენიშვნა გაქვთ'
    } · Esc — გაუქმება`
  );
}

function startMoveNote(id) {
  if (!byId(notes(), id)) return;
  map.closePopup();
  noteMode = { kind: 'move', id };
  $('#map').classList.add('picking');
  updateMapToolbar();
  toast('დააწკაპუნეთ ახალ ადგილას · Esc — გაუქმება');
}

function cancelNoteMode() {
  if (!noteMode) return;
  noteMode = null;
  const el = $('#map');
  if (el) el.classList.remove('picking');
  updateMapToolbar();
}

async function onNoteMapClick(latlng) {
  const mode = noteMode;
  cancelNoteMode();
  if (!mode) return;
  if (mode.kind === 'move') {
    const n = byId(notes(), mode.id);
    if (!n) return;
    await act(
      () => api('PUT', `/api/notes/${n.id}`, { lat: latlng.lat, lng: latlng.lng, territoryId: territoryIdAt(latlng) }),
      'შენიშვნა გადატანილია'
    );
    return;
  }
  noteForm(null, latlng, mode.type);
}

function noteForm(note, latlng, type) {
  const isEdit = !!note;
  const kindKey = note ? note.type : type || 'info';
  const pos = note ? L.latLng(note.lat, note.lng) : latlng;
  const t = byId(state.territories, note ? note.territoryId : territoryIdAt(pos));
  const ctx = detailCtx;
  openModal({
    title: isEdit ? 'შენიშვნის რედაქტირება' : 'ახალი შენიშვნა რუკაზე',
    body: `<form id="noteForm" class="form">
      <div class="note-pick">
        ${Object.entries(NOTE_KINDS)
          .map(
            ([key, k]) =>
              `<label class="note-opt ${key}"><input type="radio" name="type" value="${key}" ${
                key === kindKey ? 'checked' : ''
              }><span class="note-pin ${key}">${ico(k.icon)}</span> ${k.label}</label>`
          )
          .join('')}
      </div>
      <label>ტექსტი *<textarea name="text" rows="4" required placeholder="მაგ. საზღვარი აქ ქუჩის მეორე მხარეს უნდა გადიოდეს · ეს კორპუსი №12-ს ეკუთვნის · ეს ეზო არცერთ უბანში არ არის">${esc(
        note ? note.text : ''
      )}</textarea></label>
      <label>რომელ უბანს ეხება<select name="territoryId">
        <option value="">— არცერთს —</option>
        ${state.territories
          .map(
            (x) =>
              `<option value="${x.id}" ${x.id === (t ? t.id : '') ? 'selected' : ''}>${esc(terrTitle(x))}</option>`
          )
          .join('')}
      </select></label>
      <p class="hint line">${ico('pin')}${t ? 'დაფიქსირდა უბანში ' + esc(terrTitle(t)) : 'წერტილი უბნის გარეთაა'} · ${pos.lat.toFixed(
        5
      )}, ${pos.lng.toFixed(5)}</p>
      <div class="form-actions"><button type="button" class="btn" data-close>გაუქმება</button><button type="submit" class="btn primary">შენახვა</button></div>
    </form>`,
    onMount(el) {
      const form = $('#noteForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          type: form.type.value,
          text: form.text.value,
          lat: pos.lat,
          lng: pos.lng,
          territoryId: form.territoryId.value || null,
        };
        const ok = await act(
          () => api(isEdit ? 'PUT' : 'POST', isEdit ? `/api/notes/${note.id}` : '/api/notes', body),
          isEdit ? 'შენიშვნა შენახულია' : 'შენიშვნა დაემატა'
        );
        if (ok) {
          closeModal(false);
          reopenDetail(ctx);
        }
      });
      const ta = $('textarea', el);
      if (ta) ta.focus();
    },
  });
}

async function deleteNote(id) {
  const n = byId(notes(), id);
  if (!n) return;
  const ok = await confirmDialog('წავშალოთ ეს შენიშვნა?', { okLabel: 'წაშლა', danger: true });
  if (!ok) return;
  map.closePopup();
  const ctx = detailCtx;
  await act(() => api('DELETE', `/api/notes/${id}`), 'შენიშვნა წაიშალა');
  reopenDetail(ctx);
}

async function toggleNoteResolved(id) {
  const n = byId(notes(), id);
  if (!n) return;
  map.closePopup();
  const ctx = detailCtx;
  await act(
    () => api('PUT', `/api/notes/${id}`, { resolved: !n.resolvedAt }),
    n.resolvedAt ? 'შენიშვნა ისევ ღიაა' : 'შენიშვნა მოგვარებულად აღინიშნა'
  );
  reopenDetail(ctx);
}

function setNotesVisible(on) {
  notesVisible = !!on;
  if (noteGroup) {
    if (notesVisible) noteGroup.addTo(map);
    else map.removeLayer(noteGroup);
  }
  try {
    localStorage.setItem('notesVisible', notesVisible ? '1' : '0');
  } catch (e) {
    /* ignore */
  }
  updateMapToolbar();
}

/** შენიშვნის ჩვენება რუკაზე. */
function focusNote(id) {
  const n = byId(notes(), id);
  if (!n) return;
  closeModal(true);
  goToMapView();
  if (!notesVisible) setNotesVisible(true);
  map.setView([n.lat, n.lng], Math.max(map.getZoom(), 17));
  setTimeout(() => {
    const marker = noteGroup.getLayers().find((l) => l.noteId === id);
    if (marker) marker.openPopup();
  }, 250);
}

/* --- წერტილი მრავალკუთხედში (უბნის ავტომატური მიბმა) --- */
function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointInPolygon(x, y, rings) {
  if (!rings.length || !pointInRing(x, y, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing(x, y, rings[i])) return false;
  return true;
}

/** რომელი უბნის საზღვრებშია წერტილი. */
function territoryIdAt(latlng) {
  if (!latlng || !state) return null;
  const x = latlng.lng;
  const y = latlng.lat;
  for (const t of state.territories) {
    if (!t.geometry) continue;
    const parts = t.geometry.type === 'MultiPolygon' ? t.geometry.coordinates : [t.geometry.coordinates];
    if (parts.some((rings) => pointInPolygon(x, y, rings))) return t.id;
  }
  return null;
}

/* ---------- რუკის დატრიალება ---------- */

/** მიმდინარე კუთხე გრადუსებში (0–359). */
function mapBearing() {
  return MapKit.bearing(map);
}

/** რუკის დატრიალება მითითებული კუთხით. */
function rotateMap(delta) {
  setMapBearing(mapBearing() + delta);
}

/** კონკრეტული კუთხის დაყენება. */
function setMapBearing(deg) {
  MapKit.setBearing(map, deg);
}

function styleFor(t) {
  const c = statusColor(t.status);
  return { color: c, weight: 3, opacity: 1, fillColor: c, fillOpacity: 0.22 };
}

/** უბნის მონიშვნა რუკაზე — მისი საზღვარი ხაზგასმულია, დანარჩენები ფერმკრთალდება. */
function setHighlight(id) {
  if (highlightId === id) return;
  highlightId = id || null;
  applyLayerStyles();
}

/** საზღვრების გაფორმება მონიშვნის მიხედვით. */
function applyLayerStyles() {
  if (!layerGroup) return;
  const hi = highlightId ? layerById[highlightId] : null;
  layerGroup.eachLayer((layer) => {
    const base = layer._baseStyle;
    if (!base) return;
    const on = !hi || layer === hi;
    layer.setStyle(
      !hi
        ? base
        : on
          ? { ...base, weight: 3, opacity: 1, fillOpacity: 0.3 }
          : { ...base, weight: 2, opacity: 0.6, fillOpacity: 0.12 }
    );
    const tip = layer.getTooltip && layer.getTooltip();
    const el = tip && tip.getElement && tip.getElement();
    if (el) {
      el.classList.toggle('dim', !!hi && !on);
      el.classList.toggle('hi', !!hi && on);
    }
  });
  if (hi && hi.bringToFront) hi.bringToFront();
}

function popupHtml(id) {
  const t = byId(state.territories, id);
  if (!t) return '';
  const c = t.current;
  return `<div class="popup">
    <div class="popup-head">
      <span class="popup-title">${esc(terrTitle(t))}</span>
      <span class="status-pill ${t.status}">${STATUS[t.status].label}</span>
    </div>
    ${
      c
        ? `<div class="popup-line">${ico('user')}${esc(c.memberName)}</div><div class="popup-line c-${t.status}">ვადა: ${fmtDate(c.dueAt)} · ${daysLeftText(c.daysLeft)}</div>`
        : `<div class="popup-line muted">${t.lastReturnedAt ? 'ბოლოს დაბრუნდა ' + fmtDate(t.lastReturnedAt) : 'ჯერ არ გაცემულა'}</div>`
    }
    ${
      notes().filter((n) => n.territoryId === t.id && n.type === 'issue' && !n.resolvedAt).length
        ? `<div class="popup-line c-overdue">${ico('alert')}${
            notes().filter((n) => n.territoryId === t.id && n.type === 'issue' && !n.resolvedAt).length
          } ხარვეზი საზღვარში</div>`
        : ''
    }
    <button class="btn sm primary popup-cta" data-action="terr-show" data-id="${t.id}">დეტალები</button>
  </div>`;
}

/* Territories with exactly the same outline (one apartment building split into entrances/floor ranges)
   are drawn once, labelled with all their numbers, and share a popup that lists each of them. */
const STATUS_RANK = { available: 0, assigned: 1, dueSoon: 2, overdue: 3 };

function stackLabel(ts) {
  const nums = ts.map((t) => String(t.number));
  if (nums.length === 1) return nums[0];
  const ints = nums.map(Number);
  const consecutive = ints.every((n, i) => Number.isInteger(n) && (i === 0 || n === ints[i - 1] + 1));
  return consecutive ? `${nums[0]}–${nums[nums.length - 1]}` : nums.join(', ');
}

function stackPopupHtml(ids) {
  const ts = ids.map((id) => byId(state.territories, id)).filter(Boolean);
  return `<div class="popup">
    <div class="popup-head"><span class="popup-title">${ts.length} უბანი ერთ შენობაში</span></div>
    ${ts
      .map((t) => {
        const c = t.current;
        return `<div class="popup-row">
          <a href="#" data-action="terr-show" data-id="${t.id}"><b>${esc(terrTitle(t))}</b></a>
          <span class="status-pill ${t.status}">${STATUS[t.status].label}</span>
          ${c ? `<div class="popup-line small">${ico('user')}${esc(c.memberName)} · ვადა ${fmtDate(c.dueAt)}</div>` : ''}
        </div>`;
      })
      .join('')}
  </div>`;
}

function refreshMapLayers() {
  if (!map || editing) return;
  layerGroup.clearLayers();
  layerById = {};
  const stacks = new Map();
  for (const t of state.territories) {
    if (!t.geometry) continue;
    const key = JSON.stringify(t.geometry);
    if (!stacks.has(key)) stacks.set(key, []);
    stacks.get(key).push(t);
  }
  for (const ts of stacks.values()) {
    let layer;
    try {
      layer = L.GeoJSON.geometryToLayer({ type: 'Feature', geometry: ts[0].geometry });
    } catch (e) {
      continue;
    }
    const worst = ts.reduce((a, b) => (STATUS_RANK[b.status] > STATUS_RANK[a.status] ? b : a));
    layer._baseStyle = styleFor(worst);
    layer.setStyle(layer._baseStyle);
    layer.bindTooltip(stackLabel(ts), { permanent: true, direction: 'center', className: 'terr-label' });
    const ids = ts.map((t) => t.id);
    layer.bindPopup(() => (ids.length === 1 ? popupHtml(ids[0]) : stackPopupHtml(ids)), { maxWidth: 320 });
    layer.territoryId = ids[0];
    layer.on('click', (e) => {
      lastLayerClick = Date.now();
      // შენიშვნის დასმისას უბნის საზღვარიც „რუკის“ დაწკაპუნებად ჩაითვლება
      if (noteMode) onNoteMapClick(e.latlng);
    });
    layerGroup.addLayer(layer);
    for (const id of ids) layerById[id] = layer;
  }
  if (highlightId && !layerById[highlightId]) highlightId = null;
  applyLayerStyles();
}

function renderMap() {
  initMap();
  const sel = $('#mapSel');
  const prev = sel.value;
  sel.innerHTML =
    '<option value="">— აირჩიეთ უბანი —</option>' +
    state.territories
      .map((t) => `<option value="${t.id}">${esc(terrTitle(t))}${t.geometry ? '' : ' — რუკაზე არ არის'}</option>`)
      .join('');
  if (prev && byId(state.territories, prev)) sel.value = prev;
  refreshCongLayers();
  refreshNoteLayers();
  updateMapToolbar();
  setTimeout(() => {
    map.invalidateSize();
    if (congFitPending && congGroup.getLayers().length) {
      congFitPending = false;
      map.fitBounds(congGroup.getBounds(), { padding: [24, 24] });
    }
  }, 0);
  refreshMapLayers();
}

function updateMapToolbar() {
  const id = $('#mapSel').value;
  const t = id ? byId(state.territories, id) : null;
  const has = !!(t && t.geometry);
  $('#mapTools').hidden = !!editing;
  $('#mapEditing').hidden = !editing;
  $('#mapSel').disabled = !!editing;
  $('#mapGo').disabled = !has;
  $('#mapDraw').disabled = !t;
  $('#mapEdit').disabled = !has;
  $('#mapDel').disabled = !has;
  const hasCong = !!(congGroup && congGroup.getLayers().length);
  $('#mapCong').classList.toggle('active', congVisible && hasCong);
  $('#mapCong').setAttribute('aria-pressed', String(congVisible && hasCong));
  $('#mapCong').disabled = !hasCong;
  $('#mapCongFit').disabled = !hasCong;
  $('#mapCongEdit').disabled = !!editing;
  const noteCount = notes().length;
  const openIssues = notes().filter((n) => n.type === 'issue' && !n.resolvedAt).length;
  const notesBtn = $('#mapNotesToggle');
  notesBtn.classList.toggle('active', notesVisible);
  notesBtn.setAttribute('aria-pressed', String(notesVisible));
  notesBtn.title = `შენიშვნები: ${noteCount}${openIssues ? ' · ' + openIssues + ' შეცდომა' : ''} — ჩვენება/დამალვა`;
  $('#mapNoteCount').textContent = noteCount ? ' ' + noteCount : '';
  $('#mapNoteInfo').disabled = !!editing;
  $('#mapNoteIssue').disabled = !!editing;
  $('#mapNoteInfo').classList.toggle('active', !!noteMode && noteMode.type === 'info');
  $('#mapNoteIssue').classList.toggle('active', !!noteMode && noteMode.type === 'issue');
  if (editing) {
    const part = editing.kind === 'cong' ? editing.part || byId(congParts(), editing.id) : null;
    const what = editing.kind === 'cong' ? (part ? part.name : 'კრების ტერიტორია') : terrTitle(t);
    const drawing = editing.mode === 'draw';
    const staging = drawing && editing.kind === 'terr';
    const n = staging ? editing.parts.length : 0;
    $('#mapHint').textContent = !drawing
      ? `${what}: გადაათრიეთ წერტილები. შეცდომა გააუქმეთ „უკან“-ით, წერტილი წაშალეთ მასზე მარჯვენა დაწკაპუნებით.`
      : n
        ? `${what}: მზადაა ${n} ნაწილი — დახაზეთ შემდეგი ნაწილი ან დააჭირეთ „შენახვა“.`
        : `${what}: დააწკაპუნეთ რუკაზე წერტილების დასასმელად; ნაწილი დაასრულეთ პირველ წერტილზე ან „ნაწილი“.`;
    $('#mapSave').hidden = drawing && !staging;
    $('#mapSave').disabled = staging && !n;
    $('#mapSave').innerHTML = `${ico('save')}შენახვა${n > 1 ? ` (${n})` : ''}`;
    $('#mapRedraw').hidden = drawing;
    $('#mapAddPart').hidden = drawing || editing.kind !== 'terr';
    $('#mapFinish').hidden = !drawing;
    $('#mapUndoPt').hidden = false;
    $('#mapUndoPt').disabled = !drawing && !(editing.history && editing.history.length);
  }
}

function bindMapToolbar() {
  $('#mapSel').addEventListener('change', () => {
    updateMapToolbar();
    setHighlight($('#mapSel').value || null);
    const layer = layerById[$('#mapSel').value];
    if (layer) map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 17 });
  });
  $('#mapGo').addEventListener('click', () => focusTerritory($('#mapSel').value));
  $('#mapCong').addEventListener('click', () => setCongVisible(!congVisible));
  $('#mapCongFit').addEventListener('click', fitCongregation);
  $('#mapCongEdit').addEventListener('click', congregationManager);
  $('#mapNoteInfo').addEventListener('click', () => startPlaceNote('info'));
  $('#mapNoteIssue').addEventListener('click', () => startPlaceNote('issue'));
  $('#mapNotesToggle').addEventListener('click', () => setNotesVisible(!notesVisible));
  $('#mapDraw').addEventListener('click', startDraw);
  $('#mapEdit').addEventListener('click', startEdit);
  $('#mapDel').addEventListener('click', deleteGeometry);
  $('#mapRedraw').addEventListener('click', redrawGeometry);
  $('#mapAddPart').addEventListener('click', addGeometryPart);
  $('#mapUndoPt').addEventListener('click', undoLast);
  $('#mapFinish').addEventListener('click', finishDrawing);
  $('#mapSave').addEventListener('click', saveEdit);
  $('#mapCancel').addEventListener('click', cancelEditing);
}

/** მიმდინარე დახაზვის ჰენდლერი (Polygon). */
function drawHandler() {
  return map && map.pm && map.pm.Draw ? map.pm.Draw.Polygon : null;
}

/** არსებული საზღვრის გაუქმება და ახლის დახაზვა წერტილებით — რედაქტირების რეჟიმიდან. */
async function redrawGeometry() {
  if (!editing || editing.mode !== 'edit') return;
  const ed = editing;
  const part = ed.kind === 'cong' ? ed.part || byId(congParts(), ed.id) : null;
  const t = ed.kind === 'terr' ? byId(state.territories, ed.id) : null;
  const what = ed.kind === 'cong' ? (part ? part.name : 'კრების ტერიტორია') : terrTitle(t);
  const ok = await confirmDialog(
    `გავაუქმოთ „${what}“-ის არსებული საზღვარი და დავხაზოთ ახალი წერტილებით? ძველი შენარჩუნდება მანამ, სანამ ახალს არ შეინახავთ.`,
    { okLabel: 'თავიდან დახაზვა' }
  );
  if (!ok || editing !== ed) return;
  if (ed.layer) {
    pmDisable(ed.layer);
    dropLayer(ed.layer);
  }
  if (ed.kind === 'cong') {
    editing = { kind: 'cong', mode: 'draw', id: ed.id, part };
    map.pm.enableDraw('Polygon', DRAW_OPTS);
    updateMapToolbar();
  } else {
    beginPartsDraw(ed.id);
  }
  toast('დააწკაპუნეთ რუკაზე ახალი წერტილების დასასმელად');
}

/** „↶ უკან“ — რეჟიმის მიხედვით: დახაზვისას წერტილი/ნაწილი, რედაქტირებისას — ბოლო ცვლილება. */
function undoLast() {
  if (!editing) return;
  if (editing.mode === 'draw') undoDrawStep();
  else undoEditStep();
}

/** დახაზვისას: ჯერ ბოლო წერტილი, წერტილების გარეშე — ბოლო დასრულებული ნაწილი. */
function undoDrawStep() {
  const ed = editing;
  const d = drawHandler();
  const drawn = d && d.enabled() && d._layer && d._layer.getLatLngs ? d._layer.getLatLngs().length : 0;
  if (drawn) {
    try {
      d._removeLastVertex();
    } catch (e) {
      /* ignore */
    }
    if (!d.enabled()) {
      if (ed.kind === 'terr') map.pm.enableDraw('Polygon', { ...DRAW_OPTS, continueDrawing: true });
      else return cancelEditing();
    }
    updateMapToolbar();
    return;
  }
  if (ed.parts && ed.parts.length) {
    ed.parts.pop();
    const layer = ed.layers.pop();
    if (layer) map.removeLayer(layer);
    updateMapToolbar();
    toast('ბოლო ნაწილი მოიხსნა');
    return;
  }
  cancelEditing();
}

/** რედაქტირებისას: ბოლო გადატანილი/დამატებული/წაშლილი წერტილის დაბრუნება. */
function undoEditStep() {
  const ed = editing;
  if (!ed || ed.mode !== 'edit' || !ed.layer) return;
  if (!ed.history || !ed.history.length) return toast('დასაბრუნებელი ცვლილება არ არის');
  const prev = ed.history.pop();
  clearTimeout(ed.recordTimer);
  ed.restoring = true;
  pmDisable(ed.layer);
  try {
    ed.layer.setLatLngs(L.GeoJSON.coordsToLatLngs(prev.coordinates, prev.type === 'MultiPolygon' ? 2 : 1));
    ed.snapshot = JSON.parse(JSON.stringify(prev));
  } catch (e) {
    toast('ცვლილების დაბრუნება ვერ მოხერხდა', 'error');
  }
  // წერტილების ხელახლა ჩართვა მომდევნო ციკლში — მიმდინარე გადათრევა ჯერ უნდა დასრულდეს
  setTimeout(() => {
    if (editing === ed) reenableVertexEdit(ed, 2);
    ed.restoring = false;
    updateMapToolbar();
  }, 0);
  updateMapToolbar();
}

/** წერტილების რედაქტირების ხელახლა ჩართვა (საჭიროების შემთხვევაში — გამეორებით). */
function reenableVertexEdit(ed, retries) {
  try {
    ed.layer.pm.enable({ allowSelfIntersection: false });
  } catch (e) {
    if (retries > 0) setTimeout(() => (editing === ed ? reenableVertexEdit(ed, retries - 1) : null), 60);
  }
}

/** დახაზვის დასრულება პირველ წერტილზე დაწკაპუნების გარეშე. */
function finishDrawing() {
  const d = drawHandler();
  if (!editing || editing.mode !== 'draw' || !d || !d.enabled()) return;
  const pts = d._layer && d._layer.getLatLngs ? d._layer.getLatLngs().length : 0;
  if (pts < 3) return toast('საზღვრისთვის სულ მცირე 3 წერტილია საჭირო', 'error');
  try {
    d._finishShape();
  } catch (e) {
    toast('დახაზვა ვერ დასრულდა — სცადეთ პირველ წერტილზე დაწკაპუნება', 'error');
  }
}

/* ---- საზღვრის ნაწილები (უბანი შეიძლება რამდენიმე ცალკე ტერიტორიისგან შედგებოდეს) ---- */

/** გეომეტრიის დაშლა ცალკეულ ნაწილებად: Polygon → 1, MultiPolygon → N. */
function geometryParts(g) {
  if (!g || !g.coordinates || !g.coordinates.length) return [];
  return g.type === 'MultiPolygon' ? g.coordinates.slice() : [g.coordinates];
}

/** ნაწილებისგან გეომეტრიის აწყობა. */
function partsToGeometry(parts) {
  return parts.length === 1 ? { type: 'Polygon', coordinates: parts[0] } : { type: 'MultiPolygon', coordinates: parts };
}

/** დახაზული, ჯერ შეუნახავი ნაწილის ჩვენება რუკაზე. */
function stagePart(ed, coords) {
  const layer = L.GeoJSON.geometryToLayer({ type: 'Feature', geometry: { type: 'Polygon', coordinates: coords } });
  layer.setStyle(partStyle());
  layer.addTo(map);
  ed.parts.push(coords);
  ed.layers.push(layer);
}

/** დროებითი ნაწილების მოხსნა რუკიდან. */
function clearPending(ed) {
  (ed.layers || []).forEach((l) => map.removeLayer(l));
  ed.layers = [];
}

/** წერტილების რედაქტირების გამორთვა (შეცდომაზე სესია არ უნდა გაითიშოს). */
function pmDisable(layer) {
  try {
    if (layer && layer.pm) layer.pm.disable();
  } catch (e) {
    /* ignore */
  }
}

/** ფენის მოხსნა — უბნების ჯგუფიდან ან პირდაპირ რუკიდან. */
function dropLayer(layer) {
  if (!layer) return;
  if (layerGroup && layerGroup.hasLayer(layer)) layerGroup.removeLayer(layer);
  else map.removeLayer(layer);
}

/** უბნის დახაზვის სესიის დაწყება (ნაწილები ინახება „შენახვამდე“). */
function beginPartsDraw(id, seed) {
  const ed = { kind: 'terr', id, mode: 'draw', parts: [], layers: [] };
  editing = ed;
  (seed || []).forEach((c) => stagePart(ed, c));
  map.pm.enableDraw('Polygon', { ...DRAW_OPTS, continueDrawing: true });
  updateMapToolbar();
  return ed;
}

async function startDraw() {
  const id = $('#mapSel').value;
  const t = id && byId(state.territories, id);
  if (!t) return toast('ჯერ აირჩიეთ უბანი სიიდან', 'error');
  if (t.geometry) {
    const ok = await confirmDialog('ამ უბანს უკვე აქვს საზღვარი. ახლის დახაზვა ძველს ჩაანაცვლებს. გავაგრძელოთ?');
    if (!ok) return;
  }
  map.closePopup();
  dropLayer(layerById[id]);
  setHighlight(id);
  beginPartsDraw(id);
}

async function onPolygonCreated(e) {
  const layer = e.layer;
  const geometry = layer.toGeoJSON().geometry;
  const ed = editing;
  if (ed && ed.kind === 'terr' && ed.mode === 'draw') {
    map.removeLayer(layer);
    stagePart(ed, geometry.coordinates);
    updateMapToolbar();
    toast(`ნაწილი დახაზულია (სულ ${ed.parts.length}) — დახაზეთ შემდეგი ან დააჭირეთ „შენახვა“`);
    return;
  }
  map.removeLayer(layer);
  editing = null;
  map.pm.disableDraw();
  updateMapToolbar();
  if (!ed) return;
  if (ed.kind === 'cong') {
    if (ed.id) await act(() => api('PUT', `/api/congregation/${ed.id}`, { geometry }), 'საზღვარი შენახულია');
    else await act(() => api('POST', '/api/congregation', { ...ed.part, geometry }), `„${ed.part.name}“ დაემატა`);
    return;
  }
  if (!ed.id) return;
  await act(() => api('PUT', `/api/territories/${ed.id}/geometry`, { geometry }), 'საზღვარი შენახულია');
}

/** გეომეტრიის ასლი ისტორიისთვის. */
function geomSnapshot(layer) {
  try {
    return JSON.parse(JSON.stringify(layer.toGeoJSON().geometry));
  } catch (e) {
    return null;
  }
}

/** წერტილების რედაქტირების ჩართვა undo-ისტორიით. */
function beginVertexEdit(ed) {
  editing = ed;
  ed.history = [];
  ed.snapshot = geomSnapshot(ed.layer);
  ed.layer.pm.enable({ allowSelfIntersection: false });
  ed.layer.on('pm:change pm:markerdragend pm:vertexadded pm:vertexremoved', () => recordEditStep(ed));
  updateMapToolbar();
}

/** ცვლილების დამახსოვრება undo-სთვის (გადათრევის დასრულებიდან მცირე პაუზით). */
function recordEditStep(ed) {
  if (ed.restoring || editing !== ed) return;
  clearTimeout(ed.recordTimer);
  ed.recordTimer = setTimeout(() => {
    if (ed.restoring || editing !== ed) return;
    const now = geomSnapshot(ed.layer);
    if (!now || JSON.stringify(now) === JSON.stringify(ed.snapshot)) return;
    if (ed.snapshot) ed.history.push(ed.snapshot);
    ed.snapshot = now;
    updateMapToolbar();
  }, 250);
}

function startEdit() {
  const id = $('#mapSel').value;
  const layer = layerById[id];
  if (!layer) return toast('ამ უბანს საზღვარი არ აქვს — ჯერ დახაზეთ', 'error');
  map.closePopup();
  map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 17 });
  setHighlight(id);
  beginVertexEdit({ kind: 'terr', id, mode: 'edit', layer });
}

/** არსებულ საზღვარს ემატება კიდევ ერთი ცალკე ნაწილი. */
function addGeometryPart() {
  const ed = editing;
  if (!ed || ed.mode !== 'edit' || ed.kind !== 'terr') return;
  const g = geomSnapshot(ed.layer);
  pmDisable(ed.layer);
  dropLayer(ed.layer);
  beginPartsDraw(ed.id, geometryParts(g));
  toast('დახაზეთ დამატებითი ნაწილი, შემდეგ — „შენახვა“');
}

async function saveEdit() {
  if (!editing) return;
  if (editing.mode === 'draw') return saveDrawnParts();
  const { kind, id, layer } = editing;
  const geometry = layer.toGeoJSON().geometry;
  pmDisable(layer);
  editing = null;
  setHighlight(null);
  if (kind === 'cong') map.removeLayer(layer);
  updateMapToolbar();
  const url = kind === 'cong' ? `/api/congregation/${id}` : `/api/territories/${id}/geometry`;
  await act(() => api('PUT', url, { geometry }), 'საზღვარი შენახულია');
}

/** დახაზული ნაწილების შენახვა (ერთი — Polygon, რამდენიმე — MultiPolygon). */
async function saveDrawnParts() {
  const ed = editing;
  if (!ed || ed.mode !== 'draw' || ed.kind !== 'terr') return;
  if (!ed.parts.length) return toast('ჯერ დახაზეთ საზღვარი', 'error');
  const geometry = partsToGeometry(ed.parts);
  const n = ed.parts.length;
  editing = null;
  setHighlight(null);
  map.pm.disableDraw();
  clearPending(ed);
  updateMapToolbar();
  await act(
    () => api('PUT', `/api/territories/${ed.id}/geometry`, { geometry }),
    n > 1 ? `საზღვარი შენახულია (${n} ნაწილი)` : 'საზღვარი შენახულია'
  );
}

function cancelEditing() {
  if (!editing) return;
  const ed = editing;
  editing = null;
  setHighlight(null);
  if (ed.mode === 'draw') {
    map.pm.disableDraw();
    clearPending(ed);
  } else if (ed.layer) {
    pmDisable(ed.layer);
    if (ed.kind === 'cong') map.removeLayer(ed.layer);
  }
  updateMapToolbar();
  refreshCongLayers();
  refreshMapLayers();
}

async function deleteGeometry() {
  const id = $('#mapSel').value;
  const t = id && byId(state.territories, id);
  if (!t || !t.geometry) return;
  const ok = await confirmDialog(`წავშალოთ უბნის ${terrTitle(t)} საზღვარი რუკიდან?`, { okLabel: 'წაშლა', danger: true });
  if (!ok) return;
  await act(() => api('PUT', `/api/territories/${id}/geometry`, { geometry: null }), 'საზღვარი წაიშალა');
}

function focusTerritory(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  closeModal(true);
  if (view !== 'map') {
    view = 'map';
    render();
  }
  $('#mapSel').value = id;
  updateMapToolbar();
  map.invalidateSize();
  const layer = layerById[id];
  if (layer) {
    map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 17 });
    setTimeout(() => layer.openPopup(), 250);
  } else {
    toast(`უბანს ${terrTitle(t)} საზღვარი ჯერ არ აქვს — დააჭირეთ „დახაზვა“`);
  }
}

function editTerritoryGeometry(id) {
  const t = byId(state.territories, id);
  if (!t) return;
  closeModal(true);
  if (view !== 'map') {
    view = 'map';
    render();
  }
  $('#mapSel').value = id;
  updateMapToolbar();
  map.invalidateSize();
  map.closePopup();
  if (t.geometry) {
    startEdit();
    toast('გადაათრიეთ წერტილები, ან დააჭირეთ „თავიდან დახაზვა“');
  } else {
    startDraw();
  }
}

/* ---------- notifications ---------- */
function checkNotifications(force = false) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const overdue = state.territories.filter((t) => t.status === 'overdue');
  if (!overdue.length) return;
  const key = `notified-${state.today}`;
  try {
    if (!force && localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch (e) {
    /* ignore */
  }
  try {
    const list = overdue
      .slice(0, 5)
      .map((t) => `№${t.number} (${t.current.memberName})`)
      .join(', ');
    new Notification('უბნების მენეჯერი — შეხსენება', {
      body: `${overdue.length} უბანი ვადაგადაცილებულია და უნდა დაბრუნდეს: ${list}${overdue.length > 5 ? '…' : ''}`,
    });
  } catch (e) {
    /* ignore */
  }
}

/* ---------- actions ---------- */
const actions = {
  'goto-terr': (tab) => {
    terrTab = tab || 'all';
    view = 'territories';
    render();
  },
  'goto-members': () => {
    view = 'members';
    render();
  },
  'goto-view': (v) => switchView(v),
  'terr-show': (id) => showTerritory(id),
  'terr-add': () => territoryForm(null),
  'terr-edit': (id) => territoryForm(byId(state.territories, id)),
  'terr-delete': (id) => deleteTerritory(id),
  'terr-map': (id) => focusTerritory(id),
  'terr-geom': (id) => editTerritoryGeometry(id),
  'note-add': (id) => startPlaceNote(id || 'info'),
  'note-edit': (id) => noteForm(byId(notes(), id)),
  'note-move': (id) => startMoveNote(id),
  'note-delete': (id) => deleteNote(id),
  'note-resolve': (id) => toggleNoteResolved(id),
  'note-show': (id) => focusNote(id),
  'img-zoom': (id) => {
    const t = byId(state.territories, id);
    if (t && t.imageUrl) openLightbox(t.imageUrl, terrTitle(t));
  },
  assign: (id) => assignForm(id),
  return: (id) => returnForm(id),
  'quick-assign': () => quickAssignPicker(),
  'quick-return': () => quickReturnPicker(),
  reminded: (id) => act(() => api('POST', `/api/assignments/${id}/reminded`), 'შეხსენება აღინიშნა'),
  'copy-text': (id) => copyReminder(id),
  'send-viber': (id) => sendViber(id),
  'asg-edit': (id) => assignmentForm(id),
  'asg-delete': (id) => deleteAssignment(id),
  'cong-add': () => congForm(null),
  'cong-rename': (id) => congForm(byId(congParts(), id)),
  'cong-geom': (id) => startCongEditGeom(id),
  'cong-go': (id) => focusCongPart(id),
  'cong-delete': (id) => deleteCongPart(id),
  'cong-import': (file) => importCongFile(file),
  'kml-download': (file) => LocalStore.downloadKml(file).catch((e) => toast(e.message, 'error')),
  'member-show': (id) => showMember(id),
  'member-add': () => memberForm(null),
  'member-import': () => memberImportForm(),
  'member-edit': (id) => memberForm(byId(state.members, id)),
  'member-delete': (id) => deleteMember(id),
};

function dispatchAction(el) {
  const need = ACTION_CAP[el.dataset.action];
  if (need && !can(need)) return toast('თქვენს როლს ეს არ შეუძლია', 'error');
  const fn = actions[el.dataset.action];
  if (fn) fn(el.dataset.id, el);
}

document.addEventListener('click', (e) => {
  // გაგზავნის მენიუ იხურება გარეთ დაწკაპუნებით ან ვარიანტის არჩევისას
  for (const d of document.querySelectorAll('details.send-menu[open]')) {
    if (!d.contains(e.target) || e.target.closest('.send-menu__list a')) d.open = false;
  }
  const el = e.target.closest('[data-action]');
  if (!el || el.closest('.leaflet-popup')) return;
  e.preventDefault();
  dispatchAction(el);
});

document.addEventListener('keydown', (e) => {
  if (lightbox) {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === '+' || e.key === '=') lightbox.zoomCenter(lightbox.getScale() * 1.6);
    else if (e.key === '-') lightbox.zoomCenter(lightbox.getScale() / 1.6);
    else if (e.key === '0') lightbox.reset();
    return;
  }
  if (e.key === 'Escape' && $('#modal-root').firstChild) return closeModal(true);
  if (e.key === 'Escape' && noteMode) return cancelNoteMode();
  if (!editing) {
    if (e.key === 'Escape' && highlightId) setHighlight(null);
    return;
  }
  if ($('#modal-root').firstChild) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'Backspace') {
    e.preventDefault();
    undoLast();
  } else if (e.key === 'Enter' && editing.mode === 'draw') {
    e.preventDefault();
    finishDrawing();
  } else if (e.key === 'Escape') {
    cancelEditing();
  }
});

/* ---------- init ---------- */
async function init() {
  $$('.tab').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
  $$('.tab-link').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(a.dataset.view);
    })
  );
  bindNav();
  // თემის ცვლილებისას რუკის ფერები (CSS ცვლადებიდან) თავიდან იხატება
  document.addEventListener('themechange', () => {
    if (!map) return;
    refreshMapLayers();
    refreshCongLayers();
    if (editing && editing.layer && editing.kind === 'cong') editing.layer.setStyle({ color: congColor(), fillColor: congColor() });
  });
  bindMapToolbar();
  try {
    if (!SERVER_MODE) {
      captureInviteLink();
      await LocalStore.ready;
      // Google Drive: შენახული კრება + ჯერ კიდევ მოქმედი ტოკენი → remote მზადაა
      if (window.Drive && Drive.available()) {
        await Drive.restore();
        if (Drive.connected() && !Sync.state.remote) Sync.configure(Drive.remote);
        Drive.onChange(() => renderSync());
      }
    }
    await refresh();
    checkNotifications();
  } catch (e) {
    $('#view-dashboard').innerHTML = `<p class="empty">${SERVER_MODE ? 'სერვერთან კავშირი ვერ მოხერხდა' : 'მონაცემები ვერ ჩაიტვირთა'}: ${esc(e.message)}</p>`;
    return;
  }
  if (!SERVER_MODE && window.Sync) {
    Sync.onChange((st, event) => {
      // ფონურად ჩამოტვირთული სურათები — სია თავიდან უნდა დაიხატოს
      if (event === 'images') refresh().catch(() => renderSync());
      else renderSync();
    });
    // გამოუქვეყნებელი ცვლილებებით გვერდის დახურვისას — გაფრთხილება
    window.addEventListener('beforeunload', (e) => {
      if (!hasSync() || !LocalStore.meta.dirty) return;
      e.preventDefault();
      e.returnValue = '';
    });
    // გახსნისას სხვების ცვლილებები ავტომატურად მოდის (ლოკალურ ცვლილებებს არ შლის — ერწყმის)
    if (hasSync()) runSync('pull');
  }
  registerServiceWorker();
}

/** გვერდითი ნავიგაცია: ≥900px ჰამბურგერი კეცავს (localStorage "nav"), მობილურზე უჯრად იშლება სკრიმით. */
function bindNav() {
  const toggle = $('#navToggle');
  const scrim = $('#navScrim');
  const mobile = () => window.matchMedia('(max-width: 899px)').matches;
  const sync = () => {
    const open = mobile() ? document.body.classList.contains('nav-open') : !document.documentElement.classList.contains('nav-collapsed');
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => {
    if (mobile()) document.body.classList.toggle('nav-open');
    else {
      const collapsed = document.documentElement.classList.toggle('nav-collapsed');
      try {
        localStorage.setItem('nav', collapsed ? 'collapsed' : 'open');
      } catch (e) {
        /* ignore */
      }
      if (map) setTimeout(() => map.invalidateSize(), 320);
    }
    sync();
  });
  scrim.addEventListener('click', () => {
    document.body.classList.remove('nav-open');
    sync();
  });
  window.addEventListener('resize', sync);
  sync();
}

/** აწყობილ (dist/) ვერსიაში აპის გარსი ქეშდება და ოფლაინაც იხსნება. */
function registerServiceWorker() {
  if (SERVER_MODE || !window.UBNEBI_SW || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('პროგრამის ახალი ვერსია ჩაიტვირთა — გადატვირთეთ გვერდი');
    hadController = true;
  });
}

document.addEventListener('DOMContentLoaded', init);
