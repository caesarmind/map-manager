'use strict';
/* უბნების მენეჯერი — საწყისი ეკრანი: შესვლა, კრების არჩევა/შექმნა, მოწვევა, დემო. */

/* ---------------- საწყისი ეკრანი: კრება ამ მოწყობილობაზე ჯერ არ არის დაკავშირებული ----------------
   ნულებიანი დაფის ნაცვლად: შესვლა Google-ით → თქვენი კრებები (ერთი — ავტომატურად) / მოწვევა / ახალი კრება. */
const JOIN_KEY = 'ubnebi.join';
// noAccess — კრება ამ ანგარიშით ვერ გაიხსნა (ყველაზე ხშირად: მოწვევა სხვა Gmail-ზე მოვიდა) { name }
// side — კრების საქაღალდის ნაცვლად მხოლოდ სტენდის ან ანგარიშების ფაილი აქვს: [მოწვევა]
const welcome = { list: null, side: [], busy: '', loading: false, noAccess: null };

/** მოწვევის პირადი ბმული: ?join=<საქაღალდე>&f=<db>,<pack> — ინახება, სანამ ადამიანი შევა და დაეთანხმება. */
let inviteHref = ''; // მოწვევის სრული ბმული, როგორც გაიხსნა (მისამართიდან პარამეტრები მერე იშლება)
function captureInviteLink() {
  const q = new URLSearchParams(location.search);
  if (q.get('stand') || q.get('reports') || q.get('join')) inviteHref = location.href;
  // სტენდის პასუხისმგებლის ბმული: ?stand=<stand.json-ის id>&n=<კრება>
  const sid = q.get('stand');
  if (sid) {
    try {
      if (STAND_ID_RE.test(sid)) localStorage.setItem(JOIN_KEY, JSON.stringify({ kind: 'stand', id: sid, name: q.get('n') || '' }));
    } catch (e) {
      /* ignore */
    }
    ['stand', 'n'].forEach((k) => q.delete(k));
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    if (isDemo()) LocalStore.exitDemo();
    return;
  }
  // ანგარიშების პასუხისმგებლის ბმული: ?reports=<reports.json-ის id>&f=<ჯგუფების ფაილები>&n=<კრება>
  const rid = q.get('reports');
  if (rid) {
    try {
      const files = (q.get('f') || '').split(',').filter((x) => STAND_ID_RE.test(x));
      if (STAND_ID_RE.test(rid)) localStorage.setItem(JOIN_KEY, JSON.stringify({ kind: 'reports', id: rid, files, name: q.get('n') || '', only: q.get('g') === '1' }));
    } catch (e) {
      /* ignore */
    }
    ['reports', 'f', 'n', 'g'].forEach((k) => q.delete(k));
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    if (isDemo()) LocalStore.exitDemo();
    return;
  }
  const id = q.get('join');
  if (!id) return;
  try {
    localStorage.setItem(JOIN_KEY, JSON.stringify({ id, files: (q.get('f') || '').split(',').filter(Boolean), name: q.get('n') || '' }));
  } catch (e) {
    /* ignore */
  }
  ['join', 'f', 'n'].forEach((k) => q.delete(k));
  history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  if (isDemo()) LocalStore.exitDemo(); // მოწვევა ნამდვილ კრებაშია — დემოდან გამოვდივართ
}
function pendingInvite() {
  try {
    return JSON.parse(localStorage.getItem(JOIN_KEY) || 'null');
  } catch (e) {
    return null;
  }
}
const clearInvite = () => localStorage.removeItem(JOIN_KEY);
/** ბმული სხვა ბრაუზერში გასახსნელად: მოწვევა შენახულია მხოლოდ ამ (ჩაშენებულ) ბრაუზერში, ამიტომ ბმულს პარამეტრებიანად ვაბრუნებთ. */
function inviteLinkHref() {
  if (inviteHref) return inviteHref;
  const inv = pendingInvite();
  if (!inv || !inv.id) return location.href;
  const q = new URLSearchParams();
  q.set(inv.kind === 'stand' ? 'stand' : inv.kind === 'reports' ? 'reports' : 'join', inv.id);
  if (inv.kind !== 'stand' && Array.isArray(inv.files) && inv.files.length) q.set('f', inv.files.join(','));
  if (inv.name) q.set('n', inv.name);
  if (inv.kind === 'reports' && inv.only) q.set('g', '1');
  return `${location.origin}${location.pathname}?${q}`;
}
/** უხუცესების პრეზენტაცია ამ ენაზე (public/elders/). */
const eldersHref = () => 'elders/';
/** კრებაზე წვდომა მოხსნილია: ამ მოწყობილობის ასლი დამალულია (ინტერნეტის გარეშეც, რადგან ნიშანი შენახულია). */
const accessLost = () => (hasDrive() && Drive.state.folder && LocalStore.meta.lost) || null;
/** დიდი ხანია Google-ით არ შესულა (პარამეტრი signInDays): წვდომა ვერ მოწმდება, ამიტომ ასლი შესვლამდე დამალულია. */
const accessStale = () => !!(hasDrive() && Drive.state.folder && !LocalStore.meta.lost && state && state.settings && LocalStore.stale(state.settings.signInDays));
/** ხელახლა მოწვეული ბმულით შედის — მაშინ ჩვეულებრივი მოწვევის ეკრანი ჩანს. */
const lostInvite = () => {
  const inv = pendingInvite();
  return !!inv && !inv.kind;
};

