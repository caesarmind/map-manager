/* ---------------- მფლობელობის გადაცემა ----------------
   მფლობელი სთავაზობს რედაქტორს (Drive: pendingOwner საქაღალდეზე, db.json-სა და images.pack-ზე
   + settings.handover), ახალი მფლობელი თავისი აპიდან იღებს. მიღების შემდეგ ის ძველ მფლობელს
   formerOwners-ში წერს — ავტორის შემოწმება მის ადრინდელ ცვლილებებს არ უარყოფს — და, თუ ასე აირჩიეს,
   წვდომას უხსნის. კრებას ერთი მფლობელი ჰყავს და გადაცემას მხოლოდ ის იწყებს. */

function handoverDialog(email) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const m = openModal({ title: _t('მფლობელობის გადაცემა'), body: Views.settings.handoverBody({ email }), onClose: () => finish(null) });
    $('#hoNo', m).onclick = () => closeModal(false);
    $('#handoverForm', m).addEventListener('submit', (e) => {
      e.preventDefault();
      finish(e.target.keep.value === '1');
      closeModal(false);
    });
  });
}

/** ახალი მფლობელის აღდგენის ფურცელი: კოდი, ბეჭდვა, ბოლო ოთხი ნიშანი. false — დახურა. */
function handoverSheet(code) {
  return new Promise((resolve) => {
    let ok = false;
    const m = openModal({ title: _t('აღდგენის ფურცელი'), body: Views.devices.setup(code), onClose: () => resolve(ok) });
    $('#devPrint', m).onclick = () => devPrint(code);
    $('#devSetup', m).addEventListener('submit', (e) => {
      e.preventDefault();
      if (!Devices.codeMatches(e.target.last.value)) return toast(_t('ბოლო ოთხი ნიშანი არ ემთხვევა. შეამოწმეთ ფურცელზე'), 'error');
      ok = true;
      closeModal(false);
      resolve(true);
    });
  });
}

/** ანგარიშები როლით ეკუთვნის — გაუქმებული შეთავაზება ფაილებს არ ართმევს. */
const reportsByRole = (email) => Ubnebi.domain.capsOf(state.settings, email).includes('reports');

async function offerHandover(email, box) {
  const keep = await handoverDialog(email);
  if (keep === null) return;
  try {
    // დაშიფრულ კრებაში ახალ მფლობელს მფლობელის გასაღებიც სჭირდება: მხოლოდ მისი დადასტურებული მოწყობილობა გახსნის
    const key = secureNow() ? await Devices.offerKey(email) : null;
    const had = await Drive.offerOwnership(email, true, { role: reportsByRole(email) });
    // ანგარიშები ახალ მფლობელს შეიძლება აქამდე არ ჰქონია: მისი მოწყობილობებისთვის ასლი ახლავე იდება
    if (key) {
      const c = Ubnebi.domain.canonEmail;
      SecureFiles.welcome(Devices.approved().filter((d) => c(d.email) === c(email)).map((d) => d.id));
      standLastSync = reportsLastSync = 0;
    }
    await api('PUT', '/api/settings', { handover: { from: Drive.state.email, to: email, keep, at: new Date().toISOString(), had, ...(key ? { key } : {}) } });
    await refresh();
    await runSync('push');
    toast(_t('შეთავაზება გაიგზავნა. {email} პროგრამაში შესვლისას დაინახავს და დაადასტურებს.', { email: personName(email) }));
  } catch (e) {
    toast(e.message, 'error');
  }
  if (box && box.isConnected) loadDriveMembers(box);
}

async function cancelHandover(btn, box) {
  const h = state.settings.handover;
  if (!h) return;
  btn.disabled = true;
  try {
    await Drive.offerOwnership(h.to, false, { had: h.had, role: reportsByRole(h.to) });
    await api('PUT', '/api/settings', { handover: null });
    await refresh();
    await runSync('push');
    toast(_t('შეთავაზება გაუქმდა'));
  } catch (e) {
    toast(e.message, 'error');
    btn.disabled = false;
  }
  if (box && box.isConnected) loadDriveMembers(box);
}

