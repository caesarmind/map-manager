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

/** მოწვევის პირადი ბმული: საქაღალდე + კრების ფაილები, სტენდის ცხრილიც (Picker მხოლოდ მათ აჩვენებს) + კრების სახელი.
 *  more — ჯგუფის ზედამხედველის ანგარიშების ფაილები, რომ ყველაფერი ერთ ფანჯარაში მოინიშნოს. */
function inviteLink(f, appUrl, more) {
  const q = new URLSearchParams({ join: f.id });
  if (f.dbId && f.packId) q.set('f', [f.dbId, f.packId, state.settings.standFileId, ...(more || [])].filter(Boolean).join(','));
  if (state.settings.congregationName) q.set('n', state.settings.congregationName);
  return `${appUrl}?${q}`;
}

/** ბმულის ადგილი წერილში, სანამ ფაილი Drive-ზე არ არის (გაგზავნისას იქმნება). */
const INVITE_LINK_LATER = _t('[ბმული გაგზავნისას ჩაიწერება]');
/** წერილის ტექსტში მოწვევის ბმულის შეცვლა (კრების ↔ სტენდის ცხრილის ↔ ჯგუფის ანგარიშების). */
const withInviteLink = (text, link) => {
  const s = String(text || '');
  if (s.includes(INVITE_LINK_LATER)) return s.replace(INVITE_LINK_LATER, () => link);
  return s.replace(/https?:\/\/\S+[?&](?:join|stand|reports)=\S+/, () => link);
};

/** მოწვევა გაიგზავნა: ბმული აქვეა, რომ წერილის მოუსვლელობა არავის აბრკოლებდეს.
 *  m = { name, email, links: [{ label, link }], mailed (Google-ის წერილი მიდის), separate (მხოლოდ ცალკე ფაილები) } */
function inviteDone(m) {
  const el = openModal({ title: _t('მოწვევა გაიგზავნა'), body: Views.settings.inviteDone(m) });
  $$('[data-invite-copy]', el).forEach((b) => {
    b.onclick = async () => {
      const input = $('input', b.parentElement);
      try {
        await navigator.clipboard.writeText(input.value);
        toast(_t('ბმული დაკოპირდა'));
      } catch (e) {
        input.select(); // ბრაუზერმა კოპირება არ დაუშვა — ბმული მონიშნულია, ხელით კოპირდება
      }
    };
  });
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
    backup: owner ? { ...(Drive.backupState() || {}), paused: !!state.settings.handover } : null,
    dirty: !!LocalStore.meta.dirty,
    pending: pendingCount,
    filesMissing: Drive.filesMissing(),
    // მოწვევის ფორმა: მზა როლები ჩექბოქსებია, დანარჩენი (სრული რედაქტორი, გამცემი, საკუთარი როლები) — სიაში
    duties: owner ? dutiesToPick() : [],
    groups: owner ? (state.settings.groups || []).map((g) => ({ id: g.id, name: groupLabel(g.id, g.name) })) : [],
    inviteRoles: owner ? allRoles().filter((r) => !Ubnebi.domain.comboParts(r.id)) : [],
    inviteLink: owner ? inviteLink(f, location.origin + location.pathname) : '',
    // მოწვევისას სახელის შესავსებად — პროგრამის წევრების სია
    memberNames: owner ? [...new Set(state.members.map((x) => x.name).filter(Boolean))].sort((a, b) => a.localeCompare(b)) : [],
  };
}

function renderDrivePanel() {
  if (!window.Drive) return;
  const boxes = [
    ['drive', $('#drivePanel')],
    ['access', $('#accessPanel')],
    ['roles', $('#rolesPanel')],
  ].filter(([, b]) => b);
  if (!boxes.length) return;
  const m = drivePanelModel();
  for (const [part, box] of boxes) {
    box.innerHTML = Views.settings.drivePanel(m, part);
    const exit = $('#drvDemoExit', box);
    if (exit) exit.addEventListener('click', () => LocalStore.exitDemo());
    if (m.step !== 'demo') bindDrivePanel(box);
  }
}

