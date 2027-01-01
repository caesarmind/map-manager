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
 *   lang                            — ენა ეკრანის სურათებისთვის (site/<ენა>-*.jpg)
 *   inApp                           — გვერდი სხვა პროგრამის (Messenger…) შიგნითაა: Google-ით შესვლა იქ არ მუშაობს
 * }
 */
Views.welcome = (m) => {
  // მოწვევის გარეშე მოსულს საიტის მთავარი გვერდი ხვდება; მოწვეულს პირდაპირ შესვლის მოკლე ეკრანი
  if (m.step === 'login' && !m.invite) return Views.home(m);
  const brand = `<div class="welcome__brand">${ico('logo')}</div><h1 class="welcome__title">${_t('კრების მენეჯერი')}</h1>`;
  const who = () =>
    `<p class="welcome__who">${_t('შესული ხართ როგორც {email}', { email: `<b>${esc(m.email || '')}</b>` })} · <button class="link-btn" id="wcSwitch">${_t('სხვა ანგარიში')}</button></p>`;
  let body;
  if (m.step === 'busy') {
    body = `${brand}<p class="welcome__lead welcome__lead--busy"><span class="spinner"></span>${esc(m.busyText)}</p>${m.picking ? `<p class="hint" id="wcPicking">${_t('არჩეულია: {done}. დარჩა {n}, ფანჯარაში მხოლოდ ისინი ჩანს.', { done: `<b>${esc(m.picking.done.join(', '))}</b>`, n: m.picking.left })}</p>` : ''}`;
  } else if (m.step === 'lost') {
    const l = m.lost;
    body = `<section class="welcome__card welcome__invite welcome__lost">
        <h2>${ico('lock')}${_t('კრებაზე წვდომა აღარ გაქვთ')}</h2>
        <p>${_t('შესული ხართ როგორც {email}. ეს ანგარიში კრების მონაცემებს ვეღარ ხსნის, ამიტომ ისინი აქ დამალულია.', { email: `<b>${esc(l.email)}</b>` })}</p>
        ${l.dirty && l.pending ? `<p class="notification notification--warning" id="lostPending"><span><b>${_t('გაუგზავნელი ცვლილება: {n}.', { n: l.pending })}</b> ${_t('თუ მოწყობილობიდან წაშლით, დაიკარგება.')}</span></p>` : ''}
        <p>${_t('თუ კრებაში სხვა Gmail-ით იყავით, შედით იმით. თუ წვდომა შეცდომით მოგეხსნათ, მიმართეთ კრების პასუხისმგებელს.')}</p>
        <button class="btn btn-google lg" id="lostOther">${googleG()}${_t('სხვა ანგარიშით შესვლა')}</button>
        <button class="btn" id="lostRetry">${ico('refresh')}${_t('თავიდან შემოწმება')}</button>
        <button class="btn danger" id="lostWipe">${ico('trash')}${_t('ამ მოწყობილობიდან წაშლა')}</button>
      </section>`;
  } else if (m.step === 'stale') {
    const l = m.stale;
    body = `<section class="welcome__card welcome__invite welcome__lost">
        <h2>${ico('lock')}${_t('მონაცემების სანახავად შედით Google-ით')}</h2>
        <p>${_t('ეს მოწყობილობა {n} დღეზე მეტია Google-ით არ შესულა, ამიტომ კრების მონაცემები დამალულია. შესვლის მერე ისევ გამოჩნდება.', { n: l.days })}</p>
        ${l.dirty && l.pending ? `<p class="notification notification--warning" id="lostPending"><span><b>${_t('გაუგზავნელი ცვლილება: {n}.', { n: l.pending })}</b> ${_t('შესვლის მერე გაიგზავნება.')}</span></p>` : ''}
        <button class="btn btn-google lg" id="staleLogin">${googleG()}${_t('შესვლა Google-ით')}</button>
        <button class="btn danger" id="lostWipe">${ico('trash')}${_t('ამ მოწყობილობიდან წაშლა')}</button>
      </section>`;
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
      <p class="welcome__note">${_t('კრების მონაცემები მფლობელის Google Drive-ზე ინახება.')}</p>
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
        <p class="hint">${_t('ტელეფონზე შეიძლება ერთ ჯერზე მხოლოდ ერთი მოინიშნოს. მაშინ სათითაოდ აირჩიეთ: ფანჯარა თავისით გაიხსნება, სანამ ყველას არ აირჩევთ.')}</p>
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
        ${m.picked && m.picked.length ? `<p id="wcPicked"><b>${_t('არჩევა ბოლომდე არ მისულა. უკვე არჩეულია: {done}. დააჭირეთ „თავიდან ცდას“: ფანჯარაში მხოლოდ დარჩენილი გამოჩნდება.', { done: esc(m.picked.join(', ')) })}</b></p>` : ''}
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
        <p>${_t('გაიხსნება Google-ის ფანჯარა კრების საქაღალდითა და ფაილებით. <b>მონიშნეთ ყველა</b> და დააჭირეთ „Select“. მერე კრების მონაცემები თავისით ჩამოვა.')}</p>
        <p class="hint">${_t('ტელეფონზე შეიძლება ერთ ჯერზე მხოლოდ ერთი მოინიშნოს. მაშინ სათითაოდ აირჩიეთ: ფანჯარა თავისით გაიხსნება, სანამ ყველას არ აირჩევთ.')}</p>
        <button class="btn primary lg" id="wcAccept">${ico('check')}${_t('მოწვევის მიღება')}</button>
        <button class="link-btn" id="wcIgnore">${_t('ეს მოწვევა არ მინდა')}</button>
      </section>
      ${who()}`;
  } else if (m.step === 'loading') {
    body = `${brand}<p class="welcome__lead welcome__lead--busy"><span class="spinner"></span>${_t('ვეძებთ თქვენს კრებებს…')}</p>${who()}`;
  } else {
    const side = (m.side || [])
      .map(
        (x, i) => `<li class="link-block__item"><div class="link-block__main"><b>${esc(x.name || _t('კრება'))}</b>
              <div class="link-block__meta">${x.kind === 'stand' ? _t('სტენდის ცხრილი') : _t('ანგარიშები')}</div></div>
              <div class="link-block__side"><button class="btn primary" data-wc-side="${i}">${_t('გახსნა')}</button></div></li>`
      )
      .join('');
    const list = side
      ? `<h2 class="welcome__h2">${_t('თქვენი კრებები')}</h2><ul class="link-block welcome__list">${side}</ul><h2 class="welcome__h2">${_t('ან')}</h2>`
      : m.list.length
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
          <p>${_t('თუ მოწვევის ბმული გაქვთ, გახსენით ის. თუ არა, აირჩიეთ, რაზე მოგიწვიეს:')}</p>
          <button class="btn primary" id="wcFile">${ico('file')}${_t('ჯგუფის ანგარიშები ან სტენდი')}</button>
          <p class="small muted">${_t('Google-ის გვერდზე მონიშნეთ:')}<br>
            ${_t('• ჯგუფის ზედამხედველი: ორი ფაილი ერთად, reports.json და თქვენი ჯგუფის reports-….json')}<br>
            ${_t('• სტენდი: ერთი ფაილი, stand.json')}<br>
            ${_t('საქაღალდე არ გჭირდებათ.')}</p>
          <button class="btn primary" id="wcJoin">${ico('folder')}${_t('უბნები ან სხვა საქმე კრებაში')}</button>
          <p class="small muted">${_t('აირჩიეთ საქაღალდე „უბნები — …“.')}</p>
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
  const langPick = `<p class="welcome__lang" style="margin-top:16px;text-align:center">${ico('globe')} <label>${_t('ენა')} ${I18N.langSelect('wcLang')}</label></p>${m.app && m.app.version ? `<p class="welcome__ver muted small" style="text-align:center">${_t('კრების მენეჯერი')}${appVersionHtml(m.app, m.build)}</p>` : ''}`;
  // რამე არ გამოდის — ტექნიკური ინფორმაცია მფლობელისთვის (შესვლამდეც)
  const diag = `<p class="welcome__diag muted small" style="text-align:center"><button class="link-btn" id="wcDiag">${_t('ტექნიკური ინფორმაცია')}</button></p>`;
  return `<div class="welcome__inner">${body}${about}${langPick}${diag}</div>`;
};

/** მთავარი გვერდის „ვის რაში ეხმარება“: [სათაური, ტექსტი, ეკრანის სურათი]. */
Views.homeRoles = () => [
  [_t('უბნებზე პასუხისმგებელი'), _t('რომელი უბანია თავისუფალი, ვის რა აქვს და ვის გადასცდა ვადა.'), 'pc-map'],
  [_t('შეხვედრების პასუხისმგებელი'), _t('რომელ კვირაში რომელი ადგილია ცარიელი და ვის არ ჰქონია დავალება დიდხანს.'), 'pc-midweek'],
  [_t('სტენდის პასუხისმგებელი'), _t('ცვლები თავისით ნაწილდება. რჩება შემოწმება და გაგზავნა.'), 'pc-stand'],
  [_t('ჯგუფის ზედამხედველი და მდივანი'), _t('ზედამხედველი თავის ჯგუფს ავსებს და აგზავნის, მდივანს კრების ჯამი თავისით ეთვლება.'), 'pc-reports'],
];

/** საიტის მთავარი გვერდი (შესვლამდე). სტილი: site.css; თარგმანი: i18n/features.js. m — როგორც Views.welcome-ში. */
Views.home = (m) => {
  const shot = (n) => `site/${m.lang || 'ka'}-${n}.jpg`;
  const roles = Views.homeRoles();
  const part = (icon, id, title, text) => `<li>${ico(icon)}<h3><a href="features.html#${id}">${title}</a></h3><p>${text}</p></li>`;
  const fact = (title, text) => `<div><dt>${title}</dt><dd>${text}</dd></div>`;
  const step = (title, text) => `<li><h3>${title}</h3><p class="site-sub">${text}</p></li>`;
  return `<div class="site">
    <div class="site-hero"><div class="site-in">
      <div>
        <h1>${_t('კრების საქმეები ერთ ადგილას')}</h1>
        <p class="site-lead">${_t('უბნები, შეხვედრების განრიგი, სტენდი, დარბაზის დალაგება და მსახურების ანგარიშები. ყველა თავის საქმეს ხედავს, ტელეფონიდანაც.')}</p>
        ${m.inApp ? `<section class="site-warn" id="wcInApp">
          <h2>${ico('alert')}${_t('გახსენით ჩვეულებრივ ბრაუზერში')}</h2>
          <p>${_t('ბმული სხვა პროგრამის (Messenger, Facebook, Viber…) შიგნით გაიხსნა. Google ასეთ ფანჯარაში შესვლას არ უშვებს. დააჭირეთ მენიუს (⋮ ან ···) და აირჩიეთ „ბრაუზერში გახსნა“, ან დააკოპირეთ ბმული და ჩასვით Chrome-ში ან Safari-ში.')}</p>
          <button type="button" class="btn" id="wcCopyLink">${ico('copy')}${_t('ბმულის კოპირება')}</button>
        </section>` : ''}
        <div class="site-btns">
          <button type="button" class="btn btn-google" id="wcLogin">${googleG()}${_t('შესვლა Google-ით')}</button>
          <button type="button" class="btn line" id="wcLocal">${_t('სადემონსტრაციო კრების ნახვა')}</button>
        </div>
        <p class="site-small">${_t('უფასოა. არაოფიციალური პროგრამაა და jw.org-თან დაკავშირებული არ არის.')}</p>
      </div>
      <div class="site-shots">
        <img class="pc" src="${shot('pc-dashboard')}" width="1200" height="750" alt="${_t('დაფა კომპიუტერზე: მოსაგვარებელი საქმეები და უბნების მდგომარეობა')}">
        <img class="ph" src="${shot('ph-stand')}" width="480" height="960" alt="${_t('სტენდის ცხრილი ტელეფონზე')}">
      </div>
    </div></div>

    <section class="site-band"><div class="site-in">
      <h2>${_t('თითოეული თავის საქმეს ხედავს')}</h2>
      <p class="site-sub">${_t('მფლობელი ირჩევს, ვის რა ევალება. დანარჩენი მენიუში ხელს არ უშლის.')}</p>
      <div class="site-roles">
        <div role="tablist" aria-orientation="vertical" aria-label="${_t('პასუხისმგებლობა')}">
          ${roles.map(([title, text, img], i) => `<button type="button" role="tab" id="wcRole${i}" aria-controls="wcRoleShot" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}" data-shot="${shot(img)}"><b>${title}</b><span>${text}</span></button>`).join('')}
        </div>
        <div role="tabpanel" id="wcRoleShot" aria-labelledby="wcRole0"><img class="site-frame" src="${shot(roles[0][2])}" width="1200" height="750" alt="" loading="lazy"></div>
      </div>
    </div></section>

    <section class="site-band site-band--card"><div class="site-in">
      <h2>${_t('რა შედის პროგრამაში')}</h2>
      <ul class="site-parts">
        ${part('shape', 'territories', _t('უბნები'), _t('რუკა, გაცემა და დაბრუნება, შეხსენება, დასაბეჭდი ბარათები.'))}
        ${part('calendar', 'meetings', _t('შეხვედრები'), _t('შუა კვირის შეხვედრა, საჯარო მოხსენება და „საგუშაგო კოშკის“ შესწავლა.'))}
        ${part('stand', 'stand', _t('სტენდი'), _t('თვის ცვლები თავისით ნაწილდება, ხელით ჩაწერილი კი რჩება.'))}
        ${part('clock', 'reports', _t('მსახურების ანგარიშები'), _t('ზედამხედველი თავის ჯგუფს ავსებს, მდივანი ჯამს ხედავს.'))}
        ${part('sparkles', 'cleaning', _t('დარბაზის დალაგება'), _t('ჯგუფების რიგი შეხვედრის დღეებიდან ითვლება.'))}
        ${part('users', 'publishers', _t('მაუწყებლები და ჯგუფები'), _t('ერთი სია, რომელსაც დანარჩენი ნაწილები იყენებს.'))}
      </ul>
      <a class="btn" href="features.html">${_t('ყველა შესაძლებლობა')}</a>
    </div></section>

    <section class="site-band"><div class="site-in site-data">
      <div>
        <h2>${_t('მონაცემები კრებასთან რჩება')}</h2>
        <p class="site-sub" style="margin-bottom:20px">${_t('კრების მონაცემები ჩვენს სერვერზე არ ინახება, თუ დროებით ბმულს თვითონ არ შექმნით. ავტორს მხოლოდ კრების სახელი, პროგრამის ვერსია და ბოლო აქტივობის თარიღი ეგზავნება.')}</p>
        <a href="about.html#data">${_t('რა ინახება და სად')}</a>
      </div>
      <dl class="site-facts">
        ${fact(_t('კრების საკუთარ Google Drive-ზე'), _t('საქაღალდე მფლობელის ანგარიშზეა. პროგრამა მხოლოდ იმ ფაილებს ხედავს, რომლებიც თვითონ შექმნა ან თქვენ აირჩიეთ.'))}
        ${fact(_t('ვისაც მოიწვევთ, ის ხედავს'), _t('ანგარიშები და სტენდი ცალკე ფაილებშია: მათ პასუხისმგებელს უბნები და ისტორია არ უჩანს.'))}
        ${fact(_t('ინტერნეტის გარეშეც'), _t('ასლი თქვენს მოწყობილობაზეც ინახება. შეცვლილი კავშირის აღდგენისას იგზავნება.'))}
      </dl>
    </div></section>

    <section class="site-band site-band--card"><div class="site-in">
      <h2>${_t('როგორ იწყებთ')}</h2>
      <ol class="site-steps">
        ${step(_t('ქმნით კრებას'), _t('ერთი ძმა შედის Google-ით და კრების სახელს წერს. საქაღალდე მის Drive-ზე იქმნება.'))}
        ${step(_t('სვამთ მაუწყებლების სიას'), _t('მთელი სია ერთბაშად, Excel-იდან ან შეტყობინებიდან დაკოპირებული.'))}
        ${step(_t('იწვევთ სხვებს'), _t('თითოეულს ირჩევთ, რა ევალება. მოწვევა Gmail-ზე მიდის.'))}
      </ol>
      <div class="site-btns">
        <button type="button" class="btn primary" data-wc-same="wcLogin">${_t('შესვლა Google-ით')}</button>
        <button type="button" class="btn" data-wc-same="wcLocal">${_t('ჯერ სადემონსტრაციო ვნახო')}</button>
      </div>
    </div></section>

    <footer class="site-foot"><div class="site-in">
      <p>${_t('კრების მენეჯერი: უფასო, არაოფიციალური პროგრამა')}</p>
      <a href="features.html">${_t('შესაძლებლობები')}</a><a href="how.html">${_t('როგორ მუშაობს')}</a><a href="about.html">${_t('შესახებ')}</a><a href="about.html#privacy">${_t('კონფიდენციალურობა')}</a><a href="about.html#faq">${_t('ხშირი კითხვები')}</a><a href="${m.eldersHref}">${_t('უხუცესებისთვის')}</a>
      <button type="button" class="link-btn" id="wcDiag">${_t('ტექნიკური ინფორმაცია')}</button>
      ${m.app && m.app.version ? `<span>${_t('კრების მენეჯერი')}${appVersionHtml(m.app, m.build)}</span>` : ''}
    </div></footer>
  </div>`;
};

/** საწყის ეკრანზე, შესვლამდე: რა არის პროგრამა, სად ინახება მონაცემები, ბმულები about.html-ზე. */
Views.welcomeInfo = (eldersHref) => {
  const fact = (icon, title, text) => `<li>${ico(icon)}<span><b>${title}</b> — ${text}</span></li>`;
  return `<section class="welcome__info" aria-labelledby="wcInfoTitle">
      <h2 id="wcInfoTitle" class="welcome__h2">${_t('რა არის ეს პროგრამა?')}</h2>
      <ul class="welcome__facts">
        ${fact('check-circle', _t('უფასო და არაოფიციალური'), _t('შექმნა მოხალისემ კრების საქმეების გასამარტივებლად; jw.org-თან დაკავშირებული არ არის.'))}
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
