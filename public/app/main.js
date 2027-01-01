'use strict';
/* უბნების მენეჯერი — შეხსენებების შეტყობინებები, მოქმედებები (data-action), ინიციალიზაცია — ბოლოს იტვირთება. */

/* ---------- notifications ---------- */
function checkNotifications(force = false) {
  if (accessLost() || accessStale()) return; // წვდომა მოხსნილია: შეტყობინებაშიც სახელებია
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const overdue = seesTerrAlerts() ? state.territories.filter((t) => t.status === 'overdue') : [];
  if (!overdue.length) return;
  const key = `notified-${state.today}`;
  try {
    if (!force && localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch (e) {
    /* ignore */
  }
  try {
    const list = overdue
      .slice(0, 5)
      .map((t) => `№${t.number} (${t.current.memberName})`)
      .join(', ');
    new Notification(_t('კრების მენეჯერი — შეხსენება'), {
      body: `${_t('{n} უბანი ვადაგადაცილებულია და უნდა დაბრუნდეს: {list}', { n: overdue.length, list })}${overdue.length > 5 ? '…' : ''}`,
    });
  } catch (e) {
    /* ignore */
  }
}

/* ---------- actions ---------- */
const actions = {
  ...standActions,
  ...terrActions,
  ...reportsActions,
  ...cleaningActions,
  ...financeActions,
  ...meetingActions,
  ...midweekActions,
  ...scheduleActions,
  ...offerActions,
  ...memberGroupActions,
  ...focusActions,
  ...pushActions,
  'rem-goto': (v) => {
    closeModal(true);
    gotoView(v);
  },
  'goto-terr': (tab) => {
    leaveMapThen(() => {
      terrTab = tab || 'all';
      terrSort = null;
      view = 'territories';
      render();
    });
  },
  'goto-members': () => {
    leaveMapThen(() => {
      view = 'members';
      render();
    });
  },
  'goto-view': (v) => gotoView(v),
  reminders: () => openReminders(),
  search: () => openSearch(),
  'devices-again': () => devActions.more(),
  'devices-open': () => openSettingsAt('access', 'devicesPanel'),
  'paper-open': () => paperOpenJournal(),
  'paper-mark': () => paperMarkFromReminders(),
  'a2hs-dismiss': () => {
    try {
      localStorage.setItem(A2HS_KEY, '1');
    } catch (e) {
      /* ignore */
    }
    render();
  },
  'terr-show': (id) => showTerritory(id),
  'terr-add': () => territoryForm(null),
  'terr-edit': (id) => territoryForm(byId(state.territories, id)),
  'terr-delete': (id) => deleteTerritory(id),
  'terr-card-lost': (id) => toggleCardLost(id),
  'terr-card-print': (id) => toggleCardPrint(id),
  'terr-issue': (id) => terrIssueForm(id),
  'terr-issue-done': (id) => resolveTerrIssue(id),
  'terr-map': (id) => focusTerritory(id),
  // დაუსრულებელ ხატვაზე ჯერ ვეკითხებით (მაგ. ძებნიდან სხვა უბნის გახსნისას)
  'terr-geom': (id) => leaveMapThen(() => editTerritoryGeometry(id)),
  'note-add': (id) => startPlaceNote(id || 'info'),
  'note-edit': (id) => noteForm(byId(notes(), id)),
  'note-move': (id) => startMoveNote(id),
  'note-delete': (id) => deleteNote(id),
  'note-resolve': (id) => toggleNoteResolved(id),
  'note-show': (id) => focusNote(id),
  'img-zoom': (id) => {
    const t = byId(state.territories, id);
    if (t && t.imageUrl) openLightbox(t.imageUrl, terrTitle(t));
  },
  assign: (id) => assignForm(id),
  return: (id) => returnForm(id),
  'quick-assign': () => quickAssignPicker(),
  'quick-return': () => quickReturnPicker(),
  reminded: (id) => act(() => api('POST', `/api/assignments/${id}/reminded`), _t('შეხსენება აღინიშნა')),
  'copy-text': (id) => copyReminder(id),
  'send-viber': (id) => sendViber(id),
  'terr-share': (id) => shareMap(id),
  'terr-copy-img': (id) => copyMapImage(id),
  'asg-edit': (id) => assignmentForm(id),
  'asg-delete': (id) => deleteAssignment(id),
  'cong-add': () => congForm(null),
  'cong-rename': (id) => congForm(byId(congParts(), id)),
  'cong-geom': (id) => startCongEditGeom(id),
  'cong-go': (id) => focusCongPart(id),
  'cong-delete': (id) => deleteCongPart(id),
  'cong-import': (file) => importCongFile(file),
  'kml-download': (file) => LocalStore.downloadKml(file).catch((e) => toast(e.message, 'error')),
  'member-show': (id) => showMember(id),
  'member-add': () => memberForm(null),
  'member-import': () => memberImportForm(),
  'member-sheet': () => memberSheetForm(),
  'paper-import': () => paperImportForm(),
  'qr-scan': () => qrScanTool(),
  'cong-manage': () => {
    document.body.classList.remove('nav-open');
    if (view === 'map') return leaveMapThen(congregationManager);
    switchView('map');
    setTimeout(congregationManager, 50);
  },
  'member-edit': (id) => memberForm(byId(state.members, id)),
  'member-delete': (id) => deleteMember(id),
};

// „გაგზავნა“ მენიუს გახსნისას უბნის სურათი წინასწარ მზადდება: iPhone-ზე გაზიარება დაჭერიდან
// მალევე უნდა გაიხსნას, სურათის ჩატვირთვის ლოდინი მას ბლოკავს
document.addEventListener(
  'toggle',
  (e) => {
    const d = e.target;
    if (!d.open || !d.matches || !d.matches('details.send-menu')) return;
    const a = d.querySelector('[data-action="terr-share"]');
    const t = a && byId(state.territories, a.dataset.id);
    if (t) mapFile(t);
  },
  true
);

function dispatchAction(el) {
  const need = ACTION_CAP[el.dataset.action];
  if (need && !can(need)) return toast(_t('თქვენს როლს ეს არ შეუძლია'), 'error');
  const fn = actions[el.dataset.action];
  if (fn) fn(el.dataset.id, el);
}

document.addEventListener('click', (e) => {
  // გაგზავნის მენიუ იხურება გარეთ დაწკაპუნებით ან ვარიანტის არჩევისას
  for (const d of document.querySelectorAll('details.send-menu[open]')) {
    if (!d.contains(e.target) || e.target.closest('.send-menu__list a')) d.open = false;
  }
  // ბარათის რედაქტორი/ბეჭდვა Drive-თან დაკავშირებისას ახალ ჩანართში იხსნება: მთავარი გვერდი ღია რჩება და
  // იქ შენახულ ცვლილებას თვითონ აქვეყნებს (ბარათის გვერდებს Drive-თან კავშირი არ აქვთ). მთავარ ეკრანზე
  // დამატებულ აპში (standalone) ჩანართები არ არის — იქ იმავე ფანჯარაში, დაბრუნებისას ქვეყნდება.
  const cardLink = e.target.closest('a[href^="card.html"], a[href^="print.html"]');
  if (cardLink && hasSync() && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0 && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone) {
    e.preventDefault();
    window.open(cardLink.href, '_blank');
    return;
  }
  const el = e.target.closest('[data-action]');
  if (!el || el.closest('.leaflet-popup')) return;
  e.preventDefault();
  dispatchAction(el);
});

document.addEventListener('keydown', (e) => {
  if (lightbox) {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === '+' || e.key === '=') lightbox.zoomCenter(lightbox.getScale() * 1.6);
    else if (e.key === '-') lightbox.zoomCenter(lightbox.getScale() / 1.6);
    else if (e.key === '0') lightbox.reset();
    return;
  }
  const menu = e.key === 'Escape' && $('details.send-menu[open]');
  if (menu) return void (menu.open = false);
  if (e.key === 'Escape' && $('#modal-root').firstChild) return softCloseModal();
  if (e.key === 'Escape' && noteMode) return cancelNoteMode();
  if (!editing) {
    if (e.key === 'Escape' && highlightId) setHighlight(null);
    return;
  }
  if ($('#modal-root').firstChild) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'Backspace') {
    e.preventDefault();
    undoLast();
  } else if (e.key === 'Enter' && editing.mode === 'draw') {
    e.preventDefault();
    finishDrawing();
  } else if (e.key === 'Escape') {
    cancelEditing();
  }
});

