'use strict';
/* კრების მენეჯერი — მოწყობილობების დადასტურება და სარეზერვო ფაილი (პარამეტრები → ვის აქვს წვდომა). ლოგიკა — public/devices.js. */

const devOn = () => !SERVER_MODE && !!window.Devices && Devices.enabled();
const devModel = () => {
  const v = Devices.view;
  const mails = [...(v.items || []).flatMap((x) => [x.email, x.by]), ...(v.approvers || [])].filter((e) => e && e.includes('@'));
  const names = Object.fromEntries(mails.map((e) => [e, personName(e)]));
  const secure = window.Secure && Secure.on ? { ...Secure.status, waiting: [...new Set((Secure.status.waiting || []).map((id) => ((v.items || []).find((x) => x.id === id) || {}).email).filter(Boolean).map((e) => personName(e)))] } : null;
  return { ...v, secure, trial: localStorage.getItem('ubnebi.secure') === '2', dirty: LocalStore.meta.dirty, names, approvers: [...new Set((v.approvers || []).map((e) => names[e]))] };
};

const secureNow = () => !SERVER_MODE && !!window.Secure && Secure.on;

/* სტენდისა და ანგარიშების გვერდებზე: რატომ არ მოდის ახალი ასლი. ვისაც მხოლოდ ეს გვერდები აქვს, თავის რიცხვსაც აქ ხედავს. */
let devMine = null;
function devMyNumber() {
  const id = Devices.view.me;
  if (devMine && devMine.id === id) return devMine.n;
  devMine = { id, n: '' };
  Devices.number()
    .then((n) => {
      devMine = { id, n };
      standRepaint();
      reportsRepaint(true);
    })
    .catch(() => (devMine = null));
  return '';
}
function sideNotice(wait) {
  if (!wait) return null;
  if (wait !== 'wait') return { tone: 'warning', text: SecureFiles.waitText(wait) };
  if (!Devices.solo()) return { tone: 'warning', text: _t('ამ მოწყობილობას დადასტურება სჭირდება'), action: 'devices-open', actionLabel: _t('გახსნა') };
  const names = devModel().approvers.join(', ');
  return { tone: 'warning', text: _t('ამ მოწყობილობას დადასტურება სჭირდება. დაურეკეთ: {names}. წაუკითხეთ ეს რიცხვი: {n}', { names: names || _t('კრების მფლობელი'), n: devMyNumber().replace(/ /g, '\u00a0') || _t('რიცხვი ითვლება…') }) };
}
/** ახალი ასლი ვერ მოდის და აქ არც ძველია (ან გათიშულია): შესაცვლელი არაფერია. */
const sideLocked = (S) => !!S.state.wait && (!S.info.syncedAt || S.state.wait === 'revoked');

/** მეთოდის შეცვლა შუაში თუ გაწყდა, მფლობელის მოწყობილობა ბოლომდე მიჰყავს. */
async function secureFinish() {
  if (SERVER_MODE || !window.Secure || !Drive.connected()) return;
  try {
    if (await Secure.finishSwitch()) await refresh();
  } catch (e) {
    if (window.Diag) Diag.log('secure', e.message);
  }
}

/** დაშიფრულ კრებაში ამ მოწყობილობას მონაცემი ჯერ არ აქვს: ცარიელი ეკრანი „დაიწყეთ შევსებას“ არ ნიშნავს. */
const secureEmpty = () => !SERVER_MODE && !!window.Secure && Secure.on && LocalStore.meta.dataOf !== (Drive.state.folder || {}).id;
/** რატომ ვერ მივიღეთ ახალი ასლი; null — ასეთი რამ არ არის. */
function secureText(s) {
  return (
    {
      missed: _t('ახალი ცვლილებები მოთხოვნილია. მოვა, როცა ვინმე, ვისაც ისინი უკვე აქვს, აპს გახსნის'),
      locked: _t('კრების მონაცემები დაშიფრულია. ამ მოწყობილობას დადასტურება სჭირდება: პარამეტრები → ვის აქვს წვდომა'),
      viewer: _t('კრების მონაცემები დაშიფრულია. მფლობელმა აპი უნდა გახსნას, რომ თქვენთვისაც გამოჩნდეს'),
      changed: Devices.view.keeper ? _t('Drive-ზე კრების ფაილი სხვისი გასაღებითაა შეცვლილი: პარამეტრები → ვის აქვს წვდომა') : _t('მოწყობილობების სია სხვა გასაღებითაა შექმნილი. ჯერ დაურეკეთ კრების მფლობელს'),
      damaged: _t('კრების ფაილი Drive-ზე დაზიანებულია. ის გასწორდება, როცა აპს გახსნის ვინმე, ვისაც ბოლო ასლი აქვს'),
      plain: _t('კრების ფაილი Drive-ზე აპის გვერდის ავლით შეცვალეს. ის არ მივიღეთ. დაურეკეთ კრების მფლობელს'),
    }[s] || null
  );
}

