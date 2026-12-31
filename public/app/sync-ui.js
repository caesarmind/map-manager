'use strict';
/* უბნების მენეჯერი — სინქრონიზაციის ზოლი, ბანერი და ანგარიში. */

/* ---------------- სინქრონიზაცია (ბრაუზერული რეჟიმი) ---------------- */
const hasSync = () => !SERVER_MODE && window.Sync && Sync.state.remote;
const isDemo = () => !SERVER_MODE && !!window.LocalStore && LocalStore.demo;
const hasDrive = () => !SERVER_MODE && !isDemo() && window.Drive && Drive.available();

function renderSync() {
  const el = $('#syncBar');
  if (!el) return;
  // სტენდის რეჟიმი: კრების სინქრონიზაცია არ არის — ცხრილს თავისი მდგომარეობა აქვს გვერდზე
  if (standMode() || reportsMode()) {
    el.hidden = true;
    renderSyncBanner(false);
    renderLoginBanner(false);
    return;
  }
  if (!hasSync()) {
    // Drive კონფიგურირებულია, მაგრამ ჯერ არ ვართ შესული ან კრება არ არის არჩეული
    if (hasDrive()) {
      el.hidden = false;
      const st = Drive.state;
      const expired = !!(st.folder && !Drive.signedIn());
      el.innerHTML = Views.syncBar(expired ? { mode: 'login', folderName: st.folder.name } : { mode: 'setup' });
      const login = $('#driveLogin', el);
      if (login) login.addEventListener('click', () => driveSignInAndSync(''));
      const setup = $('#driveSetup', el);
      if (setup) setup.addEventListener('click', () => openSettingsAt('drive'));
      renderLoginBanner(expired);
      return;
    }
    el.hidden = true;
    renderSyncBanner(false);
    return;
  }
  const st = Sync.state;
  const meta = LocalStore.meta;
  const dirty = meta.dirty && !isViewer();
  const img = st.images;
  const working = st.busy || !!img;
  // სესიის ვადა მუშაობისას გავიდა (Google-ის ტოკენი 1 საათია): ფონური განახლება და გამოქვეყნება ჩერდება
  const expired = !!(hasDrive() && Drive.state.folder && !Drive.signedIn());
  el.hidden = false;
  el.innerHTML = Views.syncBar({
    mode: 'sync',
    expired,
    held: secureHeld(),
    busy: st.busy,
    busyText: st.busyText,
    error: st.error,
    dirty,
    viewer: isViewer(),
    images: img,
    pending: pendingCount,
    lastSync: [meta.lastPullAt, meta.lastPushAt].filter(Boolean).sort().pop(),
    base: baseInfo,
    lastPullAt: meta.lastPullAt,
    lastPushAt: meta.lastPushAt,
  });
  $('#syncPull', el).addEventListener('click', () => runSync('pull'));
  $('#syncPush', el).addEventListener('click', () => runSync('push'));
  // ავტომატური გამოქვეყნების მოლოდინში ბანერი არ ჩანს — რამდენიმე წამში თავად გამოქვეყნდება
  if (expired && !working) renderLoginBanner(true);
  else renderSyncBanner(dirty && !working && !autoTimer);
}
// ვადის გასვლა მოვლენას არ იწვევს — წუთში ორჯერ ვამოწმებთ და ზოლს ვანახლებთ
let syncSignedIn = null;
if (typeof document !== 'undefined') {
  setInterval(() => {
    if (SERVER_MODE || !window.Drive || !Drive.state.folder) return;
    const now = Drive.signedIn();
    if (syncSignedIn !== null && now !== syncSignedIn) renderSync();
    syncSignedIn = now;
  }, 30000);
}

/* ---------------- ავტომატური გამოქვეყნება ----------------
   ცვლილებიდან რამდენიმე წამში (თუ კიდევ რამეს ცვლის, ტაიმერი თავიდან იწყება) — Drive-ზე თავისით,
   რომ „გამოქვეყნება დამავიწყდა“ აღარ მოხდეს (მაგ. iPhone-ის Safari კვირის უმოქმედობის შემდეგ საიტის
   მონაცემებს შლის). Google-ის სესიის გარეშე ვერ ხერხდება — მაშინ ბანერი შესვლას სთხოვს. */