/**
 * ადამიანი, რომელსაც მფლობელობა აქვს შეთავაზებული, რედაქტორი აღარ რჩება (მნახველი ხდება ან წვდომა ეხსნება): ჯერ შეთავაზება
 * უქმდება — თორემ შეთავაზებისას მიცემული ანგარიშების ფაილები და Drive-ის ნიშანი „მომავალი მფლობელი“ მას დარჩებოდა.
 * ცვლილება მომდევნო გამოქვეყნებას მიჰყვება. აბრუნებს true-ს, თუ შეთავაზება მისი იყო.
 */
async function dropOfferTo(email) {
  const h = state.settings.handover;
  const c = Ubnebi.domain.canonEmail;
  if (!h || !email || c(h.to) !== c(email)) return false;
  await Drive.offerOwnership(h.to, false, { had: h.had, role: reportsByRole(h.to) });
  await api('PUT', '/api/settings', { handover: null });
  await refresh();
  return true;
}

/** შეთავაზება ამ ანგარიშისთვის (ახალი მფლობელის მხარე) ან null. */
function handoverForMe() {
  const h = state && state.settings && state.settings.handover;
  if (!h || !hasDrive() || !Drive.state.folder || !Drive.state.email) return null;
  const c = Ubnebi.domain.canonEmail;
  return c(h.to) === c(Drive.state.email) ? h : null;
}

function renderHandoverBar() {
  const h = handoverForMe();
  const old = $('#handoverBar');
  if (!h) {
    if (old) { old.hidden = true; syncTopBarHeight(); }
    return;
  }
  const bar = old || document.createElement('div');
  if (!old) {
    bar.id = 'handoverBar';
    bar.className = 'demo-bar';
    document.body.prepend(bar);
  }
  bar.hidden = false;
  bar.innerHTML = Views.settings.handoverBar(h);
  $('#handoverAccept', bar).addEventListener('click', (e) => acceptHandover(e.currentTarget));
  trackTopBar(bar);
}