/** წვდომის დაკარგვა დადასტურდა. manual — ადამიანმა თვითონ შეამოწმა. */
async function showLost(manual) {
  const was = accessLost();
  const email = Drive.state.email || LocalStore.meta.user || '';
  if (!was || was.email !== email) {
    await LocalStore.sync.setLost(email || '—');
    if (document.querySelector('#modal-root .overlay')) closeModal(false); // ღია ფანჯარაშიც კრების მონაცემებია
    if (map) map.closePopup();
    render();
  } else if (manual) toast(_t('ამ ანგარიშს კრებაზე წვდომა ისევ არ აქვს'), 'info');
  renderSync();
}

function needsWelcome() {
  if (SERVER_MODE || !hasDrive()) return false;
  if (welcome.busy) return true;
  if (accessLost() || accessStale()) return true;
  const inv = pendingInvite();
  if (inv && inv.kind === 'stand') {
    // ეს მოწყობილობა უკვე ამ ცხრილზეა, ან აქ მთელი კრებაა გახსნილი (მაშინ „სტენდი“ მენიუშია)
    if (standMode() && LocalStore.meta.stand.fileId === inv.id) clearInvite();
    else if (Drive.state.folder || state.territories.length || state.members.length) {
      clearInvite();
      toast(_t('ეს ბმული სტენდის პასუხისმგებლისთვისაა. ამ მოწყობილობაზე კრება უკვე გახსნილია — ცხრილი მენიუშია: „სტენდი“.'), 'info');
    } else return true;
  } else if (inv && inv.kind === 'reports') {
    if (reportsJoined(inv)) clearInvite();
    else if (Drive.state.folder || state.territories.length || state.members.length) {
      clearInvite();
      toast(_t('ეს ბმული ანგარიშების პასუხისმგებლისთვისაა. ამ მოწყობილობაზე კრება უკვე გახსნილია — ანგარიშები მენიუშია: „ანგარიშები“.'), 'info');
    } else return true;
  } else if (inv && Drive.state.folder && Drive.state.folder.id === inv.id) clearInvite();
  else if (inv) return true;
  if (standMode() || reportsMode()) return false;
  if (Drive.state.folder) return false;
  return !state.territories.length && !state.members.length;
}

