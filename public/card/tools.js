'use strict';

/* =========================================================
   ნახაზების ინსტრუმენტები (Geoman): სახლი, შენობა, არე, გზა/ბილიკი/მდინარე, წარწერა, ისარი;
   რედაქტირება (მონიშვნა, გადატანა, გადიდება, ჯგუფები, წერტილები), წაშლა, Undo/Redo; უბნის საზღვრის რედაქტირება/დახაზვა.
   ერთადერთი წყარო — card.overlays (GeoJSON Feature-ები properties.kind-ით); Leaflet-ის
   ფენები ყოველ ცვლილებაზე მოდელიდან თავიდან იხატება. სტილები ერთიანია (პრესეტები),
   ბარათზე იგივე სახეობები render.js-ის STYLE-ით იხატება.
   ========================================================= */
(function () {
  const RED = '#e53935';
  const TOOLS = [
    { key: 'house', icon: 'circle-dot', label: _t('სახლი'), hint: _t('დააწკაპუნეთ სახლზე — წერტილი დაისმება (OSM-ის შენობაზე — მის ცენტრში). Esc — დასრულება.') },
    { key: 'building', icon: 'square', label: _t('შენობა'), hint: _t('შემოხაზეთ შენობა კუთხეებზე დაწკაპუნებით; დასასრულებლად პირველ წერტილზე დააწკაპუნეთ.') },
    { key: 'area', icon: 'shape', label: _t('არე'), hint: _t('დამატებითი არე (მაგ. უბნის მეორე ნაწილი) — პოლიგონი წითელი კონტურით.') },
    { key: 'road', icon: 'minus', label: _t('გზა'), hint: _t('გზა წერტილებით; ბოლო წერტილზე ორჯერ დააწკაპუნეთ.') },
    { key: 'path', icon: 'dashed', label: _t('ბილიკი'), hint: _t('წყვეტილი ხაზი — ბილიკი, საველე გზა.') },
    { key: 'river', icon: 'waves', label: _t('მდინარე'), hint: _t('ლურჯი ხაზი — მდინარე, არხი.') },
    { key: 'label', icon: 'text', label: _t('წარწერა'), hint: _t('დააწკაპუნეთ, სადაც წარწერა უნდა იყოს — ტექსტს იქვე შეიყვანთ.') },
    { key: 'arrow', icon: 'arrow-right', label: _t('ისარი'), hint: _t('ისარი: საწყისიდან ბოლომდე წერტილებით; ბოლოზე ორჯერ დააწკაპუნეთ.') },
  ];
  const LINE_KINDS = ['road', 'path', 'river', 'arrow'];
  const LABEL_SIZES = { S: 28, M: 40, L: 56 }; // ბარათის პიქსელები (იგივე, რაც render.js)
  const HISTORY_MAX = 60;

  let ctx = null; // { map, card(), territory(), frame(), markDirty(), toast, saveGeometry(geometry), viewer() }
  let map = null;
  let tool = null; // TOOLS key | 'edit' | 'remove' | null
  let group = null; // ნახაზების ფენები
  let layers = []; // index → ძირითადი ფენა
  let history = [];
  let future = [];
  let boundaryEdit = null; // { layer, mode: 'edit' | 'draw' }
  let popup = null;
  let freehand = false; // ✍ თავისუფალი ხაზი — თაგვის გადათრევით, ფანქარივით; Shift-ითაც ერთი შტრიხისთვის
  let stroke = null; // მიმდინარე შტრიხი { pts: [containerPoint…], line: L.polyline, kind }
  let swallowClick = false; // შტრიხის შემდეგ Leaflet-ის click არ უნდა მოხვდეს Geoman-ს
  // აშვების შემდეგ ბრაუზერის click მაშინვე მოდის — მხოლოდ ის უნდა ჩაიყლაპოს, არა მომხმარებლის შემდეგი დაწკაპუნება
  const SWALLOW_MS = 80;
  let hovered = null; // ნახაზი, რომელზეც კურსორია (Ctrl+ბორბალი, [ ] — ზომა)
  let toolScale = 1; // ახალი ნახაზების ზომა (პანელის სლაიდერი)
  const SCALE_MIN = 0.3;
  const SCALE_MAX = 4;
  const scaleOf = (f) => (f && f.properties && Number.isFinite(f.properties.scale) && f.properties.scale > 0 ? f.properties.scale : 1);

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const overlays = () => ctx.card().overlays;

  /* ---------- მასშტაბი ეკრანზე ----------
     ბარათის პიქსელი → ეკრანის პიქსელი: 2^(რუკის zoom − ჩარჩოს zoom); ჩარჩოს გარეშე — ვიზირით. */
  function screenScale() {
    const f = ctx.frame();
    const z = map.getZoom();
    if (f) return Math.pow(2, z - f.zoom);
    return ctx.vfWidth() / ctx.mapW();
  }
  /** ჩარჩო delta°-ით მობრუნდა: ქუჩის გასწვრივ დაწერილი სახელები ქუჩას მიჰყვება. ჰორიზონტალური (0°) ჰორიზონტალური რჩება.
      ისტორიაც ბრუნდება — თორემ „უკან“ სახელს ძველი ჩარჩოს კუთხეს დაუბრუნებდა. */
  function rotateLabels(delta) {
    if (!delta) return;
    const turn = (list) => {
      for (const f of list) {
        const p = f.properties || {};
        if (p.kind !== 'label' || !(p.along || p.rotation)) continue;
        let r = Math.round((p.rotation || 0) + delta) % 180;
        if (r > 90) r -= 180;
        if (r <= -90) r += 180;
        p.rotation = r;
        p.along = true;
      }
      return list;
    };
    turn(overlays());
    history = history.map((h) => JSON.stringify(turn(JSON.parse(h))));
    future = future.map((h) => JSON.stringify(turn(JSON.parse(h))));
  }

  /** წარწერის მობრუნება ეკრანზე: ბარათის კუთხე + (ჩარჩოს bearing − რუკის bearing). */
  function screenRotation(r) {
    const f = ctx.frame();
    const fb = f ? f.bearing : MapKit.bearing(map);
    return (r || 0) + MapKit.bearing(map) - fb;
  }

  /* ---------- ისტორია ---------- */
  function snapshot() {
    if (popup) closePopup(); // ღია ფორმის ცვლილება ჯერ თავის ადგილას ჩაიწერება, თორემ Ctrl+Z-ის რიგი ირევა
    history.push(JSON.stringify(overlays()));
    if (history.length > HISTORY_MAX) history.shift();
    future = [];
    updateHistoryUi();
  }
  function undo() {
    if (popup) closePopup();
    if (!history.length) return;
    future.push(JSON.stringify(overlays()));
    ctx.card().overlays = JSON.parse(history.pop());
    pruneSelection();
    afterModelChange();
  }
  function redo() {
    if (popup) closePopup();
    if (!future.length) return;
    history.push(JSON.stringify(overlays()));
    ctx.card().overlays = JSON.parse(future.pop());
    pruneSelection();
    afterModelChange();
  }
  function updateHistoryUi() {
    $('#btnUndo').disabled = !history.length;
    $('#btnRedo').disabled = !future.length;
  }
  function afterModelChange() {
    ctx.markDirty();
    render();
    updateHistoryUi();
  }
  /** ახალი ბარათის ჩატვირთვისას ისტორია ნულდება. */
  function reset() {
    history = [];
    future = [];
    selected = new Set();
    // ცარიელი წარწერა (ფორმა დაუსრულებელი დარჩა) — უსარგებლოა
    const card = ctx.card();
    if (card) card.overlays = card.overlays.filter((f) => !(f.properties && f.properties.kind === 'label' && !String(f.properties.text || '').trim()));
    setTool(null);
    cancelBoundary();
    render();
    updateHistoryUi();
  }

  /* ---------- ფენების დახატვა მოდელიდან ---------- */
  const lineStyle = (kind, s) =>
    ({
      road: { color: '#fff', weight: Math.max(2, 8 * s) },
      path: { color: '#8d8d8d', weight: Math.max(1.5, 4 * s), dashArray: `${10 * s} ${8 * s}` },
      river: { color: '#7dd3fc', weight: Math.max(2, 8 * s) },
      arrow: { color: '#111', weight: Math.max(2, 6 * s) },
    })[kind];

  function render() {
    if (group) map.removeLayer(group);
    group = L.featureGroup();
    layers = [];
    const s0 = screenScale();
    const hoveredIdx = hovered ? hovered._ov : null; // გადახატვის შემდეგ იგივე ნახაზი რჩება „კურსორქვეშა“
    hovered = null;
    const wasEditing = map.pm.globalEditModeEnabled();
    const wasRemoving = map.pm.globalRemovalModeEnabled();
    const raw = wasEditing; // რედაქტირებისას — ნედლი წერტილები, არა გლუვი მრუდი
    // გზების ნაცრისფერი კიდეები ჯერ ყველა ერთად, მერე თეთრი ხაზები — გადაკვეთაზე კიდე ხაზს არ გადაფარავს
    for (const f of overlays()) {
      if (!f.properties || f.properties.kind !== 'road' || f.geometry.type !== 'LineString') continue;
      const latlngs = (raw ? f.geometry.coordinates : CardModel.lineCoords(f)).map((c) => [c[1], c[0]]);
      L.polyline(latlngs, { color: '#9e9e9e', weight: Math.max(3, 12 * s0 * scaleOf(f)), interactive: false, pmIgnore: true }).addTo(group);
    }
    overlays().forEach((f, i) => {
      const p = f.properties || {};
      const g = f.geometry;
      const s = s0 * scaleOf(f); // ეკრანული ზომა = ბარათის ზომა × ნახაზის scale
      let layer = null;
      if (p.kind === 'house' && g.type === 'Point') {
        layer = L.circleMarker([g.coordinates[1], g.coordinates[0]], {
          radius: Math.max(4, 9 * s),
          color: '#fff',
          weight: Math.max(1.5, 3 * s),
          fillColor: RED,
          fillOpacity: 1,
        });
        if (p.label) {
          layer.bindTooltip(esc(p.label), { permanent: true, direction: 'right', className: 'house-lbl', offset: [Math.max(4, 9 * s), 0] });
        }
      } else if (p.kind === 'label' && g.type === 'Point') {
        const size = LABEL_SIZES[p.size] || LABEL_SIZES.M;
        layer = L.marker([g.coordinates[1], g.coordinates[0]], {
          icon: L.divIcon({
            className: 'ov-label-wrap',
            html: `<span class="ov-label" style="font-size:${Math.max(10, size * s)}px;transform:rotate(${screenRotation(p.rotation)}deg)">${esc(p.text || '')}</span>`,
            iconSize: [0, 0],
          }),
        });
      } else if (LINE_KINDS.includes(p.kind) && g.type === 'LineString') {
        const latlngs = (raw ? g.coordinates : CardModel.lineCoords(f)).map((c) => [c[1], c[0]]);
        layer = L.polyline(latlngs, lineStyle(p.kind, s));
        if (p.kind === 'arrow' && latlngs.length >= 2) {
          const a = latlngs[latlngs.length - 2];
          const b = latlngs[latlngs.length - 1];
          const pa = map.latLngToContainerPoint(a);
          const pb = map.latLngToContainerPoint(b);
          const deg = (Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180) / Math.PI;
          L.marker(b, {
            interactive: false,
            pmIgnore: true,
            icon: L.divIcon({ className: 'ov-arrowhead-wrap', html: `<span class="ov-arrowhead" style="transform:rotate(${deg}deg);font-size:${Math.max(14, 30 * s)}px">➤</span>`, iconSize: [0, 0] }),
          }).addTo(group);
        }
      } else if ((p.kind === 'area' || p.kind === 'building') && (g.type === 'Polygon' || g.type === 'MultiPolygon')) {
        const coords = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
        const latlngs = coords.map((poly) => poly.map((ring) => ring.map((c) => [c[1], c[0]])));
        layer = L.polygon(g.type === 'Polygon' ? latlngs[0] : latlngs, {
          color: RED,
          weight: p.kind === 'building' ? Math.max(2, 7 * s) : Math.max(2, 4 * s),
          fillColor: RED,
          fillOpacity: p.kind === 'building' ? 0.06 : 0.13,
        });
      }
      if (!layer) return;
      layer._ov = i;
      layer.on('mouseover', () => (hovered = layer));
      layer.on('mouseout', () => {
        if (hovered === layer) hovered = null;
      });
      layer.on('click', (e) => onLayerClick(e, layer));
      layer.on('mousedown', (e) => onLayerDown(e, layer));
      layer.on('contextmenu', (e) => onLayerContext(e, layer));
      layer.on('pm:edit pm:dragend pm:markerdragend', () => syncFromLayer(layer));
      layer.addTo(group);
      layers[i] = layer;
    });
    group.addTo(map);
    if (hoveredIdx !== null && layers[hoveredIdx]) hovered = layers[hoveredIdx];
    // გლობალური რეჟიმი ახალ ფენებზეც უნდა გავრცელდეს
    if (wasEditing) {
      map.pm.disableGlobalEditMode();
      map.pm.enableGlobalEditMode(EDIT_OPTS);
    }
    if (wasRemoving) {
      map.pm.disableGlobalRemovalMode();
      map.pm.enableGlobalRemovalMode();
    }
    applySelection();
  }

  /* ---------- მონიშვნა, გადატანა, გადიდება, ჯგუფები (რედაქტირების რეჟიმი) ----------
     რედაქტირებისას ნახაზი დაწკაპუნებით ინიშნება და მთლიანად გადაითრევა (Shift — რამდენიმე; Shift+გადათრევა
     ცარიელ ადგილას — ჩარჩოთი; Ctrl+A — ყველა). მონიშნულების გარშემო ჩარჩო სახელურებით — გეომეტრიის გადიდება
     (კუთხე — პროპორციულად, გვერდი — ერთი ღერძით, Alt — ცენტრიდან). ყველა გარდაქმნა ეკრანის წერტილებში ითვლება —
     მობრუნებულ რუკაზეც სწორია. ჯგუფი (properties.group) ერთად ინიშნება; Alt+დაწკაპუნება — მხოლოდ ერთი წევრი. */
  const EDIT_OPTS = { allowSelfIntersection: true, draggable: false }; // draggable: false — მარკერებს Geoman კი არა, ჩვენ გადავათრევთ
  let selected = new Set(); // მონიშნული ნახაზების ინდექსები
  let drag = null; // { kind: 'move' | 'scale' | 'marquee', start, last, moved, … }
  let selBox = null; // მონიშვნის ჩარჩო სახელურებით (DOM, რუკის კონტეინერში)
  let selBar = null; // მინი-პანელი მონიშნულებისთვის
  let marquee = null; // ჩარჩოთი მონიშვნის მართკუთხედი
  let raf = 0;
  let lastPmEdit = 0; // Geoman-ის ვერტექსის გადათრევის შემდეგ რუკის click მონიშვნას არ ხსნის
  let lastNudge = 0;
  const inEdit = () => tool === 'edit' && !boundaryEdit;
  /** latlng → ეკრანის წერტილი დამრგვალების გარეშე (latLngToContainerPoint მთელ პიქსელამდე ამრგვალებს — ნახაზი ყოველ გადატანაზე ოდნავ დამახინჯდებოდა). */
  const toScreen = (latlng) => map.layerPointToContainerPoint(map.project(L.latLng(latlng)).subtract(map.getPixelOrigin()));
  const kindLabel = (f) => {
    const k = TOOLS.find((x) => x.key === f.properties.kind);
    return k ? k.label : _t('ნახაზი');
  };
  const groupOf = (i) => {
    const f = overlays()[i];
    return f && f.properties ? f.properties.group : undefined;
  };

  /** ჯგუფის ერთი წევრი მონიშნულია → მთელი ჯგუფი. */
  function expandGroups(set) {
    const groups = new Set();
    set.forEach((i) => {
      const g = groupOf(i);
      if (g) groups.add(g);
    });
    if (groups.size) overlays().forEach((f, i) => f.properties && groups.has(f.properties.group) && set.add(i));
    return set;
  }
  function select(indices, opts) {
    const o = opts || {};
    const next = new Set(o.add ? selected : []);
    indices.forEach((i) => next.add(i));
    selected = o.expand === false ? next : expandGroups(next);
    applySelection();
  }
  function clearSelection() {
    if (!selected.size) return;
    selected = new Set();
    applySelection();
  }
  function selectAll() {
    select(overlays().map((_, i) => i));
  }
  const pruneSelection = () => {
    selected = new Set([...selected].filter((i) => i < overlays().length));
  };

  /** მონიშნულების გამოკვეთა ფენებზე (გადახატვის გარეშე) + ჩარჩო + პანელი. */
  function applySelection() {
    layers.forEach((layer, i) => {
      const el = layer && layer.getElement ? layer.getElement() : null;
      if (el) el.classList.toggle('ov-sel', selected.has(i));
    });
    updateSelBox();
    updateSelBar();
  }

  /** მონიშნულების მართკუთხედი ეკრანის წერტილებში (pad — მინდორი), null — არაფერია. */
  function selBounds(pad) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const cont = map.getContainer().getBoundingClientRect();
    const add = (x, y) => {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    };
    selected.forEach((i) => {
      const f = overlays()[i];
      const layer = layers[i];
      if (!f || !layer) return;
      const el = layer.getElement ? layer.getElement() : null;
      if (f.geometry.type === 'Point' && el) {
        // წერტილი: ხილული ელემენტის ზომა (წარწერა — ტექსტი, სახლი — წრე)
        const r = (el.querySelector('.ov-label') || el).getBoundingClientRect();
        add(r.left - cont.left, r.top - cont.top);
        add(r.right - cont.left, r.bottom - cont.top);
      } else {
        for (const ll of CardModel.points(f.geometry)) {
          const p = toScreen(ll);
          add(p.x, p.y);
        }
      }
    });
    if (x0 === Infinity) return null;
    return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  }
  const placeRect = (el, a, b) => {
    el.style.left = `${Math.min(a.x, b.x)}px`;
    el.style.top = `${Math.min(a.y, b.y)}px`;
    el.style.width = `${Math.abs(a.x - b.x)}px`;
    el.style.height = `${Math.abs(a.y - b.y)}px`;
  };
  function updateSelBox() {
    if (!selBox) return;
    const b = inEdit() && selected.size ? selBounds(6) : null;
    if (!b) {
      selBox.hidden = true;
      return;
    }
    selBox.hidden = false;
    placeRect(selBox, L.point(b.x0, b.y0), L.point(b.x1, b.y1));
    // ერთი წერტილი (სახლი/წარწერა) — გასადიდებელი არაფერია
    const f0 = selected.size === 1 ? overlays()[[...selected][0]] : null;
    selBox.classList.toggle('no-scale', !!f0 && f0.geometry.type === 'Point');
  }
  function updateSelBar() {
    if (!selBar) return;
    if (!inEdit() || !selected.size) {
      selBar.hidden = true;
      return;
    }
    selBar.hidden = false;
    const fs = [...selected].map((i) => overlays()[i]).filter(Boolean);
    const scales = new Set(fs.map((f) => Math.round(scaleOf(f) * 100)));
    const groups = new Set(fs.map((f) => f.properties.group).filter(Boolean));
    const oneGroup = groups.size === 1 && fs.every((f) => f.properties.group);
    selBar.querySelector('.sel-count').textContent = fs.length === 1 ? kindLabel(fs[0]) : _t('{n} ნახაზი', { n: fs.length }) + (oneGroup ? ' · ' + _t('ჯგუფი') : '');
    selBar.querySelector('.sel-scale').textContent = scales.size === 1 ? `${[...scales][0]}%` : '—';
    selBar.querySelector('[data-act="group"]').hidden = fs.length < 2 || oneGroup;
    selBar.querySelector('[data-act="ungroup"]').hidden = !groups.size;
    selBar.querySelector('[data-act="params"]').hidden = fs.length !== 1;
  }
  function onSelBarClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'thin' || act === 'thick') bumpScaleAll([...selected], act === 'thick' ? 1.15 : 1 / 1.15);
    else if (act === 'group') groupSelected();
    else if (act === 'ungroup') ungroupSelected();
    else if (act === 'delete') deleteSelected();
    else if (act === 'params' && selected.size === 1) openForm([...selected][0], false);
  }

  /* გადათრევის დასაწყისი — ნახაზზე, სახელურზე, ცარიელ ადგილას (Shift) */
  function onLayerDown(e, layer) {
    if (!inEdit() || layer._ov === undefined) return;
    const oe = e.originalEvent;
    if (!oe || oe.button !== 0 || oe.ctrlKey) return;
    const i = layer._ov;
    if (!overlays()[i]) return;
    L.DomEvent.stop(oe);
    map.dragging.disable(); // რუკა არ დაიძრას
    const wasSel = selected.has(i);
    if (!wasSel) select([i], { add: oe.shiftKey, expand: !oe.altKey });
    const pt = map.mouseEventToContainerPoint(oe);
    drag = { kind: 'move', idx: i, wasSel, shift: oe.shiftKey, start: pt, last: pt, moved: false };
  }
  function onLayerContext(e, layer) {
    if (!inEdit() || layer._ov === undefined) return;
    L.DomEvent.stop(e);
    openForm(layer._ov, false, e.latlng);
  }
  /** Shift+გადათრევა ცარიელ ადგილას — ჩარჩოთი მონიშვნა (container-ის capture, რუკა/boxZoom არ ჩაერთოს). */
  function onMapDown(e) {
    if (!inEdit() || e.button !== 0 || !e.shiftKey || e.ctrlKey) return;
    if (e.target.closest('.leaflet-interactive, .leaflet-marker-icon, .leaflet-control, .leaflet-popup, .sel-box, .sel-bar')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const pt = map.mouseEventToContainerPoint(e);
    drag = { kind: 'marquee', start: pt, last: pt, moved: false };
  }
  function onHandleDown(e) {
    const h = e.target.dataset && e.target.dataset.h;
    if (!h || !inEdit() || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    map.dragging.disable();
    const pt = map.mouseEventToContainerPoint(e);
    drag = { kind: 'scale', handle: h, box: selBounds(6), start: pt, last: pt, moved: false };
  }

  /** გადათრევა დაიწყო: ისტორია, Geoman-ის ვერტექსები დროებით ქრება (ცოცხალი გადახატვა მსუბუქია), საწყისი წერტილები ეკრანის px-ში. */
  function beginTransform() {
    snapshot();
    drag.pmSuspended = map.pm.globalEditModeEnabled();
    if (drag.pmSuspended) map.pm.disableGlobalEditMode();
    drag.orig = [...selected]
      .filter((i) => overlays()[i])
      .map((i) => ({
        i,
        g: CardModel.mapCoords(overlays()[i].geometry, (c) => {
          const p = toScreen([c[1], c[0]]);
          return [p.x, p.y];
        }),
      }));
    map.getContainer().classList.add('moving');
  }
  /** fn: (x, y) ეკრანის px → L.Point; მოდელი საწყისიდან ითვლება, გადახატვა კადრში ერთხელ. */
  function applyTransform(fn) {
    for (const { i, g } of drag.orig) {
      const f = overlays()[i];
      if (!f) continue;
      f.geometry = CardModel.mapCoords(g, (c) => {
        const ll = map.containerPointToLatLng(fn(c[0], c[1]));
        return [ll.lng, ll.lat];
      });
    }
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        render();
      });
  }
  /** სახელურით გადიდება: ღუზა — მოპირდაპირე მხარე (Alt — ცენტრი); კუთხე — პროპორციულად (დიაგონალზე პროექციით). */
  function scaleFn(d, pt, fromCenter) {
    const b = d.box;
    const h = d.handle;
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const ax = fromCenter ? cx : h.includes('w') ? b.x1 : h.includes('e') ? b.x0 : cx;
    const ay = fromCenter ? cy : h.includes('n') ? b.y1 : h.includes('s') ? b.y0 : cy;
    const hx = h.includes('w') ? b.x0 : h.includes('e') ? b.x1 : cx;
    const hy = h.includes('n') ? b.y0 : h.includes('s') ? b.y1 : cy;
    const dx0 = hx - ax;
    const dy0 = hy - ay;
    const lim = (v) => Math.max(0.05, v);
    let sx = 1;
    let sy = 1;
    if (h.length === 2) {
      const len2 = dx0 * dx0 + dy0 * dy0;
      sx = sy = lim(len2 ? ((pt.x - ax) * dx0 + (pt.y - ay) * dy0) / len2 : 1);
    } else if (h === 'e' || h === 'w') sx = lim(dx0 ? (pt.x - ax) / dx0 : 1);
    else sy = lim(dy0 ? (pt.y - ay) / dy0 : 1);
    return { sx, sy, fn: (x, y) => L.point(ax + (x - ax) * sx, ay + (y - ay) * sy) };
  }
  function onDragMove(e) {
    if (!drag) return;
    const pt = map.mouseEventToContainerPoint(e);
    if (!drag.moved) {
      if (pt.distanceTo(drag.start) < 3) return;
      drag.moved = true;
      if (drag.kind === 'marquee') marquee.hidden = false;
      else beginTransform();
    }
    drag.last = pt;
    e.preventDefault();
    if (drag.kind === 'marquee') return placeRect(marquee, drag.start, pt);
    if (drag.kind === 'move') {
      const dx = pt.x - drag.start.x;
      const dy = pt.y - drag.start.y;
      return applyTransform((x, y) => L.point(x + dx, y + dy));
    }
    const s = scaleFn(drag, pt, e.altKey);
    $('#toolHint').textContent = _t('ზომა: {pct}', { pct: s.sx === s.sy ? `${Math.round(s.sx * 100)}%` : `${Math.round(s.sx * 100)}% × ${Math.round(s.sy * 100)}%` });
    applyTransform(s.fn);
  }
  function endDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    map.dragging.enable();
    map.getContainer().classList.remove('moving');
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (d.kind === 'marquee') {
      marquee.hidden = true;
      if (d.moved) {
        // აშვების შემდეგ ბრაუზერი click-ს ისვრის რუკაზე — ახალ მონიშვნას არ უნდა მოხსნას
        swallowClick = true;
        setTimeout(() => (swallowClick = false), SWALLOW_MS);
        selectInRect(d.start, d.last, d.start.x > d.last.x);
      }
      return;
    }
    if (!d.moved) {
      // დაწკაპუნება: Shift + უკვე მონიშნული → მოიხსნება
      if (d.kind === 'move' && d.wasSel && d.shift) {
        selected.delete(d.idx);
        applySelection();
      }
      return;
    }
    swallowClick = true; // ფენები გადაიხატა — browser-ის click რუკაზე ხვდება და მონიშვნას მოხსნიდა
    setTimeout(() => (swallowClick = false), SWALLOW_MS);
    if (d.pmSuspended) map.pm.enableGlobalEditMode(EDIT_OPTS);
    afterModelChange();
  }
  /** ჩარჩოთი მონიშვნა: მთლიანად შიგნით; მარჯვნიდან მარცხნივ გავლებული — შეხებითაც. */
  function selectInRect(a, b, touch) {
    const x0 = Math.min(a.x, b.x);
    const x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const y1 = Math.max(a.y, b.y);
    const hit = [];
    overlays().forEach((f, i) => {
      const pts = CardModel.points(f.geometry).map(toScreen);
      if (!pts.length) return;
      if (touch) {
        let bx0 = Infinity;
        let by0 = Infinity;
        let bx1 = -Infinity;
        let by1 = -Infinity;
        for (const p of pts) {
          bx0 = Math.min(bx0, p.x);
          by0 = Math.min(by0, p.y);
          bx1 = Math.max(bx1, p.x);
          by1 = Math.max(by1, p.y);
        }
        if (bx0 <= x1 && bx1 >= x0 && by0 <= y1 && by1 >= y0) hit.push(i);
      } else if (pts.every((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1)) hit.push(i);
    });
    if (hit.length) select(hit, { add: true });
  }
  /** ისრებით წანაცვლება (1 px, Shift — 10); სწრაფი თანმიმდევრობა — ერთი ისტორიის ჩანაწერი. */
  function nudge(dx, dy) {
    if (!selected.size) return;
    const now = Date.now();
    if (now - lastNudge > 800) snapshot();
    lastNudge = now;
    selected.forEach((i) => {
      const f = overlays()[i];
      if (!f) return;
      f.geometry = CardModel.mapCoords(f.geometry, (c) => {
        const p = toScreen([c[1], c[0]]);
        const ll = map.containerPointToLatLng([p.x + dx, p.y + dy]);
        return [ll.lng, ll.lat];
      });
    });
    afterModelChange();
  }
  function groupSelected() {
    if (selected.size < 2) return;
    snapshot();
    const id = `g${Date.now().toString(36)}`;
    selected.forEach((i) => {
      const f = overlays()[i];
      if (f) f.properties.group = id;
    });
    afterModelChange();
    $('#toolHint').textContent = _t('დაჯგუფდა {n} ნახაზი — ერთზე დაწკაპუნებით ყველა მოინიშნება (Alt+დაწკაპუნება — მხოლოდ ერთი). დაშლა — Ctrl+Shift+G.', { n: selected.size });
  }
  function ungroupSelected() {
    const fs = [...selected].map((i) => overlays()[i]).filter((f) => f && f.properties.group);
    if (!fs.length) return;
    snapshot();
    fs.forEach((f) => delete f.properties.group);
    afterModelChange();
  }
  function deleteSelected() {
    if (!selected.size) return;
    snapshot();
    const idx = [...selected].sort((x, y) => y - x);
    for (const i of idx) overlays().splice(i, 1);
    selected = new Set();
    afterModelChange();
  }

  /** ფენის გეომეტრია → მოდელი (ვერტექსების გადათრევის შემდეგ). */
  function syncFromLayer(layer) {
    const i = layer._ov;
    const f = overlays()[i];
    if (!f) return;
    const gj = layer.toGeoJSON();
    if (!gj || !gj.geometry) return;
    // Geoman ერთ გადათრევაზე რამდენიმე მოვლენას ისვრის (pm:edit + pm:dragend) — ისტორიაში ერთხელ
    if (JSON.stringify(gj.geometry) === JSON.stringify(f.geometry)) return;
    const hadForm = !!popup;
    snapshot(); // ღია ფორმას ხურავს და ნახაზს ძველი გეომეტრიით ხატავს — ქვემოთ თავიდან იხატება
    f.geometry = gj.geometry;
    ctx.markDirty();
    lastPmEdit = Date.now();
    if (hadForm || f.properties.kind === 'arrow' || f.properties.kind === 'road') render();
    else updateSelBox();
  }

  /* ---------- ინსტრუმენტები ---------- */
  function setTool(key) {
    if (popup) closePopup();
    stopFreehandMode();
    if (stroke) {
      map.removeLayer(stroke.line);
      stroke = null;
    }
    map.pm.disableDraw();
    if (map.pm.globalEditModeEnabled()) map.pm.disableGlobalEditMode();
    if (map.pm.globalRemovalModeEnabled()) map.pm.disableGlobalRemovalMode();
    endDrag();
    clearSelection();
    map.getContainer().classList.remove('edit-mode');
    if (map.boxZoom && !map.boxZoom.enabled()) map.boxZoom.enable();
    if (map.keyboard && !map.keyboard.enabled()) map.keyboard.enable();
    const wasEdit = tool === 'edit';
    tool = key === tool ? null : key;
    if (wasEdit && tool !== 'edit') render(); // გლუვი ხაზები ისევ მრუდად
    document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === tool ? 'true' : 'false'));
    const t = TOOLS.find((x) => x.key === tool);
    $('#toolHint').textContent = t
      ? t.hint
      : tool === 'edit'
        ? _t('დაწკაპუნება — მონიშვნა, გადათრევა — გადატანა (Shift — რამდენიმე; Shift+გადათრევა ცარიელზე — ჩარჩოთი; Ctrl+A — ყველა). წერტილები — მარკერებით, კუთხის სახელურები — გადიდება. მარჯვენა ღილაკი — პარამეტრები. Esc — დასრულება.')
        : tool === 'remove'
          ? _t('დააწკაპუნეთ ნახაზზე წასაშლელად. Esc — დასრულება.')
          : _t('აირჩიეთ ინსტრუმენტი. ნახაზზე დაწკაპუნებით მისი პარამეტრები იხსნება.');
    if (!tool) return;
    if (tool === 'edit') {
      map.pm.enableGlobalEditMode(EDIT_OPTS);
      map.getContainer().classList.add('edit-mode');
      if (map.boxZoom) map.boxZoom.disable(); // Shift+გადათრევა — ჩარჩოთი მონიშვნა, არა ზუმი
      if (map.keyboard) map.keyboard.disable(); // ისრები — მონიშნულების წანაცვლება, არა რუკის
      return render();
    }
    if (tool === 'remove') return map.pm.enableGlobalRemovalMode();
    const s = screenScale();
    const common = { continueDrawing: true, snappable: true, snapDistance: 12, allowSelfIntersection: false };
    if (tool === 'house') {
      map.pm.enableDraw('Marker', { ...common, markerStyle: { icon: L.divIcon({ className: 'house-ghost', iconSize: [16, 16] }) } });
    } else if (tool === 'label') {
      map.pm.enableDraw('Marker', { ...common, continueDrawing: false, markerStyle: { icon: L.divIcon({ className: 'house-ghost', iconSize: [16, 16] }) } });
    } else if (tool === 'building' || tool === 'area') {
      map.pm.enableDraw('Polygon', {
        ...common,
        pathOptions: { color: RED, weight: tool === 'building' ? Math.max(2, 7 * s) : 3, fillColor: RED, fillOpacity: 0.1 },
        templineStyle: { color: RED },
        hintlineStyle: { color: RED, dashArray: '5 5' },
      });
    } else if (freehand) {
      startFreehandMode();
    } else {
      map.pm.enableDraw('Line', { ...common, pathOptions: lineStyle(tool, s), templineStyle: lineStyle(tool, s), hintlineStyle: { ...lineStyle(tool, s), dashArray: '5 5' } });
    }
  }

  /* ---------- თავისუფალი ხაზი (ფანქარი) ----------
     თაგვს აჭერ და ატარებ; აშვებისას ზედმეტი წერტილები იშლება (Douglas–Peucker, ~3 px) და ხაზი
     გლუვად (smooth) ინახება. Shift + გადათრევა — ერთი შტრიხი, რეჟიმის ჩართვის გარეშე. */
  function startFreehandMode() {
    map.dragging.disable();
    map.getContainer().classList.add('freehand');
  }
  function stopFreehandMode() {
    map.dragging.enable();
    map.getContainer().classList.remove('freehand');
  }
  const freehandActive = () => !!tool && LINE_KINDS.includes(tool) && !boundaryEdit;

  /** ტაბლეტი/ტელეფონი: ნახაზის გადათრევა, სახელურები და ხელით ხაზვა მხოლოდ მაუსს უსმენდა — თითი რუკას სწევდა.
      თითის მოძრაობა მაუსის მოვლენებად ითარგმნება, ოღონდ მხოლოდ რედაქტირების/ხელით ხაზვის რეჟიმში და მას შემდეგ,
      რაც თითი დაიძრა: შეხება (მონიშვნა, ფორმა) ჩვეულებრივად რჩება, ორი თითი — რუკის მოახლოებაა. */
  function bridgeTouch(container) {
    // touchmove/touchend მუდამ შეხების საწყის ელემენტზე მოდის. მონიშვნისას ნახაზი თავიდან იხატება და ის ელემენტი
    // DOM-იდან ქრება — მაშინ მოვლენები container-მდე აღარ ადის, ამიტომ მოსმენა თავად ამ ელემენტზეა.
    let t = null; // { x, y, target, active, last }
    const OPTS = { passive: false };
    const fire = (type, target, p) =>
      target.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, clientX: p.clientX, clientY: p.clientY, button: 0, buttons: type === 'mouseup' ? 0 : 1 })
      );
    /** მოსმენის დასრულება. დაწყებული გადათრევა/ხაზი აქვე სრულდება (მეორე თითი, გაუქმება), თორემ რეჟიმში რჩებოდა. */
    const stop = () => {
      if (!t) return;
      if (t.active) fire('mouseup', document, t.last);
      t.target.removeEventListener('touchmove', move, OPTS);
      t.target.removeEventListener('touchend', end, OPTS);
      t.target.removeEventListener('touchcancel', end, OPTS);
      t = null;
    };
    function move(e) {
      if (!t) return;
      if (e.touches.length !== 1) return stop();
      const p = e.touches[0];
      if (!t.active) {
        if (Math.hypot(p.clientX - t.x, p.clientY - t.y) < 4) return;
        fire('mousedown', t.target, { clientX: t.x, clientY: t.y });
        if (!drag && !stroke) return stop(); // ცარიელ ადგილას — ჩვეულებრივი რუკის გაწევა
        t.active = true;
      }
      e.preventDefault();
      e.stopPropagation();
      t.last = { clientX: p.clientX, clientY: p.clientY };
      fire('mousemove', document, p);
    }
    function end(e) {
      if (t && t.active) {
        e.preventDefault();
        e.stopPropagation();
      }
      stop();
    }
    container.addEventListener(
      'touchstart',
      (e) => {
        stop();
        if (e.touches.length !== 1 || !(inEdit() || freehandActive())) return;
        t = { x: e.touches[0].clientX, y: e.touches[0].clientY, target: e.target, active: false };
        t.target.addEventListener('touchmove', move, OPTS);
        t.target.addEventListener('touchend', end, OPTS);
        t.target.addEventListener('touchcancel', end, OPTS);
      },
      { capture: true, passive: true }
    );
  }

  function onStrokeStart(e) {
    if (!freehandActive() || e.button !== 0 || e.ctrlKey) return;
    if (!freehand && !e.shiftKey) return;
    if (e.target.closest('.leaflet-control, .leaflet-popup, .leaflet-marker-icon')) return;
    const pt = map.mouseEventToContainerPoint(e);
    stroke = { kind: tool, pts: [pt], line: L.polyline([map.containerPointToLatLng(pt)], { ...lineStyle(tool, screenScale()), pmIgnore: true, interactive: false }).addTo(map) };
    e.preventDefault();
    e.stopPropagation();
  }
  function onStrokeMove(e) {
    if (!stroke) return;
    const pt = map.mouseEventToContainerPoint(e);
    const last = stroke.pts[stroke.pts.length - 1];
    if (pt.distanceTo(last) < 3) return;
    stroke.pts.push(pt);
    stroke.line.addLatLng(map.containerPointToLatLng(pt));
    e.preventDefault();
  }
  function onStrokeEnd() {
    if (!stroke) return;
    const st = stroke;
    stroke = null;
    map.removeLayer(st.line);
    swallowClick = true;
    setTimeout(() => (swallowClick = false), SWALLOW_MS);
    const pts = CardModel.simplify(st.pts, 3);
    if (pts.length < 2 || st.pts.length < 4) return;
    const coords = pts.map((p) => {
      const ll = map.containerPointToLatLng(p);
      return [ll.lng, ll.lat];
    });
    snapshot();
    const props = { kind: st.kind, smooth: true };
    if (toolScale !== 1) props.scale = toolScale;
    overlays().push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: props });
    afterModelChange();
  }

  /** ნახაზების ზომა ×factor (Ctrl+ბორბალი, [ ], მინი-პანელი) — ერთი ისტორიის ჩანაწერით, მონიშნულებზე ერთდროულად. */
  function bumpScaleAll(indices, factor) {
    const fs = indices.map((i) => overlays()[i]).filter(Boolean);
    if (!fs.length) return;
    const next = fs.map((f) => Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(scaleOf(f) * factor * 100) / 100)));
    if (next.every((v, k) => v === scaleOf(fs[k]))) return;
    snapshot();
    fs.forEach((f, k) => (f.properties.scale = next[k]));
    afterModelChange();
    const lo = Math.round(Math.min(...next) * 100);
    const hi = Math.round(Math.max(...next) * 100);
    $('#toolHint').textContent = _t('ზომა: {pct}', { pct: lo === hi ? `${lo}%` : `${lo}–${hi}%` });
  }
  /** ზომის სამიზნე: მონიშნულები, თუ არა — კურსორქვეშა ნახაზი. */
  const scaleTargets = () => (selected.size ? [...selected] : hovered && hovered._ov !== undefined ? [hovered._ov] : []);

  function setFreehand(on) {
    freehand = on;
    $('#btnFreehand').setAttribute('aria-pressed', on ? 'true' : 'false');
    if (freehandActive()) {
      // იგივე ინსტრუმენტი თავიდან — რეჟიმის მიხედვით Geoman ან ფანქარი
      const k = tool;
      tool = null;
      setTool(k);
    }
  }

  function nextHouseNumber() {
    let max = 0;
    for (const f of overlays()) {
      if (f.properties.kind === 'house' && /^\d+$/.test(f.properties.label || '')) max = Math.max(max, Number(f.properties.label));
    }
    return String(max + 1);
  }

  /* ---------- გზები OSM-იდან ----------
     OSM-ის ქუჩები (highway) ჩარჩოს არეში ჩვენს ნახაზებად: ქუჩა → გზა, ბილიკი/ტრაქტორის გზა → ბილიკი;
     სახელი → წარწერა ყველაზე გრძელ ნაწილზე, გზის გასწვრივ. ბარათის ფიქსირებული სისქით იბეჭდება,
     ზუმის მიუხედავად — ამიტომ შორიდან აღებულ (გრძელ) უბანზეც იკითხება. */
  const ROAD_KINDS = {
    motorway: 'road', trunk: 'road', primary: 'road', secondary: 'road', tertiary: 'road', unclassified: 'road',
    residential: 'road', living_street: 'road', service: 'road', road: 'road', motorway_link: 'road', trunk_link: 'road',
    primary_link: 'road', secondary_link: 'road', tertiary_link: 'road', pedestrian: 'road',
    track: 'path', path: 'path', footway: 'path', cycleway: 'path', bridleway: 'path', steps: 'path',
  };

  function extendRoads(extend, extra) {
    snapshot();
    for (const { f, part } of extend) f.geometry.coordinates = part;
    if (extra.size) ctx.card().overlays = overlays().filter((f) => !extra.has(f));
    pruneSelection();
    afterModelChange();
  }

  async function importRoads() {
    const bbox = ctx.snapshotFrameBbox();
    if (!bbox) return ctx.toast(_t('ჯერ ჩარჩო დააფიქსირეთ — გზები ჩარჩოს არეში შემოვა'), 'error');
    const km2 = CardXray.areaKm2(bbox);
    if (km2 > 6) return ctx.toast(_t('ჩარჩო ძალიან დიდია ({area} კმ²) — მოაახლოვეთ', { area: km2.toFixed(1) }), 'error');
    const btn = $('#btnImportRoads');
    btn.disabled = true;
    $('#toolHint').textContent = _t('გზები OSM-იდან იტვირთება…');
    try {
      const card0 = ctx.card();
      const roads = await CardXray.fetchRoads(bbox);
      // ჩატვირთვისას სხვა უბნის ბარათი გახსნეს — წინა უბნის გზები ახალ ბარათზე არ უნდა ჩაჯდეს
      if (ctx.card() !== card0) return ctx.toast(_t('ბარათი შეიცვალა — გზები არ დაემატა, სცადეთ ხელახლა'), 'error');
      const have = new Set(overlays().map((f) => f.properties.osm).filter(Boolean));
      const frame = ctx.frame();
      const mapW = ctx.mapW();
      const added = [];
      // ჩარჩო გაიზარდა: ადრე შემოტანილი გზა ძველ საზღვარზეა გაჭრილი — გრძელდება, თუ ხელით არ შეუცვლიათ
      const extend = []; // { f, part }
      const extra = new Set(); // იგივე გზის მეორე ნაჭერი, რომელიც გაგრძელებულმა დაფარა
      const named = new Map(); // სახელი → ყველაზე გრძელი ნაწილი (წარწერისთვის)
      for (const r of roads) {
        const kind = ROAD_KINDS[r.highway];
        if (!kind) continue;
        if (have.has(r.id)) {
          const old = overlays().filter((f) => f.properties.osm === r.id && f.geometry.type === 'LineString');
          for (const part of CardModel.clipLine(r.coords, bbox)) {
            const on = old.filter((f) => !extra.has(f) && CardModel.liesOn(f.geometry.coordinates, part));
            if (!on.length || CardModel.lineLength(part) <= Math.max(...on.map((f) => CardModel.lineLength(f.geometry.coordinates))) + 2) continue;
            extend.push({ f: on[0], part });
            on.slice(1).forEach((f) => extra.add(f));
          }
          continue;
        }
        for (const part of CardModel.clipLine(r.coords, bbox)) {
          added.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: part }, properties: { kind, osm: r.id, name: r.name } });
          if (r.name && frame) {
            // წარწერისთვის — ყველაზე გრძელი მონაკვეთი, რომლის შუაც ჩარჩოს შიგნითაა (კიდიდან ≥ 60 px)
            const pts = part.map((c) => CardModel.toCard(frame, [c[1], c[0]], mapW));
            const inside = ([x, y]) => x > 60 && x < mapW - 60 && y > 60 && y < CardModel.CARD.MAP_H - 60;
            let len = 0;
            let best = null;
            for (let i = 1; i < pts.length; i++) {
              const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
              len += d;
              const mid = [(pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2];
              if (inside(mid) && (!best || d > best.d)) best = { d, i };
            }
            const prev = named.get(r.name);
            if (best && (!prev || len > prev.len)) named.set(r.name, { len, pts, best });
          }
        }
      }
      // წარწერები: სახელი გზის ყველაზე გრძელი მონაკვეთის შუაში, მონაკვეთის მიმართულებით
      const haveLabels = new Set(overlays().filter((f) => f.properties.kind === 'label').map((f) => f.properties.text));
      for (const [name, info] of named) {
        if (haveLabels.has(name) || !info.best || info.len < 120) continue;
        const a = info.pts[info.best.i - 1];
        const b = info.pts[info.best.i];
        let deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
        if (deg > 90) deg -= 180;
        if (deg < -90) deg += 180;
        const mid = CardModel.fromCard(frame, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, mapW);
        added.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [mid.lng, mid.lat] }, properties: { kind: 'label', text: name, size: 'S', rotation: Math.round(deg), along: true } });
      }
      if (!added.length && extend.length) {
        extendRoads(extend, extra);
        $('#toolHint').textContent = _t('გაგრძელდა {n} გზა — ჩარჩოს ახალ საზღვრამდე.', { n: extend.length });
        return;
      }
      if (!added.length) {
        $('#toolHint').textContent = '';
        return ctx.toast(roads.length ? _t('ახალი გზა არ არის — ყველა უკვე შემოტანილია') : _t('OSM-ს ამ არეში გზები არ აქვს — ხელით დახაზეთ'), 'error');
      }
      if (extend.length) extendRoads(extend, extra);
      else snapshot();
      // შემოსული გზები ერთი ჯგუფია და მაშინვე მონიშნულია — მთელი ქსელი ერთად გადაითრევა/გადიდდება
      const gid = `g${Date.now().toString(36)}`;
      for (const f of added) f.properties.group = gid;
      const from = overlays().length;
      overlays().push(...added);
      afterModelChange();
      if (tool !== 'edit') setTool('edit');
      select(added.map((_, k) => from + k));
      const nRoads = added.filter((f) => f.properties.kind !== 'label').length;
      $('#toolHint').textContent = _t('შემოვიდა {roads} გზა/ბილიკი და {names} სახელი — ერთ ჯგუფად მონიშნულია: გადაათრიეთ, კუთხის სახელურით გაზარდეთ, Ctrl+ბორბალი — სისქე. ზედმეტი — Alt+დაწკაპუნება და Delete.', {
        roads: nRoads,
        names: added.length - nRoads,
      });
    } catch (e) {
      $('#toolHint').textContent = '';
      ctx.toast(_t('გზები ვერ ჩაიტვირთა: {error}', { error: e.message }), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function onCreate(e) {
    if (boundaryEdit && boundaryEdit.mode === 'draw') return onBoundaryDrawn(e);
    if (!tool || tool === 'edit' || tool === 'remove') return;
    const layer = e.layer;
    const gj = layer.toGeoJSON();
    layer.remove();
    if (!gj || !gj.geometry) return;
    const feature = { type: 'Feature', geometry: gj.geometry, properties: { kind: tool } };
    if (toolScale !== 1) feature.properties.scale = toolScale;
    if (tool === 'house') {
      const ll = L.latLng(gj.geometry.coordinates[1], gj.geometry.coordinates[0]);
      const b = window.CardXray ? CardXray.buildingAt(ll) : null;
      if (b) feature.geometry.coordinates = [b.centroid.lng, b.centroid.lat];
      if ($('#houseAutoNum').checked) feature.properties.label = b && b.number ? b.number : nextHouseNumber();
      else if (b && b.number) feature.properties.label = b.number;
    }
    if (tool === 'label') {
      feature.properties.text = '';
      feature.properties.size = 'M';
      feature.properties.rotation = 0;
    }
    snapshot();
    overlays().push(feature);
    afterModelChange();
    if (tool === 'label') {
      const i = overlays().length - 1;
      setTool(null);
      openForm(i, true);
    }
  }

  function onRemove(e) {
    const i = e.layer && e.layer._ov;
    if (i === undefined || !overlays()[i]) return;
    snapshot();
    overlays().splice(i, 1);
    pruneSelection();
    afterModelChange();
  }

  /* ---------- ნახაზის პარამეტრები (popup) ---------- */
  function onLayerClick(e, layer) {
    if (inEdit()) return L.DomEvent.stop(e); // მონიშვნა mousedown-ზე მოხდა; რუკის click-მა (მოხსნა) არ უნდა იმუშაოს
    if (ctx.pickQr(e.latlng)) return L.DomEvent.stop(e); // QR წერტილს სვამენ — ნახაზზეც შეიძლება
    if (tool) return; // ხატვისას/წაშლისას popup არ იხსნება
    L.DomEvent.stop(e);
    openForm(layer._ov, false, e.latlng);
  }

  function closePopup() {
    if (popup) map.closePopup(popup);
    popup = null;
  }

  function openForm(i, isNew, at) {
    const f = overlays()[i];
    if (!f) return;
    const p = f.properties;
    const g = f.geometry;
    const latlng = at || (g.type === 'Point' ? L.latLng(g.coordinates[1], g.coordinates[0]) : layers[i].getBounds().getCenter());
    let html = '';
    if (p.kind === 'label') {
      html = `<label>${_t('ტექსტი')}<input name="text" value="${esc(p.text || '')}" maxlength="120" autofocus></label>
        <div class="row2"><label>${_t('ზომა')}<select name="size">${['S', 'M', 'L'].map((k) => `<option value="${k}"${(p.size || 'M') === k ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
        <label>${_t('მობრუნება')} <output>${Math.round(p.rotation || 0)}°</output><input type="range" name="rotation" min="-90" max="90" value="${Math.round(p.rotation || 0)}"></label></div>`;
    } else if (p.kind === 'house') {
      html = `<label>${_t('ნომერი (არჩევით)')}<input name="label" value="${esc(p.label || '')}" maxlength="20" autofocus></label>`;
    } else if (LINE_KINDS.includes(p.kind)) {
      html = `<label>${_t('სახეობა')}<select name="kind">${LINE_KINDS.map((k) => `<option value="${k}"${p.kind === k ? ' selected' : ''}>${TOOLS.find((t) => t.key === k).label}</option>`).join('')}</select></label>
        <label class="ov-check"><input type="checkbox" name="smooth" value="1"${p.smooth ? ' checked' : ''}> ${_t('გლუვი (კუთხეების გარეშე)')}</label>`;
    } else {
      html = `<label>${_t('სახეობა')}<select name="kind"><option value="area"${p.kind === 'area' ? ' selected' : ''}>${_t('არე')}</option><option value="building"${p.kind === 'building' ? ' selected' : ''}>${_t('შენობა')}</option></select></label>`;
    }
    html += `<label>${_t('ზომა, %')} <input type="number" name="scale" min="30" max="400" step="10" value="${Math.round(scaleOf(f) * 100)}"></label>`;
    const el = document.createElement('form');
    el.className = 'ov-form';
    el.innerHTML = `${html}<div class="ov-form-actions"><button type="submit" class="btn sm primary" title="${_t('შენახვა')}">${ico('check', '', _t('შენახვა'))}</button><button type="button" class="btn sm danger" data-del="1" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button><button type="button" class="btn sm" data-cancel="1" title="${_t('გაუქმება')}">${ico('close', '', _t('გაუქმება'))}</button></div>`;
    const before = JSON.stringify(f);
    const applyLive = () => {
      const fd = new FormData(el);
      for (const [k, v] of fd.entries()) {
        if (k === 'scale') p.scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, (Number(v) || 100) / 100));
        else p[k] = k === 'rotation' ? Number(v) : k === 'smooth' ? true : String(v);
      }
      if (el.querySelector('[name=smooth]') && !fd.has('smooth')) p.smooth = false;
      const out = el.querySelector('output');
      if (out) out.textContent = `${Math.round(p.rotation || 0)}°`;
      ctx.markDirty(); // ✓-ის გარეშე გასვლისასაც (ბეჭდვა, სხვა უბანი) უნდა შეინახოს
      render();
    };
    el.addEventListener('input', applyLive);
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') {
        ev.preventDefault();
        el.requestSubmit();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        el.querySelector('[data-cancel]').click();
      }
      ev.stopPropagation();
    });
    // ფორმა ერთხელ სრულდება: შენახვით, გაუქმებით, წაშლით ან რუკაზე დაწკაპუნებით (Leaflet თვითონ ხურავს —
    // მაშინ ცოცხლად ნაჩვენები ცვლილება ინახება, როგორც „შენახვაზე“, და undo-ში ხვდება)
    const list = overlays();
    let settled = false;
    const commit = () => {
      if (overlays() !== list) return; // სხვა ბარათზე გადავიდნენ
      if (p.kind === 'label' && !String(p.text || '').trim()) {
        list.splice(i, 1);
        selected = new Set([...selected].filter((j) => j !== i).map((j) => (j > i ? j - 1 : j)));
      } else if (JSON.stringify(f) !== before) {
        history.push(historyBase(i, before));
        if (history.length > HISTORY_MAX) history.shift();
        future = [];
      }
      afterModelChange();
    };
    el.addEventListener('submit', (ev) => {
      ev.preventDefault();
      settled = true;
      applyLive();
      closePopup();
      commit();
    });
    el.querySelector('[data-cancel]').addEventListener('click', () => {
      settled = true;
      if (isNew) overlays().splice(i, 1);
      else Object.assign(f, JSON.parse(before));
      closePopup();
      afterModelChange();
    });
    el.querySelector('[data-del]').addEventListener('click', () => {
      settled = true;
      closePopup();
      if (!isNew) snapshot();
      overlays().splice(i, 1);
      pruneSelection();
      afterModelChange();
    });
    const pop = L.popup({ closeButton: false, autoPan: true, className: 'ov-popup' }).setLatLng(latlng).setContent(el);
    pop.on('remove', () => {
      if (popup === pop) popup = null;
      if (settled) return;
      settled = true;
      commit();
    });
    popup = pop.openOn(map);
    setTimeout(() => {
      const first = el.querySelector('input[autofocus]');
      if (first) first.focus();
    }, 50);
  }

  /** ისტორიის ჩანაწერი ერთი ნახაზის შეცვლისთვის — მთელი სია „ძველი“ ვერსიით. */
  function historyBase(i, beforeJson) {
    const list = overlays().map((f, j) => (j === i ? JSON.parse(beforeJson) : f));
    return JSON.stringify(list);
  }

  /* ---------- უბნის საზღვარი ---------- */
  function startBoundary(drawn) {
    const t = ctx.territory();
    if (!t) return;
    setTool(null);
    const geometry = (drawn && drawn.type && drawn.coordinates && drawn) || t.geometry; // drawn — დახაზული, რომელიც ვერ შეინახა
    if (geometry) {
      const layer = L.geoJSON({ type: 'Feature', geometry }, { style: { color: '#db2777', weight: 3, dashArray: '6 4', fillColor: '#db2777', fillOpacity: 0.1 } }).addTo(map);
      layer.eachLayer((l) => l.pm.enable({ allowSelfIntersection: false }));
      boundaryEdit = { layer, mode: 'edit' };
      $('#toolHint').textContent = _t('გადაათრიეთ საზღვრის წერტილები, მერე „საზღვარი“.');
    } else {
      boundaryEdit = { layer: null, mode: 'draw' };
      map.pm.enableDraw('Polygon', { allowSelfIntersection: false, pathOptions: { color: '#db2777', weight: 3, fillColor: '#db2777', fillOpacity: 0.1 } });
      $('#toolHint').textContent = _t('დახაზეთ უბნის საზღვარი; დასასრულებლად პირველ წერტილზე დააწკაპუნეთ.');
    }
    ctx.setBoundaryVisible(false);
    updateBoundaryUi();
  }

  async function onBoundaryDrawn(e) {
    const gj = e.layer.toGeoJSON();
    e.layer.remove();
    boundaryEdit = null;
    updateBoundaryUi();
    const t = ctx.territory();
    if (gj && gj.geometry && (await ctx.saveGeometry(gj.geometry)) === false) {
      if (ctx.territory() === t) startBoundary(gj.geometry); // ვერ შეინახა — ნახაზი რჩება, ხელახლა სცდის
      return;
    }
    ctx.setBoundaryVisible(true);
  }

  async function saveBoundary() {
    if (!boundaryEdit || boundaryEdit.mode !== 'edit') return;
    const polys = [];
    boundaryEdit.layer.eachLayer((l) => {
      const gj = l.toGeoJSON();
      if (gj.geometry.type === 'Polygon') polys.push(gj.geometry.coordinates);
      else if (gj.geometry.type === 'MultiPolygon') polys.push(...gj.geometry.coordinates);
    });
    const geometry = polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
    const mine = boundaryEdit;
    if (mine.saving) return;
    mine.saving = true;
    const ok = (await ctx.saveGeometry(geometry)) !== false;
    mine.saving = false;
    if (boundaryEdit !== mine) return; // ამასობაში გაუქმდა ან სხვა უბანზე გადავიდნენ
    if (ok) cancelBoundary();
    else ctx.setBoundaryVisible(false); // ვერ შეინახა — გადაწეული წერტილები რჩება
  }

  function cancelBoundary() {
    if (!boundaryEdit) return;
    if (boundaryEdit.layer) map.removeLayer(boundaryEdit.layer);
    if (boundaryEdit.mode === 'draw') map.pm.disableDraw();
    boundaryEdit = null;
    ctx.setBoundaryVisible(true);
    updateBoundaryUi();
  }

  function updateBoundaryUi() {
    const on = !!boundaryEdit;
    const t = ctx.territory();
    $('#btnBoundaryEdit').hidden = on;
    $('#btnBoundaryEdit').innerHTML = ico('pen-tool') + (t && t.geometry ? _t('საზღვრის რედაქტირება') : _t('საზღვრის დახაზვა'));
    $('#btnBoundarySave').hidden = !on || boundaryEdit.mode !== 'edit';
    $('#btnBoundaryCancel').hidden = !on;
    document.querySelectorAll('[data-tool]').forEach((b) => (b.disabled = on));
  }

  /* ---------- init ---------- */
  function init(c) {
    ctx = c;
    map = ctx.map;
    $('#toolButtons').innerHTML = TOOLS.map((t) => `<button type="button" class="btn sm" data-tool="${t.key}" aria-pressed="false">${ico(t.icon)}${t.label}</button>`).join('');
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tool]');
      if (b && !b.disabled) setTool(b.dataset.tool);
    });
    $('#btnImportRoads').addEventListener('click', importRoads);
    $('#btnFreehand').addEventListener('click', () => setFreehand(!freehand));
    $('#toolScale').addEventListener('input', (e) => {
      toolScale = Number(e.target.value) / 100;
      $('#toolScaleOut').textContent = `${e.target.value}%`;
    });
    // Ctrl + ბორბალი ნახაზზე — ზომა (ზუმის ნაცვლად); მონიშნულებზე — ყველაზე ერთად
    map.getContainer().addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey) return;
        const targets = scaleTargets();
        if (!targets.length) return;
        e.preventDefault();
        e.stopPropagation();
        bumpScaleAll(targets, e.deltaY < 0 ? 1.15 : 1 / 1.15);
      },
      { capture: true, passive: false }
    );
    const container = map.getContainer();
    // მონიშვნის ჩარჩო სახელურებით, ჩარჩოთი მონიშვნის მართკუთხედი, მინი-პანელი — რუკის კონტეინერში
    selBox = document.createElement('div');
    selBox.className = 'sel-box';
    selBox.hidden = true;
    selBox.innerHTML = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => `<i data-h="${h}"></i>`).join('');
    selBox.addEventListener('mousedown', onHandleDown);
    L.DomEvent.disableClickPropagation(selBox);
    container.appendChild(selBox);
    marquee = document.createElement('div');
    marquee.className = 'sel-marquee';
    marquee.hidden = true;
    container.appendChild(marquee);
    selBar = document.createElement('div');
    selBar.className = 'sel-bar';
    selBar.hidden = true;
    selBar.innerHTML = `<span class="sel-count"></span><span class="sel-sep"></span>
      <button type="button" class="btn sm" data-act="thin" title="${_t('სისქე/ზომა')} − ( [ )">${ico('minus', '', _t('უფრო თხელი'))}</button><output class="sel-scale">100%</output><button type="button" class="btn sm" data-act="thick" title="${_t('სისქე/ზომა')} + ( ] )">${ico('plus', '', _t('უფრო სქელი'))}</button>
      <span class="sel-sep"></span>
      <button type="button" class="btn sm" data-act="group" title="${_t('დაჯგუფება (Ctrl+G) — ერთად მოინიშნება და გადაითრევა')}">${ico('layers')}${_t('ჯგუფი')}</button>
      <button type="button" class="btn sm" data-act="ungroup" title="${_t('ჯგუფის დაშლა (Ctrl+Shift+G)')}">${ico('x-square')}${_t('დაშლა')}</button>
      <button type="button" class="btn sm" data-act="params" title="${_t('პარამეტრები (ან მარჯვენა ღილაკი ნახაზზე)')}">${ico('settings', '', _t('პარამეტრები'))}</button>
      <button type="button" class="btn sm danger" data-act="delete" title="${_t('წაშლა (Delete)')}">${ico('trash', '', _t('წაშლა'))}</button>`;
    selBar.addEventListener('click', onSelBarClick);
    L.DomEvent.disableClickPropagation(selBar);
    L.DomEvent.disableScrollPropagation(selBar);
    container.appendChild(selBar);
    container.addEventListener('mousedown', onMapDown, true);
    window.addEventListener('mousemove', onDragMove);
    window.addEventListener('mouseup', endDrag);
    map.on('move', updateSelBox);
    map.on('zoomstart', () => {
      if (selBox) selBox.hidden = true;
    });
    // ცარიელ ადგილას დაწკაპუნება — მონიშვნა იხსნება (ვერტექსის/ნახაზის გადათრევის შემდეგ და რუკის გაწევისას — არა).
    // DOM-ის click და არა Leaflet-ის: Leaflet ნახაზის გადათრევის შემდეგ პირველ click-ს რუკაზე „გადათრევად“ თვლის და ყლაპავს.
    let downAt = null;
    container.addEventListener('mousedown', (e) => (downAt = { x: e.clientX, y: e.clientY }), true);
    container.addEventListener('click', (e) => {
      if (!inEdit() || swallowClick || drag || Date.now() - lastPmEdit < 400) return;
      if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) return; // რუკა გასწიეს
      if (e.target.closest && e.target.closest('.leaflet-interactive, .marker-icon, .leaflet-marker-icon, .sel-box, .sel-bar, .leaflet-control, .leaflet-popup')) return;
      clearSelection();
    });
    container.addEventListener('mousedown', onStrokeStart, true);
    window.addEventListener('mousemove', onStrokeMove);
    window.addEventListener('mouseup', onStrokeEnd);
    bridgeTouch(container);
    container.addEventListener(
      'click',
      (e) => {
        if (swallowClick) {
          e.stopPropagation();
          e.preventDefault();
        }
      },
      true
    );
    $('#btnUndo').addEventListener('click', undo);
    $('#btnRedo').addEventListener('click', redo);
    $('#btnBoundaryEdit').addEventListener('click', startBoundary);
    $('#btnBoundarySave').addEventListener('click', saveBoundary);
    $('#btnBoundaryCancel').addEventListener('click', cancelBoundary);
    map.pm.setLang(
      'ka',
      {
        tooltips: {
          placeMarker: _t('დააწკაპუნეთ წერტილის დასასმელად'),
          firstVertex: _t('დააწკაპუნეთ პირველი წერტილის დასასმელად'),
          continueLine: _t('დააწკაპუნეთ შემდეგი წერტილის დასასმელად'),
          finishLine: _t('დასასრულებლად დააწკაპუნეთ ბოლო წერტილზე'),
          finishPoly: _t('დასასრულებლად დააწკაპუნეთ პირველ წერტილზე'),
        },
      },
      'en'
    );
    map.on('pm:create', onCreate);
    map.on('pm:remove', onRemove);
    map.on('zoomend rotate', () => {
      if (overlays().length) render();
    });
    document.addEventListener('keydown', (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === 'Escape') {
        if (popup) {
          const c = popup.getElement() && popup.getElement().querySelector('[data-cancel]');
          return c ? c.click() : closePopup();
        }
        if (boundaryEdit) return cancelBoundary();
        if (selected.size) return clearSelection();
        if (tool) setTool(null);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && inEdit()) {
        e.preventDefault();
        selectAll();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g' && inEdit()) {
        e.preventDefault();
        if (e.shiftKey) ungroupSelected();
        else groupSelected();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && inEdit() && selected.size) {
        e.preventDefault();
        deleteSelected();
      } else if (e.key.startsWith('Arrow') && inEdit() && selected.size) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        nudge(e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === ']' || e.key === '[') {
        // [ ] — მონიშნულების/კურსორქვეშა ნახაზის ზომა; ნახაზის გარეშე — ინსტრუმენტის ზომა
        const targets = scaleTargets();
        if (targets.length) bumpScaleAll(targets, e.key === ']' ? 1.15 : 1 / 1.15);
        else {
          const sl = $('#toolScale');
          sl.value = Math.min(400, Math.max(30, Number(sl.value) + (e.key === ']' ? 10 : -10)));
          sl.dispatchEvent(new Event('input'));
        }
      }
    });
    updateHistoryUi();
  }

  window.CardTools = { rotateLabels, get editingBoundary() { return !!boundaryEdit; }, init, render, reset, setTool, undo, redo, updateBoundaryUi, select, selectAll, clearSelection, get tool() { return tool; }, get selected() { return [...selected]; } };
})();
