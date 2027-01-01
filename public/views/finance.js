'use strict';
/* უბნების მენეჯერი — იერსახე: ფინანსების ყოველთვიური განცხადება (S-30). წესები: views/common.js; model-ს app/finance.js ადგენს. */

Views.finance = {
  /**
   * გვერდი. m = { canEdit, step (დამტკიცება — schedStep), warn (ნაშთი არ ემთხვევა — ტექსტი),
   *   cur: { id, label, has, parts (finance.parts), when, announced (თარიღი ტექსტად), late } — არჩეული თვე,
   *   months: [{ id, label, income, expense, balance, announced, on }] ახლიდან ძველისკენ }
   */
  page: (m) => {
    const c = m.cur;
    const head = m.canEdit ? `<button class="btn" data-action="fin-add">${ico('plus')}${_t('სხვა თვე')}</button>` : '';
    const status = c.announced
      ? `<p class="fin-when"><b class="sd-ok">${ico('check-circle')} ${_t('გამოცხადდა')}</b> · ${esc(c.announced)}</p>`
      : `<p class="fin-when${c.late ? ' fin-warn' : ''}">${ico(c.late ? 'alert' : 'calendar')} ${_t('წასაკითხია შუაკვირის შეხვედრაზე')}: <b>${esc(c.when)}</b></p>`;
    const card = c.has
      ? `<section class="panel fin-card">
          <h2>${esc(c.label)}</h2>
          ${status}
          ${Views.finance.step(m.step)}
          ${m.warn ? `<p class="fin-when fin-warn">${ico('alert')} ${esc(m.warn)}</p>` : ''}
          <div class="fin-sheet" id="finText">${Views.finance.paper({ parts: c.parts })}</div>
          <div class="btn-row">
            ${m.canEdit && !c.announced ? `<button class="btn${m.step && m.step.state !== 'ok' ? '' : ' primary'}" data-action="fin-done" data-id="${c.id}">${ico('check')}${_t('გამოცხადდა')}</button>` : ''}
            <button class="btn" data-action="fin-copy" data-id="${c.id}" title="${_t('ფურცელი სურათად კოპირდება')}">${ico('copy')}${_t('კოპირება')}</button>
            <button class="btn" data-action="fin-print" data-id="${c.id}">${ico('print')}${_t('ბეჭდვა')}</button>
            ${m.canEdit ? `<button class="btn" data-action="fin-edit" data-id="${c.id}">${ico('edit')}${_t('შესწორება')}</button>` : ''}
            ${m.canEdit && c.announced ? `<button class="btn" data-action="fin-undone" data-id="${c.id}">${ico('undo')}${_t('ჯერ არ გამოცხადებულა')}</button>` : ''}
          </div>
        </section>`
      : `<section class="panel fin-card">
          <h2>${esc(c.label)}</h2>
          ${status}
          <p>${m.canEdit ? _t('ჩაწერეთ სამი რიცხვი ყოველთვიური ანგარიშიდან და განცხადების ტექსტი თვითონ შედგება.') : _t('რიცხვები ჯერ არ ჩაწერილა.')}</p>
          ${m.canEdit ? `<div class="btn-row"><button class="btn primary" data-action="fin-edit" data-id="${c.id}">${ico('edit')}${_t('რიცხვების ჩაწერა')}</button></div>` : ''}
        </section>`;
    const list = m.months.length
      ? `<section class="fin-list"><h2>${_t('თვეები')}</h2>${m.months
          .map(
            (x) => `<button class="fin-row" data-action="fin-open" data-id="${x.id}"${x.on ? ' aria-current="true"' : ''}>
              <span class="fin-row__name"><b>${esc(x.label)}</b><small>${x.announced ? `${_t('გამოცხადდა')} · ${esc(x.announced)}` : _t('გამოუცხადებელია')}</small></span>
              <span><small>${_t('შემოვიდა')}</small>${esc(x.income)}</span><span><small>${_t('გავიდა')}</small>${esc(x.expense)}</span><span><small>${_t('დარჩა')}</small>${esc(x.balance)}</span>
            </button>`
          )
          .join('')}</section>`
      : '';
    return `<div class="fin">${pageHead(_t('ფინანსები'), _t('ყოველთვიური განცხადება კრებისთვის'), head)}${card}${list}</div>`;
  },

  /** დამტკიცება: მერე „ცხრილებსა“ და ყველას დაფაზე ჩანს. s — schedStep('finance') */
  step: (s) => {
    if (!s) return '';
    const ok = s.state === 'ok';
    const text = ok ? `<b class="sd-ok">${ico('check-circle')} ${_t('დამტკიცებულია')}</b>` : `<b>${s.state === 'changed' ? _t('შეიცვალა დამტკიცების შემდეგ') : _t('დამტკიცებული არ არის')}</b>`;
    const small = ok
      ? [esc(s.by), s.seeId ? `<button class="link-btn" data-action="sched-open" data-id="${esc(s.seeId)}">${_t('ცხრილებში ნახვა')}</button>` : '', `<button class="link-btn" data-action="appr-del" data-id="${esc(s.id)}">${_t('დამტკიცების გაუქმება')}</button>`].filter(Boolean).join(' · ')
      : s.state === 'changed' ? _t('სხვებს ჯერ ძველი უჩანთ.') : _t('დამტკიცების შემდეგ ყველას „ცხრილებსა“ და დაფაზე გამოუჩნდება.');
    return `<div class="sd-next no-print" data-appr="${s.state}"><p>${text}<small>${small}</small></p>${ok ? '' : `<button class="btn primary" data-action="appr-put" data-id="finance">${ico('check')}${s.state === 'changed' ? _t('განახლება') : _t('დამტკიცება')}</button>`}</div>`;
  },

  text: (parts) => parts.map((p) => (p.b ? `<b>${esc(p.t)}</b>` : esc(p.t))).join(''),

  /** ფორმა. f = { months: [{ id, label }] (ასარჩევი) | null, label, income, expense, balance (ტექსტად), canDelete } */
  form: (f) => {
    const field = (name, label, value, id) =>
      `<label>${label}&nbsp;*<input type="text" name="${name}" id="${id}" inputmode="decimal" autocomplete="off" required placeholder="0.00" value="${esc(value)}"></label>`;
    return `<form id="finForm" class="form">
      ${f.months ? `<label>${_t('თვე')}<select name="start">${f.months.map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('')}</select></label>` : ''}
      <p class="hint">${_t('გადმოწერეთ ყოველთვიური ანგარიშიდან, ლარებში.')}</p>
      ${field('income', _t('ჯამში შემოვიდა'), f.income, 'finIncome')}
      ${field('expense', _t('კრების გასავალი'), f.expense, 'finExpense')}
      ${field('balance', _t('თვის ბოლოს დარჩა'), f.balance, 'finBalance')}
      <p class="hint" id="finCheck" role="status"></p>
      <div class="form-actions">${f.canDelete ? `<button type="button" class="btn danger" id="finDelete">${_t('წაშლა')}</button>` : ''}<button class="btn primary">${_t('შენახვა')}</button></div>
    </form>`;
  },

  /** S-30 ბლანკი სიტყვასიტყვით: გვერდზეც ეს ჩანს და იბეჭდებაც ეს. სათაურები ქართულად მთავრულითაა (ტექსტშივე, რომ სურათშიც ასე გადაიხატოს), სხვა ენაზე — როგორც ბლანკზე. p = { parts } */
  paper: (p, up = (s) => (I18N.lang === 'ka' ? s.toUpperCase() : s)) => `<div class="stand-paper fin-paper">
      <h1>${up(_t('„კრების ფინანსების ყოველთვიურ ანგარიშთან“ დაკავშირებული განცხადება (S-30)'))}</h1>
      <p class="fin-note"><b>${_t('მითითებები:')}</b> ${_t('ეს განცხადება კრებაში უნდა წაიკითხოთ ყოველი თვის მეორე შუაკვირის შეხვედრაზე. თუ ვერ ხერხდება ამ განცხადების გაკეთება (მაგალითად, თუ კრებას აქვს სარაიონო ან რეგიონული კონგრესი), მისი გაკეთება შეგიძლიათ მომდევნო კვირაში. განცხადების გაკეთების შემდეგ, ამ ანგარიშის პირველი გვერდი უნდა გააკრათ საინფორმაციო დაფაზე.')}</p>
      <h2>${up(_t('კრებაში გასაკეთებელი განცხადება:'))}</h2>
      <p class="fin-say">${Views.finance.text(p.parts)}</p>
    </div>`,
};