let autoTimer = null;
let autoFails = 0;
let expiredWarned = false;
const autoDelay = () => (window.__autoPushOff ? null : window.__autoPushMs || 4000);
function canAutoPush() {
  return hasSync() && !isViewer() && !!LocalStore.meta.dirty && Drive.signedIn() && navigator.onLine !== false;
}
function scheduleAutoPush(delay) {
  if (SERVER_MODE || !window.LocalStore || !window.Drive) return;
  clearTimeout(autoTimer);
  autoTimer = null;
  const ms = autoDelay();
  if (ms && canAutoPush()) {
    autoTimer = setTimeout(runAutoPush, delay || ms);
  } else if (ms && hasDrive() && Drive.state.folder && !Drive.signedIn() && LocalStore.meta.dirty && !isViewer() && !expiredWarned) {
    // სესიის ვადა გავიდა: ცვლილება მხოლოდ აქ ინახება — ერთხელ ვეუბნებით, რომ შესვლაა საჭირო
    expiredWarned = true;
    toast(_t('ცვლილება შენახულია ამ მოწყობილობაზე. გამოსაქვეყნებლად ზემოთ დააჭირეთ „შესვლა და გამოქვეყნება“.'), 'info');
  }
  renderSync();
}
async function runAutoPush() {
  autoTimer = null;
  if (!canAutoPush()) return renderSync();
  if (Sync.state.busy) {
    autoTimer = setTimeout(runAutoPush, 1500);
    return;
  }
  const r = await runSync('push', { auto: true });
  if (r && (r.status === 'pushed' || r.status === 'nothing')) autoFails = 0;
  else if (canAutoPush()) {
    // ქსელი/Drive დროებით ვერ პასუხობს — ცოტა ხანში თავიდან (მაქს. 5 წუთში ერთხელ)
    autoFails++;
    scheduleAutoPush(Math.min(300000, 15000 * 2 ** Math.min(autoFails - 1, 5)));
  }
}
/** გვერდი იმალება/იხურება, ან ინტერნეტი დაბრუნდა — მოლოდინში მყოფი გამოქვეყნება ახლავე. */
function flushAutoPush() {
  if (!autoTimer && !(window.LocalStore && LocalStore.meta.dirty)) return;
  if (!canAutoPush()) return;
  clearTimeout(autoTimer);
  autoTimer = null;
  runAutoPush();
}
/* ---------------- ავტომატური განახლება ----------------
   სხვების ცვლილებები მხოლოდ გახსნისას რომ არ ჩამოვიდეს: პროგრამაზე დაბრუნებისას და რამდენიმე წუთში
   ერთხელ (სანამ გვერდი ჩანს) Drive-ის ვერსია მოწმდება — ორი პატარა მოთხოვნა, თუ არაფერი შეცვლილა.
   არ ეშვება, როცა მომხმარებელი რამეს ავსებს ან ხაზავს (გვერდის გადახატვა ხელს შეუშლიდა), და popup-ს
   არასოდეს ხსნის (ვადაგასული სესიისას — ბანერი). */
const AUTO_PULL_EVERY = 5 * 60 * 1000;
const AUTO_PULL_MIN_GAP = 60 * 1000;
function userIsBusy() {
  const open = document.querySelector('#modal-root .overlay');
  // უბნის პანელი მხოლოდ საყურებელია და დიდხანს რჩება ღია — განახლებას არ აჩერებს (renderTerritories მასაც ანახლებს)
  if (open && !(open.matches('.overlay--side') && open.querySelector('.tp-view'))) return true;
  if ((typeof editing !== 'undefined' && editing) || (typeof noteMode !== 'undefined' && noteMode)) return true;
  const a = document.activeElement;
  return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}
function canAutoPull() {
  if (SERVER_MODE || !window.Sync || !window.Drive || window.__autoPullOff) return false;
  if (!hasSync() || !Drive.signedIn() || navigator.onLine === false) return false;
  if ((document.visibilityState !== 'visible' && !window.__autoPullHidden) || Sync.state.busy || autoTimer || userIsBusy()) return false;
  const last = Sync.state.lastPullAt ? Date.parse(Sync.state.lastPullAt) : 0;
  return Date.now() - last >= (window.__autoPullGap != null ? window.__autoPullGap : AUTO_PULL_MIN_GAP);
}
function autoPull() {
  if (canAutoPull()) runSync('pull', { auto: true });
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') autoPull();
  });
  window.addEventListener('focus', autoPull);
  setInterval(autoPull, AUTO_PULL_EVERY);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && autoDelay()) flushAutoPush();
  });
  window.addEventListener('online', () => autoDelay() && scheduleAutoPush(1000));
}

