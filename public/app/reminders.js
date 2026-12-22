'use strict';
/* უბნების მენეჯერი — შეხსენების ტექსტი და გაგზავნა (WhatsApp, Viber, SMS). */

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
  const raw = phoneMain(phone);
  const d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (raw.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (d.length === 9) return DEFAULT_COUNTRY_CODE + d;
  if (d.length === 10 && d.startsWith('0')) return DEFAULT_COUNTRY_CODE + d.slice(1);
  return d;
}

/** Views.sendMenu-ის model: ნომერი, შეხსენების ტექსტი და მოწყობილობა (iOS-ზე SMS-ის ბმული სხვაგვარია). */
function sendModel(t) {
  const c = t.current;
  if (!c) return null;
  // ნომრის გარეშეც: რუკის გაზიარება და ტექსტის კოპირება მუშაობს
  return {
    territoryId: t.id,
    memberName: c.memberName,
    memberPhone: c.memberPhone || '',
    text: reminderText(t),
    intl: c.memberPhone ? phoneIntl(c.memberPhone) : '',
    ios: /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent),
    canCopyImage: !!t.imageUrl && !canShareFiles() && canCopyImage(), // ტელეფონზე გაზიარება ისედაც სურათს აგზავნის
  };
}

/** „გაგზავნა“ ღილაკი უბნისთვის (ნომრის გარეშე — მხოლოდ ის ვარიანტები, რომლებსაც ნომერი არ სჭირდება). */
const sendMenu = (t, cls = 'sm') => Views.sendMenu(sendModel(t), cls);

/** Viber-ს ბმულით ტექსტის ჩასმა ყველა ვერსიაში არ შეუძლია — ჯერ ვაკოპირებთ, მერე ვხსნით ჩატს ამ ნომრით. */
async function sendViber(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t || !t.current) return;
  const text = reminderText(t);
  try {
    await navigator.clipboard.writeText(text);
    toast(_t('ტექსტი დაკოპირდა — თუ Viber-ში თვითონ არ ჩაჯდა, ჩასვით'));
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
    toast(_t('შეხსენების ტექსტი დაკოპირდა'));
  } catch (e) {
    window.prompt(_t('დააკოპირეთ ტექსტი:'), text);
  }
}

/* ---------- უბნის რუკის გაზიარება: სურათი + ტექსტი (WhatsApp, Viber, Telegram…) ----------
   ტელეფონზე სისტემის „გაზიარების“ ფანჯარა იხსნება და სურათი ფაილად მიდის; პროგრამასა და მიმღებს
   იქვე ირჩევენ (ბმულით WhatsApp/Viber-ს სურათს ვერ გადავცემთ). სადაც ფაილის გაზიარება არ შეიძლება
   (ზოგი კომპიუტერი), სურათი ჩამოიტვირთება და ტექსტი კოპირდება — მესენჯერში ხელით ერთვის. */
const mapFileCache = new Map(); // გასაღები → { promise, file, done }

/** ატვირთული სურათი File-ად. */
async function fetchImageFile(t) {
  const r = await fetch(t.imageUrl);
  if (!r.ok) return null;
  const b = await r.blob();
  const type = b.type && b.type.startsWith('image/') ? b.type : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  return new File([b], `ubani-${String(t.number).replace(/[^\w-]+/g, '_')}.${ext}`, { type });
}

/** უბნის ატვირთული სურათის ჩანაწერი. null — სურათი არ აქვს: მაშინ მხოლოდ ტექსტი იგზავნება (ბარათს არ ვხატავთ). */
function mapEntry(t) {
  if (!t || !t.imageUrl) return null;
  const key = t.imageUrl;
  let e = mapFileCache.get(key);
  if (!e) {
    e = { file: null, done: false };
    e.promise = fetchImageFile(t)
      .catch(() => null)
      .then((f) => {
        e.file = f;
        e.done = true;
        // ჩავარდნა დიდხანს არ გვახსოვს: ნახევარ წუთში სურათს თავიდან ვცდით
        if (!f) setTimeout(() => mapFileCache.get(key) === e && mapFileCache.delete(key), 30000);
        return f;
      });
    mapFileCache.set(key, e);
  }
  return e;
}

