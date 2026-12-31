'use strict';
/* კრების მენეჯერი — „წევრები და წვდომა“: ვის რა აბარია, მოწვევა, როლის შეცვლა და წვდომის მოხსნა.
   სია ორი წყაროდან იკრიბება: კრების საქაღალდის წევრები (Drive.members) და ვისაც მხოლოდ ცალკე ფაილი აქვს
   (სტენდის ცხრილი, ჯგუფის ანგარიშები). უფლებების წესები src/roles.js-შია, იერსახე — views/access.js-ში. */

/** რომელი გვერდია: p = 'home' | 'role' | 'add' | 'person'; f — ფორმის შევსებული ველები (გვერდი რომ თავიდან დაიხატოს) */
let accessNav = { p: 'home', tab: 'roles' };
/** ბოლოს ჩამოსული სია: { folder, list, sep: null (ჯერ იტვირთება) | separatePeople() } */
let accessData = null;
let accessLoad = 0;

/** მოკლე სახელი, იკონა და ერთი წინადადება: რას აკეთებს */
const ACCESS_ROLES = {
  'p-service': [_t('უბნების მომსახურე'), 'hand-out', _t('გასცემს და იბარებს უბნებს, ასწორებს ისტორიას.')],
  'p-create': [_t('უბნების შემქმნელი'), 'map', _t('ხაზავს საზღვრებს, აწყობს ბარათებს და ცვლის რუკას.')],
  'p-secretary': [_t('მდივანი'), 'doc', _t('განაგებს მაუწყებლების სიას და ყველა ჯგუფის ანგარიშებს.')],
  'p-groups': [_t('სამქადაგებლო ჯგუფები'), 'users', _t('ადგენს სამქადაგებლო ჯგუფებს.')],
  overseer: [_t('ჯგუფის ზედამხედველი'), 'user', _t('ხედავს და ავსებს მხოლოდ თავისი ჯგუფის ანგარიშებს.')],
  'p-midweek': [_t('შუა კვირის განრიგი'), 'calendar', _t('ადგენს შუა კვირის შეხვედრის განრიგს.')],
  'p-weekend': [_t('საგუშაგო განრიგი'), 'calendar', _t('ადგენს საგუშაგო კოშკის შესწავლის განრიგს.')],
  'p-stand': [_t('სტენდი'), 'stand', _t('ადგენს სტენდის ცხრილს. თუ სხვა არაფერი აბარია, კრების დანარჩენი მონაცემები არ უჩანს.')],
  'p-cleaning': [_t('დარბაზის დალაგება'), 'home', _t('ადგენს დარბაზის დალაგების განრიგს.')],
  'p-finance': [_t('ფინანსები'), 'wallet', _t('წერს თვის ჯამებს და ამზადებს განცხადებას კრებისთვის.')],
  editor: [_t('სრული წვდომა'), 'unlock', _t('ცვლის ყველაფერს, ანგარიშების გარდა. ადამიანებს მხოლოდ მფლობელი იწვევს.')],
  reader: [_t('მხოლოდ ნახვა'), 'eye', _t('ხედავს კრების მონაცემებს, მაგრამ ვერაფერს ცვლის.')],
};
const accessWide = (key) => key === 'editor' || key === 'reader';

/** სახელი, იკონა და აღწერა; მფლობელმა მზა როლს სახელი თუ შეუცვალა — ის სახელი. */
function accessRole(key) {
  const D = Ubnebi.domain;
  const stored = allRoles().find((r) => r.id === key);
  const known = ACCESS_ROLES[key];
  const preset = D.PRESET_ROLES.find((r) => r.id === key);
  if (known && !(stored && preset && _t(stored.name) !== preset.name)) return { key, name: known[0], icon: known[1], text: known[2], wide: accessWide(key) };
  const role = stored || D.roleFor(state.settings, key) || { name: key, caps: [] };
  return { key, name: _t(role.name), icon: known ? known[1] : 'settings', text: role.caps.map((c) => D.CAPS[c]).filter(Boolean).join(', '), wide: false };
}
const accessDuties = () => Ubnebi.domain.pickablePresets().map((p) => ({ id: p.id, name: accessRole(p.id).name, text: accessRole(p.id).text }));
/** რა წვდომა შეიძლება ჰქონდეს: ცალკე საქმეები, საკუთარი როლი, ყველაფერი ან მხოლოდ ნახვა. has — ახლანდელი როლი */
function accessModes(has = '') {
  const custom = allRoles().filter((r) => r.id !== 'editor' && !Ubnebi.domain.comboParts(r.id) && (r.id !== 'dispatcher' || has === r.id));
  // „კონკრეტული“ ბოლოშია: საქმეების სია პირდაპირ მის ქვეშ იხსნება და სხვა არჩევანს არ ეკუთვნის
  return [...['editor', 'reader', ...custom.map((r) => r.id)].map((id) => ({ id, name: accessRole(id).name, text: accessRole(id).text })), { id: 'duties', name: _t('კონკრეტული პასუხისმგებლობები'), text: _t('მხოლოდ იმას ცვლის, რასაც ქვემოთ მონიშნავთ.') }];
}
/** სრული წვდომა ამ საქმესაც მოიცავს? (ანგარიშები მასში არ შედის) */
const accessInEditor = (id) => ((Ubnebi.domain.PRESET_ROLES.find((r) => r.id === id) || {}).caps || ['reports']).every((c) => c !== 'reports');
const accessGroupList = () => (state.settings.groups || []).map((g) => ({ id: g.id, name: groupLabel(g.id, g.name) }));
const accessOwner = () => !!Drive.state.folder && Drive.state.folder.role === 'owner';

