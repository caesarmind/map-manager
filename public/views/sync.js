'use strict';
/* უბნების მენეჯერი — იერსახე: სინქრონიზაციის ზოლი, ბანერი, „სხვა მონაცემებია“ და შერწყმის ანგარიში. წესები: views/common.js. */

/**
 * ზოლი ზედა ნავიგაციაში (#syncBar).
 * m.mode = 'login'  — კრება არჩეულია, შესვლა საჭიროა: { folderName }
 * m.mode = 'setup'  — კრება არ არის არჩეული
 * m.mode = 'sync'   — { busy, busyText, error, dirty, viewer, images ({direction, done, failed, total} | null),
 *                      pending (რიცხვი | null), lastSync, base ({rev, updatedAt, updatedBy} | null), lastPullAt, lastPushAt }
 */
Views.syncBar = (m) => {
  if (m.mode === 'login')
    return `<span class="sync-status" title="${_t('შესვლა საჭიროა')}"><span class="sync-dot"></span><span class="sync-text">${esc(m.folderName)}</span></span>
           <button class="top-nav__icon-btn sync-btn google" id="driveLogin" title="${_t('შესვლა Google-ით')}">${googleG()}<span class="sr-only">${_t('შესვლა')}</span></button>`;
  if (m.mode === 'setup')
    return `<span class="sync-status"><span class="sync-dot"></span><span class="sync-text">${_t('კრება არ არის არჩეული')}</span></span>
           <button class="top-nav__icon-btn sync-btn" id="driveSetup" title="${_t('Google Drive — პარამეტრები')}">${ico('cloud', '', 'Drive')}</button>`;
  const img = m.images;
  const working = m.busy || !!img;
  const kind = working ? 'busy' : m.error ? 'error' : m.dirty || m.expired || m.held ? 'dirty' : 'ok';
  const pending = m.pending === null ? '' : `: ${m.pending}`;
  const text = img
    ? img.direction === 'up'
      ? _t('სურათები იტვირთება {done}/{total}', { done: img.done + img.failed, total: img.total })
      : _t('სურათები ჩამოდის {done}/{total}', { done: img.done + img.failed, total: img.total })
    : m.busy
      ? m.busyText
      : m.error
        ? _t('შეცდომა')
        : m.held
          ? m.held
        : m.dirty
          ? `${_t('გამოუქვეყნებელი ცვლილება')}${pending}`
          : m.expired
            ? _t('შესვლა საჭიროა')
          : m.viewer
            ? `${_t('მხოლოდ ნახვა')}${m.lastSync ? ' · ' + fmtWhen(m.lastSync) : ''}`
            : `${_t('სინქრონიზებულია')}${m.lastSync ? ' · ' + fmtWhen(m.lastSync) : ''}`;
  const b = m.base;
  const tip = m.error
    ? m.error
    : [
        b ? `${_t('საერთო ასლი: ვერსია {rev}', { rev: b.rev })}${b.updatedAt ? ', ' + _t('ბოლო ცვლილება {when}', { when: fmtWhen(b.updatedAt, true) }) : ''}${b.updatedBy ? ' — ' + personName(b.updatedBy) : ''}` : _t('საერთო ასლი ჯერ არ ჩამოსულა'),
        m.lastPullAt ? _t('ბოლო განახლება ამ მოწყობილობაზე: {when}', { when: fmtWhen(m.lastPullAt, true) }) : _t('ჯერ არ განახლებულა'),
        m.lastPushAt ? _t('ბოლო გამოქვეყნება: {when}', { when: fmtWhen(m.lastPushAt, true) }) : '',
      ]
        .filter(Boolean)
        .join('\n');
  return `<span class="sync-status" title="${esc(tip)}"><span class="sync-dot ${kind}"></span><span class="sync-text">${esc(text)}</span></span>
    <button class="top-nav__icon-btn sync-btn" id="syncPull" ${m.busy ? 'disabled' : ''} title="${_t('განახლება — სხვების ცვლილებების მიღება')}">${ico('download', '', _t('განახლება'))}</button>
    <button class="top-nav__icon-btn sync-btn ${m.dirty ? 'primary' : ''}" id="syncPush" ${m.busy || !m.dirty ? 'disabled' : ''} title="${_t('გამოქვეყნება — ჩემი ცვლილებების გაგზავნა')}">${ico('upload', '', _t('გამოქვეყნება'))}</button>`;
};

