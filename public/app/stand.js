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
  fitKey: '',
  fit: null,
  loaded: false,
  inviteEmail: '', // პარამეტრების მოწვევიდან გადმოსული ელფოსტა
  inviteScrolledTo: '',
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
const standCanEdit = () => standOn() && !StandStore.state.needPick && !StandStore.state.noAccess && !standWaitsOwner();

/** ხანგრძლივობა წუთებში → „1 სთ“, „1,5 სთ“, „30 წთ“ */
const standLen = (min) => (min % 60 === 0 ? _t('{n} სთ', { n: min / 60 }) : min > 60 ? _t('{n} სთ', { n: String(min / 60).replace('.', ',') }) : _t('{n} წთ', { n: min }));
const standWho = (who) => (who === 'pioneers' ? _t('მხოლოდ პიონერები') : _t('ყველა მაუწყებელი'));
/** რატომ არ ერგება მაუწყებელი ცვლას (Ubnebi.stand.whyNot-ის კოდი → ტექსტი) */
const standWhy = (code) =>
  ({ inactive: _t('სტენდზე არ დგას'), pioneer: _t('პიონერი არ არის'), group: _t('ჯგუფის შეხვედრა აქვს'), busy: _t('ამ დროს დაკავებულია') })[code] || '';

/** Ubnebi.stand.columns → იერსახის მოდელი (სათაურები, ფერი, გაფრთხილებები). clash — Set('slotId|memberId'). */
function standCols(doc, columns, clash) {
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
          time: `${s.from} - ${s.to}`,
          pioneers: s.who === 'pioneers',
          count: s.count,
          names: s.memberIds.map((id) => {
            const m = memberOf.get(id);
            const why = m && clash ? S.whyNot(doc, s, m) : '';
            return { name: m ? m.name : _t('(სიაში აღარ არის)'), gender: m ? m.gender : '', clash: !!clash && clash.has(`${s.id}|${id}`), warn: why && why !== 'busy' ? standWhy(why) : '' };
          }),
          notes: s.notes,
        })),
      })),
    };
  });
}