/** გამოუქვეყნებელი ცვლილებების რაოდენობა — refresh()-ზე ითვლება, ზოლსა და ბანერში ჩანს. */
let pendingCount = null;
let baseInfo = null; // { rev, updatedAt, updatedBy } — ბოლოს ჩამოსული საერთო ასლი
async function updatePending() {
  if (!hasSync()) {
    pendingCount = null;
    baseInfo = null;
    return;
  }
  const base = await LocalStore.sync.getBase();
  baseInfo = base ? { rev: base.rev, updatedAt: base.updatedAt, updatedBy: base.updatedBy } : null;
  pendingCount = LocalStore.meta.dirty ? await LocalStore.sync.pendingCount() : null;
}

/** ბანერი სათაურის ქვეშ: ცვლილებები ჯერ მხოლოდ ამ მოწყობილობაზეა. */
function renderSyncBanner(show) {
  const el = $('#syncBanner');
  if (!el) return;
  show = show && view !== 'map'; // რუკას მთელი სიმაღლე სჭირდება
  el.hidden = !show;
  if (!show) return;
  el.innerHTML = Views.syncBanner(pendingCount);
  $('#bannerPush', el).addEventListener('click', () => runSync('push'));
}

/** ბანერი ვადაგასულ Google სესიაზე: რომ ადამიანი ძველ მონაცემებს გაუფრთხილებლად არ უყურებდეს. */
function renderLoginBanner(show) {
  const el = $('#syncBanner');
  if (!el) return;
  show = show && view !== 'map' && !needsWelcome();
  el.hidden = !show;
  if (!show) return;
  const meta = LocalStore.meta;
  el.innerHTML = Views.syncLoginBanner({
    lastSync: [meta.lastPullAt, meta.lastPushAt].filter(Boolean).sort().pop(),
    dirty: !!(meta.dirty && !isViewer()),
  });
  $('#bannerLogin', el).addEventListener('click', () => {
    expiredWarned = false;
    driveSignInAndSync('');
  });
}

/**
 * ამ მოწყობილობაზე სხვა კრების (ან კრების გარეშე შეტანილი) მონაცემებია — ერთმანეთში არ ირევა.
 * აბრუნებს: 'save' (ჯერ ფაილში, მერე ჩანაცვლება) | 'replace' | 'cancel'.
 */
function askReplaceLocal(counts, name) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    openModal({
      title: _t('ამ მოწყობილობაზე სხვა მონაცემებია'),
      body: Views.replaceLocal({ counts, name }),
      onMount: (m) =>
        $$('[data-choice]', m).forEach((b) =>
          b.addEventListener('click', () => {
            finish(b.dataset.choice);
            closeModal(false);
          })
        ),
      onClose: () => finish('cancel'),
    });
  });
}

/** pull/push + შედეგის ჩვენება. opts.replace — სხვა კრების მონაცემების ჩანაცვლება (თანხმობის შემდეგ). */
/** მიმდინარე სინქრონიზაციის (მაგ. ავტომატური გამოქვეყნების) დასრულებამდე ლოდინი — რომ ხელით დაწყებული არ ჩავარდეს. */
async function waitSyncIdle(ms = 60000) {
  const until = Date.now() + ms;
  while (window.Sync && Sync.state.busy && Date.now() < until) await new Promise((r) => setTimeout(r, 150));
}

