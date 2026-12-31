'use strict';
/* კრების მენეჯერი — საერთო ჰედერი და გვერდითი მენიუ ყველა გვერდზე: პროგრამა (index.html), საიტის გვერდები
   (about, how, features, elders/), ბარათის რედაქტორი და ბეჭდვა. მენიუს შემადგენლობა მხოლოდ აქ წერია.

   პროგრამა ყოველ დახატვაზე ინახავს, რა უჩანს ამ ადამიანს (AppShell.save: კრების სახელი, დამალული პუნქტები, მთვლელები),
   სხვა გვერდები კი ამით იმავე მენიუს აჩვენებს. ჩანაწერი არ არის → ადამიანი შესული არ არის: ჩანს საიტის ბმულები.
   იქიდან პროგრამის გვერდი ბმულით იხსნება: ./#go=members, ./#go=do:qr-scan, ./#go=do:focus-mode:mine (AppShell.takeGo). */
(function () {
  const KEY = 'ubnebi.nav'; // „ubnebi.“-ით იწყება — მოწყობილობიდან წაშლისას სხვებთან ერთად იშლება
  const BASE = (document.currentScript.getAttribute('src') || '').replace(/app-shell\.js.*$/, ''); // '' ან '../'
  const GO_ACTIONS = ['search', 'reminders', 'cong-manage', 'paper-import', 'qr-scan', 'focus-mode', 'focus-pick', 'push-open', 'my-group'];
  const i = (n, cls) => `<svg class="ico${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------- შემადგენლობა ---------- */
  const SITE = [
    ['features.html', 'შესაძლებლობები'],
    ['how.html', 'როგორ მუშაობს'],
    ['about.html', 'შესახებ'],
  ];
  const tab = (v, icon, label, cls, extra = '') =>
    `<li${cls ? ` class="${cls}"` : ''}><button type="button" class="side-nav__link tab" data-view="${v}">${i(icon)}${label}${extra}</button></li>`;
  const act = (a, icon, label, cls) => `<li${cls ? ` class="${cls}" hidden` : ''}><button type="button" class="side-nav__link" data-action="${a}">${i(icon)}${label}</button></li>`;
  const link = (href, icon, label) => `<li><a class="side-nav__link" href="${BASE}${href}">${i(icon)}${label}</a></li>`;
  const group = (id, icon, label, items) => `<details class="side-nav__group" data-group="${id}">
        <summary class="side-nav__link side-nav__sum">${i(icon)}${label}${i('chevron-down', 'side-nav__chev')}</summary>
        <ul class="side-nav__items side-nav__sub">${items}</ul>
      </details>`;

  const navHtml = () => `
      <p class="side-nav__cong" id="navCong"></p>
      <div class="side-nav__focus" id="focusNav" hidden></div>
      <ul class="side-nav__items side-nav__main">
        ${tab('dashboard', 'grid', 'დაფა', 'nav-dashboard', ' <span class="badge" id="badgeOverdue" hidden></span>')}
        ${tab('territories', 'shape', 'უბნები')}
        ${tab('members', 'users', 'მაუწყებლები')}
        ${tab('journal', 'calendar', 'ჟურნალი')}
        ${tab('schedules', 'doc', 'ცხრილები', 'nav-schedules')}
        ${tab('stand', 'stand', 'სტენდი', 'nav-stand')}
        ${act('my-group', 'user', '<span>ჩემი ჯგუფი</span>', 'nav-mygroup')}
        ${tab('reports', 'clock', 'ანგარიშები', 'nav-reports')}
      </ul>
      <div class="side-nav__end">
      <div class="side-nav__more side-nav__meet">
        <ul class="side-nav__items">
          ${tab('cleaning', 'sparkles', 'დარბაზის დალაგება')}
          ${tab('midweek', 'calendar', 'შუა კვირის შეხვედრა')}
          ${tab('meetings', 'calendar', '<span data-i18n-key="საგუშაგო განრიგი">საგუშაგო განრიგი</span>')}
          ${tab('finance', 'wallet', 'ფინანსები')}
        </ul>
      </div>
      <div class="side-nav__more">
        <ul class="side-nav__items">
          ${tab('stats', 'target', 'სტატისტიკა')}
          ${tab('map', 'map', 'უბნების რუკა')}
          ${act('cong-manage', 'hexagon', 'კრების ტერიტორია')}
        </ul>
      </div>
      ${group('tools', 'layers', 'ინსტრუმენტები', `
          ${link('print.html', 'print', 'ბარათების ბეჭდვა')}
          ${link('card.html?new=1', 'card', 'ახალი ბარათი')}
          ${act('paper-import', 'upload', 'ისტორია ქაღალდიდან')}
          ${act('qr-scan', 'pin', 'QR-ების წაკითხვა')}`)}
      ${group('project', 'info', 'პროექტი', `
          ${link('features.html', 'sparkles', 'შესაძლებლობები')}
          ${link('how.html', 'refresh', 'როგორ მუშაობს')}
          ${link('about.html', 'info', 'პროგრამის შესახებ')}
          ${link('about.html#privacy', 'lock', 'კონფიდენციალურობა')}
          ${link('about.html#faq', 'list', 'ხშირი კითხვები')}
          ${link('elders/', 'users', 'პრეზენტაცია')}`)}
      <ul class="side-nav__items side-nav__bottom">
        ${tab('settings', 'settings', 'პარამეტრები')}
      </ul>
      <div class="side-nav__prefs">
        <button type="button" class="side-nav__link side-nav__lang" aria-haspopup="dialog">${i('language')}<span>ენა</span></button>
        <button type="button" class="side-nav__link" data-theme-toggle data-theme-label></button>
      </div>
      </div>`;

  // Hub-ივით: განიერი ნარინჯისფერი ბლოკი მთლიანად მენიუს ღილაკია (ლოგოც). ვიწრო ფილა, კლავიატურა და Cmd/Ctrl+დაჭერა ისევ საწყის გვერდზე მიდის.
  document.addEventListener('click', (e) => {
    const brand = e.target.closest && e.target.closest('.top-nav__hamburger + .top-nav__brand');
    const toggle = brand && document.getElementById('navToggle');
    if (!toggle || !e.detail || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || brand.offsetWidth <= 60) return;
    e.preventDefault();
    e.stopPropagation();
    toggle.click();
  }, true);

  const burger = `<button type="button" class="top-nav__hamburger" id="navToggle" aria-label="მენიუ" aria-expanded="false" aria-controls="sideNav">${i('menu')}</button>`;
  const headerHtml = () => `
    <div class="top-nav__start">
      ${burger}
      <a class="top-nav__brand" href="${BASE || './'}" aria-label="კრების მენეჯერი — საწყისი">${i('logo')}</a>
      <span class="top-nav__title" id="congName">კრების მენეჯერი</span>
    </div>
    <div class="top-nav__end">
      <nav class="top-nav__site" aria-label="საიტის გვერდები">${SITE.map(([h, t]) => `<a href="${BASE}${h}">${t}</a>`).join('')}</nav>
      <div id="syncBar" class="sync-bar" hidden></div>
      <button type="button" class="top-nav__icon-btn" id="searchBtn" data-action="search" title="ძებნა" aria-label="ძებნა">${i('search')}</button>
      <button type="button" class="top-nav__icon-btn top-nav__bell" id="bellBtn" data-action="reminders" title="შეხსენებები" aria-label="შეხსენებები">${i('bell')}<span class="top-nav__count" id="bellCount" hidden></span></button>
      <a class="top-nav__icon-btn top-nav__about" href="${BASE}about.html" title="პროგრამის შესახებ" aria-label="პროგრამის შესახებ">${i('info')}</a>
      <button type="button" class="top-nav__icon-btn top-nav__lang" id="langBtn" aria-haspopup="dialog" title="აირჩიე ენა" aria-label="აირჩიე ენა">${i('language')}</button>
      <button type="button" class="top-nav__icon-btn top-nav__theme" data-theme-toggle title="მუქი/ნათელი თემა"></button>
    </div>`;

  /* ---------- რა უჩანს ამ ადამიანს ---------- */
  /** მენიუს პუნქტის სახელი ჩანაწერში: გვერდი, მოქმედება ან მისამართი. */
  const idOf = (el) => el.dataset.view || el.dataset.action || (el.getAttribute('href') || '').slice(BASE.length);
  const items = (nav) => [...nav.querySelectorAll('li > .side-nav__link')];

  /** დემოს ჩანაწერი მხოლოდ ამ ჩანართშია და ნამდვილ კრებას არ ეხება. */
  function save(m) {
    try {
      sessionStorage.removeItem(KEY);
      if (!m) return void localStorage.removeItem(KEY);
      const nav = document.getElementById('sideNav');
      const hide = items(nav).filter((el) => el.closest('li').hidden).map(idOf);
      const v = JSON.stringify({ name: m.name || '', hide, solo: !!m.solo, due: m.due || 0, overdue: m.overdue || 0, focus: m.focus || null, mine: hide.includes('my-group') ? 0 : m.mine || 0 });
      (m.demo ? sessionStorage : localStorage).setItem(KEY, v);
    } catch (e) {
      /* მეხსიერება დაბლოკილია — სხვა გვერდებზე საიტის ბმულები გამოჩნდება */
    }
  }
  function read() {
    try {
      const v = JSON.parse(sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || 'null');
      return v && typeof v === 'object' ? { ...v, hide: Array.isArray(v.hide) ? v.hide : [] } : null;
    } catch (e) {
      return null;
    }
  }

  /** ./#go=…: { view } ან { action, id }. მისამართიდან მაშინვე იშლება. */
  function takeGo() {
    const m = /^#go=([\w:-]+)$/.exec(location.hash);
    if (!m) return null;
    history.replaceState(history.state, '', location.pathname + location.search);
    const [a, action, id] = m[1].split(':');
    if (a !== 'do') return { view: a };
    return GO_ACTIONS.includes(action) ? { action, id: id || '' } : null;
  }

  /* ---------- სხვა გვერდები ---------- */
  /** ღილაკი → ბმული პროგრამაში */
  function toLink(el, go) {
    const a = document.createElement('a');
    for (const at of el.attributes) if (!/^(type|data-)/.test(at.name)) a.setAttribute(at.name, at.value);
    a.href = `${BASE || './'}#go=${go}`;
    a.append(...el.childNodes);
    el.replaceWith(a);
    return a;
  }
  const doOf = (el) => `do:${el.dataset.action}${el.dataset.id ? ':' + el.dataset.id : ''}`;
  const count = (el, n) => {
    if (!el) return;
    el.hidden = !n;
    el.textContent = n > 99 ? '99+' : n;
  };

  function buildNav(nav, me) {
    nav.innerHTML = navHtml();
    nav.querySelector('#navCong').textContent = me.name || '';
    for (const el of items(nav)) if (me.hide.includes(idOf(el))) el.closest('li').hidden = true;
    // „ჩემი ჯგუფი“ თავიდან დამალულია: ძველ ჩანაწერში ეს პუნქტი არ არის
    const own = nav.querySelector('.nav-mygroup');
    own.hidden = !me.mine;
    if (me.mine > 1) own.querySelector('span').textContent = 'ჩემი ჯგუფები';
    for (const box of nav.querySelectorAll('.side-nav__more, .side-nav__group')) box.hidden = [...box.querySelectorAll('li')].every((li) => li.hidden);
    count(nav.querySelector('#badgeOverdue'), me.overdue);
    if (me.focus) {
      const f = nav.querySelector('#focusNav');
      const btn = (id, label) => `<button type="button" class="focus-switch__btn${me.focus.mode === id ? ' is-on' : ''}" data-action="focus-mode" data-id="${id}">${label}</button>`;
      const names = me.focus.mode === 'mine' && me.focus.names && me.focus.names.length;
      f.innerHTML = `<div class="focus-switch" role="group" aria-label="რას ვხედავ">${btn('mine', 'ჩემი საქმე')}${btn('all', 'მთელი კრება')}</div>${
        names ? `<button type="button" class="focus-mine" data-action="focus-pick" title="ჩემი საქმის შეცვლა">${esc(me.focus.names.join(', '))}${i('settings')}</button>` : ''
      }`;
      f.hidden = false;
    }
    for (const el of nav.querySelectorAll('button[data-view]')) toLink(el, el.dataset.view);
    for (const el of nav.querySelectorAll('button[data-action]')) toLink(el, doOf(el));
    // მიმდინარე გვერდი
    const here = () => {
      const on = [...nav.querySelectorAll('a[href]')].filter((a) => !a.href.includes('#go=') && a.pathname === location.pathname);
      const cur = on.find((a) => a.hash && a.hash === location.hash) || on.find((a) => !a.hash);
      for (const a of on) {
        a.classList.toggle('active', a === cur);
        if (a === cur) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
      const g = cur && cur.closest('.side-nav__group');
      if (g) {
        g.open = true;
        g.classList.add('has-active');
      }
    };
    here();
    window.addEventListener('hashchange', here);
    // ენა ტელეფონზე: მენიუს ღილაკს ჩვეულებრივი სია ადევს, როგორც ზედა ზოლის იკონას
    const lang = document.createElement('span');
    lang.className = 'side-nav__link side-nav__lang';
    lang.innerHTML = `${i('language')}<span>ენა</span>${I18N.langSelect('navLang')}`;
    nav.querySelector('.side-nav__lang').replaceWith(lang);
    I18N.bindLangSelect(lang.querySelector('select'));
  }

  /** ჰამბურგერი: ≥900px მენიუს კეცავს, ვიწრო ეკრანზე (და ბარათის გვერდებზე ყოველთვის) უჯრად ხსნის. */
  function bindToggle(drawer) {
    const toggle = document.getElementById('navToggle');
    const root = document.documentElement;
    const narrow = () => drawer || window.matchMedia('(max-width: 899px)').matches;
    const sync = () => toggle.setAttribute('aria-expanded', String(narrow() ? document.body.classList.contains('nav-open') : !root.classList.contains('nav-collapsed')));
    const close = () => {
      document.body.classList.remove('nav-open');
      sync();
    };
    toggle.addEventListener('click', () => {
      if (narrow()) document.body.classList.toggle('nav-open');
      else {
        const c = root.classList.toggle('nav-collapsed');
        try {
          localStorage.setItem('nav', c ? 'collapsed' : 'open');
        } catch (e) {
          /* ignore */
        }
      }
      sync();
    });
    document.getElementById('navScrim').addEventListener('click', close);
    document.addEventListener('keydown', (e) => e.key === 'Escape' && close());
    window.addEventListener('resize', sync);
    window.addEventListener('pageshow', close); // „უკან“ ღილაკით დაბრუნებისას უჯრა დახურულია
    sync();
  }

  /** საიტის გვერდი: ჰედერი, მენიუ (თუ შესულია), ენა და ქვედა ზოლის ვერსია. იძახება #topNav-ისა და #sideNav-ის მერე. */
  function site() {
    const me = read();
    const top = document.getElementById('topNav');
    const nav = document.getElementById('sideNav');
    top.innerHTML = headerHtml();
    const $ = (s) => top.querySelector(s);
    $('#syncBar').remove();
    for (const a of top.querySelectorAll('.top-nav__site a')) if (a.pathname === location.pathname) a.setAttribute('aria-current', 'page');
    // ენა: იკონაზე ჩვეულებრივი სია დევს
    const lang = document.createElement('span');
    lang.className = 'top-nav__icon-btn top-nav__lang';
    lang.innerHTML = i('language') + I18N.langSelect('langSel');
    $('#langBtn').replaceWith(lang);
    I18N.bindLangSelect(lang.querySelector('select'));
    if (me) {
      document.body.classList.toggle('stand-mode', me.solo);
      try {
        if (localStorage.getItem('nav') === 'collapsed') document.documentElement.classList.add('nav-collapsed');
      } catch (e) {
        /* ignore */
      }
      if (me.name) $('#congName').textContent = me.name;
      count($('#bellCount'), me.due);
      $('#bellBtn').classList.toggle('has-overdue', me.overdue > 0);
      for (const el of top.querySelectorAll('button[data-action]')) toLink(el, doOf(el));
      buildNav(nav, me);
      bindToggle(false);
    } else {
      document.body.classList.add('signed-out');
      nav.remove();
      $('#navToggle').remove();
    }
    document.addEventListener('DOMContentLoaded', () => {
      const a = window.UBNEBI_APP;
      const f = document.querySelector('.site-foot .site-in');
      if (a && f) f.insertAdjacentHTML('beforeend', `<a href="${a.changelog}" target="_blank" rel="noopener">v${a.version}</a><span>© ${a.year}</span>`);
      // ეკრანის სურათები არჩეულ ენაზე: site/{ka,ru,en}-*.jpg, elders/img/{ka,ru,en}-*.jpg (tools/elder-shots.js)
      if (I18N.lang !== 'ka') for (const p of document.querySelectorAll('.site img')) p.src = p.getAttribute('src').replace('/ka-', `/${I18N.lang}-`);
      const m = document.querySelector('meta[name="description"]');
      if (m) m.content = _t(m.content);
      // ბმული დაკეცილ ნაწილზე (about.html#privacy) მას ხსნის
      const open = () => {
        const d = location.hash && document.getElementById(location.hash.slice(1));
        if (!d || d.tagName !== 'DETAILS') return;
        d.open = true;
        d.scrollIntoView();
      };
      open();
      window.addEventListener('hashchange', open);
    });
  }

  /** ბარათის რედაქტორი და ბეჭდვა: თავისი ჰედერი აქვთ, მენიუ ჰამბურგერით უჯრად იხსნება. */
  function tool() {
    const me = read() || { hide: [] };
    document.body.classList.add('nav-drawer');
    document.querySelector('.top-nav__start').insertAdjacentHTML('afterbegin', burger);
    document.querySelector('.top-nav').insertAdjacentHTML('afterend', '<div class="nav-scrim" id="navScrim"></div><nav class="side-nav" id="sideNav" aria-label="ძირითადი ნავიგაცია"></nav>');
    document.body.classList.toggle('stand-mode', !!me.solo);
    buildNav(document.getElementById('sideNav'), me);
    bindToggle(true);
  }

  /** პროგრამა: ცარიელი ჰედერი და მენიუ ივსება, დანარჩენს app/ მართავს. */
  const header = () => void (document.getElementById('topNav').innerHTML = headerHtml());
  const nav = () => {
    const el = document.getElementById('sideNav');
    el.innerHTML = navHtml();
    for (const li of el.querySelectorAll('.nav-stand, .nav-reports')) li.hidden = true; // render() ხსნის, თუ უჩანს
  };

  window.AppShell = { header, nav, site, tool, save, read, takeGo };
})();
