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
  // მენიუს ჯგუფი, რომელშიც მიმდინარე გვერდია — მონიშნული და გახსნილი
  $$('.side-nav__group').forEach((g) => {
    const has = !!$(`.tab[data-view="${view}"]`, g);
    g.classList.toggle('has-active', has);
    if (has) g.open = true;
  });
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
  leaveMapThen(() => {
    view = v;
    render();
    if (!SERVER_MODE) renderSync();
    window.scrollTo(0, 0);
  });
}

/** რუკიდან სხვა გვერდზე გადასვლა: დაუსრულებელ საზღვარზე ჯერ ვეკითხებით, რომ დახაზული ჩუმად არ დაიკარგოს. */
function leaveMapThen(go) {
  if (view !== 'map' || typeof editing === 'undefined' || !editing) {
    if (view === 'map') leaveMapModes();
    return go();
  }
  confirmDialog(_t('საზღვრის ხატვა დაუსრულებელია და შენახული არ არის. გავაუქმოთ?'), { okLabel: _t('ხატვის გაუქმება'), danger: true }).then((ok) => {
    if (!ok) return;
    leaveMapModes();
    go();
  });
}