/** ზედა ზოლისთვის: ახალი ასლი აქ ჯერ არ მოსულა, ამიტომ „სინქრონიზებულია“ არ უნდა ეწეროს. */
function secureHeld() {
  if (SERVER_MODE || !window.Secure || !Secure.on) return null;
  const s = Secure.status.state;
  if (s === 'locked' || s === 'changed') return _t('დადასტურება სჭირდება');
  return ['missed', 'damaged', 'plain'].includes(s) ? _t('ახალ ასლს ელოდება') : null;
}

/** სინქრონიზაციის მერე: სია მოწმდება, საჭიროებისას მოთხოვნა იწერება და თავისით ქვეყნდება. */
async function devicesAfterSync() {
  if (!devOn()) return;
  try {
    await Devices.refresh();
    if (LocalStore.meta.dirty) scheduleAutoPush(500);
  } catch (e) {
    if (window.Diag) Diag.log('devices', e.message);
  }
}
async function devFillNumbers(root, done) {
  for (const el of $$('[data-dev-number]', root)) {
    const n = await Devices.number(el.dataset.devNumber).catch(() => null);
    if (!n) continue;
    el.textContent = n;
    if (done) done();
  }
}

function renderDevicesPanel() {
  const box = $('#devicesPanel');
  if (!box) return;
  box.hidden = !devOn() || Devices.view.state === 'off';
  if (box.hidden) {
    if (devOn()) devicesAfterSync();
    return;
  }
  const open = !!$('.dev-lost[open]', box);
  box.innerHTML = Views.devices.panel(devModel());
  if (open && $('.dev-lost', box)) $('.dev-lost', box).open = true;
  devFillNumbers(box);
  $$('[data-dev]', box).forEach((b) => (b.onclick = () => devActions[b.dataset.dev](b.dataset.id, b)));
}
if (!SERVER_MODE && window.Devices) {
  const again = () => {
    renderDevicesPanel();
    renderSync();
    if (view === 'dashboard') renderDashboard();
  };
  Devices.onChange(again);
  Secure.onChange(again);
}

function devPushed(r) {
  if (!r || !['pushed', 'nothing'].includes(r.status)) throw new Error(secureText(r && r.status) || _t('გამოქვეყნება ვერ მოხერხდა. სცადეთ თავიდან'));
}
/** ადამიანს წვდომა მოეხსნა: დაშიფრულ კრებაში მისი მოწყობილობებიც ითიშება. */
async function devDropPerson(email) {
  if (!(window.Secure && Secure.on)) return;
  const canon = window.Ubnebi.domain.canonEmail;
  for (const x of Devices.view.items || []) if (x.manage && x.state !== 'off' && canon(x.email) === canon(email)) await Devices.revoke(x.id);
  scheduleAutoPush(500);
}

async function devRun(fn, msg) {
  try {
    await fn();
    scheduleAutoPush(500);
    if (msg) toast(msg);
    return true;
  } catch (e) {
    toast(e.message, 'error');
    return false;
  } finally {
    renderDevicesPanel();
  }
}