/** ზოლი: პროგრამის ახალი ვერსია ჩამოსულია. */
Views.updateBar = () => `<div id="updateBar" class="update-bar notification notification--info no-print" role="status">${ico('refresh')}
    <div class="notification__body"><b class="notification__title">${_t('პროგრამა განახლდა')}</b><div>${_t('ახალი ვერსიის გასახსნელად დააჭირეთ „განახლებას“.')}</div></div>
    <div class="update-bar__btns"><button type="button" class="btn primary" id="updateGo">${_t('განახლება')}</button><button type="button" class="btn" id="updateLater">${_t('მერე')}</button></div></div>`;

/** ბანერი სათაურის ქვეშ: ცვლილებები ჯერ მხოლოდ ამ მოწყობილობაზეა. pending — რიცხვი ან null. */
Views.syncBanner = (pending) => {
  const n = pending === null ? '' : ` (${pending})`;
  return `${ico('alert')}<div class="notification__body">${_t('ცვლილებები{count} ჯერ მხოლოდ ამ მოწყობილობაზეა შენახული — სხვები ვერ ხედავენ, სანამ არ გამოაქვეყნებთ.', { count: n })}</div>
    <button class="btn sm primary" id="bannerPush">${ico('upload')}${_t('გამოქვეყნება')}</button>`;
};

/** ბანერი სათაურის ქვეშ, როცა კრება არჩეულია, მაგრამ Google-ის 1-საათიანი სესიის ვადა გავიდა. */
Views.syncLoginBanner = (m) => {
  const when = m.lastSync ? ` (${_t('ბოლო განახლება {when}', { when: fmtWhen(m.lastSync, true) })})` : '';
  if (m.dirty) {
    return `${ico('alert')}<div class="notification__body">${_t('თქვენი ცვლილებები ჯერ მხოლოდ ამ მოწყობილობაზეა: Google-ის სესიის ვადა გავიდა. შედით, რომ გამოქვეყნდეს.')}</div>
    <button class="btn sm primary" id="bannerLogin">${googleG()}${_t('შესვლა და გამოქვეყნება')}</button>`;
  }
  return `${ico('alert')}<div class="notification__body">${_t('Google-ის სესიის ვადა გავიდა — ნაჩვენებია ბოლოს შენახული მონაცემები{when}.', { when })}</div>
    <button class="btn sm primary" id="bannerLogin">${googleG()}${_t('განახლება')}</button>`;
};

/** მოდალის შიგთავსი: ამ მოწყობილობაზე სხვა მონაცემებია. m = { counts: {territories, members}, name } */
Views.replaceLocal = (m) => `<p>${_t('ამ მოწყობილობაზე უკვე არის მონაცემები ({t} უბანი, {m} წევრი), რომლებიც კრებას „{name}“ არ ეკუთვნის.', { t: m.counts.territories, m: m.counts.members, name: esc(m.name) })}</p>
        <p>${_t('კრებასთან დასაკავშირებლად ისინი კრების მონაცემებით ჩანაცვლდება — ერთმანეთში არ აირევა. თუ ისინი გჭირდებათ, ჯერ ფაილში შეინახეთ.')}</p>
        <div class="form-actions">
          <button class="btn" data-choice="cancel">${_t('გაუქმება')}</button>
          <button class="btn" data-choice="replace">${_t('ჩანაცვლება')}</button>
          <button class="btn primary" data-choice="save">${ico('download')}${_t('ფაილში შენახვა და ჩანაცვლება')}</button>
        </div>`;