/** ერთიანი სია: ვის რა აბარია. keys — რომელ ბოქსებშია. */
function accessPeople() {
  const D = Ubnebi.domain;
  const s = state.settings;
  const c = D.canonEmail;
  const out = [];
  const sep = new Map(((accessData.sep && accessData.sep.rows) || []).map((r) => [r.id, r]));
  const describe = (p) => {
    const names = p.keys.filter((k) => k !== 'overseer').map((k) => accessRole(k).name);
    if (p.groupNames) names.push(_t('ჯგუფის ზედამხედველი: {groups}', { groups: p.groupNames }));
    p.duties = p.kind === 'owner' ? _t('მფლობელი') : names.join(', ');
    return p;
  };
  for (const q of accessData.list) {
    const email = q.emailAddress || '';
    const given = D.nameOf(s, email) || '';
    const roleId = D.roleIdOf(s, email);
    const sees = q.role === 'writer' && roleId === D.VIEW_ROLE;
    const kind = sees ? 'reader' : q.role;
    const lost = kind === 'writer' && !!roleId && !D.roleFor(s, roleId);
    const warn = lost ? 'lost' : kind === 'writer' && !roleId ? 'unassigned' : '';
    const parts = roleId ? D.comboChecked(roleId) : [];
    const own = sep.get(q.id) || {};
    sep.delete(q.id);
    const gids = kind === 'writer' ? overseerOf(email) : [];
    const keys =
      kind === 'owner' ? ['editor'] : kind === 'reader' ? ['reader'] : lost ? [] : !roleId ? (s.strictRoles ? [] : ['editor']) : parts.length ? [...parts] : [roleId];
    if (own.stand && !keys.includes('p-stand')) keys.push('p-stand');
    const groupsText = [...new Set([groupNames(gids), own.reports && own.reports.names].filter(Boolean))].join(', ');
    if (gids.length || own.reports) keys.push('overseer');
    out.push(
      describe({
        id: q.id, email, given, name: given || q.displayName || email, isMe: c(email) === c(Drive.state.email || ''), kind, drive: q.role, roleId, parts, gids, keys, warn,
        groupNames: groupsText, stand: own.stand || '', reports: own.reports || null,
      })
    );
  }
  for (const r of sep.values()) {
    const keys = [r.stand && 'p-stand', r.reports && 'overseer'].filter(Boolean);
    out.push(describe({ id: r.id, email: r.email, given: r.given, name: r.name, isMe: false, kind: 'separate', roleId: null, parts: [], gids: [], keys, warn: '', groupNames: r.reports ? r.reports.names : '', stand: r.stand, reports: r.reports }));
  }
  return out;
}
const accessPerson = (id) => accessPeople().find((p) => p.id === id);
/** ადამიანის გვერდის ფორმა ისე, როგორც ახლა შენახულია */
const accessSaved = (p) => ({ mode: p.kind === 'reader' ? 'reader' : p.parts.length ? 'duties' : p.warn === 'lost' || (p.warn && state.settings.strictRoles) ? '' : p.roleId || 'editor', duties: p.parts, gids: p.gids });
/** ადამიანის გვერდზე რამე შეიცვალა და ჯერ არ შენახულა */
function accessUnsaved() {
  const p = accessNav.p === 'person' && accessNav.touched && accessPerson(accessNav.id);
  if (!p) return false;
  const key = (f) => JSON.stringify([f.mode, f.mode === 'duties' ? [...f.duties].sort() : [], f.mode && f.mode !== 'reader' ? [...f.gids].sort() : []]);
  return key(accessSaved(p)) !== key(accessNav.f);
}

/* ---------------- გვერდები ---------------- */
function accessGo(nav) {
  accessNav = { tab: accessNav.tab, ...nav };
  accessPaint();
  const box = $('#accessPanel');
  if (box) box.scrollIntoView({ block: 'nearest' });
  if (window.scrollY > 0) window.scrollTo(0, 0);
}

/** საიდან მოვიდა → უკან დაბრუნების ღილაკი */
const accessBack = () => (accessNav.from ? [`role:${accessNav.from}`, accessRole(accessNav.from).name] : ['tab:people', _t('ადამიანები')]);