function bindDrivePanel(box) {
  const on = (sel, ev, fn) => {
    const el = $(sel, box);
    if (el) el.addEventListener(ev, fn);
  };
  const busy = async (btn, fn) => {
    if (btn) btn.disabled = true;
    settingsBusy++;
    try {
      await fn();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      settingsBusy--;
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
      // შექმნისას ჩართული მკაცრი რეჟიმი (და სახელი) პარამეტრების გვერდზე მაშინვე უნდა ჩანდეს
      await refresh();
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
  on('#drvInvite', 'change', (e) => inviteScopePaint(e.currentTarget));
  on('#drvInvite', 'submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const snap = { name: f.name.value, email: f.email.value, role: f.role.value, duties: inviteDuties(f), overseer: f.overseer.checked, group: f.group.value, message: f.message.value };
    let sent = false;
    busy($('button[type=submit]', f), async () => {
      const [driveRole, appRole] = inviteRoleOf(f).split(':');
      const gid = inviteGroupOf(f);
      if (driveRole === 'writer' && !appRole && !gid) throw new Error(_t('მონიშნეთ ერთი პასუხისმგებლობა მაინც'));
      const typed = String(f.email.value || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed)) throw new Error(_t('არასწორი ელფოსტა'));
      const fullName = String(f.name.value || '').trim();
      if (!fullName) throw new Error(_t('მიუთითეთ სახელი და გვარი'));
      // სტენდის პასუხისმგებელი და ჯგუფის ზედამხედველი: კრების საქაღალდე არ ეზიარება — უფლება მხოლოდ stand.json-ზე
      // ან თავისი ჯგუფის ანგარიშებზე, ბმულიც იმისია
      if (driveRole === 'writer' && (!appRole || standOnlyRole(appRole))) {
        const canon = Ubnebi.domain.canonEmail;
        const member = (await Drive.members()).some((p) => canon(p.emailAddress || '') === canon(typed));
        // კრების წევრს ჯგუფი პირდაპირ ემატება (პროგრამაში თვითონ გამოუჩნდება); სხვა საქმე კი სიაში ეცვლება
        if (member && (appRole || !gid))
          throw new Error(_t('{email} უკვე კრების წევრია. როლი ზემოთ, წევრების სიაში შეუცვალეთ.', { email: typed }));
        const text = (link) => withInviteLink(snap.message, link);
        const links = [];
        const emails = new Set([typed]);
        let mailed = false;
        let offered = false;
        if (gid) {
          const r = await reportsSendInvite(typed, gid, text);
          sent = true;
          emails.add(r.email);
          mailed = r.mailed;
          offered = r.offered;
          links.push({ label: _t('ანგარიშები: {groups}', { groups: r.group }), link: r.link });
        }
        if (standOnlyRole(appRole)) {
          try {
            const r = await standSendInvite(typed, text);
            sent = mailed = true;
            // ორი ახალი ერთად: მეორე პირველის გახსნის მერე ისედაც გამოჩნდება, მაგრამ პირველს ბმული სჭირდება
            offered = r.offered && (!gid || offered);
            emails.add(r.email);
            links.push({ label: _t('სტენდის ცხრილი'), link: r.link });
          } catch (err) {
            if (!sent) throw err;
            toast(_t('სტენდის ცხრილი ვერ გაუზიარდა: {error}', { error: err.message }), 'error'); // ანგარიშები უკვე გაზიარებულია
          }
        }
        // მოწვევა უკვე გაგზავნილია: სახელის შენახვის შეცდომამ ბმული არ უნდა დამალოს
        await setPersonName([...emails], fullName, true).catch((err) => toast(err.message, 'error'));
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
        perm = await Drive.invite(typed, sees ? 'writer' : driveRole, withInviteLink(snap.message, link));
      } catch (err) {
        if (gids.length) await setOverseer(typed, rep && !rep.all ? rep.gids : []).catch(() => {}); // მიუწვეველს ანგარიშებიც არ რჩება
        // მოწვევა ვერ გაიგზავნა (მაგ. მცდარი მისამართი) — ახლახან ჩაწერილი სახელი სიაში არ რჩება
        if (!hadName) await setPersonName(typed, '', false).catch(() => {});
        throw err;
      }
      sent = true;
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
      inviteDone({ offered, loses, name: fullName, email: actual || typed, links: [{ label: '', link }], mailed: true });
    }).then(() => {
      if (sent) return;
      const nf = $('#drvInvite');
      if (nf) {
        nf.name.value = snap.name;
        nf.email.value = snap.email;
        nf.role.value = snap.role;
        $$('input[name=duty]', nf).forEach((x) => (x.checked = snap.duties.includes(x.value)));
        nf.overseer.checked = snap.overseer;
        if (snap.group) nf.group.value = snap.group;
        inviteScopePaint(nf);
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
/** არჩევისთვის: არსებული როლები + მზა როლები პასუხისმგებლობით, რომლებიც ჯერ არ შენახულა. */
const rolesToPick = () => {
  const have = allRoles();
  return [...have, ...Ubnebi.domain.pickablePresets().filter((p) => !have.some((r) => r.id === p.id))];
};
/** პასუხისმგებლობები ჩექბოქსებისთვის; თუ მზა როლს კრებაში სახელი შეუცვალეს — ის სახელი. */
const dutiesToPick = () => Ubnebi.domain.pickablePresets().map((p) => ({ id: p.id, name: (allRoles().find((r) => r.id === p.id) || p).name }));
const inviteDuties = (f) => $$('input[name=duty]:checked', f).map((x) => x.value);
/** მოწვევის ფორმის არჩევანი: 'reader' ან 'writer:<როლი>' (არაფერია მონიშნული — 'writer:'). */
const inviteRoleOf = (f) => (f.role.value === 'duties' ? `writer:${Ubnebi.domain.comboId(inviteDuties(f)) || ''}` : f.role.value);
/** არჩეული ჯგუფი, თუ „ჯგუფის ზედამხედველია“ მონიშნული; სხვაგვარად ''. */
const inviteGroupOf = (f) => (f.role.value === 'duties' && f.overseer.checked ? f.group.value : '');
/**
 * კრების წევრს ჯგუფ(ებ)ის ზედამხედველობა მიეცა, შეეცვალა ან მოეხსნა (gids ცარიელია). ვისაც ანგარიშები როლით აქვს (მდივანი),
 * ფაილები ისედაც აქვს: მხოლოდ ის იწერება, რომელი ჯგუფია მისი. აბრუნებს ფაილების id-ებს მოწვევის ბმულისთვის.
 */
async function setOverseer(email, gids) {
  const byRole = Ubnebi.domain.roleIdOf(state.settings, email) && Ubnebi.domain.capsOf(state.settings, email).includes('reports');
  const files = byRole ? [] : await reportsGrantGroups(email, gids);
  await focusGroupsSet(email, gids);
  if (hasSync() && LocalStore.meta.dirty) await runSync('push');
  return files;
}
const overseerOf = (email) => Ubnebi.domain.focusGroups(Ubnebi.domain.focusOf(state.settings, email));
const groupNames = (gids) => gids.map((id) => groupLabel(id)).filter(Boolean).join(', ');
/** ჩექბოქსები მხოლოდ „პასუხისმგებლობების მიხედვით“ არჩევისას ჩანს; ქვემოთ წერია, რა გაეზიარება Drive-ზე. */
function inviteScopePaint(f) {
  const byDuty = f.role.value === 'duties';
  $('#inviteDuties', f).hidden = !byDuty;
  const id = byDuty ? inviteRoleOf(f).split(':')[1] : '';
  const gid = inviteGroupOf(f);
  $('#inviteGroupBox', f).hidden = !f.overseer.checked;
  // წერილის ველში ყოველთვის ის ბმულია, რომელიც ამ ადამიანს ეკუთვნის — იქიდან ხელითაც აკოპირებენ
  let link = inviteLink(Drive.state.folder, location.origin + location.pathname);
  if (standOnlyRole(id)) link = StandStore.info.fileId ? standLink(StandStore.info.fileId, state.settings.congregationName) : INVITE_LINK_LATER;
  else if (gid && !id) link = ReportsStore.info.fileId && ReportsStore.groups().some((g) => g.id === gid && g.fileId) ? reportsLinkFor(gid) : INVITE_LINK_LATER;
  f.message.value = withInviteLink(f.message.value, link);
  $('#inviteScope', f).textContent = gid
    ? !id
      ? _t('გაეზიარება მხოლოდ ამ ჯგუფის ანგარიშები.')
      : standOnlyRole(id)
        ? _t('გაეზიარება სტენდის ცხრილი და მხოლოდ ამ ჯგუფის ანგარიშები. თითოეულს თავისი ბმული აქვს.')
        : _t('გაეზიარება კრების საქაღალდე და ამ ჯგუფის ანგარიშები. ბმული ერთია.')
    : !id
    ? ''
    : standOnlyRole(id)
      ? _t('გაეზიარება მხოლოდ სტენდის ცხრილი.')
      : _t('გაეზიარება კრების საქაღალდე; პროგრამაში მხოლოდ თავის გვერდებს დაინახავს.');
}
const roleCaps = (roleId) => (rolesToPick().find((r) => r.id === roleId) || Ubnebi.domain.comboRole(roleId) || {}).caps || [];
/** როლი მხოლოდ სტენდის უფლებით (მაგ. „სტენდის პასუხისმგებელი“) — მას მთელი კრება არ სჭირდება. */
function standOnlyRole(roleId) {
  const r = rolesToPick().find((x) => x.id === roleId);
  return !!(r && Array.isArray(r.caps) && r.caps.length === 1 && r.caps[0] === 'stand');
}
/** მზა როლი პირველი გამოყენებისას კრების როლებში ინახება (შემდეგ მფლობელს მისი შეცვლა შეუძლია). */
async function ensurePresetRole(roleId) {
  // რამდენიმე პასუხისმგებლობის კომბინაციაც (c-…) ჩვეულებრივ როლად ინახება
  const preset = Ubnebi.domain.PRESET_ROLES.find((p) => p.id === roleId) || Ubnebi.domain.comboRole(roleId);
  if (!preset || allRoles().some((r) => r.id === roleId)) return;
  const roles = [...(state.settings.roles || []), { id: preset.id, name: preset.name, caps: preset.caps }];
  await api('PUT', '/api/settings', { roles });
  await refresh();
}

/**
 * რედაქტორის აპის როლი (settings.roleOf) — გამოქვეყნდება, რომ მის მოწყობილობაზეც მოქმედებდეს.
 * აბრუნებს true-ს მხოლოდ მაშინ, როცა Drive-ზეც წარმატებით გამოქვეყნდა (ან სინქრონიზაცია ჩართული არაა).
 */
/**
 * ადამიანის სახელი (settings.names) — მხოლოდ მფლობელი. publish=true — მაშინვე ქვეყნდება.
 * emails — ერთი ან რამდენიმე მისამართი (მაგ. აკრეფილი და Google-ის ნამდვილი).
 */
async function setPersonName(emails, name, publish = true) {
  const c = Ubnebi.domain.canonEmail;
  const list = [].concat(emails).filter(Boolean).map((e) => String(e).trim().toLowerCase());
  const targets = new Set(list.map(c));
  const names = Object.fromEntries(Object.entries(state.settings.names || {}).filter(([k]) => !targets.has(c(k))));
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (n) for (const e of list) names[e] = n;
  await api('PUT', '/api/settings', { names });
  await refresh();
  if (publish && hasSync()) await runSync('push');
}

/**
 * „პასუხისმგებლობები და ჯგუფი…“: მზა როლების მონიშვნა. აბრუნებს { id, gids }: როლი (ერთი — მზა როლი, რამდენიმე — კომბინაცია
 * „c-…“) და ჯგუფები, რომლებსაც ზედამხედველობს; გაუქმებისას null. current — ახლანდელი როლი, მისი ნაწილები წინასწარ მონიშნულია.
 */
function comboDialog(current, gids = []) {
  const D = Ubnebi.domain;
  const on = new Set(D.comboChecked(current));
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const m = openModal({
      title: _t('რამდენიმე პასუხისმგებლობა'),
      body: Views.settings.comboBody({ presets: D.pickablePresets().map((p) => ({ id: p.id, name: p.name, on: on.has(p.id) })), groups: (state.settings.groups || []).map((g) => ({ id: g.id, name: groupLabel(g.id, g.name), on: gids.includes(g.id) })) }),
      onClose: () => finish(null),
    });
    $('#comboNo', m).onclick = () => closeModal(false);
    $('#comboForm', m).addEventListener('submit', (e) => {
      e.preventDefault();
      const id = D.comboId($$('input[name=preset]:checked', e.target).map((x) => x.value));
      if (!id) return toast(_t('მონიშნეთ ერთი პასუხისმგებლობა მაინც'), 'error');
      finish({ id, gids: $$('input[name=group]:checked', e.target).map((x) => x.value) });
      closeModal(false);
    });
  });
}
/** არჩევანი „პასუხისმგებლობები და ჯგუფი…“ სიაში: ფანჯარა, შემდეგ არჩეული როლი სიაში ჩნდება და ინიშნება. აბრუნებს ჯგუფებს; null — გაუქმდა. */
async function pickCombo(select, current, gids) {
  const picked = await comboDialog(current, gids);
  if (!picked) return null;
  const { id } = picked;
  const value = `writer:${id}`;
  if (![...select.options].some((o) => o.value === value)) {
    const role = rolesToPick().find((r) => r.id === id) || Ubnebi.domain.comboRole(id);
    const o = new Option(role.name, value);
    select.insertBefore(o, [...select.options].find((x) => x.value === 'combo'));
  }
  select.value = value;
  return picked.gids;
}

function renameDialog(email, name) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const m = openModal({ title: _t('სახელის შეცვლა'), body: Views.settings.renameBody({ email, name }), onClose: () => finish(null) });
    $('#rnNo', m).onclick = () => closeModal(false);
    $('#renameForm', m).addEventListener('submit', (e) => {
      e.preventDefault();
      finish(e.target.name.value);
      closeModal(false);
    });
    setTimeout(() => $('#renameForm input[name=name]', m).focus(), 0);
  });
}

async function setAppRole(email, roleId, prevEmail) {
  await ensurePresetRole(roleId);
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
  // კომბინაცია, რომელიც აღარავის აქვს, როლების სიიდან ქრება (ხელით შექმნილი და მზა როლები რჩება)
  const have = state.settings.roles || [];
  const roles = Ubnebi.domain.pruneCombos(have, roleOf);
  const pruned = roles.length !== have.length;
  if (changed || pruned) {
    await api('PUT', '/api/settings', pruned ? { roles, roleOf } : { roleOf });
    await refresh();
  }
  if (hasSync() && (changed || pruned || LocalStore.meta.dirty)) {
    const r = await runSync('push');
    if (!r || (r.status !== 'pushed' && r.status !== 'nothing')) return false;
    // ატვირთვისას ამ მოწყობილობაზე კიდევ რამე შეიცვალა (გამოუქვეყნებელი დარჩა): ეს როლს არ ეხება, თუ ის უკვე საერთო ასლშია
    if (LocalStore.meta.dirty) {
      const base = await LocalStore.sync.getBase();
      if ((Ubnebi.domain.roleIdOf(base && base.settings, e) || '') !== (roleId || '')) return false;
    }
  }
  return true;
}

/** სტენდის ან ანგარიშების დღის ასლის აღდგენა (Drive → „ასლები“): რაც ასლში წერია, ბრუნდება; მას შემდეგ დამატებული რჩება. */
async function restorePart(b) {
  const stand = b.ubnebiBackup === 'stand';
  if (SERVER_MODE || !(stand ? b.doc : b.ubnebiBackup === 'reports' && b.groups)) return toast(_t('ფაილი ვერ წაიკითხა — არასწორი JSON'), 'error');
  if (isViewer() || !can(stand ? 'stand' : 'reports')) return toast(_t('თქვენს როლს ეს არ შეუძლია (საჭიროა: {cap})', { cap: Ubnebi.domain.CAPS[stand ? 'stand' : 'reports'] }), 'error');
  const ok = await confirmDialog(
    stand
      ? _t('სტენდის ცხრილში აღდგება ის, რაც ამ ასლში წერია. ასლის შემდეგ დამატებული ცვლები დარჩება. გავაგრძელოთ?')
      : _t('აღდგება ანგარიშები, რომლებიც ამ ასლში წერია. ასლის შემდეგ დამატებული ანგარიშები დარჩება. გავაგრძელოთ?'),
    { okLabel: _t('აღდგენა'), danger: true }
  );
  if (!ok) return;
  try {
    await (stand ? StandStore.restore(b.doc) : ReportsStore.restore(b.groups));
    toast(_t('მონაცემები აღდგენილია'));
    if (stand) standAfterMainSync();
    else reportsAfterMainSync();
  } catch (e) {
    toast(e.message, 'error');
  }
}

/** წასაშლელი როლი ვიღაცას აქვს: რა მიენიჭოთ. აბრუნებს როლის id-ს, 'none'-ს (როლის გარეშე), ან null-ს (გაუქმდა). */
function roleReplaceDialog(name, holders, roles) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const m = openModal({
      title: _t('როლის წაშლა'),
      body: Views.settings.roleReplaceBody({ name, people: holders.map((e) => personName(e)), roles: roles.map((r) => ({ id: r.id, name: r.name })) }),
      onClose: () => finish(null),
    });
    $('#rrNo', m).onclick = () => closeModal(false);
    $('#roleReplaceForm', m).addEventListener('submit', (e) => {
      e.preventDefault();
      if (!e.target.next.value) return;
      finish(e.target.next.value);
      closeModal(false);
    });
  });
}