// Google-ის ფანჯარა სათითაოდ არჩევისას თავიდან იხსნება: ეკრანზე ჩანს, რა არის უკვე არჩეული და რამდენი დარჩა
let pickingShown = '';
Drive.onChange((s) => {
  const now = JSON.stringify(s.picking || '');
  if (now === pickingShown) return;
  pickingShown = now;
  if (welcome.busy) renderWelcome();
});

function renderWelcome() {
  const el = $('#welcome');
  if (!el) return;
  const show = needsWelcome();
  document.body.classList.toggle('welcome-mode', show);
  el.hidden = !show;
  if (!show) return;
  const lost = accessLost();
  const lostStep = !!lost && !lostInvite();
  const step = welcome.busy
    ? 'busy'
    : lostStep
    ? 'lost'
    : accessStale() && !lostInvite()
    ? 'stale'
    : !Drive.signedIn()
      ? 'login'
      : welcome.noAccess
        ? 'noaccess'
        : pendingInvite()
        ? 'invite'
        : welcome.list === null
          ? 'loading'
          : 'list';
  // ახალი ნაბიჯი თავიდან იკითხება და არა იქიდან, სადაც წინა ეკრანი იყო ჩახვეული
  if (welcome.step && welcome.step !== step) window.scrollTo(0, 0);
  welcome.step = step;
  el.innerHTML = Views.welcome({
    step,
    busyText: welcome.busy,
    invite: pendingInvite(),
    noAccess: welcome.noAccess,
    stale: { days: state && state.settings ? state.settings.signInDays : 0, dirty: LocalStore.meta.dirty, pending: welcome.pending },
    lost: lost && { email: lost.email, dirty: LocalStore.meta.dirty, pending: welcome.pending },
    picking: Drive.state.picking,
    picked: Drive.pickedNames(),
    email: Drive.state.email,
    list: welcome.list,
    side: welcome.side,
    eldersHref: eldersHref(),
    app: APP,
    build: window.UBNEBI_VERSION,
    inApp: inAppBrowser(),
    lang: window.I18N ? I18N.lang : 'ka',
  });
  el.classList.toggle('welcome--site', !!$('.site', el));
  bindWelcome(el);
  if (step === 'lost' || step === 'stale') return void lostPending();
  if (Drive.signedIn() && welcome.list === null && !welcome.busy && !pendingInvite()) loadWelcomeList();
}

/** რამდენი ცვლილება დაიკარგება წაშლისას — ითვლება ფონურად და ეკრანზე ემატება. */
async function lostPending() {
  const n = LocalStore.meta.dirty ? await LocalStore.sync.pendingCount().catch(() => 0) : 0;
  if (n === welcome.pending) return;
  welcome.pending = n;
  if (welcome.step === 'lost' || welcome.step === 'stale') renderWelcome();
}

/** Google-ის სრული გვერდიდან დაბრუნება (iPhone): საწყის ეკრანზე დაწყებული საქმე თავისით გრძელდება; პროგრამის შიგნით
 *  არჩეული ფაილი სინქრონიზაციაზე თვითონ ჩნდება. */
let pickedBack = null;
function resumePick(back) {
  if (!back) return;
  if (back.error) return void toast(back.error, 'error');
  const btn = back.resume && needsWelcome() ? $(back.resume, $('#welcome')) : null;
  if (btn) return void btn.click();
  // საქაღალდე უკვე არჩეული იყო და ახლა მისი ფაილები აირჩა
  if (Drive.state.folder && Drive.filesMissing() && !standMode() && !reportsMode()) {
    return void welcomeStep(_t('{name} — ჩამოდის მონაცემები…', { name: Drive.state.folder.name }), async () => {
      if (!(await Drive.pickFiles())) return;
      Sync.configure(Drive.remote);
      await runSync('pull');
      view = 'dashboard';
    });
  }
  if (window.StandStore && (standMode() || standOn())) StandStore.sync().catch(() => {});
  if (window.ReportsStore && (reportsMode() || reportsOn())) ReportsStore.sync().catch(() => {});
  if (hasSync()) runSync('pull').catch(() => {});
}