/* ---------- init ---------- */
async function init() {
  // პრეზენტაციიდან „დემოს გახსნა“: ?…#demo
  if (location.hash === '#demo' && !SERVER_MODE && window.LocalStore) {
    history.replaceState(null, '', location.pathname + location.search);
    if (!LocalStore.demo) return LocalStore.enterDemo();
  }
  // სხვა გვერდის მენიუდან მოვიდა (app-shell.js): რომელი გვერდი ან მოქმედება გაიხსნას
  const go = AppShell.takeGo();
  const updated = takeUpdated();
  if (go && go.view && $(`#view-${go.view}`)) view = go.view;
  else if (updated && $(`#view-${updated}`)) view = updated;
  // ენის არჩევა — Hub-ის მსგავსად: იკონა ზედა ზოლში → ფანჯარა ენების ბარათებით
  const pickLang = () => {
    document.body.classList.remove('nav-open');
    $('#navToggle').setAttribute('aria-expanded', 'false');
    const body = Views.langPicker({ langs: I18N.LANGS, current: I18N.lang });
    openModal({
      title: `${_t('აირჩიე ენა')} (${Object.keys(I18N.LANGS).length})`,
      body,
      onMount: (el) =>
        el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-lang]');
          if (!b) return;
          if (b.dataset.lang === I18N.lang) closeModal();
          else I18N.setLang(b.dataset.lang);
        }),
    });
  };
  $$('#langBtn, .side-nav__lang').forEach((b) => b.addEventListener('click', pickLang));
  renderDemoBar();
  // მენიუდან „პარამეტრები“ ყოველთვის მიმოხილვას ხსნის (ქვეგვერდიდანაც)
  $$('.tab').forEach((b) => b.addEventListener('click', () => (b.dataset.view === 'settings' ? openSettingsAt('') : b.dataset.view === 'reports' && navMyGroup() ? openReports('') : switchView(b.dataset.view))));
  $$('.tab-link').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (a.dataset.view === 'settings') openSettingsAt('');
      else switchView(a.dataset.view);
    })
  );
  bindNav();
  // მენიუს ჯგუფები: გახსნილი/დახურული — ამ მოწყობილობაზე ახსოვს
  $$('.side-nav__group').forEach((g) => {
    const k = `nav.${g.dataset.group}`;
    try {
      if (localStorage.getItem(k) === '1') g.open = true;
    } catch (e) {
      /* */
    }
    g.addEventListener('toggle', () => {
      try {
        localStorage.setItem(k, g.open ? '1' : '0');
      } catch (e) {
        /* */
      }
    });
  });
  // თემის ცვლილებისას რუკის ფერები (CSS ცვლადებიდან) თავიდან იხატება
  document.addEventListener('themechange', () => {
    if (!map) return;
    refreshMapLayers();
    refreshCongLayers();
    if (editing && editing.layer && editing.kind === 'cong') editing.layer.setStyle({ color: congLine(), fillColor: congLine() });
  });
  bindMapToolbar();
  const slow = setTimeout(showSlowStart, 6000);
  try {
    if (!SERVER_MODE) {
      captureInviteLink();
      await LocalStore.ready;
      // Google Drive: შენახული კრება + ჯერ კიდევ მოქმედი ტოკენი → remote მზადაა
      if (window.Drive && Drive.available()) {
        await Drive.restore();
        pickedBack = await Drive.pickBack();
        if (Drive.connected() && !Sync.state.remote) Sync.configure(Drive.remote);
        Drive.onChange(() => renderSync());
      }
      // სხვა ჩანართმა ან „უკან“ ღილაკით აღდგენილმა გვერდმა მონაცემები შეცვალა — ეკრანი ახლით
      // (მაგ. ბარათის რედაქტორი სხვა ჩანართში) — და ცვლილება ავტომატურად გამოქვეყნდება
      // დატვირთვამდე ირთვება: ამასობაში მომხდარი ცვლილება რომ არ დაიკარგოს
      LocalStore.onExternalChange(() => {
        // სხვა ჩანართმა კრება შეცვალა ან მოხსნა — აქაც იგივე, რომ ძველ კრებაზე არ დავრჩეთ
        if (window.Drive && Drive.available() && window.Sync && Drive.adoptStored()) Sync.configure(Drive.connected() ? Drive.remote : null);
        return refresh()
          .then(() => scheduleAutoPush())
          .catch(() => renderSync());
      });
    }
    await refresh();
    clearTimeout(slow);
    startBack();
    resumePick(pickedBack);
    if (go && go.action && !needsWelcome()) actions[go.action](go.id);
    checkNotifications();
    if (updated) toast(_t('ახალი ვერსია გაიხსნა'));
  } catch (e) {
    clearTimeout(slow);
    $('#view-dashboard').innerHTML = Views.loadError({ title: SERVER_MODE ? _t('სერვერთან კავშირი ვერ მოხერხდა') : _t('მონაცემები ვერ ჩაიტვირთა'), error: e.message });
    return;
  }
  if (!SERVER_MODE && window.Sync) {
    Sync.onChange((st, event) => {
      // ფონურად ჩამოტვირთული სურათები — სია თავიდან უნდა დაიხატოს
      if (event === 'images') refresh().catch(() => renderSync());
      else renderSync();
    });
    // გამოუქვეყნებელი ცვლილებებით გვერდის დახურვისას — გაფრთხილება (მაშინაც, თუ 1-საათიანი ტოკენის ვადა გავიდა)
    window.addEventListener('beforeunload', (e) => {
      if (update.going) return; // შენახულია და გახსნის მერე გაიგზავნება
      if (!(hasSync() || (hasDrive() && Drive.state.folder)) || !LocalStore.meta.dirty || isViewer()) return;
      e.preventDefault();
      e.returnValue = '';
    });
    // გახსნისას სხვების ცვლილებები ავტომატურად მოდის (ლოკალურ ცვლილებებს არ შლის — ერწყმის)
    if (hasSync()) runSync('pull');
  }
  registerServiceWorker();
}