function renderRolesEditor(el) {
  const custom = state.settings.roles || [];
  el.innerHTML = Views.settings.rolesEditor({ caps: Ubnebi.domain.CAPS, builtin: Ubnebi.domain.BUILTIN_ROLES, custom, strict: !!state.settings.strictRoles });
  $('#strictRoles', el).addEventListener('change', (e) => setStrictRoles(e.target));
  // ფართო უფლება ვიწროებს მოიცავს: ისინი თავისით ინიშნება და ცალკე აღარ იცვლება
  const implied = Ubnebi.domain.CAP_IMPLIES;
  const syncImplied = (card) => {
    const on = new Set();
    for (const [k, list] of Object.entries(implied)) if ($(`input[data-cap="${k}"]`, card).checked) list.forEach((c) => on.add(c));
    for (const i of $$('input[data-cap]', card)) {
      if (on.has(i.dataset.cap)) {
        if (!i.checked) i.dataset.auto = '1';
        i.checked = i.disabled = true;
      } else if (i.disabled) {
        i.disabled = false;
        if (i.dataset.auto) i.checked = false;
        delete i.dataset.auto;
      }
    }
  };
  $$('.role-card[data-role]', el).forEach((c) => {
    syncImplied(c);
    c.addEventListener('change', () => syncImplied(c));
  });
  const collect = () =>
    $$('.role-card[data-role]', el).map((c) => ({
      id: c.dataset.role,
      name: $('.role-name', c).value,
      caps: $$('input[data-cap]:checked', c).filter((i) => !i.dataset.auto).map((i) => i.dataset.cap),
    }));
  const reporters = () => {
    const s = state.settings;
    return Object.keys(s.roleOf || {}).filter((e) => Ubnebi.domain.capsOf(s, e).includes('reports'));
  };
  const save = async (roles, msg, extra) => {
    const before = reporters();
    try {
      await api('PUT', '/api/settings', { roles, ...(extra || {}) });
      await refresh();
      // ვისაც ანგარიშების უფლება მოეხსნა, ფაილებზე წვდომაც ახლავე ეხსნება (თუ ვერ მოხერხდა, სინქრონიზაცია ისევ ცდის)
      const after = reporters();
      const lost = before.filter((e) => !after.includes(e));
      if (lost.length && window.ReportsStore && ReportsStore.info.online && Drive.state.folder.role === 'owner') {
        await ReportsStore.dropAccess(lost).catch((e) => toast(_t('ანგარიშების ფაილებზე წვდომა ვერ მოიხსნა: {error}. შემდეგ სინქრონიზაციაზე თავიდან ვცდით.', { error: e.message }), 'error'));
      }
      if (view === 'settings') renderSettings();
      toast(msg);
      if (hasSync()) await runSync('push');
      // როლს ანგარიშების უფლება დაემატა: ვისაც ეს როლი აქვს, ფაილები მაშინვე ეზიარება
      if (after.some((e) => !before.includes(e)) && window.ReportsStore && ReportsStore.info.online && Drive.state.folder.role === 'owner') await reportsShareByRole();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  $('#roleAdd', el).addEventListener('click', () => save([...collect(), { name: _t('ახალი როლი {n}', { n: custom.length + 1 }), caps: ['assign'] }], _t('როლი დაემატა — მონიშნეთ უფლებები და შეინახეთ')));
  $('#roleSave', el).addEventListener('click', () => save(collect(), _t('როლები შეინახა')));
  $$('[data-role-del]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const D = Ubnebi.domain;
      const id = b.dataset.roleDel;
      const left = collect().filter((r) => r.id !== id);
      const holders = Object.entries(state.settings.roleOf || {}).filter(([, r]) => r === id).map(([e]) => e);
      if (!holders.length) {
        if (await confirmDialog(_t('როლი წაიშლება. გავაგრძელოთ?'), { okLabel: _t('წაშლა'), danger: true })) save(left, _t('როლი წაიშალა'));
        return;
      }
      // ვისაც ეს როლი აქვს, სრული რედაქტორი თავისით არ ხდება: მფლობელი ირჩევს, რა მიენიჭოს
      const gone = custom.find((r) => r.id === id) || { name: id };
      const next = await roleReplaceDialog(gone.name, holders, rolesToPick().filter((r) => r.id !== id && (D.comboParts(r.id) || []).length < 2));
      if (next === null) return;
      if (next === 'none') return save(left, _t('როლი წაიშალა')); // domain: მკაცრ რეჟიმში ჩანაწერი იშლება, არამკაცრში „none“ იწერება
      const roleOf = { ...(state.settings.roleOf || {}) };
      for (const e of holders) roleOf[e] = next;
      // არჩეული მზა როლი პირველი გამოყენებისას კრების როლებში ინახება, როგორც მოწვევისას
      const preset = !D.BUILTIN_ROLES.some((r) => r.id === next) && !left.some((r) => r.id === next) ? D.PRESET_ROLES.find((p) => p.id === next) : null;
      save(preset ? [...left, { id: preset.id, name: preset.name, caps: preset.caps }] : left, _t('როლი წაიშალა'), { roleOf });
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
  if (!el.isConnected || !Drive.state.folder) return; // სანამ სია ჩამოვიდა, კრება შეიძლება გაითიშა
  const owner = Drive.state.folder.role === 'owner';
  if (owner) loadSeparate(box, list);
  const me = Drive.state.email;
  const roles = owner ? rolesToPick() : allRoles();
  // მინიჭებული მზა როლი ან კომბინაცია, რომელიც სიაში (ჯერ) არ წერია, მაინც თავისი სახელით ჩანს
  for (const p of list) {
    const r = Ubnebi.domain.roleFor(state.settings, Ubnebi.domain.roleIdOf(state.settings, p.emailAddress));
    if (r && !roles.some((x) => x.id === r.id)) roles.push(r);
  }
  const strict = !!state.settings.strictRoles;
  const handover = state.settings.handover || null;
  el.innerHTML = Views.settings.driveMembers({
    roles,
    strict,
    owner,
    handover,
    canHand: owner && !handover,
    rows: list.map((p) => {
      const assigned = Ubnebi.domain.roleIdOf(state.settings, p.emailAddress);
      const appRole = assigned || 'editor';
      const seesOnly = p.role === 'writer' && assigned === Ubnebi.domain.VIEW_ROLE;
      return {
        // Drive-ზე რედაქტორია, აპში კი როლი ვერ მოიძებნა (სხვა მისამართით შევიდა ან Drive-ში ხელით დაემატა)
        unassigned: p.role === 'writer' && !assigned,
        // როლი წაიშალა და სხვა არ მიენიჭა (ან ჩანაწერი დაზიანებულია): ვერაფერს ცვლის
        lost: p.role === 'writer' && !seesOnly && !!assigned && !Ubnebi.domain.roleFor(state.settings, assigned),
        id: p.id,
        email: p.emailAddress || '',
        // მფლობელის მითითებული სახელი; თუ არ არის — Google-ის სახელი ან ელფოსტა
        given: Ubnebi.domain.nameOf(state.settings, p.emailAddress) || '',
        name: Ubnebi.domain.nameOf(state.settings, p.emailAddress) || p.displayName || p.emailAddress,
        isMe: p.emailAddress === me,
        editable: owner && p.role !== 'owner',
        driveRole: seesOnly ? 'reader' : p.role,
        appRole,
        overseer: p.role === 'writer' && !seesOnly ? groupNames(overseerOf(p.emailAddress)) : '',
        roleName: (roles.find((r) => r.id === appRole) || {}).name || '',
        roleLabel: ROLE_LABEL[seesOnly ? 'reader' : p.role] || p.role,
      };
    }),
  });
  $$('select[data-perm]', el).forEach((s) =>
    s.addEventListener('change', async () => {
      try {
        const D = Ubnebi.domain;
        const hadGroups = overseerOf(s.dataset.email);
        let groups = hadGroups;
        if (s.value === 'combo') {
          groups = await pickCombo(s, D.roleIdOf(state.settings, s.dataset.email), hadGroups);
          if (!groups) return loadDriveMembers(box);
        }
        const [driveRole, appRole] = s.value.split(':');
        const cur = list.find((p) => p.id === s.dataset.perm);
        // როლით ჰქონდა ანგარიშები (მაგ. მდივანი)? თუ ახალი როლით აღარ ეკუთვნის, ფაილებზე წვდომაც იხსნება
        // დაშიფრულ კრებაში მნახველი Drive-ზე რედაქტორია, აპში კი — „მხოლოდ ნახვა“
        const sees = driveRole === 'reader' && secureNow();
        const byRole = () => !!D.roleIdOf(state.settings, s.dataset.email) && D.capsOf(state.settings, s.dataset.email).includes('reports');
        const hadReports = byRole();
        const restrictFirst = (!cur || cur.role !== 'writer') && driveRole === 'writer' && appRole && appRole !== 'editor';
        if (restrictFirst && !(await setAppRole(s.dataset.email, appRole))) {
          loadDriveMembers(box);
          return;
        }
        if (sees) {
          await dropOfferTo(s.dataset.email);
          if (!(await setAppRole(s.dataset.email, D.VIEW_ROLE))) return loadDriveMembers(box);
        }
        const onDrive = sees ? 'writer' : driveRole;
        if (!cur || cur.role !== onDrive) {
          if (driveRole !== 'writer') await dropOfferTo(s.dataset.email);
          await Drive.changeRole(s.dataset.perm, onDrive);
          if (cur) cur.role = onDrive;
        }
        if (driveRole === 'writer' && !restrictFirst && !(await setAppRole(s.dataset.email, appRole))) {
          loadDriveMembers(box);
          return;
        }
        // მნახველს აპის როლი აღარ აქვს: სიაში დარჩენილი ჩანაწერით ანგარიშების ფაილები მოგვიანებით ისევ გაეზიარებოდა
        if (driveRole !== 'writer' && !sees) await setAppRole(s.dataset.email, '');
        if (hadReports && !(driveRole === 'writer' && byRole())) await Drive.reports.drop(s.dataset.perm);
        // ახლა გახდა მდივანი: ანგარიშების ფაილები მაშინვე ეზიარება, როგორც მოწვევისას
        if (!hadReports && driveRole === 'writer' && byRole()) await reportsShareByRole();
        // ჯგუფის ზედამხედველობა როლისგან დამოუკიდებელია: ყოფილ მდივანს თავისი ჯგუფი რჩება, მნახველს — არა
        if (driveRole !== 'writer') groups = [];
        if (groups.join() !== hadGroups.join() || (groups.length && hadReports !== byRole())) await setOverseer(s.dataset.email, groups);
        toast(_t('როლი შეიცვალა'));
        if (s.isConnected && (groups.length || hadGroups.length)) loadDriveMembers(box);
      } catch (e) {
        toast(e.message, 'error');
        loadDriveMembers(box);
      }
    })
  );
  $$('button[data-handover]', el).forEach((b) => b.addEventListener('click', () => offerHandover(b.dataset.handover, box)));
  $$('button[data-rename]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const n = await renameDialog(b.dataset.rename, b.dataset.name);
      if (n === null) return;
      try {
        await setPersonName(b.dataset.rename, n);
        toast(_t('სახელი შეინახა'));
      } catch (e) {
        toast(e.message, 'error');
      }
      loadDriveMembers(box);
    })
  );
  const hoCancel = $('#handoverCancel', el);
  if (hoCancel) hoCancel.addEventListener('click', () => cancelHandover(hoCancel, box));
  $$('button[data-revoke]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmDialog(_t('წვდომა მოეხსნება — ის ვეღარ ნახავს კრების მონაცემებს Drive-ზე. გავაგრძელოთ?'), { okLabel: _t('მოხსნა'), danger: true });
      if (!ok) return;
      try {
        const gone = list.find((p) => p.id === b.dataset.revoke);
        if (gone && gone.emailAddress) await dropOfferTo(gone.emailAddress);
        await Drive.revoke(b.dataset.revoke);
        await offerDrop(b.dataset.revoke);
        if (gone && gone.emailAddress) await devDropPerson(gone.emailAddress);
        // აპის როლიც იშლება (settings.roleOf), რომ როლით მიცემული უფლებები მოგვიანებით თავისით არ დაბრუნდეს
        if (gone && gone.emailAddress) {
          await focusGroupsSet(gone.emailAddress, []);
          await setAppRole(gone.emailAddress, '');
        }
        toast(_t('წვდომა მოიხსნა'));
        loadDriveMembers(box);
      } catch (e) {
        toast(e.message, 'error');
      }
    })
  );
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

