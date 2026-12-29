'use strict';
/* უბნების მენეჯერი — კრების ტერიტორია რუკაზე. */

/* ---------- კრების ტერიტორია ---------- */
const congParts = () => (state && Array.isArray(state.congregation) ? state.congregation : []);

/** კრების ტერიტორიის ნაწილების დახატვა (რედაქტირებადი ნაწილი გამოტოვებულია). */
function refreshCongLayers() {
  if (!map || !congGroup) return;
  congGroup.clearLayers();
  congLayerById = {};
  const skip = editing && editing.kind === 'cong' && editing.mode === 'edit' ? editing.id : null;
  for (const c of congParts()) {
    if (!c.geometry || c.id === skip) continue;
    let layer;
    try {
      layer = L.GeoJSON.geometryToLayer(
        { type: 'Feature', geometry: c.geometry },
        { pane: 'congregation', interactive: false }
      );
    } catch (e) {
      continue;
    }
    if (!layer.getBounds().isValid()) continue; // ცარიელი საზღვარი fitBounds-ს ამტვრევს
    // თეთრი არშია: მუქი წყვეტილი ხაზი სატელიტურ სურათზეც იკითხება
    congGroup.addLayer(
      L.GeoJSON.geometryToLayer(
        { type: 'Feature', geometry: c.geometry },
        { pane: 'congregation', interactive: false }
      ).setStyle({ color: '#fff', weight: 6, opacity: 0.8, fill: false })
    );
    layer.setStyle({
      color: congLine(),
      weight: 3,
      opacity: 0.95,
      dashArray: '10 6',
      fillColor: congLine(),
      fillOpacity: 0.05,
    });
    // ერთადერთი ნაწილის სახელი ახალს არაფერს ამბობს და შუაში უბნების ნომრებს ფარავს
    if (c.name && congParts().length > 1) layer.bindTooltip(esc(c.name), { permanent: true, direction: 'center', className: 'cong-label' });
    congGroup.addLayer(layer);
    congLayerById[c.id] = layer;
  }
}

function setCongVisible(on) {
  congVisible = !!on;
  if (congGroup) {
    if (congVisible) congGroup.addTo(map);
    else map.removeLayer(congGroup);
  }
  try {
    localStorage.setItem('congVisible', congVisible ? '1' : '0');
  } catch (e) {
    /* ignore */
  }
  updateMapToolbar();
}

function fitCongregation() {
  if (!congGroup || !congGroup.getLayers().length) {
    return toast(_t('კრების ტერიტორია ჯერ არ არის — გახსენით „კრების ტერიტორიის მართვა“ და დახაზეთ ან ატვირთეთ KML'), 'error');
  }
  if (!congVisible) setCongVisible(true);
  map.fitBounds(congGroup.getBounds(), { padding: [24, 24] });
}

function focusCongPart(id) {
  if (!goToMapView()) return;
  if (!congVisible) setCongVisible(true);
  const layer = congLayerById[id];
  if (!layer) return toast(_t('ამ ნაწილს საზღვარი ჯერ არ აქვს — დააჭირეთ „საზღვრის დახაზვას“'), 'error');
  congFitPending = false;
  map.fitBounds(layer.getBounds(), { padding: [30, 30], maxZoom: 17 });
}

/** რუკის ხედის გახსნა (მოდალის დახურვით). false — ამ ადამიანს რუკის გვერდი არ აქვს: სად იყო, იქ რჩება. */
function openMapView() {
  if (!mapShown()) return toast(_t('რუკა თქვენს მენიუში არ არის'), 'info'), false;
  closeModal(true);
  if (view !== 'map') {
    view = 'map';
    render();
  }
  return true;
}
function goToMapView() {
  if (!openMapView()) return false;
  map.invalidateSize();
  map.closePopup();
  return true;
}

/** ახალი ნაწილის ან დასახელების ფორმა. */
function congForm(part) {
  const isEdit = !!part;
  openModal({
    title: isEdit ? _t('ნაწილის რედაქტირება — {name}', { name: part.name }) : _t('კრების ტერიტორიის ახალი ნაწილი'),
    body: Views.congregation.form(part),
    onMount(el) {
      $('#congForm', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = { name: String(fd.get('name') || '').trim(), notes: String(fd.get('notes') || '').trim() };
        if (!body.name) return;
        if (isEdit) {
          const ok = await act(async () => {
            await api('PUT', `/api/congregation/${part.id}`, body);
            closeModal(false);
          }, _t('შენახულია'));
          if (ok) congregationManager();
        } else {
          closeModal(false);
          startCongDraw(body);
        }
      });
    },
  });
}

