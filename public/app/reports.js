'use strict';
/* უბნების მენეჯერი — მსახურების ანგარიშები: გვერდი, შევსება, მოწვევა, სინქრონიზაცია.
 *
 * მონაცემები: ReportsStore (reports-store.js), წესები: Ubnebi.reports (src/reports.js), Drive: Drive.reports.
 * ანგარიშების რეჟიმი (reportsMode) — პასუხისმგებლის მოწყობილობა: მხოლოდ ეს გვერდი ჩანს.
 * მთავარ პროგრამაში გვერდი მხოლოდ კრების მფლობელს უჩანს (და დემოში). */

const reportsMode = () => !SERVER_MODE && !!window.LocalStore && !!LocalStore.meta.reports;
/** კრების წევრი, რომელიც ჯგუფის ზედამხედველია: კრება გახსნილი აქვს, ანგარიშებიდან კი მხოლოდ თავისი ჯგუფი უჩანს. */
const repScoped = () => !SERVER_MODE && !!window.LocalStore && !!LocalStore.reportsScope();
const reportsOn = () => !SERVER_MODE && !!window.ReportsStore && (reportsMode() || (can('reports') && !isViewer()) || repScoped());
// gid — რომელი ჯგუფია გახსნილი; left — „არ ჩაუბარებია“ ფილტრის სია (ჩაბარების მერე სტრიქონი თითის ქვეშ რომ არ გაქრეს); back — სიის ადგილი, საიდანაც ჯგუფი გაიხსნა
const reportsView = { month: Ubnebi.reports.defaultMonth(), loaded: false, people: null, peopleBusy: false, peopleError: '', gid: '', left: null, back: 0 };

/** ვიწრო ეკრანი: ჯგუფი მთელ ეკრანზე იხსნება, მაუწყებლის დეტალები — ქვემოდან ამოსულ ფანჯარაში */
const repNarrow = matchMedia('(max-width: 640px)');
repNarrow.addEventListener('change', () => view === 'reports' && renderReports());

/** პასუხისმგებლის ბმული: ?reports=<სარჩევი>&f=<ჯგუფების ფაილები>&n=<კრება> — ერთ Google-ის ფანჯარაში ყველა ფაილი მოინიშნება. */
const reportsLink = (id, files, name, only) => {
  const q = new URLSearchParams({ reports: id });
  if (files && files.length) q.set('f', files.join(','));
  if (name) q.set('n', name);
  if (only) q.set('g', '1'); // მხოლოდ ეს ჯგუფები: დანარჩენი ამ ადამიანს არ ეძლევა და არც უჩანს
  return `${location.origin + location.pathname}?${q}`;
};
const reportsCanEdit = () => reportsOn() && !ReportsStore.state.noAccess && !sideLocked(ReportsStore);
const repGroupName = (g) => groupLabel(g.id, g.doc.groupName || (g.id === Ubnebi.reports.NO_GROUP ? _t('ჯგუფის გარეშე') : g.id));
/** სია ანბანით არის არჩეული? ნაგულისხმევად ზედამხედველი თავშია, მერე ძმები და დები. ამ მოწყობილობაზე ახსოვს. */
const REP_ORDER_KEY = 'ubnebi.repOrder';
function repByName() {
  try {
    return localStorage.getItem(REP_ORDER_KEY) === 'name';
  } catch (e) {
    return false;
  }
}
/** ჯგუფები, რომელთა ფაილი Drive-ზეა, მაგრამ ამ მოწყობილობაზე ჯერ არ გახსნილა. მთავარ პროგრამაში ცარიელი (წაშლილი) ჯგუფი არ ითვლება. */
function repUnopened() {
  const hidden = new Set(ReportsStore.state.needPick || []);
  return hidden.size ? ReportsStore.groups().filter((g) => hidden.has(g.fileId) && (reportsMode() || g.doc.members.length)) : [];
}
/** ჯგუფები, რომელთა ფაილი Drive-ზე ჯერ არ შექმნილა. ფაილს მხოლოდ მფლობელის პროგრამა ქმნის (ReportsStore → ensureFiles),
 *  ამიტომ სხვასთან ასეთი ჯგუფის ანგარიშები ამ მოწყობილობაზე რჩება, სანამ მფლობელი პროგრამას არ გახსნის. */
function repAwaitOwner() {
  if (reportsMode() || isDemo() || !hasDrive() || !Drive.state.folder || Drive.state.folder.role === 'owner') return [];
  if (!ReportsStore.info.fileId) return [];
  return ReportsStore.groups().filter((g) => !g.fileId);
}
/** გასაგზავნი მხოლოდ ისაა, რაც მფლობელს ელოდება: „იგზავნება…“ აქ ტყუილი იქნებოდა. */
function repOnlyAwaits(waiting) {
  const info = ReportsStore.info;
  return !!waiting.length && !ReportsStore.index.dirty && info.dirtyGroups.length > 0 && info.dirtyGroups.every((gid) => waiting.some((g) => g.id === gid));
}
/** ჯგუფები, რომლებიც ამ ხედში ჩანს („ჩემი საქმე“ — მხოლოდ ჩემი ჯგუფი). */
function reportsShown(groups) {
  const only = focusReportGroups();
  return only ? groups.filter((g) => only.includes(g.id)) : groups;
}

/* ---------------- ვინ ავსებს და ვინ იღებს ----------------
   ჯგუფს ზედამხედველი ავსებს და აგზავნის; დანარჩენებს (მდივანს) მხოლოდ გაგზავნილი უჩანს. „მე შევავსებ“ — მდივანი ამ ჯგუფს
   ზედამხედველის ნაცვლად ავსებს. არჩევანი მხოლოდ ამ თვეზეა ('<თვე>|<ჯგუფი>', ამ მოწყობილობაზე): შემდეგ თვეში ზედამხედველის
   შევსებული ისევ არ ჩანს, სანამ თვითონ არ გაგზავნის. */
