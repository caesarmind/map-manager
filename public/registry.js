/* =========================================================
   კრებების აღრიცხვა პროგრამის ადმინისტრატორისთვის (docs/registry/).
   იგზავნება მხოლოდ: კრების სახელი, ანონიმური კოდი (Drive-ის საქაღალდის id-ის ჰეში —
   ყველა წევრთან ერთნაირია, უკან არ იშიფრება) და პროგრამის ვერსია. თითო კრებაზე
   დღეში ერთხელ, წარმატებული სინქრონიზაციის შემდეგ.
   არ იგზავნება: ელფოსტა, წევრები, უბნები, მისამართები.
   URL ცარიელია → არაფერი იგზავნება. localhost-ზე (დემო, ტესტები) — მხოლოდ
   window.UBNEBI_REGISTRY_URL-ით ცალსახად მითითებისას.
   ========================================================= */
(function () {
  'use strict';

  // Google Apps Script-ის Web app მისამართი (https://script.google.com/macros/s/…/exec)
  const REGISTRY_URL = '';
  const KEY = 'ubnebi.registry'; // { [კოდი]: { name, at } } — ბოლო გაგზავნა ამ მოწყობილობიდან
  const DAY = 86400000;

  function target() {
    if (window.UBNEBI_REGISTRY_URL) return window.UBNEBI_REGISTRY_URL;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || window.FakeDrive) return '';
    return REGISTRY_URL;
  }

  /** ანონიმური კოდი: SHA-256('ubnebi:' + საქაღალდის id), პირველი 16 hex სიმბოლო. */
  async function idOf(folderId) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ubnebi:${folderId}`));
    return [...new Uint8Array(buf)]
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function sentLog() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  /** აბრუნებს true-ს, თუ გაიგზავნა. შეცდომა არასდროს ვრცელდება — აღრიცხვა აპს არ უნდა უშლიდეს. */
  async function ping() {
    try {
      const url = target();
      if (!url || window.UBNEBI_MODE === 'server' || !window.Drive || !Drive.state.folder || !Drive.state.folder.id) return false;
      const folder = Drive.state.folder;
      const settings = (window.LocalStore && LocalStore.data && LocalStore.data.settings) || {};
      const name = String(settings.congregationName || String(folder.name || '').replace(/^უბნები\s*—\s*/, ''))
        .trim()
        .slice(0, 80);
      if (!name) return false;
      const id = await idOf(folder.id);
      const log = sentLog();
      const prev = log[id];
      if (prev && prev.name === name && Date.now() - prev.at < DAY) return false;
      // text/plain + no-cors — Apps Script-ს preflight არ სჭირდება; პასუხს არ ვკითხულობთ
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ id, name, version: (window.UBNEBI_APP && window.UBNEBI_APP.version) || window.UBNEBI_VERSION || '' }),
      });
      log[id] = { name, at: Date.now() };
      localStorage.setItem(KEY, JSON.stringify(log));
      return true;
    } catch (e) {
      return false;
    }
  }

  window.Registry = { ping, idOf };
})();
