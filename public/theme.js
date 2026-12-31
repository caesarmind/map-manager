/* თემის გადამრთველი (ზედა ზოლში, ყველა გვერდზე): ნათელი ⇄ მუქი ერთი დაწკაპუნებით.
   არჩევანი localStorage "theme"-ში ინახება (auto | light | dark) — იგივე, რასაც პარამეტრების სია იყენებს.
   index.html applyTheme-ს ადრე, სტილების ჩატვირთვამდე ქმნის (რომ არ იციმციმოს); სხვა გვერდებზე აქ იქმნება. */
(function () {
  'use strict';
  const KEY = 'theme';
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const get = () => {
    try {
      return localStorage.getItem(KEY) || 'auto';
    } catch (e) {
      return 'auto';
    }
  };
  if (!window.applyTheme) {
    window.applyTheme = function (t) {
      if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
      else delete document.documentElement.dataset.theme;
      const dark = t === 'dark' || (t !== 'light' && mq.matches);
      const m = document.querySelector('meta[name=theme-color]');
      if (m) m.content = dark ? '#262626' : '#333333';
      document.dispatchEvent(new CustomEvent('themechange', { detail: { dark } }));
    };
    mq.addEventListener('change', () => applyTheme(get()));
  }
  const isDark = () => {
    const t = get();
    return t === 'dark' || (t !== 'light' && mq.matches);
  };
  const buttons = () => document.querySelectorAll('[data-theme-toggle]');
  function render(btn) {
    const dark = isDark();
    btn.innerHTML = window.ico ? ico(dark ? 'sun' : 'moon') : dark ? '☀' : '☾';
    { const tr = window._t || String; btn.title = dark ? tr('ნათელი თემა') : tr('მუქი თემა'); }
    if ('themeLabel' in btn.dataset) btn.insertAdjacentHTML('beforeend', `<span>${btn.title}</span>`); // მენიუში — წარწერითაც
    btn.setAttribute('aria-label', btn.title);
  }
  function init() {
    buttons().forEach((btn) => {
      render(btn);
      btn.addEventListener('click', () => {
        const next = isDark() ? 'light' : 'dark';
        try {
          localStorage.setItem(KEY, next);
        } catch (e) {
          /* ignore */
        }
        applyTheme(next);
        const sel = document.getElementById('themeSel');
        if (sel) sel.value = next;
      });
    });
    document.addEventListener('themechange', () => buttons().forEach(render));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
