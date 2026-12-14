'use strict';
/* უბნების მენეჯერი — იერსახე: რუკის შენიშვნები (ნიშნული, ამომხტარი ფანჯარა, ფორმა). წესები: views/common.js. */

Views.notes = {
  /** რუკის ნიშნულის შიგთავსი. m = { type, resolved, icon (სახეობის იკონი) } */
  pin: (m) => `<span class="${'note-pin ' + m.type + (m.resolved ? ' done' : '')}">${ico(m.resolved ? 'check' : m.icon)}</span>`,

  /**
   * შენიშვნის ამომხტარი ფანჯარა.
   * m = { note, kind: { icon, label }, territory (უბანი, რომელსაც ეხება, ან null) }
   */
  popup: (m) => {
    const n = m.note;
    const kind = m.kind;
    const t = m.territory;
    return `<div class="popup">
    <div class="popup-head">
      <span class="note-badge ${n.type}">${ico(kind.icon)}${kind.label}</span>
      ${n.resolvedAt ? `<span class="note-badge done">${ico('check')}${_t('მოგვარებული')}</span>` : ''}
    </div>
    <div class="popup-line note-text">${esc(n.text)}</div>
    <div class="popup-line muted small">${fmtDate(String(n.createdAt).slice(0, 10))}${
      t ? ' · <a href="#" data-action="terr-show" data-id="' + t.id + '">' + esc(terrTitle(t)) + '</a>' : ''
    }</div>
    <div class="btn-row">
      ${
        t
          ? `<button class="btn sm" data-action="terr-geom" data-id="${t.id}" title="${_t('ამ უბნის საზღვრის შესწორება')}">${ico('pen-tool')}${_t('საზღვრის შესწორება')}</button>`
          : ''
      }
      ${
        n.type === 'issue'
          ? `<button class="btn sm ${n.resolvedAt ? '' : 'primary'}" data-action="note-resolve" data-id="${n.id}">${
              n.resolvedAt ? ico('return') + _t('დაუბრუნე') : ico('check') + _t('გასწორდა')
            }</button>`
          : ''
      }
      <button class="btn sm" data-action="note-edit" data-id="${n.id}" title="${_t('ტექსტის შეცვლა')}">${ico('edit', '', _t('ტექსტის შეცვლა'))}</button>
      <button class="btn sm" data-action="note-move" data-id="${n.id}" title="${_t('ადგილის შეცვლა')}">${ico('move', '', _t('ადგილის შეცვლა'))}</button>
      <button class="btn sm danger" data-action="note-delete" data-id="${n.id}" title="${_t('წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button>
    </div>
  </div>`;
  },

  /**
   * ახალი/არსებული შენიშვნის ფორმა.
   * m = { note (ან null), kindKey (მონიშნული სახეობა), kinds: [{ key, icon, label }], territories: [უბანი],
   *       territory (უბანი, რომელშიც წერტილია, ან null), lat, lng }
   */
  form: (m) => {
    const note = m.note;
    const t = m.territory;
    return `<form id="noteForm" class="form">
      <div class="note-pick">
        ${m.kinds
          .map(
            (k) =>
              `<label class="note-opt ${k.key}"><input type="radio" name="type" value="${k.key}" ${
                k.key === m.kindKey ? 'checked' : ''
              }><span class="note-pin ${k.key}">${ico(k.icon)}</span> ${k.label}</label>`
          )
          .join('')}
      </div>
      <label>${_t('ტექსტი')} *<textarea name="text" rows="4" required placeholder="${_t('მაგ. საზღვარი აქ ქუჩის მეორე მხარეს უნდა გადიოდეს · ეს კორპუსი №12-ს ეკუთვნის · ეს ეზო არცერთ უბანში არ არის')}">${esc(
        note ? note.text : ''
      )}</textarea></label>
      <label>${_t('რომელ უბანს ეხება')}<select name="territoryId">
        <option value="">${_t('— არცერთს —')}</option>
        ${m.territories
          .map(
            (x) =>
              `<option value="${x.id}" ${x.id === (t ? t.id : '') ? 'selected' : ''}>${esc(terrTitle(x))}</option>`
          )
          .join('')}
      </select></label>
      <p class="hint line">${ico('pin')}${t ? _t('დაფიქსირდა უბანში {title}', { title: esc(terrTitle(t)) }) : _t('წერტილი უბნის გარეთაა')} · ${m.lat.toFixed(
        5
      )}, ${m.lng.toFixed(5)}</p>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button><button type="submit" class="btn primary">${_t('შენახვა')}</button></div>
    </form>`;
  },
};