/** მეთოდის შეცვლა. ზოგი სურათი თუ არსად იპოვება, ჯერ ვკითხულობთ. */
async function devSwitch(on, btn) {
  if (btn) btn.disabled = true;
  const run = (o) => (on ? Secure.turnOn(o) : Secure.turnOff(o));
  await devRun(async () => {
    let r = await run();
    if (r.status === 'images') {
      if (!(await confirmDialog(_t('ამ მოწყობილობას {n} სურათი აკლია და ვერ ჩამოტვირთა. თუ გააგრძელებთ, ისინი Drive-დან წაიშლება. გავაგრძელოთ?', { n: r.missing }), { okLabel: _t('გაგრძელება'), danger: true }))) return;
      r = await run({ anyway: true });
    }
    devPushed(r);
    await refresh();
    if (r.unfinished) toast(_t('კრება გადავიდა, დანარჩენი ფაილები კი შემდეგ სინქრონიზაციაზე გადავა: {error}', { error: r.unfinished }), 'warning');
    else toast(on ? _t('კრება ახლა მოწყობილობებზე ინახება') : _t('კრება ახლა Drive-ზე ინახება'));
  });
}

const devActions = {
  async setup() {
    if (Devices.view.state !== 'none') {
      const ok = await confirmDialog(_t('ძველი აღდგენის ფურცელი აღარ იმუშავებს და ყველა მოწყობილობა ხელახლა უნდა დაადასტუროთ. გავაგრძელოთ?'), { okLabel: _t('თავიდან მომზადება'), danger: true });
      if (!ok) return;
    }
    let code;
    try {
      code = await Devices.prepare();
    } catch (e) {
      return toast(e.message, 'error');
    }
    const m = openModal({ title: _t('აღდგენის ფურცელი'), body: Views.devices.setup(code) });
    $('#devPrint', m).onclick = () => devPrint(code);
    $('#devSetup', m).addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit]', e.target);
      btn.disabled = true;
      let right = false;
      const ok = await devRun(async () => {
        right = await Devices.finish(e.target.last.value);
      });
      btn.disabled = false;
      if (!ok) return;
      if (!right) return toast(_t('ბოლო ოთხი ნიშანი არ ემთხვევა. შეამოწმეთ ფურცელზე'), 'error');
      closeModal(false);
      toast(_t('მზადაა. ახლა სარეზერვო ფაილიც შეინახეთ'));
    });
  },
  check(id) {
    const x = (Devices.view.items || []).find((d) => d.id === id);
    if (!x) return;
    const m = openModal({ title: _t('მოწყობილობის დადასტურება'), body: Views.devices.check(x, devModel()) });
    const yes = $('#devYes', m);
    devFillNumbers(m, () => (yes.disabled = false));
    yes.onclick = async () => {
      yes.disabled = true;
      const approver = !!($('#devApprover', m) || {}).checked;
      const done = await devRun(async () => {
        await Devices.approve(id, approver);
        // სტენდისა და ანგარიშების ასლიც მაშინვე უნდა დაედოს, მომდევნო განახლებას არ ველოდებით
        SecureFiles.welcome([id]);
        standLastSync = 0;
        reportsLastSync = 0;
      }, _t('მოწყობილობა დადასტურდა'));
      if (done) closeModal(false);
      else yes.disabled = false;
    };
    $('#devNo', m).onclick = async () => {
      closeModal(false);
      const ok = await confirmDialog(_t('არ დაადასტუროთ: შეიძლება ვიღაცამ მისი Google-ის ანგარიში გატეხა. ურჩიეთ, პაროლი შეცვალოს. მოწყობილობა გაითიშება.'), { okLabel: _t('გათიშვა'), danger: true });
      if (ok) await devRun(() => Devices.revoke(id), _t('მოწყობილობა გაითიშა'));
    };
  },
  async revoke(id) {
    const ok = await confirmDialog(window.Secure && Secure.on ? _t('მოწყობილობა ახალ მონაცემებს აღარ მიიღებს. რაც უკვე ჩამოტვირთულია, იქიდან არ წაიშლება. გავთიშოთ?') : _t('მოწყობილობა ახალ მონაცემებს აღარ მიიღებს, როცა დაცული შენახვა ჩაირთვება. რაც უკვე ჩამოტვირთულია, იქიდან არ წაიშლება. გავთიშოთ?'), { okLabel: _t('გათიშვა'), danger: true });
    if (!ok) return;
    await devRun(async () => {
      // რაც ამ მოწყობილობამ ბოლოს გამოაქვეყნა, გათიშვამდე ჩამოგვაქვს: მერე მისი ხელმოწერა აღარ მიიღება
      if (window.Secure && Secure.on) await Sync.pull().catch(() => {});
      await Devices.revoke(id);
    }, _t('მოწყობილობა გაითიშა'));
  },
  async on(id, btn) {
    let n = 0;
    try {
      n = await Drive.db.openBackups();
    } catch (e) {
      return toast(e.message, 'error');
    }
    const wait = (Devices.view.items || []).filter((x) => x.state === 'wait').length;
    const ok = await confirmDialog(
      [
        _t('კრება მოწყობილობებზე შენახვაზე გადავა. Drive-ზე ძველი ვერსიები და ღია დღიური ასლები ({n}) სამუდამოდ წაიშლება.', { n }),
        Devices.view.backup && Devices.view.backup.due ? _t('ჯერ სარეზერვო ფაილი შეინახეთ: თუ ყველა მოწყობილობა დაიკარგება, მხოლოდ ის დარჩება.') : '',
        wait ? _t('დაუდასტურებელი მოწყობილობა: {n}. დადასტურებამდე ისინი ახალ მონაცემებს ვერ მიიღებენ.', { n: wait }) : '',
        _t('გადავიდეთ?'),
      ].filter(Boolean).join(' '),
      { okLabel: _t('გადასვლა'), danger: true }
    );
    if (ok) await devSwitch(true, btn);
  },
  async off(id, btn) {
    const ok = await confirmDialog(_t('კრების მონაცემები ისევ ღიად შეინახება Drive-ზე და ყველა დაინახავს, ვისაც საქაღალდეზე წვდომა აქვს. გადავიდეთ?'), { okLabel: _t('გადასვლა'), danger: true });
    if (ok) await devSwitch(false, btn);
  },
  async takeover() {
    const ok = await confirmDialog(_t('გააკეთეთ მხოლოდ მაშინ, თუ ბოლო ცვლილებები არცერთ მოწყობილობას აღარ აქვს. კრება ამ მოწყობილობის მონაცემებით გაგრძელდება, უფრო ახალი კი დაიკარგება. გავაგრძელოთ?'), { okLabel: _t('გაგრძელება'), danger: true });
    if (ok) await devRun(async () => devPushed(await Secure.takeOver()), _t('კრება ამ მოწყობილობის მონაცემებით გაგრძელდა'));
  },
  async again() {
    const ok = await confirmDialog(Devices.view.first ? _t('მფლობელს უკვე დაურეკეთ და დაგიდასტურათ, რომ კრება მოწყობილობებზე შენახვაზე გადაიყვანა?') : _t('მფლობელს უკვე დაურეკეთ და დაგიდასტურათ, რომ სია თავიდან მოამზადა?'), { okLabel: _t('დიახ, დაადასტურა') });
    if (ok) await devRun(() => Devices.askAgain());
  },
  async backup(id, btn) {
    btn.disabled = true;
    await devRun(async () => {
      const s = state.settings;
      const extra = {
        stand: s.standFileId && window.StandStore ? await StandStore.copy() : null,
        reports: s.reportsFileId && window.ReportsStore ? await ReportsStore.copy() : null,
      };
      const f = await Devices.backup(extra);
      saveFile(f.blob, f.name, 'application/octet-stream');
      await Devices.backupSaved(f.at);
      if (f.missing) toast(_t('ფაილი შეინახა, მაგრამ {n} სურათი ამ მოწყობილობაზე ჯერ არ არის ჩამოტვირთული. მოგვიანებით თავიდან შეინახეთ', { n: f.missing }), 'warning');
      else toast(_t('ფაილი შეინახა: {name}', { name: f.name }));
    });
  },
  restore() {
    const m = openModal({ title: _t('ფაილიდან აღდგენა'), body: Views.devices.restore() });
    $('#devRestore', m).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const btn = $('button[type=submit]', f);
      const err = $('#devErr', m);
      btn.disabled = true;
      err.hidden = true;
      let r;
      try {
        r = await Devices.openBackup(new Uint8Array(await f.file.files[0].arrayBuffer()), f.code.value);
      } catch (x) {
        err.textContent = x.message;
        err.hidden = false;
        btn.disabled = false;
        return;
      }
      const d = r.meta.data;
      const ok = await confirmDialog(_t('ფაილი {when}-ისაა: {t} უბანი, {m} მაუწყებელი. ის ყველა ახლანდელ მონაცემს ჩაანაცვლებს. გავაგრძელოთ?', { when: fmtWhen(r.meta.at, true), t: d.territories.length, m: d.members.length }), { okLabel: _t('აღდგენა'), danger: true });
      if (!ok) return;
      await devRun(async () => {
        const res = await Devices.restore(r);
        // ამ მოწყობილობაზე კრება ჯერ არ ყოფილა. ფაილი შეიძლება ძველია, ამიტომ მას თავისით არ ვაქვეყნებთ: ჯერ ვითხოვთ იმას, რაც
        // სხვა მოწყობილობებს აქვთ. თუ არცერთი დარჩა, მფლობელი თვითონ აჭერს „ამ მოწყობილობის მონაცემებით გაგრძელებას“
        if (res.takeOver) await runSync('pull');
        // სტენდი და ანგარიშები ცალკე ფაილებია; სადაც ამ კრებას ისინი აქვს, იქ ბრუნდება
        if (r.meta.stand && state.settings.standFileId && window.StandStore) await StandStore.restore(r.meta.stand);
        if (r.meta.reports && state.settings.reportsFileId && window.ReportsStore) await ReportsStore.restore(r.meta.reports);
        await refresh();
        const waits = res.takeOver && !!secureHeld(); // ფაილი შეიძლება ბოლო ასლიც იყოს
        toast(waits ? _t('ფაილი გაიხსნა. თუ სხვა მოწყობილობას უფრო ახალი მონაცემები აქვს, ისინი მოვა, როცა ის აპს გახსნის. თუ არცერთი დარჩა, აქვე დააჭირეთ „ამ მოწყობილობის მონაცემებით გაგრძელებას“') : res.keeper ? _t('მონაცემები აღდგა და ეს მოწყობილობა ისევ ადასტურებს სხვებს') : _t('მონაცემები აღდგენილია'), waits ? 'info' : undefined);
      });
    });
  },
};

