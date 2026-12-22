'use strict';
/* უბნების მენეჯერი — გარსი: render(), ხედების გადართვა, სათაურები, ქვედა ზოლი. */

/** გვერდის თავში მიმაგრებული ზოლები (.demo-bar): მათი ჯამური სიმაღლე → --bar-h.
 *  ზედა ზოლი და მენიუ ამდენით ქვევით იწყება, თორემ ზოლი ფარავს (ტექსტი ვიწრო ეკრანზე ორ ხაზად გადადის). */
const topBarObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(syncTopBarHeight) : null;
function syncTopBarHeight() {
  const h = [...document.querySelectorAll('body > .demo-bar')].reduce((s, b) => s + (b.hidden ? 0 : b.offsetHeight), 0);
  document.documentElement.style.setProperty('--bar-h', h + 'px');
}
function trackTopBar(bar) {
  if (topBarObserver) topBarObserver.observe(bar);
  syncTopBarHeight();
}

function render() {
  // სტენდის პასუხისმგებლის მოწყობილობა: მხოლოდ სტენდის გვერდი
  const solo = standMode();
  // ანგარიშების პასუხისმგებლის მოწყობილობა: მხოლოდ ანგარიშების გვერდი
  const repSolo = reportsMode();
  // ერთ ადამიანს ორივე შეიძლება ჰქონდეს: მაშინ მენიუში ორივე გვერდია და მათ შორის გადადის
  // სტენდის პასუხისმგებელს „ცხრილებიც“ უჩანს: იქ მისი დამტკიცებული ცხრილია
  const soloViews = [solo && 'stand', repSolo && 'reports', solo && 'schedules'].filter(Boolean);
  if (soloViews.length && !soloViews.includes(view)) view = soloViews[0];
  const onStand = solo && (view === 'stand' || view === 'schedules');
  if (view === 'stand' && !standOn()) view = 'dashboard';
  if (view === 'reports' && !reportsOn()) view = 'dashboard';
  // როლით შეზღუდულ რედაქტორს სხვისი გვერდი არ ეხსნება („ჩემი საქმის“ ხედი მხოლოდ მენიუს ამოკლებს)
  if (!focusWide() && !viewShown(view)) view = 'dashboard';
  // გვერდითი პანელი სხვა გვერდს არ მიჰყვება
  const sidePanel = $('#modal-root .overlay--side');
  if (sidePanel && sidePanel.dataset.view !== view) {
    modalOnClose = null;
    closeModal(true);
  }
  focusWarmUp();
  document.body.classList.toggle('stand-mode', solo || repSolo);
  document.body.classList.toggle('stand-solo', solo);
  const navStand = $('#sideNav .nav-stand');
  if (navStand) navStand.hidden = !standOn();
  const navRep = $('#sideNav .nav-reports');
  if (navRep) navRep.hidden = !reportsOn();
  document.body.classList.toggle('viewer', isViewer());
  applyCapStyle();
  const name = onStand
    ? StandStore.doc.congregationName || LocalStore.meta.stand.name
    : repSolo
      ? ReportsStore.index.doc.congregationName || LocalStore.meta.reports.name
      : state.settings.congregationName;
  $('#congName').textContent = name ? name + (onStand ? ` — ${_t('სტენდი')}` : repSolo ? ` — ${_t('ანგარიშები')}` : '') : _t('კრების მენეჯერი');
  document.title = name ? `${name} — ${_t('კრების მენეჯერი')}` : _t('კრების მენეჯერი');
  const foot = $('#footerText');
  if (foot) foot.innerHTML = Views.footerText({ name, app: APP, build: window.UBNEBI_VERSION });
  const terrAlerts = seesTerrAlerts();
  const overdue = terrAlerts ? state.territories.filter((t) => t.status === 'overdue').length : 0;
  const badge = $('#badgeOverdue');
  badge.hidden = !overdue;
  badge.textContent = overdue;
  // ზარი: აქტიური შეხსენებები = ვადაგადაცილებული + ვადამოახლოებული + ქაღალდზე გადასატანი უბნები
  // + სხვა პასუხისმგებლობების მოსაგვარებელი საქმეები (შეუვსებელი ცვლები, განრიგები, ჩაუბარებელი ანგარიშები)
  const due = overdue + (seesTerrDue() ? state.territories.filter((t) => t.status === 'dueSoon').length + paperCount() : 0) + focusAlerts().length;
  const bell = $('#bellBtn');
  $('#bellCount').hidden = !due;
  $('#bellCount').textContent = due > 99 ? '99+' : due;
  bell.classList.toggle('has-overdue', overdue > 0);
  bell.title = due ? `${_t('შეხსენებები')}: ${due}` : _t('შეხსენებები');
  bell.setAttribute('aria-label', bell.title);
  // „კრების ტერიტორია“ მენიუში მხოლოდ მას უჩანს, ვისაც რუკის შეცვლა შეუძლია
  const congLink = $('#sideNav [data-action="cong-manage"]');
  if (congLink) congLink.closest('li').hidden = isViewer() || !can('map');
  applyFocusNav();
  renderReminders();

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
    stand: renderStand,
    reports: renderReports,
    cleaning: renderCleaning,
    meetings: renderMeetings,
    midweek: renderMidweek,
    schedules: renderSchedules,
  };
  renderers[view]();
  renderOffers();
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

