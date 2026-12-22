'use strict';

/* =========================================================
   უბნის ბარათის მოდელი — ზომები, ჩარჩოს გეომეტრია, მორგება, QR-ის ბმული.
   ბარათი ინახება მოდელად (ჩარჩო + ფონი + ნახაზები + QR), სურათი ყოველთვის
   მოდელიდან იხატება (card/render.js). სუფთა ფუნქციები, DOM-ის გარეშე.
   ========================================================= */
(function () {
  // თარგმანი (public/i18n.js); მის გარეშე — ქართული, ცვლადებით
  const _t = (typeof self !== 'undefined' && self._t) || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s));
  // ბარათი 1748×1122 px = 148×95 მმ 300 dpi-ზე (ძველი ბარათების ზომა). სათაურის ზოლი 110 px,
  // დანარჩენი — რუკის არე.
  const CARD = { W: 1748, H: 1122, HEADER: 110 };
  CARD.MAP_W = CARD.W;
  CARD.MAP_H = CARD.H - CARD.HEADER;
  // კორპუსის ბარათი (№101): რუკა მარცხენა ნახევარია, მარჯვნივ — სართულების სქემა
  CARD.HALF_W = CARD.W / 2;

  // ბარათის ელემენტები რუკის არეზე (რუკის არის პიქსელებში, 0,0 — არის ზედა-მარცხენა კუთხე):
  // კომპასის წრე, QR-ის ყუთი, ატრიბუციის ზოლი. ჩარჩოს მორგებისას ეს ადგილები უბანს არ უნდა ფარავდეს.
  const QR_BOX = 160;
  const ZONES = {
    compass: { x: 60, y: 90, w: 175, h: 170, label: _t('კომპასი') },
    qr: { x: CARD.W - 83 - QR_BOX - 8, y: CARD.H - CARD.HEADER - 39 - QR_BOX - 8, w: QR_BOX + 16, h: QR_BOX + 16, label: 'QR' },
    credits: { x: 0, y: CARD.MAP_H - 34, w: 330, h: 34, label: '' },
  };

  /** ბარათის დაკავებული ზონები რუკის არეში (კორპუსის ბარათზე QR სქემის ნახევარშია — რუკაზე არ არის). */
  function reserved(card) {
    const half = !!(card && card.building);
    const list = [{ key: 'compass', ...ZONES.compass }, { key: 'credits', ...ZONES.credits }];
    if (!half) list.push({ key: 'qr', ...ZONES.qr });
    return list;
  }

  /** რუკის არის განლაგება ბარათზე: { mapX, mapW, mapH }. */
  function layout(card) {
    const half = !!(card && card.building);
    return { mapX: 0, mapW: half ? CARD.HALF_W : CARD.MAP_W, mapH: CARD.MAP_H, half };
  }

  const CRS = L.CRS.EPSG3857;
  const RAD = Math.PI / 180;

  /** ეკრანული ვექტორის მობრუნება deg გრადუსით საათის ისრის მიმართულებით (y ქვემოთ). */
  const rot = (x, y, deg) => {
    const a = deg * RAD;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [x * c - y * s, x * s + y * c];
  };

  /** ახალი ბარათის მოდელი. */
  function defaults(settings) {
    const s = settings || {};
    return {
      locality: s.cardLocality || '',
      frame: null,
      base: { provider: 'osm', style: 'streets' },
      baseOpacity: 1, // ფონის რუკა ბარათზე: 1 — ჩვეულებრივი, 0.4 — მკრთალი, 0 — არ არის (მხოლოდ ნახაზები)
      xray: null,
      overlays: [],
      qr: null,
      compass: null,
      building: null,
    };
  }

  /* ---------- ჩარჩო ----------
     frame = { lat, lng, zoom, bearing }: ცენტრი, „ბარათის“ მოახლოება (რომელზეც რუკის არე
     ზუსტად MAP_W CRS-პიქსელია) და მობრუნება (გრადუსი, საათის ისრით — Leaflet-ის bearing). */

  const centerPx = (frame, zoom) => CRS.latLngToPoint(L.latLng(frame.lat, frame.lng), zoom);

  /** ჩარჩოს 4 კუთხე (ეკრანულად: ზედა-მარცხენა → ზედა-მარჯვენა → ქვედა-მარჯვენა → ქვედა-მარცხენა). */
  function corners(frame, mapW) {
    const c = centerPx(frame, frame.zoom);
    const hw = (mapW || CARD.MAP_W) / 2;
    const hh = CARD.MAP_H / 2;
    return [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ].map(([x, y]) => {
      const [rx, ry] = rot(x, y, -frame.bearing);
      return CRS.pointToLatLng(L.point(c.x + rx, c.y + ry), frame.zoom);
    });
  }

  /** LatLng → ბარათის რუკის არის პიქსელი [x, y] (0,0 — არის ზედა-მარცხენა კუთხე). */
  function toCard(frame, latlng, mapW) {
    const c = centerPx(frame, frame.zoom);
    const p = CRS.latLngToPoint(L.latLng(latlng), frame.zoom);
    const [rx, ry] = rot(p.x - c.x, p.y - c.y, frame.bearing);
    return [(mapW || CARD.MAP_W) / 2 + rx, CARD.MAP_H / 2 + ry];
  }

  /** ბარათის რუკის არის პიქსელი → LatLng. */
  function fromCard(frame, x, y, mapW) {
    const c = centerPx(frame, frame.zoom);
    const [rx, ry] = rot(x - (mapW || CARD.MAP_W) / 2, y - CARD.MAP_H / 2, -frame.bearing);
    return CRS.pointToLatLng(L.point(c.x + rx, c.y + ry), frame.zoom);
  }

  /** ეკრანის ხედი → ჩარჩო. vfWidth — ვიზირის სიგანე ეკრანის პიქსელებში. */
  function fromView(map, vfWidth, mapW) {
    const c = map.getCenter();
    return {
      lat: c.lat,
      lng: c.lng,
      zoom: map.getZoom() + Math.log2((mapW || CARD.MAP_W) / vfWidth),
      bearing: MapKit.bearing(map),
    };
  }

  /** ჩარჩოს ბარათული მოახლოება → რუკის მოახლოება ეკრანზე, ვიზირის სიგანისთვის. */
  const viewZoom = (frame, vfWidth, mapW) => frame.zoom - Math.log2((mapW || CARD.MAP_W) / vfWidth);

  /* ---------- გეომეტრია ---------- */

  /** GeoJSON გეომეტრიის ყველა წერტილი LatLng-ებად. */
  function points(geometry) {
    const out = [];
    const walk = (c) => {
      if (!Array.isArray(c)) return;
      if (typeof c[0] === 'number') out.push(L.latLng(c[1], c[0]));
      else c.forEach(walk);
    };
    if (geometry) walk(geometry.coordinates);
    return out;
  }

  /** გეომეტრიის ყველა კოორდინატი fn-ით ([lng,lat] → [lng,lat]); სტრუქტურა უცვლელი, ახალი ობიექტი. */
  function mapCoords(geometry, fn) {
    const walk = (c) => (typeof c[0] === 'number' ? fn(c) : c.map(walk));
    return { type: geometry.type, coordinates: walk(geometry.coordinates) };
  }

  /** პოლიგონის/მულტიპოლიგონის რგოლები [[lng,lat]…][] — მხოლოდ გარე რგოლები. */
  function outerRings(geometry) {
    if (!geometry) return [];
    if (geometry.type === 'Polygon') return [geometry.coordinates[0]];
    if (geometry.type === 'MultiPolygon') return geometry.coordinates.map((p) => p[0]);
    return [];
  }

  /** საზღვრის კიდეებზე წერტილები ~step-ის ბიჯით (ზონებთან შეხების შესამოწმებლად). */
  function densify(geometry, step) {
    const out = [];
    const walkRing = (ring) => {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const pa = CRS.latLngToPoint(L.latLng(a[1], a[0]), 18);
        const pb = CRS.latLngToPoint(L.latLng(b[1], b[0]), 18);
        const n = Math.max(1, Math.ceil(pa.distanceTo(pb) / step));
        for (let k = 0; k < n; k++) out.push(L.point(pa.x + ((pb.x - pa.x) * k) / n, pa.y + ((pb.y - pa.y) * k) / n));
      }
    };
    if (geometry.type === 'Point') out.push(CRS.latLngToPoint(L.latLng(geometry.coordinates[1], geometry.coordinates[0]), 18));
    else if (geometry.type === 'LineString') walkRing(geometry.coordinates);
    else for (const ring of outerRings(geometry)) walkRing(ring);
    return out;
  }

  /**
   * ჩარჩოს მორგება საზღვარზე: მობრუნება −85…90° 5°-ის ბიჯით, აირჩევა ყველაზე დიდი მასშტაბი;
   * თუ 0° თითქმის არ ჩამორჩება, რჩება 0° (წარწერები ჰორიზონტალურად იკითხება).
   * padding — ჩარჩოს წილი, რომელიც კიდეებზე თავისუფალი რჩება. zones — ბარათის დაკავებული
   * ადგილები (კომპასი, QR): საზღვარი მათ ქვეშ არ უნდა მოხვდეს — ჩარჩო იწევს, საჭიროებისას ოდნავ შორდება.
   */
  function fit(geometry, opts) {
    const o = opts || {};
    const pad = o.padding === undefined ? 0.08 : o.padding;
    const mapW = o.mapW || CARD.MAP_W;
    const zones = o.zones || reserved(mapW === CARD.HALF_W ? { building: {} } : null);
    const maxZoom = o.maxZoom || 19.3;
    const Z = 18;
    const pts = points(geometry).map((ll) => CRS.latLngToPoint(ll, Z));
    if (!pts.length) return null;
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const availW = mapW * (1 - 2 * pad);
    const availH = CARD.MAP_H * (1 - 2 * pad);
    let best = null;
    let zero = null;
    for (let b = -85; b <= 90; b += 5) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        const [x, y] = rot(p.x - cx, p.y - cy, b);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const bw = Math.max(maxX - minX, 1);
      const bh = Math.max(maxY - minY, 1);
      const zoom = Z + Math.log2(Math.min(availW / bw, availH / bh));
      const [mx, my] = rot((minX + maxX) / 2, (minY + maxY) / 2, -b);
      const cand = { b, zoom, mx: cx + mx, my: cy + my };
      if (!best || zoom > best.zoom + 1e-9) best = cand;
      if (b === 0) zero = cand;
    }
    if (zero && best.zoom - zero.zoom < 0.15) best = zero;
    // პატარა უბანი (ერთი შენობა) ძალიან ახლოს არ უნდა მოვიდეს — ფილები იბურება, კონტექსტი იკარგება
    best.zoom = Math.min(best.zoom, maxZoom);

    // ზონების არიდება: საზღვრის კიდე კომპასის/QR-ის ადგილში თუ ხვდება, ჩარჩო იწევს (dx, dy — ბარათის
    // პიქსელებში), თუ არ შველის — მოახლოება ცოტათი მცირდება
    const edge = densify(geometry, 12);
    const inZone = (x, y) => zones.some((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
    // გადაწევისას საზღვარი ბარათის კიდეს არ უნდა გასცდეს (თორემ უბნის ნაწილი ბარათზე აღარ ჩანს)
    const edgeGap = 8;
    const hits = (zoom, dx, dy) => {
      const sc = Math.pow(2, zoom - Z);
      for (const p of edge) {
        const [rx, ry] = rot(p.x - best.mx, p.y - best.my, best.b);
        const x = mapW / 2 + rx * sc + dx;
        const y = CARD.MAP_H / 2 + ry * sc + dy;
        if (x < edgeGap || x > mapW - edgeGap || y < edgeGap || y > CARD.MAP_H - edgeGap) return true;
        if (inZone(x, y)) return true;
      }
      return false;
    };
    const shifts = [[0, 0]];
    for (let d = 40; d <= 400; d += 40) shifts.push([0, -d], [0, d], [-d, 0], [d, 0], [-d, -d], [d, d], [-d, d], [d, -d]);
    let found = null;
    for (let zoom = best.zoom; zoom >= best.zoom - 0.6 && !found; zoom -= 0.1) {
      for (const [dx, dy] of shifts) {
        if (!hits(zoom, dx, dy)) {
          found = { zoom, dx, dy };
          break;
        }
      }
    }
    if (!found) found = { zoom: best.zoom, dx: 0, dy: 0 };
    // ჩარჩოს ცენტრი: საზღვარი ბარათზე (dx, dy)-თი გადაიწია → ცენტრი საპირისპიროდ იწევს
    const sc = Math.pow(2, found.zoom - Z);
    const [ox, oy] = rot(-found.dx / sc, -found.dy / sc, -best.b);
    const center = CRS.pointToLatLng(L.point(best.mx + ox, best.my + oy), Z);
    return { lat: center.lat, lng: center.lng, zoom: found.zoom, bearing: (best.b + 360) % 360 };
  }

  /** ჩარჩოს (და მცირე მინდვრის) გეოგრაფიული bbox { s, w, n, e } — OSM-ის მოთხოვნებისთვის. */
  function frameBbox(frame, mapW, margin) {
    const pad = margin === undefined ? 0.06 : margin;
    const hw = ((mapW || CARD.MAP_W) / 2) * (1 + pad);
    const hh = (CARD.MAP_H / 2) * (1 + pad);
    const c = centerPx(frame, frame.zoom);
    const pts = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ].map(([x, y]) => {
      const [rx, ry] = rot(x, y, -frame.bearing);
      return CRS.pointToLatLng(L.point(c.x + rx, c.y + ry), frame.zoom);
    });
    return {
      s: Math.min(...pts.map((p) => p.lat)),
      n: Math.max(...pts.map((p) => p.lat)),
      w: Math.min(...pts.map((p) => p.lng)),
      e: Math.max(...pts.map((p) => p.lng)),
    };
  }

  /** ხაზის ([[lng,lat]…]) ჩამოჭრა bbox-ზე: გარეთ დარჩენილი ნაწილები იშლება, ხაზი ნაწილებად იყოფა.
      თითო მონაკვეთი bbox-ის კიდეზე იჭრება (Liang–Barsky) — მონაკვეთიც, რომლის ორივე ბოლო გარეთაა, მაგრამ ჩარჩოს კვეთს. */
  function clipLine(coords, b) {
    const clipSeg = (p, q) => {
      let t0 = 0;
      let t1 = 1;
      const dx = q[0] - p[0];
      const dy = q[1] - p[1];
      for (const [num, den] of [
        [p[0] - b.w, -dx],
        [b.e - p[0], dx],
        [p[1] - b.s, -dy],
        [b.n - p[1], dy],
      ]) {
        if (den === 0) {
          if (num < 0) return null; // კიდის პარალელურია და გარეთაა
        } else {
          const t = num / den;
          if (den < 0) t0 = Math.max(t0, t);
          else t1 = Math.min(t1, t);
        }
      }
      return t0 <= t1 ? [t0, t1] : null;
    };
    const at = (p, q, t) => (t === 0 ? p : t === 1 ? q : [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    const parts = [];
    let cur = null;
    for (let i = 1; i < coords.length; i++) {
      const p = coords[i - 1];
      const q = coords[i];
      const r = clipSeg(p, q);
      if (!r) {
        if (cur) parts.push(cur);
        cur = null;
        continue;
      }
      if (!cur) cur = [at(p, q, r[0])];
      cur.push(at(p, q, r[1]));
      if (r[1] < 1) {
        parts.push(cur); // ხაზი bbox-იდან გავიდა
        cur = null;
      }
    }
    if (cur) parts.push(cur);
    return parts.filter((pt) => pt.length >= 2 && (pt[0][0] !== pt[pt.length - 1][0] || pt[0][1] !== pt[pt.length - 1][1] || pt.length > 2));
  }

  /**
   * გლუვი ხაზი წერტილებში გავლით (Catmull-Rom → წერტილების მკვრივი სია). coords — [[lng,lat]…];
   * n — მონაკვეთზე ნაბიჯების რაოდენობა. ქალაქის მასშტაბზე lng/lat-ში პირდაპირ ინტერპოლაცია საკმარისია.
   */
  function smoothLine(coords, n) {
    const pts = coords;
    if (!pts || pts.length < 3) return pts ? pts.slice() : [];
    const steps = n || 8;
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        out.push([
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
        ]);
      }
    }
    return out;
  }

  /** ხაზის წერტილების გამარტივება (Douglas–Peucker); pts — [{x,y}] ნებისმიერ სიბრტყეზე, tol — იმავე ერთეულებში. */
  function simplify(pts, tol) {
    if (pts.length <= 2) return pts.slice();
    const sq = tol * tol;
    const keep = new Array(pts.length).fill(false);
    keep[0] = keep[pts.length - 1] = true;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let maxD = 0;
      let idx = -1;
      const ax = pts[a].x;
      const ay = pts[a].y;
      const bx = pts[b].x;
      const by = pts[b].y;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      for (let i = a + 1; i < b; i++) {
        const t = Math.max(0, Math.min(1, ((pts[i].x - ax) * dx + (pts[i].y - ay) * dy) / len2));
        const px = ax + t * dx - pts[i].x;
        const py = ay + t * dy - pts[i].y;
        const d = px * px + py * py;
        if (d > maxD) {
          maxD = d;
          idx = i;
        }
      }
      if (maxD > sq && idx > 0) {
        keep[idx] = true;
        stack.push([a, idx], [idx, b]);
      }
    }
    return pts.filter((p, i) => keep[i]);
  }

  /** ხაზის კოორდინატები დასახატად: გლუვი — მკვრივი მრუდი, სხვაგვარად — როგორც არის. */
  const lineCoords = (feature, n) => (feature.properties && feature.properties.smooth ? smoothLine(feature.geometry.coordinates, n) : feature.geometry.coordinates);

  /** აზიმუტი from → to (0° ჩრდილოეთი, საათის ისრით), მერკატორის სიბრტყეზე. */
  function bearingTo(from, to) {
    const a = CRS.latLngToPoint(L.latLng(from), 18);
    const b = CRS.latLngToPoint(L.latLng(to), 18);
    return (Math.atan2(b.x - a.x, -(b.y - a.y)) / RAD + 360) % 360;
  }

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

  /**
   * „შიდა“ წერტილი QR-ისთვის (LatLng): ყველაზე დიდი ნაწილის ცენტროიდი, თუ საზღვრის შიგნითაა;
   * თუ არა (მაგ. მოხრილი უბანი) — ბადის შიდა წერტილებიდან ცენტროიდთან უახლოესი.
   */
  function innerPoint(geometry) {
    const rings = outerRings(geometry).filter((r) => r && r.length >= 3);
    if (!rings.length) {
      const pts = points(geometry);
      return pts.length ? pts[0] : null;
    }
    const area = (r) => {
      let a = 0;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
      return Math.abs(a / 2);
    };
    const ring = rings.reduce((m, r) => (area(r) > area(m) ? r : m), rings[0]);
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (pointInRing(cx, cy, ring)) return L.latLng(cy, cx);
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    let best = null;
    const N = 40;
    for (let i = 1; i < N; i++) {
      for (let j = 1; j < N; j++) {
        const x = minX + ((maxX - minX) * i) / N;
        const y = minY + ((maxY - minY) * j) / N;
        if (!pointInRing(x, y, ring)) continue;
        const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    return best ? L.latLng(best.y, best.x) : L.latLng(cy, cx);
  }

  /* ---------- QR ---------- */

  /**
   * QR-ის შიგთავსი. gmaps — Google Maps-ის მოკლე ბმული (ტელეფონზე აპს ხსნის, ბრაუზერშიც მუშაობს;
   * მოკლეა → ნაკლები მოდული → ბეჭდვისას ადვილად იკითხება). geo — geo: ბმული (Android-ზე ნებისმიერი
   * რუკის აპი; iOS-ზე არ მუშაობს).
   */
  function qrUrl(qr) {
    if (!qr) return '';
    const lat = Number(qr.lat).toFixed(5);
    const lng = Number(qr.lng).toFixed(5);
    if (qr.mode === 'geo') return `geo:${lat},${lng}`;
    return `https://maps.google.com/?q=${lat},${lng}`;
  }

  /* ---------- კორპუსის სქემა ---------- */

  /** უბნის სახელიდან („კორპ. 1 · სად. 1 · სართ. 1–6“) სქემის პარამეტრები, ან null. */
  function buildingFromName(name) {
    const s = String(name || '');
    // ნომერი — ციფრით იწყება ან ერთი ასოა („კორპუსი 5“, „კორპ. 3ა“, „კორპ. ბ“); „კორპუსები, …“ სქემა არ არის
    const m = s.match(/კორპ(?:უსი|\.)?\s*№?\s*(\d[^\s·,;.]*|[ა-ჰ](?![ა-ჰ]))/);
    const e = s.match(/სად(?:არბაზო|\.)?\s*№?\s*(\d+)/);
    const fl = s.match(/სართ(?:ული|\.)?\s*(\d+)(?:\s*[–—-]\s*(\d+))?/);
    if (!m && !e && !fl) return null;
    // სართული არ წერია — მთელი კორპუსია და არა პირველი სართული
    const from = fl ? Number(fl[1]) : 1;
    const to = fl ? Math.max(from, Number(fl[2] || fl[1])) : 12;
    const entrance = e ? Math.min(6, Math.max(1, Number(e[1]))) : 1;
    return {
      number: m ? m[1] : '',
      floors: Math.max(to, 12),
      // „სად. 3“ — სადარბაზო სქემაზე უნდა იყოს (ადრე 2 სადარბაზო ეწერა და მე-3 მე-2-ად იბეჭდებოდა)
      entrances: Math.max(2, entrance),
      entrance,
      floorFrom: from,
      floorTo: to,
    };
  }

  /** რიგითი რიცხვი: ქართულად 1 → 1-ლი, დანარჩენი → N-ე; რუსულად N-й; ინგლისურად 1st, 2nd, 3rd, Nth. */
  const ordinal = (n) => {
    const lang = typeof self !== 'undefined' && self.I18N ? self.I18N.lang : 'ka';
    if (lang === 'en' && typeof Intl !== 'undefined' && Intl.PluralRules) {
      const suf = { one: 'st', two: 'nd', few: 'rd', other: 'th' }[new Intl.PluralRules('en', { type: 'ordinal' }).select(Number(n))];
      return `${n}${suf || 'th'}`;
    }
    return Number(n) === 1 ? _t('1-ლი') : _t('{n}-ე', { n });
  };

  /* ---------- გზის გაგრძელება ---------- */
  const flat = (o) => {
    const kx = 111320 * Math.cos((o[1] * Math.PI) / 180);
    return ([x, y]) => [(x - o[0]) * kx, (y - o[1]) * 110540];
  };
  /** ხაზის სიგრძე მეტრებში ([lng, lat] წერტილები) */
  function lineLength(line) {
    const p = line.map(flat(line[0]));
    let len = 0;
    for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    return len;
  }
  /** pts-ის ყველა წერტილი line-ზე დევს? (ანუ იგივე გზის ნაწილია და ხელით არ შეუცვლიათ) */
  function liesOn(pts, line, tol = 1) {
    const f = flat(line[0]);
    const q = line.map(f);
    return pts.map(f).every(([x, y]) => {
      for (let i = 1; i < q.length; i++) {
        const [ax, ay] = q[i - 1];
        const dx = q[i][0] - ax;
        const dy = q[i][1] - ay;
        const l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
        if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= tol) return true;
      }
      return false;
    });
  }

  window.CardModel = {
    lineLength,
    liesOn,
    CARD,
    QR_BOX,
    reserved,
    layout,
    frameBbox,
    clipLine,
    smoothLine,
    simplify,
    lineCoords,
    buildingFromName,
    ordinal,
    rot,
    defaults,
    corners,
    toCard,
    fromCard,
    fromView,
    viewZoom,
    points,
    mapCoords,
    outerRings,
    fit,
    bearingTo,
    innerPoint,
    qrUrl,
  };
})();
