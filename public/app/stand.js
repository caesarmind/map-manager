'use strict';
/* უბნების მენეჯერი — სტენდის ცხრილი: გვერდი, ფორმები, გაგზავნა, მოწვევა, სინქრონიზაცია.
 *
 * მონაცემები: StandStore (stand-store.js), წესები: Ubnebi.stand (src/stand.js), Drive: Drive.stand.
 * სტენდის რეჟიმი (standMode) — პასუხისმგებლის მოწყობილობა: მხოლოდ ეს გვერდი ჩანს. */

const standMode = () => !SERVER_MODE && !!window.LocalStore && !!LocalStore.meta.stand;
/** ეს გვერდი ამ მომხმარებელს უჩანს? (სერვერის რეჟიმში — არა) */
const standOn = () => !SERVER_MODE && !!window.StandStore && (standMode() || (can('stand') && !isViewer()));
const standView = {
  range: null, // ნაჩვენები პერიოდი { from, to }; იხ. standRange()
  mode: '',
  // ჩანართი (list | send | set), კვირის დღის ფილტრი (ტელეფონი), მხოლოდ შეუვსებელი, გასული დღეები
  tab: 'list',
  wd: 0,
  only: false,
  past: false,
  q: '', // „გაგზავნა“: ძებნა და დალაგება
  sort: '',
  unlocked: '', // პერიოდი, რომელზეც „რედაქტირება“ დააჭირეს (იხ. standLock)
  tried: '', // პერიოდი, რომელიც უკვე ავტომატურად განაწილდა (რაც დარჩა, ხელით ივსება)
  fitKey: '',
  fit: null,
  loaded: false,
  people: null,
  peopleBusy: false,
  peopleError: '',
  // პერიოდის პირველი დღის წელი და თვე (კალენდარული თვის რეჟიმში — სწორედ ის თვე)
  get year() {
    return Number(standRange().from.slice(0, 4));
  },
  get month() {
    return Number(standRange().from.slice(5, 7));
  },
};

/** ნაჩვენები პერიოდი. წესების შეცვლისას (თვე ↔ კვირები, დაწყების თარიღი) თავიდან ითვლება — დღევანდელი დღის გარშემო, თუ ის ჩანდა. */
function standRange() {
  const rules = (StandStore.doc && StandStore.doc.rules) || {};
  const mode = `${rules.period || 0}|${rules.anchor || ''}`;
  if (!standView.range || standView.mode !== mode) {
    const today = Ubnebi.dates.localDate();
    const old = standView.range;
    standView.range = Ubnebi.stand.periodRange(rules, old && !(today >= old.from && today <= old.to) ? old.from : today);
    standView.mode = mode;
  }
  return standView.range;
}
const STAND_ID_RE = /^[\w-]{1,200}$/;

const standLink = (id, name) => {
  const q = new URLSearchParams({ stand: id });
  if (name) q.set('n', name);
  return `${location.origin + location.pathname}?${q}`;
};

/** მთავარ პროგრამაში, კრებასთან დაკავშირებული, მაგრამ ფაილი ჯერ არ არსებობს და შემქმნელი (მფლობელი) მე არ ვარ */
function standWaitsOwner() {
  if (standMode() || isDemo() || !hasDrive() || !Drive.state.folder) return false;
  return Drive.state.folder.role !== 'owner' && !StandStore.info.fileId;
}
const standCanEdit = () => standOn() && !StandStore.state.needPick && !StandStore.state.noAccess && !sideLocked(StandStore) && !standWaitsOwner();

const standIsMe = (email) => Ubnebi.domain.canonEmail(email) === Ubnebi.domain.canonEmail(focusEmail());
/** სტენდი თვითონ აბარია: მხოლოდ სტენდის უფლება აქვს, ან „ჩემს საქმეში“ სტენდი მონიშნა. */
const standIsMine = () => !focusWide() || focusIds().includes('stand');
/** ადმინისტრატორმა სხვისი ცხრილი გახსნა: თავიდან მხოლოდ სანახავია, რომ შემთხვევით არაფერი შეიცვალოს. აბრუნებს შემდგენელს ან ''.
 *  ეს ეკრანის დაცვაა და არა უფლება (standCanEdit): ღია ფანჯრის შენახვას შუა გზაზე არ აჩერებს. */
function standLock(range = standRange()) {
  if (standIsMine() || standView.unlocked === range.from) return '';
  return Ubnebi.stand.authors(StandStore.doc, range, standIsMe).other;
}

/** ხანგრძლივობა წუთებში → „1 სთ“, „1,5 სთ“, „30 წთ“ */
const standLen = (min) => (min % 60 === 0 ? _t('{n} სთ', { n: min / 60 }) : min > 60 ? _t('{n} სთ', { n: String(min / 60).replace('.', ',') }) : _t('{n} წთ', { n: min }));
const standWho = (who) => (who === 'pioneers' ? _t('მხოლოდ პიონერები') : _t('ყველა მაუწყებელი'));
/** რატომ არ ერგება მაუწყებელი ცვლას (Ubnebi.stand.whyNot-ის კოდი → ტექსტი) */
const standWhy = (code) =>
  ({ inactive: _t('სტენდზე არ დგას'), pioneer: _t('პიონერი არ არის'), group: _t('ჯგუფის შეხვედრა აქვს'), busy: _t('ამ დროს დაკავებულია') })[code] || '';

/** Ubnebi.stand.columns → იერსახის მოდელი (სათაურები, ფერი, გაფრთხილებები). clash — Set('slotId|memberId'); byOf(ცვლა) → ვინ შეცვალა, თუ საჩვენებელია. */
function standCols(doc, columns, clash, byOf) {
  const S = Ubnebi.stand;
  const memberOf = new Map(doc.members.map((m) => [m.id, m]));
  return columns.map((col) => {
    // ადგილები სვეტში ერთნაირია — ყველა დღის ცხრილი ერთმანეთს უსწორდება, როგორც Excel-ში
    const seats = Math.max(1, ...col.days.flatMap((d) => d.slots.map((s) => Math.max(s.count, s.memberIds.length))));
    return {
      weekday: col.weekday,
      days: col.days.map((d) => ({
        date: d.date,
        title: S.dayTitle(d.date),
        seats,
        pioneers: d.slots.every((s) => s.who === 'pioneers'),
        slots: d.slots.map((s) => ({
          id: s.id,
          from: s.from,
          to: s.to,
          time: `${s.from} - ${s.to}`,
          pioneers: s.who === 'pioneers',
          count: s.count,
          names: s.memberIds.map((id) => {
            const m = memberOf.get(id);
            const why = m && clash ? S.whyNot(doc, s, m) : '';
            return { name: m ? m.name : _t('(სიაში აღარ არის)'), gender: m ? m.gender : '', clash: !!clash && clash.has(`${s.id}|${id}`), warn: why && why !== 'busy' ? standWhy(why) : '' };
          }),
          notes: s.notes,
          by: byOf ? byOf(s) : '',
        })),
      })),
    };
  });
}

/** ვიწრო ეკრანი: სვეტების ნაცვლად ტელეფონის გვერდი (Views.stand.phone), „გაგზავნის“ ჩანართის გარეშე */
const standNarrow = matchMedia('(max-width: 640px)');
standNarrow.addEventListener('change', () => renderStandIfOpen());

/** ჩანართი, დღეები და შემდეგი ნაბიჯი; m — standModel-ის საერთო ნაწილი. */
function standList(m, range) {
  const S = Ubnebi.stand;
  const doc = StandStore.doc;
  const today = Ubnebi.dates.localDate();
  const over = range.to < today; // მთელი პერიოდი გასულია — დასამალი აღარაფერია
  const all = m.cols.flatMap((c) => c.days.map((d) => ({ ...d, weekday: c.weekday }))).sort((a, b) => a.date.localeCompare(b.date));
  const wds = [...new Set(all.map((d) => d.weekday))].sort((a, b) => a - b);
  const wd = standNarrow.matches && wds.includes(standView.wd) ? standView.wd : 0;
  const only = standView.only && m.shortCount > 0;
  const shortIds = only ? new Set(S.aheadSlots(doc, range, null, { today }).filter((s) => S.isShort(doc, s, today)).map((s) => s.id)) : null;
  const shown = all
    .filter((d) => !wd || d.weekday === wd)
    .map((d) => ({ ...d, today: d.date === today, past: d.date < today, slots: only ? d.slots.filter((s) => shortIds.has(s.id)) : d.slots }))
    .filter((d) => d.slots.length);
  const past = over ? 0 : shown.filter((d) => d.date < today).length;

  let kind = '';
  if (m.canEdit && !over) {
    const appr = m.appr.state;
    if (!m.ahead.total) kind = m.pattern.length ? 'fill' : 'pattern';
    else if (appr === 'ok') kind = 'next';
    else if (m.shortCount && standView.tried !== range.from) kind = 'auto';
    else kind = { none: 'approve', changed: 'changed' }[appr] || 'auto';
  }
  const empty = !m.slotCount
    ? m.pattern.length || !m.canEdit
      ? _t('ამ პერიოდში ცვლები ჯერ არ არის.')
      : _t('ჯერ შეავსეთ კვირის განრიგი: რომელ დღეს და რომელ საათებში დგას სტენდი.')
    : !m.ahead.total
      ? _t('დარჩენილ დღეებში ცვლები აღარ არის.')
      : only
        ? _t('აქ ყველა ცვლა შევსებულია.')
        : _t('ამ პერიოდში ეს დღე უკვე გასულია.');
  return {
    tab: standNarrow.matches && standView.tab === 'send' ? 'list' : standView.tab,
    wd,
    wds: wds.map((w) => ({ id: w, label: S.dayName(w, wds.length > 2) })),
    days: shown.filter((d) => over || standView.past || d.date >= today),
    past,
    pastOpen: standView.past,
    only,
    empty,
    next: S.rangeTitle(S.shiftRange(doc.rules, range, 1)),
    foot: { kind, short: m.shortCount, again: m.ahead.filled > 0, by: m.appr.by, apprId: m.appr.id, seeId: m.appr.seeId },
  };
}