const REP_FILL_KEY = 'ubnebi.repFill';
const repFillKey = () => (isDemo() ? `${REP_FILL_KEY}.demo` : REP_FILL_KEY);
function repFillKeys() {
  try {
    const v = JSON.parse(localStorage.getItem(repFillKey()) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch (e) {
    return [];
  }
}
const repFillIds = (month) => repFillKeys().filter((x) => x.startsWith(`${month}|`)).map((x) => x.slice(month.length + 1));
/** ids — ყველა ჯგუფი, რომელსაც ამ თვეს მე ვავსებ */
function repFillSet(month, ids) {
  try {
    const rest = repFillKeys().filter((x) => x.includes('|') && !x.startsWith(`${month}|`));
    localStorage.setItem(repFillKey(), JSON.stringify([...rest, ...new Set(ids)].map((x) => (x.includes('|') ? x : `${month}|${x}`)).slice(-300)));
  } catch (e) {
    toast(_t('ბრაუზერმა არჩევანი ვერ შეინახა'), 'error');
  }
}
/** ჩემი ჯგუფია: ამ მოწყობილობაზე მხოლოდ ის გაიხსნა, ან „ჩემს საქმეში“ ამ ჯგუფის ზედამხედველად ვარ მონიშნული. */
const repMine = (gid) => (reportsMode() ? Array.isArray(LocalStore.meta.reports.only) : focusMyGroups().some((g) => g.id === gid));
/** ამ ჯგუფს მე ვავსებ. „ჯგუფის გარეშე“ დარჩენილებს ზედამხედველი არ ჰყავთ. */
const repFills = (gid, month) => repMine(gid) || gid === Ubnebi.reports.NO_GROUP || repFillIds(month).includes(gid);
/** ვინ ვარ ამ ჯგუფისთვის: ზედამხედველი თუ მდივანი */
const repBy = (gid) => (repMine(gid) ? 'ov' : 'sec');
/** გაგზავნილს ახლა მე ვასწორებ (და არა მეორე) */
const repEditing = (g, month) => Ubnebi.reports.sendState(g.doc, month) === 'edit' && repFills(g.id, month) && !Ubnebi.reports.editedByOther(g.doc, month, repBy(g.id));
/** მხოლოდ ჩემს ჯგუფს ვუყურებ — ჯამიც ჩემი შევსებულისაა და არა გაგზავნილის. */
const repOwnOnly = (scoped) => scoped || repScoped() || (reportsMode() && Array.isArray(LocalStore.meta.reports.only));
/** ახლა ამ ჯგუფში ჩაწერა შემიძლია */
function repWritable(g, month) {
  const st = Ubnebi.reports.sendState(g.doc, month);
  return st === 'old' || (st === 'draft' && repFills(g.id, month)) || repEditing(g, month);
}
/** ჯგუფის ფაილი, რომელიც ამ ადამიანს უჩანს. ჩაკეტილში გაგზავნილი ჩანს; ვინც არ ავსებს, მას გასწორების დროსაც წინა გაგზავნილი უჩანს. */
function repSeenDoc(g, month) {
  const st = Ubnebi.reports.sendState(g.doc, month);
  return st === 'old' || st === 'draft' || repEditing(g, month) ? g.doc : Ubnebi.reports.sentDoc(g.doc, month);
}
/** ჯგუფის ფაილები ისე, როგორც ამ ხედში ითვლება: { docs, only } — summary-სა და summaryText-ისთვის. */
function repCounted(groups, month) {
  const shown = reportsShown(groups);
  const scoped = shown !== groups;
  if (repOwnOnly(scoped)) return { docs: groups.map((g) => g.doc), only: scoped ? shown.map((g) => g.doc) : null };
  return { docs: groups.map((g) => Ubnebi.reports.sentDoc(g.doc, month)).filter(Boolean), only: null };
}

/** ბმული ერთი ჯგუფისთვის (gid), მოცემული ფაილებისთვის (fileIds) ან ყველა ჯგუფისთვის. */
function reportsLinkFor(gid, fileIds) {
  const info = ReportsStore.info;
  const ids = fileIds || (gid ? ReportsStore.groups().filter((g) => g.id === gid && g.fileId).map((g) => g.fileId) : info.fileIds);
  return reportsLink(info.fileId, ids, state.settings.congregationName, !!gid || !!fileIds);
}
/** ეს მოწყობილობა უკვე ამ ბმულითაა შეერთებული (იგივე სარჩევი და იგივე ჯგუფები)? */
function reportsJoined(inv) {
  const cur = reportsMode() && LocalStore.meta.reports;
  if (!cur || cur.fileId !== inv.id) return false;
  const key = (list) => (list ? [...list].sort().join(',') : '*');
  return key(cur.only) === key(inv.only ? inv.files || [] : null);
}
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
  const waiting = repAwaitOwner();

  let status;
  if (isDemo()) status = { kind: 'local', text: _t('სადემონსტრაციო ანგარიშები') };
  else if (st.busy) status = { kind: 'busy', text: _t('სინქრონიზაცია…') };
  else if (!info.online) status = hasDrive() && (solo || Drive.state.folder) ? { kind: 'warn', text: _t('Google-ში შესვლაა საჭირო') } : { kind: 'local', text: _t('მხოლოდ ამ მოწყობილობაზე') };
  else if (st.error) status = { kind: 'error', text: st.error };
  else if (!info.fileId) status = { kind: 'local', text: _t('Drive-ზე ჯერ არ არის') };
  else if (st.wait) status = { kind: 'warn', text: _t('ახალ ასლს ელოდება') };
  else if (info.dirty) status = repOnlyAwaits(waiting) ? { kind: 'warn', text: _t('მფლობელს ელოდება') } : { kind: 'dirty', text: _t('ცვლილებები იგზავნება…') };
  else status = { kind: 'ok', text: info.syncedAt ? _t('სინქრონიზებულია {when}', { when: fmtWhen(info.syncedAt) }) : _t('სინქრონიზაცია საჭიროა') };
  status.canSync = info.online && !!info.fileId && !st.busy;

  let notice = null;
  if (solo && !signedIn) notice = { tone: 'warning', text: _t('ცვლილებები ამ მოწყობილობაზე ინახება. სხვებს რომ გამოუჩნდეს, შედით Google-ით.'), action: 'rep-login', actionLabel: _t('შესვლა Google-ით') };
  else if (solo && st.noAccess) notice = { tone: 'warning', text: _t('ანგარიშების ფაილი ამ ანგარიშს არ უჩანს: ან სხვა Gmail-ით ხართ შესული, ან წვდომა მოგიხსნეს.'), action: 'rep-repick', actionLabel: _t('ფაილების მონიშვნა') };
  else if (st.wait) notice = sideNotice(st.wait);
  else if (hiddenIds.size) notice = { tone: 'warning', text: _t('ზოგი ჯგუფის ფაილი ამ მოწყობილობაზე ჯერ არ გახსნილა (მაგალითად, ახალი ჯგუფი დაემატა). Google-ის ფანჯარაში მონიშნეთ ფაილები reports….'), action: 'rep-repick', actionLabel: _t('ფაილების მონიშვნა') };
  else if (signedIn && waiting.some((g) => g.doc.members.length)) {
    const list = waiting.filter((g) => g.doc.members.length).map(repGroupName).join(', ');
    notice = { tone: 'warning', text: _t('ამ ჯგუფის ფაილი Drive-ზე ჯერ არ არის: {list}. მას კრების მფლობელის პროგრამა ქმნის. სანამ მფლობელი პროგრამას გახსნის, ამ ჯგუფის ანგარიშები მხოლოდ ამ მოწყობილობაზე ინახება.', { list }) };
  }

  const docs = groups.filter((g) => !hiddenIds.has(g.fileId)).map((g) => g.doc);
  const shown = reportsShown(groups);
  const scoped = shown !== groups;
  const own = repOwnOnly(scoped);
  const counted = repCounted(groups.filter((g) => !hiddenIds.has(g.fileId)), month);
  const sum = R.summary(counted.docs, month, counted.only);
  const names = new Map(docs.flatMap((d) => d.members.map((x) => [x.id, x.name])));
  const canEdit = reportsCanEdit();
  // ჩაბარებულებიც იმით ითვლება, რაც ამ ადამიანს უჩანს: გასწორების შუალედი რიცხვი მდივანთან არ გამოდის
  const seen = new Map(groups.filter((g) => !hiddenIds.has(g.fileId)).map((g) => [g.id, repSeenDoc(g, month)]));
  const list = shown.map((g) => {
    const hidden = hiddenIds.has(g.fileId);
    const state = R.sendState(g.doc, month);
    const fills = repFills(g.id, month);
    const sent = state === 'old' ? null : R.sentOf(g.doc, month);
    const doc = seen.get(g.id) || g.doc;
    const waits = !hidden && state === 'draft' && !fills;
    const rows = hidden
      ? []
      : R.groupMonth(doc, month, names, repByName()).map((r) => {
          const e = r.entry;
          return {
            id: r.member.id,
            name: r.member.name,
            overseer: !r.member.gone && r.member.id === doc.overseerId,
            gone: !!r.member.gone,
            filled: !!e,
            shared: e ? e.shared : null,
            hours: e ? e.hours : null,
            kind: r.kind,
            kindLabel: reportsKind(r.kind),
            studies: e && e.studies !== null ? e.studies : '',
            doneText: R.doneText(e),
            note: e ? e.note : '',
            done: R.reported(e),
          };
        });
    const pr = R.progress(doc, month, [...seen.values()]);
    const missing = new Set(pr.missing.map((x) => x.id));
    for (const r of rows) r.elsewhere = !r.done && !r.gone && !missing.has(r.id); // სხვა ჯგუფში ჩააბარა
    const overseer = solo ? null : repOverseer(g.id);
    return {
      id: g.id,
      name: repGroupName(g),
      hidden,
      rows,
      done: pr.done,
      total: pr.total,
      canEdit: canEdit && repWritable(g, month),
      // გაგზავნა: null — ძველი თვე ან ცარიელი ჯგუფი
      send:
        state === 'old' || hidden || !rows.length
          ? null
          : {
              state: state === 'draft' ? 'draft' : repEditing(g, month) ? 'edit' : 'sent',
              waits,
              bar: canEdit && (fills || state !== 'draft'),
              other: R.editedByOther(g.doc, month, repBy(g.id)), // მეორე ახლა ასწორებს
              mine: repMine(g.id),
              canClose: fills && !repMine(g.id) && g.id !== R.NO_GROUP,
              at: sent ? fmtWhen(sent.at, true) : '',
              bySec: !!sent && sent.by === 'sec',
              overseer: overseer ? overseer.name : '',
              phone: overseer ? overseer.phone || '' : '',
              changes: R.sentChanges(g.doc, month, repBy(g.id)).map(repChange),
            },
    };
  });
  const parts = list.filter((g) => g.send);
  const shut = own || month < R.SEND_FROM ? 0 : repUnopened().length; // გაუხსნელი ჯგუფიც აკლია ჯამს
  const sending = own || !(parts.length + shut) ? null : { sent: parts.filter((g) => g.send.state !== 'draft').length, total: parts.length + shut, waits: canEdit ? parts.filter((g) => g.send.waits).length : 0 };

  let access = null;
  if (scoped) access = null; // წვდომა მთელი კრების საქმეა
  else if (!solo && isDemo()) access = { ready: false, why: _t('ნამდვილ კრებაში აქ მიუთითებთ პასუხისმგებელი ძმის Gmail-ს და ის პროგრამაში მხოლოდ ამ გვერდს დაინახავს. სადემონსტრაციო ვერსიაში მოწვევა არ მუშაობს.'), canCreate: false };
  else if (!solo && hasDrive() && Drive.state.folder && Drive.state.folder.role === 'owner') {
    access = info.fileId
      ? { ready: true, link: reportsLinkFor(''), groups: groups.filter((g) => g.fileId).map((g) => ({ id: g.id, name: repGroupName(g) })), people: reportsView.people, error: reportsView.peopleError }
      : { ready: false, why: _t('მოსაწვევად ანგარიშები ჯერ Drive-ზე უნდა შეინახოს.'), canCreate: signedIn };
  }

  // ზედამხედველი თავის ჯგუფს პირდაპირ ხედავს; მდივანი სიიდან ხსნის. ფართო ეკრანზე ერთი ჯგუფი ყოველთვის ღიაა: ჯერ ის, სადაც რამე გასწორდა
  const phone = repNarrow.matches;
  const single = own && list.length === 1;
  let sel = list.find((g) => g.id === reportsView.gid) || null;
  if (single) sel = list[0];
  else if (phone) sel = sel && !(sel.send && sel.send.waits) ? sel : null;
  // მდივანი, რომელიც ზედამხედველიცაა, თავის ჯგუფს „ჩემი ჯგუფიდან“ ხსნის: „ანგარიშები“ სხვისით იწყება
  else sel = sel || list.find((g) => g.send && g.send.changes.length) || list.find((g) => own || !repMine(g.id)) || list[0] || null;
  const canSheet = canEdit && list.some((g) => g.canEdit && g.rows.length);

  return {
    sub: [ReportsStore.index.doc.congregationName || (solo ? LocalStore.meta.reports.name : state.settings.congregationName) || '', ...(scoped ? shown.map(repGroupName) : [])].filter(Boolean).join(' · '),
    scoped,
    month,
    monthLabel: R.monthLabel(month),
    canEdit,
    status,
    notice,
    sum,
    sending,
    own,
    phone,
    single,
    sel,
    left: reportsView.left,
    menu: list.length || access
      ? [
          // ტელეფონზე ცხრილი არ ეტევა: იქ თითო მაუწყებელი ცალკე ივსება
          canSheet && !phone && { action: 'rep-sheet', icon: 'grid', label: _t('ცხრილად შევსება (Excel)') },
          list.length && { action: 'rep-order', icon: 'users', label: repByName() ? _t('ძმები თავში') : _t('ანბანით დალაგება') },
          list.length && { action: 'rep-copy', icon: 'copy', label: _t('ჯამის კოპირება') },
          list.length && { action: 'rep-xlsx', icon: 'download', label: _t('ჯგუფების სია საათებით (Excel)') },
          list.length && { action: 'rep-print', icon: 'print', label: _t('ბეჭდვა') },
          access && { action: 'rep-access', icon: 'user', label: _t('ვინ ავსებს ანგარიშებს') },
        ].filter(Boolean)
      : [],
    groups: list,
    kinds: R.KINDS.map((k) => ({ value: k, label: reportsKind(k) })),
    maxStudies: R.MAX_STUDIES,
    access,
    account: solo ? { email: Drive.state.email || LocalStore.meta.user || '', signedIn, langSelect: I18N.langSelect('repLang') } : null,
  };
}

/** ჯგუფის ზედამხედველი (წევრი), თუ მითითებულია */
function repOverseer(gid) {
  const g = memberGroups().find((x) => x.id === gid);
  return g && g.overseerId ? byId(state.members, g.overseerId) : null;
}
/** ცვლილება გაგზავნილში → { name, a, b } სიტყვებით */
function repChange(c) {
  const R = Ubnebi.reports;
  if (c.part === 'note') return { name: _t('{name}, შენიშვნა', { name: c.name }), a: (c.a && c.a.note) || '—', b: (c.b && c.b.note) || '—' };
  if (c.part === 'studies') return { name: _t('{name}, შესწავლები', { name: c.name }), a: String((c.a && c.a.studies) || '—'), b: String((c.b && c.b.studies) || '—') };
  const kinds = !!c.a && !!c.b && c.a.kind !== c.b.kind;
  const say = (e) => {
    const t = R.doneText(e) || '—';
    return (e && e.hours && e.shared !== false ? _t('{n} სთ', { n: t }) : t) + (kinds ? ` (${reportsKind(e.kind)})` : '');
  };
  return { name: c.name, a: say(c.a), b: say(c.b) };
}

/** გაგზავნა: ვისაც არ ჩაუბარებია, წინასწარ ჩანს. */
async function reportsSend(gid) {
  const R = Ubnebi.reports;
  const month = reportsView.month;
  // ბოლო უჯრა შეიძლება ახლა ინახება: დაველოდოთ, თორემ ახლახან ჩაწერილი „არ ჩაუბარებიას“ სიაში მოხვდება
  await ReportsStore.refresh();
  const g = ReportsStore.groups().find((x) => x.id === gid);
  if (!g) return;
  const hidden = new Set(ReportsStore.state.needPick || []);
  const { missing } = R.progress(g.doc, month, ReportsStore.groups().filter((x) => !hidden.has(x.fileId)).map((x) => x.doc));
  if (missing.length) {
    const names = missing.slice(0, 8).map((m) => m.name).join(', ') + (missing.length > 8 ? '…' : '');
    if (!(await confirmDialog(_t('ჯერ არ ჩაუბარებია ({n}): {names}. როცა ჩააბარებს, „გასწორებით“ დაამატებთ და თავიდან გაგზავნით. მაინც გავგზავნო?', { n: missing.length, names }), { okLabel: _t('მაინც გაგზავნა') }))) return;
  }
  const r = await reportsDo(gid, (doc) => R.send(doc, month, { by: repBy(gid) }));
  if (!r.ok) return;
  if (repMine(gid)) pushNotify('reports', 'reports', gid);
  toast(repMine(gid) ? _t('ანგარიში გაიგზავნა: მდივანი დაინახავს') : _t('ჯგუფის ანგარიში გაგზავნილად ჩაითვალა'));
  reportsRepaint(true);
  reportsSyncSoon(0);
}

/** მდივანი ავსებს ზედამხედველის ნაცვლად. თუ მას უკვე დაწყებული აქვს, ჯერ გვეკითხება — ორივემ რომ არ შეავსოს. */
async function reportsFill(gids) {
  const R = Ubnebi.reports;
  const month = reportsView.month;
  const started = ReportsStore.groups()
    .filter((g) => gids.includes(g.id))
    .map((g) => ({ name: repGroupName(g), ...R.progress(g.doc, month) }))
    .filter((p) => p.done);
  if (started.length) {
    const list = started.map((p) => `${p.name} — ${p.done} / ${p.total}`).join('; ');
    if (!(await confirmDialog(_t('უკვე შევსებულია: {list}. ჯობია ჯერ ზედამხედველს დაურეკოთ. მაინც თქვენ შეავსებთ?', { list }), { okLabel: _t('მე შევავსებ') }))) return;
  }
  repFillSet(month, [...repFillIds(month), ...gids]);
  reportsRepaint(true);
}

/** ყველა ჯგუფი გვერდიგვერდ საათებით, Excel-ში. რაც ეკრანზე არ უჩანს (გაუგზავნელი, გაუხსნელი ფაილი), არც ფაილში წერია. */
async function reportsXlsx() {
  await ReportsStore.refresh(); // ახლახან ჩაწერილი უჯრაც რომ მოხვდეს
  const m = reportsModel();
  const list = m.groups
    .filter((g) => g.hidden || g.rows.length)
    .map((g) => {
      const waits = !!g.send && g.send.waits;
      return {
        name: g.name,
        noTotal: g.hidden || waits,
        note: g.hidden ? _t('ფაილი ჯერ არ გახსნილა') : waits ? _t('ჯერ არ გაუგზავნია') : '',
        rows: waits ? g.rows.filter((r) => !r.gone).map((r) => ({ name: r.name, hours: null, doneText: '' })) : g.rows,
      };
    });
  if (!list.length) return void toast(_t('ამ ჯგუფში მაუწყებელი არ არის.'), 'info');
  const part = m.sending && m.sending.sent < m.sending.total;
  const total = { title: m.own ? _t('ჯგუფის ჯამი') : _t('კრების ჯამი'), sum: m.sum, note: part ? _t('ჩათვლილია {a} ჯგუფი {b}-დან', { a: m.sending.sent, b: m.sending.total }) : '' };
  saveXlsx([Ubnebi.reports.groupsSheet(list, m.month, m.sub, total)], `${_t('ანგარიშები')} ${m.month}`);
  const missing = list.filter((g) => g.note).length;
  if (missing) toast(_t('ფაილში საათები არ უწერია {n} ჯგუფს: ჯერ არ გაუგზავნია ან ფაილი არ გახსნილა', { n: missing }), 'info');
}

function renderReports() {
  const el = $('#view-reports');
  if (!el) return;
  if (!reportsOn()) return void (el.innerHTML = '');
  navReportsMark();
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
  el.innerHTML = Views.reports.page(reportsModel());
  I18N.bindLangSelect($('#repLang', el));
}

/** „ვინ ავსებს ანგარიშებს“: მოწვევა და წვდომის მოხსნა */
function reportsAccess() {
  const { access } = reportsModel();
  if (!access) return;
  const el = openModal({ title: _t('ვინ ავსებს ანგარიშებს'), body: Views.reports.access(access) });
  const form = $('#repInviteForm', el);
  if (form) form.addEventListener('submit', (e) => (e.preventDefault(), reportsInvite(form)));
  const pick = $('#repInviteGroup', el);
  if (pick) pick.addEventListener('change', () => ($('#repLink', el).value = reportsLinkFor(pick.value)));
  if (access.ready && reportsView.people === null) reportsLoadPeople();
}
/** ღია ფანჯარაში სია ახლდება; აკრეფილი Gmail რჩება */
function reportsAccessPaint() {
  const box = $('#repPeople');
  const { access } = box ? reportsModel() : {};
  if (access) box.innerHTML = Views.reports.people(access);
}

/* ---------------- ერთი მაუწყებლის ფანჯარა ---------------- */
let repPerson = null; // { g, m } — ვისი ფანჯარაა ღია
let repTyped = null; // რაც ველში აკრიფეს და ჯერ არ შენახულა: { g, m, f, month, value }
function repPersonModel({ g, m }) {
  const model = reportsModel();
  const group = model.groups.find((x) => x.id === g);
  const i = group && group.canEdit ? group.rows.findIndex((r) => r.id === m) : -1;
  if (i < 0) return null;
  // შემდეგი, ვისაც ჯერ არ ჩაუბარებია: ამის ქვემოთ, მერე თავიდან
  const next = [...group.rows.slice(i + 1), ...group.rows.slice(0, i)].find((r) => !r.done && !r.gone && !r.elsewhere);
  return { gid: g, r: group.rows[i], kinds: model.kinds, next: next || null };
}
function repPersonOpen(g, m) {
  const p = repPersonModel({ g, m });
  if (!p) return;
  const el = openModal({
    title: p.r.name,
    body: Views.reports.person(p),
    onClose: () => {
      repPerson = null;
      repTypedSave(); // ფანჯარა ველიდან გაუსვლელად დაიხურა: აკრეფილი მაინც ინახება
    },
  });
  repPerson = { g, m };
  // მაუწყებელს ჯერ დიახ/არა სჭირდება: შენიშვნაზე ფოკუსი ტელეფონზე კლავიატურას ამოწევდა
  const first = $('[data-f="done"]', el);
  if (first) first.focus();
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (!t.dataset.f) return;
    modalTyped = false; // აქ ყველაფერი თვითონ ინახება, დახურვისას გასაფრთხილებელი არაფერია
    repTyped = { g: t.dataset.g, m: t.dataset.m, f: t.dataset.f, month: reportsView.month, value: t.value };
  });
}
function repTypedSave() {
  const t = repTyped;
  repTyped = null;
  if (t) reportsSave(t.g, t.m, { [t.f]: t.value }, t.month);
}
function repPersonPaint() {
  const box = repPerson && $('#modal-root .rep-sheet');
  if (!box) return;
  const p = repPersonModel(repPerson);
  if (!p) return closeModal(false); // ამასობაში ჩაიკეტა
  repKeepFocus(box.parentNode, () => (box.outerHTML = Views.reports.person(p)));
}