/** ერთი გრძელი მოქმედება საწყის ეკრანზე: ტექსტი მიმდინარეობისას, შეცდომაზე — უკან არჩევანზე. */
async function welcomeStep(text, fn) {
  welcome.busy = text;
  renderWelcome();
  try {
    await fn();
  } catch (e) {
    toast(e.message, 'error');
  }
  welcome.busy = '';
  render();
  renderSync();
}

async function loadWelcomeList() {
  if (welcome.loading) return;
  welcome.loading = true;
  let list = [];
  try {
    list = await Drive.listMine();
    welcome.side = list.length ? [] : await sideInvites();
  } catch (e) {
    toast(_t('კრებების სია ვერ ჩამოვიდა: {error}', { error: e.message }), 'error');
  }
  welcome.loading = false;
  welcome.list = list;
  // ერთი კრება (მაგ. ახალი ტელეფონი) — პირდაპირ ვუერთდებით
  if (list.length === 1) return openWelcomeCongregation(list[0]);
  // თითო ფაილი (სტენდი, ანგარიშები ან ორივე) — ესეც პირდაპირ იხსნება
  // ანგარიშების ნახევარი თუ აკლია, არჩევანი ადამიანს რჩება: თორემ მხოლოდ სტენდი გაიხსნებოდა და ანგარიშები დაიკარგებოდა
  if (welcome.side.length && sideClear(welcome.side) && !welcome.side.partial) return openSide(welcome.side);
  renderWelcome();
}

const sideClear = (list) => ['stand', 'reports'].every((k) => list.filter((x) => x.kind === k).length < 2);

/** ფაილები, რომლებიც ამ ანგარიშს აპით უკვე გახსნილი აქვს → მოწვევები, თითქოს ბმულით შემოვიდა.
 *  ერთ ჯგუფზე მოწვეულს მხოლოდ თავისი ჯგუფი ეხსნება: ყველა ჯგუფი მას აქვს, ვინც სარჩევის სიაშია (full).
 *  ask — ჯგუფის ფაილი თუ არ ჩანს, Google-ის ფანჯარაში ირჩევს. */
async function sideInvites(ask) {
  const files = await Drive.listSide();
  const out = [];
  const nameIn = (doc) => String((doc && doc.congregationName) || '');
  for (const f of files.filter((x) => x.name === 'stand.json')) {
    out.push({ kind: 'stand', id: f.id, name: nameIn(await Drive.stand.fetch(f.id).catch(() => null)) });
  }
  for (const f of files.filter((x) => x.name === 'reports.json')) {
    // ერთი გაუხსნელი ფაილი დანარჩენს არ აჩერებს; როცა ფაილი ახლახან აირჩია, შეცდომა უნდა ჩანდეს
    const raw = await Drive.reports.fetch(f.id).catch((e) => {
      if (ask) throw e;
      return null;
    });
    if (!raw) continue;
    const doc = Ubnebi.reports.normalizeIndex(raw);
    const ids = doc.groups.map((g) => g.fileId).filter(Boolean);
    let mine = ids.filter((id) => files.some((x) => x.id === id));
    const all = doc.full ? doc.full.includes(await Drive.myId()) : ids.length > 1 && mine.length === ids.length;
    if (!all && !mine.length && ask && ids.length && (await Drive.pickSide(ids))) {
      const hidden = await Drive.reports.hidden(ids);
      mine = ids.filter((id) => !hidden.includes(id));
    }
    if (all || mine.length) out.push({ kind: 'reports', id: f.id, name: nameIn(doc), files: all ? ids : mine, only: !all });
    else out.partial = true; // სარჩევი ჩანს, ჯგუფის ფაილი არა: ანგარიშები ჯერ ასარჩევია
  }
  return out;
}