async function runSync(kind, opts) {
  const auto = !!(opts && opts.auto);
  const lost = accessLost(); // სინქრონიზაცია ნიშანს თვითონაც ხსნის, ამიტომ წინასწარ ვიმახსოვრებთ
  const stale = accessStale();
  let r;
  try {
    // ტოკენის მოთხოვნა იმავე დაწკაპუნებაში (სინქრონულად) უნდა დაიწყოს — popup-ის ბლოკირების გამო; ლოდინი — მის შემდეგ
    if (hasDrive() && Drive.state.folder && !Drive.signedIn()) await Drive.ensureToken();
    if (window.Sync && Sync.state.busy) await waitSyncIdle();
    r = await (kind === 'pull' ? Sync.pull(opts) : Sync.push());
  } catch (e) {
    // მფლობელობა გადავეცი და წვდომის დაკარგვა ავირჩიე — Drive-ის 404/403 მოსალოდნელია, ზოგადი შეცდომა კი დამაბნეველია
    const h = state.settings && state.settings.handover;
    const c = Ubnebi.domain.canonEmail;
    if (e && (e.status === 403 || e.status === 404) && h && !h.keep && Drive.state.email && c(h.from) === c(Drive.state.email)) {
      // ავტომატურ სინქრონიზაციაზე — ერთხელ, რომ ყოველ ცდაზე არ ამოხტეს
      if (!auto || !runSync.lostShown) toast(_t('მფლობელობა გადაეცა {email}-ს და ამ ანგარიშს კრებაზე წვდომა აღარ აქვს. მოწყობილობიდან კრების წასაშლელად: პარამეტრები → „ამ მოწყობილობიდან წაშლა“.', { email: personName(h.to) }), 'error');
      runSync.lostShown = true;
      renderSync();
      return null;
    }
    // წვდომა მოხსნილია: შეცდომის ნაცვლად მონაცემები იმალება და ახსნა ჩანს (welcome.js)
    if (e && (e.status === 403 || e.status === 404) && (await Drive.accessGone())) {
      await showLost(!auto);
      return null;
    }
    // ავტომატურ გამოქვეყნებაზე ხმაურს არ ვქმნით: შეცდომა ზოლში ჩანს და თავიდან ვცდით
    if (!auto) toast(_t('სინქრონიზაცია ვერ მოხერხდა: {error}', { error: e.message }), 'error');
    renderSync();
    return null;
  }
  if (r.status !== 'no-remote') {
    // Google-მა უპასუხა: წვდომა ადგილზეა. დროს იშვიათად ვწერთ, თორემ ღია ჩანართები ერთმანეთს გაუთავებლად გააახლებდნენ
    const seen = Date.parse(LocalStore.meta.seenAt || 0);
    if (stale || !(Date.now() - seen < 6 * 3600000)) await LocalStore.sync.setSeen();
    if (lost) await Drive.regained();
    if (lost || stale) await refresh();
  }
  if (r.status === 'foreign') {
    const choice = await askReplaceLocal(r.counts, Sync.state.remote || '');
    if (choice === 'cancel') {
      await Drive.disconnect();
      Sync.configure(null);
      await refresh();
      renderSync();
      if (view === 'settings') renderSettings();
      toast(_t('კრებასთან დაკავშირება გაუქმდა — ამ მოწყობილობის მონაცემები უცვლელია'), 'info');
      return r;
    }
    if (choice === 'save') await LocalStore.exportFile();
    return runSync('pull', { replace: true });
  }
  const messages = {
    empty: _t('საერთო მონაცემები ჯერ არ არის — „გამოქვეყნება“ შექმნის'),
    current: _t('უკვე უახლესი ვერსია გაქვთ'),
    updated: _t('მონაცემები განახლდა'),
    merged: canAutoPush() && autoDelay()
      ? _t('სხვების ცვლილებები შეერწყა თქვენსას — ქვეყნდება…')
      : _t('სხვების ცვლილებები შეერწყა თქვენსას — გამოაქვეყნეთ, რომ სხვებმაც ნახონ'),
    pushed: _t('ცვლილებები გამოქვეყნდა'),
    nothing: _t('გამოსაქვეყნებელი ცვლილება არ არის'),
  };
  // დაშიფრულ კრებაში ახალი ასლი ჯერ ვერ მივიღეთ: ერთი და იგივე ფონურად ერთხელ ითქმება
  const held = secureText(r.status);
  if (held && (!auto || runSync.heldShown !== r.status)) toast(held, r.status === 'missed' ? 'info' : 'error');
  runSync.heldShown = held ? r.status : null;
  // მონაცემი შეიცვალა? თუ არა (მხოლოდ გამოქვეყნება ან „უკვე უახლესია“), გვერდს არ ვხატავთ თავიდან —
  // თორემ ავტომატური გამოქვეყნება ღია ფორმას წაშლიდა და კურსორს წაართმევდა
  // r.report — გამოქვეყნებამდე სხვისი ცვლილებები შემოერწყა, ანუ ლოკალური მონაცემი შეიცვალა
  const changed = r.discarded || !!r.report || !(held || ['pushed', 'nothing', 'current'].includes(r.status));
  if (changed) {
    await refresh();
    if (view === 'settings') renderSettings(); // თარიღები/ვერსია პანელშიც განახლდეს
  } else {
    await updatePending(); // ვერსიის ნომერი და გამოუქვეყნებელთა რაოდენობა ზოლში
    renderSync();
  }
  if (r.discarded) {
    toast(_t('თქვენ მხოლოდ ნახვის უფლება გაქვთ — ამ მოწყობილობის გამოუქვეყნებელი ცვლილებები გაუქმდა და ჩანს კრების მონაცემები'), 'info');
  } else if (r.status === 'empty' && hasDrive() && Drive.state.folder && Drive.state.folder.role !== 'owner') {
    toast(_t('კრების ფაილები ჯერ არ არის არჩეული — პარამეტრებში დააჭირეთ „ფაილების არჩევა“'), 'error');
  } else if (messages[r.status] && !(auto && ['pushed', 'nothing', 'current', 'empty'].includes(r.status))) toast(messages[r.status]);
  if (r.report && r.report.notable) {
    // ფონურ სინქრონიზაციაზე ღია ფანჯარას (მაგ. შევსებულ ფორმას) არ ვხურავთ — ანგარიში მისი დახურვის შემდეგ ჩანს
    if (auto && document.querySelector('#modal-root .overlay')) {
      heldReport = heldReport ? Sync.mergeReports(heldReport, r.report) : r.report;
      toast(_t('სხვების ცვლილებები შეერწყა თქვენსას — ანგარიშს ამ ფანჯრის დახურვის შემდეგ ნახავთ'), 'info');
    } else showSyncReport(r.report);
  }
  if (r.status === 'pushed') warnClockSkew();
  if (window.Registry) Registry.ping(); // კრებების აღრიცხვა ადმინისტრატორისთვის — დღეში ერთხელ, ფონურად
  // ჩამოტვირთვის შემდეგ (მაგ. შესვლა ვადის გასვლის მერე) გამოუქვეყნებელი ცვლილებები თავისით მიდის
  if (kind === 'pull') scheduleAutoPush(1000);
  // მაუწყებლების სია სტენდის ცხრილშიც ახლდება და ანგარიშებშიც (სახელები, ჯგუფები, პიონერობა); დღის ასლი — ორივეს
  // შემდეგ, თორემ სტენდისა და ანგარიშების წინა დღის მდგომარეობა ჩაიწერებოდა
  // ანგარიშები სტენდის შემდეგ: მათ სარჩევში დამტკიცებული სტენდის ასლიც იწერება (ჯგუფის ზედამხედველებისთვის)
  devicesAfterSync();
  standAfterMainSync().then(reportsAfterMainSync).then(secureFinish).then(backupOnce);
  return r;
}