async function loadSeparate(box, folder) {
  const el = $('#drvSeparate', box);
  if (!el) return;
  const m = await separatePeople(folder);
  if (!el.isConnected || !Drive.state.folder) return;
  el.innerHTML = Views.settings.separate(m);
  const reload = () => el.isConnected && loadSeparate(box, folder);
  $$('button[data-copy-link]', el).forEach((b) => b.addEventListener('click', () => reportsCopy(b.dataset.copyLink, _t('ბმული დაკოპირდა'))));
  $$('button[data-rename]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const n = await renameDialog(b.dataset.rename, b.dataset.name);
      if (n === null) return;
      try {
        await setPersonName(b.dataset.rename, n);
        toast(_t('სახელი შეინახა'));
      } catch (e) {
        toast(e.message, 'error');
      }
      reload();
    })
  );
  $$('button[data-separate-revoke]', el).forEach((b) =>
    b.addEventListener('click', async () => {
      const p = m.rows.find((x) => x.id === b.dataset.separateRevoke);
      const what = [p.stand && _t('სტენდის ცხრილი'), p.reports && _t('ანგარიშები: {groups}', { groups: p.reports.names })].filter(Boolean).join('; ');
      if (!(await confirmDialog(_t('{name}: წვდომა მოეხსნება ({what}). გავაგრძელოთ?', { name: p.name, what }), { okLabel: _t('მოხსნა'), danger: true }))) return;
      b.disabled = true;
      try {
        if (p.stand) await Drive.stand.revoke(m.standId, p.id);
        if (p.reports) {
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
        toast(_t('წვდომა მოიხსნა'));
      } catch (e) {
        toast(e.message, 'error');
      }
      standView.people = reportsView.people = null;
      reload();
    })
  );
}