/** აღდგენის ფურცლის ბეჭდვა. ბეჭდვის მერე კოდი გვერდიდან იშლება (printHtml). */
const devPrint = (code) => printHtml(Views.devices.sheet(code, state.settings.congregationName, fmtDate(Ubnebi.dates.localDate())), { pt: 12, landscape: false });

/** დაფის „მოსაგვარებელში“ მოწყობილობების სტრიქონები. */
function devTodo() {
  if (!devOn()) return [];
  const v = Devices.view;
  const item = (tone, lead) => ({ tone, title: _t('მოწყობილობები'), lead, rows: [], more: 0, action: 'devices-open', id: '' });
  const out = [];
  if (v.state === 'wait') out.push(item('warn', _t('ამ მოწყობილობას დადასტურება სჭირდება')));
  if (v.state === 'changed' && v.first) out.push(item('warn', _t('ამ მოწყობილობას დადასტურება სჭირდება')));
  else if (v.state === 'changed' && v.keeper) out.push(item('late', secureText('changed')));
  else if (v.state === 'changed' || v.state === 'revoked') out.push(item('late', _t('ამ მოწყობილობის დადასტურება აღარ მოქმედებს')));
  if (v.pending) {
    const wait = v.items.filter((x) => x.state === 'wait' && x.manage);
    out.push(item('late', _t('დასადასტურებელია ახალი მოწყობილობა: {names}', { names: [...new Set(wait.map((x) => personName(x.email)))].join(', ') })));
  }
  if (v.state === 'ok' && window.Secure && Secure.on && ['missed', 'damaged', 'plain'].includes(Secure.status.state)) out.push(item('warn', secureText(Secure.status.state)));
  if (v.backup && v.backup.due) out.push(item('warn', _t('სარეზერვო ფაილის შენახვის დროა')));
  return out;
}