/** მფლობელის მოწყობილობა დღეში ერთხელ ინახავს საერთო ასლს Drive-ზე (Drive.dailyBackup) — ფონურად, ჩუმად. */
let backupRunning = false;
async function backupOnce() {
  if (backupRunning || !hasDrive() || !Drive.connected() || Drive.state.folder.role !== 'owner') return;
  // დაშიფრული კრების ღია ასლი Drive-ზე არ უნდა გაჩნდეს: ან დაშიფრული იდება, ან (თუ Drive-ზე არაფერი რჩება) მხოლოდ სარეზერვო ფაილია
  const sealed = !!window.Secure && (Secure.on || !!Secure.status.state);
  if (sealed && !(Secure.on && Devices.keep() && Devices.keeper() && Devices.view.state === 'ok' && Secure.status.state === 'current')) return;
  const day = Ubnebi.dates.localDate();
  if (!Drive.backupDue(day)) return;
  backupRunning = true;
  try {
    const base = await LocalStore.sync.getBase();
    // მფლობელობის შეთავაზებისას ასლები საქაღალდიდან გატანილია — ახალი აქ გადაცემას ისევ შეუშლიდა ხელს
    if ((base && base.settings && base.settings.handover) || (state.settings && state.settings.handover)) return;
    // მხოლოდ ის, რაც ახლა ნამდვილად Drive-იდანაა განახლებული; რაც აკლია, შემდეგ სინქრონიზაციაზე ემატება
    const synced = (S) => !!S.info.syncedAt && !S.state.error && !(Array.isArray(S.state.needPick) ? S.state.needPick.length : S.state.needPick);
    // ასლის წინ ცხრილი კიდევ ერთხელ მოწმდება: ჩვეულებრივი განახლება ბოლო 30 წამში ნანახს აღარ კითხულობს
    const part = async (S, fileId, sync) => {
      if (!S || !fileId) return null;
      const r = await sync(false);
      return r && !r.skipped && synced(S) ? S.copy() : undefined;
    };
    const stand = await part(window.StandStore, state.settings.standFileId, standSync);
    const reports = await part(window.ReportsStore, state.settings.reportsFileId, reportsSync);
    const missing = stand === undefined || reports === undefined ? _t('სტენდის ცხრილი ან ანგარიშები ჯერ არ განახლებულა') : '';
    if (sealed) {
      if (missing) return Drive.backupState({ error: missing });
      const f = await Devices.backup({ stand, reports }, { light: true });
      await Drive.sealedBackup(f.blob, day);
    } else await Drive.dailyBackup(base, day, { stand, reports, missing });
  } catch (e) {
    // შემდეგ სინქრონიზაციაზე ისევ ეცდება; შეცდომა პარამეტრებში ჩანს („კრების მონაცემები Drive-ზე“)
    Drive.backupState({ error: e.message });
    if (window.Diag) Diag.log('backup', e.message);
  } finally {
    backupRunning = false;
  }
}