/* ---------------- პარამეტრების გვერდი: მიმოხილვა და ქვეგვერდები ---------------- */
/** '' — მიმოხილვა; სხვაგვარად ქვეგვერდი (Views.settings.subTitle-ის გასაღებები) */
let settingsSub = '';
let settingsAnchor = '';

/** პარამეტრების გახსნა კონკრეტულ ქვეგვერდზე (მაგ. სინქრონიზაციის ზოლიდან → 'drive'). */
function openSettingsAt(sub, anchor) {
  settingsSub = sub || '';
  settingsAnchor = anchor || '';
  if (view === 'settings') {
    if (!settingsAnchor) window.scrollTo(0, 0);
    renderSettings(); // ღუზას (თუ არის) თავად ახვევს
  } else {
    const a = settingsAnchor;
    switchView('settings'); // გვერდს თავში აბრუნებს — ღუზაზე მერე გადავდივართ
    const t = a && view === 'settings' && document.getElementById(a);
    if (t) t.scrollIntoView({ block: 'start' });
  }
}

const THEME_LABEL = () => ({ auto: _t('სისტემის მიხედვით'), light: _t('ნათელი'), dark: _t('მუქი') });
const LANG_LABEL = { ka: 'ქართული', ru: 'Русский', en: 'English' };

