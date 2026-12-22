'use strict';
/* უბნების მენეჯერი — ქაღალდის ფურცელი სურათად (PNG): გასაზიარებლად და შესანახად.
   ფურცელი ეკრანს მიღმა ზუსტად ისე იწყობა, როგორც იბეჭდება (fitPaper, app/stand.js), მერე კი ფონები, ხაზები და ტექსტი
   canvas-ზე გადაიხატება თავისი ადგილებით. ბიბლიოთეკა და ინტერნეტი არ სჭირდება. */

const PAPER_IMAGE_SCALE = 2.5; // ~240 dpi: სახელები ტელეფონზე გადიდებისასაც მკაფიოა
const PAPER_IMAGE_MAX = 16e6; // iPhone უფრო დიდ canvas-ს ვერ ქმნის (პიქსელი)

/** html → { blob, width, height }. trim — ფურცლის ქვედა ცარიელი ნაწილის გარეშე (ეკრანის სურათივით, გასაგზავნად) */
async function paperImage(html, fit = fitPaper(html), trim = false) {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const box = document.createElement('div');
  box.className = 'paper-measure';
  const w = fit.landscape ? PAPER.h : PAPER.w;
  const h = fit.landscape ? PAPER.w : PAPER.h;
  box.innerHTML = `<div class="paper-sheet${fit.wrap ? ' paper-wrap' : ''}" style="--paper-pt:${fit.pt}pt;--paper-stretch:${fit.stretch || 1};width:${w}mm;${trim ? '' : `min-height:${h}mm;`}padding:${PAPER.margin}mm">${html}</div>`;
  document.body.appendChild(box);
  try {
    const sheet = box.firstElementChild;
    const o = sheet.getBoundingClientRect();
    const scale = Math.min(PAPER_IMAGE_SCALE, Math.sqrt(PAPER_IMAGE_MAX / (o.width * o.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(o.width * scale);
    canvas.height = Math.round(o.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(-o.left, -o.top);
    ctx.fillStyle = '#fff';
    ctx.fillRect(o.left, o.top, o.width, o.height);
    const els = [...sheet.querySelectorAll('*')].map((el) => ({ el, cs: getComputedStyle(el), r: el.getBoundingClientRect() })).filter((x) => x.r.width && x.r.height);
    // ჯერ ყველა ფონი, მერე ხაზები, ბოლოს ტექსტი — მეზობელი უჯრის ფონი ხაზს არ ფარავს
    for (const x of els) paperImageFill(ctx, x);
    for (const x of els) paperImageBorders(ctx, x);
    paperImageText(ctx, sheet);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error(_t('სურათი ვერ შეიქმნა'));
    return { blob, width: canvas.width, height: canvas.height };
  } finally {
    box.remove();
  }
}

function paperImageFill(ctx, { cs, r }) {
  const c = cs.backgroundColor;
  if (!c || c === 'transparent' || /,\s*0\)$/.test(c)) return;
  ctx.fillStyle = c;
  if (cs.borderTopLeftRadius === '50%') {
    // ძმის / დის წერტილი
    ctx.beginPath();
    ctx.arc(r.left + r.width / 2, r.top + r.height / 2, r.width / 2, 0, 2 * Math.PI);
    ctx.fill();
  } else ctx.fillRect(r.left, r.top, r.width, r.height);
}

function paperImageBorders(ctx, { el, cs, r }) {
  // საერთო ხაზიანი ცხრილი (border-collapse): ხაზი უჯრის კიდეზე გადის და არა მის შიგნით
  const mid = cs.borderCollapse === 'collapse' && /^T[DH]$/.test(el.tagName);
  for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
    const n = parseFloat(cs[`border${side}Width`]) || 0;
    if (!n || /^(none|hidden)$/.test(cs[`border${side}Style`])) continue;
    ctx.fillStyle = cs[`border${side}Color`];
    const half = mid ? n / 2 : 0;
    if (side === 'Top') ctx.fillRect(r.left - half, r.top - half, r.width + 2 * half, n);
    else if (side === 'Bottom') ctx.fillRect(r.left - half, r.bottom - n + half, r.width + 2 * half, n);
    else if (side === 'Left') ctx.fillRect(r.left - half, r.top - half, n, r.height + 2 * half);
    else ctx.fillRect(r.right - n + half, r.top - half, n, r.height + 2 * half);
  }
}

function paperImageText(ctx, root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const rectsOf = (node, from, to) => {
    range.setStart(node, from);
    range.setEnd(node, to);
    return [...range.getClientRects()].filter((r) => r.width && r.height);
  };
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const s = node.data;
    if (!s.trim()) continue;
    const cs = getComputedStyle(node.parentElement);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.fillStyle = cs.color;
    const m = ctx.measureText('ჯA');
    const up = m.fontBoundingBoxAscent;
    const down = m.fontBoundingBoxDescent;
    const draw = (text, r) => ctx.fillText(text, r.left, r.top + (r.height - up - down) / 2 + up);
    if (/^vertical/.test(cs.writingMode)) {
      // ვერტიკალური თარიღი ქვემოდან ზემოთ იკითხება
      const r = rectsOf(node, 0, s.length)[0];
      if (!r) continue;
      ctx.save();
      ctx.translate(r.left + r.width / 2, r.bottom);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(s.trim(), 0, (up - down) / 2);
      ctx.restore();
      continue;
    }
    const spaced = parseFloat(cs.letterSpacing) > 0;
    for (const w of s.matchAll(/\S+/g)) {
      const rects = rectsOf(node, w.index, w.index + w[0].length);
      if (rects.length === 1 && !spaced) {
        draw(w[0], rects[0]);
        continue;
      }
      // გაშლილი ასოები ან ორ სტრიქონზე გადატანილი სიტყვა — ასო-ასო
      let at = w.index;
      for (const ch of w[0]) {
        const r = rectsOf(node, at, at + ch.length)[0];
        if (r) draw(ch, r);
        at += ch.length;
      }
    }
  }
}

/** მოწყობილობას ფაილის გაზიარება შეუძლია? (ტელეფონები, Windows-ის Chrome/Edge) */
function canShareImage() {
  try {
    return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] });
  } catch (e) {
    return false;
  }
}

/** სურათის გაზიარება; თუ მოწყობილობამ ვერ შეძლო — ჩამოიტვირთება. აბრუნებს 'shared' | 'saved' | 'cancelled'. */
async function shareImage(blob, name, title) {
  if (canShareImage()) {
    try {
      await navigator.share({ files: [new File([blob], name, { type: 'image/png' })], title });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
    }
  }
  saveFile(blob, name, 'image/png');
  return 'saved';
}
