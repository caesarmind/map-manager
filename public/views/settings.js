'use strict';
/* უბნების მენეჯერი — იერსახე: პარამეტრები, Drive-ის პანელი, როლების რედაქტორი. წესები: views/common.js; model-ს app/settings.js ადგენს. */

Views.settings = {
  /** როლის არჩევის <option>-ები (writer:<როლი>). roles = [{ id, name }], selected = 'writer:<id>' ან '' */
  roleOptions: (roles, selected) =>
    roles.map((r) => `<option value="writer:${esc(r.id)}" ${selected === `writer:${r.id}` ? 'selected' : ''}>${esc(r.name)}</option>`).join('') +
    `<option value="combo">${_t('პასუხისმგებლობები და ჯგუფი…')}</option>`,

  /** მოწვევის შემდეგ: ვის გაეგზავნა და ბმული ხელით გასაგზავნად. m = { name, email, links: [{ label, link }], mailed, separate } */
  inviteDone: (m) => `<div class="form">
      <p>${(m.mailed ? _t('{name}: წვდომა მიეცა მისამართს {email}. Google მას წერილს გაუგზავნის.', { name: `<b>${esc(m.name)}</b>`, email: `<b>${esc(m.email)}</b>` }) : _t('{name}: წვდომა მიეცა მისამართს {email}. ანგარიშებზე ის უკვე მოწვეული იყო, ამიტომ წერილი მეორედ არ მიდის.', { name: `<b>${esc(m.name)}</b>`, email: `<b>${esc(m.email)}</b>` }))}</p>
      ${m.offered ? `<p><b>${_t('თუ ის პროგრამაში უკვე შესულია, ბმული არ სჭირდება.')}</b> ${_t('ეკრანის თავში გამოუჩნდება „ახალი წვდომა“ და ღილაკი „გახსნა“. Google ფაილების მონიშვნას ერთხელ მაინც სთხოვს.')}</p>` : ''}
      ${m.loses ? `<p class="hint">${_t('ის ახლა ყველა ჯგუფის ანგარიშებს ავსებს. კრების ბმულს თუ გახსნის, ანგარიშების გვერდი დაეხურება. რომ დარჩეს, „მდივანიც“ მოუნიშნეთ.')}</p>` : ''}
      <p>${m.mailed ? _t('წერილი შეიძლება დაიგვიანოს ან „სპამში“ მოხვდეს, ამიტომ ეს ბმულიც გაუგზავნეთ. უნდა შევიდეს ზუსტად ამ Gmail-ით:') : _t('გაუგზავნეთ ეს ბმული. უნდა შევიდეს ზუსტად ამ Gmail-ით:')}</p>
      ${m.links.map((x, i) => `${x.label ? `<b>${esc(x.label)}</b>` : ''}<div class="stand-link"><input readonly ${i ? '' : 'id="inviteDoneLink"'} aria-label="${esc(x.label || _t('მოწვევის ბმული'))}" value="${esc(x.link)}"><button type="button" class="btn ${i ? '' : 'primary'}" data-invite-copy>${ico('copy')}${_t('ბმულის კოპირება')}</button></div>`).join('')}
      ${m.links.length > 1 ? `<p class="hint">${_t('ორივე ბმული ერთმანეთის მიყოლებით, ერთსა და იმავე ბრაუზერში უნდა გახსნას.')}</p>` : ''}
      ${m.separate ? `<p class="hint">${_t('კრების დანარჩენი მონაცემები მას არ უჩანს. წვდომას ამავე გვერდზე ნახავთ და მოხსნით, წევრების სიის ქვემოთ.')}</p>` : ''}
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('დახურვა')}</button></div>
    </div>`,

  /** როლის წაშლა, რომელიც ვიღაცას აქვს: რა როლი მიენიჭოთ. m = { name, people: [სახელი], roles: [{ id, name }] } */
  roleReplaceBody: (m) => `<form id="roleReplaceForm" class="form">
      <p>${_t('როლი „{name}“ ახლა აქვს: {people}.', { name: esc(m.name), people: `<b>${m.people.map(esc).join(', ')}</b>` })}</p>
      <label>${_t('წაშლის შემდეგ მიენიჭოს')}
        <select name="next" required>
          <option value="" selected disabled>${_t('— აირჩიეთ —')}</option>
          ${m.roles.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}
          <option value="none">${_t('როლის გარეშე — ვერაფერს შეცვლის')}</option>
        </select></label>
      <p class="hint">${_t('„როლის გარეშე“ არჩევისას ის კრებას ხედავს, მაგრამ ვერაფერს ცვლის, სანამ წევრების სიაში როლს არ მიანიჭებთ.')}</p>
      <div class="form-actions"><button class="btn" type="button" id="rrNo">${_t('გაუქმება')}</button><button class="btn danger" type="submit">${_t('როლის წაშლა')}</button></div>
    </form>`,

  /** რამდენიმე პასუხისმგებლობის არჩევა. m = { presets: [{ id, name, on }], groups: [{ id, name, on }] } */
  comboBody: (m) => `<form id="comboForm" class="form">
      <p class="hint">${_t('მონიშნეთ ყველა საქმე, რომელიც ამ ადამიანს აბარია — უფლებები გაერთიანდება.')}</p>
      ${m.presets.map((p) => `<label class="check"><input type="checkbox" name="preset" value="${esc(p.id)}" ${p.on ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}
      ${(m.groups || []).length ? `<p><b>${_t('ჯგუფის ზედამხედველი')}</b></p>${m.groups.map((g) => `<label class="check"><input type="checkbox" name="group" value="${esc(g.id)}" ${g.on ? 'checked' : ''}> ${esc(g.name)}</label>`).join('')}` : ''}
      <div class="form-actions"><button class="btn" type="button" id="comboNo">${_t('გაუქმება')}</button><button class="btn primary" type="submit">${_t('არჩევა')}</button></div>
    </form>`,

  /** Google Cloud-ის კონფიგურაციის ფორმა. c = { clientId, apiKey, appId, fromBuild (აწყობისას ჩაწერილი) } */
  driveConfig: (c) => `<details class="drive-cfg" ${c.clientId ? '' : 'open'}>
    <summary>${_t('Google Cloud-ის კონფიგურაცია')} ${c.clientId ? _t('(მითითებულია)') : _t('— საჭიროა ერთხელ')}</summary>
    <p class="hint">${_t('როგორ შეიქმნას — <code>spike/README.md</code>, 1-ლი პუნქტი.')} ${c.fromBuild ? _t('აწყობისას ჩაწერილია; აქ შეყვანილი მას გადაფარავს.') : _t('ინახება ამ ბრაუზერში.')}</p>
    <form id="drvCfg" class="form">
      <label>OAuth Client ID<input name="clientId" value="${esc(c.clientId || '')}" placeholder="….apps.googleusercontent.com"></label>
      <div class="row2">
        <label>API key (Picker)<input name="apiKey" value="${esc(c.apiKey || '')}" placeholder="AIza…"></label>
        <label>Project number<input name="appId" value="${esc(c.appId || '')}" placeholder="123456789012"></label>
      </div>
      <div class="btn-row"><button class="btn" type="submit">${_t('შენახვა')}</button><button class="btn" type="button" id="drvCfgClear">${_t('წაშლა')}</button></div>
    </form></details>`,

  /**
   * „კრება Google Drive-ზე“ პანელის შიგთავსი. m.step:
   *  'demo'   — სადემონსტრაციო ვერსია;
   *  'config' — { config } კონფიგურაცია ჯერ არ არის;
   *  'login'  — { config, folderName, email } შესული არ არის;
   *  'pick'   — { config, email, congName } შესულია, კრება არჩეული არ არის;
   *  'folder' — { config, email, folder: { name, webViewLink, ownerEmail }, owner, roleLabel,
   *              base: null | { rev, updatedAt, updatedBy }, lastPullAt, lastPushAt, dirty, pending (რიცხვი ან null),
   *              filesMissing, roles: [{ id, name }], inviteLink }
   */
  drivePanel: (m, part = 'drive') => {
    const S = Views.settings;
    if (part === 'access') return S.accessPanel(m);
    if (part === 'roles') return S.rolesPanel(m);
    const head = panelHead(_t('კრება Google Drive-ზე'), 'cloud');
    if (m.step === 'demo')
      return `${head}<p>${_t('სადემონსტრაციო ვერსიაში Google Drive გამორთულია. საკუთარი კრებისთვის გამოდით დემოდან და შედით Google-ით.')}</p>
      <div class="btn-row"><button class="btn primary" id="drvDemoExit">${_t('დემოდან გასვლა')}</button></div>`;
    let body;
    if (m.step === 'config') {
      body = `<p>${_t('კრების საერთო მონაცემები Google Drive-ზე ინახება — მფლობელის ანგარიშში; სხვები მოწვევით უერთდებიან. ჯერ Google Cloud-ის კონფიგურაცია მიუთითეთ.')}</p>${S.driveConfig(m.config)}`;
    } else if (m.step === 'login') {
      body = `<p>${_t('კრების საერთო მონაცემები Google Drive-ზე ინახება — მფლობელის ანგარიშში. შედით Google-ით, რომ კრება შექმნათ ან მოწვევას დაეთანხმოთ.')}</p>
      ${m.folderName ? `<p>${_t('არჩეული კრება: {name}', { name: `<b>${esc(m.folderName)}</b>` })}</p>` : ''}
      <div class="btn-row">
        <button class="btn btn-google" id="drvLogin">${googleG()}${_t('შესვლა Google-ით')}</button>
        ${!m.folderName && m.email ? `<button class="btn sm" id="drvSwitch">${_t('სხვა ანგარიში')}</button>` : ''}
        ${m.folderName ? `<button class="btn sm" id="drvLeave">${_t('ამ მოწყობილობაზე კრების მოხსნა')}</button>` : ''}
        ${m.folderName ? `<button class="btn sm danger" id="drvWipe">${ico('trash')}${_t('ამ მოწყობილობიდან წაშლა')}</button>` : ''}
        ${m.email ? `<span class="muted small">${_t('ბოლოს: {email}', { email: esc(m.email) })}</span>` : ''}
      </div>
      ${S.driveConfig(m.config)}`;
    } else if (m.step === 'pick') {
      body = `<p>${_t('შესული ხართ როგორც {email}', { email: `<b>${esc(m.email)}</b>` })} <button class="btn sm" id="drvLogout">${_t('გასვლა')}</button></p>
      <div class="row2">
        <div>
          <h3>${_t('ახალი კრება')}</h3>
          <p class="hint">${_t('საქაღალდე თქვენს Drive-ში შეიქმნება, ახლანდელი მონაცემები მაშინვე გამოქვეყნდება.')}</p>
          <form id="drvCreate" class="form">
            <label>${_t('კრების დასახელება')}<input name="name" value="${esc(m.congName)}" required placeholder="${_t('მაგ. ზუგდიდი სამხრეთი')}"></label>
            <button class="btn primary" type="submit">${_t('შექმნა')}</button>
          </form>
        </div>
        <div>
          <h3>${_t('შეერთება')}</h3>
          <p class="hint">${_t('თუ მოწვევა მიიღეთ (წერილი Drive-იდან), აირჩიეთ გაზიარებული საქაღალდე „უბნები — …“.')}</p>
          <button class="btn" id="drvJoin">${ico('folder')}${_t('საქაღალდის არჩევა')}</button>
        </div>
      </div>
      <div id="drvMine"></div>
      ${S.driveConfig(m.config)}`;
    } else {
      const f = m.folder;
      const b = m.base;
      body = `<p><b>${esc(f.name)}</b>${f.webViewLink ? ` <a href="${esc(f.webViewLink)}" target="_blank" rel="noopener">${_t('Drive-ში ნახვა')} ${ico('external')}</a>` : ''}<br>
        <span class="muted">${_t('თქვენ: {email} — {role}', { email: esc(m.email), role: m.roleLabel })}${f.ownerEmail && !m.owner ? ` · ${_t('მფლობელი: {email}', { email: esc(personName(f.ownerEmail)) })}` : ''}</span></p>
      <table class="table sync-info"><tbody>
        <tr><td>${_t('საერთო ასლი (Drive)')}</td><td>${
          b
            ? `${_t('ვერსია {rev}', { rev: b.rev })}${b.updatedAt ? ` · ${_t('ბოლო ცვლილება {when}', { when: `<b>${esc(fmtWhen(b.updatedAt, true))}</b>` })}` : ''}${b.updatedBy ? ` — ${esc(personName(b.updatedBy))}` : ''}`
            : _t('ჯერ არ ჩამოსულა')
        }</td></tr>
        <tr><td>${_t('ბოლო განახლება ამ მოწყობილობაზე')}</td><td>${m.lastPullAt ? esc(fmtWhen(m.lastPullAt, true)) : '—'}</td></tr>
        <tr><td>${_t('ბოლო გამოქვეყნება აქედან')}</td><td>${m.lastPushAt ? esc(fmtWhen(m.lastPushAt, true)) : '—'}</td></tr>
        ${m.backup ? `<tr><td>${_t('სარეზერვო ასლი Drive-ზე („ასლები“)')}</td><td>${S.backupLabel(m.backup)}</td></tr>` : ''}
        <tr><td>${_t('გამოუქვეყნებელი ცვლილება')}</td><td>${m.dirty ? `<b>${m.pending === null ? _t('არის') : m.pending}</b> — ${_t('ზოლში „გამოქვეყნება“')}` : _t('არ არის')}</td></tr>
      </tbody></table>
      <div class="btn-row">
        <button class="btn sm" id="drvLeave">${_t('ამ მოწყობილობაზე კრების მოხსნა')}</button>
        <button class="btn sm" id="drvLogout">${_t('Google-იდან გასვლა')}</button>
        <button class="btn sm danger" id="drvWipe">${ico('trash')}${_t('ამ მოწყობილობიდან წაშლა')}</button>
        ${m.filesMissing ? `<button class="btn sm primary" id="drvPickFiles">${ico('file')}${_t('ფაილების არჩევა')} (db.json, images.pack)</button>` : ''}
      </div>
      ${S.driveConfig(m.config)}`;
    }
    return `${head}${body}`;
  },

  /** „წევრები და წვდომა“ ქვეგვერდი: ვის აქვს წვდომა და მოწვევა (როლების მორგება ცალკე ქვეგვერდია). კრება Drive-ზე უნდა იყოს დაკავშირებული. */
  accessPanel: (m) => {
    const S = Views.settings;
    const head = panelHead(_t('ვის აქვს წვდომა'), 'users');
    if (m.step !== 'folder')
      return `${head}<p>${m.step === 'demo' ? _t('სადემონსტრაციო ვერსიაში Google Drive გამორთულია. საკუთარი კრებისთვის გამოდით დემოდან და შედით Google-ით.') : _t('წევრები და როლები ჩანს, როცა კრება Google Drive-ზეა დაკავშირებული.')}</p>
      ${m.step === 'demo' ? '' : `<div class="btn-row"><button class="btn primary" type="button" data-sub="drive" data-anchor="drivePanel">${ico('cloud')}${_t('კრება Google Drive-ზე')}</button></div>`}`;
    return `${head}
      <div id="drvMembers"><p class="hint">${_t('წევრების სია იტვირთება…')}</p></div>
      ${m.owner ? '<div id="drvSeparate"></div>' : ''}
      ${
        m.owner
          ? `<h3>${_t('მოწვევა')}</h3>
        <form id="drvInvite" class="form">
          <label>${_t('სახელი და გვარი')}<input name="name" required autocomplete="off" list="inviteNames" maxlength="80" placeholder="${_t('მაგ. ლევან ბერიძე')}"></label>
          <datalist id="inviteNames">${(m.memberNames || []).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
          <p class="hint">${_t('ასე გამოჩნდება პროგრამაში ყველასთან — წევრების სიაში, ცვლილებების ავტორად და მისალმებაში. შეგიძლიათ აირჩიოთ წევრების სიიდან.')}</p>
          <div class="row2">
            <label>Gmail<input name="email" type="email" required placeholder="name@gmail.com"></label>
            <label>${_t('როლი')}<select name="role"><option value="duties" selected>${_t('პასუხისმგებლობების მიხედვით')}</option>${(m.inviteRoles || []).map((r) => `<option value="writer:${esc(r.id)}">${esc(r.name)}</option>`).join('')}<option value="reader">${_t('მნახველი — მხოლოდ ნახვა')}</option></select></label>
          </div>
          <div id="inviteDuties" role="group" aria-label="${_t('რა აბარია')}">
            <b>${_t('რა აბარია')}</b>
            <p class="hint">${_t('მონიშნეთ ყველა საქმე, რომელიც ამ ადამიანს აბარია — უფლებები გაერთიანდება.')}</p>
            <div class="check-list">${(m.duties || []).map((p) => `<label class="check"><input type="checkbox" name="duty" value="${esc(p.id)}"> ${esc(p.name)}</label>`).join('')}
              <label class="check"><input type="checkbox" name="overseer" ${(m.groups || []).length ? '' : 'disabled'}> ${_t('ჯგუფის ზედამხედველი — თავისი ჯგუფის ანგარიშები')}</label></div>
            <label id="inviteGroupBox" hidden>${_t('რომელი ჯგუფი')}<select name="group">${(m.groups || []).map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>
            ${(m.groups || []).length ? '' : `<p class="hint">${_t('ზედამხედველის მოსაწვევად ჯერ სამქადაგებლო ჯგუფი დაამატეთ.')}</p>`}
            <p class="hint" id="inviteScope" aria-live="polite"></p>
          </div>
          <label>${_t('შეტყობინება წერილში')}<textarea name="message" rows="3">${esc(_t('გიწვევთ კრების უბნების პროგრამაში. გახსენით ეს ბმული და შედით Google-ით: {link}', { link: m.inviteLink }))}</textarea></label>
          <button class="btn primary" type="submit">${_t('მოწვევის გაგზავნა')}</button>
        </form>
        <p class="more-link"><button type="button" class="ctx-link" data-sub="roles">${_t('როლები და მკაცრი რეჟიმი')}${ico('chevron-right')}</button></p>`
          : ''
      }`;
  },

  /** „როლები“ ქვეგვერდი (მხოლოდ მფლობელი): მკაცრი რეჟიმი და საკუთარი როლები. შიგთავსს app/settings.js ავსებს (#drvRoles). */
  rolesPanel: (m) => {
    const head = panelHead(_t('როლები და მკაცრი რეჟიმი'), 'settings');
    if (m.step !== 'folder')
      return `${head}<p>${m.step === 'demo' ? _t('სადემონსტრაციო ვერსიაში Google Drive გამორთულია. საკუთარი კრებისთვის გამოდით დემოდან და შედით Google-ით.') : _t('წევრები და როლები ჩანს, როცა კრება Google Drive-ზეა დაკავშირებული.')}</p>`;
    if (!m.owner) return `${head}<p>${_t('როლებს მხოლოდ კრების მფლობელი ცვლის.')}</p>`;
    return `${head}<div id="drvRoles"></div>`;
  },

  /** როლების რედაქტორი (მხოლოდ მფლობელი). m = { caps: { key: label }, builtin: [როლი], custom: [როლი] }; როლი = { id, name, caps: [key] } */
  rolesEditor: (m) => {
    const capBoxes = (role, disabled) =>
      Object.entries(m.caps)
        .map(
          ([k, label]) =>
            `<label class="check"><input type="checkbox" data-cap="${k}" ${role.caps.includes(k) ? 'checked' : ''} ${disabled ? 'disabled' : ''}> ${esc(label)}</label>`
        )
        .join('');
    return `<p class="hint">${_t('რედაქტორს (Drive-ზე „რედაქტირების“ უფლებით) აპში შეგიძლიათ როლით შეუზღუდოთ, რისი გაკეთება შეუძლია — მაგ. მხოლოდ უბნების გაცემა/დაბრუნება. როლი ვინმეს წევრების სიაში ან მოწვევისას მიანიჭეთ. მნახველს არაფრის შეცვლა არ შეუძლია.')}</p>
    <div id="strictBox">
      <label class="check"><input type="checkbox" id="strictRoles" ${m.strict ? 'checked' : ''}> <b>${_t('მკაცრი რეჟიმი')}</b></label>
      <p class="hint">${_t('ჩართვისას რედაქტორი, რომელსაც როლი არ აქვს მინიჭებული (მაგ. სხვა მისამართით შევიდა), ვერაფერს შეცვლის, სანამ წევრების სიაში როლს არ მიანიჭებთ. გამორთვისას ასეთი ადამიანი სრული რედაქტორია.')}</p>
    </div>
    <div class="notification notification--info">${ico('info')}<div class="notification__body">${_t('როლს კრების ყველა მოწყობილობა ამოწმებს: თუ რედაქტორი თავისი როლის გარეთ რამეს შეცვლის, ცვლილება არ მიიღება. მაინც, რედაქტორად მხოლოდ სანდო ძმები მოიწვიეთ; ვისაც მხოლოდ ნახვა სჭირდება, მიანიჭეთ „მნახველი“.')}</div></div>
    <h3>${_t('როლების მორგება')}</h3>
    <p class="hint">${_t('ჩვეულებრივ საკმარისია პასუხისმგებლობების მონიშვნა მოწვევისას. აქ საკუთარი როლი იქმნება უფლებების მონიშვნით.')}</p>
    <p class="hint">${_t('„წევრების მართვა“ ჯგუფებსა და სამივე განრიგსაც მოიცავს, „პარამეტრები და იმპორტი“ კი განრიგებს. ამიტომ ეს მოსანიშნები მათთან ერთად თავისით ინიშნება. ვინც მხოლოდ დალაგების გრაფიკს ან განრიგს ადგენს, მონიშნეთ მხოლოდ ის ერთი.')}</p>
    <p class="hint">${_t('„მსახურების ანგარიშები“ არცერთ ჩაშენებულ როლში არ შედის და როლის გარეშე რედაქტორსაც არ უჩანს. ვისაც უნდა უჩანდეს, ცალკე როლში მოუნიშნეთ.')}</p>
    <div class="roles-list">
      ${m.builtin.map((r) => `<div class="role-card"><b>${esc(r.name)}</b> <span class="muted small">${_t('ჩაშენებული')}</span><div class="role-caps">${capBoxes(r, true)}</div></div>`).join('')}
      ${m.custom
        .map(
          (r) => `<div class="role-card" data-role="${esc(r.id)}">
            <div class="role-head"><input type="text" class="role-name" value="${esc(r.name)}" aria-label="${_t('როლის სახელი')}">
              <button class="btn sm danger" data-role-del="${esc(r.id)}" title="${_t('როლის წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button></div>
            <div class="role-caps">${capBoxes(r, false)}</div>
          </div>`
        )
        .join('')}
    </div>
    <div class="btn-row">
      <button class="btn" id="roleAdd">${ico('plus')}${_t('ახალი როლი')}</button>
      <button class="btn primary" id="roleSave" ${m.custom.length ? '' : 'hidden'}>${_t('როლების შენახვა')}</button>
    </div>`;
  },

  /** „თქვენი კრებები“ — Drive-ის საქაღალდეები. list = [{ id, name, owners (ელფოსტები მძიმით) }] */
  myCongregations: (list) =>
    `<h3>${_t('თქვენი კრებები')}</h3><div class="table-wrap"><table class="table"><tbody>${list
      .map(
        (f) => `<tr><td><b>${esc(f.name)}</b><div class="small muted">${esc(f.owners)}</div></td>
        <td class="nowrap"><button class="btn sm primary" data-folder="${esc(f.id)}">${_t('არჩევა')}</button></td></tr>`
      )
      .join('')}</tbody></table></div>`,

  /**
   * „ვის აქვს წვდომა“. m = { roles: [{ id, name }], rows: [p] };
   * p = { id, email, name (სახელი ან ელფოსტა), isMe, editable (მფლობელს შეუძლია შეცვლა), driveRole ('owner'|'writer'|'reader'),
   *       appRole (აპის როლის id), roleName (აპის როლის სახელი), roleLabel (Drive-ის როლის წარწერა),
   *       unassigned (რედაქტორია, როლი არ აქვს), lost (მინიჭებული როლი აღარ არსებობს — ვერაფერს ცვლის) }
   */
  driveMembers: (m) =>
    `${m.handover ? Views.settings.handoverNotice(m.handover, m.owner) : ''}<div class="table-wrap"><table class="table"><tbody>${m.rows
      .map((p) => {
        const warn = p.lost
          ? `<div class="small role-warn">${ico('alert')} ${_t('მისი როლი წაიშალა — ვერაფერს შეცვლის. აირჩიეთ როლი.')}</div>`
          : p.unassigned
          ? `<div class="small role-warn">${ico('alert')} ${
              m.strict
                ? _t('როლი არ აქვს მინიჭებული — ვერაფერს შეცვლის. აირჩიეთ როლი.')
                : _t('როლი არ აქვს მინიჭებული — სრული რედაქტორია. თუ ასე არ უნდა იყოს, აირჩიეთ როლი.')
            }${m.owner && !m.strict ? ` <a href="#" data-sub="roles" data-anchor="strictBox">${_t('მკაცრი რეჟიმი')}</a>` : ''}</div>`
          : '';
        const none = p.unassigned || p.lost ? `<option value="" selected disabled>${_t('— როლი არ არის —')}</option>` : '';
        const control = p.editable
          ? `<select data-perm="${esc(p.id)}" data-email="${esc(p.email)}" aria-label="${_t('როლი')}">${none}${Views.settings.roleOptions(m.roles, p.driveRole === 'writer' && !p.unassigned && !p.lost ? `writer:${p.appRole}` : '')}<option value="reader" ${p.driveRole === 'reader' ? 'selected' : ''}>${_t('მნახველი — მხოლოდ ნახვა')}</option></select>
             ${m.canHand && p.driveRole === 'writer' && !p.isMe ? `<button class="btn sm" data-handover="${esc(p.email)}" title="${_t('მფლობელობის გადაცემა')}">${ico('hand-out', '', _t('მფლობელობის გადაცემა'))}</button>` : ''}
             <button class="btn sm danger" data-revoke="${esc(p.id)}" title="${_t('წვდომის მოხსნა')}">${ico('trash', '', _t('წვდომის მოხსნა'))}</button>`
          : p.driveRole === 'writer'
            ? esc(p.lost ? _t('როლის გარეშე') : p.roleName)
            : p.roleLabel;
        const rename = m.owner
          ? ` <button class="btn sm rename-btn" data-rename="${esc(p.email)}" data-name="${esc(p.given || '')}" title="${_t('სახელის შეცვლა')}">${ico('edit', '', _t('სახელის შეცვლა'))}</button>`
          : '';
        const noName = m.owner && !p.given ? `<div class="small muted">${_t('სახელი პროგრამაში არ არის ჩაწერილი — სხვებთან ელფოსტა ჩანს')}</div>` : '';
        return `<tr><td>${esc(p.name)}${p.isMe ? ` <span class="muted">(${_t('თქვენ')})</span>` : ''}${rename}<div class="small muted">${esc(p.email)}</div>${p.overseer ? `<div class="small muted">${esc(_t('ჯგუფის ზედამხედველი: {groups}', { groups: p.overseer }))}</div>` : ''}${noName}${warn}</td><td class="nowrap">${control}</td></tr>`;
      })
      .join('')}</tbody></table></div>`,

  /**
   * ვისაც მხოლოდ ცალკე ფაილი აქვს გაზიარებული. m = { rows: [p], error };
   * p = { id, email, name, given, member (კრების საქაღალდეშიც არის), stand (ბმული ან ''), reports: { names, link } | null }
   */
  separate: (m) => {
    if (!m.rows.length && !m.error) return '';
    const copy = (link, label) => `<button class="btn sm" data-copy-link="${esc(link)}" title="${esc(label)}">${ico('copy')}${_t('ბმული')}</button>`;
    return `<h3>${_t('მხოლოდ სტენდი ან ანგარიშები')}</h3>
      <p class="hint">${_t('ამ ადამიანებს კრების დანარჩენი მონაცემები არ უჩანს.')}</p>
      ${m.error ? `<p class="hint">${esc(_t('სია ვერ ჩამოვიდა: {error}', { error: m.error }))}</p>` : ''}
      <div class="table-wrap"><table class="table"><tbody>${m.rows
        .map(
          (p) => `<tr><td>${esc(p.name)} <button class="btn sm rename-btn" data-rename="${esc(p.email)}" data-name="${esc(p.given)}" title="${_t('სახელის შეცვლა')}">${ico('edit', '', _t('სახელის შეცვლა'))}</button>
            <div class="small muted">${esc(p.email)}${p.member ? ` · ${_t('კრების წევრიცაა')}` : ''}</div></td>
          <td><div class="separate-access">${p.stand ? `<div><span>${_t('სტენდის ცხრილი')}</span>${copy(p.stand, _t('სტენდის ცხრილი'))}</div>` : ''}${p.reports ? `<div><span>${esc(_t('ანგარიშები: {groups}', { groups: p.reports.names }))}</span>${copy(p.reports.link, _t('ანგარიშები'))}</div>` : ''}</div></td>
          <td class="nowrap"><button class="btn sm danger" data-separate-revoke="${esc(p.id)}" title="${_t('წვდომის მოხსნა')}">${ico('trash', '', _t('წვდომის მოხსნა'))}</button></td></tr>`
        )
        .join('')}</tbody></table></div>`;
  },

  /** მიმდინარე შეთავაზება წევრების სიის თავზე. h = settings.handover */
  handoverNotice: (h, owner) => `<div class="notification notification--info" id="handoverNotice">${ico('info')}<div class="notification__body">
      <p>${esc(_t('მფლობელობა შეთავაზებულია: {to}. გადაცემა დასრულდება, როცა ის პროგრამაში დაადასტურებს.', { to: personName(h.to) }))}
      ${esc(h.keep ? _t('{from} შემდეგ რედაქტორად დარჩება.', { from: personName(h.from) }) : _t('{from} შემდეგ წვდომას დაკარგავს.', { from: personName(h.from) }))}</p>
      ${owner ? `<div class="btn-row"><button class="btn sm" id="handoverCancel">${_t('შეთავაზების გაუქმება')}</button></div>` : ''}
    </div></div>`,

  /** მფლობელობის გადაცემის ფანჯარა. m = { email } */
  handoverBody: (m) => `<form id="handoverForm" class="form">
      <p>${esc(_t('{email} გახდება კრების მფლობელი: მხოლოდ ის შეძლებს მოწვევას, როლების მინიჭებას და მფლობელობის კვლავ გადაცემას. კრების ფაილები მის Google Drive-ზე გადავა.', { email: personName(m.email) }))}</p>
      <p>${_t('გადაცემა დასრულდება, როცა ის პროგრამაში შევა და დაადასტურებს. მანამდე შეგიძლიათ გააუქმოთ.')}</p>
      <p class="small muted">${_t('ძველი ყოველდღიური ასლები (საქაღალდე „ასლები“) თქვენს Google Drive-ზე დარჩება; ახალ მფლობელთან ასლები თავიდან დაიწყება.')}</p>
      <fieldset class="choice"><legend>${_t('მე გადაცემის შემდეგ')}</legend>
        <label><input type="radio" name="keep" value="1" checked> ${_t('დავრჩები რედაქტორად')}</label>
        <label><input type="radio" name="keep" value="0"> ${_t('წვდომას დავკარგავ')}</label>
      </fieldset>
      <div class="form-actions"><button class="btn" type="button" id="hoNo">${_t('გაუქმება')}</button><button class="btn primary" type="submit">${_t('შეთავაზება')}</button></div>
    </form>`,

  /** სახელის შეცვლის ფანჯარა. m = { email, name } */
  renameBody: (m) => `<form id="renameForm" class="form">
      <p class="small muted">${esc(m.email)}</p>
      <label>${_t('სახელი და გვარი')}<input name="name" required maxlength="80" value="${esc(m.name || '')}" autocomplete="off" list="inviteNames"></label>
      <div class="form-actions"><button class="btn" type="button" id="rnNo">${_t('გაუქმება')}</button><button class="btn primary" type="submit">${_t('შენახვა')}</button></div>
    </form>`,

  /** ახალი მფლობელის ზოლი. h = settings.handover */
  handoverBar: (h) => `${ico('info')}<span>${esc(_t('{from} გთავაზობთ კრების მფლობელობას.', { from: personName(h.from) }))}</span>
    <button class="btn sm primary" id="handoverAccept">${_t('მიღება')}</button>`,

  /**
   * პარამეტრების გვერდი. m = { s (state.settings), serverMode, notif ('granted'|'denied'|'default'|'unsupported'),
   *   app (APP: { version, changelog }), build (აწყობის ნომერი ან '') }
   */
  /**
   * დროებითი ბმული სანახავად (სარაიონო და სხვ.).
   * m = { driveOk, store ('d'|'w'), days, created (ახლახან შექმნილი ბმული ან ''), links: [{ n, url, store, expiresAt }] }
   */
  sharePanel: (m) => `
    ${panelHead(_t('დროებითი ბმული სანახავად'), 'clock')}
    <p class="hint">${_t('მაგ. სარაიონო ზედამხედველისთვის: ბმულით ხედავს უბნებს, რუკას და ისტორიას — შესვლის გარეშე, მხოლოდ სანახავად. ტელეფონები, ელფოსტები, სურათები და შენიშვნები ასლში არ შედის. ასლი დაშიფრულია და გასაღები მხოლოდ ბმულშია; ვისაც ბმული აქვს, ის ნახავს — გაუგზავნეთ პირადად.')}</p>
    <form id="shareForm" class="form">
      <div class="row2">
        <label>${_t('ვადა (დღე)')}<input name="days" type="number" min="1" max="30" value="${esc(m.days)}" required></label>
        <label>${_t('სად ინახება ასლი')}<select name="store">
          <option value="d" ${m.store === 'd' ? 'selected' : ''} ${m.driveOk ? '' : 'disabled'}>${_t('ჩემს Google Drive-ზე')}${m.driveOk ? '' : ` — ${_t('საჭიროა შესვლა')}`}</option>
          <option value="w" ${m.store === 'w' ? 'selected' : ''}>${_t('საიტზე (დაშიფრული, ვადის შემდეგ თავისით იშლება)')}</option>
        </select></label>
      </div>
      <div class="btn-row"><button class="btn primary" type="submit" id="shareCreate">${ico('eye')}${_t('ბმულის შექმნა')}</button></div>
    </form>
    ${
      m.created
        ? `<div class="notification notification--success" id="shareCreated">${ico('check-circle')}<div class="notification__body"><p>${_t('ბმული მზადაა. დააკოპირეთ და გაუგზავნეთ:')}</p>
        <p><input class="share-url" readonly value="${esc(m.created)}"></p>
        <div class="btn-row"><button class="btn sm" type="button" data-copy="${esc(m.created)}">${ico('copy')}${_t('კოპირება')}</button></div></div></div>`
        : ''
    }
    ${
      m.links.length
        ? `<h3>${_t('მოქმედი ბმულები ამ მოწყობილობიდან')}</h3>
      <table class="table"><thead><tr><th>${_t('ვადა')}</th><th>${_t('სად')}</th><th></th></tr></thead><tbody>
      ${m.links
        .map(
          (l) => `<tr><td>${esc(fmtWhen(l.expiresAt, true))}</td><td>${l.store === 'd' ? 'Google Drive' : _t('საიტი')}</td>
          <td class="actions"><button class="btn sm" type="button" data-copy="${esc(l.url)}">${ico('copy')}${_t('კოპირება')}</button>
          <button class="btn sm danger" type="button" data-share-revoke="${l.n}">${ico('trash')}${_t('გაუქმება')}</button></td></tr>`
        )
        .join('')}
      </tbody></table>`
        : ''
    }`,

  /**
   * პარამეტრები. m.sub = '' — მიმოხილვა (JW ანგარიშის გვერდის სტილი: ჯგუფები, სტრიქონი → ქვეგვერდი);
   * სხვაგვარად ქვეგვერდი: 'cong' | 'access' | 'roles' | 'drive' | 'me' | 'help'.
   * m = { sub, s (state.settings), serverMode, notif, app, build, share, overview: { sub, left: [ჯგუფი], right: [ჯგუფი] } }
   */
  page: (m) => (m.sub ? Views.settings.subPage(m) : Views.settings.overview(m)),

  /** ჯგუფი = { title, rows: [{ sub, anchor, icon, label, value, danger, href }] } */
  overview: (m) => {
    const row = (r) => {
      const inner = `${ico(r.icon, 'set-row__icon')}<span class="set-row__text"><span class="set-row__label">${esc(r.label)}</span>${
        r.value ? `<span class="set-row__value">${esc(r.value)}</span>` : ''
      }</span>${ico(r.href ? 'external' : 'chevron-right', 'set-row__chev')}`;
      const cls = `set-row${r.danger ? ' set-row--danger' : ''}`;
      return r.href
        ? `<a class="${cls}" href="${esc(r.href)}">${inner}</a>`
        : `<button type="button" class="${cls}" data-sub="${esc(r.sub)}"${r.anchor ? ` data-anchor="${esc(r.anchor)}"` : ''}>${inner}</button>`;
    };
    const group = (g) => `<section class="set-group"><h2>${esc(g.title)}</h2><div class="set-card">${g.rows.map(row).join('')}</div></section>`;
    const o = m.overview;
    return `${pageHead(_t('პარამეტრები'), esc(o.sub))}
    <div class="set-grid"><div>${o.left.map(group).join('')}</div><div>${o.right.map(group).join('')}</div></div>`;
  },

  /** ქვეგვერდის სათაურები (მიმოხილვის ჯგუფებიც იგივეა) */
  subTitle: (sub, serverMode) =>
    ({
      cong: _t('კრება'),
      access: _t('წევრები და წვდომა'),
      roles: _t('როლები'),
      drive: serverMode ? _t('სარეზერვო ასლი') : _t('Drive და ასლები'),
      me: _t('ამ მოწყობილობაზე'),
      help: _t('დახმარება'),
    })[sub] || _t('პარამეტრები'),

  subPage: (m) => {
    const S = Views.settings;
    const body = {
      cong: () => S.secCong(m),
      access: () => '<section class="panel" id="accessPanel"></section><section class="panel" id="devicesPanel" hidden></section><section class="panel" id="sharePanel"></section>',
      roles: () => '<section class="panel" id="rolesPanel"></section>',
      drive: () => `${m.serverMode ? '' : '<section class="panel" id="drivePanel"></section>'}${S.secBackup(m)}`,
      me: () => `${S.secLook(m)}${S.secNotif(m)}`,
      help: () => S.secHelp(m),
    }[m.sub];
    // „როლები“ „წევრები და წვდომიდან“ იხსნება — უკან იქვე ბრუნდება
    const up = m.sub === 'roles' ? 'access' : '';
    return `<button type="button" class="ctx-link" data-sub="${up}">${ico('chevron-left')}${up ? S.subTitle(up, m.serverMode) : _t('პარამეტრები')}</button>
    ${pageHead(S.subTitle(m.sub, m.serverMode), '')}
    ${body ? body() : ''}`;
  },

  secCong: (m) => {
    const s = m.s;
    return `<section class="panel">
      ${panelHead(_t('დასახელება და ვადები'), 'settings')}
      <form id="settingsForm" class="form">
        <label>${_t('კრების დასახელება')}<input name="congregationName" value="${esc(s.congregationName)}" placeholder="${_t('მაგ. თბილისი-ვაკე')}"></label>
        <div class="row2">
          <label>${_t('უბნის სტანდარტული ვადა (თვე)')}<input type="number" name="defaultMonths" min="1" max="24" value="${esc(s.defaultMonths)}" required></label>
          <label>${_t('გაფრთხილება ვადის გასვლამდე (დღე)')}<input type="number" name="warnDays" min="0" max="120" value="${esc(s.warnDays)}" required></label>
        </div>
        <h3 id="setReminders">${_t('შეხსენების ტექსტები')}</h3>
        <label>${_t('შეხსენების ტექსტი — ვადაგადაცილებული')}<textarea name="reminderOverdue" rows="3">${esc(s.reminderOverdue)}</textarea></label>
        <label>${_t('შეხსენების ტექსტი — ვადა ახლოვდება')}<textarea name="reminderSoon" rows="3">${esc(s.reminderSoon)}</textarea></label>
        <p class="hint">${_t('ცვლადები: {name} — წევრი, {number} — უბნის №, {territory} — დასახელება, {assignedAt} — გაცემის თარიღი, {dueAt} — ვადა, {days} — დღეები.')}</p>
        <h3 id="setCards">${_t('უბნის ბარათები')}</h3>
        <div class="row2">
          <label>${_t('ცენტრი — განედი (lat)')}<input type="number" name="cardCenterLat" step="0.000001" min="-90" max="90" value="${esc(s.cardCenter ? s.cardCenter.lat : '')}" required></label>
          <label>${_t('ცენტრი — გრძედი (lng)')}<input type="number" name="cardCenterLng" step="0.000001" min="-180" max="180" value="${esc(s.cardCenter ? s.cardCenter.lng : '')}" required></label>
        </div>
        <label>${_t('დასახლება სათაურში (ნაგულისხმევი ახალი ბარათისთვის)')}<input name="cardLocality" value="${esc(s.cardLocality || '')}" placeholder="${_t('მაგ. ზუგდიდი')}"></label>
        <p class="hint">${_t('ბარათზე კომპასის ისარი ცენტრისკენ იყურება (მაგ. ქალაქის ცენტრი ან სამეფო დარბაზი). კოორდინატები Google Maps-იდან: მარჯვენა ღილაკი წერტილზე → პირველი სტრიქონი.')}</p>
        <div class="form-actions"><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
      </form>
    </section>`;
  },

  secLook: () => `<section class="panel">
      ${panelHead(_t('იერსახე და ენა'), 'palette')}
      <div class="form"><div class="row2"><label>${_t('თემა')}
        <select id="themeSel">
          <option value="auto">${_t('სისტემის მიხედვით')}</option>
          <option value="light">${_t('ნათელი')}</option>
          <option value="dark">${_t('მუქი')}</option>
        </select>
      </label>
      <label>${_t('ენა')}
        ${I18N.langSelect('langSel')}
      </label></div></div>
      <p class="hint">${_t('იერსახე JW Hub-ის ბრენდ-ბუქს მიჰყვება: თბილი ნაცრისფრები, ლურჯი ღილაკები და ბმულები, Noto Sans Georgian. მუქ თემაში პალიტრა ბრუნდება. არჩევანი ამ ბრაუზერში ინახება (ბმულითაც: <code>?theme=dark</code>).')}</p>
    </section>`,

  notifLabel: (notif) =>
    notif === 'granted' ? _t('ჩართულია') : notif === 'denied' ? _t('დაბლოკილია ბრაუზერში') : notif === 'unsupported' ? _t('ბრაუზერი არ უჭერს მხარს') : _t('გამორთულია'),

  secNotif: (m) => `<section class="panel" id="notifPanel">
      ${panelHead(_t('შეხსენებები'), 'bell')}
      <p>${_t('ვადაგადაცილებული უბნები ყოველთვის ჩანს „დაფაზე“ და მენიუში წითელი ნიშნით. დამატებით, ბრაუზერს შეუძლია დღეში ერთხელ შეტყობინება გაჩვენოთ, როცა პროგრამას გახსნით.')}</p>
      <p>${_t('ბრაუზერის შეტყობინებები:')} <b id="notifStatus">${Views.settings.notifLabel(m.notif)}</b></p>
      ${m.notif === 'default' ? `<button class="btn" id="btnNotify">${ico('bell')}${_t('შეტყობინებების ჩართვა')}</button>` : ''}
    </section>`,

  /** b = { day, error, paused } — დღის ასლის მდგომარეობა ამ მოწყობილობიდან (მფლობელს უჩანს). */
  backupLabel: (b) => {
    const last = b.day ? esc(fmtDate(b.day)) : _t('ჯერ არ შექმნილა');
    if (b.paused) return `${last} · ${_t('შეჩერებულია, სანამ მფლობელობის გადაცემა დასრულდება')}`;
    return b.error ? `${last} · <b class="c-overdue">${_t('ვერ შეინახა: {error}', { error: esc(b.error) })}</b>` : last;
  },

  secBackup: (m) => `<section class="panel" id="backupPanel">
      ${panelHead(_t('სარეზერვო ასლი'), 'save')}
      ${
        m.serverMode
          ? `<p class="hint">${_t('ყველა მონაცემი ინახება პროგრამის საქაღალდეში: <code>data/db.json</code> (სია, განაწილება, საზღვრები, კრების ტერიტორია), <code>data/uploads/</code> (სურათები) და <code>data/congregation/</code> (კრების ტერიტორიის KML ფაილები). ყოველდღიური ავტომატური ასლები: <code>data/backups/</code>. სრული ასლისთვის დააკოპირეთ მთელი <code>data</code> საქაღალდე.')}</p>`
          : `<p class="hint">${_t('მონაცემები ამ ბრაუზერშია შენახული. ექსპორტი აძლევს JSON ფაილს (სია, განაწილება, საზღვრები — სურათების გარეშე). ძველი, სერვერული ვერსიიდან გადმოსატანად აირჩიეთ მისი მთელი <code>data</code> საქაღალდე — სურათებიც და KML ფაილებიც გადმოვა.')}</p>`
      }
      <div class="btn-row">
        <button class="btn" id="btnExport">${ico('download')}${_t('ექსპორტი (JSON)')}</button>
        <label class="btn">${ico('upload')}${_t('იმპორტი (JSON)')} <input type="file" id="importFile" accept="application/json,.json" hidden></label>
        ${m.serverMode ? '' : `<label class="btn">${ico('folder')}${_t('გადმოტანა data საქაღალდიდან')} <input type="file" id="importDir" webkitdirectory multiple hidden></label>`}
        ${m.serverMode ? '' : `<button class="btn danger" id="btnWipe">${ico('trash')}${_t('ამ მოწყობილობიდან წაშლა')}</button>`}
      </div>
    </section>`,

  secHelp: (m) => `<section class="panel" id="diagPanel">
      ${panelHead(_t('ტექნიკური ინფორმაცია'), 'info')}
      ${Views.diag({ share: m.share })}
    </section>
    <section class="panel">
      ${panelHead(_t('პროგრამის შესახებ'), 'doc')}
      ${m.app.version ? `<p>${_t('პროგრამის ვერსია: {version}', { version: `<a href="${m.app.changelog}" target="_blank" rel="noopener">${m.app.version}</a>` })}${m.build ? ` · ${_t('აწყობა: {build}', { build: esc(m.build) })}` : ''}</p>` : ''}
      <p><a href="about.html">${_t('პროგრამის შესახებ')}</a> · <a href="about.html#data">${_t('რა ინფორმაცია ინახება და სად')}</a> · <a href="about.html#privacy">${_t('კონფიდენციალურობის პოლიტიკა')}</a></p>
    </section>`,
};

/** ტექნიკური ინფორმაცია: რამე არ გამოდის — ადამიანი აკოპირებს და მფლობელს უგზავნის. */
Views.diag = (m = {}) => `<p class="hint">${_t('თუ რამე არ გამოდის ან უცნაურად მუშაობს, დააკოპირეთ ეს ტექსტი და გაუგზავნეთ კრების მფლობელს. მასში ჩანს პროგრამის ვერსია, მოწყობილობა, სინქრონიზაციის მდგომარეობა და ბოლო შეცდომები. კრების მონაცემები (სახელები, ტელეფონები) და პაროლები მასში არ არის.')}</p>
      <div class="btn-row">
        <button class="btn primary" id="diagCopy">${ico('copy')}${_t('კოპირება')}</button>
        ${m.share ? `<button class="btn" id="diagShare">${ico('send')}${_t('გაგზავნა')}</button>` : ''}
        <button class="btn" id="diagClear">${ico('trash')}${_t('შეცდომების გასუფთავება')}</button>
      </div>
      <details class="diag"><summary>${_t('ტექსტის ნახვა')}</summary><pre class="diag-text" id="diagText">${_t('იტვირთება…')}</pre></details>`;