/** მიმოხილვის ჯგუფები — თითო სტრიქონი მოკლე შეჯამებით, დაჭერით ქვეგვერდი იხსნება. */
function settingsOverviewModel() {
  const s = state.settings;
  const S = Views.settings;
  const drive = !SERVER_MODE && window.Drive;
  const st = drive ? Drive.state : {};
  const folder = drive && !isDemo() ? st.folder : null;
  const signed = drive && Drive.signedIn();
  const who = folder ? `${personName(st.email)} · ${ROLE_LABEL[folder.role] || folder.role}` : '';
  const cong = {
    title: S.subTitle('cong'),
    rows: [
      {
        sub: 'cong',
        icon: 'building',
        label: _t('დასახელება და ვადები'),
        value: [s.congregationName || '—', _t('{n} თვე', { n: s.defaultMonths }), _t('გაფრთხილება {n} დღით ადრე', { n: s.warnDays })].join(' · '),
      },
      { sub: 'cong', anchor: 'setReminders', icon: 'message', label: _t('შეხსენების ტექსტები') },
      {
        sub: 'cong',
        anchor: 'setCards',
        icon: 'card',
        label: _t('უბნის ბარათები'),
        value: s.cardLocality || (s.cardCenter ? `${s.cardCenter.lat}, ${s.cardCenter.lng}` : ''),
      },
    ],
  };
  const groups = { left: [cong], right: [] };
  if (!SERVER_MODE) {
    const access = { title: S.subTitle('access'), rows: [] };
    access.rows.push({
      sub: 'access',
      icon: 'users',
      label: folder && folder.role === 'owner' ? _t('ვის აქვს წვდომა, მოწვევა') : _t('ვის აქვს წვდომა'),
      value: folder ? _t('თქვენ: {role}', { role: ROLE_LABEL[folder.role] || folder.role }) : _t('კრება Drive-ზე არ არის დაკავშირებული'),
    });
    if (folder && folder.role === 'owner')
      access.rows.push({
        sub: 'roles',
        icon: 'settings',
        label: _t('როლები და მკაცრი რეჟიმი'),
        value: s.strictRoles ? _t('მკაცრი რეჟიმი ჩართულია') : _t('მკაცრი რეჟიმი გამორთულია'),
      });
    // მფლობელობის გადაცემა: მფლობელს ყოველთვის, სხვებს — როცა შეთავაზება მიმდინარეობს (ღილაკები წევრების სიაშია)
    const h = s.handover;
    if (folder && (folder.role === 'owner' || h))
      access.rows.push({
        sub: 'access',
        anchor: 'accessPanel',
        icon: 'hand-out',
        label: _t('მფლობელობის გადაცემა'),
        value: h ? _t('შეთავაზებულია: {to}', { to: personName(h.to) }) : _t('წევრების სიაში, რედაქტორის სტრიქონში'),
      });
    if (devOn()) access.rows.push({ sub: 'access', anchor: 'devicesPanel', icon: 'lock', label: _t('მოწყობილობები') });
    if (typeof shareAllowed === 'function' && shareAllowed())
      access.rows.push({ sub: 'access', anchor: 'sharePanel', icon: 'eye', label: _t('დროებითი ბმული სანახავად') });
    groups.left.push(access);
  }
  const meta = !SERVER_MODE && window.LocalStore ? LocalStore.meta : {};
  const syncVal = isDemo()
    ? _t('სადემონსტრაციო ვერსია')
    : folder
      ? [folder.name, meta.dirty ? _t('გამოუქვეყნებელი ცვლილებაა') : meta.lastPullAt ? _t('ბოლოს: {when}', { when: fmtWhen(meta.lastPullAt, true) }) : '']
          .filter(Boolean)
          .join(' · ')
      : signed
        ? _t('შესული ხართ როგორც {email}', { email: st.email })
        : _t('შესული არ ხართ');
  const backup = {
    title: S.subTitle('drive', SERVER_MODE),
    rows: [
      ...(SERVER_MODE ? [] : [{ sub: 'drive', icon: 'cloud', label: _t('კრება Google Drive-ზე'), value: syncVal }]),
      { sub: 'drive', anchor: 'backupPanel', icon: 'save', label: _t('სარეზერვო ასლი, ექსპორტი, იმპორტი') },
      ...(SERVER_MODE ? [] : [{ sub: 'drive', anchor: 'backupPanel', icon: 'trash', label: _t('ამ მოწყობილობიდან წაშლა'), danger: true }]),
    ],
  };
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const me = {
    title: S.subTitle('me'),
    rows: [
      {
        sub: 'me',
        icon: 'palette',
        label: _t('იერსახე და ენა'),
        value: `${THEME_LABEL()[localStorage.getItem('theme') || 'auto'] || THEME_LABEL().auto} · ${LANG_LABEL[I18N.lang] || I18N.lang}`,
      },
      { sub: 'me', anchor: 'notifPanel', icon: 'bell', label: _t('შეხსენებები'), value: S.notifLabel(notif) },
    ],
  };
  const help = {
    title: S.subTitle('help'),
    rows: [
      { sub: 'help', icon: 'info', label: _t('ტექნიკური ინფორმაცია'), value: APP.version ? _t('ვერსია {v}', { v: APP.version }) : '' },
      { href: 'about.html', icon: 'doc', label: _t('პროგრამის შესახებ, კონფიდენციალურობა') },
    ],
  };
  groups.right.push(backup, me, help);
  return { sub: [s.congregationName, who].filter(Boolean).join(' · '), ...groups };
}

