'use strict';
/* უბნების მენეჯერი — პარამეტრები, Drive-ის პანელი, როლების რედაქტორი. */

/* ---------- settings ---------- */
/* ---------------- კრება Google Drive-ზე (პარამეტრები) ---------------- */
const ROLE_LABEL = { owner: _t('მფლობელი'), editor: _t('რედაქტორი'), viewer: _t('მნახველი'), writer: _t('რედაქტორი'), reader: _t('მნახველი') };

/** Views.settings.driveConfig-ის model. */
function driveConfigModel() {
  const c = Drive.config() || {};
  return { clientId: c.clientId, apiKey: c.apiKey, appId: c.appId, fromBuild: !!window.UBNEBI_GOOGLE };
}

/** მოწვევის პირადი ბმული: საქაღალდე + ორი ფაილი (Picker მხოლოდ მათ აჩვენებს) + კრების სახელი. */
function inviteLink(f, appUrl) {
  const q = new URLSearchParams({ join: f.id });
  if (f.dbId && f.packId) q.set('f', `${f.dbId},${f.packId}`);
  if (state.settings.congregationName) q.set('n', state.settings.congregationName);
  return `${appUrl}?${q}`;
}

/** Views.settings.drivePanel-ის model: Drive-ის მდგომარეობა, სინქრონიზაციის ინფორმაცია, უფლებები. */
function drivePanelModel() {
  if (isDemo()) return { step: 'demo' };
  const cfg = Drive.config();
  const st = Drive.state;
  const config = driveConfigModel();
  if (!cfg) return { step: 'config', config };
  if (!Drive.signedIn()) return { step: 'login', config, folderName: st.folder ? st.folder.name : '', email: st.email };
  if (!st.folder) return { step: 'pick', config, email: st.email, congName: state.settings.congregationName };
  const f = st.folder;
  const owner = f.role === 'owner';
  return {
    step: 'folder',
    config,
    email: st.email,
    folder: { name: f.name, webViewLink: f.webViewLink, ownerEmail: f.ownerEmail },
    owner,
    roleLabel: ROLE_LABEL[f.role] || f.role,
    base: baseInfo,
    lastPullAt: LocalStore.meta.lastPullAt,
    lastPushAt: LocalStore.meta.lastPushAt,
    dirty: !!LocalStore.meta.dirty,
    pending: pendingCount,
    filesMissing: Drive.filesMissing(),
    roles: owner ? allRoles() : [],
    inviteLink: owner ? inviteLink(f, location.origin + location.pathname) : '',
  };
}

function renderDrivePanel() {
  const box = $('#drivePanel');
  if (!box || !window.Drive) return;
  const m = drivePanelModel();
  box.innerHTML = Views.settings.drivePanel(m);
  if (m.step === 'demo') {
    $('#drvDemoExit', box).addEventListener('click', () => LocalStore.exitDemo());
    return;
  }
  bindDrivePanel(box);
}

