'use strict';
/* უბნების მენეჯერი — იერსახე: დარბაზის დალაგების გრაფიკი. წესები: views/common.js; model-ს app/cleaning.js ადგენს. */

Views.cleaning = {
  /**
   * გვერდი. m = { phone, canEdit, canGroups, missing ('groups' | 'days' | 'start' | null), sub, menu (Views.territories.menu-ის პუნქტები),
   *   tab: 'days' | 'all', step (იხ. step), chips: [{ id, name, on }], group: { id, name, sub, n (დარჩენილი დღე) } | null (არჩეული ჯგუფი),
   *   past: { n, open }, over (ყველა დღე გასულია), waiting: [ახალი ჯგუფის სახელი], skipped: [{ label, note }], table (იხ. table), cols (რამდენი დღე ეტევა სიგანეზე),
   *   months: [{ title, days: [{ date, day ('16'), wd ('ოთხ'), week (ახალი კვირა იწყება), past, next, on (გახსნილია), dim (სხვა ჯგუფია),
   *              off (დალაგება არ არის), note, name, sub, deep, moved }] }] }
   */
  page: (m) => {
    const see = `<button class="btn" data-action="cl-view" title="${_t('როგორ გამოიყურება მზა ცხრილი')}">${m.phone ? ico('eye', '', _t('ნახვა')) : ico('eye') + _t('ნახვა')}</button>`;
    const head = m.missing
      ? ''
      : m.phone
        ? `${see}<button class="btn" data-action="cl-menu" title="${_t('მოქმედებები')}">${ico('more', '', _t('მოქმედებები'))}</button>`
        : `${see}<button class="btn" data-action="cl-print">${ico('print')}${_t('ბეჭდვა')}</button>${m.canEdit ? `<button class="btn" data-action="cl-setup">${ico('settings')}${_t('წესები')}</button>` : ''}${Views.territories.dropMenu(m.menu)}`;
    const wrap = (body) => `<div class="cl${m.phone ? ' sp' : ''}">${pageHead(_t('დარბაზის დალაგება'), m.sub, head)}${body}</div>`;
    if (m.missing)
      return wrap(`<div class="mt-empty"><p>${
        m.missing === 'groups'
          ? _t('გრაფიკი სამქადაგებლო ჯგუფებიდან დგება. ჯერ ჯგუფები შექმენით: „მაუწყებლები“ → „სამქადაგებლო ჯგუფები“.')
          : m.canEdit
            ? _t('მიუთითეთ შეხვედრის დღეები და პირველი თარიღი — გრაფიკი თვითონ შედგება.')
            : _t('გრაფიკი ჯერ არ არის შედგენილი.')
      }</p>${
        m.missing === 'groups'
          ? m.canGroups ? `<button class="btn primary" data-action="cl-groups">${ico('users')}${_t('სამქადაგებლო ჯგუფები')}</button>` : ''
          : m.canEdit ? `<button class="btn primary" data-action="cl-setup">${ico('settings')}${_t('წესები')}</button>` : ''
      }</div>`);
    const tab = (id, label) => `<button role="tab" aria-selected="${m.tab === id}" data-action="cl-tab" data-id="${id}">${label}</button>`;
    const waiting = m.waiting.length
      ? `<p class="hint">${ico('users')} ${_t('ახალი ჯგუფი ({list}) ამ გრაფიკში არ არის, რომ უკვე დარიგებული დღეები არ შეიცვალოს. შემდეგ პერიოდში თვითონ დაემატება; ახლავე დასამატებლად მონიშნეთ „წესებში“.', { list: esc(m.waiting.join(', ')) })}</p>`
      : '';
    return wrap(`<div class="${m.phone ? 'sp-tabs' : 'sd-tabs'}" role="tablist">${tab('days', _t('დღეებად'))}${tab('all', _t('მთლიანი ცხრილი'))}</div>
      ${m.phone ? '' : Views.cleaning.step(m)}
      ${m.tab === 'all' ? (m.phone ? Views.cleaning.cards(m.table) : Views.cleaning.whole(m)) : Views.cleaning.list(m)}
      ${waiting}
      ${m.phone ? Views.cleaning.step(m) : ''}`);
  },

  /** რა მდგომარეობაშია გრაფიკი და შემდეგი ნაბიჯი; თუ ჯგუფია არჩეული — მისი დღეები გასაგზავნად. m.step — schedStep (app/schedules.js) ან null */
  step: (m) => {
    const s = m.step;
    const g = m.group;
    let text;
    let small;
    let btn = '';
    if (g) {
      text = `<b>${esc(g.name)}</b> · ${_t('{n} დღე', { n: g.n }).replace(' ', '&nbsp;')}`;
      small = esc(g.sub);
      btn = `<button class="btn primary" data-action="cl-copy" data-id="${g.id}">${ico('copy')}${m.phone ? _t('ტექსტი') : _t('დღეების ტექსტის კოპირება')}</button>`;
    } else if (m.over && m.canEdit) {
      text = `<b>${_t('დღეები აღარ დარჩა')}</b>`;
      small = _t('შემდეგი პერიოდი იმავე წესებით და რიგით გაგრძელდება.');
      btn = `<button class="btn primary" data-action="cl-next">${ico('arrow-right')}${_t('შემდეგი პერიოდი')}</button>`;
    } else if (!s) return '';
    else if (s.state === 'ok') {
      text = `<b class="sd-ok">${ico('check-circle')} ${_t('დამტკიცებულია')}</b>`;
      small = [esc(s.by), s.seeId ? `<button class="link-btn" data-action="sched-open" data-id="${esc(s.seeId)}">${_t('ცხრილებში ნახვა')}</button>` : ''].filter(Boolean).join(' · ');
    } else {
      const changed = s.state === 'changed';
      text = `<b>${changed ? _t('შეიცვალა დამტკიცების შემდეგ') : _t('დამტკიცებული არ არის')}</b>`;
      small = changed ? _t('სხვებს ჯერ ძველი უჩანთ.') : _t('სხვებს დამტკიცების შემდეგ გამოუჩნდება.');
      btn = `<button class="btn primary" data-action="appr-put" data-id="cleaning">${ico('check')}${changed ? _t('განახლება') : _t('დამტკიცება')}</button>`;
    }
    return `<div class="${m.phone ? 'sp-foot mt-foot' : 'sd-next'} no-print"${s ? ` data-appr="${s.state}"` : ''}><p>${text}<small>${small}</small></p>${btn}</div>`;
  },

  /** დღეები თვეების მიხედვით: ვინ როდის ალაგებს. დღეზე დაჭერა ჯგუფის არჩევას ხსნის */
  list: (m) => {
    const chip = (id, name, on) => `<button class="sp-chip" data-action="cl-group" data-id="${id}" aria-pressed="${on}">${esc(name)}</button>`;
    const day = (d) => {
      const cls = `cl-d${d.week ? ' cl-d--week' : ''}${d.next ? ' cl-d--next' : ''}${d.past ? ' cl-d--past' : ''}${d.dim ? ' cl-d--dim' : ''}`;
      const time = `<time datetime="${d.date}"><b>${d.day}</b> ${d.wd}</time>`;
      if (d.off) return `<div class="${cls} cl-d--off">${time}<span>${_t('დალაგება არ არის')}${d.note ? `<small>${esc(d.note)}</small>` : ''}</span></div>`;
      const body = `${time}<span>${esc(d.name)}${d.next ? ` <span class="mt-tag">${_t('უახლოესი')}</span>` : ''}${d.deep ? ` <span class="mt-tag">${_t('საფუძვლიანი')}</span>` : ''}${d.sub ? `<small>${esc(d.sub)}</small>` : ''}${d.moved ? `<small class="mt-warn">${_t('ხელით შეცვლილია')}</small>` : ''}</span>`;
      return m.canEdit ? `<button class="${cls}" data-action="cl-day" data-id="${d.date}"${d.on ? ' aria-current="true"' : ''}>${body}</button>` : `<div class="${cls}">${body}</div>`;
    };
    return `${m.chips.length > 1 ? `<div class="sp-chips">${chip('', _t('ყველა'), !m.group)}${m.chips.map((c) => chip(c.id, c.name, c.on)).join('')}</div>` : ''}
      ${m.past.n ? `<button class="sp-past" data-action="cl-past" aria-expanded="${m.past.open}">${m.past.open ? _t('გასული დღეების დამალვა') : `${_t('გასული დღეები')} · ${m.past.n}`}</button>` : ''}
      ${m.months.length ? `<div class="cl-months">${m.months.map((x) => `<section class="cl-month"><h2>${esc(x.title)}</h2>${x.days.map(day).join('')}</section>`).join('')}</div>` : `<p class="mt-empty">${_t('დღეები აღარ დარჩა')}</p>`}`;
  },

  /** მთლიანი ცხრილი კომპიუტერზე: სტრიქონი — ჯგუფი, სვეტი — დღე (როგორც ფურცელზე) */
  whole: (m) => `<div class="panel cl-panel">${Views.cleaning.blocks(m.table, m.canEdit, false, m.cols)}</div>
    ${m.canEdit ? `<p class="hint">${_t('უჯრაზე დაჭერით ამ დღის ჯგუფს ან საფუძვლიან დალაგებას („ს“) შეცვლით. წერტილი ნიშნავს, რომ დღე ხელით არის გადატანილი.')}</p>` : ''}
    ${m.skipped.length ? `<p class="hint">${ico('eye-off')} ${_t('გამოტოვებული დღეები')}: ${m.skipped.map((s) => `${esc(s.label)}${s.note ? ` (${esc(s.note)})` : ''}`).join(', ')}</p>` : ''}`,

  /** მთლიანი ცხრილი ტელეფონზე: თითო ჯგუფი თავისი ყველა დღით, გადაფურცვლის გარეშე */
  cards: (t) => t.rows
    .map((r) => {
      const days = t.dates.map((d, i) => ({ ...d, ...r.cells[i] })).filter((d) => d.on);
      return `<section class="cl-card"><header><span><b>${r.no}. ${esc(r.name)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span><button class="icon-btn" data-action="cl-copy" data-id="${r.id}" title="${_t('დღეების ტექსტის კოპირება')}">${ico('copy', '', _t('დღეების ტექსტის კოპირება'))}</button></header><p>${
        days.map((d) => `<span class="cl-when${d.past ? ' cl-when--past' : ''}${d.next ? ' cl-when--next' : ''}">${esc(d.label)}${d.deep ? ` · ${_t('ს')}` : ''}</span>`).join('') || '<span class="muted">—</span>'
      }</p></section>`;
    })
    .join('') + `<p class="hint">${_t('„ს“ ნიშნავს საფუძვლიან დალაგებას.')}</p>`,

  /** ერთი დღე: ვინ ალაგებს და არის თუ არა საფუძვლიანი. k = { deep, groups: [{ id, name, sub, on, base (რიგით მისი დღეა, მაგრამ გადატანილია) }] } */
  picker: (k) => `<h3 id="clWho">${_t('ვინ ალაგებს ამ დღეს')}</h3>
    <div role="radiogroup" aria-labelledby="clWho">${k.groups
      .map((g) => `<button class="sp-row${g.on ? ' cl-on' : ''}" role="radio" aria-checked="${g.on}" data-action="cl-swap" data-id="${g.id}"><span class="sp-row__main">${esc(g.name)}<small>${[esc(g.sub), g.base ? _t('რიგით მისი დღეა') : ''].filter(Boolean).join(' · ')}</small></span>${g.on ? ico('check') : ''}</button>`)
      .join('')}</div>
    <label class="check cl-deep"><input type="checkbox" id="clDeep"${k.deep ? ' checked' : ''}>${_t('საფუძვლიანი დალაგება („ს“)')}</label>
    <p class="hint">${_t('იცვლება მხოლოდ ეს დღე, დანარჩენი რიგი ისევ ისე რჩება.')}</p>
    <div class="form-actions"><button class="btn primary" data-action="cl-done">${_t('მზადაა')}</button></div>`,

  /** გრძელი გრაფიკი ბლოკებად იყოფა (თითოში არაუმეტეს size დღე; თავისით 20, როგორც ქაღალდის ფურცელზე). */
  blocks: (t, canEdit, paper = false, size = undefined) =>
    Ubnebi.cleaning
      .blocks(t.dates.length, size)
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
                ? `<td class="${cls}"><button type="button" class="cl-btn" data-action="cl-day" data-id="${t.dates[i].date}" aria-label="${esc(`${r.name}, ${t.dates[i].label}${c.on ? `: ${_t('ალაგებს')}` : ''}`)}">${inner}</button></td>`
                : `<td class="${cls}">${inner}</td>`;
            })
            .join('')}
          ${paper ? '' : `<td class="cl-act"><button class="btn sm" data-action="cl-copy" data-id="${r.id}" title="${_t('დღეების ტექსტის კოპირება')}">${ico('copy', '', _t('ტექსტის კოპირება'))}</button></td>`}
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