function standModel() {
  const S = Ubnebi.stand;
  const doc = StandStore.doc;
  const info = StandStore.info;
  const st = StandStore.state;
  const range = standRange();
  const list = S.monthSlots(doc, range);
  const clash = new Set(S.clashes(doc, range).flatMap((c) => [`${c.a}|${c.memberId}`, `${c.b}|${c.memberId}`]));
  const lockBy = standCanEdit() ? standLock(range) : '';
  const who = S.authors(doc, range, standIsMe);
  // ცვლასთან სხვისი სახელი მხოლოდ მაშინ ჩანს, როცა გამონაკლისია: მთელი ცხრილი თუ ერთი ადამიანისაა, ზედა ხაზიც საკმარისია
  const usual = standIsMine() ? who.single : who.other;
  const byOf = (s) => (standCanEdit() && s.by && s.by !== usual && !standIsMe(s.by) ? _t('შეცვალა: {name} · {when}', { name: personName(s.by), when: fmtWhen(s.updatedAt) }) : '');
  const cols = standCols(doc, S.columns(doc, range), clash, byOf);
  const counts = S.memberCounts(doc, range);
  const ios = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const people = doc.members
    .filter((m) => counts.has(m.id))
    .map((m) => ({ id: m.id, name: m.name, gender: m.gender, when: standSlotList(list.filter((s) => s.memberIds.includes(m.id))), phone: m.phone, intl: phoneIntl(m.phone), count: counts.get(m.id), text: S.memberText(doc, m.id, range), ios }))
    .sort((a, b) => (standView.sort === 'n' ? b.count - a.count : 0) || a.name.localeCompare(b.name));

  const solo = standMode();
  const missing = S.gaps(doc);
  const signedIn = hasDrive() && Drive.signedIn();
  let status;
  if (isDemo()) status = { kind: 'local', text: _t('სადემონსტრაციო ცხრილი') };
  else if (st.busy) status = { kind: 'busy', text: _t('სინქრონიზაცია…') };
  else if (!info.online) status = hasDrive() && (solo || Drive.state.folder) ? { kind: 'warn', text: _t('Google-ში შესვლაა საჭირო') } : { kind: 'local', text: _t('მხოლოდ ამ მოწყობილობაზე') };
  else if (st.error) status = { kind: 'error', text: st.error };
  else if (!info.fileId) status = { kind: 'local', text: _t('Drive-ზე ჯერ არ არის') };
  else if (st.wait) status = { kind: 'warn', text: _t('ახალ ასლს ელოდება') };
  else if (info.dirty) status = { kind: 'dirty', text: _t('ცვლილებები იგზავნება…') };
  else status = { kind: 'ok', text: info.syncedAt ? _t('სინქრონიზებულია {when}', { when: fmtWhen(info.syncedAt) }) : _t('სინქრონიზაცია საჭიროა') };
  status.canSync = info.online && !!info.fileId && !st.busy;

  let notice = null;
  if (solo && !signedIn) notice = { tone: 'warning', text: _t('ცვლილებები ამ მოწყობილობაზე ინახება. სხვებს რომ გამოუჩნდეს, შედით Google-ით.'), action: 'stand-login', actionLabel: _t('შესვლა Google-ით') };
  else if (solo && st.noAccess) notice = { tone: 'warning', text: _t('ცხრილის ფაილი ამ ანგარიშს არ უჩანს: ან სხვა Gmail-ით ხართ შესული, ან წვდომა მოგიხსნეს.'), action: 'stand-repick', actionLabel: _t('ფაილის მონიშვნა') };
  else if (!solo && st.needPick) notice = { tone: 'warning', text: _t('სტენდის ცხრილი Drive-ზე არის, მაგრამ ამ მოწყობილობაზე ჯერ არ გახსნილა. Google-ის ფანჯარაში მონიშნეთ ფაილი stand.json.'), action: 'stand-repick', actionLabel: _t('ფაილის მონიშვნა') };
  else if (st.wait) notice = sideNotice(st.wait);
  else if (standWaitsOwner()) notice = { tone: 'info', text: _t('კრების მფლობელს სტენდის ცხრილი ჯერ არ შეუნახავს Drive-ზე. როგორც კი შეინახავს, აქ გამოჩნდება.') };

  let access = null;
  if (!solo && isDemo()) access = { ready: false, why: _t('ნამდვილ კრებაში აქ მიუთითებთ პასუხისმგებლის Gmail-ს და ის პროგრამაში მხოლოდ ამ გვერდს დაინახავს. სადემონსტრაციო ვერსიაში მოწვევა არ მუშაობს.'), canCreate: false };
  else if (!solo && hasDrive() && Drive.state.folder && Drive.state.folder.role === 'owner') {
    access = info.fileId
      ? { ready: true, link: standLink(info.fileId, state.settings.congregationName), people: standView.people, error: standView.peopleError }
      : { ready: false, why: _t('მოსაწვევად ცხრილი ჯერ Drive-ზე უნდა შეინახოს.'), canCreate: signedIn };
  }

  const today = Ubnebi.dates.localDate();
  const ahead = S.aheadSlots(doc, range, null, { today });
  const filled = ahead.filter((s) => s.memberIds.length).length;
  const canEdit = standCanEdit() && !lockBy;
  // დამტკიცებაზე მხოლოდ შემდგენელს ვეუბნებით, და მაშინ, როცა ვინმე უკვე წერია
  const written = list.some((s) => s.memberIds.length);
  const apprNow = standCanEdit() ? S.approvedStatus(doc, range) : { state: '' };
  const appr = {
    state: written ? apprNow.state : '',
    id: apprNow.item ? `stand|${apprNow.item.id}` : '',
    by: apprNow.item ? [fmtWhen(apprNow.item.at, true), apprNow.item.by ? personName(apprNow.item.by) : ''].filter(Boolean).join(' · ') : '',
  };
  appr.seeId = appr.id; // „ცხრილები“ სტენდის პასუხისმგებელსაც უჩანს
  // აქ ყველაფერი წაიშალა, დამტკიცებული ასლი კი სხვებს ისევ უჩანს
  if (!notice && canEdit && appr.id && !written) notice = { tone: 'info', text: _t('ამ პერიოდის დამტკიცებული ცხრილი სხვებს ისევ უჩანთ.'), action: 'appr-del', id: appr.id, actionLabel: _t('დამტკიცების გაუქმება') };
  const m = {
    title: _t('სტენდის ცხრილი'),
    monthLabel: S.rangeTitle(range),
    period: doc.rules.period,
    periodLabel: doc.rules.period ? _t('{n} კვირა', { n: doc.rules.period }) : _t('კალენდარული თვე'),
    periods: S.PERIODS.map((p) => ({ value: p, label: p ? _t('{n} კვირა', { n: p }) : _t('კალენდარული თვე') })),
    start: range.from,
    canEdit,
    appr,
    send: { warn: appr.state === 'ok' ? '' : appr.state, q: standView.q, sort: standView.sort },
    status,
    notice,
    lock: lockBy
      ? {
          tone: 'info',
          text: `${_t('ცხრილს ადგენს: {name}.', { name: personName(lockBy) })} ${{ ok: _t('დამტკიცებულია.'), changed: _t('დამტკიცების შემდეგ შეიცვალა და ახალი ვარიანტი ჯერ არ არის დამტკიცებული.') }[apprNow.state] || _t('მუშავდება, ჯერ არ არის დამტკიცებული.')}`,
          action: 'stand-edit',
          actionLabel: _t('რედაქტირება'),
        }
      : null,
    last: standCanEdit() && who.last && !standIsMe(who.last.by) ? _t('ბოლოს შეცვალა: {name} · {when}', { name: personName(who.last.by), when: fmtWhen(who.last.at) }) : '',
    cols,
    slotCount: list.length,
    emptyCount: list.filter((s) => !s.memberIds.length).length,
    // გასული დღე აღარ ივსება: შეუვსებლად მხოლოდ დარჩენილი დღეები ითვლება
    shortCount: ahead.filter((s) => S.isShort(doc, s, today)).length,
    ahead: { total: ahead.length, filled, empty: ahead.length - filled },
    pattern: S.live(doc.pattern)
      .sort((a, b) => a.weekday - b.weekday || a.from.localeCompare(b.from))
      .map((p) => ({
        id: p.id,
        day: S.dayName(p.weekday),
        time: `${p.from}–${p.to}`,
        meta: [_t('ცვლა {len}', { len: standLen(p.len) }), _t('{n} ადამიანი', { n: p.count }), standWho(p.who)].join(' · '),
      })),
    rules: {
      gap: doc.rules.gap,
      gaps: S.GAPS.map((g) => ({ value: g, label: g ? _t('{len} ადრე ან გვიან რომ იწყება, არ ჩაისვას', { len: standLen(g) }) : _t('არ გაითვალისწინოს') })),
      mixed: doc.rules.mixed,
      mixes: S.MIXED.map((n) => ({ value: n, label: n > 0 ? _t('ცვლების დაახლოებით {n}% შერეული, {m}% ცალ-ცალკე', { n, m: 100 - n }) : n ? _t('როგორც მოხვდება') : _t('არ შედგეს: ძმები ძმებთან, დები დებთან') })),
      groups: doc.groups.length,
      noGroup: missing.noGroup.map((x) => x.name),
      noGender: missing.noGender.map((x) => x.name),
      twice: missing.twice.map((x) => ({ name: x.name, count: x.members.length, groups: x.groups })),
      solo,
    },
    people,
    access,
    account: solo ? { email: Drive.state.email || LocalStore.meta.user || '', signedIn, langSelect: I18N.langSelect('standLang') } : null,
  };
  m.list = standList(m, range);
  m.menu = standMenuItems(m);
  return m;
}