function bindDrivePanel(box) {
  const on = (sel, ev, fn) => {
    const el = $(sel, box);
    if (el) el.addEventListener(ev, fn);
  };
  const busy = async (btn, fn) => {
    if (btn) btn.disabled = true;
    try {
      await fn();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
      renderSettings();
      renderSync();
    }
  };
  on('#drvCfg', 'submit', (e) => {
    e.preventDefault();
    const f = e.target;
    Drive.saveConfig({ clientId: f.clientId.value.trim(), apiKey: f.apiKey.value.trim(), appId: f.appId.value.trim() });
    toast(_t('კონფიგურაცია შენახულია'));
    renderSettings();
    renderSync();
  });
  on('#drvCfgClear', 'click', () => {
    Drive.saveConfig(null);
    renderSettings();
    renderSync();
  });
  on('#drvLogin', 'click', (e) => busy(e.target, () => driveSignInAndSync(Drive.state.folder || Drive.state.email ? '' : 'select_account')));
  on('#drvSwitch', 'click', (e) => busy(e.target, () => driveSignInAndSync('select_account')));
  on('#drvWipe', 'click', () => wipeFromDevice());
  on('#drvLogout', 'click', () => {
    Drive.signOut();
    Sync.configure(null);
    renderSettings();
    renderSync();
  });
  on('#drvCreate', 'submit', (e) => {
    e.preventDefault();
    const name = e.target.name.value;
    busy($('button', e.target), async () => {
      await createOnDrive(name, !state.settings.congregationName);
    });
  });
  on('#drvJoin', 'click', (e) =>
    busy(e.target, async () => {
      const folder = await Drive.joinByPicker();
      if (!folder) return;
      Sync.configure(Drive.remote);
      toast(_t('შეუერთდით: {name}', { name: folder.name }));
      await runSync('pull');
    })
  );
  on('#drvPickFiles', 'click', (e) =>
    busy(e.target, async () => {
      if (await Drive.pickFiles()) await runSync('pull');
    })
  );
  on('#drvLeave', 'click', async (e) => {
    const ok = await confirmDialog(
      _t('კრება ამ მოწყობილობაზე მოიხსნება; მონაცემები ლოკალურად რჩება, Drive-ზე — ხელუხლებელი. თავიდან შეერთება ნებისმიერ დროს შეგიძლიათ.'),
      { okLabel: _t('მოხსნა'), danger: true }
    );
    if (!ok) return;
    busy(e.target, async () => {
      Sync.configure(null);
      await Drive.disconnect();
    });
  });
  on('#drvInvite', 'submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const snap = { email: f.email.value, role: f.role.value, message: f.message.value };
    let sent = false;
    busy($('button[type=submit]', f), async () => {
      const [driveRole, appRole] = f.role.value.split(':');
      const typed = String(f.email.value || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed)) throw new Error(_t('არასწორი ელფოსტა'));
      // ჯერ როლი იწერება და ქვეყნდება, რომ ჩავარდნისას მოწვეული სრული რედაქტორი არ აღმოჩნდეს
      if (driveRole === 'writer' && !(await setAppRole(typed, appRole))) return;
      const perm = await Drive.invite(typed, driveRole, f.message.value);
      sent = true;
      const actual = String((perm && perm.emailAddress) || typed).trim().toLowerCase();
      if (driveRole === 'writer' && actual && actual !== typed) {
        await setAppRole(actual, appRole, typed);
      }
      toast(_t('მოწვევა გაიგზავნა: {email}', { email: actual || typed }));
    }).then(() => {
      if (sent) return;
      const nf = $('#drvInvite');
      if (nf) {
        nf.email.value = snap.email;
        nf.role.value = snap.role;
        nf.message.value = snap.message;
      }
    });
  });
  if ($('#drvMine', box)) loadMyCongregations(box);
  if ($('#drvMembers', box)) loadDriveMembers(box);
  if ($('#drvRoles', box)) renderRolesEditor($('#drvRoles', box));
}

/* ---------------- როლების რედაქტორი (მხოლოდ მფლობელი) ---------------- */
const allRoles = () => Ubnebi.domain.allRoles(state.settings);

/**
 * რედაქტორის აპის როლი (settings.roleOf) — გამოქვეყნდება, რომ მის მოწყობილობაზეც მოქმედებდეს.
 * აბრუნებს true-ს მხოლოდ მაშინ, როცა Drive-ზეც წარმატებით გამოქვეყნდა (ან სინქრონიზაცია ჩართული არაა).
 */
async function setAppRole(email, roleId, prevEmail) {
  const prev = state.settings.roleOf || {};
  const roleOf = { ...prev };
  const targets = new Set([email, prevEmail].filter(Boolean).map((x) => Ubnebi.domain.canonEmail(x)));
  for (const k of Object.keys(roleOf)) {
    if (targets.has(Ubnebi.domain.canonEmail(k))) delete roleOf[k];
  }
  const e = String(email || '').trim().toLowerCase();
  // „რედაქტორიც“ ცალსახად იწერება: მკაცრ რეჟიმში როლის გარეშე არაფრის შეცვლა არ შეიძლება
  if (e && roleId) roleOf[e] = roleId;
  const changed = Object.keys(roleOf).length !== Object.keys(prev).length || Object.keys(roleOf).some((k) => roleOf[k] !== prev[k]);
  if (changed) {
    await api('PUT', '/api/settings', { roleOf });
    await refresh();
  }
  if (hasSync() && (changed || LocalStore.meta.dirty)) {
    const r = await runSync('push');
    if (!r || (r.status !== 'pushed' && r.status !== 'nothing') || LocalStore.meta.dirty) return false;
  }
  return true;
}

