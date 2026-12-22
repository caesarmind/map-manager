'use strict';
/* უბნების მენეჯერი — რუკის შენიშვნები. */

/* ---------- რუკის შენიშვნები: ინფო და ხარვეზი ---------- */

/** ყველა შენიშვნა. */
function notes() {
  return (state && state.notes) || [];
}

/** შენიშვნების ფენის ხელახლა აწყობა. */
function refreshNoteLayers() {
  if (!map || !noteGroup) return;
  noteGroup.clearLayers();
  for (const n of notes()) {
    const kind = NOTE_KINDS[n.type] || NOTE_KINDS.info;
    const marker = L.marker([n.lat, n.lng], {
      icon: L.divIcon({
        className: 'note-marker',
        html: Views.notes.pin({ type: n.type, resolved: !!n.resolvedAt, icon: kind.icon }),
        iconSize: [26, 34],
        iconAnchor: [13, 33],
        popupAnchor: [0, -30],
      }),
      title: String(n.text).slice(0, 80),
      riseOnHover: true,
    });
    marker.noteId = n.id;
    marker.on('click', (e) => {
      lastLayerClick = Date.now();
      if (noteMode) onNoteMapClick(e.latlng);
    });
    marker.bindPopup(() => notePopupHtml(n.id), { maxWidth: 300 });
    noteGroup.addLayer(marker);
  }
}

function notePopupHtml(id) {
  const n = byId(notes(), id);
  if (!n) return '';
  const kind = NOTE_KINDS[n.type] || NOTE_KINDS.info;
  const t = n.territoryId && byId(state.territories, n.territoryId);
  return Views.notes.popup({ note: n, kind, territory: t || null });
}

/** რუკაზე დაწკაპუნებით ახალი შენიშვნის დასმა. */
function startPlaceNote(type) {
  if (editing) return toast(_t('ჯერ დაასრულეთ საზღვრის რედაქტირება'), 'error');
  goToMapView();
  noteMode = { kind: 'place', type };
  $('#map').classList.add('picking');
  updateMapToolbar();
  toast(
    type === 'issue'
      ? _t('დააწკაპუნეთ რუკაზე იმ ადგილას, სადაც საზღვარია არასწორად დახაზული · Esc — გაუქმება')
      : _t('დააწკაპუნეთ რუკაზე იმ ადგილას, სადაც შენიშვნა გაქვთ · Esc — გაუქმება')
  );
}

function startMoveNote(id) {
  if (!byId(notes(), id)) return;
  if (editing) return toast(_t('ჯერ დაასრულეთ საზღვრის რედაქტირება'), 'error');
  if (map) map.closePopup(); // რუკა შეიძლება ჯერ არ გახსნილა (უბნის ფანჯრიდან)
  noteMode = { kind: 'move', id };
  $('#map').classList.add('picking');
  updateMapToolbar();
  toast(_t('დააწკაპუნეთ ახალ ადგილას · Esc — გაუქმება'));
}

function cancelNoteMode() {
  if (!noteMode) return;
  noteMode = null;
  const el = $('#map');
  if (el) el.classList.remove('picking');
  updateMapToolbar();
}

async function onNoteMapClick(latlng) {
  const mode = noteMode;
  cancelNoteMode();
  if (!mode) return;
  if (mode.kind === 'move') {
    const n = byId(notes(), mode.id);
    if (!n) return;
    await act(
      () => api('PUT', `/api/notes/${n.id}`, { lat: latlng.lat, lng: latlng.lng, territoryId: territoryIdAt(latlng) }),
      _t('შენიშვნა გადატანილია')
    );
    return;
  }
  noteForm(null, latlng, mode.type);
}

function noteForm(note, latlng, type) {
  const isEdit = !!note;
  const kindKey = note ? note.type : type || 'info';
  const pos = note ? L.latLng(note.lat, note.lng) : latlng;
  const t = byId(state.territories, note ? note.territoryId : territoryIdAt(pos));
  const ctx = detailCtx;
  openModal({
    title: isEdit ? _t('შენიშვნის რედაქტირება') : _t('ახალი შენიშვნა რუკაზე'),
    body: Views.notes.form({
      note,
      kindKey,
      kinds: Object.entries(NOTE_KINDS).map(([key, k]) => ({ key, icon: k.icon, label: k.label })),
      territories: state.territories,
      territory: t || null,
      lat: pos.lat,
      lng: pos.lng,
    }),
    onMount(el) {
      const form = $('#noteForm', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          type: form.type.value,
          text: form.text.value,
          lat: pos.lat,
          lng: pos.lng,
          territoryId: form.territoryId.value || null,
        };
        const ok = await act(
          () => api(isEdit ? 'PUT' : 'POST', isEdit ? `/api/notes/${note.id}` : '/api/notes', body),
          isEdit ? _t('შენიშვნა შენახულია') : _t('შენიშვნა დაემატა')
        );
        if (ok) {
          closeModal(false);
          reopenDetail(ctx);
        }
      });
      const ta = $('textarea', el);
      if (ta) ta.focus();
    },
  });
}

async function deleteNote(id) {
  const n = byId(notes(), id);
  if (!n) return;
  const ok = await confirmDialog(_t('წავშალოთ ეს შენიშვნა?'), { okLabel: _t('წაშლა'), danger: true });
  if (!ok) return;
  if (map) map.closePopup(); // რუკა შეიძლება ჯერ არ გახსნილა (უბნის ფანჯრიდან)
  const ctx = detailCtx;
  await act(() => api('DELETE', `/api/notes/${id}`), _t('შენიშვნა წაიშალა'));
  reopenDetail(ctx);
}

async function toggleNoteResolved(id) {
  const n = byId(notes(), id);
  if (!n) return;
  if (map) map.closePopup(); // რუკა შეიძლება ჯერ არ გახსნილა (უბნის ფანჯრიდან)
  const ctx = detailCtx;
  await act(
    () => api('PUT', `/api/notes/${id}`, { resolved: !n.resolvedAt }),
    n.resolvedAt ? _t('შენიშვნა ისევ ღიაა') : _t('შენიშვნა მოგვარებულად აღინიშნა')
  );
  reopenDetail(ctx);
}

function setNotesVisible(on) {
  notesVisible = !!on;
  if (noteGroup) {
    if (notesVisible) noteGroup.addTo(map);
    else map.removeLayer(noteGroup);
  }
  try {
    localStorage.setItem('notesVisible', notesVisible ? '1' : '0');
  } catch (e) {
    /* ignore */
  }
  updateMapToolbar();
}

/** შენიშვნის ჩვენება რუკაზე. */
function focusNote(id) {
  const n = byId(notes(), id);
  if (!n) return;
  closeModal(true);
  goToMapView();
  if (!notesVisible) setNotesVisible(true);
  congFitPending = false;
  map.setView([n.lat, n.lng], Math.max(map.getZoom(), 17));
  setTimeout(() => {
    const marker = noteGroup.getLayers().find((l) => l.noteId === id);
    if (marker) marker.openPopup();
  }, 250);
}
