'use strict';
/* უბნების მენეჯერი — იერსახე: საწყისი ეკრანი (შესვლა, კრების არჩევა/შექმნა, მოწვევა) და დემო ზოლი. წესები: views/common.js. */

/**
 * საწყისი ეკრანის შიგთავსი (#welcome).
 * m = {
 *   step: 'busy' | 'login' | 'invite' | 'loading' | 'list',
 *   busyText,                       — 'busy': რა ხდება
 *   invite: { name } | null,        — 'login' / 'invite': მოლოდინში მყოფი მოწვევა
 *   email,                          — შესული ანგარიში
 *   list: [{ id, name, owners: [{ emailAddress }] }],  — 'list': ამ ანგარიშის კრებები
 *   eldersHref,                     — უხუცესების პრეზენტაციის ბმული ამ ენაზე
 *   app, build                      — ვერსია ქვედა ხაზისთვის (APP, UBNEBI_VERSION)
 *   inApp                           — გვერდი სხვა პროგრამის (Messenger…) შიგნითაა: Google-ით შესვლა იქ არ მუშაობს
 * }
 */
Views.welcome = (m) => {
  const brand = `<div class="welcome__brand">${ico('map')}</div><h1 class="welcome__title">${_t('უბნების მენეჯერი')}</h1>`;
  const who = () =>
    `<p class="welcome__who">${_t('შესული ხართ როგორც {email}', { email: `<b>${esc(m.email || '')}</b>` })} · <button class="link-btn" id="wcSwitch">${_t('სხვა ანგარიში')}</button></p>`;
  let body;
  if (m.step === 'busy') {
    body = `${brand}<p class="welcome__lead"><span class="spinner"></span>${esc(m.busyText)}</p>`;
  } else if (m.step === 'login') {
    const inv = m.invite;
    body = `${brand}
      <p class="welcome__lead">${inv && inv.kind === 'reports' ? _t('თქვენ მოგიწვიეს მსახურების ანგარიშების შესავსებად{name}. შედით Google-ით იმ ანგარიშით, რომელზეც მოწვევა მოვიდა.', { name: inv.name ? ` (<b>${esc(inv.name)}</b>)` : '' }) : inv && inv.kind === 'stand' ? _t('თქვენ მოგიწვიეს სტენდის ცხრილის შესავსებად{name}. შედით Google-ით იმ ანგარიშით, რომელზეც მოწვევა მოვიდა.', { name: inv.name ? ` (<b>${esc(inv.name)}</b>)` : '' }) : inv ? (inv.name ? _t('თქვენ მოგიწვიეს კრებაში {name}. შედით Google-ით იმ ანგარიშით, რომელზეც მოწვევა მოვიდა.', { name: `<b>${esc(inv.name)}</b>` }) : _t('თქვენ მოგიწვიეს კრებაში. შედით Google-ით იმ ანგარიშით, რომელზეც მოწვევა მოვიდა.')) : _t('კრების უბნები, წევრები და ბარათები ერთ ადგილას.')}</p>
      ${m.inApp ? `<section class="welcome__card welcome__invite" id="wcInApp">
        <h2>${ico('alert')}${_t('გახსენით ჩვეულებრივ ბრაუზერში')}</h2>
        <p>${_t('ბმული სხვა პროგრამის (Messenger, Facebook, Viber…) შიგნით გაიხსნა. Google ასეთ ფანჯარაში შესვლას არ უშვებს. დააჭირეთ მენიუს (⋮ ან ···) და აირჩიეთ „ბრაუზერში გახსნა“, ან დააკოპირეთ ბმული და ჩასვით Chrome-ში ან Safari-ში.')}</p>
        <button class="btn" id="wcCopyLink">${ico('copy')}${_t('ბმულის კოპირება')}</button>
      </section>` : ''}
      <button class="btn btn-google lg" id="wcLogin">${googleG()}${_t('შესვლა Google-ით')}</button>
      <p class="welcome__note">${_t('კრების მონაცემები მფლობელის Google Drive-ზე ინახება. შედით იმ ანგარიშით, რომლითაც კრება შექმენით ან მოწვევა მიიღეთ.')}</p>
      <p class="welcome__alt"><button class="link-btn" id="wcLocal">${_t('სადემონსტრაციო ვერსიის ნახვა')}</button> — ${_t('გამოგონილი მონაცემებით, ანგარიშის გარეშე; ამ მოწყობილობაზე არაფერი რჩება')}</p>
      ${Views.welcomeInfo(m.eldersHref)}`;
  } else if (m.step === 'noaccess' && m.noAccess && m.noAccess.reports) {
    body = `${brand}
      <section class="welcome__card welcome__invite">
        <h2>${ico('alert')}${_t('ანგარიშები ამ ანგარიშით ვერ გაიხსნა')}</h2>
        <p>${_t('შესული ხართ როგორც {email}. ანგარიშების ფაილები ამ ანგარიშს არ უჩანს ან ფანჯარაში არ მონიშნეთ.', { email: `<b>${esc(m.email || '')}</b>` })}</p>
        <p>${_t('ყველაზე ხშირი მიზეზი: მოწვევა სხვა Gmail-ზე მოგივიდათ. იპოვეთ Google Drive-ის წერილი მოწვევით და შედით იმ მისამართით, რომელზეც ის მოვიდა.')}</p>
        <button class="btn btn-google lg" id="wcOtherAccount">${googleG()}${_t('სხვა ანგარიშით შესვლა')}</button>
        <button class="btn" id="wcRetry">${_t('თავიდან ცდა')}</button>
        <button class="link-btn" id="wcIgnore">${_t('ეს მოწვევა არ მინდა')}</button>
      </section>`;
  } else if (m.step === 'invite' && m.invite.kind === 'reports') {
    const inv = m.invite;
    body = `${brand}
      <section class="welcome__card welcome__invite">
        <h2>${ico('clock')}${_t('მსახურების ანგარიშები')}${inv.name ? `: ${esc(inv.name)}` : ''}</h2>
        <p>${_t('თუ Google-ის ფანჯარა გაიხსნა, <b>მონიშნეთ ყველა ფაილი reports…</b> და დააჭირეთ „Select“. ამ მოწყობილობაზე მხოლოდ ანგარიშები გამოჩნდება: ჯგუფები, მაუწყებლების სახელები და თვიური ანგარიშები.')}</p>
        <button class="btn primary lg" id="wcAccept">${ico('check')}${_t('ანგარიშების გახსნა')}</button>
        <button class="link-btn" id="wcIgnore">${_t('ეს მოწვევა არ მინდა')}</button>
      </section>
      ${who()}`;
  } else if (m.step === 'noaccess' && m.noAccess && m.noAccess.stand) {
    body = `${brand}
      <section class="welcome__card welcome__invite">
        <h2>${ico('alert')}${_t('სტენდის ცხრილი ამ ანგარიშით ვერ გაიხსნა')}</h2>
        <p>${_t('შესული ხართ როგორც {email}. ცხრილის ფაილი ამ ანგარიშს არ უჩანს ან ფანჯარაში არ მონიშნეთ.', { email: `<b>${esc(m.email || '')}</b>` })}</p>
        <p>${_t('ყველაზე ხშირი მიზეზი: მოწვევა სხვა Gmail-ზე მოგივიდათ. იპოვეთ Google Drive-ის წერილი მოწვევით და შედით იმ მისამართით, რომელზეც ის მოვიდა.')}</p>
        <button class="btn btn-google lg" id="wcOtherAccount">${googleG()}${_t('სხვა ანგარიშით შესვლა')}</button>
        <button class="btn" id="wcRetry">${_t('თავიდან ცდა')}</button>
        <button class="link-btn" id="wcIgnore">${_t('ეს მოწვევა არ მინდა')}</button>
      </section>`;
  } else if (m.step === 'invite' && m.invite.kind === 'stand') {
    const inv = m.invite;
    body = `${brand}
      <section class="welcome__card welcome__invite">
        <h2>${ico('stand')}${_t('სტენდის ცხრილი')}${inv.name ? `: ${esc(inv.name)}` : ''}</h2>
        <p>${_t('თუ Google-ის ფანჯარა გაიხსნა, <b>მონიშნეთ ფაილი stand.json</b> და დააჭირეთ „Select“. ამ მოწყობილობაზე მხოლოდ სტენდის ცხრილი გამოჩნდება: მაუწყებლების სახელები და ტელეფონები, ადგილები და ცვლები.')}</p>
        <button class="btn primary lg" id="wcAccept">${ico('check')}${_t('ცხრილის გახსნა')}</button>
        <button class="link-btn" id="wcIgnore">${_t('ეს მოწვევა არ მინდა')}</button>
      </section>
      ${who()}`;
  } else if (m.step === 'noaccess') {
    const n = m.noAccess && m.noAccess.name;
    body = `${brand}
      <section class="welcome__card welcome__invite">
        <h2>${ico('alert')}${n ? _t('კრება „{name}“ ამ ანგარიშით ვერ გაიხსნა', { name: esc(n) }) : _t('კრება ამ ანგარიშით ვერ გაიხსნა')}</h2>
        <p>${_t('შესული ხართ როგორც {email}. კრების საქაღალდე ამ ანგარიშს არ უჩანს ან ფანჯარაში არ აირჩიეთ.', { email: `<b>${esc(m.email || '')}</b>` })}</p>
        <p>${_t('ყველაზე ხშირი მიზეზი: მოწვევა სხვა Gmail-ზე მოგივიდათ. იპოვეთ Google Drive-ის წერილი მოწვევით და შედით იმ მისამართით, რომელზეც ის მოვიდა. თუ ასეთი წერილი არ გაქვთ, სთხოვეთ კრების მფლობელს, თქვენი მისამართი შეამოწმოს.')}</p>
        <button class="btn btn-google lg" id="wcOtherAccount">${googleG()}${_t('სხვა ანგარიშით შესვლა')}</button>
        <button class="btn" id="wcRetry">${_t('თავიდან ცდა')}</button>
        ${m.invite ? `<button class="link-btn" id="wcIgnore">${_t('ეს მოწვევა არ მინდა')}</button>` : ''}
      </section>`;
  } else if (m.step === 'invite') {
    const inv = m.invite;
    body = `${brand}
      <section class="welcome__card welcome__invite">
        <h2>${ico('mail')}${_t('მოწვევა კრებაში')}${inv.name ? `: ${esc(inv.name)}` : ''}</h2>
        <p>${_t('გაიხსნება Google-ის ფანჯარა კრების საქაღალდით და ორი ფაილით. <b>მონიშნეთ სამივე</b> და დააჭირეთ „Select“ — პროგრამა კრების მონაცემებს ჩამოიტანს.')}</p>
        <button class="btn primary lg" id="wcAccept">${ico('check')}${_t('მოწვევის მიღება')}</button>
        <button class="link-btn" id="wcIgnore">${_t('ეს მოწვევა არ მინდა')}</button>
      </section>
      ${who()}`;
  } else if (m.step === 'loading') {
    body = `${brand}<p class="welcome__lead"><span class="spinner"></span>${_t('ვეძებთ თქვენს კრებებს…')}</p>${who()}`;
  } else {
    const list = m.list.length
      ? `<h2 class="welcome__h2">${_t('თქვენი კრებები')}</h2>
        <ul class="link-block welcome__list">${m.list
          .map(
            (f) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(f.name)}</b>
              <div class="link-block__meta">${esc((f.owners || []).map((o) => o.emailAddress).join(', '))}</div></div>
              <div class="link-block__side"><button class="btn primary" data-wc-open="${esc(f.id)}">${_t('გახსნა')}</button></div></li>`
          )
          .join('')}</ul>
        <h2 class="welcome__h2">${_t('ან')}</h2>`
      : `<p class="welcome__lead">${_t('ამ ანგარიშით ({email}) კრება ჯერ არ მოიძებნა. რას აპირებთ?', { email: `<b>${esc(m.email || '')}</b>` })}</p>
        <p class="welcome__note">${_t('თუ თქვენი კრება პროგრამას უკვე იყენებს, ახალს ნუ შექმნით: შესაძლოა სხვა Gmail-ით უნდა შეხვიდეთ (ქვემოთ „სხვა ანგარიში“), ან სთხოვეთ მფლობელს მოწვევა.')}</p>`;
    body = `${brand}${list}
      <div class="welcome__cards">
        <section class="welcome__card">
          <h2>${ico('mail')}${_t('მოწვევა მივიღე')}</h2>
          <p>${_t('კრების მფლობელმა Google Drive-ით გაგიზიარათ საქაღალდე „უბნები — …“. აირჩიეთ ის და პროგრამა კრების მონაცემებს ჩამოიტანს.')}</p>
          <button class="btn primary" id="wcJoin">${ico('folder')}${_t('საქაღალდის არჩევა')}</button>
          <p class="small muted">${_t('საქაღალდე არ ჩანს? მოწვევა შესაძლოა სხვა Gmail-ზე მოგივიდათ.')}</p>
        </section>
        <section class="welcome__card">
          <h2>${ico('plus')}${_t('ახალი კრების შექმნა')}</h2>
          <p>${_t('კრებისთვის სისტემას პირველად აწყობთ. საქაღალდე თქვენს Google Drive-ში შეიქმნება, მერე სხვებს მოიწვევთ.')}</p>
          <form id="wcCreate" class="form">
            <label>${_t('კრების დასახელება')}<input name="name" required placeholder="${_t('მაგ. ზუგდიდი სამხრეთი')}"></label>
            <button class="btn primary" type="submit">${_t('შექმნა')}</button>
          </form>
        </section>
      </div>
      ${who()}`;
  }
  // შეუსვლელს სრული ბლოკი უკვე აქვს (welcomeInfo); დანარჩენ ნაბიჯებზე — მოკლე ბმულები
  const about = m.step === 'login' ? '' : `<p class="welcome__about"><a href="about.html">${_t('პროგრამის შესახებ')}</a> · <a href="about.html#data">${_t('რა ინფორმაცია ინახება')}</a> · <a href="about.html#privacy">${_t('კონფიდენციალურობა')}</a></p>`;
  const langPick = `<p class="welcome__lang" style="margin-top:16px;text-align:center">${ico('globe')} <label>${_t('ენა')} ${I18N.langSelect('wcLang')}</label></p>${m.app && m.app.version ? `<p class="welcome__ver muted small" style="text-align:center">${_t('უბნების მენეჯერი')}${appVersionHtml(m.app, m.build)}</p>` : ''}`;
  // რამე არ გამოდის — ტექნიკური ინფორმაცია მფლობელისთვის (შესვლამდეც)
  const diag = `<p class="welcome__diag muted small" style="text-align:center"><button class="link-btn" id="wcDiag">${_t('ტექნიკური ინფორმაცია')}</button></p>`;
  return `<div class="welcome__inner">${body}${about}${langPick}${diag}</div>`;
};

/** საწყის ეკრანზე, შესვლამდე: რა არის პროგრამა, სად ინახება მონაცემები, ბმულები about.html-ზე. */
Views.welcomeInfo = (eldersHref) => {
  const fact = (icon, title, text) => `<li>${ico(icon)}<span><b>${title}</b> — ${text}</span></li>`;
  return `<section class="welcome__info" aria-labelledby="wcInfoTitle">
      <h2 id="wcInfoTitle" class="welcome__h2">${_t('რა არის ეს პროგრამა?')}</h2>
      <ul class="welcome__facts">
        ${fact('check-circle', _t('უფასო და არაოფიციალური'), _t('შექმნა მოხალისემ უბნების აღრიცხვის გასამარტივებლად; jw.org-თან დაკავშირებული არ არის.'))}
        ${fact('cloud', _t('მონაცემები კრებისაა'), _t('ინახება კრების მფლობელის Google Drive-ზე და თქვენს მოწყობილობაზე — არა ჩვენს სერვერზე. ავტორი მათ ვერ ხედავს.'))}
        ${fact('lock', _t('Drive-ზე მხოლოდ საკუთარ ფაილებს ხედავს'), _t('პროგრამა თქვენს სხვა ფაილებს ვერ კითხულობს; წვდომის მოხსნა ნებისმიერ დროს შეგიძლიათ.'))}
        ${fact('users', _t('მხოლოდ მოწვეულები'), _t('კრების მონაცემებს ხედავენ ის ძმები, ვინც მფლობელმა მოიწვია — რედაქტორად ან მხოლოდ სანახავად.'))}
      </ul>
      <nav class="welcome__links" aria-label="${_t('პროექტის შესახებ')}">
        <a class="btn primary" href="features.html">${ico('sparkles')}${_t('შესაძლებლობები')}</a>
        <a class="btn" href="about.html">${ico('info')}${_t('პროგრამის შესახებ')}</a>
        <a class="btn" href="about.html#data">${ico('doc')}${_t('რა ინფორმაცია ინახება')}</a>
        <a class="btn" href="about.html#privacy">${ico('lock')}${_t('კონფიდენციალურობა')}</a>
        <a class="btn" href="about.html#faq">${ico('list')}${_t('ხშირი კითხვები')}</a>
        <a class="btn" href="${eldersHref}">${ico('users')}${_t('პრეზენტაცია')}</a>
      </nav>
    </section>`;
};

/** დემო რეჟიმის ზოლის შიგთავსი (#demoBar). */
Views.demoBar = () => `${ico('info')}<span>${_t('სადემონსტრაციო ვერსია: სახელები და ნომრები გამოგონილია, ცვლილებები არსად იგზავნება და გასვლისას იშლება.')}</span>
    <button class="btn sm" id="demoExit">${_t('დემოდან გასვლა')}</button>`;
