/**
 * უბნების მენეჯერი — როლები, უფლებები, „ჩემი საქმე“ და ელფოსტის შედარება (წმინდა ფუნქციები).
 *
 * domain.js-ის ნაწილია და მისი მეშვეობით გამოიყენება (domain.CAPS, domain.capsOf, …) — გამომძახებლები ამ ფაილს
 * პირდაპირ არ ტვირთავენ. ბრაუზერში domain.js-ის წინ უნდა ჩაიტვირთოს (window.Ubnebi.roles).
 * როლის დაცვა ვერსიების ისტორიით (verifyStep) და როლების შემოწმება შენახვისას (cleanRoles) domain.js-შია.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.Ubnebi = root.Ubnebi || {}).roles = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // თარგმანი (public/i18n.js): ბრაუზერში self._t, Node-ში — ქართული ცვლადებით
  const _t = (s, v) => (typeof self !== 'undefined' && self._t ? self._t(s, v) : v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

  /* ---------------- როლები ----------------
     Drive-ის დონეზე: მფლობელი / რედაქტორი (writer) / მნახველი (reader). რედაქტორის შიგნით აპი
     უფლებებს როლით ზღუდავს — მაგ. მხოლოდ უბნების გაცემა/დაბრუნება. */
  const CAPS = {
    assign: _t('უბნების გაცემა, დაბრუნება, შეხსენება'),
    history: _t('გაცემის ისტორიის შესწორება და წაშლა'),
    members: _t('წევრების მართვა'),
    groups: _t('სამქადაგებლო ჯგუფები'),
    territories: _t('უბნების მართვა (დამატება, რედაქტირება, საზღვარი, სურათი)'),
    cards: _t('უბნის ბარათები'),
    map: _t('რუკის შენიშვნები და კრების ტერიტორია'),
    settings: _t('პარამეტრები და იმპორტი'),
    stand: _t('სტენდის ცხრილი'),
    midweek: _t('შუა კვირის შეხვედრა'),
    meetings: _t('საგუშაგო განრიგი'),
    cleaning: _t('დარბაზის დალაგება'),
    finance: _t('ფინანსების განცხადება'),
    reports: _t('მსახურების ანგარიშები'),
  };
  const ALL_CAPS = Object.keys(CAPS);
  /** რედაქტორის ჩვეულებრივი უფლებები. ანგარიშები მათში არ შედის: მფლობელი მათ ცალკე, როლში მონიშვნით აძლევს. */
  const EDITOR_CAPS = ALL_CAPS.filter((c) => c !== 'reports');
  /** ფართო უფლება ვიწროებს მოიცავს: ვინც წევრებს მართავს, ჯგუფებსაც და განრიგებსაც ცვლის; „პარამეტრები“ — განრიგებს. */
  const CAP_IMPLIES = { members: ['groups', 'cleaning', 'meetings', 'midweek'], settings: ['cleaning', 'meetings', 'midweek'] };
  function withImplied(caps) {
    const all = new Set(caps.flatMap((c) => [c, ...(CAP_IMPLIES[c] || [])]));
    return ALL_CAPS.filter((c) => all.has(c));
  }
  const BUILTIN_ROLES = [
    { id: 'editor', name: _t('რედაქტორი — ყველაფერი'), caps: EDITOR_CAPS, builtin: true },
    { id: 'dispatcher', name: _t('უბნების გამცემი — მხოლოდ გაცემა/დაბრუნება'), caps: ['assign'], builtin: true },
  ];
  const allRoles = (s) => [...BUILTIN_ROLES, ...((s && s.roles) || [])];
  /** როლი წაიშალა და ადამიანს სხვა არ მიენიჭა: ვერაფერს ცვლის, არამკაცრ რეჟიმშიც (იქ ჩანაწერის გარეშე სრული რედაქტორი იქნებოდა). */
  const NO_ROLE = 'none';
  /** მხოლოდ ნახვა დაშიფრულ კრებაში: Drive-ზე ამ ადამიანს ფაილის ნიშნების ჩაწერა სჭირდება („მივიღე“), ამიტომ იქ რედაქტორია,
   *  აპში კი ვერაფერს ცვლის — ეს ჩანაწერი მფლობელისაა და მის ცვლილებას ყველა მოწყობილობა უარყოფს. */
  const VIEW_ROLE = 'view';
  const FIXED_ROLES = [NO_ROLE, VIEW_ROLE];
  const viewOnly = (s, email) => roleIdOf(s, email) === VIEW_ROLE;
  /** მზა როლები პასუხისმგებლობით. მოწვევისას ირჩევა და მაშინვე ჩვეულებრივ როლად (settings.roles) ინახება,
   *  ამიტომ ძველი ვერსიის მოწყობილობაც სწორად კითხულობს. id-ები უცვლელია.
   *  legacy — ძველი გაერთიანებული როლი: ვისაც უკვე აქვს, რჩება, ახალ არჩევანში კი აღარ ჩანს (შუა კვირისა და კვირის
   *  განრიგი ხშირად სხვადასხვა ადამიანს აბარია — ცალ-ცალკე ირჩევა). focus — შესაბამისი პასუხისმგებლობა (FOCUS), მოკლე სახელისთვის. */
  const PRESET_ROLES = [
    { id: 'p-territory', name: _t('უბნების მომსახურე'), caps: ['assign', 'history', 'territories', 'cards', 'map'], legacy: true },
    { id: 'p-service', name: _t('უბნების მომსახურე — გაცემა და ისტორია'), caps: ['assign', 'history'], focus: 'service' },
    { id: 'p-create', name: _t('უბნების შემქმნელი — საზღვრები, ბარათები, რუკა'), caps: ['territories', 'cards', 'map'], focus: 'create' },
    { id: 'p-stand', name: _t('სტენდის პასუხისმგებელი'), caps: ['stand'], focus: 'stand' },
    { id: 'p-secretary', name: _t('მდივანი — მაუწყებლები და ანგარიშები'), caps: ['members', 'reports'], focus: 'secretary' },
    { id: 'p-groups', name: _t('სამქადაგებლო ჯგუფების პასუხისმგებელი'), caps: ['groups'], focus: 'groups' },
    { id: 'p-midweek', name: _t('შუა კვირის განრიგის პასუხისმგებელი'), caps: ['midweek'], focus: 'midweek' },
    { id: 'p-weekend', name: _t('საგუშაგო განრიგის პასუხისმგებელი'), caps: ['meetings'], focus: 'meetings' },
    { id: 'p-meetings', name: _t('შეხვედრების განრიგის პასუხისმგებელი'), caps: ['meetings', 'midweek'], legacy: true },
    { id: 'p-cleaning', name: _t('დარბაზის დალაგების პასუხისმგებელი'), caps: ['cleaning'], focus: 'cleaning' },
    { id: 'p-finance', name: _t('ფინანსების პასუხისმგებელი'), caps: ['finance'], focus: 'finance' },
  ];
  /* რამდენიმე პასუხისმგებლობა ერთ ადამიანზე (მაგ. უბნების მომსახურე + დარბაზის დალაგება): მზა როლების კომბინაცია
     ჩვეულებრივ როლად ინახება (settings.roles), roleOf-ში ისევ ერთი id წერია — მონაცემების ფორმა არ იცვლება და ძველი
     ვერსიის მოწყობილობაც სწორად კითხულობს. id არჩეული მზა როლებიდან გამოიყვანება („c-cle-ter“), ამიტომ ერთი და იგივე
     კომბინაცია ორჯერ არ იქმნება და არჩევისას მონიშვნები ზუსტად აღდგება. */
  const COMBO_CODE = (presetId) => presetId.slice(2, 5);
  /** მზა როლების id-ები → კომბინაციის id; ერთი — თვითონ მზა როლის id; არცერთი — null. */
  function comboId(presetIds) {
    const ids = [...new Set(presetIds)].filter((id) => PRESET_ROLES.some((p) => p.id === id)).sort();
    if (ids.length < 2) return ids[0] || null;
    return `c-${ids.map(COMBO_CODE).join('-')}`;
  }
  /** კომბინაციის (ან მზა როლის) id → მზა როლების id-ები; სხვა როლზე — null. */
  function comboParts(roleId) {
    const id = String(roleId || '');
    if (PRESET_ROLES.some((p) => p.id === id)) return [id];
    if (!/^c-[a-z]{3}(-[a-z]{3})+$/.test(id)) return null;
    const parts = id.slice(2).split('-').map((code) => PRESET_ROLES.find((p) => COMBO_CODE(p.id) === code));
    return parts.every(Boolean) && comboId(parts.map((p) => p.id)) === id ? parts.map((p) => p.id) : null;
  }
  /** ძველი გაერთიანებული როლი → რა ნაწილებად დაიყო. */
  const LEGACY_PARTS = { 'p-meetings': ['p-midweek', 'p-weekend'], 'p-territory': ['p-service', 'p-create'] };
  /** მზა როლები ახალი არჩევანისთვის (ძველი გაერთიანებულის გარეშე). */
  const pickablePresets = () => PRESET_ROLES.filter((p) => !p.legacy);
  /** ახლანდელი როლის ნაწილები ჩექბოქსებისთვის: ძველი გაერთიანებული როლის ნაცვლად მისი ორი ახალი ნაწილი. */
  function comboChecked(roleId) {
    const parts = comboParts(roleId) || [];
    return [...new Set(parts.flatMap((id) => LEGACY_PARTS[id] || [id]))];
  }
  /** კომბინაციის როლი შესანახად: { id, name, caps } (უფლებები — ნაწილების გაერთიანება); არასწორ id-ზე null. */
  function comboRole(roleId) {
    const parts = comboParts(roleId);
    if (!parts || parts.length < 2) return null;
    const presets = parts.map((id) => PRESET_ROLES.find((p) => p.id === id));
    const all = new Set(presets.flatMap((p) => p.caps));
    // მოკლე სახელები („უბნები + დარბაზის დალაგება“) — პასუხისმგებლობების სიიდან, რომ 60 სიმბოლოში ჩაეტიოს
    const short = (p) => ((FOCUS.find((x) => x.id === p.focus) || p).name || '').split(' — ')[0];
    const name = presets.map(short).join(' + ');
    return { id: roleId, name: name.length > 60 ? `${name.slice(0, 59)}…` : name, caps: ALL_CAPS.filter((c) => all.has(c)) };
  }
  /** როლი id-ით: კრებაში შენახული; თუ იქ აღარ არის — მზა როლი ან კომბინაცია, რომელიც თვითონ id-დან აღდგება
   *  (ერთ მოწყობილობაზე გამოუყენებელი კომბინაცია სიიდან ქრება, მეორეზე კი ამასობაში ვიღაცას ენიჭება). სხვა id-ზე — null. */
  function roleFor(s, id) {
    if (!id) return null;
    const stored = allRoles(s).find((r) => r.id === id);
    if (stored) return stored;
    const preset = PRESET_ROLES.find((p) => p.id === id);
    return preset ? { id: preset.id, name: preset.name, caps: preset.caps } : comboRole(id);
  }
  /** როლების სია იმ კომბინაციების გარეშე, რომლებიც აღარავის აქვს მინიჭებული (ხელით შექმნილ როლებს არ ეხება). */
  function pruneCombos(roles, roleOf) {
    const used = new Set(Object.values(roleOf || {}));
    return (roles || []).filter((r) => used.has(r.id) || !(comboParts(r.id) || []).length || PRESET_ROLES.some((p) => p.id === r.id));
  }
  /** პასუხისმგებლობები ხედისთვის: რა უჩანს მენიუში, დაფაზე და შეხსენებებში. caps — უფლებები, რომელთა გვერდებიც ჩანს. */
  const FOCUS = [
    // legacy: ვისაც „უბნები“ უკვე მონიშნული აქვს, ისევ ყველაფერს ხედავს; ახალ არჩევანში ორად იყოფა
    { id: 'territory', name: _t('უბნები'), caps: ['assign', 'history', 'territories', 'cards', 'map'], legacy: ['service', 'create'] },
    { id: 'service', name: _t('უბნების გაცემა'), caps: ['assign', 'history'] },
    { id: 'create', name: _t('უბნების შექმნა'), caps: ['territories', 'cards', 'map'] },
    { id: 'secretary', name: _t('მდივანი — მაუწყებლები და ანგარიშები'), caps: ['members', 'reports'] },
    { id: 'stand', name: _t('სტენდი'), caps: ['stand'] },
    { id: 'midweek', name: _t('შუა კვირის შეხვედრა'), caps: ['midweek'] },
    { id: 'meetings', name: _t('საგუშაგო განრიგი'), caps: ['meetings'] },
    { id: 'cleaning', name: _t('დარბაზის დალაგება'), caps: ['cleaning'] },
    { id: 'finance', name: _t('ფინანსები'), caps: ['finance'] },
    { id: 'groups', name: _t('სამქადაგებლო ჯგუფები'), caps: ['groups'] },
  ];
  /** ამ მოწყობილობის მომხმარებლის გასაღები focus-ში: ელფოსტა, ან „_“ (ანგარიშის გარეშე — ლოკალური კრება, დემო). */
  const focusKey = (email) => {
    const e = String(email || '').trim().toLowerCase();
    return e.includes('@') ? e : '_';
  };
  function cleanFocus(raw) {
    const out = {};
    if (!isObj(raw)) return out;
    const ids = new Set(FOCUS.map((x) => x.id));
    for (const [k, list] of Object.entries(raw).slice(0, 200)) {
      const key = focusKey(k);
      const mine = [...new Set((Array.isArray(list) ? list : []).filter((id) => ids.has(id) || FOCUS_GROUP.test(id)))].slice(0, 30);
      if (mine.length) out[key] = mine;
    }
    return out;
  }
  /** არჩეული პასუხისმგებლობების id-ები (Gmail-ის ვარიანტებითაც). */
  function focusOf(s, email) {
    const all = (s && s.focus) || {};
    const key = focusKey(email);
    if (all[key]) return all[key];
    if (key === '_') return [];
    const c = canonEmail(key);
    for (const [k, list] of Object.entries(all)) if (canonEmail(k) === c) return list;
    return [];
  }
  /** ასარჩევი პასუხისმგებლობები მოსანიშნებით: ძველი „უბნები“ თავის ორ ნაწილად ჩანს. */
  function focusItems(ids) {
    const on = new Set(ids.flatMap((id) => (FOCUS.find((x) => x.id === id) || {}).legacy || [id]));
    return FOCUS.filter((x) => !x.legacy).map((x) => ({ id: x.id, name: x.name, on: on.has(x.id) }));
  }
  /** ჯგუფის ზედამხედველი: „group:<ჯგუფის id>“ — თავისი ჯგუფის ანგარიშები. */
  const FOCUS_GROUP = /^group:[\w.-]{1,80}$/;
  const focusGroups = (ids) => ids.filter((id) => FOCUS_GROUP.test(id)).map((id) => id.slice(6));
  const focusCaps = (ids) => [...new Set([...FOCUS.filter((x) => ids.includes(x.id)).flatMap((x) => x.caps), ...(focusGroups(ids).length ? ['reports'] : [])])];
  /** რა უჩანს რედაქტორს როლით: როლის უფლებები ზუსტად (ნაგულისხმევი ვიწრო უფლებების გარეშე — მდივანს განრიგები მენიუში
   *  არ უჩანს, თუმცა შეცვლა შეუძლია). null — ყველაფერი (სრული რედაქტორი, ან როლის გარეშე არამკაცრ რეჟიმში). */
  function viewCapsOf(s, email) {
    const id = roleIdOf(s, email);
    if (!id) return s && s.strictRoles ? [] : null;
    const role = roleFor(s, id);
    if (!role) return []; // მინიჭებული როლი აღარ არსებობს — არაფერი
    const caps = role.caps.filter((c) => CAPS[c]);
    return EDITOR_CAPS.every((c) => caps.includes(c)) ? null : caps;
  }

  /** Gmail-ში წერტილები, +ნიშანი და googlemail.com ერთი და იგივე საფოსტო ყუთია. */
  function canonEmail(email) {
    const e = String(email || '').trim().toLowerCase();
    const m = /^([^@]+)@(gmail|googlemail)\.com$/.exec(e);
    return m ? `${m[1].split('+')[0].replace(/\./g, '')}@gmail.com` : e;
  }
  /** რედაქტორს მინიჭებული როლის id (ან null — სრული რედაქტორი). */
  function roleIdOf(s, email) {
    if (!email || !s || !s.roleOf) return null;
    const raw = String(email).trim().toLowerCase();
    if (s.roleOf[raw]) return s.roleOf[raw];
    const c = canonEmail(raw);
    for (const [k, id] of Object.entries(s.roleOf)) {
      if (canonEmail(k) === c) return id;
    }
    return null;
  }
  /** მფლობელის მითითებული სახელი (ან null) — ელფოსტის Gmail-ის ვარიანტებითაც. */
  function nameOf(s, email) {
    if (!email || !s || !s.names) return null;
    const raw = String(email).trim().toLowerCase();
    if (s.names[raw]) return s.names[raw];
    const c = canonEmail(raw);
    for (const [k, n] of Object.entries(s.names)) {
      if (canonEmail(k) === c) return n;
    }
    return null;
  }
  /** ჩვენებისთვის: სახელი, თუ მითითებულია, თორემ ელფოსტა. */
  const displayName = (s, email) => nameOf(s, email) || String(email || '');
  /** მისალმებისთვის: სახელის პირველი სიტყვა. */
  const firstName = (s, email) => {
    const n = nameOf(s, email);
    return n ? n.split(/\s+/)[0] : null;
  };
  /** რედაქტორის უფლებები: მინიჭებული როლის; როლის გარეშე — ყველაფერი, მკაცრ რეჟიმში კი არაფერი.
   *  მინიჭებული როლი, რომელიც აღარ არსებობს, არაფერს იძლევა (არც არამკაცრ რეჟიმში): შეზღუდული ადამიანი
   *  როლის გაქრობით სრული რედაქტორი არ უნდა გახდეს. */
  function capsOf(s, email) {
    const id = roleIdOf(s, email);
    if (id) {
      const role = roleFor(s, id);
      return role ? withImplied(role.caps.filter((c) => CAPS[c])) : [];
    }
    return s && s.strictRoles ? [] : EDITOR_CAPS;
  }

  return {
    CAPS,
    ALL_CAPS,
    EDITOR_CAPS,
    CAP_IMPLIES,
    withImplied,
    BUILTIN_ROLES,
    allRoles,
    NO_ROLE,
    VIEW_ROLE,
    FIXED_ROLES,
    viewOnly,
    roleFor,
    PRESET_ROLES,
    comboId,
    comboParts,
    comboRole,
    comboChecked,
    pickablePresets,
    pruneCombos,
    FOCUS,
    focusKey,
    cleanFocus,
    focusOf,
    FOCUS_GROUP,
    focusGroups,
    focusCaps,
    focusItems,
    viewCapsOf,
    canonEmail,
    roleIdOf,
    nameOf,
    displayName,
    firstName,
    capsOf,
  };
});
