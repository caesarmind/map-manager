'use strict';
/* კრების მენეჯერი — „მოწყობილობები“ (დადასტურება) და სარეზერვო ფაილი: მხოლოდ HTML. ლოგიკა — app/devices.js. */
Views.devices = {
  num: (id) => `<strong class="dev-num" data-dev-number="${esc(id)}" aria-live="polite">${_t('რიცხვი ითვლება…')}</strong>`,
  /** მოკლე რიცხვი დამდასტურებლის პასუხამდე არ არსებობს; text — რას ველოდებით. */
  live: (id, n, text) => `<strong class="dev-num${n ? '' : ' is-wait'}" data-dev-number="${esc(id)}" aria-live="polite">${n ? esc(n) : text}</strong>`,
  trial: () => `<p class="hint">${_t('კრების მონაცემები ახლა Drive-ზე ინახება, ამიტომ დაუდასტურებელი მოწყობილობაც ხედავს მათ.')}</p>`,

  /** m = Devices.view + { names: email → სახელი } */
  panel(m) {
    const D = Views.devices;
    const box = (kind, html) => `<div class="notification notification--${kind}">${ico(kind === 'success' ? 'check-circle' : kind === 'info' ? 'info' : 'alert')}<div class="notification__body">${html}</div></div>`;
    const again = `<button class="btn" data-dev="again">${_t('დადასტურების თავიდან მოთხოვნა')}</button>`;
    let top = '';
    if (m.state === 'none')
      top = m.owner
        ? `<p>${_t('მოამზადეთ აღდგენის ფურცელი. ამის მერე ყოველი ახალი ტელეფონი და კომპიუტერი თქვენს დადასტურებას მოითხოვს: დარეკავთ და რიცხვს შეადარებთ.')}</p><div class="btn-row"><button class="btn primary" data-dev="setup">${_t('მომზადება')}</button></div>`
        : `<p>${_t('კრების მფლობელს მოწყობილობების დადასტურება ჯერ არ მოუმზადებია. თქვენ არაფერი გაქვთ გასაკეთებელი.')}</p>`;
    if (m.state === 'viewer') top = `<p>${_t('თქვენ მხოლოდ ნახვის უფლება გაქვთ, ამიტომ დადასტურება ჯერ არ გჭირდებათ.')}</p>`;
    if (m.state === 'wait' && m.digits !== 12)
      top = box(
        'warning',
        `<p><strong>${_t('ამ მოწყობილობას დადასტურება სჭირდება')}</strong></p>
        <p>${m.approvers.length ? esc(_t('დაურეკეთ: {names}. ეს გვერდი ღია დატოვეთ და სთხოვეთ, თავის აპში თქვენს მოწყობილობასთან „შემოწმებას“ დააჭიროს.', { names: m.approvers.join(', ') })) : _t('დაურეკეთ კრების მფლობელს. ეს გვერდი ღია დატოვეთ და სთხოვეთ, თავის აპში თქვენს მოწყობილობასთან „შემოწმებას“ დააჭიროს.')}</p>
        ${m.live.full ? `<p>${_t('ამ მოწყობილობას ზედიზედ ბევრჯერ ამოწმებენ. თუ ახლა ტელეფონით ელაპარაკებით, მოითხოვეთ ახალი რიცხვი.')}</p><div class="btn-row"><button class="btn" data-dev="more">${_t('ახალი რიცხვი')}</button></div>` : D.live(m.me, m.live.number, _t('რიცხვი აქ გამოჩნდება'))}
        <p class="hint">${_t('რიცხვი ხმით წაუკითხეთ, წერილით ან Viber-ით არ გაგზავნოთ. ყოველ შემოწმებაზე ახალია.')}</p>`
      );
    else if (m.state === 'wait')
      top = box(
        'warning',
        `<p><strong>${_t('ამ მოწყობილობას დადასტურება სჭირდება')}</strong></p>
        <p>${m.approvers.length ? esc(_t('დაურეკეთ და წაუკითხეთ ეს რიცხვი: {names}', { names: m.approvers.join(', ') })) : _t('დაურეკეთ კრების მფლობელს და წაუკითხეთ ეს რიცხვი')}</p>
        ${D.num(m.me)}
        <p class="hint">${_t('რიცხვი წერილით ან Viber-ით არ გაგზავნოთ: დარეკეთ, რომ ხმა იცნონ. თუ არ გპასუხობენ, მოგვიანებით დაბრუნდით, რიცხვი არ შეიცვლება.')}</p>`
      );
    if (m.state === 'revoked') top = box('error', `<p>${_t('ამ მოწყობილობის დადასტურება გაუქმებულია. თუ ეს შეცდომაა, დაურეკეთ კრების მფლობელს.')}</p>`);
    if (m.state === 'changed' && m.keeper)
      top = box('error', `<p>${_t('Drive-ზე კრების ფაილი სხვისი გასაღებითაა შეცვლილი. თუ თავიდან არ მოგიმზადებიათ, ვიღაცის Google-ის ანგარიში შეიძლება გატეხილია. თქვენი მონაცემები ამ მოწყობილობაზეა და შეგიძლიათ დააბრუნოთ.')}</p><div class="btn-row"><button class="btn danger" data-dev="takeover">${_t('ამ მოწყობილობის მონაცემებით გაგრძელება')}</button></div>`);
    else if (m.state === 'changed' && m.first)
      top = box('warning', `<p>${_t('კრების მონაცემები დაშიფრულია, ეს მოწყობილობა კი მფლობელის გასაღებს ჯერ არ იცნობს. დაურეკეთ მფლობელს და ჰკითხეთ, გადაიყვანა თუ არა კრება მოწყობილობებზე შენახვაზე. თუ კი, მოითხოვეთ დადასტურება.')}</p><div class="btn-row"><button class="btn primary" data-dev="again">${_t('დადასტურების მოთხოვნა')}</button></div>`);
    else if (m.state === 'changed')
      top = box('error', `<p>${_t('მოწყობილობების სია სხვა გასაღებითაა შექმნილი. ჯერ დაურეკეთ მფლობელს და ჰკითხეთ, თავიდან ხომ არ მოამზადა. თუ არა, შეიძლება მისი Google-ის ანგარიში გატეხილია.')}</p><div class="btn-row">${again}</div>`);
    if (m.state === 'ok') top = box('success', `<p>${_t('ეს მოწყობილობა დადასტურებულია.')}</p>`);
    // მფლობელს ფურცლის გასაღები ამ მოწყობილობაზე არ აქვს (სხვა კომპიუტერია ან კრება სხვამ გადასცა): ან ფაილიდან
    // დააბრუნებს, ან თავიდან დაიწყებს
    const lost = m.owner && !m.keeper && m.state !== 'none' && m.keep
      ? `<details class="dev-lost" ${m.state === 'wait' ? 'open' : ''}><summary>${_t('სხვა მოწყობილობა აღარ გაქვთ?')}</summary><p>${_t('თქვენ მფლობელი ხართ, ამიტომ კრებას აღდგენის ფურცლის კოდითაც გახსნით. დარეკვა მაშინ საჭირო არ არის.')}</p>
        <div class="btn-row"><button class="btn primary" data-dev="recover">${_t('კოდით გახსნა')}</button><button class="btn" data-dev="restore">${_t('სარეზერვო ფაილის გახსნა')}</button></div></details>`
      : m.owner && !m.keeper && m.state !== 'none'
      ? `<details class="dev-lost"><summary>${_t('სხვების დადასტურება ამ მოწყობილობიდან')}</summary><p>${_t('გახსენით სარეზერვო ფაილი აღდგენის ფურცლის კოდით. თუ ფაილი ან ფურცელი აღარ გაქვთ, მოამზადეთ თავიდან; მაშინ ყველა მოწყობილობა ხელახლა უნდა დაადასტუროთ.')}</p>
        <div class="btn-row"><button class="btn" data-dev="restore">${_t('სარეზერვო ფაილის გახსნა')}</button><button class="btn danger" data-dev="setup">${_t('თავიდან მომზადება')}</button></div></details>`
      : '';
    return `${panelHead(_t('მოწყობილობები'), 'lock')}${m.secure ? '' : D.trial()}${top}${D.secure(m)}${lost}${D.list(m)}${D.backup(m)}${D.method(m)}`;
  },

  /** სად არის კრების ბოლო ასლი (დაშიფრული კრება). */
  secure(m) {
    const s = m.secure;
    if (!s || !['ok', 'viewer'].includes(m.state)) return '';
    const lines = [];
    if (secureText(s.state)) lines.push(secureText(s.state));
    if (s.state === 'current' && m.state === 'ok') {
      if (m.dirty) lines.push(_t('ამ მოწყობილობაზე არის ცვლილება, რომელიც ჯერ არ გაგზავნილა.'));
      if (s.keep) {
        lines.push(_t('Drive-ზე დევს დაშიფრული ასლი. მას მხოლოდ დადასტურებული მოწყობილობა ან აღდგენის ფურცლის კოდი ხსნის.'));
        if (s.waiting && s.waiting.length) lines.push(_t('ჯერ არ მიუღია: {names}', { names: s.waiting.join(', ') }));
      } else if (s.copy) {
        lines.push(_t('Drive-ზე დევს დაშიფრული ასლი. წაიშლება, როცა ყველა მიიღებს, ან {when}-ის მერე.', { when: fmtWhen(s.until, true) }));
        if (s.waiting && s.waiting.length) lines.push(_t('ჯერ არ მიუღია: {names}', { names: s.waiting.join(', ') }));
      } else {
        lines.push(_t('Drive-ზე ახლა კრების მონაცემები არ დევს.'));
        if (s.waiting && s.waiting.length) lines.push(_t('ჯერ არ მიუღია: {names}. მიიღებს, როცა აპს გახსნის და ის ერთ-ერთი თქვენგანიც გახსნის, ვისაც ბოლო ცვლილებები აქვს.', { names: s.waiting.join(', ') }));
        else lines.push(_t('ბოლო ცვლილებები ყველამ მიიღო.'));
      }
      if (s.old) lines.push(_t('წასაშლელია ფაილის ძველი ვერსიები: {n}. შემდეგ განახლებაზე წაიშლება.', { n: s.old }));
    }
    return `<h3>${_t('დაშიფრული შენახვა')}</h3>${lines.map((x) => `<p>${esc(x)}</p>`).join('')}
      ${m.keeper && s.state && s.state !== 'current' ? `<div class="btn-row"><button class="btn danger" data-dev="takeover">${_t('ამ მოწყობილობის მონაცემებით გაგრძელება')}</button></div>` : ''}`;
  },
  /** სად ინახება კრება: სამი არჩევანი, და რიცხვის სიგრძე. სანამ გამოცდილი არ არის, არჩევანი მხოლოდ ?secure=2-ით ჩანს. */
  method(m) {
    if (!m.keeper || m.state !== 'ok' || !(m.trial || m.secure)) return '';
    const is = !m.secure ? 'open' : m.keep ? 'keep' : 'only';
    const one = (id, title, text) => {
      const now = is === id;
      return `<div class="dev-method${now ? ' is-on' : ''}"><div><strong>${title}</strong><p class="hint">${text}</p></div>${now ? `<span class="muted small">${_t('ახლა ასეა')}</span>` : `<button class="btn sm" data-dev="${id === 'open' ? 'off' : 'on'}" data-id="${id}">${_t('გადასვლა')}</button>`}</div>`;
    };
    return `<h3>${_t('სად ინახება კრების მონაცემები')}</h3>
      ${one('open', _t('Drive-ზე, დაშიფვრის გარეშე'), _t('ახალ მოწყობილობას Google-ით შესვლა ჰყოფნის. ვინც Google-ის ანგარიშში შევა, მონაცემებსაც ნახავს.'))}
      ${one('keep', _t('Drive-ზე, დაშიფრული'), _t('Drive-ზე მუდმივად დაშიფრული ასლი დევს. ყოველ ახალ მოწყობილობას დადასტურება სჭირდება. თუ ყველა დაიკარგა, მფლობელი აღდგენის ფურცლის კოდით ხსნის.'))}
      ${one('only', _t('მხოლოდ მოწყობილობებზე'), _t('Drive-ზე დაშიფრული ასლი გადაცემამდე დევს და მერე იშლება. თუ ყველა მოწყობილობა დაიკარგა, სარეზერვო ფაილი და ფურცლის კოდი გჭირდებათ.'))}
      <h3>${_t('დადასტურების რიცხვი')}</h3>
      <label class="dev-digits">${_t('სიგრძე')} <select id="devDigits">${[6, 8, 12].map((n) => `<option value="${n}" ${n === m.digits ? 'selected' : ''}>${_t('{n} ციფრი', { n })}</option>`).join('')}</select></label>
      <p class="hint">${_t('6 და 8 ციფრი მხოლოდ მაშინ ჩნდება, როცა ორივეს აპი გახსნილი აქვს. 12 ციფრი უცვლელია და მისი წაკითხვა ნებისმიერ დროს შეიძლება.')}</p>`;
  },

  list(m) {
    const items = m.items || [];
    if (!items.length) return '';
    const group = (title, rows) => (rows.length ? `<h3>${title}</h3><ul class="dev-list">${rows.map((x) => Views.devices.row(x, m)).join('')}</ul>` : '');
    return (
      group(_t('დადასტურებას ელოდება'), items.filter((x) => x.state === 'wait' && !x.mine)) +
      group(_t('დადასტურებული'), items.filter((x) => x.state === 'ok')) +
      group(_t('გათიშული'), items.filter((x) => x.state === 'off'))
    );
  },
  row(x, m) {
    const who = m.names[x.email] || x.email;
    const by = x.state !== 'ok' ? '' : x.by === 'root' ? _t('დაადასტურა მფლობელმა') : x.by ? _t('დაადასტურა: {name}', { name: m.names[x.by] || x.by }) : '';
    const tags = [x.solo ? _t('მხოლოდ სტენდი ან ანგარიშები') : '', x.mine ? _t('ეს მოწყობილობა') : '', x.approver ? _t('სხვებსაც ადასტურებს') : ''].filter(Boolean);
    const act = !x.manage
      ? ''
      : x.state === 'ok'
        ? `<button class="btn sm danger" data-dev="revoke" data-id="${esc(x.id)}">${_t('გათიშვა')}</button>`
        : `<button class="btn sm ${x.state === 'wait' ? 'primary' : ''}" data-dev="check" data-id="${esc(x.id)}">${_t('შემოწმება')}</button>`;
    return `<li class="dev-row"><div><strong>${esc(who)}</strong> · ${esc(x.name)}${tags.length ? ` <span class="muted small">(${esc(tags.join(', '))})</span>` : ''}
      <div class="small muted">${who === x.email ? '' : `${esc(x.email)} · `}${esc(_t('დაემატა: {when}', { when: fmtWhen(x.at, true) }))}${by ? ` · ${esc(by)}` : ''}</div></div>${act}</li>`;
  },

  backup(m) {
    if (!m.keeper || !m.backup) return ''; // სხვისი გასაღებით შეცვლილ ფაილზე ასლის მდგომარეობა უცნობია
    return `<h3>${_t('სარეზერვო ფაილი')}</h3>
      <p>${m.backup.at ? esc(_t('ბოლოს შეინახეთ: {when}', { when: fmtWhen(m.backup.at, true) })) : _t('ჯერ არ შეგინახავთ.')}${m.backup.due && !m.keep ? ` <strong>${_t('დროა, ახალი შეინახოთ.')}</strong>` : ''}</p>
      <p class="hint">${_t('ფაილში კრების ყველა მონაცემია, ანგარიშებიც. იხსნება მხოლოდ აღდგენის ფურცლის კოდით. შეინახეთ კომპიუტერში ან ფლეშკაზე, ფურცლისგან ცალკე.')}</p>
      <div class="btn-row"><button class="btn primary" data-dev="backup">${ico('download')}${_t('ფაილის შენახვა')}</button><button class="btn" data-dev="restore">${ico('upload')}${_t('ფაილიდან აღდგენა')}</button></div>`;
  },

  /** დადასტურების ფანჯარა. x — სიის ელემენტი. */
  check: (x, m) => `<p>${esc(_t('დაურეკეთ ამ ადამიანს ნომერზე, რომელიც უკვე გაქვთ: {name}. ჰკითხეთ, რა რიცხვი უწერია ეკრანზე.', { name: m.names[x.email] || x.email }))}</p>
    ${m.digits === 12 ? Views.devices.num(x.id) : `${Views.devices.live(x.id, '', _t('ველოდებით მის მოწყობილობას…'))}<p class="hint">${_t('სთხოვეთ, აპი გახსნას და იმ გვერდზე დარჩეს, სადაც „დადასტურება სჭირდება“ უწერია. რიცხვი ორივესთან რამდენიმე წამში გამოჩნდება.')}</p>`}
    <p class="hint">${esc(`${x.name} · ${x.email} · ${fmtWhen(x.at, true)}`)}</p>
    ${m.keeper && !x.solo ? `<label class="check dev-approver"><input type="checkbox" id="devApprover"> <span>${_t('სხვა მოწყობილობების დადასტურებაც შეეძლოს')}</span></label>` : ''}
    <div class="form-actions"><button class="btn danger" id="devNo">${_t('არ ემთხვევა')}</button><button class="btn primary" id="devYes" disabled>${_t('ემთხვევა, დადასტურება')}</button></div>`,

  code: (code) => `<div class="dev-code">${code.split('-').map((x) => `<span>${x}</span>`).join(' ')}</div>`,
  /** მომზადება: კოდი, ბეჭდვა, ბოლო ოთხი ნიშნის შემოწმება. */
  setup: (code) => `<p>${_t('ეს კოდი დაშიფრულ კრებას და სარეზერვო ფაილს ხსნის. დაბეჭდეთ ან ხელით გადაიწერეთ და შინ შეინახეთ. აპი მას მეორედ ვეღარ გაჩვენებთ.')}</p>
    ${Views.devices.code(code)}
    <div class="btn-row"><button class="btn" type="button" id="devPrint">${ico('print')}${_t('ფურცლის ბეჭდვა')}</button></div>
    <form id="devSetup" class="form"><label>${_t('ჩაწერეთ კოდის ბოლო ოთხი ნიშანი ფურცლიდან')}<input name="last" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="4" required></label>
    <div class="form-actions"><button class="btn primary" type="submit">${_t('დასრულება')}</button></div></form>`,
  sheet: (code, name, date) => `<div class="stand-paper dev-sheet"><h1>${_t('აღდგენის ფურცელი')}</h1><p>${esc(name || '')} · ${esc(date)}</p>${Views.devices.code(code)}
    <p>${_t('ამ კოდით იხსნება კრების მონაცემები, თუ ყველა ტელეფონი და კომპიუტერი დაიკარგა.')}</p>
    <ol><li>${_t('შედით აპში მფლობელის Google-ის ანგარიშით.')}</li><li>${_t('გახსენით: პარამეტრები → ვის აქვს წვდომა → მოწყობილობები.')}</li><li>${_t('აირჩიეთ „კოდით გახსნა“ და ჩაწერეთ ეს კოდი. თუ ეს ღილაკი არ ჩანს, აირჩიეთ „სარეზერვო ფაილის გახსნა“, ფაილი და ეს კოდი.')}</li></ol>
    <p>${_t('შეინახეთ შინ, ფაილისგან ცალკე. სურათი არ გადაუღოთ და არავის გაუგზავნოთ.')}</p></div>`,

  recover: () => `<form id="devRecover" class="form"><label>${_t('კოდი აღდგენის ფურცლიდან')}<input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" required></label>
    <p class="c-overdue" id="devErr" role="alert" hidden></p>
    <div class="form-actions"><button class="btn primary" type="submit">${_t('გახსნა')}</button></div></form>`,
  restore: () => `<form id="devRestore" class="form"><label>${_t('სარეზერვო ფაილი')}<input type="file" name="file" accept=".ubnebi" required></label>
    <label>${_t('კოდი აღდგენის ფურცლიდან')}<input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" required></label>
    <p class="c-overdue" id="devErr" role="alert" hidden></p>
    <div class="form-actions"><button class="btn primary" type="submit">${_t('გახსნა')}</button></div></form>`,
};
