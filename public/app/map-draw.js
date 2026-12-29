'use strict';
/* უბნების მენეჯერი — საზღვრების დახაზვა და რედაქტირება. */

/** მიმდინარე დახაზვის ჰენდლერი (Polygon). */
function drawHandler() {
  return map && map.pm && map.pm.Draw ? map.pm.Draw.Polygon : null;
}

/** არსებული საზღვრის გაუქმება და ახლის დახაზვა წერტილებით — რედაქტირების რეჟიმიდან. */
async function redrawGeometry() {
  if (!editing || editing.mode !== 'edit') return;
  const ed = editing;
  const part = ed.kind === 'cong' ? ed.part || byId(congParts(), ed.id) : null;
  const t = ed.kind === 'terr' ? byId(state.territories, ed.id) : null;
  const what = ed.kind === 'cong' ? (part ? part.name : _t('კრების ტერიტორია')) : terrTitle(t);
  const ok = await confirmDialog(
    _t('გავაუქმოთ „{what}“-ის არსებული საზღვარი და დავხაზოთ ახალი წერტილებით? ძველი შენარჩუნდება მანამ, სანამ ახალს არ შეინახავთ.', { what }),
    { okLabel: _t('თავიდან დახაზვა') }
  );
  if (!ok || editing !== ed) return;
  if (ed.layer) {
    pmDisable(ed.layer);
    dropLayer(ed.layer);
  }
  if (ed.kind === 'cong') {
    editing = { kind: 'cong', mode: 'draw', id: ed.id, part };
    map.pm.enableDraw('Polygon', DRAW_OPTS);
    updateMapToolbar();
  } else {
    beginPartsDraw(ed.id);
  }
  toast(_t('დააწკაპუნეთ რუკაზე ახალი წერტილების დასასმელად'));
}

/** „↶ უკან“ — რეჟიმის მიხედვით: დახაზვისას წერტილი/ნაწილი, რედაქტირებისას — ბოლო ცვლილება. */
function undoLast() {
  if (!editing) return;
  if (editing.mode === 'draw') undoDrawStep();
  else undoEditStep();
}

/** დახაზვისას: ჯერ ბოლო წერტილი, წერტილების გარეშე — ბოლო დასრულებული ნაწილი. */
function undoDrawStep() {
  const ed = editing;
  const d = drawHandler();
  const drawn = d && d.enabled() && d._layer && d._layer.getLatLngs ? d._layer.getLatLngs().length : 0;
  if (drawn) {
    try {
      d._removeLastVertex();
    } catch (e) {
      /* ignore */
    }
    if (!d.enabled()) {
      if (ed.kind === 'terr') map.pm.enableDraw('Polygon', { ...DRAW_OPTS, continueDrawing: true });
      else return cancelEditing();
    }
    updateMapToolbar();
    return;
  }
  if (ed.parts && ed.parts.length) {
    ed.parts.pop();
    const layer = ed.layers.pop();
    if (layer) map.removeLayer(layer);
    updateMapToolbar();
    toast(_t('ბოლო ნაწილი მოიხსნა'));
    return;
  }
  cancelEditing();
}

/** რედაქტირებისას: ბოლო გადატანილი/დამატებული/წაშლილი წერტილის დაბრუნება. */
function undoEditStep() {
  const ed = editing;
  if (!ed || ed.mode !== 'edit' || !ed.layer) return;
  if (!ed.history || !ed.history.length) return toast(_t('დასაბრუნებელი ცვლილება არ არის'));
  const prev = ed.history.pop();
  clearTimeout(ed.recordTimer);
  ed.restoring = true;
  pmDisable(ed.layer);
  try {
    ed.layer.setLatLngs(L.GeoJSON.coordsToLatLngs(prev.coordinates, prev.type === 'MultiPolygon' ? 2 : 1));
    ed.snapshot = JSON.parse(JSON.stringify(prev));
  } catch (e) {
    toast(_t('ცვლილების დაბრუნება ვერ მოხერხდა'), 'error');
  }
  // წერტილების ხელახლა ჩართვა მომდევნო ციკლში — მიმდინარე გადათრევა ჯერ უნდა დასრულდეს
  setTimeout(() => {
    if (editing === ed) reenableVertexEdit(ed, 2);
    ed.restoring = false;
    updateMapToolbar();
  }, 0);
  updateMapToolbar();
}

/** წერტილების რედაქტირების ხელახლა ჩართვა (საჭიროების შემთხვევაში — გამეორებით). */
function reenableVertexEdit(ed, retries) {
  try {
    ed.layer.pm.enable(VERTEX_OPTS);
  } catch (e) {
    if (retries > 0) setTimeout(() => (editing === ed ? reenableVertexEdit(ed, retries - 1) : null), 60);
  }
}

