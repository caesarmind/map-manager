'use strict';
/* უბნების მენეჯერი — „QR-ების წაკითხვა“: უბნების სურათებიდან (ძველი ბარათების სკანები) QR-ის ბმული
   ერთხელ იკითხება და უბნის ველში „რუკის ბმული“ ინახება. ჩვენს ბარათს QR-ის წერტილი უკვე აქვს — იქიდან იწერება.
   უკვე შევსებულ ბმულს არ ვეხებით. იერსახე: Views.territories.qrScan / qrScanResult. */

let jsqrLoading = null;
/** jsQR (vendor/jsqr) მხოლოდ საჭიროებისას იტვირთება. */
function loadJsQR() {
  if (window.jsQR) return Promise.resolve();
  if (!jsqrLoading) {
    jsqrLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/jsqr/jsQR.js';
      s.onload = resolve;
      s.onerror = () => {
        jsqrLoading = null;
        reject(new Error(_t('QR-ის წამკითხველი ვერ ჩაიტვირთა — შეამოწმეთ ინტერნეტი')));
      };
      document.head.appendChild(s);
    });
  }
  return jsqrLoading;
}

/** სურათიდან QR-ის ტექსტი ან null. ჯერ ბრაუზერის ჩაშენებული წამკითხველი, მერე jsQR — მთლიანი სურათი და ოთხი კუთხე გადიდებით. */
async function readQrFromImage(url) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
  try {
    if ('BarcodeDetector' in window) {
      try {
        const found = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bmp);
        const hit = found.map((f) => f.rawValue).find(Boolean);
        if (hit) return hit;
      } catch (e) {
        /* ამ ბრაუზერში არ მუშაობს — jsQR */
      }
    }
    await loadJsQR();
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d', { willReadFrequently: true });
    // [x, y, w, h] სურათის წილებში: მთლიანი, მერე კუთხეები (პატარა QR კუთხეშია ხოლმე)
    const regions = [
      [0, 0, 1, 1],
      [0.4, 0.4, 0.6, 0.6],
      [0, 0.4, 0.6, 0.6],
      [0.4, 0, 0.6, 0.6],
      [0, 0, 0.6, 0.6],
    ];
    for (const [rx, ry, rw, rh] of regions) {
      const sx = bmp.width * rx;
      const sy = bmp.height * ry;
      const sw = bmp.width * rw;
      const sh = bmp.height * rh;
      const scale = Math.min(2, 1600 / Math.max(sw, sh));
      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);
      g.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const img = g.getImageData(0, 0, canvas.width, canvas.height);
      const r = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
      if (r && r.data) return r.data;
    }
    return null;
  } finally {
    if (bmp.close) bmp.close();
  }
}

/** QR-ის წერტილი ამ უბანს ეკუთვნის? შიგნითაა ან საზღვრიდან ≤ 300 მ (ძველ ბარათებზე QR ხშირად საზღვართან, შესასვლელთან დგას).
    საზღვარი თუ არ აქვს — ვერ შევამოწმებთ, ვთვლით, რომ კი. */
const QR_NEAR_M = 300;
function linkInsideTerritory(t, p) {
  if (!p || !t.geometry || typeof pointInPolygon !== 'function') return true;
  const g = t.geometry;
  const parts = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : null;
  if (!parts) return true;
  if (parts.some((rings) => pointInPolygon(p.lng, p.lat, rings))) return true;
  // მანძილი საზღვრის მონაკვეთებამდე, ადგილობრივ მეტრებში
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110540;
  let best = Infinity;
  for (const rings of parts) {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const ax = (ring[i - 1][0] - p.lng) * kx;
        const ay = (ring[i - 1][1] - p.lat) * ky;
        const bx = (ring[i][0] - p.lng) * kx;
        const by = (ring[i][1] - p.lat) * ky;
        const dx = bx - ax;
        const dy = by - ay;
        const len = dx * dx + dy * dy;
        const u = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
        best = Math.min(best, Math.hypot(ax + u * dx, ay + u * dy));
      }
    }
  }
  return best <= QR_NEAR_M;
}

function qrScanTool() {
  document.body.classList.remove('nav-open');
  const todo = () => state.territories.filter((t) => !t.mapLink);
  let cancelled = false;
  let running = false;
  openModal({
    title: _t('QR-ების წაკითხვა'),
    body: Views.territories.qrScan({ todo: todo().length, total: state.territories.length }),
    onClose: () => (cancelled = true),
    onMount(el) {
      const start = $('#qrStart', el);
      start.addEventListener('click', async () => {
        if (running) return;
        running = true;
        start.disabled = true;
        const r = { fromCard: [], fromQr: [], notFound: [], notLink: [], outside: [], notLocal: [], noImage: 0, failed: [] };
        const list = todo().sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }));
        const progress = $('#qrProgress', el);
        for (let i = 0; i < list.length && !cancelled; i++) {
          const t = list[i];
          progress.textContent = _t('{i} / {n} · უბანი {title}', { i: i + 1, n: list.length, title: terrTitle(t) });
          try {
            // ჯერ სურათზე დახატული QR (ძველი ბარათი — ადამიანის არჩეული წერტილი), მერე ჩვენი ბარათის QR-ის წერტილი
            let link = null;
            let bucket = null;
            let miss = null; // რატომ ვერ წაიკითხა სურათიდან
            if (t.imageUrl) {
              const text = await readQrFromImage(t.imageUrl);
              const found = text ? Ubnebi.domain.normalizeMapLink(text) : null;
              if (!text) miss = r.notFound;
              else if (!found) miss = r.notLink;
              else if (!linkInsideTerritory(t, Ubnebi.domain.mapLinkPoint(found))) miss = r.outside;
              else {
                link = found;
                bucket = r.fromQr;
              }
            } else if (t.image) miss = r.notLocal;
            if (!link && t.cardQr) {
              link = `https://maps.google.com/?q=${(+t.cardQr.lat).toFixed(6)},${(+t.cardQr.lng).toFixed(6)}`;
              bucket = r.fromCard;
              // სურათის QR საზღვრის გარეთ რომაა, ამას მაინც ვაჩვენებთ — შეიძლება სხვა უბნის სურათია
              if (miss === r.outside) miss.push(t);
            } else if (!link) {
              if (miss) miss.push(t);
              else r.noImage++;
              continue;
            }
            if (cancelled) break;
            const fd = new FormData();
            fd.append('mapLink', link);
            await api('PUT', `/api/territories/${t.id}`, fd, true);
            bucket.push(t);
          } catch (e) {
            r.failed.push(t);
            if (window.Diag) Diag.log('qr-scan', `${terrTitle(t)}: ${e.message}`);
          }
        }
        await refresh().catch(() => {});
        if (cancelled) return;
        progress.textContent = '';
        $('#qrTodo', el).hidden = true; // დათვლა გაშვებამდელია — შედეგის გვერდით აბნევს
        const names = (arr) => arr.map((t) => terrTitle(t));
        $('#qrResult', el).innerHTML = Views.territories.qrScanResult({
          fromCard: r.fromCard.length,
          fromQr: r.fromQr.length,
          notFound: names(r.notFound),
          notLink: names(r.notLink),
          outside: names(r.outside),
          notLocal: names(r.notLocal),
          failed: names(r.failed),
          noImage: r.noImage,
          dirty: hasSync() && LocalStore.meta.dirty,
        });
        start.hidden = true;
        running = false;
      });
    },
  });
}
