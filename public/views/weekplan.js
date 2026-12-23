'use strict';
/* უბნების მენეჯერი — იერსახე: კვირების განრიგის გვერდი. საერთოა „საგუშაგო განრიგისა“ და შუა კვირის შეხვედრისთვის:
   კვირებად შევსება, მთლიანი ცხრილი, სახელის არჩევა, პერიოდის ფორმა. წესები: views/common.js; model-ს app/weekplan.js ადგენს.
   ღილაკების სახელები m.pre-ით იწყება ('mt' ან 'mw'). */

Views.week = {
  /**
   * გვერდი. m = { pre, title, phone, canEdit, sub, menu (Views.territories.menu-ის პუნქტები), noBrothers, tab: 'week' | 'all',
   *   period: { label, prev, next (მეზობელი პერიოდის თარიღი ან '') } | null, step (იხ. step),
   *   weeks: [{ i, short ('27.12'), long ('27 დეკემბერი'), past, next (უახლოესია), on (გახსნილია), miss (რამდენი აკლია),
   *     secs: [{ key, title, col (0 | 1), add (დამატების ღილაკის ტექსტი ან '') }],
   *     rows: [{ id, sec, label, sub ('10 წთ'), kind: 'text' | 'num' | undefined (სახელი), on, left (რამდენი აკლია),
   *              names: [ტექსტი], hot: [ამ კვირაში სხვაგანაც არის], also ('წამყვანი, ლოცვა') }] }] }
   */
  page: (m) => {
    const to = (a) => `data-action="${m.pre}-${a}"`;
    const see = `<button class="btn" ${to('view')} title="${_t('როგორ გამოიყურება მზა ცხრილი')}">${m.phone ? ico('eye', '', _t('ნახვა')) : ico('eye') + _t('ნახვა')}</button>`;
    const head = m.phone
      ? `${see}<button class="btn" ${to('menu')} title="${_t('მოქმედებები')}">${ico('more', '', _t('მოქმედებები'))}</button>`
      : `${see}<button class="btn" ${to('print')}>${ico('print')}${_t('ბეჭდვა')}</button>${Views.territories.dropMenu(m.menu)}`;
    if (!m.period)
      return `<div class="mt${m.phone ? ' sp' : ''}">${pageHead(m.title, m.sub)}
        <div class="mt-empty"><p>${m.canEdit ? _t('განრიგი ჯერ არ არის. მიუთითეთ პირველი შეხვედრის თარიღი და კვირების რაოდენობა.') : _t('განრიგი ჯერ არ არის შედგენილი.')}</p>
        ${m.canEdit ? `<button class="btn primary" ${to('new')}>${ico('plus')}${_t('ახალი პერიოდი')}</button>` : ''}</div></div>`;
    const nav = (id, icon, label) => `<button class="icon-btn" ${to('open')} data-id="${id}"${id ? '' : ' disabled'} title="${label}">${ico(icon, '', label)}</button>`;
    const tab = (id, label) => `<button role="tab" aria-selected="${m.tab === id}" ${to('tab')} data-id="${id}">${label}</button>`;
    return `<div class="mt${m.phone ? ' sp' : ''}">
      ${pageHead(m.title, m.sub, head)}
      <div class="mt-period">${nav(m.period.prev, 'chevron-left', _t('წინა პერიოდი'))}<b>${esc(m.period.label)}</b>${nav(m.period.next, 'chevron-right', _t('შემდეგი პერიოდი'))}</div>
      <div class="${m.phone ? 'sp-tabs' : 'sd-tabs'}" role="tablist">${tab('week', _t('კვირებად'))}${tab('all', _t('მთლიანი ცხრილი'))}</div>
      ${m.canEdit && m.noBrothers ? `<p class="hint">${ico('info')} ${_t('სახელების სია რომ გამოჩნდეს, მაუწყებლების გვერდზე ძმებს მიუთითეთ „ძმა“.')}</p>` : ''}
      ${m.phone ? '' : Views.week.step(m)}
      ${m.tab === 'all' ? (m.phone ? Views.week.cards(m) : Views.week.table(m)) : Views.week.strip(m) + Views.week.week(m, m.weeks.find((w) => w.on))}
      ${m.phone ? Views.week.step(m) : ''}
    </div>`;
  },

  /** რა აკლია და რა არის შემდეგი ნაბიჯი. m.step = { kind (SCHED-ის გასაღები), state: 'none' | 'changed' | 'ok', miss, can (დასამტკიცებელი არის), by, seeId } ან null */
  step: (m) => {
    const s = m.step;
    if (!s) return '';
    const btn = (action, id, icon, label, main) => `<button class="btn${main ? ' primary' : ''}" data-action="${action}" data-id="${esc(id)}">${ico(icon)}${label}</button>`;
    const fill = (main) => btn(`${m.pre}-fill`, '', 'users', _t('შევსება'), main);
    const ok = s.can ? btn('appr-put', s.kind, 'check', s.state === 'changed' ? _t('განახლება') : _t('დამტკიცება'), !s.miss) : '';
    const free = _t('{n} ადგილი ცარიელია', { n: s.miss });
    let text;
    let small;
    let btns;
    if (s.state === 'ok') {
      text = `<b class="sd-ok">${ico('check-circle')} ${_t('დამტკიცებულია')}</b>`;
      small = [s.miss ? free : '', esc(s.by), s.seeId ? `<button class="link-btn" data-action="sched-open" data-id="${esc(s.seeId)}">${_t('ცხრილებში ნახვა')}</button>` : ''].filter(Boolean).join(' · ');
      btns = s.miss ? fill(false) : '';
    } else {
      text = `<b>${s.miss ? free : _t('ყველა ადგილი შევსებულია')}</b>`;
      small = s.state === 'changed' ? _t('შეიცვალა დამტკიცების შემდეგ. სხვებს ჯერ ძველი უჩანთ.') : _t('სხვებს დამტკიცების შემდეგ გამოუჩნდება.');
      // ტელეფონზე ერთი ღილაკია; ცარიელი ადგილებით დამტკიცება „⋯“ მენიუშია
      btns = s.miss ? (m.phone ? '' : ok) + fill(true) : ok;
    }
    return `<div class="${m.phone ? 'sp-foot mt-foot' : 'sd-next'} no-print" data-appr="${s.state}"><p>${text}<small>${small}</small></p>${btns}</div>`;
  },

  /** კვირების ზოლი */
  strip: (m) => `<div class="mt-strip" role="tablist" aria-label="${_t('კვირები')}">${m.weeks
    .map((w) => `<button role="tab" class="${w.past ? 'past' : ''}" aria-selected="${w.on}" data-action="${m.pre}-week" data-id="${w.i}" aria-label="${esc(w.long)}, ${w.miss ? _t('{n} ადგილი ცარიელია', { n: w.miss }) : _t('შევსებულია')}"><span class="mt-long">${esc(w.long)}</span><span class="mt-short">${w.short}</span>${Views.week.missing(w)}</button>`)
    .join('')}</div>`,
  missing: (w) => (w.miss ? `<small>${_t('აკლია {n}', { n: w.miss })}</small>` : `<small class="mt-ok">✓<span class="mt-long"> ${_t('შევსებულია')}</span></small>`),
  label: (r) => `${r.label}${r.sub ? ` · ${r.sub.replace(' ', '&nbsp;')}` : ''}`,

  /** ერთი კვირა: ნაწილები და სტრიქონები; სტრიქონზე დაჭერა სახელის არჩევას ხსნის */
  week: (m, w) => {
    const sec = (s) => `<section class="mt-sec${s.key ? ` mt-sec--${s.key}` : ''}">${s.title ? `<h2>${s.title}</h2>` : ''}${w.rows.filter((r) => r.sec === s.key).map((r) => Views.week.row(m, r)).join('')}${
      s.add && m.canEdit ? `<button class="mt-r mt-r--add" data-action="${m.pre}-add" data-id="${s.key}">${ico('plus')}${s.add}</button>` : ''
    }</section>`;
    return `<div class="mt-cols">${[0, 1].map((c) => `<div>${w.secs.filter((s) => s.col === c).map(sec).join('')}</div>`).join('')}</div>`;
  },
  row: (m, r) => {
    const more = r.kind ? _t('ჩაწერეთ') : r.left > 1 ? _t('აირჩიეთ ორი') : r.names.length ? _t('მეორე') : _t('აირჩიეთ');
    const body = `<span class="mt-lab">${Views.week.label(r)}</span><span class="mt-who">${r.names.map((n) => `<b>${esc(n)}</b>`).join('')}${r.left ? (m.canEdit ? `<span class="mt-add">+ ${more}</span>` : r.names.length ? '' : '<span class="muted">—</span>') : ''}${
      r.also ? `<small class="mt-warn">${_t('ამ კვირაში კიდევ: {what}', { what: esc(r.also) })}</small>` : ''
    }</span>`;
    return m.canEdit ? `<button class="mt-r" data-action="${m.pre}-pick" data-id="${r.id}"${r.on ? ' aria-current="true"' : ''}>${body}</button>` : `<div class="mt-r">${body}</div>`;
  },
  names: (r, sep) => r.names.map((n, i) => (r.hot[i] || !sep ? `<span${r.hot[i] ? ' class="mt-hot"' : ''}>${esc(n)}</span>` : esc(n))).join(sep),

  /** მთლიანი ცხრილის სტრიქონები ერთ ნაწილში. კვირებს სტრიქონების რაოდენობა შეიძლება სხვადასხვა ჰქონდეს: [{ id, label, sub (თუ ყველგან ერთია) }] */
  lines: (weeks, key) => {
    const out = [];
    for (const w of weeks) {
      let at = -1;
      for (const r of w.rows.filter((x) => x.sec === key)) {
        const n = out.findIndex((x) => x.id === r.id);
        if (n < 0) out.splice(++at, 0, { id: r.id, label: r.label, sub: r.sub });
        else {
          at = n;
          if (out[n].sub !== r.sub) out[n].sub = '';
          if (r.label.length > out[n].label.length) out[n].label = r.label; // „მოხსენება“ → „1. მოხსენება“, თუ სადმე ორია
        }
      }
    }
    return out;
  },

  /** მთლიანი ცხრილი კომპიუტერზე: სვეტი — კვირა, სტრიქონი — დავალება */
  table: (m) => {
    const cell = (w, line) => {
      const r = w.rows.find((x) => x.id === line.id);
      const cls = w.next ? ' class="mt-next"' : '';
      if (!r) return `<td${cls}></td>`;
      const v = `${r.sub && !line.sub ? `<small>${r.sub}</small>` : ''}${Views.week.names(r, '')}${r.left ? (m.canEdit ? `<span class="mt-add">+${r.left > 1 ? ` ${r.left}` : ''}</span>` : r.names.length ? '' : '<span class="muted">—</span>') : ''}`;
      const tip = r.also ? ` title="${_t('ამ კვირაში კიდევ: {what}', { what: esc(r.also) })}"` : '';
      return `<td${cls}${tip}>${m.canEdit ? `<button data-action="${m.pre}-go" data-id="${w.i}|${r.id}" aria-label="${esc(`${w.long}, ${r.label}: ${r.names.join(', ') || _t('ცარიელია')}`)}">${v}</button>` : `<div>${v}</div>`}</td>`;
    };
    return `<div class="mt-wrap"><table class="mt-all${m.weeks.length > 6 ? ' mt-all--many' : ''}" style="min-width:${7 + m.weeks.length * 6.4}rem"><thead><tr><td></td>${m.weeks
      .map((w) => `<th scope="col" class="${w.next ? 'mt-next' : ''}${w.past ? ' past' : ''}"><button data-action="${m.pre}-go" data-id="${w.i}|"${w.next ? ` title="${_t('უახლოესი შეხვედრა')}"` : ''}>${esc(w.long)}${Views.week.missing(w)}</button></th>`)
      .join('')}</tr></thead><tbody>${m.weeks[0].secs
      .map((s) => `${s.title ? `<tr class="mt-group mt-sec--${s.key}"><th colspan="${m.weeks.length + 1}" scope="colgroup">${s.title}</th></tr>` : '<tr class="mt-gap"></tr>'}${Views.week
        .lines(m.weeks, s.key)
        .map((l) => `<tr><th scope="row">${Views.week.label(l)}</th>${m.weeks.map((w) => cell(w, l)).join('')}</tr>`)
        .join('')}`)
      .join('')}</tbody></table></div>`;
  },

  /** იგივე ტელეფონზე: ყველა კვირა ერთმანეთის ქვემოთ; კვირაზე დაჭერა მას შესავსებად ხსნის */
  cards: (m) => m.weeks
    .map((w) => {
      const tag = m.canEdit ? 'button' : 'div';
      return `<${tag} class="mt-card${w.next ? ' mt-next' : ''}${w.past ? ' past' : ''}"${m.canEdit ? ` data-action="${m.pre}-go" data-id="${w.i}|"` : ''}><span class="mt-card__h"><b>${esc(w.long)}</b>${w.next ? `<span class="mt-tag">${_t('უახლოესი')}</span>` : ''}${Views.week.missing(w)}</span>${w.secs
        .map((s) => `${s.title ? `<span class="mt-card__s mt-sec--${s.key}">${s.title}</span>` : ''}${w.rows
          .filter((r) => r.sec === s.key)
          .map((r) => `<span class="mt-cl"><span class="mt-lab">${Views.week.label(r)}</span><span>${Views.week.names(r, ', ') || '<span class="muted">—</span>'}</span></span>`)
          .join('')}`)
        .join('')}</${tag}>`;
    })
    .join(''),

  /**
   * სახელის (თემის, სიმღერის) არჩევა: ტელეფონზე ქვემოდან ამოდის, კომპიუტერზე მარჯვენა პანელია.
   * k = { pre, row: { id, label, kind, fields, need (რამდენია აუცილებელი), vals: [ტექსტი], min (წუთები ან undefined), del (წაშლა შეიძლება) },
   *       q, did: { id, label, names } | null, next: { label } | null, people (იხ. people) }
   */
  picker: (k) => {
    const r = k.row;
    const to = (a) => `data-action="${k.pre}-${a}"`;
    const full = r.vals.every(Boolean);
    const done = r.vals.filter(Boolean).length >= r.need;
    const did = k.did ? `<div class="mt-did"><span>${ico('check')} ${k.did.label}: <b>${esc(k.did.names)}</b></span><button class="link-btn" ${to('pick')} data-id="${k.did.id}">${_t('შეცვლა')}</button></div>` : '';
    const mins = r.min ? `<div class="mt-min"><span>${_t('ხანგრძლივობა')}</span><button class="icon-btn" ${to('min')} data-id="-1" title="${_t('ერთი წუთით ნაკლები')}">−</button><b>${r.min} ${_t('წთ')}</b><button class="icon-btn" ${to('min')} data-id="1" title="${_t('ერთი წუთით მეტი')}">+</button>${r.del ? `<button class="icon-btn mt-del" ${to('del')} title="${_t('სტრიქონის წაშლა')}">${ico('trash', '', _t('სტრიქონის წაშლა'))}</button>` : ''}</div>` : '';
    const seats = r.kind ? '' : r.vals
      .map((v, i) => (v ? `<div class="sp-seat sp-seat--on"><span>${esc(v)}</span><button class="icon-btn" ${to('off')} data-id="${r.fields[i]}" title="${_t('მოხსნა')}">${ico('close', '', `${_t('მოხსნა')}: ${esc(v)}`)}</button></div>` : r.vals.length > 1 ? `<div class="sp-seat">${i >= r.need ? _t('მეორე, თუ საჭიროა') : i ? _t('მეორე') : _t('პირველი')}</div>` : ''))
      .join('');
    const body =
      r.kind === 'text' ? `<label>${_t('მოხსენების თემა')}<textarea id="wkVal" rows="3" maxlength="160">${esc(r.vals[0])}</textarea></label>`
      : r.kind === 'num' ? `<label>${_t('სიმღერის ნომერი')}<input id="wkVal" type="text" inputmode="numeric" maxlength="10" autocomplete="off" value="${esc(r.vals[0])}"></label>`
      : full && r.vals.length > 1 ? `<p class="hint">${_t('სხვის ჩასაწერად ჯერ ერთი მოხსენით.')}</p>`
      : `<div class="toolbar"><label class="search">${ico('search')}<input id="wkQ" type="search" autocomplete="off" maxlength="80" placeholder="${full ? _t('შეცვლა: სახელი…') : _t('სახელი…')}" aria-label="${_t('ძებნა სახელით…')}" value="${esc(k.q)}"></label></div><div id="wkPeople">${Views.week.people(k.pre, k.people)}</div>`;
    return `${did}${mins}${seats}${body}<div class="form-actions">${k.next ? `<button class="btn${r.kind || done ? ' primary' : ''}" ${to('next')}>${_t('შემდეგი: {what}', { what: k.next.label })}</button>` : `<button class="btn primary" ${to('done')}>${_t('მზადაა')}</button>`}</div>`;
  },
  /** p = { list: [{ name, busy ('კითხულობს'), last, next (თარიღის ტექსტი) }], typed (სიაში რომ არ არის) } */
  people: (pre, p) => {
    const say = (x) => [x.last ? _t('ბოლოს: {date}', { date: x.last }) : x.next ? '' : _t('ჯერ არ ჰქონია'), x.next ? _t('აქვს: {date}', { date: x.next }) : ''].filter(Boolean).join(' · ');
    return `${p.list.map((x) => `<button class="sp-row" data-action="${pre}-name" data-id="${esc(x.name)}"><span class="sp-row__main">${esc(x.name)}${x.busy ? `<small class="mt-warn">${_t('ამ კვირაში უკვე: {what}', { what: esc(x.busy) })}</small>` : `<small>${esc(say(x))}</small>`}</span></button>`).join('')}${
      p.typed ? `<button class="sp-row" data-action="${pre}-name" data-id="${esc(p.typed)}">${ico('plus')}<span class="sp-row__main">„${esc(p.typed)}“<small>${_t('სიაში არ არის, ასე ჩაიწერება (მაგ. სტუმარი სხვა კრებიდან)')}</small></span></button>` : ''
    }`;
  },

  /** პერიოდის ფორმა. f = { isNew, start, weeks, max, canDelete } */
  form: (f) => `<form id="wkForm" class="form">
      <div class="form-row">
        <label>${_t('პირველი შეხვედრის თარიღი')}&nbsp;*<input type="date" name="start" required value="${esc(f.start)}"></label>
        <label>${_t('რამდენი კვირა')}<input type="number" name="weeks" min="1" max="${f.max}" step="1" required value="${f.weeks}"></label>
      </div>
      <p class="hint">${_t('შემდეგი შეხვედრები ყოველ მეშვიდე დღეს ითვლება. კვირების შემცირებისას ბოლო კვირების ჩანაწერები იშლება.')}</p>
      <div class="form-actions">
        ${f.canDelete ? `<button type="button" class="btn danger" data-wkf="delete">${ico('trash')}${_t('პერიოდის წაშლა')}</button>` : ''}
        <button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary">${f.isNew ? _t('შექმნა') : _t('შენახვა')}</button>
      </div>
    </form>`,
};