/** წერტილების რედაქტირება: 3 წერტილზე ნაკლებამდე წაშლა არ შეიძლება (Geoman-ს ნაგულისხმევად მთელი ფენა
    მიაქვს და საზღვარი ცარიელი — [[]] — ინახებოდა). */
const VERTEX_OPTS = { allowSelfIntersection: false, removeLayerBelowMinVertexCount: false };

/**
 * საზღვრის შენახვა: ჯერ სერვერი/საცავი, მერე რედაქტირების დასრულება. შეცდომაზე ნახაზი რუკაზე რჩება და
 * „შენახვა“ შეიძლება ხელახლა სცადოთ. done — დასრულება (მხოლოდ წარმატებაზე), msg — შეტყობინება.
 */
async function saveGeometryThen(ed, method, url, body, done, msg) {
  if (ed.saving) return false;
  ed.saving = true;
  const before = ed.kind === 'terr' && (byId(state.territories, ed.id) || {}).geometry;
  try {
    await api(method, url, body);
  } catch (e) {
    toast(e.message, 'error');
    return false;
  } finally {
    ed.saving = false;
  }
  if (editing === ed) editing = null;
  done();
  updateMapToolbar();
  await act(async () => {}, msg);
  // პირველად დახაზულ საზღვარზე ძველი ბარათი არ ძველდება
  if (before && !sameGeometry(before, body.geometry)) await askReprint(ed.id);
  return true;
}

/** რუკა კოორდინატს 6 ციფრამდე ამრგვალებს — უცვლელად შენახული საზღვარი ცვლილებად არ ჩაითვალოს. */
const sameGeometry = (a, b) => {
  const key = (g) => JSON.stringify(g, (k, v) => (typeof v === 'number' ? v.toFixed(5) : v));
  return key(a) === key(b);
};

/** დახაზვის დასრულება პირველ წერტილზე დაწკაპუნების გარეშე. */
function finishDrawing() {
  const d = drawHandler();
  if (!editing || editing.mode !== 'draw' || !d || !d.enabled()) return;
  const pts = d._layer && d._layer.getLatLngs ? d._layer.getLatLngs().length : 0;
  if (pts < 3) return toast(_t('საზღვრისთვის სულ მცირე 3 წერტილია საჭირო'), 'error');
  try {
    d._finishShape();
  } catch (e) {
    toast(_t('დახაზვა ვერ დასრულდა — სცადეთ პირველ წერტილზე დაწკაპუნება'), 'error');
  }
}

/* ---- საზღვრის ნაწილები (უბანი შეიძლება რამდენიმე ცალკე ტერიტორიისგან შედგებოდეს) ---- */

/** გეომეტრიის დაშლა ცალკეულ ნაწილებად: Polygon → 1, MultiPolygon → N. */
function geometryParts(g) {
  if (!g || !g.coordinates || !g.coordinates.length) return [];
  return g.type === 'MultiPolygon' ? g.coordinates.slice() : [g.coordinates];
}

/** ნაწილებისგან გეომეტრიის აწყობა. */
function partsToGeometry(parts) {
  return parts.length === 1 ? { type: 'Polygon', coordinates: parts[0] } : { type: 'MultiPolygon', coordinates: parts };
}

/** დახაზული, ჯერ შეუნახავი ნაწილის ჩვენება რუკაზე. */
function stagePart(ed, coords) {
  const layer = L.GeoJSON.geometryToLayer({ type: 'Feature', geometry: { type: 'Polygon', coordinates: coords } });
  layer.setStyle(partStyle());
  layer.addTo(map);
  ed.parts.push(coords);
  ed.layers.push(layer);
}

/** დროებითი ნაწილების მოხსნა რუკიდან. */
function clearPending(ed) {
  (ed.layers || []).forEach((l) => map.removeLayer(l));
  ed.layers = [];
}

/** წერტილების რედაქტირების გამორთვა (შეცდომაზე სესია არ უნდა გაითიშოს). */
function pmDisable(layer) {
  try {
    if (layer && layer.pm) layer.pm.disable();
  } catch (e) {
    /* ignore */
  }
}

/** ფენის მოხსნა — უბნების ჯგუფიდან ან პირდაპირ რუკიდან. */
function dropLayer(layer) {
  if (!layer) return;
  if (layerGroup && layerGroup.hasLayer(layer)) layerGroup.removeLayer(layer);
  else map.removeLayer(layer);
}

/** უბნის დახაზვის სესიის დაწყება (ნაწილები ინახება „შენახვამდე“). */
function beginPartsDraw(id, seed) {
  cancelNoteMode(); // თორემ პირველი წერტილი შენიშვნის ფორმას გახსნიდა
  const ed = { kind: 'terr', id, mode: 'draw', parts: [], layers: [] };
  editing = ed;
  (seed || []).forEach((c) => stagePart(ed, c));
  map.pm.enableDraw('Polygon', { ...DRAW_OPTS, continueDrawing: true });
  updateMapToolbar();
  return ed;
}

