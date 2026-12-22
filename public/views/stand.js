'use strict';
/* უბნების მენეჯერი — იერსახე: სტენდის ცხრილი (თვე, კვირის განრიგი, წესები, დანიშვნა, წვდომა). წესები: views/common.js. */

Views.stand = {
  /**
   * გვერდი. m = { title, sub, monthLabel, canEdit, status: { kind, text }, notice, days, slotCount, emptyCount,
   *   shortCount, pattern, rules, people, access, account, share, printTitle }
   */
  page: (m) => `
    ${pageHead(
      esc(m.title),
      esc(m.sub),
      `<span class="stand-status stand-status--${m.status.kind}" id="standStatus">${m.status.kind === 'busy' ? '<span class="spinner"></span>' : ''}${esc(m.status.text)}</span>
       ${m.status.canSync ? `<button class="btn" data-action="stand-sync" title="${_t('ცხრილის სინქრონიზაცია Google Drive-თან')}">${ico('refresh')}<span class="sr-only">${_t('სინქრონიზაცია')}</span></button>` : ''}`
    )}
    ${Views.stand.notice(m.notice)}
    <div class="toolbar stand-bar no-print">
      <div class="stand-month">
        <button class="icon-btn" data-action="stand-month" data-id="-1" title="${_t('წინა პერიოდი')}">${ico('chevron-left', '', _t('წინა პერიოდი'))}</button>
        <b class="stand-month__label">${esc(m.monthLabel)}</b>
        <button class="icon-btn" data-action="stand-month" data-id="1" title="${_t('შემდეგი პერიოდი')}">${ico('chevron-right', '', _t('შემდეგი პერიოდი'))}</button>
      </div>
      ${
        m.canEdit
          ? `<label class="stand-period" title="${_t('რა მონაკვეთზე დგება ერთი ცხრილი: კალენდარული თვე ან რამდენიმე კვირა (მაშინ სხვა თვის დღეებიც შედის)')}"><span class="sr-only">${_t('პერიოდი')}</span><select id="standPeriod">${m.periods
              .map((p) => `<option value="${p.value}"${p.value === m.period ? ' selected' : ''}>${esc(p.label)}</option>`)
              .join('')}</select></label>${
              m.period ? `<label class="stand-period"><span>${_t('იწყება')}</span><input type="date" id="standStart" value="${esc(m.start)}" title="${_t('პერიოდის პირველი დღე; შემდეგი პერიოდები აქედან ითვლება')}"></label>` : ''
            }`
          : ''
      }
      <span class="stand-bar__gap"></span>
      ${m.canEdit ? `<button class="btn${m.slotCount ? '' : ' primary'}" data-action="stand-fill" title="${_t('კვირის განრიგიდან ამ პერიოდის ყველა ცვლა იქმნება; რაც უკვე არის, არ იცვლება')}">${ico('calendar')}${_t('ცვლების შექმნა')}</button>
      ${m.slotCount ? `<button class="btn${m.shortCount ? ' primary' : ''}" data-action="stand-auto" title="${_t('თავისუფალ ადგილებზე მაუწყებლები წესების მიხედვით ნაწილდება; ხელით ჩაწერილი არ იცვლება')}">${ico('sparkles')}${_t('ავტომატური განაწილება')}</button>` : ''}
      <button class="btn" data-action="stand-slot-add">${ico('plus')}${_t('ცვლის დამატება')}</button>` : ''}
      ${m.slotCount ? `<button class="btn" data-action="stand-print" title="${_t('ჯერ ირჩევთ, რა დაიბეჭდოს, და ხედავთ, როგორ გამოვა')}">${ico('print')}${_t('ბეჭდვა და Excel')}</button>
      <details class="send-menu">
        <summary class="btn">${ico('send')}${_t('გაგზავნა')}</summary>
        <div class="send-menu__list" role="menu">
          ${m.share ? `<a role="menuitem" href="#" data-action="stand-share-month">${ico('send')}${_t('ცხრილის გაზიარება')}</a>` : ''}
          <a role="menuitem" href="#" data-action="stand-copy-month">${ico('copy')}${_t('ტექსტის კოპირება')}</a>
          <p class="send-menu__note">${_t('თითო მაუწყებელს თავისი ცვლები ქვემოთ, სიიდან ეგზავნება.')}</p>
        </div>
      </details>` : ''}
    </div>
    ${Views.stand.month(m)}
    <div class="stand-two">
      ${Views.stand.pattern(m)}
      ${Views.stand.rules(m)}
    </div>
    ${m.people.length ? Views.stand.people(m) : ''}
    ${m.access ? Views.stand.access(m.access) : ''}
    ${m.account ? Views.stand.account(m.account) : ''}`,

  notice: (n) => {
    if (!n) return '';
    const btn = n.action ? `<button class="btn sm" data-action="${n.action}">${esc(n.actionLabel)}</button>` : '';
    return `<div class="notification notification--${n.tone || 'info'} stand-notice no-print"><span>${esc(n.text)}</span>${btn}</div>`;
  },

  /** ერთი სახელი: ძმა ლურჯად, და წითლად. n = { name, gender, clash, warn } */
  name: (n) => {
    const tip = n.clash ? _t('ამავე დროს სხვა ცვლაშიც წერია') : n.warn || '';
    return `<span class="stand-name${n.gender ? ` stand-name--${n.gender}` : ''}${n.clash ? ' stand-name--clash' : n.warn ? ' stand-name--warn' : ''}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(n.name)}</span>`;
  },

  /**
   * ერთი დღის ბარათი Excel-ის ცხრილივით: დრო | მაუწყებელი | მაუწყებელი (… | ღილაკები).
   * ფერი მხოლოდ სახელზეა (ძმა ლურჯი, და წითელი), ამიტომ შერეული წყვილიც სწორად ჩანს.
   * d = { title, seats (ადგილების რაოდენობა — სვეტში ერთნაირი, რომ ცხრილები ერთმანეთს გაუსწორდეს), pioneers, slots }
   * edit — ღილაკებით (ეკრანი) თუ მათ გარეშე (ქაღალდი).
   */
  dayCard: (d, edit) => {
    const seats = d.seats;
    const acts = (s) =>
      `<td class="stand-acts"><button class="icon-btn" data-action="stand-slot-edit" data-id="${s.id}" title="${_t('თარიღის ან დროის შეცვლა')}">${ico('edit', '', _t('რედაქტირება'))}</button><button class="icon-btn" data-action="stand-slot-del" data-id="${s.id}" title="${_t('ცვლის წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button></td>`;
    const cell = (s, i) => {
      const n = s.names[i];
      // ეკრანზე უჯრაზე დაჭერა დანიშვნის ფანჯარას ხსნის
      const pick = edit ? ` data-action="stand-assign" data-id="${s.id}" title="${_t('მაუწყებლების დანიშვნა')}"` : '';
      if (n) return `<td class="stand-cell${n.gender ? ` stand-cell--${n.gender}` : ''}${edit ? ' stand-cell--pick' : ''}"${pick}>${Views.stand.name(n)}</td>`;
      if (i < s.count) return `<td class="stand-cell stand-cell--free${edit ? ' stand-cell--pick' : ''}"${pick}>${edit ? '<span class="stand-free">+</span>' : ''}</td>`;
      return '<td class="stand-cell stand-cell--na"></td>';
    };
    const row = (s) => {
      const pio = s.pioneers && !d.pioneers;
      // ვიწრო ეკრანზე დრო ორ ხაზად იყოფა (CSS), რომ სახელებს მეტი ადგილი დარჩეს
      return `<tr class="stand-tr${pio ? ' stand-tr--pio' : ''}"><td class="stand-time">${esc(s.time).replace(' - ', '<span class="stand-time__sep"> - </span>')}${
        pio ? ` <span class="stand-pio" title="${_t('მხოლოდ პიონერები')}">${_t('პ')}</span>` : ''
      }</td>${Array.from({ length: seats }, (_, i) => cell(s, i)).join('')}${edit ? acts(s) : ''}</tr>${
        s.notes ? `<tr class="stand-noterow"><td></td><td colspan="${seats + (edit ? 1 : 0)}">${esc(s.notes)}</td></tr>` : ''
      }`;
    };
    return `<section class="stand-daycard"><table class="stand-grid">
      <colgroup><col class="stand-grid__time">${'<col>'.repeat(seats)}${edit ? '<col class="stand-grid__acts">' : ''}</colgroup>
      <thead><tr><th class="stand-daycard__head" colspan="${1 + seats + (edit ? 1 : 0)}">${esc(d.title)}${d.pioneers ? ` · ${_t('პიონერები')}` : ''}</th></tr></thead>
      <tbody>${d.slots.map(row).join('')}</tbody>
    </table></section>`;
  },

  /** სვეტები: ერთი კვირის დღე — ერთი სვეტი, შიგნით ამ დღის თარიღები ზემოდან ქვემოთ. */
  columns: (cols, edit) =>
    `<div class="stand-cols" style="--stand-cols:${cols.length}">${cols.map((c) => `<div class="stand-col">${c.days.map((d) => Views.stand.dayCard(d, edit)).join('')}</div>`).join('')}</div>`,

  /** თვის ცხრილი ეკრანზე. */
  month: (m) =>
    m.cols.length
      ? `${Views.stand.columns(m.cols, m.canEdit)}
        <div class="notification notification--warning" id="standFitWarn" hidden></div>
        <p class="hint">${_t('{n} ცვლა', { n: m.slotCount })}${m.shortCount ? ` · ${_t('{n} შეუვსებელი', { n: m.shortCount })}` : ''}${
          m.canEdit && m.emptyCount ? ` · <button class="link-btn" data-action="stand-clear-empty">${_t('თავისუფალი ცვლების წაშლა')}</button>` : ''
        }${m.canEdit && m.emptyCount < m.slotCount ? ` · <button class="link-btn" data-action="stand-clear-assigned">${_t('განაწილების გასუფთავება')}</button>` : ''}</p>`
      : `<p class="empty">${
          m.pattern.length
            ? _t('ამ პერიოდში ცვლები ჯერ არ არის. დააჭირეთ „ცვლების შექმნა“.')
            : _t('ცხრილის შესადგენად: ჯერ დაამატეთ კვირის განრიგი (მაგ. ხუთშაბათი 11:00–17:00, ცვლა 1 საათი), მერე დააჭირეთ „ცვლების შექმნა“ და „ავტომატური განაწილება“.')
        }</p>`,

  /** ქაღალდი (ბეჭდვა და წინასწარი ნახვა): ყოველთვის ღია ფერებით. p = { title, sub, cols } */
  paper: (p) =>
    `<div class="stand-paper"><h1 class="stand-paper__title">${esc(p.title)}</h1>${p.sub ? `<p class="stand-paper__sub">${esc(p.sub)}</p>` : ''}${
      p.cols.length ? Views.stand.columns(p.cols, false) : `<p class="stand-paper__sub">${_t('არაფერია არჩეული.')}</p>`
    }</div>`,

  /** ბეჭდვამდე: რა დაიბეჭდოს და როგორ გამოიყურება. f = { parts: [{ key, label, checked }], preview (HTML) } */
  printForm: (f) => `<form id="standPrintForm" class="form">
      <fieldset><legend>${_t('რა დაიბეჭდოს')}</legend>
        <div class="stand-parts">${f.parts.map((x) => `<label class="check"><input type="checkbox" name="part" value="${esc(x.key)}"${x.checked ? ' checked' : ''}> ${esc(x.label)}</label>`).join('')}</div>
      </fieldset>
      <p class="hint">${_t('მაგალითად, პიონერების ცვლები ცალკე ფურცლად დაბეჭდეთ: მონიშნეთ მხოლოდ ისინი და დააჭირეთ „ბეჭდვა“.')}</p>
      <p class="hint" id="standFit"></p>
      <div class="stand-preview" id="standPreview"></div>
      <div class="form-actions">
        <button type="button" class="btn" data-close>${_t('დახურვა')}</button>
        <button type="button" class="btn" id="standXlsx">${ico('download')}${_t('Excel ფაილი')}</button>
        <button type="submit" class="btn primary">${ico('print')}${_t('ბეჭდვა')}</button>
      </div>
    </form>`,

  /** ვინ რამდენჯერ არის ამ პერიოდში და მისთვის გაგზავნა. */
  people: (m) => `<div class="panel no-print">
      ${panelHead(_t('მაუწყებლები ამ პერიოდში'), 'users')}
      <ul class="link-block">${m.people
        .map(
          (p) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(p.name)}</b>
            <div class="link-block__meta">${_t('{n} ცვლა', { n: p.count })}${p.phone ? ` · ${esc(p.phone)}` : ''}</div></div>
            <div class="link-block__side">${Views.stand.memberSend(p)}</div></li>`
        )
        .join('')}</ul>
    </div>`,

  /** ერთი მაუწყებლის ცვლების გაგზავნა. ნომრის გარეშე — მხოლოდ ტექსტის კოპირება. p = { id, phone, intl, text, ios } */
  memberSend: (p) => {
    const tel = !!p.phone;
    const text = encodeURIComponent(p.text);
    return `<details class="send-menu">
      <summary class="btn sm">${ico('send')}${_t('გაგზავნა')}</summary>
      <div class="send-menu__list" role="menu">
        ${
          tel
            ? `<a role="menuitem" href="https://wa.me/${esc(p.intl)}?text=${text}" target="_blank" rel="noopener">${ico('message')}WhatsApp</a>
        <a role="menuitem" href="viber://chat?number=%2B${esc(p.intl)}&draft=${text}">${ico('message')}Viber</a>
        <a role="menuitem" href="sms:${esc(phoneMain(p.phone))}${p.ios ? '&' : '?'}body=${text}">${ico('message')}SMS</a>`
            : ''
        }
        <a role="menuitem" href="#" data-action="stand-copy-member" data-id="${p.id}">${ico('copy')}${_t('ტექსტის კოპირება')}</a>
        ${tel ? '' : `<p class="send-menu__note">${_t('ტელეფონის ნომერი მიწერილი არ არის, ამიტომ WhatsApp, Viber და SMS არ ჩანს.')}</p>`}
      </div>
    </details>`;
  },

  /** კვირის განრიგი: რომელ დღეს, რომელ საათებში, რამდენსაათიანი ცვლებით და ვინ მონაწილეობს. */
  pattern: (m) => `<div class="panel">
      ${panelHead(_t('კვირის განრიგი'), 'clock')}
      ${
        m.pattern.length
          ? `<ul class="link-block">${m.pattern
              .map(
                (p) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(p.day)}</b> ${esc(p.time)}<div class="link-block__meta">${esc(p.meta)}</div></div>
                ${m.canEdit ? `<div class="link-block__side"><button class="icon-btn" data-action="stand-pattern-edit" data-id="${p.id}" title="${_t('რედაქტირება')}">${ico('edit', '', _t('რედაქტირება'))}</button><button class="icon-btn" data-action="stand-pattern-del" data-id="${p.id}" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button></div>` : ''}</li>`
              )
              .join('')}</ul>`
          : `<p class="hint">${_t('რომელ დღეს და რომელ საათებში დგას სტენდი ყოველ კვირას და რამდენსაათიანია ერთი ცვლა. აქედან იქმნება ცვლები.')}</p>`
      }
      ${m.canEdit ? `<div class="btn-row"><button class="btn" data-action="stand-pattern-add">${ico('plus')}${_t('დღის დამატება')}</button></div>` : ''}
    </div>`,

  /** განაწილების წესები და რა აკლია მაუწყებლების სიას. r = { gap, gaps: [{ value, label }], sameGender, groups, noGroup: [name], noGender: [name], solo } */
  rules: (m) => {
    const r = m.rules;
    const some = (list) => esc(list.slice(0, 8).join(', ')) + (list.length > 8 ? ` ${_t('და კიდევ {n}', { n: list.length - 8 })}` : '');
    return `<div class="panel">
      ${panelHead(_t('განაწილების წესები'), 'settings')}
      <div class="form stand-rules">
        <label>${_t('სამქადაგებლო ჯგუფის შეხვედრა')}<select id="standGap"${m.canEdit ? '' : ' disabled'}>${r.gaps.map((g) => `<option value="${g.value}"${g.value === r.gap ? ' selected' : ''}>${esc(g.label)}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" id="standSameGender"${r.sameGender ? ' checked' : ''}${m.canEdit ? '' : ' disabled'}> ${_t('ძმები ძმებთან, დები დებთან (შერეული წყვილი არ შედგეს)')}</label>
      </div>
      <p class="hint">${_t('ავტომატური განაწილება ასევე თანაბრად ანაწილებს ცვლებს და ცდილობს, ადრინდელი წყვილები არ გაიმეოროს.')}</p>
      ${
        r.groups
          ? r.noGroup.length
            ? `<div class="notification notification--warning stand-gap"><span>${_t('{n} მაუწყებელი სამქადაგებლო ჯგუფში არ არის განაწილებული, ამიტომ მათი ჯგუფის დრო ვერ გაითვალისწინება:', { n: r.noGroup.length })} ${some(r.noGroup)}</span></div>`
            : ''
          : `<p class="hint">${_t('სამქადაგებლო ჯგუფები ჯერ არ არის შეყვანილი, ამიტომ მათი შეხვედრის დრო არ გაითვალისწინება.')}</p>`
      }
      ${(r.twice || []).length ? `<div class="notification notification--warning stand-gap"><span>${_t('სიაში ორჯერ წერია, ამიტომ ცხრილში შეიძლება ორჯერ მოხვდეს:')} ${(r.twice || []).map((x) => `<b>${esc(x.name)}</b>${x.groups.length > 1 ? ` (${esc(x.groups.join(', '))})` : ''}`).join('; ')}</span></div>` : ''}
      ${r.sameGender && r.noGender.length ? `<div class="notification notification--warning stand-gap"><span>${_t('{n} მაუწყებელს ძმა / და მითითებული არ აქვს, ამიტომ ნებისმიერთან შეიძლება მოხვდეს:', { n: r.noGender.length })} ${some(r.noGender)}</span></div>` : ''}
      <p class="hint">${r.solo ? _t('ჯგუფები, პიონერები და ძმა / და კრების მთავარ პროგრამაში ივსება („მაუწყებლები“); აქ თავისით ახლდება.') : _t('ჯგუფები, პიონერები და ძმა / და გვერდზე „მაუწყებლები“ ივსება.')}</p>
    </div>`;
  },

  /** მფლობელი: ვის აქვს წვდომა მხოლოდ სტენდის ცხრილზე. a = { ready, link, people: [{ id, email }] | null, error } */
  access: (a) => `<div class="panel no-print" id="standAccess">
      ${panelHead(_t('სტენდის პასუხისმგებელი'), 'lock')}
      <p class="hint">${_t('მოწვეული ხედავს და ავსებს მხოლოდ სტენდის ცხრილს. უბნები, ბარათები და გაცემის ისტორია მას არ უჩანს; მაუწყებლების სიიდან — სახელი, ტელეფონი, ჯგუფი და ნიშნები „პიონერი“ და „ძმა / და“.')}</p>
      ${
        a.ready
          ? `${
              a.people === null
                ? `<p class="hint"><span class="spinner"></span>${_t('იტვირთება…')}</p>`
                : a.people.length
                  ? `<ul class="link-block">${a.people
                      .map(
                        (p) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(p.email)}</b></div>
                        <div class="link-block__side"><button class="btn sm danger" data-action="stand-revoke" data-id="${esc(p.id)}">${_t('წვდომის მოხსნა')}</button></div></li>`
                      )
                      .join('')}</ul>`
                  : `<p class="hint">${a.error ? esc(a.error) : _t('ჯერ არავინ არის მოწვეული.')}</p>`
            }
            <form id="standInviteForm" class="form stand-invite">
              <label>${_t('პასუხისმგებლის Gmail')}<input name="email" type="email" required placeholder="name@gmail.com" autocomplete="off"></label>
              <button type="submit" class="btn primary">${ico('mail')}${_t('მოწვევა')}</button>
            </form>
            <p class="hint">${_t('Google მას წერილს გაუგზავნის. ამის შემდეგ გაუგზავნეთ ეს ბმულიც — ის პროგრამას პირდაპირ ცხრილზე ხსნის:')}</p>
            <div class="stand-link"><input readonly id="standLink" value="${esc(a.link)}"><button class="btn" data-action="stand-copy-link">${ico('copy')}${_t('ბმულის კოპირება')}</button></div>`
          : `<p class="hint">${esc(a.why)}</p>${a.canCreate ? `<div class="btn-row"><button class="btn" data-action="stand-create">${ico('cloud')}${_t('ცხრილის შენახვა Drive-ზე')}</button></div>` : ''}`
      }
    </div>`,

  /** სტენდის რეჟიმი: ანგარიში, ენა, გასვლა. a = { email, langSelect } */
  account: (a) => `<div class="panel no-print">
      ${panelHead(_t('ანგარიში'), 'user')}
      <p>${a.email ? _t('შესული ხართ როგორც {email}', { email: `<b>${esc(a.email)}</b>` }) : _t('Google-ში შესული არ ხართ.')}</p>
      <div class="btn-row">
        ${a.langSelect}
        ${a.signedIn ? '' : `<button class="btn primary" data-action="stand-login">${ico('login')}${_t('შესვლა Google-ით')}</button>`}
        <button class="btn danger" data-action="stand-leave">${ico('logout')}${_t('ცხრილის მოხსნა ამ მოწყობილობიდან')}</button>
      </div>
    </div>`,

  /* ---------- ფორმები ---------- */
  /** f = { p (რედაქტირებისას) | null, days: [{ value, label }], lens: [{ value, label }], whos: [{ value, label }], max } */
  patternForm: (f) => {
    const p = f.p || { weekday: 6, from: '11:00', to: '17:00', len: 60, count: 2, who: 'all' };
    return `<form id="standPatternForm" class="form">
      <label>${_t('კვირის დღე')}<select name="weekday">${f.days.map((d) => `<option value="${d.value}"${d.value === p.weekday ? ' selected' : ''}>${esc(d.label)}</option>`).join('')}</select></label>
      <div class="row2">
        <label>${_t('სტენდი დგას — დან')}${timeInput('from', p.from, true)}</label>
        <label>${_t('მდე')}${timeInput('to', p.to, true)}</label>
      </div>
      <div class="row2">
        <label>${_t('ერთი ცვლის ხანგრძლივობა')}<select name="len">${f.lens.map((l) => `<option value="${l.value}"${l.value === f.len ? ' selected' : ''}>${esc(l.label)}</option>`).join('')}</select></label>
        <label>${_t('რამდენი ადამიანი ერთ ცვლაში')}<input name="count" type="number" min="1" max="${f.max}" value="${p.count}" required></label>
      </div>
      <label>${_t('ვინ მონაწილეობს')}<select name="who">${f.whos.map((w) => `<option value="${w.value}"${w.value === p.who ? ' selected' : ''}>${esc(w.label)}</option>`).join('')}</select></label>
      ${f.p ? `<p class="hint">${_t('ცვლილება ახალ ცვლებზე იმოქმედებს. უკვე შექმნილი ცვლები არ იცვლება — საჭიროებისას წაშალეთ თავისუფალი ცვლები და თავიდან შექმენით.')}</p>` : ''}
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${f.p ? _t('შენახვა') : _t('დამატება')}</button></div>
    </form>`;
  },

  /** f = { slot | null, date, whos, max } */
  slotForm: (f) => `<form id="standSlotForm" class="form">
      <label>${_t('თარიღი')}<input name="date" type="date" required value="${esc(f.slot ? f.slot.date : f.date)}"></label>
      <div class="row2">
        <label>${_t('დაწყება')}${timeInput('from', f.slot ? f.slot.from : '10:00', true)}</label>
        <label>${_t('დასრულება')}${timeInput('to', f.slot ? f.slot.to : '11:00', true)}</label>
      </div>
      <div class="row2">
        <label>${_t('ვინ მონაწილეობს')}<select name="who">${f.whos.map((w) => `<option value="${w.value}"${f.slot && f.slot.who === w.value ? ' selected' : ''}>${esc(w.label)}</option>`).join('')}</select></label>
        <label>${_t('რამდენი ადამიანი')}<input name="count" type="number" min="1" max="${f.max}" value="${f.slot ? f.slot.count : 2}" required></label>
      </div>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,

  /** დანიშვნა. f = { members: [{ id, name, gender, pioneer, group, count, checked, why (რატომ არ ერგება), inactive }], notes, want } */
  assignForm: (f) => `<form id="standAssignForm" class="form">
      ${
        f.members.length
          ? `<label class="search">${ico('search')}<input type="search" id="standAssignSearch" placeholder="${_t('ძებნა სახელით…')}"></label>
      <div class="stand-pick" id="standPick">${f.members
        .map(
          (x) => `<label class="check stand-pick__row${x.inactive || x.why ? ' inactive' : ''}" data-name="${esc(x.name.toLowerCase())}"><input type="checkbox" name="m" value="${x.id}"${x.checked ? ' checked' : ''}>
            <span class="stand-pick__name"><span class="stand-name${x.gender ? ` stand-name--${x.gender}` : ''}">${esc(x.name)}</span>${x.pioneer ? `<span class="small muted"> · ${_t('პიონერი')}</span>` : ''}${x.group ? `<span class="small muted"> · ${esc(x.group)}</span>` : ''}</span>
            ${x.why ? `<span class="pill overdue">${esc(x.why)}</span>` : ''}
            <span class="stand-pick__n muted" title="${_t('რამდენჯერ არის ამ პერიოდში')}">${x.count || ''}</span></label>`
        )
        .join('')}</div>
      <p class="hint">${_t('ცვლაში {n} ადამიანია საჭირო. წითლად მონიშნულიც შეგიძლიათ ჩაწეროთ, თუ იცით, რომ შეძლებს.', { n: f.want })}</p>`
          : `<p class="empty">${_t('მაუწყებლების სია ცარიელია. სია მთავარი პროგრამიდან მოდის — იქ დაამატეთ წევრები.')}</p>`
      }
      <label>${_t('შენიშვნა')}<input name="notes" maxlength="200" value="${esc(f.notes)}"></label>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`,
};