/** მონაცემები დიდხანს არ იხსნება (მაგ. სხვა, გაყინული ფანჯარა იკავებს) — ცარიელი „იტვირთება“-ს ნაცვლად ახსნა და ღილაკი. */
function showSlowStart() {
  if (window.Diag) Diag.log('start', 'data did not open in 6 s');
  const el = $('#view-dashboard');
  el.innerHTML = Views.slowStart();
  $('#slowRetry', el).onclick = () => location.reload();
}

/** გვერდითი ნავიგაცია: ≥900px ჰამბურგერი კეცავს (localStorage "nav"), მობილურზე უჯრად იშლება სკრიმით. */
function bindNav() {
  const toggle = $('#navToggle');
  const scrim = $('#navScrim');
  const mobile = () => window.matchMedia('(max-width: 899px)').matches;
  const sync = () => {
    const open = mobile() ? document.body.classList.contains('nav-open') : !document.documentElement.classList.contains('nav-collapsed');
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => {
    if (mobile()) document.body.classList.toggle('nav-open');
    else {
      const collapsed = document.documentElement.classList.toggle('nav-collapsed');
      try {
        localStorage.setItem('nav', collapsed ? 'collapsed' : 'open');
      } catch (e) {
        /* ignore */
      }
      if (map) setTimeout(() => map.invalidateSize(), 320);
    }
    sync();
  });
  scrim.addEventListener('click', () => {
    document.body.classList.remove('nav-open');
    sync();
  });
  window.addEventListener('resize', sync);
  sync();
}