function accessHtml() {
  const V = Views.access;
  const owner = accessOwner();
  const s = state.settings;
  const base = { owner, strict: !!s.strictRoles };
  const people = accessPeople();
  const loading = owner && !accessData.sep;
  const nav = accessNav;
  if (owner && nav.p === 'role') {
    const r = accessRole(nav.r);
    // ბოქსში ის წერია, ვისაც საქმე აბარია; სრული წვდომით კი სხვასაც შეუძლია
    const can = accessDuties().some((d) => d.id === nav.r) && accessInEditor(nav.r) ? people.filter((p) => p.keys.includes('editor') && !p.keys.includes(nav.r)) : [];
    return V.role({ ...base, ...r, loading: loading && ['p-stand', 'overseer'].includes(nav.r), people: people.filter((p) => p.keys.includes(nav.r)), can: can.map((p) => p.name), canOwner: can.every((p) => p.kind === 'owner') });
  }
  if (owner && nav.p === 'add') {
    const p = nav.who && people.find((x) => x.id === nav.who);
    const f = (nav.f = nav.f || { name: p ? p.name : '', email: '', level: 'duties', duties: [], overseer: false, group: (accessGroupList()[0] || {}).id || '', message: _t('გიწვევთ კრების უბნების პროგრამაში. გახსენით ეს ბმული და შედით Google-ით: {link}', { link: inviteLink(Drive.state.folder, location.origin + location.pathname) }), open: false });
    const duty = !nav.r || nav.r === 'overseer' || (Ubnebi.domain.comboParts(nav.r) || []).length;
    return V.add({
      key: nav.r || '',
      name: nav.r ? accessRole(nav.r).name : '',
      back: nav.r ? [`role:${nav.r}`, accessRole(nav.r).name] : p && nav.whoFrom ? [`person:${p.id}`, p.name] : ['tab:people', _t('ადამიანები')],
      f,
      role: !nav.r ? f.level : duty ? 'duties' : nav.r === 'reader' ? 'reader' : `writer:${nav.r}`,
      levels: accessModes().map((x) => ({ ...x, id: x.id === 'duties' || x.id === 'reader' ? x.id : `writer:${x.id}` })),
      duties: accessDuties(),
      groups: accessGroupList(),
      who: p ? { p, note: accessWhoNote(p, nav.r || f.level.replace(/^writer:|^duties$/, '')) } : null,
    });
  }
  if (owner && nav.p === 'person') {
    const p = people.find((x) => x.id === nav.id);
    if (p) {
      const f = (nav.f = (nav.touched && nav.f) || accessSaved(p)); // ხელუხლებელი ფორმა ახლანდელ მონაცემს მიჰყვება
      const h = s.handover || null;
      return V.onePerson({
        ...base,
        p,
        f,
        back: accessBack(),
        handover: h && Ubnebi.domain.canonEmail(h.to) === Ubnebi.domain.canonEmail(p.email) ? h : null,
        canHand: !h && p.drive === 'writer' && p.kind === 'writer' && !p.isMe,
        memberNames: accessMemberNames(),
        modes: accessModes(p.roleId),
        duties: accessDuties(),
        groups: accessGroupList(),
      });
    }
    accessNav = { p: 'home', tab: 'people' }; // ამასობაში სიიდან გაქრა
  }
  const D = Ubnebi.domain;
  const used = new Set(people.flatMap((p) => p.keys));
  const keys = [...D.pickablePresets().map((p) => p.id)];
  keys.splice(keys.indexOf('p-groups') + 1, 0, 'overseer');
  // საკუთარი როლები ყოველთვის ჩანს, „უბნების გამცემი“ — მხოლოდ თუ ვინმეს აქვს
  keys.push(...allRoles().filter((r) => r.id !== 'editor' && !D.comboParts(r.id) && (r.id !== 'dispatcher' || used.has(r.id))).map((r) => r.id), 'editor', 'reader');
  return V.home({
    ...base,
    handover: s.handover || null,
    tab: accessNav.tab,
    people,
    error: (accessData.sep && accessData.sep.error) || '',
    boxes: keys.map((k) => ({ ...accessRole(k), names: people.filter((p) => p.keys.includes(k)).map((p) => p.name), loading: loading && ['p-stand', 'overseer'].includes(k) })),
  });
}
const accessMemberNames = () => [...new Set(state.members.map((x) => x.name).filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** ვინც უკვე იყენებს პროგრამას: რა აბარია და რა მოუვა ახალი საქმით (key '' — საქმეები ფორმაში ინიშნება) */
function accessWhoNote(p, key) {
  const now = _t('უკვე იყენებს პროგრამას: {email}. ახლა აბარია: {duties}.', { email: p.email, duties: p.duties || '—' });
  const duty = !!key && !!(Ubnebi.domain.comboParts(key) || []).length;
  let next = _t('ახალი საქმე დაემატება.');
  if (key !== 'overseer' && p.kind !== 'separate') {
    if (p.roleId === 'editor' && duty && accessInEditor(key)) next = _t('სრული წვდომა ამ საქმესაც მოიცავს, დამატება არ სჭირდება.');
    else if (p.roleId === 'editor' && !key) next = _t('სრული წვდომა ყველა საქმეს მოიცავს, ანგარიშების გარდა.');
    else if (key && (!duty || !p.parts.length)) next = _t('ამას ჩაანაცვლებს „{name}“.', { name: accessRole(key).name });
    else if (!key && !p.parts.length) next = _t('მონიშნული საქმეები ამას ჩაანაცვლებს.');
  }
  return `${now} ${next}`;
}

/** გვერდის დახატვა უკვე ჩამოსული სიით. keep — შევსებულ ფორმას ფონური განახლება არ ეხება. */
function accessPaint(keep) {
  const el = $('#drvMembers');
  if (!el || !accessData || !Drive.state.folder) return;
  // მოწყობილობები და დროებითი ბმული მხოლოდ მთავარ სიაზე ჩანს
  const sub = accessOwner() && accessNav.p !== 'home';
  $('#view-settings').classList.toggle('acc-sub', sub);
  if (keep && el.childElementCount && $('form', el) && (accessNav.p === 'add' || accessNav.touched)) return accessPicks();
  const html = accessHtml();
  if (keep && el._html === html) return;
  el._html = html;
  el.innerHTML = html;
  accessPicks();
  accessBind(el);
  backSync(); // „უკან“ ღილაკმა იცოდეს, რომელი გვერდია ღია
}

function accessBind(el) {
  const f = $('#drvInvite', el);
  if (f) {
    const read = () => {
      const m = { name: f.name.value, email: accessNav.who ? '' : f.email.value };
      if (f.overseer && !accessNav.r) Object.assign(m, { duties: inviteDuties(f), overseer: f.overseer.checked });
      if (!accessNav.r) m.level = f.role.value;
      if (f.group) m.group = f.group.value;
      if (f.message) Object.assign(m, { message: f.message.value, open: $('details', f).open });
      Object.assign(accessNav.f, m);
    };
    f.addEventListener('input', (e) => {
      read();
      if (e.target.name !== 'name') return;
      if (accessNav.who && !accessNav.whoFrom) {
        // სახელი შეიცვალა — ეს უკვე სხვა ადამიანია
        accessNav.who = '';
        accessPaint();
        const n = $('#drvInvite [name=name]');
        n.focus();
        n.setSelectionRange(n.value.length, n.value.length);
      }
      accessHits();
    });
    f.addEventListener('change', () => {
      if ($('#inviteScope', f)) inviteScopePaint(f);
      else if (f.overseer) $('#inviteGroupBox', f).hidden = !f.overseer.checked;
      read();
      if (accessNav.r) return;
      const { level } = accessNav.f;
      $('#accPick', f).hidden = level !== 'duties';
      const p = accessNav.who && accessPerson(accessNav.who);
      if (p) $('#accWho', f).textContent = accessWhoNote(p, level.replace(/^writer:|^duties$/, ''));
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      read();
      const btn = $('button[type=submit]', f);
      const p = accessNav.who && accessPerson(accessNav.who);
      accessBusy(btn, () => (p && p.kind !== 'separate' ? accessAddDuty(p, f) : accessInvite(f)));
    });
    if ($('#inviteScope', f)) inviteScopePaint(f);
    else if (f.overseer) $('#inviteGroupBox', f).hidden = !f.overseer.checked;
  }
  const pf = $('#accPerson', el);
  if (pf) {
    const show = () => {
      const { mode } = accessNav.f;
      $('#accDuties', pf).hidden = mode !== 'duties';
      if ($('#accGroups', pf)) $('#accGroups', pf).hidden = !mode || mode === 'reader';
    };
    pf.addEventListener('change', () => {
      accessNav.touched = true;
      accessNav.f = { mode: ($('input[name=mode]:checked', pf) || {}).value || '', duties: $$('input[name=duty]:checked', pf).map((x) => x.value), gids: $$('input[name=group]:checked', pf).map((x) => x.value) };
      show();
    });
    pf.addEventListener('submit', (e) => {
      e.preventDefault();
      const p = accessPerson(accessNav.id);
      if (p) accessBusy($('button[type=submit]', pf), () => accessSave(p, accessNav.f));
    });
    show();
  }
  const cancel = $('#handoverCancel', el);
  if (cancel) cancel.addEventListener('click', () => cancelHandover(cancel, $('#accessPanel')));
}

/** დაჭერები (ერთხელ ებმის #drvMembers-ს) */
async function accessClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.acc !== undefined) {
    if (accessUnsaved() && !(await confirmDialog(_t('ცვლილებები არ შეგინახავთ. თუ გახვალთ, დაიკარგება.'), { okLabel: _t('შეუნახავად გასვლა'), noLabel: _t('დარჩენა'), danger: true }))) return;
    const at = d.acc.indexOf(':');
    const [p, v] = at < 0 ? [d.acc, ''] : [d.acc.slice(0, at), d.acc.slice(at + 1)];
    if (p === 'tab') accessGo({ p: 'home', tab: v });
    else if (p === 'role') accessGo({ p, r: v });
    else if (p === 'add') {
      accessGo({ p, r: v });
      if (!$('#accPeople').childElementCount) $('#drvInvite [name=name]').focus({ preventScroll: true }); // კლავიატურა სიას დაფარავდა
    } else if (p === 'more') accessGo({ p: 'add', r: '', who: v, whoFrom: true });
    else if (p === 'person') accessGo({ p, id: v, from: accessNav.p === 'role' ? accessNav.r : '' });
    else accessGo({ p: 'home' });
  } else if (d.accAll !== undefined) {
    accessNav.all = true;
    accessPicks();
  } else if (d.accWho) {
    Object.assign(accessNav, { who: d.accWho });
    accessNav.f.name = accessPerson(d.accWho).name;
    accessPaint();
  } else if (d.accName) {
    accessNav.f.name = $('#drvInvite').name.value = d.accName;
    $('#accHits').innerHTML = '';
    $('#drvInvite').email.focus();
  } else if (d.accDrop) {
    const p = accessPerson(d.accDrop);
    if (p) accessBusy(b, () => accessDrop(p, accessNav.r));
  } else if (d.copyLink) reportsCopy(d.copyLink, _t('ბმული დაკოპირდა'));
  else if (d.handover) offerHandover(d.handover, $('#accessPanel'));
  else if (d.revoke) {
    const p = accessPerson(d.revoke);
    if (p) accessBusy(b, () => accessRevoke(p));
  } else if (d.rename) accessRename(d.rename, d.name);
}

