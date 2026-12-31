'use strict';
/* უბნების მენეჯერი — პუშ-შეტყობინებების ჩართვა: პარამეტრებში, ფანჯარაში და მოკლე სტრიქონი დაფაზე. */
Views.push = {
  topicLabel: (t) => ({ schedules: _t('ცხრილი დამტკიცდა'), reports: _t('ჯგუფის ანგარიში გამოიგზავნა'), paper: _t('უბნების მოძრაობა ჟურნალში გადასატანია (კვირაში ერთხელ)') })[t],

  /** m = { state, owner, topics: [{ id, on }] }; state: 'on' | 'off' | 'ios' | 'unsupported' | 'denied' | 'offline' | 'owner' */
  body: (m) => {
    const note = (t) => `<p class="hint">${t}</p>`;
    if (m.state === 'ios')
      return `<p>${_t('iPhone-სა და iPad-ზე შეტყობინებები მხოლოდ მთავარ ეკრანზე დამატებულ პროგრამაში მუშაობს (iOS 16.4 ან უფრო ახალი):')}</p>
        <ol><li>${_t('Safari-ში დააჭირეთ გაზიარების ღილაკს')}</li><li>${_t('აირჩიეთ „მთავარ ეკრანზე დამატება“ (Add to Home Screen)')}</li><li>${_t('გახსენით პროგრამა ახალი ხატულიდან და შეტყობინებები აქ ჩართეთ')}</li></ol>`;
    if (m.state === 'unsupported') return note(_t('ეს ბრაუზერი დახურული პროგრამის შეტყობინებებს ვერ იღებს.'));
    if (m.state === 'denied') return note(_t('შეტყობინებები ამ საიტისთვის დაბლოკილია. ჩართეთ ბრაუზერის ან ტელეფონის პარამეტრებში და პროგრამა თავიდან გახსენით.'));
    if (m.state === 'offline') return note(_t('ჩასართავად ჯერ დაუკავშირდით კრებას Google Drive-ზე.'));
    if (m.state === 'owner') return note(_t('ჯერ კრების მფლობელმა უნდა ჩართოს შეტყობინებები თავისთან. მერე აქაც გამოჩნდება ღილაკი.'));
    const on = m.state === 'on';
    return `<p>${_t('შეტყობინება მოვა მაშინაც, როცა პროგრამა დახურულია. აირჩიეთ, რაზე:')}</p>
      <div class="check-list">${m.topics.map((t) => `<label class="check"><input type="checkbox" data-push-topic="${esc(t.id)}" ${t.on ? 'checked' : ''}> ${Views.push.topicLabel(t.id)}</label>`).join('')}</div>
      ${m.first ? note(_t('პირველი ჩართვა მთელ კრებას უხსნის ამ შესაძლებლობას. სხვები თავიანთ მოწყობილობაზე თვითონ ჩართავენ.')) : ''}
      ${note(_t('შეტყობინებაში სახელები და რიცხვები არ წერია. არჩევანი მხოლოდ ამ მოწყობილობაზე მოქმედებს.'))}
      <div class="btn-row"><button type="button" class="btn${on ? '' : ' primary'}" data-action="${on ? 'push-off' : 'push-on'}">${ico('bell')}${on ? _t('ამ მოწყობილობაზე გამორთვა') : _t('შეტყობინებების ჩართვა')}</button></div>`;
  },

  /** დაფის სტრიქონი. m = { on, close } */
  hint: (m) => `<div class="notification notification--info" id="pushHint">${ico('bell')}<div class="notification__body">
      <p>${m.on ? _t('შეტყობინებები ამ მოწყობილობაზე ჩართულია.') : _t('გაიგეთ მაშინვე, როცა ცხრილი დამტკიცდება, პროგრამის გახსნის გარეშე.')}</p>
      <div class="btn-row"><button type="button" class="btn sm" data-action="push-setup">${m.on ? _t('შეცვლა') : _t('შეტყობინებების ჩართვა')}</button>
      ${m.close ? `<button type="button" class="btn sm" data-action="push-later">${_t('არა, გმადლობთ')}</button>` : ''}</div></div></div>`,
};