function standModel() {
  const S = Ubnebi.stand;
  const doc = StandStore.doc;
  const info = StandStore.info;
  const st = StandStore.state;
  const range = standRange();
  const list = S.monthSlots(doc, range);
  const clash = new Set(S.clashes(doc, range).flatMap((c) => [`${c.a}|${c.memberId}`, `${c.b}|${c.memberId}`]));
  const cols = standCols(doc, S.columns(doc, range), clash);
  const counts = S.memberCounts(doc, range);
  const ios = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const people = doc.members
    .filter((m) => counts.has(m.id))
    .map((m) => ({ id: m.id, name: m.name, phone: m.phone, intl: phoneIntl(m.phone), count: counts.get(m.id), text: S.memberText(doc, m.id, range), ios }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const solo = standMode();
  const missing = S.gaps(doc);
  const signedIn = hasDrive() && Drive.signedIn();
  let status;
  if (isDemo()) status = { kind: 'local', text: _t('სადემონსტრაციო ცხრილი') };
  else if (st.busy) status = { kind: 'busy', text: _t('სინქრონიზაცია…') };
  else if (!info.online) status = hasDrive() && (solo || Drive.state.folder) ? { kind: 'warn', text: _t('Google-ში შესვლაა საჭირო') } : { kind: 'local', text: _t('მხოლოდ ამ მოწყობილობაზე') };
  else if (st.error) status = { kind: 'error', text: st.error };
  else if (!info.fileId) status = { kind: 'local', text: _t('Drive-ზე ჯერ არ არის') };
  else if (info.dirty) status = { kind: 'dirty', text: _t('ცვლილებები იგზავნება…') };
  else status = { kind: 'ok', text: info.syncedAt ? _t('სინქრონიზებულია {when}', { when: fmtWhen(info.syncedAt) }) : _t('სინქრონიზაცია საჭიროა') };
  status.canSync = info.online && !!info.fileId && !st.busy;

  let notice = null;
  if (solo && !signedIn) notice = { tone: 'warning', text: _t('ცვლილებები ამ მოწყობილობაზე ინახება. სხვებს რომ გამოუჩნდეს, შედით Google-ით.'), action: 'stand-login', actionLabel: _t('შესვლა Google-ით') };
  else if (solo && st.noAccess) notice = { tone: 'warning', text: _t('ცხრილის ფაილი ამ ანგარიშს არ უჩანს: ან სხვა Gmail-ით ხართ შესული, ან წვდომა მოგიხსნეს.'), action: 'stand-repick', actionLabel: _t('ფაილის მონიშვნა') };
  else if (!solo && st.needPick) notice = { tone: 'warning', text: _t('სტენდის ცხრილი Drive-ზე არის, მაგრამ ამ მოწყობილობაზე ჯერ არ გახსნილა. Google-ის ფანჯარაში მონიშნეთ ფაილი stand.json.'), action: 'stand-repick', actionLabel: _t('ფაილის მონიშვნა') };
  else if (standWaitsOwner()) notice = { tone: 'info', text: _t('კრების მფლობელს სტენდის ცხრილი ჯერ არ შეუნახავს Drive-ზე. როგორც კი შეინახავს, აქ გამოჩნდება.') };

  let access = null;
  if (!solo && isDemo()) access = { ready: false, why: _t('ნამდვილ კრებაში აქ მიუთითებთ პასუხისმგებლის Gmail-ს და ის პროგრამაში მხოლოდ ამ გვერდს დაინახავს. სადემონსტრაციო ვერსიაში მოწვევა არ მუშაობს.'), canCreate: false };
  else if (!solo && hasDrive() && Drive.state.folder && Drive.state.folder.role === 'owner') {
    access = info.fileId
      ? { ready: true, link: standLink(info.fileId, state.settings.congregationName), people: standView.people, error: standView.peopleError }
      : { ready: false, why: _t('მოსაწვევად ცხრილი ჯერ Drive-ზე უნდა შეინახოს.'), canCreate: signedIn };
  }

  return {
    title: _t('სტენდის ცხრილი'),
    sub: doc.congregationName || (solo ? LocalStore.meta.stand.name : state.settings.congregationName) || '',
    monthLabel: S.rangeTitle(range),
    period: doc.rules.period,
    periods: S.PERIODS.map((p) => ({ value: p, label: p ? _t('{n} კვირა', { n: p }) : _t('კალენდარული თვე') })),
    start: range.from,
    canEdit: standCanEdit(),
    status,
    notice,
    cols,
    slotCount: list.length,
    emptyCount: list.filter((s) => !s.memberIds.length).length,
    shortCount: list.filter((s) => S.isShort(doc, s, Ubnebi.dates.localDate())).length,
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
      sameGender: doc.rules.sameGender,
      groups: doc.groups.length,
      noGroup: missing.noGroup.map((x) => x.name),
      noGender: missing.noGender.map((x) => x.name),
      twice: missing.twice.map((x) => ({ name: x.name, count: x.members.length, groups: x.groups })),
      solo,
    },
    people,
    access,
    account: solo ? { email: Drive.state.email || LocalStore.meta.user || '', signedIn, langSelect: I18N.langSelect('standLang') } : null,
    share: !!navigator.share,
  };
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
  el.innerHTML = Views.stand.page(m);
  I18N.bindLangSelect($('#standLang', el));
  const form = $('#standInviteForm', el);
  if (form) form.addEventListener('submit', (e) => (e.preventDefault(), standInvite(form)));
  // პარამეტრებიდან გადმოსული მოწვევა („სტენდის პასუხისმგებელი“): ელფოსტა უკვე ჩაწერილია
  if (standView.inviteEmail) {
    const box = form || $('[data-action="stand-create"]', el);
    // ფონური გადახატვისას (სინქრონიზაცია) არ იკარგება — იწმინდება მოწვევის გაგზავნისას
    if (form) form.email.value = standView.inviteEmail;
    const key = form ? 'form' : 'create';
    if (box && standView.inviteScrolledTo !== key) {
      standView.inviteScrolledTo = key; // ერთხელ ფორმამდე (და ერთხელ „შენახვის“ ღილაკამდე), არა ყოველ გადახატვაზე
      setTimeout(() => box.scrollIntoView({ block: 'center' }), 0);
    }
  }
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
  const sg = $('#standSameGender', el);
  if (sg) sg.addEventListener('change', () => standDo((doc) => Ubnebi.stand.setRules(doc, { sameGender: sg.checked })));
  if (m.access && m.access.ready && standView.people === null) standLoadPeople();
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

/** მფლობელი: ფაილი Drive-ზე იქმნება პირველი ჩანაწერისას (ან ხელით), id კი კრების პარამეტრებში იწერება. */
async function standEnsureFile(manual) {
  if (standMode() || !StandStore.info.online || StandStore.info.fileId) return;
  if (!Drive.state.folder || Drive.state.folder.role !== 'owner') return;
  const doc = StandStore.doc;
  const used = Ubnebi.stand.COLLECTIONS.some((c) => doc[c].length);
  if (!manual && !used) return;
  const id = await StandStore.createFile();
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
    await standEnsureFile(manual);
    r = await StandStore.sync();
    standLastSync = Date.now();
    if (r.crowded) toast(_t('ერთ ცვლაში ორმა ერთდროულად ჩაწერა და ადგილებზე მეტი ადამიანი გამოვიდა: {list}. შეამოწმეთ.', { list: standSlotList(r.crowded.map((id) => Ubnebi.stand.byId(StandStore.doc.slots, id)).filter(Boolean)) }), 'error');
    if (manual && r.skipped) toast(StandStore.info.online ? _t('ცხრილი Drive-ზე ჯერ არ არის') : _t('ჯერ შედით Google-ით'), 'info');
    else if (manual && r.pushed) toast(_t('ცხრილი გაიგზავნა'));
    else if (manual && !r.needPick && !r.noAccess) toast(r.pulled ? _t('ცხრილი განახლდა') : _t('უკვე უახლესი ცხრილი გაქვთ'));
  } catch (e) {
    if (manual) toast(_t('სტენდის ცხრილი ვერ დასინქრონდა: {error}', { error: e.message }), 'error');
  }
  if (manual || (r && (r.pulled || r.needPick || r.noAccess))) renderStandIfOpen();
  else standRepaint();
  return r;
}
const renderStandIfOpen = () => view === 'stand' && standView.loaded && renderStand();

/** მთავარი სინქრონიზაციის შემდეგ: მაუწყებლების სია შეიძლება შეიცვალა — სარკე ახლდება და იგზავნება. */
async function standAfterMainSync() {
  if (!standOn() || standMode() || isDemo() || !LocalStore.standHint()) return;
  try {
    await StandStore.refresh();
    standView.loaded = true;
    if (StandStore.info.dirty || Date.now() - standLastSync > 30000) await standSync(false);
    else standRepaint();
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
 * სახელებს გადატანის უფლებას აძლევს (wrap). თუ შრიფტს სიგანე ზღუდავს და ქვემოთ ადგილი რჩება, სტრიქონებს აფართოებს (stretch),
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
  // ტექსტი ერთ ხაზზე უნდა დაეტიოს: სტრიქონები (შეხვედრების ქაღალდი) და სტენდის ცხრილის უჯრები
  const rows = [...box.querySelectorAll('div.stand-row, .stand-grid td')];
  const spills = () => rows.some((r) => r.scrollWidth > r.clientWidth + 1);
  const tryFit = (landscape, wrap) => {
    box.classList.toggle('paper-wrap', wrap);
    const w = ((landscape ? PAPER.h : PAPER.w) - 2 * PAPER.margin) * PAPER_MM;
    // 1,5% მარაგი: ბეჭდვისას ბრაუზერი ცოტა სხვანაირად ამრგვალებს
    const h = ((landscape ? PAPER.w : PAPER.h) - 2 * PAPER.margin) * PAPER_MM * 0.985;
    box.style.width = `${w}px`;
    box.style.setProperty('--paper-stretch', '1');
    for (let pt = PAPER.max; pt >= PAPER.min; pt -= 0.25) {
      const height = heightAt(pt);
      if (height > h || (!wrap && spills())) continue;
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
  if (!best.fits) best = pick(tryFit(false, true), tryFit(true, true));
  box.remove();
  return best;
}

const fitText = (fit) =>
  fit.fits
    ? _t('ერთ A4 ფურცელზე ეტევა ({dir}), შრიფტი {pt} pt.', { dir: fit.landscape ? _t('ჰორიზონტალურად') : _t('ვერტიკალურად'), pt: String(fit.pt).replace('.', ',') })
    : _t('ერთ A4 ფურცელზე არ ეტევა: დაახლოებით {n} გვერდი გამოვა. შეამცირეთ პერიოდი ან მონიშნეთ ნაკლები დღე და ნაწილებად დაბეჭდეთ.', { n: fit.pages });

/** წინასწარი ნახვა: ნამდვილი ზომის ფურცელი, დაპატარავებული ისე, რომ ფანჯარაში ჩაეტიოს. აბრუნებს fitPaper-ის შედეგს. */
function paperPreview(el, html, note) {
  const fit = fitPaper(html);
  const w = fit.landscape ? PAPER.h : PAPER.w;
  const h = fit.landscape ? PAPER.w : PAPER.h;
  el.innerHTML = `<div class="paper-sheet${fit.wrap ? ' paper-wrap' : ''}" style="--paper-pt:${fit.pt}pt;--paper-stretch:${fit.stretch};width:${w}mm;min-height:${h}mm;padding:${PAPER.margin}mm">${html}</div>`;
  el.firstElementChild.style.zoom = Math.min(1, (el.clientWidth - 16) / (w * PAPER_MM));
  if (note) {
    note.textContent = fitText(fit);
    note.className = fit.fits ? 'hint' : 'notification notification--warning';
  }
  return fit;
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
function standPrintParts() {
  const parts = Ubnebi.stand.parts(StandStore.doc, standRange());
  const anyAll = parts.some((x) => x.who === 'all');
  return parts.map((x) => ({ ...x, checked: !anyAll || x.who === 'all' }));
}

const standPaper = (keys) => {
  const S = Ubnebi.stand;
  const doc = StandStore.doc;
  return Views.stand.paper({
    title: _t('სტენდის განრიგი'),
    sub: `${S.rangeTitle(standRange())}${doc.congregationName ? ` · ${doc.congregationName}` : ''}`,
    cols: standCols(doc, S.columns(doc, standRange(), null, keys), null),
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

/** ბეჭდვის ფანჯარა: რომელი დღეები და ვისი ცვლები დაიბეჭდოს, წინასწარი ნახვით; იქვე Excel. */
function standPrintForm() {
  const S = Ubnebi.stand;
  const doc = StandStore.doc;
  const range = standRange();
  const parts = standPrintParts();
  if (!parts.length) return toast(_t('ამ პერიოდში ცვლები არ არის.'), 'info');
  openModal({
    title: _t('ბეჭდვა — {period}', { period: S.rangeTitle(range) }),
    wide: true,
    body: Views.stand.printForm({ parts: parts.map((x) => ({ key: x.key, label: `${S.dayName(x.weekday)} · ${standWho(x.who)}`, checked: x.checked })) }),
    onMount: (modal) => {
      const form = $('#standPrintForm', modal);
      const keys = () => new FormData(form).getAll('part');
      let fit = null;
      const show = () => (fit = paperPreview($('#standPreview', modal), standPaper(keys()), $('#standFit', modal)));
      show();
      form.addEventListener('change', show);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const k = keys();
        if (!k.length) return toast(_t('არაფერია არჩეული.'), 'info');
        printHtml(standPaper(k), fit);
      });
      $('#standXlsx', modal).addEventListener('click', () => {
        const k = keys();
        if (!k.length) return toast(_t('არაფერია არჩეული.'), 'info');
        saveXlsx([S.monthSheet(doc, range, null, k)], `${_t('სტენდი')} ${S.rangeKey(range)}`);
      });
    },
  });
}

function standSlotForm(id) {
  const S = Ubnebi.stand;
  const slot = id ? S.byId(StandStore.doc.slots, id) : null;
  const today = Ubnebi.dates.localDate();
  const range = standRange();
  openModal({
    title: slot ? _t('ცვლის რედაქტირება') : _t('ახალი ცვლა'),
    body: Views.stand.slotForm({ slot, date: today >= range.from && today <= range.to ? today : range.from, whos: standWhos(), max: S.MAX_PER_SLOT }),
    onMount: (modal) =>
      $('#standSlotForm', modal).addEventListener('submit', async (e) => {
        e.preventDefault();
        const b = formBody(e.target);
        const r = await standDo((doc) => (slot ? S.slots.update(doc, slot.id, b) : S.slots.create(doc, b)));
        if (!r.ok) return;
        // სხვა პერიოდის თარიღი — ცხრილი იმ პერიოდზე გადადის, რომ ახალი ცვლა ჩანდეს
        standView.range = S.periodRange(StandStore.doc.rules, b.date);
        closeModal(false);
        renderStand();
      }),
  });
}

function standAssignForm(id) {
  const S = Ubnebi.stand;
  const doc = StandStore.doc;
  const slot = S.byId(doc.slots, id);
  if (!slot) return;
  const counts = S.memberCounts(doc, standRange());
  const groupOf = new Map(doc.groups.map((g) => [g.id, g.name]));
  const members = doc.members
    .filter((m) => m.active || slot.memberIds.includes(m.id))
    .map((m) => ({
      id: m.id,
      name: m.name,
      gender: m.gender,
      pioneer: m.pioneer,
      group: groupOf.get(m.groupId) || '',
      count: counts.get(m.id) || 0,
      checked: slot.memberIds.includes(m.id),
      why: standWhy(S.whyNot(doc, slot, m)),
      inactive: !m.active,
    }))
    // ჯერ ისინი, ვინც ერგება; შიგნით — ვინც ამ პერიოდში ნაკლებჯერ არის
    .sort((a, b) => !!a.why - !!b.why || a.count - b.count || a.name.localeCompare(b.name));
  openModal({
    title: `${S.dayName(S.weekdayOf(slot.date), true)} ${slot.date.slice(8, 10)}.${slot.date.slice(5, 7)} · ${slot.from}–${slot.to}${slot.who === 'pioneers' ? ` · ${_t('პიონერები')}` : ''}`,
    body: Views.stand.assignForm({ members, notes: slot.notes, want: slot.count }),
    onMount: (modal) => {
      const search = $('#standAssignSearch', modal);
      if (search)
        search.addEventListener('input', () => {
          const q = search.value.trim().toLowerCase();
          $$('.stand-pick__row', modal).forEach((r) => (r.hidden = !!q && !r.dataset.name.includes(q)));
        });
      $('#standAssignForm', modal).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        // ფანჯრის გახსნის შემდეგ ამ ცვლაში სხვაც შეიძლება ჩაეწერა: იგზავნება მხოლოდ ის, რაც აქ შეიცვალა
        const picked = fd.getAll('m');
        const notes = String(fd.get('notes') || '');
        const r = await standDo((d) => {
          const now = S.byId(d.slots, slot.id);
          const kept = ((now && now.memberIds) || []).filter((x) => picked.includes(x) || !slot.memberIds.includes(x));
          return S.slots.update(d, slot.id, { memberIds: [...new Set([...kept, ...picked.filter((x) => !slot.memberIds.includes(x))])], ...(notes !== (slot.notes || '') ? { notes } : {}) });
        });
        if (r.ok) closeModal(false);
      });
    },
  });
}

async function standCopy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch (e) {
    openModal({ title: _t('ტექსტი'), body: `<textarea class="copy-area" rows="12" readonly>${esc(text)}</textarea>` });
  }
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

async function standInvite(form) {
  const id = StandStore.info.fileId;
  const email = String(new FormData(form).get('email') || '').trim();
  const btn = $('button[type=submit]', form);
  btn.disabled = true;
  try {
    const link = standLink(id, state.settings.congregationName);
    await Drive.stand.invite(id, email, _t('მოგიწვიეთ სტენდის ცხრილის შესავსებად. გახსენით ეს ბმული: {link}', { link }));
    toast(_t('{email} მოწვეულია. გაუგზავნეთ ბმულიც.', { email }));
    standView.inviteEmail = '';
    standView.people = null;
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
    renderStand();
  },
  'stand-sync': () => standSync(true),
  'stand-create': () => standSync(true),
  'stand-fill': async () => {
    const r = await standDo((doc) => Ubnebi.stand.fillMonth(doc, standRange()));
    if (r.ok) toast(r.value ? _t('დაემატა {n} ცვლა', { n: r.value }) : _t('ამ პერიოდის ყველა ცვლა უკვე ცხრილშია'), r.value ? 'ok' : 'info');
  },
  'stand-clear-empty': async () => {
    if (!(await confirmDialog(_t('წაიშლება ამ პერიოდის ყველა ცვლა, რომელშიც არავინ წერია. გავაგრძელო?'), { okLabel: _t('წაშლა'), danger: true }))) return;
    standDo((doc) => Ubnebi.stand.clearEmpty(doc, standRange()));
  },
  'stand-slot-add': () => standSlotForm(null),
  'stand-slot-edit': (id) => standSlotForm(id),
  'stand-slot-del': async (id) => {
    const s = Ubnebi.stand.byId(StandStore.doc.slots, id);
    if (!s) return;
    if (s.memberIds.length && !(await confirmDialog(_t('ამ ცვლაში ადამიანები არიან ჩაწერილი. წავშალო?'), { okLabel: _t('წაშლა'), danger: true }))) return;
    standDo((doc) => Ubnebi.stand.slots.remove(doc, id));
  },
  'stand-assign': (id) => standAssignForm(id),
  'stand-auto': async () => {
    const r = await standDo((doc) => Ubnebi.stand.autoAssign(doc, standRange(), null, { today: Ubnebi.dates.localDate() }));
    if (!r.ok) return;
    const { filled, short } = r.value;
    if (short) toast(_t('{filled} ცვლა შეივსო, {short} ცვლას შესაფერისი ადამიანი არ ეყო — შეავსეთ ხელით', { filled, short }), 'info');
    else toast(filled ? _t('{n} ცვლა შეივსო', { n: filled }) : _t('ყველა ცვლა უკვე სავსეა'), filled ? 'ok' : 'info');
  },
  'stand-clear-assigned': async () => {
    if (!(await confirmDialog(_t('ამ პერიოდის ყველა ცვლიდან მაუწყებლები ამოიშლება (ხელით ჩაწერილებიც); ცვლები რჩება. გავაგრძელო?'), { okLabel: _t('გასუფთავება'), danger: true }))) return;
    standDo((doc) => Ubnebi.stand.clearAssigned(doc, standRange()));
  },
  'stand-pattern-add': () => standPatternForm(null),
  'stand-pattern-edit': (id) => standPatternForm(id),
  'stand-pattern-del': (id) => standDo((doc) => Ubnebi.stand.pattern.remove(doc, id)),
  'stand-print': () => standPrintForm(),
  'stand-copy-month': () => standCopy(Ubnebi.stand.monthText(StandStore.doc, standRange()), _t('ცხრილის ტექსტი დაკოპირდა')),
  'stand-share-month': async () => {
    const text = Ubnebi.stand.monthText(StandStore.doc, standRange());
    try {
      await navigator.share({ text });
    } catch (e) {
      if (e.name !== 'AbortError') standCopy(text, _t('ცხრილის ტექსტი დაკოპირდა'));
    }
  },
  'stand-copy-member': (id) => standCopy(Ubnebi.stand.memberText(StandStore.doc, id, standRange()), _t('ტექსტი დაკოპირდა')),
  'stand-copy-link': () => standCopy($('#standLink').value, _t('ბმული დაკოპირდა')),
  'stand-revoke': async (pid) => {
    if (!(await confirmDialog(_t('ამ ადამიანს სტენდის ცხრილზე წვდომა მოეხსნება. გავაგრძელო?'), { okLabel: _t('მოხსნა'), danger: true }))) return;
    try {
      await Drive.stand.revoke(StandStore.info.fileId, pid);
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
  if (view === 'stand' && Date.now() - standLastSync > 30000) standSync(false);
});
if (window.StandStore) StandStore.onChange(() => standRepaint());
