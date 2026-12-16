'use strict';
/* უბნების მენეჯერი — გარსი: render(), ხედების გადართვა, სათაურები, ქვედა ზოლი. */

function render() {
  document.body.classList.toggle('viewer', isViewer());
  applyCapStyle();
  const name = state.settings.congregationName;
  $('#congName').textContent = name ? `${name} — ${_t('უბნები')}` : _t('უბნების მენეჯერი');
  document.title = name ? `${name} — ${_t('უბნების მენეჯერი')}` : _t('უბნების მენეჯერი');
  const foot = $('#footerText');
  if (foot) foot.innerHTML = Views.footerText({ name, app: APP, build: window.UBNEBI_VERSION });
  const overdue = state.territories.filter((t) => t.status === 'overdue').length;
  const badge = $('#badgeOverdue');
  badge.hidden = !overdue;
  badge.textContent = overdue;

  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $$('.view').forEach((s) => (s.hidden = s.id !== `view-${view}`));
  $('main').classList.toggle('map-mode', view === 'map');

  const renderers = {
    dashboard: renderDashboard,
    territories: renderTerritories,
    members: renderMembers,
    map: renderMap,
    journal: renderJournal,
    stats: renderStats,
    settings: renderSettings,
  };
  renderers[view]();
  if (view !== 'map' && map) refreshMapLayers();
  renderWelcome();
}

/** რუკიდან წასვლისას: დაწყებული საზღვრის ხატვა და შენიშვნის დასმა/გადატანა უქმდება. */
function leaveMapModes() {
  if (typeof editing !== 'undefined' && editing) cancelEditing();
  if (typeof noteMode !== 'undefined' && noteMode) cancelNoteMode();
}

function switchView(v) {
  document.body.classList.remove('nav-open'); // მობილურზე უჯრა იხურება
  if (v === view) return;
  if (view === 'map') leaveMapModes();
  view = v;
  render();
  if (!SERVER_MODE) renderSync();
  window.scrollTo(0, 0);
}