function openSide(list) {
  return welcomeStep(_t('{name} — ჩამოდის მონაცემები…', { name: list[0].name || _t('კრება') }), async () => {
    for (const inv of list) await (inv.kind === 'stand' ? standJoin(inv) : reportsJoin(inv));
    if (list.length > 1) view = 'dashboard';
  });
}

/** უკვე სტენდზე ან ანგარიშებზე მყოფი მეორე მოწვევასაც ხსნის (პარამეტრებიდან). */
function addSide() {
  return welcomeStep(_t('ფაილი იხსნება…'), async () => {
    if (!(await Drive.pickSide())) return;
    await openPickedSide();
    welcome.side = []; // არჩევანის სია მხოლოდ საწყის ეკრანზეა
  });
}

/** ფაილი Google-ის ფანჯარაში აირჩია: რაც ახლა უჩანს, იხსნება. */
async function openPickedSide() {
  let found = await sideInvites(true);
  // ტელეფონზე თითო ფაილი ირჩევა: ჯერ ჯგუფის ფაილი თუ აირჩია, სარჩევს იქვე ვთხოვთ
  if (!found.length && !(await Drive.listSide()).some((f) => f.name === 'reports.json') && (await Drive.pickSide(null, _t('კიდევ ერთი ფაილი: აირჩიეთ reports.json და დააჭირეთ „Select“')))) {
    found = await sideInvites(true);
  }
  if (!found.length) throw new Error(_t('ანგარიშებისთვის ორი ფაილია საჭირო: reports.json და თქვენი ჯგუფის reports-….json. მონიშნეთ ორივე.'));
  if (!sideClear(found)) {
    welcome.side = found;
    return;
  }
  for (const inv of found) await (inv.kind === 'stand' ? standJoin(inv) : reportsJoin(inv));
  if (found.length > 1) view = 'dashboard';
}

function openWelcomeCongregation(f) {
  return welcomeStep(_t('{name} — ჩამოდის მონაცემები…', { name: f.name }), async () => {
    await Drive.connect(f.id);
    // სურათების ფაილი (images.pack) აქ არ მოითხოვება: მის გარეშეც იხსნება და პარამეტრებიდან აირჩევა
    if (!Drive.state.folder.dbId) {
      let failed = null;
      try {
        await Drive.pickFiles();
      } catch (e) {
        failed = e;
      }
      if (!Drive.state.folder.dbId) {
        // ფანჯარა ცარიელი იყო ან დახურა: მონაცემების გარეშე დარჩენილი კრება არ იხსნება
        await Drive.disconnect();
        welcome.noAccess = { name: f.name };
        if (failed) throw failed;
        return;
      }
    }
    Sync.configure(Drive.remote);
    await runSync('pull');
    view = 'dashboard';
  });
}

/** სხვა პროგრამის შიგნით გახსნილი გვერდი (Messenger, Facebook, Instagram, Viber…): Google ასეთ ფანჯარაში
    შესვლას ბლოკავს (disallowed_useragent), ამიტომ წინასწარ ვეუბნებით, რომ ჩვეულებრივ ბრაუზერში გახსნას. */
function inAppBrowser(ua = navigator.userAgent) {
  const standalone = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  if (standalone) return false; // მთავარ ეკრანზე დაყენებული აპი
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Viber|TikTok|musical_ly|Snapchat/i.test(ua)) return true;
  if (/Android/.test(ua) && /; wv\)/.test(ua)) return true; // Android WebView
  if (/iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua)) return true; // iOS-ის ჩაშენებული ფანჯარა
  return false;
}