/** ვისი არჩევა შეიძლება: მფლობელს და იმას, ვისაც ეს საქმე უკვე აბარია, არ სთავაზობს (ზედამხედველს მეორე ჯგუფიც შეიძლება მიეცეს) */
const accessPickable = (people, key) => people.filter((p) => p.kind !== 'owner' && !(key && key !== 'overseer' && p.keys.includes(key)));
const ACCESS_PICKS = 5; // მეტი „ახალი ადამიანის“ ველებს ძალიან ქვემოთ ჩასწევდა
function accessPicks() {
  const el = $('#accPeople');
  if (!el) return;
  const all = accessNav.who ? [] : accessPickable(accessPeople(), accessNav.r);
  const people = accessNav.all ? all : all.slice(0, ACCESS_PICKS);
  const html = Views.access.picks({ people, more: all.length - people.length });
  if (el._html !== html) el.innerHTML = el._html = html;
}

function accessHits() {
  const el = $('#accHits');
  if (!el) return;
  const q = accessNav.f.name.trim().toLowerCase();
  if (!q || accessNav.who) return void (el.innerHTML = '');
  const all = accessPeople();
  const people = accessPickable(all, accessNav.r).filter((p) => p.name.toLowerCase().includes(q)).slice(0, 5);
  const taken = new Set(all.map((p) => p.name));
  el.innerHTML = Views.access.hits({ people, names: accessMemberNames().filter((n) => n.toLowerCase().includes(q) && !taken.has(n) && n !== accessNav.f.name).slice(0, 6) });
}

async function accessRename(email, name) {
  const n = await renameDialog(email, name);
  if (n === null) return;
  try {
    await setPersonName(email, n);
    toast(_t('სახელი შეინახა'));
  } catch (e) {
    toast(e.message, 'error');
  }
  const box = $('#accessPanel');
  if (box) loadDriveMembers(box);
}

/**
 * Drive-ზე ცვლილებას რამდენიმე წამი სჭირდება: სია მკრთალდება და ჩანს „მუშავდება…“.
 * სანამ კითხვის ფანჯარა ღიაა, ნიშანი არ ჩანს — ჯერ არაფერი მუშავდება. წამიერ მოქმედებაზე არ ციმციმებს,
 * მოქმედების მიერ უკვე ნაჩვენებ შეტყობინებას (მაგ. შეცდომას) კი არ ფარავს.
 */
function accessWorking() {
  const el = $('#drvMembers');
  let hide = null;
  let shown = false;
  let seq = toastSeq;
  const tick = () => {
    const asking = !!$('#modal-root').children.length;
    if (el) el.toggleAttribute('aria-busy', !asking);
    if (asking) {
      if (hide) hide();
      hide = null;
      shown = false;
      seq = toastSeq;
    } else if (!shown && seq === toastSeq) {
      hide = toastWorking(_t('მუშავდება, რამდენიმე წამი დაელოდეთ…'));
      shown = true;
    }
  };
  const timer = setInterval(tick, 150);
  return () => {
    clearInterval(timer);
    if (el) el.removeAttribute('aria-busy');
    if (hide) hide();
  };
}