function renderRolesEditor(el) {
  const custom = state.settings.roles || [];
  el.innerHTML = Views.settings.rolesEditor({ caps: Ubnebi.domain.CAPS, builtin: Ubnebi.domain.BUILTIN_ROLES, custom, strict: !!state.settings.strictRoles });
  $('#strictRoles', el).addEventListener('change', (e) => setStrictRoles(e.target));
  const collect = () =>
    $$('.role-card[data-role]', el).map((c) => ({
      id: c.dataset.role,
      name: $('.role-name', c).value,
      caps: $$('input[data-cap]:checked', c).map((i) => i.dataset.cap),
    }));
  const save = async (roles, msg) => {
    try {
      await api('PUT', '/api/settings', { roles });
      await refresh();
      if (view === 'settings') renderSettings();
      toast(msg);
      if (hasSync()) runSync('push');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  $('#roleAdd', el).addEventListener('click', () => save([...collect(), { name: _t('ახალი როლი {n}', { n: custom.length + 1 }), caps: ['assign'] }], _t('როლი დაემატა — მონიშნეთ უფლებები და შეინახეთ')));
  $('#roleSave', el).addEventListener('click', () => save(collect(), _t('როლები შეინახა')));
  $$('[data-role-del]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmDialog(_t('როლი წაიშლება; ვისაც ეს როლი ჰქონდა, „რედაქტორი — ყველაფერი“ გახდება. გავაგრძელოთ?'), { okLabel: _t('წაშლა'), danger: true });
      if (ok) save(collect().filter((r) => r.id !== b.dataset.roleDel), _t('როლი წაიშალა'));
    })
  );
}

/**
 * მკაცრი რეჟიმის ჩართვა/გამორთვა. ჩართვისას ყველა ახლანდელ რედაქტორს, ვისაც როლი არ აქვს,
 * ცალსახად „რედაქტორი“ ეწერება — რომ არავის წვდომა არ დაეკარგოს.
 */
async function setStrictRoles(box) {
  const on = box.checked;
  box.disabled = true;
  try {
    if (!on) {
      await api('PUT', '/api/settings', { strictRoles: false });
    } else {
      const ok = await confirmDialog(
        _t('ვისაც როლი არ აქვს მინიჭებული, ვეღარაფერს შეცვლის, სანამ როლს არ მიანიჭებთ. ახლანდელ რედაქტორებს „რედაქტორი“ ავტომატურად მიენიჭებათ. გავაგრძელოთ?'),
        { okLabel: _t('ჩართვა') }
      );
      if (!ok) {
        box.checked = false;
        return;
      }
      const roleOf = { ...(state.settings.roleOf || {}) };
      let added = 0;
      if (hasDrive() && Drive.state.folder) {
        const list = await Drive.members();
        for (const p of list) {
          if (p.role !== 'writer' || !p.emailAddress) continue;
          if (Ubnebi.domain.roleIdOf(state.settings, p.emailAddress)) continue;
          roleOf[String(p.emailAddress).trim().toLowerCase()] = 'editor';
          added++;
        }
      }
      await api('PUT', '/api/settings', { roleOf, strictRoles: true });
      if (added) toast(_t('„რედაქტორი“ მიენიჭა: {n}', { n: added }));
    }
    await refresh();
    toast(on ? _t('მკაცრი რეჟიმი ჩაირთო') : _t('მკაცრი რეჟიმი გამოირთო'));
    if (hasSync()) await runSync('push');
  } catch (e) {
    box.checked = !on;
    toast(e.message, 'error');
  } finally {
    box.disabled = false;
    if (view === 'settings') renderSettings();
  }
}