function renderStand() {
  const el = $('#view-stand');
  if (!el) return;
  if (!standOn()) return void (el.innerHTML = '');
  if (!standView.loaded) {
    el.innerHTML = `<p class="empty">${_t('იტვირთება…')}</p>`;
    StandStore.refresh()
      .then(() => {
        standView.loaded = true;
        if (view === 'stand') renderStand();
        standSyncSoon(0);
      })
      .catch((e) => toast(e.message, 'error'));
    return;
  }
  const m = standModel();
  el.innerHTML = standNarrow.matches ? Views.stand.phone(m) : Views.stand.page(m);
  I18N.bindLangSelect($('#standLang', el));
  const form = $('#standInviteForm', el);
  if (form) form.addEventListener('submit', (e) => (e.preventDefault(), standInvite(form)));
  const gap = $('#standGap', el);
  if (gap) gap.addEventListener('change', () => standDo((doc) => Ubnebi.stand.setRules(doc, { gap: Number(gap.value) })));
  const per = $('#standPeriod', el);
  if (per)
    per.addEventListener('change', () => {
      const S = Ubnebi.stand;
      const period = Number(per.value);
      const r = standRange();
      const today = Ubnebi.dates.localDate();
      const ref = today >= r.from && today <= r.to ? today : r.from;
      // პირველად — პერიოდი იმ კვირის ორშაბათიდან იწყება; მერე დაწყების თარიღი ხელით იცვლება
      standDo((doc) => S.setRules(doc, { period, anchor: doc.rules.anchor || S.addDays(ref, 1 - S.weekdayOf(ref)) }));
    });
  const start = $('#standStart', el);
  if (start)
    start.addEventListener('change', () => {
      if (!start.value) return;
      standView.range = { from: start.value, to: start.value };
      standDo((doc) => Ubnebi.stand.setRules(doc, { anchor: start.value }));
    });
  standFitCheck(m);
  standPeopleFind(el);
  const mix = $('#standMixed', el);
  if (mix) mix.addEventListener('change', () => standDo((doc) => Ubnebi.stand.setRules(doc, { mixed: Number(mix.value) })));
  if (m.access && m.access.ready && standView.people === null) standLoadPeople();
}

/** „გაგზავნა“: ძებნა სიას ფილტრავს თავიდან დახატვის გარეშე, რომ ველში კურსორი არ დაიკარგოს */
function standPeopleFind(el) {
  const find = $('#standFindPerson', el);
  if (!find) return;
  const rows = $$('#standPeople .sd-person', el);
  const show = () => {
    const q = standView.q.trim().toLowerCase();
    rows.forEach((r) => (r.hidden = !!q && !r.dataset.name.includes(q)));
    $('#standNobody', el).hidden = rows.some((r) => !r.hidden);
  };
  find.addEventListener('input', () => ((standView.q = find.value), show()));
  show();
  const sort = $('#standSort', el);
  sort.addEventListener('change', () => ((standView.sort = sort.value), renderStand()));
}

/** ფონური განახლება: ღია მენიუს ან შევსებულ ველს არ ვშლით — მაშინ მხოლოდ მდგომარეობის ტექსტი იცვლება. */
function standRepaint() {
  if (view !== 'stand' || !standView.loaded) return;
  const el = $('#view-stand');
  const typing = el.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
  if ($('details[open]', el) || typing) {
    const s = $('#standStatus', el);
    if (s) s.textContent = standModel().status.text;
    return;
  }
  renderStand();
}

/* ---------------- სინქრონიზაცია ---------------- */
let standTimer = null;
let standLastSync = 0;
function standSyncSoon(delay = 3000) {
  clearTimeout(standTimer);
  standTimer = setTimeout(() => standSync(false), delay);
}

/** მფლობელი: ფაილი Drive-ზე კრებასთან ერთად იქმნება (ცარიელიც), რომ მოწვევის ბმულში მოხვდეს და მოწვეულმა დანარჩენ
 *  ფაილებთან ერთად მონიშნოს; id კრების პარამეტრებში იწერება. ერთდროული გამოძახება მეორე ფაილს არ ქმნის. */
let standCreating = null;
function standEnsureFile() {
  if (standMode() || !StandStore.info.online || StandStore.info.fileId) return null;
  if (!Drive.state.folder || Drive.state.folder.role !== 'owner') return null;
  if (!standCreating)
    standCreating = (async () => {
      const id = await StandStore.createFile();
      await api('PUT', '/api/settings', { standFileId: id });
      await refresh();
      scheduleAutoPush(500);
    })().finally(() => (standCreating = null));
  return standCreating;
}

/** ფაილი Drive-ზე არის, კრების პარამეტრებში კი მისი id არ წერია: შექმნა შუაში გაწყდა, ან ძველი ასლი აღდგა. მფლობელის
    პროგრამა მას თავიდან წერს, თორემ სხვა მოწყობილობებზე სტენდი სამუდამოდ „მფლობელს ელოდება“ (შდრ. reportsKeepId). */
async function standKeepId() {
  const id = StandStore.info.fileId;
  if (standMode() || !id || LocalStore.standHint() || standCreating) return;
  if (!hasDrive() || !Drive.state.folder || Drive.state.folder.role !== 'owner') return;
  await api('PUT', '/api/settings', { standFileId: id });
  await refresh();
  scheduleAutoPush(500);
}

/** ცვლების მოკლე ჩამონათვალი: „5.01 10:00, 7.01 12:00 …“ */
const standSlotList = (slots) => slots.slice(0, 5).map((s) => `${s.date.slice(8, 10)}.${s.date.slice(5, 7)} ${s.from}`).join(', ') + (slots.length > 5 ? ' …' : '');

/** მაუწყებლის მომავალი ცვლები სტენდის ცხრილიდან (თუ ამ მოწყობილობას ცხრილი აქვს). */
async function standUpcoming(memberId) {
  if (!window.StandStore) return [];
  await StandStore.ready;
  return Ubnebi.stand.upcoming(StandStore.doc, memberId, Ubnebi.dates.localDate());
}

async function standSync(manual) {
  if (!standOn() || isDemo() || !standView.loaded) return null;
  let r = null;
  try {
    await standEnsureFile();
    r = await StandStore.sync();
    standLastSync = Date.now();
    await standKeepId();
    if (r.pushed && typeof reportsAfterMainSync === 'function') reportsAfterMainSync(); // დამტკიცებული ცხრილის ასლი იქაც წერია
    if (r.crowded) toast(_t('ერთ ცვლაში ორმა ერთდროულად ჩაწერა და ადგილებზე მეტი ადამიანი გამოვიდა: {list}. შეამოწმეთ.', { list: standSlotList(r.crowded.map((id) => Ubnebi.stand.byId(StandStore.doc.slots, id)).filter(Boolean)) }), 'error');
    if (manual && r.skipped) toast(StandStore.info.online ? _t('ცხრილი Drive-ზე ჯერ არ არის') : _t('ჯერ შედით Google-ით'), 'info');
    else if (manual && r.pushed) toast(_t('ცხრილი გაიგზავნა'));
    else if (manual && !r.needPick && !r.noAccess && !r.wait) toast(r.pulled ? _t('ცხრილი განახლდა') : _t('უკვე უახლესი ცხრილი გაქვთ'));
  } catch (e) {
    if (manual) toast(_t('სტენდის ცხრილი ვერ დასინქრონდა: {error}', { error: e.message }), 'error');
  }
  if (manual || (r && (r.pulled || r.needPick || r.noAccess || r.wait))) renderStandIfOpen();
  else standRepaint();
  return r;
}
const renderStandIfOpen = () => view === 'stand' && standView.loaded && renderStand();

