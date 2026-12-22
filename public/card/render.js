'use strict';

/* =========================================================
   უბნის ბარათის რენდერერი — მოდელი → canvas (№21-ის დიზაინი).
   ფილები ბრაუზერშივე იტვირთება (CORS ყველა მომწოდებელთან გვაქვს), იხატება მობრუნებით;
   ზემოდან საზღვარი და ნახაზები, სათაური, კომპასი, QR, ატრიბუცია.
   scale (k) — 1: 1748×1122 (უბნის სურათი), 2: 3496×2244 (ბეჭდვა).
   ========================================================= */
(function () {
  const CARD = CardModel.CARD;
  const CRS = L.CRS.EPSG3857;
  const RAD = Math.PI / 180;
  const TILE = 256;
  const FONT = '"Noto Sans Georgian", "Segoe UI", Arial, sans-serif';
  const INK = '#4b4b4b'; // ჩარჩოს, ხაზების, ყუთების ფერი
  const BOX = '#d9d9d9'; // სათაურის ყუთები, კომპასის წრე
  const RED = '#e53935';

  // ნახაზების სტილი — ერთი ადგილი ყველა ბარათისთვის (ზომები ბარათის პიქსელებში)
  const STYLE = {
    boundary: { stroke: RED, width: 4, fill: 'rgba(229, 57, 53, 0.13)' },
    area: { stroke: RED, width: 4, fill: 'rgba(229, 57, 53, 0.13)' },
    building: { stroke: RED, width: 7, fill: 'rgba(229, 57, 53, 0.06)' },
    house: { fill: RED, stroke: '#fff', r: 9, ring: 3 },
    road: { casing: '#9e9e9e', casingWidth: 12, stroke: '#fff', width: 8 },
    path: { stroke: '#8d8d8d', width: 4, dash: [10, 8] },
    river: { stroke: '#7dd3fc', width: 8 },
    label: { fill: '#111', halo: '#fff', haloWidth: 7, sizes: { S: 28, M: 40, L: 56 } },
    arrow: { stroke: '#111', width: 6, halo: '#fff', haloWidth: 12, head: 22 },
  };

  const fontsReady = (async () => {
    if (!document.fonts || !document.fonts.load) return;
    try {
      await Promise.all([
        document.fonts.load(`400 44px ${FONT}`),
        document.fonts.load(`700 44px ${FONT}`),
        document.fonts.load('400 44px "Noto Sans Georgian"'),
        document.fonts.load('700 44px "Noto Sans Georgian"'),
      ]);
    } catch (e) {
      /* შრიფტის გარეშეც იხატება */
    }
  })();

  /* ---------- ფილები ---------- */

  const tileUrl = (src, x, y, z) => {
    let s = '';
    if (src.subdomains) s = src.subdomains[(x + y) % src.subdomains.length];
    return src.url.replace('{x}', x).replace('{y}', y).replace('{z}', z).replace('{s}', s);
  };

  const loadImage = (url, timeoutMs) =>
    new Promise((resolve) => {
      const img = new Image();
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(v);
      };
      const timer = setTimeout(() => finish(null), timeoutMs || 20000);
      img.crossOrigin = 'anonymous';
      img.onload = () => finish(img);
      img.onerror = () => finish(null);
      img.src = url;
    });

  /** პარალელური ჩატვირთვა შეზღუდული რაოდენობით. */
  async function pool(jobs, limit, fn) {
    let i = 0;
    const workers = [];
    for (let w = 0; w < Math.min(limit, jobs.length); w++) {
      workers.push(
        (async () => {
          while (i < jobs.length) {
            const job = jobs[i++];
            await fn(job);
          }
        })()
      );
    }
    await Promise.all(workers);
  }

  // Yandex (EPSG:3395) ფილის ზედა კიდე → პიქსელი 3857-ის ბადეზე (იგივე, რაც MapKit.YandexLayer-ში)
  const yaPxY = (tileY, z) => {
    const n = Math.pow(2, z);
    return MapKit.latToY3857(MapKit.y3395ToLat(tileY / n)) * n * TILE;
  };

  /**
   * რუკის არის ტრანსფორმაცია: CRS-პიქსელი (zoom-ზე), ჩარჩოს ცენტრის მიმართ → canvas.
   * კოორდინატები ცენტრის მიმართ იწერება (იხ. origin), რადგან აბსოლუტური CRS-პიქსელები (~10⁸)
   * canvas-ის float32-ში სიზუსტეს კარგავს — მოხაზულობა ან ცდება, ან საერთოდ არ იხატება.
   */
  function mapTransform(ctx, frame, k, zoom, lay) {
    const s = k * Math.pow(2, frame.zoom - zoom);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate((lay.mapX + lay.mapW / 2) * k, (CARD.HEADER + lay.mapH / 2) * k);
    ctx.rotate(frame.bearing * RAD);
    ctx.scale(s, s);
  }
  const origin = (frame, zoom) => CRS.latLngToPoint(L.latLng(frame.lat, frame.lng), zoom);

  async function drawTiles(ctx, card, k, report, alpha) {
    const frame = card.frame;
    const lay = CardModel.layout(card);
    const base = card.base || { provider: 'osm', style: 'streets' };
    const sources = MapKit.tileSources(base.provider, base.style);
    const cornersLL = CardModel.corners(frame, lay.mapW);
    const stats = { total: 0, done: 0, failed: 0 };
    for (const src of sources) {
      // ბეჭდვისთვის ფილები უფრო ახლო მოახლოებიდან იღება (k=2 → +1 დონე) და პატარავდება
      const zt = Math.max(0, Math.min(src.maxNativeZoom, Math.ceil(frame.zoom + Math.log2(k))));
      const n = Math.pow(2, zt);
      const world = n * TILE;
      const pts = cornersLL.map((ll) => CRS.latLngToPoint(ll, zt));
      const minX = Math.min(...pts.map((p) => p.x));
      const maxX = Math.max(...pts.map((p) => p.x));
      const minY = Math.min(...pts.map((p) => p.y));
      const maxY = Math.max(...pts.map((p) => p.y));
      const tx0 = Math.floor(minX / TILE);
      const tx1 = Math.floor(maxX / TILE);
      let ty0;
      let ty1;
      if (src.yandex) {
        const toTileY = (px) => MapKit.latToY3395(MapKit.y3857ToLat(Math.min(Math.max(px / world, 0), 1))) * n;
        ty0 = Math.floor(toTileY(minY));
        ty1 = Math.ceil(toTileY(maxY)) - 1;
      } else {
        ty0 = Math.floor(minY / TILE);
        ty1 = Math.floor(maxY / TILE);
      }
      const jobs = [];
      for (let x = tx0; x <= tx1; x++) {
        for (let y = Math.max(0, ty0); y <= Math.min(n - 1, ty1); y++) jobs.push({ x: ((x % n) + n) % n, y });
      }
      stats.total += jobs.length;
      ctx.save();
      mapTransform(ctx, frame, k, zt, lay);
      const o = origin(frame, zt);
      ctx.globalAlpha = (src.opacity === undefined ? 1 : src.opacity) * (alpha === undefined ? 1 : alpha);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      await pool(jobs, 8, async (job) => {
        const img = await loadImage(tileUrl(src, job.x, job.y, zt));
        stats.done++;
        if (!img) stats.failed++;
        else {
          let py = job.y * TILE;
          let ph = TILE;
          if (src.yandex) {
            py = yaPxY(job.y, zt);
            ph = yaPxY(job.y + 1, zt) - py;
          }
          // ნაკერების თავიდან ასაცილებლად ფილა ნახევარი პიქსელით იზრდება
          ctx.drawImage(img, job.x * TILE - o.x, py - o.y, TILE + 0.5, ph + 0.5);
        }
        if (report) report(stats);
      });
      ctx.restore();
    }
    return stats;
  }

  /* ---------- ნახაზები ---------- */

  // [lng, lat] → CRS-პიქსელი ჩარჩოს ცენტრის მიმართ
  const rel = (c, zoom, o) => {
    const p = CRS.latLngToPoint(L.latLng(c[1], c[0]), zoom);
    return [p.x - o.x, p.y - o.y];
  };

  const ringPath = (ctx, ring, zoom, o) => {
    ring.forEach((c, i) => {
      const [x, y] = rel(c, zoom, o);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  };

  function polygonPath(ctx, geometry, zoom, o) {
    ctx.beginPath();
    const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const poly of polys) for (const ring of poly) ringPath(ctx, ring, zoom, o);
  }

  function linePath(ctx, coords, zoom, o) {
    ctx.beginPath();
    coords.forEach((c, i) => {
      const [x, y] = rel(c, zoom, o);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  }

  /** ტექსტი თეთრი ჰალოთი; ctx უკვე ბარათის პიქსელებშია (scale k), წერტილი — ბარათის კოორდინატი. */
  function haloText(ctx, text, x, y, o) {
    ctx.save();
    ctx.translate(x, y);
    if (o.rotation) ctx.rotate(o.rotation * RAD);
    ctx.font = `${o.weight || 700} ${o.size}px ${FONT}`;
    ctx.textAlign = o.align || 'center';
    ctx.textBaseline = o.baseline || 'middle';
    ctx.lineJoin = 'round';
    if (o.halo) {
      ctx.strokeStyle = o.halo;
      ctx.lineWidth = o.haloWidth || 6;
      ctx.strokeText(text, 0, 0);
    }
    ctx.fillStyle = o.fill || '#111';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function drawOverlays(ctx, card, territory, k) {
    const frame = card.frame;
    const lay = CardModel.layout(card);
    const z = frame.zoom;
    const o = origin(frame, z);
    const toCard = (ll) => CardModel.toCard(frame, ll, lay.mapW);
    const inMap = (fn) => {
      ctx.save();
      mapTransform(ctx, frame, k, z, lay);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      fn();
      ctx.restore();
    };
    const flat = (fn) => {
      ctx.save();
      ctx.setTransform(k, 0, 0, k, lay.mapX * k, CARD.HEADER * k);
      fn();
      ctx.restore();
    };
    const overlays = card.overlays || [];
    const byKind = (kind) => overlays.filter((f) => f.properties && f.properties.kind === kind);
    // ნახაზის ზომა: properties.scale (0.3–4) — ხაზის სისქე, წერტილის რადიუსი, წარწერის სიმაღლე
    const sc = (f) => (f.properties && Number.isFinite(f.properties.scale) && f.properties.scale > 0 ? f.properties.scale : 1);

    // 1. ხაზოვანი: მდინარე, გზა (კიდით), ბილიკი
    inMap(() => {
      for (const f of byKind('river')) {
        linePath(ctx, CardModel.lineCoords(f), z, o);
        ctx.strokeStyle = STYLE.river.stroke;
        ctx.lineWidth = STYLE.river.width * sc(f);
        ctx.stroke();
      }
      const roads = byKind('road');
      for (const f of roads) {
        linePath(ctx, CardModel.lineCoords(f), z, o);
        ctx.strokeStyle = STYLE.road.casing;
        ctx.lineWidth = STYLE.road.casingWidth * sc(f);
        ctx.stroke();
      }
      for (const f of roads) {
        linePath(ctx, CardModel.lineCoords(f), z, o);
        ctx.strokeStyle = STYLE.road.stroke;
        ctx.lineWidth = STYLE.road.width * sc(f);
        ctx.stroke();
      }
      for (const f of byKind('path')) {
        linePath(ctx, CardModel.lineCoords(f), z, o);
        ctx.setLineDash(STYLE.path.dash.map((d) => d * sc(f)));
        ctx.strokeStyle = STYLE.path.stroke;
        ctx.lineWidth = STYLE.path.width * sc(f);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    // 2. არეები: უბნის საზღვარი, დამატებითი არეები, შენობები
    inMap(() => {
      const fillStroke = (geometry, st, k2) => {
        polygonPath(ctx, geometry, z, o);
        if (st.fill) {
          ctx.fillStyle = st.fill;
          ctx.fill('evenodd');
        }
        ctx.strokeStyle = st.stroke;
        ctx.lineWidth = st.width * (k2 || 1);
        ctx.stroke();
      };
      if (territory && territory.geometry) fillStroke(territory.geometry, STYLE.boundary);
      for (const f of byKind('area')) fillStroke(f.geometry, STYLE.area, sc(f));
      for (const f of byKind('building')) fillStroke(f.geometry, STYLE.building, sc(f));
    });

    // 3. ისრები (ხაზი + წვერი) — ბარათის სიბრტყეში, რომ წვერი არ დამახინჯდეს
    flat(() => {
      for (const f of byKind('arrow')) {
        const pts = CardModel.lineCoords(f).map((c) => toCard([c[1], c[0]]));
        if (pts.length < 2) continue;
        const k2 = sc(f);
        const st = { ...STYLE.arrow, width: STYLE.arrow.width * k2, haloWidth: STYLE.arrow.haloWidth * k2, head: STYLE.arrow.head * k2 };
        const path = () => {
          ctx.beginPath();
          pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        };
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        path();
        ctx.strokeStyle = st.halo;
        ctx.lineWidth = st.haloWidth;
        ctx.stroke();
        path();
        ctx.strokeStyle = st.stroke;
        ctx.lineWidth = st.width;
        ctx.stroke();
        const [ax, ay] = pts[pts.length - 2];
        const [bx, by] = pts[pts.length - 1];
        const a = Math.atan2(by - ay, bx - ax);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - st.head * Math.cos(a - 0.5), by - st.head * Math.sin(a - 0.5));
        ctx.lineTo(bx - st.head * Math.cos(a + 0.5), by - st.head * Math.sin(a + 0.5));
        ctx.closePath();
        ctx.fillStyle = st.halo;
        ctx.lineWidth = st.haloWidth - st.width;
        ctx.strokeStyle = st.halo;
        ctx.stroke();
        ctx.fillStyle = st.stroke;
        ctx.fill();
      }
    });

    // 4. სახლები (წერტილი + ნომერი) და წარწერები — ჰორიზონტალურად, ბარათის სიბრტყეში
    flat(() => {
      const hs = STYLE.house;
      for (const f of byKind('house')) {
        const [x, y] = toCard([f.geometry.coordinates[1], f.geometry.coordinates[0]]);
        const k2 = sc(f);
        ctx.beginPath();
        ctx.arc(x, y, (hs.r + hs.ring) * k2, 0, Math.PI * 2);
        ctx.fillStyle = hs.stroke;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, hs.r * k2, 0, Math.PI * 2);
        ctx.fillStyle = hs.fill;
        ctx.fill();
        const label = f.properties.label;
        if (label) haloText(ctx, String(label), x + hs.r * k2 + 4, y, { size: 22 * k2, weight: 700, halo: '#fff', haloWidth: 5 * k2, align: 'left' });
      }
      const ls = STYLE.label;
      for (const f of byKind('label')) {
        const p = f.properties;
        if (!p.text) continue;
        const [x, y] = toCard([f.geometry.coordinates[1], f.geometry.coordinates[0]]);
        const size = (ls.sizes[p.size] || ls.sizes.M) * sc(f);
        haloText(ctx, p.text, x, y, { size, weight: 700, halo: ls.halo, haloWidth: ls.haloWidth * sc(f), fill: ls.fill, rotation: p.rotation || 0 });
      }
    });
  }

  /* ---------- სათაური, კომპასი, QR, ატრიბუცია ---------- */

  const mtavruli = (s) => String(s || '').toUpperCase();

  /** შრიფტი size px-ით, ან პატარა — რომ ტექსტი maxW-ში ჩაეტიოს (თარგმანი ქართულზე გრძელი შეიძლება იყოს). */
  function fitFont(ctx, text, size, maxW, weight) {
    const w = weight || 400;
    ctx.font = `${w} ${size}px ${FONT}`;
    const tw = ctx.measureText(text).width;
    if (tw > maxW && maxW > 0) ctx.font = `${w} ${Math.max(16, Math.floor((size * maxW) / tw))}px ${FONT}`;
  }

  function drawHeader(ctx, card, territory, k) {
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const H = CARD.HEADER;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, CARD.W, H);
    // მარცხენა ყუთი — „უბნის რუკა“
    ctx.fillStyle = BOX;
    ctx.fillRect(0, 0, 425, H);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(425, 0);
    ctx.lineTo(425, H);
    ctx.stroke();
    ctx.fillStyle = '#111';
    fitFont(ctx, mtavruli(_t('უბნის რუკა')), 44, 425 - 30);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mtavruli(_t('უბნის რუკა')), 212, H / 2 + 2);
    // მარჯვენა ყუთი — „უბანი № N“
    const bx = 1340;
    const bw = 330;
    ctx.fillStyle = BOX;
    ctx.fillRect(bx, 18, bw, H - 36);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, 18, bw, H - 36);
    ctx.fillStyle = '#111';
    const numText = `№ ${territory ? territory.number : ''}`;
    ctx.font = `400 38px ${FONT}`;
    const numW = ctx.measureText(numText).width;
    // რუსული/ინგლისური სიტყვა ქართულზე გრძელი შეიძლება იყოს — ნომერს რომ არ გადაეფაროს, შრიფტი პატარავდება
    fitFont(ctx, mtavruli(_t('უბანი')), 36, bw - 60 - numW - 12);
    ctx.textAlign = 'left';
    ctx.fillText(mtavruli(_t('უბანი')), bx + 30, H / 2 + 2);
    ctx.font = `400 38px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(numText, bx + bw - 30, H / 2 + 2);
    // შუა — დასახლება
    if (card.locality) {
      fitFont(ctx, mtavruli(card.locality), 44, bx - 425 - 30);
      ctx.textAlign = 'center';
      ctx.fillText(mtavruli(card.locality), (425 + bx) / 2, H / 2 + 2);
    }
    // სათაურის ხაზი და ბარათის ჩარჩო
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(CARD.W, H);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, CARD.W - 3, CARD.H - 3);
    ctx.restore();
  }

  /** კომპასი: დიდი ისარი ცენტრისკენ (პარამეტრებიდან ან ბარათიდან), პატარა N — ჩრდილოეთი. */
  function drawCompass(ctx, card, settings, k) {
    const frame = card.frame;
    const target = card.compass || (settings && settings.cardCenter) || null;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const cx = 145;
    const cy = CARD.HEADER + 173;
    const r = 68;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = BOX;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    // რუკა ბარათზე საათის ისრის მიმართულებით ბრუნავს bearing-ით (mapTransform) — ჩრდილოეთიც ასევე იწევს
    const north = frame.bearing;
    const nx = cx + (r + 16) * Math.sin(north * RAD);
    const ny = cy - (r + 16) * Math.cos(north * RAD);
    ctx.font = `700 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#b91c1c';
    ctx.fillText('N', nx, ny);
    if (target) {
      const geo = CardModel.bearingTo([frame.lat, frame.lng], [target.lat, target.lng]);
      const angle = geo + frame.bearing;
      ctx.translate(cx, cy);
      ctx.rotate(angle * RAD);
      // ისარი: მარჯვენა ნახევარი შავი, მარცხენა თეთრი, შავი კონტურით (როგორც ძველ ბარათებზე)
      const tip = -50;
      const base = 40;
      const notch = 22;
      const wing = 32;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(0, tip);
      ctx.lineTo(-wing, base);
      ctx.lineTo(0, notch);
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, tip);
      ctx.lineTo(wing, base);
      ctx.lineTo(0, notch);
      ctx.closePath();
      ctx.fillStyle = '#111';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, tip);
      ctx.lineTo(wing, base);
      ctx.lineTo(0, notch);
      ctx.lineTo(-wing, base);
      ctx.closePath();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** კორპუსის სქემა (№101): სართულები, სადარბაზოები, მონიშნული ნაწილი; ბარათის მარჯვენა ნახევარი. */
  function drawBuilding(ctx, card, k) {
    const b = card.building;
    if (!b) return;
    const floors = Math.max(1, Math.min(40, Number(b.floors) || 12));
    const entrances = Math.max(1, Math.min(6, Number(b.entrances) || 2));
    const entrance = Math.max(1, Math.min(entrances, Number(b.entrance) || 1));
    const from = Math.max(1, Math.min(floors, Number(b.floorFrom) || 1));
    const to = Math.max(from, Math.min(floors, Number(b.floorTo) || floors));
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const x0 = CARD.HALF_W;
    // გამყოფი
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, CARD.HEADER);
    ctx.lineTo(x0, CARD.H);
    ctx.stroke();
    // შენობის კორპუსი
    const bx = x0 + 120;
    const bw = 250;
    const top = 240;
    const bottom = 940;
    const wall = '#dfe5ee';
    const roof = '#c9d3e0';
    const grey = '#b0bac8';
    const red = '#ff5252';
    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(bx - 22, top - 5);
    ctx.lineTo(bx + bw + 22, top - 5);
    ctx.lineTo(bx + bw + 8, top - 68);
    ctx.lineTo(bx - 8, top - 68);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(bx + 8, top - 52, 60, 8);
    ctx.fillRect(bx + 8, top - 34, 60, 8);
    ctx.fillRect(bx + bw - 68, top - 52, 60, 8);
    ctx.fillRect(bx + bw - 68, top - 34, 60, 8);
    ctx.fillStyle = wall;
    ctx.fillRect(bx, top, bw, bottom - top);
    ctx.fillStyle = roof;
    ctx.fillRect(bx - 12, bottom, bw + 24, 8);
    // სართულები ქვემოდან ზემოთ
    const rowGap = Math.min(51, (bottom - 95 - (top + 40)) / Math.max(1, floors - 1));
    const winW = Math.min(40, (bw - 40) / entrances - 24);
    // ბევრ სართულზე (22+) ფანჯრები და ნომრები ერთმანეთს ეფარებოდა — ზომა სართულის სიმაღლეს მიჰყვება
    const winH = Math.min(28, rowGap * 0.7);
    const colGap = (bw - 40) / entrances;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let fl = 1; fl <= floors; fl++) {
      const cy = bottom - 95 - (fl - 1) * rowGap;
      ctx.fillStyle = '#111';
      ctx.font = `400 ${Math.min(floors > 16 ? 26 : 38, Math.floor(rowGap * 0.95))}px ${FONT}`;
      ctx.fillText(String(fl), bx - 22, cy);
      for (let en = 1; en <= entrances; en++) {
        const cx = bx + 20 + colGap * (en - 0.5);
        const on = en === entrance && fl >= from && fl <= to;
        ctx.fillStyle = on ? red : grey;
        ctx.fillRect(cx - winW / 2, cy - winH / 2, winW, winH);
      }
    }
    // კარები
    for (let en = 1; en <= entrances; en++) {
      const cx = bx + 20 + colGap * (en - 0.5);
      ctx.fillStyle = en === entrance ? red : '#8a94a3';
      ctx.fillRect(cx - 15, bottom - 62, 30, 62);
    }
    // ტექსტი მარჯვნივ
    const tx = x0 + 505;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#111';
    fitFont(ctx, mtavruli(_t('კორპუსი')), 40, CARD.W - tx - 20);
    ctx.fillText(mtavruli(_t('კორპუსი')), tx, 275);
    ctx.fillStyle = roof;
    ctx.fillRect(tx, 315, 215, 215);
    ctx.strokeStyle = red;
    ctx.lineWidth = 2;
    ctx.strokeRect(tx, 315, 215, 215);
    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    const num = String(b.number || '');
    ctx.font = `400 ${num.length > 2 ? 90 : 140}px ${FONT}`;
    ctx.fillText(num, tx + 107, 315 + 112);
    ctx.textAlign = 'left';
    ctx.font = `400 40px ${FONT}`;
    ctx.fillText(CardModel.ordinal(entrance), tx, 585);
    fitFont(ctx, mtavruli(_t('სადარბაზო')), 40, CARD.W - tx - 20);
    ctx.fillText(mtavruli(_t('სადარბაზო')), tx, 635);
    const floorText = from === to ? (from === 1 ? _t('1-ლი სართული') : _t('{n}-ე სართული', { n: from })) : _t('{from}–{to} სართული', { from, to });
    fitFont(ctx, floorText, 34, CARD.W - tx - 20);
    ctx.fillStyle = '#444';
    ctx.fillText(floorText, tx, 700);
    ctx.restore();
  }

  function drawQr(ctx, card, k) {
    if (!card.qr || typeof qrcode !== 'function') return;
    const url = CardModel.qrUrl(card.qr);
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const count = qr.getModuleCount();
    const box = CardModel.QR_BOX;
    const pad = 8;
    const x0 = CARD.W - 83 - box;
    const y0 = CARD.H - 39 - box;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x0, y0, box, box);
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, y0, box, box);
    const cell = (box - pad * 2) / count;
    ctx.fillStyle = '#000';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(x0 + pad + c * cell, y0 + pad + r * cell, cell + 0.3, cell + 0.3);
      }
    }
    ctx.restore();
  }

  function drawCredits(ctx, card, k) {
    const base = card.base || { provider: 'osm', style: 'streets' };
    const credits = [...new Set(MapKit.tileSources(base.provider, base.style).map((s) => s.credit).filter(Boolean))];
    if (!credits.length) return;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    haloText(ctx, credits.join(' · '), 12, CARD.H - 12, {
      size: 15,
      weight: 400,
      fill: '#444',
      halo: 'rgba(255,255,255,0.9)',
      haloWidth: 4,
      align: 'left',
      baseline: 'alphabetic',
    });
    ctx.restore();
  }

  /**
   * ბარათის დახატვა. opts: { territory, settings, scale, onProgress(stats) }.
   * აბრუნებს canvas-ს; stats (ფილების რაოდენობა/ჩავარდნილი) canvas.tileStats-ში.
   */
  async function render(card, opts) {
    const o = opts || {};
    const k = o.scale || 1;
    if (!card.frame) throw new Error(_t('ჩარჩო არ არის დაფიქსირებული'));
    await fontsReady;
    const canvas = document.createElement('canvas');
    canvas.width = CARD.W * k;
    canvas.height = CARD.H * k;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // რუკის არე — ფილები და ნახაზები ამ მართკუთხედში იჭრება (კორპუსის ბარათზე — მარცხენა ნახევარი)
    const lay = CardModel.layout(card);
    ctx.save();
    ctx.beginPath();
    ctx.rect(lay.mapX * k, CARD.HEADER * k, lay.mapW * k, lay.mapH * k);
    ctx.clip();
    // ფონი: baseOpacity 1 — ჩვეულებრივი; <1 — მკრთალი თეთრ ფონზე; 0 — ფილები საერთოდ არ იხატება
    const baseOpacity = card.baseOpacity === undefined ? 1 : card.baseOpacity;
    ctx.fillStyle = baseOpacity < 1 ? '#fff' : '#f2efe9';
    ctx.fillRect(lay.mapX * k, CARD.HEADER * k, lay.mapW * k, lay.mapH * k);
    const stats = baseOpacity > 0 ? await drawTiles(ctx, card, k, o.onProgress, baseOpacity) : { total: 0, done: 0, failed: 0 };
    drawOverlays(ctx, card, o.territory, k);
    ctx.restore();

    if (lay.half) drawBuilding(ctx, card, k);
    drawHeader(ctx, card, o.territory, k);
    drawCompass(ctx, card, o.settings, k);
    drawQr(ctx, card, k);
    drawCredits(ctx, card, k);
    canvas.tileStats = stats;
    return canvas;
  }

  const toBlob = (canvas, type, quality) =>
    new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(_t('სურათი ვერ შეიქმნა')))), type || 'image/jpeg', quality === undefined ? 0.92 : quality)
    );

  window.CardRender = { render, toBlob, STYLE, FONT };
})();