async function loadMyCongregations(box) {
  const el = $('#drvMine', box);
  let mine = [];
  try {
    mine = await Drive.listMine();
  } catch (e) {
    return;
  }
  if (!el.isConnected || !mine.length) return;
  el.innerHTML = Views.settings.myCongregations(
    mine.map((f) => ({ id: f.id, name: f.name, owners: (f.owners || []).map((o) => o.emailAddress).join(', ') }))
  );
  $$('button[data-folder]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const folder = await Drive.connect(b.dataset.folder);
        Sync.configure(Drive.remote);
        toast(_t('არჩეულია: {name}', { name: folder.name }));
        await runSync('pull');
      } catch (e) {
        toast(e.message, 'error');
      }
      renderSettings();
      renderSync();
    })
  );
}

async function loadDriveMembers(box) {
  const el = $('#drvMembers', box);
  let list;
  try {
    list = await Drive.members();
  } catch (e) {
    if (el.isConnected) el.innerHTML = '';
    return;
  }
  if (!el.isConnected) return;
  const owner = Drive.state.folder.role === 'owner';
  const me = Drive.state.email;
  const roles = allRoles();
  const strict = !!state.settings.strictRoles;
  el.innerHTML = Views.settings.driveMembers({
    roles,
    strict,
    rows: list.map((p) => {
      const assigned = Ubnebi.domain.roleIdOf(state.settings, p.emailAddress);
      const appRole = assigned || 'editor';
      return {
        // Drive-ზე რედაქტორია, აპში კი როლი ვერ მოიძებნა (სხვა მისამართით შევიდა ან Drive-ში ხელით დაემატა)
        unassigned: p.role === 'writer' && !assigned,
        id: p.id,
        email: p.emailAddress || '',
        name: p.displayName || p.emailAddress,
        isMe: p.emailAddress === me,
        editable: owner && p.role !== 'owner',
        driveRole: p.role,
        appRole,
        roleName: (roles.find((r) => r.id === appRole) || {}).name || '',
        roleLabel: ROLE_LABEL[p.role] || p.role,
      };
    }),
  });
  $$('select[data-perm]', el).forEach((s) =>
    s.addEventListener('change', async () => {
      try {
        const [driveRole, appRole] = s.value.split(':');
        const cur = list.find((p) => p.id === s.dataset.perm);
        const restrictFirst = (!cur || cur.role !== 'writer') && driveRole === 'writer' && appRole && appRole !== 'editor';
        if (restrictFirst && !(await setAppRole(s.dataset.email, appRole))) {
          loadDriveMembers(box);
          return;
        }
        if (!cur || cur.role !== driveRole) {
          await Drive.changeRole(s.dataset.perm, driveRole);
          if (cur) cur.role = driveRole;
        }
        if (driveRole === 'writer' && !restrictFirst && !(await setAppRole(s.dataset.email, appRole))) {
          loadDriveMembers(box);
          return;
        }
        toast(_t('როლი შეიცვალა'));
      } catch (e) {
        toast(e.message, 'error');
        loadDriveMembers(box);
      }
    })
  );
  $$('button[data-revoke]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmDialog(_t('წვდომა მოეხსნება — ის ვეღარ ნახავს კრების მონაცემებს Drive-ზე. გავაგრძელოთ?'), { okLabel: _t('მოხსნა'), danger: true });
      if (!ok) return;
      try {
        await Drive.revoke(b.dataset.revoke);
        toast(_t('წვდომა მოიხსნა'));
        loadDriveMembers(box);
      } catch (e) {
        toast(e.message, 'error');
      }
    })
  );
}