/** მთავარი სინქრონიზაციის შემდეგ: მაუწყებლების სია შეიძლება შეიცვალა — სარკე ახლდება და იგზავნება.
 *  ვისაც სტენდის უფლება არ აქვს, მხოლოდ კითხულობს: „ცხრილებში“ დამტკიცებული განრიგი უნდა დაინახოს. */
async function standAfterMainSync() {
  if (SERVER_MODE || !window.StandStore || standMode() || isDemo()) return;
  const mine = hasDrive() && Drive.state.folder && Drive.state.folder.role === 'owner';
  if (!LocalStore.standHint() && !mine) return;
  try {
    await StandStore.refresh();
    if (!standOn()) {
      await StandStore.sync();
      await standKeepId();
      return;
    }
    standView.loaded = true;
    if (StandStore.info.dirty || Date.now() - standLastSync > 30000) await standSync(false);
    else {
      await standKeepId();
      standRepaint();
    }
  } catch (e) {
    /* შემდეგ ჯერზე */
  }
}

/* ---------------- ცვლილებები ---------------- */
/** fn(doc) — ცვლილება; აბრუნებს { ok, value }. შეცდომა ჩანს ტოსტში და არაფერი ინახება. */
async function standDo(fn) {
  if (!standCanEdit()) return toast(_t('ცხრილის შეცვლა ახლა ვერ ხერხდება'), 'error'), { ok: false };
  try {
    const value = await StandStore.mutate(fn);
    renderStandIfOpen();
    standSyncSoon();
    return { ok: true, value };
  } catch (e) {
    toast(e.message, 'error');
    return { ok: false };
  }
}

const formBody = (form) => Object.fromEntries(new FormData(form).entries());

const standWhos = () => ['all', 'pioneers'].map((w) => ({ value: w, label: standWho(w) }));

function standPatternForm(id) {
  const S = Ubnebi.stand;
  const p = id ? S.byId(StandStore.doc.pattern, id) : null;
  if (id && !p) return;
  // რედაქტირებისას სიაში არსებული ხანგრძლივობაც უნდა იყოს (თუნდაც არასტანდარტული); მთელი დრო — 0
  const whole = p && p.len === S.toMin(p.to) - S.toMin(p.from) && !S.LENS.includes(p.len);
  const lens = [...new Set([...S.LENS, ...(p && !whole ? [p.len] : [])])].sort((a, b) => a - b);
  openModal({
    title: _t('კვირის განრიგი'),
    body: Views.stand.patternForm({
      p,
      days: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: d, label: S.dayName(d) })),
      lens: [...lens.map((l) => ({ value: l, label: standLen(l) })), { value: 0, label: _t('მთელი დრო ერთი ცვლაა') }],
      len: p ? (whole ? 0 : p.len) : 60,
      whos: standWhos(),
      max: S.MAX_PER_SLOT,
    }),
    onMount: (modal) =>
      $('#standPatternForm', modal).addEventListener('submit', async (e) => {
        e.preventDefault();
        const b = formBody(e.target);
        const r = await standDo((doc) => (p ? S.pattern.update(doc, p.id, b) : S.pattern.create(doc, b)));
        if (r.ok) closeModal(false);
      }),
  });
}

/* ---------------- ბეჭდვა და Excel ---------------- */
/* A4 ფურცელი, მმ. კიდე 6 მმ — ჩვეულებრივი პრინტერი ამაზე ახლოს ვერ ბეჭდავს. შრიფტი პუნქტებში: min–max ერთ ფურცელზე მოსარგებად,
 * flow — როცა მაინც არ ეტევა და რამდენიმე გვერდზე იბეჭდება. */
const PAPER = { w: 210, h: 297, margin: 6, min: 7.5, max: 12, flow: 9.5 };
const PAPER_MM = 96 / 25.4;

/**
 * ქაღალდის (.stand-paper) მორგება ერთ A4 ფურცელზე: ზომავს ეკრანს მიღმა და ირჩევს ყველაზე დიდ შრიფტს, რომლითაც ეტევა,
 * ვერტიკალურ ან ჰორიზონტალურ ფურცელზე. ჯერ ცდის ისე, რომ ცვლის სახელები ერთ სტრიქონში დარჩეს; თუ ასე არცერთი ზომით არ გამოდის,
 * სახელებს გადატანის უფლებას აძლევს (wrap) — ჯერ მხოლოდ სიტყვებს შორის, სიტყვის შუაში კი მხოლოდ მაშინ, თუ სხვანაირად არ ეტევა. თუ შრიფტს სიგანე ზღუდავს და ქვემოთ ადგილი რჩება, სტრიქონებს აფართოებს (stretch),
 * რომ ფურცელი ბოლომდე შეივსოს. → { landscape, pt, fits, pages, wrap, stretch }
 */
function fitPaper(html) {
  const box = document.createElement('div');
  box.className = 'paper-measure';
  box.innerHTML = html;
  document.body.appendChild(box);
  const heightAt = (pt) => {
    box.style.setProperty('--paper-pt', `${pt}pt`);
    return box.offsetHeight;
  };
  // ტექსტი ერთ ხაზზე უნდა დაეტიოს: სტრიქონები (შეხვედრების ქაღალდი) და სტენდისა და ჯგუფების ცხრილის უჯრები
  const rows = [...box.querySelectorAll('div.stand-row, .stand-grid td, .group-sheet td')];
  const spills = () => rows.some((r) => r.scrollWidth > r.clientWidth + 1);
  const tryFit = (landscape, wrap, words) => {
    box.classList.toggle('paper-wrap', wrap);
    box.classList.toggle('paper-words', !!words);
    const w = ((landscape ? PAPER.h : PAPER.w) - 2 * PAPER.margin) * PAPER_MM;
    // 1,5% მარაგი: ბეჭდვისას ბრაუზერი ცოტა სხვანაირად ამრგვალებს
    const h = ((landscape ? PAPER.w : PAPER.h) - 2 * PAPER.margin) * PAPER_MM * 0.985;
    box.style.width = `${w}px`;
    box.style.setProperty('--paper-stretch', '1');
    for (let pt = PAPER.max; pt >= PAPER.min; pt -= 0.25) {
      const height = heightAt(pt);
      if (height > h || ((!wrap || words) && spills())) continue;
      // სტრიქონის სიმაღლე იზრდება მანამ, სანამ ფურცელზე ეტევა (არაუმეტეს 1,6-ჯერ — მეტი უკვე ცარიელი ჩანს)
      let stretch = height < h ? 1.6 : 1;
      for (; stretch > 1; stretch = Math.round((stretch - 0.05) * 100) / 100) {
        box.style.setProperty('--paper-stretch', String(stretch));
        if (box.offsetHeight <= h) break;
      }
      return { landscape, pt, fits: true, pages: 1, wrap, stretch: Math.max(1, stretch) };
    }
    return { landscape, pt: PAPER.flow, fits: false, pages: Math.ceil(heightAt(PAPER.flow) / h), wrap, stretch: 1 };
  };
  // ვერტიკალური ფურცელი უპირატესია (ასე კიდებენ); ჰორიზონტალური — მხოლოდ თუ შრიფტი შესამჩნევად დიდი გამოდის
  const pick = (a, b) => (a.fits || b.fits ? (!b.fits || (a.fits && a.pt >= b.pt - 2) ? a : b) : a.pages <= b.pages ? a : b);
  let best = pick(tryFit(false, false), tryFit(true, false));
  if (!best.fits) best = pick(tryFit(false, true, true), tryFit(true, true, true));
  if (!best.fits) best = pick(tryFit(false, true), tryFit(true, true));
  box.remove();
  return best;
}

const fitText = (fit) =>
  fit.fits
    ? _t('ერთ A4 ფურცელზე ეტევა ({dir}), შრიფტი {pt} pt.', { dir: fit.landscape ? _t('ჰორიზონტალურად') : _t('ვერტიკალურად'), pt: String(fit.pt).replace('.', ',') })
    : _t('ერთ A4 ფურცელზე არ ეტევა: დაახლოებით {n} გვერდი გამოვა. შეამცირეთ პერიოდი ან მონიშნეთ ნაკლები დღე და ნაწილებად დაბეჭდეთ.', { n: fit.pages });

/**
 * წინასწარი ნახვა: ნამდვილი ზომის ფურცელი, მთლიანად დაპატარავებული, გადიდებით და დაშორებით (paperZoom). აბრუნებს fitPaper-ის შედეგს.
 * trim — ფურცლის ქვედა ცარიელი ნაწილის გარეშე (ეკრანზე ფინანსების განცხადება ასეთია; სურათი და ბეჭდვა მაინც სრული A4-ია).
 */
