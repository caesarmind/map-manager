/* ენები: ქართული (ძირითადი), რუსული, ინგლისური.
 *
 * კოდში ფუნქცია არის _t(). გასაღები თავად ქართული ტექსტია: _t('უბნის დამატება') → „Добавить участок“.
 * თარგმანი არ არის → ქართული რჩება, ამიტომ ახალი ტექსტი არასოდეს „ქრება“.
 * ცვლადები ფიგურულ ფრჩხილებში: _t('{n} უბანი', { n: 5 }).
 * მრავლობითი: თარგმანი შეიძლება იყოს ობიექტი { one, few, many, other } — ფორმა ირჩევა vars.n-ით
 * (Intl.PluralRules), მაგ. ru: { one: '{n} участок', few: '{n} участка', many: '{n} участков' }.
 *
 * ლექსიკონები: public/i18n/*.js — I18N.add({ 'ქართული': { ru: '…', en: '…' } }).
 * სტატიკური HTML: I18N.translateDom() — ტექსტური კვანძები და placeholder/title/aria-label/alt
 * ზუსტი დამთხვევით; [data-i18n] ელემენტს მთელი innerHTML ერთ გასაღებად ითარგმნება.
 *
 * ენა: localStorage "ubnebi.lang" → ?lang=… → ბრაუზერის ენა თუ რუსულია → ქართული.
 * ენის შეცვლა გვერდს თავიდან ტვირთავს (I18N.setLang).
 * Node-ში (სერვერი, ტესტები) _t() უბრალოდ ქართულს აბრუნებს ცვლადებით.
 */
(function (root) {
  'use strict';
  const LANGS = { ka: 'ქართული', ru: 'Русский', en: 'English' };
  const KEY = 'ubnebi.lang';
  const dict = Object.create(null);

  function detect() {
    try {
      const q = typeof location !== 'undefined' && new URLSearchParams(location.search).get('lang');
      if (q && LANGS[q]) { localStorage.setItem(KEY, q); return q; }
      const s = localStorage.getItem(KEY);
      if (s && LANGS[s]) return s;
    } catch (e) { /* localStorage აკრძალულია */ }
    const nav = (typeof navigator !== 'undefined' && (navigator.languages || [navigator.language])) || [];
    return nav.some((l) => /^ru\b/i.test(l || '')) ? 'ru' : 'ka';
  }

  const lang = typeof window === 'undefined' ? 'ka' : detect();
  const rules = typeof Intl !== 'undefined' && Intl.PluralRules ? new Intl.PluralRules(lang) : null;

  function fill(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars && vars[k] != null ? String(vars[k]) : m));
  }

  function pick(v, vars) {
    if (typeof v === 'string') return v;
    const n = vars && typeof vars.n === 'number' ? vars.n : 0;
    const form = rules ? rules.select(n) : 'other';
    return v[form] || v.other || v.many || v.one;
  }

  function t(ka, vars) {
    if (lang !== 'ka') {
      const e = dict[ka];
      const v = e && e[lang];
      if (v) return fill(pick(v, vars), vars);
    }
    return fill(ka, vars);
  }

  function add(entries) {
    for (const k of Object.keys(entries)) dict[k] = Object.assign(dict[k] || {}, entries[k]);
  }

  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  function has(s) { const e = dict[s]; return !!(e && e[lang]); }

  function translateDom(rootEl) {
    if (lang === 'ka' || typeof document === 'undefined') return;
    const top = rootEl || document.documentElement;
    // data-i18n-key: ქართული წარწერა სხვაა, თარგმანი კი ამ გასაღებით (როცა იგივე ქართული სიტყვა სხვაგან სხვას ნიშნავს)
    top.querySelectorAll('[data-i18n-key]').forEach((el) => {
      const k = el.getAttribute('data-i18n-key');
      if (has(k)) el.textContent = t(k);
    });
    top.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.innerHTML.trim().replace(/\s+/g, ' ');
      if (has(k)) el.innerHTML = t(k);
    });
    const w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentNode;
        if (!p || p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE' || (p.closest && (p.closest('[data-i18n]') || p.closest('[data-i18n-key]')))) return NodeFilter.FILTER_REJECT;
        return /[ა-ჿ]/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const nodes = [];
    while (w.nextNode()) nodes.push(w.currentNode);
    for (const n of nodes) {
      const raw = n.nodeValue;
      const k = raw.trim().replace(/\s+/g, ' ');
      if (has(k)) n.nodeValue = raw.replace(raw.trim(), t(k));
    }
    top.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(',')).forEach((el) => {
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (v && has(v.trim())) el.setAttribute(a, t(v.trim()));
      }
    });
    if (top === document.documentElement && has(document.title)) document.title = t(document.title);
  }

  function setLang(l) {
    if (!LANGS[l]) return;
    try { localStorage.setItem(KEY, l); } catch (e) { /* */ }
    const u = new URL(location.href);
    u.searchParams.delete('lang');
    location.replace(u.href);
  }

  /** <select> ენის ასარჩევად — ჩასვით HTML-ში და გამოიძახეთ bindLangSelect(el). */
  function langSelect(id) {
    return `<select id="${id || 'langSel'}" class="lang-sel" aria-label="Language">${Object.entries(LANGS)
      .map(([k, name]) => `<option value="${k}"${k === lang ? ' selected' : ''}>${name}</option>`).join('')}</select>`;
  }
  function bindLangSelect(el) {
    if (el) el.addEventListener('change', () => setLang(el.value));
  }

  // თარიღი ენის მიხედვით (Intl), მაგ. dateFmt('2026-12-14', { day: 'numeric', month: 'long' })
  const LOCALE = { ka: 'ka-GE', ru: 'ru-RU', en: 'en-GB' }[lang];

  const api = { lang, LANGS, LOCALE, t, add, translateDom, setLang, langSelect, bindLangSelect, _dict: dict };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.I18N = api;
    root._t = t; // კოდში: _t('…') — `t` და `L` უკვე დაკავებულია (უბანი, Leaflet)
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      if (lang !== 'ka') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => translateDom());
        else translateDom();
      }
    }
  }
})(typeof self !== 'undefined' ? self : this);
