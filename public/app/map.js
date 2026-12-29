'use strict';
/* უბნების მენეჯერი — რუკა: ინიციალიზაცია, ფენები, სტილები, ხელსაწყოთა ზოლი. */

/* ---------- map ---------- */
function initMap() {
  if (map) return;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem('mapView') || 'null');
  } catch (e) {
    /* ignore */
  }
  map = L.map('map', {
    center: saved ? saved.center : DEFAULT_CENTER,
    zoom: saved ? saved.zoom : DEFAULT_ZOOM,
    maxZoom: MapKit.MAX_ZOOM,
    // რუკის დატრიალება: ორი თითით ჟესტი, Shift+თაგვის ბორბალი, კომპასის ღილაკები
    rotate: true,
    bearing: (saved && saved.bearing) || 0,
    touchRotate: true,
    rotateControl: false,
  });
  // კრების საზღვარი უბნების ქვეშ იხატება და მაუსს არ იჭერს
  // rotatePane-ში: mapPane-ში შექმნილს ფონის ფილები ფარავდა და რუკასთან ერთად არ ტრიალებდა
  map.createPane('congregation', map.getPane('rotatePane') || undefined);
  map.getPane('congregation').style.zIndex = 350;
  map.getPane('congregation').style.pointerEvents = 'none';
  const LegendControl = L.Control.extend({
    options: { position: 'bottomleft' },
    onAdd() {
      const div = L.DomUtil.create('div', 'map-legend');
      div.innerHTML = Views.map.legend(Object.entries(STATUS).map(([key, s]) => ({ key, label: s.label })));
      return div;
    },
  });
  // ფონის გადამრთველი და კომპასი — საერთო მოდული (mapkit.js); არჩევანი localStorage-ში ინახება
  MapKit.attachBasemaps(map);
  MapKit.rotateControl(map);
  MapKit.ctrlDragRotate(map); // Ctrl + გადათრევა — დატრიალება
  map.addControl(new LegendControl());
  noteGroup = L.layerGroup();
  try {
    notesVisible = localStorage.getItem('notesVisible') !== '0';
  } catch (e) {
    /* ignore */
  }
  if (notesVisible) noteGroup.addTo(map);
  congGroup = L.featureGroup();
  try {
    congVisible = localStorage.getItem('congVisible') !== '0';
  } catch (e) {
    /* ignore */
  }
  if (congVisible) congGroup.addTo(map);
  congFitPending = !saved; // პირველ გახსნაზე კრების ტერიტორია მთლიანად ჩანს
  layerGroup = L.featureGroup().addTo(map);
  const saveView = () => {
    try {
      localStorage.setItem(
        'mapView',
        JSON.stringify({ center: map.getCenter(), zoom: map.getZoom(), bearing: mapBearing() })
      );
    } catch (e) {
      /* ignore */
    }
  };
  map.on('moveend', saveView);
  map.on('rotate', saveView);
  map.pm.setLang(
    'ka',
    {
      tooltips: {
        firstVertex: _t('დააწკაპუნეთ პირველი წერტილის დასასმელად'),
        continueLine: _t('დააწკაპუნეთ შემდეგი წერტილის დასასმელად'),
        finishPoly: _t('დასასრულებლად დააწკაპუნეთ პირველ წერტილზე'),
      },
    },
    'en'
  );
  map.pm.setGlobalOptions({ allowSelfIntersection: false, snappable: true, snapDistance: 15 });
  map.on('pm:create', onPolygonCreated);
  map.on('popupopen', (e) => {
    $$('[data-action]', e.popup.getElement()).forEach((b) =>
      b.addEventListener('click', (ev) => {
        ev.preventDefault();
        dispatchAction(b);
      })
    );
    const src = e.popup._source;
    setHighlight(src && src.territoryId ? src.territoryId : null);
  });
  // ცარიელ ადგილას დაწკაპუნება მონიშვნას ხსნის (უბანზე დაწკაპუნება — არა)
  map.on('click', (e) => {
    if (noteMode) return onNoteMapClick(e.latlng);
    if (editing) return;
    if (Date.now() - lastLayerClick < 80) return;
    setHighlight(null);
  });
}