function bindWelcome(el) {
  const on = (sel, ev, fn) => {
    const x = $(sel, el);
    if (x) x.addEventListener(ev, fn);
  };
  I18N.bindLangSelect($('#wcLang', el));
  on('#wcDiag', 'click', () => openModal({ title: _t('ტექნიკური ინფორმაცია'), body: Views.diag({ share: !!navigator.share }), wide: true, onMount: bindDiag }));
  on('#wcCopyLink', 'click', async () => {
    try {
      await navigator.clipboard.writeText(inviteLinkHref());
      toast(_t('ბმული დაკოპირდა. ჩასვით Chrome-ში ან Safari-ში.'));
    } catch (e) {
      toast(inviteLinkHref(), 'info');
    }
  });
  on('#wcLogin', 'click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      await Drive.signIn(Drive.state.needConsent ? 'consent' : 'select_account');
    } catch (err) {
      toast(err.message, 'error');
    }
    welcome.list = null;
    renderWelcome();
    renderSync();
  });
  on('#wcLocal', 'click', () => LocalStore.enterDemo());
  // მთავარი გვერდის ბოლოს იგივე ორი ღილაკი მეორდება
  $$('[data-wc-same]', el).forEach((b) => b.addEventListener('click', () => $('#' + b.dataset.wcSame, el).click()));
  // „თითოეული თავის საქმეს ხედავს“: არჩეული პასუხისმგებლობის ეკრანი
  const roles = $$('.site-roles [role=tab]', el);
  const pickRole = (n, focus) => {
    roles.forEach((b, i) => {
      b.setAttribute('aria-selected', String(i === n));
      b.tabIndex = i === n ? 0 : -1;
    });
    $('#wcRoleShot', el).setAttribute('aria-labelledby', roles[n].id);
    $('#wcRoleShot img', el).src = roles[n].dataset.shot;
    if (focus) roles[n].focus();
  };
  roles.forEach((b, i) => {
    b.addEventListener('click', () => pickRole(i));
    b.addEventListener('keydown', (e) => {
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      pickRole((i + d + roles.length) % roles.length, true);
    });
  });
  on('#wcSwitch', 'click', () => {
    Drive.signOut();
    Sync.configure(null);
    welcome.list = null;
    welcome.noAccess = null;
    renderWelcome();
    renderSync();
  });
  // წვდომა მოხსნილია
  const lostTry = async (btn, fn) => {
    btn.disabled = true;
    try {
      if (await fn()) {
        Sync.configure(Drive.remote);
        await runSync('pull');
      }
    } catch (err) {
      toast(err.message, 'error');
    }
    btn.disabled = false;
    renderWelcome();
  };
  on('#lostOther', 'click', (e) =>
    lostTry(e.currentTarget, async () => {
      Drive.signOut();
      await Drive.signIn('select_account');
      return true;
    })
  );
  const again = (e) =>
    lostTry(e.currentTarget, async () => {
      if (!Drive.signedIn()) await Drive.signIn('');
      return true;
    });
  on('#lostRetry', 'click', again);
  on('#staleLogin', 'click', again);
  on('#lostWipe', 'click', () => wipeFromDevice());
  // კრება ვერ გაიხსნა: პირდაპირ სხვა ანგარიშით შესვლა (ფანჯარა დაწკაპუნებისას იხსნება)
  on('#wcOtherAccount', 'click', async (e) => {
    e.currentTarget.disabled = true;
    Drive.signOut();
    Sync.configure(null);
    welcome.noAccess = null;
    welcome.list = null;
    try {
      await Drive.signIn('select_account');
    } catch (err) {
      toast(err.message, 'error');
    }
    renderWelcome();
    renderSync();
  });
  on('#wcRetry', 'click', () => {
    welcome.noAccess = null;
    renderWelcome();
  });
  $$('[data-wc-open]', el).forEach((b) =>
    b.addEventListener('click', () => openWelcomeCongregation(welcome.list.find((f) => f.id === b.dataset.wcOpen)))
  );
  $$('[data-wc-side]', el).forEach((b) => b.addEventListener('click', () => openSide([welcome.side[Number(b.dataset.wcSide)]])));
  // დაბრუნების მერე რომელი ღილაკი გაგრძელდეს (Drive.resumeWith): მხოლოდ ისინი, რომლებიც ფაილს არჩევინებენ
  for (const sel of ['#wcFile', '#wcAccept', '#wcJoin']) on(sel, 'click', () => Drive.resumeWith(sel));
  on('#wcFile', 'click', () =>
    welcomeStep(_t('ფაილი იხსნება…'), async () => {
      if (await Drive.pickSide()) await openPickedSide();
    })
  );
  on('#wcAccept', 'click', () => {
    const inv = pendingInvite();
    if (inv.kind === 'stand') {
      return welcomeStep(_t('ცხრილი იხსნება…'), async () => {
        if (await standJoin(inv)) clearInvite();
        else welcome.noAccess = { name: inv.name, stand: true };
      });
    }
    if (inv.kind === 'reports') {
      return welcomeStep(_t('ანგარიშები იხსნება…'), async () => {
        if (await reportsJoin(inv)) clearInvite();
        else welcome.noAccess = { name: inv.name, reports: true };
      });
    }
    welcomeStep(_t('კრებას ვუერთდებით…'), () => joinCongregation(inv, clearInvite));
  });
  on('#wcIgnore', 'click', () => {
    clearInvite();
    welcome.noAccess = null;
    welcome.list = null;
    renderWelcome();
  });
  on('#wcJoin', 'click', () =>
    welcomeStep(_t('კრებას ვუერთდებით…'), async () => {
      const folder = await joinOrExplain(() => Drive.joinByPicker(), '');
      if (!folder) return;
      if (folder.side) return openPickedSide();
      Sync.configure(Drive.remote);
      welcome.busy = _t('{name} — ჩამოდის მონაცემები…', { name: folder.name });
      renderWelcome();
      await runSync('pull');
      view = 'dashboard';
    })
  );
  on('#wcCreate', 'submit', (e) => {
    e.preventDefault();
    const name = e.target.name.value.trim();
    if (!name) return;
    welcomeStep(_t('„{name}“ — კრება იქმნება Drive-ზე…', { name }), async () => {
      await createOnDrive(name, true);
      view = 'dashboard';
    });
  });
}

