'use strict';
/* უბნების მენეჯერი — მსახურების ანგარიშები: გვერდი, შევსება, მოწვევა, სინქრონიზაცია.
 *
 * მონაცემები: ReportsStore (reports-store.js), წესები: Ubnebi.reports (src/reports.js), Drive: Drive.reports.
 * ანგარიშების რეჟიმი (reportsMode) — პასუხისმგებლის მოწყობილობა: მხოლოდ ეს გვერდი ჩანს.
 * მთავარ პროგრამაში გვერდი მხოლოდ კრების მფლობელს უჩანს (და დემოში). */

const reportsMode = () => !SERVER_MODE && !!window.LocalStore && !!LocalStore.meta.reports;
const reportsOn = () => !SERVER_MODE && !!window.ReportsStore && (reportsMode() || (can('owner') && !isViewer()));
const reportsView = { month: Ubnebi.reports.defaultMonth(), loaded: false, people: null, peopleBusy: false, peopleError: '' };

/** პასუხისმგებლის ბმული: ?reports=<სარჩევი>&f=<ჯგუფების ფაილები>&n=<კრება> — ერთ Google-ის ფანჯარაში ყველა ფაილი მოინიშნება. */
const reportsLink = (id, files, name) => {
  const q = new URLSearchParams({ reports: id });
  if (files && files.length) q.set('f', files.join(','));
  if (name) q.set('n', name);
  return `${location.origin + location.pathname}?${q}`;
};
const reportsCanEdit = () => reportsOn() && !ReportsStore.state.noAccess;
const reportsKind = (k) => ({ p: _t('მაუწყებელი'), ap: _t('დამხმარე პიონერი'), rp: _t('პიონერი') })[k] || '';

function reportsModel() {
  const R = Ubnebi.reports;
  const info = ReportsStore.info;
  const st = ReportsStore.state;
  const month = reportsView.month;
  const solo = reportsMode();
  const groups = ReportsStore.groups();
  const hiddenIds = new Set(st.needPick || []);
  const signedIn = hasDrive() && Drive.signedIn();

  let status;
  if (isDemo()) status = { kind: 'local', text: _t('სადემონსტრაციო ანგარიშები') };
  else if (st.busy) status = { kind: 'busy', text: _t('სინქრონიზაცია…') };
  else if (!info.online) status = hasDrive() && (solo || Drive.state.folder) ? { kind: 'warn', text: _t('Google-ში შესვლაა საჭირო') } : { kind: 'local', text: _t('მხოლოდ ამ მოწყობილობაზე') };
  else if (st.error) status = { kind: 'error', text: st.error };
  else if (!info.fileId) status = { kind: 'local', text: _t('Drive-ზე ჯერ არ არის') };
  else if (info.dirty) status = { kind: 'dirty', text: _t('ცვლილებები იგზავნება…') };
  else status = { kind: 'ok', text: info.syncedAt ? _t('სინქრონიზებულია {when}', { when: fmtWhen(info.syncedAt) }) : _t('სინქრონიზაცია საჭიროა') };
  status.canSync = info.online && !!info.fileId && !st.busy;

  let notice = null;
  if (solo && !signedIn) notice = { tone: 'warning', text: _t('ცვლილებები ამ მოწყობილობაზე ინახება. სხვებს რომ გამოუჩნდეს, შედით Google-ით.'), action: 'rep-login', actionLabel: _t('შესვლა Google-ით') };
  else if (solo && st.noAccess) notice = { tone: 'warning', text: _t('ანგარიშების ფაილი ამ ანგარიშს არ უჩანს: ან სხვა Gmail-ით ხართ შესული, ან წვდომა მოგიხსნეს.'), action: 'rep-repick', actionLabel: _t('ფაილების მონიშვნა') };
  else if (hiddenIds.size) notice = { tone: 'warning', text: _t('ზოგი ჯგუფის ფაილი ამ მოწყობილობაზე ჯერ არ გახსნილა (მაგალითად, ახალი ჯგუფი დაემატა). Google-ის ფანჯარაში მონიშნეთ ფაილები reports….'), action: 'rep-repick', actionLabel: _t('ფაილების მონიშვნა') };

  const docs = groups.filter((g) => !hiddenIds.has(g.fileId)).map((g) => g.doc);
  const sum = R.summary(docs, month);
  const canEdit = reportsCanEdit();
  const list = groups.map((g) => {
    const hidden = hiddenIds.has(g.fileId);
    const rows = hidden
      ? []
      : R.groupMonth(g.doc, month).map((r) => {
          const e = r.entry;
          return {
            id: r.member.id,
            name: r.member.name,
            gone: !!r.member.gone,
            inactive: !r.member.active && !r.member.gone,
            pioneer: r.member.pioneer,
            shared: e ? e.shared : null,
            kind: r.kind,
            studies: e && e.studies !== null ? e.studies : '',
            hours: e && e.hours !== null ? e.hours : '',
            note: e ? e.note : '',
            done: R.reported(e),
          };
        });
    const pr = R.progress(g.doc, month);
    return { id: g.id, name: g.doc.groupName || (g.id === R.NO_GROUP ? _t('ჯგუფის გარეშე') : g.id), hidden, rows, done: pr.done, total: pr.total };
  });

  let access = null;
  if (!solo && isDemo()) access = { ready: false, why: _t('ნამდვილ კრებაში აქ მიუთითებთ პასუხისმგებელი ძმის Gmail-ს და ის პროგრამაში მხოლოდ ამ გვერდს დაინახავს. სადემონსტრაციო ვერსიაში მოწვევა არ მუშაობს.'), canCreate: false };
  else if (!solo && hasDrive() && Drive.state.folder && Drive.state.folder.role === 'owner') {
    access = info.fileId
      ? { ready: true, link: reportsLink(info.fileId, info.fileIds, state.settings.congregationName), people: reportsView.people, error: reportsView.peopleError }
      : { ready: false, why: _t('მოსაწვევად ანგარიშები ჯერ Drive-ზე უნდა შეინახოს.'), canCreate: signedIn };
  }

  return {
    title: _t('მსახურების ანგარიშები'),
    sub: ReportsStore.index.doc.congregationName || (solo ? LocalStore.meta.reports.name : state.settings.congregationName) || '',
    month,
    monthLabel: R.monthLabel(month),
    canEdit,
    status,
    notice,
    sum,
    groups: list,
    kinds: R.KINDS.map((k) => ({ value: k, label: reportsKind(k) })),
    maxHours: R.MAX_HOURS,
    maxStudies: R.MAX_STUDIES,
    access,
    account: solo ? { email: Drive.state.email || LocalStore.meta.user || '', signedIn, langSelect: I18N.langSelect('repLang') } : null,
  };
}

