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

/** ანგარიშები როლით ეკუთვნის — გაუქმებული შეთავაზება ფაილებს არ ართმევს. */
const reportsByRole = (email) => Ubnebi.domain.capsOf(state.settings, email).includes('reports');

async function offerHandover(email, box) {
  const keep = await handoverDialog(email);
  if (keep === null) return;
  try {
    const had = await Drive.offerOwnership(email, true, { role: reportsByRole(email) });
    await api('PUT', '/api/settings', { handover: { from: Drive.state.email, to: email, keep, at: new Date().toISOString(), had } });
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
  const h = handoverForMe();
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
    }
    const got = await Drive.acceptOwnership();
    if (!got) throw new Error(_t('Drive-მა მფლობელობა ვერ გადმოგცათ. სცადეთ თავიდან.'));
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