/** ერთი ველის შენახვა (change): data-g — ჯგუფი, data-m — მაუწყებელი, data-f — ველი. */
function reportsField(input) {
  const g = input.dataset.g;
  const id = input.dataset.m;
  const f = input.dataset.f;
  if (!g || !id || !f) return;
  repTyped = null;
  modalTyped = false;
  input.dataset.saved = input.value;
  reportsSave(g, id, { [f]: input.value });
}
/** body — ველები ან ფუნქცია, რომელიც მათ ახლანდელი ჩანაწერიდან ითვლის */
function reportsSave(g, id, body, month = reportsView.month) {
  // თვე ახლავე ფიქსირდება: შენახვა ასინქრონულია და ამ დროს თვის ისარზე დაჭერა ჩანაწერს სხვა თვეში ჩაწერდა
  const R = Ubnebi.reports;
  return reportsDo(g, (doc) => R.checkOpen(doc, month, repBy(g)) && R.setEntry(doc, month, id, typeof body === 'function' ? body(doc.entries.find((e) => e.month === month && e.memberId === id)) : body)).then((r) => {
    // ტიპის შეცვლისას უჯრა დიახ/არა-დან საათებზე გადადის; „იმსახურა“ შეიძლება ავტომატურად მოინიშნა
    if (r.ok) reportsRepaint(true);
  });
}