/** მოქმედება Drive-ზე: შუაში გვერდი თავიდან არ იხატება; ბოლოს სია ახლდება. */
async function accessBusy(btn, fn) {
  if (btn) btn.disabled = true;
  settingsBusy++;
  const stop = accessWorking();
  try {
    await fn();
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    stop();
    settingsBusy--;
    if (btn) btn.disabled = false;
    if (view === 'settings') renderSettings();
    renderSync();
  }
}

/* ---------------- სიის ჩამოტვირთვა ---------------- */
async function loadDriveMembers(box) {
  const el = $('#drvMembers', box);
  if (!el) return;
  if (!el.dataset.bound) {
    el.dataset.bound = '1';
    el.addEventListener('click', accessClick);
  }
  const folder = Drive.state.folder.id;
  const run = ++accessLoad;
  if (accessData && accessData.folder !== `${folder}|${Drive.state.email}`) accessData = null;
  if (accessData) accessPaint();
  const live = () => run === accessLoad && el.isConnected && Drive.state.folder && Drive.state.folder.id === folder;
  let list;
  try {
    list = await Drive.members();
  } catch (e) {
    if (live() && !accessData) el.innerHTML = accessOwner() ? `<p class="hint">${esc(_t('სია ვერ ჩამოვიდა: {error}', { error: e.message }))}</p>` : '';
    return;
  }
  if (!live()) return;
  accessData = { folder: `${folder}|${Drive.state.email}`, list, sep: accessData && accessData.sep };
  accessPaint(true);
  if (!accessOwner()) return;
  const sep = await separatePeople(list).catch((e) => ({ rows: [], full: [], error: e.message }));
  if (!live()) return;
  accessData.sep = sep;
  accessPaint(true);
}

/**
 * ვისაც მხოლოდ ცალკე ფაილი აქვს გაზიარებული (სტენდის ცხრილი, ანგარიშები): კრების საქაღალდის წევრებში ისინი არ ჩანან,
 * ამიტომ სია თვითონ ფაილებიდან იკრიბება. folder — კრების საქაღალდის წევრები (Drive.members).
 */
async function separatePeople(folder) {
  await Promise.all([StandStore.ready, ReportsStore.ready]);
  const canon = Ubnebi.domain.canonEmail;
  const s = state.settings;
  const standId = StandStore.info.fileId;
  const repId = ReportsStore.info.fileId;
  const inFolder = new Map(folder.map((p) => [p.id, p]));
  const rows = new Map();
  const row = (p) => {
    if (!rows.has(p.id)) rows.set(p.id, { id: p.id, email: p.emailAddress || '', google: p.displayName || '', member: inFolder.has(p.id), stand: '', reports: null });
    return rows.get(p.id);
  };
  const errors = [];
  let full = [];
  const loads = [];
  if (standId)
    loads.push(
      Drive.stand.people(standId).then((list) => list.forEach((p) => (row(p).stand = standLink(standId, s.congregationName))))
    );
  if (repId)
    loads.push(
      (async () => {
        const index = Ubnebi.reports.normalizeIndex(await Drive.reports.fetch(repId));
        const [listed, ...perGroup] = await Promise.all([repId, ...index.groups.map((g) => g.fileId)].map((id) => Drive.reports.people(id)));
        full = index.full || [];
        for (const p of listed) {
          // მდივანს ანგარიშები როლით აქვს: ის ზემოთ, წევრების სიაშია
          const byRole = inFolder.has(p.id) && Object.keys(s.roleOf || {}).some((e) => canon(e) === canon(p.emailAddress || '')) && Ubnebi.domain.capsOf(s, p.emailAddress).includes('reports');
          if (byRole) continue;
          const mine = index.groups.filter((g, i) => perGroup[i].some((x) => x.id === p.id));
          const all = index.full ? full.includes(p.id) : mine.length > 1 && mine.length === index.groups.length;
          const fileIds = mine.map((g) => g.fileId);
          row(p).reports = {
            all,
            fileIds: [repId, ...fileIds],
            names: all ? _t('ყველა ჯგუფი') : mine.map((g) => groupLabel(g.id, g.name)).join(', ') || '—',
            link: reportsLink(repId, fileIds, s.congregationName, !all),
          };
        }
      })()
    );
  for (const r of await Promise.allSettled(loads)) if (r.status === 'rejected') errors.push(r.reason.message);
  return {
    standId,
    full,
    error: errors.join('; '),
    rows: [...rows.values()].map((r) => {
      const given = Ubnebi.domain.nameOf(s, r.email) || '';
      return { ...r, given, name: given || r.google || r.email };
    }),
  };
}

