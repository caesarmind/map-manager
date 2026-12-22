'use strict';
/* ქაღალდის ფურცლიდან გაცემის ისტორიის შემოტანა — იერსახე (მხოლოდ HTML, model-იდან). */

Views.paper = {
  ISSUE: {
    territory: () => _t('უბანი აირჩიეთ'),
    person: () => _t('მაუწყებელი აირჩიეთ'),
    confirm: () => _t('სახელი მსგავსია — დაადასტურეთ ან შეცვალეთ'),
    unknown: () => _t('სიაში არ არის — აირჩიეთ მაუწყებელი ან დაადასტურეთ ახალი'),
    assigned: () => _t('გაცემის თარიღი არ იკითხება'),
    returned: () => _t('დაბრუნების თარიღი არ იკითხება'),
    future: () => _t('თარიღი მომავალშია'),
    order: () => _t('დაბრუნება გაცემამდეა'),
    open: () => _t('დაუბრუნებელი — ჩაითვლება, რომ ჯერ მასთანაა'),
    long: () => _t('2 წელზე მეტხანს იყო გაცემული'),
    overlap: () => _t('ამ უბნის სხვა ჩანაწერს ემთხვევა დროში'),
    stale: () => _t('დაბრუნება აკლია — ამ უბანზე შემდეგ სხვა გაცემაა'),
    busy: () => _t('უბანი ახლა გაცემულია — ჩაწერეთ დაბრუნების თარიღი'),
  },

  /** m = { hasKey, sendNames, keyHint } */
  form: (m) => `<div class="paper">
    <div class="paper__top">
      <div class="paper__photo" id="paperPhoto">
        <label class="btn" for="paperFile">${ico('image')}${_t('ფურცლის ფოტო')}</label>
        <input type="file" id="paperFile" accept="image/*" hidden>
        <span class="muted small">${_t('გადაუღეთ მთელ ფურცელს, სწორად და კარგი სინათლით')}</span>
      </div>
      <div class="paper__actions">
        <button type="button" class="btn primary" id="paperRead" disabled>${ico('eye')}${_t('წაკითხვა Gemini-ით')}</button>
        <button type="button" class="btn" id="paperManual">${ico('edit')}${_t('ხელით შევსება')}</button>
      </div>
    </div>
    <details class="paper__key"${m.hasKey ? '' : ' open'}>
      <summary>${ico('settings')}${m.hasKey ? _t('Gemini-ის გასაღები შენახულია ამ მოწყობილობაზე') : _t('ფოტოს წასაკითხად საჭიროა Gemini-ის გასაღები')}</summary>
      <p class="small">${_t('უფასო გასაღები: aistudio.google.com/apikey → „Create API key“. ინახება მხოლოდ ამ მოწყობილობაზე, სხვებს არ ეგზავნება. ფოტო პირდაპირ Google-ს მიდის, ჩვენი სერვერის გარეშე.')}
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">${_t('გასაღების აღება')} ${ico('external')}</a></p>
      <p class="small c-warn">${_t('უფასო გასაღებით Google-ს შეუძლია ფოტოები თავისი მოდელების გასაუმჯობესებლად გამოიყენოს. ფასიან გასაღებზე (ფურცელი — ცენტის ნაწილი) — არა. გადაწყვეტილება კრებისაა.')}</p>
      <div class="row">
        <input type="password" id="paperKey" placeholder="${m.hasKey ? esc(m.keyHint) : 'AIza… / AQ.…'}" autocomplete="off">
        <button type="button" class="btn" id="paperKeySave">${_t('შენახვა')}</button>
        ${m.hasKey ? `<button type="button" class="btn" id="paperKeyDel">${ico('trash')}${_t('წაშლა')}</button>` : ''}
      </div>
      <label class="check small"><input type="checkbox" id="paperNames"${m.sendNames ? ' checked' : ''}> ${_t('წევრების სახელებიც გაეგზავნოს — სახელები უკეთ ამოიცნობა, მაგრამ სიაც Google-ს მიდის')}</label>
    </details>
    <div class="paper__status" id="paperStatus" aria-live="polite"></div>
    <div id="paperTable"></div>
  </div>
  <div class="form-actions">
    <span class="import-summary" id="paperSummary"></span>
    <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
    <button type="button" class="btn primary" id="paperSubmit" disabled>${ico('save')}${_t('შემოტანა')}</button>
  </div>`,

  /** m = { territories: [{ id, label }], members: [{ id, name, active }], rows: [row] }
      row = { territoryId, readTerritory, readName, note, person: { kind, memberId, name, confirmed }, candidates: [{id,name}], assigned, returned, issues: [{level, code}] } */
  table: (m) => {
    if (!m.rows.length) return '';
    const terrOpts = (sel) =>
      `<option value="">—</option>` + m.territories.map((t) => `<option value="${t.id}"${t.id === sel ? ' selected' : ''}>${esc(t.label)}</option>`).join('');
    const personOpts = (r) => {
      const p = r.person;
      const cur = p.kind === 'member' ? `m:${p.memberId}` : p.kind;
      const opt = (v, label) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
      const candIds = new Set(r.candidates.map((c) => c.id));
      // მაუწყებელი ჯერ არ არის არჩეული — ცარიელი პირველი ვარიანტი, თორემ სიის პირველი სახელი ჩანდა არჩეულად
      const none = p.kind === 'member' && !p.memberId;
      return (
        (none ? `<option value="" selected disabled>${_t('— აირჩიეთ მაუწყებელი')}</option>` : '') +
        (r.candidates.length ? `<optgroup label="${_t('მსგავსი')}">${r.candidates.map((c) => opt(`m:${c.id}`, c.name)).join('')}</optgroup>` : '') +
        `<optgroup label="${_t('ყველა წევრი')}">${m.members
          .filter((x) => !candIds.has(x.id))
          .map((x) => opt(`m:${x.id}`, x.name))
          .join('')}</optgroup>` +
        `<optgroup label="${_t('სხვა')}">${opt('new', _t('+ ახალი (ძველი/სხვა კრების)'))}${opt('skip', _t('— გამოტოვება'))}</optgroup>`
      );
    };
    const status = (r) => {
      if (r.person.kind === 'skip') return `<span class="muted small">${_t('გამოტოვდება')}</span>`;
      const err = r.issues.filter((x) => x.level === 'error');
      const warn = r.issues.filter((x) => x.level === 'warn');
      const list = (xs) => xs.map((x) => Views.paper.ISSUE[x.code]()).join('; ');
      if (err.length) return `<span class="paper__st paper__st--err" title="${esc(list(err))}">${ico('error')}${esc(list(err))}</span>`;
      if (warn.length) return `<span class="paper__st paper__st--warn" title="${esc(list(warn))}">${ico('alert')}${esc(list(warn))}</span>`;
      return `<span class="paper__st paper__st--ok">${ico('check')}</span>`;
    };
    const row = (r, i) => `<tr data-i="${i}" class="${r.person.kind === 'skip' ? 'is-skip' : ''}">
      <td>${r.readTerritory ? `<span class="paper__read">${esc(r.readTerritory)}</span>` : ''}<select data-f="territoryId" aria-label="${_t('უბანი')}">${terrOpts(r.territoryId)}</select></td>
      <td>${r.readName ? `<span class="paper__read">${esc(r.readName)}</span>` : ''}
        <span class="paper__person"><select data-f="person" aria-label="${_t('მაუწყებელი')}">${personOpts(r)}</select>
        ${r.person.confirmed === false ? `<button type="button" class="btn sm" data-confirm title="${_t('დადასტურება')}">${ico('check')}</button>` : ''}</span>
        ${r.person.kind === 'new' ? `<input type="text" data-f="newName" value="${esc(r.person.name)}" placeholder="${_t('სახელი, გვარი')}">` : ''}
        ${r.note ? `<span class="paper__note small">${esc(r.note)}</span>` : ''}</td>
      <td><input type="text" data-f="assigned" value="${esc(r.assigned)}" inputmode="numeric" placeholder="დდ.თთ.წწ" size="9"></td>
      <td><input type="text" data-f="returned" value="${esc(r.returned)}" inputmode="numeric" placeholder="—" size="9"></td>
      <td class="paper__stc">${status(r)}</td>
      <td><button type="button" class="btn sm" data-del title="${_t('სტრიქონის წაშლა')}">${ico('trash')}</button></td>
    </tr>`;
    return `<div class="table-wrap paper__table"><table>
      <thead><tr><th>${_t('უბანი')}</th><th>${_t('მაუწყებელი')}</th><th>${_t('გაცემა')}</th><th>${_t('დაბრუნება')}</th><th>${_t('შემოწმება')}</th><th></th></tr></thead>
      <tbody>${m.rows.map(row).join('')}</tbody></table></div>
      <button type="button" class="btn sm" id="paperAddRow">${ico('plus')}${_t('სტრიქონის დამატება')}</button>`;
  },

  /** m = { ok, warn, err, skip } */
  summary: (m) =>
    [
      m.ok ? `${ico('check')} ${_t('{n} მზადაა', { n: m.ok })}` : '',
      m.warn ? `${ico('alert')} ${_t('{n} გაფრთხილებით', { n: m.warn })}` : '',
      m.err ? `<span class="c-overdue">${ico('error')} ${_t('{n} გასასწორებელი', { n: m.err })}</span>` : '',
      m.skip ? `${_t('{n} გამოტოვდება', { n: m.skip })}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
};
