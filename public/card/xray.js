'use strict';

/* =========================================================
   რენტგენი — სახლების უკეთ დასანახად რედაქტორში (ბარათზე არ იხატება):
   1) სატელიტი ქუჩების რუკის ზემოდან, გამჭვირვალობით (Esri / Google / Yandex — სხვადასხვა
      თარიღის სურათებია, სახლი ერთში შეიძლება ჩანდეს, მეორეში არა);
   2) ფილტრები: კონტრასტი, შავ-თეთრი, „კონტურები“ (SVG feConvolveMatrix — სახურავების
      კიდეები შავ ხაზებად, ფონი გამჭვირვალე; GPU-ზე ითვლება, CORS-ს არ საჭიროებს);
   3) შენობები OSM-იდან (Overpass API) კონტურებით და სახლის ნომრებით — სახლის წერტილი
      შენობაზე დაწკაპუნებით ცენტრში ჯდება (იხ. tools.js).
   ========================================================= */
(function () {
  // საჯარო Overpass სერვერები — გადატვირთვისას (504/429) მომდევნო იცდება
  const OVERPASS = [
    'https://overpass-api.de/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  const MAX_AREA_KM2 = 4; // Overpass-ის მოთხოვნა ამაზე დიდ არეზე არ იგზავნება
  const SATS = [
    { key: '', label: _t('გამორთული') },
    { key: 'esriSat', label: 'Esri' },
    { key: 'googleSat', label: 'Google' },
    { key: 'yandexSat', label: 'Yandex' },
  ];
  const FILTERS = [
    { key: 'none', label: _t('ჩვეულებრივი'), css: '' },
    { key: 'contrast', label: _t('კონტრასტი'), css: 'contrast(1.7) saturate(0.5) brightness(1.05)' },
    { key: 'gray', label: _t('შავ-თეთრი'), css: 'grayscale(1) contrast(1.9)' },
    { key: 'edges', label: _t('კონტურები'), css: 'url(#xrayEdges)' },
  ];

  let ctx = null; // { map, $, toast, card(), markDirty() }
  let satLayer = null;
  let satKey = '';
  let osmGroup = null;
  let osmFeatures = []; // { ring: [[lng,lat]…], centroid: LatLng, number }
  const osmCache = new Map(); // bbox → elements

  const $ = (sel) => document.querySelector(sel);

  /* ---------- სატელიტი და ფილტრები ---------- */
  function setSat(key) {
    const map = ctx.map;
    if (satLayer) {
      map.removeLayer(satLayer);
      satLayer = null;
    }
    satKey = key && MapKit.SOURCES[key] ? key : '';
    if (satKey) {
      satLayer = MapKit.layerFromSource(MapKit.SOURCES[satKey], {
        pane: 'xray',
        opacity: Number($('#xrayOpacity').value) / 100,
        attribution: '',
      });
      satLayer.addTo(map);
    }
    $('#xraySat').value = satKey;
    $('#xrayOpacity').disabled = !satKey;
    persist();
  }

  function setOpacity(pct) {
    $('#xrayOpacityOut').textContent = `${pct}%`;
    if (satLayer) satLayer.setOpacity(pct / 100);
    persist();
  }

  function setFilter(key) {
    const f = FILTERS.find((x) => x.key === key) || FILTERS[0];
    ctx.map.getPane('xray').style.filter = f.css;
    document.querySelectorAll('#xrayFilters [data-filter]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.filter === f.key ? 'true' : 'false'));
    persist();
  }

  function currentFilter() {
    const b = document.querySelector('#xrayFilters [aria-pressed="true"]');
    return b ? b.dataset.filter : 'none';
  }

  function persist() {
    const card = ctx.card();
    if (!card) return;
    const next = { sat: satKey || null, opacity: Number($('#xrayOpacity').value) / 100, filter: currentFilter() };
    const prev = card.xray || {};
    if (prev.sat === next.sat && prev.opacity === next.opacity && prev.filter === next.filter) return;
    card.xray = next;
    ctx.markDirty();
  }

  /** ბარათის ჩატვირთვისას — შენახული პარამეტრების აღდგენა. */
  function apply(xray) {
    const x = xray || {};
    $('#xrayOpacity').value = Math.round((x.opacity === undefined ? 0.6 : x.opacity) * 100);
    $('#xrayOpacityOut').textContent = `${$('#xrayOpacity').value}%`;
    setSat(x.sat || '');
    setFilter(x.filter || 'none');
  }

  /* ---------- OSM შენობები ---------- */
  const bboxOf = (map) => {
    const b = map.getBounds();
    return { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() };
  };
  const areaKm2 = (b) => {
    const lat = ((b.s + b.n) / 2) * (Math.PI / 180);
    return (b.n - b.s) * 111 * (b.e - b.w) * 111 * Math.cos(lat);
  };

  /** Overpass-ის მოთხოვნა bbox-ზე; what — 'buildings' | 'roads'. პასუხი ქეშირდება. */
  async function fetchOverpass(b, what) {
    const kind = what || 'buildings';
    const key = kind + ':' + [b.s, b.w, b.n, b.e].map((v) => v.toFixed(4)).join(',');
    if (osmCache.has(key)) return osmCache.get(key);
    const bbox = `${b.s},${b.w},${b.n},${b.e}`;
    const q =
      kind === 'roads'
        ? `[out:json][timeout:25];(way["highway"](${bbox}););out geom;`
        : `[out:json][timeout:25];(way["building"](${bbox});node["addr:housenumber"](${bbox}););out geom;`;
    let lastErr = null;
    for (const ep of OVERPASS) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      try {
        const res = await fetch(ep, {
          method: 'POST',
          body: 'data=' + encodeURIComponent(q),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`${res.status}`);
        const json = await res.json();
        osmCache.set(key, json.elements || []);
        return json.elements || [];
      } catch (e) {
        lastErr = e;
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error(_t('Overpass სერვერები არ პასუხობს ({error}) — სცადეთ ცოტა ხანში', { error: lastErr ? lastErr.message : '' }));
  }

  function centroidOf(ring) {
    let x = 0;
    let y = 0;
    for (const p of ring) {
      x += p[0];
      y += p[1];
    }
    return L.latLng(y / ring.length, x / ring.length);
  }

  // ბოლოს დახატული შენობები („ნომრების“ ჩართვა-გამორთვისას თავიდან იხატება; ქეშის ბოლო ჩანაწერი
  // შეიძლება გზები იყოს — ისინი შენობებად იხატებოდა)
  let lastBuildings = null;
  function renderOsm(elements) {
    clearOsm();
    lastBuildings = elements;
    osmGroup = L.featureGroup();
    osmFeatures = [];
    const showNumbers = $('#osmNumbers').checked;
    for (const el of elements) {
      if (el.type === 'way' && el.geometry && el.geometry.length >= 3) {
        const ring = el.geometry.map((p) => [p.lon, p.lat]);
        const number = (el.tags && el.tags['addr:housenumber']) || '';
        const centroid = centroidOf(ring);
        osmFeatures.push({ ring, centroid, number });
        L.polygon(
          ring.map((c) => [c[1], c[0]]),
          { pane: 'osm', color: '#4b5563', weight: 1, fillColor: '#9ca3af', fillOpacity: 0.18, interactive: false, pmIgnore: true }
        ).addTo(osmGroup);
        if (showNumbers && number) addNumber(centroid, number);
      } else if (el.type === 'node' && el.tags && el.tags['addr:housenumber']) {
        if (showNumbers) addNumber(L.latLng(el.lat, el.lon), el.tags['addr:housenumber']);
      }
    }
    osmGroup.addTo(ctx.map);
    $('#xrayInfo').textContent = 'OSM: ' + _t('{n} შენობა ამ არეში', { n: osmFeatures.length });
  }

  function addNumber(latlng, text) {
    L.marker(latlng, {
      pane: 'osmLabels',
      interactive: false,
      pmIgnore: true,
      icon: L.divIcon({ className: 'osm-num', html: `<span>${String(text).replace(/[<>&]/g, '')}</span>`, iconSize: [0, 0] }),
    }).addTo(osmGroup);
  }

  function clearOsm() {
    if (osmGroup) ctx.map.removeLayer(osmGroup);
    osmGroup = null;
    osmFeatures = [];
    $('#xrayInfo').textContent = '';
  }

  async function loadBuildings() {
    const b = bboxOf(ctx.map);
    const km2 = areaKm2(b);
    if (km2 > MAX_AREA_KM2) return ctx.toast(_t('არე ძალიან დიდია ({area} კმ²) — მოაახლოვეთ რუკა', { area: km2.toFixed(1) }), 'error');
    const btn = $('#btnOsmBuildings');
    btn.disabled = true;
    $('#xrayInfo').textContent = _t('OSM-იდან იტვირთება…');
    try {
      renderOsm(await fetchOverpass(b));
    } catch (e) {
      $('#xrayInfo').textContent = '';
      ctx.toast(_t('შენობები ვერ ჩაიტვირთა: {error}', { error: e.message }), 'error');
    } finally {
      btn.disabled = false;
    }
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

  /** შენობა, რომელშიც წერტილი ხვდება (სახლის წერტილის ცენტრში დასასმელად), ან null. */
  function buildingAt(latlng) {
    return osmFeatures.find((f) => pointInRing(latlng.lng, latlng.lat, f.ring)) || null;
  }

  /* ---------- init ---------- */
  function init(c) {
    ctx = c;
    const map = ctx.map;
    // leaflet-rotate: ფილები და ვექტორები მბრუნავ პანეშია (rotatePane), მარკერები — უმბრუნავში;
    // ჩვეულებრივი createPane() mapPane-ში ქმნის და ფილები არასწორად ლაგდება
    const rotatePane = map.getPane('rotatePane') || undefined;
    const norotatePane = map.getPane('norotatePane') || undefined;
    map.createPane('xray', rotatePane);
    map.getPane('xray').style.zIndex = 250;
    map.getPane('xray').style.pointerEvents = 'none';
    map.createPane('osm', rotatePane);
    map.getPane('osm').style.zIndex = 380;
    map.createPane('osmLabels', norotatePane);
    map.getPane('osmLabels').style.zIndex = 385;
    map.getPane('osmLabels').style.pointerEvents = 'none';

    $('#xraySat').innerHTML = SATS.map((s) => `<option value="${s.key}">${s.label}</option>`).join('');
    $('#xrayFilters').innerHTML = FILTERS.map(
      (f) => `<button type="button" class="btn sm" data-filter="${f.key}" aria-pressed="${f.key === 'none'}">${f.label}</button>`
    ).join('');
    $('#xraySat').addEventListener('change', (e) => setSat(e.target.value));
    $('#xrayOpacity').addEventListener('input', (e) => setOpacity(Number(e.target.value)));
    $('#xrayFilters').addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]');
      if (b) setFilter(b.dataset.filter);
    });
    $('#btnOsmBuildings').addEventListener('click', loadBuildings);
    $('#btnOsmClear').addEventListener('click', clearOsm);
    $('#osmNumbers').addEventListener('change', () => {
      if (osmGroup && lastBuildings) renderOsm(lastBuildings);
    });
    apply(null);
  }

  /** OSM-ის გზები bbox-ში: [{ id, highway, name, coords: [[lng,lat]…] }]. */
  async function fetchRoads(b) {
    const els = await fetchOverpass(b, 'roads');
    return els
      .filter((el) => el.type === 'way' && el.geometry && el.geometry.length >= 2 && el.tags && el.tags.highway)
      .map((el) => ({ id: el.id, highway: el.tags.highway, name: el.tags.name || el.tags['name:ka'] || '', coords: el.geometry.map((p) => [p.lon, p.lat]) }));
  }

  window.CardXray = { init, apply, buildingAt, clearOsm, fetchRoads, areaKm2 };
})();