/* --- წერტილი მრავალკუთხედში (უბნის ავტომატური მიბმა) --- */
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

function pointInPolygon(x, y, rings) {
  if (!rings.length || !pointInRing(x, y, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing(x, y, rings[i])) return false;
  return true;
}

/** რომელი უბნის საზღვრებშია წერტილი. */
function territoryIdAt(latlng) {
  if (!latlng || !state) return null;
  const x = latlng.lng;
  const y = latlng.lat;
  for (const t of state.territories) {
    if (!t.geometry) continue;
    const parts = t.geometry.type === 'MultiPolygon' ? t.geometry.coordinates : [t.geometry.coordinates];
    if (parts.some((rings) => pointInPolygon(x, y, rings))) return t.id;
  }
  return null;
}

/* ---------- რუკის დატრიალება ---------- */

/** მიმდინარე კუთხე გრადუსებში (0–359). */
function mapBearing() {
  return MapKit.bearing(map);
}

/** რუკის დატრიალება მითითებული კუთხით. */
function rotateMap(delta) {
  setMapBearing(mapBearing() + delta);
}

/** კონკრეტული კუთხის დაყენება. */
function setMapBearing(deg) {
  MapKit.setBearing(map, deg);
}

function styleFor(t) {
  const c = statusColor(t.status);
  return { color: c, weight: 3, opacity: 1, fillColor: c, fillOpacity: 0.22 };
}

/** უბნის მონიშვნა რუკაზე — მისი საზღვარი ხაზგასმულია, დანარჩენები ფერმკრთალდება. */
function setHighlight(id) {
  if (highlightId === id) return;
  highlightId = id || null;
  applyLayerStyles();
}

/** საზღვრების გაფორმება მონიშვნის მიხედვით. */
function applyLayerStyles() {
  if (!layerGroup) return;
  const hi = highlightId ? layerById[highlightId] : null;
  layerGroup.eachLayer((layer) => {
    const base = layer._baseStyle;
    if (!base) return;
    const on = !hi || layer === hi;
    layer.setStyle(
      !hi
        ? base
        : on
          ? { ...base, weight: 3, opacity: 1, fillOpacity: 0.3 }
          : { ...base, weight: 2, opacity: 0.6, fillOpacity: 0.12 }
    );
    const tip = layer.getTooltip && layer.getTooltip();
    const el = tip && tip.getElement && tip.getElement();
    if (el) {
      el.classList.toggle('dim', !!hi && !on);
      el.classList.toggle('hi', !!hi && on);
    }
  });
  if (hi && hi.bringToFront) hi.bringToFront();
}

function popupHtml(id) {
  const t = byId(state.territories, id);
  if (!t) return '';
  const openIssues = notes().filter((n) => n.territoryId === t.id && n.type === 'issue' && !n.resolvedAt).length;
  return Views.map.popup({ territory: t, statusLabel: STATUS[t.status].label, openIssues });
}

/* Territories with exactly the same outline (one apartment building split into entrances/floor ranges)
   are drawn once, labelled with all their numbers, and share a popup that lists each of them. */
const STATUS_RANK = { available: 0, assigned: 1, dueSoon: 2, overdue: 3 };

function stackLabel(ts) {
  const nums = ts.map((t) => String(t.number));
  if (nums.length === 1) return nums[0];
  const ints = nums.map(Number);
  const consecutive = ints.every((n, i) => Number.isInteger(n) && (i === 0 || n === ints[i - 1] + 1));
  return consecutive ? `${nums[0]}–${nums[nums.length - 1]}` : nums.join(', ');
}

function stackPopupHtml(ids) {
  const ts = ids.map((id) => byId(state.territories, id)).filter(Boolean);
  return Views.map.stackPopup(ts.map((t) => ({ territory: t, statusLabel: STATUS[t.status].label })));
}

function refreshMapLayers() {
  if (!map || editing) return;
  layerGroup.clearLayers();
  layerById = {};
  const stacks = new Map();
  for (const t of state.territories) {
    if (!t.geometry) continue;
    const key = JSON.stringify(t.geometry);
    if (!stacks.has(key)) stacks.set(key, []);
    stacks.get(key).push(t);
  }
  for (const ts of stacks.values()) {
    let layer;
    try {
      layer = L.GeoJSON.geometryToLayer({ type: 'Feature', geometry: ts[0].geometry });
    } catch (e) {
      continue;
    }
    // ადრე შენახული ცარიელი საზღვარი ([[]]) — fitBounds-ს ამტვრევს, რუკაზე არ ჩანს
    if (!layer.getBounds().isValid()) continue;
    const worst = ts.reduce((a, b) => (STATUS_RANK[b.status] > STATUS_RANK[a.status] ? b : a));
    layer._baseStyle = styleFor(worst);
    layer.setStyle(layer._baseStyle);
    layer.bindTooltip(esc(stackLabel(ts)), { permanent: true, direction: 'center', className: 'terr-label' });
    const ids = ts.map((t) => t.id);
    layer.bindPopup(() => (ids.length === 1 ? popupHtml(ids[0]) : stackPopupHtml(ids)), { maxWidth: 320 });
    layer.territoryId = ids[0];
    layer.on('click', (e) => {
      lastLayerClick = Date.now();
      // შენიშვნის დასმისას უბნის საზღვარიც „რუკის“ დაწკაპუნებად ჩაითვლება
      if (noteMode) onNoteMapClick(e.latlng);
    });
    layerGroup.addLayer(layer);
    for (const id of ids) layerById[id] = layer;
  }
  if (highlightId && !layerById[highlightId]) highlightId = null;
  applyLayerStyles();
}

function renderMap() {
  initMap();
  const sel = $('#mapSel');
  const prev = sel.value;
  sel.innerHTML = Views.map.selectOptions(state.territories);
  if (prev && byId(state.territories, prev)) sel.value = prev;
  // სინქრონიზაციამ მოიტანა წაშლა: რასაც ვხაზავთ, აღარ არსებობს
  if (editing && editing.id && !byId(editing.kind === 'cong' ? congParts() : state.territories, editing.id)) {
    cancelEditing();
    toast(_t('ეს უბანი ან ნაწილი სხვამ წაშალა — ხატვა შეჩერდა'), 'error');
  }
  refreshCongLayers();
  refreshNoteLayers();
  updateMapToolbar();
  setTimeout(() => {
    map.invalidateSize();
    if (congFitPending && congGroup.getLayers().length) {
      congFitPending = false;
      map.fitBounds(congGroup.getBounds(), { padding: [24, 24] });
    }
  }, 0);
  refreshMapLayers();
}

function updateMapToolbar() {
  // ხატვისას ზოლი იმ უბანს ეხება, რომელიც იხაზება, და არა სიაში არჩეულს
  const id = editing && editing.kind === 'terr' ? editing.id : $('#mapSel').value;
  const t = id ? byId(state.territories, id) : null;
  const has = !!(t && t.geometry);
  $('#mapTools').hidden = !!editing;
  $('#mapEditing').hidden = !editing;
  $('#mapSel').disabled = !!editing;
  $('#mapGo').disabled = !has;
  $('#mapDraw').disabled = !t;
  $('#mapEdit').disabled = !has;
  $('#mapDel').disabled = !has;
  const hasCong = !!(congGroup && congGroup.getLayers().length);
  $('#mapCong').classList.toggle('active', congVisible && hasCong);
  $('#mapCong').setAttribute('aria-pressed', String(congVisible && hasCong));
  $('#mapCong').disabled = !hasCong;
  $('#mapCongFit').disabled = !hasCong;
  $('#mapCongEdit').disabled = !!editing;
  const noteCount = notes().length;
  const openIssues = notes().filter((n) => n.type === 'issue' && !n.resolvedAt).length;
  const notesBtn = $('#mapNotesToggle');
  notesBtn.classList.toggle('active', notesVisible);
  notesBtn.setAttribute('aria-pressed', String(notesVisible));
  notesBtn.title = `${_t('შენიშვნები: {n}', { n: noteCount })}${openIssues ? ' · ' + _t('{n} შეცდომა', { n: openIssues }) : ''} — ${_t('ჩვენება/დამალვა')}`;
  $('#mapNoteCount').textContent = noteCount ? ' ' + noteCount : '';
  $('#mapNoteInfo').disabled = !!editing;
  $('#mapNoteIssue').disabled = !!editing;
  $('#mapNoteInfo').classList.toggle('active', !!noteMode && noteMode.type === 'info');
  $('#mapNoteIssue').classList.toggle('active', !!noteMode && noteMode.type === 'issue');
  if (editing) {
    const part = editing.kind === 'cong' ? editing.part || byId(congParts(), editing.id) : null;
    const what = editing.kind === 'cong' ? (part ? part.name : _t('კრების ტერიტორია')) : t ? terrTitle(t) : '';
    const drawing = editing.mode === 'draw';
    const staging = drawing && editing.kind === 'terr';
    const n = staging ? editing.parts.length : 0;
    $('#mapHint').textContent = !drawing
      ? _t('{what}: გადაათრიეთ წერტილები. შეცდომა გააუქმეთ „უკან“-ით, წერტილი წაშალეთ მასზე მარჯვენა დაწკაპუნებით.', { what })
      : n
        ? _t('{what}: მზადაა {n} ნაწილი — დახაზეთ შემდეგი ნაწილი ან დააჭირეთ „შენახვა“.', { what, n })
        : _t('{what}: დააწკაპუნეთ რუკაზე წერტილების დასასმელად; ნაწილი დაასრულეთ პირველ წერტილზე ან „ნაწილი“.', { what });
    $('#mapSave').hidden = drawing && !staging;
    $('#mapSave').disabled = staging && !n;
    $('#mapSave').innerHTML = Views.map.saveLabel(n);
    $('#mapRedraw').hidden = drawing;
    $('#mapAddPart').hidden = drawing || editing.kind !== 'terr';
    $('#mapFinish').hidden = !drawing;
    $('#mapUndoPt').hidden = false;
    $('#mapUndoPt').disabled = !drawing && !(editing.history && editing.history.length);
  }
}

function bindMapToolbar() {
  $('#mapSel').addEventListener('change', () => {
    updateMapToolbar();
    setHighlight($('#mapSel').value || null);
    const layer = layerById[$('#mapSel').value];
    if (layer) map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 17 });
  });
  $('#mapGo').addEventListener('click', () => focusTerritory($('#mapSel').value));
  $('#mapCong').addEventListener('click', () => setCongVisible(!congVisible));
  $('#mapCongFit').addEventListener('click', fitCongregation);
  $('#mapCongEdit').addEventListener('click', congregationManager);
  $('#mapNoteInfo').addEventListener('click', () => startPlaceNote('info'));
  $('#mapNoteIssue').addEventListener('click', () => startPlaceNote('issue'));
  $('#mapNotesToggle').addEventListener('click', () => setNotesVisible(!notesVisible));
  $('#mapDraw').addEventListener('click', startDraw);
  $('#mapEdit').addEventListener('click', startEdit);
  $('#mapDel').addEventListener('click', deleteGeometry);
  $('#mapRedraw').addEventListener('click', redrawGeometry);
  $('#mapAddPart').addEventListener('click', addGeometryPart);
  $('#mapUndoPt').addEventListener('click', undoLast);
  $('#mapFinish').addEventListener('click', finishDrawing);
  $('#mapSave').addEventListener('click', saveEdit);
  $('#mapCancel').addEventListener('click', cancelEditing);
}
