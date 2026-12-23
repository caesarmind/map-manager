'use strict';
/* უბნების მენეჯერი — იერსახე: მსახურების ანგარიშები (თვე, კრების ჯამი, ჯგუფების სიები, წვდომა). */

Views.reports = {
  /** გვერდი. m — reportsModel() (app/reports.js). ეკრანზე ერთი ჯგუფი ჩანს, ქაღალდზე — ყველა. */
  page: (m) => `<div class="no-print rep${m.phone ? ' sp' : ''}">${m.phone ? Views.reports.phone(m) : Views.reports.desk(m)}</div>${Views.reports.print(m)}`,

  /* ---------- საერთო ნაწილები ---------- */
  /** მინიშნებები უჯრისთვის „იმსახურა / საათები“ (ცხრილად შევსება) */
  doneList: (id) => `<datalist id="${id}"><option value="${_t('დიახ')}"></option><option value="${_t('არა')}"></option></datalist>`,

  status: (m) => `<span class="stand-status stand-status--${m.status.kind}" id="repStatus">${m.status.kind === 'busy' ? '<span class="spinner"></span>' : ''}${esc(m.status.text)}</span>`,
  syncBtn: (m) => (m.status.canSync ? `<button class="btn" data-action="rep-sync" title="${_t('ანგარიშების სინქრონიზაცია Google Drive-თან')}">${ico('refresh')}<span class="sr-only">${_t('სინქრონიზაცია')}</span></button>` : ''),
  month: (m) => `<button class="icon-btn" data-action="rep-month" data-id="-1" title="${_t('წინა თვე')}">${ico('chevron-left', '', _t('წინა თვე'))}</button>
        <b class="stand-month__label">${esc(m.monthLabel)}</b>
        <button class="icon-btn" data-action="rep-month" data-id="1" title="${_t('შემდეგი თვე')}">${ico('chevron-right', '', _t('შემდეგი თვე'))}</button>`,
  bar: (done, total) => `<div class="rep-bar"><i style="width:${total ? Math.round((done / total) * 100) : 0}%"></i></div>`,

  /** კრების (ან ჩემი ჯგუფის) ჯამი თვეში, როგორც კრების ანგარიშში ფილიალისთვის */
  summary: (m) => {
    const s = m.sum;
    return `<div class="rep-card" id="repSummary">
      <h2>${m.own ? _t('ჯგუფის ჯამი') : _t('კრების ჯამი')}</h2>
      ${m.sending ? Views.reports.sending(m.sending) : ''}
      ${Views.reports.sumTable(s)}
      ${s.notShared || (s.missing && !m.single) ? `<p class="hint">${[s.notShared ? _t('არ უმსახურია: {n}', { n: s.notShared }) : '', s.missing && !m.single ? _t('ჯერ არ ჩაუბარებია: {n}', { n: s.missing }) : ''].filter(Boolean).join(' · ')}</p>` : ''}
      ${m.phone && !m.own ? `<button class="btn rep-copy" data-action="rep-copy">${ico('copy')}${_t('ჯამის კოპირება')}</button>` : ''}
    </div>`;
  },
  sumTable: (s) => {
    const row = (label, b) => `<tr><th scope="row">${label}</th><td>${b.count}</td><td>${b.hours === undefined ? '' : b.hours}</td><td>${b.studies}</td></tr>`;
    return `<table class="rep-sum">
        <thead><tr><th></th><th>${_t('რაოდ.')}</th><th>${_t('საათი')}</th><th>${_t('შესწავლა')}</th></tr></thead>
        <tbody>${row(_t('მაუწყებლები'), s.publishers)}${row(_t('დამხმარე პიონერები'), s.aux)}${row(_t('პიონერები'), s.pioneers)}</tbody>
      </table>`;
  },
  /** რამდენი ჯგუფია უკვე ჯამში (მდივანს) */
  sending: (s) => `<p class="rep-sending" id="repSending">${
    s.sent === s.total ? `<b class="rep-ok">✓ ${_t('ყველა ჯგუფი ჩათვლილია')}</b>` : `<b>${_t('ჩათვლილია {a} ჯგუფი {b}-დან', { a: s.sent, b: s.total })}.</b> <span class="muted">${_t('ჯამი ჯერ სრული არ არის.')}</span>`
  }</p>${Views.reports.bar(s.sent, s.total)}`,
  scopedHint: (m) => (m.scoped ? `<p class="hint" id="repScoped">${_t('ჩანს მხოლოდ თქვენი ჯგუფი. ყველა ჯგუფი გამოჩნდება, თუ მენიუში „მთელ კრებაზე“ გადართავთ.')}</p>` : ''),
  fillAll: (m) => (m.sending && m.sending.waits > 1 ? `<button class="btn link" data-action="rep-fill-all">${_t('ყველა დანარჩენს მე შევავსებ')}</button>` : ''),
  none: () => `<p class="empty">${_t('მაუწყებლები ჯერ არ არის. ისინი „მაუწყებლების“ გვერდიდან ემატება.')}</p>`,

  /** გაგზავნის მდგომარეობა: { cls, title, text, buttons } ან null (ძველი თვე, ცარიელი ჯგუფი) */
  sendInfo: (g) => {
    const s = g.send;
    if (!s || s.waits) return null;
    const n = g.total - g.done;
    const rest = n ? _t('ჯერ არ ჩაუბარებია: {n}', { n }) : _t('ყველამ ჩააბარა');
    const btn = (action, text, cls = '') => (s.bar ? `<button class="btn${cls}" data-action="${action}" data-id="${esc(g.id)}">${text}</button>` : '');
    if (s.state === 'draft')
      return s.mine
        ? { cls: '', title: rest, text: _t('მდივანი რიცხვებს გაგზავნის შემდეგ დაინახავს.'), buttons: btn('rep-send', ico('send') + _t('მდივანთან გაგზავნა'), ' primary') }
        : {
            cls: '',
            title: rest,
            text: s.canClose ? _t('თქვენ ავსებთ ზედამხედველის ნაცვლად.') : _t('ამ მაუწყებლებს ზედამხედველი არ ჰყავთ, მათ თქვენ ავსებთ.'),
            buttons: (s.canClose ? btn('rep-unfill', _t('აღარ ვავსებ')) : '') + btn('rep-send', ico('check') + _t('ჯამში ჩათვლა'), ' primary'),
          };
    if (s.state === 'edit')
      return {
        cls: ' rep-send--edit',
        title: _t('ასწორებთ გაგზავნილ ანგარიშს'),
        text: s.mine ? _t('თავიდან გაგზავნამდე მდივანს ისევ წინა უჩანს.') : _t('თავიდან გაგზავნამდე ჯამში ისევ წინა ითვლება.'),
        buttons: btn('rep-cancel', _t('გაუქმება')) + btn('rep-send', ico('send') + _t('თავიდან გაგზავნა'), ' primary'),
      };
    const note = s.other ? (s.mine ? _t('მდივანი ახლა ასწორებს. ცვლილებას თავიდან გაგზავნის შემდეგ დაინახავთ.') : _t('ზედამხედველი ახლა ასწორებს. ცვლილებას თავიდან გაგზავნის შემდეგ დაინახავთ.')) : rest;
    return {
      cls: ' rep-send--sent',
      title: `<span class="rep-ok">✓</span> ${s.mine && s.bySec ? _t('გაგზავნა მდივანმა, {when}', { when: esc(s.at) }) : _t('გაგზავნილია {when}', { when: esc(s.at) })}`,
      text: note,
      buttons: btn('rep-edit', ico('edit') + _t('გასწორება')),
    };
  },

  /** რა შეიცვალა გაგზავნილში მას შემდეგ, რაც ამ ადამიანმა ბოლოს ნახა: მდივანთან ზედამხედველის შესწორება, ზედამხედველთან — მდივნის */
  changes: (g, m) =>
    g.send && g.send.changes.length
      ? `<div class="rep-changes"><div class="rep-grow"><b>${g.send.mine ? _t('მდივანმა ანგარიში გაასწორა') : _t('გაგზავნილი ანგარიში გასწორდა')}</b>
      <ul>${g.send.changes.map((c) => `<li>${esc(c.name)}: ${esc(c.a)} → <b>${esc(c.b)}</b></li>`).join('')}</ul></div>
      ${m.canEdit ? `<button class="btn sm" data-action="rep-seen" data-id="${esc(g.id)}">${_t('ვნახე')}</button>` : ''}</div>`
      : '',

  /** რა წერია: დიახ / არა / 55 სთ / — */
  value: (r) => {
    if (!r.done) return '<span class="rep-none">—</span>';
    return `<b class="${r.shared === false ? 'rep-no' : 'rep-ok'}">${r.hours && r.shared ? _t('{n} სთ', { n: esc(r.doneText) }) : esc(r.doneText)}</b>`;
  },

  /** ველის ნიშნები: ვინ, რომელი ჯგუფი, რომელი ველი (ფოკუსიც ამით ბრუნდება) */
  at: (gid, r, f, label) => `data-g="${esc(gid)}" data-m="${esc(r.id)}" data-f="${f}"${label ? ` aria-label="${esc(`${r.name}: ${label}`)}"` : ''}`,
  /** მაუწყებელი: დიახ / არა. არჩეულზე მეორე დაჭერა ხსნის. */
  yesNo: (gid, r) => {
    const one = (v, on, f, label, cls) => `<button type="button" role="radio" class="${cls}" aria-checked="${on}"${f === 'no' ? ' tabindex="-1"' : ''} ${Views.reports.at(gid, r, f === 'no' ? 'done-no' : 'done')} data-action="rep-done" data-id="${esc(`${gid}|${r.id}|${on ? '' : v}`)}">${label}</button>`;
    return `<span class="rep-yn" role="radiogroup" aria-label="${esc(`${r.name}: ${_t('იმსახურა')}`)}">${one('yes', r.shared === true, 'yes', _t('დიახ'), 'rep-yn__yes')}${one('no', r.shared === false, 'no', _t('არა'), 'rep-yn__no')}</span>`;
  },
  hours: (gid, r) =>
    `<span class="rep-hours"><input type="text" inputmode="decimal" autocomplete="off" value="${esc(r.doneText)}" ${Views.reports.at(gid, r, 'done', _t('საათები'))} title="${_t('საათები; თუ არ უმსახურია — 0 ან „არა“')}">${!r.doneText || r.hours ? `<span>${_t('სთ')}</span>` : ''}</span>`,
  /** როგორ იხსნება შემთხვევით დაჭერილი */
  undoHint: (g) => (g.canEdit && g.rows.some((r) => r.kind === 'p') ? `<p class="hint">${_t('შემთხვევით მონიშნეთ? იმავე ღილაკს კიდევ ერთხელ დააჭირეთ და მოიხსნება.')}</p>` : ''),
  doneField: (gid, r) => (r.kind === 'p' ? Views.reports.yesNo(gid, r) : Views.reports.hours(gid, r)),

  /* ---------- ტელეფონი ---------- */
  phone: (m) => {
    const g = m.sel;
    const inner = g && !m.single; // მდივანმა ჯგუფი გახსნა
    const menuBtn = m.menu.length ? `<button class="btn" data-action="rep-menu" title="${_t('მოქმედებები')}">${ico('more')}<span class="sr-only">${_t('მოქმედებები')}</span></button>` : '';
    const head = inner
      ? `<div class="page-head rep-inner"><button class="icon-btn" data-action="rep-back">${ico('chevron-left', '', _t('ყველა ჯგუფი'))}</button><div><h1 class="page-title">${esc(g.name)}</h1><p class="page-sub">${esc(m.monthLabel)}</p></div></div>`
      : `${pageHead(_t('ანგარიშები'), Views.reports.status(m), Views.reports.syncBtn(m) + menuBtn)}${Views.stand.notice(m.notice)}<div class="sp-period">${Views.reports.month(m)}</div>`;
    const info = g && Views.reports.sendInfo(g);
    const foot = info ? `<div class="sp-foot rep-send${info.cls}"><p><b>${info.title}</b><br>${info.text}</p>${info.buttons ? `<div class="sp-foot__row">${info.buttons}</div>` : ''}</div>` : '';
    const account = !inner && m.account ? Views.reports.account(m.account) : '';
    if (!m.groups.length) return head + Views.reports.none() + account;
    if (g) return `${head}${Views.reports.phoneGroup(g, m)}${inner ? '' : Views.reports.summary(m) + Views.reports.scopedHint(m)}${account}${foot}`;
    return `${head}${Views.reports.summary(m)}${Views.reports.scopedHint(m)}<div class="rep-list">${m.groups.map((x) => Views.reports.item(x, m)).join('')}</div>${Views.reports.fillAll(m)}${account}`;
  },

  phoneGroup: (g, m) => {
    if (g.hidden || !g.rows.length || (g.send && g.send.waits)) return `<section class="rep-group">${Views.reports.empty(g, m)}</section>`;
    const n = g.total - g.done;
    const chip = (id, on, text) => `<button class="sp-chip" data-action="rep-left" data-id="${id}" aria-pressed="${on}">${text}</button>`;
    const rows = g.canEdit && m.left ? g.rows.filter((r) => m.left.includes(r.id)) : g.rows;
    return `<section class="rep-group">
      <p class="rep-prog"><span>${m.single ? esc(g.name) : _t('ჩაბარებულია')}</span><b>${g.done} / ${g.total}</b></p>${Views.reports.bar(g.done, g.total)}
      ${Views.reports.changes(g, m)}
      ${g.canEdit ? `<div class="sp-chips">${chip('', !m.left, `${_t('ყველა')} <span>${g.rows.length}</span>`)}${n || m.left ? chip(esc(g.id), !!m.left, `${_t('არ ჩაუბარებია')} <span>${n}</span>`) : ''}</div>` : ''}
      ${rows.length ? Views.reports.undoHint(g) : ''}
      ${rows.length ? `<div class="rep-list">${rows.map((r) => Views.reports.phoneRow(g, r)).join('')}</div>` : `<p class="empty">${_t('ყველამ ჩააბარა')}</p>`}
    </section>`;
  },

  phoneRow: (g, r) => {
    const more = [r.overseer ? _t('ზედამხედველი') : '', r.kind === 'p' ? '' : esc(r.kindLabel), r.studies ? _t('{n} შესწავლა', { n: r.studies }) : '', esc(r.note)].filter(Boolean).join(' · ');
    const text = `${esc(r.name)}${more ? `<small>${more}</small>` : ''}`;
    if (!g.canEdit) return `<div class="rep-row${r.gone ? ' muted' : ''}"><div class="rep-open">${text}</div><span class="rep-value">${Views.reports.value(r)}</span></div>`;
    return `<div class="rep-row${r.gone ? ' muted' : ''}"><button class="rep-open" data-action="rep-person" data-id="${esc(`${g.id}|${r.id}`)}">${text}${r.shared && !r.studies ? `<small class="rep-add">+ ${_t('შესწავლა')}</small>` : ''}</button>${Views.reports.doneField(g.id, r)}</div>`;
  },

  /** ჯგუფის სტრიქონი მდივნის სიაში */
  item: (g, m) => {
    const s = g.send;
    const n = g.total - g.done;
    const count = `${g.done} / ${g.total}`;
    const line = g.hidden
      ? _t('ფაილი ჯერ არ გახსნილა')
      : !s
        ? count
        : s.waits
          ? _t('ჯერ არ გაუგზავნია')
          : s.state === 'draft'
            ? `<b class="rep-warn">${s.mine ? _t('ჯერ არ გაგზავნილა') : _t('თქვენ ავსებთ')} · ${count}</b>`
            : s.state === 'edit'
              ? `<b class="rep-warn">${_t('ასწორებთ გაგზავნილ ანგარიშს')}</b>`
              : `<b class="rep-ok">✓ ${_t('გაგზავნილია')}</b>${n ? ` · ${_t('აკლია {n}', { n })}` : ''}`;
    const wait = s && s.waits && m.phone;
    const acts = wait
      ? `${s.phone ? `<a class="icon-btn" href="tel:${esc(phoneMain(s.phone))}" title="${_t('დარეკვა')}">${ico('phone', '', _t('დარეკვა'))}</a>` : ''}${m.canEdit ? `<button class="btn sm" data-action="rep-fill" data-id="${esc(g.id)}">${_t('შევავსებ')}</button>` : ''}`
      : ico('chevron-right');
    return `<div class="rep-item${m.sel && m.sel.id === g.id ? ' rep-item--on' : ''}" data-id="${esc(g.id)}"><button class="rep-open" data-action="${wait ? 'rep-wait' : 'rep-open'}" data-id="${esc(g.id)}"${m.sel && m.sel.id === g.id ? ' aria-current="true"' : ''}><b>${esc(g.name)}</b><small>${line}</small>${s && s.changes.length ? `<small><b class="rep-warn">${_t('გასწორდა, ნახეთ')}</b></small>` : ''}</button>${acts}</div>`;
  },

  /** ტელეფონზე: ჯგუფი, რომელსაც ჯერ არ გაუგზავნია. m = { id, phone, overseer, canEdit } */
  wait: (m) => `<div class="sp-sheet sp-menu"><p>${_t('ამ თვის ანგარიში ჯერ არ გაუგზავნია.')}</p>
      ${m.phone ? `<a class="sp-row" href="tel:${esc(phoneMain(m.phone))}">${ico('phone')}<span class="sp-row__main">${_t('დარეკვა')}: ${esc(m.overseer)}</span></a>` : ''}
      ${m.canEdit ? `<button class="sp-row" data-action="rep-fill" data-id="${esc(m.id)}">${ico('edit')}<span class="sp-row__main">${_t('მე შევავსებ მის ნაცვლად')}</span></button>` : ''}</div>`,

  /** ერთი მაუწყებლის ფანჯარა. p = { gid, r, kinds, next: { id, name } | null } */
  person: (p) => {
    const r = p.r;
    const id = `${p.gid}|${r.id}`;
    const step = (d, sign, label) => `<button type="button" data-action="rep-step" data-id="${esc(`${id}|${d}`)}" aria-label="${label}">${sign}</button>`;
    return `<div class="sp-sheet tp-sheet rep-sheet"><h3>${r.kind === 'p' ? _t('იმსახურა ამ თვეში?') : _t('საათები')}</h3>
      ${
        r.kind === 'p'
          ? Views.reports.yesNo(p.gid, r)
          : `<div class="sp-two">${Views.reports.hours(p.gid, r)}<button type="button" class="btn rep-zero" aria-pressed="${r.shared === false}" data-action="rep-done" data-id="${esc(`${id}|${r.shared === false ? '' : 'no'}`)}">${_t('არ უმსახურია')}</button></div>`
      }
      <h3>${_t('ბიბლიის შესწავლები')}</h3>
      <div class="rep-step">${step(-1, '−', _t('ერთით ნაკლები'))}<b>${r.studies || 0}</b>${step(1, '+', _t('ერთით მეტი'))}</div>
      <h3>${_t('ამ თვეში')}</h3>
      <div class="rep-kinds">${p.kinds.map((k) => `<button type="button" aria-pressed="${r.kind === k.value}" data-action="rep-kind" data-id="${esc(`${id}|${k.value}`)}">${esc(k.label)}</button>`).join('')}</div>
      <h3>${_t('შენიშვნა')}</h3>
      <input type="text" maxlength="200" autocomplete="off" value="${esc(r.note)}" placeholder="${_t('არასავალდებულო')}" ${Views.reports.at(p.gid, r, 'note', _t('შენიშვნა'))}>
      ${r.filled ? `<button type="button" class="link-btn" data-action="rep-clear" data-id="${esc(id)}">${_t('ჩანაწერის გასუფთავება')}</button>` : ''}
      <div class="form-actions">${
        p.next
          ? `<button type="button" class="btn primary" data-action="rep-person" data-id="${esc(`${p.gid}|${p.next.id}`)}">${_t('შემდეგი: {name}', { name: esc(p.next.name) })}</button>`
          : `<button type="button" class="btn primary" data-action="rep-close">${_t('მზადაა')}</button>`
      }</div></div>`;
  },

  /* ---------- ფართო ეკრანი ---------- */
  desk: (m) => {
    const g = m.sel;
    const menu = m.menu.length
      ? `<details class="send-menu sd-menu"><summary class="btn" title="${_t('მოქმედებები')}">${ico('more', '', _t('მოქმედებები'))}</summary>
        <div class="send-menu__list" role="menu">${m.menu.map((x) => `<a role="menuitem" href="#" data-action="${x.action}">${ico(x.icon)}${esc(x.label)}</a>`).join('')}</div></details>`
      : '';
    const head = `<div class="rep-head"><h1 class="page-title">${_t('ანგარიშები')}</h1><div class="stand-month">${Views.reports.month(m)}</div><span class="rep-head__end">${Views.reports.status(m)}${Views.reports.syncBtn(m)}${menu}</span></div>${Views.stand.notice(m.notice)}`;
    const account = m.account ? Views.reports.account(m.account) : '';
    if (!g) return head + Views.reports.none() + account;
    const group = Views.reports.deskGroup(g, m);
    const side = m.single
      ? `${g.canEdit || g.send ? Views.reports.missing(g) : ''}${Views.reports.summary(m)}${Views.reports.scopedHint(m)}`
      : `${Views.reports.summary(m)}${Views.reports.scopedHint(m)}<div class="rep-list">${m.groups.map((x) => Views.reports.item(x, m)).join('')}</div>${Views.reports.fillAll(m)}`;
    return `${head}<div class="rep-split${m.single ? '' : ' rep-split--list'}">${m.single ? `${group}<div class="rep-side">${side}</div>` : `<div class="rep-side">${side}</div>${group}`}</div>${account}`;
  },

  /** ვის არ ჩაუბარებია: სახელზე დაჭერა მის უჯრაზე გადადის */
  missing: (g) => {
    const list = g.rows.filter((r) => !r.done && !r.gone && !r.elsewhere);
    if (!list.length) return '';
    return `<div class="rep-card rep-missing"><h2>${_t('ჯერ არ ჩაუბარებია: {n}', { n: list.length })}</h2>${list.map((r) => (g.canEdit ? `<button class="link-btn" data-action="rep-goto" data-id="${esc(r.id)}">${esc(r.name)}</button>` : `<span>${esc(r.name)}</span>`)).join('')}</div>`;
  },

  deskGroup: (g, m) => {
    const waits = g.send && g.send.waits;
    const info = Views.reports.sendInfo(g);
    const text = waits
      ? `<small>${_t('ამ თვის ანგარიში ჯერ არ გაუგზავნია.')}${g.send.overseer ? ` ${esc(g.send.overseer)}${g.send.phone ? `, <a href="tel:${esc(phoneMain(g.send.phone))}">${esc(g.send.phone)}</a>` : ''}` : ''}</small>`
      : info
        ? `<small><b>${info.title}</b></small><small>${info.text}</small>`
        : '';
    const buttons = waits ? (m.canEdit ? `<button class="btn" data-action="rep-fill" data-id="${esc(g.id)}">${ico('edit')}${_t('მე შევავსებ')}</button>` : '') : info ? info.buttons : '';
    return `<section class="rep-group">
      <div class="rep-top${info ? ` rep-send${info.cls}` : ''}"><div class="rep-grow"><h2>${esc(g.name)}${waits || g.hidden ? '' : ` <span>${g.done} / ${g.total}</span>`}</h2>${text}</div>${buttons ? `<div class="rep-top__btns">${buttons}</div>` : ''}</div>
      ${Views.reports.changes(g, m)}
      ${g.hidden || !g.rows.length || waits ? `<div class="rep-card">${Views.reports.empty(g)}</div>` : Views.reports.undoHint(g) + Views.reports.table(g)}
    </section>`;
  },

  empty: (g) =>
    `<p class="empty">${g.hidden ? _t('ამ ჯგუფის ფაილი ამ მოწყობილობაზე ჯერ არ გახსნილა.') : g.rows.length ? _t('რიცხვები გაგზავნის შემდეგ გამოჩნდება.') : _t('ამ ჯგუფში მაუწყებელი არ არის.')}</p>`,

  /** ჯგუფის ცხრილი: სახელი | დიახ/არა ან საათები | შესწავლა | შენიშვნა | ⋯ (პიონერობა ამ თვეში, გასუფთავება) */
  table: (g) => {
    const name = (r) => `<th scope="row" class="rep-name">${esc(r.name)}${r.overseer || r.kind !== 'p' ? `<small>${[r.overseer ? _t('ზედამხედველი') : '', r.kind === 'p' ? '' : esc(r.kindLabel)].filter(Boolean).join(' · ')}</small>` : ''}</th>`;
    const row = (r) =>
      g.canEdit
        ? `<tr${r.gone ? ' class="muted"' : ''}>${name(r)}<td>${Views.reports.doneField(g.id, r)}</td>
        <td class="rep-st"><input class="rep-num" type="text" inputmode="numeric" autocomplete="off" value="${esc(String(r.studies || ''))}" ${Views.reports.at(g.id, r, 'studies', _t('ბიბლიის შესწავლები'))}></td>
        <td class="rep-note"><input type="text" maxlength="200" autocomplete="off" value="${esc(r.note)}" ${Views.reports.at(g.id, r, 'note', _t('შენიშვნა'))}></td>
        <td><button class="icon-btn" data-action="rep-person" data-id="${esc(`${g.id}|${r.id}`)}" title="${_t('პიონერობა ამ თვეში, გასუფთავება')}">${ico('more', '', `${r.name}: ${_t('მოქმედებები')}`)}</button></td></tr>`
        : `<tr${r.gone ? ' class="muted"' : ''}>${name(r)}<td>${Views.reports.value(r)}</td><td class="rep-st">${r.studies || ''}</td><td class="rep-note">${esc(r.note)}</td></tr>`;
    return `<table class="rep-table${g.canEdit ? '' : ' rep-table--text'}">
        <thead><tr><th>${_t('მაუწყებელი')}</th><th>${_t('იმსახურა / საათები')}</th><th class="rep-st">${_t('შესწავლა')}</th><th>${_t('შენიშვნა')}</th>${g.canEdit ? '<th></th>' : ''}</tr></thead>
        <tbody>${g.rows.map(row).join('')}</tbody></table>`;
  },

  /* ---------- ქაღალდი ---------- */
  print: (m) => `<div class="print-only rep-print">
      <h2>${esc(m.sub ? `${m.sub} — ${m.monthLabel}` : m.monthLabel)}</h2>
      ${m.sending && m.sending.sent < m.sending.total ? `<p>${_t('ჩათვლილია {a} ჯგუფი {b}-დან', { a: m.sending.sent, b: m.sending.total })}</p>` : ''}
      ${Views.reports.sumTable(m.sum)}
      ${m.groups
        .filter((g) => !g.hidden && g.rows.length)
        .map((g) => `<section><h3>${esc(g.name)}${g.send && g.send.waits ? '' : ` — ${g.done} / ${g.total}`}</h3>${
          g.send && g.send.waits
            ? `<p>${_t('ჯერ არ გაუგზავნია')}</p>`
            : `<table><thead><tr><th>${_t('მაუწყებელი')}</th><th>${_t('იმსახურა / საათები')}</th><th>${_t('ამ თვეში')}</th><th>${_t('შესწავლა')}</th><th>${_t('შენიშვნა')}</th></tr></thead><tbody>${g.rows
                .map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.doneText) || '—'}</td><td>${esc(r.kindLabel)}</td><td>${r.studies || ''}</td><td>${esc(r.note)}</td></tr>`)
                .join('')}</tbody></table>`
        }</section>`)
        .join('')}</div>`,

  /* ---------- ვინ ავსებს (მფლობელი): ფანჯარა „⋯“ მენიუდან ---------- */
  access: (a) => `<div id="repAccess">
      <p class="hint">${_t('მოწვეული ხედავს და ავსებს მხოლოდ ამ გვერდს: ჯგუფებს, მაუწყებლების სახელებს და თვიურ ანგარიშებს. უბნები, ტელეფონები და გაცემის ისტორია მას არ უჩანს.')}</p>
      ${
        a.ready
          ? `<div id="repPeople">${Views.reports.people(a)}</div>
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
  people: (a) =>
    a.people === null
      ? `<p class="hint"><span class="spinner"></span>${_t('იტვირთება…')}</p>`
      : a.people.length
        ? `<ul class="link-block">${a.people
            .map(
              (p) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(p.email)}</b><span class="muted small">${esc(p.groups)}</span></div>
                        <div class="link-block__side"><button class="btn sm" data-action="rep-person-link" data-id="${esc(p.id)}">${ico('copy')}${_t('ბმული')}</button><button class="btn sm danger" data-action="rep-revoke" data-id="${esc(p.id)}">${_t('წვდომის მოხსნა')}</button></div></li>`
            )
            .join('')}</ul>`
        : `<p class="hint">${a.error ? esc(a.error) : _t('ჯერ არავინ არის მოწვეული.')}</p>`,

  /** Excel-ის რეჟიმი. f = { groups: [{ id, name }], groupId ('' — ყველა) } */
  sheetForm: () => `<form id="repSheetForm" class="form">
      ${Views.sheetHelp(_t('დააკოპირეთ სტრიქონები Excel-იდან სახელებიანად და ჩასვით. თითოეული თავის მაუწყებელთან ჩაჯდება.'), [_t('მაუწყებელს ეწერება „დიახ“ ან „არა“ (საკმარისია „დ“ ან „ა“), პიონერს საათები.'), _t('სახელების გარეშე ჩასმული სვეტი იმ უჯრიდან ივსება, სადაც დგახართ.')])}
      ${Views.reports.doneList('repDoneSheet')}
      <div class="subtabs sheet-tabs" id="repSheetTabs" role="group" aria-label="${_t('ჯგუფი')}"></div>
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