/** მოწყობილობის საათი ცდება: ერთსა და იმავე ველზე კონფლიქტს „უფრო ახალი“ იგებს, ამიტომ ცდომილი საათის
    ძველი ცვლილება ახალს გადაფარავდა. ერთხელ სესიაში ვეუბნებით. */
const CLOCK_SKEW_WARN_MS = 5 * 60 * 1000;
let clockWarned = false;
function warnClockSkew() {
  const skew = window.Drive && Drive.state.clockSkewMs;
  if (clockWarned || typeof skew !== 'number' || Math.abs(skew) < CLOCK_SKEW_WARN_MS) return;
  clockWarned = true;
  const min = Math.round(Math.abs(skew) / 60000);
  toast(
    skew > 0
      ? _t('ამ მოწყობილობის საათი {n} წუთით წინ არის. ჩართეთ „დრო ავტომატურად“ ტელეფონის ან კომპიუტერის პარამეტრებში, თორემ სხვების ახალი ცვლილებები შეიძლება თქვენმა ძველმა გადაფაროს.', { n: min })
      : _t('ამ მოწყობილობის საათი {n} წუთით უკან არის. ჩართეთ „დრო ავტომატურად“ ტელეფონის ან კომპიუტერის პარამეტრებში, თორემ თქვენი ცვლილებები შეიძლება სხვებისამ გადაფაროს.', { n: min }),
    'error'
  );
}

/** Google-ით შესვლა (მომხმარებლის დაწკაპუნებაზე) → თუ კრება არჩეულია, სინქრონიზაცია. */
async function driveSignInAndSync(prompt) {
  try {
    await Drive.signIn(Drive.state.needConsent ? 'consent' : prompt);
  } catch (e) {
    toast(e.message, 'error');
    return false;
  }
  if (Drive.connected()) {
    Sync.configure(Drive.remote);
    await runSync('pull');
    // პარამეტრების გვერდი შესვლამდე „შესვლა საჭიროას“ აჩვენებდა — შესვლის მერე წევრები და მოწვევა უნდა გამოჩნდეს
    if (view === 'settings') renderSettings();
  } else {
    renderSync();
    openSettingsAt('drive');
  }
  return true;
}

/** ღია ფანჯრის გამო გადადებული ანგარიში — ფანჯრის დახურვისას (closeModal). */
let heldReport = null;
function showHeldReport() {
  if (!heldReport) return;
  setTimeout(() => {
    // ფანჯრის ნაცვლად მაშინვე სხვა გაიხსნა — კიდევ ველოდებით
    if (!heldReport || document.querySelector('#modal-root .overlay')) return;
    const report = heldReport;
    heldReport = null;
    showSyncReport(report);
  }, 400);
}

function showSyncReport(report) {
  openModal({ title: _t('შერწყმის ანგარიში'), body: Views.syncReport(report) });
}