/* ---------------- მოწვევა ---------------- */
/** ახალი ადამიანი, ან ის, ვისაც აქამდე მხოლოდ ცალკე ფაილი ჰქონდა. */
async function accessInvite(f) {
  const message = f.message.value;
  const [driveRole, appRole] = inviteRoleOf(f).split(':');
  const gid = inviteGroupOf(f);
  if (driveRole === 'writer' && !appRole && !gid) throw new Error(_t('მონიშნეთ ერთი პასუხისმგებლობა მაინც'));
  const typed = String(f.email.value || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed)) throw new Error(_t('არასწორი ელფოსტა'));
  const fullName = String(f.name.value || '').trim();
  if (!fullName) throw new Error(_t('მიუთითეთ სახელი და გვარი'));
  // უკვე კრების წევრია: მოწვევა მის როლს ჩაანაცვლებდა — ის სიიდან აირჩევა და საქმე ემატება
  const canon = Ubnebi.domain.canonEmail;
  const list = await Drive.members();
  const there = list.find((p) => canon(p.emailAddress || '') === canon(typed));
  if (there) {
    if (there.role === 'owner') throw new Error(_t('{email} კრების მფლობელია.', { email: typed }));
    if (accessData) accessData.list = list;
    Object.assign(accessNav, { who: there.id });
    accessNav.f.name = accessPerson(there.id).name;
    throw new Error(_t('{email} უკვე კრების წევრია. დააჭირეთ „დამატებას“ და ეს საქმეც მიეცემა.', { email: typed }));
  }
  // სტენდის პასუხისმგებელი და ჯგუფის ზედამხედველი: კრების საქაღალდე არ ეზიარება — უფლება მხოლოდ stand.json-ზე
  // ან თავისი ჯგუფის ანგარიშებზე, ბმულიც იმისია
  if (driveRole === 'writer' && (!appRole || standOnlyRole(appRole))) {
    const text = (link) => withInviteLink(message, link);
    const links = [];
    const emails = new Set([typed]);
    let mailed = false;
    let offered = false;
    if (gid) {
      const r = await reportsSendInvite(typed, gid, text);
      emails.add(r.email);
      mailed = r.mailed;
      offered = r.offered;
      links.push({ label: _t('ანგარიშები: {groups}', { groups: r.group }), link: r.link });
    }
    if (standOnlyRole(appRole)) {
      try {
        const r = await standSendInvite(typed, text);
        mailed = true;
        // ორი ახალი ერთად: მეორე პირველის გახსნის მერე ისედაც გამოჩნდება, მაგრამ პირველს ბმული სჭირდება
        offered = r.offered && (!gid || offered);
        emails.add(r.email);
        links.push({ label: _t('სტენდის ცხრილი'), link: r.link });
      } catch (err) {
        if (!links.length) throw err;
        toast(_t('სტენდის ცხრილი ვერ გაუზიარდა: {error}', { error: err.message }), 'error'); // ანგარიშები უკვე გაზიარებულია
      }
    }
    // მოწვევა უკვე გაგზავნილია: სახელის შენახვის შეცდომამ ბმული არ უნდა დამალოს
    await setPersonName([...emails], fullName, true).catch((err) => toast(err.message, 'error'));
    accessAdded();
    inviteDone({ name: fullName, email: [...emails].pop(), links, mailed, offered, separate: true });
    return;
  }
  // სახელი ჯერ ლოკალურად იწერება — როლთან ერთად ქვეყნდება (მნახველისთვის — ქვემოთ)
  const hadName = Ubnebi.domain.nameOf(state.settings, typed);
  await setPersonName(typed, fullName, false);
  // სტენდი ან ანგარიშები უკვე ჰქონდა: კრება იმავე პროგრამაში შევთავაზოთ
  const had = driveRole === 'writer' ? await offerCarriers(typed) : { stand: false, reports: false };
  // ჯგუფის ანგარიშებს უკვე ავსებდა: ის ჯგუფი კრების საქმესთან ერთად რჩება
  const rep = had.reports ? await reportsPerson(typed) : null;
  const gids = [...new Set([...(rep && !rep.all ? rep.gids : []), gid].filter(Boolean))];
  let role = appRole;
  if (had.stand && Ubnebi.domain.comboParts(role) && !roleCaps(role).includes('stand')) role = Ubnebi.domain.comboId([...Ubnebi.domain.comboParts(role), 'p-stand']); // სტენდი არ უნდა დაკარგოს
  // ჯერ როლი იწერება და ქვეყნდება, რომ ჩავარდნისას მოწვეული სრული რედაქტორი არ აღმოჩნდეს
  if (driveRole === 'writer' && !(await setAppRole(typed, role))) return;
  const sees = driveRole === 'reader' && secureNow();
  if (sees && !(await setAppRole(typed, Ubnebi.domain.VIEW_ROLE))) return;
  if (driveRole !== 'writer' && !sees && hasSync()) await runSync('push');
  // ჯგუფის ანგარიშები მოწვევამდე ეზიარება: წერილის ბმულში მათი ფაილებიც უნდა იყოს
  const files = gids.length ? await setOverseer(typed, gids) : [];
  const link = inviteLink(Drive.state.folder, location.origin + location.pathname, files);
  let perm;
  try {
    perm = await Drive.invite(typed, sees ? 'writer' : driveRole, withInviteLink(message, link));
  } catch (err) {
    if (gids.length) await setOverseer(typed, rep && !rep.all ? rep.gids : []).catch(() => {}); // მიუწვეველს ანგარიშებიც არ რჩება
    // მოწვევა ვერ გაიგზავნა (მაგ. მცდარი მისამართი) — ახლახან ჩაწერილი სახელი სიაში არ რჩება
    if (!hadName) await setPersonName(typed, '', false).catch(() => {});
    throw err;
  }
  const actual = String((perm && perm.emailAddress) || typed).trim().toLowerCase();
  if (actual && actual !== typed) {
    await setPersonName([typed, actual], fullName, driveRole !== 'writer');
    if (driveRole === 'writer' || sees) await setAppRole(actual, sees ? Ubnebi.domain.VIEW_ROLE : role, typed);
    if (gids.length) {
      await focusGroupsSet(typed, []);
      await focusGroupsSet(actual, gids);
      if (hasSync()) await runSync('push');
    }
  }
  // მდივანს ანგარიშების ფაილები ცალკე ეზიარება — ახლავე, რომ შემოსვლისას უკვე დახვდეს
  if (driveRole === 'writer' && Ubnebi.domain.capsOf(state.settings, actual || typed).includes('reports')) await reportsShareByRole();
  // ყველა ჯგუფზე ცალკე მოწვეულს კრების გახსნა ანგარიშებს უხურავს: მას მდივნის პასუხისმგებლობა სჭირდება
  const loses = !!(rep && rep.all) && !gids.length && !roleCaps(role).includes('reports');
  const cong = Drive.state.folder;
  const offered = !loses && (await offerSend(had, { to: perm && perm.id, kind: 'folder', ids: [cong.id, cong.dbId, cong.packId, state.settings.standFileId, ...files].filter(Boolean), label: (allRoles().find((r) => r.id === role) || {}).name }));
  accessAdded();
  inviteDone({ offered, loses, name: fullName, email: actual || typed, links: [{ label: '', link }], mailed: true });
}

/* ---------------- როლის შეცვლა ---------------- */
/**
 * კრების წევრის უფლება. to = { drive: 'writer' | 'reader', role (აპის როლი; undefined — რაც აქვს, რჩება), gids (რომელი
 * ჯგუფების ზედამხედველია) }. აბრუნებს false-ს, თუ როლი ვერ გამოქვეყნდა (ახსნას სინქრონიზაცია აჩვენებს).
 */
