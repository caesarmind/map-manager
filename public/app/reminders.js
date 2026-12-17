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
  const raw = String(phone || '').trim();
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
  if (!c || !c.memberPhone) return null;
  return {
    territoryId: t.id,
    memberName: c.memberName,
    memberPhone: c.memberPhone,
    text: reminderText(t),
    intl: phoneIntl(c.memberPhone),
    ios: /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent),
    canCopyImage: !!(t.imageUrl || t.geometry) && !canShareFiles() && canCopyImage(), // ტელეფონზე გაზიარება ისედაც სურათს აგზავნის
  };
}

/** „გაგზავნა“ ღილაკი უბნისთვის (ცარიელია, თუ წევრს ნომერი არ აქვს). */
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

/* სურათი რომ არ აქვს — ბარათი იხატება საზღვრიდან (იგივე დამხატველით, რაც ბეჭდვის გვერდზეა).
   დამხატველი მთავარ გვერდზე მხოლოდ საჭიროებისას იტვირთება. */
let cardLibs = null;
function loadCardLibs() {
  if (window.CardRender && window.CardModel) return Promise.resolve();
  if (!cardLibs) {
    cardLibs = ['vendor/qrcode/qrcode.js', 'card/model.js', 'card/render.js'].reduce(
      (p, src) =>
        p.then(
          () =>
            new Promise((res, rej) => {
              const s = document.createElement('script');
              s.src = src;
              s.onload = res;
              s.onerror = () => rej(new Error(src));
              document.head.appendChild(s);
            })
        ),
      Promise.resolve()
    );
    cardLibs.catch(() => {
      cardLibs = null;
    });
  }
  return cardLibs;
}

async function renderCardFile(t) {
  await loadCardLibs();
  let saved = null;
  if (t.hasCard) {
    try {
      saved = await api('GET', `/api/cards/${t.id}`);
    } catch (e) {
      saved = null;
    }
  }
  const card = { ...CardModel.defaults(state.settings), ...(saved || {}) };
  if (!card.building) card.building = CardModel.buildingFromName(t.name);
  if (!card.frame) card.frame = CardModel.fit(t.geometry, { mapW: CardModel.layout(card).mapW });
  if (!card.qr) {
    const p = CardModel.innerPoint(t.geometry);
    if (p) card.qr = { lat: p.lat, lng: p.lng, mode: 'gmaps' };
  }
  const canvas = await CardRender.render(card, { territory: t, settings: state.settings, scale: 1 });
  const blob = await CardRender.toBlob(canvas, 'image/jpeg', 0.88);
  return new File([blob], `ubani-${String(t.number).replace(/[^\w-]+/g, '_')}.jpg`, { type: 'image/jpeg' });
}

/** უბნის სურათის ჩანაწერი: ატვირთული სურათი, ან დახატული ბარათი. null — არც სურათი აქვს, არც საზღვარი. */
function mapEntry(t) {
  if (!t) return null;
  const key = t.imageUrl || (t.geometry ? `card:${t.id}:${t.updatedAt || ''}:${JSON.stringify(t.geometry).length}` : null);
  if (!key) return null;
  let e = mapFileCache.get(key);
  if (!e) {
    e = { file: null, done: false };
    e.promise = (t.imageUrl ? fetchImageFile(t) : renderCardFile(t))
      .catch(() => null)
      .then((f) => {
        e.file = f;
        e.done = true;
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

/** გასაზიარებელი ტექსტი: უბანი, ვისზეა და ვადა, რუკის ბმული. */
function mapShareText(t) {
  const c = t.current;
  const out = [_t('უბანი {title}', { title: terrTitle(t) })];
  if (c) out.push(_t('{name} · დაბრუნების ვადა: {date}', { name: c.memberName, date: fmtDate(c.dueAt) }));
  const p = territoryPoint(t);
  if (p) out.push(_t('რუკაზე: {url}', { url: `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lng.toFixed(6)}` }));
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
    // სურათი ჯერ მზადდება (ბარათის დახატვას რამდენიმე წამი სჭირდება). ტელეფონი გაზიარებას დაჭერიდან
    // დიდი ხნის შემდეგ აღარ ხსნის, ამიტომ ველოდებით და ვთხოვთ, ისევ დააჭიროს
    toast(_t('უბნის სურათი მზადდება — რამდენიმე წამში ისევ დააჭირეთ „რუკის გაზიარებას“'), 'info');
    const f = await entry.promise;
    if (f) toast(_t('სურათი მზადაა — დააჭირეთ „რუკის გაზიარებას“'));
    else toast(_t('სურათი ვერ შეიქმნა — გაიგზავნება მხოლოდ ტექსტი'), 'error');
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
  openModal({
    title: _t('უბანი გაიცა — {title}', { title: terrTitle(t) }),
    body: Views.assignments.shareAfter({ t, ready: !entry || entry.done, canShareFiles: canShareFiles(), canCopyImage: !!entry && !canShareFiles() && canCopyImage() }),
    onClose: () => reopenDetail(ctx),
    onMount(el) {
      if (!entry || entry.done) return;
      // ბარათი იხატება — მზად რომ იქნება, ვაჩვენებთ და ღილაკს ვრთავთ
      entry.promise.then((f) => {
        if (!el.isConnected) return;
        const wait = $('.share-after__wait', el);
        if (wait && f) {
          const img = document.createElement('img');
          img.className = 'share-after__img';
          img.alt = '';
          img.src = URL.createObjectURL(f);
          wait.replaceWith(img);
        } else if (wait) wait.textContent = _t('სურათი ვერ შეიქმნა — გაიგზავნება მხოლოდ ტექსტი');
        $$('[data-action="terr-share"], [data-action="terr-copy-img"]', el).forEach((b) => (b.disabled = false));
      });
    },
  });
}