// ველიდან პირდაპირ ღილაკზე დაჭერისას ჯერ ველი ინახება: გვერდი თუ ამ დროს დაიხატა, ღილაკი თითის ქვეშ იცვლება და დაჭერა იკარგება
let repPressed = false;
let repLater = null;
// მხოლოდ ღილაკებზე: ჩამოსაშლელი სია pointerup-ს ხშირად საერთოდ არ აგზავნის და გვერდი აღარ განახლდებოდა
document.addEventListener('pointerdown', (e) => (repPressed = !!(e.target.closest && e.target.closest('#view-reports button, #view-reports a, #modal-root .rep-sheet button'))), true);
function repRelease() {
  repPressed = false;
  if (repLater === null) return;
  const force = repLater;
  repLater = null;
  reportsRepaint(force);
}
window.addEventListener('click', repRelease);
// შეხებისას click pointerup-ზე გვიან მოდის; თუ საერთოდ არ მოვიდა (თითი გაცურდა), განახლება მაინც სრულდება
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => setTimeout(repRelease, 400), true);
window.addEventListener('blur', repRelease);

/** თავიდან ხატვა ისე, რომ ფოკუსი იმავე ველზე დარჩეს და იქ უკვე აკრეფილი არ დაიკარგოს */
function repKeepFocus(root, draw) {
  const a = document.activeElement;
  const inside = a && root.contains(a) && a.dataset;
  const d = inside ? a.dataset : {};
  const q = (v) => CSS.escape(v || '');
  const key = d.m ? `[data-g="${q(d.g)}"][data-m="${q(d.m)}"][data-f="${q(d.f)}"]` : d.action ? `[data-action="${q(d.action)}"]${d.id ? `[data-id="${q(d.id)}"]` : ''}` : '';
  const input = inside && a.tagName === 'INPUT';
  const typed = input && a.value !== a.defaultValue && a.value !== d.saved ? a.value : null;
  const caret = input && a.type === 'text' ? [a.selectionStart, a.selectionEnd] : null;
  draw();
  const again = key && $(key, root);
  if (!again) return;
  if (typed !== null) again.value = typed;
  again.focus({ preventScroll: true });
  if (caret && again.tagName === 'INPUT') again.setSelectionRange(...caret);
}

/** ფონური განახლება: ველში წერისას გვერდი არ იხატება თავიდან — მხოლოდ მდგომარეობა და ჯამი. */
function reportsRepaint(force) {
  if (view !== 'reports' || !reportsView.loaded) return;
  if (repPressed) {
    repLater = repLater || !!force;
    return;
  }
  repPersonPaint();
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
  repKeepFocus(el, renderReports);
}
/** ღილაკის მოქმედების შემდეგ: დაჭერა უკვე დამთავრდა, დახატვა აღარ იცდის */
function repShow() {
  repPressed = false;
  repLater = null;
  reportsRepaint(true);
}

/* ---------------- კლავიატურა ცხრილში ----------------
   „დ“ და „ა“ პასუხობს და ქვემოთ გადადის, Delete და Backspace პასუხს ხსნის, Enter და ↑↓ მაუწყებლებს შორისაა, ←→ „დიახსა“ და „არას“ შორის. */
function repKeys(e) {
  const t = e.target;
  const tr = t.closest && t.closest('#view-reports .rep-table tr');
  if (!tr || !t.dataset.f || e.ctrlKey || e.metaKey || e.altKey) return;
  const yesNo = t.tagName === 'BUTTON';
  const f = yesNo ? 'done' : t.dataset.f;
  const move = (by) => {
    const all = $$(`[data-f="${f}"]`, tr.closest('table'));
    const to = all[all.indexOf($(`[data-f="${f}"]`, tr)) + by];
    e.preventDefault();
    if (!to) return;
    to.focus();
    if (to.select) to.select();
  };
  if (e.key === 'Enter' || e.key === 'ArrowDown') return move(e.key === 'Enter' && e.shiftKey ? -1 : 1);
  if (e.key === 'ArrowUp') return move(-1);
  if (!yesNo) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') return e.preventDefault(), $(`[data-f="${e.key === 'ArrowLeft' ? 'done' : 'done-no'}"]`, tr).focus();
  if (e.key === 'Backspace' || e.key === 'Delete') return e.preventDefault(), reportsSave(t.dataset.g, t.dataset.m, { done: '' });
  const v = e.key === 'დ' || e.code === 'KeyD' ? 'yes' : e.key === 'ა' || e.code === 'KeyA' ? 'no' : '';
  if (!v) return;
  const { g, m } = t.dataset;
  move(1);
  reportsSave(g, m, { done: v });
}
document.addEventListener('keydown', repKeys);

/* ---------------- სინქრონიზაცია ---------------- */
let reportsTimer = null;
let reportsLastSync = 0;
function reportsSyncSoon(delay = 3000) {
  clearTimeout(reportsTimer);
  reportsTimer = setTimeout(() => reportsSync(false), delay);
}

/** მფლობელმა სარჩევი პირველად შექმნა — id კრების პარამეტრებში (სხვა მოწყობილობამ და ახალმა მფლობელმა რომ იპოვოს) */
async function reportsKeepId() {
  const id = ReportsStore.index.fileId;
  if (reportsMode() || !id || LocalStore.reportsHint() === id || !Drive.state.folder || Drive.state.folder.role !== 'owner') return;
  await api('PUT', '/api/settings', { reportsFileId: id });
  await refresh();
  scheduleAutoPush(500);
}

/** მდივანი მოიწვიეს: ანგარიშების ფაილები იქმნება (თუ ჯერ არ არის) და მას ეზიარება. შეცდომაზე შემდეგი სინქრონიზაცია ისევ ცდის. */
async function reportsShareByRole() {
  try {
    await ReportsStore.refresh();
    reportsView.loaded = true;
    await ReportsStore.sync(true);
    await reportsKeepId();
    if (hasSync() && LocalStore.meta.dirty) await runSync('push');
  } catch (e) {
    toast(_t('ანგარიშები ვერ დასინქრონდა: {error}', { error: e.message }), 'error');
  }
}

