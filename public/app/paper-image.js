'use strict';
/* უბნების მენეჯერი — ქაღალდის ფურცელი სურათად (PNG) ან PDF-ად და ცხრილის გაზიარება: სურათი, PDF თუ Excel.
   ფურცელი ეკრანს მიღმა ზუსტად ისე იწყობა, როგორც იბეჭდება (fitPaper, app/stand.js), მერე კი ფონები, ხაზები და ტექსტი
   canvas-ზე გადაიხატება თავისი ადგილებით. ბიბლიოთეკა და ინტერნეტი არ სჭირდება. */

const PAPER_IMAGE_SCALE = 2.5; // ~240 dpi: სახელები ტელეფონზე გადიდებისასაც მკაფიოა
const PAPER_IMAGE_MAX = 16e6; // iPhone უფრო დიდ canvas-ს ვერ ქმნის (პიქსელი)

/**
 * html → { blob, width, height, canvas }. სურათი ყოველთვის სრული A4 ფურცელია, რომ მიმღებმა პირდაპირ დაბეჭდოს; რაც ერთ
 * ფურცელზე არ ეტევა, პატარავდება. trim — მხოლოდ ჩატში ჩასასმელად (ფინანსები): ქვედა ცარიელი ნაწილის გარეშე.
 */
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
    const page = trim ? o.height : (o.width * h) / w;
    const shrink = Math.min(1, page / o.height);
    const scale = Math.min(PAPER_IMAGE_SCALE, Math.sqrt(PAPER_IMAGE_MAX / (o.width * page)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(o.width * scale);
    canvas.height = Math.round(page * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate((canvas.width * (1 - shrink)) / 2, 0);
    ctx.scale(scale * shrink, scale * shrink);
    ctx.translate(-o.left, -o.top);
    const els = [...sheet.querySelectorAll('*')].map((el) => ({ el, cs: getComputedStyle(el), r: el.getBoundingClientRect() })).filter((x) => x.r.width && x.r.height);
    // ჯერ ყველა ფონი, მერე ხაზები, ბოლოს ტექსტი — მეზობელი უჯრის ფონი ხაზს არ ფარავს
    for (const x of els) paperImageFill(ctx, x);
    for (const x of els) paperImageBorders(ctx, x);
    paperImageText(ctx, sheet);
    const blob = await pngWithSize(await canvasBlob(canvas, 'image/png'), canvas.width / (w / 1000));
    return { blob, width: canvas.width, height: canvas.height, canvas };
  } finally {
    box.remove();
  }
}

async function canvasBlob(canvas, type, quality) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob) throw new Error(_t('სურათი ვერ შეიქმნა'));
  return blob;
}

/** PNG-ში ფურცლის ზომა იწერება (pHYs, პიქსელი მეტრზე): ბეჭდვისას სურათი ზუსტად A4 გამოდის. */
async function pngWithSize(blob, perMeter) {
  const src = new Uint8Array(await blob.arrayBuffer());
  const chunk = new Uint8Array(21);
  const v = new DataView(chunk.buffer);
  v.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
  v.setUint32(8, Math.round(perMeter));
  v.setUint32(12, Math.round(perMeter));
  chunk[16] = 1;
  v.setUint32(17, Ubnebi.xlsx.crc32(chunk.subarray(4, 17)));
  const at = 33; // ხელმოწერა (8) და IHDR (25)
  return new Blob([src.subarray(0, at), chunk, src.subarray(at)], { type: 'image/png' });
}

/** ფურცლის სურათი ერთგვერდიან A4 PDF-ად: შიგნით JPEG დევს, ბიბლიოთეკა არ სჭირდება. */
async function paperPdf({ canvas }) {
  const jpeg = new Uint8Array(await (await canvasBlob(canvas, 'image/jpeg', 0.93)).arrayBuffer());
  const mm = (n) => ((n * 72) / 25.4).toFixed(2);
  const [w, h] = canvas.width > canvas.height ? [mm(PAPER.h), mm(PAPER.w)] : [mm(PAPER.w), mm(PAPER.h)];
  const draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  const objects = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`],
    [`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream'],
    [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`],
  ];
  const out = [];
  const starts = [];
  let size = 0;
  const put = (x) => {
    out.push(x);
    size += x.length; // ტექსტი მხოლოდ ლათინურია: ასო — ერთი ბაიტი
  };
  put('%PDF-1.4\n');
  objects.forEach((parts, i) => {
    starts.push(size);
    [`${i + 1} 0 obj\n`, ...parts, '\nendobj\n'].forEach(put);
  });
  const xref = size;
  put(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(out, { type: 'application/pdf' });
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

/**
 * ფაილის გაზიარება; თუ ბრაუზერმა არ დაუშვა — ჩამოიტვირთება და ეს წერია. canShare-ს არ ვენდობით: Chrome Excel-ზე თანხმდება,
 * გაზიარებისას კი უარს ამბობს (მის სიაში სურათი და PDF არის, .xlsx — არა). აბრუნებს 'shared' | 'saved' | 'cancelled'.
 */
async function shareFile(blob, name, title) {
  try {
    await navigator.share({ files: [new File([blob], name, { type: blob.type })], title });
    return 'shared';
  } catch (e) {
    if (e.name === 'AbortError') return 'cancelled';
  }
  saveFile(blob, name, blob.type);
  toast(_t('ბრაუზერმა ფაილი პირდაპირ არ გააზიარა და ჩამოტვირთა. გაგზავნეთ ჩამოტვირთვებიდან: {name}', { name }), 'info');
  return 'saved';
}

/**
 * „გაზიარება“ ყველა ცხრილზე: ჯერ ირჩევა, რა გაიგზავნოს — სურათი, PDF თუ Excel.
 * html, fit — ფურცელი; file — ფაილის სახელი გაფართოების გარეშე; sheets() — Excel-ის ფურცლები.
 */
function shareTable({ title, html, fit = fitPaper(html), file, sheets }) {
  // ფაილები წინასწარ მზადდება: ტელეფონი გაზიარებას მხოლოდ დაჭერისთანავე უშვებს
  const image = paperImage(html, fit);
  const make = {
    png: image.then((x) => x.blob),
    pdf: image.then(paperPdf),
    xlsx: Promise.resolve().then(() => new Blob([Ubnebi.xlsx.build(sheets())], { type: Ubnebi.xlsx.MIME })),
  };
  openModal({
    title: _t('რა გავაზიაროთ: {name}', { name: title }),
    body: Views.schedules.share({ fits: fit.fits }),
    onMount(modal) {
      $$('[data-share]', modal).forEach((b) => {
        const kind = b.dataset.share;
        make[kind].then(
          () => (b.disabled = false),
          (e) => toast(e.message, 'error')
        );
        b.addEventListener('click', async () => {
          b.disabled = true;
          const r = await shareFile(await make[kind], `${file}.${kind}`, title);
          b.disabled = false;
          if (r !== 'cancelled' && modal.isConnected) closeModal(false);
        });
      });
    },
  });
}