/** შერწყმის ანგარიშის მოდალის შიგთავსი. report = { recovered, conflicts, autoReturned, dropped, renamed, rejected, own, unverified } (Sync-ის პასუხიდან) */
Views.syncReport = (report) => {
  const rows = [];
  if (report.recovered) {
    rows.push(`<li>${ico('alert')} <b>${_t('თქვენი წინა გამოქვეყნება')}</b> — ${_t('სხვამ იმავე წამს გამოაქვეყნა და Drive-ზე თქვენი ცვლილებები დაიფარა. ისინი აღდგა და ხელახლა შეერწყა — გამოაქვეყნეთ, რომ სხვებმაც ნახონ')}</li>`);
  }
  for (const c of report.conflicts) {
    const vars = { local: esc(c.local), remote: esc(c.remote) };
    // პარამეტრებს (განრიგები, ჯგუფები) ცვლილების დრო არ აწერია: რჩება ის, რაც ადრე გამოქვეყნდა, და „უფრო ახალი“ აქ ტყუილი იქნებოდა
    const what = c.collection === 'settings' && c.resolution !== 'local'
      ? _t('ორივემ შეცვალა (თქვენ: {local}, სხვამ: {remote}); დარჩა სხვისი ვერსია, რადგან მან ადრე გამოაქვეყნა', vars)
      : c.resolution === 'local'
      ? _t('ორივემ შეცვალა (თქვენ: {local}, სხვამ: {remote}); დარჩა თქვენი, უფრო ახალი ვერსია', vars)
      : _t('ორივემ შეცვალა (თქვენ: {local}, სხვამ: {remote}); დარჩა სხვისი, უფრო ახალი ვერსია', vars);
    rows.push(`<li>${ico('bolt')} <b>${esc(c.label)}</b> — ${what}</li>`);
  }
  for (const a of report.restored || []) rows.push(`<li>${ico('undo')} <b>${esc(a.label)}</b> — ${_t('წევრი წაშლილი იყო, მაგრამ პარალელურად უბანი გაეცა — წევრი აღდგენილია')}</li>`);
  for (const a of report.autoReturned) rows.push(`<li>${ico('return')} <b>${esc(a.label)}</b> — ${_t('უბანი პარალელურად სხვაზეც გაიცა; ეს გაცემა ავტომატურად დაბრუნებულია')}</li>`);
  for (const d of report.dropped) rows.push(`<li>${ico('trash')} <b>${esc(d.label)}</b> — ${esc(d.reason)}</li>`);
  for (const r of report.renamed) rows.push(`<li>${ico('hash')} <b>${esc(r.label)}</b> — ${_t('ეს ნომერი სხვამაც დაამატა')}</li>`);
  const rejected = report.rejected || [];
  for (const x of rejected) rows.push(`<li>${ico('alert')} <b>${esc(x.label)}</b> — ${_t('{who}-ს ამის შეცვლის უფლება არ აქვს; დარჩა წინა მდგომარეობა', { who: esc(x.by) })}</li>`);
  // ჩემი ცვლილებები, რომლებიც ჩემს ახლანდელ როლს აღარ შეუძლია: არ გამოქვეყნდა (sync.js → dropOwnRejected)
  const own = report.own || [];
  for (const x of own) rows.push(`<li>${ico('alert')} <b>${esc(x.label)}</b> — ${_t('თქვენს როლს ამის შეცვლა აღარ შეუძლია; ცვლილება გაუქმდა')}</li>`);
  // ავტორის შემოწმება ვერ მოხერხდა (Drive-ის ვერსიების ისტორია აქამდე აღარ წვდება): როლები შეუმოწმებლად არ მიიღება
  const unverified = (report.unverified || [])[0];
  if (unverified) {
    const text =
      unverified === 'join'
        ? _t('Drive-ის ვერსიების ისტორიაში თქვენი გამოქვეყნებული ვერსია აღარ ჩანს, ამიტომ ვერ შემოწმდა, ვინ შეცვალა როლები ბოლოს. გადახედეთ, ვის რა წვდომა აქვს: პარამეტრები → წევრები და წვდომა')
        : unverified === 'held-owner'
          ? _t('Drive-ზე როლები სხვაა, ვიდრე ამ მოწყობილობაზე, და ვერ შემოწმდა, ვინ შეცვალა. დარჩა ამ მოწყობილობის როლები და ისევ ქვეყნდება. თუ როლები ბოლოს სხვა მოწყობილობიდან შეცვალეთ, გადახედეთ: პარამეტრები → წევრები და წვდომა')
          : _t('Drive-ზე როლები შეცვლილია, მაგრამ ვერ შემოწმდა, ვინ შეცვალა. ამ მოწყობილობაზე წინა როლები რჩება, სანამ კრების მფლობელი შემდეგ ცვლილებას არ გამოაქვეყნებს');
    rows.push(`<li>${ico('alert')} <b>${_t('როლები და წვდომა')}</b> — ${text}</li>`);
  }
  const guarded = rejected.length + own.length + (unverified ? 1 : 0);
  const hint = !(guarded && rows.length === guarded)
    ? _t('თქვენი და სხვების ცვლილებები ერთმანეთს შეერწყა. ეს ჩანაწერები ორივე მხარეს იყო შეცვლილი — გადაამოწმეთ:')
    : rejected.length
      ? _t('Drive-ზე ატვირთული ვერსია შეიცავდა ცვლილებებს, რომლებიც მის ავტორს როლით არ ეკუთვნის. ისინი არ მიიღება და წინა მდგომარეობა ყველასთან აღდგება:')
      : own.length
        ? _t('თქვენი როლი შეიცვალა. ამ მოწყობილობაზე მანამდე შეტანილი ეს ცვლილებები მას აღარ შეუძლია, ამიტომ არ გამოქვეყნდა:')
        : _t('კრების დანარჩენი მონაცემები განახლდა. ერთი რამ ვერ შემოწმდა:');
  return `<p class="hint">${hint}</p>
      <ul class="sync-report">${rows.join('')}</ul>
      <div class="form-actions"><button class="btn primary" data-close>${_t('გასაგებია')}</button></div>`;
};