function paperPreview(el, html, note, fit = fitPaper(html), trim = false) {
  const w = fit.landscape ? PAPER.h : PAPER.w;
  const h = fit.landscape ? PAPER.w : PAPER.h;
  el.innerHTML = `<div class="paper-canvas"><div class="paper-sheet${fit.wrap ? ' paper-wrap' : ''}" style="--paper-pt:${fit.pt}pt;--paper-stretch:${fit.stretch};width:${w}mm;${trim ? '' : `min-height:${h}mm;`}padding:${PAPER.margin}mm">${html}</div></div>`;
  paperZoom(el);
  if (note) {
    note.textContent = fitText(fit);
    note.className = fit.fits ? 'hint' : 'notification notification--warning';
  }
  return fit;
}

/**
 * ფურცლის ზომა ეკრანზე: ტელეფონზე თავიდან მთლიანად ჩანს, მერე ორი თითით (კომპიუტერზე Ctrl + გორგოლაჭით), ღილაკებით ან დაჭერით დიდდება.
 * ზომას transform ცვლის და არა CSS zoom: Safari zoom-ით დაპატარავებისას ასოებს 9 px-ზე დაბლა არ უშვებს და სახელები უჯრაში იჭრება.
 */
function paperZoom(el) {
  const canvas = el.firstElementChild;
  const sheet = canvas.firstElementChild;
  const w = sheet.offsetWidth;
  const h = sheet.offsetHeight;
  const pad = 16;
  const wide = Math.min(1, (el.clientWidth - pad) / w);
  const whole = Math.min(wide, ((parseFloat(getComputedStyle(el).maxHeight) || Infinity) - pad) / h);
  const max = 2;
  let scale = 0;
  let bar = el.previousElementSibling;
  if (!bar || !bar.classList.contains('paper-zoom')) {
    el.insertAdjacentHTML('beforebegin', Views.stand.paperZoom());
    bar = el.previousElementSibling;
  }
  const [out, into, all] = bar.children;
  /** ზომის შეცვლა; ფურცლის წერტილი (px, py — ნამდვილ ზომაში) ეკრანის წერტილთან (x, y) რჩება */
  const place = (to, px, py, x, y) => {
    scale = Math.min(max, Math.max(whole, to));
    canvas.style.width = `${w * scale}px`;
    canvas.style.height = `${h * scale}px`;
    sheet.style.transform = `scale(${scale})`;
    const r = canvas.getBoundingClientRect();
    el.scrollLeft += r.left + px * scale - x;
    el.scrollTop += r.top + py * scale - y;
    out.disabled = all.disabled = scale <= whole + 0.001;
    into.disabled = scale >= max;
  };
  const at = (x, y) => {
    const r = canvas.getBoundingClientRect();
    return [(x - r.left) / scale, (y - r.top) / scale];
  };
  const zoomAt = (to, x, y) => place(to, ...at(x, y), x, y);
  const zoomMid = (to) => {
    const r = el.getBoundingClientRect();
    zoomAt(to, r.left + el.clientWidth / 2, r.top + el.clientHeight / 2);
  };
  place(wide < 0.6 ? whole : wide, 0, 0, 0, 0);
  el.scrollLeft = el.scrollTop = 0;
  bar.hidden = whole > 0.95;
  out.onclick = () => zoomMid(scale / 1.5);
  into.onclick = () => zoomMid(scale * 1.5);
  all.onclick = () => zoomMid(whole);
  const tap = (e) => scale <= whole + 0.001 && whole < 0.95 && zoomAt(Math.max(1, whole * 2), e.clientX, e.clientY);
  let pinch = null;
  const two = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 });
  const start = (e) => {
    if (e.touches.length !== 2) return (pinch = null);
    const t = two(e.touches);
    pinch = { scale, d: t.d, p: at(t.x, t.y) };
  };
  const move = (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const t = two(e.touches);
    place((pinch.scale * t.d) / pinch.d, ...pinch.p, t.x, t.y);
  };
  const wheel = (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoomAt(scale * Math.exp(-e.deltaY * 0.005), e.clientX, e.clientY);
  };
  // ფურცელი თავიდან რომ დაიხატება, ელემენტი იგივეა: მოვლენები ერთხელ ებმება და ბოლო დამმუშავებელს იძახებს
  const bound = !!el._zoom;
  el._zoom = { tap, start, move, wheel };
  if (bound) return;
  el.addEventListener('click', (e) => el._zoom.tap(e));
  for (const t of ['touchstart', 'touchend', 'touchcancel']) el.addEventListener(t, (e) => el._zoom.start(e), { passive: true });
  // preventDefault მხოლოდ passive: false-ით მუშაობს; gesturestart — Safari მთელ გვერდს რომ არ ადიდებდეს
  el.addEventListener('touchmove', (e) => el._zoom.move(e), { passive: false });
  el.addEventListener('wheel', (e) => el._zoom.wheel(e), { passive: false });
  el.addEventListener('gesturestart', (e) => e.preventDefault());
}

/**
 * ცხრილის ნახვა ფანჯარაში, სანამ დაამტკიცებენ ან დაბეჭდავენ: ზუსტად ის ფურცელი, რასაც სხვები ნახავენ. საერთოა ყველა ცხრილისთვის.
 * file — ფაილის სახელი; sheets() — Excel-ის ფურცლები; print() — თუ ბეჭდვამდე კიდევ რამეა ასარჩევი (სტენდი).
 */
function paperView({ title, html, file, sheets, print }) {
  openModal({
    title,
    wide: true,
    body: Views.stand.paperView({ canShare: canShareImage() }),
    onMount(modal) {
      const fit = paperPreview($('#paperView', modal), html, $('#paperViewFit', modal));
      const on = (id, fn) => {
        const b = $(id, modal);
        if (b)
          b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              await fn();
            } catch (e) {
              toast(e.message, 'error');
            }
            b.disabled = false;
          });
      };
      on('#paperViewPrint', () => (print ? print() : printHtml(html, fit)));
      on('#paperViewXlsx', () => saveXlsx(sheets(), file));
      on('#paperViewImage', async () => saveFile((await paperImage(html, fit)).blob, `${file}.png`, 'image/png'));
      on('#paperViewShare', () => shareTable({ title, html, fit, file, sheets }));
    },
  });
}