async function accessChange(p, to) {
  const D = Ubnebi.domain;
  const { email } = p;
  const hadGroups = overseerOf(email);
  let groups = to.gids || hadGroups;
  const writer = to.drive === 'writer';
  // დაშიფრულ კრებაში მნახველი Drive-ზე რედაქტორია, აპში კი — „მხოლოდ ნახვა“
  const sees = !writer && secureNow();
  // როლით ჰქონდა ანგარიშები (მაგ. მდივანი)? თუ ახალი როლით აღარ ეკუთვნის, ფაილებზე წვდომაც იხსნება
  const byRole = () => !!D.roleIdOf(state.settings, email) && D.capsOf(state.settings, email).includes('reports');
  const hadReports = byRole();
  if (to.role !== undefined || !writer) {
    // შეზღუდული როლი ჯერ ქვეყნდება, რომ ადამიანი წუთითაც არ გახდეს სრული რედაქტორი
    const restrictFirst = p.drive !== 'writer' && writer && to.role && to.role !== 'editor';
    if (restrictFirst && !(await setAppRole(email, to.role))) return false;
    if (sees) {
      await dropOfferTo(email);
      if (!(await setAppRole(email, D.VIEW_ROLE))) return false;
    }
    const onDrive = sees ? 'writer' : to.drive;
    if (p.drive !== onDrive) {
      if (!writer) await dropOfferTo(email);
      await Drive.changeRole(p.id, onDrive);
    }
    if (writer && !restrictFirst && !(await setAppRole(email, to.role))) return false;
    // მნახველს აპის როლი აღარ აქვს: სიაში დარჩენილი ჩანაწერით ანგარიშების ფაილები მოგვიანებით ისევ გაეზიარებოდა
    if (!writer && !sees) await setAppRole(email, '');
    if (hadReports && !(writer && byRole())) await Drive.reports.drop(p.id);
    // ახლა გახდა მდივანი: ანგარიშების ფაილები მაშინვე ეზიარება, როგორც მოწვევისას
    if (!hadReports && writer && byRole()) await reportsShareByRole();
  }
  // ჯგუფის ზედამხედველობა როლისგან დამოუკიდებელია: ყოფილ მდივანს თავისი ჯგუფი რჩება, მნახველს — არა
  if (!writer) groups = [];
  if (groups.join() !== hadGroups.join() || (groups.length && hadReports !== byRole())) await setOverseer(email, groups);
  return true;
}

/** ადამიანის გვერდი → შენახვა */
async function accessSave(p, f) {
  const D = Ubnebi.domain;
  if (!f.mode) throw new Error(_t('აირჩიეთ, რა წვდომა ჰქონდეს'));
  let role = f.mode;
  if (f.mode === 'duties') {
    if (!f.duties.length) throw new Error(f.gids.length ? _t('ჯგუფის გარდა ერთი პასუხისმგებლობაც მონიშნეთ') : _t('მონიშნეთ ერთი პასუხისმგებლობა მაინც'));
    // ძველი გაერთიანებული როლი („უბნების მომსახურე“) უცვლელად რჩება, თუ მონიშვნები არ შეცვლილა
    const same = p.parts.length === f.duties.length && p.parts.every((x) => f.duties.includes(x));
    role = same ? p.roleId : D.comboId(f.duties);
  }
  const reader = f.mode === 'reader';
  const roleSame = reader ? p.kind === 'reader' : p.kind === 'writer' && role === p.roleId;
  // „მხოლოდ ნახვა“ ყველა საქმეს ხსნის — ჯერ ეკითხება
  if (reader && !roleSame && p.roleId && p.duties && !(await confirmDialog(_t('{name}: მოეხსნება „{duties}“ და მხოლოდ ნახვა შეეძლება. გავაგრძელოთ?', { name: p.name, duties: p.duties }), { okLabel: _t('შეცვლა'), danger: true }))) return;
  if (!roleSame || (!reader && f.gids.join() !== p.gids.join())) {
    if (!(await accessChange(p, reader ? { drive: 'reader' } : { drive: 'writer', role: roleSame ? undefined : role, gids: f.gids }))) return;
    toast(_t('{name}: შენახულია', { name: p.name }));
  }
  accessNav = accessNav.from ? { p: 'role', r: accessNav.from, tab: 'roles' } : { p: 'home', tab: 'people' };
}

/** კრების წევრს ახალი საქმე ემატება (ან, სრული წვდომისა და საკუთარი როლის შემთხვევაში, როლი ეცვლება). */
async function accessAddDuty(p, f) {
  const D = Ubnebi.domain;
  const [driveRole, picked] = f.role.value.split(':');
  const gid = inviteGroupOf(f);
  const duties = driveRole === 'duties' ? inviteDuties(f) : [];
  if (driveRole === 'duties' && !duties.length && !gid) throw new Error(_t('მონიშნეთ ერთი პასუხისმგებლობა მაინც'));
  if (p.kind === 'reader' && gid && !duties.length) throw new Error(_t('{email} კრებაში მნახველია და ანგარიშებს ვერ გახსნის. ჯერ „პარამეტრებში“, წევრების სიაში პასუხისმგებლობა მიეცით.', { email: p.email }));
  let role = driveRole === 'duties' ? (duties.length ? D.comboId([...p.parts, ...duties]) : undefined) : picked;
  const gids = gid ? [...new Set([...p.gids, gid])] : p.gids;
  if (driveRole === 'duties' && p.roleId === 'editor' && duties.every(accessInEditor)) {
    // სრული წვდომა ამ საქმეებს მოიცავს: როლის შეცვლა მას წაართმევდა
    if (!gid) return toast(_t('{name}: სრული წვდომა უკვე აქვს და ეს საქმეც მასში შედის.', { name: p.name }), 'info');
    role = undefined;
  }
  // რაც ახლა შეუძლია, ახალი არჩევანით თუ დაეკარგება — ჯერ ეკითხება
  if (p.kind === 'writer' && p.roleId && (driveRole === 'reader' || role !== undefined)) {
    const next = driveRole === 'reader' ? [] : D.withImplied((D.roleFor(state.settings, role) || D.PRESET_ROLES.find((r) => r.id === role) || D.comboRole(role) || { caps: [] }).caps);
    const names = driveRole === 'duties' ? D.comboChecked(role).map((id) => accessRole(id).name).join(', ') : accessRole(driveRole === 'reader' ? 'reader' : role).name;
    if (D.capsOf(state.settings, p.email).some((c) => !next.includes(c)) && !(await confirmDialog(_t('{name}: ახლა აქვს „{now}“. ამის ნაცვლად ექნება მხოლოდ „{next}“. გავაგრძელოთ?', { name: p.name, now: p.duties, next: names }), { okLabel: _t('შეცვლა'), danger: true }))) return;
  }
  if (!(await accessChange(p, driveRole === 'reader' ? { drive: 'reader' } : { drive: 'writer', role, gids }))) return;
  toast(_t('{name}: დაემატა', { name: p.name }));
  accessAdded();
}
const accessAdded = () => (accessNav = accessNav.r ? { p: 'role', r: accessNav.r, tab: 'roles' } : { p: 'home', tab: 'people' });

