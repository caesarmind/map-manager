'use strict';
/* უბნების მენეჯერი — იერსახე: დარბაზის დალაგების გრაფიკი. წესები: views/common.js; model-ს app/cleaning.js ადგენს. */

Views.cleaning = {
  /**
   * გვერდი. m = { canEdit, missing ('groups' | 'days' | 'start' | null), sub, table (იხ. ქვემოთ) | null,
   *               skipped: [{ label, note }], waiting: [ახალი ჯგუფის სახელი], canGroups }
   */
  page: (m) => `
    ${pageHead(
      _t('დარბაზის დალაგება'),
      m.sub,
      `${m.table ? `<button class="btn" data-action="cl-print">${ico('print')}${_t('ბეჭდვა')}</button>
        <button class="btn" data-action="cl-xlsx">${ico('download')}Excel</button>` : ''}
       ${m.canEdit && m.table ? `<button class="btn" data-action="cl-next" title="${_t('ახალი გრაფიკი ამ გრაფიკის ბოლო დღის შემდეგ, იმავე რიგით')}">${ico('arrow-right')}${_t('შემდეგი პერიოდი')}</button>` : ''}
       ${m.canEdit ? `<button class="btn primary" data-action="cl-setup">${ico('settings')}${_t('წესები')}</button>` : ''}`
    )}
    ${
      m.missing
        ? `<div class="notification notification--info">${ico('info')}<div class="notification__body">${
            m.missing === 'groups'
              ? _t('გრაფიკი სამქადაგებლო ჯგუფებიდან დგება. ჯერ ჯგუფები შექმენით: „მაუწყებლები“ → „სამქადაგებლო ჯგუფები“.')
              : m.canEdit
                ? _t('მიუთითეთ შეხვედრის დღეები და პირველი თარიღი — გრაფიკი თვითონ შედგება.')
                : _t('გრაფიკი ჯერ არ არის შედგენილი.')
          }</div></div>
          ${m.missing === 'groups' && m.canGroups ? `<p><button class="btn primary" data-action="cl-groups">${ico('users')}${_t('სამქადაგებლო ჯგუფები')}</button></p>` : ''}`
        : `<div class="panel cl-panel">
            ${Views.cleaning.blocks(m.table, m.canEdit)}
          </div>
          ${m.canEdit ? `<p class="hint">${_t('ნაცრისფერ უჯრაზე დაჭერით ისმება ან იხსნება „ს“ (საფუძვლიანი დალაგება). ცარიელ უჯრაზე დაჭერით ის დღე ამ ჯგუფზე გადადის; ხელით გადატანილი დღე წერტილით არის მონიშნული.')}</p>` : ''}
          ${
            m.waiting && m.waiting.length
              ? `<p class="hint">${ico('users')} ${_t('ახალი ჯგუფი ({list}) ამ გრაფიკში არ არის, რომ უკვე დარიგებული დღეები არ შეიცვალოს. შემდეგ პერიოდში თვითონ დაემატება; ახლავე დასამატებლად მონიშნეთ „წესებში“.', { list: esc(m.waiting.join(', ')) })}</p>`
              : ''
          }
          ${
            m.skipped.length
              ? `<p class="hint">${ico('eye-off')} ${_t('გამოტოვებული დღეები')}: ${m.skipped.map((s) => `${esc(s.label)}${s.note ? ` (${esc(s.note)})` : ''}`).join(', ')}</p>`
              : ''
          }`
    }`,

  /** გრძელი გრაფიკი ბლოკებად იყოფა (თითოში არაუმეტეს 20 დღე), როგორც ქაღალდის ფურცელზე. */
  blocks: (t, canEdit, paper = false) =>
    Ubnebi.cleaning
      .blocks(t.dates.length)
      .map(([a, b]) => Views.cleaning.table({ dates: t.dates.slice(a, b), rows: t.rows.map((r) => ({ ...r, cells: r.cells.slice(a, b) })) }, canEdit, paper))
      .join(''),

  /**
   * ცხრილი. t = { dates: [{ date, label, next (უახლოესი დღე) }],
   *               rows: [{ id, no, name, sub, cells: [{ on, deep, moved }] }] }
   */
  table: (t, canEdit, paper = false) => `<div class="cl-wrap"><table class="cl-table${paper ? ' cl-table--paper' : ''}">
      <thead>
        <tr><th class="cl-no" rowspan="2"><span class="cl-vert">${_t('ჯგუფის №')}</span></th><th class="cl-name" rowspan="2">${_t('ჯგუფის ზედამხედველი')}</th><th class="cl-top" colspan="${t.dates.length}">${_t('თარიღი')}</th>${paper ? '' : '<th class="cl-act" rowspan="2"></th>'}</tr>
        <tr>${t.dates.map((d) => `<th class="cl-date${d.next && !paper ? ' cl-date--next' : ''}"${d.next && !paper ? ` title="${_t('უახლოესი დალაგება')}"` : ''}><span class="cl-vert">${esc(d.label)}</span></th>`).join('')}</tr>
      </thead>
      <tbody>${t.rows
        .map(
          (r) => `<tr>
          <td class="cl-no">${r.no}</td>
          <td class="cl-name"${r.sub && !paper ? ` title="${esc(r.sub)}"` : ''}>${esc(r.name)}</td>
          ${r.cells
            .map((c, i) => {
              const cls = `cl-cell${c.on ? ' cl-cell--on' : ''}${c.moved && !paper ? ' cl-cell--moved' : ''}${t.dates[i].next && !paper ? ' cl-cell--next' : ''}`;
              const inner = c.on && c.deep ? _t('ს') : '';
              return canEdit && !paper
                ? `<td class="${cls}"><button type="button" class="cl-btn" data-action="cl-cell" data-id="${t.dates[i].date}|${r.id}" aria-label="${esc(`${r.name}, ${t.dates[i].label}`)}">${inner}</button></td>`
                : `<td class="${cls}">${inner}</td>`;
            })
            .join('')}
          ${paper ? '' : `<td class="cl-act"><button class="btn sm" data-action="cl-copy" data-id="${r.id}" title="${_t('ჯგუფის დღეების ტექსტის კოპირება — ზედამხედველისთვის გასაგზავნად')}">${ico('copy', '', _t('ტექსტის კოპირება'))}</button></td>`}
        </tr>`
        )
        .join('')}</tbody>
    </table></div>`,

  /** დასაბეჭდი ფურცელი. p = { title, congregationName, table, skipped, notes: [აბზაცი] } */
  paper: (p) => `<div class="stand-paper cl-paper">
      <h1 class="stand-paper__title">${esc(p.title)}</h1>
      ${p.congregationName ? `<p class="stand-paper__sub">${_t('კრება')}: <b>${esc(p.congregationName)}</b></p>` : ''}
      ${p.notes.length ? `<p class="cl-paper__intro">${esc(p.notes[0])}</p>` : ''}
      ${Views.cleaning.blocks(p.table, false, true)}
      ${p.skipped.length ? `<p class="cl-paper__skip">${_t('გამოტოვებული დღეები')}: ${p.skipped.map((s) => `${esc(s.label)}${s.note ? ` (${esc(s.note)})` : ''}`).join(', ')}</p>` : ''}
      ${p.notes.slice(1).map((n) => `<p class="cl-paper__note">☐ ${esc(n)}</p>`).join('')}
    </div>`,

  /**
   * წესების ფორმა. f = { days: [{ value, label, checked }], start, mode, cycles, deepAuto, deepN,
   *                      groups: [{ id, name, sub, on }], off: [{ from, to, note }], title, notes }
   */
  form: (f) => `<form id="cleanForm" class="form">
      <fieldset><legend>${_t('შეხვედრის დღეები')} *</legend>
        <div class="cl-days">${f.days.map((d) => `<label class="check"><input type="checkbox" name="wd" value="${d.value}"${d.checked ? ' checked' : ''}>${esc(d.label)}</label>`).join('')}</div>
      </fieldset>
      <div class="form-row">
        <label>${_t('პირველი დღე')}&nbsp;*<input type="date" name="start" required value="${esc(f.start)}"></label>
        <label>${_t('რამდენი ციკლი ფურცელზე')}<input type="number" name="cycles" min="1" max="40" step="1" required value="${f.cycles}"></label>
      </div>
      <p class="hint" id="clCount"></p>
      <fieldset><legend>${_t('როგორ იცვლებიან ჯგუფები')}</legend>
        <label class="check"><input type="radio" name="mode" value="week"${f.mode === 'week' ? ' checked' : ''}>${_t('ერთი ჯგუფი ალაგებს კვირის ყველა შეხვედრის შემდეგ, მომდევნო კვირას — შემდეგი ჯგუფი')}</label>
        <label class="check"><input type="radio" name="mode" value="meeting"${f.mode === 'meeting' ? ' checked' : ''}>${_t('ყოველი შეხვედრის შემდეგ ახალი ჯგუფი')}</label>
      </fieldset>
      <fieldset><legend>${_t('ჯგუფების რიგი')}</legend>
        <p class="hint">${_t('პირველი ჯგუფი იწყებს. მონიშვნის მოხსნით ჯგუფი გრაფიკიდან ამოვა.')}</p>
        <ol class="cl-order" id="clOrder">${f.groups
          .map(
            (g) => `<li class="cl-order__row"><input type="hidden" name="g" value="${g.id}">
            <label class="check cl-order__name"><input type="checkbox" name="on" value="${g.id}"${g.on ? ' checked' : ''}><span>${esc(g.name)}${g.sub ? ` <span class="small muted">${esc(g.sub)}</span>` : ''}</span></label>
            <span class="tool-group"><button type="button" class="btn sm" data-cl="up" title="${_t('ზემოთ')}">${ico('arrow-up', '', _t('ზემოთ'))}</button><button type="button" class="btn sm" data-cl="down" title="${_t('ქვემოთ')}">${ico('arrow-down', '', _t('ქვემოთ'))}</button></span></li>`
          )
          .join('')}</ol>
      </fieldset>
      <fieldset><legend>${_t('უქმე დღეები (კონგრესი და სხვ.)')}</legend>
        <p class="hint">${_t('ამ დღეებში დალაგება არ არის. თუ კვირის ყველა შეხვედრა უქმეა, კვირა მთლიანად გამოიტოვება და ჯგუფი მომდევნო კვირას ალაგებს.')}</p>
        <div id="clOff">${f.off.map((o) => Views.cleaning.offRow(o)).join('')}</div>
        <button type="button" class="btn sm" data-cl="off-add">${ico('plus')}${_t('უქმე დღის დამატება')}</button>
      </fieldset>
      <fieldset><legend>${_t('საფუძვლიანი დალაგება („ს“)')}</legend>
        <div class="form-row">
          <label>${_t('ავტომატურად')}<select name="deepAuto">
            <option value="off"${f.deepAuto === 'off' ? ' selected' : ''}>${_t('არა — ხელით ვნიშნავ')}</option>
            <option value="nth"${f.deepAuto === 'nth' ? ' selected' : ''}>${_t('ყოველ მე-N დალაგებაზე')}</option>
            <option value="month"${f.deepAuto === 'month' ? ' selected' : ''}>${_t('თვის პირველ დალაგებაზე')}</option>
          </select></label>
          <label id="clDeepN"${f.deepAuto === 'nth' ? '' : ' hidden'}>N<input type="number" name="deepN" min="2" max="30" step="1" value="${f.deepN}"></label>
        </div>
        <p class="hint">${_t('ცხრილში „ს“ ნებისმიერ დროს შეგიძლიათ ხელითაც დასვათ ან მოხსნათ.')}</p>
      </fieldset>
      <details class="cl-more"><summary>${_t('ფურცლის სათაური და მითითებები')}</summary>
        <label>${_t('სათაური')}<input name="title" maxlength="120" value="${esc(f.title)}"></label>
        <label>${_t('მითითებები (თითო აბზაცი ახალ ხაზზე; პირველი აბზაცი ცხრილის ზემოთ იბეჭდება)')}<textarea name="notes" rows="9" maxlength="4000">${esc(f.notes)}</textarea></label>
      </details>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,

  /** უქმე დღის რიგი ფორმაში. o = { from, to, note } */
  offRow: (o) => `<div class="cl-off__row">
      <label>${_t('დან')}<input type="date" name="offFrom" value="${esc(o.from || '')}"></label>
      <label>${_t('მდე')}<input type="date" name="offTo" value="${esc(o.to || '')}"></label>
      <label class="cl-off__note">${_t('მიზეზი')}<input name="offNote" maxlength="60" value="${esc(o.note || '')}" placeholder="${_t('მაგ. კონგრესი')}"></label>
      <button type="button" class="btn sm" data-cl="off-del" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button>
    </div>`,
};
