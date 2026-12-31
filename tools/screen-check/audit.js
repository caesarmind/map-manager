'use strict';

/**
 * გვერდზე გასაშვები შემოწმება (ბრაუზერში სრულდება, toString()-ით გადაეცემა).
 * აბრუნებს { issues: [{ sev, type, msg, where, text, box }], docHeight }.
 *   sev: error — აშკარა ხარვეზი (ტექსტი მოჭრილია, ეკრანს სცდება, ერთმანეთს ფარავს…)
 *        warn  — სავარაუდო პრობლემა (შემოკლებული ტექსტი „…“, პატარა ღილაკი, დაბალი კონტრასტი…)
 *        info  — ინფორმაცია (ქართული ტექსტი სხვა ენაზე — შეიძლება მონაცემი იყოს)
 *   box: ელემენტის ადგილი გვერდზე (დოკუმენტის კოორდინატებში) — ანგარიშში სურათზე ჩარჩოდ ჩანს.
 * ელემენტი, რომელიც შემოწმებას არ სჭირდება: data-audit-ignore ატრიბუტი.
 */
function auditPage(opts) {
  const o = opts || {};
  const de = document.documentElement;
  const VW = innerWidth;
  const VH = innerHeight;
  const sx = scrollX;
  const sy = scrollY;
  const issues = [];
  const seen = new Set();

  const desc = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) return `${s}#${el.id}`;
    const cls = [...el.classList].filter((c) => !/^(active|open|ico|hidden)$/.test(c)).slice(0, 2);
    if (cls.length) s += `.${cls.join('.')}`;
    return s;
  };
  const where = (el) => {
    const parts = [];
    for (let e = el, i = 0; e && e !== document.body && i < 4; i++, e = e.parentElement) {
      parts.unshift(desc(e));
      if (e.id) break;
    }
    return parts.join(' > ');
  };
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const box = (r) => (r ? { x: Math.round(r.left + sx), y: Math.round(r.top + sy), w: Math.max(2, Math.round(r.width)), h: Math.max(2, Math.round(r.height)) } : null);
  const add = (sev, type, msg, el, r, text) => {
    const key = `${type}|${el ? where(el) : ''}|${clean(text).slice(0, 30)}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push({ sev, type, msg, where: el ? where(el) : '', text: clean(text), box: box(r) });
  };

  // რაც არ მოწმდება: რუკის ფენები (ფილები, წარწერები), sr-only, data-audit-ignore და ბარათის რედაქტორის
  // ვიზირზე დახატული ბარათის მინიატურა (სათაურის ზოლი, QR, ატრიბუცია — ბეჭდვის მასშტაბით დაპატარავებული)
  const IGNORE = '.leaflet-pane, .leaflet-control-attribution, [data-audit-ignore], .sr-only, noscript, template, .vf-header, .vf-credits, .vf-zone, .vf-qr, .vf-half';
  const OVERLAY = '.overlay, #modal-root, .modal, .nav-scrim, .side-nav, dialog, [role=dialog], .toast, .toast-root, .preview-overlay';
  const ignored = (el) => !!el.closest(IGNORE);
  const visible = (el) => (el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true);
  const csCache = new Map();
  const css = (el) => {
    let c = csCache.get(el);
    if (!c) csCache.set(el, (c = getComputedStyle(el)));
    return c;
  };

  /* ---------- 1. გვერდი ჰორიზონტალურად არ უნდა იწევდეს ---------- */
  if (de.scrollWidth > VW + 1) add('error', 'h-scroll', `გვერდი ეკრანზე განიერია (${de.scrollWidth}px > ${VW}px) — გვერდზე იწევა`, null, null, '');

  /* ---------- ტექსტის კვანძები და მათი ხაზები ---------- */
  const texts = [];
  const range = document.createRange();
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/\S/.test(n.nodeValue) ? 1 : 2) });
  for (let n; (n = tw.nextNode()); ) {
    const el = n.parentElement;
    if (!el || /^(SCRIPT|STYLE|OPTION|TEXTAREA|TITLE)$/.test(el.tagName) || el.closest('svg')) continue;
    if (ignored(el) || !visible(el)) continue;
    range.selectNodeContents(n);
    const lines = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    if (!lines.length) continue;
    texts.push({ el, r: range.getBoundingClientRect(), lines, text: n.nodeValue });
  }

  /* ელემენტის „მჭრელი“ წინაპრები: overflow ≠ visible. absolute ელემენტს მხოლოდ პოზიციონირებული წინაპარი ჭრის,
     fixed-ს — არავინ (ამიტომ fixed-ზე ვჩერდებით და ვიმახსოვრებთ: მისი შიგთავსი გვერდთან ერთად არ ტრიალებს). */
  const clipCache = new Map();
  function clippers(el, self) {
    const ck = self ? el : { el };
    if (self && clipCache.has(el)) return clipCache.get(el);
    const list = [];
    let fixed = null;
    let pos = css(el).position;
    // ტექსტის მშობელი თავადაც შეიძლება ჭრიდეს (overflow: hidden + text-overflow: ellipsis)
    if (self && (css(el).overflowX !== 'visible' || css(el).overflowY !== 'visible')) list.push(el);
    if (pos === 'fixed') fixed = el;
    else {
      for (let a = el.parentElement; a && a !== de; a = a.parentElement) {
        const c = css(a);
        const positioned = c.position !== 'static' || c.transform !== 'none';
        if (pos === 'absolute' && !positioned) continue;
        if (c.overflowX !== 'visible' || c.overflowY !== 'visible') list.push(a);
        if (c.position === 'fixed') {
          fixed = a;
          break;
        }
        pos = c.position;
      }
    }
    const res = { list, fixed };
    if (self) clipCache.set(ck, res);
    return res;
  }
  const scrollable = (v) => v === 'auto' || v === 'scroll';
  // „ფენა“ — უახლოესი ფიქსირებული ან მიმაგრებული (sticky) წინაპარი (ფანჯარა, მენიუ, ღილაკების ქვედა ზოლი…) ან გვერდი. სხვადასხვა ფენის ელემენტები
  // ერთმანეთს არ ედრება: ფანჯარა გვერდს განზრახ ფარავს (ეკრანს ქვემოთაც, სადაც elementFromPoint ვერ ხედავს)
  const layerCache = new Map();
  const layer = (el) => {
    if (layerCache.has(el)) return layerCache.get(el);
    let l = document.body;
    for (let e = el; e && e !== de; e = e.parentElement)
      if (/^(fixed|sticky)$/.test(css(e).position)) {
        l = e;
        break;
      }
    layerCache.set(el, l);
    return l;
  };
  const ellipsis = (el, a) => [el, a].some((x) => x && (css(x).textOverflow === 'ellipsis' || (css(x).webkitLineClamp && css(x).webkitLineClamp !== 'none')));

  /* მართკუთხედი r ელემენტის მჭრელ წინაპრებთან მიმართებით:
     hidden — მთლიანად დამალულია (0-სიგანის უჯრა, sr-only, აკეცილი ბლოკი, გადახვეული ნაწილი) — სხვა შემოწმებებში აღარ ითვლება
     scroll — ნაწილობრივ ჩანს, დანარჩენი გადახვევით მიიწვდება;  clipped — ნაწილობრივ მოჭრილია (a — ვინ ჭრის, axis) */
  function clipState(el, r, self) {
    const { list, fixed } = clippers(el, self);
    for (const a of list) {
      const c = css(a);
      const ar = a.getBoundingClientRect();
      const L = ar.left + a.clientLeft;
      const T = ar.top + a.clientTop;
      const R = L + a.clientWidth;
      const B = T + a.clientHeight;
      if (a.clientWidth < 3 || a.clientHeight < 3) return { state: 'hidden' };
      const outX = (r.left < L - 2 || r.right > R + 2) && c.overflowX !== 'visible';
      const outY = (r.top < T - 2 || r.bottom > B + 2) && c.overflowY !== 'visible';
      if (!outX && !outY) continue;
      const fullyOut = r.right <= L + 1 || r.left >= R - 1 || r.bottom <= T + 1 || r.top >= B - 1;
      if (fullyOut) return { state: 'hidden' };
      if ((outX && scrollable(c.overflowX)) || (outY && scrollable(c.overflowY))) return { state: 'scroll' };
      return { state: 'clipped', a, axis: outX ? 'x' : 'y' };
    }
    // ფიქსირებული ბლოკი (ფანჯარა) თავად ან მისი შიგთავსი ტრიალებს — ქვემოთ დარჩენილი ტექსტი მიიწვდება
    const scrollY = list.some((a) => scrollable(css(a).overflowY) && a.scrollHeight > a.clientHeight + 1);
    return { state: 'ok', fixed: scrollY ? null : fixed };
  }

  /* ---------- 2. მოჭრილი / ეკრანს გარეთ გასული ტექსტი ---------- */
  const bad = new Set();
  const behind = new Set(); // ჩანს არ არის (დამალული ან სხვა ფენის ქვეშ) — შემდეგ შემოწმებებში არ ითვლება
  for (const t of texts) {
    const r = t.r;
    const cs = clipState(t.el, r, true);
    if (cs.state === 'hidden' || cs.state === 'scroll') {
      behind.add(t);
      continue;
    }
    if (cs.state === 'clipped') {
      if (ellipsis(t.el, cs.a)) add('warn', 'truncated', 'ტექსტი შემოკლებულია („…“) — ბოლომდე არ ჩანს', t.el, r, t.text);
      else add('error', 'text-clipped', cs.axis === 'x' ? 'ტექსტი გვერდიდან მოჭრილია' : 'ტექსტი ზემოდან/ქვემოდან მოჭრილია', t.el, r, t.text);
      bad.add(t);
      continue;
    }
    const fullyOffX = r.right <= 0 || r.left >= VW;
    if (fullyOffX) {
      behind.add(t);
      continue;
    }
    if (r.right > VW + 1 || r.left < -1) {
      add('error', 'offscreen', 'ტექსტი ეკრანის კიდეს სცდება', t.el, r, t.text);
      bad.add(t);
    } else if (cs.fixed && ((r.bottom > VH + 1 && r.top < VH) || (r.top < -1 && r.bottom > 0))) {
      add('error', 'unreachable', 'ტექსტი ეკრანს გარეთაა და გადახვევით ვერ მიწვდები (ფიქსირებულ ბლოკშია)', t.el, r, t.text);
      bad.add(t);
    }
  }

  /* ---------- 3. ტექსტი, რომელსაც რაღაც ფარავს (მხოლოდ პირველ ეკრანზე — elementFromPoint) ---------- */
  for (const t of texts) {
    if (bad.has(t) || behind.has(t)) continue;
    const l = t.lines[0];
    const x = Math.min(Math.max(l.left + Math.min(l.width / 2, 12), 0), VW - 1);
    const y = l.top + l.height / 2;
    if (y < 0 || y >= VH || x < 0) continue;
    let pe = false;
    for (let e = t.el; e; e = e.parentElement) if (css(e).pointerEvents === 'none') pe = true;
    if (pe) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit === t.el || t.el.contains(hit) || hit.contains(t.el)) continue;
    // ფანჯარა/მენიუ/ფონი გვერდს ფარავს — ეს ნორმალურია, ასეთ ტექსტს შემდეგ შემოწმებებში აღარ ვითვლით
    const overlay = hit.closest(`${OVERLAY}, .leaflet-container`);
    if (overlay && !overlay.contains(t.el)) {
      behind.add(t);
      continue;
    }
    const hc = css(hit);
    const hl = layer(hit);
    if (hc.position === 'fixed' || hc.position === 'sticky' || (hl !== layer(t.el) && css(hl).position === 'sticky')) {
      behind.add(t);
      continue; // ფიქსირებული სათაური გვერდის ზემოთ — გადახვევისას ნორმალურია
    }
    add('error', 'covered', `ტექსტს სხვა ელემენტი ფარავს (${desc(hit)})`, t.el, l, t.text);
    bad.add(t);
  }

  /* ---------- 4. ტექსტები ერთმანეთზე ---------- */
  const lines = [];
  for (const t of texts) if (!bad.has(t) && !behind.has(t)) for (const l of t.lines) lines.push({ t, l });
  lines.sort((a, b) => a.l.top - b.l.top);
  for (let i = 0; i < lines.length; i++) {
    const A = lines[i];
    for (let j = i + 1; j < lines.length && lines[j].l.top < A.l.bottom; j++) {
      const B = lines[j];
      if (A.t === B.t || A.t.el === B.t.el || layer(A.t.el) !== layer(B.t.el)) continue;
      const w = Math.min(A.l.right, B.l.right) - Math.max(A.l.left, B.l.left);
      const h = Math.min(A.l.bottom, B.l.bottom) - Math.max(A.l.top, B.l.top);
      if (w <= 2 || h <= 3) continue;
      const small = Math.min(A.l.width * A.l.height, B.l.width * B.l.height);
      if (w * h < small * 0.25) continue;
      add('error', 'overlap', `ტექსტები ერთმანეთზე ადევს: „${clean(B.t.text).slice(0, 30)}“`, A.t.el, A.l, A.t.text);
    }
  }

  /* ---------- 5. ღილაკები და ველები ---------- */
  const controls = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button]')].filter((el) => !ignored(el) && visible(el));
  const crect = controls
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter((c) => c.r.width > 0 && c.r.height > 0 && c.r.right > 0 && c.r.left < VW && clipState(c.el, c.r).state !== 'hidden');
  for (const c of crect) {
    const { el, r } = c;
    if (r.right > VW + 1 || r.left < -1) {
      const st = clipState(el, r).state;
      if (st === 'ok') add('error', 'offscreen', 'ღილაკი/ველი ეკრანის კიდეს სცდება', el, r, el.textContent || el.getAttribute('aria-label') || el.title || el.name);
    }
  }
  /* პატარა ღილაკი (WCAG 2.5.8): 24×24-ზე ნაკლები მისაღებია, თუ მის ცენტრზე 24px-იანი წრე სხვა ღილაკს
     (ან სხვა პატარა ღილაკის წრეს) არ ეხება — ანუ თითი შემთხვევით მეზობელს ვერ დააჭერს. წინადადების შიგნით ბმული — გამონაკლისი. */
  if (o.touch) {
    const small = (r) => r.width < 24 || r.height < 24;
    const center = (r) => [r.left + r.width / 2, r.top + r.height / 2];
    const distToRect = ([x, y], r) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    for (const c of crect) {
      const { el, r } = c;
      if (!small(r)) continue;
      const inlineLink = el.tagName === 'A' && css(el).display === 'inline' && clean(el.parentElement && el.parentElement.textContent).length > clean(el.textContent).length + 3;
      const wrapped = el.tagName === 'INPUT' && /checkbox|radio/.test(el.type) && el.closest('label');
      if (inlineLink || wrapped || el.closest('.leaflet-control-zoom')) continue;
      const p = center(r);
      const crowded = crect.some((d) => {
        if (d === c || d.el.contains(el) || el.contains(d.el)) return false;
        if (small(d.r)) return Math.hypot(p[0] - center(d.r)[0], p[1] - center(d.r)[1]) < 24;
        return distToRect(p, d.r) < 12;
      });
      if (crowded) add('warn', 'small-target', `ღილაკი თითისთვის პატარაა და მეზობელთან ახლოსაა (${Math.round(r.width)}×${Math.round(r.height)}px, მინ. 24×24)`, el, r, el.textContent || el.getAttribute('aria-label') || el.title);
    }
  }
  // ფანჯრის/მენიუს ქვეშ მოქცეული ღილაკები ერთმანეთთან აღარ შედარდება
  const under = (c) => {
    const x = c.r.left + c.r.width / 2;
    const y = c.r.top + c.r.height / 2;
    if (x < 0 || x >= VW || y < 0 || y >= VH) return false;
    const hit = document.elementFromPoint(x, y);
    return !!hit && !(hit === c.el || c.el.contains(hit) || hit.contains(c.el)) && !!hit.closest(OVERLAY);
  };
  for (let i = crect.length - 1; i >= 0; i--) if (under(crect[i])) crect.splice(i, 1);
  crect.sort((a, b) => a.r.top - b.r.top);
  for (let i = 0; i < crect.length; i++) {
    const A = crect[i];
    for (let j = i + 1; j < crect.length && crect[j].r.top < A.r.bottom; j++) {
      const B = crect[j];
      if (A.el.contains(B.el) || B.el.contains(A.el) || layer(A.el) !== layer(B.el)) continue;
      if (A.el.closest('label') && A.el.closest('label') === B.el.closest('label')) continue;
      // რამდენსტრიქონიანი ბმული: ვადარებთ სტრიქონებს და არა საერთო ჩარჩოს
      const ra = A.el.getClientRects().length > 1 ? [...A.el.getClientRects()] : [A.r];
      const rb = B.el.getClientRects().length > 1 ? [...B.el.getClientRects()] : [B.r];
      const hitAB = ra.some((p) =>
        rb.some((q) => {
          const w = Math.min(p.right, q.right) - Math.max(p.left, q.left);
          const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
          return w > 2 && h > 2 && w * h >= Math.min(p.width * p.height, q.width * q.height) * 0.2;
        }),
      );
      if (!hitAB) continue;
      add('error', 'controls-overlap', `ღილაკები ერთმანეთზე ადევს: ${desc(B.el)} „${clean(B.el.textContent).slice(0, 24)}“`, A.el, A.r, A.el.textContent || A.el.getAttribute('aria-label'));
    }
  }

  /* ---------- 6. პატარა შრიფტი და კონტრასტი ---------- */
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const colorCache = new Map();
  const rgba = (s) => {
    if (colorCache.has(s)) return colorCache.get(s);
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = '#000';
    cx.fillStyle = s;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    const v = [d[0], d[1], d[2], d[3] / 255];
    colorCache.set(s, v);
    return v;
  };
  const blend = (top, under) => {
    const a = top[3];
    return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1];
  };
  const lum = (c) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const canvasBg = () => {
    const b = rgba(css(de).backgroundColor);
    if (b[3] > 0) return blend(b, [255, 255, 255, 1]);
    return matchMedia('(prefers-color-scheme: dark)').matches && css(de).colorScheme.includes('dark') ? [18, 18, 18, 1] : [255, 255, 255, 1];
  };
  function background(el) {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = css(e);
      if (c.backgroundImage !== 'none' && e !== de && e !== document.body) return null; // სურათი/გრადიენტი — ვერ ვზომავთ
      const b = rgba(c.backgroundColor);
      if (b[3] > 0) {
        layers.push(b);
        if (b[3] >= 0.99) break;
      }
    }
    let acc = layers.length && layers[layers.length - 1][3] >= 0.99 ? layers.pop() : canvasBg();
    while (layers.length) acc = blend(layers.pop(), acc);
    return acc;
  }
  const lowContrast = [];
  for (const t of texts) {
    if (bad.has(t) || behind.has(t)) continue;
    const c = css(t.el);
    const size = parseFloat(c.fontSize);
    if (size < 11) add('warn', 'tiny-text', `ძალიან პატარა შრიფტი (${size}px)`, t.el, t.r, t.text);
    if (t.el.closest(':disabled, [aria-disabled=true], .leaflet-container')) continue;
    const bg = background(t.el);
    if (!bg) continue;
    let op = 1;
    for (let e = t.el; e; e = e.parentElement) op *= parseFloat(css(e).opacity);
    const fg0 = rgba(c.color);
    const fg = blend([fg0[0], fg0[1], fg0[2], fg0[3] * op], bg);
    const L1 = lum(fg);
    const L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const large = size >= 24 || (size >= 18.6 && parseInt(c.fontWeight, 10) >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need) lowContrast.push({ t, ratio, need });
  }
  for (const { t, ratio, need } of lowContrast) {
    add(ratio < 2.2 ? 'error' : 'warn', 'low-contrast', `დაბალი კონტრასტი ${ratio.toFixed(1)}:1 (საჭიროა ${need}:1) — ტექსტი ძნელად იკითხება`, t.el, t.r, t.text);
  }

  /* ---------- 7. გატეხილი სურათები ---------- */
  for (const img of document.images) {
    if (!visible(img) || ignored(img)) continue;
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) add('error', 'broken-image', 'სურათი ვერ ჩაიტვირთა', img, img.getBoundingClientRect(), img.getAttribute('src'));
  }

  /* ---------- 8. თარგმანი ---------- */
  if (o.lang && o.lang !== 'ka') {
    const dict = (window.I18N && window.I18N._dict) || {};
    const other = [];
    for (const t of texts) {
      if (!/[Ⴀ-ჿ]/.test(t.text) || t.el.closest('[lang="ka"], select, .lang-select')) continue;
      const s = clean(t.text);
      const e = dict[s];
      if (e && e[o.lang]) add('error', 'untranslated', `თარგმანი არსებობს, მაგრამ ეკრანზე ქართულად დარჩა`, t.el, t.r, s);
      else other.push(t);
    }
    if (other.length) {
      const sample = [...new Set(other.map((t) => clean(t.text).slice(0, 40)))].slice(0, 8);
      add('info', 'georgian-text', `ქართული ტექსტი (${other.length}) — თარგმანი აკლია ან მონაცემია: ${sample.map((s) => `„${s}“`).join(', ')}`, other[0].el, other[0].r, sample[0]);
    }
  }

  /* ---------- 9. ცარიელი ეკრანი ---------- */
  if (clean(document.body.innerText).length < 20) add('error', 'empty', 'ეკრანი თითქმის ცარიელია', null, null, '');

  return { issues, docHeight: Math.max(de.scrollHeight, document.body.scrollHeight) };
}

module.exports = { auditPage };
