'use strict';

/* =========================================================
   რუკის საერთო ნაწილი — ფონის მომწოდებლები (OSM/Esri, Google, Yandex),
   ფონის გადამრთველი და დატრიალების კონტროლი. იყენებს როგორც მენეჯერის
   რუკა (app.js), ისე ბარათის რედაქტორი (card/).
   ========================================================= */
(function () {
  // თარგმანი (i18n.js); თუ არ ჩატვირთულა — ქართული
  const _t = window._t || ((s) => s);
  // რუკის წარწერების ენა ინტერფეისის ენის მიხედვით: Google — hl, Yandex — lang
  const UI_LANG = (window.I18N && window.I18N.lang) || 'ka';
  const HL = { ka: 'ka', ru: 'ru', en: 'en' }[UI_LANG] || 'ka';
  const YA_LANG = { ka: 'ka_GE', ru: 'ru_RU', en: 'en_US' }[UI_LANG] || 'ka_GE';
  const MAX_ZOOM = 20; // მოახლოების ზღვარი; ბოლო საფეხურებზე ფილები იჭიმება (maxNativeZoom)

  /* Yandex-ის ფილები EPSG:3395-შია (ელიფსოიდური მერკატორი), Leaflet კი EPSG:3857-ს (სფერულს)
     ხატავს. შესწორების გარეშე რუკა ჩვენს განედზე ~28 კმ-ით აცდება, ამიტომ ფილის ნომრებსაც და
     ეკრანზე მათ პოზიციასაც თვითონ ვთვლით. */
  const ECC = 0.081819190842621; // WGS84-ის ექსცენტრისიტეტი
  const RAD = Math.PI / 180;
  const TWO_PI = Math.PI * 2;
  const latToY3857 = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / TWO_PI;
  const latToY3395 = (lat) => {
    const s = ECC * Math.sin(lat * RAD);
    return latToY3857(lat) - ((ECC / 2) * Math.log((1 - s) / (1 + s))) / TWO_PI;
  };
  const y3857ToLat = (y) => (2 * Math.atan(Math.exp((0.5 - y) * TWO_PI)) - Math.PI / 2) / RAD;
  const y3395ToLat = (y) => {
    const ts = Math.exp(-(0.5 - y) * TWO_PI);
    let phi = Math.PI / 2 - 2 * Math.atan(ts);
    for (let i = 0; i < 8; i++) {
      const s = ECC * Math.sin(phi);
      const next = Math.PI / 2 - 2 * Math.atan(ts * Math.pow((1 - s) / (1 + s), ECC / 2));
      const done = Math.abs(next - phi) < 1e-12;
      phi = next;
      if (done) break;
    }
    return phi / RAD;
  };

  const YandexLayer = L.TileLayer.extend({
    // 3395-ის ფილის ზედა კიდე -> აბსოლუტური პიქსელი Leaflet-ის (3857) ბადეზე
    _yaPxY(tileY, z) {
      const n = Math.pow(2, z);
      return latToY3857(y3395ToLat(tileY / n)) * n * this.getTileSize().y;
    },
    _getTilePos(coords) {
      const origin = this._level.origin;
      return new L.Point(
        coords.x * this.getTileSize().x - origin.x,
        this._yaPxY(coords.y, coords.z) - origin.y
      );
    },
    _pxBoundsToTileRange(bounds) {
      const size = this.getTileSize();
      const n = Math.pow(2, this._tileZoom);
      const world = n * size.y;
      const toTileY = (px) => latToY3395(y3857ToLat(Math.min(Math.max(px / world, 0), 1))) * n;
      return new L.Bounds(
        new L.Point(Math.floor(bounds.min.x / size.x), Math.floor(toTileY(bounds.min.y))),
        new L.Point(Math.ceil(bounds.max.x / size.x) - 1, Math.ceil(toTileY(bounds.max.y)) - 1)
      );
    },
    createTile(coords, done) {
      const tile = L.TileLayer.prototype.createTile.call(this, coords, done);
      tile._yaCoords = coords;
      return tile;
    },
    _initTile(tile) {
      L.TileLayer.prototype._initTile.call(this, tile);
      const c = tile._yaCoords;
      // 3395-ის ფილა 3857-ის ბადეზე ოდნავ დაბალია — სიმაღლეს ვასწორებთ, რომ ნაკერები არ დარჩეს
      if (c) tile.style.height = Math.ceil(this._yaPxY(c.y + 1, c.z) - this._yaPxY(c.y, c.z)) + 'px';
    },
  });

  /* ფილების წყაროები — ერთი აღწერა ორი მომხმარებლისთვის: Leaflet-ის ფენა (ეკრანზე) და
     ბარათის რენდერერი (canvas). crossOrigin — ფილები canvas-ზეც უნდა დაიხატოს; ყველა მომწოდებელი
     CORS-ს უშვებს. yandex: true — EPSG:3395-ის ბადე (იხ. YandexLayer). */
  const SOURCES = {
    osm: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      maxNativeZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      credit: '© OpenStreetMap contributors',
    },
    esriSat: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      maxNativeZoom: 19,
      attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
      credit: '© Esri, Maxar, Earthstar Geographics',
    },
    esriRef: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      maxNativeZoom: 19,
      opacity: 0.9,
      attribution: '',
      credit: '',
    },
    googleMap: {
      url: `https://mt{s}.google.com/vt/lyrs=m&hl=${HL}&x={x}&y={y}&z={z}`,
      subdomains: '0123',
      maxNativeZoom: 20,
      attribution: '&copy; <a href="https://www.google.com/maps">Google</a>',
      credit: '© Google',
    },
    googleSat: {
      url: `https://mt{s}.google.com/vt/lyrs=s&hl=${HL}&x={x}&y={y}&z={z}`,
      subdomains: '0123',
      maxNativeZoom: 20,
      attribution: '&copy; <a href="https://www.google.com/maps">Google</a>',
      credit: '© Google',
    },
    googleHybrid: {
      url: `https://mt{s}.google.com/vt/lyrs=y&hl=${HL}&x={x}&y={y}&z={z}`,
      subdomains: '0123',
      maxNativeZoom: 20,
      attribution: '&copy; <a href="https://www.google.com/maps">Google</a>',
      credit: '© Google',
    },
    yandexMap: {
      url: `https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&scale=1&lang=${YA_LANG}`,
      yandex: true,
      maxNativeZoom: 19,
      attribution: '&copy; <a href="https://yandex.com/maps/">Yandex</a>',
      credit: '© Yandex',
    },
    yandexSat: {
      url: 'https://core-sat.maps.yandex.net/tiles?l=sat&x={x}&y={y}&z={z}&scale=1',
      yandex: true,
      maxNativeZoom: 19,
      attribution: '&copy; <a href="https://yandex.com/maps/">Yandex</a>',
      credit: '© Yandex',
    },
    yandexSkl: {
      url: `https://core-renderer-tiles.maps.yandex.net/tiles?l=skl&x={x}&y={y}&z={z}&scale=1&lang=${YA_LANG}`,
      yandex: true,
      maxNativeZoom: 19,
      attribution: '',
      credit: '',
    },
  };

  /** Leaflet-ის ფენა წყაროდან; extra — დამატებითი ოფციები (მაგ. pane, opacity). */
  const layerFromSource = (src, extra) => {
    const opts = {
      maxZoom: MAX_ZOOM,
      maxNativeZoom: src.maxNativeZoom,
      crossOrigin: true,
      attribution: src.attribution,
    };
    if (src.subdomains) opts.subdomains = src.subdomains;
    if (src.opacity !== undefined) opts.opacity = src.opacity;
    Object.assign(opts, extra || {});
    return src.yandex ? new YandexLayer(src.url, opts) : L.tileLayer(src.url, opts);
  };

  // იკონები icons.js-იდან (JW Hub-ის ბრენდ-ბუქი); თუ არ ჩატვირთულა — მხოლოდ წარწერა
  const icon = (name) => (typeof window.ico === 'function' ? window.ico(name) : '');

  // ფენის სტილები — ერთი და იგივე სამი ღილაკი ყველა მომწოდებელთან
  const STYLES = [
    { key: 'streets', icon: 'map', label: _t('რუკა') },
    { key: 'satellite', icon: 'globe', label: _t('სატელიტი') },
    { key: 'hybrid', icon: 'layers', label: _t('ჰიბრიდი') },
  ];

  // ყველა მომწოდებელი უფასოა და გასაღებს არ ითხოვს; სტილი = წყაროების სია (ქვემოდან ზემოთ)
  const PROVIDERS = [
    {
      key: 'osm',
      label: 'OpenStreetMap',
      styles: { streets: ['osm'], satellite: ['esriSat'], hybrid: ['esriSat', 'esriRef'] },
    },
    {
      key: 'google',
      label: 'Google',
      styles: { streets: ['googleMap'], satellite: ['googleSat'], hybrid: ['googleHybrid'] },
    },
    {
      key: 'yandex',
      label: 'Yandex',
      styles: { streets: ['yandexMap'], satellite: ['yandexSat'], hybrid: ['yandexSat', 'yandexSkl'] },
    },
  ];

  /** მომწოდებლის სტილის წყაროები (რენდერერისთვის); უცნობი → OSM ქუჩები. */
  function tileSources(providerKey, styleKey) {
    const p = PROVIDERS.find((x) => x.key === providerKey) || PROVIDERS[0];
    const keys = p.styles[styleKey] || p.styles.streets;
    return keys.map((k) => ({ key: k, ...SOURCES[k] }));
  }

  /** Leaflet-ის ფენა სტილისთვის: ერთი წყარო — TileLayer, რამდენიმე — LayerGroup. */
  function layerFor(providerKey, styleKey) {
    const layers = tileSources(providerKey, styleKey).map(layerFromSource);
    return layers.length === 1 ? layers[0] : L.layerGroup(layers);
  }

  const providerOf = (key) => PROVIDERS.find((p) => p.key === key) || PROVIDERS[0];
  const lsGet = (k) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  const lsSet = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
      /* ignore */
    }
  };

  /**
   * ფონის ფენა + გადამრთველი (მარჯვენა ზედა კუთხე).
   * opts.storage — localStorage-ის გასაღებების პრეფიქსი ('' → mapBase/mapProvider, როგორც აქამდე);
   * opts.provider/style — საწყისი არჩევანი (შენახულზე წინ); opts.onChange({provider, style}).
   * აბრუნებს { set(providerKey, styleKey), get() → { provider, style, layer } }.
   */
  function attachBasemaps(map, opts) {
    const o = opts || {};
    const prefix = o.storage || '';
    const keyStyle = prefix ? `${prefix}Base` : 'mapBase';
    const keyProvider = prefix ? `${prefix}Provider` : 'mapProvider';
    const cache = {}; // ერთხელ შექმნილი ფენა ხელახლა გამოიყენება
    let current = null; // { provider, style, layer }
    let root = null;

    const cached = (provider, style) => {
      const key = `${provider.key}:${style}`;
      if (!cache[key]) cache[key] = layerFor(provider.key, style);
      return cache[key];
    };
    const set = (providerKey, styleKey) => {
      const provider = providerOf(providerKey);
      const style = provider.styles[styleKey] ? styleKey : 'streets';
      if (current && current.provider === provider && current.style === style) return;
      const layer = cached(provider, style);
      if (current) map.removeLayer(current.layer);
      layer.addTo(map);
      current = { provider, style, layer };
      if (root) {
        root.querySelectorAll('.basemap-btn').forEach((b) => b.classList.toggle('active', b.dataset.base === style));
        const sel = root.querySelector('.basemap-provider');
        if (sel) sel.value = provider.key;
      }
      if (!o.noStorage) {
        lsSet(keyStyle, style);
        lsSet(keyProvider, provider.key);
      }
      if (o.onChange) o.onChange({ provider: provider.key, style });
    };

    const Control = L.Control.extend({
      options: { position: o.position || 'topright' },
      onAdd() {
        const div = L.DomUtil.create('div', 'basemap-switch');
        L.DomEvent.disableClickPropagation(div);
        L.DomEvent.disableScrollPropagation(div);
        div.innerHTML =
          `<div class="basemap-styles">` +
          STYLES.map(
            (s) =>
              `<button type="button" class="basemap-btn" data-base="${s.key}" title="${s.label}">${icon(s.icon)}<span class="txt">${s.label}</span></button>`
          ).join('') +
          `</div><select class="basemap-provider" title="${_t('რუკის მომწოდებელი')}">` +
          PROVIDERS.map((p) => `<option value="${p.key}">${p.label}</option>`).join('') +
          `</select>`;
        div.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-base]');
          if (btn) set(current.provider.key, btn.dataset.base);
        });
        div.addEventListener('change', (e) => {
          if (e.target.classList.contains('basemap-provider')) set(e.target.value, current.style);
        });
        root = div;
        return div;
      },
    });
    map.addControl(new Control());
    set(o.provider || lsGet(keyProvider) || 'osm', o.style || lsGet(keyStyle) || 'streets');
    return { set, get: () => current };
  }

  /** ფენის (ან ფენების ჯგუფის) გამჭვირვალობა. */
  function setLayerOpacity(layer, v) {
    if (!layer) return;
    if (layer.setOpacity) layer.setOpacity(v);
    else if (layer.eachLayer) layer.eachLayer((l) => l.setOpacity && l.setOpacity(v));
  }

  /* ---------- დატრიალება ---------- */
  const bearing = (map) => {
    const deg = map && map.getBearing ? map.getBearing() : 0;
    return ((Math.round(deg) % 360) + 360) % 360;
  };
  const setBearing = (map, deg) => {
    if (map && map.setBearing) map.setBearing(((Math.round(deg) % 360) + 360) % 360);
  };

  /**
   * Ctrl + თაგვის გადათრევა = რუკის დატრიალება (როგორც Google Maps-ში): კუთხე რუკის ცენტრის
   * მიმართ იზომება, ისარი თაგვს მიჰყვება. mousedown capture-ფაზაში იჭერს, რომ Leaflet-მა
   * გადათრევა არ დაიწყოს.
   */
  function ctrlDragRotate(map) {
    const handle = { enabled: true, enable: () => (handle.enabled = true), disable: () => (handle.enabled = false) };
    if (!map.setBearing) return handle;
    const container = map.getContainer();
    let active = null; // { startBearing, startAngle }
    const angleAt = (e) => {
      const r = container.getBoundingClientRect();
      return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
    };
    container.addEventListener(
      'mousedown',
      (e) => {
        if (!handle.enabled || !e.ctrlKey || e.button !== 0) return;
        if (e.target.closest('.leaflet-control, .leaflet-popup, .leaflet-marker-icon')) return;
        active = { startBearing: map.getBearing(), startAngle: angleAt(e) };
        container.classList.add('rotating');
        e.preventDefault();
        e.stopPropagation();
      },
      true
    );
    window.addEventListener('mousemove', (e) => {
      if (!active) return;
      map.setBearing(active.startBearing + (angleAt(e) - active.startAngle));
      e.preventDefault();
    });
    window.addEventListener('mouseup', () => {
      if (!active) return;
      active = null;
      container.classList.remove('rotating');
      map.setBearing(bearing(map)); // მთელ გრადუსზე დაყრდნობა
    });
    return handle;
  }

  /** კომპასის კონტროლი: ⟲ / ჩრდილოეთი / ⟳ (15°-იანი ბიჯით). */
  function rotateControl(map, opts) {
    const o = opts || {};
    const Control = L.Control.extend({
      options: { position: o.position || 'topright' },
      onAdd(m) {
        const div = L.DomUtil.create('div', 'rotate-ctrl');
        L.DomEvent.disableClickPropagation(div);
        L.DomEvent.disableScrollPropagation(div);
        div.innerHTML =
          `<button type="button" class="rot-btn" data-rot="-15" title="${_t('დატრიალება მარცხნივ (15°)')}">${icon('rotate-ccw')}<span class="sr-only">${_t('მარცხნივ')}</span></button>` +
          `<button type="button" class="rot-btn compass" data-rot="n" title="${_t('ჩრდილოეთით დაბრუნება')}">` +
          '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
          '<polygon class="n" points="12,3 16,14 12,11.5 8,14"></polygon>' +
          '<polygon class="s" points="12,21 8,10 12,12.5 16,10"></polygon></svg>' +
          '<span class="deg">0°</span></button>' +
          `<button type="button" class="rot-btn" data-rot="15" title="${_t('დატრიალება მარჯვნივ (15°)')}">${icon('rotate-cw')}<span class="sr-only">${_t('მარჯვნივ')}</span></button>`;
        div.addEventListener('click', (e) => {
          const b = e.target.closest('[data-rot]');
          if (!b) return;
          if (b.dataset.rot === 'n') setBearing(m, 0);
          else setBearing(m, bearing(m) + Number(b.dataset.rot));
        });
        const needle = div.querySelector('svg');
        const degEl = div.querySelector('.deg');
        this._sync = () => {
          const deg = bearing(m);
          needle.style.transform = 'rotate(' + deg + 'deg)';
          degEl.textContent = deg + '°';
          div.classList.toggle('turned', deg !== 0);
        };
        m.on('rotate', this._sync);
        this._sync();
        return div;
      },
      onRemove(m) {
        m.off('rotate', this._sync);
      },
    });
    const ctrl = new Control();
    map.addControl(ctrl);
    return ctrl;
  }

  window.MapKit = {
    MAX_ZOOM,
    STYLES,
    PROVIDERS,
    YandexLayer,
    SOURCES,
    tileSources,
    layerFor,
    layerFromSource,
    providerOf,
    latToY3857,
    latToY3395,
    y3857ToLat,
    y3395ToLat,
    attachBasemaps,
    setLayerOpacity,
    rotateControl,
    ctrlDragRotate,
    bearing,
    setBearing,
  };
})();
