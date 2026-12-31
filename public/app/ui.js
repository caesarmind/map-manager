'use strict';
/* უბნების მენეჯერი — საერთო UI: act, შეტყობინება (toast), მოდალი, დადასტურება, ლაითბოქსი. */

/** Runs fn, shows toast, refreshes. Returns true on success. */
async function act(fn, successMsg) {
  try {
    await fn();
    await refresh();
    // საერთო ასლთან მიბმულ კრებაში ცვლილება ჯერ მხოლოდ აქ არის — შევახსენოთ
    if (successMsg) toast(hasSync() && LocalStore.meta.dirty ? `${successMsg} · ${_t('გამოაქვეყნეთ, რომ სხვებმაც ნახონ')}` : successMsg);
    return true;
  } catch (e) {
    toast(e.message, 'error');
    return false;
  }
}

/* ---------------- toast & modal ---------------- */
let toastTimer;
let toastSeq = 0; // რამდენი შეტყობინება გამოვიდა: „მუშავდება…“ ახალ შეტყობინებას არ ფარავს
/** action = { label, run } — ღილაკი შეტყობინებაში (მაგ. „უკან დაბრუნება“) */
function toast(msg, type = 'ok', action = null) {
  // რაც ადამიანმა შეცდომად ნახა, ტექნიკურ ინფორმაციაშიც ჩანს (პარამეტრები → ტექნიკური ინფორმაცია)
  if (type === 'error' && window.Diag) Diag.log('shown', msg);
  const el = $('#toast');
  toastSeq++;
  delete el.dataset.working;
  const icon = type === 'error' ? 'error' : type === 'warning' ? 'alert' : type === 'info' ? 'info' : 'check-circle';
  el.innerHTML = Views.toast(icon);
  el.lastChild.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-act';
    b.textContent = action.label;
    b.onclick = () => action.run(); // დაჭერა #toast-საც აღწევს და შეტყობინება იხურება
    el.append(b);
  }
  el.className = `show ${type}`;
  const hide = () => (el.className = '');
  const wait = (ms) => {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hide, ms);
  };
  el.onclick = hide; // დაჭერა შეტყობინებას ხურავს და უკან მდგომ ღილაკს აღარ ხვდება
  // მაუსი ზედ უდგას — კითხულობს: არ ქრება, სანამ არ გადაიტანს
  el.onpointerenter = (e) => e.pointerType === 'mouse' && clearTimeout(toastTimer);
  el.onpointerleave = (e) => e.pointerType === 'mouse' && wait(2500);
  wait(action ? 10000 : toastTime(msg, type));
}
/** „მუშავდება…“ ტრიალა ნიშნით: არ ქრება, სანამ დაბრუნებული ფუნქცია არ გამოიძახება ან სხვა შეტყობინება არ შეცვლის. */
function toastWorking(msg) {
  const el = $('#toast');
  clearTimeout(toastTimer);
  el.innerHTML = '<span class="spinner"></span><span></span>';
  el.lastChild.textContent = msg;
  el.dataset.working = '1';
  el.className = 'show info';
  el.onclick = el.onpointerenter = el.onpointerleave = null;
  return () => {
    if (!el.dataset.working) return; // შედეგის შეტყობინებამ უკვე შეცვალა
    delete el.dataset.working;
    el.className = '';
  };
}
/** რამდენ ხანს ჩანს შეტყობინება: რაც უფრო გრძელია, მით დიდხანს; შეცდომა და გაფრთხილება მინიმუმ 10 წამი. */
const toastTime = (msg, type) => Math.min(16000, Math.max(type === 'error' || type === 'warning' ? 10000 : 6000, 3000 + String(msg).length * 80));

/** side — ფართო ეკრანზე ფანჯარა მარჯვენა პანელია და გვერდი მის გვერდით ისევ მუშაობს (უბნები, საგუშაგო განრიგი).
    focus: false — პირველი ველი არ ირჩევა (ტელეფონზე კლავიატურა სიას დაფარავდა). */
function openModal({ title, body, wide = false, side = false, focus = true, extra = '', onMount, onClose }) {
  closeModal(false);
  if (map) map.closePopup();
  const root = $('#modal-root');
  root.innerHTML = Views.modal({ title, body, wide, side, extra });
  modalOnClose = onClose || null;
  const overlay = $('.overlay', root);
  if (side) overlay.dataset.view = view;
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) softCloseModal();
  });
  modalTyped = false;
  modalWarnedAt = 0;
  $$('[data-close]', root).forEach((b) => b.addEventListener('click', () => closeModal(true)));
  const modal = $('.modal', root);
  if (onMount) onMount(modal);
  const first = $('input:not([type=hidden]):not([type=file]), select, textarea', modal);
  if (first && focus) first.focus();
  return modal;
}