function renderReports() {
  const el = $('#view-reports');
  if (!el) return;
  if (!reportsOn()) return void (el.innerHTML = '');
  if (!reportsView.loaded) {
    el.innerHTML = `<p class="empty">${_t('იტვირთება…')}</p>`;
    ReportsStore.refresh()
      .then(() => {
        reportsView.loaded = true;
        if (view === 'reports') renderReports();
        reportsSyncSoon(0);
      })
      .catch((e) => toast(e.message, 'error'));
    return;
  }
  const m = reportsModel();
  el.innerHTML = Views.reports.page(m);
  I18N.bindLangSelect($('#repLang', el));
  const form = $('#repInviteForm', el);
  if (form) form.addEventListener('submit', (e) => (e.preventDefault(), reportsInvite(form)));
  if (m.access && m.access.ready && reportsView.people === null) reportsLoadPeople();
}

/** ერთი ველის შენახვა (change): data-g — ჯგუფი, data-m — მაუწყებელი, data-f — ველი. */
function reportsField(input) {
  const g = input.dataset.g;
  const id = input.dataset.m;
  const f = input.dataset.f;
  if (!g || !id || !f) return;
  const value = input.type === 'checkbox' ? input.checked : input.value;
  reportsDo(g, (doc) => Ubnebi.reports.setEntry(doc, reportsView.month, id, { [f]: f === 'shared' ? (value === '' ? null : value) : value })).then((r) => {
    // ტიპის შეცვლისას საათების ველი ჩაირთვება/გამოირთვება; „იმსახურა“ შეიძლება ავტომატურად მოინიშნა
    if (r.ok) reportsRepaint(true);
  });
}