/** სურათის მომზადება წინასწარ: iPhone-ზე გაზიარება დაჭერიდან მალევე უნდა გაიხსნას. */
function mapFile(t) {
  const e = mapEntry(t);
  return e ? e.promise : Promise.resolve(null);
}

/** უბნის შუა წერტილი (საზღვრის წერტილების საშუალო) — Google Maps-ის ბმულისთვის. */
function territoryPoint(t) {
  const g = t && t.geometry;
  if (!g || !g.coordinates) return null;
  const pts = [];
  const walk = (c) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number') pts.push(c);
    else c.forEach(walk);
  };
  walk(g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : g.coordinates);
  if (!pts.length) return null;
  return { lng: pts.reduce((s, p) => s + p[0], 0) / pts.length, lat: pts.reduce((s, p) => s + p[1], 0) / pts.length };
}

/** უბნის რუკის ბმული: შენახული (QR-იდან ან ხელით) → ბარათის QR-ის წერტილი → საზღვრის შუა. */
function territoryMapUrl(t) {
  if (t.mapLink) return t.mapLink;
  const p = t.cardQr || territoryPoint(t);
  return p ? `https://www.google.com/maps/search/?api=1&query=${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}` : null;
}

/** გასაზიარებელი ტექსტი: უბანი, ვისზეა და ვადა, რუკის ბმული. */
function mapShareText(t) {
  const c = t.current;
  const out = [_t('უბანი {title}', { title: terrTitle(t) })];
  if (c) out.push(_t('{name} · დაბრუნების ვადა: {date}', { name: c.memberName, date: fmtDate(c.dueAt) }));
  const url = territoryMapUrl(t);
  if (url) out.push(_t('რუკაზე: {url}', { url }));
  return out.join('\n');
}

/** შეუძლია თუ არა ამ ბრაუზერს სურათის (ფაილის) გაზიარება. */
function canShareFiles() {
  try {
    return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] }));
  } catch (e) {
    return false;
  }
}

async function shareMap(territoryId) {
  const t = byId(state.territories, territoryId);
  if (!t) return;
  const text = mapShareText(t);
  const entry = mapEntry(t);
  if (entry && !entry.done) {
    // სურათი ჯერ იტვირთება. ტელეფონი გაზიარებას დაჭერიდან
    // დიდი ხნის შემდეგ აღარ ხსნის, ამიტომ ველოდებით და ვთხოვთ, ისევ დააჭიროს
    toast(_t('უბნის სურათი მზადდება — რამდენიმე წამში ისევ დააჭირეთ „რუკის გაზიარებას“'), 'info');
    const f = await entry.promise;
    if (f) toast(_t('სურათი მზადაა — დააჭირეთ „რუკის გაზიარებას“'));
    else toast(_t('სურათი ვერ ჩაიტვირთა — ახლა დაჭერით მხოლოდ ტექსტი გაიგზავნება'), 'error');
    return;
  }
  const file = entry ? entry.file : null;
  const files = file ? [file] : [];
  const fileOk = files.length && navigator.canShare && navigator.canShare({ files });
  // სურათიანი გაზიარება; სურათი რომ არ აქვს — მხოლოდ ტექსტი
  if (navigator.share && (fileOk || !files.length)) {
    try {
      await navigator.share(fileOk ? { files, title: terrTitle(t), text } : { title: terrTitle(t), text });
      // ზოგი პროგრამა (მაგ. WhatsApp iPhone-ზე, Viber) სურათთან ერთად ტექსტს აგდებს — ბუფერშიც ვწერთ,
      // რომ საჭიროებისას შეტყობინებაში ჩასვან. ყველგან არ გამოდის (Safari დაჭერის გარეშე ბუფერს არ აძლევს).
      if (fileOk) {
        try {
          await navigator.clipboard.writeText(text);
          toast(_t('ტექსტიც დაკოპირდა — თუ სურათს არ მიჰყვა, ჩასვით შეტყობინებაში'));
        } catch (e) {
          /* არ გამოვიდა — არაუშავს */
        }
      }
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return; // ადამიანმა თვითონ დახურა
    }
  }
  // გაზიარება ვერ ხერხდება — ჯერ სურათს ვაკოპირებთ (WhatsApp/Viber-ში Ctrl+V-ით ჩაისმება)
  if (file && (await copyImageFile(file))) {
    toast(_t('სურათი დაკოპირდა — ჩასვით WhatsApp-ში ან Viber-ში (Ctrl+V ან „ჩასმა“)'));
    return;
  }
  // კოპირებაც ვერ მოხერხდა — სურათი ჩამოიტვირთება, ტექსტი კოპირდება
  if (file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch (e) {
    /* კოპირება ვერ მოხერხდა */
  }
  if (file) toast(copied ? _t('სურათი ჩამოიტვირთა, ტექსტი დაკოპირდა — მიამაგრეთ WhatsApp-ში ან Viber-ში') : _t('სურათი ჩამოიტვირთა — მიამაგრეთ WhatsApp-ში ან Viber-ში'));
  else if (copied) toast(_t('ტექსტი დაკოპირდა — ამ უბანს სურათი არ აქვს'));
  else window.prompt(_t('დააკოპირეთ ტექსტი:'), text);
}

/* ---------- სურათის კოპირება ბუფერში ----------
   ბუფერი თითქმის ყველგან მხოლოდ PNG-ს იღებს, ამიტომ JPEG გადაიყვანება PNG-ად. ClipboardItem-ს Promise
   გადაეცემა, რომ write() დაჭერისთანავე გამოიძახოს — Safari დაჭერის შემდეგ დაგვიანებულ ჩაწერას ბლოკავს. */
function canCopyImage() {
  return !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
}

async function toPng(blob) {
  if (blob.type === 'image/png') return blob;
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0);
  if (bmp.close) bmp.close();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('png'))), 'image/png'));
}