/** აწყობილ (dist/) ვერსიაში აპის გარსი ქეშდება და ოფლაინაც იხსნება. */
function registerServiceWorker() {
  if (SERVER_MODE || !window.UBNEBI_SW || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then(watchUpdates, () => {});
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) freshVersion();
    hadController = true;
  });
}

/* ---------------- პროგრამის განახლება ----------------
   ბრაუზერი ახალ ვერსიას მხოლოდ გვერდის გახსნისას ეძებს. დიდხანს ღია პროგრამა ამას თვითონ აკეთებს: დაბრუნებისას და საათში ერთხელ.
   ჩამოსული ვერსია ზოლით ჩანს და „განახლებაზე“ დაჭერით იხსნება; თვითონ არ იტვირთება, რომ შეუნახავი არაფერი დაიკარგოს. */
const UPDATE_GAP = 5 * 60 * 1000;
const UPDATED_KEY = 'ubnebi.updated';
const update = { ready: false, later: false, going: false, checked: Date.now() };

function watchUpdates(reg) {
  const look = () => {
    if (document.visibilityState !== 'visible' || navigator.onLine === false || Date.now() - update.checked < UPDATE_GAP) return;
    update.checked = Date.now();
    reg.update().catch(() => {}); // საიტი არ პასუხობს — შემდეგ ჯერზე
  };
  document.addEventListener('visibilitychange', look);
  setInterval(look, 60 * 60 * 1000);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !update.later) return;
  update.later = false; // „მერე“ პროგრამაში შემდეგ დაბრუნებამდე მოქმედებს
  renderUpdate();
});

