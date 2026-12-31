'use strict';
/* უბნების მენეჯერი — იერსახე: კრების ტერიტორია (მართვის ფანჯარა, ნაწილის ფორმა, KML ფაილები). წესები: views/common.js. */

Views.congregation = {
  /** ნაწილის ფორმა. part — არსებული ნაწილი (რედაქტირება) ან null (ახალი). */
  form: (part) => {
    const isEdit = !!part;
    return `<form id="congForm" class="form">
      <label>${_t('დასახელება')} *<input name="name" required maxlength="120" placeholder="${_t('მაგ. ოფაჩხაფუ')}" value="${esc(part ? part.name : '')}"></label>
      <label>${_t('შენიშვნა')}<input name="notes" maxlength="500" placeholder="${_t('არასავალდებულო')}" value="${esc(part ? part.notes || '' : '')}"></label>
      ${isEdit ? '' : `<p class="hint">${_t('შენახვის შემდეგ რუკაზე დახაზავთ საზღვარს: დააწკაპუნეთ წერტილების დასასმელად, დასასრულებლად კი — პირველ წერტილზე.')}</p>`}
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary">${isEdit ? ico('save') + _t('შენახვა') : ico('pen-tool') + _t('დახაზვაზე გადასვლა')}</button></div>
    </form>`;
  },

  /** მართვის ფანჯრის შიგთავსი. parts = [კრების ტერიტორიის ნაწილი { id, name, notes, source, geometry }] */
  manager: (parts) => `<p class="hint">${_t('კრების საზღვარი ნაწილებისგან შედგება. ნაწილი შეგიძლიათ რუკაზე თავად დახაზოთ, გადაასწოროთ ან KML ფაილიდან ატვირთოთ.')}</p>
      ${
        parts.length
          ? `<div class="table-wrap"><table class="table cong-table"><thead><tr><th>${_t('დასახელება')}</th><th>${_t('წყარო')}</th><th></th></tr></thead><tbody>${parts
              .map(
                (c) => `<tr>
          <td><b>${esc(c.name)}</b>${c.notes ? `<div class="small muted">${esc(c.notes)}</div>` : ''}${
            c.geometry ? '' : `<div class="small muted line">${ico('alert')}${_t('საზღვარი არ არის დახაზული')}</div>`
          }</td>
          <td class="small muted">${esc(c.source || _t('ხელით დახაზული'))}</td>
          <td class="nowrap">
            <button class="icon-btn" data-action="cong-go" data-id="${c.id}" title="${_t('რუკაზე ნახვა')}">${ico('search', '', _t('რუკაზე ნახვა'))}</button>
            <button class="icon-btn" data-action="cong-rename" data-id="${c.id}" title="${_t('დასახელების შეცვლა')}">${ico('edit', '', _t('დასახელების შეცვლა'))}</button>
            <button class="icon-btn" data-action="cong-geom" data-id="${c.id}" title="${_t('საზღვრის დახაზვა/რედაქტირება')}">${ico('pen-tool', '', _t('საზღვრის რედაქტირება'))}</button>
            <button class="icon-btn" data-action="cong-delete" data-id="${c.id}" title="${_t('ნაწილის წაშლა')}">${ico('trash', '', _t('წაშლა'))}</button>
          </td></tr>`
              )
              .join('')}</tbody></table></div>`
          : `<p class="empty">${_t('ჯერ არცერთი ნაწილი არ არის დამატებული.')}</p>`
      }
      <div class="form-actions">
        <label class="btn">${ico('upload')}${_t('KML ფაილის ატვირთვა')}<input type="file" id="congKml" accept=".kml,application/vnd.google-earth.kml+xml" hidden></label>
        <button class="btn primary" data-action="cong-add">${ico('pen-tool')}${_t('ახალი ნაწილის დახაზვა')}</button>
      </div>
      <div id="congFiles" class="cong-files"></div>`,

  /**
   * შენახული KML ფაილების სია.
   * m = { serverMode (ფაილები data/congregation/-შია და პირდაპირ ბმულით იწერება), files: [{ file, names: [სახელი] }] }
   */
  files: (m) => `<h3>${m.serverMode ? _t('ფაილები საქაღალდეში <code>data/congregation/</code>') : _t('შენახული KML ფაილები')}</h3>
    <p class="hint">${
      m.serverMode
        ? _t('აქ ჩაგდებული ნებისმიერი KML ფაილიდან შეგიძლიათ საზღვრები რუკაზე დაამატოთ.')
        : _t('ატვირთული KML ფაილები ამ მოწყობილობაზე ინახება (Drive-ზე და სარეზერვო ასლში არ გადადის) — აქედან ნებისმიერ დროს შეგიძლიათ საზღვრები რუკაზე დაამატოთ. რუკაზე დამატებული საზღვრები ყველასთან სინქრონიზდება.')
    }</p>
    <div class="table-wrap"><table class="table"><tbody>${m.files
      .map(
        (f) => `<tr>
        <td><b>${esc(f.file)}</b><div class="small muted">${f.names.length ? esc(f.names.join(', ')) : _t('საზღვარი ვერ წაიკითხა')}</div></td>
        <td class="nowrap">
          ${
            m.serverMode
              ? `<a class="btn sm" href="/congregation-kml/${encodeURIComponent(f.file)}" download title="${_t('ჩამოტვირთვა')}">${ico('download', '', _t('ჩამოტვირთვა'))}</a>`
              : `<button class="btn sm" data-action="kml-download" data-id="${esc(f.file)}" title="${_t('ჩამოტვირთვა')}">${ico('download', '', _t('ჩამოტვირთვა'))}</button>`
          }
          <button class="btn sm" data-action="cong-import" data-id="${esc(f.file)}"${f.names.length ? '' : ' disabled'}>${_t('არჩევა და დამატება')}</button>
        </td></tr>`
      )
      .join('')}</tbody></table></div>`,

  /** KML ფაილიდან საზღვრების არჩევის ფორმა. m = { names: [ფაილში მოძებნილი სახელი], existing: [უკვე დამატებული სახელი] } */
  importForm: (m) => `<form id="congImportForm" class="form">
      <p class="hint">${_t('მონიშნეთ მხოლოდ ის საზღვრები, რომლებიც კრების ტერიტორიაა. უკვე დამატებული სახელები თავიდან მოხსნილია, რომ არ გაორმაგდეს.')}</p>
      <div class="check-list">${m.names
        .map((n, i) => {
          const dup = m.existing.includes(n);
          return `<label class="check"><input type="checkbox" name="idx" value="${i}"${dup ? '' : ' checked'}>
            <span>${esc(n)}${dup ? ` <span class="small muted">— ${_t('უკვე დამატებულია')}</span>` : ''}</span></label>`;
        })
        .join('')}</div>
      <div class="form-actions"><button type="button" class="btn" data-close>${_t('გაუქმება')}</button>
        <button type="submit" class="btn primary">${_t('რუკაზე დამატება')}</button></div>
    </form>`,
};