/** კრებაში შესვლა მოწვევით (ბმული ან ზოლი „ახალი წვდომა“). აბრუნებს, გამოვიდა თუ არა. */
async function joinCongregation(inv, joined) {
  // ცალკე გახსნილი სტენდისა და ანგარიშების გაუგზავნელი ცვლილება კრების გახსნამდე იგზავნება: მერე ასლი თავიდან იკითხება
  if (reportsMode() && ReportsStore.info.dirty) await ReportsStore.sync();
  if (standMode() && StandStore.info.dirty) await StandStore.sync();
  const folder = await joinOrExplain(() => Drive.joinByLink(inv.id, inv.files), inv.name);
  if ((standMode() || reportsMode()) && (!folder || Drive.filesMissing())) {
    // ფანჯარა დახურა ან ყველაფერი არ მონიშნა: ნახევრად გახსნილი კრება არ რჩება, სტენდი და ანგარიშები კი ისევ მუშაობს
    await Drive.disconnect();
    welcome.noAccess = { name: inv.name || '' };
    return false;
  }
  if (!folder) return false;
  // მთელ კრებაში მოწვევა სტენდის და ანგარიშების რეჟიმს ცვლის — მხოლოდ მაშინ, როცა კრება მართლა გაიხსნა
  if (standMode()) await LocalStore.sync.setStand(null);
  if (reportsMode()) await LocalStore.sync.setReports(null);
  if (joined) joined();
  Sync.configure(Drive.remote);
  welcome.busy = _t('{name} — ჩამოდის მონაცემები…', { name: folder.name });
  renderWelcome();
  await runSync('pull');
  view = 'dashboard';
  return true;
}

/**
 * შეერთება; თუ კრება ამ ანგარიშს არ უჩანს (Drive 403/404) ან ფანჯარაში არაფერი აირჩია,
 * „ფაილი ვერ მოიძებნა“-ს ნაცვლად ეკრანი ეუბნება, რომ შესაძლოა სხვა ანგარიშით უნდა შევიდეს.
 */