/** ფონური განახლება: ველში წერისას გვერდი არ იხატება თავიდან — მხოლოდ მდგომარეობა და ჯამი. */
function reportsRepaint(force) {
  if (view !== 'reports' || !reportsView.loaded) return;
  const el = $('#view-reports');
  const typing = el.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
  if ($('details[open]', el) || (typing && !force)) {
    const m = reportsModel();
    const s = $('#repStatus', el);
    if (s) s.textContent = m.status.text;
    const sum = $('#repSummary', el);
    if (sum) sum.outerHTML = Views.reports.summary(m);
    return;
  }
  // ფოკუსი რჩება იმავე ველზე (Tab-ით გადასვლისას)
  const a = document.activeElement;
  const key = a && a.dataset && a.dataset.m ? `[data-g="${a.dataset.g}"][data-m="${a.dataset.m}"][data-f="${a.dataset.f}"]` : '';
  renderReports();
  if (key) {
    const again = $(key, el);
    if (again) again.focus();
  }
}

/* ---------------- სინქრონიზაცია ---------------- */
let reportsTimer = null;
let reportsLastSync = 0;
function reportsSyncSoon(delay = 3000) {
  clearTimeout(reportsTimer);
  reportsTimer = setTimeout(() => reportsSync(false), delay);
}

async function reportsSync(manual) {
  if (!reportsOn() || isDemo() || !reportsView.loaded) return null;
  let r = null;
  try {
    r = await ReportsStore.sync(manual);
    reportsLastSync = Date.now();
    // მფლობელმა სარჩევი პირველად შექმნა — id კრების პარამეტრებში (სხვა მოწყობილობამ და ახალმა მფლობელმა რომ იპოვოს)
    const id = ReportsStore.index.fileId;
    if (!reportsMode() && id && LocalStore.reportsHint() !== id && Drive.state.folder && Drive.state.folder.role === 'owner') {
      await api('PUT', '/api/settings', { reportsFileId: id });
      await refresh();
      scheduleAutoPush(500);
    }
    if (manual && r.skipped) toast(ReportsStore.info.online ? _t('ანგარიშები Drive-ზე ჯერ არ არის') : _t('ჯერ შედით Google-ით'), 'info');
    else if (manual && r.pushed) toast(_t('ანგარიშები გაიგზავნა'));
    else if (manual && !r.needPick && !r.noAccess) toast(r.pulled ? _t('ანგარიშები განახლდა') : _t('უკვე უახლესი ანგარიშები გაქვთ'));
  } catch (e) {
    if (manual) toast(_t('ანგარიშები ვერ დასინქრონდა: {error}', { error: e.message }), 'error');
  }
  reportsRepaint(false);
  return r;
}

/** მთავარი სინქრონიზაციის შემდეგ: მაუწყებლები ან ჯგუფები შეიძლება შეიცვალა — სარკე ახლდება და იგზავნება. */
async function reportsAfterMainSync() {
  if (!reportsOn() || reportsMode() || isDemo() || !LocalStore.reportsHint()) return;
  try {
    await ReportsStore.refresh();
    reportsView.loaded = true;
    if (ReportsStore.info.dirty || Date.now() - reportsLastSync > 30000) await reportsSync(false);
    else reportsRepaint(false);
  } catch (e) {
    /* შემდეგ ჯერზე */
  }
}

/** fn(doc) — ცვლილება ჯგუფის ფაილში; აბრუნებს { ok, value }. */
async function reportsDo(groupId, fn) {
  if (!reportsCanEdit()) return toast(_t('ანგარიშის შეცვლა ახლა ვერ ხერხდება'), 'error'), { ok: false };
  try {
    const value = await ReportsStore.mutate(groupId, fn);
    reportsSyncSoon();
    return { ok: true, value };
  } catch (e) {
    toast(e.message, 'error');
    reportsRepaint(true);
    return { ok: false };
  }
}

async function reportsCopy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch (e) {
    openModal({ title: _t('ტექსტი'), body: `<textarea class="copy-area" rows="12" readonly>${esc(text)}</textarea>` });
  }
}

/* ---------------- წვდომა (მფლობელი) ----------------
   მოწვეულს სარჩევზე წაკითხვის უფლება ეძლევა (Google წერილს მხოლოდ ერთხელ აგზავნის), ჯგუფების ფაილებზე — ჩაწერის. */