function renderSettings() {
  $('#view-settings').innerHTML = Views.settings.page({
    s: state.settings,
    serverMode: SERVER_MODE,
    notif: 'Notification' in window ? Notification.permission : 'unsupported',
    app: APP,
    build: window.UBNEBI_VERSION || '',
  });
  I18N.bindLangSelect($('#langSel'));

  $('#btnExport').addEventListener('click', () => {
    if (SERVER_MODE) location.href = '/api/export';
    else LocalStore.exportFile().catch((e) => toast(e.message, 'error'));
  });
  const btnWipe = $('#btnWipe');
  if (btnWipe) btnWipe.addEventListener('click', () => wipeFromDevice());
  const importDir = $('#importDir');
  if (importDir) {
    importDir.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      const ok = await confirmDialog(
        _t('გადმოტანა ჩაანაცვლებს ყველა არსებულ მონაცემს ამ ბრაუზერში (წევრები, უბნები, ისტორია, სურათები). არჩეულია {n} ფაილი. გავაგრძელოთ?', { n: files.length }),
        { okLabel: _t('გადმოტანა'), danger: true }
      );
      if (!ok) return;
      try {
        const r = await LocalStore.importFolder(files);
        toast(
          _t('გადმოტანილია: {territories} უბანი, {members} წევრი, {assignments} ჩანაწერი, {images} სურათი{missing}, {kmls} KML', {
            territories: r.territories,
            members: r.members,
            assignments: r.assignments,
            images: r.images,
            missing: r.missing ? ` (${_t('{n} ვერ მოიძებნა', { n: r.missing })})` : '',
            kmls: r.kmls,
          })
        );
        await refresh();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }
  if (!SERVER_MODE) renderDrivePanel();
  if (!SERVER_MODE && typeof renderSharePanel === 'function') renderSharePanel();

  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    await act(
      () =>
        api('PUT', '/api/settings', {
          congregationName: f.congregationName.value,
          defaultMonths: Number(f.defaultMonths.value),
          warnDays: Number(f.warnDays.value),
          reminderOverdue: f.reminderOverdue.value,
          reminderSoon: f.reminderSoon.value,
          cardCenter: { lat: Number(f.cardCenterLat.value), lng: Number(f.cardCenterLng.value) },
          cardLocality: f.cardLocality.value,
        }),
      _t('პარამეტრები შენახულია')
    );
  });
  const themeSel = $('#themeSel');
  themeSel.value = localStorage.getItem('theme') || 'auto';
  if (!themeSel.value) themeSel.value = 'auto'; // უცნობი (ძველი) მნიშვნელობა → სისტემის მიხედვით
  themeSel.addEventListener('change', () => {
    localStorage.setItem('theme', themeSel.value);
    if (window.applyTheme) applyTheme(themeSel.value);
    toast(_t('იერსახე შეიცვალა'));
  });
  const btnNotify = $('#btnNotify');
  if (btnNotify) {
    btnNotify.addEventListener('click', async () => {
      const p = await Notification.requestPermission();
      renderSettings();
      if (p === 'granted') {
        toast(_t('შეტყობინებები ჩართულია'));
        checkNotifications(true);
      }
    });
  }
  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (err) {
      return toast(_t('ფაილი ვერ წაიკითხა — არასწორი JSON'), 'error');
    }
    const ok = await confirmDialog(
      SERVER_MODE
        ? _t('იმპორტი ჩაანაცვლებს ყველა არსებულ მონაცემს (წევრები, უბნები, ისტორია). არსებული მონაცემების ასლი შეინახება data/backups-ში. გავაგრძელოთ?')
        : _t('იმპორტი ჩაანაცვლებს ყველა არსებულ მონაცემს (წევრები, უბნები, ისტორია). გავაგრძელოთ?'),
      { okLabel: _t('იმპორტი'), danger: true }
    );
    if (!ok) return;
    await act(() => api('POST', '/api/import', parsed), _t('მონაცემები აღდგენილია'));
  });
}

/** ამ მოწყობილობიდან ყველა ლოკალური მონაცემისა და Google-ის სესიის სრულად წაშლა (Drive-ზე ხელუხლებელი რჩება). */
async function wipeFromDevice() {
  if (isDemo()) return LocalStore.exitDemo();
  const ok = await confirmDialog(
    _t('ამ მოწყობილობიდან წაიშლება კრების ყველა ლოკალური მონაცემი, სურათი და სესია (Google Drive-ზე არსებული ფაილები ხელუხლებელი დარჩება). გავაგრძელოთ?'),
    { okLabel: _t('წაშლა'), danger: true }
  );
  if (!ok) return;
  if (typeof shareForgetAll === 'function') await shareForgetAll();
  if (window.Sync) Sync.configure(null);
  if (window.Drive) Drive.reset();
  await LocalStore.wipe();
  welcome.list = null;
  view = 'dashboard';
  await refresh();
  renderSync();
  toast(_t('მონაცემები წაიშალა ამ მოწყობილობიდან'));
}