async function startDraw() {
  const id = $('#mapSel').value;
  const t = id && byId(state.territories, id);
  if (!t) return toast(_t('ჯერ აირჩიეთ უბანი სიიდან'), 'error');
  if (t.geometry) {
    const ok = await confirmDialog(_t('ამ უბანს უკვე აქვს საზღვარი. ახლის დახაზვა ძველს ჩაანაცვლებს. გავაგრძელოთ?'));
    if (!ok) return;
  }
  map.closePopup();
  dropLayer(layerById[id]);
  setHighlight(id);
  beginPartsDraw(id);
}

async function onPolygonCreated(e) {
  const layer = e.layer;
  const geometry = layer.toGeoJSON().geometry;
  const ed = editing;
  if (ed && ed.kind === 'terr' && ed.mode === 'draw') {
    map.removeLayer(layer);
    stagePart(ed, geometry.coordinates);
    updateMapToolbar();
    toast(_t('ნაწილი დახაზულია (სულ {count}) — დახაზეთ შემდეგი ან დააჭირეთ „შენახვა“', { count: ed.parts.length }));
    return;
  }
  map.pm.disableDraw();
  if (!ed || (ed.kind !== 'cong' && !ed.id)) {
    map.removeLayer(layer);
    editing = null;
    updateMapToolbar();
    return;
  }
  // შენახვამდე დახაზული ფენა რუკაზე რჩება წერტილების რედაქტირების რეჟიმში: შეცდომაზე არ იკარგება
  const next = { kind: ed.kind, id: ed.id, part: ed.part, mode: 'edit', layer };
  beginVertexEdit(next);
  const [method, url, body, msg] =
    ed.kind === 'cong'
      ? ed.id
        ? ['PUT', `/api/congregation/${ed.id}`, { geometry }, _t('საზღვარი შენახულია')]
        : ['POST', '/api/congregation', { ...ed.part, geometry }, _t('„{name}“ დაემატა', { name: ed.part.name })]
      : ['PUT', `/api/territories/${ed.id}/geometry`, { geometry }, _t('საზღვარი შენახულია')];
  const ok = await saveGeometryThen(next, method, url, body, () => {
    pmDisable(layer);
    map.removeLayer(layer);
  }, msg);
  if (!ok) toast(_t('საზღვარი არ შენახულა — შეასწორეთ ან დააჭირეთ „შენახვა“ ხელახლა'), 'error');
}

/** გეომეტრიის ასლი ისტორიისთვის. */
function geomSnapshot(layer) {
  try {
    return JSON.parse(JSON.stringify(layer.toGeoJSON().geometry));
  } catch (e) {
    return null;
  }
}

/** წერტილების რედაქტირების ჩართვა undo-ისტორიით. */
function beginVertexEdit(ed) {
  cancelNoteMode();
  editing = ed;
  ed.history = [];
  ed.snapshot = geomSnapshot(ed.layer);
  ed.layer.pm.enable(VERTEX_OPTS);
  ed.layer.on('pm:change pm:markerdragend pm:vertexadded pm:vertexremoved', () => recordEditStep(ed));
  updateMapToolbar();
}

/** ცვლილების დამახსოვრება undo-სთვის (გადათრევის დასრულებიდან მცირე პაუზით). */
function recordEditStep(ed) {
  if (ed.restoring || editing !== ed) return;
  clearTimeout(ed.recordTimer);
  ed.recordTimer = setTimeout(() => {
    if (ed.restoring || editing !== ed) return;
    const now = geomSnapshot(ed.layer);
    if (!now || JSON.stringify(now) === JSON.stringify(ed.snapshot)) return;
    if (ed.snapshot) ed.history.push(ed.snapshot);
    ed.snapshot = now;
    updateMapToolbar();
  }, 250);
}

function startEdit() {
  const id = $('#mapSel').value;
  const layer = layerById[id];
  if (!layer) return toast(_t('ამ უბანს საზღვარი არ აქვს — ჯერ დახაზეთ'), 'error');
  congFitPending = false;
  map.closePopup();
  map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 17 });
  setHighlight(id);
  beginVertexEdit({ kind: 'terr', id, mode: 'edit', layer });
}

/** არსებულ საზღვარს ემატება კიდევ ერთი ცალკე ნაწილი. */
function addGeometryPart() {
  const ed = editing;
  if (!ed || ed.mode !== 'edit' || ed.kind !== 'terr') return;
  const g = geomSnapshot(ed.layer);
  pmDisable(ed.layer);
  dropLayer(ed.layer);
  beginPartsDraw(ed.id, geometryParts(g));
  toast(_t('დახაზეთ დამატებითი ნაწილი, შემდეგ — „შენახვა“'));
}