let modalTyped = false;
let modalWarnedAt = 0;
/** ფანჯარაში შეუნახავი სამუშაოა (მაგ. ქაღალდიდან ამოკითხული სტრიქონები) — გარეთ დაწკაპუნება ან Esc ჯერ აფრთხილებს. */
const markModalDirty = () => (modalTyped = true);
// ფანჯარაში რამე აკრიფეს, აირჩიეს ან ცხრილში ჩასვეს — შემთხვევითი დაწკაპუნება გარეთ (ან Esc) მაშინვე აღარ ხურავს.
// ერთი დამმუშავებელი ყველა ფანჯრისთვის; ძებნის ველი არ ითვლება.
for (const type of ['input', 'change', 'sheet-edit'])
  document.addEventListener(
    type,
    (e) => {
      const t = e.target;
      if (t && t.closest && t.closest('#modal-root .modal') && !(t.matches && t.matches('input[type=search]'))) modalTyped = true;
    },
    true
  );
/** დახურვა ფანჯრის გარეთ დაწკაპუნებით ან Esc-ით: შევსებულ ფორმაზე ჯერ ვაფრთხილებთ, მეორე ცდაზე იხურება. */
function softCloseModal() {
  if (modalTyped && Date.now() - modalWarnedAt > 4000) {
    modalWarnedAt = Date.now();
    return toast(_t('ფორმაში შეუნახავი ტექსტია. დასახურად კიდევ ერთხელ დააჭირეთ.'), 'info');
  }
  closeModal(true);
}

// პანელის გვერდით გვერდი დაჭერადია: სხვა უბანზე ან მენიუზე დაჭერა შეუნახავ ტექსტს ჯერ აფრთხილებს
document.addEventListener(
  'click',
  (e) => {
    if (!modalTyped || !$('#modal-root .overlay--side') || !e.target.closest || !e.target.closest('a, button, [data-action]')) return;
    if (e.target.closest('#modal-root, #terrTabs, #terrChips, #memberChips, th') || Date.now() - modalWarnedAt < 4000) return;
    modalWarnedAt = Date.now();
    e.preventDefault();
    e.stopPropagation();
    toast(_t('ფორმაში შეუნახავი ტექსტია. გადასასვლელად კიდევ ერთხელ დააჭირეთ.'), 'info');
  },
  true
);

function closeModal(byUser = true) {
  modalTyped = false;
  if (byUser) detailCtx = null;
  const cb = modalOnClose;
  modalOnClose = null;
  $('#modal-root').innerHTML = '';
  if (cb) cb();
  if (typeof showHeldReport === 'function') showHeldReport();
}

function confirmDialog(text, { title = _t('დადასტურება'), okLabel = _t('დიახ'), noLabel = _t('გაუქმება'), danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const ctx = detailCtx;
    const m = openModal({
      title,
      body: Views.confirmBody({ text, okLabel, noLabel, danger }),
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
  el.innerHTML = Views.lightbox({ src, caption, touch });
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

/* ---------- დროის ველი (Views: timeInput) ---------- */
/** „9“ → 09:00, „930“ → 09:30, „14.5“ → 14:05, „1430“ → 14:30. რასაც ვერ გაიგებს, უცვლელად ტოვებს — ველის pattern შეაჩერებს. */
function normTime(v) {
  const s = String(v == null ? '' : v).trim();
  let m = s.match(/^(\d{1,2})\s*[:.,;\s-]\s*(\d{1,2})$/);
  if (!m && /^\d{1,2}$/.test(s)) m = [s, s, '0'];
  if (!m && /^\d{3,4}$/.test(s)) m = [s, s.slice(0, -2), s.slice(-2)];
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return s;
  return `${m[1].padStart(2, '0')}:${m[2].padStart(2, '0')}`;
}
// capture: ფორმის საკუთარ change/submit დამმუშავებლებამდე
document.addEventListener(
  'change',
  (e) => {
    if (e.target && e.target.matches && e.target.matches('input[data-time]')) e.target.value = normTime(e.target.value);
  },
  true
);