/** კრების ტერიტორიის მართვის ფანჯარა. */
function congregationManager() {
  const list = congParts();
  openModal({
    title: _t('კრების ტერიტორია'),
    wide: true,
    body: Views.congregation.manager(list),
    onMount(el) {
      $('#congKml', el).addEventListener('change', uploadCongKml);
      renderCongFiles(el);
    },
  });
}

/** data/congregation/ საქაღალდეში მდებარე KML ფაილების სია. */
async function renderCongFiles(root) {
  const box = $('#congFiles', root);
  if (!box) return;
  let files = [];
  try {
    files = (await api('GET', '/api/congregation/files')).files || [];
  } catch (e) {
    return;
  }
  if (!files.length) return;
  box.innerHTML = Views.congregation.files({ serverMode: SERVER_MODE, files });
}

async function uploadCongKml(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const fd = new FormData();
  fd.append('kml', file);
  let res;
  try {
    res = await api('POST', '/api/congregation/upload', fd, true);
  } catch (err) {
    return toast(err.message, 'error');
  }
  toast(_t('ფაილი შენახულია: {file}', { file: res.file }));
  importCongFile(res.file);
}

/**
 * ფაილიდან დამატება — ჯერ ვირჩევთ, რომელი საზღვრები გვინდა.
 * (ფაილში დარჩენილი ძველი საზღვრები თავისით აღარ ემატება.)
 */
async function importCongFile(fileName) {
  let info;
  try {
    info = ((await api('GET', '/api/congregation/files')).files || []).find((f) => f.file === fileName);
  } catch (e) {
    return toast(_t('ფაილის წაკითხვა ვერ მოხერხდა'), 'error');
  }
  if (!info || !info.names.length) return toast(_t('ფაილში საზღვარი ვერ მოიძებნა'), 'error');
  const existing = congParts().map((c) => c.name);
  openModal({
    title: _t('რომელი საზღვრები დავამატოთ? — {file}', { file: fileName }),
    body: Views.congregation.importForm({ names: info.names, existing }),
    onMount(el) {
      $('#congImportForm', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const indexes = $$('input[name=idx]:checked', e.target).map((i) => Number(i.value));
        if (!indexes.length) return toast(_t('აირჩიეთ მაინც ერთი საზღვარი'), 'error');
        const ok = await act(async () => {
          await api('POST', '/api/congregation/import', { file: fileName, indexes });
          closeModal(false);
        }, _t('დაემატა {n} საზღვარი', { n: indexes.length }));
        if (ok) congregationManager();
      });
    },
  });
}

async function deleteCongPart(id) {
  const c = byId(congParts(), id);
  if (!c) return;
  const ok = await confirmDialog(_t('წავშალოთ კრების ტერიტორიის ნაწილი „{name}“?', { name: c.name }), {
    okLabel: _t('წაშლა'),
    danger: true,
  });
  if (!ok) return;
  const done = await act(() => api('DELETE', `/api/congregation/${id}`), _t('ნაწილი წაიშალა'));
  if (done) congregationManager();
}

/** ახალი ნაწილის დახაზვა რუკაზე. */
function startCongDraw(part) {
  goToMapView();
  cancelNoteMode();
  if (!congVisible) setCongVisible(true);
  editing = { kind: 'cong', mode: 'draw', id: null, part };
  map.pm.enableDraw('Polygon', DRAW_OPTS);
  updateMapToolbar();
}

/** არსებული ნაწილის საზღვრის რედაქტირება. */
function startCongEditGeom(id) {
  const c = byId(congParts(), id);
  if (!c) return;
  goToMapView();
  cancelNoteMode();
  if (!congVisible) setCongVisible(true);
  if (!c.geometry) {
    editing = { kind: 'cong', mode: 'draw', id, part: c };
    map.pm.enableDraw('Polygon', DRAW_OPTS);
    updateMapToolbar();
    return;
  }
  let layer;
  try {
    layer = L.GeoJSON.geometryToLayer({ type: 'Feature', geometry: c.geometry });
  } catch (e) {
    return toast(_t('ამ ნაწილის საზღვარი ვერ წაიკითხა'), 'error');
  }
  layer.setStyle({ color: congLine(), weight: 3, fillColor: congLine(), fillOpacity: 0.12 });
  layer.addTo(map);
  const ed = { kind: 'cong', mode: 'edit', id, layer };
  editing = ed;
  congFitPending = false;
  refreshCongLayers();
  map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 17 });
  beginVertexEdit(ed);
}
