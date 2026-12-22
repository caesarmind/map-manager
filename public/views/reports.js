'use strict';
/* უბნების მენეჯერი — იერსახე: მსახურების ანგარიშები (თვე, კრების ჯამი, ჯგუფების სიები, წვდომა). */

Views.reports = {
  /** გვერდი. m — reportsModel() (app/reports.js) */
  page: (m) => `
    ${pageHead(
      esc(m.title),
      esc(m.sub),
      `<span class="stand-status stand-status--${m.status.kind}" id="repStatus">${m.status.kind === 'busy' ? '<span class="spinner"></span>' : ''}${esc(m.status.text)}</span>
       ${m.status.canSync ? `<button class="btn" data-action="rep-sync" title="${_t('ანგარიშების სინქრონიზაცია Google Drive-თან')}">${ico('refresh')}<span class="sr-only">${_t('სინქრონიზაცია')}</span></button>` : ''}`
    )}
    ${Views.stand.notice(m.notice)}
    <div class="toolbar stand-bar no-print">
      <div class="stand-month">
        <button class="icon-btn" data-action="rep-month" data-id="-1" title="${_t('წინა თვე')}">${ico('chevron-left', '', _t('წინა თვე'))}</button>
        <b class="stand-month__label">${esc(m.monthLabel)}</b>
        <button class="icon-btn" data-action="rep-month" data-id="1" title="${_t('შემდეგი თვე')}">${ico('chevron-right', '', _t('შემდეგი თვე'))}</button>
      </div>
      <span class="stand-bar__gap"></span>
      ${m.canEdit ? `<button class="btn" data-action="rep-sheet" title="${_t('თვე ერთ ცხრილში — შევსება აკრეფით ან Excel-იდან ჩასმით (სახელების მიხედვით)')}">${ico('grid')}${_t('ცხრილად შევსება')}</button>` : ''}
      <button class="btn" data-action="rep-copy">${ico('copy')}${_t('ჯამის კოპირება')}</button>
      <button class="btn" data-action="rep-print">${ico('print')}${_t('ბეჭდვა')}</button>
    </div>
    <h2 class="print-only">${esc(m.sub ? `${m.sub} — ${m.monthLabel}` : m.monthLabel)}</h2>
    ${m.scoped ? `<p class="hint no-print" id="repScoped">${_t('ჩანს მხოლოდ თქვენი ჯგუფი. ყველა ჯგუფი გამოჩნდება, თუ მენიუში „მთელ კრებაზე“ გადართავთ.')}</p>` : ''}
    ${Views.reports.summary(m)}
    ${m.groups.length ? m.groups.map((g) => Views.reports.group(g, m)).join('') : `<p class="empty">${_t('მაუწყებლები ჯერ არ არის. ისინი „მაუწყებლების“ გვერდიდან ემატება.')}</p>`}
    ${m.access ? Views.reports.access(m.access) : ''}
    ${m.account ? Views.reports.account(m.account) : ''}`,

  /** კრების ჯამი თვეში (როგორც კრების ანგარიშში ფილიალისთვის). */
  summary: (m) => {
    const s = m.sum;
    const row = (label, b) => `<tr><th scope="row">${label}</th><td>${b.count}</td><td>${b.hours === undefined ? '' : b.hours}</td><td>${b.studies}</td></tr>`;
    return `<div class="panel rep-summary" id="repSummary">
      ${panelHead(m.scoped ? _t('ჯგუფის ჯამი') : _t('კრების ჯამი'), 'target')}
      <div class="table-wrap"><table class="table rep-sum">
        <thead><tr><th></th><th>${_t('რაოდენობა')}</th><th>${_t('საათები')}</th><th>${_t('ბიბლიის შესწავლები')}</th></tr></thead>
        <tbody>
          ${row(_t('მაუწყებლები'), s.publishers)}
          ${row(_t('დამხმარე პიონერები'), s.aux)}
          ${row(_t('პიონერები'), s.pioneers)}
        </tbody>
      </table></div>
      <p class="hint">${_t('ჩაბარებულია {done} / {total}', { done: s.total - s.missing, total: s.total })}${s.notShared ? ` · ${_t('არ უმსახურია: {n}', { n: s.notShared })}` : ''}${s.missing ? ` · <b>${_t('ჯერ არ ჩაუბარებია: {n}', { n: s.missing })}</b>` : ''}</p>
    </div>`;
  },

  /** ერთი ჯგუფის სია: სახელი | იმსახურა | ვინ არის ამ თვეში | შესწავლები | საათები | შენიშვნა */
  group: (g, m) => `<section class="panel rep-group">
      <h3 class="rep-group__head">${esc(g.name)} <span class="pill${g.total && g.done === g.total ? ' pill--ok' : ''}">${g.done} / ${g.total}</span></h3>
      ${
        g.hidden
          ? `<p class="hint">${_t('ამ ჯგუფის ფაილი ამ მოწყობილობაზე ჯერ არ გახსნილა.')}</p>`
          : g.rows.length
            ? `<div class="table-wrap"><table class="table rep-table">
        <thead><tr><th>${_t('მაუწყებელი')}</th><th>${_t('იმსახურა')}</th><th>${_t('ამ თვეში')}</th><th>${_t('შესწავლები')}</th><th>${_t('საათები')}</th><th>${_t('შენიშვნა')}</th><th class="no-print"></th></tr></thead>
        <tbody>${g.rows.map((r) => Views.reports.row(g.id, r, m)).join('')}</tbody>
      </table></div>`
            : `<p class="hint">${_t('ამ ჯგუფში მაუწყებელი არ არის.')}</p>`
      }
    </section>`,

  row: (gid, r, m) => {
    const dis = m.canEdit ? '' : ' disabled';
    const at = (f) => `data-g="${esc(gid)}" data-m="${esc(r.id)}" data-f="${f}"${dis}`;
    const label = (t) => ` aria-label="${esc(`${r.name}: ${t}`)}"`;
    const opt = (v, t, on) => `<option value="${v}"${on ? ' selected' : ''}>${t}</option>`;
    return `<tr class="${r.done ? 'rep-row--done' : ''}${r.inactive || r.gone ? ' muted' : ''}">
      <th scope="row" class="rep-name">${esc(r.name)}${r.inactive ? ` <span class="small">(${_t('არააქტიური')})</span>` : ''}</th>
      <td><select class="rep-shared rep-shared--${r.shared === true ? 'yes' : r.shared === false ? 'no' : 'none'}" ${at('shared')}${label(_t('იმსახურა'))}>
        ${opt('', '—', r.shared === null)}${opt('yes', _t('დიახ'), r.shared === true)}${opt('no', _t('არა'), r.shared === false)}
      </select></td>
      <td><select class="rep-kind" ${at('kind')}${label(_t('ამ თვეში'))}>${m.kinds.map((k) => opt(k.value, esc(k.label), k.value === r.kind)).join('')}</select></td>
      <td data-label="${_t('შესწავლები')}"><input class="rep-num" type="number" inputmode="numeric" min="0" max="${m.maxStudies}" value="${esc(String(r.studies))}" ${at('studies')} placeholder="${_t('შესწავლები')}"${label(_t('ბიბლიის შესწავლები'))}></td>
      <td data-label="${_t('საათები')}"><input class="rep-num" type="number" inputmode="numeric" min="0" max="${m.maxHours}" value="${esc(String(r.hours))}" ${at('hours')} placeholder="${_t('საათები')}"${r.kind === 'p' ? ` disabled title="${_t('საათები მხოლოდ პიონერს და დამხმარე პიონერს ეწერება')}"` : ''}${label(_t('საათები'))}></td>
      <td><input class="rep-note" type="text" maxlength="200" value="${esc(r.note)}" ${at('note')} placeholder="${_t('შენიშვნა')}"${label(_t('შენიშვნა'))}></td>
      <td class="no-print">${r.done || r.note || r.studies !== '' || r.hours !== '' ? `<button class="icon-btn" data-action="rep-clear" data-id="${esc(`${gid}|${r.id}`)}" title="${_t('ჩანაწერის გასუფთავება')}"${dis}>${ico('x-square', '', _t('გასუფთავება'))}</button>` : ''}</td>
    </tr>`;
  },

  access: (a) => `<div class="panel no-print" id="repAccess">
      ${panelHead(_t('ანგარიშების პასუხისმგებელი'), 'lock')}
      <p class="hint">${_t('მოწვეული ხედავს და ავსებს მხოლოდ ამ გვერდს: ჯგუფებს, მაუწყებლების სახელებს და თვიურ ანგარიშებს. უბნები, ტელეფონები და გაცემის ისტორია მას არ უჩანს.')}</p>
      ${
        a.ready
          ? `${
              a.people === null
                ? `<p class="hint"><span class="spinner"></span>${_t('იტვირთება…')}</p>`
                : a.people.length
                  ? `<ul class="link-block">${a.people
                      .map(
                        (p) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(p.email)}</b><span class="muted small">${esc(p.groups)}</span></div>
                        <div class="link-block__side"><button class="btn sm" data-action="rep-person-link" data-id="${esc(p.id)}">${ico('copy')}${_t('ბმული')}</button><button class="btn sm danger" data-action="rep-revoke" data-id="${esc(p.id)}">${_t('წვდომის მოხსნა')}</button></div></li>`
                      )
                      .join('')}</ul>`
                  : `<p class="hint">${a.error ? esc(a.error) : _t('ჯერ არავინ არის მოწვეული.')}</p>`
            }
            <form id="repInviteForm" class="form stand-invite">
              <label>${_t('პასუხისმგებლის Gmail')}<input name="email" type="email" required placeholder="name@gmail.com" autocomplete="off"></label>
              <label>${_t('რომელი ჯგუფი')}<select name="group" id="repInviteGroup"><option value="">${_t('ყველა ჯგუფი')}</option>${a.groups.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>
              <button type="submit" class="btn primary">${ico('mail')}${_t('მოწვევა')}</button>
            </form>
            <p class="hint">${_t('Google მას წერილს გაუგზავნის. ამის შემდეგ გაუგზავნეთ ეს ბმულიც — ის პროგრამას პირდაპირ ანგარიშებზე ხსნის:')}</p>
            <div class="stand-link"><input readonly id="repLink" value="${esc(a.link)}"><button class="btn" data-action="rep-copy-link">${ico('copy')}${_t('ბმულის კოპირება')}</button></div>
            <p class="hint">${_t('ჯგუფის ზედამხედველი მხოლოდ თავის ჯგუფზე მოიწვიეთ: სხვა ჯგუფების ანგარიშებს ის ვერ გახსნის. ვინც ყველა ჯგუფზეა მოწვეული, ახალი ჯგუფიც თავისით ეძლევა. ბმული არჩეულ ჯგუფს მიჰყვება; უკვე მოწვეულის ბმულს სიაში ღილაკი „ბმული“ აკოპირებს.')}</p>`
          : `<p class="hint">${esc(a.why)}</p>${a.canCreate ? `<div class="btn-row"><button class="btn" data-action="rep-create">${ico('cloud')}${_t('ანგარიშების შენახვა Drive-ზე')}</button></div>` : ''}`
      }
    </div>`,

  /** Excel-ის რეჟიმი. f = { groups: [{ id, name }], groupId ('' — ყველა) } */
  sheetForm: (f) => `<form id="repSheetForm" class="form">
      <p class="hint">${_t('თვე ერთ ცხრილშია, როგორც Excel-ში. ზედამხედველის გამოგზავნილი ცხრილიდან დააკოპირეთ სტრიქონები სახელებიანად (სათაურითაც შეიძლება: სახელი, იმსახურა, შესწავლები, საათები, შენიშვნა) და ჩასვით ნებისმიერ უჯრაში — ყოველი სტრიქონი თავისი მაუწყებლის გასწვრივ ჩაჯდება, რიგს მნიშვნელობა არ აქვს. სახელების გარეშე ჩასმული სვეტი ივსება იმ უჯრიდან, სადაც დგახართ.')}</p>
      <label class="sheet-count">${_t('ჯგუფი')}<select id="repSheetGroup">${f.groups.length > 1 ? `<option value="">${_t('ყველა ჯგუფი')}</option>` : ''}${f.groups.map((g) => `<option value="${esc(g.id)}"${g.id === f.groupId ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
      <div id="sheetHost"></div>
      <div class="btn-row sheet-tools" style="margin:0;padding:0">
        <span class="hint" id="sheetSel"></span>
        <span class="import-summary" id="repSheetSummary"></span>
      </div>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary" id="repSheetSubmit" disabled>${Views.memberImport.saveLabel(0)}</button>
      </div>
    </form>`,

  /** ანგარიშების რეჟიმი: ანგარიში, ენა, გასვლა. */
  account: (a) => `<div class="panel no-print">
      ${panelHead(_t('ანგარიში'), 'user')}
      <p>${a.email ? _t('შესული ხართ როგორც {email}', { email: `<b>${esc(a.email)}</b>` }) : _t('Google-ში შესული არ ხართ.')}</p>
      <div class="btn-row">
        ${a.langSelect}
        ${a.signedIn ? '' : `<button class="btn primary" data-action="rep-login">${ico('login')}${_t('შესვლა Google-ით')}</button>`}
        <button class="btn danger" data-action="rep-leave">${ico('logout')}${_t('ანგარიშების მოხსნა ამ მოწყობილობიდან')}</button>
      </div>
    </div>`,
};