async function saveEdit() {
  const ed = editing;
  if (!ed) return;
  if (ed.mode === 'draw') return saveDrawnParts();
  const { kind, id, layer } = ed;
  const geometry = layer.toGeoJSON().geometry;
  const isNew = kind === 'cong' && !id; // ახალი ნაწილი, რომლის პირველი შენახვა ვერ მოხერხდა
  const url = kind === 'cong' ? (isNew ? '/api/congregation' : `/api/congregation/${id}`) : `/api/territories/${id}/geometry`;
  await saveGeometryThen(
    ed,
    isNew ? 'POST' : 'PUT',
    url,
    isNew ? { ...ed.part, geometry } : { geometry },
    () => {
      pmDisable(layer);
      setHighlight(null);
      if (kind === 'cong') map.removeLayer(layer);
    },
    isNew ? _t('„{name}“ დაემატა', { name: ed.part.name }) : _t('საზღვარი შენახულია')
  );
}

/** დახაზული ნაწილების შენახვა (ერთი — Polygon, რამდენიმე — MultiPolygon). */
async function saveDrawnParts() {
  const ed = editing;
  if (!ed || ed.mode !== 'draw' || ed.kind !== 'terr') return;
  // დაუსრულებელი ნაწილიც უნდა შეინახოს: „შენახვა“ ჯერ მას ხურავს
  const d = drawHandler();
  const open = d && d.enabled() && d._layer && d._layer.getLatLngs ? d._layer.getLatLngs().length : 0;
  if (open >= 3) {
    const before = ed.parts.length;
    finishDrawing();
    if (ed.parts.length === before) return toast(_t('ბოლო ნაწილი ვერ დაიხურა: ხაზები ერთმანეთს კვეთს. გაასწორეთ „უკან“-ით და სცადეთ თავიდან'), 'error');
  }
  if (!ed.parts.length) return toast(_t('ჯერ დახაზეთ საზღვარი'), 'error');
  const geometry = partsToGeometry(ed.parts);
  const n = ed.parts.length;
  await saveGeometryThen(
    ed,
    'PUT',
    `/api/territories/${ed.id}/geometry`,
    { geometry },
    () => {
      setHighlight(null);
      map.pm.disableDraw();
      clearPending(ed);
    },
    n > 1 ? _t('საზღვარი შენახულია ({n} ნაწილი)', { n }) : _t('საზღვარი შენახულია')
  );
}

function cancelEditing() {
  if (!editing) return;
  const ed = editing;
  editing = null;
  setHighlight(null);
  if (ed.mode === 'draw') {
    map.pm.disableDraw();
    clearPending(ed);
  } else if (ed.layer) {
    pmDisable(ed.layer);
    if (ed.kind === 'cong') map.removeLayer(ed.layer);
  }
  updateMapToolbar();
  refreshCongLayers();
  refreshMapLayers();
}

async function deleteGeometry() {
  const id = $('#mapSel').value;
  const t = id && byId(state.territories, id);
  if (!t || !t.geometry) return;
  const ok = await confirmDialog(_t('წავშალოთ უბნის {title} საზღვარი რუკიდან?', { title: terrTitle(t) }), { okLabel: _t('წაშლა'), danger: true });
  if (!ok) return;
  await act(() => api('PUT', `/api/territories/${id}/geometry`, { geometry: null }), _t('საზღვარი წაიშალა'));
}

function focusTerritory(id) {
  const t = byId(state.territories, id);
  if (!t || !openMapView()) return;
  $('#mapSel').value = id;
  updateMapToolbar();
  map.invalidateSize();
  const layer = layerById[id];
  if (layer) {
    congFitPending = false; // პირველ გახსნაზე მთელი კრების ჩვენება ამ უბანს არ უნდა გადაფაროს
    map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 17 });
    setTimeout(() => layer.openPopup(), 250);
  } else {
    toast(_t('უბანს {title} საზღვარი ჯერ არ აქვს — დააჭირეთ „დახაზვა“', { title: terrTitle(t) }));
  }
}

function editTerritoryGeometry(id) {
  const t = byId(state.territories, id);
  if (!t || !openMapView()) return;
  $('#mapSel').value = id;
  updateMapToolbar();
  map.invalidateSize();
  map.closePopup();
  leaveMapModes(); // სხვა საზღვრის დაუსრულებელი ხატვა ან შენიშვნის რეჟიმი
  if (t.geometry) {
    startEdit();
    toast(_t('გადაათრიეთ წერტილები, ან დააჭირეთ „თავიდან დახაზვა“'));
  } else {
    startDraw();
  }
}