/** file — File, ან Promise<File>. აბრუნებს true-ს, თუ ბუფერში ჩაიწერა. */
async function copyImageFile(file) {
  if (!canCopyImage()) return false;
  try {
    const png = Promise.resolve(file).then((f) => {
      if (!f) throw new Error('no image');
      return toPng(f);
    });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return true;
  } catch (e) {
    return false;
  }
}

async function copyMapImage(territoryId) {
  const t = byId(state.territories, territoryId);
  const entry = mapEntry(t);
  if (!entry) return toast(_t('ამ უბანს სურათი არ აქვს'), 'error');
  const ok = await copyImageFile(entry.done ? entry.file : entry.promise);
  if (ok) toast(_t('სურათი დაკოპირდა — ჩასვით WhatsApp-ში ან Viber-ში (Ctrl+V ან „ჩასმა“)'));
  else toast(_t('სურათის კოპირება ამ ბრაუზერში ვერ მოხერხდა — გამოიყენეთ „რუკის გაზიარება“'), 'error');
}

/** გაცემის შემდეგ: რუკის გაზიარების ფანჯარა. დახურვისას წინა ფანჯარა (უბნის დეტალები) ბრუნდება. */
function shareAfterAssign(territoryId, ctx) {
  const t = byId(state.territories, territoryId);
  if (!t || !t.current || (!t.imageUrl && !t.geometry)) return reopenDetail(ctx);
  const entry = mapEntry(t);
  terrModal(territoryId, {
    title: _t('უბანი გაიცა — {title}', { title: terrTitle(t) }),
    body: Views.assignments.shareAfter({ t, ready: !entry || entry.done, canShareFiles: canShareFiles(), canCopyImage: !!entry && !canShareFiles() && canCopyImage() }),
    onClose: () => reopenDetail(ctx),
    onMount(el) {
      if (!entry || entry.done) return;
      // სურათი ჯერ იტვირთება — მზად რომ იქნება, ღილაკებს ვრთავთ
      entry.promise.then(() => {
        if (!el.isConnected) return;
        $$('[data-action="terr-share"], [data-action="terr-copy-img"]', el).forEach((b) => (b.disabled = false));
      });
    },
  });
}