async function acceptHandover(btn) {
  let h = handoverForMe();
  if (!h) return;
  const ok = await confirmDialog(
    _t('თქვენ გახდებით კრების მფლობელი, ფაილები თქვენს Google Drive-ზე გადმოვა. {from} {after}. გავაგრძელოთ?', {
      from: personName(h.from),
      after: h.keep ? _t('რედაქტორად დარჩება') : _t('წვდომას დაკარგავს'),
    }),
    { okLabel: _t('მიღება') }
  );
  if (!ok) return;
  btn.disabled = true;
  try {
    // ჯერ უახლესი ასლი — სანამ ძველი მფლობელი ჯერ კიდევ მფლობელია, მისი ცვლილებები ჩვეულებრივ მოწმდება
    await runSync('pull');
    h = handoverForMe();
    if (!h) throw new Error(_t('შეთავაზება გაუქმდა'));
    const secure = secureNow();
    // სტენდის ცხრილიც კრების ფაილია: სანამ ამ აპს არ უჩანს, Drive საქაღალდეს არ გადმოსცემს
    const sid = state.settings.standFileId;
    if (sid && !(await Drive.stand.pick(sid))) throw new Error(_t('კრებას სტენდის ცხრილიც აქვს. მფლობელობის მისაღებად Google-ის ფანჯარაში მონიშნეთ ფაილი stand.json.'));
    // ანგარიშების ფაილებიც: ჯერ სარჩევი, მერე მასში ჩაწერილი ჯგუფების ფაილები
    const rid = state.settings.reportsFileId;
    if (rid) {
      const msg = _t('კრებას მსახურების ანგარიშებიც აქვს. მფლობელობის მისაღებად Google-ის ფანჯარაში მონიშნეთ ყველა ფაილი reports….');
      if (!(await Drive.reports.pick([rid]))) throw new Error(msg);
      const idx = Ubnebi.reports.normalizeIndex(await Drive.reports.fetch(rid));
      if (!(await Drive.reports.pick(idx.groups.map((g) => g.fileId)))) throw new Error(msg);
      // დაშიფრულ კრებაში Drive-ზე შეიძლება მხოლოდ სათავეა: ყველა ფაილი ამ მოწყობილობას წინასწარ უნდა ჰქონდეს, ძველი მფლობელი კი შეიძლება მიდის
      if (secure) for (const g of idx.groups) await Drive.reports.fetch(g.fileId);
    }
    if (secure) {
      if (sid) await Drive.stand.fetch(sid);
      const missing = await Sync.imagesReady();
      if (missing && !(await confirmDialog(_t('ამ მოწყობილობას ჯერ {n} სურათი აკლია. დაელოდეთ, სანამ ძველი მფლობელი აპს გახსნის და ისინი მოვა. თუ მაინც გააგრძელებთ, შეიძლება დაიკარგოს.', { n: missing }), { okLabel: _t('გაგრძელება'), danger: true }))) {
        btn.disabled = false;
        return;
      }
      // აღდგენის ფურცელი Drive-ის გადმოცემამდე: მერე გასაღების გარეშე ვერავინ დაადასტურებდა მოწყობილობებს
      if (!(await handoverSheet(await Devices.takeKey(h.key)))) {
        btn.disabled = false;
        return;
      }
    }
    const got = await Drive.acceptOwnership();
    if (!got) throw new Error(_t('Drive-მა მფლობელობა ვერ გადმოგცათ. სცადეთ თავიდან.'));
    if (secure) await Devices.becomeOwner({ from: h.from, keep: h.keep });
    // წვდომის მოხსნა — სანამ შეთავაზება მონაცემებში წერია: თუ აქ შეწყდა, ზოლი რჩება და „მიღება“ თავიდან ცდის
    if (!h.keep) await Drive.removeEverywhere(h.from);
    const c = Ubnebi.domain.canonEmail;
    const body = {
      handover: null,
      formerOwners: [...(state.settings.formerOwners || []).filter((o) => c(o.email) !== c(h.from)), { email: h.from, until: got.until }],
    };
    // ძველი მფლობელი რჩება — ცალსახად „რედაქტორი“ (როლის გარეშე სიაში გაფრთხილება ჩანდა, მკაცრ რეჟიმში კი ვერაფერს შეცვლიდა)
    if (h.keep && !Ubnebi.domain.roleIdOf(state.settings, h.from)) {
      body.roleOf = { ...state.settings.roleOf, [h.from]: 'editor' };
    }
    // წავიდა — მისი როლიც აღარ სჭირდება სიას
    if (!h.keep) {
      body.roleOf = Object.fromEntries(Object.entries(state.settings.roleOf || {}).filter(([k]) => c(k) !== c(h.from)));
    }
    await api('PUT', '/api/settings', body);
    await refresh();
    await runSync('push');
    if (got.left && got.left.length) toast(_t('ახლა თქვენ ხართ კრების მფლობელი. {from}-ის Drive-ზე დარჩა: {list}. სთხოვეთ, ეს ფაილები Drive-ში ცალკე გადმოგცეთ.', { from: personName(h.from), list: got.left.join(', ') }), 'error');
    else toast(_t('ახლა თქვენ ხართ კრების მფლობელი'));
  } catch (e) {
    const child = /child file/i.test(e.message || '');
    toast(
      child
        ? _t('კრების საქაღალდეში არის ფაილი, რომელიც ამ პროგრამას არ უჩანს (მაგ. Drive-ში ხელით დამატებული). სთხოვეთ {from}-ს, ის საქაღალდიდან გაიტანოს, შემდეგ კვლავ დააჭირეთ „მიღებას“.', { from: personName(h.from) })
        : e.message,
      'error'
    );
    btn.disabled = false;
  }
  await refresh();
  if (view === 'settings') renderSettings();
}