async function reportsSync(manual) {
  if (!reportsOn() || isDemo() || !reportsView.loaded) return null;
  let r = null;
  try {
    r = await ReportsStore.sync(manual);
    reportsLastSync = Date.now();
    await reportsKeepId();
    if (manual && r.skipped) toast(ReportsStore.info.online ? _t('ანგარიშები Drive-ზე ჯერ არ არის') : _t('ჯერ შედით Google-ით'), 'info');
    else if (manual && r.pushed) toast(_t('ანგარიშები გაიგზავნა'));
    else if (manual && !r.pulled && !r.needPick && !r.noAccess && !r.wait && repOnlyAwaits(repAwaitOwner())) toast(_t('ახალი ჯგუფის ანგარიშები ჯერ ვერ გაიგზავნება: მის ფაილს კრების მფლობელის პროგრამა ქმნის'), 'info');
    else if (manual && !r.needPick && !r.noAccess && !r.wait) toast(r.pulled ? _t('ანგარიშები განახლდა') : _t('უკვე უახლესი ანგარიშები გაქვთ'));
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
   მოწვეულს სარჩევზე წაკითხვის უფლება ეძლევა (Google წერილს მხოლოდ ერთხელ აგზავნის), ჯგუფების ფაილებზე — ჩაწერის:
   ყველა ჯგუფზე ან მხოლოდ ერთზე (ჯგუფის ზედამხედველი). ვინ არის ყველაზე მოწვეული, სარჩევში ინახება (full). */
async function reportsLoadPeople() {
  const id = ReportsStore.info.fileId;
  if (reportsView.peopleBusy || !id || !ReportsStore.info.online) return;
  reportsView.peopleBusy = true;
  try {
    const listed = await Drive.reports.people(id);
    const groups = ReportsStore.groups().filter((g) => g.fileId);
    const has = new Map();
    for (const g of groups) has.set(g.id, new Set((await Drive.reports.people(g.fileId)).map((p) => p.id)));
    const full = ReportsStore.index.doc.full;
    reportsView.people = listed.map((p) => {
      const mine = groups.filter((g) => has.get(g.id).has(p.id));
      const all = full ? full.includes(p.id) : mine.length === groups.length;
      return { id: p.id, email: p.emailAddress || p.displayName || '', all, fileIds: mine.map((g) => g.fileId), groups: all ? _t('ყველა ჯგუფი') : mine.map(repGroupName).join(', ') || '—' };
    });
    reportsView.peopleError = '';
  } catch (e) {
    reportsView.people = [];
    reportsView.peopleError = _t('სია ვერ ჩამოვიდა: {error}', { error: e.message });
  }
  reportsView.peopleBusy = false;
  reportsAccessPaint();
}

/** სარჩევში ინახება, ვინ არის მოწვეული ყველა ჯგუფზე. ძველ სარჩევში (full არ არის) — ვისაც ახლა ყველა ფაილი აქვს. */
async function reportsSetFull(pid, on) {
  if (!pid) return;
  const cur = ReportsStore.index.doc.full || (reportsView.people || []).filter((p) => p.all).map((p) => p.id);
  await ReportsStore.setFull(on ? [...cur, pid] : cur.filter((x) => x !== pid));
}

/**
 * უფლება სარჩევზე და ჯგუფ(ებ)ის ფაილებზე + Google-ის წერილი. gid '' — ყველა ჯგუფი. text(link) — წერილის ტექსტი.
 * აბრუნებს { email, link, group, offered, mailed } — უკვე მოწვეულს წერილი მეორედ არ მიდის.
 */
async function reportsSendInvite(email, gid, text) {
  const canon = Ubnebi.domain.canonEmail;
  const member = (await Drive.members()).find((p) => canon(p.emailAddress || '') === canon(email));
  // მნახველის პროგრამაში ანგარიშების გვერდი არ არის: უფლება Drive-ზე მიეცემოდა, ის კი ვერ გახსნიდა
  if (member && !['writer', 'owner'].includes(member.role)) throw new Error(_t('{email} კრებაში მნახველია და ანგარიშებს ვერ გახსნის. ჯერ „პარამეტრებში“, წევრების სიაში პასუხისმგებლობა მიეცით.', { email }));
  await ReportsStore.refresh();
  reportsView.loaded = true;
  const file = () => ReportsStore.groups().find((g) => g.id === gid && g.fileId);
  // ფაილები, თუ ჯერ არ არის, ახლა იქმნება; ახალ მოწყობილობაზე კი სარჩევი იკითხება
  if (!ReportsStore.info.fileId || !ReportsStore.index.sig || (gid && !file())) {
    await ReportsStore.sync(true);
    await reportsKeepId();
  }
  const { fileId, fileIds } = ReportsStore.info;
  if (!fileId) throw new Error(_t('მოსაწვევად ანგარიშები ჯერ Drive-ზე უნდა შეინახოს.'));
  const fids = gid ? [file()].filter(Boolean).map((g) => g.fileId) : fileIds;
  if (!fids.length) throw new Error(_t('ჯგუფი ვერ მოიძებნა'));
  if (reportsView.people === null) await reportsLoadPeople();
  // უკვე მოწვეულს მხოლოდ ის ფაილები ემატება, რომლებიც არ აქვს
  const had = (reportsView.people || []).find((p) => canon(p.email) === canon(email));
  const carriers = await offerCarriers(email);
  for (const fid of fids) if (!had || !had.fileIds.includes(fid)) await Drive.reports.share(fid, email, 'writer', false);
  const wide = !gid || (had && had.all);
  // ვისაც ჯგუფი უკვე ჰქონდა, ბმულში ყველა მისი ჯგუფია: ახალი ბმული ძველ ჯგუფს ვერ დააკარგვინებს
  const link = wide ? reportsLinkFor('') : reportsLinkFor(null, [...new Set([...(had ? had.fileIds : []), ...fids])]);
  const perm = had ? null : await Drive.reports.share(fileId, email, 'reader', true, text(link));
  if (!gid || !had || !had.all) await reportsSetFull(had ? had.id : perm && perm.id, !gid);
  const ids = wide ? fileIds : [...new Set([...(had ? had.fileIds : []), ...fids])];
  const group = gid ? repGroupName(file()) : _t('ყველა ჯგუფი');
  // კრების წევრი ბმულს ვერ გამოიყენებს: მის პროგრამაში ჯგუფი პარამეტრებიდან ირკვევა
  if (gid && !wide && member) {
    await focusGroupsSet(email, [...Ubnebi.domain.focusGroups(Ubnebi.domain.focusOf(state.settings, email)), gid]);
    if (hasSync()) await runSync('push');
  }
  const offered = await offerSend(carriers, { to: had ? had.id : perm && perm.id, kind: 'reports', ids: [fileId, ...ids], only: !wide, label: wide ? '' : group });
  reportsSyncSoon(0);
  reportsView.people = null;
  return {
    email: String((perm && perm.emailAddress) || (had && had.email) || email).trim().toLowerCase(),
    link,
    group,
    offered,
    mailed: !had,
  };
}

/** ვის რა ჯგუფები აქვს ცალკე მოწვევით: { id, all, gids } ან null (მფლობელი). */
async function reportsPerson(email) {
  if (!ReportsStore.info.fileId) return null;
  await ReportsStore.refresh();
  reportsView.loaded = true;
  if (!ReportsStore.index.sig) await ReportsStore.sync(true);
  reportsView.people = null;
  await reportsLoadPeople();
  const canon = Ubnebi.domain.canonEmail;
  const p = (reportsView.people || []).find((x) => canon(x.email) === canon(email));
  return p ? { id: p.id, all: p.all, gids: ReportsStore.groups().filter((g) => p.fileIds.includes(g.fileId)).map((g) => g.id) } : null;
}

/** კრების წევრი — ჯგუფ(ებ)ის ზედამხედველი: სარჩევი წაკითხვით, თავისი ჯგუფების ფაილები ჩაწერით, სხვა ჯგუფებისა ეხსნება.
 *  წერილი არ იგზავნება (კრების მოწვევას თავისი აქვს). აბრუნებს ფაილების id-ებს ბმულისთვის. */
async function reportsGrantGroups(email, gids) {
  await ReportsStore.refresh();
  reportsView.loaded = true;
  const fileOf = (gid) => (ReportsStore.groups().find((g) => g.id === gid) || {}).fileId;
  if (gids.length && (!ReportsStore.info.fileId || !ReportsStore.index.sig || gids.some((gid) => !fileOf(gid)))) {
    await ReportsStore.sync(true);
    await reportsKeepId();
  }
  const { fileId } = ReportsStore.info;
  if (!fileId) {
    if (gids.length) throw new Error(_t('მოსაწვევად ანგარიშები ჯერ Drive-ზე უნდა შეინახოს.'));
    return [];
  }
  const had = await reportsPerson(email);
  if (had && had.all) return [fileId, ...ReportsStore.info.fileIds]; // ყველა ჯგუფზე მოწვეულს არაფერი აკლდება
  const have = had ? had.gids : [];
  const files = gids.map(fileOf).filter(Boolean);
  if (gids.length && !files.length) throw new Error(_t('ჯგუფი ვერ მოიძებნა'));
  for (const gid of gids) if (!have.includes(gid) && fileOf(gid)) await Drive.reports.share(fileOf(gid), email, 'writer', false);
  if (had) for (const gid of have) if (!gids.includes(gid)) await Drive.reports.revoke(fileOf(gid), had.id);
  if (!had && gids.length) {
    const perm = await Drive.reports.share(fileId, email, 'reader', false);
    await reportsSetFull(perm && perm.id, false);
  } else if (had && !gids.length) await Drive.reports.revoke(fileId, had.id);
  reportsSyncSoon(0);
  reportsView.people = null;
  return gids.length ? [fileId, ...files] : [];
}

async function reportsInvite(form) {
  const fd = new FormData(form);
  const email = String(fd.get('email') || '').trim();
  const gid = String(fd.get('group') || '');
  const btn = $('button[type=submit]', form);
  btn.disabled = true;
  try {
    await reportsSendInvite(email, gid, (link) => _t('მოგიწვიეთ მსახურების ანგარიშების შესავსებად. გახსენით ეს ბმული: {link}', { link }));
    toast(_t('{email} მოწვეულია. გაუგზავნეთ ბმულიც.', { email }));
    form.elements.email.value = '';
    btn.disabled = false;
    reportsAccessPaint();
    reportsLoadPeople();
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
  await reportsSetFull(pid, false);
  // კრების წევრი: ჯგუფის ზედამხედველად აღარ ითვლება, თორემ პროგრამა გაუხსნელ ფაილს მუდმივად შესთავაზებდა
  const email = (who && who.email) || '';
  if (email && Ubnebi.domain.focusGroups(Ubnebi.domain.focusOf(state.settings, email)).length) {
    await focusGroupsSet(email, []);
    if (hasSync()) await runSync('push');
  }
  await offerDrop(pid);
  reportsSyncSoon(0);
}

/* ---------------- შეერთება (პასუხისმგებელი, ბმულით) ---------------- */
/** საწყისი ეკრანიდან: ფაილების მონიშვნა (ერთ ფანჯარაში) და ანგარიშების ჩამოტვირთვა. აბრუნებს, გამოვიდა თუ არა. */
async function reportsJoin(inv) {
  await Drive.reports.pick([inv.id, ...(inv.files || [])]);
  if ((await Drive.reports.hidden([inv.id])).length) return false;
  // სხვა ჯგუფი უკვე გახსნილი აქვს: თუ ახლებიდან არცერთი არ მონიშნა, შეთავაზება რჩება
  const had = reportsMode() ? new Set(ReportsStore.info.fileIds) : null;
  const added = had ? (inv.files || []).filter((id) => !had.has(id)) : [];
  if (added.length && (await Drive.reports.hidden(added)).length === added.length) return false;
  await LocalStore.sync.setReports({ fileId: inv.id, name: inv.name || '', only: inv.only ? inv.files || [] : null });
  await ReportsStore.refresh();
  await ReportsStore.resetIndex();
  reportsView.loaded = true;
  await ReportsStore.sync();
  view = 'reports';
  return true;
}

async function reportsLeave() {
  // ამ მოწყობილობაზე სტენდის ცხრილიც არის: მხოლოდ ანგარიშები იხსნება, Google-ის ანგარიში რჩება
  if (standMode()) {
    if (!(await confirmDialog(_t('ანგარიშები ამ მოწყობილობიდან მოიხსნება, სტენდის ცხრილი რჩება. Drive-ზე ყველაფერი უცვლელი რჩება; დასაბრუნებლად ისევ მოწვევის ბმული გახსენით.'), { okLabel: _t('მოხსნა'), danger: true }))) return;
    await LocalStore.sync.setReports(null);
    view = 'stand';
    return render();
  }
  const ok = await confirmDialog(_t('ანგარიშები ამ მოწყობილობიდან მოიხსნება და Google-ის ანგარიშიდან გამოხვალთ. Drive-ზე ყველაფერი უცვლელი რჩება; დასაბრუნებლად ისევ მოწვევის ბმული გახსენით.'), { okLabel: _t('მოხსნა'), danger: true });
  if (!ok) return;
  if (window.Drive) Drive.reset();
  await LocalStore.wipe();
  location.reload();
}

/* ---------------- Excel-ის რეჟიმი: თვე ცხრილად, ჩასმა Excel-იდან სახელების მიხედვით ---------------- */
const repNorm = Ubnebi.reports.pasteNorm;
/** სახელის გასაღები: სიტყვები ანბანის რიგით — „ბერიძე ნინო“ = „ნინო ბერიძე“; ბოლო „ი“ თანხმოვნის შემდეგ არ ითვლება — „დავითი“ = „დავით“ */
const repNameKey = (s) =>
  repNorm(s)
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 3 && /[^აეიოუ]ი$/.test(w) ? w.slice(0, -1) : w))
    .sort()
    .join(' ');
const REP_NUM = /^\d+([.,]\d+)?$/;
// უჯრის ტექსტის გარჩევა — src/reports.js (ტესტებით)
const repParseKind = Ubnebi.reports.parseKind;
/** სათაურის უჯრა → ველი (ან null) */
function repHeaderField(t) {
  const s = repNorm(t);
  if (!s) return null;
  if (/შენიშ|note|remark|комм|прим/.test(s)) return 'note';
  if (/საათ|hour|час/.test(s)) return /იმსახ|მსახურ|share|участ/.test(s) ? 'done' : 'hours';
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
  // ყოველთვის ბოლო მონაცემი: ცხრილი ღიაა, სხვისი ცვლილება კი ამასობაში ჩამოდის
  const files = () => reportsShown(ReportsStore.groups()).filter((g) => !hidden.has(g.fileId));
  // მხოლოდ ის ჯგუფები, რომლებსაც ახლა მე ვავსებ: გაგზავნილი ჩაკეტილია, სხვისი კი ჯერ არ ჩანს
  const open = new Set(files().filter((g) => repWritable(g, month)).map((g) => g.id));
  const groupsNow = () => files().filter((g) => open.has(g.id));
  const groups = groupsNow();
  if (!groups.length && files().length) return toast(_t('ცხრილში ის ჯგუფები ჩანს, რომლებსაც თქვენ ავსებთ და ჯერ არ გაგიგზავნიათ.'), 'info');
  if (!groups.length) return toast(_t('მაუწყებლები ჯერ არ არის. ისინი „მაუწყებლების“ გვერდიდან ემატება.'), 'info');
  let groupId = reportsView.sheetGroup && groups.some((g) => g.id === reportsView.sheetGroup) ? reportsView.sheetGroup : groups.length === 1 ? groups[0].id : '';
  let sheet = null;
  let all = []; // ყველა ჯგუფის სტრიქონები: { id, gid, values }
  const orig = new Map(); // id → რა ეწერა, როცა სტრიქონი ცხრილში ჩაისვა
  const drafts = new Map(); // შეცვლილი სტრიქონები (ყველა ტაბიდან): id → უჯრები
  const clashes = new Map(); // id → რა ჩაწერა ამასობაში სხვამ
  let changes = [];
  let unread = []; // სტრიქონები, რომლებიც ვერ წაიკითხა
  let missingNote = ''; // ბოლო ჩასმიდან სიაში ვერ ნაპოვნი სახელები

  const KINDS = R.KINDS.map((k) => ({ value: k, label: reportsKind(k) }));
  const colsFor = (all) => [
    ...(all ? [{ key: 'group', label: _t('ჯგუფი'), type: 'ro' }] : []),
    { key: 'name', label: _t('მაუწყებელი'), type: 'ro' },
    { key: 'done', label: _t('იმსახურა / საათები'), type: 'text', list: 'repDoneSheet' },
    { key: 'kind', label: _t('ამ თვეში'), type: 'select', options: KINDS, parse: repParseKind },
    { key: 'studies', label: _t('შესწავლები'), type: 'num' },
    { key: 'note', label: _t('შენიშვნა'), type: 'text' },
  ];
  /** ბოლო მონაცემი ცხრილისთვის. შეცვლილ სტრიქონს საწყისი უჩერდება: შენახვისას ასე ჩანს, სხვამაც ხომ არ შეცვალა. */
  const load = () => {
    all = [];
    for (const g of groupsNow()) {
      for (const r of R.groupMonth(g.doc, month, null, repByName())) {
        const e = r.entry;
        const values = {
          group: repGroupName(g),
          name: r.member.name,
          done: R.doneText(e),
          kind: r.kind,
          studies: e && e.studies !== null ? String(e.studies) : '',
          note: e ? e.note : '',
        };
        const id = `${g.id}|${r.member.id}`;
        if (!drafts.has(id)) orig.set(id, values);
        all.push({ id, gid: g.id, values });
      }
    }
  };

  openModal({
    title: _t('ანგარიშები ცხრილად — {month}', { month: R.monthLabel(month) }),
    wide: true,
    onClose: () => sheet && sheet.destroy(),
    body: Views.reports.sheetForm(),
    onMount(el) {
      const form = $('#repSheetForm', el);
      const submit = $('#repSheetSubmit', el);
      const summary = $('#repSheetSummary', el);
      const host = $('#sheetHost', el);
      const tabsEl = $('#repSheetTabs', el);

      /** უჯრა → რაც შეინახება: მაუწყებელთან ჩაწერილი საათები მას ამ თვეში დამხმარე პიონერად აქცევს */
      const meant = (v) => {
        const d = R.parseDone(v.done, v.kind);
        return d && { shared: d.shared, hours: d.hours, kind: d.kind, studies: String(v.studies).trim(), note: String(v.note).trim() };
      };
      /** ცვლილების ან ჩასმის შემდეგ უჯრები ერთმანეთს ერგება: „კი“ → „დიახ“, მაუწყებელი + 30 → დამხმარე პიონერი */
      const settle = (tr, kindChanged) => {
        const done = $('[data-col="done"]', tr);
        const kind = $('[data-col="kind"]', tr);
        const d = R.parseDone(done.value, kind.value);
        if (!d) return;
        if (kindChanged && d.kind !== kind.value) done.value = _t('დიახ'); // მაუწყებლად გადაიყვანეს — საათები აღარ ეწერება
        else {
          done.value = R.doneText(d);
          kind.value = d.kind;
        }
      };
      host.addEventListener('change', (e) => {
        const tr = e.target.closest('tbody tr');
        if (tr && ['done', 'kind'].includes(e.target.dataset.col)) settle(tr, e.target.dataset.col === 'kind');
      });
      host.addEventListener('sheet-edit', () => {
        sheet.rows().forEach((r) => settle(r.tr, false));
        recompute();
      });

      const badNum = (v) => !!String(v.studies).trim() && !REP_NUM.test(String(v.studies).trim());
      const recompute = () => {
        sheet.rows().forEach((r, i) => {
          const m = meant(r.values);
          const changed = !m || JSON.stringify(m) !== JSON.stringify(meant(orig.get(r.id)));
          if (changed) drafts.set(r.id, r.values);
          else drafts.delete(r.id), clashes.delete(r.id);
          let status = '';
          if (!m) status = `<span class="status-pill dueSoon">${_t('დიახ, არა ან საათები')}</span>`;
          else if (badNum(r.values)) status = `<span class="status-pill dueSoon">${_t('რიცხვი არ არის')}</span>`;
          else if (clashes.has(r.id)) status = `<span class="status-pill dueSoon">${esc(_t('სხვამ ჩაწერა: {value}', { value: clashes.get(r.id) }))}</span>`;
          else if (changed) status = `<span class="status-pill available">${_t('შეიცვლება')}</span>`;
          r.tr.classList.toggle('sheet__row--changed', changed);
          sheet.setStatus(i, status);
        });
        // სხვა ტაბზე შეცვლილიც ითვლება და ინახება
        changes = [];
        unread = [];
        for (const [id, v] of drafts) {
          const m = meant(v);
          if (!m || badNum(v)) unread.push(id);
          else changes.push({ id, m, was: meant(orig.get(id)) });
        }
        summary.innerHTML = (changes.length ? `<span class="status-pill available">${_t('{n} შეიცვლება', { n: changes.length })}</span>` : '') + missingNote;
        submit.disabled = !changes.length;
        submit.innerHTML = Views.memberImport.saveLabel(changes.length);
      };

      /** ჩასმა: თუ ბლოკში სახელების სვეტია — სტრიქონები სახელით ნაწილდება (რიგი Excel-ში შეიძლება სხვა იყოს). */
      const pasteMap = (rows) => {
        const sheetRows = sheet.rows();
        const byKey = new Map();
        const twice = new Set(); // ერთნაირი სახელი სიაში ორჯერ — თავისით არ ვწერთ
        sheetRows.forEach((r, i) => {
          const k = repNameKey(r.values.name);
          if (byKey.has(k)) twice.add(k);
          else byKey.set(k, i);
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
        // სათაურის გარეშე: ძველი განლაგება (იმსახურა, ვინ, შესწავლები, საათები, შენიშვნა) თუ ახლანდელი (საათები „იმსახურა“-შია)
        const fourth = data.map((r) => String(r[nameCol + 4] || '').trim()).filter(Boolean);
        const old = rows[0].length - nameCol > 5 || (fourth.length > 0 && fourth.every((x) => REP_NUM.test(x)));
        const order = old ? ['shared', 'kind', 'studies', 'hours', 'note'] : ['done', 'kind', 'studies', 'note'];
        const fields = hasHeader ? header : rows[0].map((_, j) => (j === nameCol ? 'name' : order[j > nameCol ? j - nameCol - 1 : -1] || null));
        const placed = [];
        const missing = [];
        const ambiguous = [];
        for (const [n, r] of data.entries()) {
          const name = String(r[nameCol] || '').trim();
          if (!name) continue;
          if (twice.has(repNameKey(name))) {
            ambiguous.push(name);
            continue;
          }
          const i = byKey.get(repNameKey(name));
          if (i === undefined) {
            if (n > 0 || hasHeader) missing.push(name); // პირველი უცნობი სტრიქონი ალბათ სათაურია („N-5 ჯგუფი“)
            continue;
          }
          placed.push({ r: i, values: Ubnebi.reports.pasteRow(fields, r, sheetRows[i].values.kind) });
        }
        missingNote =
          (ambiguous.length
            ? `<span class="status-pill dueSoon" title="${esc(ambiguous.join(', '))}">${esc(_t('სიაში ორჯერაა, ხელით შეავსეთ: {names}', { names: ambiguous.join(', ') }))}</span>`
            : '') +
          (missing.length
          ? `<span class="status-pill dueSoon" title="${esc(missing.join(', '))}">${esc(_t('სიაში ვერ მოიძებნა ({n}): {names}', { n: missing.length, names: missing.slice(0, 5).join(', ') + (missing.length > 5 ? '…' : '') }))}</span>`
          : '');
        if (placed.length) toast(_t('სახელებით გადანაწილდა: {n}', { n: placed.length }));
        return placed;
      };

      const mount = () => {
        load();
        const count = (gid) => all.filter((x) => x.gid === gid).length;
        const tabs = groups.map((g) => ({ id: g.id, name: repGroupName(g), count: count(g.id) }));
        if (tabs.length > 1) tabs.unshift({ id: '', name: _t('ყველა'), count: all.length });
        tabsEl.innerHTML = Views.memberImport.groupTabs(tabs, groupId);
        if (sheet) sheet.destroy();
        $('#sheetSel', el).textContent = '';
        sheet = Sheet.mount(host, {
          cols: colsFor(!groupId),
          rows: all.filter((x) => !groupId || x.gid === groupId).map((x) => ({ id: x.id, values: { ...x.values, ...drafts.get(x.id) } })),
          fixed: true,
          status: true,
          selInfo: $('#sheetSel', el),
          pasteMap,
          onChange: recompute,
        });
        recompute();
      };
      const show = (gid) => {
        recompute(); // ამ ტაბზე შეცვლილი რჩება
        groupId = gid;
        reportsView.sheetGroup = gid;
        missingNote = '';
        mount();
      };
      tabsEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-group]');
        if (!b || b.dataset.group === groupId) return;
        show(b.dataset.group);
        $('.subtab.active', tabsEl).focus();
      });
      const focusRow = (id) => {
        const gid = id.split('|')[0];
        if (groupId && gid !== groupId) show(gid);
        sheet.focusCell(sheet.rows().findIndex((r) => r.id === id), groupId ? 1 : 2);
      };
      /** სხვისი ჩანაწერი სიტყვებით: მხოლოდ ის უჯრები, რომლებიც დაემთხვა */
      const others = (v, parts) =>
        parts.map((p) => (p === 'done' ? [v.done || '—', reportsKind(v.kind)].join(' · ') : p === 'studies' ? _t('შესწავლები: {n}', { n: v.studies || '—' }) : v.note || '—')).join(' · ');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        recompute();
        const todo = changes.slice();
        if (unread.length) {
          focusRow(unread[0]);
          return toast(_t('ჯერ გაასწორეთ მონიშნული უჯრები: {n}', { n: unread.length }), 'warning');
        }
        if (!todo.length) return;
        submit.disabled = true;
        const byGroup = new Map();
        for (const c of todo) {
          const [gid, mid] = c.id.split('|');
          if (!byGroup.has(gid)) byGroup.set(gid, []);
          byGroup.get(gid).push({ mid, ...c });
        }
        try {
          const hit = new Map(); // id → უჯრები, რომლებიც სხვამაც შეცვალა
          for (const [gid, list] of byGroup) {
            await ReportsStore.mutate(gid, (doc) => {
              R.checkOpen(doc, month, repBy(gid));
              for (const { id, mid, m, was } of list) {
                const r = R.saveRow(doc, month, mid, was, m);
                if (r.clash) hit.set(id, r.clash);
                else hit.delete(id);
              }
            });
          }
          reportsSyncSoon();
          reportsRepaint(true);
          const saved = todo.length - hit.size;
          if (!hit.size) {
            closeModal(false);
            return toast(_t('შეინახა: {n}', { n: saved }));
          }
          // დამთხვეული სტრიქონი ცხრილში რჩება: ჩემი უჯრა ისევ ჩემია, დანარჩენი — სხვისი ახალი; მეორე შენახვა ჩემსას წერს
          const mine = new Map([...hit.keys()].map((id) => [id, { v: drafts.get(id), o: orig.get(id) }]));
          drafts.clear();
          clashes.clear();
          load();
          for (const [id, { v, o }] of mine) {
            const cur = orig.get(id);
            const a = meant(o);
            const b = meant(v);
            const doneEdited = ['shared', 'hours', 'kind'].some((k) => a[k] !== b[k]);
            drafts.set(id, { done: doneEdited ? v.done : cur.done, kind: doneEdited ? v.kind : cur.kind, studies: a.studies !== b.studies ? v.studies : cur.studies, note: a.note !== b.note ? v.note : cur.note });
            clashes.set(id, others(cur, hit.get(id)));
          }
          mount();
          focusRow(mine.keys().next().value);
          toast(_t('შეინახა: {n}. {m} სტრიქონი ამასობაში სხვამაც შეცვალა: შეადარეთ და თუ თქვენი სწორია, კიდევ ერთხელ შეინახეთ.', { n: saved, m: hit.size }), 'warning');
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
    reportsView.left = null;
    repShow();
  },
  /* ჯგუფის გახსნა და სია */
  'rep-open': (gid) => {
    reportsView.back = window.scrollY;
    reportsView.gid = gid;
    reportsView.left = null;
    repShow();
    if (repNarrow.matches) window.scrollTo(0, 0);
    else if (matchMedia('(max-width: 1100px)').matches) $('#view-reports .rep-group').scrollIntoView({ block: 'start' }); // ჯგუფი სიის ქვემოთაა
  },
  'rep-back': () => {
    reportsView.gid = '';
    reportsView.left = null;
    repShow();
    window.scrollTo(0, reportsView.back);
  },
  'rep-left': (gid) => {
    const g = gid && reportsModel().groups.find((x) => x.id === gid);
    reportsView.left = g ? g.rows.filter((r) => !r.done && !r.gone && !r.elsewhere).map((r) => r.id) : null;
    repShow();
  },
  'rep-wait': (gid) => {
    const m = reportsModel();
    const g = m.groups.find((x) => x.id === gid);
    openModal({ title: g.name, body: Views.reports.wait({ id: gid, phone: g.send.phone, overseer: g.send.overseer, canEdit: m.canEdit }), onMount: (el) => el.addEventListener('click', (e) => e.target.closest('.sp-row') && closeModal(false)) });
  },
  'rep-menu': () => terrMenuModal(_t('მოქმედებები'), reportsModel().menu),
  'rep-access': () => reportsAccess(),
  /* შევსება */
  'rep-done': (key) => {
    const [g, id, v] = String(key).split('|');
    reportsSave(g, id, { done: v });
  },
  'rep-step': (key) => {
    const [g, id, d] = String(key).split('|');
    // ახლანდელი რიცხვიდან: ზედიზედ სწრაფი დაჭერები ერთმანეთს არ კარგავს
    reportsSave(g, id, (e) => ({ studies: Math.min(Ubnebi.reports.MAX_STUDIES, Math.max(0, ((e && e.studies) || 0) + Number(d))) || '' }));
  },
  'rep-kind': (key) => {
    const [g, id, kind] = String(key).split('|');
    reportsSave(g, id, { kind });
  },
  'rep-person': (key) => repPersonOpen(...String(key).split('|')),
  'rep-close': () => closeModal(true),
  'rep-goto': (id) => {
    const el = $(`#view-reports .rep-table [data-m="${CSS.escape(id)}"][data-f="done"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
  },
  'rep-sync': () => reportsSync(true),
  'rep-create': async () => {
    await reportsSync(true);
    if ($('#repAccess')) reportsAccess();
  },
  'rep-clear': async (key) => {
    const [g, id] = String(key).split('|');
    const month = reportsView.month; // ის თვე, რომელიც დადასტურების ფანჯრის გახსნისას ჩანდა
    // ეს ღილაკი მაუწყებლის ფანჯარაშია: დადასტურება მას ცვლის, მერე ისევ იხსნება
    if (await confirmDialog(_t('ამ თვის ჩანაწერი გასუფთავდება. გავაგრძელო?'), { okLabel: _t('გასუფთავება'), danger: true })) {
      const r = await reportsDo(g, (doc) => Ubnebi.reports.checkOpen(doc, month, repBy(g)) && Ubnebi.reports.clearEntry(doc, month, id));
      if (r.ok) reportsRepaint(true);
    }
    repPersonOpen(g, id);
  },
  'rep-send': (gid) => reportsSend(gid),
  'rep-edit': async (gid) => {
    const month = reportsView.month;
    const by = repBy(gid);
    const g = ReportsStore.groups().find((x) => x.id === gid);
    const other = g && Ubnebi.reports.editedByOther(g.doc, month, by);
    if (other) {
      const text = other === 'sec' ? _t('ამ ანგარიშს ახლა მდივანი ასწორებს. ჯობია ჯერ დაურეკოთ. მაინც თქვენ გაასწორებთ?') : _t('ამ ანგარიშს ახლა ზედამხედველი ასწორებს. ჯობია ჯერ დაურეკოთ. მაინც თქვენ გაასწორებთ?');
      if (!(await confirmDialog(text, { okLabel: _t('მე გავასწორებ') }))) return;
    }
    const r = await reportsDo(gid, (doc) => Ubnebi.reports.startEdit(doc, month, { by }));
    if (!r.ok) return;
    if (!repFills(gid, month)) repFillSet(month, [...repFillIds(month), gid]);
    reportsRepaint(true);
    reportsSyncSoon(0); // მეორემ მალე უნდა დაინახოს, რომ სწორდება
  },
  'rep-cancel': async (gid) => {
    const month = reportsView.month;
    if (!(await confirmDialog(_t('თქვენი შესწორებები წაიშლება და დარჩება ის, რაც უკვე გაგზავნილია. გავაგრძელო?'), { okLabel: _t('შესწორებების გაუქმება'), danger: true }))) return;
    const r = await reportsDo(gid, (doc) => Ubnebi.reports.cancelEdit(doc, month));
    if (r.ok) reportsRepaint(true);
  },
  'rep-seen': async (gid) => {
    const month = reportsView.month;
    const r = await reportsDo(gid, (doc) => Ubnebi.reports.markSeen(doc, month, repBy(gid)));
    if (r.ok) reportsRepaint(true);
  },
  'rep-fill': (gid) => reportsFill([gid]),
  'rep-fill-all': () => reportsFill(reportsModel().groups.filter((g) => g.send && g.send.waits).map((g) => g.id)),
  'rep-unfill': (gid) => {
    const month = reportsView.month;
    repFillSet(month, repFillIds(month).filter((x) => x !== gid));
    reportsRepaint(true);
  },
  'rep-print': () => window.print(),
  'rep-xlsx': () => reportsXlsx(),
  'rep-sheet': () => reportsSheetForm(),
  'rep-copy': () => {
    const hidden = new Set(ReportsStore.state.needPick || []);
    const { docs, only } = repCounted(ReportsStore.groups().filter((g) => !hidden.has(g.fileId)), reportsView.month);
    const m = reportsModel();
    const part = m.sending && m.sending.sent < m.sending.total ? `\n${_t('გაგზავნილია {a} ჯგუფი {b}-დან', { a: m.sending.sent, b: m.sending.total })}` : '';
    reportsCopy(Ubnebi.reports.summaryText(docs, reportsView.month, m.sub, only) + part, _t('ტექსტი დაკოპირდა'));
  },
  'rep-copy-link': () => reportsCopy($('#repLink').value, _t('ბმული დაკოპირდა')),
  'rep-person-link': (pid) => {
    const p = (reportsView.people || []).find((x) => x.id === pid);
    if (p) reportsCopy(p.all ? reportsLinkFor('') : reportsLinkFor(null, p.fileIds), _t('ბმული დაკოპირდა'));
  },
  'rep-revoke': async (pid) => {
    if (!(await confirmDialog(_t('ამ ადამიანს ანგარიშებზე წვდომა მოეხსნება. გავაგრძელო?'), { okLabel: _t('მოხსნა'), danger: true }))) return reportsAccess();
    try {
      await reportsRevoke(pid);
      toast(_t('წვდომა მოიხსნა'));
    } catch (e) {
      toast(e.message, 'error');
    }
    reportsView.people = null;
    reportsAccess();
  },
  'rep-repick': async () => {
    try {
      const st = ReportsStore.state;
      const ids = st.noAccess ? [ReportsStore.info.fileId, ...ReportsStore.info.fileIds] : st.needPick;
      if (await Drive.reports.pick(ids)) {
        reportsView.loaded = true;
        await reportsSync(true);
        // ჯგუფის ფაილი სარჩევიდან ირკვევა: თუ ისიც მოსანიშნია, ფანჯარა ერთხელ კიდევ იხსნება
        const more = ReportsStore.state.needPick.filter((id) => !ids.includes(id));
        if (more.length && (await Drive.reports.pick(more))) await reportsSync(true);
      } else toast(_t('ფაილები არ მონიშნულა'), 'info');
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
  'rep-order': () => {
    try {
      if (repByName()) localStorage.removeItem(REP_ORDER_KEY);
      else localStorage.setItem(REP_ORDER_KEY, 'name');
    } catch (e) {
      /* რიგი ნაგულისხმევი რჩება */
    }
    renderReports();
  },
};

/** ველების შენახვა — ერთი მსმენელი მთელ გვერდზე. */
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest('#view-reports, #modal-root .rep-sheet') && t.dataset && t.dataset.f) reportsField(t);
});
/** გვერდზე დაბრუნებისას — უახლესი ანგარიშები. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !reportsOn() || !reportsView.loaded) return;
  if ((view === 'reports' || reportsMode()) && Date.now() - reportsLastSync > 30000) reportsSync(false);
});
if (window.ReportsStore) ReportsStore.onChange(() => reportsRepaint(false));