/** HTML-ის დაბეჭდვა: გვერდზე დროებით მხოლოდ ის რჩება, ერთ A4 ფურცელზე მორგებული (fitPaper). */
function printHtml(html, fit = fitPaper(html)) {
  const old = document.getElementById('printRoot');
  if (old) old.remove();
  const root = document.createElement('div');
  root.id = 'printRoot';
  root.classList.toggle('paper-wrap', !!fit.wrap);
  root.style.setProperty('--paper-pt', `${fit.pt}pt`);
  root.style.setProperty('--paper-stretch', String(fit.stretch || 1));
  root.innerHTML = `<style>@page { size: A4 ${fit.landscape ? 'landscape' : 'portrait'}; margin: ${PAPER.margin}mm; }</style>${html}`;
  document.body.appendChild(root);
  document.body.classList.add('print-root-on');
  const done = () => {
    document.body.classList.remove('print-root-on');
    root.remove();
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

/** ფაილის ჩამოტვირთვა ბრაუზერიდან. */
function saveFile(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const saveXlsx = (sheets, name) => saveFile(Ubnebi.xlsx.build(sheets), `${name}.xlsx`, Ubnebi.xlsx.MIME);

/** ნაგულისხმევად იბეჭდება ის, რასაც ყველასთვის კიდებენ; პიონერების ცვლები ცალკე იბეჭდება. */
function standPrintParts(doc = StandStore.doc, range = standRange()) {
  const parts = Ubnebi.stand.parts(doc, range);
  const anyAll = parts.some((x) => x.who === 'all');
  return parts.map((x) => ({ ...x, checked: !anyAll || x.who === 'all' }));
}

const standPaper = (keys, doc = StandStore.doc, range = standRange()) => {
  const S = Ubnebi.stand;
  return Views.stand.paper({
    title: _t('სტენდის განრიგი'),
    sub: `${S.rangeTitle(range)}${doc.congregationName ? ` · ${doc.congregationName}` : ''}`,
    cols: standCols(doc, S.columns(doc, range, null, keys), null),
  });
};

/** გვერდზე გაფრთხილება, თუ ცხრილი (ნაგულისხმევი არჩევანით) ერთ A4 ფურცელზე არ ეტევა. გაზომვა ძვირია, ამიტომ შედეგი ინახება. */
function standFitCheck(m) {
  const el = $('#standFitWarn');
  if (!el || !m.slotCount) return;
  const html = standPaper(standPrintParts().filter((x) => x.checked).map((x) => x.key));
  if (standView.fitKey !== html) {
    standView.fitKey = html;
    standView.fit = fitPaper(html);
  }
  const fit = standView.fit;
  el.hidden = fit.fits;
  el.textContent = fit.fits ? '' : _t('ეს ცხრილი ერთ A4 ფურცელზე არ ეტევა (დაახლოებით {n} გვერდი). შეამცირეთ პერიოდი ან ნაწილებად დაბეჭდეთ.', { n: fit.pages });
}

/** რომელი დღეები და ვისი ცვლები გვინდა, წინასწარი ნახვით. share: false — ბეჭდვა და Excel; true — გაზიარება (სურათი, PDF ან Excel).
 *  doc და range — დამტკიცებული ასლისთვის („ცხრილები“); თავისით ის იხსნება, რაც გვერდზეა. */
function standPrintForm({ doc = StandStore.doc, range = standRange(), share = false } = {}) {
  const S = Ubnebi.stand;
  const parts = standPrintParts(doc, range);
  if (!parts.length) return toast(_t('ამ პერიოდში ცვლები არ არის.'), 'info');
  openModal({
    title: share ? _t('გაზიარება — {period}', { period: S.rangeTitle(range) }) : _t('ბეჭდვა — {period}', { period: S.rangeTitle(range) }),
    wide: true,
    body: Views.stand.printForm({ share, canShare: canShareImage(), canCopy: canCopyImage(), parts: parts.map((x) => ({ key: x.key, label: `${S.dayName(x.weekday)} · ${standWho(x.who)}`, checked: x.checked })) }),
    onMount: (modal) => {
      const form = $('#standPrintForm', modal);
      const keys = () => new FormData(form).getAll('part');
      let fit = null;
      let image = null;
      const show = () => {
        const html = standPaper(keys(), doc, range);
        fit = paperPreview($('#standPreview', modal), html, share ? null : $('#standFit', modal));
        if (!share) return;
        image = keys().length ? paperImage(html, fit).then((x) => x.blob) : null;
        if (image) image.catch(() => {});
      };
      show();
      form.addEventListener('change', show);
      const name = `${_t('სტენდი')} ${S.rangeKey(range)}`;
      /** ღილაკი მხოლოდ მაშინ მუშაობს, როცა რამე არჩეულია */
      const on = (id, fn) => {
        const b = $(id, modal);
        if (b)
          b.addEventListener('click', async () => {
            const k = keys();
            if (!k.length) return toast(_t('არაფერია არჩეული.'), 'info');
            try {
              await fn(k);
            } catch (e) {
              toast(e.message, 'error');
            }
          });
      };
      form.addEventListener('submit', (e) => e.preventDefault());
      on('#standPrintGo', (k) => printHtml(standPaper(k, doc, range), fit));
      on('#standXlsx', (k) => saveXlsx([S.monthSheet(doc, range, null, k)], name));
      on('#standCopyTable', (k) => standCopyTable(doc, range, k, _t('დაკოპირდა. Excel-ში ჩასვით Ctrl+V-ით, ფერები გადაჰყვება.')));
      on('#standShareGo', (k) => shareTable({ title: `${_t('სტენდი')} · ${S.rangeTitle(range)}`, html: standPaper(k, doc, range), fit, file: name, sheets: () => [S.monthSheet(doc, range, null, k)] }));
      on('#standImageSave', async () => saveFile(await image, `${name}.png`, 'image/png'));
      on('#standImageCopy', async () => {
        if (await copyImageFile(image)) toast(_t('სურათი დაკოპირდა — ჩასვით WhatsApp-ში ან Viber-ში (Ctrl+V ან „ჩასმა“)'));
        else toast(_t('სურათი ვერ დაკოპირდა. შეინახეთ და ისე გაგზავნეთ.'), 'error');
      });
      on('#standShareText', async (k) => {
        const text = S.monthText(doc, range, null, k);
        if (navigator.share) {
          try {
            return await navigator.share({ text });
          } catch (e) {
            if (e.name === 'AbortError') return;
          }
        }
        await standCopy(text, _t('ცხრილის ტექსტი დაკოპირდა'));
      });
    },
  });
}

function standSlotForm() {
  const S = Ubnebi.stand;
  const today = Ubnebi.dates.localDate();
  const range = standRange();
  openModal({
    title: _t('ახალი ცვლა'),
    body: Views.stand.slotForm({ date: today >= range.from && today <= range.to ? today : range.from, whos: standWhos(), max: S.MAX_PER_SLOT }),
    onMount: (modal) =>
      $('#standSlotForm', modal).addEventListener('submit', async (e) => {
        e.preventDefault();
        const b = formBody(e.target);
        const r = await standDo((doc) => S.slots.create(doc, b));
        if (!r.ok) return;
        // სხვა პერიოდის თარიღი — ცხრილი იმ პერიოდზე გადადის, რომ ახალი ცვლა ჩანდეს
        standView.range = S.periodRange(StandStore.doc.rules, b.date);
        closeModal(false);
        renderStand();
      }),
  });
}

/** რა შეიცვალა დანიშვნის ფანჯარაში: ფანჯრის გახსნის მერე ამ ცვლაში სხვამაც შეიძლება ჩაწერა, ამიტომ ემატება და აკლდება მხოლოდ აქ შეცვლილი. */
function standPicked(doc, slot, picked) {
  const now = Ubnebi.stand.byId(doc.slots, slot.id);
  const kept = ((now && now.memberIds) || []).filter((x) => picked.includes(x) || !slot.memberIds.includes(x));
  return [...new Set([...kept, ...picked.filter((x) => !slot.memberIds.includes(x))])];
}

/** ერთი ცვლის ფანჯარა — ხალხი, შენიშვნა, დრო, წაშლა. */
function standSheet(id) {
  const S = Ubnebi.stand;
  const doc = StandStore.doc;
  const found = S.byId(doc.slots, id);
  if (!found) return;
  const slot = JSON.parse(JSON.stringify(found));
  const memberOf = new Map(doc.members.map((m) => [m.id, m]));
  const groupOf = new Map(doc.groups.map((g) => [g.id, g.name]));
  const counts = S.memberCounts(doc, standRange());
  const FIRST = standNarrow.matches ? 6 : 40; // მეტი „ყველას ნახვით“; ფართო ეკრანზე სია თვითონ იშლება
  let ids = [...slot.memberIds];
  let query = '';
  let all = false;
  let form = null;

  // თარიღი ან დრო ფანჯარაში თუ შეიცვალა, „ვინ ერგება“ უკვე ახალზე ითვლება
  const now = () => {
    if (!form) return slot;
    const b = formBody(form);
    return { ...slot, date: b.date || slot.date, from: S.validTime(b.from) || slot.from, to: S.validTime(b.to) || slot.to, who: b.who, count: Number(b.count) || slot.count };
  };
  const seats = () => {
    const free = Math.max(0, now().count - ids.length);
    return { people: ids.map((x) => ({ id: x, name: (memberOf.get(x) || {}).name || _t('(სიაში აღარ არის)'), gender: (memberOf.get(x) || {}).gender })), free, full: !free };
  };
  const cands = () => {
    const s = now();
    const first = memberOf.get(ids[0]);
    const mixed = (m) => doc.rules.sameGender && first && first.gender && m.gender && first.gender !== m.gender;
    const q = query.trim().toLowerCase();
    const list = doc.members
      .filter((m) => m.active && !ids.includes(m.id) && (!q || m.name.toLowerCase().includes(q)))
      .map((m) => ({
        id: m.id,
        name: m.name,
        gender: m.gender,
        meta: [m.pioneer ? _t('პიონერი') : '', groupOf.get(m.groupId) || ''].filter(Boolean).join(' · '),
        why: standWhy(S.whyNot(doc, s, m)) || (mixed(m) ? _t('შერეული წყვილი გამოვა') : ''),
        count: (counts.get(m.id) || 0) - (slot.memberIds.includes(m.id) ? 1 : 0),
      }))
      .sort((a, b) => !!a.why - !!b.why || a.count - b.count || a.name.localeCompare(b.name));
    if (!doc.members.some((m) => m.active)) return { list, none: true };
    return q || all || list.length <= FIRST ? { list } : { list: list.slice(0, FIRST), more: list.length };
  };

  openModal({
    title: `${S.dayName(S.weekdayOf(slot.date), true)} ${slot.date.slice(8, 10)}.${slot.date.slice(5, 7)} · ${slot.from}–${slot.to}${slot.who === 'pioneers' ? ` · ${_t('პიონერები')}` : ''}`,
    wide: true,
    body: Views.stand.sheet({ slot, whos: standWhos(), max: S.MAX_PER_SLOT, seats: seats(), cands: cands() }),
    onMount: (modal) => {
      form = $('#standSheet', modal);
      const search = $('#standSheetSearch', modal);
      const list = () => ($('#standCands', modal).innerHTML = Views.stand.sheetCands(cands()));
      const draw = () => {
        const x = seats();
        $('#standSeats', modal).innerHTML = Views.stand.sheetSeats(x);
        $('#standFind', modal).hidden = x.full;
        $('#standFull', modal).hidden = !x.full;
        list();
      };
      search.addEventListener('input', () => ((query = search.value), list()));
      // Enter ძებნაში ნაპოვნს ირჩევს და ფანჯარას არ ინახავს
      search.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const first = query.trim() && $('#standCands [data-on]', modal);
        if (first) first.click();
      });
      form.addEventListener('change', (e) => e.target !== search && draw());
      form.addEventListener('click', (e) => {
        const b = e.target.closest('[data-on], [data-off], [data-all]');
        if (!b) return;
        if (b.dataset.all !== undefined) return (all = true), list();
        if (b.dataset.off) ids = ids.filter((x) => x !== b.dataset.off);
        else ids.push(b.dataset.on);
        query = search.value = '';
        markModalDirty();
        draw();
      });
      $('#standSheetDel', modal).addEventListener('click', async () => {
        const names = slot.memberIds.map((x) => (memberOf.get(x) || {}).name).filter(Boolean).join(', ');
        const text = `${S.dayTitle(slot.date)}, ${slot.from}–${slot.to}`;
        if (!(await confirmDialog(names ? _t('წაიშლება ცვლა: {slot}. ჩაწერილია: {names}.', { slot: text, names }) : _t('წაიშლება ცვლა: {slot}.', { slot: text }), { okLabel: _t('წაშლა'), danger: true }))) return;
        standDo((d) => S.slots.remove(d, slot.id));
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const b = formBody(form);
        const change = {};
        for (const k of ['date', 'from', 'to', 'who', 'notes']) if (b[k] !== (slot[k] || '')) change[k] = b[k];
        if (Number(b.count) !== slot.count) change.count = Number(b.count);
        const r = await standDo((d) => S.slots.update(d, slot.id, { ...change, memberIds: standPicked(d, slot, ids) }));
        if (!r.ok) return;
        // სხვა პერიოდის თარიღი — გვერდი იმ პერიოდზე გადადის
        if (change.date) standView.range = S.periodRange(StandStore.doc.rules, b.date);
        closeModal(false);
        if (change.date) renderStand();
      });
    },
  });
  // openModal პირველ ველს ააქტიურებს: ტელეფონზე კლავიატურა სიას დაფარავდა
  if (standNarrow.matches && document.activeElement) document.activeElement.blur();
}

/** „⋯“ — იშვიათი მოქმედებები. ფართო ეკრანზე ბეჭდვა და ვის რამდენი ცვლა აქვს გვერდზევე ჩანს. */
function standMenuItems(m) {
  const edit = m.canEdit;
  const phone = standNarrow.matches;
  const kind = m.list.foot.kind;
  return [
    edit && { action: 'stand-slot-add', icon: 'plus', label: _t('ცვლის დამატება') },
    edit && m.pattern.length && { action: 'stand-fill', icon: 'calendar', label: _t('ცვლების შექმნა კვირის განრიგიდან') },
    edit && m.shortCount && kind !== 'auto' && { action: 'stand-auto', icon: 'sparkles', label: _t('ავტომატური განაწილება') },
    phone && m.slotCount && { action: 'stand-counts', icon: 'users', label: _t('ვის რამდენი ცვლა აქვს') },
    phone && m.slotCount && { action: 'stand-print', icon: 'print', label: _t('ბეჭდვა და Excel') },
    m.slotCount && { action: 'stand-share-month', icon: 'send', label: _t('ცხრილის გაზიარება') },
    m.slotCount && { action: 'stand-copy-month', icon: 'copy', label: _t('ტექსტის კოპირება') },
    // შეუვსებელი ადგილებით დამტკიცებაც შეიძლება: მთავარი ღილაკი ამ დროს „განაწილებაა“
    ['none', 'changed'].includes(m.appr.state) && kind === 'auto' && { action: 'appr-put', id: 'stand', icon: 'check', label: _t('დამტკიცება') },
    edit && m.appr.id && { action: 'appr-del', id: m.appr.id, icon: 'undo', label: _t('დამტკიცების გაუქმება') },
    edit && m.ahead.filled && { action: 'stand-refill', icon: 'refresh', label: _t('თავიდან განაწილება') },
    edit && m.ahead.filled && { action: 'stand-clear-assigned', icon: 'users', label: _t('ხალხის ამოშლა, ცვლები დარჩება'), danger: true },
    edit && m.ahead.empty && { action: 'stand-clear-empty', icon: 'trash', label: _t('თავისუფალი ცვლების წაშლა'), danger: true },
    edit && m.ahead.total && { action: 'stand-clear-all', icon: 'trash', label: _t('ამ პერიოდის ყველა ცვლის წაშლა'), danger: true },
  ].filter(Boolean);
}

/** ტელეფონი: მენიუ ფანჯარად (ფართო ეკრანზე ჩამოსაშლელია) */
function standMenu() {
  openModal({
    title: _t('მოქმედებები'),
    body: Views.stand.menu(standModel().menu),
    // ჯერ მენიუ იხურება, მერე სრულდება მოქმედება (main.js-ის საერთო დამმუშავებელი)
    onMount: (modal) => modal.addEventListener('click', (e) => e.target.closest('.sp-menu [data-action]') && closeModal(false)),
  });
}

/** ვის რამდენი ცვლა აქვს ამ პერიოდში: ჯერ ვისაც მეტი */
function standCounts() {
  const doc = StandStore.doc;
  const counts = Ubnebi.stand.memberCounts(doc, standRange());
  const list = doc.members
    .filter((x) => counts.has(x.id))
    .map((x) => ({ name: x.name, gender: x.gender, count: counts.get(x.id) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  openModal({ title: _t('მაუწყებლები ამ პერიოდში'), body: Views.stand.counts(list) });
}

/** გასუფთავება, წაშლა, თავიდან განაწილება: დადასტურება ზუსტი რიცხვით. გასულ დღეებს არცერთი არ ეხება. */
async function standSweep(kind) {
  const S = Ubnebi.stand;
  const range = standRange();
  const opts = { today: Ubnebi.dates.localDate() };
  const ahead = S.aheadSlots(StandStore.doc, range, null, opts);
  const filled = ahead.filter((s) => s.memberIds.length).length;
  const k = {
    refill: {
      n: filled,
      text: _t('{n} ცვლიდან ხალხი ამოიშლება, ხელით ჩაწერილებიც, და ყველა ადგილი თავიდან განაწილდება.', { n: filled }),
      ok: _t('განაწილება'),
      run: (doc) => (S.clearAssigned(doc, range, null, opts), S.autoAssign(doc, range, null, opts)),
    },
    assigned: { n: filled, text: _t('{n} ცვლიდან ხალხი ამოიშლება, ხელით ჩაწერილებიც. ცვლები დარჩება.', { n: filled }), ok: _t('გასუფთავება'), run: (doc) => S.clearAssigned(doc, range, null, opts) },
    empty: { n: ahead.length - filled, text: _t('წაიშლება {n} ცვლა, რომელშიც არავინ წერია.', { n: ahead.length - filled }), ok: _t('წაშლა'), run: (doc) => S.clearEmpty(doc, range, null, opts) },
    all: { n: ahead.length, text: _t('წაიშლება {n} ცვლა ჩაწერილ ხალხთან ერთად. კვირის განრიგი დარჩება.', { n: ahead.length }), ok: _t('წაშლა'), run: (doc) => S.clearAll(doc, range, null, opts) },
  }[kind];
  if (!k.n) return;
  const text = [
    k.text,
    S.monthSlots(StandStore.doc, range).length > ahead.length ? _t('გასული დღეები არ შეიცვლება.') : '',
    S.approvedStatus(StandStore.doc, range).state !== 'none' ? _t('სხვებს დამტკიცებული ვარიანტი უჩანთ, სანამ თავიდან არ დაამტკიცებთ.') : '',
  ];
  if (!(await confirmDialog(text.filter(Boolean).join(' '), { okLabel: k.ok, danger: true }))) return;
  standView.tried = kind === 'refill' ? range.from : '';
  const r = await standDo(k.run);
  if (r.ok && kind === 'refill') toast(r.value.short ? _t('თავიდან განაწილდა, {n} ცვლა შეუვსებელი დარჩა', { n: r.value.short }) : _t('თავიდან განაწილდა'), r.value.short ? 'info' : 'ok');
}

async function standCopy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch (e) {
    openModal({ title: _t('ტექსტი'), body: `<textarea class="copy-area" rows="12" readonly>${esc(text)}</textarea>` });
  }
}

/** ცხრილი ბუფერში ორი სახით: Excel, Word და წერილი ფერებიან ცხრილს იღებს, WhatsApp და Viber — ტექსტს. */
async function standCopyTable(doc, range, keys, done) {
  const S = Ubnebi.stand;
  const text = S.monthText(doc, range, null, keys);
  if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
    const html = Ubnebi.xlsx.html(S.monthSheet(doc, range, null, keys));
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      return toast(done);
    } catch (e) {
      /* ბრაუზერმა ცხრილი არ მიიღო — ტექსტი მაინც დაკოპირდება */
    }
  }
  return standCopy(text, _t('ცხრილის ტექსტი დაკოპირდა'));
}

/* ---------------- წვდომა (მფლობელი) ---------------- */
async function standLoadPeople() {
  const id = StandStore.info.fileId;
  if (standView.peopleBusy || !id || !StandStore.info.online) return;
  standView.peopleBusy = true;
  try {
    standView.people = (await Drive.stand.people(id)).map((p) => ({ id: p.id, email: p.emailAddress || p.displayName || '' }));
    standView.peopleError = '';
  } catch (e) {
    standView.people = [];
    standView.peopleError = _t('სია ვერ ჩამოვიდა: {error}', { error: e.message });
  }
  standView.peopleBusy = false;
  standRepaint();
}

/** უფლება მხოლოდ stand.json-ზე და Google-ის წერილი; ფაილი, თუ ჯერ არ არის, ახლა იქმნება. text(link) — წერილის ტექსტი.
 *  აბრუნებს { email, link, offered (პროგრამაში უკვე მყოფს ბმულის გარეშეც გამოუჩნდება) }. */
async function standSendInvite(email, text) {
  await StandStore.ready;
  await standEnsureFile();
  const id = StandStore.info.fileId;
  if (!id) throw new Error(_t('მოსაწვევად ცხრილი ჯერ Drive-ზე უნდა შეინახოს.'));
  const link = standLink(id, state.settings.congregationName);
  const had = await offerCarriers(email);
  const perm = await Drive.stand.invite(id, email, text(link));
  standView.people = null;
  const offered = await offerSend(had, { to: perm && perm.id, kind: 'stand', ids: [id] });
  return { email: String((perm && perm.emailAddress) || email).trim().toLowerCase(), link, offered };
}

async function standInvite(form) {
  const email = String(new FormData(form).get('email') || '').trim();
  const btn = $('button[type=submit]', form);
  btn.disabled = true;
  try {
    await standSendInvite(email, (link) => _t('მოგიწვიეთ სტენდის ცხრილის შესავსებად. გახსენით ეს ბმული: {link}', { link }));
    toast(_t('{email} მოწვეულია. გაუგზავნეთ ბმულიც.', { email }));
    renderStand();
  } catch (e) {
    toast(e.message, 'error');
    btn.disabled = false;
  }
}

/* ---------------- შეერთება (პასუხისმგებელი, ბმულით) ---------------- */
/** საწყისი ეკრანიდან: ფაილის მონიშვნა და ცხრილის ჩამოტვირთვა. აბრუნებს, გამოვიდა თუ არა. */
async function standJoin(inv) {
  if (!(await Drive.stand.pick(inv.id))) return false;
  await LocalStore.sync.setStand({ fileId: inv.id, name: inv.name || '' });
  await StandStore.refresh();
  standView.loaded = true;
  await StandStore.sync();
  view = 'stand';
  return true;
}

async function standLeave() {
  // ამ მოწყობილობაზე ანგარიშებიც არის: მხოლოდ ცხრილი იხსნება, Google-ის ანგარიში რჩება
  if (reportsMode()) {
    if (!(await confirmDialog(_t('სტენდის ცხრილი ამ მოწყობილობიდან მოიხსნება, ანგარიშები რჩება. Drive-ზე ცხრილი უცვლელი რჩება; დასაბრუნებლად ისევ მოწვევის ბმული გახსენით.'), { okLabel: _t('მოხსნა'), danger: true }))) return;
    await LocalStore.sync.setStand(null);
    view = 'reports';
    return render();
  }
  const ok = await confirmDialog(_t('ცხრილი ამ მოწყობილობიდან მოიხსნება და Google-ის ანგარიშიდან გამოხვალთ. Drive-ზე ცხრილი უცვლელი რჩება; დასაბრუნებლად ისევ მოწვევის ბმული გახსენით.'), { okLabel: _t('მოხსნა'), danger: true });
  if (!ok) return;
  if (window.Drive) Drive.reset();
  await LocalStore.wipe();
  location.reload();
}

const standActions = {
  'stand-month': (d) => {
    standView.range = Ubnebi.stand.shiftRange(StandStore.doc.rules, standRange(), Number(d));
    standView.only = standView.past = false;
    renderStand();
    if (standNarrow.matches) window.scrollTo(0, 0);
  },
  'stand-tab': (id) => {
    standView.tab = ['send', 'set'].includes(id) ? id : 'list';
    renderStand();
    window.scrollTo(0, 0);
  },
  'stand-day': (d) => ((standView.wd = Number(d)), renderStand()),
  'stand-only': () => ((standView.only = !standView.only), renderStand(), standNarrow.matches && window.scrollTo(0, 0)),
  'stand-past': () => ((standView.past = !standView.past), renderStand()),
  'stand-menu': () => standMenu(),
  'stand-counts': () => standCounts(),
  'stand-open': (id) => standSheet(id),
  'stand-edit': async () => {
    const range = standRange();
    const by = standLock(range);
    if (!by) return renderStand();
    if (!(await confirmDialog(_t('ამ ცხრილს {name} ადგენს. თქვენი ცვლილება მასთანაც აისახება და თქვენი სახელით გამოჩნდება.', { name: personName(by) }), { okLabel: _t('რედაქტირება') }))) return;
    standView.unlocked = range.from;
    renderStandIfOpen();
    standSync(false); // რედაქტირება უახლესი ვერსიიდან იწყება
  },
  'stand-refill': () => standSweep('refill'),
  'stand-clear-all': () => standSweep('all'),
  'stand-sync': () => standSync(true),
  'stand-create': () => standSync(true),
  'stand-fill': async () => {
    const today = Ubnebi.dates.localDate();
    const over = standRange().to < today;
    const r = await standDo((doc) => Ubnebi.stand.fillMonth(doc, standRange(), null, { today }));
    if (r.ok) toast(r.value ? _t('დაემატა {n} ცვლა', { n: r.value }) : over ? _t('ეს პერიოდი უკვე დასრულდა: გასულ დღეებში ცვლები არ ემატება.') : _t('ამ პერიოდის ყველა ცვლა უკვე ცხრილშია'), r.value ? 'ok' : 'info');
  },
  'stand-clear-empty': () => standSweep('empty'),
  'stand-slot-add': () => standSlotForm(),
  'stand-auto': async () => {
    standView.tried = standRange().from;
    standView.only = false;
    const r = await standDo((doc) => Ubnebi.stand.autoAssign(doc, standRange(), null, { today: Ubnebi.dates.localDate() }));
    if (!r.ok) return;
    const { filled, short } = r.value;
    if (short) toast(_t('{filled} ცვლა შეივსო, {short} ცვლას შესაფერისი ადამიანი არ ეყო — შეავსეთ ხელით', { filled, short }), 'info');
    else toast(filled ? _t('{n} ცვლა შეივსო', { n: filled }) : _t('ყველა ცვლა უკვე სავსეა'), filled ? 'ok' : 'info');
  },
  'stand-clear-assigned': () => standSweep('assigned'),
  'stand-pattern-add': () => standPatternForm(null),
  'stand-pattern-edit': (id) => standPatternForm(id),
  'stand-pattern-del': (id) => standDo((doc) => Ubnebi.stand.pattern.remove(doc, id)),
  'stand-print': () => standPrintForm(),
  'stand-view': () => {
    const range = standRange();
    const keys = standPrintParts().map((x) => x.key);
    if (!keys.length) return toast(_t('ამ პერიოდში ცვლები არ არის.'), 'info');
    paperView({ title: `${_t('სტენდის განრიგი')} — ${Ubnebi.stand.rangeTitle(range)}`, html: standPaper(keys), file: `${_t('სტენდი')} ${Ubnebi.stand.rangeKey(range)}`, sheets: () => [Ubnebi.stand.monthSheet(StandStore.doc, range, null, keys)], print: () => standPrintForm() });
  },
  'stand-copy-month': () => standCopyTable(StandStore.doc, standRange(), undefined, _t('ცხრილის ტექსტი დაკოპირდა')),
  'stand-share-month': () => standPrintForm({ share: true }),
  'stand-copy-member': (id) => standCopy(Ubnebi.stand.memberText(StandStore.doc, id, standRange()), _t('ტექსტი დაკოპირდა')),
  'stand-copy-link': () => standCopy($('#standLink').value, _t('ბმული დაკოპირდა')),
  'stand-revoke': async (pid) => {
    if (!(await confirmDialog(_t('ამ ადამიანს სტენდის ცხრილზე წვდომა მოეხსნება. გავაგრძელო?'), { okLabel: _t('მოხსნა'), danger: true }))) return;
    try {
      await Drive.stand.revoke(StandStore.info.fileId, pid);
      await offerDrop(pid);
      toast(_t('წვდომა მოიხსნა'));
    } catch (e) {
      toast(e.message, 'error');
    }
    standView.people = null;
    renderStand();
  },
  'stand-repick': async () => {
    try {
      const id = StandStore.info.fileId;
      if (id && (await Drive.stand.pick(id))) await standSync(true);
      else toast(_t('ფაილი არ მონიშნულა'), 'info');
    } catch (e) {
      toast(e.message, 'error');
    }
  },
  'stand-login': async () => {
    try {
      await Drive.signIn(Drive.state.needConsent ? 'consent' : '');
      await standSync(true);
    } catch (e) {
      toast(e.message, 'error');
    }
    renderStandIfOpen();
  },
  'stand-leave': () => standLeave(),
};

/** გვერდზე დაბრუნებისას (სხვა ჩანართიდან, ტელეფონის გაღვიძებისას) — უახლესი ცხრილი. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !standOn() || !standView.loaded) return;
  if ((view === 'stand' || standMode()) && Date.now() - standLastSync > 30000) standSync(false);
});
if (window.StandStore) StandStore.onChange(() => standRepaint());