async function reportsLoadPeople() {
  const id = ReportsStore.info.fileId;
  if (reportsView.peopleBusy || !id || !ReportsStore.info.online) return;
  reportsView.peopleBusy = true;
  try {
    reportsView.people = (await Drive.reports.people(id)).map((p) => ({ id: p.id, email: p.emailAddress || p.displayName || '' }));
    reportsView.peopleError = '';
  } catch (e) {
    reportsView.people = [];
    reportsView.peopleError = _t('სია ვერ ჩამოვიდა: {error}', { error: e.message });
  }
  reportsView.peopleBusy = false;
  reportsRepaint(false);
}

async function reportsInvite(form) {
  const info = ReportsStore.info;
  const email = String(new FormData(form).get('email') || '').trim();
  const btn = $('button[type=submit]', form);
  btn.disabled = true;
  try {
    for (const fid of info.fileIds) await Drive.reports.share(fid, email, 'writer', false);
    const link = reportsLink(info.fileId, info.fileIds, state.settings.congregationName);
    await Drive.reports.share(info.fileId, email, 'reader', true, _t('მოგიწვიეთ მსახურების ანგარიშების შესავსებად. გახსენით ეს ბმული: {link}', { link }));
    toast(_t('{email} მოწვეულია. გაუგზავნეთ ბმულიც.', { email }));
    reportsView.people = null;
    renderReports();
  } catch (e) {
    toast(e.message, 'error');
    btn.disabled = false;
  }
}

async function reportsRevoke(pid) {
  const info = ReportsStore.info;
  const who = (reportsView.people || []).find((p) => p.id === pid);
  for (const fid of [info.fileId, ...info.fileIds]) {
    const list = await Drive.reports.people(fid);
    const p = list.find((x) => x.id === pid || (who && who.email && x.emailAddress === who.email));
    if (p) await Drive.reports.revoke(fid, p.id);
  }
}

/* ---------------- შეერთება (პასუხისმგებელი, ბმულით) ---------------- */
/** საწყისი ეკრანიდან: ფაილების მონიშვნა (ერთ ფანჯარაში) და ანგარიშების ჩამოტვირთვა. აბრუნებს, გამოვიდა თუ არა. */
async function reportsJoin(inv) {
  await Drive.reports.pick([inv.id, ...(inv.files || [])]);
  if ((await Drive.reports.hidden([inv.id])).length) return false;
  await LocalStore.sync.setReports({ fileId: inv.id, name: inv.name || '' });
  await ReportsStore.refresh();
  reportsView.loaded = true;
  await ReportsStore.sync();
  view = 'reports';
  return true;
}

async function reportsLeave() {
  const ok = await confirmDialog(_t('ანგარიშები ამ მოწყობილობიდან მოიხსნება და Google-ის ანგარიშიდან გამოხვალთ. Drive-ზე ყველაფერი უცვლელი რჩება; დასაბრუნებლად ისევ მოწვევის ბმული გახსენით.'), { okLabel: _t('მოხსნა'), danger: true });
  if (!ok) return;
  if (window.Drive) Drive.reset();
  await LocalStore.wipe();
  location.reload();
}

