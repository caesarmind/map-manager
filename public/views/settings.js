'use strict';
/* უბნების მენეჯერი — იერსახე: პარამეტრები, Drive-ის პანელი, როლების რედაქტორი. წესები: views/common.js; model-ს app/settings.js ადგენს. */

Views.settings = {
  /** როლის არჩევის <option>-ები (writer:<როლი>). roles = [{ id, name }], selected = 'writer:<id>' ან '' */
  roleOptions: (roles, selected) =>
    roles.map((r) => `<option value="writer:${esc(r.id)}" ${selected === `writer:${r.id}` ? 'selected' : ''}>${esc(r.name)}</option>`).join(''),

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
  drivePanel: (m) => {
    const S = Views.settings;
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
        <span class="muted">${_t('თქვენ: {email} — {role}', { email: esc(m.email), role: m.roleLabel })}${f.ownerEmail && !m.owner ? ` · ${_t('მფლობელი: {email}', { email: esc(f.ownerEmail) })}` : ''}</span></p>
      <table class="table sync-info"><tbody>
        <tr><td>${_t('საერთო ასლი (Drive)')}</td><td>${
          b
            ? `${_t('ვერსია {rev}', { rev: b.rev })}${b.updatedAt ? ` · ${_t('ბოლო ცვლილება {when}', { when: `<b>${esc(fmtWhen(b.updatedAt, true))}</b>` })}` : ''}${b.updatedBy ? ` — ${esc(b.updatedBy)}` : ''}`
            : _t('ჯერ არ ჩამოსულა')
        }</td></tr>
        <tr><td>${_t('ბოლო განახლება ამ მოწყობილობაზე')}</td><td>${m.lastPullAt ? esc(fmtWhen(m.lastPullAt, true)) : '—'}</td></tr>
        <tr><td>${_t('ბოლო გამოქვეყნება აქედან')}</td><td>${m.lastPushAt ? esc(fmtWhen(m.lastPushAt, true)) : '—'}</td></tr>
        <tr><td>${_t('გამოუქვეყნებელი ცვლილება')}</td><td>${m.dirty ? `<b>${m.pending === null ? _t('არის') : m.pending}</b> — ${_t('ზოლში „გამოქვეყნება“')}` : _t('არ არის')}</td></tr>
      </tbody></table>
      <div class="btn-row">
        <button class="btn sm" id="drvLeave">${_t('ამ მოწყობილობაზე კრების მოხსნა')}</button>
        <button class="btn sm" id="drvLogout">${_t('Google-იდან გასვლა')}</button>
        <button class="btn sm danger" id="drvWipe">${ico('trash')}${_t('ამ მოწყობილობიდან წაშლა')}</button>
        ${m.filesMissing ? `<button class="btn sm primary" id="drvPickFiles">${ico('file')}${_t('ფაილების არჩევა')} (db.json, images.pack)</button>` : ''}
      </div>
      <div id="drvMembers"><p class="hint">${_t('წევრების სია იტვირთება…')}</p></div>
      ${m.owner ? '<div id="drvRoles"></div>' : ''}
      ${
        m.owner
          ? `<h3>${_t('მოწვევა')}</h3>
        <form id="drvInvite" class="form">
          <div class="row2">
            <label>Gmail<input name="email" type="email" required placeholder="name@gmail.com"></label>
            <label>${_t('როლი')}<select name="role">${S.roleOptions(m.roles, 'writer:editor')}<option value="reader">${_t('მნახველი — მხოლოდ ნახვა')}</option></select></label>
          </div>
          <label>${_t('შეტყობინება წერილში')}<textarea name="message" rows="3">${esc(_t('გიწვევთ კრების უბნების პროგრამაში. გახსენით ეს ბმული და შედით Google-ით: {link}', { link: m.inviteLink }))}</textarea></label>
          <button class="btn primary" type="submit">${_t('მოწვევის გაგზავნა')}</button>
        </form>`
          : ''
      }
      ${S.driveConfig(m.config)}`;
    }
    return `${head}${body}`;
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
    return `<h3>${_t('როლები')}</h3>
    <p class="hint">${_t('რედაქტორს (Drive-ზე „რედაქტირების“ უფლებით) აპში შეგიძლიათ როლით შეუზღუდოთ, რისი გაკეთება შეუძლია — მაგ. მხოლოდ უბნების გაცემა/დაბრუნება. როლი ვინმეს წევრების სიაში ან მოწვევისას მიანიჭეთ. მნახველს არაფრის შეცვლა არ შეუძლია.')}</p>
    <div class="notification notification--info">${ico('info')}<div class="notification__body">${_t('როლები პროგრამის შიგნით მოქმედებს. Drive-ზე რედაქტორს კრების ფაილის პირდაპირ შეცვლა ტექნიკურად მაინც შეუძლია, ამიტომ რედაქტორად მხოლოდ სანდო ძმები მოიწვიეთ. ვისაც მხოლოდ ნახვა სჭირდება, მიანიჭეთ „მნახველი“: მას ფაილის შეცვლა Drive-იც არ აძლევს.')}</div></div>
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
    </div>
    <label class="check"><input type="checkbox" id="strictRoles" ${m.strict ? 'checked' : ''}> <b>${_t('მკაცრი რეჟიმი')}</b></label>
    <p class="hint">${_t('ჩართვისას რედაქტორი, რომელსაც როლი არ აქვს მინიჭებული (მაგ. სხვა მისამართით შევიდა), ვერაფერს შეცვლის, სანამ წევრების სიაში როლს არ მიანიჭებთ. გამორთვისას ასეთი ადამიანი სრული რედაქტორია.')}</p>`;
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
   *       appRole (აპის როლის id), roleName (აპის როლის სახელი), roleLabel (Drive-ის როლის წარწერა) }
   */
  driveMembers: (m) =>
    `<h3>${_t('ვის აქვს წვდომა')}</h3><div class="table-wrap"><table class="table"><tbody>${m.rows
      .map((p) => {
        const warn = p.unassigned
          ? `<div class="small role-warn">${ico('alert')} ${
              m.strict
                ? _t('როლი არ აქვს მინიჭებული — ვერაფერს შეცვლის. აირჩიეთ როლი.')
                : _t('როლი არ აქვს მინიჭებული — სრული რედაქტორია. თუ ასე არ უნდა იყოს, აირჩიეთ როლი.')
            }</div>`
          : '';
        const none = p.unassigned ? `<option value="" selected disabled>${_t('— როლი არ არის —')}</option>` : '';
        const control = p.editable
          ? `<select data-perm="${esc(p.id)}" data-email="${esc(p.email)}" aria-label="${_t('როლი')}">${none}${Views.settings.roleOptions(m.roles, p.driveRole === 'writer' && !p.unassigned ? `writer:${p.appRole}` : '')}<option value="reader" ${p.driveRole === 'reader' ? 'selected' : ''}>${_t('მნახველი — მხოლოდ ნახვა')}</option></select>
             <button class="btn sm danger" data-revoke="${esc(p.id)}" title="${_t('წვდომის მოხსნა')}">${ico('trash', '', _t('წვდომის მოხსნა'))}</button>`
          : p.driveRole === 'writer'
            ? esc(p.roleName)
            : p.roleLabel;
        return `<tr><td>${esc(p.name)}${p.isMe ? ` <span class="muted">(${_t('თქვენ')})</span>` : ''}<div class="small muted">${esc(p.email)}</div>${warn}</td><td class="nowrap">${control}</td></tr>`;
      })
      .join('')}</tbody></table></div>`,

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
    <p class="hint">${_t('მაგ. სარაიონო ზედამხედველისთვის: ბმულით ხედავს უბნებს, რუკას და ისტორიას — შესვლის გარეშე, მხოლოდ სანახავად. ტელეფონები, ელფოსტები და სურათები ასლში არ შედის. ასლი დაშიფრულია და გასაღები მხოლოდ ბმულშია; ვისაც ბმული აქვს, ის ნახავს — გაუგზავნეთ პირადად.')}</p>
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

  page: (m) => {
    const s = m.s;
    const notif = m.notif;
    return `
    ${pageHead(_t('პარამეტრები'), _t('კრება, შეხსენებები, იერსახე, სარეზერვო ასლი'))}
    ${m.serverMode ? '' : '<section class="panel" id="drivePanel"></section>'}
    ${m.serverMode ? '' : '<section class="panel" id="sharePanel"></section>'}
    <section class="panel">
      ${panelHead(_t('კრება და ვადები'), 'settings')}
      <form id="settingsForm" class="form">
        <label>${_t('კრების დასახელება')}<input name="congregationName" value="${esc(s.congregationName)}" placeholder="${_t('მაგ. თბილისი-ვაკე')}"></label>
        <div class="row2">
          <label>${_t('უბნის სტანდარტული ვადა (თვე)')}<input type="number" name="defaultMonths" min="1" max="24" value="${s.defaultMonths}" required></label>
          <label>${_t('გაფრთხილება ვადის გასვლამდე (დღე)')}<input type="number" name="warnDays" min="0" max="120" value="${s.warnDays}" required></label>
        </div>
        <label>${_t('შეხსენების ტექსტი — ვადაგადაცილებული')}<textarea name="reminderOverdue" rows="3">${esc(s.reminderOverdue)}</textarea></label>
        <label>${_t('შეხსენების ტექსტი — ვადა ახლოვდება')}<textarea name="reminderSoon" rows="3">${esc(s.reminderSoon)}</textarea></label>
        <p class="hint">${_t('ცვლადები: {name} — წევრი, {number} — უბნის №, {territory} — დასახელება, {assignedAt} — გაცემის თარიღი, {dueAt} — ვადა, {days} — დღეები.')}</p>
        <h3>${_t('უბნის ბარათები')}</h3>
        <div class="row2">
          <label>${_t('ცენტრი — განედი (lat)')}<input type="number" name="cardCenterLat" step="0.000001" min="-90" max="90" value="${s.cardCenter ? s.cardCenter.lat : ''}" required></label>
          <label>${_t('ცენტრი — გრძედი (lng)')}<input type="number" name="cardCenterLng" step="0.000001" min="-180" max="180" value="${s.cardCenter ? s.cardCenter.lng : ''}" required></label>
        </div>
        <label>${_t('დასახლება სათაურში (ნაგულისხმევი ახალი ბარათისთვის)')}<input name="cardLocality" value="${esc(s.cardLocality || '')}" placeholder="${_t('მაგ. ზუგდიდი')}"></label>
        <p class="hint">${_t('ბარათზე კომპასის ისარი ცენტრისკენ იყურება (მაგ. ქალაქის ცენტრი ან სამეფო დარბაზი). კოორდინატები Google Maps-იდან: მარჯვენა ღილაკი წერტილზე → პირველი სტრიქონი.')}</p>
        <div class="form-actions"><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
      </form>
    </section>
    <section class="panel">
      ${panelHead(_t('იერსახე'), 'palette')}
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
    </section>
    <section class="panel">
      ${panelHead(_t('შეხსენებები'), 'bell')}
      <p>${_t('ვადაგადაცილებული უბნები ყოველთვის ჩანს „დაფაზე“ და მენიუში წითელი ნიშნით. დამატებით, ბრაუზერს შეუძლია დღეში ერთხელ შეტყობინება გაჩვენოთ, როცა პროგრამას გახსნით.')}</p>
      <p>${_t('ბრაუზერის შეტყობინებები:')} <b id="notifStatus">${
        notif === 'granted' ? _t('ჩართულია') : notif === 'denied' ? _t('დაბლოკილია ბრაუზერში') : notif === 'unsupported' ? _t('ბრაუზერი არ უჭერს მხარს') : _t('გამორთულია')
      }</b></p>
      ${notif === 'default' ? `<button class="btn" id="btnNotify">${ico('bell')}${_t('შეტყობინებების ჩართვა')}</button>` : ''}
    </section>
    <section class="panel">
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
      ${m.app.version ? `<p class="hint small">${_t('პროგრამის ვერსია: {version}', { version: `<a href="${m.app.changelog}" target="_blank" rel="noopener">${m.app.version}</a>` })}${m.build ? ` · ${_t('აწყობა: {build}', { build: esc(m.build) })}` : ''}</p>` : ''}
      <p class="hint small"><a href="about.html">${_t('პროგრამის შესახებ')}</a> · <a href="about.html#data">${_t('რა ინფორმაცია ინახება და სად')}</a> · <a href="about.html#privacy">${_t('კონფიდენციალურობის პოლიტიკა')}</a></p>
    </section>`;
  },
};