/* პარამეტრების ღილაკის მოქმედება მიმდინარეობს (შესვლა, მოწვევა, გამოქვეყნება): შუაში refresh() გვერდს თავიდან
   არ ხატავს — თორემ ფორმა ცარიელდებოდა და გათიშული ღილაკი ისევ ირთვებოდა (ორჯერ დაჭერა, ორი მოწვევა). */
let settingsBusy = 0;
function renderSettings() {
  const root = $('#view-settings');
  if (settingsBusy && root.childElementCount) return;
  const sub = settingsSub;
  root.innerHTML = Views.settings.page({
    sub,
    s: state.settings,
    serverMode: SERVER_MODE,
    notif: 'Notification' in window ? Notification.permission : 'unsupported',
    app: APP,
    build: window.UBNEBI_VERSION || '',
    share: !!navigator.share,
    overview: sub ? null : settingsOverviewModel(),
  });
  // ნავიგაცია: სტრიქონი/ღილაკი data-sub-ით (ერთხელ მიბმული — root რჩება, შიგთავსი იცვლება)
  if (!root.dataset.nav) {
    root.dataset.nav = '1';
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sub]');
      if (!b || !root.contains(b)) return;
      e.preventDefault();
      openSettingsAt(b.dataset.sub, b.dataset.anchor);
    });
  }
  const on = (sel, ev, fn) => {
    const el = $(sel, root);
    if (el) el.addEventListener(ev, fn);
  };
  const langSel = $('#langSel', root);
  if (langSel) I18N.bindLangSelect(langSel);
  bindDiag($('#diagPanel', root));

  on('#btnExport', 'click', () => {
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
  if (!SERVER_MODE) renderDevicesPanel();
  if (!SERVER_MODE && typeof renderSharePanel === 'function') renderSharePanel();

  on('#settingsForm', 'submit', async (e) => {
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
  const themeSel = $('#themeSel', root);
  if (themeSel) {
    themeSel.value = localStorage.getItem('theme') || 'auto';
    if (!themeSel.value) themeSel.value = 'auto'; // უცნობი (ძველი) მნიშვნელობა → სისტემის მიხედვით
    themeSel.addEventListener('change', () => {
      localStorage.setItem('theme', themeSel.value);
      if (window.applyTheme) applyTheme(themeSel.value);
      toast(_t('იერსახე შეიცვალა'));
    });
  }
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
  on('#importFile', 'change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (err) {
      return toast(_t('ფაილი ვერ წაიკითხა — არასწორი JSON'), 'error');
    }
    if (parsed && parsed.ubnebiBackup) return restorePart(parsed);
    const ok = await confirmDialog(
      SERVER_MODE
        ? _t('იმპორტი ჩაანაცვლებს ყველა არსებულ მონაცემს (წევრები, უბნები, ისტორია). არსებული მონაცემების ასლი შეინახება data/backups-ში. გავაგრძელოთ?')
        : _t('იმპორტი ჩაანაცვლებს ყველა არსებულ მონაცემს (წევრები, უბნები, ისტორია). გავაგრძელოთ?'),
      { okLabel: _t('იმპორტი'), danger: true }
    );
    if (!ok) return;
    await act(() => api('POST', '/api/import', parsed), _t('მონაცემები აღდგენილია'));
  });
  if (settingsAnchor) {
    const target = document.getElementById(settingsAnchor);
    settingsAnchor = '';
    if (target) target.scrollIntoView({ block: 'start' });
  }
}

/** ამ მოწყობილობიდან ყველა ლოკალური მონაცემისა და Google-ის სესიის სრულად წაშლა (Drive-ზე ხელუხლებელი რჩება). */
async function wipeFromDevice() {
  if (isDemo()) return LocalStore.exitDemo();
  const ok = await confirmDialog(
    _t('ამ მოწყობილობიდან წაიშლება კრების ყველა ლოკალური მონაცემი, სურათი და სესია (Google Drive-ზე არსებული ფაილები ხელუხლებელი დარჩება). გავაგრძელოთ?') + (devOn() ? ` ${Devices.view.keeper ? _t('სხვა მოწყობილობებს აქედან ადასტურებთ: მერე ეს უფლება მხოლოდ სარეზერვო ფაილითა და აღდგენის ფურცლით დაბრუნდება.') : _t('თუ მერე დაბრუნდებით, მოწყობილობას თავიდან დადასტურება დასჭირდება.')}` : ''),
    { okLabel: _t('წაშლა'), danger: true }
  );
  if (!ok) return;
  if (typeof shareForgetAll === 'function') await shareForgetAll();
  if (window.Sync) Sync.configure(null);
  if (window.Drive) Drive.reset();
  await LocalStore.wipe();
  // გვერდი თავიდან იტვირთება: სტენდისა და ანგარიშების ასლი მეხსიერებაშიც არ უნდა დარჩეს (ძველი კრების ფაილის
  // id-ით შემდეგი კრების მონაცემები ძველ ფაილში ჩაიწერებოდა)
  location.reload();
}

/** ტექნიკური ინფორმაცია (პარამეტრები ან საწყისი ეკრანის ფანჯარა): ტექსტი, კოპირება, გაგზავნა, გასუფთავება. */
function bindDiag(root) {
  if (!root || !window.Diag) return;
  const pre = $('#diagText', root);
  let text = '';
  const fill = async () => {
    try {
      text = await Diag.report();
    } catch (e) {
      text = `report failed: ${e.message}`;
    }
    if (pre) pre.textContent = text;
    return text;
  };
  fill();
  const copy = async () => {
    try {
      // კოპირება დაწკაპუნების მომენტშივე უნდა დაიწყოს (Safari, Chrome) — ტექსტი კი შეიძლება ჯერ აიწყობოდეს:
      // ClipboardItem ახალ ტექსტს დაპირებად იღებს; ძველ ბრაუზერზე — უკვე აწყობილი ტექსტი
      if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        const blob = fill().then((t) => new Blob([t], { type: 'text/plain' }));
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      } else await navigator.clipboard.writeText(text || (await fill()));
      toast(_t('დაკოპირდა — ჩასვით წერილში და გაუგზავნეთ კრების მფლობელს'));
    } catch (e) {
      // კოპირება დაბლოკილია (ძველი ბრაუზერი, არა-https) — ტექსტს ვაჩენთ და ვნიშნავთ, ხელით დასაკოპირებლად
      const d = pre && pre.closest('details');
      if (d) d.open = true;
      if (pre) {
        const r = document.createRange();
        r.selectNodeContents(pre);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
      }
      toast(_t('ავტომატური კოპირება ვერ მოხერხდა — ტექსტი მონიშნულია, დააკოპირეთ ხელით'), 'info');
    }
  };
  const btnCopy = $('#diagCopy', root);
  if (btnCopy) btnCopy.addEventListener('click', copy);
  const btnShare = $('#diagShare', root);
  if (btnShare)
    btnShare.addEventListener('click', async () => {
      // ტექსტი გახსნისას უკვე აიწყო — share დაწკაპუნებისთანავე უნდა გაეშვას (iPhone-ზე ლოდინის მერე უარყოფს)
      const t = text || (await fill());
      try {
        await navigator.share({ title: _t('კრების მენეჯერი — ტექნიკური ინფორმაცია'), text: t });
      } catch (e) {
        if (e && e.name !== 'AbortError') copy();
      }
    });
  const btnClear = $('#diagClear', root);
  if (btnClear)
    btnClear.addEventListener('click', async () => {
      Diag.clear();
      await fill();
      toast(_t('შეცდომების სია გასუფთავდა'));
    });
}