const storesBusy = () => [window.Sync, window.StandStore, window.ReportsStore].some((s) => s && s.state && s.state.busy);
/** ახალი ვერსია ჩვეულებრივ გახსნიდან რამდენიმე წამში მოდის. თუ ჯერ არაფერი დაგვიწყია (ფანჯარა არ არის ღია),
 *  გვერდი თვითონ გადაიტვირთება, სხვა დროს კი ზოლი გამოჩნდება. */
function freshVersion() {
  if (update.going) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
  // ხატვა, აკრეფა, Google-ში შესვლა ან კრების შექმნა შუა გზაზე არ უნდა გაწყდეს
  const busy = $('#modal-root').children.length || editing || noteMode || typing || welcome.busy || settingsBusy;
  if (performance.now() >= 30000 || busy) {
    update.ready = true;
    update.later = false;
    return renderUpdate();
  }
  // სინქრონიზაცია რამდენიმე წამში მთავრდება — ველოდებით
  if (storesBusy()) return setTimeout(freshVersion, 500);
  location.reload();
}

/** ზოლი ეკრანის თავში. რუკას მთელი სიმაღლე სჭირდება — იქიდან გასვლისას გამოჩნდება. */
function renderUpdate() {
  const show = update.ready && !update.later && view !== 'map';
  const old = $('#updateBar');
  if (!show) return old && old.remove();
  if (old) return;
  $('#offerBar').insertAdjacentHTML('beforebegin', Views.updateBar());
  $('#updateGo').onclick = updateNow;
  $('#updateLater').onclick = () => {
    update.later = true;
    renderUpdate();
  };
}

/** გვერდზე (არა ფანჯარაში) რამე ჩაწერეს და ჯერ არ შეუნახავთ. */
function pageUnsaved() {
  if (accessUnsaved()) return true;
  return $$('.view:not([hidden]) form :is(input, textarea)').some((f) => !/^(search|checkbox|radio|hidden|file|button|submit)$/.test(f.type) && f.value !== f.defaultValue);
}

async function updateNow() {
  if (update.going) return;
  if (pageUnsaved()) {
    const yes = await confirmDialog(_t('განახლებისას პროგრამა თავიდან იხსნება და შეუნახავი ცვლილება დაიკარგება.'), { title: _t('ჩანაწერი შეუნახავია'), okLabel: _t('მაინც განახლდეს'), noLabel: _t('დარჩენა'), danger: true });
    if (!yes) return;
  }
  update.going = true;
  const go = $('#updateGo');
  if (go) {
    go.innerHTML = `<span class="spinner"></span>${_t('ახლდება…')}`;
    go.disabled = $('#updateLater').disabled = true;
  }
  // დაწყებული შენახვა და გაგზავნა ჯერ მთავრდება. ნელ ინტერნეტზე გაუგზავნელი ამ მოწყობილობაზე რჩება და გახსნის მერე იგზავნება
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = Date.now() + 15000;
  await wait(300);
  while (storesBusy() && Date.now() < until) await wait(300);
  await Promise.race([LocalStore.sync.atomic(() => {}).catch(() => {}), wait(3000)]);
  try {
    sessionStorage.setItem(UPDATED_KEY, view);
  } catch (e) {
    /* მთავარი გვერდი გაიხსნება */
  }
  location.reload();
}
/** განახლების მერე: რომელ გვერდზე იყო ადამიანი ('' — ჩვეულებრივი გახსნაა). */
function takeUpdated() {
  try {
    const v = sessionStorage.getItem(UPDATED_KEY) || '';
    sessionStorage.removeItem(UPDATED_KEY);
    return v;
  } catch (e) {
    return '';
  }
}

document.addEventListener('DOMContentLoaded', init);
