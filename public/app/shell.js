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
  // მხოლოდ სტენდი ან ანგარიშებია გახსნილი (ან ორივე): დაფა, თავისი გვერდი, „ცხრილები“ და ამ მოწყობილობის პარამეტრები
  const solo = standMode();
  const repSolo = reportsMode();
  if ((solo || repSolo) && !['dashboard', solo && 'stand', repSolo && 'reports', 'schedules', 'settings'].includes(view)) view = 'dashboard';
  if (view === 'stand' && !standOn()) view = 'dashboard';
  if (view === 'reports' && !reportsOn()) view = 'dashboard';
  // როლით შეზღუდულ რედაქტორს სხვისი გვერდი არ ეხსნება („ჩემი საქმის“ ხედი მხოლოდ მენიუს ამოკლებს)
  if (!focusWide() && !viewShown(view)) view = 'dashboard';
  // გვერდითი პანელი სხვა გვერდს არ მიჰყვება
  const sidePanel = $('#modal-root .overlay--side');
  if (sidePanel && sidePanel.dataset.view !== view) closeModal(true); // თავისი onClose-ით: არჩეული სტრიქონიც იხსნება, დაბრუნებისას პანელი თავისით რომ არ გაიხსნას
  focusWarmUp();
  document.body.classList.toggle('stand-mode', solo || repSolo);
  renderUpdate();
  const navStand = $('#sideNav .nav-stand');
  if (navStand) navStand.hidden = !standOn();
  const navRep = $('#sideNav .nav-reports');
  const own = navMyGroup();
  if (navRep) navRep.hidden = !reportsOn() || !!(own && own.alone);
  const navOwn = $('#sideNav .nav-mygroup');
  if (navOwn) {
    navOwn.hidden = !own;
    if (own) $('span', navOwn).textContent = own.n > 1 ? _t('ჩემი ჯგუფები') : _t('ჩემი ჯგუფი');
  }
  document.body.classList.toggle('viewer', isViewer());
  applyCapStyle();
  const name = solo
    ? StandStore.doc.congregationName || LocalStore.meta.stand.name
    : repSolo
      ? ReportsStore.index.doc.congregationName || LocalStore.meta.reports.name
      : state.settings.congregationName;
  $('#congName').textContent = name ? name + (solo && view === 'stand' ? ` — ${_t('სტენდი')}` : repSolo && view === 'reports' ? ` — ${_t('ანგარიშები')}` : '') : _t('კრების მენეჯერი');
  $('#navCong').textContent = name || '';
  document.title = name ? `${name} — ${_t('კრების მენეჯერი')}` : _t('კრების მენეჯერი');
  const foot = $('#footerText');
  if (foot) foot.innerHTML = Views.footerText({ name, app: APP, build: window.UBNEBI_VERSION });
  const terrAlerts = seesTerrAlerts();
  const overdue = terrAlerts ? state.territories.filter((t) => t.status === 'overdue').length : 0;
  const badge = $('#badgeOverdue');
  badge.hidden = !overdue;
  badge.textContent = overdue;
  const due = bellCount();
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
  navReportsMark();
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
    finance: renderFinance,
    meetings: renderMeetings,
    midweek: renderMidweek,
    schedules: renderSchedules,
  };
  renderers[view]();
  renderOffers();
  if (view !== 'map' && map) refreshMapLayers();
  renderWelcome();
  // იგივე მენიუ სხვა გვერდებზეც („როგორ მუშაობს“, ბეჭდვა…) — app-shell.js
  const wide = focusWide() && !(solo || repSolo);
  AppShell.save(
    document.body.classList.contains('welcome-mode')
      ? null
      : { name, demo: isDemo(), solo: solo || repSolo, due, overdue, focus: wide ? focusSwitchModel() : null, mine: own ? own.n : 0 }
  );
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
    memberMarking = false; // მონიშვნის რეჟიმი სხვა გვერდზე გადასვლისას მთავრდება
    render();
    if (!SERVER_MODE) renderSync();
    window.scrollTo(0, 0);
  });
}

/** დაფისა და ზარის ბმული: გვერდის სახელი, ანგარიშებში ჯგუფიც — „reports:g1“ ამ ჯგუფს ხსნის, „reports:“ ჯგუფების სიას.
 *  თვეც ის იხსნება, რომელსაც ბლოკი აჩვენებს. */
function gotoView(target) {
  const [v, gid] = String(target).split(':');
  if (v === 'reports' && gid !== undefined) {
    reportsView.month = Ubnebi.reports.defaultMonth();
    return openReports(gid);
  }
  switchView(v);
}
/** ანგარიშები ამ ჯგუფზე; '' — სია. არჩეული თვე რჩება. */
function openReports(gid) {
  Object.assign(reportsView, { gid, left: null, back: 0 });
  if (view === 'reports') {
    repShow();
    window.scrollTo(0, 0);
  }
  switchView('reports');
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