/* ---------------- Excel-ის რეჟიმი: თვე ცხრილად, ჩასმა Excel-იდან სახელების მიხედვით ---------------- */
const repNorm = (s) =>
  String(s == null ? '' : s)
    .toLowerCase()
    .replace(/[.,;:()"'«»„“]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** სახელის გასაღები: სიტყვები ანბანის რიგით — „ბერიძე ნინო“ = „ნინო ბერიძე“ */
const repNameKey = (s) => repNorm(s).split(' ').filter(Boolean).sort().join(' ');
const REP_YES = ['დიახ', 'კი', 'ki', 'diax', 'yes', 'y', 'да', 'д', '1', '+', '✓', '✔', 'x', 'х', 'v'];
const REP_NO = ['არა', 'ara', 'no', 'n', 'нет', 'н', '0', '-', '—', '–'];
function repParseShared(t) {
  const s = repNorm(t);
  if (!s) return '';
  if (REP_YES.includes(s)) return 'yes';
  if (REP_NO.includes(s)) return 'no';
  return undefined;
}
function repParseKind(t) {
  const s = repNorm(t);
  if (!s) return undefined;
  if (/დამხ|^დპ$|aux|^ap$|подсоб|^пп$/.test(s)) return 'ap';
  if (/პიონ|^რპ$|^პ$|pioneer|^rp$|пионер|^п$/.test(s)) return 'rp';
  if (/მაუწ|publisher|^p$|возв|^в$/.test(s)) return 'p';
  return undefined;
}
/** სათაურის უჯრა → ველი (ან null) */
function repHeaderField(t) {
  const s = repNorm(t);
  if (!s) return null;
  if (/შენიშ|note|remark|комм|прим/.test(s)) return 'note';
  if (/საათ|hour|час/.test(s)) return 'hours';
  if (/შესწ|stud|изуч/.test(s)) return 'studies';
  if (/დამხ|aux|подсоб/.test(s)) return 'aux';
  if (/პიონ|pioneer|пионер|ამ თვეში|ვინ|type|статус/.test(s)) return 'kind';
  if (/იმსახ|მსახურ|share|participat|участ|служ|ქადაგ/.test(s)) return 'shared';
  if (/სახელ|გვარ|მაუწყ|name|publisher|имя|фамил|возв/.test(s)) return 'name';
  return null;
}

function reportsSheetForm() {
  if (!window.Sheet) return toast(_t('სიის გარჩევის მოდული ვერ ჩაიტვირთა'), 'error');
  if (!reportsCanEdit()) return toast(_t('ანგარიშის შეცვლა ახლა ვერ ხერხდება'), 'error');
  const R = Ubnebi.reports;
  const month = reportsView.month;
  const hidden = new Set(ReportsStore.state.needPick || []);
  const groups = ReportsStore.groups().filter((g) => !hidden.has(g.fileId));
  if (!groups.length) return toast(_t('მაუწყებლები ჯერ არ არის. ისინი „მაუწყებლების“ გვერდიდან ემატება.'), 'info');
  const gName = (g) => g.doc.groupName || (g.id === R.NO_GROUP ? _t('ჯგუფის გარეშე') : g.id);
  let groupId = reportsView.sheetGroup && groups.some((g) => g.id === reportsView.sheetGroup) ? reportsView.sheetGroup : '';
  let sheet = null;
  let orig = new Map();
  let changes = [];
  let missingNote = ''; // ბოლო ჩასმიდან სიაში ვერ ნაპოვნი სახელები

  const KINDS = R.KINDS.map((k) => ({ value: k, label: reportsKind(k) }));
  const colsFor = (all) => [
    ...(all ? [{ key: 'group', label: _t('ჯგუფი'), type: 'ro' }] : []),
    { key: 'name', label: _t('მაუწყებელი'), type: 'ro' },
    { key: 'shared', label: _t('იმსახურა'), type: 'select', blank: '', options: [{ value: '', label: '—' }, { value: 'yes', label: _t('დიახ') }, { value: 'no', label: _t('არა') }], parse: repParseShared },
    { key: 'kind', label: _t('ამ თვეში'), type: 'select', options: KINDS, parse: repParseKind },
    { key: 'studies', label: _t('შესწავლები'), type: 'num' },
    { key: 'hours', label: _t('საათები'), type: 'num' },
    { key: 'note', label: _t('შენიშვნა'), type: 'text' },
  ];
  const rowsFor = () => {
    orig = new Map();
    const out = [];
    for (const g of groups) {
      if (groupId && g.id !== groupId) continue;
      for (const r of R.groupMonth(g.doc, month)) {
        const e = r.entry;
        const values = {
          group: gName(g),
          name: r.member.name,
          shared: e && e.shared === true ? 'yes' : e && e.shared === false ? 'no' : '',
          kind: r.kind,
          studies: e && e.studies !== null ? String(e.studies) : '',
          hours: e && e.hours !== null ? String(e.hours) : '',
          note: e ? e.note : '',
        };
        const id = `${g.id}|${r.member.id}`;
        orig.set(id, { ...values, defaultKind: R.defaultKind(r.member), had: !!e });
        out.push({ id, values });
      }
    }
    return out;
  };

  openModal({
    title: _t('ანგარიშები ცხრილად — {month}', { month: R.monthLabel(month) }),
    wide: true,
    onClose: () => sheet && sheet.destroy(),
    body: Views.reports.sheetForm({ groups: groups.map((g) => ({ id: g.id, name: gName(g) })), groupId }),
    onMount(el) {
      const form = $('#repSheetForm', el);
      const submit = $('#repSheetSubmit', el);
      const summary = $('#repSheetSummary', el);
      const host = $('#sheetHost', el);
      const pick = $('#repSheetGroup', el);

      const recompute = () => {
        changes = [];
        sheet.rows().forEach((r, i) => {
          const o = orig.get(r.id);
          const v = r.values;
          const keys = ['shared', 'kind', 'studies', 'hours', 'note'];
          const changed = o && keys.some((k) => String(v[k]).trim() !== String(o[k]).trim());
          let status = '';
          const bad = ['studies', 'hours'].filter((k) => String(v[k]).trim() && !/^\d+([.,]\d+)?$/.test(String(v[k]).trim()));
          if (bad.length) status = `<span class="status-pill dueSoon">${_t('რიცხვი არ არის')}</span>`;
          else if (v.kind === 'p' && String(v.hours).trim()) status = `<span class="status-pill">${_t('მაუწყებელს საათები არ ეწერება')}</span>`;
          else if (changed) status = `<span class="status-pill available">${_t('შეიცვლება')}</span>`;
          if (changed && !bad.length) changes.push({ id: r.id, v, o });
          r.tr.classList.toggle('sheet__row--changed', !!changed);
          sheet.setStatus(i, status);
        });
        summary.innerHTML = (changes.length ? `<span class="status-pill available">${_t('{n} შეიცვლება', { n: changes.length })}</span>` : '') + missingNote;
        submit.disabled = !changes.length;
        submit.innerHTML = Views.memberImport.saveLabel(changes.length);
      };

      /** ჩასმა: თუ ბლოკში სახელების სვეტია — სტრიქონები სახელით ნაწილდება (რიგი Excel-ში შეიძლება სხვა იყოს). */
      const pasteMap = (rows) => {
        const sheetRows = sheet.rows();
        const byKey = new Map();
        sheetRows.forEach((r, i) => {
          const k = repNameKey(r.values.name);
          if (!byKey.has(k)) byKey.set(k, i);
        });
        const header = rows[0].map(repHeaderField);
        const hasHeader = header.filter(Boolean).length >= 2;
        const data = hasHeader ? rows.slice(1) : rows;
        let nameCol = hasHeader ? header.indexOf('name') : -1;
        if (nameCol < 0) {
          // სვეტი, რომლის უჯრების უმეტესობა სიის სახელებს ემთხვევა
          let best = -1;
          let bestHits = 0;
          for (let j = 0; j < rows[0].length; j++) {
            const hits = data.filter((r) => byKey.has(repNameKey(r[j]))).length;
            if (hits > bestHits) (best = j), (bestHits = hits);
          }
          if (best >= 0 && bestHits >= Math.max(1, Math.ceil(data.filter((r) => String(r[best] || '').trim()).length / 2))) nameCol = best;
        }
        if (nameCol < 0) return null; // სახელების გარეშე — ჩვეულებრივი ჩასმა ადგილიდან
        const order = ['shared', 'kind', 'studies', 'hours', 'note'];
        const fields = hasHeader ? header : rows[0].map((_, j) => (j === nameCol ? 'name' : order[j > nameCol ? j - nameCol - 1 : -1] || null));
        const placed = [];
        const missing = [];
        for (const r of data) {
          const name = String(r[nameCol] || '').trim();
          if (!name) continue;
          const i = byKey.get(repNameKey(name));
          if (i === undefined) {
            missing.push(name);
            continue;
          }
          const values = {};
          fields.forEach((f, j) => {
            if (!f || f === 'name') return;
            const cell = r[j] == null ? '' : String(r[j]);
            if (f === 'aux') {
              if (repParseShared(cell) === 'yes') values.kind = 'ap';
            } else values[f] = cell;
          });
          placed.push({ r: i, values });
        }
        missingNote = missing.length
          ? `<span class="status-pill dueSoon" title="${esc(missing.join(', '))}">${esc(_t('სიაში ვერ მოიძებნა ({n}): {names}', { n: missing.length, names: missing.slice(0, 5).join(', ') + (missing.length > 5 ? '…' : '') }))}</span>`
          : '';
        if (placed.length) toast(_t('სახელებით გადანაწილდა: {n}', { n: placed.length }));
        return placed;
      };

      const mount = () => {
        if (sheet) sheet.destroy();
        sheet = Sheet.mount(host, {
          cols: colsFor(!groupId),
          rows: rowsFor(),
          fixed: true,
          status: true,
          selInfo: $('#sheetSel', el),
          pasteMap,
          onChange: recompute,
        });
        recompute();
      };
      pick.addEventListener('change', () => {
        if (changes.length) {
          pick.value = groupId;
          return toast(_t('ჯერ შეინახეთ ან გააუქმეთ ცვლილებები'), 'warning');
        }
        groupId = pick.value;
        reportsView.sheetGroup = groupId;
        mount();
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        recompute();
        const todo = changes.slice();
        if (!todo.length) return;
        submit.disabled = true;
        const byGroup = new Map();
        for (const c of todo) {
          const [gid, mid] = c.id.split('|');
          if (!byGroup.has(gid)) byGroup.set(gid, []);
          byGroup.get(gid).push({ mid, ...c });
        }
        try {
          for (const [gid, list] of byGroup) {
            await ReportsStore.mutate(gid, (doc) => {
              for (const { mid, v, o } of list) {
                const empty = !v.shared && !String(v.studies).trim() && !String(v.hours).trim() && !String(v.note).trim() && v.kind === o.defaultKind;
                if (empty) R.clearEntry(doc, month, mid);
                else R.setEntry(doc, month, mid, { shared: v.shared || null, kind: v.kind, studies: v.studies, hours: v.hours, note: v.note });
              }
            });
          }
          reportsSyncSoon();
          closeModal(false);
          toast(_t('შეინახა: {n}', { n: todo.length }));
          reportsRepaint(true);
        } catch (err) {
          toast(err.message, 'error');
          submit.disabled = false;
        }
      });
      mount();
      sheet.focusCell(0, groupId ? 1 : 2);
    },
  });
}

const reportsActions = {
  'rep-month': (d) => {
    reportsView.month = Ubnebi.reports.shiftMonth(reportsView.month, Number(d));
    renderReports();
  },
  'rep-sync': () => reportsSync(true),
  'rep-create': () => reportsSync(true),
  'rep-clear': async (key) => {
    const [g, id] = String(key).split('|');
    if (!(await confirmDialog(_t('ამ თვის ჩანაწერი გასუფთავდება. გავაგრძელო?'), { okLabel: _t('გასუფთავება'), danger: true }))) return;
    const r = await reportsDo(g, (doc) => Ubnebi.reports.clearEntry(doc, reportsView.month, id));
    if (r.ok) reportsRepaint(true);
  },
  'rep-print': () => window.print(),
  'rep-sheet': () => reportsSheetForm(),
  'rep-copy': () => {
    const docs = ReportsStore.groups().map((g) => g.doc);
    reportsCopy(Ubnebi.reports.summaryText(docs, reportsView.month, reportsModel().sub), _t('ტექსტი დაკოპირდა'));
  },
  'rep-copy-link': () => reportsCopy($('#repLink').value, _t('ბმული დაკოპირდა')),
  'rep-revoke': async (pid) => {
    if (!(await confirmDialog(_t('ამ ადამიანს ანგარიშებზე წვდომა მოეხსნება. გავაგრძელო?'), { okLabel: _t('მოხსნა'), danger: true }))) return;
    try {
      await reportsRevoke(pid);
      toast(_t('წვდომა მოიხსნა'));
    } catch (e) {
      toast(e.message, 'error');
    }
    reportsView.people = null;
    renderReports();
  },
  'rep-repick': async () => {
    try {
      const st = ReportsStore.state;
      const ids = st.noAccess ? [ReportsStore.info.fileId, ...ReportsStore.info.fileIds] : st.needPick;
      if (await Drive.reports.pick(ids)) await reportsSync(true);
      else toast(_t('ფაილები არ მონიშნულა'), 'info');
    } catch (e) {
      toast(e.message, 'error');
    }
  },
  'rep-login': async () => {
    try {
      await Drive.signIn(Drive.state.needConsent ? 'consent' : '');
      await reportsSync(true);
    } catch (e) {
      toast(e.message, 'error');
    }
    reportsRepaint(false);
  },
  'rep-leave': () => reportsLeave(),
};

/** ველების შენახვა — ერთი მსმენელი მთელ გვერდზე. */
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest('#view-reports') && t.dataset && t.dataset.f) reportsField(t);
});
/** გვერდზე დაბრუნებისას — უახლესი ანგარიშები. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !reportsOn() || !reportsView.loaded) return;
  if (view === 'reports' && Date.now() - reportsLastSync > 30000) reportsSync(false);
});
if (window.ReportsStore) ReportsStore.onChange(() => reportsRepaint(false));