async function joinOrExplain(fn, name) {
  let folder = null;
  try {
    folder = await fn();
  } catch (e) {
    if (e && (e.status === 403 || e.status === 404)) {
      welcome.noAccess = { name: name || '' };
      return null;
    }
    throw e;
  }
  welcome.noAccess = folder ? null : { name: name || '' };
  return folder;
}

/**
 * ახალი კრება Drive-ზე ამ მოწყობილობის მონაცემებით: ზუსტად ისინი იტვირთება, შერწყმის გარეშე.
 * (ადრე წინა კრების ისტორიასთან შერწყმა „წაშლილად“ თვლიდა ყველაფერს, რაც ახალ ცარიელ ფაილში არ იყო.)
 */
async function createOnDrive(name, setName) {
  // ახალ კრებაზე მკაცრი რეჟიმი თავიდანვე ჩართულია: რედაქტორი, რომელსაც როლი არ აქვს (Drive-იდან პირდაპირ დამატებული,
  // ან როლი წაეშალა), ვერაფერს ცვლის, სანამ მფლობელი როლს არ მიანიჭებს. ჯერ არავინაა მოწვეული, ამიტომ არავის ზღუდავს.
  // არსებულ კრებებს არ ეხება — იქ მფლობელი თვითონ რთავს (პარამეტრები → როლები).
  // პირდაპირ ასლში იწერება და არა api-ით: მფლობელის გარეშე დარჩენილ კრებაში ამ ადამიანის ძველი როლი ამას კრძალავს,
  // ახალ კრებას კი თვითონ ქმნის თავის Drive-ზე
  const snap = await LocalStore.sync.atomic(() => LocalStore.sync.snapshot());
  const data = Ubnebi.domain.forNewCongregation(snap.data, setName ? name : '', LocalStore.meta.user || Drive.state.email);
  // სტენდის ცხრილი და ანგარიშები ცალკე ფაილებია: ამ მოწყობილობის ასლიდან ახალ კრებაში თავიდან შეიქმნება
  const stand = window.StandStore ? await StandStore.copy() : null;
  const reports = window.ReportsStore ? await ReportsStore.copy() : null;
  data.rev = 0;
  data.wid = Ubnebi.domain.makeCtx().uuid();
  data.wids = [data.wid];
  const folder = await Drive.createCongregation(name, data);
  await LocalStore.sync.atomic(() => LocalStore.sync.adoptCreated(data, folder.id));
  if (stand) await StandStore.adopt(stand);
  if (reports) await ReportsStore.adopt(reports);
  Sync.configure(Drive.remote);
  // სტენდის ფაილი თავიდანვე იქმნება, რომ პირველივე მოწვევის ბმულში იყოს; თუ ვერ შეიქმნა, სინქრონიზაციის მერე სცდის
  if (window.StandStore) {
    await StandStore.refresh();
    await Promise.resolve(standEnsureFile()).catch(() => {});
  }
  toast(_t('კრება შეიქმნა Drive-ზე — ქვეყნდება…'));
  const r = await runSync('push');
  // ანგარიშებიც მაშინვე აიტვირთება: თორემ მხოლოდ ამ მოწყობილობაზე დარჩებოდა, სანამ გვერდს არ გახსნიდა
  if (reports) await reportsShareByRole();
  return r;
}

/** დემო რეჟიმის ზოლი: გამოგონილი მონაცემები, გასვლა. */
function renderDemoBar() {
  if (!isDemo() || $('#demoBar')) return;
  const bar = document.createElement('div');
  bar.id = 'demoBar';
  bar.className = 'demo-bar';
  bar.innerHTML = Views.demoBar();
  document.body.prepend(bar);
  document.body.classList.add('demo-mode');
  $('#demoExit', bar).addEventListener('click', () => LocalStore.exitDemo());
  trackTopBar(bar);
}