/** ერთი პასუხისმგებლობის მოხსნა ბოქსიდან. ბოლო საქმესთან ერთად წვდომაც იხსნება — ჯერ ეკითხება. */
async function accessDrop(p, key) {
  const D = Ubnebi.domain;
  if (p.kind === 'separate') return accessDropFiles(p, { stand: key === 'p-stand', reports: key === 'overseer' });
  if (key === 'overseer') {
    if (p.gids.length && !(await accessChange(p, { drive: 'writer', gids: [] }))) return;
    if (!p.gids.length || (p.reports && p.reports.all)) return accessDropFiles(p, { reports: true });
  } else if (!p.parts.includes(key)) {
    if (key === 'p-stand') return accessDropFiles(p, { stand: true });
    return accessRevoke(p);
  } else {
    const left = p.parts.filter((x) => x !== key);
    if (!left.length) return accessRevoke(p, _t('{name}: ეს მისი ბოლო პასუხისმგებლობაა კრების მონაცემებში. თუ მოხსნით, წვდომა მთლიანად მოეხსნება. გავაგრძელოთ?', { name: p.name }));
    if (!(await accessChange(p, { drive: 'writer', role: D.comboId(left), gids: p.gids }))) return;
  }
  // შემთხვევით დაჭერილი ✕: საქმე იქვე ბრუნდება
  const undo = () =>
    accessBusy(null, async () => {
      const q = accessPerson(p.id);
      if (!q) return;
      if (await accessChange(q, { drive: 'writer', role: key === 'overseer' ? undefined : D.comboId([...q.parts, key]), gids: key === 'overseer' ? p.gids : q.gids })) toast(_t('{name}: დაუბრუნდა „{role}“', { name: p.name, role: accessRole(key).name }));
    });
  toast(_t('{name}: მოეხსნა „{role}“', { name: p.name, role: accessRole(key).name }), 'ok', { label: _t('უკან დაბრუნება'), run: undo });
}

/** წვდომის სრულად მოხსნა */
async function accessRevoke(p, ask) {
  if (p.kind === 'separate') return accessDropFiles(p, { stand: true, reports: true });
  if (!(await confirmDialog(ask || _t('წვდომა მოეხსნება — ის ვეღარ ნახავს კრების მონაცემებს Drive-ზე. გავაგრძელოთ?'), { okLabel: _t('მოხსნა'), danger: true }))) return;
  if (p.email) await dropOfferTo(p.email);
  await Drive.revoke(p.id);
  await offerDrop(p.id);
  await pushRotate();
  if (p.email) {
    await devDropPerson(p.email);
    // აპის როლიც იშლება (settings.roleOf), რომ როლით მიცემული უფლებები მოგვიანებით თავისით არ დაბრუნდეს
    await focusGroupsSet(p.email, []);
    await setAppRole(p.email, '');
  }
  toast(_t('წვდომა მოიხსნა'));
  accessLeft();
}
/** ადამიანის გვერდიდან, რომელიც აღარ არის, სიაში ბრუნდება */
const accessLeft = () => {
  if (accessNav.p === 'person') accessNav = accessNav.from ? { p: 'role', r: accessNav.from, tab: 'roles' } : { p: 'home', tab: 'people' };
};

/** ცალკე გაზიარებული ფაილების მოხსნა: only = { stand, reports } */
async function accessDropFiles(p, only) {
  const m = accessData.sep;
  if (!m) return;
  const stand = only.stand && p.stand;
  const reports = only.reports && p.reports;
  if (!stand && !reports) return;
  const what = [stand && _t('სტენდის ცხრილი'), reports && _t('ანგარიშები: {groups}', { groups: p.reports.names })].filter(Boolean).join('; ');
  if (!(await confirmDialog(_t('{name}: წვდომა მოეხსნება ({what}). გავაგრძელოთ?', { name: p.name, what }), { okLabel: _t('მოხსნა'), danger: true }))) return;
  try {
    if (stand) await Drive.stand.revoke(m.standId, p.id);
    if (reports) {
      // სარჩევი (პირველი) ბოლოს: სია მისგან იკრიბება — თუ შუაში გაწყდა, ადამიანი სიაში რჩება და მოხსნა მეორდება
      for (const id of [...p.reports.fileIds.slice(1), p.reports.fileIds[0]]) await Drive.reports.revoke(id, p.id);
      // „ყველა ჯგუფზე მოწვეულთა“ სიაშიც აღარ რჩება, თორემ ახალი ჯგუფის ფაილი ისევ მიეცემოდა
      if (m.full.includes(p.id)) {
        await ReportsStore.refresh();
        reportsView.loaded = true;
        await ReportsStore.setFull(m.full.filter((x) => x !== p.id));
        reportsSyncSoon(0);
      }
      if (overseerOf(p.email).length) {
        await focusGroupsSet(p.email, []);
        if (hasSync()) await runSync('push');
      }
    }
    await offerDrop(p.id);
    await pushRotate();
    toast(_t('წვდომა მოიხსნა'));
    if ((stand || !p.stand) && (reports || !p.reports)) accessLeft();
  } finally {
    standView.people = reportsView.people = null;
  }
}
