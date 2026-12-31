'use strict';
/* კრების მენეჯერი — იერსახე: „წევრები და წვდომა“. პასუხისმგებლობების ბოქსები, ბოქსის შიგთავსი, მოწვევა და ადამიანის
   გვერდი. წესები: views/common.js; model-ს app/access.js ადგენს.
   ადამიანი (p) = { id (Drive-ის უფლების id), email, name, given, isMe, kind: 'owner' | 'writer' | 'reader' | 'separate',
     duties (ტექსტი), warn: '' | 'lost' | 'unassigned', stand (ბმული ან ''), reports: { names, link } | null } */

Views.access = {
  back: (to, label) => `<button type="button" class="ctx-link" data-acc="${esc(to)}">${ico('chevron-left')}${esc(label)}</button>`,

  /** როლი არ აქვს ან წაიშალა. strict — მკაცრი რეჟიმი; owner — მხოლოდ მას აქვს ბმული რეჟიმზე */
  warn: (p, m) =>
    !p.warn
      ? ''
      : `<div class="small role-warn">${ico('alert')} ${
          p.warn === 'lost'
            ? _t('მისი როლი წაიშალა — ვერაფერს შეცვლის. აირჩიეთ როლი.')
            : m.strict
              ? _t('როლი არ აქვს მინიჭებული — ვერაფერს შეცვლის. აირჩიეთ როლი.')
              : _t('როლი არ აქვს მინიჭებული — სრული რედაქტორია. თუ ასე არ უნდა იყოს, აირჩიეთ როლი.')
        }${m.owner && p.warn === 'unassigned' && !m.strict ? ` <a href="#" data-sub="roles" data-anchor="strictBox">${_t('მკაცრი რეჟიმი')}</a>` : ''}</div>`,

  /** ადამიანის სტრიქონი; open — დაჭერით მისი გვერდი იხსნება (მხოლოდ მფლობელს) */
  person: (p, m, note, side = '') => {
    const text = `<span class="acc-name">${esc(p.name)}${p.isMe ? ` <span class="muted">(${_t('თქვენ')})</span>` : ''}</span><small>${esc(note)}</small>`;
    return `<div class="acc-row" data-email="${esc(p.email)}"><div class="acc-main">${
      m.owner ? `<button type="button" class="acc-open" data-acc="person:${esc(p.id)}">${text}</button>` : `<div class="acc-open">${text}</div>`
    }${Views.access.warn(p, m)}</div>${side}</div>`;
  },

  /** m = { owner, strict, handover, tab, people: [p], boxes: [{ key, name, icon, wide, names: [სახელი], loading }], error } */
  home: (m) => {
    const A = Views.access;
    const notice = m.handover ? Views.settings.handoverNotice(m.handover, m.owner) : '';
    const list = `<div class="acc-list">${m.people.map((p) => A.person(p, m, [p.duties, p.email].filter(Boolean).join(' · '), m.owner ? ico('chevron-right', 'acc-go') : '')).join('')}</div>`;
    if (!m.owner) return `${notice}${list}`;
    const who = (b) =>
      b.names.length
        ? b.names.length < 3
          ? b.names.map(esc).join('<br>')
          : esc(_t('{name} და კიდევ {n}', { name: b.names[0], n: b.names.length - 1 }))
        : b.loading
          ? '…'
          : b.wide
            ? _t('არავინ')
            : `<span class="acc-none">${_t('ცალკე არავის აბარია')}</span>`;
    const box = (b) =>
      `<button type="button" class="acc-box" data-acc="role:${esc(b.key)}">${ico(b.icon)}<span class="acc-box__text"><b>${esc(b.name)}</b><span class="acc-who">${who(b)}</span></span>${ico('chevron-right', 'acc-go')}</button>`;
    const tab = (id, label) => `<button type="button" role="tab" aria-selected="${m.tab === id}" data-acc="tab:${id}">${label}</button>`;
    const bad = m.people.filter((p) => p.warn);
    return `${notice}
      <div class="acc-tabs" role="tablist">${tab('roles', _t('პასუხისმგებლობები'))}${tab('people', esc(_t('ადამიანები ({n})', { n: m.people.length })))}</div>
      ${m.error ? `<p class="hint">${esc(_t('სია ვერ ჩამოვიდა: {error}', { error: m.error }))}</p>` : ''}
      ${
        m.tab === 'people'
          ? `${list}<div class="btn-row"><button type="button" class="btn primary" data-acc="add:">${ico('plus')}${_t('დამატება')}</button></div>`
          : `${bad.length ? `<div class="acc-list acc-bad">${bad.map((p) => A.person(p, m, p.email)).join('')}</div>` : ''}
      <div class="acc-boxes">${m.boxes.filter((b) => !b.wide).map(box).join('')}</div>
      <h2 class="acc-h">${_t('საერთო წვდომა')}</h2>
      <div class="acc-boxes acc-boxes--two">${m.boxes.filter((b) => b.wide).map(box).join('')}</div>`
      }
      <p class="more-link"><button type="button" class="ctx-link" data-sub="roles">${_t('როლები და მკაცრი რეჟიმი')}${ico('chevron-right')}</button></p>`;
  },

  /** არჩევანი თავისი ახსნით. x = { id, name, text } */
  choice: (type, name, x, on) => `<label class="acc-check"><input type="${type}" name="${name}" value="${esc(x.id)}" ${on ? 'checked' : ''}> <span>${esc(x.name)}${x.text ? `<small>${esc(x.text)}</small>` : ''}</span></label>`,

  copy: (link, what) => `<button type="button" class="btn sm" data-copy-link="${esc(link)}" title="${esc(what)}">${ico('copy')}${_t('ბმული')}</button>`,

  /** ბოქსის შიგთავსი. m = { owner, strict, key, name, text, loading, people: [p + groupNames], can: [სახელი] (ვისაც სრული
   *  წვდომით ისედაც შეუძლია), canOwner (მათგან მხოლოდ მფლობელია) } */
  role: (m) => {
    const A = Views.access;
    const rows = m.people.map((p) => {
      const note = [m.key === 'overseer' && p.groupNames, p.kind === 'owner' && _t('მფლობელი'), p.email].filter(Boolean).join(' · ');
      const link = p.kind === 'separate' && (m.key === 'p-stand' ? p.stand : m.key === 'overseer' && p.reports ? p.reports.link : '');
      return A.person(
        p,
        m,
        note,
        `${link ? A.copy(link, m.name) : ''}${p.kind === 'owner' ? '' : `<button type="button" class="icon-btn" data-acc-drop="${esc(p.id)}" title="${_t('მოხსნა')}">${ico('close', '', _t('{name}: მოხსნა', { name: p.name }))}</button>`}`
      );
    });
    return `${A.back('home', _t('პასუხისმგებლობები'))}
      <h1 class="page-title acc-title">${esc(m.name)}</h1><p>${esc(m.text)}</p>
      ${rows.length ? `<div class="acc-list">${rows.join('')}</div>` : `<p class="muted">${m.loading ? _t('წევრების სია იტვირთება…') : _t('ცალკე არავის აბარია.')}</p>`}
      <div class="btn-row"><button type="button" class="btn primary" data-acc="add:${esc(m.key)}">${ico('plus')}${_t('დამატება')}</button></div>
      ${m.can.length ? `<p class="acc-note acc-can">${m.canOwner ? _t('შეუძლია მფლობელსაც:') : _t('შეუძლიათ სრული წვდომის მქონეებსაც:')} <b>${esc(m.can.join(', '))}</b></p>` : ''}`;
  },

  /**
   * დამატება. m = { key ('' — პასუხისმგებლობები აქვე ინიშნება), name, back: [სად, წარწერა], f (შევსებული ველები),
   *   role ('duties' | 'writer:<id>' | 'reader'), levels: [{ id, name, text }] (key '' — რა წვდომა მიეცეს), duties: [{ id, name }], groups: [{ id, name }], who: null | { p, note } }
   */
  add: (m) => {
    const f = m.f;
    const member = m.who && m.who.p.kind !== 'separate';
    const duty = (d) => `<label class="check"><input type="checkbox" name="duty" value="${esc(d.id)}" ${f.duties.includes(d.id) ? 'checked' : ''}> ${esc(d.name)}</label>`;
    const byDuty = m.role === 'duties';
    return `${Views.access.back(...m.back)}
      <h1 class="page-title acc-title">${m.key ? esc(_t('დამატება: {name}', { name: m.name })) : _t('ადამიანის დამატება')}</h1>
      <form id="drvInvite" class="form acc-form" autocomplete="off">
        ${m.key ? `<input type="hidden" name="role" value="${esc(m.role)}">` : ''}
        <div id="accPeople"></div>
        <label>${_t('სახელი და გვარი')}<input name="name" required maxlength="80" value="${esc(f.name)}"></label>
        <div id="accHits"></div>
        ${m.who ? `<p class="acc-note" id="accWho">${esc(m.who.note)}</p><input type="hidden" name="email" value="${esc(m.who.p.email)}">` : `<label>Gmail<span class="field-ico">${ico('mail')}<input name="email" type="email" required value="${esc(f.email)}" placeholder="name@gmail.com"></span></label>`}
        ${m.key ? '' : `<div class="acc-list" role="radiogroup" aria-label="${_t('წვდომა')}">${m.levels.map((x) => Views.access.choice('radio', 'role', x, x.id === m.role)).join('')}`}
        <div id="accPick" ${m.key ? '' : 'class="acc-sub-list"'} ${byDuty ? '' : 'hidden'}>${
          byDuty || !m.key
            ? m.key
              ? `<div hidden>${m.key === 'overseer' ? '' : `<input type="checkbox" name="duty" value="${esc(m.key)}" checked>`}<input type="checkbox" name="overseer" ${m.key === 'overseer' ? 'checked' : ''}></div>`
              : `<div role="group" aria-label="${_t('რა აბარია')}">
            <div>${m.duties.map(duty).join('')}
              <label class="check"><input type="checkbox" name="overseer" ${f.overseer ? 'checked' : ''} ${m.groups.length ? '' : 'disabled'}> ${_t('ჯგუფის ზედამხედველი')}</label></div></div>`
            : ''
        }
        ${byDuty || !m.key ? `<label id="inviteGroupBox" hidden>${_t('რომელი ჯგუფი')}<select name="group">${m.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === f.group ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>` : ''}
        ${!m.groups.length && (!m.key || m.key === 'overseer') ? `<p class="hint">${_t('ზედამხედველის მოსაწვევად ჯერ სამქადაგებლო ჯგუფი დაამატეთ.')}</p>` : ''}</div>${m.key ? '' : '</div>'}
        ${member ? '' : `<p class="hint" id="inviteScope" aria-live="polite"></p>
        <details ${f.open ? 'open' : ''}><summary>${_t('წერილის ტექსტის ნახვა')}</summary><textarea name="message" rows="4" aria-label="${_t('შეტყობინება წერილში')}">${esc(f.message)}</textarea></details>`}
        <div class="btn-row"><button class="btn primary" type="submit" ${m.key === 'overseer' && !m.groups.length ? 'disabled' : ''}>${member ? _t('დამატება') : _t('მოწვევის გაგზავნა')}</button></div>
      </form>`;
  },

  /** ფორმის თავში: ვინც უკვე დამატებულია — ერთი დაჭერით აირჩევა. m = { people: [p], more (კიდევ რამდენია) } */
  picks: (m) =>
    m.people.length
      ? `<h3>${_t('უკვე დამატებულებიდან')}</h3>
        <div class="acc-list">${m.people.map((p) => `<button type="button" class="acc-row" data-acc-who="${esc(p.id)}"><span class="acc-main"><span>${esc(p.name)}</span><small>${esc(p.duties || p.email)}</small></span>${ico('chevron-right', 'acc-go')}</button>`).join('')}</div>
        ${m.more ? `<button type="button" class="ctx-link" data-acc-all>${esc(_t('ყველას ჩვენება (კიდევ {n})', { n: m.more }))}</button>` : ''}
        <h3>${_t('ან ახალი ადამიანი')}</h3>`
      : '',

  /** სახელის ველის ქვეშ: ვინც უკვე იყენებს პროგრამას და მაუწყებლების სიიდან. m = { people: [p], names: [სახელი] } */
  hits: (m) =>
    m.people.length + m.names.length
      ? `<div class="acc-list acc-hits">${m.people.map((p) => `<button type="button" class="acc-row" data-acc-who="${esc(p.id)}"><span class="acc-main"><span>${esc(p.name)}</span><small>${_t('უკვე იყენებს პროგრამას')}</small></span></button>`).join('')}${m.names.map((n) => `<button type="button" class="acc-row" data-acc-name="${esc(n)}"><span class="acc-main">${esc(n)}</span></button>`).join('')}</div>`
      : '',

  /**
   * ადამიანის გვერდი. m = { p, strict, owner, back, handover, canHand, memberNames, f: { mode, duties, gids },
   *   modes: [{ id, name, text }], duties: [{ id, name, text }], groups: [{ id, name }] }
   */
  onePerson: (m) => {
    const p = m.p;
    const A = Views.access;
    const files = [p.stand && [_t('სტენდის ცხრილი'), p.stand], p.reports && [_t('ანგარიშები: {groups}', { groups: p.reports.names }), p.reports.link]].filter(Boolean);
    const form = () => `<form id="accPerson" class="form acc-form">
        <div class="acc-list" role="radiogroup" aria-label="${_t('წვდომა')}">${m.modes.map((x) => A.choice('radio', 'mode', x, m.f.mode === x.id)).join('')}
          <div id="accDuties" class="acc-sub-list" role="group" aria-label="${_t('რა აბარია')}">${m.duties.map((d) => A.choice('checkbox', 'duty', d, m.f.duties.includes(d.id))).join('')}</div></div>
        ${m.groups.length ? `<div id="accGroups"><h3>${_t('ჯგუფის ზედამხედველი')}</h3><p class="hint">${_t('ხედავს და ავსებს მხოლოდ თავისი ჯგუფის ანგარიშებს.')}</p>
          <div class="acc-list">${m.groups.map((g) => `<label class="acc-check"><input type="checkbox" name="group" value="${esc(g.id)}" ${m.f.gids.includes(g.id) ? 'checked' : ''}> ${esc(g.name)}</label>`).join('')}</div></div>` : ''}
        <div class="btn-row"><button class="btn primary" type="submit">${_t('შენახვა')}</button></div>
      </form>`;
    return `${A.back(...m.back)}
      ${m.handover ? Views.settings.handoverNotice(m.handover, true) : ''}
      <h1 class="page-title acc-title">${esc(p.name)} <button type="button" class="btn sm rename-btn" data-rename="${esc(p.email)}" data-name="${esc(p.given)}" title="${_t('სახელის შეცვლა')}">${ico('edit', '', _t('სახელის შეცვლა'))}</button></h1>
      <datalist id="inviteNames">${m.memberNames.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <p class="muted">${esc(p.email)}${p.given ? '' : `<br>${_t('სახელი პროგრამაში არ არის ჩაწერილი — სხვებთან ელფოსტა ჩანს')}`}</p>
      ${A.warn(p, m)}
      ${
        p.kind === 'owner'
          ? `<p class="acc-note">${_t('კრების მფლობელია და ყველაფერზე აქვს წვდომა.')}</p>`
          : p.kind === 'separate'
            ? `<p>${_t('ამ ადამიანს კრების დანარჩენი მონაცემები არ უჩანს.')}</p>`
            : form()
      }
      ${files.length ? `<div class="acc-list acc-files">${files.map(([label, link]) => `<div class="acc-row"><span class="acc-main">${esc(label)}</span>${A.copy(link, label)}</div>`).join('')}</div>` : ''}
      ${
        p.kind === 'owner'
          ? ''
          : `<div class="btn-row acc-more">
        ${p.kind === 'separate' ? `<button type="button" class="btn primary" data-acc="more:${esc(p.id)}">${ico('plus')}${_t('სხვა საქმის დამატება')}</button>` : ''}
        ${m.canHand ? `<button type="button" class="btn" data-handover="${esc(p.email)}">${ico('hand-out')}${_t('მფლობელობის გადაცემა')}</button>` : ''}
        <button type="button" class="btn" data-revoke="${esc(p.id)}">${ico('trash')}${_t('წვდომის მოხსნა')}</button></div>`
      }`;
  },
};
