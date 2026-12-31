'use strict';

/* =========================================================
   უბნის ბარათის რედაქტორი (card.html) — ჩარჩო (ვიზირი), ფონი, QR წერტილი,
   წინასწარი ნახვა და ექსპორტი. მოდელი ავტომატურად ინახება (/api/cards/:id).
   ========================================================= */
(function () {
  const SERVER_MODE = window.UBNEBI_MODE === 'server';
  const CARD = CardModel.CARD;
  // Drive-ის reader — მხოლოდ ნახვა/ბეჭდვა; ცვლილებები არ ინახება (API-ც ბლოკავს)
  const isViewer = () => !SERVER_MODE && window.LocalStore && LocalStore.viewing;
  // შავი ბარათი — უბნის გარეშე: ინახება ბრაუზერში (localStorage), „უბნად შენახვისას“ უბანი იქმნება და ბარათი მიება
  const NEW_ID = '__new__';
  const DRAFT_KEY = 'cardDraft';
  const isDraft = () => !!(territory && territory.draft);
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const DEFAULT_CENTER = [42.5088, 41.8709];
  const WORLD = [
    [-85, -180],
    [-85, 180],
    [85, 180],
    [85, -180],
  ];

  /* ---------- api / toast ---------- */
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
    if (!res.ok) {
      const err = new Error((json && json.error) || _t('შეცდომა ({status})', { status: res.status }));
      err.status = res.status;
      throw err;
    }
    return json;
  }

  let toastTimer = null;
  function toast(msg, type = 'ok') {
    const el = $('#toast');
    el.innerHTML = `${ico(type === 'error' ? 'error' : 'check-circle')}<span></span>`;
    el.lastChild.textContent = msg;
    el.className = `show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = ''), 3200);
  }

  /* ---------- მდგომარეობა ---------- */
  let data = null; // /api/data
  let territory = null;
  let card = null;
  let map = null;
  let base = null; // MapKit.attachBasemaps
  let vf = { w: 0, h: 0 }; // ვიზირის ზომა ეკრანზე
  let frameEditing = true; // true — ვიზირი, რუკა ქვეშ მოძრაობს; false — ჩარჩო რუკაზეა მიბმული
  let boundaryLayer = null;
  let frameLayer = null;
  let maskLayer = null;
  let decoLayer = null; // ბარათის ელემენტები (სათაური, კომპასი, QR, ატრიბუცია) რუკაზე, დაფიქსირებულ ჩარჩოზე — ზუმთან ერთად იზრდება
  let qrMarker = null;
  let qrPicking = false;
  let dirty = false;
  let saveTimer = null;
  let saving = false;
  let loadingCard = false; // ჩატვირთვისას ცვლილებები არ ითვლება
  let previewCanvas = null;
  let previewSeq = 0;
  let saveError = ''; // ბოლო შენახვის შეცდომა
  let lastView = null; // ბოლოს დაყენებული ჩარჩო-ხედი — ვიზირის ზომის შეცვლისას თავიდან დგება
  let ctrlRotate = null; // Ctrl+გადათრევა — მხოლოდ ჩარჩოს მორგებისას

  const terrTitle = (t) => `№${t.number}${t.name ? ' · ' + t.name : ''}`;
  const lay = () => CardModel.layout(card); // რუკის არე ბარათზე (კორპუსის ბარათზე — ნახევარი)
  const byId = (id) => data.territories.find((t) => t.id === id);

  /* ---------- რუკა და ვიზირი ---------- */
  function initMap() {
    map = L.map('cmap', {
      center: DEFAULT_CENTER,
      zoom: 15,
      maxZoom: MapKit.MAX_ZOOM,
      zoomSnap: 0, // წილადი მოახლოება — ჩარჩო ზუსტად უნდა მოერგოს
      zoomDelta: 0.25,
      wheelPxPerZoomLevel: 200,
      rotate: true,
      touchRotate: true,
      shiftKeyRotate: true,
      rotateControl: false,
    });
    // ღილაკები ქვედა-მარჯვნივ, რომ ვიზირის სათაურის ზოლს არ დაეფაროს (ზემოთ მხოლოდ zoom რჩება)
    map.attributionControl.setPosition('bottomleft');
    map.createPane('cardDeco', map.getPane('rotatePane') || undefined);
    map.getPane('cardDeco').style.zIndex = 450;
    map.getPane('cardDeco').style.pointerEvents = 'none';
    base = MapKit.attachBasemaps(map, {
      storage: 'card',
      position: 'bottomright',
      onChange: (b) => {
        if (!card || loadingCard) return;
        if (card.base && card.base.provider === b.provider && card.base.style === b.style) return;
        card.base = { provider: b.provider, style: b.style };
        markDirty();
        updateBaseInfo();
        refreshViewfinder();
      },
    });
    MapKit.rotateControl(map, { position: 'bottomright' });
    ctrlRotate = MapKit.ctrlDragRotate(map); // Ctrl + გადათრევა — დატრიალება (მხოლოდ ჩარჩოს მორგებისას)
    map.on('rotate', syncBearingUi);
    map.on('move rotate', updateViewfinderCompass);
    map.on('click', (e) => {
      if (qrPicking) setQr(e.latlng);
    });
    CardXray.init({ map, card: () => card, markDirty, toast });
    CardTools.init({
      map,
      card: () => card,
      territory: () => territory,
      frame: () => (card ? card.frame : null),
      vfWidth: () => vf.w || 800,
      mapW: () => lay().mapW,
      snapshotFrameBbox: () => (card && card.frame ? CardModel.frameBbox(card.frame, lay().mapW) : null),
      markDirty,
      toast,
      saveGeometry,
      pickQr: (latlng) => {
        if (!qrPicking) return false;
        setQr(latlng);
        return true;
      },
      setBoundaryVisible,
    });
    // სცენის ზომა შეიძლება მოგვიანებით დადგეს (ფანჯარა/პანელი იტვირთება) — ResizeObserver, არა resize
    if (window.ResizeObserver) new ResizeObserver(() => layoutViewfinder()).observe($('#stage'));
    else window.addEventListener('resize', layoutViewfinder);
    layoutViewfinder();
  }

  /** ვიზირი: ბარათის რუკის არის პროპორცია, სცენის შუაში, 30 px მინდვრით. */
  function layoutViewfinder() {
    const stage = $('#stage');
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    if (sw < 100 || sh < 100) return; // სცენა ჯერ დამალულია/ნულოვანია — წინა ზომა რჩება
    const margin = 36;
    const mapW = lay().mapW;
    const headerRatio = CARD.HEADER / CARD.MAP_H; // სათაურის ზოლი ვიზირის ზემოთ — ბარათის სრული სახე
    let w = sw - margin * 2;
    let h = (w * CARD.MAP_H) / mapW;
    // ვიზირი რუკის ცენტრზეა (ჩარჩოს ცენტრი = რუკის ცენტრი); სათაურის ზოლი და წარწერა ზემოთ უნდა ეტეოდეს
    // ზემოთ რუკის ღილაკები (ფონი, კომპასი) ~80 px-ს იკავებს — სათაურის ზოლი მათ ქვეშ არ უნდა მოხვდეს
    if (h * (1 + 2 * headerRatio) > sh - 80 * 2) {
      h = (sh - 80 * 2) / (1 + 2 * headerRatio);
      w = (h * mapW) / CARD.MAP_H;
    }
    const prevW = vf.w;
    vf = { w, h };
    const el = $('#vf');
    const headerH = h * headerRatio;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    el.style.left = `${(sw - w) / 2}px`;
    el.style.top = `${(sh - h) / 2}px`;
    renderViewfinderZones(w, h, headerH);
    if (map) {
      map.invalidateSize();
      // ვიზირის ზომა შეიცვალა — ხედი იმავე გეოგრაფიულ არეს უნდა აჩვენებდეს ახალი ზომით
      if (Math.abs(prevW - w) > 1) {
        if (!prevW) applyFrameToView(lastView); // პირველი ნამდვილი ზომა
        else if (!frameEditing && card && card.frame) goToFrame();
        else applyFrameToView(CardModel.fromView(map, prevW, lay().mapW)); // ვიზირში იგივე რჩება
      }
    }
  }

  /** ვიზირზე ბარათის ელემენტების ადგილები: სათაურის ზოლი ზემოთ, კომპასი, QR, ატრიბუცია. */
  /**
   * ვიზირი = ბარათის ცოცხალი პრევიუ: სათაურის ზოლი, კომპასი (ისარი ცენტრისკენ), QR კოდი და
   * ატრიბუცია ისე, როგორც ბარათზე დაიხატება; ქვეშ — ნამდვილი რუკა, საზღვარი და ნახაზები.
   */
  function renderViewfinderZones(w, h, headerH) {
    const el = $('#vf');
    const mapW = lay().mapW;
    const s = w / mapW;
    const num = territory ? territory.number || '' : '';
    let html = `<div class="vf-header" style="height:${headerH}px;top:${-headerH}px;font-size:${Math.max(9, 44 * s)}px"><span class="vf-box vf-box-l" style="width:${(425 / CARD.W) * 100}%">${esc(mtavruli(_t('უბნის რუკა')))}</span><span class="vf-loc">${esc(mtavruli(card && card.locality ? card.locality : ''))}</span><span class="vf-box vf-box-r" style="width:${(330 / CARD.W) * 100}%;right:${((CARD.W - 1670) / CARD.W) * 100}%"><span>${esc(mtavruli(_t('უბანი')))}</span><span>№ ${esc(num)}</span></span></div>`;
    if (lay().half) html += `<div class="vf-half" style="left:100%;width:${(CARD.HALF_W / mapW) * 100}%">${esc(_t('კორპუსის სქემა'))}</div>`;
    // კომპასი — წრე (145, 173), r = 68; ისარი და N ცოცხლად ბრუნავს (updateViewfinderCompass)
    html += `<div class="vf-compass" style="left:${(145 - 68) * s}px;top:${(173 - 68) * s}px;width:${136 * s}px;height:${136 * s}px">
      <svg viewBox="-84 -84 168 168" width="100%" height="100%" style="overflow:visible">
        <circle r="68" fill="#d9d9d9" stroke="#4b4b4b" stroke-width="2"/>
        <g class="vf-north"><text y="-76" text-anchor="middle" font-size="18" font-weight="700" fill="#b91c1c" font-family="Noto Sans Georgian, Segoe UI, Arial, sans-serif">N</text></g>
        <g class="vf-arrow"><polygon points="0,-50 -32,40 0,22" fill="#fff"/><polygon points="0,-50 32,40 0,22" fill="#111"/><polygon points="0,-50 32,40 0,22 -32,40" fill="none" stroke="#111" stroke-width="3" stroke-linejoin="round"/></g>
      </svg></div>`;
    // QR — ყუთი ქვედა-მარჯვნივ, ნამდვილი კოდი; წერტილის გარეშე — ადგილი დაშტრიხულია
    if (!lay().half) {
      const z = CardModel.reserved(card).find((x) => x.key === 'qr');
      const qx = CARD.W - 83 - CardModel.QR_BOX;
      const qy = CARD.H - CARD.HEADER - 39 - CardModel.QR_BOX;
      if (card && card.qr && typeof qrcode === 'function') {
        const qr = qrcode(0, 'M');
        qr.addData(CardModel.qrUrl(card.qr));
        qr.make();
        html += `<div class="vf-qr" style="left:${qx * s}px;top:${qy * s}px;width:${CardModel.QR_BOX * s}px;height:${CardModel.QR_BOX * s}px;padding:${8 * s}px">${qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true })}</div>`;
      } else if (z) {
        html += `<div class="vf-zone vf-zone-qr" style="left:${z.x * s}px;top:${z.y * s}px;width:${z.w * s}px;height:${z.h * s}px">QR</div>`;
      }
    }
    // ატრიბუცია — ქვედა-მარცხენა კუთხე
    const b = (card && card.base) || { provider: 'osm', style: 'streets' };
    const credits = [...new Set(MapKit.tileSources(b.provider, b.style).map((x) => x.credit).filter(Boolean))].join(' · ');
    html += `<div class="vf-credits" style="left:${12 * s}px;bottom:${8 * s}px;font-size:${Math.max(7, 15 * s)}px">${esc(credits)}</div>`;
    html += `<span class="vf-label">${esc(_t('ბარათის ჩარჩო — რუკა ქვეშ ამოძრავეთ, მოაბრუნეთ, მოაახლოვეთ'))}</span>`;
    el.innerHTML = html;
    el.querySelector('.vf-label').style.top = `${-headerH - 6}px`; // ქვედა კიდით სათაურის ზოლს ზემოთ (CSS: translate -100%)
    updateViewfinderCompass();
  }
  const mtavruli = (s) => String(s || '').toUpperCase();

  /** კომპასის ისარი ვიზირზე: ცენტრისკენ (ეკრანულად = აზიმუტი − რუკის მობრუნება), N — ჩრდილოეთისკენ. */
  function updateViewfinderCompass() {
    const el = $('#vf');
    if (!el || el.hidden || !map) return;
    const arrow = el.querySelector('.vf-arrow');
    const north = el.querySelector('.vf-north');
    if (!arrow) return;
    const bearing = MapKit.bearing(map);
    // ჩარჩოს ცენტრი: მორგებისას — რუკის ცენტრი; დაფიქსირებულზე — ჩარჩოს ცენტრი (ხედი მასზეა)
    const c = map.getCenter();
    const target = (card && card.compass) || (data && data.settings && data.settings.cardCenter);
    arrow.style.display = target ? '' : 'none';
    if (target) arrow.setAttribute('transform', `rotate(${CardModel.bearingTo([c.lat, c.lng], [target.lat, target.lng]) + bearing})`);
    north.setAttribute('transform', `rotate(${bearing})`);
  }

  function applyFrameToView(f) {
    if (!f) return;
    if (!vf.w) layoutViewfinder();
    lastView = f;
    // სცენას ჯერ ზომა არ აქვს (პანელი დამალულია/იტვირთება) — ხედი ზომის მიღებისას დადგება;
    // ნულოვან რუკაზე setView მობრუნებით Leaflet-ს აშლის („infinite number of tiles“)
    if (!vf.w) return;
    MapKit.setBearing(map, f.bearing);
    map.setView([f.lat, f.lng], Math.min(MapKit.MAX_ZOOM, CardModel.viewZoom(f, vf.w, lay().mapW)), { animate: false });
    syncBearingUi();
  }

  const goToFrame = () => applyFrameToView(card && card.frame);

  function showFrameLayers() {
    hideFrameLayers();
    if (!card || !card.frame) return;
    const corners = CardModel.corners(card.frame, lay().mapW);
    maskLayer = L.polygon([WORLD, corners], {
      stroke: false,
      fillColor: '#111827',
      fillOpacity: 0.4,
      interactive: false,
      pmIgnore: true,
    }).addTo(map);
    frameLayer = L.polygon(corners, {
      color: '#ef4444',
      weight: 1,
      dashArray: '6 4',
      fill: false,
      interactive: false,
      pmIgnore: true,
    }).addTo(map);
    // ბარათის ელემენტები — SVG-ფენა ჩარჩოს ბადეზე: ზუმისა და მობრუნებისას ბარათს მიჰყვება
    const deco = buildDecoSvg();
    if (deco) decoLayer = L.svgOverlay(deco.el, deco.bounds, { pane: 'cardDeco', interactive: false, pmIgnore: true }).addTo(map);
  }

  /**
   * ბარათის დეკორი (სათაური, ჩარჩო, კომპასი, QR, ატრიბუცია) SVG-ად, რომელიც რუკაზე ჩარჩოს ბადეს ეკვრის.
   * ლოკალური კოორდინატები = ბარათის პიქსელები (0,0 — რუკის არის ზედა-მარცხენა კუთხე, სათაური y<0);
   * ჩარჩოს zoom-ზე CRS-პიქსელი = ბარათის პიქსელი, ამიტომ ჯგუფი მხოლოდ ბრუნავს და იწევს.
   */
  function buildDecoSvg() {
    const f = card && card.frame;
    if (!f) return null;
    const CRS = L.CRS.EPSG3857;
    const mapW = lay().mapW;
    const H = CARD.HEADER;
    const c = CRS.latLngToPoint(L.latLng(f.lat, f.lng), f.zoom);
    const toCrs = (x, y) => {
      const [rx, ry] = CardModel.rot(x - mapW / 2, y - CARD.MAP_H / 2, -f.bearing);
      return [c.x + rx, c.y + ry];
    };
    const pts = [
      [0, -H],
      [CARD.W, -H],
      [CARD.W, CARD.MAP_H],
      [0, CARD.MAP_H],
    ].map(([x, y]) => toCrs(x, y));
    const minX = Math.min(...pts.map((p) => p[0]));
    const maxX = Math.max(...pts.map((p) => p[0]));
    const minY = Math.min(...pts.map((p) => p[1]));
    const maxY = Math.max(...pts.map((p) => p[1]));
    const bounds = L.latLngBounds(CRS.pointToLatLng(L.point(minX, minY), f.zoom), CRS.pointToLatLng(L.point(maxX, maxY), f.zoom));
    const num = territory ? territory.number || '' : '';
    const loc = card.locality || '';
    const target = card.compass || (data.settings && data.settings.cardCenter);
    const arrowDeg = target ? CardModel.bearingTo([f.lat, f.lng], [target.lat, target.lng]) + f.bearing : null;
    const b = card.base || { provider: 'osm', style: 'streets' };
    const credits = [...new Set(MapKit.tileSources(b.provider, b.style).map((x) => x.credit).filter(Boolean))].join(' · ');
    let qrSvg = '';
    if (card.qr && typeof qrcode === 'function') {
      const qr = qrcode(0, 'M');
      qr.addData(CardModel.qrUrl(card.qr));
      qr.make();
      const box = CardModel.QR_BOX;
      const qx = CARD.W - 83 - box;
      const qy = CARD.MAP_H - 39 - box;
      // ბიბლიოთეკის svg-ს საკუთარი width/height აქვს — ვცვლით ბარათის ყუთის ზომით (დუბლი ატრიბუტი XML-ს აშლის)
      const tag = qr.createSvgTag({ cellSize: 2, margin: 0 });
      const end = tag.indexOf('>');
      const open = tag.slice(0, end).replace(/\s(width|height)="[^"]*"/g, '') + ` x="${qx + 8}" y="${qy + 8}" width="${box - 16}" height="${box - 16}"`;
      qrSvg = `<rect x="${qx}" y="${qy}" width="${box}" height="${box}" fill="#fff" stroke="#333" stroke-width="2"/>` + open + tag.slice(end);
    }
    const half = lay().half
      ? `<rect x="${CARD.HALF_W}" y="0" width="${CARD.HALF_W}" height="${CARD.MAP_H}" fill="#fff"/><line x1="${CARD.HALF_W}" y1="0" x2="${CARD.HALF_W}" y2="${CARD.MAP_H}" stroke="#4b4b4b" stroke-width="2"/><text x="${CARD.HALF_W * 1.5}" y="${CARD.MAP_H / 2}" font-size="40" fill="#9ca3af" text-anchor="middle" dominant-baseline="central">${esc(mtavruli(_t('კორპუსის სქემა')))}</text>`
      : '';
    const locText = mtavruli(loc);
    const pen = document.createElement('canvas').getContext('2d');
    pen.font = '400 44px "Noto Sans Georgian", "Segoe UI", Arial, sans-serif';
    const locSize = Math.max(16, Math.min(44, Math.floor((44 * (1340 - 425 - 30)) / (pen.measureText(locText).width || 1)))); // გრძელი დასახლება ყუთებს არ უნდა გადაეფაროს
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${maxX - minX} ${maxY - minY}" preserveAspectRatio="none">
<g transform="translate(${c.x - minX} ${c.y - minY}) rotate(${-f.bearing}) translate(${-mapW / 2} ${-CARD.MAP_H / 2})" font-family="Noto Sans Georgian, Segoe UI, Arial, sans-serif" fill="#111">
${half}
<rect x="0" y="${-H}" width="${CARD.W}" height="${H}" fill="#fff"/>
<rect x="0" y="${-H}" width="425" height="${H}" fill="#d9d9d9"/>
<line x1="425" y1="${-H}" x2="425" y2="0" stroke="#4b4b4b" stroke-width="2"/>
<text x="212" y="${-H / 2 + 2}" font-size="44" text-anchor="middle" dominant-baseline="central">${esc(mtavruli(_t('უბნის რუკა')))}</text>
<rect x="1340" y="${-H + 18}" width="330" height="${H - 36}" fill="#d9d9d9" stroke="#4b4b4b" stroke-width="2"/>
<text x="1370" y="${-H / 2 + 2}" font-size="36" dominant-baseline="central">${esc(mtavruli(_t('უბანი')))}</text>
<text x="1640" y="${-H / 2 + 2}" font-size="38" text-anchor="end" dominant-baseline="central">№ ${esc(num)}</text>
<text x="882" y="${-H / 2 + 2}" font-size="${locSize}" text-anchor="middle" dominant-baseline="central">${esc(locText)}</text>
<line x1="0" y1="0" x2="${CARD.W}" y2="0" stroke="#4b4b4b" stroke-width="2"/>
<rect x="1.5" y="${-H + 1.5}" width="${CARD.W - 3}" height="${CARD.H - 3}" fill="none" stroke="#4b4b4b" stroke-width="3"/>
<g transform="translate(145 173)">
  <circle r="68" fill="#d9d9d9" stroke="#4b4b4b" stroke-width="2"/>
  <text transform="rotate(${f.bearing})" y="-84" font-size="20" font-weight="700" fill="#b91c1c" text-anchor="middle" dominant-baseline="central">N</text>
  ${arrowDeg === null ? '' : `<g transform="rotate(${arrowDeg})"><polygon points="0,-50 -32,40 0,22" fill="#fff"/><polygon points="0,-50 32,40 0,22" fill="#111"/><polygon points="0,-50 32,40 0,22 -32,40" fill="none" stroke="#111" stroke-width="3" stroke-linejoin="round"/></g>`}
</g>
${qrSvg}
<text x="12" y="${CARD.MAP_H - 12}" font-size="15" fill="#444" stroke="#fff" stroke-width="4" paint-order="stroke" stroke-linejoin="round">${esc(credits)}</text>
</g></svg>`;
    const el = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
    return { el, bounds };
  }

  /** ბარათი ეკრანზე ნამდვილი ზომით — 148 მმ სიგანე (96 dpi-ის მიხედვით), რომ ბეჭდვამდე მასშტაბი შეფასდეს. */
  function goToRealSize() {
    if (!card || !card.frame) return;
    const f = card.frame;
    const mapW = lay().mapW;
    const targetW = (148 / 25.4) * 96 * (mapW / CARD.W);
    MapKit.setBearing(map, f.bearing);
    map.setView([f.lat, f.lng], Math.min(MapKit.MAX_ZOOM, CardModel.viewZoom(f, targetW, mapW)), { animate: false });
    syncBearingUi();
    toast(_t('ბარათი ნამდვილი ზომითაა (148×95 მმ) — ეკრანის 96 dpi-ის მიხედვით'));
  }

  function hideFrameLayers() {
    if (decoLayer) map.removeLayer(decoLayer);
    decoLayer = null;
    if (maskLayer) map.removeLayer(maskLayer);
    if (frameLayer) map.removeLayer(frameLayer);
    maskLayer = frameLayer = null;
  }

  function drawBoundary() {
    if (boundaryLayer) map.removeLayer(boundaryLayer);
    boundaryLayer = null;
    if (!territory || !territory.geometry) return;
    boundaryLayer = L.geoJSON(
      { type: 'Feature', geometry: territory.geometry },
      { style: { color: '#e53935', weight: 3, fillColor: '#e53935', fillOpacity: 0.12 }, interactive: false, pmIgnore: true }
    ).addTo(map);
  }

  function setBoundaryVisible(on) {
    if (!boundaryLayer) return;
    if (on && !map.hasLayer(boundaryLayer)) boundaryLayer.addTo(map);
    if (!on && map.hasLayer(boundaryLayer)) map.removeLayer(boundaryLayer);
  }

  /** უბნის საზღვრის შენახვა (ნახაზების პანელიდან) — იგივე API, რაც რუკის ჩანართს აქვს. */
  async function saveGeometry(geometry) {
    if (isDraft()) {
      territory.geometry = geometry;
      persistDraft();
      drawBoundary();
      CardTools.updateBoundaryUi();
      updateFrameUi();
      toast(_t('საზღვარი ბარათს დაემატა — უბნად შენახვისას უბანსაც მიება'));
      return;
    }
    const terr = territory; // პასუხამდე სხვა უბანზე შეიძლება გადავიდნენ
    const round = (g) => JSON.stringify(g, (k, v) => (typeof v === 'number' ? v.toFixed(5) : v));
    const old = terr.geometry ? round(terr.geometry) : '';
    try {
      const t = await api('PUT', `/api/territories/${terr.id}/geometry`, { geometry });
      terr.geometry = t.geometry;
      const opt = $('#terrSel').querySelector(`option[value="${terr.id}"]`);
      if (opt) opt.textContent = terrTitle(terr);
      if (territory !== terr) return;
      drawBoundary();
      CardTools.updateBoundaryUi();
      savedToast(_t('საზღვარი შენახულია'));
    } catch (e) {
      if (territory === terr) drawBoundary();
      toast(e.message, 'error');
      return false;
    }
    // საზღვარი უკვე შენახულია: ნიშნის შეცდომა შენახვის შეცდომად არ ითვლება
    if (!old || !geometry || old === round(geometry) || terr.cardPrintAt) return;
    if (!confirm(_t('საზღვარი შეიცვალა. ქაღალდის ბარათი ხელახლა დასაბეჭდია?'))) return;
    try {
      terr.cardPrintAt = (await api('PUT', `/api/territories/${terr.id}/card-print`, { print: true })).cardPrintAt;
      savedToast(_t('მოინიშნა: ბარათი დასაბეჭდია'));
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  /* ---------- ჩარჩო ---------- */
  function setFrameEditing(on) {
    frameEditing = on;
    $('#vf').hidden = !on;
    $('#vf').classList.remove('vf-live');
    if (on) hideFrameLayers();
    else showFrameLayers();
    setRotationEnabled(on);
    updateFrameUi();
  }

  /** დატრიალება (Ctrl+გადათრევა, Shift+ბორბალი, ორი თითი) მხოლოდ ჩარჩოს მორგებისას — დაფიქსირების შემდეგ არ სჭირდება. */
  function setRotationEnabled(on) {
    if (ctrlRotate) ctrlRotate[on ? 'enable' : 'disable']();
    for (const h of [map.shiftKeyRotate, map.touchRotate]) {
      if (!h) continue;
      if (on && !h.enabled()) h.enable();
      if (!on && h.enabled()) h.disable();
    }
    if (!on) map.scrollWheelZoom.enable(); // shiftKeyRotate-ს ზოგჯერ გამორთული რჩება
  }

  function fitToBoundary() {
    if (!territory || !territory.geometry) return toast(_t('უბანს საზღვარი არ აქვს — ჩარჩო ხელით მოარგეთ'), 'error');
    const f = CardModel.fit(territory.geometry, { mapW: lay().mapW });
    if (!f) return;
    if (!frameEditing) setFrameEditing(true);
    applyFrameToView(f);
  }

  function lockFrame() {
    if (!vf.w) layoutViewfinder();
    if (!vf.w || !map.getSize().x) return toast(_t('რუკას ჯერ ზომა არ აქვს — სცადეთ ხელახლა'), 'error');
    const was = card.frame;
    card.frame = CardModel.fromView(map, vf.w, lay().mapW);
    if (was) CardTools.rotateLabels(card.frame.bearing - was.bearing);
    setFrameEditing(false);
    CardTools.render();
    markDirty();
    updateCompassInfo();
  }

  function unlockFrame() {
    goToFrame();
    setFrameEditing(true);
  }

  function syncBearingUi() {
    const deg = MapKit.bearing(map);
    const signed = deg > 180 ? deg - 360 : deg;
    $('#bearing').value = Math.max(-90, Math.min(90, signed));
    $('#bearingOut').textContent = `${signed}°`;
  }

  function updateFrameUi() {
    $('#frameEditRow').hidden = !frameEditing;
    $('#frameLockedRow').hidden = frameEditing;
    $('#bearing').disabled = !frameEditing;
    $('#frameHint').textContent = frameEditing
      ? _t('რუკა ჩარჩოს ქვეშ ამოძრავეთ (გადათრევა, ბორბალი; მობრუნება — Ctrl+გადათრევა ან Shift+ბორბალი), მერე „დაფიქსირება“.')
      : _t('ჩარჩო დაფიქსირებულია: მოახლოება {zoom}, მობრუნება {bearing}°. რუკა თავისუფლად მოძრაობს.', {
          zoom: card.frame.zoom.toFixed(2),
          bearing: Math.round(card.frame.bearing),
        }) +
        (card.frame.zoom < 16.5
          ? ' ⚠ ' + _t('ბარათი შორიდანაა — ფონის გზები ბეჭდვისას ძალიან წვრილი გამოვა: შემოიტანეთ „გზები OSM-იდან“ და ფონი გამქრქალეთ ან გამორთეთ.')
          : '');
    $('#btnPreview').disabled = frameEditing || !card || !card.frame;
    $('#btnPreview').title = frameEditing ? _t('ჯერ ჩარჩო დააფიქსირეთ') : _t('ბარათის ნახვა ისე, როგორც დაიბეჭდება');
  }

  /** ფონის რუკის გამჭვირვალობა ბარათზე — ეკრანზეც იგივე. */
  function applyBaseOpacity() {
    const v = card && card.baseOpacity !== undefined ? card.baseOpacity : 1;
    $('#baseOpacity').value = String(v);
    const b = base && base.get();
    if (b) MapKit.setLayerOpacity(b.layer, v === 0 ? 0.12 : v); // 0 — ეკრანზე მაინც ოდნავ ჩანს, რომ გზები გავლებისას იკითხებოდეს
    $('#cmap').classList.toggle('base-off', v === 0);
  }

  function updateBaseInfo() {
    const b = base && base.get();
    if (!b) return;
    applyBaseOpacity();
    const st = MapKit.STYLES.find((s) => s.key === b.style);
    $('#baseInfo').textContent = _t('ბარათის ფონი: {provider} — {style}', { provider: b.provider.label, style: st ? st.label : b.style });
  }

  /* ---------- კორპუსის სქემა ---------- */
  const BUILDING_FIELDS = ['number', 'floors', 'entrances', 'entrance', 'floorFrom', 'floorTo'];

  function renderBuildingUi() {
    const b = card && card.building;
    $('#bldOn').checked = !!b;
    $('#bldFields').hidden = !b;
    if (b) for (const k of BUILDING_FIELDS) $(`#bld_${k}`).value = b[k] === undefined || b[k] === null ? '' : b[k];
  }

  function readBuildingUi() {
    const out = {};
    for (const k of BUILDING_FIELDS) {
      const v = $(`#bld_${k}`).value;
      out[k] = k === 'number' ? String(v).slice(0, 10) : Math.max(1, Number(v) || 1);
    }
    return out;
  }

  /** ჩართვა/გამორთვა ცვლის რუკის არის პროპორციას — ვიზირი და ჩარჩო თავიდან ლაგდება. */
  function setBuilding(next) {
    card.building = next;
    markDirty();
    renderBuildingUi();
    layoutViewfinder();
    if (card.frame && !frameEditing) {
      showFrameLayers();
      goToFrame();
    } else if (frameEditing && territory && territory.geometry) {
      applyFrameToView(CardModel.fit(territory.geometry, { mapW: lay().mapW }));
    }
    updateFrameUi();
  }

  function bindBuildingUi() {
    $('#bldOn').addEventListener('change', (e) => {
      if (!card) return;
      if (e.target.checked) setBuilding(CardModel.buildingFromName(territory && territory.name) || { number: '', floors: 12, entrances: 2, entrance: 1, floorFrom: 1, floorTo: 6 });
      else setBuilding(null);
    });
    $('#bldFields').addEventListener('input', () => {
      if (!card || !card.building) return;
      card.building = readBuildingUi();
      markDirty();
    });
    $('#bldFromName').addEventListener('click', () => {
      const b = CardModel.buildingFromName(territory && territory.name);
      if (!b) return toast(_t('სახელში კორპუსის მონაცემები ვერ ვიპოვე (მაგ. „კორპ. 1 · სად. 1 · სართ. 1–6“)'), 'error');
      setBuilding({ ...(card.building || {}), ...b });
    });
  }

  /* ---------- QR ---------- */
  function setQr(latlng) {
    card.qr = { lat: latlng.lat, lng: latlng.lng, mode: (card.qr && card.qr.mode) || 'gmaps' };
    setQrPicking(false);
    drawQrMarker();
    markDirty();
    updateQrUi();
    refreshViewfinder();
  }

  /** ვიზირის გადახატვა, თუ ჩანს (QR, დასახლება, ფონი შეიცვალა). */
  function refreshViewfinder() {
    if (!frameEditing && decoLayer) showFrameLayers(); // დაფიქსირებულ ჩარჩოზე — SVG-დეკორი თავიდან
    const el = $('#vf');
    if (el.hidden || !vf.w) return;
    renderViewfinderZones(vf.w, vf.h, vf.h * (CARD.HEADER / CARD.MAP_H));
  }

  function drawQrMarker() {
    if (qrMarker) map.removeLayer(qrMarker);
    qrMarker = null;
    if (!card || !card.qr) return;
    qrMarker = L.marker([card.qr.lat, card.qr.lng], {
      draggable: true,
      pmIgnore: true,
      icon: L.divIcon({ className: 'qr-marker', html: '<b>QR</b>', iconSize: [34, 34], iconAnchor: [17, 17] }),
      title: _t('QR წერტილი — გადაათრიეთ'),
    }).addTo(map);
    qrMarker.on('dragend', () => {
      const ll = qrMarker.getLatLng();
      card.qr = { ...card.qr, lat: ll.lat, lng: ll.lng };
      markDirty();
      updateQrUi();
      refreshViewfinder();
    });
  }

  function setQrPicking(on) {
    qrPicking = on;
    if (on) CardTools.setTool(null);
    $('#cmap').classList.toggle('picking', on);
    $('#btnQr').setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) toast(_t('დააწკაპუნეთ რუკაზე QR წერტილის დასასმელად (Esc — გაუქმება)'));
  }

  function autoQr() {
    if (!territory || !territory.geometry) return toast(_t('უბანს საზღვარი არ აქვს — წერტილი ხელით დასვით'), 'error');
    const p = CardModel.innerPoint(territory.geometry);
    if (p) setQr(p);
  }

  function updateQrUi() {
    const el = $('#qrInfo');
    if (!card || !card.qr) {
      el.textContent = _t('წერტილი არ არის — ბარათზე QR არ დაიხატება.');
      return;
    }
    el.innerHTML = `${card.qr.lat.toFixed(5)}, ${card.qr.lng.toFixed(5)} → <code>${esc(CardModel.qrUrl(card.qr))}</code>`;
  }

  function updateCompassInfo() {
    const el = $('#compassInfo');
    const target = (card && card.compass) || (data.settings && data.settings.cardCenter);
    if (!target) {
      el.textContent = _t('ცენტრი არ არის მითითებული — ისარი არ დაიხატება.');
      return;
    }
    let s = _t('ცენტრი: {lat}, {lng}', { lat: Number(target.lat).toFixed(5), lng: Number(target.lng).toFixed(5) });
    if (card && card.frame) s += ' · ' + _t('აზიმუტი ჩარჩოს შუადან: {deg}°', { deg: Math.round(CardModel.bearingTo([card.frame.lat, card.frame.lng], [target.lat, target.lng])) });
    el.textContent = s;
  }

  /* ---------- შენახვა ---------- */
  function setSaveState(text, cls, hint) {
    const el = $('#saveState');
    el.textContent = text;
    el.className = `save-state ${cls || ''}`;
    el.title = hint || '';
  }

  /* ბარათის გვერდი Drive-თან არ სინქრონიზდება: კრებასთან დაკავშირებულ მოწყობილობაზე „შენახულია“
     ნიშნავს მხოლოდ ამ მოწყობილობას — გამოქვეყნება მთავარი გვერდიდან ხდება. */
  const PUBLISH_HINT = () => _t('ცვლილება ჯერ მხოლოდ ამ მოწყობილობაზეა — სხვებისთვის გამოსაქვეყნებლად დაბრუნდით მთავარ გვერდზე და დააჭირეთ „გამოქვეყნებას“');
  const unpublished = () => !SERVER_MODE && !!window.LocalStore && !isViewer() && !!(LocalStore.meta.drive || LocalStore.meta.dataOf) && !!LocalStore.meta.dirty;
  function showSaved() {
    if (unpublished()) setSaveState(_t('შენახულია ამ მოწყობილობაზე'), 'dirty', PUBLISH_HINT());
    else setSaveState(_t('შენახულია'), '');
  }
  /** შეტყობინება შენახვის შემდეგ: საჭიროებისას — რომ ჯერ არ გამოქვეყნებულა. */
  const savedToast = (text) => toast(unpublished() ? `${text}. ${PUBLISH_HINT()}` : text);

  function markDirty() {
    if (loadingCard) return;
    if (isViewer()) return setSaveState(_t('მხოლოდ ნახვის უფლება — ცვლილებები არ ინახება'), 'dirty');
    dirty = true;
    changeSeq++;
    setSaveState(_t('შეუნახავი ცვლილებები…'), 'dirty');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 900);
  }

  const cardBody = () => ({
    locality: card.locality,
    frame: card.frame,
    base: card.base,
    baseOpacity: card.baseOpacity === undefined ? 1 : card.baseOpacity,
    xray: card.xray,
    overlays: card.overlays,
    qr: card.qr,
    compass: card.compass,
    building: card.building,
  });

  function persistDraft() {
    if (!isDraft()) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ number: territory.number, name: territory.name, geometry: territory.geometry, card: cardBody() })
      );
    } catch (e) {
      /* ignore */
    }
  }

  let changeSeq = 0; // ყოველ ცვლილებაზე იზრდება — შენახვისას შეტანილი ცვლილება რომ შეუნახავად არ ჩაითვალოს
  let savePromise = null; // მიმდინარე შენახვა (უბნის გადართვა მას ელოდება)

  function save() {
    if (saving) return savePromise;
    savePromise = saveNow().finally(() => (savePromise = null));
    return savePromise;
  }

  async function saveNow() {
    if (!card || !territory) return;
    clearTimeout(saveTimer);
    if (isDraft()) {
      persistDraft();
      dirty = false;
      setSaveState(_t('შავი ბარათი — ინახება ბრაუზერში'), '');
      return;
    }
    saving = true;
    const body = JSON.parse(JSON.stringify(cardBody())); // საცავს ჩვენი ობიექტი არ უნდა დარჩეს: შემდეგი ცვლილება ჟურნალში ვეღარ გამოჩნდებოდა
    // პასუხი იმ ბარათსა და უბანს ეკუთვნის, რომელიც შენახვის დაწყებისას იყო გახსნილი
    const savedCard = card;
    const savedTerritory = territory;
    const seq = changeSeq;
    try {
      const saved = await api('PUT', `/api/cards/${savedTerritory.id}`, body);
      // ლოკალური ობიექტი რჩება (ინსტრუმენტები მასზე მუშაობს) — სერვერიდან მხოლოდ დროის ნიშნული
      savedCard.updatedAt = saved.updatedAt;
      savedCard.createdAt = saved.createdAt;
      savedTerritory.hasCard = true;
      // შენახვისას კიდევ რამე შეიცვალა — ის ჯერ შეუნახავია (finally თავიდან გაუშვებს)
      if (card === savedCard && changeSeq === seq) {
        dirty = false;
        showSaved();
      }
      saveError = '';
    } catch (e) {
      saveError = e.message;
      setSaveState(_t('ვერ შეინახა: {error}', { error: e.message }), 'error');
    } finally {
      saving = false;
      if (dirty) saveTimer = setTimeout(save, 900);
    }
  }

  /** სხვა ბარათზე გადასვლამდე: მიმდინარე ინახება; თუ ვერ შეინახა, ჩუმად არ იკარგება. false — ვრჩებით. */
  async function leaveCard() {
    if (savePromise) await savePromise; // მიმდინარე შენახვა ჯერ დასრულდეს
    if (dirty) await save();
    if (dirty && saveError && !confirm(_t('ბარათი ვერ შეინახა ({error}). გადავიდეთ სხვაზე და ეს ცვლილება დაიკარგოს?', { error: saveError }))) {
      $('#terrSel').value = isDraft() ? NEW_ID : territory.id;
      return false;
    }
    clearTimeout(saveTimer);
    saveError = '';
    return true;
  }

  /* ---------- უბნის ჩატვირთვა ---------- */
  async function loadTerritory(id) {
    if (id === NEW_ID) return enterDraft();
    if (!(await leaveCard())) return;
    territory = byId(id);
    if (!territory) return;
    loadingCard = true;
    let existing = null;
    try {
      existing = JSON.parse(JSON.stringify(await api('GET', `/api/cards/${id}`))); // საცავის ობიექტი კი არა, ასლი
    } catch (e) {
      if (!/ვერ მოიძებნა/.test(e.message) && e.status !== 404) toast(e.message, 'error');
    }
    card = existing ? { ...CardModel.defaults(data.settings), ...existing } : CardModel.defaults(data.settings);
    setDraftUi(false);
    document.title = _t('უბანი {title} — ბარათი', { title: terrTitle(territory) });
    $('#btnPrintPage').href = `print.html?ids=${encodeURIComponent(id)}`;
    try {
      history.replaceState(null, '', `?t=${encodeURIComponent(id)}`);
    } catch (e) {
      /* ignore */
    }
    showCard(existing ? null : _t('ახალი ბარათი'));
  }

  /** შავი ბარათი — უბანი ჯერ არ არსებობს; მდგომარეობა ბრაუზერიდან აღდგება. */
  async function enterDraft() {
    if (!(await leaveCard())) return;
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    } catch (e) {
      /* ignore */
    }
    territory = {
      id: null,
      draft: true,
      number: (saved && saved.number) || '',
      name: (saved && saved.name) || '',
      geometry: (saved && saved.geometry) || null,
      hasCard: false,
    };
    loadingCard = true;
    card = { ...CardModel.defaults(data.settings), ...((saved && saved.card) || {}) };
    setDraftUi(true);
    document.title = _t('ახალი ბარათი — რედაქტორი');
    $('#btnPrintPage').href = 'print.html';
    try {
      history.replaceState(null, '', '?new=1');
    } catch (e) {
      /* ignore */
    }
    showCard(saved ? _t('შავი ბარათი აღდგა ბრაუზერიდან') : _t('ახალი ბარათი — დახაზეთ საზღვარი, მოარგეთ ჩარჩო'));
  }

  function setDraftUi(on) {
    $('#draftFields').hidden = !on;
    $('#btnSaveTerritory').hidden = !on;
    $('#btnPrintPage').hidden = on;
    if (on) {
      $('#draftNumber').value = territory.number || '';
      $('#draftName').value = territory.name || '';
    }
  }

  /** შავი ბარათიდან უბნის შექმნა: უბანი (№, სახელი, საზღვარი) + ბარათი. */
  async function saveAsTerritory() {
    if (!isDraft()) return;
    const number = $('#draftNumber').value.trim();
    if (!number) {
      $('#draftNumber').focus();
      return toast(_t('უბნის ნომერი შეიყვანეთ'), 'error');
    }
    const btn = $('#btnSaveTerritory');
    btn.disabled = true;
    try {
      const fd = new FormData();
      fd.append('number', number);
      fd.append('name', $('#draftName').value.trim());
      if (territory.geometry) fd.append('geometry', JSON.stringify(territory.geometry));
      fd.append('cardPrint', '1'); // ახალი ბარათი ჯერ დაბეჭდილი არ არის
      const t = await api('POST', '/api/territories', fd, true);
      await api('PUT', `/api/cards/${t.id}`, cardBody());
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch (e) {
        /* ignore */
      }
      dirty = false;
      data = await api('GET', '/api/data');
      fillSelect();
      await loadTerritory(t.id);
      toast(_t('უბანი {title} შეიქმნა და ბარათი მიება', { title: terrTitle(t) }));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  /** ბარათის ჩვენება რედაქტორში (უბნისაც და შავისაც). */
  function showCard(stateText) {
    if (!card.base) card.base = { provider: 'osm', style: 'streets' };
    $('#locality').value = card.locality || '';
    $('#terrSel').value = isDraft() ? NEW_ID : territory.id;
    drawBoundary();
    base.set(card.base.provider, card.base.style);
    updateBaseInfo();
    hideFrameLayers();
    if (card.frame) {
      setFrameEditing(false);
      goToFrame();
    } else {
      setFrameEditing(true);
      if (territory.geometry) applyFrameToView(CardModel.fit(territory.geometry, { mapW: lay().mapW }));
      else if (boundaryLayer) map.fitBounds(boundaryLayer.getBounds());
    }
    setQrPicking(false);
    drawQrMarker();
    updateQrUi();
    updateCompassInfo();
    CardXray.apply(card.xray);
    renderBuildingUi();
    layoutViewfinder();
    if (card.frame && !frameEditing) showFrameLayers();
    CardTools.reset();
    if (stateText === null) showSaved(); // შენახული ბარათი — საჭიროებისას „ჯერ არ გამოქვეყნებულა“
    else setSaveState(stateText, '');
    dirty = false;
    loadingCard = false;
  }

  /* ---------- წინასწარი ნახვა და ექსპორტი ---------- */
  async function renderCard(scale, current = () => true) {
    return CardRender.render(card, {
      territory,
      settings: data.settings,
      scale,
      onProgress: (st) => {
        if (!current()) return;
        $('#previewInfo').textContent =
          _t('ფილები: {done}/{total}', { done: st.done, total: st.total }) + (st.failed ? ' ' + _t('(ვერ ჩაიტვირთა {n})', { n: st.failed }) : '');
      },
    });
  }

  async function openPreview() {
    if (!card || !card.frame) return;
    if (dirty) save();
    const box = $('#preview');
    const body = $('#previewBody');
    box.hidden = false;
    body.innerHTML = `<div class="working">${esc(_t('იხატება…'))}</div>`;
    $('#btnDownload').disabled = true;
    $('#btnSaveImage').disabled = true;
    const my = ++previewSeq; // დაგვიანებული ნახატი სხვა უბნის ფანჯარაში არ უნდა მოხვდეს
    try {
      const canvas = await renderCard(1, () => my === previewSeq);
      if (my !== previewSeq) return;
      previewCanvas = canvas;
      body.innerHTML = '';
      body.appendChild(previewCanvas);
      const st = previewCanvas.tileStats;
      $('#previewInfo').textContent =
        `${CARD.W}×${CARD.H} px · 148×95 ${_t('მმ')}` + (st && st.failed ? ` · ${_t('{n} ფილა ვერ ჩაიტვირთა', { n: st.failed })}` : '');
      $('#btnDownload').disabled = false;
      $('#btnSaveImage').disabled = false;
    } catch (e) {
      if (my !== previewSeq) return;
      body.innerHTML = `<div class="working">${esc(_t('ვერ დაიხატა: {error}', { error: e.message }))}</div>`;
    }
  }

  function closePreview() {
    previewSeq++;
    $('#preview').hidden = true;
    $('#previewBody').innerHTML = '';
    previewCanvas = null;
  }

  const fileName = (suffix) => `ubani-${String(territory.number).replace(/[^\w\-]+/g, '_')}${suffix}`;

  async function downloadJpg() {
    const btn = $('#btnDownload');
    btn.disabled = true;
    try {
      const name = fileName('-ruka.jpg'); // ხატვისას სხვა უბანი შეიძლება გახსნან
      const canvas = await renderCard(2);
      const blob = await CardRender.toBlob(canvas, 'image/jpeg', 0.92);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function saveAsImage() {
    if (!previewCanvas) return;
    if (isDraft()) return toast(_t('ჯერ უბნად შეინახეთ („უბნად შენახვა“) — მერე სურათიც მიება'), 'error');
    const btn = $('#btnSaveImage');
    btn.disabled = true;
    const terr = territory;
    try {
      const blob = await CardRender.toBlob(previewCanvas, 'image/jpeg', 0.9);
      const fd = new FormData();
      fd.append('image', blob, fileName('.jpg'));
      const t = await api('PUT', `/api/territories/${terr.id}`, fd, true);
      Object.assign(terr, t);
      savedToast(_t('ბარათი შენახულია უბნის {title} სურათად', { title: terrTitle(terr) }));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------- UI ---------- */
  function bind() {
    bindBuildingUi();
    $('#terrSel').addEventListener('change', (e) => loadTerritory(e.target.value));
    $('#btnSaveTerritory').addEventListener('click', saveAsTerritory);
    $('#draftNumber').addEventListener('input', (e) => {
      if (!isDraft()) return;
      territory.number = e.target.value.trim();
      markDirty();
      refreshViewfinder();
    });
    $('#draftName').addEventListener('input', (e) => {
      if (!isDraft()) return;
      territory.name = e.target.value.trim();
      markDirty();
    });
    $('#locality').addEventListener('input', (e) => {
      if (!card) return;
      card.locality = e.target.value;
      markDirty();
      refreshViewfinder();
    });
    $('#baseOpacity').addEventListener('change', (e) => {
      if (!card) return;
      card.baseOpacity = Number(e.target.value);
      markDirty();
      applyBaseOpacity();
    });
    $('#btnFit').addEventListener('click', fitToBoundary);
    $('#btnLock').addEventListener('click', lockFrame);
    $('#btnUnlock').addEventListener('click', unlockFrame);
    $('#btnGoFrame').addEventListener('click', goToFrame);
    $('#btnRealSize').addEventListener('click', goToRealSize);
    $('#bearing').addEventListener('input', (e) => {
      if (!frameEditing) return;
      MapKit.setBearing(map, Number(e.target.value));
    });
    $('#btnQr').addEventListener('click', () => setQrPicking(!qrPicking));
    $('#btnQrAuto').addEventListener('click', autoQr);
    $('#btnPreview').addEventListener('click', openPreview);
    $('#btnPreviewClose').addEventListener('click', closePreview);
    $('#btnDownload').addEventListener('click', downloadJpg);
    $('#btnSaveImage').addEventListener('click', saveAsImage);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('#preview').hidden) closePreview();
      else if (qrPicking) setQrPicking(false);
    });
    // ინსტრუმენტის არჩევისას QR-ის დასმა წყდება
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-tool]') && qrPicking) setQrPicking(false);
    });
    window.addEventListener('beforeunload', (e) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    });
  }

  /* სხვა ჩანართმა მონაცემები შეცვალა (მაგ. მთავარ გვერდზე Drive-იდან სხვისი ცვლილება ჩამოვიდა): თუ გახსნილი ბარათი
     შეიცვალა და აქ შეუნახავი არაფერია, ბარათი თავიდან იტვირთება — თორემ შემდეგი შენახვა ძველი ასლით სხვის ნამუშევარს
     გადააწერდა. შეუნახავი ცვლილებისას ჩემი რჩება (ის ისედაც წამში ინახება). */
  let externalBusy = false;
  /** უბნის ნომერი, სახელი ან საზღვარი სხვაგან შეიცვალა: ბარათის ნახაზებს ეს არ ეხება, ამიტომ შეუნახავი ცვლილებისასაც ახლდება. */
  async function refreshTerritory(id) {
    const fresh = await api('GET', '/api/data');
    const t = fresh.territories.find((x) => x.id === id);
    if (!t || !territory || territory.id !== id) return;
    const key = (x) => JSON.stringify([x.number, x.name || '', x.geometry || null]);
    if (key(t) === key(territory)) return;
    const moved = JSON.stringify(t.geometry || null) !== JSON.stringify(territory.geometry || null);
    data = fresh;
    territory = byId(id);
    fillSelect();
    $('#terrSel').value = id;
    document.title = _t('უბანი {title} — ბარათი', { title: terrTitle(territory) });
    if (CardTools.editingBoundary) return moved ? toast(_t('უბნის საზღვარი სხვაგან შეიცვალა — თქვენი შენახვა მას გადააწერს'), 'error') : undefined;
    drawBoundary();
    CardTools.updateBoundaryUi();
    refreshViewfinder();
    toast(_t('უბნის მონაცემები განახლდა'), 'info');
  }

  async function onExternalChange() {
    if (externalBusy || !territory || isDraft()) return;
    externalBusy = true;
    try {
      if (savePromise) await savePromise;
      const id = territory.id;
      await refreshTerritory(id);
      if (!territory || territory.id !== id || dirty || saving) return;
      let now = null;
      try {
        now = await api('GET', `/api/cards/${id}`);
      } catch (e) {
        /* ბარათი არ არის */
      }
      if (dirty || saving || !territory || territory.id !== id) return;
      if (!now || now.updatedAt === card.updatedAt) return;
      const fresh = await api('GET', '/api/data');
      if (dirty || saving || !territory || territory.id !== id || !fresh.territories.some((t) => t.id === id)) return;
      data = fresh;
      fillSelect();
      await loadTerritory(id);
      toast(_t('ბარათი განახლდა'), 'info');
    } catch (e) {
      /* შემდეგ ცვლილებაზე */
    } finally {
      externalBusy = false;
    }
  }

  async function init() {
    bind();
    try {
      if (!SERVER_MODE) await LocalStore.ready;
      if (!SERVER_MODE && LocalStore.meta.lost) return location.replace('index.html'); // წვდომა მოხსნილია
      data = await api('GET', '/api/data');
      if (!SERVER_MODE && LocalStore.stale(data.settings.signInDays)) return location.replace('index.html'); // დიდი ხანია Google-ით არ შესულა
    } catch (e) {
      toast(_t('მონაცემები ვერ ჩაიტვირთა: {error}', { error: e.message }), 'error');
      return;
    }
    if (!SERVER_MODE && window.LocalStore && LocalStore.onExternalChange) LocalStore.onExternalChange(onExternalChange);
    document.body.classList.toggle('viewer', isViewer());
    fillSelect();
    initMap();
    const params = new URLSearchParams(location.search);
    const wanted = params.get('t');
    const first = (wanted && byId(wanted)) || data.territories.find((t) => t.geometry) || data.territories[0];
    if (params.get('new') || !first) await enterDraft();
    else await loadTerritory(first.id);
  }

  function fillSelect() {
    $('#terrSel').innerHTML =
      `<option value="${NEW_ID}">+ ${esc(_t('ახალი ბარათი (უბნის გარეშე)'))}</option>` +
      data.territories
        .map((t) => `<option value="${t.id}">${esc(terrTitle(t))}${t.geometry ? '' : ` (${esc(_t('საზღვრის გარეშე'))})`}</option>`)
        .join('');
  }

  document.addEventListener('DOMContentLoaded', init);

  // დეველოპმენტისთვის — კონსოლიდან მდგომარეობის სანახავად
  window.CardEditor = {
    get map() {
      return map;
    },
    get card() {
      return card;
    },
    get territory() {
      return territory;
    },
    get vf() {
      return vf;
    },
  };
})();
